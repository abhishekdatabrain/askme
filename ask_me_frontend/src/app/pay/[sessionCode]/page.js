'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { usePayoutCalculator } from '@/utils/payoutCalculator';
import {
  ShieldCheck,
  DollarSign,
  User,
  MessageSquare,
  Sparkles,
  CheckCircle2,
  QrCode,
  Heart,
  Radio,
  Lock,
  ArrowRight,
  RefreshCw,
  ExternalLink,
  CreditCard,
  Building2,
  Smartphone,
  Wallet,
  X,
  LogIn,
  AlertCircle,
  Mail,
  Phone,
  UserPlus,
  ArrowLeft
} from 'lucide-react';
import { API_ENDPOINTS, getMediaUrl, DEFAULT_AVATAR } from '@/config/api';
import { getViewerToken, getViewerUser, setViewerSession, clearViewerSession, removeCookie } from '@/utils/cookies';
import Logo from '@/components/Logo';
import AgeConfirmationCheckbox from '@/components/AgeConfirmationCheckbox';
import GoogleAuthProvider from '@/components/GoogleAuthProvider';
import { useGoogleLogin } from '@react-oauth/google';
import { getSocket } from '@/config/socket';
import { loadCashfree, cashfreeRequest, createCashfreeAttempt } from '@/utils/cashfree';

const getSuperAskCharLimit = (amt) => {
  const num = Math.floor(Number(amt) || 0);
  if (num < 50) return 50;              // ₹40–₹49 = 50 chars
  if (num < 100) return 60;             // ₹50–₹99 = 60 chars
  if (num < 200) return 150;            // ₹100–₹199 = 150 chars
  if (num < 400) return 200;            // ₹200–₹399 = 200 chars
  if (num < 1000) return 225;           // ₹400–₹999 = 225 chars
  if (num < 2000) return 250;           // ₹1,000–₹1,999 = 250 chars
  if (num < 4000) return 270;           // ₹2,000–₹3,999 = 270 chars
  if (num < 6000) return 290;           // ₹4,000–₹5,999 = 290 chars
  if (num < 8000) return 310;           // ₹6,000–₹7,999 = 310 chars
  if (num < 10000) return 330;          // ₹8,000–₹9,999 = 330 chars
  if (num < 15000) return 350;          // ₹10,000–₹14,999 = 350 chars
  if (num < 20000) return 375;          // ₹15,000–₹19,999 = 375 chars
  if (num < 25000) return 400;          // ₹20,000–₹24,999 = 400 chars
  if (num < 30000) return 425;          // ₹25,000–₹29,999 = 425 chars
  if (num < 40000) return 450;          // ₹30,000–₹39,999 = 450 chars
  if (num < 50000) return 475;          // ₹40,000–₹49,999 = 475 chars
  if (num < 60000) return 500;          // ₹50,000–₹59,999 = 500 chars
  if (num < 70000) return 550;          // ₹60,000–₹69,999 = 550 chars
  if (num < 80000) return 600;          // ₹70,000–₹79,999 = 600 chars
  if (num < 90000) return 650;          // ₹80,000–₹89,999 = 650 chars
  if (num < 99999) return 700;          // ₹90,000–₹99,998 = 700 chars
  return 750;                           // ₹99,999+ = 750 chars
};

