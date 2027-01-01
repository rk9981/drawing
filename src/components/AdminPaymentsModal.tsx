import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Image as ImageIcon,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';

type AdminMode = 'loading' | 'unclaimed' | 'claimed' | 'env' | 'locked';

export interface AdminPaymentItem {
  id: string;
  userName: string;
  userEmail: string;
  amountInr: number;
  utr: string;
  proofType?: 'screenshot' | 'utr';
  hasScreenshot?: boolean;
  screenshotName?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  emailSent: boolean;
  createdAt: number;
  decidedAt?: number;
  expiresAt?: number | null;
  isExpired?: boolean;
  daysRemaining?: number;
  decidedBy?: string;
  verification?: {
    checked: boolean;
    verdict: 'verified' | 'review' | 'rejected' | 'unavailable';
    autoConfirmed: boolean;
    detectedStatus: 'success' | 'pending' | 'failed' | 'unknown';
    detectedAmountInr: number | null;
    detectedUtr: string | null;
    detectedApp: string | null;
    detectedPayee: string | null;
    detectedDate?: string | null;
    detectedTime?: string | null;
    detectedDateText?: string | null;
    receiptAgeMinutes?: number | null;
    dateValid?: boolean;
    payeeMatchesQr?: boolean;
    looksEdited: boolean;
    duplicateUtr: boolean;
    duplicateScreenshot?: boolean;
    confidence: number;
    reason: string;
    checkedAt: number;
  } | null;
}

interface AdminPaymentsModalProps {
  open: boolean;
  onClose: () => void;
  onDecisionMade?: (item: AdminPaymentItem) => void;
  onAdminStateChange?: (state: {
    mode: AdminMode;
    canOpenPanel: boolean;
    isOwnerDevice: boolean;
  }) => void;
}

