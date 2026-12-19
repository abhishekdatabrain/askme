'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import SplashLoader from '@/components/SplashLoader';

export default function LegacyCreatorKycRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    const search = typeof window !== 'undefined' ? window.location.search : '';
    router.replace(`/creators/kyc${search}`);
  }, [router]);

  return <SplashLoader message="Redirecting to Creator KYC..." />;
}
