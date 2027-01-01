import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { exportToDXF, exportToSVG, importFromDXF, triggerDownload } from './cad/dxf';
import { exportDocumentToPDF, type PdfExportOptions } from './cad/pdf';
import { arrayEntitiesRect, createId, explodeEntity, getUnitDimDefaults, joinLinesToPolyline, parseCoordinateInput, translateEntity } from './cad/geometry';
import { createHistory, pushHistory, redoHistory, undoHistory, type HistoryState } from './cad/history';
import { CAD_TEMPLATES, buildBlankTemplate } from './cad/templates';
import type {
  BlockId,
  CadDocument,
  CadEntity,
  CadLayer,
  CommandLogEntry,
  CommandOption,
  DraftingSettings,
  DrawingUnit,
  LineEntity,
  Point2D,
  ToolId,
} from './cad/types';
import {
  getUserDocStorageKey,
  hasLocalAccounts,
  logoutLocalAccount,
  type LocalUser,
} from './auth/localAuth';
import { AdminPaymentsModal, type AdminPaymentItem } from './components/AdminPaymentsModal';
import { AuthModal, type AuthTab } from './components/AuthModal';
import { CadCanvas, type CadCanvasHandle } from './components/CadCanvas';
import { CommandBar, type CommandBarHandle } from './components/CommandBar';
import { RightInspector, type InspectorTab } from './components/RightInspector';
import { DimStyleModal } from './components/DimStyleModal';
import { LegalModal, type LegalTab } from './components/LegalModal';
import { PaymentGateModal } from './components/PaymentGateModal';
import { SaveDrawingModal, type ComputerSaveFormat } from './components/SaveDrawingModal';
import { SavedLibraryModal } from './components/SavedLibraryModal';
import { TopRibbon } from './components/TopRibbon';
import {
  countUserLibrary,
  getActiveSavedLink,
  sanitizeFileName,
  setActiveSavedLink,
  type SavedDrawing,
} from './cad/library';

const DIM_STYLE_KEY = 'draftline_cad_dimstyle_v5';

const DEFAULT_DIM_STYLE: DraftingSettings['dimStyle'] = {
  fontFamily: 'IBM Plex Mono',
  fontSizePx: 13,
  fontWeight: 'bold',
  precision: 0,
  showUnit: false,
  arrowStyle: 'arrow',
  arrowSize: 11,
  textColor: '',
  lineColor: '#FFFFFF',
  extColor: '',
  showBox: false,
  extOffset: 2,
  extExtend: 5,
  scaleFactor: 1000 / 23,
  suppressTrailingZeros: true,
};

