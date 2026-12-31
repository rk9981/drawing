import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';

type AdminMode = 'loading' | 'unclaimed' | 'claimed' | 'env';

export interface AdminPaymentItem {
  id: string;
  userName: string;
  userEmail: string;
  amountInr: number;
  utr: string;
  status: 'pending' | 'approved' | 'rejected';
  emailSent: boolean;
  createdAt: number;
  decidedAt?: number;
  expiresAt?: number | null;
  isExpired?: boolean;
  daysRemaining?: number;
  decidedBy?: string;
}

interface AdminPaymentsModalProps {
  open: boolean;
  onClose: () => void;
  onDecisionMade?: (item: AdminPaymentItem) => void;
}

export const AdminPaymentsModal: React.FC<AdminPaymentsModalProps> = ({
  open,
  onClose,
  onDecisionMade,
}) => {
  const [mode, setMode] = useState<AdminMode>('loading');
  const [notifyEmail, setNotifyEmail] = useState('rkpc2040@gmail.com');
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
  const [listError, setListError] = useState('');

  const loadState = useCallback(async () => {
    setMode('loading');
    setAuthError('');
    try {
      const res = await fetch('/api/admin/state');
      if (!res.ok) throw new Error('Could not check admin status.');
      const data = await res.json();
      setMode(data.mode || 'claimed');
      if (data.notifyEmail) setNotifyEmail(String(data.notifyEmail));
      setSmtpConfigured(Boolean(data.smtpConfigured));
    } catch {
      setMode('claimed');
      setAuthError('Unable to reach payment server.');
    }
  }, []);

  const loadPayments = useCallback(async (activeToken: string) => {
    setLoadingList(true);
    setListError('');
    try {
      const res = await fetch('/api/admin/payments', {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (res.status === 401) {
        setToken(null);
        setAuthError('Session expired. Please sign in again.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setListError(data?.error || 'Could not load payment requests.');
        return;
      }
      setPayments(Array.isArray(data.payments) ? data.payments : []);
      if (data.notifyEmail) setNotifyEmail(String(data.notifyEmail));
      setSmtpConfigured(Boolean(data.smtpConfigured));
    } catch {
      setListError('Network error while loading requests.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadState();
    if (token) {
      void loadPayments(token);
    }
  }, [open, loadState, loadPayments, token]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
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
        if (e.target === e.currentTarget) onClose();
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
                Owner Payment Verification Panel
              </h2>
              <p className="text-[10.5px] text-[#94A3B8]">
                Notification email: {notifyEmail}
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
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1 rounded-[2px] text-[#94A3B8] hover:text-white hover:bg-[#334155] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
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
            ) : mode === 'unclaimed' ? (
              <form onSubmit={handleClaim} className="flex flex-col gap-3">
                <div className="p-3 rounded-[2px] bg-[#16304A]/60 border border-[#0EA5E9]/40 text-[11px] text-[#BAE6FD] leading-snug">
                  <strong>First-time Owner Setup:</strong> Create your private Admin Passcode to verify ₹1 UPI payments here. Once set, this setup locks automatically.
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
                  {authBusy ? 'Saving...' : 'Save Passcode & Open Panel'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="flex flex-col gap-3">
                <p className="text-[11.5px] text-[#94A3B8] leading-snug">
                  Enter your Admin Passcode to review submitted ₹1 UPI UTR numbers and unlock user accounts.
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
              <div
                className={`text-[10.5px] px-2 py-0.5 rounded-[2px] border ${
                  smtpConfigured
                    ? 'bg-[#14532D]/40 border-[#22C55E]/40 text-[#BBF7D0]'
                    : 'bg-[#78350F]/40 border-[#F59E0B]/40 text-[#FDE68A]'
                }`}
              >
                {smtpConfigured
                  ? `Auto-email enabled → ${notifyEmail}`
                  : `SMTP email not set yet (add SMTP_HOST, SMTP_USER, SMTP_PASS in Settings → Secrets for auto emails)`}
              </div>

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
                            {item.utr}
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
                                : `Active · ${item.daysRemaining ?? 30}d`
                              : item.status}
                          </span>
                        </div>
                        <div className="mt-1 text-[11.5px] text-[#E2E8F0] truncate">
                          {item.userName}{' '}
                          <span className="text-[#94A3B8]">({item.userEmail})</span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#64748B] flex flex-wrap items-center gap-x-2">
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

                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.status !== 'approved' && (
                          <button
                            type="button"
                            disabled={busy}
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
                            disabled={busy}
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
    </div>
  );
};
