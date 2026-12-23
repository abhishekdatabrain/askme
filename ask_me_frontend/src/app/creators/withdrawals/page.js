'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import CreatorSidebar from '@/components/CreatorSidebar';
import CreatorNotificationDropdown from '@/components/CreatorNotificationDropdown';
import {
  ArrowUpRight,
  Building2,
  Clock,
  CheckCircle2,
  ArrowLeft,
  Wallet,
  RefreshCw,
  XCircle,
  ShieldCheck,
  AlertCircle,
  FileText,
  Sun,
  Moon,
  Bell,
  ChevronLeft,
  ChevronRight,
  Download,
  Calendar,
  Info,
  Lock,
  RotateCcw
} from 'lucide-react';
import { API_ENDPOINTS } from '@/config/api';
import { getCreatorToken, getCreatorUser } from '@/utils/cookies';
import { useToast } from '@/context/ToastContext';

export default function CreatorWithdrawalsPage() {
  const { toast } = useToast();
  const [walletData, setWalletData] = useState({
    totalEarnings: 0,
    availableBalance: 0,
    pendingAmount: 0,
    withdrawnAmount: 0,
  });

  const [currentSettlement, setCurrentSettlement] = useState(null);
  const [withdrawals, setWithdrawals] = useState([]);
  const [bankAccount, setBankAccount] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);

  // Active Tab: 'history' | 'bank'
  const [activeTab, setActiveTab] = useState('history');

  // Theme State
  const [theme, setTheme] = useState('dark');

  useEffect(() => {
    const savedTheme = typeof window !== 'undefined' ? (localStorage.getItem('askme_creator_theme') || 'dark') : 'dark';
    setTheme(savedTheme);
  }, []);

  useEffect(() => {
    const handleThemeChange = () => {
      const savedTheme = typeof window !== 'undefined' ? (localStorage.getItem('askme_creator_theme') || 'dark') : 'dark';
      setTheme(savedTheme);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('creator-theme-changed', handleThemeChange);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('creator-theme-changed', handleThemeChange);
      }
    };
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    if (typeof window !== 'undefined') {
      localStorage.setItem('askme_creator_theme', nextTheme);
      window.dispatchEvent(new Event('creator-theme-changed'));
    }
  };

  // Payout Withdrawal Modal States
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [bankInfo, setBankInfo] = useState('');
  const [isSubmittingWithdraw, setIsSubmittingWithdraw] = useState(false);

  // Saved Bank Details Form State
  const [bankForm, setBankForm] = useState({
    accountHolderName: '',
    bankName: '',
    accountNumber: '',
    ifscCode: '',
    upiId: '',
  });
  const [isSavingBank, setIsSavingBank] = useState(false);

  const fetchWithdrawalData = async (targetPage = 1) => {
    const token = getCreatorToken();
    const u = getCreatorUser();
    if (!token || !u || !u.id) {
      window.location.href = '/';
      return;
    }

    let creatorId = u.id;

    try {
      setIsLoading(true);
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      // 1. Fetch Wallet Balances & Current Settlement Record
      const resWallet = await fetch(`${API_ENDPOINTS.CREATORS.WALLET_DETAILS}?creatorId=${creatorId}`, { headers });
      const dataWallet = await resWallet.json();
      if (resWallet.ok && dataWallet.status === 'success' && dataWallet.data) {
        setWalletData(dataWallet.data.wallet || {
          totalEarnings: 0,
          availableBalance: 0,
          pendingAmount: 0,
          withdrawnAmount: 0,
        });
        setCurrentSettlement(dataWallet.data.currentSettlement || null);
      }

      // 2. Fetch Withdrawal Requests History
      const resWth = await fetch(`${API_ENDPOINTS.CREATORS.WALLET_WITHDRAWALS}?creatorId=${creatorId}&page=${targetPage}&limit=10`, { headers });
      const dataWth = await resWth.json();
      if (resWth.ok && dataWth.status === 'success' && dataWth.data?.withdrawals) {
        setWithdrawals(dataWth.data.withdrawals);
        if (dataWth.data.pagination) {
          setPagination(dataWth.data.pagination);
          setPage(dataWth.data.pagination.page);
        }
      }

      // 3. Fetch Saved Bank Account Info
      const resBank = await fetch(`${API_ENDPOINTS.CREATORS.BANK_ACCOUNT}?creatorId=${creatorId}`, { headers });
      const dataBank = await resBank.json();
      if (resBank.ok && dataBank.status === 'success' && dataBank.data?.bankAccount) {
        const b = dataBank.data.bankAccount;
        setBankAccount(b);
        setBankForm({
          accountHolderName: b.accountHolderName || '',
          bankName: b.bankName || '',
          accountNumber: b.accountNumber || '',
          ifscCode: b.ifscCode || '',
          upiId: b.upiId || '',
        });
        setBankInfo(b.upiId ? `UPI: ${b.upiId}` : `${b.bankName} A/C ****${(b.accountNumber || '').slice(-4)} (${b.accountHolderName})`);
      }
    } catch (err) {
      console.warn('Withdrawal fetch notice:', err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePageChange = (newPage) => {
    if (!pagination) return;
    if (newPage < 1 || newPage > pagination.totalPages) return;
    fetchWithdrawalData(newPage);
  };

  const handleDownloadCSV = () => {
    if (!withdrawals || withdrawals.length === 0) {
      toast.info('No withdrawal history available to download.');
      return;
    }

    const headers = [
      'Sr No',
      'Request Date',
      'Settlement Cycle',
      'Requested Amount (INR)',
      'Payout Method / Bank Info',
      'Status'
    ];

    const rows = withdrawals.map((w, index) => {
      const rawDate = w.requestedDate || w.requested_at || w.createdAt || w.created_at;
      const dateObj = rawDate ? new Date(rawDate) : new Date();
      const dateStr = !isNaN(dateObj.getTime())
        ? dateObj.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
        : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

      return [
        index + 1,
        `"${dateStr}"`,
        `"${w.settlementMonth || ''}"`,
        w.amount ? parseFloat(w.amount).toFixed(2) : '0.00',
        `"${(w.bankDetails || '').replace(/"/g, '""')}"`,
        `"${(w.status || 'Pending Admin').replace(/"/g, '""')}"`
      ];
    });

    const csvData = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `creator_withdrawals_report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  useEffect(() => {
    fetchWithdrawalData(1);
  }, []);

  // Handle Payout Withdrawal Submission
  const handleWithdrawSubmit = async (e) => {
    e.preventDefault();
    const token = getCreatorToken();
    const u = getCreatorUser();
    if (!token || !u || !u.id) return;

    const amt = parseFloat(withdrawAmount);
    if (!amt || amt < 500) {
      toast.error('Minimum withdrawal amount is ₹500.');
      return;
    }

    if (amt > walletData.availableBalance) {
      toast.error(`Insufficient available balance for this request. Your Available Balance is ₹${walletData.availableBalance.toFixed(2)}.`);
      return;
    }

    const formattedBankInfo = [
      bankForm.bankName ? `Bank: ${bankForm.bankName.trim()}` : '',
      bankForm.accountNumber ? `A/C: ${bankForm.accountNumber.trim()}` : '',
      bankForm.ifscCode ? `IFSC: ${bankForm.ifscCode.trim().toUpperCase()}` : '',
      bankForm.accountHolderName ? `Holder: ${bankForm.accountHolderName.trim()}` : '',
      bankForm.upiId ? `UPI: ${bankForm.upiId.trim()}` : '',
    ].filter(Boolean).join(' | ');

    try {
      setIsSubmittingWithdraw(true);
      const res = await fetch(API_ENDPOINTS.CREATORS.WALLET_WITHDRAW, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          creatorId: u.id,
          amount: amt,
          bankInfo: formattedBankInfo || bankInfo || 'Bank Payout Details',
        }),
      });

      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setShowWithdrawModal(false);
        setWithdrawAmount('');
        fetchWithdrawalData();
        toast.success('Payout withdrawal request submitted successfully!');
      } else {
        toast.error(data.message || 'Failed to submit withdrawal request.');
      }
    } catch (err) {
      toast.error('Network error submitting withdrawal request.');
    } finally {
      setIsSubmittingWithdraw(false);
    }
  };

  // Handle Saved Bank Form Submission
  const handleBankSaveSubmit = async (e) => {
    e.preventDefault();
    const token = getCreatorToken();
    const u = getCreatorUser();
    if (!token || !u || !u.id) return;

    try {
      setIsSavingBank(true);
      const res = await fetch(API_ENDPOINTS.CREATORS.BANK_ACCOUNT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          creatorId: u.id,
          ...bankForm,
        }),
      });

      const data = await res.json();
      if (res.ok && data.status === 'success') {
        fetchWithdrawalData();
        toast.success('Bank details updated successfully!');
      } else {
        toast.error(data.message || 'Failed to save bank details.');
      }
    } catch (err) {
      toast.error('Error saving bank account details.');
    } finally {
      setIsSavingBank(false);
    }
  };

  const hasAlreadyWithdrawnInCycle = currentSettlement?.hasWithdrawn || false;

  return (
    <>
      <div className="flex-1 flex flex-col min-w-0">
        <header className={`border-b sticky top-0 z-30 shrink-0 px-6 py-4 flex items-center justify-between transition-colors duration-200 ${theme === 'light' ? 'border-[#E9ECEF] bg-white/95 backdrop-blur-md shadow-sm' : 'border-[#1C1C26] bg-[#0A0A0F]/95 backdrop-blur-md shadow-sm'
          }`}>
          <div>
            <h1 className={`font-heading font-black text-xl flex items-center gap-2 ${theme === 'light' ? 'text-[#1A1D20]' : 'text-white'
              }`}>
              <ArrowUpRight className="h-5 w-5 text-[#EB1000]" /> Creator Withdrawal Module
            </h1>
            <p className={`text-xs ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
              }`}>Request payout settlements, track request statuses, & manage bank accounts</p>
          </div>

          <div className="flex items-center gap-3">



            <button
              onClick={() => {
                if (hasAlreadyWithdrawnInCycle) {
                  toast.info('Withdrawal already processed for this settlement cycle.');
                } else {
                  setShowWithdrawModal(true);
                }
              }}
              className={`px-4 py-2 rounded-xl text-xs font-black shadow-md transition flex items-center gap-1.5 shrink-0 cursor-pointer ${hasAlreadyWithdrawnInCycle
                ? 'bg-[#1C1C26] text-[#8B8B96] border border-[#2A2A3A] cursor-not-allowed'
                : 'bg-gradient-to-r from-[#EB1000] to-[#CC0E00] text-white shadow-md shadow-[#EB1000]/30 hover:opacity-95'
                }`}
            >
              {hasAlreadyWithdrawnInCycle ? (
                <>
                  <Lock className="h-4 w-4 text-[#FF3D71]" /> Cycle Withdrawal Done
                </>
              ) : (
                <>
                  <ArrowUpRight className="h-4 w-4" /> Request Payout Withdrawal
                </>
              )}
            </button>
          </div>
        </header>

        <main className="p-6 max-w-6xl w-full mx-auto space-y-6">

          {/* 1. WALLET SUMMARY CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

            {/* Available Balance */}
            <div className={`p-5 rounded-3xl border-2 space-y-2 shadow-xl shadow-[#EB1000]/10 ${theme === 'light'
              ? 'bg-gradient-to-br from-white via-[#F8F9FA] to-white border-[#EB1000]/60'
              : 'bg-gradient-to-br from-[#13131A] via-[#1A1A26] to-[#13131A] border-[#EB1000]/40'
              }`}>
              <span className="text-xs font-bold text-[#EB1000] flex items-center gap-1.5">
                <Wallet className="h-4 w-4 text-[#EB1000]" /> Available for Withdrawal
              </span>
              <div className="font-heading font-black text-2xl text-[#EB1000]">
                ₹{walletData.availableBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <span className={`text-[11px] ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                }`}>Includes Carried-Forward Balance</span>
            </div>

            {/* Pending Withdrawal */}
            <div className={`p-5 rounded-3xl border space-y-2 shadow-xl transition-colors duration-200 ${theme === 'light' ? 'bg-white border-[#E9ECEF]' : 'bg-[#13131A] border-[#1C1C26]'
              }`}>
              <span className={`text-xs font-bold flex items-center gap-1.5 ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                }`}>
                <Clock className="h-4 w-4 text-[#FFD60A]" /> Pending Payout Requests
              </span>
              <div className="font-heading font-black text-2xl text-[#FFD60A]">
                ₹{walletData.pendingAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <span className={`text-[11px] ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                }`}>Under Monthly payout settlement</span>
            </div>

            {/* Total Withdrawn */}
            <div className={`p-5 rounded-3xl border space-y-2 shadow-xl transition-colors duration-200 ${theme === 'light' ? 'bg-white border-[#E9ECEF]' : 'bg-[#13131A] border-[#1C1C26]'
              }`}>
              <span className={`text-xs font-bold flex items-center gap-1.5 ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                }`}>
                <CheckCircle2 className="h-4 w-4 text-[#00E676]" /> Total Withdrawn
              </span>
              <div className="font-heading font-black text-2xl text-[#00E676]">
                ₹{walletData.withdrawnAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <span className={`text-[11px] ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                }`}>Disbursed to Bank/UPI</span>
            </div>
          </div>

          {/* 1 WITHDRAWAL PER CYCLE NOTICE */}
          {hasAlreadyWithdrawnInCycle ? (
            <div className="p-4 rounded-2xl bg-[#EB1000]/10 border border-[#EB1000]/30 text-[#EB1000] text-xs flex items-start gap-3">
              <Lock className="h-5 w-5 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <strong className="font-extrabold text-sm block">1 Withdrawal Limit Reached For Current Settlement Cycle</strong>
                <p className="text-[11px] opacity-90">
                  You have already submitted <strong>ONE withdrawal request</strong> for this settlement cycle. As per platform policy, only 1 withdrawal is permitted per monthly settlement. Your remaining balance (₹{(currentSettlement?.remainingAmount || walletData.availableBalance).toFixed(2)}) will automatically carry forward to your next monthly settlement.
                </p>
              </div>
            </div>
          ) : (
            <div className={`p-4 rounded-2xl border flex items-start gap-3 text-xs ${theme === 'light' ? 'bg-[#F8FAFC] border-[#DEE2E6] text-[#495057]' : 'bg-[#13131A] border-[#1C1C26] text-[#A0A0B0]'
              }`}>
              <Info className="h-5 w-5 text-[#EB1000] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <strong className={theme === 'light' ? 'text-[#1A1D20]' : 'text-white'}>
                  1 Withdrawal Per Monthly Settlement Policy:
                </strong>
                <p>
                  You are allowed <strong>1 payout withdrawal per monthly settlement cycle</strong>. Any unwithdrawn amount after your payout request will automatically carry forward to your next monthly settlement.
                </p>
              </div>
            </div>
          )}

          {/* 2. TABBED VIEW: WITHDRAWAL HISTORY / BANK DETAILS */}
          <div className={`p-6 rounded-3xl border space-y-5 shadow-xl transition-colors duration-200 ${theme === 'light' ? 'bg-white border-[#E9ECEF]' : 'bg-[#13131A] border-[#1C1C26]'
            }`}>

            <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4 ${theme === 'light' ? 'border-[#E9ECEF]' : 'border-[#1C1C26]'
              }`}>
              <div className="flex items-center gap-2 overflow-x-auto max-w-full pb-1 sm:pb-0 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer shrink-0 ${activeTab === 'history'
                    ? 'bg-gradient-to-r from-[#EB1000] to-[#CC0E00] text-white shadow-md shadow-[#EB1000]/30 font-black'
                    : theme === 'light' ? 'bg-[#F8FAFC] text-[#6C757D] hover:text-[#1A1D20] border border-[#E2E8F0]' : 'bg-[#0A0A0F] text-[#8B8B96] hover:text-white border border-[#1C1C26]'
                    }`}
                >
                  <FileText className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Withdrawal Requests History ({withdrawals.length})</span>
                </button>

                {/* <button
                  type="button"
                  onClick={() => setActiveTab('bank')}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer shrink-0 ${activeTab === 'bank'
                    ? 'bg-gradient-to-r from-[#EB1000] to-[#CC0E00] text-white shadow-md shadow-[#EB1000]/30 font-black'
                    : theme === 'light' ? 'bg-[#F8FAFC] text-[#6C757D] hover:text-[#1A1D20] border border-[#E2E8F0]' : 'bg-[#0A0A0F] text-[#8B8B96] hover:text-white border border-[#1C1C26]'
                    }`}
                >
                  <Building2 className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Saved Bank Account Details</span>
                </button> */}
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleDownloadCSV}
                  title="Download Withdrawal History CSV"
                  className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#EB1000] to-[#CC0E00] text-white font-bold text-xs hover:opacity-90 transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>Download CSV</span>
                </button>

                <button
                  onClick={fetchWithdrawalData}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${theme === 'light' ? 'bg-[#E9ECEF] text-[#1A1D20] hover:bg-[#DEE2E6]' : 'bg-[#0A0A0F] border border-[#1C1C26] text-white hover:bg-[#1C1C26]'
                    }`}
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#EB1000]" /> Refresh Statuses
                </button>
              </div>
            </div>

            {/* TAB 1: WITHDRAWAL REQUESTS HISTORY */}
            {activeTab === 'history' && (
              <div>
                {isLoading ? (
                  <div className="p-12 text-center text-xs text-[#8B8B96] space-y-2">
                    <div className="h-8 w-8 border-2 border-[#EB1000] border-t-transparent rounded-full animate-spin mx-auto" />
                    <p>Loading withdrawal history...</p>
                  </div>
                ) : withdrawals.length === 0 ? (
                  <div className={`p-8 rounded-2xl border text-center space-y-3 ${theme === 'light' ? 'bg-[#F8F9FA] border-[#E9ECEF]' : 'bg-[#0A0A0F] border-[#1C1C26]'
                    }`}>
                    <ArrowUpRight className="h-10 w-10 text-[#8B8B96] mx-auto stroke-1" />
                    <h4 className={`font-bold text-sm ${theme === 'light' ? 'text-[#1A1D20]' : 'text-white'
                      }`}>No Withdrawal Requests Found</h4>
                    <p className={`text-xs ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                      }`}>
                      Request your first payout withdrawal to transfer available earnings to your bank account.
                    </p>
                    <button
                      onClick={() => {
                        if (hasAlreadyWithdrawnInCycle) {
                          toast.info('Withdrawal already processed for this settlement cycle.');
                        } else {
                          setShowWithdrawModal(true);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#EB1000] to-[#CC0E00] text-white font-bold text-xs shadow-md shadow-[#EB1000]/30 cursor-pointer"
                    >
                      <ArrowUpRight className="h-4 w-4" /> Request Payout Now
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className={`border-b uppercase text-[10px] font-extrabold tracking-wider ${theme === 'light' ? 'border-[#E9ECEF] text-[#6C757D]' : 'border-[#1C1C26] text-[#8B8B96]'
                          }`}>
                          <th className="py-3 px-3">Sr No</th>
                          <th className="py-3 px-3">Request Date</th>
                          <th className="py-3 px-3">Settlement Cycle</th>
                          <th className="py-3 px-3">Requested Amount</th>
                          <th className="py-3 px-3">Payout Method / Bank Info</th>
                          <th className="py-3 px-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${theme === 'light' ? 'divide-[#E9ECEF]' : 'divide-[#1C1C26]'
                        }`}>
                        {withdrawals.map((w, idx) => (
                          <tr key={w.id} className={`transition ${theme === 'light' ? 'hover:bg-[#F8F9FA]' : 'hover:bg-[#1A1A26]/50'
                            }`}>
                            <td className="py-3.5 px-3 font-mono font-bold text-[#8B8B96]">
                              {(page - 1) * 10 + idx + 1}
                            </td>

                            <td className={`py-3.5 px-3 font-mono whitespace-nowrap ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                              }`}>
                              {(() => {
                                const rawDate = w.requestedDate || w.requested_at || w.createdAt || w.created_at;
                                const dateObj = rawDate ? new Date(rawDate) : new Date();
                                return !isNaN(dateObj.getTime())
                                  ? dateObj.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                                  : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
                              })()}
                            </td>

                            <td className="py-3.5 px-3 font-bold text-[#EB1000] whitespace-nowrap">
                              {w.settlementMonth || 'Current'}
                            </td>

                            <td className="py-3.5 px-3 font-heading font-black text-sm text-[#00E676] whitespace-nowrap">
                              ₹{parseFloat(w.amount || 0).toFixed(2)}
                            </td>

                            <td className={`py-3.5 px-3 font-medium max-w-xs truncate ${theme === 'light' ? 'text-[#1A1D20]' : 'text-white'
                              }`}>
                              {w.bankDetails || ''}
                            </td>

                            <td className="py-3.5 px-3 text-right whitespace-nowrap">
                              <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase inline-flex items-center gap-1 ${w.status === 'completed' || w.status === 'Approved'
                                ? 'bg-[#00E676]/10 text-[#00E676] border border-[#00E676]/30'
                                : w.status === 'rejected' || w.status === 'Rejected'
                                  ? 'bg-[#FF3D71]/10 text-[#FF3D71] border border-[#FF3D71]/30'
                                  : 'bg-[#FFD60A]/10 text-[#FFD60A] border border-[#FFD60A]/30'
                                }`}>
                                {(w.status === 'completed' || w.status === 'Approved') && <CheckCircle2 className="h-3 w-3" />}
                                {(w.status === 'rejected' || w.status === 'Rejected') && <XCircle className="h-3 w-3" />}
                                {(w.status !== 'completed' && w.status !== 'Approved' && w.status !== 'rejected' && w.status !== 'Rejected') && <Clock className="h-3 w-3" />}
                                {w.status || 'Pending Admin'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: SAVED BANK ACCOUNT DETAILS */}
            {activeTab === 'bank' && (
              <div className="space-y-4 max-w-2xl">
                <form onSubmit={handleBankSaveSubmit} className="space-y-4">
                  <div>
                    <label className={`block text-xs font-bold mb-1 ${theme === 'light' ? 'text-[#1A1D20]' : 'text-white'
                      }`}>
                      Account Holder Name <span className="text-[#FF3D71]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Abhishek Kumar"
                      value={bankForm.accountHolderName}
                      onChange={(e) => setBankForm({ ...bankForm, accountHolderName: e.target.value })}
                      className={`w-full px-4 py-2.5 rounded-xl border text-xs focus:outline-none focus:border-[#EB1000] ${theme === 'light' ? 'bg-[#F8F9FA] border-[#DEE2E6] text-[#1A1D20] placeholder-[#A0A0A0]' : 'bg-[#0A0A0F] border-[#1C1C26] text-white placeholder-[#8B8B96]'
                        }`}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={`block text-xs font-bold mb-1 ${theme === 'light' ? 'text-[#1A1D20]' : 'text-white'
                        }`}>
                        Bank Name
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. HDFC Bank / ICICI Bank"
                        value={bankForm.bankName}
                        onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })}
                        className={`w-full px-4 py-2.5 rounded-xl border text-xs focus:outline-none focus:border-[#EB1000] ${theme === 'light' ? 'bg-[#F8F9FA] border-[#DEE2E6] text-[#1A1D20] placeholder-[#A0A0A0]' : 'bg-[#0A0A0F] border-[#1C1C26] text-white placeholder-[#8B8B96]'
                          }`}
                      />
                    </div>

                    <div>
                      <label className={`block text-xs font-bold mb-1 ${theme === 'light' ? 'text-[#1A1D20]' : 'text-white'
                        }`}>
                        Account Number
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. 50100298410294"
                        value={bankForm.accountNumber}
                        onChange={(e) => setBankForm({ ...bankForm, accountNumber: e.target.value })}
                        className={`w-full px-4 py-2.5 rounded-xl border text-xs focus:outline-none focus:border-[#EB1000] ${theme === 'light' ? 'bg-[#F8F9FA] border-[#DEE2E6] text-[#1A1D20] placeholder-[#A0A0A0]' : 'bg-[#0A0A0F] border-[#1C1C26] text-white placeholder-[#8B8B96]'
                          }`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={`block text-xs font-bold mb-1 ${theme === 'light' ? 'text-[#1A1D20]' : 'text-white'
                        }`}>
                        IFSC Code
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. HDFC0000240"
                        value={bankForm.ifscCode}
                        onChange={(e) => setBankForm({ ...bankForm, ifscCode: e.target.value })}
                        className={`w-full px-4 py-2.5 rounded-xl border text-xs focus:outline-none focus:border-[#EB1000] ${theme === 'light' ? 'bg-[#F8F9FA] border-[#DEE2E6] text-[#1A1D20] placeholder-[#A0A0A0]' : 'bg-[#0A0A0F] border-[#1C1C26] text-white placeholder-[#8B8B96]'
                          }`}
                      />
                    </div>

                    <div>
                      <label className={`block text-xs font-bold mb-1 ${theme === 'light' ? 'text-[#1A1D20]' : 'text-white'
                        }`}>
                        UPI ID (Alternative Payout)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. creator@upi"
                        value={bankForm.upiId}
                        onChange={(e) => setBankForm({ ...bankForm, upiId: e.target.value })}
                        className={`w-full px-4 py-2.5 rounded-xl border text-xs text-[#EB1000] focus:outline-none focus:border-[#EB1000] ${theme === 'light' ? 'bg-[#F8F9FA] border-[#DEE2E6] placeholder-[#A0A0A0]' : 'bg-[#0A0A0F] border-[#1C1C26] placeholder-[#8B8B96]'
                          }`}
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSavingBank}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-[#EB1000] to-[#CC0E00] text-white font-black text-xs shadow-md shadow-[#EB1000]/30 hover:opacity-95 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isSavingBank ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" /> Saving Bank Details...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" /> Save Bank Account & Payout Details
                      </>
                    )}
                  </button>
                </form>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* REQUEST PAYOUT WITHDRAWAL MODAL */}
      {showWithdrawModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 p-4 flex items-center justify-center">
          <div className={`border rounded-3xl w-full max-w-lg p-6 space-y-5 shadow-2xl animate-scale-up ${theme === 'light' ? 'bg-white border-[#E9ECEF]' : 'bg-[#13131A] border-[#1C1C26]'
            }`}>
            <div className={`flex items-center justify-between border-b pb-4 ${theme === 'light' ? 'border-[#E9ECEF]' : 'border-[#1C1C26]'
              }`}>
              <div>
                <h3 className={`font-heading font-black text-lg flex items-center gap-2 ${theme === 'light' ? 'text-[#1A1D20]' : 'text-white'
                  }`}>
                  <ArrowUpRight className="h-5 w-5 text-[#EB1000]" /> Request Payout Withdrawal
                </h3>
                <p className={`text-xs mt-0.5 ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                  }`}>
                  Settle available earnings directly to Bank Account. (1 Withdrawal per Settlement Cycle)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowWithdrawModal(false)}
                className={`p-1 rounded-xl transition ${theme === 'light' ? 'bg-[#F1F3F5] text-[#6C757D] hover:text-[#1A1D20]' : 'bg-[#1C1C26] text-[#8B8B96] hover:text-white'
                  }`}
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleWithdrawSubmit} className="space-y-4">
              <div className={`p-3.5 rounded-2xl border flex items-center justify-between ${theme === 'light' ? 'bg-[#F8F9FA] border-[#E9ECEF]' : 'bg-[#0A0A0F] border-[#1C1C26]'
                }`}>
                <span className={`text-xs font-bold ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                  }`}>Available for Withdrawal:</span>
                <span className="font-heading font-black text-base text-[#EB1000]">
                  ₹{walletData.availableBalance.toFixed(2)}
                </span>
              </div>

              <div>
                <label className={`block text-xs font-bold mb-1 ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                  }`}>
                  Withdrawal Amount (₹) <span className="text-[#FF3D71]">*</span>
                </label>
                <input
                  type="number"
                  placeholder="Minimum ₹500"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  className={`w-full px-4 py-2.5 rounded-xl border text-sm font-bold focus:outline-none focus:border-[#EB1000] ${theme === 'light' ? 'bg-[#F8F9FA] border-[#DEE2E6] text-[#1A1D20]' : 'bg-[#0A0A0F] border-[#1C1C26] text-white'
                    }`}
                  required
                />
                <span className={`text-[11px] mt-1 block ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                  }`}>Minimum limit: ₹500.00. Unwithdrawn balance carries forward automatically.</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={`block text-xs font-bold mb-1 ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                    }`}>
                    Bank Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. HDFC Bank"
                    value={bankForm.bankName}
                    onChange={(e) => setBankForm(prev => ({ ...prev, bankName: e.target.value }))}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-semibold focus:outline-none focus:border-[#EB1000] ${theme === 'light' ? 'bg-[#F8F9FA] border-[#DEE2E6] text-[#1A1D20]' : 'bg-[#0A0A0F] border-[#1C1C26] text-white'
                      }`}
                    required
                  />
                </div>

                <div>
                  <label className={`block text-xs font-bold mb-1 ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                    }`}>
                    Account Number
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 50100644662559"
                    value={bankForm.accountNumber}
                    onChange={(e) => setBankForm(prev => ({ ...prev, accountNumber: e.target.value }))}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono font-semibold focus:outline-none focus:border-[#EB1000] ${theme === 'light' ? 'bg-[#F8F9FA] border-[#DEE2E6] text-[#1A1D20]' : 'bg-[#0A0A0F] border-[#1C1C26] text-white'
                      }`}
                    required
                  />
                </div>

                <div>
                  <label className={`block text-xs font-bold mb-1 ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                    }`}>
                    IFSC Code
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. HDFC0001351"
                    value={bankForm.ifscCode}
                    onChange={(e) => setBankForm(prev => ({ ...prev, ifscCode: e.target.value.toUpperCase() }))}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono font-semibold uppercase focus:outline-none focus:border-[#EB1000] ${theme === 'light' ? 'bg-[#F8F9FA] border-[#DEE2E6] text-[#1A1D20]' : 'bg-[#0A0A0F] border-[#1C1C26] text-white'
                      }`}
                    required
                  />
                </div>

                <div>
                  <label className={`block text-xs font-bold mb-1 ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                    }`}>
                    Account Holder Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Abhishek Raushan"
                    value={bankForm.accountHolderName}
                    onChange={(e) => setBankForm(prev => ({ ...prev, accountHolderName: e.target.value }))}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-semibold focus:outline-none focus:border-[#EB1000] ${theme === 'light' ? 'bg-[#F8F9FA] border-[#DEE2E6] text-[#1A1D20]' : 'bg-[#0A0A0F] border-[#1C1C26] text-white'
                      }`}
                    required
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className={`block text-xs font-bold mb-1 ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
                    }`}>
                    UPI ID (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. abhishek@upi"
                    value={bankForm.upiId}
                    onChange={(e) => setBankForm(prev => ({ ...prev, upiId: e.target.value }))}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-semibold focus:outline-none focus:border-[#EB1000] ${theme === 'light' ? 'bg-[#F8F9FA] border-[#DEE2E6] text-[#1A1D20]' : 'bg-[#0A0A0F] border-[#1C1C26] text-white'
                      }`}
                  />
                </div>
              </div>

              <div className={`flex items-center justify-end gap-3 pt-2 border-t ${theme === 'light' ? 'border-[#E9ECEF]' : 'border-[#1C1C26]'
                }`}>
                <button
                  type="button"
                  onClick={() => setShowWithdrawModal(false)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold ${theme === 'light' ? 'bg-[#E9ECEF] text-[#1A1D20] hover:bg-[#DEE2E6]' : 'bg-[#1C1C26] text-white hover:bg-[#252533]'
                    }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingWithdraw}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#EB1000] to-[#CC0E00] text-white text-xs font-extrabold shadow-md shadow-[#EB1000]/30 hover:opacity-95 flex items-center gap-1.5 cursor-pointer"
                >
                  {isSubmittingWithdraw ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" /> Submitting Request...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" /> Submit Payout Request
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
