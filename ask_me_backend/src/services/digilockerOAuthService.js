const https = require("https");
const crypto = require("crypto");
const { Op } = require("sequelize");
const sequelize = require("../config/database");
const { DigiLockerVerification, KycVerification, CreatorsModel } = require("../models");
const { encryptToken, decryptToken } = require("../utils/oauthCrypto");

const TRANSACTION_TTL_MS = 10 * 60 * 1000; // 10 minutes
const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;

let testHttpHandler = null;
let jwksCache = { keys: [], fetchedAt: 0, url: "" };

/**
 * Override DigiLocker/MeriPehchaan outbound HTTP requests in automated tests.
 */
const setDigiLockerHttpHandlerForTests = (handler) => {
  testHttpHandler = typeof handler === "function" ? handler : null;
  jwksCache = { keys: [], fetchedAt: 0, url: "" };
};

const normalizeExactName = (name) =>
  String(name || "")
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const checkExactNameMatch = (registeredName, aadhaarName) => {
  const n1 = normalizeExactName(registeredName);
  const n2 = normalizeExactName(aadhaarName);
  const isMatch = Boolean(n1 && n2 && n1 === n2);
  return {
    isMatch,
    registeredName: registeredName || null,
    aadhaarName: aadhaarName || null,
    reason: isMatch
      ? "Registered name exactly matches Aadhaar verified name."
      : "Registered Creator name must exactly match the DigiLocker Aadhaar verified name.",
  };
};

const getDigiLockerConfig = () => {
  const clientId = String(process.env.DIGILOCKER_CLIENT_ID || "").trim();
  const clientSecret = String(process.env.DIGILOCKER_CLIENT_SECRET || "").trim();
  const redirectUri = String(
    process.env.DIGILOCKER_REDIRECT_URI ||
      "https://api.ask-me.live/api/v1/creator/kyc/digilocker/callback"
  ).trim();
  const authUrl = String(
    process.env.DIGILOCKER_AUTH_URL ||
      "https://digilocker.meripehchaan.gov.in/public/oauth2/1/authorize"
  ).trim();
  const tokenUrl = String(
    process.env.DIGILOCKER_TOKEN_URL ||
      "https://digilocker.meripehchaan.gov.in/public/oauth2/2/token"
  ).trim();
  const userUrl = String(
    process.env.DIGILOCKER_USER_URL ||
      "https://digilocker.meripehchaan.gov.in/public/oauth2/1/user"
  ).trim();
  const jwksUrl = String(
    process.env.DIGILOCKER_JWKS_URL ||
      "https://digilocker.meripehchaan.gov.in/public/oauth2/jwks"
  ).trim();
  const issuer = String(
    process.env.DIGILOCKER_ISSUER || "https://digilocker.meripehchaan.gov.in"
  ).trim();
  const env = String(process.env.DIGILOCKER_ENV || "development").trim();
  const frontendUrl = String(process.env.FRONTEND_URL || "http://localhost:3000")
    .trim()
    .replace(/\/+$/, "");

  // Configurable acr_values authorize hint (empty string omits query param if not required)
  const authAcrParam = String(
    process.env.DIGILOCKER_AUTH_ACR_PARAM !== undefined
      ? process.env.DIGILOCKER_AUTH_ACR_PARAM
      : "aadhaar"
  ).trim();

  const rawRequiredAcr = String(
    process.env.DIGILOCKER_REQUIRED_ACR ||
      "Aadhaar Verified,aadhaar,urn:meripehchaan:acr:aadhaar"
  );
  const allowedAcrValues = rawRequiredAcr
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);

  return {
    clientId,
    clientSecret,
    redirectUri,
    authUrl,
    tokenUrl,
    userUrl,
    jwksUrl,
    issuer,
    env,
    frontendUrl,
    authAcrParam,
    allowedAcrValues,
  };
};

const safeError = (message, statusCode = 400, code = null) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (code) err.code = code;
  return err;
};

