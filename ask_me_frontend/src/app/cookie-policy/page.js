'use client';

import React from 'react';
import LandingNavbar from '@/components/LandingNavbar';
import LandingFooter from '@/components/LandingFooter';
import DynamicPolicyRenderer from '@/components/DynamicPolicyRenderer';
import { useConsent } from '@/context/ConsentContext';
import {
  Cookie,
  Building2,
  SlidersHorizontal,
} from 'lucide-react';

export default function CookiePolicyPage() {
  const { openPreferences } = useConsent();
  const fallback = (
    <div className="min-h-screen bg-[#07070C] text-[#F5F5F7] font-sans selection:bg-[#EB1000] selection:text-white flex flex-col">
      <LandingNavbar />
      <main className="flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full space-y-12">
        <section className="text-center space-y-4 pt-4 border-b border-[#1E1E2E] pb-10">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#EB1000]/10 border border-[#EB1000]/30 text-[#EB1000] text-xs font-extrabold uppercase tracking-wider">
            <Cookie className="w-3.5 h-3.5" />
            <span>Policy Terms</span>
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-heading font-black tracking-tight text-white uppercase">
            COOKIE POLICY
          </h1>
          <div className="p-4 sm:p-5 rounded-2xl bg-[#0F0F18] border border-[#1E1E2E] max-w-2xl mx-auto text-xs sm:text-sm text-[#A0A0B2] space-y-1 text-center">
            <p className="text-white font-bold flex items-center justify-center gap-2">
              <Building2 className="w-4 h-4 text-[#EB1000]" />
              <span>Operated by: FuturePast Ventures LLP</span>
            </p>
            <p>LLPIN: ACQ-4984</p>
            <p>Registered Office: Pune, Maharashtra, India</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 text-xs sm:text-sm text-[#8E8E9F] font-medium pt-2">
            <span>Effective Date: <strong>25 September 2026</strong></span>
            <span>•</span>
            <span>Last Updated: <strong>25 September 2026</strong></span>
          </div>
        </section>
        <section className="space-y-6">
          <div className="bg-[#0F0F18] border border-[#1E1E2E] rounded-3xl p-6 sm:p-8 space-y-6 hover:border-[#EB1000]/40 transition-all shadow-lg">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#1E1E2E] pb-5">
              <div>
                <h2 className="text-lg sm:text-xl font-heading font-bold text-white">
                  How AskMe Uses Cookies &amp; Browser Storage
                </h2>
                <p className="text-xs sm:text-sm text-[#A0A0B2] mt-1">
                  Manage your privacy choices at any time without affecting essential login or security features.
                </p>
              </div>
              <button
                type="button"
                onClick={openPreferences}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#EB1000] to-[#CC0E00] text-white text-xs font-black shadow-lg shadow-[#EB1000]/20 hover:opacity-95 transition inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Manage Cookie Preferences</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm text-[#A0A0B2] leading-relaxed">
              <div className="p-4 rounded-2xl bg-[#07070C] border border-[#1E1E2E] space-y-1.5">
                <h3 className="font-bold text-white">1. Essential Storage (Always Active)</h3>
                <p>
                  Strictly necessary for authentication sessions, security tokens, fraud prevention, and language preferences. Cannot be disabled.
                </p>
                <p className="text-[11px] text-[#717182]">Retention: Session / up to 7 days for active auth sessions.</p>
              </div>

              <div className="p-4 rounded-2xl bg-[#07070C] border border-[#1E1E2E] space-y-1.5">
                <h3 className="font-bold text-white">2. External Media (Optional)</h3>
                <p>
                  Controls embedded third-party media such as YouTube live stream players and external community media. Disabled by default until you consent.
                </p>
                <p className="text-[11px] text-[#717182]">Third parties: YouTube, Twitch, Kick, and embedded stream providers.</p>
              </div>

              <div className="p-4 rounded-2xl bg-[#07070C] border border-[#1E1E2E] space-y-1.5">
                <h3 className="font-bold text-white">3. Saved Public Content (Optional)</h3>
                <p>
                  Optional browser storage for remembering public discovery filters and display preferences. Disabled by default.
                </p>
                <p className="text-[11px] text-[#717182]">Retention: Up to 180 days or cleared immediately upon withdrawal.</p>
              </div>

              <div className="p-4 rounded-2xl bg-[#07070C] border border-[#1E1E2E] space-y-1.5">
                <h3 className="font-bold text-white">4. Visitor Statistics (Optional)</h3>
                <p>
                  Google Analytics (G-QKXYQZBEQX) and anonymous usage metrics to understand traffic and improve platform performance. Never loaded before consent.
                </p>
                <p className="text-[11px] text-[#717182]">Retention: Managed by Google Analytics only when enabled; cleared on withdrawal.</p>
              </div>
            </div>

            <div className="text-xs sm:text-sm text-[#A0A0B2] leading-relaxed pt-2 space-y-2 border-t border-[#1E1E2E]">
              <p>
                Your consent choice (version and timestamp) is stored separately from authentication data for up to 180 days. Accepting or rejecting optional categories does not grant consent for unrelated marketing or data processing.
              </p>
            </div>
          </div>
        </section>
      </main>
      <LandingFooter />
    </div>
  );

  return (
    <DynamicPolicyRenderer
      slug="cookie-policy"
      fallbackTitle="Cookie Policy"
      badgeIcon={Cookie}
      badgeLabel="Policy Terms"
      fallbackNode={fallback}
    />
  );
}