export const AdminPaymentsModal: React.FC<AdminPaymentsModalProps> = ({
  open,
  onClose,
  onDecisionMade,
  onAdminStateChange,
}) => {
  const [mode, setMode] = useState<AdminMode>('loading');
  const [notifyEmail, setNotifyEmail] = useState('rkpc2040@gmail.com');
  const [amountInr, setAmountInr] = useState(100);
  const [autoVerifyEnabled, setAutoVerifyEnabled] = useState(true);
  const [smtpConfigured, setSmtpConfigured] = useState(false);

  // Kept strictly in memory (never written to localStorage or sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [payments, setPayments] = useState<AdminPaymentItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [loadingList, setLoadingList] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verifyingAll, setVerifyingAll] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<string>('');
  const [listError, setListError] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    setMode('loading');
    setAuthError('');
    try {
      const res = await fetch('/api/admin/state', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('Could not check admin status.');
      const data = await res.json();
      const canOpen = Boolean(data.canOpenPanel);
      const isOwner = Boolean(data.isOwnerDevice);
      const nextMode: AdminMode = canOpen ? data.mode || 'claimed' : 'locked';
      setMode(nextMode);
      if (canOpen) {
        if (data.notifyEmail) setNotifyEmail(String(data.notifyEmail));
        setSmtpConfigured(Boolean(data.smtpConfigured));
      } else {
        setToken(null);
      }
      onAdminStateChange?.({ mode: nextMode, canOpenPanel: canOpen, isOwnerDevice: isOwner });
    } catch {
      setMode('locked');
      setAuthError('Unable to reach payment server.');
    }
  }, [onAdminStateChange]);

  const loadPayments = useCallback(async (activeToken: string) => {
    setLoadingList(true);
    setListError('');
    try {
      const res = await fetch('/api/admin/payments', {
        credentials: 'same-origin',
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (res.status === 401 || res.status === 403) {
        setToken(null);
        if (res.status === 403) {
          setMode('locked');
          onAdminStateChange?.({ mode: 'locked', canOpenPanel: false, isOwnerDevice: false });
        } else {
          setAuthError('Session expired. Please sign in again.');
        }
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setListError(data?.error || 'Could not load payment requests.');
        return;
      }
      setPayments(Array.isArray(data.payments) ? data.payments : []);
      if (data.notifyEmail) setNotifyEmail(String(data.notifyEmail));
      if (typeof data.amountInr === 'number' && data.amountInr > 0) setAmountInr(data.amountInr);
      if (typeof data.autoVerifyEnabled === 'boolean') setAutoVerifyEnabled(data.autoVerifyEnabled);
      setSmtpConfigured(Boolean(data.smtpConfigured));
    } catch {
      setListError('Network error while loading requests.');
    } finally {
      setLoadingList(false);
    }
  }, [onAdminStateChange]);

  useEffect(() => {
    if (!open) return;
    void loadState();
    if (token) {
      void loadPayments(token);
    }
  }, [open, loadState, loadPayments, token]);

  const isDismissBlocked = mode === 'unclaimed' || mode === 'loading';

  useEffect(() => {
    if (!open || isDismissBlocked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isDismissBlocked, onClose]);

  if (!open) return null;

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (passcode.trim().length < 6) {
      setAuthError('Choose a passcode of at least 6 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/claim', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(data?.error || 'Could not set passcode.');
        if (res.status === 409) void loadState();
        return;
      }
      setPasscode('');
      setConfirmPasscode('');
      setMode('claimed');
      setToken(String(data.token));
      onAdminStateChange?.({ mode: 'claimed', canOpenPanel: true, isOwnerDevice: true });
    } catch {
      setAuthError('Network error while setting passcode.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 403) {
          setMode('locked');
          onAdminStateChange?.({ mode: 'locked', canOpenPanel: false, isOwnerDevice: false });
        }
        setAuthError(data?.error || 'Incorrect passcode.');
        return;
      }
      setPasscode('');
      setToken(String(data.token));
    } catch {
      setAuthError('Network error while signing in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    const activeToken = token;
    setToken(null);
    setPayments([]);
    if (activeToken) {
      fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Authorization: `Bearer ${activeToken}` },
      }).catch(() => {
        // ignore
      });
    }
  };

  const handleDecide = async (id: string, decision: 'approved' | 'rejected') => {
    if (!token) return;
    setDecidingId(id);
    setListError('');
    try {
      const res = await fetch(`/api/admin/payments/${encodeURIComponent(id)}/decide`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ decision }),
      });
      if (res.status === 401) {
        setToken(null);
        setAuthError('Session expired. Please sign in again.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setListError(data?.error || 'Could not update payment status.');
        return;
      }
      const updated = data.payment as AdminPaymentItem;
      setPayments((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      onDecisionMade?.(updated);
    } catch {
      setListError('Network error while updating status.');
    } finally {
      setDecidingId(null);
    }
  };

  const handleVerifyOne = async (id: string) => {
    if (!token) return;
    setVerifyingId(id);
    setListError('');
    setVerifyNotice('');
    try {
      const res = await fetch(`/api/admin/payments/${encodeURIComponent(id)}/verify`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        setToken(null);
        setAuthError('Session expired. Please sign in again.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setListError(data?.error || 'Could not verify screenshot.');
        return;
      }
      const updated = data.payment as AdminPaymentItem;
      setPayments((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      if (data.autoConfirmed) {
        setVerifyNotice(`Verified & auto-confirmed ${updated.userEmail}!`);
        onDecisionMade?.(updated);
      } else {
        setVerifyNotice(data?.verification?.reason || 'Needs manual review before confirming.');
      }
    } catch {
      setListError('Network error while verifying screenshot.');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleVerifyAll = async () => {
    if (!token) return;
    setVerifyingAll(true);
    setListError('');
    setVerifyNotice('');
    try {
      const res = await fetch('/api/admin/payments/verify-all', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        setToken(null);
        setAuthError('Session expired. Please sign in again.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setListError(data?.error || 'Could not run auto-verification.');
        return;
      }
      if (Array.isArray(data.payments)) {
        setPayments(data.payments as AdminPaymentItem[]);
      }
      setVerifyNotice(
        `Checked ${data.checked || 0} pending screenshot(s): ${data.autoConfirmed || 0} auto-confirmed, ${data.needsReview || 0} need manual review.`
      );
    } catch {
      setListError('Network error while checking pending payments.');
    } finally {
      setVerifyingAll(false);
    }
  };

  const closePreview = () => {
    if (previewUrl) {
      try {
        URL.revokeObjectURL(previewUrl);
      } catch {
        // ignore
      }
    }
    setPreviewUrl(null);
    setPreviewTitle('');
  };

  const handleViewScreenshot = async (item: AdminPaymentItem) => {
    if (!token || !item.hasScreenshot) return;
    setLoadingPreviewId(item.id);
    setListError('');
    try {
      const res = await fetch(`/api/admin/payments/${encodeURIComponent(item.id)}/screenshot`, {
        credentials: 'same-origin',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        setToken(null);
        setAuthError('Session expired. Please sign in again.');
        return;
      }
      if (!res.ok) {
        setListError('Screenshot could not be loaded.');
        return;
      }
      const blob = await res.blob();
      if (previewUrl) {
        try {
          URL.revokeObjectURL(previewUrl);
        } catch {
          // ignore
        }
      }
      setPreviewUrl(URL.createObjectURL(blob));
      setPreviewTitle(`${item.userName} (${item.userEmail}) — ₹${item.amountInr}`);
    } catch {
      setListError('Network error while loading screenshot.');
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const counts = {
    all: payments.length,
    pending: payments.filter((p) => p.status === 'pending').length,
    approved: payments.filter((p) => p.status === 'approved').length,
    rejected: payments.filter((p) => p.status === 'rejected').length,
  };

  const visiblePayments =
    filter === 'all' ? payments : payments.filter((p) => p.status === filter);

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/70 backdrop-blur-[2px] select-none"
      onPointerDown={(e) => {
        if (!isDismissBlocked && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[680px] max-h-[86vh] flex flex-col bg-[#222831] border border-[#475569] rounded-[4px] shadow-2xl overflow-hidden text-[#E6EAF0]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#1B2129] border-b border-[#334155]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-[2px] bg-[#0EA5E9]/15 border border-[#0EA5E9]/50 flex items-center justify-center text-[#38BDF8]">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-[13.5px] font-semibold text-white leading-tight">
                {mode === 'locked' ? 'Owner Access Locked' : 'Owner Payment Verification Panel'}
              </h2>
              <p className="text-[10.5px] text-[#94A3B8]">
                {mode === 'locked'
                  ? 'Restricted to the sole registered owner device'
                  : `Notification email: ${notifyEmail}`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {token && (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-[2px] text-[10.5px] text-[#CBD5E1] hover:text-white bg-[#2B333E] hover:bg-[#3B4656] border border-[#475569] cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                <span>Sign Out</span>
              </button>
            )}
            {!isDismissBlocked && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="p-1 rounded-[2px] text-[#94A3B8] hover:text-white hover:bg-[#334155] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        {!token ? (
          <div className="p-5 max-w-[400px] w-full mx-auto">
            {mode === 'loading' ? (
              <div className="py-10 flex items-center justify-center gap-2 text-[12px] text-[#94A3B8]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Checking owner access...</span>
              </div>
            ) : mode === 'locked' ? (
              <div className="py-4 flex flex-col items-center text-center gap-3">
                <div className="w-12 h-12 rounded-full bg-[#7F1D1D]/45 border border-[#EF4444]/60 flex items-center justify-center text-[#FCA5A5]">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-[14px] font-semibold text-white">Owner Panel Locked</h3>
                  <p className="text-[11.5px] text-[#94A3B8] leading-relaxed">
                    Yeh admin panel sirf ek hi owner ke registered device/browser par khul sakta hai. Doosre computer, mobile ya email se isme Confirm access band hai.
                  </p>
                </div>
                {authError && (
                  <div className="w-full px-2.5 py-2 rounded-[2px] bg-[#7F1D1D]/60 border border-[#EF4444]/60 text-[11px] text-[#FECACA]">
                    {authError}
                  </div>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-[2px] bg-[#2B333E] hover:bg-[#3B4656] border border-[#475569] text-[12px] font-medium text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
            ) : mode === 'unclaimed' ? (
              <form onSubmit={handleClaim} className="flex flex-col gap-3">
                <div className="p-3 rounded-[2px] bg-[#16304A]/60 border border-[#0EA5E9]/40 text-[11px] text-[#BAE6FD] leading-snug">
                  <strong>First-time Owner Setup (Sirf Ek Baar):</strong> Apna private Admin Passcode save karein. Save hote hi yeh Admin Panel permanently <strong>sirf isi device/browser</strong> ke liye lock ho jayega — kisi aur computer, mobile ya email par nahi khulega.
                </div>
                <label className="flex flex-col gap-1 text-[11px] text-[#CBD5E1]">
                  <span>New Admin Passcode (min 6 characters)</span>
                  <div className="flex items-center gap-2 bg-[#161B22] border border-[#3B4656] focus-within:border-[#0EA5E9] rounded-[2px] px-2.5 py-2">
                    <Lock className="w-3.5 h-3.5 text-[#64748B]" />
                    <input
                      type="password"
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      required
                      minLength={6}
                      placeholder="Create a strong passcode"
                      className="flex-1 bg-transparent text-[12.5px] text-white placeholder-[#64748B] focus:outline-none select-text"
                    />
                  </div>
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-[#CBD5E1]">
                  <span>Confirm Admin Passcode</span>
                  <div className="flex items-center gap-2 bg-[#161B22] border border-[#3B4656] focus-within:border-[#0EA5E9] rounded-[2px] px-2.5 py-2">
                    <Lock className="w-3.5 h-3.5 text-[#64748B]" />
                    <input
                      type="password"
                      value={confirmPasscode}
                      onChange={(e) => setConfirmPasscode(e.target.value)}
                      required
                      minLength={6}
                      placeholder="Re-enter passcode"
                      className="flex-1 bg-transparent text-[12.5px] text-white placeholder-[#64748B] focus:outline-none select-text"
                    />
                  </div>
                </label>
                {authError && (
                  <div className="px-2.5 py-2 rounded-[2px] bg-[#7F1D1D]/60 border border-[#EF4444]/60 text-[11px] text-[#FECACA]">
                    {authError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="py-2 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-60 text-white text-[12px] font-semibold cursor-pointer"
                >
                  {authBusy ? 'Locking to this device...' : 'Save Passcode & Lock as Owner'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="flex flex-col gap-3">
                <p className="text-[11.5px] text-[#94A3B8] leading-snug">
                  Enter your Admin Passcode to review uploaded ₹{amountInr} payment screenshots and unlock user accounts.
                </p>
                <label className="flex flex-col gap-1 text-[11px] text-[#CBD5E1]">
                  <span>Admin Passcode</span>
                  <div className="flex items-center gap-2 bg-[#161B22] border border-[#3B4656] focus-within:border-[#0EA5E9] rounded-[2px] px-2.5 py-2">
                    <Lock className="w-3.5 h-3.5 text-[#64748B]" />
                    <input
                      type="password"
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      required
                      autoFocus
                      placeholder="Enter admin passcode"
                      className="flex-1 bg-transparent text-[12.5px] text-white placeholder-[#64748B] focus:outline-none select-text"
                    />
                  </div>
                </label>
                {authError && (
                  <div className="px-2.5 py-2 rounded-[2px] bg-[#7F1D1D]/60 border border-[#EF4444]/60 text-[11px] text-[#FECACA]">
                    {authError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="py-2 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-60 text-white text-[12px] font-semibold cursor-pointer"
                >
                  {authBusy ? 'Signing in...' : 'Sign In to Verify Panel'}
                </button>
              </form>
            )}
          </div>
        ) : (
          <div className="flex flex-col min-h-0 flex-1">
            {/* SMTP Notice + Controls */}
            <div className="px-4 py-2.5 bg-[#1B2129]/70 border-b border-[#334155] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  className={`text-[10.5px] px-2 py-0.5 rounded-[2px] border ${
                    autoVerifyEnabled
                      ? 'bg-[#14532D]/40 border-[#22C55E]/40 text-[#BBF7D0]'
                      : 'bg-[#78350F]/40 border-[#F59E0B]/40 text-[#FDE68A]'
                  }`}
                >
                  {autoVerifyEnabled
                    ? `Auto-Verify ON (₹${amountInr}+)`
                    : 'Manual verify only'}
                </div>
                <div
                  className={`text-[10.5px] px-2 py-0.5 rounded-[2px] border ${
                    smtpConfigured
                      ? 'bg-[#14532D]/40 border-[#22C55E]/40 text-[#BBF7D0]'
                      : 'bg-[#78350F]/40 border-[#F59E0B]/40 text-[#FDE68A]'
                  }`}
                >
                  {smtpConfigured
                    ? `Email → ${notifyEmail}`
                    : 'SMTP email not set'}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {counts.pending > 0 && autoVerifyEnabled && (
                  <button
                    type="button"
                    onClick={() => void handleVerifyAll()}
                    disabled={verifyingAll || loadingList}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-60 border border-[#38BDF8]/50 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    {verifyingAll ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3 h-3" />
                    )}
                    <span>{verifyingAll ? 'Checking...' : 'Auto-Check Pending'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void loadPayments(token)}
                  disabled={loadingList}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-[#2B333E] hover:bg-[#3B4656] border border-[#475569] text-[11px] text-[#E2E8F0] cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingList ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {/* Filter tabs */}
            <div className="px-4 pt-2.5 flex items-center gap-1 border-b border-[#334155]">
              {(['pending', 'approved', 'rejected', 'all'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-3 py-1.5 text-[11px] font-medium capitalize border-b-2 transition-colors cursor-pointer ${
                    filter === key
                      ? 'text-white border-[#0EA5E9] bg-[#2B333E]/60'
                      : 'text-[#94A3B8] border-transparent hover:text-white'
                  }`}
                >
                  {key} ({counts[key]})
                </button>
              ))}
            </div>

            {verifyNotice && (
              <div className="mx-4 mt-3 px-2.5 py-2 rounded-[2px] bg-[#1E3A5F]/60 border border-[#38BDF8]/50 text-[11px] text-[#BAE6FD] flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#38BDF8]" />
                <span>{verifyNotice}</span>
              </div>
            )}

            {listError && (
              <div className="mx-4 mt-3 px-2.5 py-2 rounded-[2px] bg-[#7F1D1D]/60 border border-[#EF4444]/60 text-[11px] text-[#FECACA] flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{listError}</span>
              </div>
            )}

            {/* List */}
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2.5">
              {loadingList && payments.length === 0 ? (
                <div className="py-10 flex items-center justify-center gap-2 text-[12px] text-[#94A3B8]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading submissions...</span>
                </div>
              ) : visiblePayments.length === 0 ? (
                <div className="py-10 text-center text-[12px] text-[#64748B]">
                  No {filter === 'all' ? '' : filter} payment requests yet.
                </div>
              ) : (
                visiblePayments.map((item) => {
                  const busy = decidingId === item.id;
                  const created = new Date(item.createdAt).toLocaleString('en-IN', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  });
                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-[3px] bg-[#161B22] border border-[#334155] flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[13px] font-bold text-[#FDE047] select-text">
                            {item.utr || (item.hasScreenshot ? 'Screenshot Proof' : 'Payment')}
                          </span>
                          <span className="text-[11px] font-semibold text-[#4ADE80]">
                            ₹{item.amountInr}
                          </span>
                          <span
                            className={`text-[9.5px] font-semibold uppercase px-1.5 py-0.5 rounded-[2px] border ${
                              item.status === 'approved'
                                ? item.isExpired
                                  ? 'bg-[#78350F]/60 border-[#F59E0B]/60 text-[#FDE68A]'
                                  : 'bg-[#14532D]/60 border-[#22C55E]/50 text-[#86EFAC]'
                                : item.status === 'rejected'
                                  ? 'bg-[#7F1D1D]/60 border-[#EF4444]/50 text-[#FCA5A5]'
                                  : 'bg-[#1E3A8A]/60 border-[#38BDF8]/50 text-[#BAE6FD]'
                            }`}
                          >
                            {item.status === 'approved'
                              ? item.isExpired
                                ? 'Expired'
                                : `${item.decidedBy === 'auto-verify' ? 'Auto-Confirmed' : 'Active'} · ${item.daysRemaining ?? 30}d`
                              : item.status}
                          </span>
                        </div>
                        <div className="mt-1 text-[11.5px] text-[#E2E8F0] truncate">
                          {item.userName}{' '}
                          <span className="text-[#94A3B8]">({item.userEmail})</span>
                        </div>
                        {item.verification && (
                          <div
                            className={`mt-1.5 px-2 py-1 rounded-[2px] text-[10px] leading-snug border ${
                              item.verification.verdict === 'verified'
                                ? 'bg-[#14532D]/35 border-[#22C55E]/40 text-[#BBF7D0]'
                                : item.verification.verdict === 'rejected'
                                  ? 'bg-[#7F1D1D]/35 border-[#EF4444]/40 text-[#FECACA]'
                                  : 'bg-[#78350F]/35 border-[#F59E0B]/40 text-[#FDE68A]'
                            }`}
                          >
                            <strong>
                              {item.verification.verdict === 'verified'
                                ? 'Auto-Verified:'
                                : item.verification.verdict === 'rejected'
                                  ? 'Flagged:'
                                  : 'Review:'}
                            </strong>{' '}
                            {item.verification.reason}
                            <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[9.5px] opacity-90">
                              <span>
                                Date/Time: {item.verification.detectedDate || 'Unreadable'}
                                {item.verification.detectedTime ? ` ${item.verification.detectedTime}` : ''}{' '}
                                {item.verification.dateValid ? '✓' : '✗'}
                              </span>
                              <span>•</span>
                              <span>
                                QR Payee: {item.verification.payeeMatchesQr ? 'Matched ✓' : 'Not matched ✗'}
                              </span>
                              {item.verification.looksEdited && (
                                <>
                                  <span>•</span>
                                  <span>Edited/Fake Flag</span>
                                </>
                              )}
                              {item.verification.duplicateScreenshot && (
                                <>
                                  <span>•</span>
                                  <span>Duplicate Photo</span>
                                </>
                              )}
                            </div>
                          </div>
                        )}
                        <div className="mt-1 text-[10px] text-[#64748B] flex flex-wrap items-center gap-x-2">
                          <span className="font-mono">{item.id}</span>
                          <span>•</span>
                          <span>{created}</span>
                          {item.status === 'approved' && item.expiresAt && (
                            <>
                              <span>•</span>
                              <span className={item.isExpired ? 'text-[#FBBF24]' : 'text-[#7DD3FC]'}>
                                {item.isExpired ? 'Expired on ' : 'Valid till '}
                                {new Date(item.expiresAt).toLocaleDateString('en-IN', {
                                  dateStyle: 'medium',
                                })}
                              </span>
                            </>
                          )}
                          <span>•</span>
                          <span>{item.emailSent ? 'Email sent' : 'Email not sent'}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {item.hasScreenshot && (
                          <button
                            type="button"
                            disabled={loadingPreviewId === item.id}
                            onClick={() => void handleViewScreenshot(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-[#1E3A5F] hover:bg-[#2563EB] border border-[#38BDF8]/50 disabled:opacity-60 text-[#E0F2FE] text-[11px] font-medium cursor-pointer"
                          >
                            {loadingPreviewId === item.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ImageIcon className="w-3.5 h-3.5" />
                            )}
                            <span>View Photo</span>
                          </button>
                        )}
                        {item.hasScreenshot && item.status === 'pending' && autoVerifyEnabled && (
                          <button
                            type="button"
                            disabled={verifyingId === item.id || busy}
                            onClick={() => void handleVerifyOne(item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-[#0284C7] hover:bg-[#0369A1] border border-[#38BDF8]/50 disabled:opacity-60 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            {verifyingId === item.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ShieldCheck className="w-3.5 h-3.5" />
                            )}
                            <span>Auto-Check</span>
                          </button>
                        )}
                        {item.status !== 'approved' && (
                          <button
                            type="button"
                            disabled={busy || verifyingId === item.id}
                            onClick={() => void handleDecide(item.id, 'approved')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Confirm</span>
                          </button>
                        )}
                        {item.status !== 'rejected' && (
                          <button
                            type="button"
                            disabled={busy || verifyingId === item.id}
                            onClick={() => void handleDecide(item.id, 'rejected')}
                            className="px-2.5 py-1.5 rounded-[2px] bg-[#2B333E] hover:bg-[#7F1D1D] border border-[#EF4444]/50 disabled:opacity-60 text-[#FCA5A5] hover:text-white text-[11px] font-medium cursor-pointer"
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {previewUrl && (
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center p-4 bg-black/85"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) closePreview();
          }}
        >
          <div className="max-w-[520px] w-full bg-[#1B2129] border border-[#475569] rounded-[4px] shadow-2xl overflow-hidden">
            <div className="px-3.5 py-2.5 bg-[#0F172A] border-b border-[#334155] flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-white truncate">{previewTitle}</span>
              <button
                type="button"
                onClick={closePreview}
                className="p-1 rounded-[2px] text-[#94A3B8] hover:text-white hover:bg-[#334155] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-[#0B1120] flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={previewUrl}
                alt="Uploaded payment screenshot"
                className="max-w-full max-h-[70vh] object-contain block rounded-[2px]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
