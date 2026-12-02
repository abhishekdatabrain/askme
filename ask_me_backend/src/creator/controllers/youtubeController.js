const { getAuthenticatedCreatorId } = require("../../utils/normalizeInput");
const {
  getYoutubeAuthUrlService,
  handleYoutubeCallbackService,
  getYoutubeStatusService,
  selectYoutubeChannelService,
  disconnectYoutubeService,
} = require("../services/youtubeService");

const getFrontendKycUrl = (queryParams = {}) => {
  const baseUrl = (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/+$/, "");
  const params = new URLSearchParams(queryParams);
  const qs = params.toString();
  return `${baseUrl}/creators/kyc${qs ? `?${qs}` : ""}`;
};

/**
 * @desc    Generate YouTube OAuth 2.0 Authorization URL
 * @route   GET /api/creators/youtube/auth-url
 * @access  Private (Creator JWT)
 */
const getYoutubeAuthUrl = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    if (!creatorId) {
      return res.status(401).json({ status: "fail", message: "Creator authentication required." });
    }
    const forceConsent = req.query.force === "true" || req.query.change === "true";
    const result = await getYoutubeAuthUrlService(creatorId, { forceConsent });
    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    next(error);
  }
};

/**
 * @desc    Handle Google YouTube OAuth 2.0 Callback
 * @route   GET /api/creators/youtube/callback
 * @access  Public (Validated via HMAC-signed OAuth state)
 */
const youtubeOAuthCallback = async (req, res) => {
  try {
    const { code, state, error } = req.query;
    const result = await handleYoutubeCallbackService({ code, state, error });
    return res.redirect(getFrontendKycUrl({ youtube: result.status }));
  } catch (err) {
    console.error("[YouTube OAuth Callback Error]:", err.message);
    return res.redirect(
      getFrontendKycUrl({
        youtube: "error",
        reason: err.message || "YouTube authorization failed.",
      })
    );
  }
};

/**
 * @desc    Get Connected YouTube Channel Status for Authenticated Creator
 * @route   GET /api/creators/youtube/status
 * @access  Private (Creator JWT)
 */
const getYoutubeStatus = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    if (!creatorId) {
      return res.status(401).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await getYoutubeStatusService(creatorId);
    return res.status(200).json({
      status: "success",
      data: result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    next(error);
  }
};

/**
 * @desc    Select a Specific YouTube Channel (Multi-channel Google Account)
 * @route   POST /api/creators/youtube/select-channel
 * @access  Private (Creator JWT)
 */
const selectYoutubeChannel = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    if (!creatorId) {
      return res.status(401).json({ status: "fail", message: "Creator authentication required." });
    }
    const { channelId } = req.body;
    const result = await selectYoutubeChannelService(creatorId, channelId);
    return res.status(200).json({
      status: "success",
      message: "YouTube channel connected successfully!",
      data: result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    next(error);
  }
};

/**
 * @desc    Disconnect YouTube Channel & Revoke Stored Credentials
 * @route   POST /api/creators/youtube/disconnect
 * @access  Private (Creator JWT)
 */
const disconnectYoutube = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    if (!creatorId) {
      return res.status(401).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await disconnectYoutubeService(creatorId);
    return res.status(200).json({
      status: "success",
      message: "YouTube channel disconnected successfully.",
      data: result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    next(error);
  }
};

module.exports = {
  getYoutubeAuthUrl,
  youtubeOAuthCallback,
  getYoutubeStatus,
  selectYoutubeChannel,
  disconnectYoutube,
};