const httpRequestJson = (urlStr, options = {}, bodyStr = "") => {
  if (testHttpHandler) {
    return Promise.resolve(testHttpHandler(urlStr, options, bodyStr));
  }

  return new Promise((resolve) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(urlStr);
    } catch (e) {
      resolve({ statusCode: 0, networkError: true, error: `Invalid URL: ${e.message}` });
      return;
    }

    if (parsedUrl.protocol !== "https:") {
      resolve({
        statusCode: 0,
        networkError: true,
        error: "DigiLocker integration requires HTTPS endpoints.",
      });
      return;
    }

    const reqOptions = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || 443,
      path: `${parsedUrl.pathname}${parsedUrl.search}`,
      method: options.method || "GET",
      headers: {
        Accept: "application/json",
        ...(options.headers || {}),
      },
    };

    if (bodyStr) {
      reqOptions.headers["Content-Length"] = Buffer.byteLength(bodyStr);
    }

    let settled = false;
    const finish = (resObj) => {
      if (!settled) {
        settled = true;
        resolve(resObj);
      }
    };

    const req = https.request(reqOptions, (res) => {
      let raw = "";
      res.on("data", (chunk) => {
        raw += chunk;
      });
      res.on("end", () => {
        try {
          finish({ statusCode: res.statusCode, data: raw ? JSON.parse(raw) : {}, rawBody: raw });
        } catch (_parseErr) {
          finish({ statusCode: res.statusCode, rawBody: raw });
        }
      });
    });

    req.setTimeout(options.timeoutMs || 10000, () => {
      req.destroy(new Error("DigiLocker request timed out."));
    });

    req.on("error", (err) => {
      finish({ statusCode: 0, networkError: true, error: err.message });
    });

    if (bodyStr) {
      req.write(bodyStr);
    }
    req.end();
  });
};

const fetchJwksKeys = async (jwksUrl, forceRefresh = false) => {
  const now = Date.now();
  if (
    !forceRefresh &&
    jwksCache.url === jwksUrl &&
    Array.isArray(jwksCache.keys) &&
    jwksCache.keys.length > 0 &&
    now - jwksCache.fetchedAt < JWKS_CACHE_TTL_MS
  ) {
    return jwksCache.keys;
  }

  const res = await httpRequestJson(jwksUrl, { method: "GET" });
  if (res.networkError || res.statusCode !== 200 || !Array.isArray(res.data?.keys)) {
    throw safeError(
      res.error || "Unable to fetch DigiLocker official JWKS public keys.",
      502,
      "JWKS_FETCH_FAILED"
    );
  }

  jwksCache = {
    url: jwksUrl,
    keys: res.data.keys,
    fetchedAt: now,
  };
  return jwksCache.keys;
};

const decodeJwtSegment = (segment, label) => {
  try {
    return JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
  } catch {
    throw safeError(`Malformed DigiLocker ID Token ${label}.`, 400, "INVALID_ID_TOKEN");
  }
};

const validateAadhaarClaims = (claims, allowedAcrValues) => {
  const rawAcr = claims?.acr;
  let acrValue = null;

  if (rawAcr && String(rawAcr).trim()) {
    const normalizedAcr = String(rawAcr).trim().toLowerCase();
    if (!allowedAcrValues.includes(normalizedAcr)) {
      throw safeError(
        `DigiLocker authentication level (${rawAcr}) is not Aadhaar-verified.`,
        400,
        "INVALID_AADHAAR_ACR"
      );
    }
    acrValue = String(rawAcr).trim();
  } else {
    // MeriPehchaan OIDC id_token may omit `acr` and instead provide `auth_mode` + `masked_aadhaar`
    const rawAuthMode = claims?.auth_mode ? String(claims.auth_mode).trim() : "";
    const normalizedAuthMode = rawAuthMode.toLowerCase();
    const hasMaskedAadhaar = Boolean(claims?.masked_aadhaar && String(claims.masked_aadhaar).trim());
    const authModeIsAadhaar =
      normalizedAuthMode.includes("aadhaar") || allowedAcrValues.includes(normalizedAuthMode);

    if (!hasMaskedAadhaar && !authModeIsAadhaar) {
      console.warn(
        "[DigiLocker] ID Token missing acr/Aadhaar claim. Present claim keys:",
        Object.keys(claims || {}),
        "auth_mode:",
        claims?.auth_mode ?? null,
        "amr:",
        claims?.amr ?? null
      );
      throw safeError(
        "DigiLocker ID Token is missing required Aadhaar ACR verification claim.",
        400,
        "MISSING_AADHAAR_ACR"
      );
    }

    acrValue = rawAuthMode ? `auth_mode:${rawAuthMode}` : "masked_aadhaar";
  }

  const rawAmr = claims?.amr;
  let normalizedAmr = null;
  if (rawAmr !== undefined && rawAmr !== null) {
    const amrArr = Array.isArray(rawAmr) ? rawAmr : [rawAmr];
    const amrTokens = amrArr.map((a) => String(a).trim().toLowerCase()).filter(Boolean);
    normalizedAmr = amrTokens.join(",");
    if (
      amrTokens.length > 0 &&
      !amrTokens.some((tok) => tok.includes("aadhaar"))
    ) {
      throw safeError(
        `DigiLocker AMR claim (${normalizedAmr}) does not confirm Aadhaar authentication.`,
        400,
        "INVALID_AADHAAR_AMR"
      );
    }
  }

  return {
    acrValue,
    amrValue: normalizedAmr,
  };
};

