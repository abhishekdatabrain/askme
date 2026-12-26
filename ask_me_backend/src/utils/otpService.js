const crypto = require('crypto');
const { Op } = require('sequelize');
const OtpVerification = require('../models/OtpVerificationModel');
const { sendBhashSms, normalizeIndianMobile } = require('../services/bhashSmsService');

const getOtpConfig = () => ({
  otpLength: Math.max(4, Math.min(8, parseInt(process.env.OTP_LENGTH || '6', 10) || 6)),
  expiryMinutes: Math.max(1, parseInt(process.env.OTP_EXPIRY_MINUTES || '5', 10) || 5),
  maxAttempts: Math.max(1, parseInt(process.env.OTP_MAX_ATTEMPTS || '5', 10) || 5),
  resendCooldownSeconds: Math.max(10, parseInt(process.env.OTP_RESEND_COOLDOWN_SECONDS || '60', 10) || 60),
  phoneWindowMinutes: 15,
  maxRequestsPerPhoneWindow: 5,
  ipWindowMinutes: 15,
  maxRequestsPerIpWindow: 15,
});

const getOtpSecret = () => {
  return (
    process.env.JWT_SECRET ||
    process.env.OAUTH_ENCRYPTION_KEY ||
    'askme-otp-hmac-fallback-secret'
  );
};

const normalizePhone91 = (phone) => {
  const tenDigit = normalizeIndianMobile(phone);
  if (!tenDigit) return null;
  return `91${tenDigit}`;
};

const generateSecureNumericOtp = (length = 6) => {
  const min = Math.pow(10, length - 1);
  const max = Math.pow(10, length);
  return String(crypto.randomInt(min, max));
};

const hashOtp = (phone91, otp) => {
  return crypto
    .createHmac('sha256', getOtpSecret())
    .update(`${phone91}:${String(otp || '').trim()}`)
    .digest('hex');
};

