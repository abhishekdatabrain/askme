/**
 * Cookie Consent & Privacy Preferences storage utility.
 * Stored separately from authentication tokens (askme_token, askme_viewer_token, askme_admin_token).
 * Contains no personal or sensitive data.
 */

export const CONSENT_STORAGE_KEY = 'askme_privacy_consent';
export const CONSENT_COOKIE_NAME = 'askme_consent_v1';
export const CONSENT_VERSION = '1.0';
export const CONSENT_TTL_DAYS = 180;
export const GA_MEASUREMENT_ID = 'G-QKXYQZBEQX';

export const DEFAULT_CONSENT_PREFERENCES = {
  essential: true,
  externalMedia: false,
  savedPublicContent: false,
  visitorStatistics: false,
};

function deleteCookieByName(name) {
  if (typeof document === 'undefined') return;
  const hostname = window.location.hostname;
  const domains = [hostname, `.${hostname}`];
  const parts = hostname.split('.');
  if (parts.length > 2) {
    domains.push(`.${parts.slice(-2).join('.')}`);
  }
  document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; SameSite=Lax`;
  domains.forEach((domain) => {
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=${domain}; SameSite=Lax`;
  });
}

export function clearAnalyticsCookiesAndDisable() {
  if (typeof window === 'undefined') return;
  window[`ga-disable-${GA_MEASUREMENT_ID}`] = true;

  if (typeof document !== 'undefined' && document.cookie) {
    const cookieNames = document.cookie
      .split(';')
      .map((c) => c.trim().split('=')[0])
      .filter(Boolean);

    cookieNames.forEach((name) => {
      if (name === '_ga' || name === '_gid' || name === '_gat' || name.startsWith('_ga_') || name.startsWith('_gat_')) {
        deleteCookieByName(name);
      }
    });
  }
}

export function clearSavedPublicContentStorage() {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('askme_public_')) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignore storage access errors
  }
}

export function getStoredConsent() {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.version !== CONSENT_VERSION) return null;
    if (!parsed.expiresAt || new Date(parsed.expiresAt).getTime() <= Date.now()) {
      window.localStorage.removeItem(CONSENT_STORAGE_KEY);
      return null;
    }

    return {
      version: parsed.version,
      timestamp: parsed.timestamp || null,
      expiresAt: parsed.expiresAt,
      essential: true,
      externalMedia: Boolean(parsed.externalMedia),
      savedPublicContent: Boolean(parsed.savedPublicContent),
      visitorStatistics: Boolean(parsed.visitorStatistics),
    };
  } catch {
    return null;
  }
}

export function saveConsent(preferences) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CONSENT_TTL_DAYS * 864e5);

  const record = {
    version: CONSENT_VERSION,
    timestamp: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    essential: true,
    externalMedia: Boolean(preferences?.externalMedia),
    savedPublicContent: Boolean(preferences?.savedPublicContent),
    visitorStatistics: Boolean(preferences?.visitorStatistics),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Ignore storage quota errors
    }

    try {
      const compactCookie = encodeURIComponent(
        JSON.stringify({
          v: record.version,
          em: record.externalMedia ? 1 : 0,
          sc: record.savedPublicContent ? 1 : 0,
          vs: record.visitorStatistics ? 1 : 0,
        })
      );
      document.cookie = `${CONSENT_COOKIE_NAME}=${compactCookie}; expires=${expiresAt.toUTCString()}; path=/; SameSite=Lax`;
    } catch {
      // Ignore cookie errors
    }

    if (record.visitorStatistics) {
      window[`ga-disable-${GA_MEASUREMENT_ID}`] = false;
    } else {
      clearAnalyticsCookiesAndDisable();
    }

    if (!record.savedPublicContent) {
      clearSavedPublicContentStorage();
    }
  }

  return record;
}