/**
 * Cryptographically verify DigiLocker RS256 ID Token against official JWKS,
 * plus issuer, audience, expiry, and Aadhaar ACR/AMR claims.
 */
const verifyDigiLockerIdToken = async (idToken, cfg) => {
  if (!idToken || typeof idToken !== "string") {
    throw safeError("DigiLocker token response did not include an id_token.", 400, "MISSING_ID_TOKEN");
  }

  const parts = idToken.split(".");
  if (parts.length === 5) {
    throw safeError(
      "DigiLocker returned an encrypted JWE id_token; RSA-OAEP decryption keys are not configured.",
      500,
      "JWE_ID_TOKEN_UNSUPPORTED"
    );
  }
  if (parts.length !== 3) {
    throw safeError("Invalid DigiLocker ID Token structure.", 400, "INVALID_ID_TOKEN");
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeJwtSegment(headerB64, "header");
  const payload = decodeJwtSegment(payloadB64, "payload");

  if (header.alg !== "RS256") {
    throw safeError(
      `Unsupported DigiLocker ID Token algorithm: ${header.alg || "none"}.`,
      400,
      "INVALID_ID_TOKEN_ALG"
    );
  }

  let keys = await fetchJwksKeys(cfg.jwksUrl, false);
  let matchingJwk = header.kid
    ? keys.find((k) => k.kid === header.kid && k.kty === "RSA")
    : keys.length === 1 && keys[0].kty === "RSA"
    ? keys[0]
    : null;

  if (!matchingJwk && header.kid) {
    keys = await fetchJwksKeys(cfg.jwksUrl, true);
    matchingJwk = keys.find((k) => k.kid === header.kid && k.kty === "RSA");
  }

  if (!matchingJwk) {
    throw safeError(
      "Signing key (kid) in DigiLocker ID Token was not found in official JWKS.",
      400,
      "INVALID_ID_TOKEN_KEY"
    );
  }

  let verifiedSig = false;
  try {
    const publicKey = crypto.createPublicKey({ key: matchingJwk, format: "jwk" });
    verifiedSig = crypto.verify(
      "RSA-SHA256",
      Buffer.from(`${headerB64}.${payloadB64}`, "utf8"),
      publicKey,
      Buffer.from(signatureB64, "base64url")
    );
  } catch {
    verifiedSig = false;
  }

  if (!verifiedSig) {
    throw safeError("Invalid DigiLocker ID Token cryptographic signature.", 400, "INVALID_ID_TOKEN_SIGNATURE");
  }

  const tokenIss = String(payload.iss || "").replace(/\/+$/, "");
  const expectedIss = String(cfg.issuer || "").replace(/\/+$/, "");
  if (!tokenIss || tokenIss !== expectedIss) {
    throw safeError(
      `Invalid DigiLocker ID Token issuer: ${payload.iss || "missing"}.`,
      400,
      "INVALID_ID_TOKEN_ISSUER"
    );
  }

  const audMatches =
    typeof payload.aud === "string"
      ? payload.aud === cfg.clientId
      : Array.isArray(payload.aud) && payload.aud.includes(cfg.clientId);
  if (!audMatches) {
    throw safeError("DigiLocker ID Token audience mismatch.", 400, "INVALID_ID_TOKEN_AUDIENCE");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || typeof payload.exp !== "number" || nowSec >= payload.exp) {
    throw safeError("DigiLocker ID Token has expired.", 400, "EXPIRED_ID_TOKEN");
  }

  if (payload.nbf && typeof payload.nbf === "number" && nowSec + 30 < payload.nbf) {
    throw safeError("DigiLocker ID Token is not valid yet.", 400, "INVALID_ID_TOKEN_NBF");
  }

  const { acrValue, amrValue } = validateAadhaarClaims(payload, cfg.allowedAcrValues);

  return { payload, acrValue, amrValue };
};

const parseDobParts = (dobStr) => {
  if (!dobStr) return null;
  const raw = String(dobStr).trim();
  let year;
  let month;
  let day;

  // Compact DigiLocker/MeriPehchaan format: DDMMYYYY (e.g. 16091998)
  const compactDmy = raw.match(/^(\d{2})(\d{2})(\d{4})$/);
  // Separated DD-MM-YYYY or DD/MM/YYYY
  const dmy = raw.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  // ISO YYYY-MM-DD (or YYYY-MM-DDTHH:...)
  const ymd = raw.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);

  if (compactDmy) {
    day = Number(compactDmy[1]);
    month = Number(compactDmy[2]);
    year = Number(compactDmy[3]);
  } else if (dmy) {
    day = Number(dmy[1]);
    month = Number(dmy[2]);
    year = Number(dmy[3]);
  } else if (ymd) {
    year = Number(ymd[1]);
    month = Number(ymd[2]);
    day = Number(ymd[3]);
  } else {
    const parsed = new Date(raw);
    if (isNaN(parsed.getTime())) return null;
    year = parsed.getUTCFullYear();
    month = parsed.getUTCMonth() + 1;
    day = parsed.getUTCDate();
  }

  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return { year, month, day, iso: `${year}-${mm}-${dd}` };
};

