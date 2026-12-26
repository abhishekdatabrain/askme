// AskMe Frontend Central API Configuration
export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:5003/api';
export const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || (process.env.NEXT_PUBLIC_API_BASE_URL ? process.env.NEXT_PUBLIC_API_BASE_URL.replace(/\/api\/?$/, '') : 'http://localhost:5003');

export const API_ENDPOINTS = {
  AUTH: {
    LOGIN: `${API_BASE_URL}/adminauth/login`,
    REGISTER: `${API_BASE_URL}/adminauth/register`,
    WHATSAPP_SEND_OTP: `${API_BASE_URL}/adminauth/whatsapp-otp/send`,
    WHATSAPP_VERIFY_OTP: `${API_BASE_URL}/adminauth/whatsapp-otp/verify`,
    CREATOR_REGISTER: `${API_BASE_URL}/auth/creator/register`,
    LOGOUT: `${API_BASE_URL}/auth/logout`,
    ME: `${API_BASE_URL}/auth/me`,
  },
  CREATORS: {
    REGISTER: `${API_BASE_URL}/creators/register`,
    LOGIN: `${API_BASE_URL}/creators/login`,
    GOOGLE_AUTH: `${API_BASE_URL}/creators/google-auth`,
    WHATSAPP_SEND_OTP: `${API_BASE_URL}/creators/whatsapp-otp/send`,
    WHATSAPP_VERIFY_OTP: `${API_BASE_URL}/creators/whatsapp-otp/verify`,
    SMS_SEND_OTP: `${API_BASE_URL}/creators/sms-otp/send`,
    SMS_VERIFY_OTP: `${API_BASE_URL}/creators/sms-otp/verify`,
    TRIAL_COMPLETE_PROFILE: `${API_BASE_URL}/creators/trial/complete-profile`,
    EMAIL_SEND_OTP: `${API_BASE_URL}/creators/email-otp/send`,
    EMAIL_VERIFY_OTP: `${API_BASE_URL}/creators/email-otp/verify`,
    TRUECALLER_AUTH: `${API_BASE_URL}/creators/truecaller-auth`,
    LIST: `${API_BASE_URL}/admin/creators`,
    SUBMIT_KYC: `${API_BASE_URL}/creators/kyc`,
    KYC_STATUS: `${API_BASE_URL}/creators/kyc/status`,
    PROFILE: `${API_BASE_URL}/creators/profile`,
    DELETE_ACCOUNT: `${API_BASE_URL}/creators/account`,
    RECOVER_ACCOUNT: `${API_BASE_URL}/creators/recover-account`,
    LIVE_SESSIONS: `${API_BASE_URL}/creators/live-sessions`,
    PAY_SESSION: `${API_BASE_URL}/creators/pay/session`,
    PAY_INIT: `${API_BASE_URL}/creators/pay/init`,
    PAY_VERIFY: `${API_BASE_URL}/creators/pay/verify`,
    PAY_PROCESS: `${API_BASE_URL}/creators/pay/process`,
    CASHFREE_ORDER: `${API_BASE_URL}/creators/pay/cashfree/order`,
    CASHFREE_VERIFY: `${API_BASE_URL}/creators/pay/cashfree/verify`,
    OVERLAY_DATA: `${API_BASE_URL}/creators/overlay/data`,
    OVERLAY_ALERTS: `${API_BASE_URL}/creators/overlay/alerts`,
    OVERLAY_BROADCAST: `${API_BASE_URL}/creators/overlay/broadcast`,
    WALLET_DETAILS: `${API_BASE_URL}/creators/wallet/details`,
    WALLET_WITHDRAW: `${API_BASE_URL}/creators/wallet/withdraw`,
    WALLET_WITHDRAWALS: `${API_BASE_URL}/creators/wallet/withdrawals`,
    BANK_ACCOUNT: `${API_BASE_URL}/creators/bank-account`,
    CHAT_MESSAGES: `${API_BASE_URL}/creators/live-sessions`,
    CHAT_REPLY: `${API_BASE_URL}/creators/live-sessions/chat/reply`,
    NOTIFICATIONS: `${API_BASE_URL}/creators/notifications`,
    DONATION_STATUS: `${API_BASE_URL}/creators/donations`,
    VERIFY_UPI: `${API_BASE_URL}/creators/verify-upi`,
    // Cashfree PAN / Aadhaar / Legacy DigiLocker KYC routes (commented out in favor of DigiLocker OAuth V1)
    // VERIFY_PAN: `${API_BASE_URL}/creators/kyc/verify-pan`,
    // VERIFY_AADHAAR_SEND_OTP: `${API_BASE_URL}/creators/kyc/verify-aadhaar/send-otp`,
    // VERIFY_AADHAAR_VERIFY_OTP: `${API_BASE_URL}/creators/kyc/verify-aadhaar/verify-otp`,
    // VERIFY_AADHAAR: `${API_BASE_URL}/creators/kyc/verify-aadhaar`,
    // DIGILOCKER_INIT: `${API_BASE_URL}/creators/kyc/digilocker/init`,
    // DIGILOCKER_VERIFY: `${API_BASE_URL}/creators/kyc/digilocker/verify`,
    // DIGILOCKER_SEND_OTP: `${API_BASE_URL}/creators/kyc/digilocker/send-otp`,
    // DIGILOCKER_VERIFY_OTP: `${API_BASE_URL}/creators/kyc/digilocker/verify-otp`,
    // PAN_TO_GSTIN: `${API_BASE_URL}/creators/kyc/pan-to-gstin`,
    DIGILOCKER_V1_INITIATE: `${API_BASE_URL}/v1/creator/kyc/digilocker/initiate`,
    DIGILOCKER_V1_STATUS: `${API_BASE_URL}/v1/creator/kyc/digilocker/status`,
    MATCH_IDENTITY: `${API_BASE_URL}/creators/kyc/match-identity`,
    VERIFY_BANK: `${API_BASE_URL}/creators/kyc/verify-bank`,
    MEMBERSHIPS_PLANS: `${API_BASE_URL}/creators/memberships/plans`,
    MEMBERSHIPS_SUBSCRIBERS: `${API_BASE_URL}/creators/memberships/subscribers`,
    COMMISSION_SETTINGS: `${API_BASE_URL}/creators/commission-settings`,
    YOUTUBE_AUTH_URL: `${API_BASE_URL}/creators/youtube/auth-url`,
    YOUTUBE_STATUS: `${API_BASE_URL}/creators/youtube/status`,
    YOUTUBE_SELECT_CHANNEL: `${API_BASE_URL}/creators/youtube/select-channel`,
    YOUTUBE_DISCONNECT: `${API_BASE_URL}/creators/youtube/disconnect`,
  },
  ADMIN: {
    DASHBOARD: `${API_BASE_URL}/admin/dashboard`,
    SEARCH: `${API_BASE_URL}/admin/search`,
    CREATORS: `${API_BASE_URL}/admin/creators`,
    VIEWERS: `${API_BASE_URL}/admin/viewers`,
    KYC: `${API_BASE_URL}/admin/kyc`,
    LIVE_SESSIONS: `${API_BASE_URL}/admin/live-sessions`,
    PAYMENTS: `${API_BASE_URL}/admin/payments`,
    WALLETS: `${API_BASE_URL}/admin/wallets`,
    SETTLE_MONTH: `${API_BASE_URL}/admin/wallet/settle-month`,
    WITHDRAWALS: `${API_BASE_URL}/admin/withdrawals`,
    COMMISSION: `${API_BASE_URL}/admin/commission`,
    REPORTS: `${API_BASE_URL}/admin/reports`,
    NOTIFICATIONS: `${API_BASE_URL}/admin/notifications`,
    NOTIFICATION_TOKEN: `${API_BASE_URL}/admin/notification-token`,
    OPERATIONS: `${API_BASE_URL}/admin/operations`,
    MEMBERSHIPS_OVERVIEW: `${API_BASE_URL}/admin/memberships/overview`,
    MEMBERSHIPS_PLANS: `${API_BASE_URL}/admin/memberships/plans`,
    MEMBERSHIPS_SUBSCRIPTIONS: `${API_BASE_URL}/admin/memberships/subscriptions`,
    MEMBERSHIPS_CREATORS: `${API_BASE_URL}/admin/memberships/creators`,
    MEMBERSHIPS_ASSIGN: `${API_BASE_URL}/admin/memberships/assign`,
    DEACTIVATED_ACCOUNTS: `${API_BASE_URL}/admin/deactivated-accounts`,
    REACTIVATE_ACCOUNT: `${API_BASE_URL}/admin/deactivated-accounts/reactivate`,
  },
  VIEWERS: {
    REGISTER: `${API_BASE_URL}/viewers/register`,
    LOGIN: `${API_BASE_URL}/viewers/login`,
    GOOGLE_AUTH: `${API_BASE_URL}/viewers/google-auth`,
    WHATSAPP_SEND_OTP: `${API_BASE_URL}/viewers/whatsapp-otp/send`,
    WHATSAPP_VERIFY_OTP: `${API_BASE_URL}/viewers/whatsapp-otp/verify`,
    SMS_SEND_OTP: `${API_BASE_URL}/viewers/sms-otp/send`,
    SMS_VERIFY_OTP: `${API_BASE_URL}/viewers/sms-otp/verify`,
    EMAIL_SEND_OTP: `${API_BASE_URL}/viewers/email-otp/send`,
    EMAIL_VERIFY_OTP: `${API_BASE_URL}/viewers/email-otp/verify`,
    TRUECALLER_AUTH: `${API_BASE_URL}/viewers/truecaller-auth`,
    TRUECALLER_VIEWER_AUTH: `${API_BASE_URL}/auth/truecaller/viewer`,
    PROFILE: `${API_BASE_URL}/viewers/profile`,
    PROFILE_AVATAR: `${API_BASE_URL}/viewers/profile/avatar`,
    CHECK_USERNAME: `${API_BASE_URL}/viewers/check-username`,
    CHANGE_PASSWORD: `${API_BASE_URL}/viewers/change-password`,
    DELETE_ACCOUNT: `${API_BASE_URL}/viewers/account`,
    RECOVER_ACCOUNT: `${API_BASE_URL}/viewers/recover-account`,
    PUBLIC_LIVE_FEED: `${API_BASE_URL}/viewers/public/live-feed`,
    PUBLIC_CREATOR_PROFILE: `${API_BASE_URL}/viewers/public/creators`,
    FOLLOW: `${API_BASE_URL}/viewers/follow`,
    FOLLOWING: `${API_BASE_URL}/viewers/following`,
    VIP_SUBSCRIBE: `${API_BASE_URL}/viewers/vip/subscribe`,
    VIP_MY_MEMBERSHIPS: `${API_BASE_URL}/viewers/vip/my-memberships`,
    VIP_CANCEL: `${API_BASE_URL}/viewers/vip/cancel`,
    VIP_PLANS: `${API_BASE_URL}/viewers/vip/plans`,
    MY_QUESTIONS: `${API_BASE_URL}/viewers/my-questions`,
    PUBLIC_PAST_STREAMS: `${API_BASE_URL}/viewers/public/past-streams`,
    PUBLIC_CATEGORIES: `${API_BASE_URL}/viewers/public/categories`,
    NOTIFICATIONS: `${API_BASE_URL}/viewers/notifications`,
    NOTIFICATION_TOKEN: `${API_BASE_URL}/viewers/notification-token`,
  },
  UPLOAD: `${API_BASE_URL}/upload`,
  KYC: `${API_BASE_URL}/admin/kyc`,
  PAYOUTS: `${API_BASE_URL}/admin/withdrawals`,
  TESTIMONIALS: {
    PUBLIC: `${API_BASE_URL}/public/creator-testimonials`,
    ADMIN: `${API_BASE_URL}/admin/creator-testimonials`,
  },
  POLICIES: {
    PUBLIC_LIST: `${API_BASE_URL}/public/policies`,
    PUBLIC_BY_SLUG: (slug) => `${API_BASE_URL}/public/policies/${slug}`,
    RECORD_CONSENT: `${API_BASE_URL}/public/policies/consent`,
    CHECK_CONSENT: (slug) => `${API_BASE_URL}/public/policies/consent/${slug}`,
    ADMIN_LIST: `${API_BASE_URL}/admin/legal-policies`,
    ADMIN_BY_ID: (id) => `${API_BASE_URL}/admin/legal-policies/${id}`,
    ADMIN_CREATE: `${API_BASE_URL}/admin/legal-policies`,
    ADMIN_UPDATE: (id) => `${API_BASE_URL}/admin/legal-policies/${id}`,
    ADMIN_PUBLISH: (id) => `${API_BASE_URL}/admin/legal-policies/${id}/publish`,
    ADMIN_UNPUBLISH: (id) => `${API_BASE_URL}/admin/legal-policies/${id}/unpublish`,
    ADMIN_VERSIONS: (id) => `${API_BASE_URL}/admin/legal-policies/${id}/versions`,
    ADMIN_DISCARD_DRAFT: (id) => `${API_BASE_URL}/admin/legal-policies/${id}/discard-draft`,
    ADMIN_CONSENTS: `${API_BASE_URL}/admin/legal-policies/consents`,
  },
  CONTACT: {
    SUBMIT: `${API_BASE_URL}/contact/submit`,
    MESSAGES: `${API_BASE_URL}/contact/messages`,
    MY_TICKETS: `${API_BASE_URL}/contact/my-tickets`,
    UPDATE_STATUS: (id) => `${API_BASE_URL}/contact/messages/${id}/status`,
  },
  TICKETS: {
    CREATE: `${API_BASE_URL}/tickets/create`,
    MY_TICKETS: `${API_BASE_URL}/tickets/my-tickets`,
    ADMIN_ALL: `${API_BASE_URL}/tickets/admin/all`,
    UPDATE_STATUS: (id) => `${API_BASE_URL}/tickets/admin/${id}/status`,
    APPROVE_PAYOUT: (id) => `${API_BASE_URL}/tickets/admin/${id}/approve-payout`,
  },
};

