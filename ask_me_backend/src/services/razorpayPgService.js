const https = require("https");
const crypto = require("crypto");

let testRequestHandler = null;

/**
 * Override Razorpay HTTPS calls inside local automated tests.
 */
const setRazorpayRequestHandlerForTests = (handler) => {
  testRequestHandler = typeof handler === "function" ? handler : null;
};

const getRazorpayCredentials = () => ({
  keyId: String(process.env.RAZORPAY_KEY_ID || "").trim(),
  keySecret: String(process.env.RAZORPAY_KEY_SECRET || "").trim(),
  webhookSecret: String(
    process.env.RAZORPAY_WEBHOOK_SECRET || process.env.PAYMENT_GATEWAY_SECRET || ""
  ).trim(),
});

const safeTimingEqualHex = (expectedHex, providedHex) => {
  if (!expectedHex || !providedHex) return false;
  const a = Buffer.from(String(expectedHex).trim(), "utf8");
  const b = Buffer.from(String(providedHex).trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

/**
 * Low-level Razorpay REST API client (Basic Auth + hard timeout).
 */
const callRazorpayAPI = (endpointPath, payload = null, method = "POST", timeoutMs = 7000) => {
  if (String(process.env.RAZORPAY_FAILOVER_SIMULATE_DOWN || "").toLowerCase() === "true") {
    return Promise.resolve({
      statusCode: 503,
      networkError: true,
      timedOut: false,
      error: "Simulated Razorpay service unavailable (ECONNREFUSED)",
    });
  }

  if (testRequestHandler) {
    return Promise.resolve(testRequestHandler(endpointPath, payload, method, timeoutMs));
  }

  const { keyId, keySecret } = getRazorpayCredentials();
  if (!keyId || !keySecret) {
    return Promise.resolve({
      statusCode: 503,
      cleanConfigError: true,
      error: "Razorpay API credentials are not configured.",
    });
  }

  const postData = payload ? JSON.stringify(payload) : "";
  const authHeader = "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");

  const headers = {
    Authorization: authHeader,
    Accept: "application/json",
  };
  if (postData) {
    headers["Content-Type"] = "application/json";
    headers["Content-Length"] = Buffer.byteLength(postData);
  }

  const options = {
    hostname: "api.razorpay.com",
    port: 443,
    path: `/v1${endpointPath}`,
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
      let body = "";
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => {
        try {
          finish({ statusCode: res.statusCode, data: body ? JSON.parse(body) : {} });
        } catch (_parseErr) {
          finish({ statusCode: res.statusCode, rawBody: body });
        }
      });
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Razorpay request timeout after ${timeoutMs}ms`));
    });

    req.on("error", (err) => {
      const msg = String(err?.message || "Razorpay network error");
      const code = String(err?.code || "");
      const isConnectFailure =
        code === "ECONNREFUSED" ||
        code === "ENOTFOUND" ||
        code === "EAI_AGAIN" ||
        code === "EHOSTUNREACH" ||
        code === "ENETUNREACH";
      const isTimeout = /timeout/i.test(msg) || code === "ETIMEDOUT";
      finish({
        statusCode: 503,
        networkError: true,
        connectFailedBeforeSend: isConnectFailure,
        timedOut: isTimeout && !isConnectFailure,
        error: msg,
      });
    });

    if (postData) {
      req.write(postData);
    }
    req.end();
  });
};

/**
 * Attempt to create a Razorpay Order.
 * Distinguishes confirmed pre-payment failure from ambiguous post-connect timeout.
 */
const createRazorpayOrder = async ({
  amountPaise,
  currency = "INR",
  receipt,
  notes = {},
  timeoutMs = 7000,
}) => {
  const res = await callRazorpayAPI(
    "/orders",
    {
      amount: Math.round(Number(amountPaise)),
      currency,
      receipt: String(receipt).slice(0, 40),
      notes,
      payment_capture: 1,
    },
    "POST",
    timeoutMs
  );

  if ((res.statusCode === 200 || res.statusCode === 201) && res.data && res.data.id) {
    return { ok: true, order: res.data };
  }

  const rzpErrDesc =
    res.data?.error?.description ||
    res.data?.message ||
    res.error ||
    `Razorpay order creation failed (HTTP ${res.statusCode || 503})`;

  // If the TCP socket connected and then timed out, an order could theoretically exist on Razorpay
  if (res.timedOut && !res.connectFailedBeforeSend) {
    return {
      ok: false,
      ambiguousTimeout: true,
      cleanPrePaymentFailure: false,
      statusCode: res.statusCode || 504,
      reason: rzpErrDesc,
    };
  }

  return {
    ok: false,
    ambiguousTimeout: false,
    cleanPrePaymentFailure: true,
    statusCode: res.statusCode || 503,
    reason: rzpErrDesc,
  };
};

const fetchRazorpayOrder = async (orderId, timeoutMs = 5000) => {
  return await callRazorpayAPI(`/orders/${encodeURIComponent(orderId)}`, null, "GET", timeoutMs);
};

const fetchRazorpayOrderPayments = async (orderId, timeoutMs = 5000) => {
  return await callRazorpayAPI(
    `/orders/${encodeURIComponent(orderId)}/payments`,
    null,
    "GET",
    timeoutMs
  );
};

const findRazorpayOrderByReceipt = async (receipt, timeoutMs = 4500) => {
  return await callRazorpayAPI(
    `/orders?receipt=${encodeURIComponent(String(receipt).slice(0, 40))}`,
    null,
    "GET",
    timeoutMs
  );
};

/**
 * Verify Razorpay order & payment safety before allowing any gateway failover.
 * Never permits blind switch if payment could be paid, pending, or unverified.
 */
const inspectRazorpayOrderSafety = async (orderId, timeoutMs = 6000) => {
  if (!orderId) {
    return { state: "confirmed_unpaid_no_pending", order: null, payments: [] };
  }

  const [orderRes, paymentsRes] = await Promise.all([
    fetchRazorpayOrder(orderId, timeoutMs),
    fetchRazorpayOrderPayments(orderId, timeoutMs),
  ]);

  if (
    orderRes.networkError ||
    orderRes.cleanConfigError ||
    orderRes.statusCode >= 500 ||
    paymentsRes.networkError ||
    paymentsRes.cleanConfigError ||
    paymentsRes.statusCode >= 500
  ) {
    return {
      state: "unconfirmed_error",
      reason:
        orderRes.error ||
        paymentsRes.error ||
        orderRes.data?.error?.description ||
        paymentsRes.data?.error?.description ||
        "Unable to reach Razorpay to confirm existing order status.",
    };
  }

  if (orderRes.statusCode === 404 || orderRes.statusCode === 400) {
    const code = orderRes.data?.error?.code;
    if (orderRes.statusCode === 404 || code === "BAD_REQUEST_ERROR") {
      return { state: "confirmed_unpaid_no_pending", order: null, payments: [] };
    }
  }

  if (orderRes.statusCode !== 200 || !orderRes.data?.id) {
    return {
      state: "unconfirmed_error",
      reason: orderRes.data?.error?.description || `Unexpected Razorpay status ${orderRes.statusCode}`,
    };
  }

  const order = orderRes.data;
  const payments = Array.isArray(paymentsRes.data?.items) ? paymentsRes.data.items : [];

  const paidPayment = payments.find(
    (p) => p && (p.status === "captured" || p.status === "authorized")
  );
  if (paidPayment || order.status === "paid") {
    return {
      state: "paid",
      order,
      payments,
      payment: paidPayment || payments[0] || null,
    };
  }

  const pendingPayment = payments.find(
    (p) => p && (p.status === "created" || p.status === "pending")
  );
  if (pendingPayment) {
    return {
      state: "pending",
      order,
      payments,
      payment: pendingPayment,
    };
  }

  const hasNonFailedPayment = payments.some((p) => p && p.status !== "failed");
  if (hasNonFailedPayment) {
    return {
      state: "pending",
      order,
      payments,
      payment: payments.find((p) => p.status !== "failed") || null,
    };
  }

  return {
    state: "confirmed_unpaid_no_pending",
    order,
    payments,
  };
};

const verifyRazorpayCheckoutSignature = ({ orderId, paymentId, signature }) => {
  const { keySecret } = getRazorpayCredentials();
  if (!keySecret || !orderId || !paymentId || !signature) return false;
  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  return safeTimingEqualHex(expected, signature);
};

const verifyRazorpayWebhookSignature = ({ rawBody, signature, secret }) => {
  const resolvedSecret = String(secret || getRazorpayCredentials().webhookSecret || "").trim();
  if (!resolvedSecret) return { verified: false, secretConfigured: false };
  if (!rawBody || !signature) return { verified: false, secretConfigured: true };
  const expected = crypto
    .createHmac("sha256", resolvedSecret)
    .update(rawBody)
    .digest("hex");
  return {
    verified: safeTimingEqualHex(expected, signature),
    secretConfigured: true,
  };
};

module.exports = {
  getRazorpayCredentials,
  setRazorpayRequestHandlerForTests,
  callRazorpayAPI,
  createRazorpayOrder,
  fetchRazorpayOrder,
  fetchRazorpayOrderPayments,
  findRazorpayOrderByReceipt,
  inspectRazorpayOrderSafety,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
};