const calculateAgeFromDob = (dobStr) => {
  const parts = parseDobParts(dobStr);
  if (!parts) return null;
  const today = new Date();
  let age = today.getUTCFullYear() - parts.year;
  const m = today.getUTCMonth() + 1 - parts.month;
  if (m < 0 || (m === 0 && today.getUTCDate() < parts.day)) {
    age -= 1;
  }
  return age;
};

const sanitizePermittedAttributes = (idClaims = {}, userInfo = {}) => {
  const name = String(
    userInfo.name || userInfo.given_name || idClaims.name || idClaims.given_name || ""
  ).trim() || null;
  const dob = String(userInfo.dob || userInfo.birthdate || idClaims.dob || idClaims.birthdate || "").trim() || null;
  const gender = String(userInfo.gender || idClaims.gender || "").trim() || null;
  const digilockerId = String(
    userInfo.digilockerid || idClaims.digilockerid || idClaims.sub || ""
  ).trim() || null;
  const eaadhaar = userInfo.eaadhaar || idClaims.eaadhaar || null;

  // Never store a full 12-digit Aadhaar number; only keep masked last-4 if DigiLocker provided a masked value
  let maskedAadhaar = null;
  const rawMasked =
    userInfo.maskedAadhaar ||
    userInfo.masked_aadhaar ||
    userInfo.uid ||
    idClaims.maskedAadhaar ||
    idClaims.masked_aadhaar;
  if (rawMasked) {
    const digits = String(rawMasked).replace(/\D/g, "");
    if (digits.length >= 4) {
      maskedAadhaar = `XXXXXXXX${digits.slice(-4)}`;
    }
  }

  return {
    name,
    dob,
    gender,
    digilockerId,
    eaadhaar: eaadhaar ? String(eaadhaar) : null,
    maskedAadhaar,
  };
};

const buildFrontendResultRedirectUrl = (cfg, { txUuid = null, result = "failed" } = {}) => {
  const params = new URLSearchParams({ verification: "digilocker" });
  if (txUuid) params.set("tx", txUuid);
  if (result) params.set("result", result);
  return `${cfg.frontendUrl}/creators/kyc?${params.toString()}`;
};

/**
 * 1. Initiate DigiLocker OAuth 2.0 + PKCE transaction for an authenticated Creator.
 */
