const https = require('https');
const crypto = require('crypto');
const dotenv = require('dotenv');
dotenv.config();

const { DonationSession, QrCode, Donation, PaymentTransaction, PaymentWebhook, PaymentAttempt } = require('../models');
const { processViewerDonationService } = require('../creator/services/paymentService');

// In-memory store for pending Cashfree payment orders
const cashfreePendingOrders = new Map();

let testCashfreeRequestHandler = null;

/**
 * Override Cashfree HTTPS calls inside local automated tests.
 */
const setCashfreeRequestHandlerForTests = (handler) => {
  testCashfreeRequestHandler = typeof handler === 'function' ? handler : null;
};

/**
 * Helper to execute HTTP Requests to Cashfree Payment Gateway (PG) API v3
 */
const callCashfreePgAPI = (path, payload = null, method = 'POST', timeoutMs = 8000) => {
  if (testCashfreeRequestHandler) {
    return Promise.resolve(testCashfreeRequestHandler(path, payload, method, timeoutMs));
  }

  const clientId = process.env.CASHFREE_PAYMENT_CLIENT_ID || process.env.CASHFREE_CLIENT_ID || '';
  const clientSecret = process.env.CASHFREE_PAYMENT_CLIENT_SECRET || process.env.CASHFREE_CLIENT_SECRET || '';
  const envMode = (process.env.CASHFREE_PAYMENT_ENV || process.env.CASHFREE_ENV || 'sandbox').toLowerCase();
  let apiVersion = process.env.CASHFREE_PAYMENT_API_VERSION || '2023-08-01';
  if (apiVersion === '2026-01-01' || !apiVersion.startsWith('202')) {
    apiVersion = '2023-08-01';
  }

  const isProd = envMode === 'production' || envMode === 'prod';
  const hostname = isProd ? 'api.cashfree.com' : 'sandbox.cashfree.com';

  const postData = payload ? JSON.stringify(payload) : '';

  const headers = {
    'x-client-id': clientId,
    'x-client-secret': clientSecret,
    'x-api-version': apiVersion,
    'Content-Type': 'application/json',
  };

  if (postData) {
    headers['Content-Length'] = Buffer.byteLength(postData);
  }

  const options = {
    hostname,
    port: 443,
    path: `/pg${path}`,
    method,
    headers,
  };

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          finish({ statusCode: res.statusCode, data: parsed });
        } catch (e) {
          finish({ statusCode: res.statusCode, rawBody: body });
        }
      });
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Cashfree request timeout after ${timeoutMs}ms`));
    });

    req.on('error', (err) => {
      finish({ statusCode: 500, error: err.message });
    });

    if (postData) {
      req.write(postData);
    }
    req.end();
  });
};

/**
 * Create a Cashfree PG order & return { orderId, paymentSessionId, environment }.
 */
const createCashfreeGatewayOrder = async ({
  orderId,
  amount,
  customerId,
  viewerName,
  viewerEmail,
  viewerPhone,
  orderNote,
}) => {
  const clientId = process.env.CASHFREE_PAYMENT_CLIENT_ID || process.env.CASHFREE_CLIENT_ID || '';
  const envMode = (process.env.CASHFREE_PAYMENT_ENV || process.env.CASHFREE_ENV || 'sandbox').toLowerCase();
  const isProd = envMode === 'production' || envMode === 'prod';

  const cleanPhone = (phone) => {
    if (!phone) return '9999999999';
    const digits = String(phone).replace(/\D/g, '');
    return digits.length >= 10 ? digits.slice(-10) : '9999999999';
  };
  const cleanEmail = (email) => {
    if (email && String(email).includes('@')) return String(email).trim();
    return 'supporter@askme.live';
  };

  const orderPayload = {
    order_id: orderId,
    order_amount: Number(amount),
    order_currency: 'INR',
    customer_details: {
      customer_id: String(customerId || `cust_${Date.now()}`),
      customer_name: viewerName && String(viewerName).trim() ? String(viewerName).trim() : 'Supporter',
      customer_email: cleanEmail(viewerEmail),
      customer_phone: cleanPhone(viewerPhone),
    },
    order_note: orderNote || 'AskMe Paid Question',
  };

  let paymentSessionId = '';
  if (clientId || testCashfreeRequestHandler) {
    const pgRes = await callCashfreePgAPI('/orders', orderPayload, 'POST');
    if ((pgRes.statusCode === 200 || pgRes.statusCode === 201) && pgRes.data && pgRes.data.payment_session_id) {
      paymentSessionId = pgRes.data.payment_session_id;
    } else {
      console.error('[Cashfree PG Order Error]', pgRes.statusCode, pgRes.data || pgRes.rawBody);
      const errorMessage = pgRes.data?.message || pgRes.data?.error || pgRes.error || `Cashfree order creation failed with status ${pgRes.statusCode}`;
      const err = new Error(errorMessage);
      err.statusCode = pgRes.statusCode >= 400 && pgRes.statusCode < 600 ? pgRes.statusCode : 500;
      throw err;
    }
  } else {
    const err = new Error('Cashfree payment credentials are not configured.');
    err.statusCode = 500;
    throw err;
  }

  return {
    orderId,
    paymentSessionId,
    environment: isProd ? 'production' : 'sandbox',
  };
};

/**
 * Inspect authoritative Cashfree order & payment status.
 */
const inspectCashfreeOrderStatus = async (orderId) => {
  const clientId = process.env.CASHFREE_PAYMENT_CLIENT_ID || process.env.CASHFREE_CLIENT_ID || '';
  if (!clientId && !testCashfreeRequestHandler) {
    return { status: 'unconfirmed_error', reason: 'Cashfree credentials are not configured.' };
  }

  const [paymentsRes, orderRes] = await Promise.all([
    callCashfreePgAPI(`/orders/${encodeURIComponent(orderId)}/payments`, null, 'GET'),
    callCashfreePgAPI(`/orders/${encodeURIComponent(orderId)}`, null, 'GET'),
  ]);

  if (paymentsRes.statusCode >= 500 && orderRes.statusCode >= 500) {
    return { status: 'unconfirmed_error', reason: paymentsRes.error || orderRes.error || 'Cashfree API unavailable.' };
  }

  const payments = Array.isArray(paymentsRes.data) ? paymentsRes.data : [];
  const successPayment = payments.find((p) => p && p.payment_status === 'SUCCESS');
  if (successPayment || orderRes.data?.order_status === 'PAID') {
    const refPayment = successPayment || payments[0] || {};
    return {
      status: 'paid',
      gatewayPaymentId: refPayment.cf_payment_id ? String(refPayment.cf_payment_id) : `cf_pay_${orderId}`,
      paymentMethod: refPayment.payment_group || 'UPI',
      orderStatus: orderRes.data?.order_status || 'PAID',
      raw: successPayment || orderRes.data,
    };
  }

  const pendingPayment = payments.find(
    (p) => p && (p.payment_status === 'PENDING' || p.payment_status === 'NOT_ATTEMPTED')
  );
  if (pendingPayment) {
    return {
      status: 'pending',
      gatewayPaymentId: pendingPayment.cf_payment_id ? String(pendingPayment.cf_payment_id) : null,
      paymentMethod: pendingPayment.payment_group || 'UPI',
      orderStatus: orderRes.data?.order_status || 'ACTIVE',
    };
  }

  const orderStatus = String(orderRes.data?.order_status || '').toUpperCase();
  if (orderStatus === 'EXPIRED' || orderStatus === 'TERMINATED' || orderStatus === 'CANCELLED') {
    return { status: 'failed', orderStatus };
  }

  if (payments.length > 0 && payments.every((p) => ['FAILED', 'CANCELLED', 'USER_DROPPED', 'VOID'].includes(p.payment_status))) {
    return { status: 'failed', orderStatus: orderStatus || 'FAILED' };
  }

  return { status: 'unpaid', orderStatus: orderStatus || 'ACTIVE' };
};

const verifyCashfreeWebhookSignature = ({ rawBody, timestamp, signature }) => {
  const secret = String(
    process.env.CASHFREE_WEBHOOK_SECRET || process.env.CASHFREE_PAYMENT_CLIENT_SECRET || ''
  ).trim();
  if (!secret) return { verified: false, secretConfigured: false };
  if (!rawBody || !timestamp || !signature) return { verified: false, secretConfigured: true };

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}${rawBody}`)
    .digest('base64');

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature).trim(), 'utf8');
  if (a.length !== b.length) return { verified: false, secretConfigured: true };
  return { verified: crypto.timingSafeEqual(a, b), secretConfigured: true };
};