export const DEFAULT_AVATAR = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80';
export const DEFAULT_BANNER = 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=800&q=80';

/**
 * Get accessible media URL for images/documents stored in backend or external URLs
 * @param {string} path - Upload path (e.g. /uploads/profiles/123.png, /uploads/testimonials/123.png) or external URL
 * @returns {string} Complete image/file URL for preview
 */
export const getMediaUrl = (path) => {
  if (!path || typeof path !== 'string') return '';
  const trimmed = path.trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }

  // Normalize windows backslashes
  let cleanPath = trimmed.replace(/\\/g, '/');

  // Determine configured API base (keep /api suffix so reverse proxies like Nginx /api -> backend serve static uploads)
  let apiBase = (
    API_BASE_URL ||
    (SOCKET_URL ? `${SOCKET_URL.replace(/\/+$/, '')}/api` : 'http://localhost:5003/api')
  ).replace(/\/+$/, '');

  // If running in browser from a remote domain/LAN IP while apiBase still points to localhost, adapt cleanly
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    const isRemoteClient = hostname !== 'localhost' && hostname !== '127.0.0.1';
    if (isRemoteClient && (apiBase.includes('localhost') || apiBase.includes('127.0.0.1'))) {
      if (window.location.protocol === 'https:') {
        apiBase = `${window.location.origin}/api`;
      } else {
        const portMatch = apiBase.match(/:(\d+)/);
        const port = portMatch ? `:${portMatch[1]}` : ':5003';
        apiBase = `${window.location.protocol}//${hostname}${port}/api`;
      }
    }
  }

  // Strip hardcoded localhost / 127.0.0.1 origin from legacy DB records
  cleanPath = cleanPath.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/, '');

  // If DB stored full URL on our own backend/site domain with /uploads/... (without /api), route it through /api/uploads/...
  const apiOrigin = apiBase.replace(/\/api\/?$/, '');
  if (apiOrigin && (cleanPath.startsWith(`${apiOrigin}/uploads/`) || cleanPath.startsWith(`${apiOrigin.replace(/^https:/, 'http:')}/uploads/`))) {
    cleanPath = cleanPath.replace(/^https?:\/\/[^/]+/, '');
  }

  // If it's an external URL (e.g. unsplash, cdn, youtube, already-resolved /api/uploads URL)
  if (cleanPath.startsWith('http://') || cleanPath.startsWith('https://')) {
    if (typeof window !== 'undefined' && window.location.protocol === 'https:' && cleanPath.startsWith('http://')) {
      if (cleanPath.includes(window.location.hostname)) {
        cleanPath = cleanPath.replace('http://', 'https://');
      }
    }
    return cleanPath;
  }

  // Ensure clean leading slash for relative paths
  if (!cleanPath.startsWith('/')) {
    cleanPath = `/${cleanPath}`;
  }

  // Normalize /profiles/..., /testimonials/..., /documents/..., /general/... to /uploads/...
  if (!cleanPath.startsWith('/uploads/') && !cleanPath.startsWith('/api/uploads/')) {
    if (
      cleanPath.startsWith('/profiles/') ||
      cleanPath.startsWith('/testimonials/') ||
      cleanPath.startsWith('/documents/') ||
      cleanPath.startsWith('/general/')
    ) {
      cleanPath = `/uploads${cleanPath}`;
    }
  }

  // Avoid double /api/api/uploads/... when appending to apiBase ending with /api
  if (cleanPath.startsWith('/api/uploads/') && apiBase.endsWith('/api')) {
    cleanPath = cleanPath.replace(/^\/api/, '');
  } else if (cleanPath.startsWith('/uploads/') && !apiBase.endsWith('/api')) {
    cleanPath = `/api${cleanPath}`;
  }

  return `${apiBase}${cleanPath}`;
};


