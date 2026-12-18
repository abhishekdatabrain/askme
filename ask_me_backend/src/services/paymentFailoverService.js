const crypto = require("crypto");
const { Op } = require("sequelize");
const sequelize = require("../config/database");
const {
  PaymentAttempt,
  Donation,
  PaymentTransaction,
} = require("../models");
const {
  validateAndResolveDonationSession,
  formatDonationSuccessResult,
  processViewerDonationService,
} = require("../creator/services/paymentService");
const {
  getRazorpayCredentials,
  createRazorpayOrder,
  findRazorpayOrderByReceipt,
  inspectRazorpayOrderSafety,
  verifyRazorpayCheckoutSignature,
} = require("./razorpayPgService");
const {
  createCashfreeGatewayOrder,
  inspectCashfreeOrderStatus,
} = require("./cashfreePgService");

// In-process mutex per idempotencyKey so double-clicks don't race before DB state commits
const inFlightInitLocks = new Map();

const withIdempotencyLock = async (key, taskFn) => {
  const previous = inFlightInitLocks.get(key) || Promise.resolve();
  let releaseCurrent;
  const current = new Promise((resolve) => {
    releaseCurrent = resolve;
  });
  inFlightInitLocks.set(key, previous.then(() => current));

  try {
    await previous;
    return await taskFn();
  } finally {
    releaseCurrent();
    if (inFlightInitLocks.get(key) === current) {
      inFlightInitLocks.delete(key);
    }
  }
};

const safeError = (message, statusCode = 400, code = null, details = null) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (code) err.code = code;
  if (details) err.details = details;
  return err;
};

const buildRazorpayInitResponse = (attempt, keyId, extra = {}) => ({
  gateway: "Razorpay",
  fallbackTriggered: Boolean(extra.fallbackTriggered),
  fallbackReason: extra.fallbackReason || null,
  attemptUuid: attempt.attempt_uuid,
  idempotencyKey: attempt.idempotency_key,
  verificationToken: attempt.verification_token,
  orderId: attempt.razorpay_order_id,
  amount: Number(attempt.amount),
  amountPaise: Math.round(Number(attempt.amount) * 100),
  currency: attempt.currency || "INR",
  keyId,
  sessionCode: attempt.session_code,
  ...extra,
});

const buildCashfreeInitResponse = (attempt, extra = {}) => ({
  gateway: "Cashfree",
  fallbackTriggered: true,
  fallbackReason: extra.fallbackReason || null,
  attemptUuid: attempt.attempt_uuid,
  idempotencyKey: attempt.idempotency_key,
  verificationToken: attempt.verification_token,
  orderId: attempt.cashfree_order_id,
  paymentSessionId: attempt.cashfree_payment_session_id,
  environment:
    attempt.cashfree_environment ||
    (process.env.CASHFREE_PAYMENT_ENV === "sandbox" ? "sandbox" : "production"),
  amount: Number(attempt.amount),
  currency: attempt.currency || "INR",
  sessionCode: attempt.session_code,
  ...extra,
});

const buildSucceededResultForAttempt = async (attempt) => {
  const existingDonation = attempt.donation_id
    ? await Donation.findByPk(attempt.donation_id)
    : null;
  const existingTxn = attempt.payment_transaction_id
    ? await PaymentTransaction.findByPk(attempt.payment_transaction_id)
    : null;

  const formatted = existingDonation
    ? await formatDonationSuccessResult({
        donationRecord: existingDonation,
        paymentMethod: existingTxn?.payment_method || attempt.active_gateway,
      })
    : {};

  return {
    alreadyPaid: true,
    verified: true,
    gateway: attempt.active_gateway,
    attemptUuid: attempt.attempt_uuid,
    idempotencyKey: attempt.idempotency_key,
    donationId: attempt.donation_id,
    ...formatted,
  };
};

