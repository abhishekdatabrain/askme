const express = require('express');
const router = express.Router();
const { protect } = require('../../middlewares/authMiddleware');
const upload = require('../../middlewares/uploadMiddleware');
const {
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
} = require('../../creator/controllers/creatorController');
const {
  getYoutubeAuthUrl,
  youtubeOAuthCallback,
  getYoutubeStatus,
  selectYoutubeChannel,
  disconnectYoutube,
} = require('../../creator/controllers/youtubeController');

/**
 * Public Dynamic Commission Settings (for landing page calculator)
 */
router.get('/commission-settings', getPublicCommissionSettings);

/**
 * Public Authentication Routes
 */
router.post('/register', registerCreator);
router.post('/login', loginCreator);
router.post('/google-auth', googleAuthCreator);
router.post('/whatsapp-otp/send', sendWhatsAppOtpCreator);
router.post('/whatsapp-otp/verify', verifyWhatsAppOtpCreator);
router.post('/sms-otp/send', sendSmsOtpCreator);
router.post('/sms-otp/resend', sendSmsOtpCreator);
router.post('/sms-otp/verify', verifyWhatsAppOtpCreator);
router.post('/trial/complete-profile', upload.single('profile_image'), completeTrialProfileCreator);
router.post('/email-otp/send', sendEmailOtpCreator);
router.post('/email-otp/verify', verifyEmailOtpCreator);
router.post('/truecaller-auth', truecallerAuthCreator);
router.post('/recover-account', recoverCreatorAccount);
router.post('/account/recover', recoverCreatorAccount);

/**
 * Public Viewer Payment & Overlay Routes
 */
router.get('/pay/session/:sessionCode', getPublicSessionDetails);
router.post('/pay/init', initPaymentOrder);
router.post('/pay/verify', verifyUnifiedPayment);
router.post('/pay/process', processViewerDonation);
router.post('/pay/webhook', handlePaymentWebhook);
router.post('/pay/cashfree/order', createCashfreeOrder);
router.post('/pay/cashfree/verify', verifyCashfreeOrder);
router.post('/pay/cashfree/webhook', handleCashfreePaymentWebhook);
router.get('/overlay/data/:identifier', getOverlayData);
router.get('/overlay/alerts/:creatorId', getOverlayAlerts);
router.post('/overlay/broadcast', protect, toggleOverlayBroadcast);
router.get('/live-sessions/:sessionId/messages', getSessionMessages);
router.post('/verify-upi', verifyCreatorUpi);

/**
 * Cashfree KYC Instant Verification Routes (PAN/Aadhaar/Cashfree-DigiLocker commented out in favor of direct MeriPehchaan DigiLocker OAuth)
 */
// router.post('/kyc/verify-pan', verifyPanController);
// router.post('/kyc/verify-aadhaar/send-otp', sendAadhaarOtpController);
// router.post('/kyc/verify-aadhaar/verify-otp', verifyAadhaarOtpController);
// router.post('/kyc/verify-aadhaar', verifyAadhaarController);
// router.post('/kyc/digilocker/init', initDigiLockerSessionController);
// router.post('/kyc/digilocker/verify', verifyDigiLockerSessionController);
// router.post('/kyc/digilocker/send-otp', sendDigiLockerAadhaarOtpController);
// router.post('/kyc/digilocker/verify-otp', verifyDigiLockerAadhaarOtpController);
// router.post('/kyc/pan-to-gstin', panToGstinLookupController);
router.post('/kyc/match-identity', matchIdentityController);
router.post('/kyc/verify-bank', verifyBankController);

/**
 * Private Creator Routes (JWT Protected)
 */
// KYC
router.post('/kyc', protect, submitKyc);
router.get('/kyc/status', protect, getKycStatus);

// Profile & Account Deletion
router.get('/profile', protect, getCreatorProfile);
router.get('/profile/:id', protect, getCreatorProfile);
router.get('/profile/creator/:creatorId', protect, getCreatorProfile);
router.put('/profile', protect, updateCreatorProfile);
router.put('/profile/:id', protect, updateCreatorProfile);
router.delete('/profile', protect, deleteCreatorAccount);
router.delete('/account', protect, deleteCreatorAccount);

// Bank Account & UPI
router.get('/bank-account', protect, getCreatorBankAccount);
router.post('/bank-account', protect, saveCreatorBankAccount);

// Live Sessions Management
router.post('/live-sessions', protect, createLiveSession);
router.get('/live-sessions', protect, getLiveSessions);
router.put('/live-sessions/:id/close', protect, closeLiveSession);
router.put('/live-sessions/:id', protect, closeLiveSession);
router.patch('/live-sessions/:id/close', protect, closeLiveSession);
router.patch('/live-sessions/:id', protect, closeLiveSession);
router.delete('/live-sessions/:id', protect, closeLiveSession);
router.put('/live-sessions/:id/start', protect, startLiveSessionById);
router.put('/live-sessions/:id/qr-status', protect, updateSessionQrStatus);
router.patch('/live-sessions/:id/qr-status', protect, updateSessionQrStatus);
router.get('/live-sessions/:sessionId/questions', protect, getSessionQuestions);
router.post('/live-sessions/chat/reply', protect, replyToDonation);

// Wallet & Withdrawals
router.get('/wallet/details', protect, getCreatorWalletDetails);
router.post('/wallet/withdraw', protect, requestWithdrawal);
router.post('/wallet/withdrawals', protect, requestWithdrawal);
router.get('/wallet/withdrawals', protect, getCreatorWithdrawals);

// Notifications & Donation Status Updates
router.get('/notifications', protect, getCreatorNotifications);
router.put('/notifications/mark-read', protect, markCreatorNotificationsRead);
router.put('/notifications/:id/read', protect, markSingleCreatorNotificationRead);
router.put('/donations/:id/status', protect, updateDonationStatus);

// Membership Tier Plans & Subscribers
router.get('/memberships/plans', getCreatorMembershipPlans);
router.post('/memberships/plans', protect, createCreatorMembershipPlan);
router.put('/memberships/plans/:id', protect, updateCreatorMembershipPlan);
router.delete('/memberships/plans/:id', protect, deleteCreatorMembershipPlan);
router.get('/memberships/subscribers', protect, getCreatorSubscribers);

// Separate YouTube OAuth 2.0 Channel Connection Routes
router.get('/youtube/auth-url', protect, getYoutubeAuthUrl);
router.get('/youtube/callback', youtubeOAuthCallback);
router.get('/youtube/status', protect, getYoutubeStatus);
router.post('/youtube/select-channel', protect, selectYoutubeChannel);
router.post('/youtube/disconnect', protect, disconnectYoutube);

module.exports = router;