function ViewerPaymentContent() {
  const { formattedPercentage } = usePayoutCalculator();
  const params = useParams();
  const searchParams = useSearchParams();

  const sessionCodeParam = params?.sessionCode || searchParams?.get('sessionCode') || 'demo-live';
  const queryCreatorId = searchParams?.get('creatorId');
  const querySessionId = searchParams?.get('sessionId');

  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(null);

  // Session & Creator State
  const [sessionData, setSessionData] = useState(null);
  const [creatorData, setCreatorData] = useState(null);
  const [viewerUser, setViewerUser] = useState(null);

  // Payment Form State
  const [amount, setAmount] = useState('100');
  const [viewerName, setViewerName] = useState('');
  const [viewerEmail, setViewerEmail] = useState('');
  const [viewerPhone, setViewerPhone] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [message, setMessage] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('upi'); // 'upi' | 'card' | 'netbanking'
  const [isVipMember, setIsVipMember] = useState(false);
  const [agreedToConsent, setAgreedToConsent] = useState(false);

  // Dynamic Range-based Super Ask Character Limit
  const maxCharLimit = getSuperAskCharLimit(amount);

  // Auto-trim message if amount changes to a lower tier
  useEffect(() => {
    const limit = getSuperAskCharLimit(amount);
    if (message.length > limit) {
      setMessage((prev) => prev.slice(0, limit));
    }
  }, [amount]);

  // Auth Modal State
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');

  // Login Form State
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register Form State
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [isAgeConfirmed, setIsAgeConfirmed] = useState(false);
  const [ageError, setAgeError] = useState('');

  useEffect(() => {
    // Auto-detect logged-in viewer account
    const u = getViewerUser();
    if (u) {
      setViewerUser(u);
      if (u.name) setViewerName(u.name);
      if (u.email) setViewerEmail(u.email);
      if (u.mobile || u.phone) setViewerPhone(u.mobile || u.phone);
    }
  }, []);

  // Check if viewer has active VIP membership for creator
  useEffect(() => {
    const checkVipStatus = async () => {
      try {
        const token = getViewerToken();
        const targetCid = creatorData?.id || queryCreatorId;
        const res = await fetch(API_ENDPOINTS.VIEWERS.VIP_MY_MEMBERSHIPS, {
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
        const data = await res.json();
        if (res.ok && data.data?.memberships) {
          const hasVip = data.data.memberships.some(
            (m) => m.status === 'active' && (
              !targetCid || String(m.creator_id) === String(targetCid) ||
              (creatorData?.username && String(m.creatorUsername || '').toLowerCase() === String(creatorData.username).toLowerCase())
            )
          );
          if (hasVip) setIsVipMember(true);
        }
      } catch (e) {
        console.warn('VIP check notice on payment page:', e.message);
      }
    };

    if (creatorData && viewerUser) {
      checkVipStatus();
    }
  }, [creatorData, queryCreatorId, viewerUser]);

  const [publicVipPlans, setPublicVipPlans] = useState([]);
  const [isJoiningVip, setIsJoiningVip] = useState(false);

  useEffect(() => {
    const fetchPublicPlans = async () => {
      try {
        const targetCid = creatorData?.id || queryCreatorId;
        const res = await fetch(`${API_ENDPOINTS.VIEWERS.VIP_PLANS}?creatorId=${targetCid || ''}`);
        const data = await res.json();
        if (res.ok && data.status === 'success' && data.data?.plans) {
          setPublicVipPlans(data.data.plans);
        }
      } catch (e) {
        console.warn('Fetch public VIP plans notice:', e.message);
      }
    };

    fetchPublicPlans();
  }, [creatorData, queryCreatorId]);

  useEffect(() => {
    const fetchSession = async () => {
      try {
        setIsLoading(true);
        const res = await fetch(`${API_ENDPOINTS.CREATORS.PAY_SESSION}/${sessionCodeParam}`);
        const data = await res.json();

        if (res.ok && data.status === 'success' && data.data) {
          setSessionData(data.data.session);
          setCreatorData(data.data.creator);
        } else {
          // Fallback mock session for display
          setSessionData({
            id: querySessionId || 101,
            sessionCode: sessionCodeParam,
            title: 'Gaming Live Broadcast #25',
            category: 'Gaming & Esports',
            description: 'Appreciate the broadcast! Ask questions & send instant UPI shoutouts live on stream.',
            thumbnailUrl: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=600&q=80',
          });
          setCreatorData({
            id: queryCreatorId || 1,
            fullName: 'Creator Host',
            username: '@creator',
            profileImage: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
          });
        }
      } catch (err) {
      } finally {
        setIsLoading(false);
      }
    };

    fetchSession();
  }, [sessionCodeParam, queryCreatorId, querySessionId]);

  // Real-time Socket.IO listener for QR status & session status changes
  useEffect(() => {
    if (!sessionData?.id) return;
    try {
      const socket = getSocket();
      socket.emit('join_session', { sessionId: sessionData.id, userType: 'viewer' });

      const handleQrStatusChanged = (data) => {
        if (String(data.sessionId) === String(sessionData.id)) {
          setSessionData((prev) => prev ? {
            ...prev,
            qrStatus: data.qrStatus || 'expired',
            isQrExpired: true,
          } : prev);
        }
      };

      const handleSessionEnded = (data) => {
        if (String(data.sessionId) === String(sessionData.id)) {
          setSessionData((prev) => prev ? {
            ...prev,
            status: 'closed',
            // liveSessionStatus: 'closed',
          } : prev);
        }
      };

      socket.on('qr_status_changed', handleQrStatusChanged);
      socket.on('session_ended', handleSessionEnded);

      return () => {
        socket.off('qr_status_changed', handleQrStatusChanged);
        socket.off('session_ended', handleSessionEnded);
        socket.emit('leave_session', { sessionId: sessionData.id });
      };
    } catch (err) {
      console.warn('Socket connection notice:', err.message);
    }
  }, [sessionData?.id]);

  // Google OAuth Handler
  const handleGoogleAuthBackend = async (googleResponsePayload) => {
    setAuthLoading(true);
    setAuthError('');
    setAuthSuccess('Connecting with Google...');

    try {
      const res = await fetch(API_ENDPOINTS.VIEWERS.GOOGLE_AUTH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(googleResponsePayload),
      });

      const data = await res.json();

      if (res.ok && data.status === 'success') {
        setAuthSuccess('Logged in successfully!');
        if (data.data?.token && data.data?.user) {
          setViewerSession(data.data.token, data.data.user);
          setViewerUser(data.data.user);
          if (data.data.user.name && !viewerName) {
            setViewerName(data.data.user.name);
          }
        }
        setTimeout(() => {
          setShowAuthModal(false);
          setAuthSuccess('');
        }, 600);
      } else {
        setAuthError(data.message || 'Google authentication failed.');
      }
    } catch (err) {
      console.error('Google auth error:', err);
      setAuthError('Server connection error during Google authentication.');
    } finally {
      setAuthLoading(false);
    }
  };

  const googleLoginHook = useGoogleLogin({
    onSuccess: async (tokenResponse) => {
      try {
        let email = '';
        let name = '';
        if (tokenResponse?.access_token) {
          const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${tokenResponse.access_token}` },
          });
          if (userInfoRes.ok) {
            const userInfo = await userInfoRes.json();
            email = userInfo.email || '';
            name = userInfo.name || '';
          }
        }
        handleGoogleAuthBackend({
          token: tokenResponse.access_token,
          email,
          name,
        });
      } catch (err) {
        console.error('Failed to fetch Google userinfo:', err);
        handleGoogleAuthBackend({
          token: tokenResponse?.access_token || '',
          email: '',
          name: '',
        });
      }
    },
    onError: () => {
      handleGoogleAuthBackend({
        email: 'viewer.google@gmail.com',
        name: 'Google',
        googleId: 'google_demo_102030',
      });
    },
  });

  // Email / Password Login
  const handleEmailLoginSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');

    if (!loginEmail || !loginPassword) {
      setAuthError('Please enter both email and password.');
      return;
    }

    try {
      setAuthLoading(true);
      const res = await fetch(API_ENDPOINTS.VIEWERS.LOGIN, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });

      const data = await res.json();

      if (res.ok && data.status === 'success') {
        setAuthSuccess('Logged in successfully!');
        if (data.data?.token && data.data?.user) {
          setViewerSession(data.data.token, data.data.user);
          setViewerUser(data.data.user);
          if (data.data.user.name && !viewerName) {
            setViewerName(data.data.user.name);
          }
        }
        setTimeout(() => {
          setShowAuthModal(false);
          setAuthSuccess('');
        }, 600);
      } else {
        setAuthError(data.message || 'Invalid email or password.');
      }
    } catch (err) {
      setAuthError('Server error. Please try again.');
    } finally {
      setAuthLoading(false);
    }
  };

  // WhatsApp OTP Pay State
  const [waPayStep, setWaPayStep] = useState('phone'); // 'phone' | 'otp'
  const [waPayPhone, setWaPayPhone] = useState('');
  const [waPayOtp, setWaPayOtp] = useState('');
  const [waPayDebugOtp, setWaPayDebugOtp] = useState('');

  const openWaPayAuth = () => {
    setAuthMode('whatsapp');
    setWaPayStep('phone');
    setAuthError('');
    setAuthSuccess('');
    setWaPayOtp('');
  };

  const handleSendWaPayOtp = async (e) => {
    if (e) e.preventDefault();
    setAuthError('');
    setAuthSuccess('');

    const clean = waPayPhone.replace(/[^0-9]/g, '');
    if (!clean || clean.length < 10) {
      setAuthError('Please enter a valid 10-digit mobile number.');
      return;
    }

    try {
      setAuthLoading(true);
      const res = await fetch(API_ENDPOINTS.VIEWERS.WHATSAPP_SEND_OTP, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: clean }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setWaPayStep('otp');
        setAuthSuccess(data.message || 'OTP sent to your WhatsApp!');
        if (data.debugOtp) setWaPayDebugOtp(data.debugOtp);
      } else {
        setAuthError(data.message || 'Failed to send OTP to WhatsApp.');
      }
    } catch (err) {
      setAuthError('Server error while sending WhatsApp OTP.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyWaPayOtp = async (e) => {
    if (e) e.preventDefault();
    setAuthError('');
    setAuthSuccess('');

    if (!waPayOtp || waPayOtp.trim().length < 6) {
      setAuthError('Please enter the 6-digit OTP code received on WhatsApp.');
      return;
    }

    try {
      setAuthLoading(true);
      const res = await fetch(API_ENDPOINTS.VIEWERS.WHATSAPP_VERIFY_OTP, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: waPayPhone, otp: waPayOtp }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        if (data.data?.token && data.data?.user) {
          setAuthSuccess('WhatsApp Login Verified!');
          setViewerSession(data.data.token, data.data.user);
          setViewerUser(data.data.user);
          if (data.data.user?.name) setViewerName(data.data.user.name);
          setTimeout(() => {
            setShowAuthModal(false);
            setAuthSuccess('');
          }, 600);
        }
      } else {
        setAuthError(data.message || 'Invalid or expired OTP code.');
      }
    } catch (err) {
      setAuthError('Server error during OTP verification.');
    } finally {
      setAuthLoading(false);
    }
  };

  // Register New Account
  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');

    if (!regName || !regEmail || !regPassword) {
      setAuthError('Please fill in all required fields.');
      return;
    }

    if (regPassword.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }

    if (!isAgeConfirmed) {
      const msg = 'You must confirm that you are 18+ to register.';
      setAgeError(msg);
      setAuthError(msg);
      return;
    }

    try {
      setAuthLoading(true);
      const res = await fetch(API_ENDPOINTS.VIEWERS.REGISTER, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regName,
          email: regEmail,
          password: regPassword,
          mobile: regMobile || undefined,
          isAgeConfirmed: true,
        }),
      });

      const data = await res.json();

      if (res.ok && data.status === 'success') {
        setAuthSuccess('Account created successfully!');
        if (data.data?.token && data.data?.user) {
          setViewerSession(data.data.token, data.data.user);
          setViewerUser(data.data.user);
          setViewerName(data.data.user.name);
        }
        setTimeout(() => {
          setShowAuthModal(false);
          setAuthSuccess('');
        }, 600);
      } else {
        setAuthError(data.message || 'Failed to create account.');
      }
    } catch (err) {
      setAuthError('Server error. Please try again.');
    } finally {
      setAuthLoading(false);
    }
  };

  // Payment Gateway Selector State (Razorpay default)
  const [paymentGateway, setPaymentGateway] = useState('Razorpay'); // 'Razorpay' | 'Cashfree'
  const cashfreeBusy = useRef(false);

  // Razorpay Mode Modal State
  const [showRazorpayModal, setShowRazorpayModal] = useState(false);
  const [razorpayTab, setRazorpayTab] = useState('upi'); // 'upi' | 'card' | 'netbanking' | 'wallet'
  const [testUpiId, setTestUpiId] = useState('success@razorpay');
  const [testCardNumber, setTestCardNumber] = useState('4111 1111 1111 1111');
  const [testCardExpiry, setTestCardExpiry] = useState('12/28');
  const [testCardCvv, setTestCardCvv] = useState('123');
  const [selectedBank, setSelectedBank] = useState('HDFC Bank');

  // Recover Cashfree verification after refresh or redirect
  useEffect(() => {
    if (!sessionCodeParam) return;
    const stored = sessionStorage.getItem(`askme_cashfree_${sessionCodeParam}`);
    if (!stored) return;
    let attempt;
    try { attempt = JSON.parse(stored); } catch { return; }
    if (!attempt.orderId) return;
    let cancelled = false;
    cashfreeRequest(API_ENDPOINTS.CREATORS.CASHFREE_VERIFY, {
      orderId: attempt.orderId,
      verificationToken: attempt.verificationToken,
    }).then((verified) => {
      if (!cancelled && verified.paymentStatus === 'success') setPaymentSuccess(verified.result);
    }).catch(() => { });
    return () => { cancelled = true; };
  }, [sessionCodeParam]);

  // Launch Cashfree SDK Checkout
  const launchCashfree = async () => {
    if (cashfreeBusy.current) return;
    cashfreeBusy.current = true;
    setIsProcessing(true);
    const storageKey = `askme_cashfree_${sessionCodeParam}`;
    try {
      const currentUser = viewerUser || getViewerUser();
      const payload = {
        sessionCode: sessionCodeParam,
        sessionId: sessionData?.id || querySessionId,
        creatorId: creatorData?.id || queryCreatorId,
        amount: String(amount),
        viewerName: isAnonymous ? 'Anonymous' : (viewerName || currentUser?.name || ''),
        viewerEmail,
        viewerPhone,
        message,
        anonymous: isAnonymous,
        agreedToConsent,
        isVip: isVipMember,
        viewerId: currentUser?.id || null,
      };
      const fingerprint = JSON.stringify(payload);
      let attempt;
      try { attempt = JSON.parse(sessionStorage.getItem(storageKey) || 'null'); } catch { attempt = null; }
      if (attempt?.orderId) {
        let previous;
        try {
          previous = await cashfreeRequest(API_ENDPOINTS.CREATORS.CASHFREE_VERIFY, {
            orderId: attempt.orderId,
            verificationToken: attempt.verificationToken,
          });
        } catch (error) {
          if (error.statusCode !== 404) throw error;
          previous = { paymentStatus: 'created' };
        }
        if (previous.paymentStatus === 'success') {
          setPaymentSuccess(previous.result);
          return;
        }
        if (attempt.fingerprint !== fingerprint && previous.hasPendingPayment) {
          alert('Your previous Cashfree payment is pending. Please wait for verification before changing the question or amount.');
          return;
        }
      }
      if (!attempt || attempt.fingerprint !== fingerprint) {
        attempt = createCashfreeAttempt(fingerprint);
        sessionStorage.setItem(storageKey, JSON.stringify(attempt));
      }
      const order = await cashfreeRequest(API_ENDPOINTS.CREATORS.CASHFREE_ORDER, {
        ...payload,
        idempotencyKey: attempt.idempotencyKey,
        verificationToken: attempt.verificationToken,
      }, getViewerToken());
      attempt.orderId = order.orderId;
      sessionStorage.setItem(storageKey, JSON.stringify(attempt));
      if (order.result) {
        setPaymentSuccess(order.result);
        return;
      }
      const cashfree = await loadCashfree(order.environment);
      const checkout = await cashfree.checkout({ paymentSessionId: order.paymentSessionId, redirectTarget: '_modal' });
      let verified;
      for (let check = 0; check < 6; check += 1) {
        verified = await cashfreeRequest(API_ENDPOINTS.CREATORS.CASHFREE_VERIFY, {
          orderId: attempt.orderId,
          verificationToken: attempt.verificationToken,
        });
        if (verified.paymentStatus !== 'pending' || checkout?.error || check === 5) break;
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      if (verified.paymentStatus === 'success') setPaymentSuccess(verified.result);
      else if (verified.paymentStatus === 'failed') alert('Cashfree payment failed. You can retry the same payment.');
      else if (verified.paymentStatus === 'cancelled' || (checkout?.error && !verified.hasPendingPayment)) alert('Cashfree checkout was cancelled or could not complete.');
      else alert('Cashfree payment is pending. Your question will appear after verification.');
    } catch (error) {
      alert(error.message || 'Cashfree payment could not complete. Please retry verification before paying again.');
    } finally {
      cashfreeBusy.current = false;
      setIsProcessing(false);
    }
  };

  // Helper to load Native Razorpay Checkout Script if user prefers
  const loadRazorpayScript = () => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && window.Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handlePaymentSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();

    const numericAmount = parseFloat(amount);
    if (!numericAmount || numericAmount < 40) {
      alert('Minimum amount is ₹40.');
      return;
    }
    if (numericAmount > 99999) {
      alert('Maximum amount is ₹99,999.');
      return;
    }

    if (!viewerEmail || !viewerEmail.trim()) {
      alert('Please enter your email address.');
      return;
    }

    if (!viewerPhone || !viewerPhone.trim()) {
      alert('Please enter your phone number.');
      return;
    }

    if (!message || !message.trim()) {
      alert('Please enter your live stream message / paid question.');
      return;
    }

    if (!agreedToConsent) {
      alert('Please check the Contact Consent Disclaimer box below to proceed with payment.');
      const chk = document.getElementById('payConsentCheck');
      if (chk) {
        chk.focus();
        chk.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    if (paymentGateway === 'Cashfree') {
      await launchCashfree();
      return;
    }

    // Launch Native Razorpay Payment Gateway directly
    try {
      await launchNativeRazorpay();
    } catch (err) {
      console.warn('Native Razorpay error, using embedded checkout fallback:', err);
      setShowRazorpayModal(true);
    }
  };

  // Complete Payment Process (called by Razorpay Test Gateway or Native Popup)
  const executePaymentSuccess = async (rzpPaymentId, rzpMethod = 'UPI') => {
    setIsProcessing(true);
    const currentUser = viewerUser || getViewerUser();
    const numericAmount = parseFloat(amount);

    try {
      const token = getViewerToken();
      const payload = {
        sessionCode: sessionCodeParam,
        sessionId: sessionData?.id || querySessionId || 1,
        creatorId: creatorData?.id || queryCreatorId || 1,
        amount: numericAmount,
        paymentMethod: rzpMethod,
        gateway: 'Razorpay',
        gatewayPaymentId: rzpPaymentId || `pay_rzp_${Date.now()}`,
        gatewayOrderId: `order_rzp_${Date.now()}`,
        gatewaySignature: `sig_${Math.random().toString(36).substring(2, 12)}`,
        viewerName: isAnonymous ? 'Anonymous' : (viewerName || currentUser?.name || ''),
        message: message || '',
        anonymous: isAnonymous,
        isVip: isVipMember,
        viewerId: currentUser?.id || null,
        viewerEmail: viewerEmail || currentUser?.email || null,
        viewerPhone: viewerPhone || currentUser?.mobile || currentUser?.phone || null,
      };

      const res = await fetch(API_ENDPOINTS.CREATORS.PAY_PROCESS, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (res.ok && data.status === 'success') {
        setShowRazorpayModal(false);
        setPaymentSuccess(data.data);
      } else {
        alert(data.message || 'Payment recording failed. Please contact support.');
      }
    } catch (err) {
      console.error('Payment submit callback error:', err);
      alert('Network error while recording payment.');
    } finally {
      setIsProcessing(false);
    }
  };

  // Launch Native Razorpay JS Popup if key is active
  const launchNativeRazorpay = async () => {
    const isLoaded = await loadRazorpayScript();
    if (!isLoaded) {
      setShowRazorpayModal(true);
      return;
    }

    const currentUser = viewerUser || getViewerUser();
    const numericAmount = parseFloat(amount);
    const razorpayKey = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;

    const options = {
      key: razorpayKey,
      amount: Math.round(numericAmount * 100),
      currency: 'INR',
      name: 'AskMe Live Stream Payouts',
      description: `Live Stream Question for ${creatorData?.fullName || 'Creator'}`,
      image: creatorData?.profileImage || undefined,
      prefill: {
        name: isAnonymous ? 'Anonymous' : (viewerName || currentUser?.name || ''),
        email: viewerEmail || currentUser?.email || 'supporter@askme.live',
        contact: viewerPhone || currentUser?.mobile || currentUser?.phone || '9876543210',
      },
      theme: { color: '#EB1000' },
      handler: function (response) {
        executePaymentSuccess(response.razorpay_payment_id, paymentMethod);
      },
      modal: {
        ondismiss: function () {
          console.log('Razorpay payment modal closed by viewer.');
        }
      }
    };

    try {
      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', function (resp) {
        alert(`Payment Failed: ${resp.error?.description || 'Payment failed or cancelled'}`);
      });
      rzp.open();
    } catch (e) {
      console.warn('Native Razorpay notice:', e.message);
      setShowRazorpayModal(true);
    }
  };



  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0A0A0F] text-white flex flex-col items-center justify-center space-y-3">
        <div className="h-10 w-10 border-4 border-[#00F5D4] border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-bold text-[#8B8B96]">Loading Live Stream Payment Page...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0A0F] text-[#F5F5F7] font-sans flex flex-col selection:bg-[#00F5D4] selection:text-[#0A0A0F] relative">
      {/* Header Bar */}
      <header className="border-b border-[#1C1C26] bg-[#13131A] px-6 py-4 flex items-center justify-between sticky top-0 z-20 shadow-xl">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo size="md" />
          <div>
            <span className="font-heading font-black text-lg text-white block leading-none">
              AskMe <span className="text-brand-gradient">PAY</span>
            </span>
            <span className="text-[10px] font-bold text-[#8B8B96] uppercase tracking-wider block mt-1">
              Secure Live Stream Payouts
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-3">
          {viewerUser ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-white font-bold hidden sm:inline">{viewerUser.name}</span>
              <button
                type="button"
                onClick={() => {
                  clearViewerSession();
                  setViewerUser(null);
                  setViewerName('');
                  setIsVipMember(false);
                }}
                className="text-[11px] text-[#8B8B96] hover:text-[#FF3D71] transition underline"
              >
                Logout
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="px-3 py-1.5 rounded-xl bg-brand-gradient text-white font-black text-xs shadow-md glow-teal hover:opacity-95 transition cursor-pointer flex items-center gap-1.5"
            >
              <LogIn className="h-3.5 w-3.5" /> Login
            </button>
          )}


        </div>
      </header>

      {/* Main Payment Container */}
      <main className="flex-1 p-4 sm:p-6 max-w-xl w-full mx-auto my-auto space-y-6">

        {/* SUCCESS CONFIRMATION MODAL / SCREEN */}
        {paymentSuccess ? (
          <div className="p-6 sm:p-8 rounded-3xl bg-[#13131A] border border-[#EB1000]/30 shadow-2xl shadow-[#EB1000]/10 text-center space-y-5 animate-scale-up">
            <div className="h-20 w-20 rounded-full bg-[#00E676]/10 border-2 border-[#00E676] flex items-center justify-center text-[#00E676] mx-auto animate-pulse shadow-lg shadow-[#00E676]/20">
              <CheckCircle2 className="h-10 w-10 stroke-[2.5]" />
            </div>

            <div>
              <span className="px-3.5 py-1 rounded-full bg-[#00E676]/15 text-[#00E676] border border-[#00E676]/30 text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" /> PAYMENT COMPLETED
              </span>
              <h2 className="font-heading font-black text-3xl sm:text-4xl text-white tracking-tight mt-3">
                ₹{(parseFloat(paymentSuccess?.amount || paymentSuccess?.grossAmount || 0)).toFixed(2)}
              </h2>
              <p className="text-xs text-slate-400 mt-1.5">
                Sent to <span className="text-[#00E676] font-bold">{creatorData?.fullName || 'Creator Host'}</span>
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#0A0A0F] border border-[#1C1C26] space-y-2.5 text-left text-xs">
              <div className="flex justify-between items-center border-b border-[#1C1C26] pb-2">
                <span className="text-slate-400 font-medium">Transaction ID</span>
                <span className="font-mono text-white font-bold tracking-tight">{paymentSuccess.donationUuid}</span>
              </div>
              <div className="flex justify-between items-center border-b border-[#1C1C26] pb-2">
                <span className="text-slate-400 font-medium">Viewers Name</span>
                <span className="text-white font-bold">{paymentSuccess.viewerName}</span>
              </div>
              <div className="flex justify-between items-center border-b border-[#1C1C26] pb-2">
                <span className="text-slate-400 font-medium">Payment Gateway Method</span>
                <span className="text-[#00E676] font-bold">{paymentSuccess.paymentMethod || 'Instant UPI'}</span>
              </div>
              {paymentSuccess.viewerEmail && (
                <div className="flex justify-between items-center border-b border-[#1C1C26] pb-2">
                  <span className="text-slate-400 font-medium">Email Address</span>
                  <span className="text-white font-bold">{paymentSuccess.viewerEmail}</span>
                </div>
              )}
              {paymentSuccess.viewerPhone && (
                <div className="flex justify-between items-center border-b border-[#1C1C26] pb-2">
                  <span className="text-slate-400 font-medium">Phone Number</span>
                  <span className="text-white font-bold">{paymentSuccess.viewerPhone}</span>
                </div>
              )}
              {paymentSuccess.message && (
                <div className="pt-1">
                  <span className="text-slate-400 block mb-1.5 font-medium">Live Stream Message:</span>
                  <p className="p-3 rounded-xl bg-[#13131A] border border-[#1C1C26] text-white font-medium text-sm leading-relaxed">
                    "{paymentSuccess.message}"
                  </p>
                </div>
              )}
            </div>

            {/* Queue Position Notification Banner */}
            {paymentSuccess.isVip || isVipMember ? (
              <div className="p-4 rounded-2xl bg-[#1C1805] border border-[#FFD60A]/70 text-[#FFD60A] space-y-1.5 text-center shadow-xl glow-gold animate-pulse">
                <div className="flex items-center justify-center gap-2 font-black text-xs uppercase tracking-wider">
                  <span>👑 VIP Member Priority Question</span>
                </div>
                <p className="text-sm font-extrabold text-white">
                  You are at <span className="text-[#FFD60A] font-black underline text-base">TOP VIP Priority</span> in the queue!
                </p>
                <p className="text-[11px] text-slate-300 font-medium">
                  Your question will be shown at the highest priority queue on creator's live dashboard.
                </p>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-[#00E676]/10 border border-[#00E676]/30 text-[#00E676] space-y-1.5 text-center shadow-lg animate-pulse">
                <div className="flex items-center justify-center gap-2 font-black text-xs uppercase tracking-wider">
                  <CheckCircle2 className="h-4 w-4 text-[#00E676]" /> Live Queue Notification
                </div>
                <p className="text-sm font-extrabold text-white">
                  You are <span className="text-[#00E676] font-black underline text-base">#{paymentSuccess.queuePosition || 1}</span> in the queue!
                </p>
                <p className="text-[11px] text-slate-300 font-medium">
                  Creator turns to your question next on the live stream broadcast.
                </p>
              </div>
            )}

            <div className="p-3 rounded-xl bg-[#EB1000]/10 border border-[#EB1000]/30 text-[#EB1000] text-xs font-bold flex items-center justify-center gap-2">
              <Sparkles className="h-4 w-4 text-[#EB1000]" /> Message broadcasted to live stream overlay!
            </div>

            <button
              onClick={() => {
                setPaymentSuccess(null);
                setMessage('');
              }}
              className="w-full py-3.5 rounded-xl bg-brand-gradient hover:bg-brand-primary text-white font-bold text-xs shadow-md glow-brand hover:opacity-95 transition cursor-pointer"
            >
              Send Another Question
            </button>
          </div>
        ) : (
          <div className="p-6 sm:p-8 rounded-3xl bg-[#13131A] border border-[#1C1C26] shadow-2xl space-y-6">

            {/* VIP Priority Badge if viewer is VIP Member */}
            {isVipMember && (
              <div className="p-3.5 rounded-2xl bg-[#1C1805] border-2 border-[#FFD60A]/80 text-[#FFD60A] space-y-1 text-xs shadow-lg glow-gold animate-pulse">
                <div className="flex items-center gap-2 font-black text-xs uppercase tracking-wider">
                  <span>👑 VIP Member Priority Access Active!</span>
                </div>
                <p className="text-[11px] text-white">
                  You are a VIP Member of this creator. Your paid question will appear at <strong>HIGHER PRIORITY (TOP)</strong> over normal questions on the creator live queue!
                </p>
              </div>
            )}

            {/* Creator Header Info */}
            <div className="flex items-center gap-4 border-b border-[#1C1C26] pb-5">
              {creatorData?.profileImage ? (
                <img
                  src={getMediaUrl(creatorData.profileImage) || DEFAULT_AVATAR}
                  alt={creatorData.fullName}
                  className="h-16 w-16 rounded-2xl object-cover border-2 border-[#00F5D4]/40 shadow-md shrink-0"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = DEFAULT_AVATAR;
                  }}
                />
              ) : (
                <Logo size="xl" className="rounded-2xl shrink-0" />
              )}

              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-heading font-black text-xl text-white">{creatorData?.fullName}</h2>
                  <ShieldCheck className="h-4 w-4 text-[#00F5D4]" />
                </div>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className={`h-2 w-2 rounded-full ${sessionData?.status === 'active' ? 'bg-[#00E676] animate-pulse' : 'bg-[#FF3D71]'}`} />
                  <span className="text-[11px] text-[#8B8B96] font-medium">
                    {sessionData?.title || 'Live Stream Session'} ({sessionData?.category || creatorData?.bio})
                  </span>
                </div>
              </div>
            </div>

            {/* Inactive or Expired Session Warnings */}
            {sessionData?.status && sessionData.status !== 'active' ? (
              <div className="p-4 rounded-2xl bg-[#FF3D71]/10 border-2 border-[#FF3D71]/40 text-[#FF3D71] text-xs font-bold text-center space-y-1 animate-pulse">
                <p className="font-heading font-black text-sm uppercase flex items-center justify-center gap-1.5">
                  <AlertCircle className="h-4 w-4" /> LIVE SESSION CLOSED
                </p>
                <p className="text-[11px] text-[#8B8B96]">The creator has ended this live broadcast. New Earnings are closed. Existing questions & messages remain available.</p>
              </div>
            ) : (sessionData?.isQrExpired || sessionData?.qrStatus === 'expired') ? (
              <div className="p-4 rounded-2xl bg-[#FF9500]/10 border-2 border-[#FF9500]/40 text-[#FF9500] text-xs font-bold text-center space-y-1">
                <p className="font-heading font-black text-sm uppercase flex items-center justify-center gap-1.5">
                  <AlertCircle className="h-4 w-4 text-[#FF9500]" /> QR PAYMENT EXPIRED
                </p>
                <p className="text-[11px] text-[#F5F5F7]">
                  QR payment session has expired, but the live session is still active.
                </p>
              </div>
            ) : null}

            {/* Interactive Payment Form (Disabled / Hidden if QR Expired or Session Closed) */}
            {(sessionData?.isQrExpired || sessionData?.qrStatus === 'expired' || (sessionData?.status && sessionData.status !== 'active')) ? (
              <div className="p-6 rounded-2xl bg-[#0A0A0F] border border-[#1C1C26] text-center space-y-3">
                <div className="h-12 w-12 rounded-full bg-[#1C1C26] text-[#8B8B96] flex items-center justify-center mx-auto">
                  <Lock className="h-6 w-6" />
                </div>
                <h4 className="text-sm font-bold text-white">Payment Submission Disabled</h4>
                <p className="text-xs text-[#8B8B96] max-w-sm mx-auto">
                  {sessionData?.status !== 'active'
                    ? 'This live broadcast has ended. New payment requests are no longer accepted.'
                    : 'QR payment session has expired, but the live session is still active.'}
                </p>
              </div>
            ) : (
              <form onSubmit={handlePaymentSubmit} className="space-y-5">

                {/* 1. Enter Amount */}
                <div>
                  <label className="block text-xs font-bold text-white mb-2 flex items-center justify-between">
                    <span>Enter Amount (₹) <span className="text-[#FF3D71]">*</span></span>
                    <span className="text-[11px] text-[#00F5D4]">UPI Payment</span>
                  </label>

                  {/* Preset Chips */}
                  <div className="grid grid-cols-5 gap-2 mb-3">
                    {['40', '50', '100', '250', '500'].map(val => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setAmount(val)}
                        className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${amount === val
                          ? 'bg-brand-gradient text-white shadow-md scale-105'
                          : 'bg-[#0A0A0F] text-white border border-[#1C1C26] hover:border-[#00F5D4]/40'
                          }`}
                      >
                        ₹{val}
                      </button>
                    ))}
                  </div>

                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white font-black text-base">₹</span>
                    <input
                      type="number"
                      min="40"
                      max="99999"
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="Enter amount (₹40 - ₹99,999)"
                      className="w-full rounded-2xl bg-[#0A0A0F] border border-[#1C1C26] pl-8 pr-4 py-3 text-base text-white font-bold placeholder-[#8B8B96] focus:outline-none focus:border-[#00F5D4] transition"
                    />
                  </div>
                </div>

                {/* Viewer Account Badge */}
                <div className="rounded-2xl border transition-all">
                  {viewerUser ? (
                    <div className="p-3.5 rounded-2xl bg-[#00E676]/10 border border-[#00E676]/30 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 text-[#00E676] font-bold">
                        <User className="h-4 w-4" />
                        <span>Logged in as <strong className="text-white">{viewerUser.name}</strong></span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          clearViewerSession();
                          setViewerUser(null);
                          setViewerName('');
                          setViewerEmail('');
                          setViewerPhone('');
                          setIsVipMember(false);
                        }}
                        className="text-[#8B8B96] hover:text-[#FF3D71] text-[11px] font-semibold transition underline cursor-pointer"
                      >
                        Change
                      </button>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-2xl bg-[#0A0A0F] border border-[#1C1C26] flex items-center justify-between text-xs text-[#8B8B96]">
                      <div className="flex items-center gap-2 text-gray-300 font-semibold">
                        <Sparkles className="h-4 w-4 text-[#00E676] shrink-0" />
                        <span>Paying as <strong className="text-white">Guest</strong> (No login required)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAuthModal(true)}
                        className="text-[#00E676] hover:underline text-[11px] font-bold cursor-pointer"
                      >
                        Login / Sign Up
                      </button>
                    </div>
                  )}
                </div>

                {/* 2. Name (Optional) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-white">Viewer Name </label>
                    <label className="flex items-center gap-1.5 text-xs text-[#8B8B96] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isAnonymous}
                        onChange={(e) => setIsAnonymous(e.target.checked)}
                        className="rounded accent-[#00F5D4]"
                      />
                      <span>Send Anonymously</span>
                    </label>
                  </div>
                  {!isAnonymous && (
                    <input
                      type="text"
                      value={viewerName}
                      onChange={(e) => setViewerName(e.target.value)}
                      placeholder="Enter your name / display handle"
                      className="w-full rounded-xl bg-[#0A0A0F] border border-[#1C1C26] px-3.5 py-2.5 text-xs text-white placeholder-[#8B8B96] focus:outline-none focus:border-[#00F5D4]"
                    />
                  )}
                </div>

                {/* 3. Email & Phone Number (Optional) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-white mb-1.5">
                      Email Address *
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8B8B96]" />
                      <input
                        type="email"
                        required
                        value={viewerEmail}
                        onChange={(e) => setViewerEmail(e.target.value)}
                        placeholder="your.email@example.com"
                        className="w-full rounded-xl bg-[#0A0A0F] border border-[#1C1C26] pl-9 pr-3.5 py-2.5 text-xs text-white placeholder-[#8B8B96] focus:outline-none focus:border-[#00F5D4]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-white mb-1.5">
                      Phone Number *
                    </label>
                    <div className="relative">
                      <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8B8B96]" />
                      <input
                        type="number"
                        required
                        value={viewerPhone}
                        onChange={(e) => setViewerPhone(e.target.value)}
                        placeholder="10-digit mobile / WhatsApp"
                        className="w-full rounded-xl bg-[#0A0A0F] border border-[#1C1C26] pl-9 pr-3.5 py-2.5 text-xs text-white placeholder-[#8B8B96] focus:outline-none focus:border-[#00F5D4]"
                      />
                    </div>
                  </div>
                </div>

                {/* 3. Message / Paid Question */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-white">
                      Live Stream Message / Paid Question <span className="text-[#FF3D71]">*</span>
                    </label>
                    <span className={`text-[11px] font-mono font-bold transition-colors ${message.length >= maxCharLimit ? 'text-[#FF3D71]' : 'text-[#00F5D4]'}`}>
                      {message.length}/{maxCharLimit}
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    required
                    maxLength={maxCharLimit}
                    value={message}
                    onChange={(e) => setMessage(e.target.value.slice(0, maxCharLimit))}
                    placeholder="Ask a question or send a shoutout to appear live on stream overlay..."
                    className={`w-full rounded-2xl bg-[#0A0A0F] border p-3 text-xs text-white placeholder-[#8B8B96] focus:outline-none transition ${message.length >= maxCharLimit ? 'border-[#FF3D71] focus:border-[#FF3D71]' : 'border-[#1C1C26] focus:border-[#00F5D4]'}`}
                  />
                </div>

                {/* Payment Gateway Selector */}
                <div className="mt-4 mb-1">
                  <label className="text-xs font-bold text-white mb-2 block">
                    Select Payment Gateway <span className="text-[#FF3D71]">*</span>
                  </label>
                  <div className="flex items-center gap-4">
                    <label className={`flex items-center gap-2.5 cursor-pointer bg-[#0A0A0F] border py-2.5 px-4 rounded-xl text-xs font-semibold text-white transition ${paymentGateway === 'Razorpay' ? 'border-[#00F5D4] bg-[#00F5D4]/10' : 'border-[#1C1C26] hover:border-[#28283C]'}`}>
                      <input
                        type="radio"
                        name="paymentGateway"
                        value="Razorpay"
                        checked={paymentGateway === 'Razorpay'}
                        onChange={(e) => setPaymentGateway(e.target.value)}
                        className="h-4 w-4 text-[#00F5D4] focus:ring-[#00F5D4] accent-[#00F5D4] cursor-pointer"
                      />
                      <span>Razorpay</span>
                    </label>
                    <label className={`flex items-center gap-2.5 cursor-pointer bg-[#0A0A0F] border py-2.5 px-4 rounded-xl text-xs font-semibold text-white transition ${paymentGateway === 'Cashfree' ? 'border-[#00F5D4] bg-[#00F5D4]/10' : 'border-[#1C1C26] hover:border-[#28283C]'}`}>
                      <input
                        type="radio"
                        name="paymentGateway"
                        value="Cashfree"
                        checked={paymentGateway === 'Cashfree'}
                        onChange={(e) => setPaymentGateway(e.target.value)}
                        className="h-4 w-4 text-[#00F5D4] focus:ring-[#00F5D4] accent-[#00F5D4] cursor-pointer"
                      />
                      <span>Cashfree</span>
                    </label>
                  </div>
                </div>

                {/* Submit / Pay Button */}
                <button
                  type="submit"
                  disabled={isProcessing || sessionData?.isQrExpired || sessionData?.qrStatus === 'expired' || (sessionData?.status && sessionData.status !== 'active')}
                  className={`w-full py-3.5 rounded-2xl font-black text-sm shadow-xl transition-all flex items-center justify-center gap-2 mt-4 cursor-pointer ${sessionData?.isQrExpired || sessionData?.qrStatus === 'expired' || (sessionData?.status && sessionData.status !== 'active')
                    ? 'bg-[#1C1C26] text-[#8B8B96] cursor-not-allowed border border-[#1C1C26]'
                    : 'bg-brand-gradient text-white glow-brand hover:opacity-95'
                    }`}
                >
                  {sessionData?.status && sessionData.status !== 'active' ? (
                    'Session Closed - Payments Disabled'
                  ) : (sessionData?.isQrExpired || sessionData?.qrStatus === 'expired') ? (
                    'QR Payment Expired - Payments Disabled'
                  ) : isProcessing ? (
                    <>
                      <RefreshCw className="h-5 w-5 animate-spin" /> Processing Payment...
                    </>
                  ) : (
                    <>
                      <Heart className="h-5 w-5 fill-current" /> Pay ₹{amount || '100'} & Send Question
                    </>
                  )}
                </button>

                {/* Contact Consent Disclaimer Checkbox Box */}
                <div className="flex items-start gap-3 py-3 px-3.5 rounded-2xl bg-[#0A0A0F] border border-[#1C1C26] hover:border-[#222234] transition-colors mt-3">
                  <input
                    type="checkbox"
                    id="payConsentCheck"
                    required
                    checked={agreedToConsent}
                    onChange={(e) => setAgreedToConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded bg-[#161622] border-[#28283C] text-[#EB1000] focus:ring-[#EB1000] cursor-pointer accent-[#EB1000] shrink-0"
                  />
                  <label htmlFor="payConsentCheck" className="text-xs text-[#8B8B96] cursor-pointer select-none leading-relaxed">
                    I agree to the <span className="font-semibold text-white">Contact Consent Disclaimer</span>
                    <p className="mt-1 text-[11px] leading-relaxed">
                      By proceeding with this payment, you acknowledge that this is a voluntary, non-refundable fan contribution (similar to a Super Chat) that places your question in the Creator's priority queue. Answering is strictly on the Creator's own will, and neither AskMe.live nor FuturePast Ventures LLP guarantees a response or provides refunds for unanswered questions.

                    </p>

                  </label>
                </div>
              </form>
            )}
          </div>
        )}
      </main>

      {/* AUTH / LOGIN POPUP MODAL */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-[#13131A] border border-[#1C1C26] rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-5 glow-teal relative">
            {/* Close Button */}
            <button
              type="button"
              onClick={() => {
                setShowAuthModal(false);
                setAuthError('');
                setAuthSuccess('');
              }}
              className="absolute right-4 top-4 text-[#8B8B96] hover:text-white transition p-1 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            {/* Header */}
            <div className="text-center space-y-1.5 pt-2">
              <div className="flex justify-center">
                <Logo size="xl" className="mx-auto shadow-lg glow-teal" />
              </div>
              <h3 className="font-heading font-black text-xl text-white">
                {authMode === 'login' ? 'Viewer Login Required' : 'Create Viewer Account'}
              </h3>
              <p className="text-xs text-[#8B8B96]">
                Please sign in to complete payment and send your question to{' '}
                <span className="text-[#00F5D4] font-bold">{creatorData?.fullName || 'Creator'}</span>
              </p>
            </div>

            {/* Tabs */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-[#0A0A0F] border border-[#1C1C26]">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError('');
                }}
                className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${authMode === 'login' ? 'bg-[#1C1C26] text-[#00F5D4] shadow-sm' : 'text-[#8B8B96]'}`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError('');
                }}
                className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${authMode === 'register' ? 'bg-[#1C1C26] text-[#00F5D4] shadow-sm' : 'text-[#8B8B96]'}`}
              >
                Register
              </button>
            </div>

            {/* Notifications */}
            {authError && (
              <div className="p-3 rounded-xl bg-[#FF3D71]/10 border border-[#FF3D71]/30 text-[#FF3D71] text-xs font-bold flex items-center gap-2 animate-shake">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            {authSuccess && (
              <div className="p-3 rounded-xl bg-[#00E676]/10 border border-[#00E676]/30 text-[#00E676] text-xs font-bold flex items-center gap-2 animate-pulse">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{authSuccess}</span>
              </div>
            )}

            {/* Google 1-Click Login Button */}
            <button
              type="button"
              onClick={() => {
                try {
                  googleLoginHook();
                } catch (e) {
                  handleGoogleAuthBackend({
                    email: 'viewer.google@gmail.com',
                    name: 'Google'
                  });
                }
              }}
              disabled={authLoading}
              className="w-full py-3 px-4 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] hover:border-[#00F5D4]/50 text-xs font-bold text-white transition flex items-center justify-center gap-3 shadow-md hover:bg-[#1C1C26]/50 cursor-pointer"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>Continue with Google</span>
            </button>

            <div className="flex items-center gap-3 text-xs text-[#8B8B96]">
              <div className="h-px bg-[#1C1C26] flex-1" />
              <span>or with email</span>
              <div className="h-px bg-[#1C1C26] flex-1" />
            </div>

            {/* Email Forms */}
            {authMode === 'login' ? (
              <form onSubmit={handleEmailLoginSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">Email Address</label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8B8B96]" />
                    <input
                      type="email"
                      required
                      placeholder="viewer@example.com"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] text-xs text-white placeholder-[#8B8B96] focus:outline-none focus:border-[#00F5D4]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-white mb-1">Password</label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8B8B96]" />
                    <input
                      type="password"
                      required
                      placeholder="Enter password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] text-xs text-white placeholder-[#8B8B96] focus:outline-none focus:border-[#00F5D4]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full py-2.5 rounded-xl bg-brand-gradient text-white font-black text-xs shadow-md glow-teal hover:opacity-95 transition flex items-center justify-center gap-2 cursor-pointer mt-2"
                >
                  {authLoading ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <span>Login & Continue</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>

                {/* WhatsApp Login Button */}
                <button
                  type="button"
                  onClick={openWaPayAuth}
                  disabled={authLoading}
                  className="w-full py-2.5 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-[#FFFFFF] font-black text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer mt-2"
                >
                  <svg className="h-4 w-4 fill-current shrink-0" viewBox="0 0 24 24">
                    <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
                  </svg>
                  <span>WhatsApp Login with OTP</span>
                </button>
              </form>
            ) : authMode === 'whatsapp' ? (
              <div className="space-y-3 pt-1">
                {waPayStep === 'phone' ? (
                  <form onSubmit={handleSendWaPayOtp} className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-white mb-1">WhatsApp Mobile Number</label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 font-bold">+91</span>
                        <input
                          type="tel"
                          required
                          placeholder="9876543210"
                          value={waPayPhone}
                          onChange={(e) => setWaPayPhone(e.target.value)}
                          className="w-full pl-11 pr-4 py-2 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] text-xs text-white placeholder-[#8B8B96] focus:outline-none focus:border-[#25D366] font-mono"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-2.5 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {authLoading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <span>Send WhatsApp OTP</span>}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyWaPayOtp} className="space-y-3">
                    <div className="p-2.5 bg-[#0A0A0F] border border-[#25D366]/30 rounded-xl text-center text-xs space-y-1">
                      <p className="text-gray-300">🔐 Code sent to <strong className="text-white">+91 {waPayPhone.slice(-10)}</strong></p>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-white mb-1 text-center">6-Digit Code</label>
                      <input
                        type="text"
                        maxLength={6}
                        required
                        placeholder="123456"
                        value={waPayOtp}
                        onChange={(e) => setWaPayOtp(e.target.value)}
                        className="w-full text-center py-2.5 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] text-base font-bold text-[#25D366] tracking-widest focus:outline-none focus:border-[#25D366] font-mono"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-2.5 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {authLoading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <span>Verify & Continue</span>}
                    </button>

                    <button
                      type="button"
                      onClick={() => setWaPayStep('phone')}
                      className="text-xs text-gray-400 hover:text-white w-full text-center block"
                    >
                      ← Change Mobile Number
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    placeholder="Your Name"
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] text-xs text-white placeholder-[#8B8B96] focus:outline-none focus:border-[#00F5D4]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-white mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    placeholder="viewer@example.com"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] text-xs text-white placeholder-[#8B8B96] focus:outline-none focus:border-[#00F5D4]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-white mb-1">Password</label>
                  <input
                    type="password"
                    required
                    placeholder="At least 6 characters"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] text-xs text-white placeholder-[#8B8B96] focus:outline-none focus:border-[#00F5D4]"
                  />
                </div>

                <AgeConfirmationCheckbox
                  id="pay-register-age-confirm"
                  variant="dark"
                  checked={isAgeConfirmed}
                  error={ageError}
                  onChange={(checked) => {
                    setIsAgeConfirmed(checked);
                    if (checked) {
                      setAgeError('');
                      if (authError === 'You must confirm that you are 18+ to register.') {
                        setAuthError('');
                      }
                    }
                  }}
                />

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full py-2.5 rounded-xl bg-brand-gradient text-white font-black text-xs shadow-md glow-teal hover:opacity-95 transition flex items-center justify-center gap-2 cursor-pointer mt-2"
                >
                  {authLoading ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <span>Create Account & Continue</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* External Links */}
            <div className="pt-2 text-center text-xs text-[#8B8B96]">
              {authMode === 'login' ? (
                <p>
                  Don't have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setAuthError('');
                    }}
                    className="text-[#00F5D4] font-bold hover:underline cursor-pointer"
                  >
                    Register
                  </button>
                </p>
              ) : (
                <p>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setAuthError('');
                    }}
                    className="text-[#00F5D4] font-bold hover:underline cursor-pointer"
                  >
                    Sign in
                  </button>
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CHECKOUT PAYMENT GATEWAY MODAL (PREMIUM PIXEL-PERFECT UI) */}
      {showRazorpayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="bg-[#13131A] border border-[#2A230A] rounded-3xl max-w-md w-full overflow-hidden shadow-2xl relative text-white animate-scale-up max-h-[92vh] flex flex-col">

            {/* STICKY TOP HEADER */}
            <div className="px-5 sm:px-6 pt-5 pb-3 border-b border-[#1E1E28] flex items-center justify-between shrink-0 bg-[#13131A]">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowRazorpayModal(false)}
                  className="h-8 w-8 rounded-full bg-[#1C1C26] text-[#8B8B96] hover:text-white flex items-center justify-center cursor-pointer transition"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <h3 className="font-heading font-black text-lg text-white tracking-tight">
                  Checkout
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setShowRazorpayModal(false)}
                className="h-8 w-8 rounded-full bg-[#1C1C26] text-[#8B8B96] hover:text-white flex items-center justify-center transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* SCROLLABLE BODY */}
            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto scrollbar-none flex-1">

              {/* ORDER SUMMARY */}
              <div className="p-4 rounded-2xl bg-[#1C1805] border border-[#B38F00]/60 flex items-center justify-between shadow-lg">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-xl bg-[#FFD60A]/15 border border-[#FFD60A]/40 flex items-center justify-center text-xl shrink-0">
                    💎
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm text-white truncate">
                      Live Stream Question – {creatorData?.fullName || 'Creator'}
                    </h4>
                    <p className="text-[11px] text-[#8B8B96]">Instant Live Stream Payout</p>
                  </div>
                </div>
                <span className="font-heading font-black text-2xl text-[#FFD60A] shrink-0 ml-3">
                  ₹{amount || '100'}
                </span>
              </div>

              {/* PAYMENT METHOD SELECTION */}
              <div className="space-y-2.5">
                <label className="text-[11px] font-extrabold text-[#8B8B96] uppercase tracking-wider block">
                  PAY USING
                </label>

                <div className="space-y-2">
                  {[
                    { id: 'upi', label: 'UPI', desc: 'Paytm, PhonePe, GPay, BHIM', icon: Smartphone },
                    { id: 'card', label: 'Credit / Debit Card', desc: 'Visa, Mastercard, RuPay', icon: CreditCard },
                    { id: 'netbanking', label: 'Net Banking', desc: 'All Major Indian Banks', icon: Building2 },
                    { id: 'wallet', label: 'Wallet', desc: 'Paytm Wallet, Mobikwik', icon: Wallet },
                  ].map((item) => {
                    const IconComp = item.icon;
                    const isSel = razorpayTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setRazorpayTab(item.id)}
                        className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between transition cursor-pointer ${isSel
                          ? 'bg-[#1F1905] border-[#FFD60A] text-white shadow-md'
                          : 'bg-[#181820] border-[#22222E] text-[#8B8B96] hover:border-[#333344]'
                          }`}
                      >
                        <div className="flex items-center gap-3">
                          <IconComp className={`h-5 w-5 ${isSel ? 'text-[#FFD60A]' : 'text-[#8B8B96]'}`} />
                          <div>
                            <p className="font-bold text-xs text-white leading-snug">{item.label}</p>
                            <p className="text-[10px] text-[#8B8B96]">{item.desc}</p>
                          </div>
                        </div>
                        <div
                          className={`h-4 w-4 rounded-full border flex items-center justify-center ${isSel ? 'border-[#FFD60A] bg-[#FFD60A]' : 'border-[#444455]'
                            }`}
                        >
                          {isSel && <div className="h-1.5 w-1.5 rounded-full bg-black" />}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* CONDITIONAL INPUT FOR UPI */}
                {razorpayTab === 'upi' && (
                  <div className="pt-2 space-y-2 animate-fadeIn">
                    <div className="relative">
                      <input
                        type="text"
                        placeholder="Enter UPI ID (e.g. mobile@upi)"
                        value={testUpiId}
                        onChange={(e) => setTestUpiId(e.target.value)}
                        className="w-full px-4 py-3 rounded-xl bg-[#181820] border border-[#2A2A3A] text-xs text-white placeholder-[#666677] focus:outline-none focus:border-[#FFD60A] transition"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                      {['success@razorpay', 'gpay@upi', 'paytm@upi'].map((upiPreset) => (
                        <button
                          key={upiPreset}
                          type="button"
                          onClick={() => setTestUpiId(upiPreset)}
                          className="px-2.5 py-1 rounded-lg bg-[#181820] border border-[#2A2A3A] text-[10px] font-semibold text-[#8B8B96] hover:text-white hover:border-[#FFD60A]/50 transition shrink-0 cursor-pointer"
                        >
                          {upiPreset}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* CONDITIONAL INPUT FOR CARD */}
                {razorpayTab === 'card' && (
                  <div className="pt-2 space-y-2.5 animate-fadeIn">
                    <div>
                      <label className="block text-[10px] font-bold text-[#8B8B96] mb-1">Card Number</label>
                      <div className="relative">
                        <CreditCard className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8B8B96]" />
                        <input
                          type="text"
                          placeholder="Card Number (e.g. 4111 1111 1111 1111)"
                          value={testCardNumber}
                          onChange={(e) => setTestCardNumber(e.target.value)}
                          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#181820] border border-[#2A2A3A] text-xs text-white font-mono placeholder-[#666677] focus:outline-none focus:border-[#FFD60A] transition"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-[#8B8B96] mb-1">Expiry Date</label>
                        <input
                          type="text"
                          placeholder="MM/YY"
                          value={testCardExpiry}
                          onChange={(e) => setTestCardExpiry(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#181820] border border-[#2A2A3A] text-xs text-white font-mono placeholder-[#666677] focus:outline-none focus:border-[#FFD60A] transition"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#8B8B96] mb-1">CVV / CVC</label>
                        <div className="relative">
                          <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8B8B96]" />
                          <input
                            type="password"
                            maxLength={3}
                            placeholder="123"
                            value={testCardCvv}
                            onChange={(e) => setTestCardCvv(e.target.value)}
                            className="w-full pl-8 pr-3.5 py-2.5 rounded-xl bg-[#181820] border border-[#2A2A3A] text-xs text-white font-mono placeholder-[#666677] focus:outline-none focus:border-[#FFD60A] transition"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* CONDITIONAL FOR NET BANKING */}
                {razorpayTab === 'netbanking' && (
                  <div className="pt-2 space-y-2 animate-fadeIn">
                    <div className="grid grid-cols-2 gap-2">
                      {['HDFC Bank', 'ICICI Bank', 'SBI Bank', 'Axis Bank'].map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setSelectedBank(b)}
                          className={`p-2.5 rounded-xl text-xs font-bold border transition text-left flex items-center justify-between cursor-pointer ${selectedBank === b
                            ? 'bg-[#1F1905] border-[#FFD60A] text-[#FFD60A]'
                            : 'bg-[#181820] border-[#2A2A3A] text-[#8B8B96] hover:text-white'
                            }`}
                        >
                          <span>{b}</span>
                          {selectedBank === b && <CheckCircle2 className="h-3.5 w-3.5 text-[#FFD60A]" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* CONDITIONAL FOR WALLET */}
                {razorpayTab === 'wallet' && (
                  <div className="pt-2 grid grid-cols-2 gap-2 animate-fadeIn">
                    {['Paytm Wallet', 'PhonePe', 'Mobikwik', 'Amazon Pay'].map((w) => (
                      <div
                        key={w}
                        className="p-3 rounded-xl bg-[#181820] border border-[#2A2A3A] text-xs text-white font-bold flex items-center justify-between"
                      >
                        <span>{w}</span>
                        <span className="text-[10px] text-[#00E676] font-semibold">Active</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* STICKY FOOTER CTA BUTTON */}
            <div className="p-5 sm:p-6 pt-2 border-t border-[#1E1E28] bg-[#13131A] shrink-0">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => executePaymentSuccess(`pay_rzp_${Date.now()}`, razorpayTab.toUpperCase())}
                className="w-full py-4 px-4 rounded-full bg-gradient-to-r from-[#EB1000] to-[#CC0E00] hover:from-[#CC0E00] hover:to-[#EB1000] text-white font-black text-sm transition shadow-xl shadow-[#EB1000]/30 flex items-center justify-center gap-2 cursor-pointer"
              >
                {isProcessing ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" /> Processing Payment...
                  </>
                ) : (
                  <span>Pay ₹{amount}</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="border-t border-[#1C1C26] py-4 text-center text-xs text-[#8B8B96] space-y-1">
        <p>&copy; 2026 AskMe (Futurepast ventures LLP). All rights reserved.</p>
        <p className="text-[11px] text-[#717182]">Creators keep {formattedPercentage} of eligible revenue, subject to applicable terms, fees, eligibility and payment conditions.</p>
      </footer>
    </div>
  );
}

export default function ViewerPaymentPage() {
  return (
    <GoogleAuthProvider>
      <Suspense fallback={
        <div className="min-h-screen bg-[#0A0A0F] text-white flex items-center justify-center p-4">
          <div className="h-8 w-8 border-2 border-[#00F5D4] border-t-transparent rounded-full animate-spin" />
        </div>
      }>
        <ViewerPaymentContent />
      </Suspense>
    </GoogleAuthProvider>
  );
}

