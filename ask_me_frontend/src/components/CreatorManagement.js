import React, { useState, useEffect } from 'react';
import {
  Users,
  ShieldCheck,
  XCircle,
  Ban,
  Trash2,
  Eye,
  CheckCircle2,
  Clock,
  Search,
  Filter,
  Plus,
  X,
  Mail,
  Phone,
  Wallet,
  Globe
} from 'lucide-react';
import PlatformIcon from './PlatformIcon';
import { API_ENDPOINTS } from '@/config/api';
import { useToast } from '@/context/ToastContext';
import { getAdminToken } from '@/utils/cookies';

export default function CreatorManagement({ activeSubTab }) {
  const { toast } = useToast();
  const [creators, setCreators] = useState([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [selectedCreatorForView, setSelectedCreatorForView] = useState(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeSubTab, searchQuery]);

  useEffect(() => {
    const fetchCreators = async () => {
      try {
        const token = getAdminToken();
        let statusParam = 'All';
        if (activeSubTab === 'creators_active') statusParam = 'Active';
        else if (activeSubTab === 'creators_blocked') statusParam = 'Blocked';
        else if (activeSubTab === 'creators_all') statusParam = 'All';

        const searchUrl = searchQuery.trim() ? `&search=${encodeURIComponent(searchQuery.trim())}` : '';
        const res = await fetch(`${API_ENDPOINTS.ADMIN.CREATORS}?status=${statusParam}&page=${currentPage}&limit=10${searchUrl}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.status === 'success' && (data.data?.creators || data.creators)) {
          const list = data.data?.creators || data.creators || [];
          console.log(list, "list");
          setCreators(list.map((c, idx) => {
            const rawDate = c.regDate || c.createdAt || c.created_at;
            let formattedDate = 'N/A';
            if (rawDate && rawDate !== 'N/A') {
              try {
                formattedDate = new Date(rawDate).toISOString().split('T')[0];
              } catch (e) {
                formattedDate = String(rawDate);
              }
            }
            const bal = c.balance !== undefined ? c.balance : (c.walletBalance !== undefined ? c.walletBalance : (c.wallet_balance !== undefined ? c.wallet_balance : 0));

            return {
              id: c.id || (idx + 100),
              name: c.name || c.fullName || 'Creator Host',
              email: c.email || 'N/A',
              mobile: c.mobile || 'N/A',
              category: c.category || 'Creator',
              kycStatus: c.kycStatus || 'Not Submitted',
              accountStatus: c.accountStatus,
              totalDonations: `₹${(c.totalRevenue || bal || 0).toLocaleString()}`,
              platform: 'youtube',
              createdAt: formattedDate,
              regDate: formattedDate,
              registeredDate: formattedDate,
              walletBalance: `₹${(bal || 0).toLocaleString()}`,
            };
          }));

          const pag = data.pagination || data.data?.pagination;
          if (pag) {
            setTotalPages(pag.totalPages || 1);
            setTotalCount(pag.totalCount || 0);
          } else {
            setTotalCount(data.totalCount || data.results || 0);
          }
        }
      } catch (err) {
        console.warn('API fetch creators warning:', err.message);
      }
    };
    fetchCreators();
  }, [activeSubTab, currentPage, searchQuery]);

  const handleAction = async (id, action) => {
    const token = getAdminToken();
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const targetCreator = creators.find(c => c.id === id);

    try {
      if (action === 'approve') {
        await fetch(`${API_ENDPOINTS.ADMIN.CREATORS}/${id}/approve-acount`, { method: 'PUT', headers });
        toast.success(`Account is activated! (${targetCreator?.name || id})`, 'Creator Approved');
      } else if (action === 'reject') {
        await fetch(`${API_ENDPOINTS.ADMIN.CREATORS}/${id}/reject-kyc`, { method: 'PUT', headers, body: JSON.stringify({ reason: 'Invalid documents' }) });
        toast.error(`Creator KYC rejected for ${targetCreator?.name || id}.`, 'Creator Rejected');
      } else if (action === 'block') {
        const isCurrentlyBlocked = targetCreator?.accountStatus === 'Blocked';
        let blockPayload = {};
        if (!isCurrentlyBlocked) {
          const reasonInput = window.prompt(
            `Suspend Creator: ${targetCreator?.name || id}\nEnter suspension reason (or click OK for default):`,
            'Account activity violation - Terms of Service and Community Rules'
          );
          if (reasonInput === null) return; // User cancelled
          if (reasonInput.trim()) {
            blockPayload.reason = reasonInput.trim();
          }
        }
        await fetch(`${API_ENDPOINTS.ADMIN.CREATORS}/${id}/block`, {
          method: 'PUT',
          headers,
          body: JSON.stringify(blockPayload),
        });
        toast.warning(`Account status updated for ${targetCreator?.name || id}`, 'Status Updated');
      }
    } catch (e) {
      toast.error('Failed to update creator action in backend database.', 'Database Sync Error');
    }

    setCreators(prev => prev.map(c => {
      if (c.id === id) {
        if (action === 'approve') return { ...c, accountStatus: 'Active' };
        if (action === 'reject') return { ...c, kycStatus: 'Rejected' };
        if (action === 'block') return { ...c, accountStatus: c.accountStatus === 'Blocked' ? 'Active' : 'Blocked' };
      }
      return c;
    }));
  };

  const handleDelete = async (id) => {
    const token = getAdminToken();
    const targetCreator = creators.find(c => c.id === id);
    try {
      await fetch(`${API_ENDPOINTS.ADMIN.CREATORS}/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.error(`Creator account (${targetCreator?.name || id}) deleted from database.`, 'Creator Deleted');
    } catch (e) {
      toast.error('Failed to delete creator from database.', 'Delete Error');
    }
    setCreators(prev => prev.filter(c => c.id !== id));
  };

  const filteredCreators = creators.filter(c => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (c.name && c.name.toLowerCase().includes(q)) ||
      (c.email && c.email.toLowerCase().includes(q))
    );
  });

  return (
    <div className="rounded-2xl bg-[#13131A] border border-[#1C1C26] p-5 shadow-xl space-y-5 animate-fade-in">
      {/* Header & Stats */}
      <div className="border-b border-[#1C1C26] pb-4">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Users className="h-5 w-5 text-[#00F5D4]" />
            Creator Management
          </h2>
          <p className="text-xs text-[#8B8B96] mt-0.5">
            Manage registered creators: View Profile, Approve, Reject, Block, and Delete creator accounts.
          </p>
        </div>
      </div>

      {/* Search Input */}
      <div className="relative">
        <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-[#EB1000]" />
        <input
          type="text"
          placeholder="Search creator name, email or handle..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-10 pr-4 py-2 bg-[#0A0A0F] border border-[#1C1C26] rounded-xl text-xs text-white placeholder-[#8B8B96] focus:outline-none focus:border-[#EB1000]"
        />
      </div>

      {/* Creators Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#1C1C26] text-[#8B8B96] font-bold">
              <th className="pb-3 px-2">CREATOR NAME</th>
              <th className="pb-3 px-2">EMAIL</th>
              <th className="pb-3 px-2">MOBILE</th>
              <th className="pb-3 px-2">REGISTRATION DATE</th>
              <th className="pb-3 px-2">KYC STATUS</th>
              <th className="pb-3 px-2">WALLET BALANCE</th>
              <th className="pb-3 px-2">ACCOUNT</th>
              <th className="pb-3 px-2 text-right">ACTIONS</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1C1C26]">
            {filteredCreators.map((c) => (
              <tr key={c.id} className="hover:bg-[#0A0A0F]/60 transition">
                <td className="py-3.5 px-2">
                  <div className="flex items-center gap-2.5">
                    {/* <PlatformIcon platform={c.platform} className="h-5 w-5 shrink-0" /> */}
                    <div>
                      <span className="font-bold text-white block">{c.name}</span>
                      <span className="text-[10px] text-[#8B8B96]">{c.followers} Followers • {c.country}</span>
                    </div>
                  </div>
                </td>
                <td className="py-3.5 px-2 text-[#8B8B96]">
                  <div>{c.email}</div>
                </td>
                <td className="py-3.5 px-2 text-[#8B8B96]">
                  <div className="text-[10px]">{c.mobile}</div>

                </td>
                <td className="py-3.5 px-2 text-[#8B8B96]">
                  {c.createdAt}
                </td>
                <td className="py-3.5 px-2">
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${c.kycStatus === 'Approved' ? 'bg-[#00E676]/10 text-[#00E676] border border-[#00E676]/30' :
                    (c.kycStatus === 'Pending' || c.kycStatus === 'Manual Review') ? 'bg-[#FFD60A]/10 text-[#FFD60A] border border-[#FFD60A]/30' :
                      c.kycStatus === 'Not Submitted' ? 'bg-[#8B8B96]/10 text-[#8B8B96] border border-[#8B8B96]/30' :
                        'bg-[#FF3D71]/10 text-[#FF3D71] border border-[#FF3D71]/30'
                    }`}>
                    {c.kycStatus}
                  </span>
                </td>
                <td className="py-3.5 px-2 font-bold text-white">{c.walletBalance}</td>
                <td className="py-3.5 px-2">
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${c.accountStatus === 'Active' ? 'bg-[#00E676]/10 text-[#00E676] border border-[#00E676]/30' :
                    c.accountStatus === 'Pending' ? 'bg-[#FFD60A]/10 text-[#FFD60A] border border-[#FFD60A]/30' :
                      'bg-[#FF3D71]/10 text-[#FF3D71] border border-[#FF3D71]/30'
                    }`}>
                    {c.accountStatus}
                  </span>
                </td>
                <td className="py-3.5 px-2 text-right">
                  <div className="flex items-center justify-end gap-1">
                    {/* 1. View Profile Icon */}
                    <button
                      onClick={() => setSelectedCreatorForView(c)}
                      title="View Profile Details"
                      className="p-1.5 rounded-lg bg-[#1C1C26] text-[#8B8B96] hover:text-[#00F5D4] hover:bg-[#00F5D4]/10 transition cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>

                    {/* 2. Approve Creator  */}
                    <button
                      onClick={() => handleAction(c.id, 'approve')}
                      title="Approve Creator"
                      className={`p-1.5 rounded-lg transition cursor-pointer ${c.accountStatus === 'Active'
                        ? 'bg-[#00E676]/10 text-[#00E676] border border-[#00E676]/30'
                        : 'bg-[#1C1C26] text-[#8B8B96] hover:text-[#00E676] hover:bg-[#00E676]/10'
                        }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    </button>

                    {/* 3. Block / Unblock Icon */}
                    <button
                      onClick={() => handleAction(c.id, 'block')}
                      title={c.accountStatus === 'Blocked' ? 'Unblock Creator' : 'Block Creator'}
                      className={`p-1.5 rounded-lg transition cursor-pointer ${c.accountStatus === 'Blocked'
                        ? 'bg-[#FFD60A]/10 text-[#FFD60A]'
                        : 'bg-[#1C1C26] text-[#8B8B96] hover:text-[#FFD60A] hover:bg-[#FFD60A]/10'
                        }`}
                    >
                      <Ban className="h-3.5 w-3.5" />
                    </button>

                    {/* 4. Delete Icon */}
                    <button
                      onClick={() => handleDelete(c.id)}
                      title="Delete Creator"
                      className="p-1.5 rounded-lg bg-[#1C1C26] text-[#8B8B96] hover:text-[#FF3D71] hover:bg-[#FF3D71]/10 transition cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* PAGINATION CONTROLS BAR */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-[#1C1C26] text-xs">
        <span className="text-[#8B8B96]">
          Showing <strong className="text-white">{creators.length}</strong> of <strong className="text-[#00F5D4]">{totalCount}</strong> Creators (Page {currentPage} of {totalPages})
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
            className="px-3.5 py-1.5 rounded-xl bg-[#1C1C26] text-white border border-[#2A2A3A] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#252533] transition"
          >
            ← Previous
          </button>
          <span className="px-3 py-1.5 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] font-bold text-[#00F5D4]">
            {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
            className="px-3.5 py-1.5 rounded-xl bg-[#1C1C26] text-white border border-[#2A2A3A] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#252533] transition"
          >
            Next →
          </button>
        </div>
      </div>

      {/* View Creator Details Modal */}
      {selectedCreatorForView && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 overflow-y-auto p-4 sm:p-6 flex justify-center items-start sm:items-center min-h-full py-8 my-auto">
          <div className="bg-[#13131A] border border-[#1C1C26] rounded-2xl w-full max-w-md p-6 space-y-4 max-h-[85vh] overflow-y-auto my-auto animate-scale-up">
            <div className="flex items-center justify-between border-b border-[#1C1C26] pb-3">
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <Users className="h-4 w-4 text-[#00F5D4]" />
                Creator Profile Details
              </h3>
              <button
                onClick={() => setSelectedCreatorForView(null)}
                className="text-[#8B8B96] hover:text-white p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] flex items-center gap-3">
                <div>
                  <h4 className="font-bold text-white text-sm">{selectedCreatorForView.name}</h4>
                  <span className="text-[#8B8B96]">{selectedCreatorForView.followers} Followers • Registered {selectedCreatorForView.registeredDate}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-[#0A0A0F] border border-[#1C1C26]">
                  <span className="text-[10px] text-[#8B8B96] block">Email</span>
                  <span className="font-semibold text-white">{selectedCreatorForView.email}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#0A0A0F] border border-[#1C1C26]">
                  <span className="text-[10px] text-[#8B8B96] block">Mobile</span>
                  <span className="font-semibold text-white">{selectedCreatorForView.mobile}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-[#0A0A0F] border border-[#1C1C26]">
                  <span className="text-[10px] text-[#8B8B96] block">KYC Status</span>
                  <span className={`font-bold ${selectedCreatorForView.kycStatus === 'Approved' ? 'text-[#00E676]' :
                    (selectedCreatorForView.kycStatus === 'Pending' || selectedCreatorForView.kycStatus === 'Manual Review') ? 'text-[#FFD60A]' :
                      selectedCreatorForView.kycStatus === 'Not Submitted' ? 'text-[#8B8B96]' :
                        'text-[#FF3D71]'
                    }`}>{selectedCreatorForView.kycStatus}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#0A0A0F] border border-[#1C1C26]">
                  <span className="text-[10px] text-[#8B8B96] block">Wallet Balance</span>
                  <span className="font-bold text-[#00F5D4]">{selectedCreatorForView.walletBalance}</span>
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setSelectedCreatorForView(null)}
                className="px-4 py-2 rounded-xl bg-brand-gradient text-white font-bold text-xs"
              >
                Close Details
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
