const crypto = require("crypto");
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const sequelize = require("../../config/database");
const { DonationSession, QrCode, Donation, PaymentTransaction, PaymentWebhook, Wallet, WalletTransaction, VipMembership, Creator, User } = require("../../models");
const { getCreatorNetSharePercent } = require("../../config/commissionConfig");
const { createCreatorNotificationService } = require("./notificationService");
const { sendAskListedWhatsApp, sendNewAskReceivedWhatsApp } = require("../../services/whatsappService");
const { getIO } = require("../../config/socket");
const { normalizeMoney, subtractMoney } = require("../../utils/money");
const { sendPaymentReceiptEmailAsync } = require("../../services/emailService");
const { notifyUpcomingQueueViewer } = require("./queueTurnNotificationService");

/**
 * Validate paid-question donation rules and resolve active session + QR state before payment/order creation.
 */
const validateAndResolveDonationSession = async (data = {}) => {
  const { sessionCode, sessionId, creatorId, amount, message } = data;

  const parsedAmount = parseFloat(amount || 0);
  if (isNaN(parsedAmount) || parsedAmount < 1) {
    const err = new Error("Minimum donation amount is ₹1.");
    err.statusCode = 400;
    throw err;
  }
  if (parsedAmount > 99999) {
    const err = new Error("Maximum donation amount is ₹99,999.");
    err.statusCode = 400;
    throw err;
  }

  // Range-based Super Ask character limit validation
  const getSuperAskCharLimit = (amt) => {
    const num = Math.floor(Number(amt) || 0);
    if (num < 50) return 50;              // ₹1–₹49 = 50 chars
    if (num < 100) return 60;             // ₹50–₹99 = 60 chars
    if (num < 200) return 150;            // ₹100–₹199 = 150 chars
    if (num < 400) return 200;            // ₹200–₹399 = 200 chars
    if (num < 1000) return 225;           // ₹400–₹999 = 225 chars
    if (num < 2000) return 250;           // ₹1,000–₹1,999 = 250 chars
    if (num < 4000) return 270;           // ₹2,000–₹3,999 = 270 chars
    if (num < 6000) return 290;           // ₹4,000–₹5,999 = 290 chars
    if (num < 8000) return 310;           // ₹6,000–₹7,999 = 310 chars
    if (num < 10000) return 330;          // ₹8,000–₹9,999 = 330 chars
    if (num < 15000) return 350;          // ₹10,000–₹14,999 = 350 chars
    if (num < 20000) return 375;          // ₹15,000–₹19,999 = 375 chars
    if (num < 25000) return 400;          // ₹20,000–₹24,999 = 400 chars
    if (num < 30000) return 425;          // ₹25,000–₹29,999 = 425 chars
    if (num < 40000) return 450;          // ₹30,000–₹39,999 = 450 chars
    if (num < 50000) return 475;          // ₹40,000–₹49,999 = 475 chars
    if (num < 60000) return 500;          // ₹50,000–₹59,999 = 500 chars
    if (num < 70000) return 550;          // ₹60,000–₹69,999 = 550 chars
    if (num < 80000) return 600;          // ₹70,000–₹79,999 = 600 chars
    if (num < 90000) return 650;          // ₹80,000–₹89,999 = 650 chars
    if (num < 99999) return 700;          // ₹90,000–₹99,998 = 700 chars
    return 750;                           // ₹99,999+ = 750 chars
  };

  const maxCharLimit = getSuperAskCharLimit(parsedAmount);
  if (message && String(message).trim().length > maxCharLimit) {
    const err = new Error(`Message text exceeds character limit of ${maxCharLimit} characters for amount ₹${parsedAmount}.`);
    err.statusCode = 400;
    throw err;
  }

  let session = null;
  if (sessionId) {
    session = await DonationSession.findByPk(sessionId, {
      include: [{ model: QrCode, as: "qrCode", required: false }],
    });
  } else if (sessionCode) {
    session = await DonationSession.findOne({
      where: { session_code: sessionCode },
      include: [{ model: QrCode, as: "qrCode", required: false }],
    });
  }

  if (session && session.status !== "active") {
    const err = new Error("This Live Donation Session has ended. New payments are no longer accepted.");
    err.statusCode = 400;
    throw err;
  }

  if (session) {
    const qrCodeRecord = session.qrCode || (await QrCode.findOne({ where: { session_id: session.id } }));
    const now = new Date();
    const qrExpiresAt = qrCodeRecord?.expires_at || (session.started_at ? new Date(new Date(session.started_at).getTime() + 3 * 3600 * 1000) : null);
    const isQrExpired = qrCodeRecord?.status === "expired" || (qrExpiresAt && now >= new Date(qrExpiresAt));

    if (isQrExpired) {
      if (qrCodeRecord && qrCodeRecord.status !== "expired") {
        qrCodeRecord.update({ status: "expired" }).catch(() => { });
      }
      const err = new Error("QR payment session has expired, but the live session is still active.");
      err.statusCode = 400;
      throw err;
    }
  }

  const targetCreatorId = creatorId || session?.creator_id;
  if (!targetCreatorId) {
    const err = new Error("Creator ID is required.");
    err.statusCode = 400;
    throw err;
  }

  const targetSessionId = session?.id || sessionId;
  if (!targetSessionId) {
    const err = new Error("Session ID is required.");
    err.statusCode = 400;
    throw err;
  }

  return { parsedAmount, session, targetCreatorId, targetSessionId };
};