/**
 * Create Cashfree Payment Order
 */
const createCashfreeOrderService = async (data, authenticatedUser = null) => {
  const {
    sessionCode,
    sessionId,
    creatorId,
    amount,
    viewerName,
    viewerEmail,
    viewerPhone,
    message,
    anonymous,
    agreedToConsent,
    idempotencyKey,
    verificationToken,
    viewerId,
  } = data;

  const parsedAmount = parseFloat(amount || 0);
  if (isNaN(parsedAmount) || parsedAmount < 1) {
    const err = new Error('Minimum donation amount is ₹1.');
    err.statusCode = 400;
    throw err;
  }
  if (parsedAmount > 99999) {
    const err = new Error('Maximum donation amount is ₹99,999.');
    err.statusCode = 400;
    throw err;
  }

  // Check live session validity
  let session = null;
  if (sessionId) {
    session = await DonationSession.findByPk(sessionId, {
      include: [{ model: QrCode, as: 'qrCode', required: false }],
    });
  } else if (sessionCode) {
    session = await DonationSession.findOne({
      where: { session_code: sessionCode },
      include: [{ model: QrCode, as: 'qrCode', required: false }],
    });
  }

  if (session && session.status !== 'active') {
    const err = new Error('This Live Donation Session has ended. New payments are no longer accepted.');
    err.statusCode = 400;
    throw err;
  }

  const targetCreatorId = creatorId || session?.creator_id;
  const targetSessionId = session?.id || sessionId;

  const orderId = `cf_order_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const clientId = process.env.CASHFREE_PAYMENT_CLIENT_ID || process.env.CASHFREE_CLIENT_ID || '';
  const envMode = (process.env.CASHFREE_PAYMENT_ENV || process.env.CASHFREE_ENV || 'sandbox').toLowerCase();
  const isProd = envMode === 'production' || envMode === 'prod';

  // Sanitize customer details for Cashfree API requirements
  const cleanPhone = (phone) => {
    if (!phone) return '9999999999';
    const digits = String(phone).replace(/\D/g, '');
    return digits.length >= 10 ? digits.slice(-10) : '9999999999';
  };
  const cleanEmail = (email) => {
    if (email && String(email).includes('@')) return String(email).trim();
    return 'supporter@askme.live';
  };

  const orderPayload = {
    order_id: orderId,
    order_amount: parsedAmount,
    order_currency: 'INR',
    customer_details: {
      customer_id: `cust_${authenticatedUser?.id || viewerId || Date.now()}`,
      customer_name: viewerName && String(viewerName).trim() ? String(viewerName).trim() : 'Supporter',
      customer_email: cleanEmail(viewerEmail),
      customer_phone: cleanPhone(viewerPhone),
    },
    order_note: `AskMe Question for Session ${sessionCode || targetSessionId}`,
  };

  let paymentSessionId = '';

  if (clientId) {
    const pgRes = await callCashfreePgAPI('/orders', orderPayload, 'POST');
    if ((pgRes.statusCode === 200 || pgRes.statusCode === 201) && pgRes.data && pgRes.data.payment_session_id) {
      paymentSessionId = pgRes.data.payment_session_id;
    } else {
      console.error('[Cashfree PG Order Error]', pgRes.statusCode, pgRes.data || pgRes.rawBody);
      const errorMessage = pgRes.data?.message || pgRes.data?.error || `Cashfree order creation failed with status ${pgRes.statusCode}`;
      const err = new Error(errorMessage);
      err.statusCode = pgRes.statusCode >= 400 && pgRes.statusCode < 600 ? pgRes.statusCode : 500;
      throw err;
    }
  } else {
    paymentSessionId = `cf_session_mock_${Date.now()}`;
  }

  // Cache pending order details for verification
  cashfreePendingOrders.set(orderId, {
    orderId,
    paymentSessionId,
    idempotencyKey,
    verificationToken,
    sessionCode,
    sessionId: targetSessionId,
    creatorId: targetCreatorId,
    amount: parsedAmount,
    viewerName,
    viewerEmail,
    viewerPhone,
    message,
    anonymous: !!anonymous,
    agreedToConsent: !!agreedToConsent,
    viewerId: authenticatedUser?.id || viewerId || null,
    createdAt: Date.now(),
  });

  return {
    orderId,
    paymentSessionId,
    environment: isProd ? 'production' : 'sandbox',
  };
};

/**
 * Verify Cashfree Payment Order & Process Donation (Idempotent)
 */
const verifyCashfreeOrderService = async (data) => {
  const { orderId, verificationToken } = data;

  if (!orderId) {
    const err = new Error('Order ID is required for verification.');
    err.statusCode = 400;
    throw err;
  }

  // 1. Idempotency Check: Return existing successful donation if already processed
  const existingTxn = await PaymentTransaction.findOne({
    where: { gateway: 'Cashfree', gateway_order_id: orderId },
  });

  if (existingTxn) {
    const existingDonation = await Donation.findByPk(existingTxn.donation_id);
    return {
      paymentStatus: 'success',
      result: {
        donationUuid: existingDonation?.donation_uuid,
        donationId: existingDonation?.id,
        sessionId: existingDonation?.session_id,
        creatorId: existingDonation?.creator_id,
        amount: parseFloat(existingDonation?.amount || 0),
        viewerName: existingDonation?.viewer_name,
        message: existingDonation?.message,
        paidAt: existingDonation?.paid_at,
      },
    };
  }

  // 2. Fetch order attempt metadata from cache
  const pendingData = cashfreePendingOrders.get(orderId);
  const clientId = process.env.CASHFREE_PAYMENT_CLIENT_ID || process.env.CASHFREE_CLIENT_ID || '';

  let cfPaymentStatus = 'SUCCESS';
  let gatewayPaymentId = `cf_pay_${orderId}`;
  let paymentGroup = 'UPI';

  if (clientId) {
    const pgRes = await callCashfreePgAPI(`/orders/${orderId}/payments`, null, 'GET');
    if (pgRes.statusCode === 200 && Array.isArray(pgRes.data) && pgRes.data.length > 0) {
      const latestPayment = pgRes.data[0];
      cfPaymentStatus = latestPayment.payment_status || 'SUCCESS';
      if (latestPayment.cf_payment_id) {
        gatewayPaymentId = String(latestPayment.cf_payment_id);
      }
      if (latestPayment.payment_group) {
        paymentGroup = latestPayment.payment_group;
      }
    } else if (pgRes.statusCode === 200 && pgRes.data && pgRes.data.order_status) {
      if (pgRes.data.order_status === 'PAID') {
        cfPaymentStatus = 'SUCCESS';
      } else if (pgRes.data.order_status === 'EXPIRED') {
        cfPaymentStatus = 'FAILED';
      } else {
        cfPaymentStatus = 'PENDING';
      }
    }
  }

  if (cfPaymentStatus === 'PENDING') {
    return { paymentStatus: 'pending', hasPendingPayment: true };
  }

  if (cfPaymentStatus === 'FAILED' || cfPaymentStatus === 'CANCELLED' || cfPaymentStatus === 'USER_DROPPED') {
    return { paymentStatus: 'failed' };
  }

  // 3. Process viewer donation & wallet credit idempotently
  const donationPayload = {
    sessionCode: pendingData?.sessionCode,
    sessionId: pendingData?.sessionId,
    creatorId: pendingData?.creatorId,
    amount: pendingData?.amount || 100,
    viewerName: pendingData?.viewerName,
    viewerEmail: pendingData?.viewerEmail,
    viewerMobile: pendingData?.viewerPhone,
    message: pendingData?.message,
    anonymous: pendingData?.anonymous,
    paymentMethod: paymentGroup,
    gateway: 'Cashfree',
    gatewayOrderId: orderId,
    gatewayPaymentId: gatewayPaymentId,
    viewerId: pendingData?.viewerId,
  };

  const result = await processViewerDonationService(donationPayload, null);

  // Clear cache
  cashfreePendingOrders.delete(orderId);

  return {
    paymentStatus: 'success',
    result,
  };
};

/**
 * Handle Cashfree Webhook with Cryptographic Signature Verification & Idempotency
 */
const handleCashfreeWebhookService = async (body, headers = {}, rawBody = null) => {
  const payload = body?.data || body || {};
  const orderId = payload?.order?.order_id || payload?.order_id;
  const paymentStatus = payload?.payment?.payment_status || payload?.payment_status;
  const signatureHeader = headers['x-webhook-signature'] || '';
  const timestampHeader = headers['x-webhook-timestamp'] || '';

  if (signatureHeader && timestampHeader) {
    const { verified, secretConfigured } = verifyCashfreeWebhookSignature({
      rawBody: rawBody || JSON.stringify(body || {}),
      timestamp: timestampHeader,
      signature: signatureHeader,
    });
    if (secretConfigured && !verified) {
      await PaymentWebhook.create({
        gateway: 'Cashfree',
        event_type: body?.type || body?.event || 'unknown',
        gateway_event_id: orderId || null,
        payload: body || {},
        signature: signatureHeader,
        processing_status: 'failed',
        error_message: 'Invalid Cashfree webhook signature.',
      }).catch(() => {});
      const err = new Error('Invalid Cashfree webhook signature.');
      err.statusCode = 401;
      throw err;
    }
  }

  const webhookRec = await PaymentWebhook.create({
    gateway: 'Cashfree',
    event_type: body?.type || body?.event || paymentStatus || 'unknown',
    gateway_event_id: orderId || null,
    payload: body || {},
    signature: signatureHeader || null,
    processing_status: 'pending',
  }).catch(() => null);

  if (orderId && (paymentStatus === 'SUCCESS' || body?.event === 'PAYMENT_SUCCESS_WEBHOOK' || body?.type === 'PAYMENT_SUCCESS_WEBHOOK')) {
    try {
      // Prefer unified PaymentAttempt verification when order belongs to failover flow
      const attempt = await PaymentAttempt.findOne({ where: { cashfree_order_id: orderId } }).catch(() => null);
      if (attempt) {
        const { verifyPaymentAttemptService } = require('./paymentFailoverService');
        await verifyPaymentAttemptService({
          gateway: 'Cashfree',
          orderId,
          idempotencyKey: attempt.idempotency_key,
          isWebhookTrusted: true,
        });
      } else {
        await verifyCashfreeOrderService({ orderId });
      }
      if (webhookRec) {
        await webhookRec.update({ processing_status: 'processed', processed_at: new Date() }).catch(() => {});
      }
    } catch (err) {
      console.error('[Cashfree Webhook] Error:', err.message);
      if (webhookRec) {
        await webhookRec.update({ processing_status: 'failed', error_message: err.message }).catch(() => {});
      }
    }
  } else if (webhookRec) {
    await webhookRec.update({ processing_status: 'ignored', processed_at: new Date() }).catch(() => {});
  }

  return { status: 'OK' };
};

module.exports = {
  setCashfreeRequestHandlerForTests,
  callCashfreePgAPI,
  createCashfreeGatewayOrder,
  inspectCashfreeOrderStatus,
  verifyCashfreeWebhookSignature,
  createCashfreeOrderService,
  verifyCashfreeOrderService,
  handleCashfreeWebhookService,
};