const createCashfreeFallbackForAttempt = async (attempt, fallbackReason, retryCount = 0) => {
  const baseUuid = String(attempt.attempt_uuid || "").replace(/-/g, "").slice(0, 28);
  const cashfreeOrderId = retryCount > 0 ? `cf_${baseUuid}_${retryCount}` : `cf_${baseUuid}`;

  const cfOrder = await createCashfreeGatewayOrder({
    orderId: cashfreeOrderId,
    amount: Number(attempt.amount),
    customerId: attempt.viewer_id || `guest_${baseUuid.slice(0, 12)}`,
    viewerName: attempt.viewer_name,
    viewerEmail: attempt.viewer_email,
    viewerPhone: attempt.viewer_mobile,
    orderNote: `AskMe Live Question - Session ${attempt.session_code || attempt.session_id}`,
  });

  const existingRefs =
    attempt.gateway_order_refs && typeof attempt.gateway_order_refs === "object"
      ? attempt.gateway_order_refs
      : {};

  await attempt.update({
    active_gateway: "Cashfree",
    cashfree_order_id: cfOrder.orderId,
    cashfree_payment_session_id: cfOrder.paymentSessionId,
    cashfree_environment: cfOrder.environment,
    cashfree_status: "ACTIVE",
    razorpay_status: attempt.razorpay_status || "unavailable_fallback",
    status: "pending",
    gateway_order_refs: {
      ...existingRefs,
      fallbackTriggered: true,
      fallbackReason,
      cashfreeOrderId: cfOrder.orderId,
    },
  });

  return buildCashfreeInitResponse(attempt, {
    fallbackTriggered: true,
    fallbackReason,
  });
};

/**
 * Initialize a logical payment attempt with automatic Razorpay-first orchestration
 * and safe server-side Cashfree failover.
 */
