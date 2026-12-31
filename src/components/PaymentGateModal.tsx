import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { LocalUser } from '../auth/localAuth';
import type { LegalTab } from './LegalModal';

const DEFAULT_QR_URL =
  '/assets/aistudio/WhatsApp_Image_2026-12-31_at_1.09.38_PM_b91ceccc.jpeg';
const DEFAULT_NOTIFY_EMAIL = 'rkpc2040@gmail.com';

type PaymentStep = 'qr' | 'utr' | 'pending' | 'approved' | 'rejected';

interface PendingSession {
  requestId: string;
  pollToken: string;
  utr: string;
  amountInr: number;
  notifyEmail: string;
  emailSent: boolean;
  smtpConfigured: boolean;
}

interface PaymentGateModalProps {
  user: LocalUser;
  expired?: boolean;
  expiredAt?: number | null;
  onApproved: (expiresAt?: number | null, approvedAt?: number | null, utr?: string | null) => void;
  onLogout: () => void;
  onOpenAdmin: () => void;
  onOpenLegal?: (tab: LegalTab) => void;
}

function getPendingStorageKey(email: string): string {
  return `draftline_pay_pending_${email.trim().toLowerCase()}`;
}

function loadPendingSession(email: string): PendingSession | null {
  try {
    const raw = sessionStorage.getItem(getPendingStorageKey(email));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingSession;
    if (parsed && parsed.requestId && parsed.pollToken && parsed.utr) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function savePendingSession(email: string, session: PendingSession | null): void {
  try {
    const key = getPendingStorageKey(email);
    if (!session) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

export const PaymentGateModal: React.FC<PaymentGateModalProps> = ({
  user,
  expired = false,
  expiredAt = null,
  onApproved,
  onLogout,
  onOpenAdmin,
  onOpenLegal,
}) => {
  const [step, setStep] = useState<PaymentStep>('qr');
  const [qrImageUrl, setQrImageUrl] = useState(DEFAULT_QR_URL);
  const [amountInr, setAmountInr] = useState(1);
  const [validityDays, setValidityDays] = useState(30);
  const [notifyEmail, setNotifyEmail] = useState(DEFAULT_NOTIFY_EMAIL);
  const [smtpConfigured, setSmtpConfigured] = useState(false);

  const [utr, setUtr] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [pending, setPending] = useState<PendingSession | null>(null);
  const approvedTimerRef = useRef<number | null>(null);

  // Load config & restore active pending verification session for this email
  useEffect(() => {
    let cancelled = false;
    fetch('/api/payments/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (typeof data.qrImageUrl === 'string' && data.qrImageUrl) {
          setQrImageUrl(data.qrImageUrl);
        }
        if (typeof data.amountInr === 'number' && data.amountInr > 0) {
          setAmountInr(data.amountInr);
        }
        if (typeof data.validityDays === 'number' && data.validityDays > 0) {
          setValidityDays(data.validityDays);
        }
        if (typeof data.notifyEmail === 'string' && data.notifyEmail) {
          setNotifyEmail(data.notifyEmail);
        }
        setSmtpConfigured(Boolean(data.smtpConfigured));
      })
      .catch(() => {
        // fall back to defaults
      });

    const saved = loadPendingSession(user.email);
    if (saved) {
      setPending(saved);
      setUtr(saved.utr);
      setStep('pending');
    } else {
      setPending(null);
      setUtr('');
      setStep('qr');
    }

    return () => {
      cancelled = true;
    };
  }, [user.email]);

  useEffect(() => {
    return () => {
      if (approvedTimerRef.current) {
        window.clearTimeout(approvedTimerRef.current);
      }
    };
  }, []);

  const triggerUnlock = useCallback(
    (expiresAt?: number | null, approvedAt?: number | null, verifiedUtr?: string | null) => {
      savePendingSession(user.email, null);
      setStep('approved');
      if (approvedTimerRef.current) {
        window.clearTimeout(approvedTimerRef.current);
      }
      approvedTimerRef.current = window.setTimeout(() => {
        onApproved(expiresAt ?? null, approvedAt ?? null, verifiedUtr ?? null);
      }, 900);
    },
    [onApproved, user.email]
  );

  const checkStatusOnce = useCallback(
    async (manual = false) => {
      if (!pending) return;
      if (manual) setChecking(true);
      try {
        const res = await fetch(
          `/api/payments/status?requestId=${encodeURIComponent(pending.requestId)}&pollToken=${encodeURIComponent(pending.pollToken)}`,
          { cache: 'no-store' }
        );
        if (res.status === 404) {
          savePendingSession(user.email, null);
          setPending(null);
          setStep('qr');
          setError('Previous verification session expired. Please submit your UTR again.');
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          status?: string;
          utr?: string | null;
          decidedAt?: number | null;
          expired?: boolean;
          expiresAt?: number | null;
        };
        if (data.status === 'approved' && !data.expired) {
          triggerUnlock(data.expiresAt ?? null, data.decidedAt ?? null, data.utr ?? pending.utr);
        } else if (data.status === 'approved' && data.expired) {
          savePendingSession(user.email, null);
          setPending(null);
          setStep('qr');
          setError(`Your previous ${validityDays}-day access has expired. Please pay ₹${amountInr} again to renew.`);
        } else if (data.status === 'rejected') {
          savePendingSession(user.email, null);
          setStep('rejected');
        }
      } catch {
        // transient network issue, retry on next poll
      } finally {
        if (manual) setChecking(false);
      }
    },
    [amountInr, pending, triggerUnlock, user.email, validityDays]
  );

  // Poll payment approval status automatically while waiting
  useEffect(() => {
    if (step !== 'pending' || !pending) return;
    const immediate = window.setTimeout(() => {
      void checkStatusOnce(false);
    }, 600);
    const interval = window.setInterval(() => {
      void checkStatusOnce(false);
    }, 2500);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(interval);
    };
  }, [step, pending, checkStatusOnce]);

  // Check account-level approval immediately & periodically across all steps (skips UTR if already confirmed)
  useEffect(() => {
    let cancelled = false;
    const checkAccount = () => {
      fetch(`/api/payments/check-access?email=${encodeURIComponent(user.email)}`, {
        cache: 'no-store',
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !data) return;
          if (data.approved) {
            triggerUnlock(data.expiresAt ?? null, data.approvedAt ?? null, data.utr ?? null);
          }
        })
        .catch(() => {
          // ignore
        });
    };
    checkAccount();
    const id = window.setInterval(checkAccount, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [triggerUnlock, user.email]);

  const handleUtrSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleaned = utr.replace(/\s+/g, '').trim().toUpperCase();
    if (!/^[A-Z0-9]{8,24}$/.test(cleaned)) {
      setError('Please enter a valid 8–24 digit alphanumeric UTR / UPI Reference number.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/payments/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          utr: cleaned,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not submit UTR number. Please try again.');
        return;
      }
      if (data?.alreadyApproved) {
        triggerUnlock(data.expiresAt ?? null);
        return;
      }

      const nextPending: PendingSession = {
        requestId: String(data.requestId),
        pollToken: String(data.pollToken),
        utr: String(data.utr || cleaned),
        amountInr: Number(data.amountInr) || amountInr,
        notifyEmail: String(data.notifyEmail || notifyEmail),
        emailSent: Boolean(data.emailSent),
        smtpConfigured: Boolean(data.smtpConfigured),
      };
      setPending(nextPending);
      setUtr(nextPending.utr);
      savePendingSession(user.email, nextPending);
      setStep('pending');
    } catch {
      setError('Network error while submitting UTR. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const stepIndex =
    step === 'qr' ? 0 : step === 'utr' ? 1 : 2;

  return (
    <div className="absolute inset-0 overflow-y-auto flex flex-col items-center justify-center py-4 px-4 z-50 select-none bg-[#141920]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(56,189,248,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.16) 1px, transparent 1px), linear-gradient(to right, rgba(56,189,248,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.06) 1px, transparent 1px)',
          backgroundSize: '10px 10px, 10px 10px, 2px 2px, 2px 2px',
        }}
      />

      <div className="relative w-full max-w-[440px] my-auto shrink-0 bg-[#222831] border-2 border-[#0EA5E9]/70 rounded-[4px] shadow-[0_0_40px_rgba(14,165,233,0.18)] overflow-hidden text-[#E6EAF0]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 bg-[#1B2129] border-b border-[#334155]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 shrink-0 rounded-[2px] bg-gradient-to-b from-[#0EA5E9] to-[#0369A1] flex items-center justify-center text-white font-bold text-sm border border-[#075985]">
              D
            </div>
            <div className="min-w-0">
              <h2 className="text-[13.5px] font-semibold leading-tight text-white truncate">
                DraftLine CAD — Verify ₹{amountInr} Payment
              </h2>
              <p className="text-[10.5px] text-[#94A3B8] truncate">
                {user.name} · {user.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Logout"
            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-[2px] text-[10.5px] text-[#CBD5E1] hover:text-white bg-[#2B333E] hover:bg-[#3B4656] border border-[#475569] cursor-pointer"
          >
            <LogOut className="w-3 h-3" />
            <span>Logout</span>
          </button>
        </div>

        {/* 3-Step Indicator */}
        <div className="grid grid-cols-3 bg-[#2B333E] border-b border-[#3B4656] text-[10px] font-medium">
          {[
            { label: `1. Pay ₹${amountInr} QR`, icon: QrCode },
            { label: '2. Enter UTR', icon: KeyRound },
            { label: '3. Confirm', icon: Mail },
          ].map((item, idx) => {
            const Icon = item.icon;
            const active = idx === stepIndex;
            const done = idx < stepIndex || step === 'approved';
            return (
              <div
                key={item.label}
                className={`py-2 px-1.5 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                  done
                    ? 'text-[#4ADE80] border-[#22C55E] bg-[#14532D]/20'
                    : active
                      ? 'text-white border-[#0EA5E9] bg-[#222831]'
                      : 'text-[#94A3B8] border-transparent'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span className="truncate">{item.label}</span>
              </div>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-4 flex flex-col gap-3">
          {step === 'qr' && (
            <>
              {expired && (
                <div className="px-2.5 py-2 rounded-[2px] bg-[#78350F]/50 border border-[#F59E0B]/60 text-[11px] text-[#FDE68A] leading-snug flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#FBBF24]" />
                  <span>
                    Aapka pichhla <strong>{validityDays}-day access</strong>
                    {expiredAt
                      ? ` (${new Date(expiredAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })})`
                      : ''}{' '}
                    poora ho gaya hai. Agle {validityDays} din ke liye dobara ₹{amountInr} pay karke naya UTR dalein.
                  </span>
                </div>
              )}

              <div className="text-center">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[2px] bg-[#0EA5E9]/15 border border-[#0EA5E9]/40 text-[#7DD3FC] text-[11px] font-semibold">
                  <span>{validityDays}-Day Access Fee: ₹{amountInr}</span>
                </div>
                <p className="mt-1.5 text-[11.5px] text-[#CBD5E1] leading-snug">
                  Scan this QR code with PhonePe, GPay, Paytm, or any UPI app and pay{' '}
                  <strong className="text-white">₹{amountInr}</strong> ({validityDays} din ke liye valid).
                </p>
              </div>

              <div className="mx-auto w-full max-w-[238px] bg-white rounded-[4px] p-2.5 border border-[#CBD5E1] shadow-lg">
                <img
                  src={qrImageUrl}
                  alt={`UPI QR code to pay ₹${amountInr} for DraftLine CAD access`}
                  className="w-full h-auto aspect-square object-contain block"
                />
                <div className="mt-1.5 pt-1.5 border-t border-slate-200 flex items-center justify-between text-[10px] font-semibold text-slate-700">
                  <span>UPI / PhonePe</span>
                  <span className="text-[#0369A1]">Amount: ₹{amountInr}.00</span>
                </div>
              </div>

              <p className="text-[10.5px] text-center text-[#94A3B8] leading-snug">
                Payment ke baad receipt se <strong className="text-[#E2E8F0]">UTR / Ref No.</strong> note karein, phir neeche button dabakar UTR dalein.
              </p>

              {error && (
                <div className="px-2.5 py-2 rounded-[2px] bg-[#7F1D1D]/60 border border-[#EF4444]/60 text-[11px] text-[#FECACA] flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep('utr');
                }}
                className="w-full py-2.5 rounded-[2px] bg-[#16A34A] hover:bg-[#15803D] text-white text-[12.5px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>I Have Paid ₹{amountInr} — Enter UTR No.</span>
              </button>
            </>
          )}

          {step === 'utr' && (
            <form onSubmit={handleUtrSubmit} className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep('qr');
                }}
                className="self-start inline-flex items-center gap-1 text-[11px] text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Back to QR Code</span>
              </button>

              <div className="p-2.5 rounded-[2px] bg-[#1B2129] border border-[#334155]">
                <h3 className="text-[12.5px] font-semibold text-white">
                  Enter Your ₹{amountInr} Payment UTR Number
                </h3>
                <p className="mt-1 text-[10.5px] text-[#94A3B8] leading-snug">
                  PhonePe / GPay / Paytm receipt me dikhne wala 12-digit UTR / UPI Transaction Reference Number dalein. Submit hote hi confirmation email{' '}
                  <strong className="text-[#CBD5E1]">{notifyEmail}</strong> par jayega.
                </p>
              </div>

              <label className="flex flex-col gap-1 text-[11px] text-[#CBD5E1]">
                <span>UTR / UPI Reference Number</span>
                <input
                  type="text"
                  value={utr}
                  onChange={(e) => setUtr(e.target.value.toUpperCase())}
                  placeholder="e.g. 436512345678"
                  maxLength={24}
                  autoFocus
                  required
                  className="bg-[#161B22] border border-[#3B4656] focus:border-[#0EA5E9] rounded-[2px] px-3 py-2.5 text-[14px] font-mono tracking-wider text-white placeholder-[#64748B] focus:outline-none select-text"
                />
                <span className="text-[10px] text-[#64748B]">
                  8–24 letters or digits (spaces removed automatically).
                </span>
              </label>

              {error && (
                <div className="px-2.5 py-2 rounded-[2px] bg-[#7F1D1D]/60 border border-[#EF4444]/60 text-[11px] text-[#FECACA] flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-60 text-white text-[12.5px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Sending Confirmation Request...</span>
                  </>
                ) : (
                  <>
                    <Mail className="w-3.5 h-3.5" />
                    <span>Submit UTR for Confirmation</span>
                  </>
                )}
              </button>
            </form>
          )}

          {step === 'pending' && pending && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col items-center text-center py-2">
                <div className="w-11 h-11 rounded-full bg-[#0EA5E9]/15 border border-[#0EA5E9]/50 flex items-center justify-center text-[#38BDF8] mb-2">
                  <Clock className="w-5 h-5 animate-pulse" />
                </div>
                <h3 className="text-[13.5px] font-semibold text-white">
                  Waiting for Payment Confirmation
                </h3>
                <p className="mt-1 text-[11px] text-[#94A3B8] leading-snug">
                  Jaise hi <strong className="text-[#E2E8F0]">{pending.notifyEmail}</strong> se payment confirm hoga, website apne aap khul jayegi.
                </p>
              </div>

              <div className="rounded-[2px] bg-[#161B22] border border-[#334155] divide-y divide-[#2B333E] text-[11.5px]">
                <div className="px-3 py-2 flex items-center justify-between">
                  <span className="text-[#94A3B8]">UTR No.</span>
                  <span className="font-mono font-semibold text-[#FDE047]">{pending.utr}</span>
                </div>
                <div className="px-3 py-2 flex items-center justify-between">
                  <span className="text-[#94A3B8]">Amount</span>
                  <span className="font-semibold text-[#4ADE80]">₹{pending.amountInr}.00</span>
                </div>
                <div className="px-3 py-2 flex items-center justify-between">
                  <span className="text-[#94A3B8]">Request ID</span>
                  <span className="font-mono text-[10.5px] text-[#CBD5E1]">{pending.requestId}</span>
                </div>
              </div>

              {pending.emailSent ? (
                <div className="px-2.5 py-2 rounded-[2px] bg-[#14532D]/40 border border-[#22C55E]/50 text-[10.5px] text-[#BBF7D0] leading-snug">
                  Confirmation email with <strong>Confirm Payment</strong> button has been sent to{' '}
                  <strong>{pending.notifyEmail}</strong>.
                </div>
              ) : (
                <div className="px-2.5 py-2 rounded-[2px] bg-[#78350F]/40 border border-[#F59E0B]/50 text-[10.5px] text-[#FDE68A] leading-snug">
                  {pending.smtpConfigured || smtpConfigured
                    ? 'Request saved, but email delivery failed. The owner can still confirm this UTR directly via Owner Verify below.'
                    : `Request saved safely. Automatic email to ${pending.notifyEmail} will activate once SMTP email details are added in server settings. Meanwhile, the owner can confirm it right away via Owner Verify below.`}
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void checkStatusOnce(true)}
                  disabled={checking}
                  className="flex-1 py-2 rounded-[2px] bg-[#2B333E] hover:bg-[#3B4656] border border-[#475569] text-[11.5px] font-medium text-[#E2E8F0] cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                  <span>{checking ? 'Checking...' : 'Check Status Now'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    savePendingSession(user.email, null);
                    setPending(null);
                    setStep('utr');
                  }}
                  className="px-3 py-2 rounded-[2px] bg-[#1B2129] hover:bg-[#2B333E] border border-[#334155] text-[11px] text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  New UTR
                </button>
              </div>
            </div>
          )}

          {step === 'approved' && (
            <div className="flex flex-col items-center text-center py-6 gap-2.5">
              <div className="w-12 h-12 rounded-full bg-[#16A34A]/20 border border-[#22C55E] flex items-center justify-center text-[#4ADE80]">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-[15px] font-semibold text-white">
                Payment Confirmed!
              </h3>
              <p className="text-[11.5px] text-[#94A3B8]">
                Unlocking DraftLine CAD for {user.name} ({validityDays} days access)...
              </p>
            </div>
          )}

          {step === 'rejected' && (
            <div className="flex flex-col items-center text-center py-3 gap-3">
              <div className="w-11 h-11 rounded-full bg-[#7F1D1D]/50 border border-[#EF4444] flex items-center justify-center text-[#FCA5A5]">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-[13.5px] font-semibold text-white">
                  UTR Could Not Be Verified
                </h3>
                <p className="mt-1 text-[11px] text-[#94A3B8] leading-snug">
                  Payment for UTR <span className="font-mono text-[#E2E8F0]">{utr}</span> was not confirmed. Please double-check your UPI receipt and submit again.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setPending(null);
                  setStep('utr');
                }}
                className="w-full py-2 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[12px] font-semibold cursor-pointer"
              >
                Re-enter UTR Number
              </button>
            </div>
          )}

          {/* Footer: Owner Verify + Legal */}
          <div className="pt-2 border-t border-[#334155] flex flex-col gap-2">
            <button
              type="button"
              onClick={onOpenAdmin}
              className="mx-auto inline-flex items-center gap-1 text-[10.5px] text-[#94A3B8] hover:text-[#38BDF8] cursor-pointer"
            >
              <ShieldCheck className="w-3 h-3" />
              <span>Owner Verify Panel</span>
            </button>

            {onOpenLegal && (
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[9.5px] text-[#64748B]">
                {(
                  [
                    ['about', 'About'],
                    ['disclaimer', 'Disclaimer'],
                    ['privacy', 'Privacy'],
                    ['terms', 'Terms'],
                    ['licenses', 'Licenses'],
                  ] as Array<[LegalTab, string]>
                ).map(([tabKey, label], idx) => (
                  <React.Fragment key={tabKey}>
                    {idx > 0 && <span className="text-[#475569]">•</span>}
                    <button
                      type="button"
                      onClick={() => onOpenLegal(tabKey)}
                      className="hover:text-[#38BDF8] hover:underline cursor-pointer"
                    >
                      {label}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
