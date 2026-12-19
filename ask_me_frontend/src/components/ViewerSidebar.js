'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Home,
  Grid,
  Search,
  Users,
  Heart,
  Bell,
  LogOut,
  Radio,
  Sun,
  Moon,
  Sparkles,
  User,
  Tv,
  ChevronRight,
  Menu,
  X,
  MessageSquare,
  History
} from 'lucide-react';
import { API_ENDPOINTS, getMediaUrl } from '@/config/api';
import { getViewerToken, getViewerUser, setViewerSession, clearViewerSession, removeCookie } from '@/utils/cookies';
import Logo from '@/components/Logo';
import { getSocket } from '@/config/socket';
import { useToast } from '@/context/ToastContext';
import { requestViewerFcmToken } from '@/config/firebase';

function ViewerSidebarContent({ theme: propTheme, onToggleTheme, activeTab: currentTab, onSelectTab, isMobileDrawer = false, onNavigate }) {
  const { toast } = useToast();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [theme, setTheme] = useState(propTheme || 'dark');
  const [liveCount, setLiveCount] = useState(0);
  const [myQuestionsCount, setMyQuestionsCount] = useState(0);
  const [viewerUser, setViewerUser] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      const user = getViewerUser();
      if (user) {
        setViewerUser(user);
      }
    } catch (e) { }

    // Fetch latest profile from backend to ensure all fields are synchronized
    const token = getViewerToken();
    if (token) {
      fetch(API_ENDPOINTS.VIEWERS.PROFILE, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(res => res.json())
        .then(data => {
          if (data.status === 'success' && data.data?.user) {
            setViewerUser(data.data.user);
            setViewerSession(token, data.data.user);
          }
        })
        .catch(() => { });
    }

    const handleProfileUpdate = (e) => {
      if (e && e.detail) {
        setViewerUser(e.detail);
      } else {
        const fresh = getViewerUser();
        if (fresh) setViewerUser(fresh);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('viewer-profile-updated', handleProfileUpdate);
      window.addEventListener('storage', handleProfileUpdate);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('viewer-profile-updated', handleProfileUpdate);
        window.removeEventListener('storage', handleProfileUpdate);
      }
    };
  }, []);

  const handleLogout = () => {
    // Clear viewer session only
    clearViewerSession();

    // Remove viewer cookies only
    removeCookie("askme_viewer_token");
    removeCookie("askme_viewer_user");

    if (typeof window !== "undefined") {
      // Remove viewer localStorage only
      localStorage.removeItem("askme_viewer_token");
      localStorage.removeItem("askme_viewer_user");
    }

    window.location.href = "/";
  };

  // Sync theme
  useEffect(() => {
    if (propTheme) {
      setTheme(propTheme);
    } else {
      const saved = typeof window !== 'undefined' ? (localStorage.getItem('askme_viewer_theme') || 'dark') : 'dark';
      setTheme(saved);
    }
  }, [propTheme]);

  // Fetch live count & my questions count
  useEffect(() => {
    fetch(`${API_ENDPOINTS.VIEWERS.PUBLIC_LIVE_FEED}`)
      .then(res => res.json())
      .then(data => {
        if (data.status === 'success' && data.data) {
          setLiveCount(data.data.activeLiveCount || 0);
        }
      })
      .catch(() => { });

    const u = getViewerUser();
    const token = getViewerToken();
    if (u) {
      fetch(`${API_ENDPOINTS.VIEWERS.MY_QUESTIONS}?userId=${u.id || ''}&email=${encodeURIComponent(u.email || '')}`)
        .then(res => res.json())
        .then(data => {
          if (data.status === 'success' && typeof data.data?.totalQuestions === 'number') {
            setMyQuestionsCount(data.data.totalQuestions);
          }
        })
        .catch(() => { });

      if (u.id) {
        requestViewerFcmToken(token, u.id).catch(() => { });

        const socket = getSocket();
        if (socket) {
          socket.emit('join_user', { userId: u.id });

          const handleLiveAlert = (data) => {
            if (!data) return;
            const creatorTitle = data.creatorName ? `🔴 ${data.creatorName} is NOW LIVE!` : (data.title || '🔴 Creator is NOW LIVE!');
            const streamMsg = data.message || (data.sessionTitle ? `"${data.sessionTitle}" has started! Click to watch.` : 'Live broadcast has started! Click to watch.');
            toast.info(streamMsg, creatorTitle);

            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
              try {
                const notif = new Notification(creatorTitle, {
                  body: streamMsg,
                  icon: '/favicon.ico',
                });
                notif.onclick = () => {
                  window.focus();
                  if (data.sessionCode) {
                    router.push(`/pay/${data.sessionCode}`);
                  }
                };
              } catch (e) { }
            }
          };

          socket.on('notification', handleLiveAlert);
          socket.on('creator_live', handleLiveAlert);
          socket.on('creator_went_live', handleLiveAlert);

          return () => {
            socket.emit('leave_user', { userId: u.id });
            socket.off('notification', handleLiveAlert);
            socket.off('creator_live', handleLiveAlert);
            socket.off('creator_went_live', handleLiveAlert);
          };
        }
      }
    }
  }, []);

  const toggleThemeHandler = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    if (typeof window !== 'undefined') {
      localStorage.setItem('askme_viewer_theme', nextTheme);
      window.dispatchEvent(new Event('viewer-theme-changed'));
    }
    if (onToggleTheme) onToggleTheme(nextTheme);
  };

  const navItems = [
    {
      id: 'home',
      label: 'Home / Live Feed',
      icon: Home,
      badge: null,
    },
    {
      id: 'live-sessions',
      label: 'Live Sessions',
      icon: Tv,
      badge: liveCount > 0 ? `${liveCount} LIVE` : null,
      badgeColor: 'bg-[#EB1000] text-white animate-pulse shadow-sm',
      iconColor: 'text-[#EB1000]',
      href: '/viewers/live-sessions',
    },
    {
      id: 'my-questions',
      label: 'My Questions',
      icon: MessageSquare,
      badge: myQuestionsCount > 0 ? `(${myQuestionsCount})` : '(0)',
      badgeColor: 'bg-[#FF5500]/15 text-[#FF5500] border border-[#FF5500]/30 font-black',
      iconColor: 'text-[#FF5500]',
      href: '/viewers/my-questions',
    },
    {
      id: 'following',
      label: 'Following',
      icon: Heart,
      badge: null,
      iconColor: 'text-[#EB1000]',
      href: '/viewers/following',
    },
    {
      id: 'memberships',
      label: 'My Memberships',
      icon: Sparkles,
      badge: 'VIP',
      badgeColor: 'bg-amber-400/15 text-amber-400 border border-amber-400/30 font-black',
      iconColor: 'text-amber-400',
      href: '/viewers/memberships',
    },
    {
      id: 'past-streams',
      label: 'Past Streams',
      icon: History,
      badge: null,
      iconColor: 'text-[#EB1000]',
      href: '/viewers/past-streams',
    },
    {
      id: 'profile',
      label: 'My Profile',
      icon: User,
      badge: null,
      iconColor: 'text-[#EB1000]',
      href: '/viewers/profile',
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: '',
      badgeColor: 'badge-light',
      href: '/viewers/notifications',
    },
  ];

  const activeTab = currentTab || (
    pathname.includes('/viewers/profile') ? 'profile' :
      pathname.includes('/viewers/past-streams') ? 'past-streams' :
        pathname.includes('/viewers/my-questions') ? 'my-questions' :
          pathname.includes('/viewers/live-sessions') ? 'live-sessions' :
            pathname.includes('/viewers/following') ? 'following' :
              pathname.includes('/viewers/memberships') ? 'memberships' :
                pathname.includes('/viewers/notifications') ? 'notifications' :
                  (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null) || 'home'
  );

  const handleNavClick = (item) => {
    if (onNavigate) onNavigate();
    setMobileOpen(false);

    if (item.id === 'profile') {
      router.push('/viewers/profile');
      return;
    }
    if (item.id === 'past-streams') {
      router.push('/viewers/past-streams');
      return;
    }
    if (item.id === 'my-questions') {
      router.push('/viewers/my-questions');
      return;
    }
    if (item.id === 'live-sessions') {
      router.push('/viewers/live-sessions');
      return;
    }

    if (item.id === 'following') {
      router.push('/viewers/following');
      return;
    }

    if (item.id === 'memberships') {
      router.push('/viewers/memberships');
      return;
    }

    if (item.id === 'notifications') {
      router.push('/viewers/notifications');
      return;
    }

    if (onSelectTab && pathname === '/viewers/dashboard') {
      onSelectTab(item.id);
      if (typeof window !== 'undefined') {
        window.history.pushState(null, '', `/viewers/dashboard?tab=${item.id}`);
      }
    } else {
      router.push(`/viewers/dashboard?tab=${item.id}`);
    }
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col justify-between h-full p-4 overflow-y-auto selection:bg-[#EB1000] selection:text-white">
      <div className="space-y-4">
        {/* BRANDING HEADER (Only when not in layout mobile drawer) */}
        {!isMobileDrawer && (
          <div className="flex items-center justify-between px-2 pt-2">
            <Link href="/" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5 group">
              <Logo size="md" />
              <div>
                <span className={`font-heading font-black text-lg block leading-none ${theme === 'light' ? 'text-[#0F172A]' : 'text-white'}`}>
                  Ask-Me <span className="texAsk-Met-[#EB1000]">.Live</span>
                </span>
                <span className={`text-[10px] font-bold uppercase tracking-wider block mt-1 ${theme === 'light' ? 'text-[#6C757D]' : 'text-[#8B8B96]'}`}>
                Viewer
              </span>
              </div>
              
            </Link>
            <button
              onClick={() => setMobileOpen(false)}
              className="md:hidden p-2 rounded-xl text-[#8B8B96] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* VIEWER USER PROFILE SUMMARY PILL (CLICKABLE TO MY PROFILE) */}
        {viewerUser && (
          <button
            type="button"
            onClick={() => {
              if (onNavigate) onNavigate();
              setMobileOpen(false);
              router.push('/viewers/profile');
            }}
            title="Click to view and edit My Profile"
            className={`w-full text-left p-3 rounded-2xl border flex items-center gap-3 transition-all duration-150 cursor-pointer group ${pathname === '/viewers/profile'
                ? theme === 'light'
                  ? 'bg-[#FEF2F2] border-[#EB1000] ring-1 ring-[#EB1000]/20 shadow-sm'
                  : 'bg-[#EB1000]/10 border-[#EB1000] ring-1 ring-[#EB1000]/30 shadow-sm'
                : theme === 'light'
                  ? 'bg-[#F8FAFC] border-[#E2E8F0] hover:bg-[#F1F5F9] hover:border-[#CBD5E1]'
                  : 'bg-[#0D0D14] border-[#1F1F30] hover:bg-[#141420] hover:border-[#2D2D45]'
              }`}
          >
            <div className={`h-9 w-9 rounded-xl border overflow-hidden shrink-0 flex items-center justify-center font-bold text-sm transition-transform duration-150 group-hover:scale-105 ${theme === 'light' ? 'bg-[#FEF2F2] border-[#EB1000]/20 text-[#EB1000]' : 'bg-[#1C1C28] border-[#EB1000]/30 text-[#EB1000]'
              }`}>
              {viewerUser.avatar || viewerUser.profileImage ? (
                <img
                  src={getMediaUrl(viewerUser.avatar || viewerUser.profileImage)}
                  alt={viewerUser.fullName || viewerUser.name || 'Viewer'}
                  className="h-full w-full object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              ) : (
                (viewerUser.fullName || viewerUser.name || viewerUser.email || 'Viewer').charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <h4 className={`font-bold text-xs truncate group-hover:text-[#EB1000] transition-colors ${theme === 'light' ? 'text-[#0F172A]' : 'text-white'}`}>
                  {viewerUser.fullName || viewerUser.name || 'Viewer'}
                </h4>
                <ChevronRight className="h-3.5 w-3.5 text-[#8B8B96] group-hover:translate-x-0.5 group-hover:text-[#EB1000] transition-all shrink-0" />
              </div>
              <p className={`text-[10px] truncate ${theme === 'light' ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>
                {viewerUser.username ? `@${viewerUser.username.replace(/^@+/, '')}` : (viewerUser.email || 'View My Profile')}
              </p>
            </div>
          </button>
        )}

        {/* BROADCAST LIVE STATUS CARD */}
        <div className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition-colors ${liveCount > 0
            ? theme === 'light' ? 'bg-[#FEF2F2] border-[#EB1000]/30' : 'bg-[#EB1000]/10 border-[#EB1000]/30'
            : theme === 'light' ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#0D0D14] border-[#1F1F30]'
          }`}>
          <div className="flex items-center gap-2.5">
            <div className={`p-2 rounded-xl shrink-0 ${liveCount > 0 ? 'bg-[#EB1000] text-white animate-bounce' : 'bg-[#1C1C28] text-[#94A3B8]'}`}>
              <Radio className="h-4 w-4" />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider block text-[#8B8B96]">
                STREAM FEED
              </span>
              <span className={`text-xs font-extrabold block ${liveCount > 0 ? 'text-[#EB1000]' : theme === 'light' ? 'text-[#0F172A]' : 'text-white'}`}>
                {liveCount > 0 ? `${liveCount} Streamers Live` : 'Offline Feed'}
              </span>
            </div>
          </div>
        </div>

        {/* NAVIGATION LIST */}
        <div className="space-y-1">
          <p className="px-3 text-[10px] font-extrabold uppercase tracking-widest text-[#8B8B96]">
            Viewer Navigation
          </p>
          <nav className="space-y-1 pt-1">
            {navItems.map(item => {
              const IconComp = item.icon;
              const isActive = activeTab === item.id;

              return (
                <button
                  key={item.id}
                  onClick={() => {
                    handleNavClick(item);
                    setMobileOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-xs font-bold transition-all duration-150 cursor-pointer ${isActive
                    ? 'bg-[#EB1000] text-white shadow-md shadow-[#EB1000]/20 font-black'
                    : theme === 'light'
                      ? 'text-[#334155] hover:bg-[#FEF2F2] hover:text-[#EB1000]'
                      : 'text-[#94A3B8] hover:bg-[#1A1A26] hover:text-white'
                    }`}
                >
                  <div className="flex items-center gap-3">
                    <IconComp className={`h-4 w-4 ${isActive ? 'text-white' : item.iconColor || (theme === 'light' ? 'text-[#64748B]' : 'text-[#94A3B8]')}`} />
                    <span>{item.label}</span>
                  </div>

                  {item.badge && (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${item.badgeColor || (theme === 'light' ? 'bg-[#E2E8F0] text-[#0F172A]' : 'bg-[#1F1F30] text-white')}`}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* FOOTER CONTROLS & THEME TOGGLE & SIGN OUT */}
      <div className={`space-y-3 pt-4 border-t ${theme === 'light' ? 'border-[#E2E8F0]' : 'border-[#1F1F30]'}`}>
        {/* Theme Switcher Button */}
        <button
          onClick={toggleThemeHandler}
          className={`w-full py-2 px-3 rounded-2xl border text-xs font-bold transition flex items-center justify-between ${theme === 'light'
            ? 'bg-[#F1F5F9] border-[#E2E8F0] text-[#0F172A]'
            : 'bg-[#14141F] border-[#1F1F30] text-[#94A3B8] hover:text-white'
            }`}
        >
          <span className="flex items-center gap-2">
            {theme === 'dark' ? <Sun className="h-4 w-4 text-[#FFD60A]" /> : <Moon className="h-4 w-4 text-[#7B2CBF]" />}
            <span>{theme === 'dark' ? 'Light Theme' : 'Dark Theme'}</span>
          </span>
          <span className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md ${theme === 'light' ? 'bg-white text-[#0F172A]' : 'bg-[#0A0A0F] text-white'}`}>
            {theme.toUpperCase()}
          </span>
        </button>

        {/* Sign Out Button */}
        <button
          onClick={handleLogout}
          className={`w-full py-2 px-3 rounded-2xl border text-xs font-bold transition flex items-center justify-between ${theme === 'light'
            ? 'bg-[#FEF2F2] border-[#FCA5A5]/40 text-[#DC2626] hover:bg-[#FEE2E2]'
            : 'bg-[#EB1000]/10 border-[#EB1000]/25 text-[#EB1000] hover:bg-[#EB1000]/20'
            }`}
        >
          <span className="flex items-center gap-2">
            <LogOut className="h-4 w-4" /> Sign Out
          </span>
        </button>
      </div>
    </div>
  );

  if (isMobileDrawer) {
    return (
      <div className="h-full w-full overflow-y-auto">
        {renderSidebarContent()}
      </div>
    );
  }

  return (
    <>
      {/* Mobile Sticky Header (< md) */}
      <div className={`md:hidden sticky top-0 z-40 w-full px-4 py-3 border-b flex items-center justify-between ${theme === 'light' ? 'bg-white/95 border-[#E2E8F0] text-[#0F172A]' : 'bg-[#0A0A0F]/95 border-[#1F1F30] text-white'
        } backdrop-blur-md`}>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className={`p-2 rounded-xl border ${theme === 'light' ? 'bg-[#F1F5F9] border-[#E2E8F0] text-[#0F172A]' : 'bg-[#14141F] border-[#1F1F30] text-white'
              }`}
          >
            <Menu className="h-5 w-5" />
          </button>

          <Link href="/" className="flex items-center gap-2">
            <Logo size="sm" />
            <span className="font-heading font-black text-sm">
              AskMe <span className="text-[#EB1000]">VIEWER</span>
            </span>
          </Link>
        </div>

        <button
          onClick={toggleThemeHandler}
          className={`p-2 rounded-xl border ${theme === 'light' ? 'bg-[#F1F5F9] border-[#E2E8F0]' : 'bg-[#14141F] border-[#1F1F30]'
            }`}
        >
          {theme === 'dark' ? <Sun className="h-4 w-4 text-[#FFD60A]" /> : <Moon className="h-4 w-4 text-[#7B2CBF]" />}
        </button>
      </div>

      {/* Mobile Slide-Out Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs animate-fadeIn"
            onClick={() => setMobileOpen(false)}
          />
          <div className={`relative w-72 max-w-[80vw] h-full flex flex-col z-10 shadow-2xl transition-colors duration-200 ${theme === 'light' ? 'bg-white text-[#0F172A]' : 'bg-[#0D0D14] text-white'
            }`}>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Desktop Sticky Sidebar (>= md) */}
      <aside
        className={`hidden md:flex w-64 shrink-0 h-full flex-col justify-between selection:bg-[#EB1000] selection:text-white transition-colors duration-200 ${theme === 'light' ? 'bg-white text-[#0F172A]' : 'bg-[#0D0D14] text-[#F5F5F7]'
          }`}
      >
        {renderSidebarContent()}
      </aside>
    </>
  );
}

export default function ViewerSidebar(props) {
  return (
    <Suspense fallback={<div className="w-64 shrink-0 h-full bg-[#0D0D14] border-r border-[#1F1F30]"></div>}>
      <ViewerSidebarContent {...props} />
    </Suspense>
  );
}