const initializePaymentAttemptService = async (data = {}, authenticatedUser = null) => {
  const { parsedAmount, session, targetCreatorId, targetSessionId } =
    await validateAndResolveDonationSession(data);

  const viewerName = String(data.viewerName || "Anonymous Supporter").trim().slice(0, 120);
  const viewerEmail =
    authenticatedUser?.email ||
    (data.viewerEmail ? String(data.viewerEmail).trim().slice(0, 160) : null);
  const viewerMobile = data.viewerMobile
    ? String(data.viewerMobile).trim().slice(0, 30)
    : null;
  const currency = String(data.currency || "INR").toUpperCase();
  const sessionCode = session?.session_code || data.sessionCode || null;
  const idempotencyKey =
    String(data.idempotencyKey || data.fingerprint || "").trim() || crypto.randomUUID();

  return await withIdempotencyLock(idempotencyKey, async () => {
    // Phase 1: Find or create the logical PaymentAttempt record inside a short transaction
    const attempt = await sequelize.transaction(async (tx) => {
      let existing = await PaymentAttempt.findOne({
        where: { idempotency_key: idempotencyKey },
        lock: tx.LOCK.UPDATE,
        transaction: tx,
      });

      if (existing) {
        if (
          Number(existing.session_id) !== Number(targetSessionId) ||
          Math.abs(Number(existing.amount) - Number(parsedAmount)) > 0.01
        ) {
          throw safeError(
            "This idempotency key belongs to a different payment session or amount.",
            400,
            "IDEMPOTENCY_CONFLICT"
          );
        }
        return existing;
      }

      try {
        return await PaymentAttempt.create(
          {
            attempt_uuid: crypto.randomUUID(),
            idempotency_key: idempotencyKey,
            verification_token: crypto.randomBytes(24).toString("hex"),
            session_id: targetSessionId,
            session_code: sessionCode,
            creator_id: targetCreatorId,
            viewer_id: authenticatedUser?.id
              ? String(authenticatedUser.id)
              : data.viewerId
              ? String(data.viewerId)
              : null,
            viewer_name: viewerName,
            viewer_email: viewerEmail,
            viewer_mobile: viewerMobile,
            message: data.message ? String(data.message).trim() : "",
            anonymous: Boolean(data.anonymous),
            is_vip: Boolean(data.isVip),
            agreed_to_consent: Boolean(data.agreedToConsent),
            amount: parsedAmount,
            currency,
            active_gateway: "Razorpay",
            status: "initiated",
            gateway_order_refs: {},
          },
          { transaction: tx }
        );
      } catch (createErr) {
        if (createErr.name === "SequelizeUniqueConstraintError") {
          return await PaymentAttempt.findOne({
            where: { idempotency_key: idempotencyKey },
            lock: tx.LOCK.UPDATE,
            transaction: tx,
          });
        }
        throw createErr;
      }
    });

    // If this logical attempt already succeeded, never start another gateway order
    if (attempt.status === "succeeded" && attempt.donation_id) {
      return await buildSucceededResultForAttempt(attempt);
    }

    // Also guard if another finalized Donation/PaymentTransaction already references either gateway order
    if (attempt.razorpay_order_id || attempt.cashfree_order_id) {
      const txnClauses = [];
      if (attempt.razorpay_order_id) {
        txnClauses.push({ gateway: "Razorpay", gateway_order_id: attempt.razorpay_order_id });
      }
      if (attempt.cashfree_order_id) {
        txnClauses.push({ gateway: "Cashfree", gateway_order_id: attempt.cashfree_order_id });
      }
      const existingTxn = await PaymentTransaction.findOne({
        where: { [Op.or]: txnClauses },
      });
      if (existingTxn) {
        const finalized = await verifyPaymentAttemptService({
          gateway: existingTxn.gateway,
          orderId: existingTxn.gateway_order_id,
          idempotencyKey: attempt.idempotency_key,
          isWebhookTrusted: true,
          paymentMethod: existingTxn.payment_method,
        });
        return { ...finalized, alreadyPaid: true };
      }
    }

    // Case A: Already switched to Cashfree on this attempt — verify Cashfree state before resuming
    if (attempt.active_gateway === "Cashfree" && attempt.cashfree_order_id) {
      const cfCheck = await inspectCashfreeOrderStatus(attempt.cashfree_order_id);
      if (cfCheck.status === "paid") {
        const finalized = await verifyPaymentAttemptService({
          gateway: "Cashfree",
          orderId: attempt.cashfree_order_id,
          idempotencyKey: attempt.idempotency_key,
          isWebhookTrusted: true,
          paymentMethod: cfCheck.paymentMethod,
        });
        return { ...finalized, alreadyPaid: true };
      }

      if (cfCheck.status === "failed") {
        // Order expired/terminated cleanly with no payment; create a fresh Cashfree order
        const prevCount = Number(attempt.gateway_order_refs?.cashfreeRetryCount || 0) + 1;
        await attempt.update({
          gateway_order_refs: {
            ...(attempt.gateway_order_refs || {}),
            cashfreeRetryCount: prevCount,
          },
        });
        return await createCashfreeFallbackForAttempt(
          attempt,
          attempt.gateway_order_refs?.fallbackReason || "Previous Cashfree session expired",
          prevCount
        );
      }

      return buildCashfreeInitResponse(attempt, {
        fallbackTriggered: Boolean(attempt.gateway_order_refs?.fallbackTriggered ?? true),
        fallbackReason:
          attempt.gateway_order_refs?.fallbackReason || "Resuming Cashfree checkout session",
      });
    }

    const { keyId } = getRazorpayCredentials();

    // Case B: Attempt already has a Razorpay order ID -> NEVER switch blindly! Inspect Razorpay status first.
    if (attempt.razorpay_order_id) {
      const safety = await inspectRazorpayOrderSafety(attempt.razorpay_order_id);

      if (safety.state === "paid") {
        const finalized = await verifyPaymentAttemptService({
          gateway: "Razorpay",
          orderId: attempt.razorpay_order_id,
          idempotencyKey: attempt.idempotency_key,
          razorpay_order_id: attempt.razorpay_order_id,
          razorpay_payment_id: safety.payment?.id || null,
          isWebhookTrusted: true,
          paymentMethod: safety.payment?.method || "UPI",
        });
        return { ...finalized, alreadyPaid: true };
      }

      if (safety.state === "pending") {
        await attempt.update({
          status: "pending",
          razorpay_status: safety.payment?.status || "pending",
        });
        throw safeError(
          "A payment is already in progress on Razorpay for this attempt. Please complete or wait for verification before retrying.",
          409,
          "PAYMENT_PENDING_VERIFICATION"
        );
      }

      if (safety.state === "unconfirmed_error") {
        throw safeError(
          "Unable to confirm the status of your existing Razorpay order. Switching to Cashfree is blocked to prevent duplicate charges.",
          409,
          "GATEWAY_STATE_UNCONFIRMED"
        );
      }

      // safety.state === 'confirmed_unpaid_no_pending'
      const hasFailedPayments = Array.isArray(safety.payments) && safety.payments.length > 0;
      const orderIsStillOpenUnattempted =
        safety.order?.status === "created" && !hasFailedPayments && !data.forceFallbackOnUnpaid;

      if (orderIsStillOpenUnattempted) {
        return buildRazorpayInitResponse(attempt, keyId);
      }

      // Confirmed no successful or pending payment exists, and order had failed attempt(s) or is non-reusable -> safe switch to Cashfree
      return await createCashfreeFallbackForAttempt(
        attempt,
        safety.reason || "Confirmed existing Razorpay order has no pending or successful payment"
      );
    }

    // Case C: Fresh attempt — attempt Razorpay order creation FIRST
    const receipt = `att_${String(attempt.attempt_uuid).replace(/-/g, "").slice(0, 32)}`;
    const amountPaise = Math.round(Number(attempt.amount) * 100);

    const rzpResult = await createRazorpayOrder({
      amountPaise,
      currency,
      receipt,
      notes: {
        attemptUuid: attempt.attempt_uuid,
        sessionId: String(targetSessionId),
        sessionCode: sessionCode || "",
      },
    });

    if (rzpResult.ok && rzpResult.order?.id) {
      await attempt.update({
        active_gateway: "Razorpay",
        razorpay_order_id: rzpResult.order.id,
        razorpay_status: rzpResult.order.status || "created",
        status: "pending",
        gateway_order_refs: {
          ...(attempt.gateway_order_refs || {}),
          receipt,
          razorpayOrderId: rzpResult.order.id,
        },
      });
      return buildRazorpayInitResponse(attempt, keyId);
    }

    // Ambiguous post-connect timeout/failure on POST /v1/orders: MUST inspect before any Cashfree fallback
    if (rzpResult.ambiguousTimeout) {
      const receiptLookup = await findRazorpayOrderByReceipt(receipt);
      if (receiptLookup.networkError || !receiptLookup.data || receiptLookup.statusCode >= 500) {
        await attempt.update({
          razorpay_status: "ambiguous_unconfirmed",
          status: "pending",
          gateway_order_refs: {
            ...(attempt.gateway_order_refs || {}),
            receipt,
            ambiguousReason: rzpResult.reason,
          },
        });
        throw safeError(
          "Razorpay order creation timed out and its state could not be confirmed yet. Automatic Cashfree switch is paused to protect against duplicate charges.",
          409,
          "GATEWAY_STATE_UNCONFIRMED"
        );
      }

      const items = Array.isArray(receiptLookup.data?.items) ? receiptLookup.data.items : [];
      const foundOrder = items.find((item) => item && item.receipt === receipt) || items[0] || null;

      if (foundOrder && foundOrder.id) {
        await attempt.update({
          razorpay_order_id: foundOrder.id,
          razorpay_status: foundOrder.status || "created",
          gateway_order_refs: {
            ...(attempt.gateway_order_refs || {}),
            receipt,
            razorpayOrderId: foundOrder.id,
          },
        });

        const safety = await inspectRazorpayOrderSafety(foundOrder.id);

        if (safety.state === "paid") {
          const finalized = await verifyPaymentAttemptService({
            gateway: "Razorpay",
            orderId: foundOrder.id,
            idempotencyKey: attempt.idempotency_key,
            razorpay_order_id: foundOrder.id,
            razorpay_payment_id: safety.payment?.id || null,
            isWebhookTrusted: true,
            paymentMethod: safety.payment?.method || "UPI",
          });
          return { ...finalized, alreadyPaid: true };
        }

        if (safety.state === "pending" || safety.state === "unconfirmed_error") {
          await attempt.update({ status: "pending" });
          throw safeError(
            safety.state === "pending"
              ? "A Razorpay payment is pending verification for this attempt."
              : "Razorpay order state could not be confirmed safely.",
            409,
            safety.state === "pending" ? "PAYMENT_PENDING_VERIFICATION" : "GATEWAY_STATE_UNCONFIRMED"
          );
        }

        // Order was found from timed-out POST (never shown to client) and confirmed to have 0 paid/pending payments -> safe switch to Cashfree
        return await createCashfreeFallbackForAttempt(
          attempt,
          "Razorpay order POST timed out; inspected order and confirmed no successful or pending payment exists"
        );
      }

      // findRazorpayOrderByReceipt returned 200 OK with no order for our receipt -> confirmed NO order created
      return await createCashfreeFallbackForAttempt(
        attempt,
        "Razorpay order POST timed out; confirmed via API lookup that no Razorpay order was created"
      );
    }

    // Confirmed pre-payment error / server unavailable -> switch automatically to Cashfree
    return await createCashfreeFallbackForAttempt(
      attempt,
      rzpResult.reason || "Razorpay unavailable before payment session creation"
    );
  });
};

