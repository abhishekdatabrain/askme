const { getAuthenticatedCreatorId } = require("../../utils/normalizeInput");
const {
  initiateDigiLockerOAuthService,
  handleDigiLockerCallbackService,
  getDigiLockerStatusService,
} = require("../../services/digilockerOAuthService");

/**
 * POST /api/v1/creator/kyc/digilocker/initiate
 */
const initiateDigiLocker = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    if (!creatorId) {
      return res.status(401).json({ status: "fail", message: "Creator authentication required." });
    }

    const { consentAccepted } = req.body || {};
    const result = await initiateDigiLockerOAuthService(creatorId, {
      consentAccepted: consentAccepted === true,
    });

    return res.status(200).json({
      status: "success",
      message: "DigiLocker authorization initiated.",
      data: result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        status: "fail",
        code: error.code || null,
        message: error.message,
      });
    }
    next(error);
  }
};

/**
 * GET /api/v1/creator/kyc/digilocker/callback
 */
const handleDigiLockerCallback = async (req, res) => {
  try {
    const { code, state, error, error_description } = req.query || {};
    const outcome = await handleDigiLockerCallbackService({
      code,
      state,
      error,
      error_description,
    });
    return res.redirect(outcome.redirectUrl);
  } catch (err) {
    console.error("[DigiLocker Callback Error]:", err.message);
    const frontendBase = String(process.env.FRONTEND_URL || "http://localhost:3000")
      .trim()
      .replace(/\/+$/, "");
    return res.redirect(`${frontendBase}/creators/kyc?verification=digilocker&result=failed`);
  }
};

/**
 * GET /api/v1/creator/kyc/digilocker/status
 */
const getDigiLockerStatus = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    if (!creatorId) {
      return res.status(401).json({ status: "fail", message: "Creator authentication required." });
    }

    const tx = req.query?.tx ? String(req.query.tx) : null;
    const result = await getDigiLockerStatusService(creatorId, tx);

    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        status: "fail",
        code: error.code || null,
        message: error.message,
      });
    }
    next(error);
  }
};

module.exports = {
  initiateDigiLocker,
  handleDigiLockerCallback,
  getDigiLockerStatus,
};
