const express = require('express');
const router = express.Router();
const {
  registerViewer,
  loginViewer,
  googleAuthViewer,
  sendWhatsAppOtpViewer,
  sendSmsOtpViewer,
  verifyWhatsAppOtpViewer,
  sendEmailOtpViewer,
  verifyEmailOtpViewer,
  truecallerAuthViewer,
  getViewerProfile,
  updateViewerProfile,
  uploadViewerAvatar,
  removeViewerAvatar,
  checkUsernameAvailability,
  changeViewerPassword,
  deleteViewerAccount,
  recoverViewerAccount,
  getPublicLiveFeed,
  getCreatorPublicProfile,
  toggleFollowCreator,
  getFollowingCreators,
  getViewerQuestions,
  getPublicPastStreams,
  getPublicCategories,
  saveViewerFcmToken,
  getViewerNotifications,
  markViewerNotificationsRead,
} = require('../../controllers/viewerController');
const { getPublicTestimonials } = require('../../controllers/creatorTestimonialController');
const {
  createVipSubscription,
  getViewerMemberships,
  getPublicVipPlans,
} = require('../../controllers/vipController');
const { protect, optionalProtect } = require('../../middlewares/authMiddleware');
const avatarUpload = require('../../middlewares/avatarUploadMiddleware');

/**
 * @route   POST /api/viewers/register
 * @desc    Register a new Viewer
 * @access  Public
 */
router.post('/register', registerViewer);

/**
 * @route   POST /api/viewers/login
 * @desc    Viewer Login
 * @access  Public
 */
router.post('/login', loginViewer);

/**
 * @route   POST /api/viewers/google-auth
 * @desc    Google OAuth Viewer Login / Register
 * @access  Public
 */
router.post('/google-auth', googleAuthViewer);

/**
 * @route   POST /api/viewers/whatsapp-otp/send
 * @desc    Send WhatsApp OTP to Viewer
 * @access  Public
 */
router.post('/whatsapp-otp/send', sendWhatsAppOtpViewer);

/**
 * @route   POST /api/viewers/whatsapp-otp/verify
 * @desc    Verify WhatsApp OTP and Login Viewer
 * @access  Public
 */
router.post('/whatsapp-otp/verify', verifyWhatsAppOtpViewer);
router.post('/sms-otp/send', sendSmsOtpViewer);
router.post('/sms-otp/resend', sendSmsOtpViewer);
router.post('/sms-otp/verify', verifyWhatsAppOtpViewer);

/**
 * @route   POST /api/viewers/email-otp/send
 * @desc    Send Email OTP for Verification
 * @access  Public
 */
router.post('/email-otp/send', sendEmailOtpViewer);

/**
 * @route   POST /api/viewers/email-otp/verify
 * @desc    Verify Email OTP
 * @access  Public
 */
router.post('/email-otp/verify', verifyEmailOtpViewer);

/**
 * @route   POST /api/viewers/truecaller-auth
 * @desc    Truecaller 1-Tap Auth Viewer
 * @access  Public
 */
router.post('/truecaller-auth', truecallerAuthViewer);

/**
 * @route   GET /api/viewers/profile
 * @desc    Get Viewer Profile
 * @access  Public / Private
 */
router.get('/profile', getViewerProfile);

/**
 * @route   PATCH /api/viewers/profile
 * @desc    Update Viewer Profile (Full name, username, bio, country, avatar, social links, email/mobile with OTP)
 * @access  Private
 */
router.patch('/profile', protect, updateViewerProfile);
router.put('/profile', protect, updateViewerProfile);

/**
 * @route   POST /api/viewers/profile/avatar
 * @desc    Upload Viewer Profile Picture (avatar)
 * @access  Private
 */
router.post('/profile/avatar', protect, avatarUpload.single('avatar'), uploadViewerAvatar);
router.post('/avatar', protect, avatarUpload.single('avatar'), uploadViewerAvatar);

/**
 * @route   DELETE /api/viewers/profile/avatar
 * @desc    Remove Viewer Profile Picture
 * @access  Private
 */
router.delete('/profile/avatar', protect, removeViewerAvatar);
router.delete('/avatar', protect, removeViewerAvatar);

/**
 * @route   GET /api/viewers/check-username
 * @desc    Check username availability
 * @access  Public / Private
 */