/**
 * Verify a payment against its authoritative gateway and finalize donation + side effects exactly once.
 */
const verifyPaymentAttemptService = async (params = {}) => {
  const {
    gateway: rawGateway,
    orderId: rawOrderId,
    idempotencyKey,
    verificationToken,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    isWebhookTrusted = false,
    paymentMethod: rawPaymentMethod,
  } = params;

  const lookupConditions = [];
  if (idempotencyKey) lookupConditions.push({ idempotency_key: String(idempotencyKey).trim() });
  const effectiveRzpOrderId =
    razorpay_order_id || (rawGateway === "Razorpay" ? rawOrderId : null);
  const effectiveCfOrderId =
    rawGateway === "Cashfree" ? rawOrderId : null;

  if (effectiveRzpOrderId) lookupConditions.push({ razorpay_order_id: effectiveRzpOrderId });
  if (effectiveCfOrderId) lookupConditions.push({ cashfree_order_id: effectiveCfOrderId });

  if (lookupConditions.length === 0) {
    throw safeError("Payment attempt identifier or orderId is required.", 400);
  }

  const attempt = await PaymentAttempt.findOne({
    where: { [Op.or]: lookupConditions },
  });

  if (!attempt) {
    throw safeError("Payment attempt record not found.", 404, "ATTEMPT_NOT_FOUND");
  }

  if (
    !isWebhookTrusted &&
    verificationToken &&
    attempt.verification_token &&
    String(verificationToken) !== String(attempt.verification_token)
  ) {
    throw safeError("Invalid payment verification token.", 403, "INVALID_VERIFICATION_TOKEN");
  }

  // Fast-path idempotent check before calling external gateways
  if (attempt.status === "succeeded" && attempt.donation_id) {
    return await buildSucceededResultForAttempt(attempt);
  }

  const targetGateway = rawGateway || attempt.active_gateway || "Razorpay";

  let verifiedGateway = targetGateway;
  let verifiedOrderId = null;
  let verifiedPaymentId = null;
  let resolvedPaymentMethod = rawPaymentMethod || "UPI";

  if (targetGateway === "Razorpay") {
    const rzpOrderId = effectiveRzpOrderId || attempt.razorpay_order_id;
    if (!rzpOrderId) {
      throw safeError("Razorpay order ID is missing for this attempt.", 400);
    }

    if (attempt.razorpay_order_id && attempt.razorpay_order_id !== rzpOrderId) {
      throw safeError("Razorpay order ID does not match this payment attempt.", 400);
    }

    if (razorpay_signature) {
      if (!razorpay_payment_id) {
        throw safeError("razorpay_payment_id is required when verifying signature.", 400);
      }
      const sigOk = verifyRazorpayCheckoutSignature({
        orderId: rzpOrderId,
        paymentId: razorpay_payment_id,
        signature: razorpay_signature,
      });
      if (!sigOk) {
        throw safeError("Invalid Razorpay payment signature.", 400, "INVALID_GATEWAY_SIGNATURE");
      }
      verifiedOrderId = rzpOrderId;
      verifiedPaymentId = razorpay_payment_id;
    } else if (isWebhookTrusted) {
      verifiedOrderId = rzpOrderId;
      verifiedPaymentId = razorpay_payment_id || `rzp_wh_${rzpOrderId}`;
    } else {
      // Recovery polling without signature: inspect Razorpay REST API directly
      const safety = await inspectRazorpayOrderSafety(rzpOrderId);
      if (safety.state === "paid") {
        verifiedOrderId = rzpOrderId;
        verifiedPaymentId = safety.payment?.id || razorpay_payment_id || `rzp_api_${rzpOrderId}`;
        if (safety.payment?.method) resolvedPaymentMethod = safety.payment.method;
      } else if (safety.state === "pending") {
        await attempt.update({ status: "pending", razorpay_status: "pending" });
        return {
          verified: false,
          status: "pending",
          gateway: "Razorpay",
          attemptUuid: attempt.attempt_uuid,
          idempotencyKey: attempt.idempotency_key,
          message: "Payment is pending confirmation on Razorpay.",
        };
      } else {
        return {
          verified: false,
          status: safety.state === "unconfirmed_error" ? "pending" : "unpaid",
          gateway: "Razorpay",
          attemptUuid: attempt.attempt_uuid,
          idempotencyKey: attempt.idempotency_key,
          message: safety.reason || "Razorpay payment is not completed yet.",
        };
      }
    }
  } else if (targetGateway === "Cashfree") {
    const cfOrderId = effectiveCfOrderId || attempt.cashfree_order_id;
    if (!cfOrderId) {
      throw safeError("Cashfree order ID is missing for this attempt.", 400);
    }

    const cfCheck = await inspectCashfreeOrderStatus(cfOrderId);
    if (cfCheck.status === "paid") {
      verifiedOrderId = cfOrderId;
      verifiedPaymentId = cfCheck.gatewayPaymentId || `cf_${cfOrderId}`;
      if (cfCheck.paymentMethod) resolvedPaymentMethod = cfCheck.paymentMethod;
    } else if (cfCheck.status === "unconfirmed_error" && isWebhookTrusted) {
      verifiedOrderId = cfOrderId;
      verifiedPaymentId = `cf_wh_${cfOrderId}`;
    } else if (cfCheck.status === "pending" || cfCheck.status === "unconfirmed_error") {
      await attempt.update({ status: "pending", cashfree_status: "PENDING" });
      return {
        verified: false,
        status: "pending",
        gateway: "Cashfree",
        attemptUuid: attempt.attempt_uuid,
        idempotencyKey: attempt.idempotency_key,
        message: "Payment is pending confirmation from Cashfree.",
      };
    } else {
      await attempt.update({
        cashfree_status: cfCheck.orderStatus || "FAILED",
      });
      return {
        verified: false,
        status: "failed",
        gateway: "Cashfree",
        attemptUuid: attempt.attempt_uuid,
        idempotencyKey: attempt.idempotency_key,
        message: `Payment status is ${cfCheck.orderStatus || cfCheck.status}.`,
      };
    }
  } else {
    throw safeError(`Unsupported payment gateway: ${targetGateway}`, 400);
  }

  // Finalize Donation, PaymentTransaction, Wallet, Session totals & Side Effects STRICTLY ONCE under row lock
  let dispatchPostCommitSideEffects = null;
  let finalResponse = null;

  await sequelize.transaction(async (tx) => {
    const lockedAttempt = await PaymentAttempt.findOne({
      where: { id: attempt.id },
      lock: tx.LOCK.UPDATE,
      transaction: tx,
    });

    if (!lockedAttempt) {
      throw safeError("Payment attempt not found during finalization.", 404);
    }

    if (lockedAttempt.status === "succeeded" && lockedAttempt.donation_id) {
      const existingDonation = await Donation.findByPk(lockedAttempt.donation_id, {
        transaction: tx,
      });
      const existingTxn = lockedAttempt.payment_transaction_id
        ? await PaymentTransaction.findByPk(lockedAttempt.payment_transaction_id, {
            transaction: tx,
          })
        : null;

      const formatted = existingDonation
        ? await formatDonationSuccessResult({
            donationRecord: existingDonation,
            paymentMethod: existingTxn?.payment_method || resolvedPaymentMethod,
          })
        : {};

      finalResponse = {
        verified: true,
        alreadyProcessed: true,
        gateway: lockedAttempt.active_gateway,
        attemptUuid: lockedAttempt.attempt_uuid,
        idempotencyKey: lockedAttempt.idempotency_key,
        ...formatted,
      };
      return;
    }

    const donationResult = await processViewerDonationService(
      {
        sessionId: lockedAttempt.session_id,
        sessionCode: lockedAttempt.session_code,
        creatorId: lockedAttempt.creator_id,
        viewerId: lockedAttempt.viewer_id,
        viewerName: lockedAttempt.viewer_name,
        viewerEmail: lockedAttempt.viewer_email,
        viewerMobile: lockedAttempt.viewer_mobile,
        amount: Number(lockedAttempt.amount),
        currency: lockedAttempt.currency || "INR",
        message: lockedAttempt.message,
        anonymous: lockedAttempt.anonymous,
        isVip: lockedAttempt.is_vip,
        agreedToConsent: lockedAttempt.agreed_to_consent,
        gateway: verifiedGateway,
        paymentMethod: resolvedPaymentMethod,
        gatewayOrderId: verifiedOrderId,
        gatewayPaymentId: verifiedPaymentId,
      },
      lockedAttempt.viewer_id ? { id: lockedAttempt.viewer_id } : null,
      { externalTransaction: tx, deferSideEffects: true }
    );

    const isReplay = !donationResult._dispatchPostCommitSideEffects;
    dispatchPostCommitSideEffects = donationResult._dispatchPostCommitSideEffects || null;

    await lockedAttempt.update(
      {
        active_gateway: verifiedGateway,
        status: "succeeded",
        razorpay_status:
          verifiedGateway === "Razorpay" ? "paid" : lockedAttempt.razorpay_status,
        cashfree_status:
          verifiedGateway === "Cashfree" ? "PAID" : lockedAttempt.cashfree_status,
        donation_id: donationResult.donationId,
        payment_transaction_id:
          donationResult.paymentTransactionId || lockedAttempt.payment_transaction_id,
        completed_at: new Date(),
      },
      { transaction: tx }
    );

    const { _dispatchPostCommitSideEffects: _unused, ...cleanResult } = donationResult;
    finalResponse = {
      verified: true,
      alreadyProcessed: isReplay,
      gateway: verifiedGateway,
      attemptUuid: lockedAttempt.attempt_uuid,
      idempotencyKey: lockedAttempt.idempotency_key,
      ...cleanResult,
    };
  });

  if (typeof dispatchPostCommitSideEffects === "function") {
    try {
      await dispatchPostCommitSideEffects();
    } catch (sideEffectErr) {
      console.error("[PaymentFailover] Post-commit side effect warning:", sideEffectErr.message);
    }
  }

  return finalResponse;
};

module.exports = {
  initializePaymentAttemptService,
  verifyPaymentAttemptService,
};
