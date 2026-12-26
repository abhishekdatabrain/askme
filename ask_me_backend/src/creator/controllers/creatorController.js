/**
 * Production-Grade Creator Controller
 * Maps incoming HTTP requests to Creator Services, normalizing input parameters,
 * enforcing authorization ownership, and returning standardized API responses.
 */

const { getAuthenticatedCreatorId, normalizeCreatorInput } = require("../../utils/normalizeInput")
const { generateAndStoreEmailOtp, verifyStoredEmailOtp } = require("../../utils/emailOtpStore");
const { sendEmailOtp } = require("../../services/emailService");
const {
  registerCreatorService,
  loginCreatorService,
  googleAuthCreatorService,
  sendWhatsAppOtpCreatorService,
  sendSmsOtpCreatorService,
  verifyWhatsAppOtpCreatorService,
  truecallerAuthCreatorService,
  getCreatorProfileService,
  updateCreatorProfileService,
  getCreatorBankAccountService,
  saveCreatorBankAccountService,
  verifyCreatorUpiService,
  deleteCreatorAccountService,
  recoverCreatorAccountService,
  completeTrialProfileCreatorService,
} = require("../services/creatorService");
const {
  submitKycService,
  getKycStatusService,
} = require("../services/kycService");
const {
  createLiveSessionService,
  getLiveSessionsService,
  closeLiveSessionService,
  startLiveSessionByIdService,
  updateSessionQrStatusService,
  getPublicSessionDetailsService,
  getSessionQuestionsService,
} = require("../services/liveSessionService");
const {
  processViewerDonationService,
  handlePaymentWebhookService,
} = require("../services/paymentService");
const {
  getCreatorWalletDetailsService,
} = require("../services/walletService");
const {
  requestWithdrawalService,
  getCreatorWithdrawalsService,
} = require("../services/withdrawalService");
const {
  getSessionMessagesService,
  replyToDonationService,
  getOverlayDataService,
  getOverlayAlertsService,
  updateDonationStatusService,
} = require("../services/chatService");
const { setActiveBroadcast } = require("../../config/socket");
const {
  createCreatorNotificationService,
  getCreatorNotificationsService,
  markCreatorNotificationsReadService,
  markSingleCreatorNotificationReadService,
} = require("../services/notificationService");
const {
  getCreatorMembershipPlansService,
  createCreatorMembershipPlanService,
  updateCreatorMembershipPlanService,
  deleteCreatorMembershipPlanService,
  getCreatorSubscribersService,
} = require("../services/membershipService");

/**
 * Register a new Creator
 */
