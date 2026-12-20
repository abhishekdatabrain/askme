/**
 * Utility module for managing browser cookies & authentication session state.
 */

export function setCookie(name, value, days = 7) {
  if (typeof document === 'undefined') return;
  const valString = typeof value === 'object' ? JSON.stringify(value) : String(value);
  const expires = new Date(Date.now() + days * 864e5).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(valString)}; expires=${expires}; path=/; SameSite=Lax`;
}

export function getCookie(name) {
  if (typeof document === 'undefined') return null;
  const matches = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/([\.$?*|{}\(\)\[\]\\\/\+^])/g, '\\$1') + '=([^;]*)'));
  if (!matches) return null;
  const decoded = decodeURIComponent(matches[1]);
  if (!decoded || decoded === 'undefined' || decoded === 'null') return null;
  return decoded;
}

export function getCookieJson(name) {
  const val = getCookie(name);
  if (!val) return null;
  try {
    return JSON.parse(val);
  } catch (e) {
    return null;
  }
}

export function removeCookie(name) {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; SameSite=Lax`;
}

// Dedicated Admin Session Helpers
export function getAdminToken() {
  return getCookie('askme_admin_token');
}

export function getAdminUser() {
  return getCookieJson('askme_admin_user');
}

export function setAdminSession(token, user) {
  if (token) setCookie('askme_admin_token', token);
  if (user) setCookie('askme_admin_user', user);
}

export function clearAdminSession() {
  removeCookie('askme_admin_token');
  removeCookie('askme_admin_user');
}

export function isTokenExpired(token) {
  if (!token || token === 'undefined' || token === 'null') return true;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload && payload.exp) {
      return Date.now() >= payload.exp * 1000;
    }
  } catch (e) {
    return false;
  }
  return false;
}

export function handleAdminTokenExpiration(message = "Invalid or expired token. Please log in again.") {
  if (typeof window === 'undefined') return;

  clearAdminSession();

  const msgText = message || "Invalid or expired token. Please log in again.";

  try {
    sessionStorage.setItem('askme_toast_pending', JSON.stringify({
      message: msgText,
      type: 'error',
      title: 'Session Expired'
    }));
  } catch (e) { }

  window.dispatchEvent(new CustomEvent('askme_toast', {
    detail: {
      message: msgText,
      type: 'error',
      title: 'Session Expired'
    }
  }));

  if (window.location.pathname !== '/admin/login') {
    setTimeout(() => {
      window.location.href = '/admin/login';
    }, 150);
  }
}

// Dedicated Creator Session Helpers
export function getCreatorToken() {
  return getCookie('askme_token');
}

export function getCreatorUser() {
  return getCookieJson('askme_user');
}

export function setCreatorSession(token, user) {
  if (token) setCookie('askme_token', token);
  if (user) setCookie('askme_user', user);
}

export function clearCreatorSession() {
  removeCookie('askme_token');
  removeCookie('askme_user');
}

// Dedicated Viewer Session Helpers
export function getViewerToken() {
  return getCookie('askme_viewer_token');
}

export function getViewerUser() {
  return getCookieJson('askme_viewer_user');
}

export function setViewerSession(token, user) {
  if (token) setCookie('askme_viewer_token', token);
  if (user) setCookie('askme_viewer_user', user);
}

export function clearViewerSession() {
  removeCookie('askme_viewer_token');
  removeCookie('askme_viewer_user');
}

export function getActiveAuthSession() {
  if (typeof window === 'undefined') return null;

  let creatorUser = null;
  try {
    creatorUser = getCreatorUser() || getCookieJson('askme_user') || JSON.parse(localStorage.getItem('askme_user') || 'null');
  } catch {
    creatorUser = null;
  }
  const creatorToken = getCreatorToken() || getCookie('askme_token') || localStorage.getItem('askme_token');
  if (creatorToken && !isTokenExpired(creatorToken)) {
    const kyc = String(creatorUser?.kycStatus || creatorUser?.kyc_status || 'not_submitted').toLowerCase();
    const status = String(creatorUser?.status || '').toLowerCase();
    const redirectUrl = kyc === 'approved' && status === 'active' ? '/creators/dashboard' : '/creators/kyc';
    return {
      role: 'creator',
      token: creatorToken,
      user: creatorUser,
      redirectUrl,
    };
  }

  let viewerUser = null;
  try {
    viewerUser = getViewerUser() || getCookieJson('askme_viewer_user') || JSON.parse(localStorage.getItem('askme_viewer_user') || 'null');
  } catch {
    viewerUser = null;
  }
  const viewerToken = getViewerToken() || getCookie('askme_viewer_token') || localStorage.getItem('askme_viewer_token');
  if (viewerToken && !isTokenExpired(viewerToken)) {
    return {
      role: 'viewer',
      token: viewerToken,
      user: viewerUser,
      redirectUrl: '/viewers/dashboard',
    };
  }

  return null;
}