const initiateDigiLockerOAuthService = async (creatorId, { consentAccepted } = {}) => {
  if (!creatorId) {
    throw safeError("Creator authentication required.", 401, "UNAUTHORIZED");
  }
  if (consentAccepted !== true) {
    throw safeError(
      "You must accept the Aadhaar verification consent before connecting to DigiLocker.",
      400,
      "CONSENT_REQUIRED"
    );
  }

  const cfg = getDigiLockerConfig();
  if (!cfg.clientId || !cfg.clientSecret) {
    throw safeError(
      "DigiLocker OAuth credentials are not configured on the server.",
      503,
      "DIGILOCKER_NOT_CONFIGURED"
    );
  }

  const state = crypto.randomBytes(32).toString("hex");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  const encryptedVerifier = encryptToken(codeVerifier);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + TRANSACTION_TTL_MS);

  const txRecord = await DigiLockerVerification.create({
    transaction_uuid: crypto.randomUUID(),
    creator_id: creatorId,
    provider: "digilocker_meripehchaan",
    state,
    code_verifier_encrypted: encryptedVerifier,
    consent_accepted: true,
    consent_accepted_at: now,
    status: "initiated",
    expires_at: expiresAt,
  });

  const authParams = new URLSearchParams({
    response_type: "code",
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    scope: "openid",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });

  if (cfg.authAcrParam) {
    authParams.set("acr", cfg.authAcrParam);
  }

  return {
    transactionUuid: txRecord.transaction_uuid,
    authorizationUrl: `${cfg.authUrl}?${authParams.toString()}`,
    expiresAt: expiresAt.toISOString(),
  };
};

/**
 * 2. Handle DigiLocker OAuth 2.0 callback, validate state/PKCE/ID Token/ACR,
 * persist permitted attributes, and return website redirect URL.
 */