const safeHashEqual = (hashA, hashB) => {
  const bufA = Buffer.from(String(hashA || ''), 'hex');
  const bufB = Buffer.from(String(hashB || ''), 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Generate a cryptographically secure OTP, send it via BhashSMS,
 * and store ONLY its hash in PostgreSQL once the provider confirms delivery.
 */
const issueAndSendSmsOtp = async ({
  phone,
  purpose = 'auth',
  clientIp = null,
} = {}) => {
  const phone91 = normalizePhone91(phone);
  if (!phone91) {
    const err = new Error('Please provide a valid 10-digit Indian mobile number.');
    err.statusCode = 400;
    throw err;
  }

  const cfg = getOtpConfig();
  const now = new Date();

  // 1. Enforce Resend Cooldown per mobile number
  const latestRecord = await OtpVerification.findOne({
    where: { phone: phone91, channel: 'sms' },
    order: [['last_sent_at', 'DESC'], ['id', 'DESC']],
  });

  if (latestRecord && latestRecord.last_sent_at) {
    const elapsedSec = (now.getTime() - new Date(latestRecord.last_sent_at).getTime()) / 1000;
    if (elapsedSec < cfg.resendCooldownSeconds) {
      const waitSec = Math.ceil(cfg.resendCooldownSeconds - elapsedSec);
      const err = new Error(`Please wait ${waitSec} second${waitSec > 1 ? 's' : ''} before requesting a new OTP.`);
      err.statusCode = 429;
      throw err;
    }
  }

  // 2. Rate-limit by mobile number
  const phoneWindowStart = new Date(now.getTime() - cfg.phoneWindowMinutes * 60 * 1000);
  const phoneRequestCount = await OtpVerification.count({
    where: {
      phone: phone91,
      channel: 'sms',
      created_at: { [Op.gte]: phoneWindowStart },
    },
  });

  if (phoneRequestCount >= cfg.maxRequestsPerPhoneWindow) {
    const err = new Error('Too many OTP requests for this mobile number. Please try again after 15 minutes.');
    err.statusCode = 429;
    throw err;
  }

  // 3. Rate-limit by client IP
  const cleanIp = clientIp ? String(clientIp).split(',')[0].trim().slice(0, 64) : null;
  if (cleanIp) {
    const ipWindowStart = new Date(now.getTime() - cfg.ipWindowMinutes * 60 * 1000);
    const ipRequestCount = await OtpVerification.count({
      where: {
        client_ip: cleanIp,
        channel: 'sms',
        created_at: { [Op.gte]: ipWindowStart },
      },
    });
    if (ipRequestCount >= cfg.maxRequestsPerIpWindow) {
      const err = new Error('Too many OTP requests from this network. Please try again later.');
      err.statusCode = 429;
      throw err;
    }
  }

  // 4. Generate OTP and send via BhashSMS BEFORE persisting as sent
  const otp = generateSecureNumericOtp(cfg.otpLength);
  const smsResult = await sendBhashSms({
    phone: phone91,
    otp,
  });

  if (!smsResult || !smsResult.success) {
    const err = new Error(smsResult?.error || 'Failed to send SMS OTP. Please try again.');
    err.statusCode = 502;
    throw err;
  }

  // 5. Invalidate previous active OTPs for this mobile number and store the new hashed OTP
  await OtpVerification.update(
    { is_invalidated: true },
    {
      where: {
        phone: phone91,
        channel: 'sms',
        is_used: false,
        is_invalidated: false,
      },
    }
  );

  const expiresAt = new Date(now.getTime() + cfg.expiryMinutes * 60 * 1000);
  await OtpVerification.create({
    phone: phone91,
    channel: 'sms',
    purpose: String(purpose || 'auth').slice(0, 30),
    otp_hash: hashOtp(phone91, otp),
    expires_at: expiresAt,
    attempts: 0,
    is_used: false,
    is_invalidated: false,
    last_sent_at: now,
    client_ip: cleanIp,
  });

  return {
    phone: phone91,
    expiresMinutes: cfg.expiryMinutes,
    cooldownSeconds: cfg.resendCooldownSeconds,
  };
};

/**
 * Verify SMS OTP against PostgreSQL hash with expiry, attempt limit, and single-use invalidation.
 */
const verifyDatabaseSmsOtp = async (phone, inputOtp) => {
  const phone91 = normalizePhone91(phone);
  const codeStr = String(inputOtp || '').trim();
  const cfg = getOtpConfig();

  if (!phone91) {
    return { found: false, valid: false, message: 'Please provide a valid 10-digit Indian mobile number.' };
  }

  if (!codeStr || !/^\d{4,8}$/.test(codeStr)) {
    return { found: true, valid: false, message: `Please enter the ${cfg.otpLength}-digit OTP code.` };
  }

  const record = await OtpVerification.findOne({
    where: {
      phone: phone91,
      channel: 'sms',
      is_used: false,
      is_invalidated: false,
    },
    order: [['id', 'DESC']],
  });

  if (!record) {
    return { found: false, valid: false, message: 'No active OTP request found. Please request a new code.' };
  }

  if (new Date() > new Date(record.expires_at)) {
    await record.update({ is_invalidated: true });
    return { found: true, valid: false, message: 'OTP has expired. Please request a new code.' };
  }

  if (Number(record.attempts || 0) >= cfg.maxAttempts) {
    await record.update({ is_invalidated: true });
    return { found: true, valid: false, message: 'Maximum OTP verification attempts exceeded. Please request a new code.' };
  }

  const inputHash = hashOtp(phone91, codeStr);
  if (safeHashEqual(record.otp_hash, inputHash)) {
    await record.update({ is_used: true });
    return { found: true, valid: true };
  }

  const nextAttempts = Number(record.attempts || 0) + 1;
  await record.update({
    attempts: nextAttempts,
    is_invalidated: nextAttempts >= cfg.maxAttempts,
  });

  const remaining = Math.max(0, cfg.maxAttempts - nextAttempts);
  return {
    found: true,
    valid: false,
    message:
      remaining > 0
        ? `Invalid OTP code. ${remaining} attempt${remaining > 1 ? 's' : ''} remaining.`
        : 'Maximum OTP verification attempts exceeded. Please request a new code.',
  };
};

module.exports = {
  getOtpConfig,
  normalizePhone91,
  generateSecureNumericOtp,
  hashOtp,
  issueAndSendSmsOtp,
  verifyDatabaseSmsOtp,
};
