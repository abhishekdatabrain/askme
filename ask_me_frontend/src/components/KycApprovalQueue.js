import React, { useState, useEffect } from 'react';
import PlatformIcon from './PlatformIcon';
import { ShieldCheck, ShieldAlert, Check, X, Eye, FileText, CheckCircle2, AlertCircle, Building2, AlertTriangle } from 'lucide-react';
import { API_ENDPOINTS } from '@/config/api';
import { useToast } from '@/context/ToastContext';
import { getAdminToken } from '@/utils/cookies';

export default function KycApprovalQueue({ activeSubTab }) {
  const { toast } = useToast();
  const [kycRequests, setKycRequests] = useState([
  ]);
  const [selectedFilter, setSelectedFilter] = useState('pending');
  const [selectedDocModal, setSelectedDocModal] = useState(null);
  const [approvingItem, setApprovingItem] = useState(null);
  const [isApproving, setIsApproving] = useState(false);
  const [rejectingItem, setRejectingItem] = useState(null);
  const [rejectionReasonText, setRejectionReasonText] = useState('');

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeSubTab]);

  useEffect(() => {
    const fetchKycList = async () => {
      try {
        const token = getAdminToken();
        let statusParam = 'pending';
        if (activeSubTab === 'kyc_approved') statusParam = 'approved';
        else if (activeSubTab === 'kyc_rejected') statusParam = 'rejected';
        else if (activeSubTab === 'kyc_not_submitted') statusParam = 'not_submitted';
        else if (activeSubTab === 'kyc_pending') statusParam = 'pending';
        else if (activeSubTab === 'kyc_all' || activeSubTab === 'kyc') statusParam = 'all';

        const res = await fetch(`${API_ENDPOINTS.ADMIN.KYC}?status=${statusParam}&page=${currentPage}&limit=10`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.status === 'success' && data.data?.kycApplications) {
          const formattedApplications = data.data.kycApplications.map((app, index) => {
            const rawStatus = String(app.status || app.kycStatus || 'pending').toLowerCase();
            let status = 'pending';
            if (rawStatus === 'approved' || rawStatus === 'verified') status = 'verified';
            else if (rawStatus === 'rejected' || rawStatus === 'action_required') status = 'action_required';
            else if (rawStatus === 'not_submitted' || rawStatus === 'not-submitted') status = 'not_submitted';

            const id = app.id || app.creatorId || app.kycId || `kyc-${index}`;
            const creatorId = app.creatorId || app.id || id;

            return {
              ...app,
              id,
              creatorId,
              creatorName: app.creatorName || app.name || app.accountHolderName || 'Creator',
              handle: app.handle || (app.username ? `@${app.username}` : '') || app.email || '',
              platform: app.platform || 'Youtube',
              docType: app.docType || app.documentType || (app.pan ? 'PAN Card' : 'Government ID'),
              idNumber: app.idNumber || app.documentNumber || app.pan || 'N/A',
              bankDetails: app.bankDetails || (app.bankName ? `${app.bankName} ${app.accountNumber ? `(${app.accountNumber})` : ''}`.trim() : 'N/A'),
              upiId: app.upiId || 'N/A',
              status,
              rejectionReason: app.rejectionReason || null,
            };
          });
          setKycRequests(formattedApplications);

          const pag = data.pagination || data.data?.pagination;
          if (pag) {
            setTotalPages(pag.totalPages || 1);
            setTotalCount(pag.totalCount || 0);
          } else {
            setTotalCount(data.totalCount || data.results || 0);
          }
        }
      } catch (err) {
        console.warn('API fetch KYC warning:', err.message);
      }
    };
    fetchKycList();
  }, [activeSubTab, currentPage]);

  const handleUpdateStatus = async (id, newStatus, reason = '') => {
    try {
      console.log(newStatus, "newStatus");
      if (!id) {
        toast.error('KYC ID is missing.', 'Invalid Request');
        return;
      }

      const token = getAdminToken();

      // If id is KYC-123, get 123
      // If id is already 123, keep 123
      const numericId = String(id).replace(/^KYC-/, '');

      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      const targetItem = kycRequests.find(
        item => String(item.id) === String(id) || String(item.creatorId) === String(id)
      );

      let response;

      if (newStatus === 'verified') {
        response = await fetch(
          `${API_ENDPOINTS.ADMIN.KYC}/${numericId}/approve`,
          {
            method: 'PUT',
            headers,
          }
        );
      } else if (newStatus === 'action_required') {
        response = await fetch(
          `${API_ENDPOINTS.ADMIN.KYC}/${numericId}/reject`,
          {
            method: 'PUT',
            headers,
            body: JSON.stringify({
              reason,
            }),
          }
        );
      } else {
        return;
      }

      // fetch() does NOT throw for 400/404/500
      // So we need to check response.ok
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));

        throw new Error(
          errorData.message || `Request failed with status ${response.status}`
        );
      }

      // Update UI only after backend successfully updates
      if (
        (activeSubTab === 'kyc_not_submitted' || activeSubTab === 'kyc_pending' || activeSubTab === 'kyc_rejected') &&
        (newStatus === 'verified' || newStatus === 'action_required')
      ) {
        setKycRequests(prev =>
          prev.filter(item => String(item.id) !== String(id) && String(item.creatorId) !== String(id))
        );
        setTotalCount(prev => Math.max(0, Number(prev || 0) - 1));
      } else {
        setKycRequests(prev =>
          prev.map(item =>
            String(item.id) === String(id) || String(item.creatorId) === String(id)
              ? {
                ...item,
                status: newStatus,
                rejectionReason:
                  reason || item.rejectionReason,
              }
              : item
          )
        );
      }

      if (newStatus === 'verified') {
        toast.success(
          `KYC Approved for ${targetItem?.creatorName || 'Creator'} & updated in database!`,
          'KYC Approved'
        );
      } else if (newStatus === 'action_required') {
        toast.error(
          `KYC Rejected for ${targetItem?.creatorName || 'Creator'}. Rejection reason saved in database.`,
          'KYC Rejected'
        );
      }
      return true;
    } catch (error) {
      console.error('KYC status update error:', error);

      toast.error(
        error.message || 'Failed to update KYC status in backend database.',
        'Database Sync Error'
      );
      return false;
    }
  };

  const confirmApproval = async () => {
    if (!approvingItem || isApproving) return;
    setIsApproving(true);
    try {
      const ok = await handleUpdateStatus(approvingItem.creatorId || approvingItem.id, 'verified');
      if (ok) {
        setApprovingItem(null);
      }
    } finally {
      setIsApproving(false);
    }
  };

  const confirmRejection = (e) => {
    e.preventDefault();
    if (rejectingItem) {
      handleUpdateStatus(rejectingItem.creatorId || rejectingItem.id, 'action_required', rejectionReasonText || 'Document verification failed.');
      setRejectingItem(null);
      setRejectionReasonText('');
    }
  };

  const filteredRequests = kycRequests;

  return (
    <div className="rounded-2xl bg-[#13131A] border border-[#1C1C26] p-5 shadow-xl space-y-4 animate-fade-in">
      {/* Header */}
      <div className="border-b border-[#1C1C26] pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-[#EB1000]/10 text-[#EB1000] border border-[#EB1000]/30">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-heading font-bold text-base text-white">KYC Verification Queue</h3>
            <p className="text-xs text-[#8B8B96] mt-0.5">
              Review tax compliance documents, government IDs, and bank account verifications.
            </p>
          </div>
        </div>
      </div>

      {/* Queue Items */}
      <div className="space-y-3">
        {filteredRequests.map((item, index) => (
          <div
            key={item.id || item.creatorId || item.kycId || `kyc-${index}`}
            className="p-4 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] flex flex-col md:flex-row md:items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-white text-sm">{item.creatorName}</span>
                  {/* <span className="text-xs text-[#8B8B96]">{item.handle}</span> */}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#8B8B96] mt-1">
                  {item.status === 'not_submitted' ? (
                    <>
                      <span>{item.email || 'No Email'}</span>
                      <span>•</span>
                      <span>{item.mobileNumber || 'No Mobile'}</span>
                      <span>•</span>
                      <span className="text-[#8B8B96] italic">KYC Documents Not Submitted Yet</span>
                    </>
                  ) : (
                    <>
                      <span className="flex items-center gap-1 text-white font-medium">
                        <FileText className="h-3.5 w-3.5 text-[#EB1000]" />
                        {item.docType} ({item.idNumber})
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5 text-[#FFD60A]" />
                        {item.bankDetails}
                      </span>
                    </>
                  )}
                </div>
                {item.rejectionReason && (
                  <p className="text-[11px] text-[#FF3D71] mt-1 italic">
                    Reason: {item.rejectionReason}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between md:justify-end gap-3 border-t md:border-t-0 border-[#1C1C26] pt-3 md:pt-0">
              <span className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${item.status === 'verified' ? 'bg-[#00E676]/10 text-[#00E676] border border-[#00E676]/30' :
                item.status === 'pending' ? 'bg-[#FFD60A]/10 text-[#FFD60A] border border-[#FFD60A]/30' :
                  item.status === 'not_submitted' ? 'bg-[#8B8B96]/15 text-[#8B8B96] border border-[#8B8B96]/30' :
                    'bg-[#FF3D71]/10 text-[#FF3D71] border border-[#FF3D71]/30'
                }`}>
                {item.status === 'verified' && <CheckCircle2 className="h-3.5 w-3.5" />}
                {item.status === 'pending' && <AlertCircle className="h-3.5 w-3.5" />}
                {item.status === 'not_submitted' && <AlertCircle className="h-3.5 w-3.5" />}
                {item.status === 'action_required' && <X className="h-3.5 w-3.5" />}
                <span className="capitalize">{item.status === 'verified' ? 'Approved' : item.status === 'action_required' ? 'Rejected' : item.status === 'not_submitted' ? 'Not Submitted' : 'Pending'}</span>
              </span>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSelectedDocModal(item)}
                  className="px-3 py-1.5 rounded-xl bg-[#1C1C26] text-white hover:bg-[#252533] text-xs font-bold flex items-center gap-1 transition"
                >
                  <Eye className="h-3.5 w-3.5 text-[#EB1000]" />
                  Details
                </button>
                {(item.status === 'pending' || item.status === 'not_submitted') && (
                  <button
                    type="button"
                    onClick={() => setApprovingItem(item)}
                    className="px-3 py-1.5 rounded-xl bg-[#00E676] text-white font-bold text-xs hover:opacity-90 transition cursor-pointer"
                  >
                    Approve KYC
                  </button>
                )}
                {item.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => {
                      setRejectingItem(item);
                      setRejectionReasonText('');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#FF3D71] text-white font-bold text-xs hover:opacity-90 transition cursor-pointer"
                  >
                    Reject KYC
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* PAGINATION CONTROLS BAR */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-[#1C1C26] text-xs">
        <span className="text-[#8B8B96]">
          Showing <strong className="text-white">{kycRequests.length}</strong> of <strong className="text-[#EB1000]">{totalCount}</strong> KYC Submissions (Page {currentPage} of {totalPages})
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
          <span className="px-3 py-1.5 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] font-bold text-[#EB1000]">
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

      {/* Confirm KYC Approval Modal */}
      {approvingItem && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 overflow-y-auto p-4 sm:p-6 flex justify-center items-start sm:items-center min-h-full py-8 my-auto">
          <div className="bg-[#13131A] border border-[#1C1C26] rounded-2xl w-full max-w-md p-6 space-y-4 max-h-[85vh] overflow-y-auto my-auto animate-scale-up">
            <div className="flex items-center justify-between border-b border-[#1C1C26] pb-3">
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-[#00E676]" />
                Confirm KYC Approval
              </h3>
              <button
                type="button"
                disabled={isApproving}
                onClick={() => setApprovingItem(null)}
                className="text-[#8B8B96] hover:text-white p-1 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-white text-sm font-semibold">
                Are you sure you want to approve KYC for <span className="text-[#00E676]">{approvingItem.creatorName}</span>?
              </p>
              <div className="p-3 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] space-y-1 text-[#8B8B96]">
                <p>Creator: <span className="text-white font-semibold">{approvingItem.creatorName}</span></p>
                {approvingItem.email && (
                  <p>Email: <span className="text-white">{approvingItem.email}</span></p>
                )}
                {approvingItem.status === 'not_submitted' && (
                  <p className="text-[#FFD60A] pt-1">
                    Note: This creator has not submitted KYC documents yet. Approving will manually mark their KYC as Approved and activate their account for payouts.
                  </p>
                )}
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                disabled={isApproving}
                onClick={() => setApprovingItem(null)}
                className="px-4 py-2 rounded-xl bg-[#1C1C26] text-white font-bold text-xs hover:bg-[#252533] transition cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isApproving}
                onClick={confirmApproval}
                className="px-4 py-2 rounded-xl bg-[#00E676] text-white font-bold text-xs hover:opacity-90 transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                <Check className="h-3.5 w-3.5" />
                {isApproving ? 'Approving...' : 'Yes, Approve KYC'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject KYC with Reason Modal (Requirement #16) */}
      {rejectingItem && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 overflow-y-auto p-4 sm:p-6 flex justify-center items-start sm:items-center min-h-full py-8 my-auto">
          <form onSubmit={confirmRejection} className="bg-[#13131A] border border-[#1C1C26] rounded-2xl w-full max-w-md p-6 space-y-4 max-h-[85vh] overflow-y-auto my-auto animate-scale-up">
            <div className="flex items-center justify-between border-b border-[#1C1C26] pb-3">
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-[#FF3D71]" />
                Reject KYC Request for {rejectingItem.creatorName}
              </h3>
              <button type="button" onClick={() => setRejectingItem(null)} className="text-[#8B8B96] hover:text-white p-1">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <label className="text-[#8B8B96] block font-bold">
                Rejection Reason (will be sent to creator email)
              </label>
              <textarea
                rows={3}
                required
                value={rejectionReasonText}
                onChange={(e) => setRejectionReasonText(e.target.value)}
                placeholder="Specify rejection reason (e.g. Document unreadable, PAN mismatch, invalid IFSC...)"
                className="w-full p-3 bg-[#0A0A0F] border border-[#1C1C26] rounded-xl text-white placeholder-[#8B8B96] focus:outline-none focus:border-[#FF3D71]"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectingItem(null)}
                className="px-4 py-2 rounded-xl bg-[#1C1C26] text-white font-bold text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#FF3D71] text-white font-bold text-xs"
              >
                Confirm Rejection
              </button>
            </div>
          </form>
        </div>
      )}

      {/* KYC Details Modal */}
      {selectedDocModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 overflow-y-auto p-4 sm:p-6 flex justify-center items-start sm:items-center min-h-full py-8 my-auto">
          <div className="bg-[#13131A] border border-[#1C1C26] rounded-2xl w-full max-w-lg p-6 space-y-4 max-h-[85vh] overflow-y-auto my-auto animate-scale-up">
            <div className="flex items-center justify-between border-b border-[#1C1C26] pb-3">
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#EB1000]" />
                KYC Verification Document Details
              </h3>
              <button onClick={() => setSelectedDocModal(null)} className="text-[#8B8B96] hover:text-white p-1">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-[#0A0A0F] border border-[#1C1C26]">
                <span className="text-[10px] text-[#8B8B96]">Creator Handle</span>
                <p className="font-bold text-white text-sm">{selectedDocModal.creatorName}</p>
                {selectedDocModal.email && (
                  <p className="text-[#8B8B96] mt-1">Email: <span className="text-white">{selectedDocModal.email}</span></p>
                )}
                {selectedDocModal.mobileNumber && (
                  <p className="text-[#8B8B96]">Mobile: <span className="text-white">{selectedDocModal.mobileNumber}</span></p>
                )}
              </div>

              {selectedDocModal.status === 'not_submitted' ? (
                <div className="p-3 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] space-y-1">
                  <span className="text-[10px] text-[#8B8B96]">KYC Submission Status</span>
                  <p className="font-bold text-[#8B8B96]">Not Submitted</p>
                  <p className="text-[#8B8B96]">This creator has not submitted KYC documents or payout bank details yet.</p>
                </div>
              ) : (
                <>
                  <div className="p-3 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] space-y-1">
                    <span className="text-[10px] text-[#8B8B96]">Submitted Document Type</span>
                    <p className="font-bold text-[#EB1000]">{selectedDocModal.docType}</p>
                    <p className="text-white">ID Number: {selectedDocModal.idNumber}</p>
                  </div>

                  <div className="p-3 rounded-xl bg-[#0A0A0F] border border-[#1C1C26] space-y-1">
                    <span className="text-[10px] text-[#8B8B96]">Payout Destination</span>
                    <p className="font-bold text-white">{selectedDocModal.bankDetails}</p>
                    <p className="text-white">UPI ID: {selectedDocModal.upiId}</p>
                  </div>
                </>
              )}
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                onClick={() => setSelectedDocModal(null)}
                className="px-4 py-2 rounded-xl bg-[#1C1C26] text-white font-bold text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
