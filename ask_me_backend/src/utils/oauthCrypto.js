const crypto = require("crypto");

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // 96-bit IV for GCM
const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

// In-memory one-time nonce store with automatic expiry to prevent OAuth state replay
const usedStateNonces = new Map();

const pruneExpiredNonces = () => {
  const now = Date.now();
  for (const [nonce, expiresAt] of usedStateNonces.entries()) {
    if (expiresAt <= now) {
      usedStateNonces.delete(nonce);
    }
  }
};

/**
 * Derive and validate a 32-byte AES-256 key from OAUTH_ENCRYPTION_KEY.
 * Supports:
 *  - 64-char hex string (32 bytes)
 *  - 44-char base64 string (32 bytes)
 *  - >= 32-char UTF-8 passphrase (hashed via SHA-256 to 32 bytes)
 */
const getValidatedEncryptionKey = () => {
  const rawKey = (process.env.OAUTH_ENCRYPTION_KEY || "").trim();
  if (!rawKey) {
    throw new Error("OAUTH_ENCRYPTION_KEY environment variable is missing. AES-256-GCM token encryption cannot initialize.");
  }

  if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
    return Buffer.from(rawKey, "hex");
  }

  if (rawKey.length === 44 && rawKey.endsWith("=")) {
    const b64 = Buffer.from(rawKey, "base64");
    if (b64.length === 32) return b64;
  }

  if (rawKey.length < 32) {
    throw new Error("OAUTH_ENCRYPTION_KEY must be at least 32 characters (or a 64-character hex string).");
  }

  return crypto.createHash("sha256").update(rawKey, "utf8").digest();
};

/**
 * Startup validation check for OAUTH_ENCRYPTION_KEY
 */
const validateOAuthEncryptionConfig = () => {
  try {
    getValidatedEncryptionKey();
    return { valid: true };
  } catch (err) {
    console.error(`[OAuth Security Config Error]: ${err.message}`);
    return { valid: false, error: err.message };
  }
};

/**
 * Encrypt sensitive OAuth tokens (access_token / refresh_token) using AES-256-GCM.
 * Format: v1:<iv_hex>:<authTag_hex>:<ciphertext_hex>
 */
const encryptToken = (plaintext) => {
  if (!plaintext || typeof plaintext !== "string") return null;
  const key = getValidatedEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
};

/**
 * Decrypt AES-256-GCM encrypted OAuth token.
 */
const decryptToken = (ciphertext) => {
  if (!ciphertext || typeof ciphertext !== "string") return null;
  const parts = ciphertext.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted token format.");
  }
  const key = getValidatedEncryptionKey();
  const iv = Buffer.from(parts[1], "hex");
  const authTag = Buffer.from(parts[2], "hex");
  const encryptedData = Buffer.from(parts[3], "hex");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encryptedData), decipher.final()]);
  return decrypted.toString("utf8");
};

const getStateSigningSecret = () => {
  const secret = (process.env.OAUTH_ENCRYPTION_KEY || process.env.JWT_SECRET || "").trim();
  if (!secret) {
    throw new Error("OAuth state signing secret is not configured.");
  }
  return secret;
};

/**
 * Create a cryptographically signed OAuth state parameter with nonce and expiration.
 */
const createSignedOAuthState = ({ creatorId, action = "connect" }) => {
  if (!creatorId) {
    throw new Error("Creator ID is required to generate OAuth state.");
  }
  const now = Date.now();
  const payload = {
    cid: String(creatorId),
    act: action,
    nonce: crypto.randomBytes(16).toString("hex"),
    iat: now,
    exp: now + STATE_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getStateSigningSecret())
    .update(encodedPayload)
    .digest("base64url");

  return `${encodedPayload}.${sig}`;
};

/**
 * Verify signed OAuth state, expiration, and one-time nonce to prevent CSRF/replay attacks.
 */
const verifySignedOAuthState = (stateToken, { consumeNonce = true } = {}) => {
  if (!stateToken || typeof stateToken !== "string" || !stateToken.includes(".")) {
    const err = new Error("Invalid OAuth state parameter.");
    err.statusCode = 400;
    throw err;
  }

  const [encodedPayload, providedSig] = stateToken.split(".");
  if (!encodedPayload || !providedSig) {
    const err = new Error("Malformed OAuth state parameter.");
    err.statusCode = 400;
    throw err;
  }

  const expectedSig = crypto
    .createHmac("sha256", getStateSigningSecret())
    .update(encodedPayload)
    .digest("base64url");

  const sigBufA = Buffer.from(providedSig, "utf8");
  const sigBufB = Buffer.from(expectedSig, "utf8");
  if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) {
    const err = new Error("OAuth state signature verification failed.");
    err.statusCode = 403;
    throw err;
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    const err = new Error("Unable to parse OAuth state payload.");
    err.statusCode = 400;
    throw err;
  }

  if (!payload.cid || !payload.nonce || !payload.exp) {
    const err = new Error("Incomplete OAuth state payload.");
    err.statusCode = 400;
    throw err;
  }

  if (Date.now() > Number(payload.exp)) {
    const err = new Error("OAuth authorization session expired. Please try connecting YouTube again.");
    err.statusCode = 400;
    throw err;
  }

  pruneExpiredNonces();
  if (usedStateNonces.has(payload.nonce)) {
    const err = new Error("OAuth state has already been used.");
    err.statusCode = 403;
    throw err;
  }

  if (consumeNonce) {
    usedStateNonces.set(payload.nonce, Number(payload.exp));
  }

  return {
    creatorId: payload.cid,
    action: payload.act || "connect",
    nonce: payload.nonce,
  };
};

module.exports = {
  validateOAuthEncryptionConfig,
  encryptToken,
  decryptToken,
  createSignedOAuthState,
  verifySignedOAuthState,
};
