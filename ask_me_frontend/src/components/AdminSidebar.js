'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Radio,
  Users,
  ShieldCheck,
  Tv,
  DollarSign,
  Wallet,
  ArrowUpRight,
  Sparkles,
  BarChart2,
  Bell,
  Settings,
  ChevronDown,
  ChevronRight,
  Lock,
  User,
  CreditCard,
  Sliders,
  CheckCircle2,
  Clock,
  XCircle,
  FileText,
  AlertOctagon,
  RefreshCw,
  TrendingUp,
  Sun,
  Moon,
  MessageSquare,
  Mail,
  Inbox,
  Ticket,
  HelpCircle,
  Scale
} from 'lucide-react';

import { API_ENDPOINTS } from '@/config/api';
import { getAdminToken } from '@/utils/cookies';
import { getSocket } from '@/config/socket';
import { usePayoutCalculator } from '@/utils/payoutCalculator';

export default function AdminSidebar({ activeTab: propsActiveTab, setActiveTab, activeSubTab: propsActiveSubTab, setActiveSubTab, theme = 'dark', onToggleTheme }) {
  const { formattedPercentage, platformCommissionPercent, payoutPercentage } = usePayoutCalculator();
  const pathname = usePathname();
  const router = useRouter();
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchUnreadCount = async () => {
    try {
      const token = getAdminToken();
      const res = await fetch(API_ENDPOINTS.ADMIN.NOTIFICATIONS, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.status === 'success') {
        const notifs = data.data?.notifications || [];
        const count = notifs.filter(n => !n.isRead && n.status !== 'read').length;
        setUnreadCount(count);
      }
    } catch (err) { }
  };

  useEffect(() => {
    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 15000);

    const socket = getSocket();
    if (socket) {
      const handleNewNotif = () => {
        setUnreadCount(prev => prev + 1);
      };
      socket.on('admin_notification', handleNewNotif);
      return () => {
        clearInterval(interval);
        socket.off('admin_notification', handleNewNotif);
      };
    }

    return () => clearInterval(interval);
  }, []);

  // Navigation structure definition matching exact requirements
  const menuStructure = [
    {
      id: 'overview',
      label: 'Dashboard',
      subtitle: 'Metrics & Platform Summary',
      icon: Radio,
      path: '/admin/dashboard',
    },
    {
      id: 'creators',
      label: 'Creators',
      subtitle: 'Management & Details',
      icon: Users,
      path: '/admin/creators/all',
      children: [
        { id: 'creators_all', label: 'All Creators', path: '/admin/creators/all' },
        { id: 'creators_active', label: 'Active Creators', path: '/admin/creators/active' },
        { id: 'creators_blocked', label: 'Blocked Creators', path: '/admin/creators/blocked' },
      ],
    },
    {
      id: 'viewers',
      label: 'Viewers',
      subtitle: 'Management & Details',
      icon: User,
      path: '/admin/viewers',
      children: [
        { id: 'viewers_all', label: 'All Viewers', path: '/admin/viewers' },
      ],
    },
    {
      id: 'deactivated',
      label: 'Deactivated Accounts',
      subtitle: 'Retention & Recovery',
      icon: AlertOctagon,
      path: '/admin/deactivated-accounts',
    },
    {
      id: 'kyc',
      label: 'KYC Management',
      subtitle: 'Identity & Bank Approvals',
      icon: ShieldCheck,
      path: '/admin/kyc/pending',
      children: [
        { id: 'kyc_pending', label: 'Pending KYC', path: '/admin/kyc/pending' },
        { id: 'kyc_approved', label: 'Approved KYC', path: '/admin/kyc/approved' },
        { id: 'kyc_rejected', label: 'Rejected KYC', path: '/admin/kyc/rejected' },
        { id: 'kyc_not_submitted', label: 'Not Submitted KYC', path: '/admin/kyc/not-submitted' },
      ],
    },
    {
      id: 'livesessions',
      label: 'Live Sessions',
      subtitle: 'Stream QR Overlays',
      icon: Tv,
      path: '/admin/live-sessions/active',
      children: [
        { id: 'livesessions_active', label: 'Active Sessions', path: '/admin/live-sessions/active' },
        { id: 'livesessions_closed', label: 'Closed Sessions', path: '/admin/live-sessions/closed' },
        { id: 'livesessions_suspended', label: 'Suspended Sessions', path: '/admin/live-sessions/suspended' },
      ],
    },

    {
      id: 'payments',
      label: 'Payments',
      subtitle: 'Transactions & Gateways',
      icon: DollarSign,
      path: '/admin/payments/all',
      children: [
        { id: 'payments_all', label: 'All Transactions', path: '/admin/payments/all' },
        { id: 'payments_successful', label: 'Successful', path: '/admin/payments/successful' },
        { id: 'payments_failed', label: 'Failed', path: '/admin/payments/failed' },
        { id: 'payments_pending', label: 'Pending', path: '/admin/payments/pending' },
        { id: 'payments_refunds', label: 'Refunds', path: '/admin/payments/refunds' },
      ],
    },
    {
      id: 'wallets',
      label: 'Earnings',
      subtitle: 'Creator Balances & Settlements',
      icon: Wallet,
      path: '/admin/wallets',
      children: [
        { id: 'wallets_creators', label: 'Creator Earnings', path: '/admin/wallets' },
      ],
    },
    {
      id: 'withdrawals',
      label: 'Withdrawals',
      subtitle: 'Payout Requests & Status',
      icon: ArrowUpRight,
      path: '/admin/withdrawals/pending',
      children: [
        { id: 'withdrawals_pending', label: 'Pending', path: '/admin/withdrawals/pending' },
        { id: 'withdrawals_approved', label: 'Approved', path: '/admin/withdrawals/approved' },
        { id: 'withdrawals_processing', label: 'Processing', path: '/admin/withdrawals/processing' },
        { id: 'withdrawals_completed', label: 'Completed', path: '/admin/withdrawals/completed' },
        { id: 'withdrawals_rejected', label: 'Rejected', path: '/admin/withdrawals/rejected' },
      ],
    },
    {
      id: 'commissions',
      label: 'Commission',
      subtitle: `${platformCommissionPercent}% Revenue Rules`,
      icon: Sparkles,
      path: '/admin/commissions',
      badge: `${platformCommissionPercent}%`,
      badgeColor: 'bg-[#FFD60A] text-white',
      children: [
        { id: 'commissions_settings', label: 'Commission Settings', path: '/admin/commissions' },
      ],
    },
    {
      id: 'reports',
      label: 'Reports',
      subtitle: 'Revenue & Performance',
      icon: BarChart2,
      path: '/admin/reports/revenue',
      children: [
        { id: 'reports_revenue', label: 'Revenue Report', path: '/admin/reports/revenue' },
        { id: 'reports_creator', label: 'Creator Report', path: '/admin/reports/creator' },
        { id: 'reports_payment', label: 'Payment Report', path: '/admin/reports/payment' },
        { id: 'reports_withdrawal', label: 'Withdrawal Report', path: '/admin/reports/withdrawal' },
      ],
    },
    {
      id: 'marketing',
      label: 'Marketing',
      subtitle: 'Landing Page & Testimonials',
      icon: MessageSquare,
      path: '/admin/marketing/testimonials',
      children: [
        { id: 'marketing_testimonials', label: 'Creator Testimonials', path: '/admin/marketing/testimonials' },
      ],
    },
    {
      id: 'legal_policies',
      label: 'Legal Policies',
      subtitle: 'Manage 12 Policies & Versions',
      icon: Scale,
      path: '/admin/legal-policies',
      children: [
        { id: 'legal_policies_all', label: 'All 12 Policies', path: '/admin/legal-policies' },
      ],
    },
    {
      id: 'support_tickets',
      label: 'Support Tickets',
      subtitle: 'Payout & User Tickets',
      icon: Ticket,
      path: '/admin/tickets',
      children: [
        { id: 'tickets_all', label: 'All Tickets', path: '/admin/tickets' },
        { id: 'tickets_payout', label: '🔒 Payout Change Requests', path: '/admin/tickets?type=payout' },
        { id: 'tickets_unread', label: 'Unread / Pending', path: '/admin/tickets?status=unread' },
      ],
    },
    {
      id: 'contact_inquiries',
      label: 'Contact Inquiries',
      subtitle: 'Form Submissions & Messages',
      icon: Inbox,
      path: '/admin/contact-inquiries',
    },
    {
      id: 'notifications',
      label: 'Notifications',
      subtitle: 'System Alerts & Logs',
      icon: Bell,
      path: '/admin/notifications',
      badge: unreadCount > 0 ? (unreadCount > 9 ? '9+' : String(unreadCount)) : '',
      badgeColor: unreadCount > 0 ? 'bg-[#FF3D71] text-white animate-pulse' : 'bg-[#00F5D4] text-white',
    },
  ];

  // Determine active item from current pathname
  const activeItem = menuStructure.find((item) => {
    if (item.path === pathname) return true;
    if (item.children) {
      return item.children.some((c) => c.path === pathname);
    }
    return false;
  }) || menuStructure[0];

  const activeTab = activeItem.id;

  // Track expanded accordion section
  const [expandedSections, setExpandedSections] = useState({ [activeTab]: true });

  useEffect(() => {
    if (activeTab) {
      setExpandedSections({ [activeTab]: true });
    }
  }, [activeTab]);

  const toggleSection = (sectionId) => {
    setExpandedSections(prev => (prev[sectionId] ? {} : { [sectionId]: true }));
  };

  const handleParentClick = (item) => {
    toggleSection(item.id);
    if (item.path) {
      if (setActiveTab) setActiveTab(item.id);
      router.push(item.path);
    }
  };

  const handleChildClick = (parentId, child, e) => {
    e.stopPropagation();
    if (setActiveTab) setActiveTab(parentId);
    if (setActiveSubTab) setActiveSubTab(child.id);
    setExpandedSections({ [parentId]: true });
    router.push(child.path);
  };

  return (
    <aside className={`w-64 shrink-0 border-r p-4 flex flex-col justify-between hidden md:flex sticky top-[61px] h-[calc(100vh-61px)] self-start overflow-y-auto custom-scrollbar transition-colors ${theme === 'light'
      ? 'bg-white border-[#E9ECEF] text-[#212529]'
      : 'bg-[#0A0A0F] border-[#1C1C26] text-[#F5F5F7]'
      }`}>
      <div className="space-y-4">
        {/* Section Header */}
        <div>
          <span className={`text-[11px] font-bold tracking-wider uppercase px-3 ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'
            }`}>
            Admin Navigation
          </span>

          <nav className="mt-2.5 space-y-1">
            {menuStructure.map((item) => {
              const Icon = item.icon;
              const isParentActive = activeTab === item.id || (item.path === pathname) || (item.children && item.children.some(c => c.path === pathname));
              const hasChildren = item.children && item.children.length > 0;
              const isExpanded = expandedSections[item.id];

              return (
                <div key={item.id} className="space-y-1">
                  {/* Parent Menu Item */}
                  <button
                    onClick={() => handleParentClick(item)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition-all ${isParentActive
                      ? theme === 'light'
                        ? 'bg-[#FEF2F2] text-[#EB1000] border border-[#EB1000]/40 font-bold shadow-sm'
                        : 'bg-[#13131A] text-white border border-[#EB1000]/50 shadow-sm shadow-[#EB1000]/10'
                      : theme === 'light'
                        ? 'text-[#495057] hover:bg-[#F8F9FA] hover:text-[#1A1D20] border border-transparent'
                        : 'text-[#8B8B96] hover:bg-[#13131A]/60 hover:text-white border border-transparent'
                      }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`p-1.5 rounded-lg shrink-0 ${isParentActive
                          ? 'bg-[#EB1000] text-white'
                          : theme === 'light' ? 'bg-[#E9ECEF] text-[#495057]' : 'bg-[#1C1C26] text-[#8B8B96]'
                          }`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="flex flex-col truncate">
                        <span className={`text-xs font-semibold truncate ${isParentActive ? (theme === 'light' ? 'text-[#EB1000] font-bold' : 'text-white font-bold') : ''
                          }`}>
                          {item.label}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {item.badge && (
                        <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${item.badgeColor}`}>
                          {item.badge}
                        </span>
                      )}

                      {item.count && (
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${theme === 'light' ? 'bg-[#E9ECEF] text-[#EB1000]' : 'bg-[#1C1C26] text-[#EB1000]'
                          }`}>
                          {item.count}
                        </span>
                      )}

                      {hasChildren && (
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSection(item.id);
                          }}
                          className={`p-1 rounded transition ${theme === 'light' ? 'text-[#6C757D] hover:text-[#1A1D20]' : 'text-[#8B8B96] hover:text-white'}`}
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5 text-[#EB1000]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </div>
                      )}
                    </div>
                  </button>

                  {/* Sub-menu items accordion */}
                  {hasChildren && isExpanded && (
                    <div className={`pl-7 pr-1 py-1 space-y-1 border-l-2 ml-4 transition-all ${theme === 'light' ? 'border-[#E9ECEF]' : 'border-[#1C1C26]'
                      }`}>
                      {item.children.map((child) => {
                        const isChildActive = pathname === child.path;
                        return (
                          <button
                            key={child.id}
                            onClick={(e) => handleChildClick(item.id, child, e)}
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-xs transition-all ${isChildActive
                              ? 'bg-[#EB1000]/15 text-[#EB1000] font-bold border-l-2 border-[#EB1000]'
                              : theme === 'light'
                                ? 'text-[#6C757D] hover:text-[#1A1D20] hover:bg-[#F1F3F5]'
                                : 'text-[#8B8B96] hover:text-white hover:bg-[#13131A]/40'
                              }`}
                          >
                            <span className="truncate">{child.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Quick Platform Metrics Widget */}
        <div className={`p-3.5 rounded-2xl border space-y-3 ${theme === 'light' ? 'bg-[#F8F9FA] border-[#E9ECEF]' : 'bg-[#13131A] border-[#1C1C26]'
          }`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold flex items-center gap-1.5 ${theme === 'light' ? 'text-[#212529]' : 'text-white'}`}>
              <Sparkles className="h-3.5 w-3.5 text-[#EB1000]" />
              Platform Cut
            </span>
            <span className="text-xs font-extrabold text-[#FFD60A]">{platformCommissionPercent}% Net</span>
          </div>
          <p className={`text-[11px] leading-relaxed ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'}`}>
            Creators keep <span className="text-[#00E676] font-bold">{formattedPercentage}</span> of guaranteed paid questions and askMail interactions.
          </p>
          <div className={`w-full h-1.5 rounded-full overflow-hidden ${theme === 'light' ? 'bg-[#E9ECEF]' : 'bg-[#1C1C26]'}`}>
            <div className="bg-[#EB1000] h-full rounded-full" style={{ width: `${payoutPercentage || 94.5}%` }}></div>
          </div>
        </div>
      </div>

      {/* Footer Info & Theme Toggle Button */}
      <div className={`pt-3 mt-3 border-t flex flex-col gap-2 ${theme === 'light' ? 'border-[#E9ECEF]' : 'border-[#1C1C26]'}`}>



        <div className={`flex items-center gap-2 text-[11px] ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'}`}>
          <Lock className="h-3 w-3 text-[#EB1000]" />
          <span>AskMe Platform</span>
        </div>
        <span className={`text-[10px] ${theme === 'light' ? 'text-[#6C757D]/70' : 'text-[#8B8B96]/60'}`}>Lake View City, Pune 411047</span>
      </div>
    </aside>
  );
}