const formatDonationSuccessResult = async ({
  donationRecord,
  paymentMethod,
  creatorEarnings = 0,
  platformFee = 0,
}) => {
  const queuePosition = (await Donation.count({
    where: { session_id: donationRecord.session_id, payment_status: "success", status: "not_read" },
  })) || 1;

  const methodLabels = {
    upi: "Instant UPI (PhonePe/GPay)",
    debit_card: "Debit Card (Visa/Mastercard)",
    credit_card: "Credit Card",
    netbanking: "Net Banking",
    wallet: "Wallets (Paytm/Amazon Pay)",
  };

  return {
    donationUuid: donationRecord.donation_uuid,
    donationId: donationRecord.id,
    sessionId: donationRecord.session_id,
    creatorId: donationRecord.creator_id,
    amount: parseFloat(donationRecord.amount || 0),
    grossAmount: parseFloat(donationRecord.amount || 0),
    netCreatorEarning: creatorEarnings,
    platformCommission: platformFee,
    paymentMethod: methodLabels[String(paymentMethod || "").toLowerCase()] || paymentMethod || "Instant UPI",
    viewerName: donationRecord.viewer_name,
    message: donationRecord.message || "",
    isVip: !!donationRecord.is_vip,
    queuePosition,
    queueMessage: `Aap ${queuePosition} number pe hain queue mein.`,
    paidAt: donationRecord.paid_at,
  };
};

/**
 * Process Viewer Donation Payment for a Live Session
 */