router.get('/check-username', checkUsernameAvailability);
router.post('/check-username', checkUsernameAvailability);

/**
 * @route   POST /api/viewers/change-password
 * @desc    Change Viewer Password
 * @access  Private
 */
router.post('/change-password', protect, changeViewerPassword);
router.put('/change-password', protect, changeViewerPassword);
router.post('/profile/change-password', protect, changeViewerPassword);

/**
 * @route   DELETE /api/viewers/account
 * @desc    Delete Viewer Account
 * @access  Private
 */
router.delete('/account', protect, deleteViewerAccount);
router.delete('/profile/account', protect, deleteViewerAccount);
router.post('/account/delete', protect, deleteViewerAccount);

/**
 * @route   POST /api/viewers/recover-account
 * @desc    Recover / Reactivate a deactivated Viewer Account
 * @access  Public
 */
router.post('/recover-account', recoverViewerAccount);
router.post('/account/recover', recoverViewerAccount);

/**
 * @route   GET /api/viewers/public/live-feed
 * @desc    Get Public Live Stream & Creator Feed
 * @access  Public
 */
router.get('/public/live-feed', getPublicLiveFeed);
router.get('/public/creator-testimonials', getPublicTestimonials);

/**
 * @route   GET /api/viewers/public/creators/:username
 * @desc    Get Creator Public Profile
 * @access  Public
 */
router.get('/public/creators/:username', getCreatorPublicProfile);

/**
 * @route   GET /api/viewers/public/past-streams
 * @desc    Get All Past Broadcast Streams / Sessions for Viewers
 * @access  Public
 */
router.get('/public/past-streams', getPublicPastStreams);

/**
 * @route   GET /api/viewers/public/categories
 * @desc    Get Dynamic Categories List for Viewers
 * @access  Public
 */
router.get('/public/categories', getPublicCategories);

/**
 * @route   GET /api/viewers/vip/plans
 * @desc    Get Public Active VIP Plans
 * @access  Public
 */
router.get('/vip/plans', getPublicVipPlans);

/**
 * @route   POST /api/viewers/follow
 * @desc    Follow / Unfollow Creator
 * @access  Public / Private
 */
router.post('/follow', protect, toggleFollowCreator);

/**
 * @route   GET /api/viewers/following
 * @desc    Get List of Followed Creators
 * @access  Public / Private
 */
router.get('/following', protect, getFollowingCreators);

/**
 * @route   POST /api/viewers/vip/subscribe
 * @desc    Create VIP Membership Subscription
 * @access  Public / Private
 */
router.post('/vip/subscribe', optionalProtect, createVipSubscription);
router.post('/vip/subscription', optionalProtect, createVipSubscription);
router.post('/vip-subscribe', optionalProtect, createVipSubscription);
router.post('/membership/subscribe', optionalProtect, createVipSubscription);
router.post('/memberships/subscribe', optionalProtect, createVipSubscription);
router.post('/subscribe', optionalProtect, createVipSubscription);

/**
 * @route   GET /api/viewers/vip/my-memberships
 * @desc    Get Viewer Active VIP Memberships
 * @access  Public / Private
 */
router.get('/vip/my-memberships', optionalProtect, getViewerMemberships);
router.get('/vip/memberships', optionalProtect, getViewerMemberships);
router.get('/memberships', optionalProtect, getViewerMemberships);

/**
 * @route   GET /api/viewers/my-questions
 * @desc    Get All Questions / Donations Asked by Viewer
 * @access  Public / Private
 */
router.get('/my-questions', getViewerQuestions);

/**
 * @route   POST /api/viewers/notification-token
 * @desc    Save Viewer FCM Push Notification Token
 * @access  Public / Private
 */
router.post('/notification-token', saveViewerFcmToken);

/**
 * @route   GET /api/viewers/notifications
 * @desc    Get In-App Notifications for Viewer
 * @access  Private
 */
router.get('/notifications', protect, getViewerNotifications);

/**
 * @route   PUT /api/viewers/notifications/mark-read
 * @desc    Mark All Viewer Notifications as Read
 * @access  Private
 */
router.put('/notifications/mark-read', protect, markViewerNotificationsRead);

module.exports = router;
