import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ImagePlus,
  Loader2,
  LogOut,
  Mail,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { LocalUser } from '../auth/localAuth';
import type { LegalTab } from './LegalModal';

const DEFAULT_QR_URL =
  '/assets/aistudio/WhatsApp_Image_2026-12-31_at_1.09.38_PM_b91ceccc.jpeg';
const DEFAULT_NOTIFY_EMAIL = 'rkpc2040@gmail.com';
const MAX_CLIENT_BYTES = 4 * 1024 * 1024; // 4 MB final upload cap

type PaymentStep = 'qr' | 'screenshot' | 'pending' | 'approved' | 'rejected';

interface PendingSession {
  requestId: string;
  pollToken: string;
  screenshotName?: string | null;
  hasScreenshot?: boolean;
  utr?: string;
  amountInr: number;
  notifyEmail: string;
  emailSent: boolean;
  smtpConfigured: boolean;
  verificationReason?: string | null;
}

interface PaymentGateModalProps {
  user: LocalUser;
  expired?: boolean;
  expiredAt?: number | null;
  onApproved: (expiresAt?: number | null, approvedAt?: number | null, utr?: string | null) => void;
  onLogout: () => void;
  onOpenAdmin?: () => void;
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
    if (parsed && parsed.requestId && parsed.pollToken) {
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

function getMemoryPhotoKey(email: string): string {
  return `draftline_receipt_mem_${email.trim().toLowerCase()}`;
}

function saveReceiptToMemory(
  email: string,
  photo: { dataUrl: string; name: string; bytes: number; savedAt: number } | null
): void {
  try {
    const key = getMemoryPhotoKey(email);
    if (!photo) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(photo));
  } catch {
    // Fallback safely to in-memory React state if browser storage quota is full
  }
}

function loadReceiptFromMemory(
  email: string
): { dataUrl: string; name: string; bytes: number; savedAt: number } | null {
  try {
    const raw = sessionStorage.getItem(getMemoryPhotoKey(email));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.dataUrl === 'string' && parsed.dataUrl.startsWith('data:image/')) {
      return {
        dataUrl: parsed.dataUrl,
        name: String(parsed.name || 'payment_screenshot.jpg'),
        bytes: Number(parsed.bytes) || 0,
        savedAt: Number(parsed.savedAt) || Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Reads an image file and gently resizes/compresses large phone screenshots
 * so uploads stay fast, clear, and reliably under server limits.
 */
async function readAndOptimizeScreenshot(
  file: File
): Promise<{ dataUrl: string; approxBytes: number; name: string }> {
  const mime = (file.type || '').toLowerCase();
  const extMatch = /\.(png|jpe?g|webp|gif|bmp|heic|heif|avif)$/i.exec(file.name || '');
  const allowedMimes = [
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/pjpeg',
    'image/x-png',
    'image/webp',
    'image/gif',
    'image/bmp',
    'image/heic',
    'image/heif',
    'image/avif',
  ];
  const isImageLike =
    allowedMimes.includes(mime) ||
    mime.startsWith('image/') ||
    ((!mime || mime === 'application/octet-stream') && Boolean(extMatch));
  if (!isImageLike) {
    throw new Error('Sirf screenshot image photo (PNG, JPG, WEBP) select karein.');
  }
  if (file.size > 25 * 1024 * 1024) {
    throw new Error('Photo size bahut bada hai. Kripya 25 MB se chhota screenshot chunein.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  // Load into Image so we can downscale very high-resolution mobile screenshots cleanly.
  // If browser decoding fails on a valid-sized file, send raw dataUrl directly to server.
  let img: HTMLImageElement;
  try {
    img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image_decode_fallback'));
      el.src = rawDataUrl;
    });
  } catch {
    if (file.size <= 3.8 * 1024 * 1024 && rawDataUrl.startsWith('data:')) {
      return { dataUrl: rawDataUrl, approxBytes: file.size, name: file.name || 'payment_screenshot.jpg' };
    }
    throw new Error('Photo read nahi hua. Kripya PNG, JPG ya WEBP screenshot chunein.');
  }

  const maxDim = 1200;
  const needsResize = img.width > maxDim || img.height > maxDim;
  const isStandardFastType =
    (mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/png' || mime === 'image/webp') &&
    !needsResize &&
    file.size <= 350 * 1024;
  if (isStandardFastType) {
    return { dataUrl: rawDataUrl, approxBytes: file.size, name: file.name || 'payment_screenshot.jpg' };
  }

  const scale = needsResize ? Math.min(maxDim / img.width, maxDim / img.height) : 1;
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: rawDataUrl, approxBytes: file.size, name: file.name || 'payment_screenshot.jpg' };
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let quality = 0.82;
  let optimized = canvas.toDataURL('image/jpeg', quality);
  let approxBytes = Math.round((optimized.length * 3) / 4);
  while (approxBytes > MAX_CLIENT_BYTES && quality > 0.45) {
    quality -= 0.12;
    optimized = canvas.toDataURL('image/jpeg', quality);
    approxBytes = Math.round((optimized.length * 3) / 4);
  }
  if (approxBytes > MAX_CLIENT_BYTES) {
    throw new Error('Screenshot size compress hone ke baad bhi 4 MB se bada hai. Chhota image chunein.');
  }
  const baseName = (file.name || 'payment_screenshot').replace(/\.[a-z0-9]+$/i, '');
  return { dataUrl: optimized, approxBytes, name: `${baseName}.jpg` };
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
  const [amountInr, setAmountInr] = useState(100);
  const [validityDays, setValidityDays] = useState(30);
  const [notifyEmail, setNotifyEmail] = useState(DEFAULT_NOTIFY_EMAIL);
  const [smtpConfigured, setSmtpConfigured] = useState(false);

  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string>('');
  const [screenshotName, setScreenshotName] = useState<string>('');
  const [screenshotBytes, setScreenshotBytes] = useState<number>(0);
  const [processingFile, setProcessingFile] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [verifySecondsLeft, setVerifySecondsLeft] = useState(60);
  const [checking, setChecking] = useState(false);
  const [pending, setPending] = useState<PendingSession | null>(null);
  const approvedTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!submitting) {
      setVerifySecondsLeft(60);
      return;
    }
    setVerifySecondsLeft(60);
    const id = window.setInterval(() => {
      setVerifySecondsLeft((prev) => (prev > 1 ? prev - 1 : 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [submitting]);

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
      setStep('pending');
    } else {
      setPending(null);
      const memPhoto = loadReceiptFromMemory(user.email);
      if (memPhoto) {
        setScreenshotDataUrl(memPhoto.dataUrl);
        setScreenshotName(memPhoto.name);
        setScreenshotBytes(memPhoto.bytes);
      } else {
        setScreenshotDataUrl('');
        setScreenshotName('');
        setScreenshotBytes(0);
      }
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
      }, 300);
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
          setError('Previous verification session expired. Please upload your screenshot again.');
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
          triggerUnlock(data.expiresAt ?? null, data.decidedAt ?? null, data.utr ?? pending.utr ?? null);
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

  // Check account-level approval immediately & periodically across all steps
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

  const submitScreenshotData = useCallback(
    async (dataUrl: string, fileName: string) => {
      setError('');
      setSubmitting(true);
      const controller = new AbortController();
      const abortTimer = window.setTimeout(() => controller.abort(), 65000);
      const payload = JSON.stringify({
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        screenshotDataUrl: dataUrl,
        screenshotName: fileName,
      });
      try {
        let res: Response | null = null;
        let lastFetchErr: unknown = null;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            res = await fetch('/api/payments/submit', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: payload,
            });
            if (attempt === 0 && (res.status === 502 || res.status === 503 || res.status === 504)) {
              await new Promise((r) => window.setTimeout(r, 700));
              continue;
            }
            break;
          } catch (fetchErr) {
            lastFetchErr = fetchErr;
            if (fetchErr instanceof DOMException && fetchErr.name === 'AbortError') {
              throw fetchErr;
            }
            if (attempt === 0) {
              await new Promise((r) => window.setTimeout(r, 700));
              continue;
            }
          }
        }
        if (!res) {
          throw lastFetchErr instanceof Error ? lastFetchErr : new Error('Network error');
        }
        const rawText = await res.text();
        let data: Record<string, unknown> = {};
        try {
          data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
        } catch {
          data = {};
        }
        if (!res.ok) {
          setError(
            typeof data?.error === 'string' && data.error
              ? data.error
              : `Verification request error (${res.status}). Kripya clear receipt photo select karein.`
          );
          return;
        }
        const verificationObj = (data?.verification || {}) as Record<string, unknown>;
        if (data?.alreadyApproved || (data?.autoApproved && data?.status === 'approved')) {
          saveReceiptToMemory(user.email, null);
          triggerUnlock(
            (data.expiresAt as number | null) ?? null,
            (data.approvedAt as number | null) ?? null,
            (data.utr as string | null) ?? null
          );
          return;
        }

        if (data?.status === 'rejected') {
          savePendingSession(user.email, null);
          setPending(null);
          setError(
            verificationObj?.reason
              ? String(verificationObj.reason)
              : `Yeh screenshot rules (asli receipt, sahi QR payee, ₹${amountInr} aur pichhle 1 mahine ke andar ki date) se match nahi hua.`
          );
          setStep('rejected');
          return;
        }

        const nextPending: PendingSession = {
          requestId: String(data.requestId),
          pollToken: String(data.pollToken),
          screenshotName: String(data.screenshotName || fileName || 'payment_screenshot.jpg'),
          hasScreenshot: Boolean(data.hasScreenshot ?? true),
          utr: data.utr ? String(data.utr) : undefined,
          amountInr: Number(data.amountInr) || amountInr,
          notifyEmail: String(data.notifyEmail || notifyEmail),
          emailSent: Boolean(data.emailSent),
          smtpConfigured: Boolean(data.smtpConfigured),
          verificationReason: verificationObj?.reason ? String(verificationObj.reason) : null,
        };
        setPending(nextPending);
        savePendingSession(user.email, nextPending);
        setStep('pending');
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setError('1 minute me verification poora nahi hua. Internet check karke Verify dobara click karein.');
        } else {
          setError('Connection problem. Internet check karke dobara try karein.');
        }
      } finally {
        window.clearTimeout(abortTimer);
        setSubmitting(false);
      }
    },
    [amountInr, notifyEmail, triggerUnlock, user.email, user.id, user.name]
  );