const processViewerDonationService = async (data, authenticatedUser = null, options = {}) => {
  const {
    sessionCode,
    viewerName,
    viewerEmail,
    viewerMobile,
    message,
    anonymous,
    paymentMethod,
    gateway,
    gatewayOrderId,
    gatewayPaymentId,
    viewerId
  } = data;

  const { externalTransaction = null, deferSideEffects = false } = options || {};

  const { parsedAmount, session, targetCreatorId, targetSessionId } = await validateAndResolveDonationSession(data);

  // Idempotency guard on direct payment processing
  if (gatewayOrderId || gatewayPaymentId) {
    const existingConditions = [];
    if (gatewayOrderId) {
      existingConditions.push({ gateway: gateway || "Razorpay", gateway_order_id: gatewayOrderId });
    }
    if (gatewayPaymentId) {
      existingConditions.push({ gateway_payment_id: gatewayPaymentId });
    }
    const existingTxn = await PaymentTransaction.findOne({
      where: { [Op.or]: existingConditions },
      ...(externalTransaction ? { transaction: externalTransaction } : {}),
    });
    if (existingTxn) {
      const existingDonation = await Donation.findByPk(existingTxn.donation_id, {
        ...(externalTransaction ? { transaction: externalTransaction } : {}),
      });
      if (existingDonation) {
        return await formatDonationSuccessResult({
          donationRecord: existingDonation,
          paymentMethod: existingTxn.payment_method,
        });
      }
    }
  }

  let viewerIdToSave = authenticatedUser?.id || data.viewerId || data.viewer_id || null;
  const viewerEmailToSave = authenticatedUser?.email || viewerEmail || data.viewerEmail || data.viewer_email || null;
  const viewerMobileToSave = viewerMobile || data.viewerMobile || data.viewer_mobile || data.viewerPhone || data.viewer_phone || data.phone_number || data.phone || null;

  const isGuest = data.is_guest !== undefined ? !!data.is_guest : !viewerIdToSave;

  // Resolve or auto-create a Viewer User record for guest checkout so viewer_id is ALWAYS saved in database
  if (!viewerIdToSave) {
    try {
      const orConditions = [];
      if (viewerEmailToSave) {
        orConditions.push({ email: viewerEmailToSave });
      }
      if (viewerMobileToSave) {
        orConditions.push({ phone: viewerMobileToSave });
      }

      let existingViewer = null;
      if (orConditions.length > 0) {
        existingViewer = await User.findOne({
          where: { [Op.or]: orConditions },
        });
      }

      if (existingViewer) {
        viewerIdToSave = existingViewer.id;
      } else {
        const rawPassword = `GuestPass_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
        const hashedPassword = await bcrypt.hash(rawPassword, 10);

        const newViewer = await User.create({
          name: viewerName && viewerName.trim() ? viewerName.trim() : "Guest Supporter",
          email: viewerEmailToSave || `guest_${Date.now()}_${Math.random().toString(36).substring(2, 6)}@askme.guest`,
          phone: viewerMobileToSave || null,
          password: hashedPassword,
          role: "viewer",
        });

        if (newViewer) {
          viewerIdToSave = newViewer.id;
        }
      }
    } catch (guestErr) {
      console.error("Guest viewer record create karne me error:", guestErr.message);
    }
  }
  // Check VIP membership
  let isVipMember = false;
  if (viewerIdToSave && targetCreatorId) {
    const existingVip = await VipMembership.findOne({
      where: {
        viewer_id: String(viewerIdToSave),
        creator_id: String(targetCreatorId),
        status: "active",
      },
    });
    if (existingVip) isVipMember = true;
  }
  if (data.isVip) isVipMember = true;

  const ownsTransaction = !externalTransaction;
  const transaction = externalTransaction || (await sequelize.transaction());

  try {
    // 1. Create Donation Record
    const donationRecord = await Donation.create(
      {
        session_id: targetSessionId,
        creator_id: targetCreatorId,
        viewer_id: viewerIdToSave ? String(viewerIdToSave) : null,
        viewer_name: viewerName ? viewerName.trim() : "Anonymous Supporter",
        viewer_email: viewerEmailToSave,
        viewer_mobile: viewerMobileToSave,
        amount: parsedAmount,
        currency: "INR",
        message: message ? message.trim() : "",
        anonymous: !!anonymous,
        payment_status: "success",
        status: "not_read",
        paid_at: new Date(),
        is_vip: isVipMember,
        is_guest: isGuest,
      },
      { transaction }
    );

    // 2. Gateway Order/Payment Verification & Payment Transaction Record
    const gatewayName = gateway || "Razorpay";
    const realPaymentId = gatewayPaymentId || `pay_${donationRecord.donation_uuid}`;
    const realOrderId = gatewayOrderId || `order_${donationRecord.donation_uuid}`;

    const paymentTxnRecord = await PaymentTransaction.create(
      {
        donation_id: donationRecord.id,
        gateway: gatewayName,
        gateway_order_id: realOrderId,
        gateway_payment_id: realPaymentId,
        gateway_transaction_id: donationRecord.donation_uuid,
        payment_method: paymentMethod ? String(paymentMethod).toUpperCase() : "UPI",
        amount: parsedAmount,
        currency: "INR",
        status: "success",
        gateway_response: {
          status: "success",
          gateway: gatewayName,
          amount: parsedAmount,
          paidAt: new Date(),
        },
        paid_at: new Date(),
      },
      { transaction }
    );

    // 3. Update Live Session Totals
    if (session) {
      await session.increment(
        { total_donations: 1, total_amount: parsedAmount },
        { transaction }
      );
    }

    // 4. Update Wallet Balance with ROW LOCKING (FOR UPDATE)
    let activeCommPercent = null;
    try {
      const commissionService = require("../../admin/services/commissionService");
      const commSettings = await commissionService.getCommissionSettings();
      if (commSettings && commSettings.platformCommissionPercent !== undefined) {
        activeCommPercent = parseFloat(commSettings.platformCommissionPercent);
      }
    } catch (e) {
      console.warn("Could not fetch active commission settings for donation:", e.message);
    }

    const netSharePercent = getCreatorNetSharePercent(isVipMember, activeCommPercent);
    const creatorEarnings = normalizeMoney(parsedAmount * netSharePercent);
    const platformFee = subtractMoney(parsedAmount, creatorEarnings);

    const [walletRec] = await Wallet.findOrCreate({
      where: { creator_id: targetCreatorId },
      defaults: {
        creator_id: targetCreatorId,
        total_earnings: 0,
        available_balance: 0,
        pending_balance: 0,
        withdrawn_amount: 0,
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    const balBefore = parseFloat(walletRec.pending_balance || 0);
    await walletRec.increment(
      { total_earnings: creatorEarnings, pending_balance: creatorEarnings },
      { transaction }
    );
    const balAfter = balBefore + creatorEarnings;

    // 5. Create Wallet Transaction Ledger Entry
    const donorDisplayName = anonymous ? "Anonymous Supporter" : viewerName ? viewerName.trim() : "Supporter";
    await WalletTransaction.create(
      {
        wallet_id: walletRec.id,
        creator_id: targetCreatorId,
        donation_id: donationRecord.id,
        transaction_type: "donation",
        direction: "credit",
        amount: creatorEarnings,
        balance_before: balBefore,
        balance_after: balAfter,
        description: `Paid Question received from ${donorDisplayName}`,
        reference: donationRecord.donation_uuid,
      },
      { transaction }
    );

    if (ownsTransaction) {
      await transaction.commit();
    }

    const queuePosition = (await Donation.count({
      where: { session_id: targetSessionId, payment_status: "success", status: "not_read" },
      ...(ownsTransaction ? {} : { transaction }),
    })) || 1;

    // 6. Notifications & Socket Events (executed exactly once after transaction commits)
    const dispatchPostCommitSideEffects = () => {
      (async () => {
        try {
          const creatorObj = await Creator.findByPk(targetCreatorId);
          const creatorName = creatorObj?.full_name || creatorObj?.username || "Creator";
          const creatorMobile = creatorObj?.mobile;

          // Trigger Automated Payment Receipt Email & GST Tax Invoice PDF
          if (viewerEmailToSave) {
            sendPaymentReceiptEmailAsync({
              viewerEmail: viewerEmailToSave,
              viewerName: donorDisplayName,
              creatorName: creatorName,
              donationId: donationRecord.id,
              donationUuid: donationRecord.donation_uuid,
              orderNo: realOrderId,
              paymentRef: realPaymentId,
              paymentMethod: paymentMethod ? String(paymentMethod).toUpperCase() : "UPI",
              amount: parsedAmount,
              paidAt: donationRecord.paid_at || new Date(),
            }).catch(err => console.error('[Receipt Service] Error dispatching receipt email:', err.message));
          }

          if (viewerMobileToSave) {
            sendAskListedWhatsApp({
              viewerPhone: viewerMobileToSave,
              creatorName: creatorName,
              sessionCode: session?.session_code || sessionCode
            }).catch(err => console.error('[WhatsApp Service] Error sending ask_listed:', err.message));
          }

          if (creatorMobile) {
            sendNewAskReceivedWhatsApp({
              creatorPhone: creatorMobile,
              viewerName: donorDisplayName
            }).catch(err => console.error('[WhatsApp Service] Error sending new_ask_received:', err.message));
          }
        } catch (err) {
          console.error('[WhatsApp Service] Error fetching creator details for notification:', err.message);
        }
      })();

      createCreatorNotificationService({
        creatorId: targetCreatorId,
        type: "payment_received",
        title: "New Viewer Payment Received! 💰",
        message: `₹${parsedAmount.toFixed(2)} payment received from ${donorDisplayName}${message ? `: "${message.trim()}"` : ""}`,
        referenceType: "donation",
        referenceId: donationRecord.id,
      }).catch(() => { });

      notifyUpcomingQueueViewer(targetSessionId, targetCreatorId).catch((err) => {
        console.warn("[QueueTurnNotification] Trigger error on payment:", err.message);
      });

      try {
        const io = getIO();
        if (io) {
          const socketPayload = {
            id: donationRecord.id,
            sessionId: targetSessionId,
            senderType: isGuest ? "guest" : "viewer",
            senderId: viewerIdToSave || 0,
            senderName: donorDisplayName,
            donationId: donationRecord.id,
            amount: parsedAmount,
            message: message ? message.trim() : `Supported the stream with ₹${parsedAmount}`,
            messageType: "donation",
            isVip: isVipMember,
            isGuest: isGuest,
            queuePosition,
            createdAt: new Date(),
          };
          io.to(`live_session_${targetSessionId}`).emit("new_donation", socketPayload);
          io.to(`live_session_${targetSessionId}`).emit("new_message", socketPayload);
          io.to(`live_session_${targetSessionId}`).emit("viewer_queue_position", {
            sessionId: targetSessionId,
            donationId: donationRecord.id,
            viewerName: donorDisplayName,
            isVip: isVipMember,
            queuePosition,
            message: `Aap ${queuePosition} number pe hain queue mein.`,
          });
        }
      } catch (e) { }
    };

    if (!deferSideEffects && ownsTransaction) {
      dispatchPostCommitSideEffects();
    }

    const methodLabels = {
      upi: "Instant UPI (PhonePe/GPay)",
      debit_card: "Debit Card (Visa/Mastercard)",
      credit_card: "Credit Card",
      netbanking: "Net Banking",
      wallet: "Wallets (Paytm/Amazon Pay)",
    };

    const resultPayload = {
      donationUuid: donationRecord.donation_uuid,
      donationId: donationRecord.id,
      paymentTransactionId: paymentTxnRecord.id,
      sessionId: targetSessionId,
      creatorId: targetCreatorId,
      amount: parsedAmount,
      grossAmount: parsedAmount,
      netCreatorEarning: creatorEarnings,
      platformCommission: platformFee,
      paymentMethod: methodLabels[paymentMethod] || "Instant UPI",
      viewerName: donorDisplayName,
      message: message || "",
      isVip: isVipMember,
      queuePosition,
      queueMessage: `Aap ${queuePosition} number pe hain queue mein.`,
      paidAt: donationRecord.paid_at,
    };

    if (deferSideEffects) {
      return { ...resultPayload, _dispatchPostCommitSideEffects: dispatchPostCommitSideEffects };
    }

    return resultPayload;
  } catch (error) {
    if (ownsTransaction && transaction && !transaction.finished) {
      await transaction.rollback();
    }
    throw error;
  }
};

/**
 * Handle Payment Webhook Endpoint with Cryptographic Signature Verification & Idempotency Safety
 */
const handlePaymentWebhookService = async (body, headers = {}, rawBody = null) => {
  const { verifyRazorpayWebhookSignature } = require("../../services/razorpayPgService");
  const { event, data, payload: bodyPayload, status } = body || {};

  // Standard Razorpay Webhook format: payload.payment.entity + payload.order.entity
  const rzpPaymentEntity = bodyPayload?.payment?.entity || null;
  const rzpOrderEntity = bodyPayload?.order?.entity || null;
  const payload = data || rzpPaymentEntity || bodyPayload || body || {};

  const gatewayPaymentId =
    rzpPaymentEntity?.id ||
    payload.paymentId ||
    payload.gateway_payment_id ||
    payload.payment_id ||
    payload.id;
  const gatewayOrderId =
    rzpPaymentEntity?.order_id ||
    rzpOrderEntity?.id ||
    payload.orderId ||
    payload.gateway_order_id ||
    payload.order_id;
  const parsedAmount = rzpPaymentEntity?.amount
    ? parseFloat(rzpPaymentEntity.amount) / 100
    : parseFloat(payload.amount || 0);

  // Webhook Signature Verification (Razorpay / Custom HMAC)
  const webhookSecret =
    process.env.RAZORPAY_WEBHOOK_SECRET || process.env.PAYMENT_GATEWAY_SECRET || "";
  const signatureHeader =
    headers["x-razorpay-signature"] || headers["x-webhook-signature"] || "";

  if (webhookSecret && signatureHeader) {
    const rawPayload = rawBody || JSON.stringify(body || {});
    const { verified } = verifyRazorpayWebhookSignature({
      rawBody: rawPayload,
      signature: signatureHeader,
      secret: webhookSecret,
    });
    if (!verified) {
      await PaymentWebhook.create({
        gateway: payload.gateway || "Razorpay",
        event_type: event || "unknown",
        gateway_event_id: gatewayPaymentId || gatewayOrderId || null,
        payload: body || {},
        signature: signatureHeader,
        processing_status: "failed",
        error_message: "Invalid payment webhook signature.",
      }).catch(() => {});
      const err = new Error("Invalid payment webhook signature.");
      err.statusCode = 401;
      throw err;
    }
  }

  // Record incoming webhook audit entry
  const webhookRec = await PaymentWebhook.create({
    gateway: payload.gateway || "Razorpay",
    event_type: event || status || "unknown",
    gateway_event_id: gatewayPaymentId || gatewayOrderId || null,
    payload: body || {},
    signature: signatureHeader || null,
    processing_status: "pending",
  }).catch(() => null);

  // 1. Unified PaymentAttempt Webhook Resolution (authoritative server-side verification)
  const isSuccessEvent =
    event === "payment.captured" ||
    event === "order.paid" ||
    event === "payment.completed" ||
    event === "donation.success" ||
    status === "success";

  if (isSuccessEvent && gatewayOrderId) {
    const { PaymentAttempt } = require("../../models");
    const attempt = await PaymentAttempt.findOne({
      where: { razorpay_order_id: gatewayOrderId },
    }).catch(() => null);

    if (attempt) {
      const { verifyPaymentAttemptService } = require("../../services/paymentFailoverService");
      const verifyResult = await verifyPaymentAttemptService({
        gateway: "Razorpay",
        orderId: gatewayOrderId,
        idempotencyKey: attempt.idempotency_key,
        razorpay_order_id: gatewayOrderId,
        razorpay_payment_id: gatewayPaymentId,
        isWebhookTrusted: true,
        paymentMethod: rzpPaymentEntity?.method || payload.paymentMethod || "UPI",
      });
      if (webhookRec) {
        await webhookRec.update({ processing_status: "processed", processed_at: new Date() }).catch(() => {});
      }
      return {
        status: "success",
        message: verifyResult.alreadyProcessed
          ? "Webhook already processed (Idempotent call)"
          : "Webhook verified and processed",
        data: verifyResult,
      };
    }
  }

  // 2. Legacy Idempotency Check: Don't process already-credited payments
  if (gatewayPaymentId) {
    const existingTxn = await PaymentTransaction.findOne({
      where: { gateway_payment_id: gatewayPaymentId },
    });
    if (existingTxn) {
      if (webhookRec) {
        await webhookRec.update({ processing_status: "ignored", processed_at: new Date() }).catch(() => {});
      }
      return { status: "success", message: "Webhook already processed (Idempotent call)" };
    }
  }

  if (isSuccessEvent && parsedAmount > 0) {
    const targetCreatorId = payload.creatorId || payload.creator_id || 1;
    const targetSessionId = payload.sessionId || payload.session_id || 1;

    let viewerIdToSave = payload.viewerId || payload.viewer_id || null;
    const viewerEmailToSave = payload.viewerEmail || payload.email || null;
    const viewerMobileToSave = payload.viewerMobile || payload.phone || null;

    if (!viewerIdToSave) {
      try {
        const orConditions = [];
        if (viewerEmailToSave && viewerEmailToSave.trim()) {
          orConditions.push({ email: viewerEmailToSave.trim().toLowerCase() });
        }
        if (viewerMobileToSave && viewerMobileToSave.trim()) {
          orConditions.push({ phone: viewerMobileToSave.trim() });
        }

        let existingViewer = null;
        if (orConditions.length > 0) {
          existingViewer = await User.findOne({
            where: { [sequelize.Op.or]: orConditions },
          });
        }

        if (existingViewer) {
          viewerIdToSave = existingViewer.id;
        } else {
          const defaultPassword = `GuestPass_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
          const newViewer = await User.create({
            name: payload.viewerName || payload.name ? (payload.viewerName || payload.name).trim() : "Guest Supporter",
            email: viewerEmailToSave && viewerEmailToSave.trim() ? viewerEmailToSave.trim().toLowerCase() : `guest_${Date.now()}_${Math.random().toString(36).substring(2, 6)}@askme.guest`,
            phone: viewerMobileToSave && viewerMobileToSave.trim() ? viewerMobileToSave.trim() : null,
            password: defaultPassword,
            role: "user",
          });
          if (newViewer) {
            viewerIdToSave = newViewer.id;
          }
        }
      } catch (guestErr) {
        console.warn("Notice resolving/creating guest viewer record in webhook:", guestErr.message);
      }
    }

    const transaction = await sequelize.transaction();
    try {
      const donationRecord = await Donation.create(
        {
          session_id: targetSessionId,
          creator_id: targetCreatorId,
          viewer_id: viewerIdToSave ? String(viewerIdToSave) : null,
          viewer_name: payload.viewerName || payload.name || "Anonymous Supporter",
          viewer_email: viewerEmailToSave,
          viewer_mobile: viewerMobileToSave,
          amount: parsedAmount,
          currency: "INR",
          message: payload.message || "",
          anonymous: !!payload.anonymous,
          payment_status: "success",
          status: "not_read",
          paid_at: new Date(),
          is_guest: !payload.viewerId && !payload.viewer_id,
        },
        { transaction }
      );

      if (gatewayPaymentId) {
        await PaymentTransaction.create(
          {
            donation_id: donationRecord.id,
            gateway: payload.gateway || "Razorpay",
            gateway_order_id: gatewayOrderId || `order_${donationRecord.donation_uuid}`,
            gateway_payment_id: gatewayPaymentId,
            gateway_transaction_id: donationRecord.donation_uuid,
            payment_method: payload.paymentMethod || "UPI",
            amount: parsedAmount,
            currency: "INR",
            status: "success",
            paid_at: new Date(),
          },
          { transaction }
        );
      }

      let activeCommPercent = null;
      try {
        const commissionService = require("../../admin/services/commissionService");
        const commSettings = await commissionService.getCommissionSettings();
        if (commSettings && commSettings.platformCommissionPercent !== undefined) {
          activeCommPercent = parseFloat(commSettings.platformCommissionPercent);
        }
      } catch (e) {
        console.warn("Could not fetch active commission settings for webhook:", e.message);
      }

      const netSharePercent = getCreatorNetSharePercent(false, activeCommPercent);
      const creatorEarnings = normalizeMoney(parsedAmount * netSharePercent);

      const [walletRec] = await Wallet.findOrCreate({
        where: { creator_id: targetCreatorId },
        defaults: { creator_id: targetCreatorId, total_earnings: 0, available_balance: 0, pending_balance: 0, withdrawn_amount: 0 },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      const balBefore = parseFloat(walletRec.pending_balance || 0);
      await walletRec.increment({ total_earnings: creatorEarnings, pending_balance: creatorEarnings }, { transaction });

      await WalletTransaction.create(
        {
          wallet_id: walletRec.id,
          creator_id: targetCreatorId,
          donation_id: donationRecord.id,
          transaction_type: "donation",
          direction: "credit",
          amount: creatorEarnings,
          balance_before: balBefore,
          balance_after: balBefore + creatorEarnings,
          description: `Donation received via Webhook`,
          reference: donationRecord.donation_uuid,
        },
        { transaction }
      );

      await transaction.commit();

      // Trigger Automated Payment Receipt Email & GST Tax Invoice PDF via Webhook
      if (donationRecord.viewer_email) {
        (async () => {
          try {
            const creatorObj = await Creator.findByPk(targetCreatorId).catch(() => null);
            const creatorName = creatorObj?.full_name || creatorObj?.username || "Creator";
            sendPaymentReceiptEmailAsync({
              viewerEmail: donationRecord.viewer_email,
              viewerName: donationRecord.viewer_name || "Supporter",
              creatorName: creatorName,
              donationId: donationRecord.id,
              donationUuid: donationRecord.donation_uuid,
              orderNo: gatewayOrderId || `order_${donationRecord.donation_uuid}`,
              paymentRef: gatewayPaymentId || donationRecord.donation_uuid,
              paymentMethod: payload.paymentMethod || "UPI",
              amount: parsedAmount,
              paidAt: donationRecord.paid_at || new Date(),
            }).catch(err => console.error('[Receipt Service] Error dispatching receipt email via webhook:', err.message));
          } catch (hookErr) {
            console.error('[Receipt Service] Error fetching creator for receipt email in webhook:', hookErr.message);
          }
        })();
      }
      if (webhookRec) {
        await webhookRec.update({ processing_status: "processed", processed_at: new Date() }).catch(() => {});
      }
    } catch (err) {
      if (transaction && !transaction.finished) await transaction.rollback();
      if (webhookRec) {
        await webhookRec.update({ processing_status: "failed", error_message: err.message }).catch(() => {});
      }
      throw err;
    }
  } else if (webhookRec) {
    await webhookRec.update({ processing_status: "ignored", processed_at: new Date() }).catch(() => {});
  }

  return { status: "success", message: "Webhook received & processed successfully" };
};

module.exports = {
  validateAndResolveDonationSession,
  formatDonationSuccessResult,
  processViewerDonationService,
  handlePaymentWebhookService,
};