const handleDigiLockerCallbackService = async ({
  code,
  state,
  error,
  error_description,
} = {}) => {
  const cfg = getDigiLockerConfig();

  if (!state || typeof state !== "string") {
    return {
      status: "failed",
      duplicateCallback: false,
      redirectUrl: buildFrontendResultRedirectUrl(cfg, { result: "invalid_state" }),
    };
  }

  let lockedTx = null;
  let preCheckOutcome = null;

  await sequelize.transaction(async (dbTx) => {
    const record = await DigiLockerVerification.findOne({
      where: { state: state.trim() },
      lock: dbTx.LOCK.UPDATE,
      transaction: dbTx,
    });

    if (!record) {
      preCheckOutcome = {
        status: "failed",
        duplicateCallback: false,
        redirectUrl: buildFrontendResultRedirectUrl(cfg, { result: "invalid_state" }),
      };
      return;
    }

    if (record.consumed_at || record.status !== "initiated") {
      preCheckOutcome = {
        status: record.status,
        duplicateCallback: true,
        transactionUuid: record.transaction_uuid,
        redirectUrl: buildFrontendResultRedirectUrl(cfg, {
          txUuid: record.transaction_uuid,
          result: record.status === "verified" ? "verified" : "duplicate",
        }),
      };
      return;
    }

    const now = new Date();
    if (new Date(record.expires_at) <= now) {
      await record.update(
        {
          status: "expired",
          consumed_at: now,
          error_code: "STATE_EXPIRED",
          error_message: "DigiLocker session expired. Please initiate verification again.",
        },
        { transaction: dbTx }
      );
      preCheckOutcome = {
        status: "expired",
        duplicateCallback: false,
        transactionUuid: record.transaction_uuid,
        redirectUrl: buildFrontendResultRedirectUrl(cfg, {
          txUuid: record.transaction_uuid,
          result: "expired",
        }),
      };
      return;
    }

    // Consume state immediately so duplicate callbacks cannot replay token exchange
    await record.update(
      {
        consumed_at: now,
        status: "pending",
      },
      { transaction: dbTx }
    );

    lockedTx = record;
  });

  if (preCheckOutcome) {
    return preCheckOutcome;
  }

  const markOutcome = async ({ status, errorCode = null, errorMessage = null, extra = {} }) => {
    await lockedTx.update({
      status,
      error_code: errorCode,
      error_message: errorMessage,
      ...extra,
    });
    return {
      status,
      duplicateCallback: false,
      transactionUuid: lockedTx.transaction_uuid,
      errorCode,
      errorMessage,
      redirectUrl: buildFrontendResultRedirectUrl(cfg, {
        txUuid: lockedTx.transaction_uuid,
        result: status,
      }),
    };
  };

  if (error) {
    const lowerErr = String(error).toLowerCase();
    const isCancel = lowerErr === "access_denied" || lowerErr === "cancelled";
    return await markOutcome({
      status: isCancel ? "cancelled" : "failed",
      errorCode: String(error).slice(0, 100),
      errorMessage:
        error_description ||
        (isCancel
          ? "DigiLocker verification was cancelled or consent was denied."
          : `DigiLocker returned an error: ${error}`),
    });
  }

  if (!code || typeof code !== "string") {
    return await markOutcome({
      status: "failed",
      errorCode: "MISSING_AUTHORIZATION_CODE",
      errorMessage: "Authorization code was missing in DigiLocker callback.",
    });
  }

  let codeVerifier;
  try {
    codeVerifier = decryptToken(lockedTx.code_verifier_encrypted);
  } catch (decErr) {
    return await markOutcome({
      status: "failed",
      errorCode: "PKCE_DECRYPT_FAILED",
      errorMessage: "Failed to restore PKCE verifier for DigiLocker session.",
    });
  }

  // Exchange authorization_code for access_token & id_token
  const tokenBody = new URLSearchParams({
    grant_type: "authorization_code",
    code: code.trim(),
    redirect_uri: cfg.redirectUri,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code_verifier: codeVerifier,
  }).toString();

  const tokenRes = await httpRequestJson(
    cfg.tokenUrl,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    },
    tokenBody
  );

  if (tokenRes.networkError) {
    return await markOutcome({
      status: "failed",
      errorCode: "DIGILOCKER_NETWORK_ERROR",
      errorMessage: tokenRes.error || "Network error while contacting DigiLocker token server.",
    });
  }

  if (tokenRes.statusCode < 200 || tokenRes.statusCode >= 300 || !tokenRes.data?.id_token) {
    const providerErr =
      tokenRes.data?.error_description ||
      tokenRes.data?.error ||
      tokenRes.data?.message ||
      `Token exchange failed (HTTP ${tokenRes.statusCode}).`;
    return await markOutcome({
      status: "failed",
      errorCode: String(tokenRes.data?.error || "TOKEN_EXCHANGE_FAILED").slice(0, 100),
      errorMessage: providerErr,
    });
  }

  // Verify ID Token signature (JWKS RS256), iss, aud, exp, and Aadhaar ACR/AMR
  let idVerification;
  try {
    idVerification = await verifyDigiLockerIdToken(tokenRes.data.id_token, cfg);
  } catch (jwtErr) {
    return await markOutcome({
      status: "failed",
      errorCode: jwtErr.code || "INVALID_ID_TOKEN",
      errorMessage: jwtErr.message,
    });
  }

  // Fetch permitted profile info via /public/oauth2/1/user if access_token is present
  let userInfoData = {};
  if (tokenRes.data.access_token && cfg.userUrl) {
    const userRes = await httpRequestJson(cfg.userUrl, {
      method: "GET",
      headers: { Authorization: `Bearer ${tokenRes.data.access_token}` },
    });
    if (userRes.statusCode >= 200 && userRes.statusCode < 300 && userRes.data) {
      userInfoData = userRes.data;
    } else if (userRes.statusCode === 401 || userRes.statusCode === 403) {
      return await markOutcome({
        status: "failed",
        errorCode: "USERINFO_UNAUTHORIZED",
        errorMessage: "DigiLocker rejected access token while fetching permitted identity profile.",
      });
    }
  }

  const permittedAttrs = sanitizePermittedAttributes(idVerification.payload, userInfoData);

  if (permittedAttrs.dob) {
    const age = calculateAgeFromDob(permittedAttrs.dob);
    if (age !== null && age < 18) {
      return await markOutcome({
        status: "failed",
        errorCode: "UNDERAGE_CREATOR",
        errorMessage: `Verified DigiLocker DOB indicates age ${age}. Creators must be at least 18 years old.`,
      });
    }
  }

  const verifiedAt = new Date();
  await sequelize.transaction(async (dbTx) => {
    await lockedTx.update(
      {
        status: "verified",
        acr_value: idVerification.acrValue,
        amr_value: idVerification.amrValue,
        id_token_sub: idVerification.payload?.sub ? String(idVerification.payload.sub).slice(0, 255) : null,
        verified_attributes: permittedAttrs,
        error_code: null,
        error_message: null,
        verified_at: verifiedAt,
      },
      { transaction: dbTx }
    );

    const existingKyc = await KycVerification.findOne({
      where: { creator_id: lockedTx.creator_id },
      transaction: dbTx,
    });
    if (existingKyc) {
      await existingKyc.update(
        {
          aadhaar_name: permittedAttrs.name || existingKyc.aadhaar_name,
          aadhaar_dob: permittedAttrs.dob || existingKyc.aadhaar_dob,
          aadhaar_masked: permittedAttrs.maskedAadhaar || existingKyc.aadhaar_masked,
          aadhaar_reference_id: lockedTx.transaction_uuid,
        },
        { transaction: dbTx }
      );
    }
  });

  return {
    status: "verified",
    duplicateCallback: false,
    transactionUuid: lockedTx.transaction_uuid,
    redirectUrl: buildFrontendResultRedirectUrl(cfg, {
      txUuid: lockedTx.transaction_uuid,
      result: "verified",
    }),
  };
};

