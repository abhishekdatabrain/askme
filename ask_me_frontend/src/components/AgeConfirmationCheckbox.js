'use client';

import React, { useId } from 'react';
import { AlertCircle } from 'lucide-react';

/**
 * Reusable accessible 18+ age confirmation checkbox used across AskMe registration forms.
 */
export default function AgeConfirmationCheckbox({
  checked = false,
  onChange,
  error = '',
  variant = 'light',
  id: customId,
}) {
  const generatedId = useId();
  const inputId = customId || `age-confirm-${generatedId}`;
  const isDark = variant === 'dark';

  const containerClass = isDark
    ? error
      ? 'bg-[#EB1000]/15 border-[#EB1000] rounded-xl'
      : checked
      ? 'bg-[#EB1000]/15 border-[#EB1000]/60 rounded-xl'
      : 'bg-[#EB1000]/10 border-[#EB1000]/30 hover:border-[#EB1000]/50 rounded-xl'
    : error
    ? 'bg-[#FFF0F0] border-[#EB1000] rounded-2xl'
    : checked
    ? 'bg-[#FFF5F5] border-[#EB1000]/70 rounded-2xl'
    : 'bg-[#FFF5F5] border-[#FECACA] hover:border-[#EB1000]/50 rounded-2xl';

  return (
    <div className="w-full">
      <label
        htmlFor={inputId}
        className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 border transition cursor-pointer select-none ${containerClass}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <input
            id={inputId}
            type="checkbox"
            checked={Boolean(checked)}
            onChange={(e) => onChange?.(e.target.checked)}
            aria-required="true"
            aria-invalid={Boolean(error)}
            className="h-4 w-4 rounded border-rose-300 text-[#EB1000] accent-[#EB1000] focus:ring-2 focus:ring-[#EB1000]/30 focus:outline-none cursor-pointer shrink-0"
          />
          <span
            className={`text-xs font-semibold leading-snug ${
              isDark ? 'text-gray-100' : 'text-gray-800'
            }`}
          >
            I confirm that I am 18+{' '}
            <span className="text-[#EB1000] font-bold">*</span>
          </span>
        </div>

        <span
          className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-extrabold tracking-wide border ${
            isDark
              ? 'bg-[#EB1000]/20 border-[#EB1000]/40 text-[#FF6B6B]'
              : 'bg-white border-[#EB1000]/30 text-[#EB1000]'
          }`}
        >
          18+
        </span>
      </label>

      {error && (
        <p
          role="alert"
          className={`mt-1.5 text-[11px] font-semibold flex items-center gap-1.5 ${
            isDark ? 'text-[#FF6B6B]' : 'text-[#EB1000]'
          }`}
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