  const handleSelectFile = async (file: File | null | undefined) => {
    if (!file) return;
    setError('');
    setPending(null);
    setProcessingFile(true);
    setStep('screenshot');
    let optimized: { dataUrl: string; approxBytes: number; name: string } | null = null;
    try {
      optimized = await readAndOptimizeScreenshot(file);
      // Save photo straight into website memory (saving = uploaded)
      saveReceiptToMemory(user.email, {
        dataUrl: optimized.dataUrl,
        name: optimized.name,
        bytes: optimized.approxBytes,
        savedAt: Date.now(),
      });
      setScreenshotDataUrl(optimized.dataUrl);
      setScreenshotName(optimized.name);
      setScreenshotBytes(optimized.approxBytes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load screenshot.');
      setProcessingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    } finally {
      setProcessingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
    if (optimized) {
      await submitScreenshotData(optimized.dataUrl, optimized.name);
    }
  };

  const handleScreenshotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!screenshotDataUrl) {
      setError('Kripya pehle payment ka screenshot photo upload karein.');
      return;
    }
    await submitScreenshotData(screenshotDataUrl, screenshotName);
  };
  // Unused catch/finally block removed cleanly (handled inside submitScreenshotData)

  const stepIndex = step === 'qr' ? 0 : step === 'screenshot' ? 1 : 2;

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
            { label: '2. Screenshot', icon: ImagePlus },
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
          {/* Shared one-click file input accessible from QR, Screenshot, and Rejected screens */}
          <input
            id="draftline-screenshot-input"
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => void handleSelectFile(e.target.files?.[0])}
          />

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
                    poora ho gaya hai. Agle {validityDays} din ke liye dobara ₹{amountInr} pay karke naya payment screenshot upload karein.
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
                Payment ke baad receipt ka <strong className="text-[#E2E8F0]">Screenshot Photo</strong> lein aur next step me upload karein.
              </p>

              {error && (
                <div className="px-2.5 py-2 rounded-[2px] bg-[#7F1D1D]/60 border border-[#EF4444]/60 text-[11px] text-[#FECACA] flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <label
                htmlFor="draftline-screenshot-input"
                className="w-full py-2.5 rounded-[2px] bg-[#16A34A] hover:bg-[#15803D] text-white text-[12.5px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <ImagePlus className="w-4 h-4" />
                <span>One-Click Upload ₹{amountInr} Screenshot &amp; Open</span>
              </label>
            </>
          )}

          {step === 'screenshot' && (
            <form onSubmit={handleScreenshotSubmit} className="flex flex-col gap-3">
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
                  Upload ₹{amountInr} Payment Screenshot
                </h3>
                <p className="mt-1 text-[10.5px] text-[#94A3B8] leading-snug">
                  <strong className="text-[#CBD5E1]">Pichhle 1 mahine (30 din) ke andar</strong> ka PhonePe / GPay / Paytm receipt select karein — photo website memory me save hote hi verify hoga (1 minute tak wait time) aur <strong className="text-[#4ADE80]">verify hote hi website open</strong> ho jayegi.
                </p>
              </div>

              {!screenshotDataUrl ? (
                <label
                  htmlFor="draftline-screenshot-input"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    void handleSelectFile(e.dataTransfer.files?.[0]);
                  }}
                  className={`w-full py-7 px-4 rounded-[3px] border-2 border-dashed flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition-colors ${
                    processingFile ? 'pointer-events-none opacity-80' : ''
                  } ${
                    isDragging
                      ? 'border-[#38BDF8] bg-[#0EA5E9]/15 text-white'
                      : 'border-[#475569] hover:border-[#38BDF8] bg-[#161B22] hover:bg-[#1E2631] text-[#CBD5E1]'
                  }`}
                >
                  {processingFile ? (
                    <>
                      <Loader2 className="w-6 h-6 animate-spin text-[#38BDF8]" />
                      <span className="text-[12px]">Photo ready ho raha hai...</span>
                    </>
                  ) : (
                    <>
                      <div className="w-11 h-11 rounded-full bg-[#0EA5E9]/15 border border-[#0EA5E9]/40 flex items-center justify-center text-[#38BDF8]">
                        <Upload className="w-5 h-5" />
                      </div>
                      <div className="text-[12.5px] font-semibold text-white">
                        One-Click Upload Payment Screenshot
                      </div>
                      <div className="text-[10.5px] text-[#94A3B8]">
                        Tap / click karein (PNG, JPG, WEBP ya phone gallery photo)
                      </div>
                    </>
                  )}
                </label>
              ) : (
                <div className="rounded-[3px] bg-[#161B22] border border-[#38BDF8]/50 p-2.5 flex flex-col gap-2">
                  <div className="w-full max-h-[240px] rounded-[2px] overflow-hidden bg-[#0B1120] border border-[#334155] flex items-center justify-center">
                    <img
                      src={screenshotDataUrl}
                      alt="Uploaded payment screenshot preview"
                      className="max-w-full max-h-[240px] w-auto h-auto object-contain block"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <div className="min-w-0">
                      <div className="text-white font-medium truncate">{screenshotName}</div>
                      <div className="text-[#94A3B8]">{formatFileSize(screenshotBytes)}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <label
                        htmlFor="draftline-screenshot-input"
                        className="px-2 py-1 rounded-[2px] bg-[#2B333E] hover:bg-[#3B4656] border border-[#475569] text-[#E2E8F0] cursor-pointer"
                      >
                        Change
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          saveReceiptToMemory(user.email, null);
                          setScreenshotDataUrl('');
                          setScreenshotName('');
                          setScreenshotBytes(0);
                        }}
                        title="Remove screenshot"
                        className="p-1 rounded-[2px] bg-[#2B333E] hover:bg-[#7F1D1D] border border-[#475569] text-[#FCA5A5] hover:text-white cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {error && (
                <div className="px-2.5 py-2 rounded-[2px] bg-[#7F1D1D]/60 border border-[#EF4444]/60 text-[11px] text-[#FECACA] flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || processingFile || !screenshotDataUrl}
                className="relative overflow-hidden w-full py-2.5 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-75 text-white text-[12.5px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                {submitting && (
                  <span
                    className="pointer-events-none absolute inset-y-0 left-0 bg-[#38BDF8]/30 transition-all duration-1000 ease-linear"
                    style={{ width: `${Math.min(100, ((61 - verifySecondsLeft) / 60) * 100)}%` }}
                  />
                )}
                <span className="relative inline-flex items-center gap-1.5">
                  {submitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Verifying Screenshot... ({verifySecondsLeft}s)</span>
                    </>
                  ) : (
                    <>
                      <Mail className="w-3.5 h-3.5" />
                      <span>Verify &amp; Open Website</span>
                    </>
                  )}
                </span>
              </button>
            </form>
          )}

          {step === 'pending' && pending && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col items-center text-center py-1.5">
                <div className="w-11 h-11 rounded-full bg-[#0EA5E9]/15 border border-[#0EA5E9]/50 flex items-center justify-center text-[#38BDF8] mb-2">
                  <Clock className="w-5 h-5 animate-pulse" />
                </div>
                <h3 className="text-[13.5px] font-semibold text-white">
                  Waiting for Payment Confirmation
                </h3>
                <p className="mt-1 text-[11px] text-[#94A3B8] leading-snug">
                  Jaise hi <strong className="text-[#E2E8F0]">{pending.notifyEmail}</strong> par aaye email me{' '}
                  <strong className="text-[#4ADE80]">Confirm Payment</strong> button click hoga, website apne aap open ho jayegi.
                </p>
              </div>

              {screenshotDataUrl && (
                <div className="w-full max-h-[170px] rounded-[2px] overflow-hidden bg-[#0B1120] border border-[#334155] flex items-center justify-center">
                  <img
                    src={screenshotDataUrl}
                    alt="Submitted payment screenshot"
                    className="max-w-full max-h-[170px] w-auto h-auto object-contain block"
                  />
                </div>
              )}

              <div className="rounded-[2px] bg-[#161B22] border border-[#334155] divide-y divide-[#2B333E] text-[11.5px]">
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-[#94A3B8]">Screenshot</span>
                  <span className="font-medium text-[#FDE047] truncate">
                    {pending.screenshotName || 'Uploaded'}
                  </span>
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

              {pending.verificationReason && (
                <div className="px-2.5 py-2 rounded-[2px] bg-[#1E3A5F]/50 border border-[#38BDF8]/40 text-[10.5px] text-[#BAE6FD] leading-snug">
                  <strong>Auto-Check Result:</strong> {pending.verificationReason}
                </div>
              )}

              {pending.emailSent ? (
                <div className="px-2.5 py-2 rounded-[2px] bg-[#14532D]/40 border border-[#22C55E]/50 text-[10.5px] text-[#BBF7D0] leading-snug">
                  Screenshot photo aur <strong>Confirm Payment</strong> button wala email{' '}
                  <strong>{pending.notifyEmail}</strong> par bhej diya gaya hai.
                </div>
              ) : (
                <div className="px-2.5 py-2 rounded-[2px] bg-[#78350F]/40 border border-[#F59E0B]/50 text-[10.5px] text-[#FDE68A] leading-snug">
                  {pending.smtpConfigured || smtpConfigured
                    ? 'Screenshot save ho gaya hai, lekin email deliver nahi hua. Owner apne registered device se review karke Confirm karenge.'
                    : `Screenshot save ho gaya hai. ${pending.notifyEmail} par automatic email bhejne ke liye server settings me SMTP_HOST, SMTP_USER aur SMTP_PASS add karein. Tab tak owner apne registered device se review karke Confirm karenge.`}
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
                    setStep('screenshot');
                  }}
                  className="px-3 py-2 rounded-[2px] bg-[#1B2129] hover:bg-[#2B333E] border border-[#334155] text-[11px] text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  Change Photo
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
                  Receipt Details Mismatch
                </h3>
                <p className="mt-1 text-[11px] text-[#FECACA] leading-snug">
                  {error ||
                    `Kripya asli, bina edit kiya hua, sahi QR code aur pichhle 1 mahine (30 din) ke andar ka ₹${amountInr} receipt photo select karein.`}
                </p>
              </div>
              <label
                htmlFor="draftline-screenshot-input"
                className="w-full py-2.5 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[12px] font-semibold cursor-pointer text-center"
              >
                Choose Clear Receipt &amp; Verify
              </label>
            </div>
          )}

          {/* Footer: Owner Verify (only on owner device) + Legal */}
          <div className="pt-2 border-t border-[#334155] flex flex-col gap-2">
            {onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="mx-auto inline-flex items-center gap-1 text-[10.5px] text-[#94A3B8] hover:text-[#38BDF8] cursor-pointer"
              >
                <ShieldCheck className="w-3 h-3" />
                <span>Owner Verify Panel</span>
              </button>
            )}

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