/**
 * 3. Get DigiLocker verification status scoped strictly to the authenticated Creator.
 */
const getDigiLockerStatusService = async (creatorId, transactionUuid = null) => {
  if (!creatorId) {
    throw safeError("Creator authentication required.", 401, "UNAUTHORIZED");
  }

  let record = null;

  if (transactionUuid) {
    const byTx = await DigiLockerVerification.findOne({
      where: { transaction_uuid: String(transactionUuid).trim() },
    });

    if (!byTx) {
      throw safeError("DigiLocker verification transaction not found.", 404, "TRANSACTION_NOT_FOUND");
    }

    if (String(byTx.creator_id) !== String(creatorId)) {
      throw safeError(
        "Forbidden: This DigiLocker verification transaction belongs to another creator.",
        403,
        "CROSS_CREATOR_ACCESS_DENIED"
      );
    }

    record = byTx;
  } else {
    // Prefer latest verified record if present, else latest attempt
    record =
      (await DigiLockerVerification.findOne({
        where: { creator_id: creatorId, status: "verified" },
        order: [["verified_at", "DESC"], ["id", "DESC"]],
      })) ||
      (await DigiLockerVerification.findOne({
        where: { creator_id: creatorId },
        order: [["id", "DESC"]],
      }));
  }

  if (!record) {
    return {
      verified: false,
      status: "not_started",
      transactionUuid: null,
      verifiedAt: null,
      attributes: null,
      errorCode: null,
      errorMessage: null,
    };
  }

  // Mark initiated unconsumed expired records accurately on status check
  let effectiveStatus = record.status;
  if (
    effectiveStatus === "initiated" &&
    record.expires_at &&
    new Date(record.expires_at) <= new Date()
  ) {
    effectiveStatus = "expired";
    await record.update({
      status: "expired",
      error_code: record.error_code || "STATE_EXPIRED",
      error_message: record.error_message || "DigiLocker session expired. Please retry verification.",
    });
  }

  const attrs = record.verified_attributes || {};
  let nameMatch = null;
  let ageCheck = null;
  if (effectiveStatus === "verified") {
    const creatorRec = await CreatorsModel.findByPk(creatorId, {
      attributes: ["id", "full_name"],
    });
    nameMatch = checkExactNameMatch(creatorRec?.full_name, attrs.name);
    if (attrs.dob) {
      const dobParts = parseDobParts(attrs.dob);
      const age = dobParts ? calculateAgeFromDob(attrs.dob) : null;
      if (dobParts && age !== null) {
        ageCheck = {
          dobIso: dobParts.iso,
          age,
          isAdult: age >= 18,
        };
      }
    }
  }

  return {
    verified: effectiveStatus === "verified",
    status: effectiveStatus,
    transactionUuid: record.transaction_uuid,
    provider: record.provider,
    verifiedAt: record.verified_at || null,
    attributes:
      effectiveStatus === "verified"
        ? {
            name: attrs.name || null,
            dob: attrs.dob || null,
            gender: attrs.gender || null,
            maskedAadhaar: attrs.maskedAadhaar || null,
            eaadhaar: attrs.eaadhaar || null,
          }
        : null,
    nameMatch,
    ageCheck,
    errorCode: effectiveStatus === "verified" ? null : record.error_code || null,
    errorMessage: effectiveStatus === "verified" ? null : record.error_message || null,
  };
};

module.exports = {
  setDigiLockerHttpHandlerForTests,
  getDigiLockerConfig,
  verifyDigiLockerIdToken,
  initiateDigiLockerOAuthService,
  handleDigiLockerCallbackService,
  getDigiLockerStatusService,
};