function loadSavedDimStyle(): DraftingSettings['dimStyle'] {
  try {
    const raw = localStorage.getItem(DIM_STYLE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DraftingSettings['dimStyle']>;
      if (parsed && typeof parsed === 'object') {
        return { ...DEFAULT_DIM_STYLE, ...parsed };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_DIM_STYLE };
}

const DEFAULT_SETTINGS: DraftingSettings = {
  showGrid: true,
  gridSnap: false,
  ortho: false,
  polar: true,
  osnap: true,
  showLineWeight: true,
  dynamicInput: false,
  autoDimension: false,
  dimClickMode: '3point',
  dimStyle: loadSavedDimStyle(),
  paperLight: false,
  osnapModes: {
    endpoint: true,
    midpoint: true,
    center: true,
    quadrant: true,
    intersection: true,
    perpendicular: true,
  },
  polarAngleDeg: 45,
  polygonSides: 6,
  offsetDistance: 20,
  filletRadius: 10,
  chamferDistance: 10,
  arrayRows: 2,
  arrayCols: 3,
  arraySpacingX: 80,
  arraySpacingY: 80,
  textHeight: 16,
  hatchPattern: 'ansi31',
  hatchSpacing: 3.5,
  hatchDashStyle: 'solid',
  activeLineType: 'continuous',
};

function loadDocumentForUser(user: LocalUser | null): CadDocument {
  try {
    const raw = localStorage.getItem(getUserDocStorageKey(user));
    if (raw) {
      const parsed = JSON.parse(raw) as CadDocument;
      if (parsed && Array.isArray(parsed.entities) && Array.isArray(parsed.layers) && parsed.layers.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback to default architectural template
  }
  return buildBlankTemplate();
}

function getVerifiedPayKey(email: string): string {
  return `draftline_pay_verified_v1_${email.trim().toLowerCase()}`;
}

interface VerifiedPaymentRecord {
  utr?: string | null;
  approvedAt: number;
  expiresAt: number;
}

function readVerifiedPayment(email: string): VerifiedPaymentRecord | null {
  try {
    const raw = localStorage.getItem(getVerifiedPayKey(email));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VerifiedPaymentRecord>;
    if (typeof parsed.expiresAt === 'number' && Number.isFinite(parsed.expiresAt)) {
      return {
        utr: typeof parsed.utr === 'string' && parsed.utr ? parsed.utr : null,
        approvedAt:
          typeof parsed.approvedAt === 'number' && Number.isFinite(parsed.approvedAt)
            ? parsed.approvedAt
            : parsed.expiresAt - 30 * 24 * 60 * 60 * 1000,
        expiresAt: parsed.expiresAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function saveVerifiedPayment(email: string, rec: VerifiedPaymentRecord | null): void {
  try {
    const key = getVerifiedPayKey(email);
    if (!rec) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(rec));
  } catch {
    // ignore storage errors
  }
}

function clearPendingPaySession(email: string): void {
  try {
    sessionStorage.removeItem(`draftline_pay_pending_${email.trim().toLowerCase()}`);
  } catch {
    // ignore storage errors
  }
}

export default function App() {
  // Always require explicit Login / Register on fresh open so the front auth card is always shown
  // (all registered accounts, drafts, and saved folders remain safely preserved).
  const [currentUser, setCurrentUser] = useState<LocalUser | null>(null);
  const [paymentApproved, setPaymentApproved] = useState(false);
  const [paymentLifetimeFree, setPaymentLifetimeFree] = useState(false);
  const [ownerToken, setOwnerToken] = useState<string | null>(null);
  const [paymentUtr, setPaymentUtr] = useState<string | null>(null);
  const [paymentApprovedAt, setPaymentApprovedAt] = useState<number | null>(null);
  const [paymentExpiresAt, setPaymentExpiresAt] = useState<number | null>(null);
  const [paymentExpired, setPaymentExpired] = useState(false);
  const [checkingPaymentAccess, setCheckingPaymentAccess] = useState(false);
  const [canOpenAdminPanel, setCanOpenAdminPanel] = useState(false);
  const [adminSetupRequired, setAdminSetupRequired] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('admin') === '1';
    } catch {
      return false;
    }
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authTab, setAuthTab] = useState<AuthTab>(() => (hasLocalAccounts() ? 'login' : 'register'));
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab>('about');
  const [history, setHistory] = useState<HistoryState>(() => createHistory(buildBlankTemplate()));
  const doc = history.present;

  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [activeBlock, setActiveBlock] = useState<BlockId>('door_single');
  const [circleMode, setCircleMode] = useState<'radius' | 'diameter' | '2p'>('radius');
  const [dimRadiusMode, setDimRadiusMode] = useState<'radius' | 'diameter'>('radius');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [clipboard, setClipboard] = useState<CadEntity[]>([]);
  const [settings, setSettings] = useState<DraftingSettings>(DEFAULT_SETTINGS);
  const [showInspector, setShowInspector] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('properties');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [libraryModalOpen, setLibraryModalOpen] = useState(false);
  const [dimStyleModalOpen, setDimStyleModalOpen] = useState(false);
  const [currentSavedId, setCurrentSavedId] = useState<string | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [prompt, setPrompt] = useState('Type a command');
  const [promptOptions, setPromptOptions] = useState<CommandOption[]>([]);
  const [cmdLog, setCmdLog] = useState<CommandLogEntry[]>([
    {
      id: createId('lg'),
      kind: 'info',
      text: 'DraftLine CAD workspace ready. Commands: L, PL, REC, C, A, POL, H, T, M, CO, RO, MI, SC, O, TR, DIM, DRA, DDI, DI, Z, U.',
    },
    {
      id: createId('lg'),
      kind: 'info',
      text: 'Exact sizes: Click Line → type 10 + Enter | Click Rect → type 10, Tab, 20 + Enter | Click Circle → type 10 + Enter.',
    },
  ]);

  const canvasRef = useRef<CadCanvasHandle>(null);
  const commandBarRef = useRef<CommandBarHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const docEntitiesRef = useRef(doc.entities);
  docEntitiesRef.current = doc.entities;

  const handleCursorMove = useCallback((pt: Point2D, z: number) => {
    commandBarRef.current?.updateCoords(pt, z);
  }, []);

  const handlePromptChange = useCallback((nextPrompt: string, nextOptions?: CommandOption[]) => {
    setPrompt(nextPrompt);
    setPromptOptions(nextOptions ?? []);
  }, []);

  const handleOpenProperties = useCallback(() => {
    setShowInspector(true);
    setInspectorTab('properties');
  }, []);

  const addLog = useCallback((kind: CommandLogEntry['kind'], text: string) => {
    setCmdLog((prev) => [...prev.slice(-140), { id: createId('lg'), kind, text }]);
  }, []);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleAdminStateChange = useCallback(
    ({ mode, canOpenPanel }: { mode: string; canOpenPanel: boolean }) => {
      setCanOpenAdminPanel(canOpenPanel);
      setAdminSetupRequired(mode === 'unclaimed');
    },
    []
  );

  // Check whether this browser is the sole registered owner device; auto-open setup on first-time unclaimed open
  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/state', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const allowed = Boolean(data.canOpenPanel);
        const unclaimed = data.mode === 'unclaimed';
        setCanOpenAdminPanel(allowed);
        setAdminSetupRequired(unclaimed);
        if (unclaimed) {
          setAdminModalOpen(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCanOpenAdminPanel(false);
          setAdminSetupRequired(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load saved library counts whenever the active account changes
  useEffect(() => {
    if (!currentUser) {
      setSavedCount(0);
      return;
    }
    let cancelled = false;
    countUserLibrary(currentUser.id)
      .then((c) => {
        if (!cancelled) setSavedCount(c.drawings);
      })
      .catch(() => {
        if (!cancelled) setSavedCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  // Unified settings updater: keep ORTHO and POLAR mutually exclusive like standard CAD drafting
  const updateSettings = useCallback((patch: Partial<DraftingSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.ortho === true) next.polar = false;
      else if (patch.polar === true) next.ortho = false;
      if (patch.dimStyle) {
        try {
          localStorage.setItem(DIM_STYLE_KEY, JSON.stringify(next.dimStyle));
        } catch {
          // ignore storage errors
        }
      }
      return next;
    });
  }, []);

  // Track real browser Fullscreen state & re-fit canvas cleanly
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
      window.setTimeout(() => canvasRef.current?.zoomExtents(), 80);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    try {
      if (!document.fullscreenElement) {
        const el = document.documentElement;
        if (el.requestFullscreen) {
          el.requestFullscreen().catch(() => {
            // Fallback inside sandboxed iframes: maximize viewport by collapsing side palette
            setShowInspector(false);
            window.setTimeout(() => canvasRef.current?.zoomExtents(), 60);
          });
        } else {
          setShowInspector(false);
          window.setTimeout(() => canvasRef.current?.zoomExtents(), 60);
        }
      } else if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch {
      setShowInspector(false);
      window.setTimeout(() => canvasRef.current?.zoomExtents(), 60);
    }
  }, []);

  // Persist document in localStorage with debounce so drawing & selecting stay instant
  const latestDocSaveRef = useRef<{ key: string; doc: CadDocument; hasUser: boolean }>({
    key: getUserDocStorageKey(currentUser),
    doc,
    hasUser: !!currentUser,
  });
  latestDocSaveRef.current = {
    key: getUserDocStorageKey(currentUser),
    doc,
    hasUser: !!currentUser,
  };

  useEffect(() => {
    if (!currentUser) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(latestDocSaveRef.current.key, JSON.stringify(latestDocSaveRef.current.doc));
      } catch {
        // Ignore quota errors
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [currentUser, doc]);

  useEffect(() => {
    const flush = () => {
      if (!latestDocSaveRef.current.hasUser) return;
      try {
        localStorage.setItem(latestDocSaveRef.current.key, JSON.stringify(latestDocSaveRef.current.doc));
      } catch {
        // Ignore quota errors
      }
    };
    window.addEventListener('beforeunload', flush);
    return () => window.removeEventListener('beforeunload', flush);
  }, []);

  const handleOpenAuth = useCallback(
    (tab: AuthTab) => {
      setAuthTab(tab);
      if (currentUser) setAuthModalOpen(true);
    },
    [currentUser]
  );

  const lockedNoop = useCallback(() => {
    setAuthTab((t) => t);
  }, []);

  const authCheckSeqRef = useRef(0);

  const handleAuthSuccess = useCallback(
    (
      user: LocalUser,
      isNewAccount: boolean,
      ownerMeta?: { ownerToken: string; lifetimeFree: boolean }
    ) => {
      const seq = ++authCheckSeqRef.current;
      setCurrentUser(user);
      const nextDoc = loadDocumentForUser(user);
      const link = getActiveSavedLink(user.id);
      setCurrentSavedId(link.drawingId);
      setCurrentFolderId(link.folderId);
      setHistory(createHistory(nextDoc));
      setSelectedIds([]);
      setActiveTool('select');

      // Server-verified owner login opens the website immediately without payment
      if (ownerMeta?.ownerToken && ownerMeta?.lifetimeFree) {
        clearPendingPaySession(user.email);
        setOwnerToken(ownerMeta.ownerToken);
        setPaymentLifetimeFree(true);
        setPaymentApproved(true);
        setPaymentUtr(null);
        setPaymentApprovedAt(Date.now());
        setPaymentExpiresAt(null);
        setPaymentExpired(false);
        setCheckingPaymentAccess(false);
        addLog('info', `Signed in as Owner (${user.email}) — Free lifetime access enabled.`);
        window.setTimeout(() => canvasRef.current?.zoomExtents(), 60);
        return;
      }

      setOwnerToken(null);
      setPaymentLifetimeFree(false);
      addLog(
        'info',
        isNewAccount
          ? `Account created. Signed in as ${user.name}.`
          : `Signed in as ${user.name}.`
      );

      // Check cached 30-day verified status so confirmed users open straight into the app without seeing QR/UTR
      const cached = readVerifiedPayment(user.email);
      const hasValidCache = Boolean(cached && cached.expiresAt > Date.now());
      if (hasValidCache && cached) {
        clearPendingPaySession(user.email);
        setPaymentApproved(true);
        setPaymentUtr(cached.utr ?? null);
        setPaymentApprovedAt(cached.approvedAt);
        setPaymentExpiresAt(cached.expiresAt);
        setPaymentExpired(false);
        setCheckingPaymentAccess(false);
        window.setTimeout(() => canvasRef.current?.zoomExtents(), 60);
      } else {
        setPaymentApproved(false);
        setPaymentUtr(null);
        setPaymentApprovedAt(cached?.approvedAt ?? null);
        setPaymentExpiresAt(cached?.expiresAt ?? null);
        setPaymentExpired(Boolean(cached && cached.expiresAt <= Date.now()));
        setCheckingPaymentAccess(true);
      }

      fetch(`/api/payments/check-access?email=${encodeURIComponent(user.email)}`, {
        cache: 'no-store',
        credentials: 'same-origin',
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (authCheckSeqRef.current !== seq || !data) return;
          if (data.approved) {
            const expiresAt =
              typeof data.expiresAt === 'number'
                ? data.expiresAt
                : Date.now() + 30 * 24 * 60 * 60 * 1000;
            const approvedAt =
              typeof data.approvedAt === 'number'
                ? data.approvedAt
                : expiresAt - 30 * 24 * 60 * 60 * 1000;
            const verifiedUtr =
              typeof data.utr === 'string' && data.utr ? data.utr : cached?.utr ?? null;
            saveVerifiedPayment(user.email, { utr: verifiedUtr, approvedAt, expiresAt });
            clearPendingPaySession(user.email);
            setPaymentApproved(true);
            setPaymentUtr(verifiedUtr);
            setPaymentApprovedAt(approvedAt);
            setPaymentExpiresAt(expiresAt);
            setPaymentExpired(false);
            window.setTimeout(() => canvasRef.current?.zoomExtents(), 60);
          } else if (data.expired || data.rejected) {
            saveVerifiedPayment(user.email, null);
            setPaymentApproved(false);
            setPaymentUtr(null);
            setPaymentApprovedAt(typeof data.approvedAt === 'number' ? data.approvedAt : null);
            setPaymentExpiresAt(typeof data.expiresAt === 'number' ? data.expiresAt : null);
            setPaymentExpired(Boolean(data.expired));
          } else if (!hasValidCache) {
            setPaymentApproved(false);
            setPaymentUtr(null);
            setPaymentApprovedAt(null);
            setPaymentExpiresAt(null);
            setPaymentExpired(false);
          }
        })
        .catch(() => {
          if (authCheckSeqRef.current !== seq) return;
          if (!hasValidCache) {
            setPaymentApproved(false);
            setPaymentUtr(null);
            setPaymentApprovedAt(null);
            setPaymentExpiresAt(null);
            setPaymentExpired(false);
          }
        })
        .finally(() => {
          if (authCheckSeqRef.current === seq) {
            setCheckingPaymentAccess(false);
          }
        });
    },
    [addLog]
  );

  const handlePaymentApproved = useCallback(
    (expiresAt?: number | null, approvedAt?: number | null, verifiedUtr?: string | null) => {
      setPaymentApproved(true);
      setPaymentExpired(false);
      const resolvedExpiry =
        typeof expiresAt === 'number' ? expiresAt : Date.now() + 30 * 24 * 60 * 60 * 1000;
      const resolvedApprovedAt =
        typeof approvedAt === 'number'
          ? approvedAt
          : resolvedExpiry - 30 * 24 * 60 * 60 * 1000;
      const resolvedUtr = verifiedUtr || paymentUtr || null;
      setPaymentUtr(resolvedUtr);
      setPaymentApprovedAt(resolvedApprovedAt);
      setPaymentExpiresAt(resolvedExpiry);
      if (currentUser) {
        saveVerifiedPayment(currentUser.email, {
          utr: resolvedUtr,
          approvedAt: resolvedApprovedAt,
          expiresAt: resolvedExpiry,
        });
        clearPendingPaySession(currentUser.email);
      }
      const tillStr = new Date(resolvedExpiry).toLocaleDateString('en-IN', {
        dateStyle: 'medium',
      });
      addLog('info', `₹100 payment confirmed. Access valid for 30 days (until ${tillStr}).`);
      window.setTimeout(() => canvasRef.current?.zoomExtents(), 80);
    },
    [addLog, currentUser, paymentUtr]
  );

  // Automatically lock & show the ₹100 QR screen once the 30-day access period completes
  useEffect(() => {
    if (!currentUser || !paymentApproved || paymentLifetimeFree || !paymentExpiresAt) return;
    const checkExpiry = () => {
      if (Date.now() >= paymentExpiresAt) {
        saveVerifiedPayment(currentUser.email, null);
        setPaymentApproved(false);
        setPaymentExpired(true);
        addLog('info', '30-day access completed. Please pay ₹100 again to renew access.');
      }
    };
    const reverifyServer = () => {
      fetch(`/api/payments/check-access?email=${encodeURIComponent(currentUser.email)}`, {
        cache: 'no-store',
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data) return;
          if (data.approved) {
            const nextExpires =
              typeof data.expiresAt === 'number' ? data.expiresAt : paymentExpiresAt;
            const nextApproved =
              typeof data.approvedAt === 'number'
                ? data.approvedAt
                : paymentApprovedAt ?? nextExpires - 30 * 24 * 60 * 60 * 1000;
            saveVerifiedPayment(currentUser.email, {
              approvedAt: nextApproved,
              expiresAt: nextExpires,
            });
            setPaymentApprovedAt(nextApproved);
            setPaymentExpiresAt(nextExpires);
          } else if (data.expired || data.rejected) {
            saveVerifiedPayment(currentUser.email, null);
            setPaymentApproved(false);
            setPaymentApprovedAt(typeof data.approvedAt === 'number' ? data.approvedAt : null);
            setPaymentExpiresAt(typeof data.expiresAt === 'number' ? data.expiresAt : null);
            setPaymentExpired(Boolean(data.expired));
            if (data.expired) {
              addLog('info', '30-day access completed. Please pay ₹100 again to renew access.');
            }
          }
        })
        .catch(() => {
          // ignore transient offline error
        });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkExpiry();
        reverifyServer();
      }
    };
    checkExpiry();
    const timer = window.setInterval(checkExpiry, 15_000);
    window.addEventListener('focus', reverifyServer);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', reverifyServer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [addLog, currentUser, paymentApproved, paymentLifetimeFree, paymentApprovedAt, paymentExpiresAt]);

  const handleAdminDecisionMade = useCallback(
    (item: AdminPaymentItem) => {
      if (
        currentUser &&
        item.userEmail.toLowerCase() === currentUser.email.toLowerCase()
      ) {
        if (item.status === 'approved' && !item.isExpired) {
          handlePaymentApproved(item.expiresAt ?? null, item.decidedAt ?? null, item.utr);
        } else {
          saveVerifiedPayment(currentUser.email, null);
          setPaymentApproved(false);
          setPaymentUtr(null);
          setPaymentApprovedAt(typeof item.decidedAt === 'number' ? item.decidedAt : null);
          setPaymentExpiresAt(item.expiresAt ?? null);
          setPaymentExpired(Boolean(item.isExpired));
        }
      }
    },
    [currentUser, handlePaymentApproved]
  );

  const handleLogout = useCallback(() => {
    authCheckSeqRef.current++;
    if (ownerToken) {
      fetch('/api/auth/owner-logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ownerToken}` },
      }).catch(() => {
        // ignore network error on logout
      });
    }
    logoutLocalAccount();
    setCurrentUser(null);
    setOwnerToken(null);
    setPaymentLifetimeFree(false);
    setPaymentApproved(false);
    setPaymentUtr(null);
    setPaymentApprovedAt(null);
    setPaymentExpiresAt(null);
    setPaymentExpired(false);
    setCheckingPaymentAccess(false);
    setAuthTab(hasLocalAccounts() ? 'login' : 'register');
    setAuthModalOpen(false);
    setSaveModalOpen(false);
    setLibraryModalOpen(false);
    setCurrentSavedId(null);
    setCurrentFolderId(null);
    setSavedCount(0);
    setSelectedIds([]);
    setActiveTool('select');
    addLog('info', 'Logged out. Please login to continue.');
  }, [addLog, ownerToken]);

  const commitDoc = useCallback((next: CadDocument) => {
    setHistory((prev) => pushHistory(prev, { ...next, updatedAt: Date.now() }));
  }, []);

  const handleChangeUnit = useCallback((u: DrawingUnit) => {
    setHistory((prev) => pushHistory(prev, { ...prev.present, unit: u, updatedAt: Date.now() }));
    const defaults = getUnitDimDefaults(u);
    setSettings((prev) => {
      const next = {
        ...prev,
        dimStyle: {
          ...prev.dimStyle,
          precision: defaults.precision,
          showUnit: defaults.showUnit,
          suppressTrailingZeros: defaults.suppressTrailingZeros,
        },
      };
      try {
        localStorage.setItem(DIM_STYLE_KEY, JSON.stringify(next.dimStyle));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const handleRenameDoc = useCallback((name: string) => {
    setHistory((prev) => pushHistory(prev, { ...prev.present, name, updatedAt: Date.now() }));
  }, []);

  const handleSetActiveLayer = useCallback((layerId: string) => {
    setHistory((prev) => pushHistory(prev, { ...prev.present, activeLayerId: layerId, updatedAt: Date.now() }));
  }, []);

  const handleOpenLayersTab = useCallback(() => {
    setShowInspector(true);
    setInspectorTab('layers');
  }, []);

  const handleSelectAll = useCallback(() => {
    setSelectedIds(docEntitiesRef.current.map((e) => e.id));
  }, []);

  const handleZoomExtents = useCallback(() => canvasRef.current?.zoomExtents(), []);
  const handleZoomBy = useCallback((factor: number) => canvasRef.current?.zoomBy(factor), []);
  const handleImportClick = useCallback(() => fileInputRef.current?.click(), []);
  const handleTogglePaperLight = useCallback(() => {
    setSettings((s) => ({ ...s, paperLight: !s.paperLight }));
  }, []);
  const handleToggleInspector = useCallback(() => {
    setShowInspector((v) => !v);
    window.setTimeout(() => canvasRef.current?.zoomExtents(), 80);
  }, []);

  const handleCommitEntities = useCallback(
    (nextEntities: CadEntity[], logText?: string) => {
      setHistory((prev) =>
        pushHistory(prev, { ...prev.present, entities: nextEntities, updatedAt: Date.now() })
      );
      if (logText) addLog('info', logText);
    },
    [addLog]
  );

  const handleUpdateEntities = useCallback(
    (ids: string[], updater: (e: CadEntity) => CadEntity) => {
      const idSet = new Set(ids);
      commitDoc({
        ...doc,
        entities: doc.entities.map((e) => (idSet.has(e.id) ? updater(e) : e)),
      });
    },
    [commitDoc, doc]
  );

  const activeLayerObj = doc.layers.find((l) => l.id === doc.activeLayerId);
  const firstSelectedObj = selectedIds.length > 0 ? doc.entities.find((e) => e.id === selectedIds[0]) : undefined;
  const activeColor =
    firstSelectedObj?.color ??
    (firstSelectedObj ? doc.layers.find((l) => l.id === firstSelectedObj.layerId)?.color : undefined) ??
    activeLayerObj?.color ??
    '#FFFFFF';

  const handleApplyColor = useCallback(
    (hex: string) => {
      if (selectedIds.length > 0) {
        const idSet = new Set(selectedIds);
        commitDoc({
          ...doc,
          entities: doc.entities.map((e) => (idSet.has(e.id) ? { ...e, color: hex } : e)),
        });
        addLog('info', `Color changed to ${hex.toUpperCase()} for ${selectedIds.length} selected object(s).`);
      } else {
        commitDoc({
          ...doc,
          layers: doc.layers.map((l) => (l.id === doc.activeLayerId ? { ...l, color: hex } : l)),
        });
        addLog('info', `Drawing color set to ${hex.toUpperCase()}.`);
      }
    },
    [addLog, commitDoc, doc, selectedIds]
  );

  const handleDeleteSelection = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    const nextEntities = doc.entities.filter((e) => !set.has(e.id));
    commitDoc({ ...doc, entities: nextEntities });
    addLog('info', `Erased ${selectedIds.length} object(s).`);
    setSelectedIds([]);
  }, [addLog, commitDoc, doc, selectedIds]);

  const handleClearScreen = useCallback(() => {
    if (doc.entities.length === 0) return;
    const count = doc.entities.length;
    commitDoc({ ...doc, entities: [] });
    setSelectedIds([]);
    addLog('info', `Cleared screen (${count} object(s) deleted). Press Ctrl+Z to undo.`);
  }, [addLog, commitDoc, doc]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    const shift = doc.gridSpacing || 20;
    const copies = doc.entities
      .filter((e) => set.has(e.id))
      .map((e) => translateEntity(e, shift, -shift, createId('cp')));
    commitDoc({ ...doc, entities: [...doc.entities, ...copies] });
    setSelectedIds(copies.map((c) => c.id));
    addLog('info', `Copied ${copies.length} object(s).`);
  }, [addLog, commitDoc, doc, selectedIds]);

  const handleCopyClipboard = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    const picked = doc.entities.filter((e) => set.has(e.id));
    setClipboard(picked);
    addLog('info', `Copied ${picked.length} object(s) to clipboard.`);
  }, [addLog, doc.entities, selectedIds]);

  const handleCut = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    const picked = doc.entities.filter((e) => set.has(e.id));
    setClipboard(picked);
    commitDoc({ ...doc, entities: doc.entities.filter((e) => !set.has(e.id)) });
    setSelectedIds([]);
    addLog('info', `Cut ${picked.length} object(s) to clipboard.`);
  }, [addLog, commitDoc, doc, selectedIds]);

  const handlePaste = useCallback(() => {
    if (clipboard.length === 0) return;
    const shift = doc.gridSpacing || 20;
    const clones = clipboard.map((e) => translateEntity(e, shift, -shift, createId('ps')));
    commitDoc({ ...doc, entities: [...doc.entities, ...clones] });
    setSelectedIds(clones.map((c) => c.id));
    addLog('info', `Pasted ${clones.length} object(s).`);
  }, [addLog, clipboard, commitDoc, doc]);

  const handleExplode = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    let count = 0;
    const nextEntities = doc.entities.flatMap((e) => {
      if (!set.has(e.id)) return [e];
      const parts = explodeEntity(e);
      if (parts) {
        count++;
        return parts;
      }
      return [e];
    });
    if (count > 0) {
      commitDoc({ ...doc, entities: nextEntities });
      setSelectedIds([]);
      addLog('info', `Exploded ${count} compound object(s) into lines.`);
    } else {
      addLog('info', 'Select a rectangle, polyline, or polygon to explode.');
    }
  }, [addLog, commitDoc, doc, selectedIds]);

  const handleJoin = useCallback(() => {
    if (selectedIds.length < 2) {
      addLog('info', 'Select 2 or more connected lines to join.');
      return;
    }
    const set = new Set(selectedIds);
    const lines = doc.entities.filter((e): e is LineEntity => set.has(e.id) && e.type === 'line');
    if (lines.length < 2) {
      addLog('info', 'Join works on 2 or more connected line segments.');
      return;
    }
    const joined = joinLinesToPolyline(lines);
    if (!joined) return;
    const removeIds = new Set(lines.map((l) => l.id));
    const nextEntities = [...doc.entities.filter((e) => !removeIds.has(e.id)), joined];
    commitDoc({ ...doc, entities: nextEntities });
    setSelectedIds([joined.id]);
    addLog('info', `Joined ${lines.length} lines into a polyline.`);
  }, [addLog, commitDoc, doc, selectedIds]);

  const handleArrayRect = useCallback(() => {
    if (selectedIds.length === 0) {
      addLog('info', 'Select object(s) first, then click Array.');
      return;
    }
    const set = new Set(selectedIds);
    const picked = doc.entities.filter((e) => set.has(e.id));
    const created = arrayEntitiesRect(
      picked,
      settings.arrayRows,
      settings.arrayCols,
      settings.arraySpacingX,
      settings.arraySpacingY
    );
    if (created.length === 0) return;
    commitDoc({ ...doc, entities: [...doc.entities, ...created] });
    addLog('info', `Array created: ${settings.arrayRows}×${settings.arrayCols} (${created.length} copies).`);
  }, [addLog, commitDoc, doc, selectedIds, settings.arrayCols, settings.arrayRows, settings.arraySpacingX, settings.arraySpacingY]);

  const handleUndo = useCallback(() => {
    setHistory((prev) => undoHistory(prev));
    setSelectedIds([]);
    addLog('info', 'Undo');
  }, [addLog]);

  const handleRedo = useCallback(() => {
    setHistory((prev) => redoHistory(prev));
    setSelectedIds([]);
    addLog('info', 'Redo');
  }, [addLog]);

  const handleAddLayer = useCallback(() => {
    const num = doc.layers.length + 1;
    const layer: CadLayer = {
      id: createId('ly'),
      name: `LAYER_${num}`,
      color: '#38BDF8',
      lineType: 'continuous',
      lineWeight: 0.25,
      visible: true,
      locked: false,
      printable: true,
    };
    commitDoc({ ...doc, layers: [...doc.layers, layer], activeLayerId: layer.id });
    addLog('info', `Created layer ${layer.name}`);
  }, [addLog, commitDoc, doc]);

  const handleUpdateLayer = useCallback(
    (layerId: string, patch: Partial<CadLayer>) => {
      commitDoc({
        ...doc,
        layers: doc.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)),
      });
    },
    [commitDoc, doc]
  );

  const handleDeleteLayer = useCallback(
    (layerId: string) => {
      if (doc.layers.length <= 1) return;
      const remaining = doc.layers.filter((l) => l.id !== layerId);
      const fallbackId = remaining[0].id;
      const nextEntities = doc.entities.map((e) => (e.layerId === layerId ? { ...e, layerId: fallbackId } : e));
      commitDoc({
        ...doc,
        layers: remaining,
        activeLayerId: doc.activeLayerId === layerId ? fallbackId : doc.activeLayerId,
        entities: nextEntities,
      });
      addLog('info', 'Layer deleted; objects moved to default layer.');
    },
    [addLog, commitDoc, doc]
  );

  const handleLoadTemplate = useCallback(
    (templateId: string) => {
      const tpl = CAD_TEMPLATES.find((t) => t.id === templateId);
      if (!tpl) return;
      const nextDoc = tpl.build();
      setHistory(createHistory(nextDoc));
      setCurrentSavedId(null);
      if (currentUser) setActiveSavedLink(currentUser.id, { drawingId: null, folderId: currentFolderId });
      setSelectedIds([]);
      setActiveTool('select');
      addLog('info', `Opened template: ${tpl.title}`);
      window.setTimeout(() => canvasRef.current?.zoomExtents(), 50);
    },
    [addLog, currentFolderId, currentUser]
  );

  const handleNewDrawing = useCallback(() => {
    const nextDoc = buildBlankTemplate();
    setHistory(createHistory(nextDoc));
    setCurrentSavedId(null);
    if (currentUser) setActiveSavedLink(currentUser.id, { drawingId: null, folderId: currentFolderId });
    setSelectedIds([]);
    setActiveTool('select');
    addLog('info', 'New blank drawing created.');
    window.setTimeout(() => canvasRef.current?.zoomExtents(), 50);
  }, [addLog, currentFolderId, currentUser]);

  const handleExportDXF = useCallback(() => {
    const safeName = doc.name.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase() || 'drawing';
    triggerDownload(exportToDXF(doc), `${safeName}.dxf`, 'application/dxf');
    addLog('info', `Exported ${safeName}.dxf`);
  }, [addLog, doc]);

  const handleExportSVG = useCallback(() => {
    const safeName = doc.name.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase() || 'drawing';
    triggerDownload(exportToSVG(doc, settings.paperLight), `${safeName}.svg`, 'image/svg+xml;charset=utf-8');
    addLog('info', `Exported ${safeName}.svg`);
  }, [addLog, doc, settings.paperLight]);

  const handleExportPNG = useCallback(() => {
    const dataUrl = canvasRef.current?.exportPngDataUrl();
    if (!dataUrl) return;
    const safeName = doc.name.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase() || 'drawing';
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${safeName}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    addLog('info', `Plotted ${safeName}.png`);
  }, [addLog, doc.name]);

  const handleExportPDF = useCallback(
    (options?: PdfExportOptions) => {
      const size = options?.paperSize ?? 'a4';
      const orient = options?.orientation ?? 'landscape';
      try {
        const filename = exportDocumentToPDF(doc, settings, { paperSize: size, orientation: orient });
        const msg = `Downloaded ${filename} (${size.toUpperCase()} ${orient})`;
        addLog('info', msg);
        showToast(`PDF downloaded: ${filename}`);
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'PDF export failed';
        addLog('error', `PDF download failed: ${reason}`);
        showToast('PDF download failed — please try again');
      }
    },
    [addLog, doc, settings, showToast]
  );

  const handleExportJSON = useCallback(() => {
    const safeName = doc.name.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase() || 'drawing';
    triggerDownload(JSON.stringify(doc, null, 2), `${safeName}.json`, 'application/json');
    addLog('info', `Saved ${safeName}.json`);
  }, [addLog, doc]);

  const handleOpenSaveModal = useCallback(() => {
    if (!currentUser) return;
    setSaveModalOpen(true);
  }, [currentUser]);

  const handleOpenLibraryModal = useCallback(() => {
    if (!currentUser) return;
    setLibraryModalOpen(true);
  }, [currentUser]);

  const handleOpenDimStyle = useCallback(() => {
    if (!currentUser) return;
    setDimStyleModalOpen(true);
  }, [currentUser]);

  const handleDrawingSaved = useCallback(
    (record: SavedDrawing | null, savedName: string, computerFormat: ComputerSaveFormat | null) => {
      const updatedDoc: CadDocument = { ...doc, name: savedName, updatedAt: Date.now() };
      if (savedName !== doc.name) {
        setHistory((prev) => pushHistory(prev, { ...prev.present, name: savedName, updatedAt: Date.now() }));
      }
      if (record) {
        setCurrentSavedId(record.id);
        setCurrentFolderId(record.folderId);
        if (currentUser) {
          countUserLibrary(currentUser.id)
            .then((c) => setSavedCount(c.drawings))
            .catch(() => undefined);
        }
      }

      if (computerFormat) {
        const safe = sanitizeFileName(savedName);
        if (computerFormat === 'json') {
          triggerDownload(JSON.stringify(updatedDoc, null, 2), `${safe}.json`, 'application/json');
        } else if (computerFormat === 'dxf') {
          triggerDownload(exportToDXF(updatedDoc), `${safe}.dxf`, 'application/dxf');
        } else if (computerFormat === 'svg') {
          triggerDownload(exportToSVG(updatedDoc, settings.paperLight), `${safe}.svg`, 'image/svg+xml;charset=utf-8');
        } else if (computerFormat === 'pdf_a4') {
          exportDocumentToPDF(updatedDoc, settings, { paperSize: 'a4', orientation: 'landscape' });
        } else if (computerFormat === 'pdf_a3') {
          exportDocumentToPDF(updatedDoc, settings, { paperSize: 'a3', orientation: 'landscape' });
        } else if (computerFormat === 'png') {
          const dataUrl = canvasRef.current?.exportPngDataUrl();
          if (dataUrl) {
            const a = document.createElement('a');
            a.href = dataUrl;
            a.download = `${safe}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
          }
        }
      }

      const formatLabel = computerFormat ? computerFormat.replace('_', ' ').toUpperCase() : '';
      if (record && computerFormat) {
        const msg = `Saved "${savedName}" in Website + Downloaded ${formatLabel}`;
        addLog('info', msg);
        showToast(msg);
      } else if (record) {
        const msg = `Saved "${savedName}" in My Files`;
        addLog('info', msg);
        showToast(msg);
      } else if (computerFormat) {
        const msg = `Downloaded "${savedName}" (${formatLabel}) to Computer`;
        addLog('info', msg);
        showToast(msg);
      }
    },
    [addLog, currentUser, doc, settings, showToast]
  );

  const handleOpenSavedDrawing = useCallback(
    (drawing: SavedDrawing) => {
      const cloned: CadDocument = JSON.parse(JSON.stringify(drawing.doc));
      setHistory(createHistory(cloned));
      setCurrentSavedId(drawing.id);
      setCurrentFolderId(drawing.folderId);
      if (currentUser) {
        setActiveSavedLink(currentUser.id, { drawingId: drawing.id, folderId: drawing.folderId });
      }
      setSelectedIds([]);
      setActiveTool('select');
      const msg = `Opened "${drawing.name}" for editing`;
      addLog('info', msg);
      showToast(msg);
      window.setTimeout(() => canvasRef.current?.zoomExtents(), 60);
    },
    [addLog, currentUser, showToast]
  );

  const handleLibraryChange = useCallback(
    (counts: { drawings: number; folders: number }) => {
      setSavedCount(counts.drawings);
    },
    []
  );

  const handleFileImport = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        let nextDoc: CadDocument;
        if (file.name.toLowerCase().endsWith('.dxf')) {
          nextDoc = importFromDXF(text, file.name);
        } else {
          const parsed = JSON.parse(text) as CadDocument;
          if (!parsed.layers || !parsed.entities) throw new Error('Invalid CAD project file');
          nextDoc = parsed;
        }
        setHistory(createHistory(nextDoc));
        setCurrentSavedId(null);
        if (currentUser) setActiveSavedLink(currentUser.id, { drawingId: null, folderId: currentFolderId });
        setSelectedIds([]);
        setActiveTool('select');
        addLog('info', `Opened ${file.name} (${nextDoc.entities.length} objects)`);
        window.setTimeout(() => canvasRef.current?.zoomExtents(), 60);
      } catch {
        addLog('error', `Could not open ${file.name}. Use a valid ASCII .dxf or .json file.`);
      }
    },
    [addLog, currentFolderId, currentUser]
  );

  // Handle clickable command line bracket options ([Undo], [Close], [Dimensions], [Diameter], [Radius])
  const handleTriggerOption = useCallback(
    (key: string) => {
      const upper = key.toUpperCase();
      if (upper === 'U' && (activeTool === 'line' || activeTool === 'polyline')) {
        canvasRef.current?.undoLastSegment();
        addLog('info', 'Last segment undone.');
        return;
      }
      if (upper === 'C' && activeTool === 'polyline') {
        canvasRef.current?.finishActive(true);
        return;
      }
      if (upper === 'D' && activeTool === 'circle') {
        setCircleMode('diameter');
        addLog('info', 'CIRCLE mode switched to Center, Diameter.');
        return;
      }
      if (upper === 'R' && activeTool === 'circle') {
        setCircleMode('radius');
        addLog('info', 'CIRCLE mode switched to Center, Radius.');
        return;
      }
      if (upper === 'D' && activeTool === 'rect') {
        addLog('info', 'RECTANG Dimensions: type Width, press Tab (or comma), type Height, then Enter.');
        return;
      }
    },
    [activeTool, addLog]
  );

  // CAD Command Line interpreter
  const handleSubmitCommand = useCallback(
    (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed) {
        canvasRef.current?.finishActive(false);
        return;
      }

      addLog('command', `> ${trimmed}`);
      const upper = trimmed.toUpperCase();

      // Context-sensitive sub-options
      if (upper === 'U' && (activeTool === 'line' || activeTool === 'polyline')) {
        canvasRef.current?.undoLastSegment();
        return;
      }
      if (upper === 'C' && activeTool === 'polyline') {
        canvasRef.current?.finishActive(true);
        return;
      }
      if (upper === 'D' && activeTool === 'circle') {
        setCircleMode('diameter');
        addLog('info', 'CIRCLE Specify diameter of circle:');
        return;
      }
      if (upper === 'R' && activeTool === 'circle') {
        setCircleMode('radius');
        addLog('info', 'CIRCLE Specify radius of circle:');
        return;
      }
      if (upper === 'D' && activeTool === 'rect') {
        addLog('info', 'RECTANG Type Width, press Tab, type Height, then press Enter (or type e.g. 10,20).');
        return;
      }

      // Check numeric distance / radius / angle / scale input
      if (/^-?\d*\.?\d+$/.test(trimmed)) {
        const num = Number(trimmed);
        if (canvasRef.current?.feedDistanceOrValue(num)) return;
        const base = canvasRef.current?.getLastPoint() ?? null;
        const cur = canvasRef.current?.getCursorWorld() ?? null;
        const pt = parseCoordinateInput(trimmed, base, cur);
        if (pt && canvasRef.current?.feedPoint(pt)) return;
      }

      // Quick inline exact shortcuts: "L 10", "L 10@45", "REC 10,20", "REC 10x20", "C 10", "CD 20"
      const rectInline = upper.match(/^(?:REC|RECT|RECTANG|RECTANGLE)\s+(\d*\.?\d+)\s*[,X×]\s*(\d*\.?\d+)$/);
      if (rectInline) {
        const w = Number(rectInline[1]);
        const h = Number(rectInline[2]);
        if (w > 0 && h > 0) {
          const base = canvasRef.current?.getLastPoint() ?? { x: 0, y: 0 };
          const rect: CadEntity = {
            id: createId('rc'),
            layerId: doc.activeLayerId,
            type: 'rect',
            x: base.x,
            y: base.y,
            width: w,
            height: h,
          };
          handleCommitEntities([...doc.entities, rect], `Rectangle ${w}×${h} ${doc.unit} created at (${base.x}, ${base.y}).`);
          return;
        }
      }
      const lineInline = upper.match(/^(?:L|LINE)\s+(\d*\.?\d+)(?:\s*[@<]\s*(-?\d*\.?\d+))?$/);
      if (lineInline) {
        const len = Number(lineInline[1]);
        const angDeg = lineInline[2] !== undefined ? Number(lineInline[2]) : 0;
        const rad = (angDeg * Math.PI) / 180;
        if (len > 0) {
          const base = canvasRef.current?.getLastPoint() ?? { x: 0, y: 0 };
          const line: CadEntity = {
            id: createId('ln'),
            layerId: doc.activeLayerId,
            type: 'line',
            x1: base.x,
            y1: base.y,
            x2: base.x + len * Math.cos(rad),
            y2: base.y + len * Math.sin(rad),
          };
          handleCommitEntities([...doc.entities, line], `Line ${len} ${doc.unit} @ ${angDeg}° created.`);
          return;
        }
      }
      const circleInline = upper.match(/^(?:C|CIRCLE|CD)\s+(\d*\.?\d+)$/);
      if (circleInline) {
        const val = Number(circleInline[1]);
        const isDia = upper.startsWith('CD ');
        const r = isDia ? val / 2 : val;
        if (r > 0) {
          const base = canvasRef.current?.getLastPoint() ?? { x: 0, y: 0 };
          const circle: CadEntity = {
            id: createId('ci'),
            layerId: doc.activeLayerId,
            type: 'circle',
            cx: base.x,
            cy: base.y,
            r,
          };
          handleCommitEntities([...doc.entities, circle], `Circle ${isDia ? `Ø${val}` : `R${val}`} ${doc.unit} created.`);
          return;
        }
      }

      // Check coordinate input (e.g. 100,50 | @100,0 | @120<45)
      if (trimmed.includes(',') || trimmed.includes('<')) {
        const base = canvasRef.current?.getLastPoint() ?? null;
        const cur = canvasRef.current?.getCursorWorld() ?? null;
        const pt = parseCoordinateInput(trimmed, base, cur);
        if (pt) {
          canvasRef.current?.feedPoint(pt);
          return;
        }
      }

      // Named CAD commands & aliases
      const aliasMap: Record<string, ToolId> = {
        L: 'line',
        LINE: 'line',
        PL: 'polyline',
        PLINE: 'polyline',
        POLYLINE: 'polyline',
        REC: 'rect',
        RECT: 'rect',
        RECTANG: 'rect',
        RECTANGLE: 'rect',
        C: 'circle',
        CIRCLE: 'circle',
        A: 'arc',
        ARC: 'arc',
        POL: 'polygon',
        POLYGON: 'polygon',
        EL: 'ellipse',
        ELLIPSE: 'ellipse',
        PO: 'point',
        POINT: 'point',
        T: 'text',
        TEXT: 'text',
        H: 'hatch',
        HATCH: 'hatch',
        M: 'move',
        MOVE: 'move',
        CO: 'copy',
        CP: 'copy',
        COPY: 'copy',
        RO: 'rotate',
        ROTATE: 'rotate',
        MI: 'mirror',
        MIRROR: 'mirror',
        SC: 'scale',
        SCALE: 'scale',
        O: 'offset',
        OFFSET: 'offset',
        TR: 'trim',
        TRIM: 'trim',
        DIM: 'dim_linear',
        DLI: 'dim_linear',
        DAL: 'dim_aligned',
        DIMALIGNED: 'dim_aligned',
        DAN: 'dim_angular',
        DIMANGULAR: 'dim_angular',
        LE: 'leader',
        MLEADER: 'leader',
        LEADER: 'leader',
        DR: 'dim_radius',
        DRA: 'dim_radius',
        DDI: 'dim_radius',
        DI: 'measure',
        DIST: 'measure',
        AA: 'measure_area',
        AREA: 'measure_area',
        XL: 'xline',
        XLINE: 'xline',
        RAY: 'ray',
        SPL: 'spline',
        SPLINE: 'spline',
        REVCLOUD: 'revcloud',
        EX: 'extend',
        EXTEND: 'extend',
        F: 'fillet',
        FILLET: 'fillet',
        CHA: 'chamfer',
        CHAMFER: 'chamfer',
        BR: 'break_ent',
        BREAK: 'break_ent',
        MA: 'match_prop',
        MATCHPROP: 'match_prop',
        P: 'pan',
        PAN: 'pan',
      };

      if (upper === 'DDI') setDimRadiusMode('diameter');
      if (upper === 'DRA' || upper === 'DR') setDimRadiusMode('radius');

      if (aliasMap[upper]) {
        setActiveTool(aliasMap[upper]);
        return;
      }

      // Action commands
      if (upper === 'E' || upper === 'ERASE' || upper === 'DEL' || upper === 'DELETE') {
        handleDeleteSelection();
        return;
      }
      if (upper === 'U' || upper === 'UNDO') {
        handleUndo();
        return;
      }
      if (upper === 'REDO') {
        handleRedo();
        return;
      }
      if (upper === 'X' || upper === 'EXPLODE') {
        handleExplode();
        return;
      }
      if (upper === 'J' || upper === 'JOIN') {
        handleJoin();
        return;
      }
      if (upper === 'AR' || upper === 'ARRAY') {
        handleArrayRect();
        return;
      }
      if (upper === 'CUT') {
        handleCut();
        return;
      }
      if (upper === 'PASTE') {
        handlePaste();
        return;
      }
      if (upper === 'Z' || upper === 'ZE' || upper === 'ZOOM' || upper === 'FIT') {
        canvasRef.current?.zoomExtents();
        addLog('info', 'Zoomed to extents.');
        return;
      }
      if (upper === 'ALL' || upper === 'SELECTALL') {
        setSelectedIds(doc.entities.map((e) => e.id));
        addLog('info', `Selected all ${doc.entities.length} objects.`);
        return;
      }
      if (upper === 'GRID') {
        setSettings((s) => ({ ...s, showGrid: !s.showGrid }));
        return;
      }
      if (upper === 'SNAP') {
        setSettings((s) => ({ ...s, gridSnap: !s.gridSnap }));
        return;
      }
      if (upper === 'ORTHO') {
        updateSettings({ ortho: !settings.ortho });
        return;
      }
      if (upper === 'POLAR') {
        updateSettings({ polar: !settings.polar });
        return;
      }
      if (upper === 'OSNAP') {
        updateSettings({ osnap: !settings.osnap });
        return;
      }
      if (upper === 'DYN') {
        updateSettings({ dynamicInput: !settings.dynamicInput });
        return;
      }
      if (upper === 'ADIM' || upper === 'AUTODIM') {
        updateSettings({ autoDimension: !settings.autoDimension });
        return;
      }
      if (upper === 'LA' || upper === 'LAYER') {
        setShowInspector(true);
        setInspectorTab('layers');
        return;
      }
      if (upper === 'PR' || upper === 'PROPS' || upper === 'PROPERTIES') {
        setShowInspector(true);
        setInspectorTab('properties');
        return;
      }
      if (upper === 'ESC' || upper === 'CANCEL') {
        canvasRef.current?.cancelActive();
        return;
      }
      if (upper === 'CLEAR' || upper === 'NEW') {
        handleNewDrawing();
        return;
      }
      if (upper === 'DXF') {
        handleExportDXF();
        return;
      }
      if (upper === 'SVG') {
        handleExportSVG();
        return;
      }
      if (upper === 'LOGIN' || upper === 'SIGNIN') {
        handleOpenAuth('login');
        return;
      }
      if (upper === 'REGISTER' || upper === 'SIGNUP') {
        handleOpenAuth('register');
        return;
      }
      if (upper === 'SAVE' || upper === 'QSAVE') {
        handleOpenSaveModal();
        return;
      }
      if (upper === 'FILES' || upper === 'OPEN' || upper === 'LIBRARY') {
        handleOpenLibraryModal();
        return;
      }
      if (upper === 'DIMSTYLE' || upper === 'DDIM' || upper === 'DST' || upper === 'DIMSETUP') {
        handleOpenDimStyle();
        return;
      }
      if (upper === 'LOGOUT' || upper === 'SIGNOUT') {
        handleLogout();
        return;
      }
      if (upper.startsWith('OFFSET ')) {
        const val = Number(upper.replace('OFFSET ', ''));
        if (Number.isFinite(val) && val > 0) {
          setSettings((s) => ({ ...s, offsetDistance: val }));
          setActiveTool('offset');
          addLog('info', `Offset distance set to ${val}`);
          return;
        }
      }
      if (upper.startsWith('SIDES ')) {
        const val = Math.round(Number(upper.replace('SIDES ', '')));
        if (Number.isFinite(val) && val >= 3 && val <= 24) {
          setSettings((s) => ({ ...s, polygonSides: val }));
          setActiveTool('polygon');
          addLog('info', `Polygon sides set to ${val}`);
          return;
        }
      }

      addLog('error', `Unknown command "${trimmed}". Press Enter or try L, PL, REC, C, A, M, O, TR, DIM, Z.`);
    },
    [
      activeTool,
      addLog,
      doc.activeLayerId,
      doc.entities,
      doc.unit,
      handleArrayRect,
      handleCommitEntities,
      handleCut,
      handleDeleteSelection,
      handleExplode,
      handleExportDXF,
      handleExportSVG,
      handleJoin,
      handleLogout,
      handleNewDrawing,
      handleOpenAuth,
      handleOpenDimStyle,
      handleOpenLibraryModal,
      handleOpenSaveModal,
      handlePaste,
      handleRedo,
      handleUndo,
      settings.autoDimension,
      settings.dynamicInput,
      settings.ortho,
      settings.osnap,
      settings.polar,
      updateSettings,
    ]
  );

  // Global CAD Keyboard Shortcuts (F3/F7/F8/F9/F10/F12, Ctrl+1/Z/Y/A, Esc, Del, single-key tools)
  useEffect(() => {
    if (!currentUser || !paymentApproved) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if (e.key === 'F3') {
        e.preventDefault();
        setSettings((s) => ({ ...s, osnap: !s.osnap }));
        return;
      }
      if (e.key === 'F7') {
        e.preventDefault();
        setSettings((s) => ({ ...s, showGrid: !s.showGrid }));
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        setSettings((s) => ({ ...s, ortho: !s.ortho, polar: !s.ortho ? false : s.polar }));
        return;
      }
      if (e.key === 'F9') {
        e.preventDefault();
        setSettings((s) => ({ ...s, gridSnap: !s.gridSnap }));
        return;
      }
      if (e.key === 'F10') {
        e.preventDefault();
        setSettings((s) => ({ ...s, polar: !s.polar, ortho: !s.polar ? false : s.ortho }));
        return;
      }
      if (e.key === 'F12') {
        e.preventDefault();
        setSettings((s) => ({ ...s, dynamicInput: !s.dynamicInput }));
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === '1') {
        e.preventDefault();
        setShowInspector((v) => !v);
        return;
      }

      if (e.key === 'Escape') {
        canvasRef.current?.cancelActive();
        if (inInput) (target as HTMLElement).blur();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSaveModalOpen(true);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        setLibraryModalOpen(true);
        return;
      }
      if (inInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedIds(doc.entities.map((ent) => ent.id));
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleCopyClipboard();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        handleCut();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        handlePaste();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '0') {
        e.preventDefault();
        handleToggleFullscreen();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelection();
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        canvasRef.current?.finishActive(false);
        return;
      }

      // Single-letter drafting shortcuts
      const k = e.key.toLowerCase();
      if (k === 'l') setActiveTool('line');
      else if (k === 'c') setActiveTool('circle');
      else if (k === 'r') setActiveTool('rect');
      else if (k === 'a') setActiveTool('arc');
      else if (k === 'p') setActiveTool('polyline');
      else if (k === 'm') setActiveTool('move');
      else if (k === 'o') setActiveTool('offset');
      else if (k === 't') setActiveTool('text');
      else if (k === 'h') setActiveTool('hatch');
      else if (k === 'd') setActiveTool('dim_linear');
      else if (k === 'z') canvasRef.current?.zoomExtents();
      else if (k === 'e') handleDeleteSelection();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentUser, paymentApproved, doc.entities, handleCopyClipboard, handleCut, handleDeleteSelection, handlePaste, handleRedo, handleToggleFullscreen, handleUndo]);

  const isLocked = !currentUser || !paymentApproved;

  return (
    <div className="fixed inset-0 h-screen w-screen flex flex-col overflow-hidden bg-[#212830] text-[#E2E8F0]">
      <input
        ref={fileInputRef}
        type="file"
        accept=".dxf,.json"
        className="hidden"
        onChange={handleFileImport}
      />

      <TopRibbon
        docName={doc.name}
        docUnit={doc.unit}
        onChangeUnit={isLocked ? lockedNoop : handleChangeUnit}
        onRenameDoc={isLocked ? lockedNoop : handleRenameDoc}
        activeTool={activeTool}
        onSelectTool={isLocked ? lockedNoop : setActiveTool}
        activeBlock={activeBlock}
        onSelectBlock={isLocked ? lockedNoop : setActiveBlock}
        circleMode={circleMode}
        onSetCircleMode={isLocked ? lockedNoop : setCircleMode}
        dimRadiusMode={dimRadiusMode}
        onSetDimRadiusMode={isLocked ? lockedNoop : setDimRadiusMode}
        layers={doc.layers}
        activeLayerId={doc.activeLayerId}
        onSetActiveLayer={isLocked ? lockedNoop : handleSetActiveLayer}
        onUpdateLayer={isLocked ? lockedNoop : handleUpdateLayer}
        activeColor={activeColor}
        onApplyColor={isLocked ? lockedNoop : handleApplyColor}
        onOpenLayersTab={isLocked ? lockedNoop : handleOpenLayersTab}
        settings={settings}
        onUpdateSettings={isLocked ? lockedNoop : updateSettings}
        canUndo={!isLocked && history.past.length > 0}
        canRedo={!isLocked && history.future.length > 0}
        onUndo={isLocked ? lockedNoop : handleUndo}
        onRedo={isLocked ? lockedNoop : handleRedo}
        hasSelection={!isLocked && selectedIds.length > 0}
        hasEntities={!isLocked && doc.entities.length > 0}
        hasClipboard={!isLocked && clipboard.length > 0}
        onCut={isLocked ? lockedNoop : handleCut}
        onCopyClipboard={isLocked ? lockedNoop : handleCopyClipboard}
        onPaste={isLocked ? lockedNoop : handlePaste}
        onExplode={isLocked ? lockedNoop : handleExplode}
        onJoin={isLocked ? lockedNoop : handleJoin}
        onArrayRect={isLocked ? lockedNoop : handleArrayRect}
        onDeleteSelection={isLocked ? lockedNoop : handleDeleteSelection}
        onClearScreen={isLocked ? lockedNoop : handleClearScreen}
        onSelectAll={isLocked ? lockedNoop : handleSelectAll}
        onZoomExtents={isLocked ? lockedNoop : handleZoomExtents}
        onZoomBy={isLocked ? lockedNoop : handleZoomBy}
        onNewDrawing={isLocked ? lockedNoop : handleNewDrawing}
        onLoadTemplate={isLocked ? lockedNoop : handleLoadTemplate}
        onImportClick={isLocked ? lockedNoop : handleImportClick}
        onExportDXF={isLocked ? lockedNoop : handleExportDXF}
        onExportSVG={isLocked ? lockedNoop : handleExportSVG}
        onExportPNG={isLocked ? lockedNoop : handleExportPNG}
        onExportPDF={isLocked ? lockedNoop : handleExportPDF}
        onExportJSON={isLocked ? lockedNoop : handleExportJSON}
        paperLight={settings.paperLight}
        onTogglePaperLight={isLocked ? lockedNoop : handleTogglePaperLight}
        showInspector={showInspector}
        onToggleInspector={isLocked ? lockedNoop : handleToggleInspector}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleToggleFullscreen}
        currentUser={currentUser}
        paymentApproved={paymentApproved}
        paymentLifetimeFree={paymentLifetimeFree}
        paymentUtr={paymentUtr}
        paymentApprovedAt={paymentApprovedAt}
        paymentExpiresAt={paymentExpiresAt}
        paymentExpired={paymentExpired}
        onOpenAuth={handleOpenAuth}
        onLogout={handleLogout}
        savedCount={isLocked ? 0 : savedCount}
        onOpenSaveModal={isLocked ? lockedNoop : handleOpenSaveModal}
        onOpenLibraryModal={isLocked ? lockedNoop : handleOpenLibraryModal}
        onOpenDimStyle={isLocked ? lockedNoop : handleOpenDimStyle}
      />

      {isLocked ? (
        <main className="flex-1 flex min-h-0 overflow-hidden relative bg-[#141920]">
          {!currentUser ? (
            <AuthModal
              open={true}
              required={true}
              inline={true}
              initialTab={authTab}
              onTabChange={setAuthTab}
              onOpenLegal={(t) => {
                setLegalTab(t);
                setLegalModalOpen(true);
              }}
              onOpenAdmin={canOpenAdminPanel ? () => setAdminModalOpen(true) : undefined}
              onClose={() => undefined}
              onAuthSuccess={handleAuthSuccess}
            />
          ) : checkingPaymentAccess ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2.5 text-[#CBD5E1]">
              <Loader2 className="w-6 h-6 animate-spin text-[#38BDF8]" />
              <p className="text-[12.5px]">Checking payment verification status...</p>
            </div>
          ) : (
            <PaymentGateModal
              user={currentUser}
              expired={paymentExpired}
              expiredAt={paymentExpiresAt}
              onApproved={handlePaymentApproved}
              onLogout={handleLogout}
              onOpenAdmin={canOpenAdminPanel ? () => setAdminModalOpen(true) : undefined}
              onOpenLegal={(t) => {
                setLegalTab(t);
                setLegalModalOpen(true);
              }}
            />
          )}
        </main>
      ) : (
        <>
          <main className="flex-1 flex min-h-0 overflow-hidden relative">
            <CadCanvas
              ref={canvasRef}
              doc={doc}
              activeTool={activeTool}
              activeBlock={activeBlock}
              circleMode={circleMode}
              dimRadiusMode={dimRadiusMode}
              selectedIds={selectedIds}
              settings={settings}
              canUndo={history.past.length > 0}
              canRedo={history.future.length > 0}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onOpenProperties={handleOpenProperties}
              onUpdateSettings={updateSettings}
              onSetSelectedIds={setSelectedIds}
              onCommitEntities={handleCommitEntities}
              onCursorMove={handleCursorMove}
              onPromptChange={handlePromptChange}
              onLog={addLog}
              onSelectTool={setActiveTool}
            />

            {showInspector && (
              <RightInspector
                doc={doc}
                selectedIds={selectedIds}
                settings={settings}
                activeTab={inspectorTab}
                onChangeTab={setInspectorTab}
                onUpdateSettings={updateSettings}
                onUpdateEntities={handleUpdateEntities}
                onDeleteSelected={handleDeleteSelection}
                onDuplicateSelected={handleDuplicateSelected}
                onAddLayer={handleAddLayer}
                onUpdateLayer={handleUpdateLayer}
                onDeleteLayer={handleDeleteLayer}
                onSetActiveLayer={handleSetActiveLayer}
                onLoadTemplate={handleLoadTemplate}
              />
            )}
          </main>

          <CommandBar
            ref={commandBarRef}
            prompt={prompt}
            options={promptOptions}
            onTriggerOption={handleTriggerOption}
            history={cmdLog}
            onSubmitCommand={handleSubmitCommand}
            unit={doc.unit}
            onChangeUnit={handleChangeUnit}
            settings={settings}
            onUpdateSettings={updateSettings}
            selectedCount={selectedIds.length}
            onOpenLegal={(t) => {
              setLegalTab(t);
              setLegalModalOpen(true);
            }}
            onOpenAdmin={canOpenAdminPanel ? () => setAdminModalOpen(true) : undefined}
          />
        </>
      )}

      <AuthModal
        open={authModalOpen}
        initialTab={authTab}
        onOpenLegal={(t) => {
          setLegalTab(t);
          setLegalModalOpen(true);
        }}
        onOpenAdmin={canOpenAdminPanel ? () => setAdminModalOpen(true) : undefined}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />

      <AdminPaymentsModal
        open={adminModalOpen || adminSetupRequired}
        onClose={() => {
          if (!adminSetupRequired) setAdminModalOpen(false);
        }}
        onDecisionMade={handleAdminDecisionMade}
        onAdminStateChange={handleAdminStateChange}
      />

      <LegalModal
        open={legalModalOpen}
        activeTab={legalTab}
        onTabChange={setLegalTab}
        onClose={() => setLegalModalOpen(false)}
      />

      {currentUser && (
        <>
          <SaveDrawingModal
            open={saveModalOpen}
            ownerId={currentUser.id}
            doc={doc}
            currentSavedId={currentSavedId}
            currentFolderId={currentFolderId}
            onClose={() => setSaveModalOpen(false)}
            onSaved={handleDrawingSaved}
          />
          <SavedLibraryModal
            open={libraryModalOpen}
            ownerId={currentUser.id}
            currentSavedId={currentSavedId}
            onClose={() => setLibraryModalOpen(false)}
            onOpenDrawing={handleOpenSavedDrawing}
            onRequestSaveCurrent={handleOpenSaveModal}
            onImportFromComputer={handleImportClick}
            onLibraryChange={handleLibraryChange}
          />
          <DimStyleModal
            open={dimStyleModalOpen}
            dimStyle={settings.dimStyle}
            docUnit={doc.unit}
            onChangeUnit={handleChangeUnit}
            onApply={(nextDimStyle) => {
              updateSettings({ dimStyle: nextDimStyle });
              addLog('info', `Dimension style set to "${nextDimStyle.styleName ?? 'Standard'}".`);
              showToast(`Dimension style updated: ${nextDimStyle.styleName ?? 'Standard'}`);
            }}
            onClose={() => setDimStyleModalOpen(false)}
          />
        </>
      )}

      {toastMsg && (
        <div className="fixed bottom-12 right-4 z-[140] px-3.5 py-2 rounded-[3px] bg-[#16304A] border border-[#38BDF8] text-[#E6F4FF] text-[11.5px] font-medium shadow-2xl pointer-events-none">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
