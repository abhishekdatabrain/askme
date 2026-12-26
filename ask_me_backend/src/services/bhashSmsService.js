const http = require('http');
const https = require('https');

let customHttpHandler = null;

/**
 * Optional test hook for mocking BhashSMS HTTP calls in unit tests.
 */
const setBhashSmsHttpHandlerForTests = (handler) => {
  customHttpHandler = typeof handler === 'function' ? handler : null;
};

/**
 * Validate and normalize Indian 10-digit mobile number.
 */
const normalizeIndianMobile = (phone) => {
  if (!phone) return null;
  let digits = String(phone).replace(/[^0-9]/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return null;
  }
  return digits;
};

/**
 * Mask phone number for safe logging (never log full PII/OTP).
 */
const maskPhone = (tenDigitPhone) => {
  if (!tenDigitPhone || tenDigitPhone.length < 4) return 'XXXXXX';
  return `XXXXXX${tenDigitPhone.slice(-4)}`;
};

/**
 * Build the exact approved DLT SMS text for template FP_AUTH_OTP_5MIN.
 * Template ID: 1707176957874778190 | Entity ID: 1701176900054211931 | Sender: FTRPST
 */
const buildApprovedOtpSmsText = (otp) => {
  return `Your FuturePast verification OTP is ${otp}. Use this one-time password to securely authenticate at www.futurepast.in. This OTP is valid for 5 minutes. Do not share it with anyone.`;
};

/**
 * Send SMS OTP via BhashSMS HTTP/HTTPS Gateway.
 * Never logs passwords, OTPs, or full URLs containing credentials.
 */
const sendBhashSms = async ({ phone, otp, text } = {}) => {
  const tenDigitPhone = normalizeIndianMobile(phone);
  if (!tenDigitPhone) {
    return {
      success: false,
      statusCode: 400,
      error: 'Invalid Indian 10-digit mobile number format.',
    };
  }

  const baseUrl = (process.env.BHASH_SMS_API_URL || process.env.BHASH_SMS_BASE_URL || 'https://bhashsms.com/api/sendmsg.php').trim();
  const user = (process.env.BHASH_SMS_USERNAME || process.env.BHASH_SMS_USER || '').trim();
  const pass = (process.env.BHASH_SMS_PASSWORD || process.env.BHASH_SMS_PASS || '').trim();
  const sender = (process.env.BHASH_SMS_SENDER_ID || process.env.BHASH_SMS_SENDER || 'FTRPST').trim();
  const entityId = (process.env.BHASH_SMS_ENTITY_ID || '').trim();
  const templateId = (process.env.BHASH_SMS_TEMPLATE_ID || '').trim();
  const priority = (process.env.BHASH_SMS_PRIORITY || 'ndnd').trim();
  const stype = (process.env.BHASH_SMS_TYPE || 'normal').trim();

  if (!user || !pass) {
    console.error('[BhashSMS] Missing BHASH_SMS_USERNAME or BHASH_SMS_PASSWORD in environment.');
    return {
      success: false,
      statusCode: 500,
      error: 'SMS gateway credentials are not configured.',
    };
  }

  if (!otp && !text) {
    return {
      success: false,
      statusCode: 400,
      error: 'OTP or SMS text is required.',
    };
  }

  const smsContent = text || buildApprovedOtpSmsText(otp);

  const queryParams = new URLSearchParams({
    user,
    pass,
    sender,
    phone: tenDigitPhone,
    text: smsContent,
    priority,
    stype,
  });

  if (entityId) {
    queryParams.set('entityid', entityId);
  }
  if (templateId) {
    queryParams.set('templateid', templateId);
  }

  const fullUrl = `${baseUrl}?${queryParams.toString()}`;
  const masked = maskPhone(tenDigitPhone);

  if (customHttpHandler) {
    try {
      const res = await customHttpHandler({
        baseUrl,
        phone: tenDigitPhone,
        sender,
        priority,
        stype,
        entityId,
        templateId,
        text: smsContent,
      });
      const body = String(res?.body || '').trim();
      const statusCode = Number(res?.statusCode || 200);
      const isSuccess =
        statusCode >= 200 &&
        statusCode < 300 &&
        (body.startsWith('S.') || (!/incorrect|deactivated|invalid|error|fail|missing/i.test(body) && body.length > 0));
      return {
        success: isSuccess,
        statusCode,
        response: body,
        error: isSuccess ? null : body || 'SMS provider rejected request.',
      };
    } catch (err) {
      return {
        success: false,
        statusCode: 502,
        error: err.message || 'SMS provider request failed.',
      };
    }
  }

  return new Promise((resolve) => {
    try {
      const isHttps = fullUrl.toLowerCase().startsWith('https://');
      const httpModule = isHttps ? https : http;

      const req = httpModule.get(fullUrl, (res) => {
        let responseData = '';

        res.on('data', (chunk) => {
          responseData += chunk;
        });

        res.on('end', () => {
          const body = responseData.trim();
          const isSuccess =
            res.statusCode >= 200 &&
            res.statusCode < 300 &&
            (body.startsWith('S.') || (!/incorrect|deactivated|invalid|error|fail|missing/i.test(body) && body.length > 0));

          console.log(`[BhashSMS] Dispatch to ${masked} -> HTTP ${res.statusCode}, Success: ${isSuccess}`);

          if (!isSuccess) {
            console.error(`[BhashSMS] Provider error for ${masked}: ${body || `HTTP ${res.statusCode}`}`);
          }

          resolve({
            success: isSuccess,
            statusCode: res.statusCode,
            response: body,
            error: isSuccess ? null : body || `SMS gateway returned HTTP ${res.statusCode}`,
          });
        });
      });

      req.on('error', (err) => {
        console.error(`[BhashSMS] Network error for ${masked}:`, err.message);
        resolve({
          success: false,
          statusCode: 502,
          error: err.message || 'Network error while sending SMS.',
        });
      });

      req.setTimeout(10000, () => {
        req.destroy();
        console.error(`[BhashSMS] Timeout (10s) for ${masked}`);
        resolve({
          success: false,
          statusCode: 504,
          error: 'SMS gateway request timed out.',
        });
      });
    } catch (err) {
      console.error(`[BhashSMS] Exception for ${masked}:`, err.message);
      resolve({
        success: false,
        statusCode: 500,
        error: err.message || 'Unexpected SMS gateway error.',
      });
    }
  });
};

module.exports = {
  sendBhashSms,
  normalizeIndianMobile,
  buildApprovedOtpSmsText,
  setBhashSmsHttpHandlerForTests,
};