const registerCreator = async (req, res, next) => {
  try {
    const result = await registerCreatorService(req.body);
    return res.status(201).json({
      status: "success",
      message: "Creator registered successfully.",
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
 * Creator Login
 */
const loginCreator = async (req, res, next) => {
  try {
    const result = await loginCreatorService(req.body);
    return res.status(200).json({
      status: "success",
      message: "Creator login successful!",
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
 * Google Auth Creator Login / Register
 */
const googleAuthCreator = async (req, res, next) => {
  try {

    const result = await googleAuthCreatorService(req.body);
    return res.status(200).json({
      status: "success",
      message: "Creator Google authentication successful!",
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
 * Submit KYC Application
 */
const submitKyc = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.body.creatorId || req.body.creator_id;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await submitKycService(creatorId, req.body);
    return res.status(201).json({
      status: "success",
      message: "KYC Application & Payout Details submitted successfully! Under admin verification.",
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
 * Get KYC Verification Status
 */
const getKycStatus = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.query.creatorId || req.query.creator_id;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await getKycStatusService(creatorId);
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
 * Get Creator Profile
 */
const getCreatorProfile = async (req, res, next) => {
  try {
    const inputs = normalizeCreatorInput(req.body, req.query, req.params);
    const creatorId = getAuthenticatedCreatorId(req) || inputs.creatorId;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator ID is required." });
    }
    const result = await getCreatorProfileService(creatorId);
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
 * Update Creator Profile
 */
const updateCreatorProfile = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.body.creatorId;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await updateCreatorProfileService(creatorId, req.body);
    return res.status(200).json({
      status: "success",
      message: "Profile management settings saved successfully!",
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
 * Start / Create a new Live Session
 */
const createLiveSession = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.body.creatorId;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await createLiveSessionService(creatorId, req.body);
    return res.status(201).json({
      status: "success",
      message: "Live Paid Question Session created successfully!",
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
 * Get Creator Live Sessions List
 */
const getLiveSessions = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.query.creatorId;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await getLiveSessionsService(creatorId, req.query);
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
 * Close Live Session
 */
const closeLiveSession = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    const { id } = req.params;
    const result = await closeLiveSessionService(id, creatorId);
    return res.status(200).json({
      status: "success",
      message: "Live session closed successfully",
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
 * Start Live Session by ID
 */
const startLiveSessionById = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    const { id } = req.params;
    const result = await startLiveSessionByIdService(id, creatorId);
    return res.status(200).json({
      status: "success",
      message: `Live session is now LIVE!`,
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
 * Toggle / Update Live Session QR Code Status (expired vs active)
 */
const updateSessionQrStatus = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    const { id } = req.params;
    const { status, isQrDisabled } = req.body;
    const targetStatus = status || (isQrDisabled ? 'expired' : 'active');
    const result = await updateSessionQrStatusService(id, creatorId, targetStatus);
    return res.status(200).json({
      status: "success",
      message: `QR code status updated to ${targetStatus} successfully`,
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
 * Get Public Live Session Details
 */
const getPublicSessionDetails = async (req, res, next) => {
  try {
    const { sessionCode } = req.params;
    const result = await getPublicSessionDetailsService(sessionCode);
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
 * Process Viewer Donation
 */
const processViewerDonation = async (req, res, next) => {
  try {
    const result = await processViewerDonationService(req.body, req.user);
    return res.status(200).json({
      status: "success",
      message: `Payment of ₹${result.amount.toFixed(2)} completed successfully!`,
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
 * Payment Gateway Webhook
 */
const handlePaymentWebhook = async (req, res, next) => {
  try {
    const result = await handlePaymentWebhookService(req.body, req.headers, req.rawBody);
    return res.status(200).json(result);
  } catch (error) {
    if (error.statusCode === 401) {
      return res.status(401).json({ status: "fail", message: error.message });
    }
    return res.status(200).json({ status: "success", message: "Webhook processed" });
  }
};

const {
  createCashfreeOrderService,
  verifyCashfreeOrderService,
  handleCashfreeWebhookService,
} = require("../../services/cashfreePgService");
const {
  initializePaymentAttemptService,
  verifyPaymentAttemptService,
} = require("../../services/paymentFailoverService");

/**
 * Initialize Unified Payment Order (Razorpay primary -> automatic Cashfree fallback)
 */
const initPaymentOrder = async (req, res, next) => {
  try {
    const result = await initializePaymentAttemptService(req.body, req.user);
    return res.status(200).json({ status: "success", ...result, data: result });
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
 * Verify Unified Payment Order & Execute Paid-Question Workflow Once
 */
const verifyUnifiedPayment = async (req, res, next) => {
  try {
    const result = await verifyPaymentAttemptService(req.body);
    return res.status(200).json({ status: "success", ...result, data: result });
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
 * Create Cashfree Payment Order
 */
const createCashfreeOrder = async (req, res, next) => {
  try {
    const result = await createCashfreeOrderService(req.body, req.user);
    return res.status(200).json({ status: "success", ...result });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    next(error);
  }
};

/**
 * Verify Cashfree Payment Order Status
 */
const verifyCashfreeOrder = async (req, res, next) => {
  try {
    const result = await verifyCashfreeOrderService(req.body);
    return res.status(200).json({ status: "success", ...result });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    next(error);
  }
};

/**
 * Cashfree Payment Gateway Webhook
 */
const handleCashfreePaymentWebhook = async (req, res, next) => {
  try {
    const result = await handleCashfreeWebhookService(req.body, req.headers, req.rawBody);
    return res.status(200).json(result);
  } catch (error) {
    if (error.statusCode === 401) {
      return res.status(401).json({ status: "fail", message: error.message });
    }
    return res.status(200).json({ status: "success", message: "Webhook received" });
  }
};

/**
 * Get OBS Overlay Data
 */
const getOverlayData = async (req, res, next) => {
  try {
    const { identifier } = req.params;
    const result = await getOverlayDataService(identifier);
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
 * Get OBS Overlay Alerts
 */
const getOverlayAlerts = async (req, res, next) => {
  try {
    const { creatorId } = req.params;
    const result = await getOverlayAlertsService(creatorId, req.query);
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
 * Toggle Live Broadcast Question on OBS Overlay (HTTP + Socket fallback)
 */
const toggleOverlayBroadcast = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.user?.id;
    if (!creatorId) {
      return res.status(401).json({ status: "fail", message: "Creator authentication required." });
    }

    const { enable, alertData } = req.body || {};
    if (enable && alertData) {
      const payload = {
        ...alertData,
        creatorId,
      };
      setActiveBroadcast(creatorId, payload);
      return res.status(200).json({
        status: "success",
        message: "Question broadcasted to stream overlay.",
        data: { activeBroadcast: payload },
      });
    }

    setActiveBroadcast(creatorId, null);
    return res.status(200).json({
      status: "success",
      message: "Question removed from stream overlay.",
      data: { activeBroadcast: null },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get Creator Wallet Details & Transaction History
 */
const getCreatorWalletDetails = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.query.creatorId;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await getCreatorWalletDetailsService(creatorId, req.query);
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
 * Request Payout Withdrawal
 */
const requestWithdrawal = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.body.creatorId;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await requestWithdrawalService(creatorId, req.body);
    return res.status(200).json({
      status: "success",
      message: `Payout withdrawal request of ₹${result.amount.toFixed(2)} submitted successfully! Admin will settle to your bank account.`,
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
 * Get Creator Withdrawals History
 */
const getCreatorWithdrawals = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.query.creatorId;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await getCreatorWithdrawalsService(creatorId, req.query);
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
 * Get Creator Saved Bank Account
 */
const getCreatorBankAccount = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.query.creatorId;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const bankAccount = await getCreatorBankAccountService(creatorId);
    return res.status(200).json({
      status: "success",
      data: { bankAccount },
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    next(error);
  }
};

/**
 * Save Creator Bank Account
 */
const saveCreatorBankAccount = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.body.creatorId;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const bankAccount = await saveCreatorBankAccountService(creatorId, req.body);
    return res.status(200).json({
      status: "success",
      message: "Bank account / payout details saved successfully!",
      data: { bankAccount },
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    next(error);
  }
};

/**
 * Verify UPI ID
 */
const verifyCreatorUpi = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.body.creatorId;
    const result = await verifyCreatorUpiService(creatorId, req.body.upiId);
    return res.status(200).json({
      status: "success",
      message: "UPI ID Verified",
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
 * Get Session Chat Messages
 */
const getSessionMessages = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const result = await getSessionMessagesService(sessionId);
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
 * Reply to Viewer Donation
 */
const replyToDonation = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.body.creatorId;
    const result = await replyToDonationService(creatorId, req.body);
    return res.status(200).json({
      status: "success",
      message: "Paid Question reply sent successfully!",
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
 * Trigger & Create Creator Notification
 */
const createCreatorNotification = async (payload) => {
  return await createCreatorNotificationService(payload);
};

/**
 * Get Creator Notifications
 */
const getCreatorNotifications = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.query.creatorId;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await getCreatorNotificationsService(creatorId);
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
 * Mark all creator notifications read
 */
const markCreatorNotificationsRead = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.query.creatorId || req.body.creatorId;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await markCreatorNotificationsReadService(creatorId);
    return res.status(200).json({
      status: "success",
      message: result.message,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    next(error);
  }
};

/**
 * Mark single creator notification read
 */
const markSingleCreatorNotificationRead = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    const { id } = req.params;
    const result = await markSingleCreatorNotificationReadService(id, creatorId);
    return res.status(200).json({
      status: "success",
      message: result.message,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    next(error);
  }
};

/**
 * Update Donation Status ('read' or 'cancelled')
 */
const updateDonationStatus = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    const { id } = req.params;
    const { status } = req.body;
    const result = await updateDonationStatusService(id, status, creatorId);
    return res.status(200).json({
      status: "success",
      message: `Paid Question status updated to ${status}`,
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
 * Get Session Questions / Donations
 */
const getSessionQuestions = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const result = await getSessionQuestionsService(sessionId, req.query);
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
 * Get Creator Membership Tier Plans
 */
const getCreatorMembershipPlans = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.query.creatorId;
    const result = await getCreatorMembershipPlansService(creatorId);
    return res.status(200).json({
      status: "success",
      total: result.plans.length,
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
 * Create Creator Membership Plan
 */
const createCreatorMembershipPlan = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.body.creatorId;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await createCreatorMembershipPlanService(creatorId, req.body);
    return res.status(201).json({
      status: "success",
      message: "New Membership Tier created & published live!",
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
 * Update Creator Membership Plan
 */
const updateCreatorMembershipPlan = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    const { id } = req.params;
    const result = await updateCreatorMembershipPlanService(creatorId, id, req.body);
    return res.status(200).json({
      status: "success",
      message: "Membership Tier updated successfully!",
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
 * Delete Creator Membership Plan
 */
const deleteCreatorMembershipPlan = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    const { id } = req.params;
    const result = await deleteCreatorMembershipPlanService(creatorId, id);
    return res.status(200).json({
      status: "success",
      message: result.message,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    next(error);
  }
};

const cashfreeVerificationService = require("../../services/cashfreeVerificationService");

/**
 * Get Creator Active Subscribers
 */
const getCreatorSubscribers = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.query.creatorId;
    if (!creatorId) {
      return res.status(400).json({ status: "fail", message: "Creator authentication required." });
    }
    const result = await getCreatorSubscribersService(creatorId);
    return res.status(200).json({
      status: "success",
      total: result.total,
      data: { subscribers: result.subscribers },
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ status: "fail", message: error.message });
    }
    next(error);
  }
};

const verifyPanController = async (req, res, next) => {
  try {
    const { panNumber, name } = req.body;
    const result = (await cashfreeVerificationService.verifyPan({ panNumber, name })) || {
      success: false,
      message: "PAN verification service returned empty response.",
    };
    return res.status(result.success ? 200 : 400).json({
      status: result.success ? "success" : "fail",
      message: result.message || "PAN verification processed.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Cashfree Aadhaar OKYC Step 1: Send OTP
 */
const sendAadhaarOtpController = async (req, res, next) => {
  try {
    const { aadhaarNumber } = req.body;
    const result = (await cashfreeVerificationService.sendAadhaarOtp({ aadhaarNumber })) || {
      success: false,
      message: "Aadhaar OTP service returned empty response.",
    };
    return res.status(result.success ? 200 : 400).json({
      status: result.success ? "success" : "fail",
      message: result.message || "Aadhaar OTP processed.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Cashfree Aadhaar OKYC Step 2: Verify OTP
 */
const verifyAadhaarOtpController = async (req, res, next) => {
  try {
    const { otp, refId, aadhaarNumber, name } = req.body;
    const result = (await cashfreeVerificationService.verifyAadhaarOtp({ otp, refId, aadhaarNumber, name })) || {
      success: false,
      message: "Aadhaar OTP verification service returned empty response.",
    };
    return res.status(result.success ? 200 : 400).json({
      status: result.success ? "success" : "fail",
      message: result.message || "Aadhaar verification processed.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const verifyAadhaarController = async (req, res, next) => {
  try {
    const { aadhaarNumber, name } = req.body;
    const result = (await cashfreeVerificationService.verifyAadhaar({ aadhaarNumber, name })) || {
      success: false,
      message: "Aadhaar verification service returned empty response.",
    };
    return res.status(result.success ? 200 : 400).json({
      status: result.success ? "success" : "fail",
      message: result.message || "Aadhaar verification processed.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Backend PAN + Aadhaar Identity Match Controller
 */
const matchIdentityController = async (req, res, next) => {
  try {
    const { panName, aadhaarName, panDob, aadhaarDob } = req.body;
    const result = cashfreeVerificationService.matchIdentity({ panName, aadhaarName, panDob, aadhaarDob });
    return res.status(200).json({
      status: "success",
      message: result.message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Verify Creator Bank Account via Cashfree Verification Suite (Penny Drop)
 */
const verifyBankController = async (req, res, next) => {
  try {
    const { accountNumber, ifscCode, name, phone, verifiedIdentityName } = req.body;
    const result = (await cashfreeVerificationService.verifyBankAccount({ accountNumber, ifscCode, name, phone, verifiedIdentityName })) || {
      success: false,
      message: "Bank verification service returned empty response.",
    };
    return res.status(result.success ? 200 : 400).json({
      status: result.success ? "success" : "fail",
      message: result.message || "Bank account verification processed.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Initialize Cashfree DigiLocker Session Controller
 */
const initDigiLockerSessionController = async (req, res, next) => {
  try {
    const { redirectUrl, verificationId } = req.body;
    const result = await cashfreeVerificationService.initDigiLockerSession({ redirectUrl, verificationId });
    return res.status(result.success ? 200 : 400).json({
      status: result.success ? "success" : "fail",
      message: result.message || "DigiLocker session initialized.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Verify Cashfree DigiLocker Session / Document Controller
 */
const verifyDigiLockerSessionController = async (req, res, next) => {
  try {
    const { verificationId, name } = req.body;
    const result = await cashfreeVerificationService.getDigiLockerDetails({ verificationId, name });
    return res.status(result.success ? 200 : 400).json({
      status: result.success ? "success" : "fail",
      message: result.message || "DigiLocker verification processed.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Cashfree PAN to GSTIN Lookup Controller
 */
const panToGstinLookupController = async (req, res, next) => {
  try {
    const { panNumber } = req.body;
    const result = await cashfreeVerificationService.panToGstinLookup({ panNumber });
    return res.status(result.success ? 200 : 400).json({
      status: result.success ? "success" : "fail",
      message: result.message || "PAN to GSTIN lookup processed.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Cashfree DigiLocker Aadhaar OTP Step 1: Send OTP Controller
 */
const sendDigiLockerAadhaarOtpController = async (req, res, next) => {
  try {
    const { aadhaarNumber } = req.body;
    const result = await cashfreeVerificationService.sendDigiLockerAadhaarOtp({ aadhaarNumber });
    return res.status(result.success ? 200 : 400).json({
      status: result.success ? "success" : "fail",
      message: result.message || "DigiLocker Aadhaar OTP processed.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Cashfree DigiLocker Aadhaar OTP Step 2: Verify OTP Controller
 */
const verifyDigiLockerAadhaarOtpController = async (req, res, next) => {
  try {
    const { otp, securityPin, refId, aadhaarNumber, name } = req.body;
    const result = await cashfreeVerificationService.verifyDigiLockerAadhaarOtp({ otp, securityPin, refId, aadhaarNumber, name });
    return res.status(result.success ? 200 : 400).json({
      status: result.success ? "success" : "fail",
      message: result.message || "DigiLocker Aadhaar OTP verification processed.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Send WhatsApp OTP Creator
 */
const sendWhatsAppOtpCreator = async (req, res, next) => {
  try {
    const clientIp = req.ip || req.headers['x-forwarded-for'] || 'trial_creator_client';
    const result = await sendWhatsAppOtpCreatorService({ ...req.body, clientIp });
    return res.status(200).json({
      status: "success",
      message: result.message || "OTP sent via WhatsApp!",
      isTrial: !!result.isTrial,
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
 * Send SMS OTP Creator via BhashSMS
 */
const sendSmsOtpCreator = async (req, res, next) => {
  try {
    const clientIp = req.ip || req.headers['x-forwarded-for'] || 'trial_creator_client';
    const result = await sendSmsOtpCreatorService({ ...req.body, clientIp });
    return res.status(200).json({
      status: "success",
      message: result.message || "OTP sent via SMS!",
      isTrial: !!result.isTrial,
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
 * Verify WhatsApp OTP Creator
 */
const verifyWhatsAppOtpCreator = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req) || req.body.creatorId || req.body.creator_id;
    const clientIp = req.ip || req.headers['x-forwarded-for'] || 'trial_creator_client';
    const result = await verifyWhatsAppOtpCreatorService({ ...req.body, creatorId, clientIp });

    if (result.isTrial) {
      return res.status(200).json({
        status: "success",
        message: result.message || (result.profileCompleted ? "Trial creator authentication successful!" : "Trial demo OTP verified. Mandatory profile completion required."),
        isTrial: true,
        profileCompleted: !!result.profileCompleted,
        trialSessionId: result.trialSessionId,
        trialTempToken: result.trialTempToken,
        data: result,
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Mobile number verified and updated successfully!",
      data: result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        status: "fail",
        code: error.code || undefined,
        message: error.message,
      });
    }
    next(error);
  }
};

/**
 * Complete Trial Creator Profile
 */
const completeTrialProfileCreator = async (req, res, next) => {
  try {
    const clientIp = req.ip || req.headers['x-forwarded-for'] || 'trial_creator_client';
    const payload = { ...req.body };
    if (req.file) {
      payload.profile_image = `/uploads/profiles/${req.file.filename}`;
      payload.profileImage = `/uploads/profiles/${req.file.filename}`;
    }
    const result = await completeTrialProfileCreatorService(payload, clientIp);
    return res.status(200).json({
      status: "success",
      message: "Trial creator profile activated successfully!",
      data: result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        status: "fail",
        code: error.code || undefined,
        message: error.message,
      });
    }
    next(error);
  }
};

/**
 * Truecaller 1-Tap Auth Creator
 */
const truecallerAuthCreator = async (req, res, next) => {
  try {
    const result = await truecallerAuthCreatorService(req.body);
    return res.status(200).json({
      status: "success",
      message: "Creator Truecaller login successful!",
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
 * Public Dynamic Commission Settings Endpoint for Homepage Calculator & Widgets
 */
const getPublicCommissionSettings = async (req, res, next) => {
  try {
    const commissionService = require('../../admin/services/commissionService');
    const settings = await commissionService.getCommissionSettings();
    return res.status(200).json({
      status: "success",
      data: settings,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Send Email OTP Creator
 */
const sendEmailOtpCreator = async (req, res, next) => {
  try {
    const { email } = req.body;
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      return res.status(400).json({
        status: 'fail',
        message: 'Please enter a valid email address.',
      });
    }

    const { otp } = generateAndStoreEmailOtp(cleanEmail);

    await sendEmailOtp({ email: cleanEmail, otp });

    return res.status(200).json({
      status: 'success',
      message: 'Verification code sent to your email (expires in 10 minutes).',
      expiresMinutes: 10,
      ...(process.env.NODE_ENV !== 'production' ? { debugOtp: otp } : {}),
    });
  } catch (error) {
    console.error('SEND EMAIL OTP CREATOR ERROR:', error);
    next(error);
  }
};

/**
 * Verify Email OTP Creator
 */
const verifyEmailOtpCreator = async (req, res, next) => {
  try {
    const { email, otp } = req.body;
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanEmail || !otp) {
      return res.status(400).json({
        status: 'fail',
        message: 'Email address and 6-digit OTP code are required.',
      });
    }

    const verification = verifyStoredEmailOtp(cleanEmail, otp);
    if (!verification.valid) {
      return res.status(400).json({
        status: 'fail',
        message: verification.message,
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Email address verified successfully!',
    });
  } catch (error) {
    console.error('VERIFY EMAIL OTP CREATOR ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Deactivate Creator Account (Stage 1 Soft Delete)
 * @route   DELETE /api/creators/account
 * @access  Private (JWT Protected)
 */
const deleteCreatorAccount = async (req, res, next) => {
  try {
    const creatorId = getAuthenticatedCreatorId(req);
    if (!creatorId) {
      return res.status(401).json({
        status: "error",
        message: "Authentication required. Please log in.",
      });
    }

    if (!req.user || req.user.role !== "creator") {
      return res.status(403).json({
        status: "error",
        message: "Forbidden. Only creator accounts can access this endpoint.",
      });
    }

    if (String(req.user.id) !== String(creatorId)) {
      return res.status(403).json({
        status: "error",
        message: "Forbidden. You cannot deactivate another creator's account.",
      });
    }

    const result = await deleteCreatorAccountService(creatorId);

    // Clear all creator authentication cookies
    res.clearCookie("askme_token", { path: "/" });
    res.clearCookie("askme_user", { path: "/" });
    res.clearCookie("askme_creator_token", { path: "/" });
    res.clearCookie("askme_creator_user", { path: "/" });

    return res.status(200).json({
      status: "success",
      message: result.message || "Your request to delete your AskMe Creator account has been successfully processed. A confirmation email has been sent to your registered email address.",
      data: {
        status: result.status || "PENDING_DELETION",
        deleted_at: result.deleted_at,
        scheduled_permanent_deletion_at: result.scheduled_permanent_deletion_at,
      },
    });
  } catch (error) {
    console.error("DEACTIVATE CREATOR ACCOUNT ERROR:", error);
    next(error);
  }
};

/**
 * @desc    Recover / Reactivate a deactivated Creator Account
 * @route   POST /api/creators/recover-account
 * @access  Public
 */
const recoverCreatorAccount = async (req, res, next) => {
  try {
    const result = await recoverCreatorAccountService(req.body);

    res.cookie("askme_creator_token", result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
    });

    return res.status(200).json({
      status: "success",
      message: result.message,
      data: {
        token: result.token,
        creator: result.creator,
      },
    });
  } catch (error) {
    console.error("RECOVER CREATOR ACCOUNT ERROR:", error);
    next(error);
  }
};

module.exports = {
  registerCreator,
  loginCreator,
  recoverCreatorAccount,
  googleAuthCreator,
  sendWhatsAppOtpCreator,
  sendSmsOtpCreator,
  verifyWhatsAppOtpCreator,
  sendEmailOtpCreator,
  verifyEmailOtpCreator,
  truecallerAuthCreator,
  submitKyc,
  getKycStatus,
  getCreatorProfile,
  updateCreatorProfile,
  deleteCreatorAccount,
  createLiveSession,
  getLiveSessions,
  closeLiveSession,
  startLiveSessionById,
  updateSessionQrStatus,
  getPublicSessionDetails,
  processViewerDonation,
  initPaymentOrder,
  verifyUnifiedPayment,
  getOverlayData,
  getOverlayAlerts,
  toggleOverlayBroadcast,
  handlePaymentWebhook,
  createCashfreeOrder,
  verifyCashfreeOrder,
  handleCashfreePaymentWebhook,
  getCreatorWalletDetails,
  requestWithdrawal,
  getCreatorWithdrawals,
  getCreatorBankAccount,
  saveCreatorBankAccount,
  getSessionMessages,
  replyToDonation,
  createCreatorNotification,
  getCreatorNotifications,
  markCreatorNotificationsRead,
  markSingleCreatorNotificationRead,
  updateDonationStatus,
  verifyCreatorUpi,
  getSessionQuestions,
  getCreatorMembershipPlans,
  createCreatorMembershipPlan,
  updateCreatorMembershipPlan,
  deleteCreatorMembershipPlan,
  getCreatorSubscribers,
  verifyPanController,
  sendAadhaarOtpController,
  verifyAadhaarOtpController,
  verifyAadhaarController,
  matchIdentityController,
  verifyBankController,
  initDigiLockerSessionController,
  verifyDigiLockerSessionController,
  sendDigiLockerAadhaarOtpController,
  verifyDigiLockerAadhaarOtpController,
  panToGstinLookupController,
  getPublicCommissionSettings,
  completeTrialProfileCreator,
};
