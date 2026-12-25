'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Script from 'next/script';
import { usePathname } from 'next/navigation';
import {
  ShieldCheck,
  Cookie,
  SlidersHorizontal,
  X,
  Lock,
  PlaySquare,
  Bookmark,
  BarChart3,
  ExternalLink,
  Check,
} from 'lucide-react';
import {
  DEFAULT_CONSENT_PREFERENCES,
  GA_MEASUREMENT_ID,
  getStoredConsent,
  saveConsent,
  clearAnalyticsCookiesAndDisable,
} from '@/utils/consent';
import { useToast } from '@/context/ToastContext';

const ConsentContext = createContext(null);

export function ConsentProvider({ children }) {
  const { toast } = useToast();
  const pathname = usePathname();
  const hideConsentBanner = Boolean(pathname?.startsWith('/overlay') || pathname?.startsWith('/admin'));
  const [isHydrated, setIsHydrated] = useState(false);
  const [hasValidChoice, setHasValidChoice] = useState(false);
  const [consent, setConsent] = useState(DEFAULT_CONSENT_PREFERENCES);
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);

  // Draft state inside preferences modal
  const [draft, setDraft] = useState(DEFAULT_CONSENT_PREFERENCES);

  useEffect(() => {
    const stored = getStoredConsent();
    if (stored) {
      setConsent({
        essential: true,
        externalMedia: stored.externalMedia,
        savedPublicContent: stored.savedPublicContent,
        visitorStatistics: stored.visitorStatistics,
      });
      setDraft({
        essential: true,
        externalMedia: stored.externalMedia,
        savedPublicContent: stored.savedPublicContent,
        visitorStatistics: stored.visitorStatistics,
      });
      setHasValidChoice(true);
      if (!stored.visitorStatistics) {
        clearAnalyticsCookiesAndDisable();
      } else if (typeof window !== 'undefined') {
        window[`ga-disable-${GA_MEASUREMENT_ID}`] = false;
      }
    } else {
      clearAnalyticsCookiesAndDisable();
      setHasValidChoice(false);
    }
    setIsHydrated(true);
  }, []);

  const openPreferences = useCallback(() => {
    setDraft({
      essential: true,
      externalMedia: Boolean(consent.externalMedia),
      savedPublicContent: Boolean(consent.savedPublicContent),
      visitorStatistics: Boolean(consent.visitorStatistics),
    });
    setIsPreferencesOpen(true);
  }, [consent]);

  const closePreferences = useCallback(() => {
    setIsPreferencesOpen(false);
  }, []);

  const applyAndPersistConsent = useCallback(
    (nextPrefs, toastMessage) => {
      const saved = saveConsent(nextPrefs);
      setConsent({
        essential: true,
        externalMedia: saved.externalMedia,
        savedPublicContent: saved.savedPublicContent,
        visitorStatistics: saved.visitorStatistics,
      });
      setDraft({
        essential: true,
        externalMedia: saved.externalMedia,
        savedPublicContent: saved.savedPublicContent,
        visitorStatistics: saved.visitorStatistics,
      });
      setHasValidChoice(true);
      setIsPreferencesOpen(false);
      if (toastMessage) {
        toast.success(toastMessage, 'Privacy Preferences');
      }
    },
    [toast]
  );

  const acceptAllOptional = useCallback(() => {
    applyAndPersistConsent(
      {
        essential: true,
        externalMedia: true,
        savedPublicContent: true,
        visitorStatistics: true,
      },
      'All optional privacy preferences enabled.'
    );
  }, [applyAndPersistConsent]);

  const rejectAllOptional = useCallback(() => {
    applyAndPersistConsent(
      {
        essential: true,
        externalMedia: false,
        savedPublicContent: false,
        visitorStatistics: false,
      },
      'Optional cookies rejected. Only essential storage is active.'
    );
  }, [applyAndPersistConsent]);

  const savePreferences = useCallback(() => {
    applyAndPersistConsent(draft, 'Your privacy preferences have been saved.');
  }, [applyAndPersistConsent, draft]);

  const allowExternalMedia = useCallback(() => {
    applyAndPersistConsent(
      {
        ...consent,
        essential: true,
        externalMedia: true,
      },
      'External media enabled.'
    );
  }, [applyAndPersistConsent, consent]);

  return (
    <ConsentContext.Provider
      value={{
        consent,
        hasValidChoice,
        isHydrated,
        isPreferencesOpen,
        openPreferences,
        closePreferences,
        acceptAllOptional,
        rejectAllOptional,
        savePreferences,
        allowExternalMedia,
      }}
    >
      {children}

      {/* Conditional Google Analytics — ONLY loaded after visitorStatistics consent */}
      {isHydrated && consent.visitorStatistics && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
            strategy="afterInteractive"
          />
          <Script id="google-analytics" strategy="afterInteractive">
            {`
              window['ga-disable-${GA_MEASUREMENT_ID}'] = false;
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', '${GA_MEASUREMENT_ID}');
            `}
          </Script>
        </>
      )}

      {/* First Visit Cookie Banner (never show on OBS /overlay or /admin routes) */}
      {isHydrated && !hasValidChoice && !isPreferencesOpen && !hideConsentBanner && (
        <div
          role="dialog"
          aria-live="polite"
          aria-label="Your Privacy Choices"
          className="fixed bottom-4 left-4 right-4 z-[9990] mx-auto max-w-4xl rounded-2xl border border-[#222234] bg-[#111119]/95 p-4 sm:p-5 shadow-2xl backdrop-blur-xl animate-fade-in"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="h-10 w-10 rounded-xl bg-[#EB1000]/10 border border-[#EB1000]/30 flex items-center justify-center shrink-0 mt-0.5">
                <Cookie className="h-5 w-5 text-[#EB1000]" />
              </div>
              <div className="space-y-1">
                <h2 className="font-heading font-bold text-sm sm:text-base text-white">
                  Your Privacy Choices
                </h2>
                <p className="text-xs sm:text-sm text-[#A0A0B2] leading-relaxed">
                  We use essential storage to run the website. Optional media, saved content and visitor statistics are off until you allow them.{' '}
                  <Link
                    href="/cookie-policy"
                    className="text-[#EB1000] hover:underline font-semibold inline-flex items-center gap-0.5"
                  >
                    Cookie Policy
                  </Link>
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={openPreferences}
                className="px-4 py-2.5 rounded-xl border border-[#2A2A3C] bg-[#181824] hover:bg-[#222232] text-[#E2E2EC] text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#EB1000]" />
                <span>Cookie preferences</span>
              </button>
              <button
                type="button"
                onClick={rejectAllOptional}
                className="px-4 py-2.5 rounded-xl border border-[#2A2A3C] bg-[#181824] hover:bg-[#222232] text-white text-xs font-bold transition cursor-pointer"
              >
                Reject optional
              </button>
              <button
                type="button"
                onClick={acceptAllOptional}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#EB1000] to-[#CC0E00] hover:opacity-95 text-white text-xs font-black shadow-lg shadow-[#EB1000]/25 transition cursor-pointer"
              >
                Accept optional
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cookie Preferences Modal */}
      {isPreferencesOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cookie-preferences-title"
          className="fixed inset-0 bg-black/85 backdrop-blur-md z-[9995] overflow-y-auto p-4 sm:p-6 flex justify-center items-start sm:items-center min-h-full"
        >
          <div className="bg-[#13131A] border border-[#1C1C26] rounded-2xl w-full max-w-2xl p-5 sm:p-6 space-y-5 max-h-[90vh] overflow-y-auto my-auto shadow-2xl animate-scale-up">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#1C1C26] pb-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-[#EB1000]/10 border border-[#EB1000]/30 flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-5 w-5 text-[#EB1000]" />
                </div>
                <div>
                  <h2 id="cookie-preferences-title" className="font-heading font-bold text-white text-base sm:text-lg">
                    Cookie &amp; Privacy Preferences
                  </h2>
                  <p className="text-xs text-[#8B8B96] mt-0.5">
                    Manage how AskMe uses browser storage and optional third-party services.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closePreferences}
                aria-label="Close cookie preferences"
                className="p-1.5 rounded-lg text-[#8B8B96] hover:text-white hover:bg-[#1C1C26] transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Categories */}
            <div className="space-y-3 text-xs">
              {/* 1. Essential Storage */}
              <div className="p-4 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Lock className="h-4 w-4 text-[#00E676]" />
                    <h3 className="font-bold text-white text-sm">Essential Storage</h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#00E676]/10 text-[#00E676] border border-[#00E676]/30">
                      Always Enabled
                    </span>
                  </div>
                  <p className="text-[#8B8B96] leading-relaxed">
                    Required for authentication, login sessions, security, fraud prevention, and language preferences. Cannot be disabled.
                  </p>
                </div>
                <button
                  type="button"
                  disabled
                  aria-label="Essential storage is always enabled"
                  className="w-11 h-6 rounded-full bg-[#00E676]/30 border border-[#00E676]/50 relative shrink-0 cursor-not-allowed opacity-85"
                >
                  <span className="block w-4 h-4 rounded-full bg-[#00E676] translate-x-6 transition-transform" />
                </button>
              </div>

              {/* 2. External Media */}
              <div className="p-4 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <PlaySquare className="h-4 w-4 text-[#EB1000]" />
                    <h3 className="font-bold text-white text-sm">External Media</h3>
                  </div>
                  <p className="text-[#8B8B96] leading-relaxed">
                    YouTube embedded videos and third-party community images and media. Disabled by default until you consent.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.externalMedia}
                  aria-label="Toggle External Media"
                  onClick={() => setDraft((prev) => ({ ...prev, externalMedia: !prev.externalMedia }))}
                  className={`w-11 h-6 rounded-full border relative shrink-0 transition-colors cursor-pointer ${
                    draft.externalMedia
                      ? 'bg-[#EB1000] border-[#EB1000]'
                      : 'bg-[#1C1C26] border-[#2A2A3C]'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                      draft.externalMedia ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* 3. Saved Public Content */}
              <div className="p-4 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Bookmark className="h-4 w-4 text-[#FFD60A]" />
                    <h3 className="font-bold text-white text-sm">Saved Public Content</h3>
                  </div>
                  <p className="text-[#8B8B96] leading-relaxed">
                    Optional browser storage for public content preferences such as filters and display choices. Disabled by default.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.savedPublicContent}
                  aria-label="Toggle Saved Public Content"
                  onClick={() => setDraft((prev) => ({ ...prev, savedPublicContent: !prev.savedPublicContent }))}
                  className={`w-11 h-6 rounded-full border relative shrink-0 transition-colors cursor-pointer ${
                    draft.savedPublicContent
                      ? 'bg-[#EB1000] border-[#EB1000]'
                      : 'bg-[#1C1C26] border-[#2A2A3C]'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                      draft.savedPublicContent ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* 4. Visitor Statistics */}
              <div className="p-4 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-[#00F5D4]" />
                    <h3 className="font-bold text-white text-sm">Visitor Statistics</h3>
                  </div>
                  <p className="text-[#8B8B96] leading-relaxed">
                    Google Analytics and permitted anonymous usage statistics to help improve platform performance. Disabled by default until consent.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.visitorStatistics}
                  aria-label="Toggle Visitor Statistics"
                  onClick={() => setDraft((prev) => ({ ...prev, visitorStatistics: !prev.visitorStatistics }))}
                  className={`w-11 h-6 rounded-full border relative shrink-0 transition-colors cursor-pointer ${
                    draft.visitorStatistics
                      ? 'bg-[#EB1000] border-[#EB1000]'
                      : 'bg-[#1C1C26] border-[#2A2A3C]'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                      draft.visitorStatistics ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="pt-4 border-t border-[#1C1C26] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <Link
                href="/cookie-policy"
                onClick={closePreferences}
                className="text-xs font-semibold text-[#EB1000] hover:underline inline-flex items-center gap-1"
              >
                <span>Read Cookie Policy</span>
                <ExternalLink className="h-3 w-3" />
              </Link>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <button
                  type="button"
                  onClick={rejectAllOptional}
                  className="px-4 py-2 rounded-xl border border-[#2A2A3C] bg-[#181824] hover:bg-[#222232] text-white text-xs font-bold transition cursor-pointer"
                >
                  Reject optional
                </button>
                <button
                  type="button"
                  onClick={savePreferences}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#EB1000] to-[#CC0E00] hover:opacity-95 text-white text-xs font-black shadow-lg shadow-[#EB1000]/25 transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Save preferences</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </ConsentContext.Provider>
  );
}

export function useConsent() {
  const ctx = useContext(ConsentContext);
  if (!ctx) {
    return {
      consent: DEFAULT_CONSENT_PREFERENCES,
      hasValidChoice: false,
      isHydrated: false,
      isPreferencesOpen: false,
      openPreferences: () => {},
      closePreferences: () => {},
      acceptAllOptional: () => {},
      rejectAllOptional: () => {},
      savePreferences: () => {},
      allowExternalMedia: () => {},
    };
  }
  return ctx;
}
