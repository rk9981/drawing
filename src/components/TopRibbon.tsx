import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowRight,
  Box,
  CalendarDays,
  ChevronDown,
  Circle,
  CircleDot,
  ClipboardPaste,
  Cloud,
  Compass,
  Copy,
  CornerUpRight,
  Dot,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  FlipHorizontal2,
  FolderOpen,
  Grid,
  Hand,
  Hexagon,
  Layers,
  LayoutGrid,
  Link2,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  MousePointer2,
  Move,
  Paintbrush,
  PanelRight,
  PenTool,
  Plus,
  Printer,
  Redo2,
  RotateCw,
  Ruler,
  Save,
  Scaling,
  Scissors,
  Slash,
  Spline,
  Square,
  Sun,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Ungroup,
  Unlock,
  Upload,
  User,
  Waypoints,
  X,
} from 'lucide-react';
import {
  CAD_COLORS,
  DIM_FONT_FAMILIES,
  HATCH_PATTERNS,
  HATCH_QUICK_PRESETS,
  LINE_TYPES,
  LINE_WEIGHTS,
  type BlockId,
  type CadLayer,
  type DimArrowStyle,
  type DimFontFamily,
  type DraftingSettings,
  type DrawingUnit,
  type HatchDashStyle,
  type HatchPattern,
  type LineType,
  type RibbonTabId,
  type ToolId,
} from '../cad/types';
import { CAD_BLOCKS } from '../cad/blocks';
import { CAD_TEMPLATES } from '../cad/templates';
import type { LocalUser } from '../auth/localAuth';
import type { PdfExportOptions, PdfOrientation } from '../cad/pdf';

interface TopRibbonProps {
  docName: string;
  docUnit: DrawingUnit;
  onChangeUnit: (unit: DrawingUnit) => void;
  onRenameDoc: (name: string) => void;
  activeTool: ToolId;
  onSelectTool: (tool: ToolId) => void;
  activeBlock: BlockId;
  onSelectBlock: (block: BlockId) => void;
  circleMode: 'radius' | 'diameter' | '2p';
  onSetCircleMode: (mode: 'radius' | 'diameter' | '2p') => void;
  dimRadiusMode: 'radius' | 'diameter';
  onSetDimRadiusMode: (mode: 'radius' | 'diameter') => void;
  layers: CadLayer[];
  activeLayerId: string;
  onSetActiveLayer: (layerId: string) => void;
  onUpdateLayer: (layerId: string, patch: Partial<CadLayer>) => void;
  activeColor: string;
  onApplyColor: (hex: string) => void;
  onOpenLayersTab: () => void;
  settings: DraftingSettings;
  onUpdateSettings: (patch: Partial<DraftingSettings>) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  hasSelection: boolean;
  hasEntities: boolean;
  hasClipboard: boolean;
  onCut: () => void;
  onCopyClipboard: () => void;
  onPaste: () => void;
  onExplode: () => void;
  onJoin: () => void;
  onArrayRect: () => void;
  onDeleteSelection: () => void;
  onClearScreen: () => void;
  onSelectAll: () => void;
  onZoomExtents: () => void;
  onZoomBy: (factor: number) => void;
  onNewDrawing: () => void;
  onLoadTemplate: (templateId: string) => void;
  onImportClick: () => void;
  onExportDXF: () => void;
  onExportSVG: () => void;
  onExportPNG: () => void;
  onExportPDF: (options?: PdfExportOptions) => void;
  onExportJSON: () => void;
  paperLight: boolean;
  onTogglePaperLight: () => void;
  showInspector: boolean;
  onToggleInspector: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  currentUser: LocalUser | null;
  paymentApproved?: boolean;
  paymentLifetimeFree?: boolean;
  paymentUtr?: string | null;
  paymentApprovedAt?: number | null;
  paymentExpiresAt?: number | null;
  paymentExpired?: boolean;
  onOpenAuth: (tab: 'login' | 'register') => void;
  onLogout: () => void;
  savedCount: number;
  onOpenSaveModal: () => void;
  onOpenLibraryModal: () => void;
  onOpenDimStyle: () => void;
}

const RIBBON_TABS: Array<{ id: RibbonTabId; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'insert', label: 'Insert' },
  { id: 'annotate', label: 'Annotate' },
  { id: 'parametric', label: 'Parametric' },
  { id: 'view', label: 'View' },
  { id: 'manage', label: 'Manage' },
  { id: 'dimension', label: 'Dimension' },
  { id: 'output', label: 'Output' },
];

export const TopRibbon = React.memo<TopRibbonProps>(({
  docName,
  docUnit,
  onChangeUnit,
  onRenameDoc,
  activeTool,
  onSelectTool,
  activeBlock,
  onSelectBlock,
  circleMode,
  onSetCircleMode,
  dimRadiusMode,
  onSetDimRadiusMode,
  layers,
  activeLayerId,
  onSetActiveLayer,
  onUpdateLayer,
  activeColor,
  onApplyColor,
  onOpenLayersTab,
  settings,
  onUpdateSettings,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  hasSelection,
  hasEntities,
  hasClipboard,
  onCut,
  onCopyClipboard,
  onPaste,
  onExplode,
  onJoin,
  onArrayRect,
  onDeleteSelection,
  onClearScreen,
  onSelectAll,
  onZoomExtents,
  onZoomBy,
  onNewDrawing,
  onLoadTemplate,
  onImportClick,
  onExportDXF,
  onExportSVG,
  onExportPNG,
  onExportPDF,
  onExportJSON,
  paperLight,
  onTogglePaperLight,
  showInspector,
  onToggleInspector,
  isFullscreen,
  onToggleFullscreen,
  currentUser,
  paymentApproved = false,
  paymentLifetimeFree = false,
  paymentUtr = null,
  paymentApprovedAt = null,
  paymentExpiresAt = null,
  paymentExpired = false,
  onOpenAuth,
  onLogout,
  savedCount,
  onOpenSaveModal,
  onOpenLibraryModal,
  onOpenDimStyle,
}) => {
  const [activeTab, setActiveTab] = useState<RibbonTabId>('home');
  const [appMenuOpen, setAppMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [validityMenuOpen, setValidityMenuOpen] = useState(false);
  const [outputMenuOpen, setOutputMenuOpen] = useState(false);
  const [pdfOrientation, setPdfOrientation] = useState<PdfOrientation>('landscape');
  const [circleMenuOpen, setCircleMenuOpen] = useState(false);
  const [lineMenuOpen, setLineMenuOpen] = useState(false);
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);
  const [hatchMenuOpen, setHatchMenuOpen] = useState(false);
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [circleMenuPos, setCircleMenuPos] = useState<{ left: number; top: number } | null>(null);
  const [lineMenuPos, setLineMenuPos] = useState<{ left: number; top: number } | null>(null);
  const [layerMenuPos, setLayerMenuPos] = useState<{ left: number; top: number } | null>(null);
  const [hatchMenuPos, setHatchMenuPos] = useState<{ left: number; top: number } | null>(null);
  const [colorMenuPos, setColorMenuPos] = useState<{ left: number; top: number } | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(docName);

  const appMenuRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const validityMenuRef = useRef<HTMLDivElement>(null);
  const outputMenuRef = useRef<HTMLDivElement>(null);
  const circleMenuRef = useRef<HTMLDivElement>(null);
  const lineMenuRef = useRef<HTMLDivElement>(null);
  const layerMenuRef = useRef<HTMLDivElement>(null);
  const hatchMenuRef = useRef<HTMLDivElement>(null);
  const colorMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraftName(docName);
  }, [docName]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (appMenuRef.current && !appMenuRef.current.contains(target)) setAppMenuOpen(false);
      if (accountMenuRef.current && !accountMenuRef.current.contains(target)) setAccountMenuOpen(false);
      if (validityMenuRef.current && !validityMenuRef.current.contains(target)) setValidityMenuOpen(false);
      if (outputMenuRef.current && !outputMenuRef.current.contains(target)) setOutputMenuOpen(false);
      if (circleMenuRef.current && !circleMenuRef.current.contains(target)) setCircleMenuOpen(false);
      if (lineMenuRef.current && !lineMenuRef.current.contains(target)) setLineMenuOpen(false);
      if (layerMenuRef.current && !layerMenuRef.current.contains(target)) setLayerMenuOpen(false);
      if (hatchMenuRef.current && !hatchMenuRef.current.contains(target)) setHatchMenuOpen(false);
      if (colorMenuRef.current && !colorMenuRef.current.contains(target)) setColorMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, []);

  const commitName = () => {
    setEditingName(false);
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== docName) onRenameDoc(trimmed);
    else setDraftName(docName);
  };

  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0];
  const fileTabLabel = docName.toLowerCase().endsWith('.dlc') ? docName : `${docName}.dlc`;

  const BigBtn: React.FC<{
    active?: boolean;
    disabled?: boolean;
    label: string;
    shortcut?: string;
    icon: React.ReactNode;
    onClick: () => void;
    subCaret?: boolean;
  }> = ({ active, disabled, label, shortcut, icon, onClick, subCaret }) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={`flex flex-col items-center justify-center min-w-[46px] h-[64px] px-1.5 rounded-[2px] border transition-colors shrink-0 cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${
        active
          ? 'bg-[#2C4B72] border-[#4A90D9] text-white shadow-inner'
          : 'border-transparent text-[#DCE2EA] hover:bg-[#495363] hover:border-[#606B7E]'
      }`}
    >
      <div className="flex items-center justify-center w-7 h-7">{icon}</div>
      <span className="text-[10.5px] leading-[12px] mt-0.5 text-center whitespace-nowrap flex items-center gap-0.5">
        {label}
        {subCaret && <ChevronDown className="w-2.5 h-2.5 opacity-75" />}
      </span>
    </button>
  );

  const MiniBtn: React.FC<{
    active?: boolean;
    disabled?: boolean;
    label: string;
    shortcut?: string;
    icon: React.ReactNode;
    onClick: () => void;
  }> = ({ active, disabled, label, shortcut, icon, onClick }) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={`flex items-center gap-1.5 px-1.5 h-[20px] rounded-[2px] border text-[10.5px] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${
        active
          ? 'bg-[#2C4B72] border-[#4A90D9] text-white'
          : 'border-transparent text-[#DCE2EA] hover:bg-[#495363] hover:border-[#606B7E]'
      }`}
    >
      <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0">{icon}</span>
      <span>{label}</span>
    </button>
  );

  const Panel: React.FC<{ title: string; children: React.ReactNode; last?: boolean }> = ({
    title,
    children,
    last,
  }) => (
    <div className={`flex flex-col h-full px-2 ${last ? '' : 'border-r border-[#2B313B]'}`}>
      <div className="flex-1 flex items-center gap-0.5 py-1">{children}</div>
      <div className="h-[17px] flex items-center justify-center text-[10px] text-[#B8C0CC] tracking-wide bg-[#323A46]/60 -mx-2 px-2 border-t border-[#434D5D]/60 select-none whitespace-nowrap">
        {title}
      </div>
    </div>
  );

  return (
    <header className="flex flex-col shrink-0 z-30 select-none">
      {/* Row 1: DraftLine CAD Title Bar + Quick Access Toolbar */}
      <div className="h-[32px] bg-[#222831] border-b border-[#181D24] px-1.5 flex items-center justify-between gap-2">
        {/* Left: Original DraftLine Badge + Quick Access Toolbar */}
        <div className="flex items-center gap-1 min-w-0">
          <div className="relative" ref={appMenuRef}>
            <button
              type="button"
              onClick={() => setAppMenuOpen((v) => !v)}
              title="DraftLine CAD Menu"
              className="w-[30px] h-[26px] rounded-[2px] bg-gradient-to-b from-[#0EA5E9] to-[#0369A1] hover:from-[#38BDF8] hover:to-[#0284C7] flex items-center justify-center text-white font-bold text-sm shadow-sm border border-[#075985] cursor-pointer"
            >
              D
            </button>
            {appMenuOpen && (
              <div className="absolute left-0 top-[30px] w-56 bg-[#2F3742] border border-[#4D5869] shadow-2xl py-1 z-50 text-xs text-[#E6EAF0]">
                <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8] border-b border-[#404A58]">
                  DraftLine CAD — File
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onNewDrawing();
                    setAppMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <FilePlus2 className="w-4 h-4 text-[#60A5FA]" />
                  <span>New Drawing</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenSaveModal();
                    setAppMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Save className="w-4 h-4 text-[#4ADE80]" />
                    <span>Save Drawing…</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">Ctrl+S</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenLibraryModal();
                    setAppMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <FolderOpen className="w-4 h-4 text-[#FACC15]" />
                    <span>My Saved Files ({savedCount})</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">Ctrl+O</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onImportClick();
                    setAppMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-[#38BDF8]" />
                  <span>Import from PC (.dxf, .json)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportJSON();
                    setAppMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#4ADE80]" />
                  <span>Download Project (.json)</span>
                </button>
                <div className="my-1 border-t border-[#404A58]" />
                <button
                  type="button"
                  onClick={() => {
                    onExportDXF();
                    setAppMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Download className="w-4 h-4 text-[#38BDF8]" />
                    Export Vector DXF
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">.dxf</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportSVG();
                    setAppMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Download className="w-4 h-4 text-[#A78BFA]" />
                    Export Vector SVG
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">.svg</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportPNG();
                    setAppMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Printer className="w-4 h-4 text-[#E2E8F0]" />
                    Plot Image (PNG)
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">.png</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setAppMenuOpen(false);
                    onExportPDF({ paperSize: 'a4', orientation: pdfOrientation });
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Download className="w-4 h-4 text-[#F87171]" />
                    Download PDF (A4)
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">A4.pdf</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setAppMenuOpen(false);
                    onExportPDF({ paperSize: 'a3', orientation: pdfOrientation });
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Download className="w-4 h-4 text-[#FB7185]" />
                    Download PDF (A3)
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">A3.pdf</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-0.5 pl-1">
            <button
              type="button"
              onClick={onNewDrawing}
              title="New (Ctrl+N)"
              className="p-1 rounded-[2px] text-[#C5CDD8] hover:bg-[#3A4350] hover:text-white cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenLibraryModal}
              title="My Saved Drawings & Folders (Ctrl+O)"
              className="flex items-center gap-1 px-1.5 h-[22px] rounded-[2px] text-[10.5px] bg-[#2D3540] hover:bg-[#3A4557] border border-[#4D5C70] text-[#FDE047] cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline text-[#E6EAF0]">Files</span>
              {savedCount > 0 && (
                <span className="font-mono text-[9.5px] text-[#94A3B8]">{savedCount}</span>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenSaveModal}
              title="Save Drawing — Website & Computer (Ctrl+S)"
              className="flex items-center gap-1 px-1.5 h-[22px] rounded-[2px] text-[10.5px] bg-[#1D4ED8]/70 hover:bg-[#2563EB] border border-[#60A5FA]/70 text-white cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Save</span>
            </button>
            <button
              type="button"
              onClick={onExportDXF}
              title="Save As DXF"
              className="p-1 rounded-[2px] text-[#C5CDD8] hover:bg-[#3A4350] hover:text-white cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onExportPNG}
              title="Plot to PNG"
              className="p-1 rounded-[2px] text-[#C5CDD8] hover:bg-[#3A4350] hover:text-white cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-4 bg-[#3B4452] mx-1" />
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              className="p-1 rounded-[2px] text-[#C5CDD8] hover:bg-[#3A4350] hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y)"
              className="p-1 rounded-[2px] text-[#C5CDD8] hover:bg-[#3A4350] hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="hidden lg:flex items-center ml-2 pl-2 border-l border-[#3B4452]">
            <span className="text-[10.5px] text-[#CBD5E1] bg-[#2D3540] border border-[#424C5C] rounded-[2px] px-2 py-0.5 flex items-center gap-1">
              Drafting &amp; Annotation
            </span>
          </div>
        </div>

        {/* Center: DraftLine CAD Title */}
        <div className="hidden md:flex items-center gap-1.5 text-[11.5px] text-[#CBD5E1] min-w-0">
          <span className="text-[#94A3B8]">DraftLine CAD</span>
          <span className="text-[#64748B]">—</span>
          {editingName ? (
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitName();
                if (e.key === 'Escape') {
                  setDraftName(docName);
                  setEditingName(false);
                }
              }}
              autoFocus
              className="bg-[#1A1F26] border border-[#4A90D9] rounded-[2px] px-1.5 py-0 text-[11px] text-white focus:outline-none w-44"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingName(true)}
              title="Click to rename drawing"
              className="font-medium text-[#E2E8F0] hover:text-white truncate max-w-[240px] cursor-pointer"
            >
              [{fileTabLabel}]
            </button>
          )}
        </div>

        {/* Right: Validity Button, Account, Export, Light/Dark Paper, Full Screen & Properties toggle */}
        <div className="flex items-center gap-1 shrink-0">
          <div className="relative" ref={validityMenuRef}>
            {(() => {
              const isActive = Boolean(
                currentUser && paymentApproved && (paymentLifetimeFree || paymentExpiresAt)
              );
              const isExpired = Boolean(currentUser && paymentExpired && paymentExpiresAt && !paymentLifetimeFree);
              const msLeft = paymentExpiresAt ? paymentExpiresAt - Date.now() : 0;
              const daysLeft = msLeft > 0 ? Math.max(1, Math.ceil(msLeft / 86_400_000)) : 0;
              const isExpiringSoon = isActive && !paymentLifetimeFree && daysLeft <= 3;
              const paidDateStr = paymentApprovedAt
                ? new Date(paymentApprovedAt).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })
                : null;
              const expiryDateStr = paymentExpiresAt
                ? new Date(paymentExpiresAt).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })
                : null;
              return (
                <>
                  <button
                    type="button"
                    onClick={() => setValidityMenuOpen((v) => !v)}
                    title={
                      paymentLifetimeFree
                        ? 'Owner Account — Lifetime Free Access'
                        : isActive && expiryDateStr
                          ? `Validity until ${expiryDateStr} (${daysLeft} days left)`
                          : isExpired
                            ? '30-day validity expired'
                            : 'Check 30-day payment validity'
                    }
                    className={`flex items-center gap-1 px-2 py-0.5 rounded-[2px] text-[10.5px] border cursor-pointer transition-colors ${
                      isActive
                        ? isExpiringSoon
                          ? 'bg-[#78350F]/55 hover:bg-[#92400E]/65 border-[#F59E0B]/70 text-[#FDE68A]'
                          : 'bg-[#14532D]/45 hover:bg-[#166534]/55 border-[#22C55E]/55 text-[#BBF7D0]'
                        : isExpired
                          ? 'bg-[#7F1D1D]/55 hover:bg-[#991B1B]/65 border-[#EF4444]/60 text-[#FECACA]'
                          : 'bg-[#2D3644] hover:bg-[#3A4557] border-[#4D5C70] text-[#E6EAF0]'
                    }`}
                  >
                    <CalendarDays
                      className={`w-3 h-3 shrink-0 ${
                        isActive
                          ? isExpiringSoon
                            ? 'text-[#FBBF24]'
                            : 'text-[#4ADE80]'
                          : isExpired
                            ? 'text-[#FCA5A5]'
                            : 'text-[#38BDF8]'
                      }`}
                    />
                    <span className="font-medium whitespace-nowrap">
                      {paymentLifetimeFree ? 'Owner Free' : 'Validity'}
                    </span>
                  </button>

                  {validityMenuOpen && (
                    <div className="absolute right-0 top-[28px] w-64 bg-[#222831] border border-[#4D5869] shadow-2xl p-3 z-50 text-[11px] text-[#E6EAF0] rounded-[2px]">
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#334155]">
                        <span className="font-semibold text-white flex items-center gap-1.5">
                          <CalendarDays
                            className={`w-3.5 h-3.5 ${
                              isActive
                                ? isExpiringSoon
                                  ? 'text-[#FBBF24]'
                                  : 'text-[#4ADE80]'
                                : isExpired
                                  ? 'text-[#FCA5A5]'
                                  : 'text-[#38BDF8]'
                            }`}
                          />
                          <span>Validity</span>
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-[2px] text-[9.5px] font-semibold uppercase border ${
                            paymentLifetimeFree
                              ? 'bg-[#14532D]/60 border-[#22C55E]/50 text-[#86EFAC]'
                              : isActive
                                ? isExpiringSoon
                                  ? 'bg-[#78350F]/60 border-[#F59E0B]/60 text-[#FDE68A]'
                                  : 'bg-[#14532D]/60 border-[#22C55E]/50 text-[#86EFAC]'
                                : isExpired
                                  ? 'bg-[#7F1D1D]/60 border-[#EF4444]/60 text-[#FECACA]'
                                  : 'bg-[#2B333E] border-[#475569] text-[#CBD5E1]'
                          }`}
                        >
                          {paymentLifetimeFree
                            ? 'Owner Free'
                            : isActive
                              ? `${daysLeft}d left`
                              : isExpired
                                ? 'Expired'
                                : currentUser
                                  ? 'Pending'
                                  : 'Login'}
                        </span>
                      </div>

                      {paymentLifetimeFree ? (
                        <div className="p-2.5 rounded-[2px] bg-[#14532D]/35 border border-[#22C55E]/50 text-center">
                          <div className="text-[9.5px] uppercase tracking-wider text-[#94A3B8]">
                            Owner Access
                          </div>
                          <div className="mt-0.5 text-[14px] font-bold text-[#4ADE80]">
                            Lifetime Free
                          </div>
                          <p className="mt-1.5 text-[10px] text-[#CBD5E1] leading-snug">
                            <strong>{currentUser?.email}</strong> ke liye bina kisi payment ke website hamesha open rahegi.
                          </p>
                        </div>
                      ) : isActive && expiryDateStr ? (
                        <>
                          <div className="p-2.5 mb-2 rounded-[2px] bg-[#14532D]/35 border border-[#22C55E]/50 text-center">
                            <div className="text-[9.5px] uppercase tracking-wider text-[#94A3B8]">
                              Valid Until (After 30 Days)
                            </div>
                            <div className="mt-0.5 text-[15px] font-bold font-mono text-[#4ADE80]">
                              {expiryDateStr}
                            </div>
                          </div>
                          <div className="flex flex-col gap-1.5 text-[11px]">
                            {paymentUtr ? (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#94A3B8]">Verified UTR</span>
                                <span className="font-mono font-semibold text-[#FDE047] select-text">
                                  {paymentUtr}
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#94A3B8]">Verified Proof</span>
                                <span className="font-semibold text-[#FDE047]">
                                  Screenshot Photo
                                </span>
                              </div>
                            )}
                            {paidDateStr && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#94A3B8]">Payment Date</span>
                                <span className="font-medium text-white">{paidDateStr}</span>
                              </div>
                            )}
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[#94A3B8]">Remaining</span>
                              <span className="text-[#BBF7D0] font-medium">
                                {daysLeft} days left
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[#94A3B8]">Account</span>
                              <span className="text-[#CBD5E1] text-[10px] truncate max-w-[140px]">
                                {currentUser?.email}
                              </span>
                            </div>
                          </div>
                          <p className="mt-2.5 pt-2 border-t border-[#334155] text-[10px] text-[#94A3B8] leading-snug">
                            30 din poore hote hi ₹100 QR code apne aap phir se show hoga.
                          </p>
                        </>
                      ) : isExpired && expiryDateStr ? (
                        <div className="text-[11px] text-[#FECACA] leading-snug">
                          Aapki 30 din ki validity <strong>{expiryDateStr}</strong> ko poori ho chuki hai. Dobara ₹100 pay karke renew karein.
                        </div>
                      ) : currentUser ? (
                        <div className="text-[11px] text-[#94A3B8] leading-snug">
                          ₹100 payment confirm hote hi payment date ke <strong>30 din baad ki validity date</strong> yahan show hogi.
                        </div>
                      ) : (
                        <div className="text-[11px] text-[#94A3B8] leading-snug">
                          Apni 30-day validity date dekhne ke liye pehle <strong>Login</strong> karein.
                        </div>
                      )}
                    </div>
                  )}
                </>
              );
            })()}
          </div>

          <div className="relative" ref={accountMenuRef}>
            {currentUser ? (
              <>
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((v) => !v)}
                  title={`Signed in as ${currentUser.email}`}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-[2px] text-[10.5px] bg-[#2D3644] hover:bg-[#3A4557] border border-[#4D5C70] text-[#E6EAF0] cursor-pointer max-w-[160px]"
                >
                  <User className="w-3 h-3 text-[#38BDF8] shrink-0" />
                  <span className="truncate">{currentUser.name}</span>
                  <ChevronDown className="w-2.5 h-2.5 text-[#94A3B8] shrink-0" />
                </button>
                {accountMenuOpen && (
                  <div className="absolute right-0 top-[28px] w-56 bg-[#2F3742] border border-[#4D5869] shadow-2xl py-1 z-50 text-xs text-[#E6EAF0] rounded-[2px]">
                    <div className="px-3 py-2 border-b border-[#404A58]">
                      <div className="font-semibold text-white truncate">{currentUser.name}</div>
                      <div className="text-[10.5px] text-[#94A3B8] truncate">{currentUser.email}</div>
                      {paymentApproved && paymentExpiresAt && (
                        <div className="mt-1 text-[10px] text-[#4ADE80] font-medium">
                          Valid till{' '}
                          {new Date(paymentExpiresAt).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onOpenAuth('register');
                      }}
                      className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#2C4B72] text-left cursor-pointer"
                    >
                      <User className="w-3.5 h-3.5 text-[#38BDF8]" />
                      <span>Switch / Register Account</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onLogout();
                      }}
                      className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#7F1D1D] text-[#FCA5A5] hover:text-white text-left cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Logout</span>
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-[2px] text-[10.5px] bg-[#2D3644] hover:bg-[#3A4557] border border-[#4D5C70] text-[#E6EAF0] cursor-pointer"
                >
                  <User className="w-3 h-3 text-[#38BDF8]" />
                  <span>Login</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="hidden sm:flex items-center gap-1 px-2 py-0.5 rounded-[2px] text-[10.5px] bg-[#0EA5E9] hover:bg-[#0284C7] border border-[#38BDF8]/60 text-white font-medium cursor-pointer"
                >
                  <span>Register</span>
                </button>
              </div>
            )}
          </div>
          <div className="relative" ref={outputMenuRef}>
            <button
              type="button"
              onClick={() => setOutputMenuOpen((v) => !v)}
              title="Output — download drawing in PDF (A4/A3), DXF, SVG, PNG or JSON"
              className={`flex items-center gap-1 px-2.5 py-0.5 rounded-[2px] text-[10.5px] font-medium border cursor-pointer whitespace-nowrap ${
                outputMenuOpen
                  ? 'bg-[#1D4ED8] border-[#60A5FA] text-white'
                  : 'bg-[#2C4B72] hover:bg-[#365D8D] border-[#4A90D9] text-white'
              }`}
            >
              <Download className="w-3 h-3" />
              <span>Output</span>
              <ChevronDown className="w-2.5 h-2.5 opacity-85" />
            </button>
            {outputMenuOpen && (
              <div className="absolute right-0 top-[28px] w-60 bg-[#2F3742] border border-[#4D5869] shadow-2xl py-1 z-50 text-xs text-[#E6EAF0] rounded-[2px]">
                <div className="px-3 py-1.5 border-b border-[#404A58] flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                    Output / Download
                  </span>
                  <div className="flex items-center gap-0.5">
                    {(['landscape', 'portrait'] as PdfOrientation[]).map((orient) => (
                      <button
                        key={orient}
                        type="button"
                        onClick={() => setPdfOrientation(orient)}
                        title={`PDF ${orient}`}
                        className={`px-1.5 py-0.5 rounded-[2px] text-[9.5px] border cursor-pointer ${
                          pdfOrientation === orient
                            ? 'bg-[#2563EB] border-[#60A5FA] text-white'
                            : 'bg-[#232933] border-[#4D5869] text-[#CBD5E1] hover:bg-[#3A4557]'
                        }`}
                      >
                        {orient === 'landscape' ? 'Land' : 'Port'}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setOutputMenuOpen(false);
                    onExportPDF({ paperSize: 'a4', orientation: pdfOrientation });
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Download className="w-3.5 h-3.5 text-[#F87171]" />
                    PDF Sheet — A4
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">210×297</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setOutputMenuOpen(false);
                    onExportPDF({ paperSize: 'a3', orientation: pdfOrientation });
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Download className="w-3.5 h-3.5 text-[#FB7185]" />
                    PDF Sheet — A3
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">297×420</span>
                </button>
                <div className="my-1 border-t border-[#404A58]" />
                <button
                  type="button"
                  onClick={() => {
                    onExportDXF();
                    setOutputMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Vector CAD (DXF)
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">.dxf</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportSVG();
                    setOutputMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Download className="w-3.5 h-3.5 text-[#A78BFA]" />
                    Vector Image (SVG)
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">.svg</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportPNG();
                    setOutputMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Printer className="w-3.5 h-3.5 text-[#E2E8F0]" />
                    Plot Image (PNG)
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">.png</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportJSON();
                    setOutputMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Save className="w-3.5 h-3.5 text-[#4ADE80]" />
                    Project File (JSON)
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">.json</span>
                </button>
                <div className="my-1 border-t border-[#404A58]" />
                <button
                  type="button"
                  onClick={() => {
                    onImportClick();
                    setOutputMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Upload className="w-3.5 h-3.5 text-[#FACC15]" />
                    Open / Import File
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">.dxf/.json</span>
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onTogglePaperLight}
            title={paperLight ? 'Switch to dark Model background' : 'Switch to light Paper background'}
            className="p-1 rounded-[2px] text-[#C5CDD8] hover:bg-[#3A4350] hover:text-white cursor-pointer"
          >
            {paperLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] text-[10.5px] text-[#C5CDD8] hover:bg-[#3A4350] hover:text-white cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Exit' : 'Full Screen'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleInspector}
            title="Toggle Properties Palette (Ctrl+1)"
            className={`p-1 rounded-[2px] cursor-pointer ${
              showInspector ? 'bg-[#2C4B72] text-white' : 'text-[#C5CDD8] hover:bg-[#3A4350] hover:text-white'
            }`}
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Row 2: Ribbon Tab Strip */}
      <div className="h-[24px] bg-[#2C333E] border-b border-[#444F60] px-2 flex items-center justify-between gap-2">
        <div className="flex items-end gap-0.5 h-full overflow-x-auto cad-scroll min-w-0">
          {RIBBON_TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 h-[21px] text-[11px] rounded-t-[2px] whitespace-nowrap shrink-0 cursor-pointer border border-b-0 ${
                  active
                    ? 'bg-[#3B4453] border-[#525E71] text-white font-medium relative top-[1px]'
                    : 'border-transparent text-[#B8C2CF] hover:text-white hover:bg-[#353E4B]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => onSelectTool('select')}
          title="Select tool — click objects or drag box"
          className={`flex items-center gap-1 px-2.5 h-[19px] rounded-[2px] text-[10.5px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
            activeTool === 'select'
              ? 'bg-[#2563EB] border-[#60A5FA] text-white'
              : 'bg-[#252B34] hover:bg-[#3A4557] border-[#525E71] text-[#E6EAF0]'
          }`}
        >
          <MousePointer2 className="w-3 h-3 text-[#4ADE80]" />
          <span>Select</span>
        </button>
      </div>

      {/* Row 3: Ribbon Content */}
      <div className="h-[88px] bg-[#3B4453] border-b border-[#222831] flex items-stretch overflow-x-auto cad-scroll">
        {activeTab === 'home' && (
          <>
            {/* DRAW PANEL */}
            <Panel title="Draw">
              <BigBtn
                active={activeTool === 'select'}
                label="Select"
                shortcut="Esc"
                icon={<MousePointer2 className="w-5 h-5 text-[#4ADE80]" />}
                onClick={() => onSelectTool('select')}
              />
              {/* Line Split Button with Continuous / Dotted / Dashed / Hidden / Center / Dash-Dot / Phantom */}
              <div className="relative" ref={lineMenuRef}>
                {(() => {
                  const activeLt: LineType = settings.activeLineType ?? 'continuous';
                  const dashAttr = (lt: LineType): string | undefined => {
                    switch (lt) {
                      case 'dotted':
                        return '1.5 3';
                      case 'dashed':
                        return '6 3';
                      case 'hidden':
                        return '3 2.5';
                      case 'center':
                        return '8 2.5 2 2.5';
                      case 'dashdot':
                        return '6 2.5 1.5 2.5';
                      case 'phantom':
                        return '8 2 1.5 2 1.5 2';
                      default:
                        return undefined;
                    }
                  };
                  const ltLabel =
                    activeLt === 'continuous'
                      ? 'Line'
                      : LINE_TYPES.find((t) => t.id === activeLt)?.label ?? 'Line';
                  return (
                    <>
                      <div
                        className={`flex flex-col items-center justify-center min-w-[48px] h-[64px] px-1 rounded-[2px] border transition-colors ${
                          activeTool === 'line'
                            ? 'bg-[#2C4B72] border-[#4A90D9] text-white'
                            : 'border-transparent text-[#DCE2EA] hover:bg-[#495363] hover:border-[#606B7E]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectTool('line')}
                          title={`Line: ${ltLabel} (L) — click arrow below to choose Dotted, Dashed, Center, etc.`}
                          className="flex flex-col items-center justify-center cursor-pointer"
                        >
                          <svg viewBox="0 0 24 24" className="w-5 h-5 text-[#E2E8F0]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                            <line
                              x1="3"
                              y1="21"
                              x2="21"
                              y2="3"
                              strokeDasharray={dashAttr(activeLt)}
                            />
                          </svg>
                          <span className="text-[10px] leading-[12px] mt-0.5 whitespace-nowrap">
                            {ltLabel}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            const r = e.currentTarget.parentElement?.getBoundingClientRect();
                            if (r) setLineMenuPos({ left: r.left, top: r.bottom + 2 });
                            setLineMenuOpen((v) => !v);
                          }}
                          title="Choose line type (Dotted, Dashed, Center, Hidden, Dash-Dot, Phantom)"
                          className="flex items-center justify-center w-full h-3 hover:text-white cursor-pointer"
                        >
                          <ChevronDown className="w-2.5 h-2.5" />
                        </button>
                      </div>
                      {lineMenuOpen && lineMenuPos && (
                        <div
                          style={{ left: lineMenuPos.left, top: lineMenuPos.top }}
                          className="fixed w-52 bg-[#2D3540] border border-[#525E71] shadow-2xl py-1 z-[100] text-[11px] text-[#E6EAF0]"
                        >
                          <div className="px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-wider text-[#94A3B8] border-b border-[#404A58]">
                            Line Type
                          </div>
                          {LINE_TYPES.map((lt) => {
                            const isSelected = activeLt === lt.id;
                            return (
                              <button
                                key={lt.id}
                                type="button"
                                onClick={() => {
                                  onUpdateSettings({ activeLineType: lt.id });
                                  onSelectTool('line');
                                  setLineMenuOpen(false);
                                }}
                                className={`w-full px-2.5 py-1.5 flex items-center justify-between gap-2 hover:bg-[#2C4B72] text-left cursor-pointer ${
                                  isSelected ? 'bg-[#2C4B72]/60 text-[#38BDF8] font-semibold' : ''
                                }`}
                              >
                                <span className="whitespace-nowrap">{lt.label}</span>
                                <svg
                                  viewBox="0 0 64 8"
                                  className={`w-16 h-2.5 shrink-0 ${isSelected ? 'text-[#38BDF8]' : 'text-[#CBD5E1]'}`}
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                >
                                  <line
                                    x1="2"
                                    y1="4"
                                    x2="62"
                                    y2="4"
                                    strokeDasharray={dashAttr(lt.id)}
                                  />
                                </svg>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
              <BigBtn
                active={activeTool === 'polyline'}
                label="Polyline"
                shortcut="PL"
                icon={<Waypoints className="w-5 h-5 text-[#60A5FA]" />}
                onClick={() => onSelectTool('polyline')}
              />

              {/* Circle Split Button with Center, Radius / Center, Diameter dropdown */}
              <div className="relative" ref={circleMenuRef}>
                <div
                  className={`flex flex-col items-center justify-center min-w-[48px] h-[64px] px-1 rounded-[2px] border transition-colors ${
                    activeTool === 'circle'
                      ? 'bg-[#2C4B72] border-[#4A90D9] text-white'
                      : 'border-transparent text-[#DCE2EA] hover:bg-[#495363] hover:border-[#606B7E]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectTool('circle')}
                    title={circleMode === 'diameter' ? 'Circle: Center, Diameter (C)' : 'Circle: Center, Radius (C)'}
                    className="flex flex-col items-center justify-center cursor-pointer"
                  >
                    <Circle className="w-5 h-5 text-[#38BDF8]" />
                    <span className="text-[10px] leading-[12px] mt-0.5">
                      {circleMode === 'diameter' ? 'Circle Ø' : 'Circle'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      const r = e.currentTarget.parentElement?.getBoundingClientRect();
                      if (r) setCircleMenuPos({ left: r.left, top: r.bottom + 2 });
                      setCircleMenuOpen((v) => !v);
                    }}
                    title="Circle options"
                    className="flex items-center justify-center w-full h-3 hover:text-white cursor-pointer"
                  >
                    <ChevronDown className="w-2.5 h-2.5" />
                  </button>
                </div>
                {circleMenuOpen && circleMenuPos && (
                  <div
                    style={{ left: circleMenuPos.left, top: circleMenuPos.top }}
                    className="fixed w-44 bg-[#2D3540] border border-[#525E71] shadow-2xl py-1 z-[100] text-[11px] text-[#E6EAF0]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSetCircleMode('radius');
                        onSelectTool('circle');
                        setCircleMenuOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 flex items-center gap-2 hover:bg-[#2C4B72] text-left cursor-pointer ${
                        circleMode === 'radius' ? 'text-[#38BDF8] font-medium' : ''
                      }`}
                    >
                      <Circle className="w-3.5 h-3.5" />
                      <span>Center, Radius</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSetCircleMode('diameter');
                        onSelectTool('circle');
                        setCircleMenuOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 flex items-center gap-2 hover:bg-[#2C4B72] text-left cursor-pointer ${
                        circleMode === 'diameter' ? 'text-[#38BDF8] font-medium' : ''
                      }`}
                    >
                      <CircleDot className="w-3.5 h-3.5" />
                      <span>Center, Diameter</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSetCircleMode('2p');
                        onSelectTool('circle');
                        setCircleMenuOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 flex items-center gap-2 hover:bg-[#2C4B72] text-left cursor-pointer ${
                        circleMode === '2p' ? 'text-[#38BDF8] font-medium' : ''
                      }`}
                    >
                      <Circle className="w-3.5 h-3.5 stroke-dashed" />
                      <span>2-Point</span>
                    </button>
                  </div>
                )}
              </div>

              <BigBtn
                active={activeTool === 'arc'}
                label="Arc"
                shortcut="A"
                icon={<Compass className="w-5 h-5 text-[#FACC15]" />}
                onClick={() => onSelectTool('arc')}
              />

              <div className="flex flex-col justify-center gap-0.5 pl-0.5">
                <MiniBtn
                  active={activeTool === 'rect'}
                  label="Rectangle"
                  shortcut="REC"
                  icon={<Square className="w-3.5 h-3.5 text-[#38BDF8]" />}
                  onClick={() => onSelectTool('rect')}
                />
                <MiniBtn
                  active={activeTool === 'polygon'}
                  label="Polygon"
                  shortcut="POL"
                  icon={<Hexagon className="w-3.5 h-3.5 text-[#E2E8F0]" />}
                  onClick={() => onSelectTool('polygon')}
                />
                <div className="relative" ref={hatchMenuRef}>
                  <button
                    type="button"
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setHatchMenuPos({ left: r.left, top: r.bottom + 2 });
                      setHatchMenuOpen((v) => !v);
                      onSelectTool('hatch');
                    }}
                    title="Hatch options: 45° Dotted, 45° 1mm/2mm, 30° 1mm/2mm, 30° Dotted, Concrete"
                    className={`w-full flex items-center gap-1 px-1.5 py-[2px] rounded-[2px] border text-[10.5px] leading-tight cursor-pointer transition-colors whitespace-nowrap ${
                      activeTool === 'hatch'
                        ? 'bg-[#2C4B72] border-[#60A5FA] text-white'
                        : 'border-transparent text-[#CBD5E1] hover:bg-[#3A4554] hover:border-[#5C697C] hover:text-white'
                    }`}
                  >
                    <Grid className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                    <span className="flex-1 text-left">Hatch</span>
                    <ChevronDown className="w-2.5 h-2.5 text-[#94A3B8] shrink-0" />
                  </button>
                  {hatchMenuOpen && hatchMenuPos && (
                    <div
                      style={{ left: hatchMenuPos.left, top: hatchMenuPos.top }}
                      className="fixed w-56 bg-[#2D3540] border border-[#525E71] shadow-2xl py-1 z-[100] text-[11px] text-[#E6EAF0]"
                    >
                      <div className="px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-wider text-[#94A3B8] border-b border-[#404A58]">
                        Hatch Presets (45° / 30°)
                      </div>
                      {HATCH_QUICK_PRESETS.map((preset) => {
                        const isSelected =
                          settings.hatchPattern === preset.pattern &&
                          (settings.hatchDashStyle ?? 'solid') === preset.dashStyle &&
                          Math.abs(settings.hatchSpacing - preset.spacing) < 0.05;
                        const is30 = preset.pattern === 'angle30';
                        const isDot = preset.dashStyle === 'dotted';
                        const isTight = preset.spacing <= 1;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              onUpdateSettings({
                                hatchPattern: preset.pattern,
                                hatchDashStyle: preset.dashStyle,
                                hatchSpacing: preset.spacing,
                              });
                              onSelectTool('hatch');
                              setHatchMenuOpen(false);
                            }}
                            title={preset.title}
                            className={`w-full px-2.5 py-1.5 flex items-center justify-between gap-2 hover:bg-[#2C4B72] text-left cursor-pointer ${
                              isSelected ? 'bg-[#2C4B72]/70 text-[#38BDF8] font-semibold' : ''
                            }`}
                          >
                            <span className="whitespace-nowrap">{preset.label}</span>
                            <svg
                              viewBox="0 0 40 20"
                              className={`w-10 h-5 rounded-[2px] border border-[#4B5565] bg-[#1E242D] shrink-0 ${
                                isSelected ? 'text-[#38BDF8]' : 'text-[#E2E8F0]'
                              }`}
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.2"
                              strokeLinecap="round"
                              strokeDasharray={isDot ? '0.9 2.6' : undefined}
                            >
                              {is30 ? (
                                isTight ? (
                                  <>
                                    <line x1="-2" y1="8" x2="18" y2="-3.5" />
                                    <line x1="-2" y1="12" x2="26" y2="-4" />
                                    <line x1="-2" y1="16" x2="34" y2="-4.5" />
                                    <line x1="-2" y1="20" x2="42" y2="-5" />
                                    <line x1="6" y1="21" x2="42" y2="0" />
                                    <line x1="14" y1="21" x2="42" y2="4.5" />
                                    <line x1="22" y1="21" x2="42" y2="9.5" />
                                    <line x1="30" y1="21" x2="42" y2="14" />
                                  </>
                                ) : (
                                  <>
                                    <line x1="-2" y1="12" x2="26" y2="-4" />
                                    <line x1="-2" y1="20" x2="42" y2="-5" />
                                    <line x1="11" y1="21" x2="42" y2="3" />
                                    <line x1="24" y1="21" x2="42" y2="10.5" />
                                  </>
                                )
                              ) : isTight ? (
                                <>
                                  <line x1="-2" y1="8" x2="8" y2="-2" />
                                  <line x1="-2" y1="13" x2="13" y2="-2" />
                                  <line x1="-2" y1="18" x2="18" y2="-2" />
                                  <line x1="0" y1="21" x2="23" y2="-2" />
                                  <line x1="5" y1="21" x2="28" y2="-2" />
                                  <line x1="10" y1="21" x2="33" y2="-2" />
                                  <line x1="15" y1="21" x2="38" y2="-2" />
                                  <line x1="20" y1="21" x2="42" y2="-1" />
                                  <line x1="25" y1="21" x2="42" y2="4" />
                                  <line x1="30" y1="21" x2="42" y2="9" />
                                  <line x1="35" y1="21" x2="42" y2="14" />
                                </>
                              ) : (
                                <>
                                  <line x1="-2" y1="10" x2="10" y2="-2" />
                                  <line x1="-2" y1="18" x2="18" y2="-2" />
                                  <line x1="3" y1="21" x2="26" y2="-2" />
                                  <line x1="11" y1="21" x2="34" y2="-2" />
                                  <line x1="19" y1="21" x2="42" y2="-2" />
                                  <line x1="27" y1="21" x2="42" y2="6" />
                                  <line x1="35" y1="21" x2="42" y2="14" />
                                </>
                              )}
                            </svg>
                          </button>
                        );
                      })}
                      <div className="my-1 border-t border-[#404A58]" />
                      <div className="px-2.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                        Civil Symbols (1-Click Fill)
                      </div>
                      {(
                        [
                          ['concrete', 'RCC / Concrete', '#FACC15'],
                          ['sand', 'Sand', '#FB923C'],
                          ['steel', 'Steel / Metal', '#38BDF8'],
                          ['cross', 'Cross Hatch', '#A5B4FC'],
                        ] as Array<[HatchPattern, string, string]>
                      ).map(([pat, label, col]) => (
                        <button
                          key={pat}
                          type="button"
                          onClick={() => {
                            onUpdateSettings({ hatchPattern: pat });
                            onSelectTool('hatch');
                            setHatchMenuOpen(false);
                          }}
                          className={`w-full px-2.5 py-1 flex items-center justify-between gap-2 hover:bg-[#2C4B72] text-left cursor-pointer ${
                            settings.hatchPattern === pat ? 'bg-[#2C4B72]/50 font-semibold text-white' : ''
                          }`}
                        >
                          <span>{label}</span>
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: col }} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col justify-center gap-0.5 pl-0.5 border-l border-[#4B5565]/70 ml-0.5">
                <MiniBtn
                  active={activeTool === 'hatch' && settings.hatchPattern === 'concrete'}
                  label="Concrete"
                  shortcut="RCC Hatch Symbol"
                  icon={
                    <svg viewBox="0 0 14 14" className="w-3.5 h-3.5 text-[#FACC15]" fill="none" stroke="currentColor" strokeWidth="1.2">
                      <polygon points="3,4 7,3 5,7" />
                      <polygon points="8,9 12,8 10,12" />
                      <circle cx="10.5" cy="3.5" r="0.8" fill="currentColor" stroke="none" />
                      <circle cx="3.5" cy="10.5" r="0.8" fill="currentColor" stroke="none" />
                    </svg>
                  }
                  onClick={() => {
                    onUpdateSettings({ hatchPattern: 'concrete' });
                    onSelectTool('hatch');
                  }}
                />
                <MiniBtn
                  active={activeTool === 'hatch' && settings.hatchPattern === 'sand'}
                  label="Sand"
                  shortcut="Sand Hatch Symbol"
                  icon={
                    <svg viewBox="0 0 14 14" className="w-3.5 h-3.5 text-[#FB923C]" fill="currentColor">
                      <circle cx="2.5" cy="3" r="0.9" />
                      <circle cx="7" cy="2.5" r="0.8" />
                      <circle cx="11.5" cy="4" r="0.9" />
                      <circle cx="4.5" cy="7" r="0.9" />
                      <circle cx="9.5" cy="7.5" r="0.8" />
                      <circle cx="2.5" cy="11" r="0.8" />
                      <circle cx="7" cy="11.5" r="0.9" />
                      <circle cx="11.5" cy="10.5" r="0.8" />
                    </svg>
                  }
                  onClick={() => {
                    onUpdateSettings({ hatchPattern: 'sand' });
                    onSelectTool('hatch');
                  }}
                />
                <MiniBtn
                  active={activeTool === 'hatch' && settings.hatchPattern === 'steel'}
                  label="Steel"
                  shortcut="Steel / Metal Hatch Symbol"
                  icon={
                    <svg viewBox="0 0 14 14" className="w-3.5 h-3.5 text-[#38BDF8]" fill="none" stroke="currentColor" strokeWidth="1.2">
                      <line x1="1" y1="11" x2="11" y2="1" />
                      <line x1="3" y1="13" x2="13" y2="3" />
                      <line x1="1" y1="6" x2="6" y2="1" />
                      <line x1="8" y1="13" x2="13" y2="8" />
                    </svg>
                  }
                  onClick={() => {
                    onUpdateSettings({ hatchPattern: 'steel' });
                    onSelectTool('hatch');
                  }}
                />
              </div>

              <div className="flex flex-col justify-center gap-0.5">
                <MiniBtn
                  active={activeTool === 'ellipse'}
                  label="Ellipse"
                  shortcut="EL"
                  icon={<PenTool className="w-3.5 h-3.5 text-[#E2E8F0]" />}
                  onClick={() => onSelectTool('ellipse')}
                />
                <MiniBtn
                  active={activeTool === 'point'}
                  label="Point"
                  shortcut="PO"
                  icon={<Dot className="w-3.5 h-3.5 text-[#FACC15]" />}
                  onClick={() => onSelectTool('point')}
                />
                <MiniBtn
                  active={activeTool === 'spline'}
                  label="Spline"
                  shortcut="SPL"
                  icon={<Spline className="w-3.5 h-3.5 text-[#38BDF8]" />}
                  onClick={() => onSelectTool('spline')}
                />
              </div>

              <div className="flex flex-col justify-center gap-0.5">
                <MiniBtn
                  active={activeTool === 'xline'}
                  label="XLine"
                  shortcut="XL"
                  icon={<Slash className="w-3.5 h-3.5 text-[#94A3B8]" />}
                  onClick={() => onSelectTool('xline')}
                />
                <MiniBtn
                  active={activeTool === 'ray'}
                  label="Ray"
                  shortcut="RAY"
                  icon={<ArrowRight className="w-3.5 h-3.5 text-[#94A3B8]" />}
                  onClick={() => onSelectTool('ray')}
                />
                <MiniBtn
                  active={activeTool === 'revcloud'}
                  label="Revcloud"
                  shortcut="REVCLOUD"
                  icon={<Cloud className="w-3.5 h-3.5 text-[#FACC15]" />}
                  onClick={() => onSelectTool('revcloud')}
                />
              </div>
            </Panel>

            {/* MODIFY PANEL */}
            <Panel title="Modify">
              <div className="flex flex-col justify-center gap-0.5">
                <MiniBtn
                  active={activeTool === 'move'}
                  label="Move"
                  shortcut="M"
                  icon={<Move className="w-3.5 h-3.5 text-[#60A5FA]" />}
                  onClick={() => onSelectTool('move')}
                />
                <MiniBtn
                  active={activeTool === 'copy'}
                  label="Copy"
                  shortcut="CO"
                  icon={<Copy className="w-3.5 h-3.5 text-[#E2E8F0]" />}
                  onClick={() => onSelectTool('copy')}
                />
                <MiniBtn
                  active={activeTool === 'trim'}
                  label="Trim"
                  shortcut="TR"
                  icon={<Scissors className="w-3.5 h-3.5 text-[#F87171]" />}
                  onClick={() => onSelectTool('trim')}
                />
              </div>
              <div className="flex flex-col justify-center gap-0.5">
                <MiniBtn
                  active={activeTool === 'rotate'}
                  label="Rotate"
                  shortcut="RO"
                  icon={<RotateCw className="w-3.5 h-3.5 text-[#4ADE80]" />}
                  onClick={() => onSelectTool('rotate')}
                />
                <MiniBtn
                  active={activeTool === 'mirror'}
                  label="Mirror"
                  shortcut="MI"
                  icon={<FlipHorizontal2 className="w-3.5 h-3.5 text-[#FACC15]" />}
                  onClick={() => onSelectTool('mirror')}
                />
                <MiniBtn
                  active={activeTool === 'extend'}
                  label="Extend"
                  shortcut="EX"
                  icon={<CornerUpRight className="w-3.5 h-3.5 text-[#4ADE80]" />}
                  onClick={() => onSelectTool('extend')}
                />
              </div>
              <div className="flex flex-col justify-center gap-0.5">
                <MiniBtn
                  active={activeTool === 'scale'}
                  label="Scale"
                  shortcut="SC"
                  icon={<Scaling className="w-3.5 h-3.5 text-[#38BDF8]" />}
                  onClick={() => onSelectTool('scale')}
                />
                <MiniBtn
                  active={activeTool === 'offset'}
                  label="Offset"
                  shortcut="O"
                  icon={<Layers className="w-3.5 h-3.5 text-[#38BDF8]" />}
                  onClick={() => onSelectTool('offset')}
                />
                <MiniBtn
                  active={activeTool === 'fillet'}
                  label="Fillet"
                  shortcut="F"
                  icon={<Compass className="w-3.5 h-3.5 text-[#FACC15]" />}
                  onClick={() => onSelectTool('fillet')}
                />
              </div>
              <div className="flex flex-col justify-center gap-0.5">
                <MiniBtn
                  active={activeTool === 'chamfer'}
                  label="Chamfer"
                  shortcut="CHA"
                  icon={<Triangle className="w-3.5 h-3.5 text-[#FB923C]" />}
                  onClick={() => onSelectTool('chamfer')}
                />
                <MiniBtn
                  active={activeTool === 'break_ent'}
                  label="Break"
                  shortcut="BR"
                  icon={<Slash className="w-3.5 h-3.5 text-[#F87171]" />}
                  onClick={() => onSelectTool('break_ent')}
                />
                <MiniBtn
                  disabled={!hasSelection}
                  label="Array"
                  shortcut="AR"
                  icon={<LayoutGrid className="w-3.5 h-3.5 text-[#38BDF8]" />}
                  onClick={onArrayRect}
                />
              </div>
              <div className="flex flex-col justify-center gap-0.5">
                <MiniBtn
                  disabled={!hasSelection}
                  label="Explode"
                  shortcut="X"
                  icon={<Ungroup className="w-3.5 h-3.5 text-[#FACC15]" />}
                  onClick={onExplode}
                />
                <MiniBtn
                  disabled={!hasSelection}
                  label="Join"
                  shortcut="J"
                  icon={<Link2 className="w-3.5 h-3.5 text-[#4ADE80]" />}
                  onClick={onJoin}
                />
                <MiniBtn
                  label="Select All"
                  shortcut="Ctrl+A"
                  icon={<Maximize2 className="w-3.5 h-3.5 text-[#94A3B8]" />}
                  onClick={onSelectAll}
                />
              </div>
              <BigBtn
                disabled={!hasSelection}
                label="Delete"
                shortcut="Erase Selected (Del / E)"
                icon={<Trash2 className={`w-5 h-5 ${hasSelection ? 'text-[#F87171]' : 'text-[#94A3B8]'}`} />}
                onClick={onDeleteSelection}
              />
              <BigBtn
                disabled={!hasEntities}
                label="Clear All"
                shortcut="Delete everything on screen (Undo with Ctrl+Z)"
                icon={<Trash2 className={`w-5 h-5 ${hasEntities ? 'text-[#FCA5A5]' : 'text-[#64748B]'}`} />}
                onClick={onClearScreen}
              />
            </Panel>

            {/* ANNOTATION PANEL */}
            <Panel title="Annotation">
              <BigBtn
                active={activeTool === 'text'}
                label="Text"
                shortcut="T"
                icon={<Type className="w-5 h-5 text-[#E2E8F0]" />}
                onClick={() => onSelectTool('text')}
              />
              <BigBtn
                active={activeTool === 'dim_linear'}
                label="Dimension"
                shortcut="DIM"
                icon={<Ruler className="w-5 h-5 text-[#4ADE80]" />}
                onClick={() => onSelectTool('dim_linear')}
              />
              <div className="flex flex-col justify-center gap-0.5">
                <MiniBtn
                  active={activeTool === 'dim_aligned'}
                  label="Aligned"
                  shortcut="DAL"
                  icon={<Ruler className="w-3.5 h-3.5 text-[#4ADE80] -rotate-45" />}
                  onClick={() => onSelectTool('dim_aligned')}
                />
                <MiniBtn
                  active={activeTool === 'dim_angular'}
                  label="Angular"
                  shortcut="DAN"
                  icon={<Triangle className="w-3.5 h-3.5 text-[#FACC15]" />}
                  onClick={() => onSelectTool('dim_angular')}
                />
                <MiniBtn
                  active={activeTool === 'leader'}
                  label="Leader"
                  shortcut="LE"
                  icon={<CornerUpRight className="w-3.5 h-3.5 text-[#38BDF8]" />}
                  onClick={() => onSelectTool('leader')}
                />
              </div>
              <div className="flex flex-col justify-center gap-0.5">
                <MiniBtn
                  active={activeTool === 'dim_radius' && dimRadiusMode === 'radius'}
                  label="Radius"
                  shortcut="DRA"
                  icon={<CircleDot className="w-3.5 h-3.5 text-[#4ADE80]" />}
                  onClick={() => {
                    onSetDimRadiusMode('radius');
                    onSelectTool('dim_radius');
                  }}
                />
                <MiniBtn
                  active={activeTool === 'dim_radius' && dimRadiusMode === 'diameter'}
                  label="Diameter"
                  shortcut="DDI"
                  icon={<Circle className="w-3.5 h-3.5 text-[#4ADE80]" />}
                  onClick={() => {
                    onSetDimRadiusMode('diameter');
                    onSelectTool('dim_radius');
                  }}
                />
                <MiniBtn
                  active={activeTool === 'measure_area'}
                  label="Area"
                  shortcut="AA"
                  icon={<Square className="w-3.5 h-3.5 text-[#FACC15]" />}
                  onClick={() => onSelectTool('measure_area')}
                />
              </div>
            </Panel>

            {/* LAYERS PANEL */}
            <Panel title="Layers">
              <BigBtn
                label="Layer Props"
                icon={<Layers className="w-5 h-5 text-[#38BDF8]" />}
                onClick={onOpenLayersTab}
              />
              <div className="flex flex-col justify-center gap-1 min-w-[156px]">
                <div className="relative" ref={layerMenuRef}>
                  <button
                    type="button"
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setLayerMenuPos({ left: Math.min(window.innerWidth - 232, r.left), top: r.bottom + 2 });
                      setLayerMenuOpen((v) => !v);
                    }}
                    className="w-full h-[22px] px-1.5 bg-[#252B34] border border-[#525E71] hover:border-[#6E7D94] rounded-[2px] flex items-center justify-between gap-1.5 text-[10.5px] text-white cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-[1px] border border-white/30 shrink-0"
                        style={{ backgroundColor: activeLayer?.color ?? '#fff' }}
                      />
                      <span className="truncate">{activeLayer?.name ?? '0'}</span>
                    </span>
                    <ChevronDown className="w-3 h-3 shrink-0 opacity-75" />
                  </button>
                  {layerMenuOpen && layerMenuPos && (
                    <div
                      style={{ left: layerMenuPos.left, top: layerMenuPos.top }}
                      className="fixed w-56 max-h-60 overflow-y-auto cad-scroll bg-[#282F3A] border border-[#525E71] shadow-2xl py-1 z-[100]"
                    >
                      {layers.map((ly) => (
                        <div
                          key={ly.id}
                          className={`px-2 py-1 flex items-center gap-1.5 text-[11px] hover:bg-[#2C4B72] ${
                            ly.id === activeLayerId ? 'bg-[#2C4B72]/60 text-white font-medium' : 'text-[#CBD5E1]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onUpdateLayer(ly.id, { visible: !ly.visible })}
                            className="p-0.5 text-[#94A3B8] hover:text-white cursor-pointer"
                            title={ly.visible ? 'Turn off layer' : 'Turn on layer'}
                          >
                            {ly.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 opacity-50" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateLayer(ly.id, { locked: !ly.locked })}
                            className="p-0.5 text-[#94A3B8] hover:text-white cursor-pointer"
                            title={ly.locked ? 'Unlock layer' : 'Lock layer'}
                          >
                            {ly.locked ? <Lock className="w-3 h-3 text-amber-400" /> : <Unlock className="w-3 h-3 opacity-60" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onSetActiveLayer(ly.id);
                              setLayerMenuOpen(false);
                            }}
                            className="flex-1 flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-[1px] border border-white/25 shrink-0"
                              style={{ backgroundColor: ly.color }}
                            />
                            <span className="truncate">{ly.name}</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => activeLayer && onUpdateLayer(activeLayer.id, { visible: !activeLayer.visible })}
                    title="Toggle active layer visibility"
                    className="flex-1 h-[20px] px-1.5 bg-[#2B323D] hover:bg-[#495363] border border-[#495466] rounded-[2px] flex items-center justify-center gap-1 text-[10px] text-[#CBD5E1] cursor-pointer"
                  >
                    {activeLayer?.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 opacity-60" />}
                    <span>{activeLayer?.visible ? 'On' : 'Off'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => activeLayer && onUpdateLayer(activeLayer.id, { locked: !activeLayer.locked })}
                    title="Lock/Unlock active layer"
                    className="flex-1 h-[20px] px-1.5 bg-[#2B323D] hover:bg-[#495363] border border-[#495466] rounded-[2px] flex items-center justify-center gap-1 text-[10px] text-[#CBD5E1] cursor-pointer"
                  >
                    {activeLayer?.locked ? <Lock className="w-3 h-3 text-amber-400" /> : <Unlock className="w-3 h-3" />}
                    <span>{activeLayer?.locked ? 'Lock' : 'Open'}</span>
                  </button>
                </div>
              </div>
            </Panel>

            {/* PROPERTIES PANEL */}
            <Panel title="Properties">
              <div className="flex flex-col justify-center gap-1 min-w-[148px]">
                <div className="flex items-center gap-1">
                  <div className="relative flex-1 min-w-0" ref={colorMenuRef}>
                    <button
                      type="button"
                      onClick={(e) => {
                        const r = e.currentTarget.getBoundingClientRect();
                        setColorMenuPos({
                          left: Math.min(Math.max(8, r.left), window.innerWidth - 276),
                          top: r.bottom + 3,
                        });
                        setColorMenuOpen((v) => !v);
                      }}
                      title={hasSelection ? 'Change color of selected line/object' : 'Pick drawing color for new lines'}
                      className="w-full h-[21px] px-1.5 bg-[#252B34] hover:bg-[#2F3744] border border-[#525E71] hover:border-[#38BDF8] rounded-[2px] flex items-center justify-between gap-1.5 text-[10px] text-[#E2E8F0] cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="shrink-0 rounded-[1px] border border-white/40"
                          style={{ backgroundColor: activeColor, width: '5mm', height: '12px' }}
                        />
                        <span className="truncate">
                          {CAD_COLORS.find((c) => c.hex.toLowerCase() === activeColor.toLowerCase())?.name ??
                            activeColor.toUpperCase()}
                        </span>
                      </span>
                      <ChevronDown className="w-3 h-3 shrink-0 opacity-75" />
                    </button>
                    {colorMenuOpen && colorMenuPos && (
                      <div
                        style={{ left: colorMenuPos.left, top: colorMenuPos.top }}
                        className="fixed w-[264px] bg-[#282F3A] border border-[#525E71] shadow-2xl rounded-[3px] p-2.5 z-[120]"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[10.5px] font-medium text-[#E2E8F0]">
                            {hasSelection ? `Selected Color (${CAD_COLORS.length})` : `Line Color (${CAD_COLORS.length})`}
                          </span>
                          <span className="text-[10px] font-mono text-[#94A3B8]">{activeColor.toUpperCase()}</span>
                        </div>
                        <div className="grid grid-cols-8 gap-1.5">
                          {CAD_COLORS.map((c) => {
                            const isActive = activeColor.toLowerCase() === c.hex.toLowerCase();
                            return (
                              <button
                                key={c.hex}
                                type="button"
                                onClick={() => {
                                  onApplyColor(c.hex);
                                  setColorMenuOpen(false);
                                }}
                                title={`${c.name} (${c.hex})`}
                                style={{ backgroundColor: c.hex, minWidth: '4mm' }}
                                className={`w-full h-[17px] rounded-[2px] border cursor-pointer transition-transform ${
                                  isActive
                                    ? 'border-white ring-2 ring-[#38BDF8] scale-105 z-10'
                                    : 'border-[#525E71] hover:border-white hover:scale-105'
                                }`}
                              />
                            );
                          })}
                        </div>
                        <div className="mt-2 pt-2 border-t border-[#3F4A5B] flex items-center justify-between gap-2">
                          <span className="text-[10px] text-[#94A3B8]">Custom color</span>
                          <input
                            type="color"
                            value={activeColor}
                            onChange={(e) => onApplyColor(e.target.value)}
                            title="Pick any custom color"
                            className="w-12 h-[20px] p-0 border border-[#525E71] rounded-[2px] bg-transparent cursor-pointer"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  <input
                    type="color"
                    value={activeColor}
                    onChange={(e) => onApplyColor(e.target.value)}
                    title="Pick any custom color"
                    className="w-[21px] h-[21px] p-0 border border-[#525E71] rounded-[2px] bg-transparent cursor-pointer shrink-0"
                  />
                </div>
                <select
                  value={activeLayer?.lineWeight ?? 0.25}
                  onChange={(e) => activeLayer && onUpdateLayer(activeLayer.id, { lineWeight: Number(e.target.value) })}
                  title="Active Layer Lineweight"
                  className="h-[19px] px-1.5 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10px] font-mono text-[#E2E8F0] cursor-pointer"
                >
                  {LINE_WEIGHTS.map((w) => (
                    <option key={w} value={w}>
                      {w.toFixed(2)} mm
                    </option>
                  ))}
                </select>
                <select
                  value={activeLayer?.lineType ?? 'continuous'}
                  onChange={(e) => activeLayer && onUpdateLayer(activeLayer.id, { lineType: e.target.value as LineType })}
                  title="Active Layer Linetype"
                  className="h-[19px] px-1.5 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10px] text-[#E2E8F0] cursor-pointer"
                >
                  {LINE_TYPES.map((lt) => (
                    <option key={lt.id} value={lt.id}>
                      {lt.label}
                    </option>
                  ))}
                </select>
              </div>
              <BigBtn
                active={activeTool === 'match_prop'}
                label="Match"
                shortcut="Match Properties (MA)"
                icon={<Paintbrush className="w-5 h-5 text-[#FACC15]" />}
                onClick={() => onSelectTool('match_prop')}
              />
            </Panel>

            {/* CLIPBOARD PANEL */}
            <Panel title="Clipboard">
              <BigBtn
                disabled={!hasClipboard}
                label="Paste"
                shortcut="Ctrl+V"
                icon={<ClipboardPaste className="w-5 h-5 text-[#38BDF8]" />}
                onClick={onPaste}
              />
              <div className="flex flex-col justify-center gap-0.5">
                <MiniBtn
                  disabled={!hasSelection}
                  label="Cut"
                  shortcut="Ctrl+X"
                  icon={<Scissors className="w-3.5 h-3.5 text-[#F87171]" />}
                  onClick={onCut}
                />
                <MiniBtn
                  disabled={!hasSelection}
                  label="Copy"
                  shortcut="Ctrl+C"
                  icon={<Copy className="w-3.5 h-3.5 text-[#E2E8F0]" />}
                  onClick={onCopyClipboard}
                />
                <MiniBtn
                  active={activeTool === 'select'}
                  label="Select"
                  shortcut="Esc"
                  icon={<MousePointer2 className="w-3.5 h-3.5 text-[#4ADE80]" />}
                  onClick={() => onSelectTool('select')}
                />
              </div>
            </Panel>

            {/* UTILITIES PANEL */}
            <Panel title="Utilities" last>
              <BigBtn
                active={activeTool === 'pan'}
                label="Pan"
                shortcut="Space"
                icon={<Hand className="w-5 h-5 text-[#E2E8F0]" />}
                onClick={() => onSelectTool('pan')}
              />
              <BigBtn
                label="Extents"
                shortcut="Z"
                icon={<Maximize2 className="w-5 h-5 text-[#38BDF8]" />}
                onClick={onZoomExtents}
              />
              <div className="flex flex-col justify-center gap-0.5">
                <MiniBtn
                  active={activeTool === 'measure'}
                  label="Measure"
                  shortcut="DI"
                  icon={<Compass className="w-3.5 h-3.5 text-[#FACC15]" />}
                  onClick={() => onSelectTool('measure')}
                />
                <MiniBtn
                  label="Zoom In"
                  icon={<Plus className="w-3.5 h-3.5" />}
                  onClick={() => onZoomBy(1.25)}
                />
                <MiniBtn
                  label="Zoom Out"
                  icon={<Minus className="w-3.5 h-3.5" />}
                  onClick={() => onZoomBy(0.8)}
                />
              </div>
            </Panel>
          </>
        )}

        {activeTab === 'insert' && (
          <>
            <Panel title="Block">
              {CAD_BLOCKS.map((blk) => (
                <BigBtn
                  key={blk.id}
                  active={activeTool === 'block_insert' && activeBlock === blk.id}
                  label={blk.label.split(' ')[0]}
                  shortcut={`Insert ${blk.label}: ${blk.desc}`}
                  icon={<Box className="w-5 h-5 text-[#4ADE80]" />}
                  onClick={() => {
                    onSelectBlock(blk.id);
                    onSelectTool('block_insert');
                  }}
                />
              ))}
            </Panel>
            <Panel title="Reference">
              <BigBtn
                label="Import DXF"
                icon={<Upload className="w-5 h-5 text-[#FACC15]" />}
                onClick={onImportClick}
              />
              <BigBtn
                label="New Blank"
                icon={<FilePlus2 className="w-5 h-5 text-[#60A5FA]" />}
                onClick={onNewDrawing}
              />
            </Panel>
            <Panel title="Templates" last>
              {CAD_TEMPLATES.map((tpl) => (
                <BigBtn
                  key={tpl.id}
                  label={tpl.title.split(' ')[0]}
                  icon={<FolderOpen className="w-5 h-5 text-[#38BDF8]" />}
                  onClick={() => onLoadTemplate(tpl.id)}
                />
              ))}
            </Panel>
          </>
        )}

        {activeTab === 'annotate' && (
          <>
            <Panel title="Text & Leaders">
              <BigBtn
                active={activeTool === 'text'}
                label="Single Text"
                shortcut="T"
                icon={<Type className="w-5 h-5 text-[#E2E8F0]" />}
                onClick={() => onSelectTool('text')}
              />
              <BigBtn
                active={activeTool === 'leader'}
                label="Leader"
                shortcut="LE"
                icon={<CornerUpRight className="w-5 h-5 text-[#38BDF8]" />}
                onClick={() => onSelectTool('leader')}
              />
            </Panel>
            <Panel title="Dimensions" last>
              <BigBtn
                active={activeTool === 'dim_linear'}
                label="Linear Dim"
                shortcut="DIM"
                icon={<Ruler className="w-5 h-5 text-[#4ADE80]" />}
                onClick={() => onSelectTool('dim_linear')}
              />
              <BigBtn
                active={activeTool === 'dim_aligned'}
                label="Aligned"
                shortcut="DAL"
                icon={<Ruler className="w-5 h-5 text-[#4ADE80] -rotate-45" />}
                onClick={() => onSelectTool('dim_aligned')}
              />
              <BigBtn
                active={activeTool === 'dim_angular'}
                label="Angular"
                shortcut="DAN"
                icon={<Triangle className="w-5 h-5 text-[#FACC15]" />}
                onClick={() => onSelectTool('dim_angular')}
              />
              <BigBtn
                active={activeTool === 'dim_radius' && dimRadiusMode === 'radius'}
                label="Radius"
                shortcut="DRA"
                icon={<CircleDot className="w-5 h-5 text-[#4ADE80]" />}
                onClick={() => {
                  onSetDimRadiusMode('radius');
                  onSelectTool('dim_radius');
                }}
              />
              <BigBtn
                active={activeTool === 'dim_radius' && dimRadiusMode === 'diameter'}
                label="Diameter"
                shortcut="DDI"
                icon={<Circle className="w-5 h-5 text-[#4ADE80]" />}
                onClick={() => {
                  onSetDimRadiusMode('diameter');
                  onSelectTool('dim_radius');
                }}
              />
              <BigBtn
                active={activeTool === 'measure'}
                label="Distance"
                shortcut="DI"
                icon={<Compass className="w-5 h-5 text-[#FACC15]" />}
                onClick={() => onSelectTool('measure')}
              />
              <BigBtn
                active={activeTool === 'measure_area'}
                label="Area"
                shortcut="AA"
                icon={<Square className="w-5 h-5 text-[#FACC15]" />}
                onClick={() => onSelectTool('measure_area')}
              />
            </Panel>
          </>
        )}

        {activeTab === 'parametric' && (
          <>
            <Panel title="Drafting Constraints">
              <BigBtn
                active={settings.ortho}
                label="Ortho"
                shortcut="F8"
                icon={<Square className="w-5 h-5 text-[#38BDF8]" />}
                onClick={() => onUpdateSettings({ ortho: !settings.ortho })}
              />
              <BigBtn
                active={settings.polar}
                label="Polar"
                shortcut="F10"
                icon={<Compass className="w-5 h-5 text-[#4ADE80]" />}
                onClick={() => onUpdateSettings({ polar: !settings.polar })}
              />
              <BigBtn
                active={settings.osnap}
                label="OSnap"
                shortcut="F3"
                icon={<Dot className="w-6 h-6 text-[#4ADE80]" />}
                onClick={() => onUpdateSettings({ osnap: !settings.osnap })}
              />
              <BigBtn
                active={settings.gridSnap}
                label="Grid Snap"
                shortcut="F9"
                icon={<Grid className="w-5 h-5 text-[#60A5FA]" />}
                onClick={() => onUpdateSettings({ gridSnap: !settings.gridSnap })}
              />
            </Panel>
            <Panel title="Polar Angle">
              <label className="flex flex-col gap-1 px-1 text-[10px] text-[#CBD5E1]">
                <span>Increment</span>
                <select
                  value={settings.polarAngleDeg}
                  onChange={(e) => onUpdateSettings({ polarAngleDeg: Number(e.target.value) })}
                  className="h-[22px] px-2 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[11px] font-mono text-white cursor-pointer"
                >
                  {[1, 5, 10, 15, 30, 45, 90].map((a) => (
                    <option key={a} value={a}>{a}°</option>
                  ))}
                </select>
              </label>
            </Panel>
            <Panel title="OSnap Modes" last>
              <div className="grid grid-cols-3 gap-x-3 gap-y-1 px-1 text-[10.5px] text-[#DCE2EA]">
                {(
                  [
                    ['endpoint', 'Endpoint'],
                    ['midpoint', 'Midpoint'],
                    ['center', 'Center'],
                    ['quadrant', 'Quadrant'],
                    ['intersection', 'Intersect'],
                    ['perpendicular', 'Perp'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-1 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={settings.osnapModes[key]}
                      onChange={(e) =>
                        onUpdateSettings({
                          osnapModes: { ...settings.osnapModes, [key]: e.target.checked },
                        })
                      }
                      className="accent-[#38BDF8]"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </Panel>
          </>
        )}

        {activeTab === 'view' && (
          <>
            <Panel title="Viewport">
              <BigBtn
                label="Zoom Fit"
                shortcut="Z"
                icon={<Maximize2 className="w-5 h-5 text-[#38BDF8]" />}
                onClick={onZoomExtents}
              />
              <div className="flex flex-col justify-center gap-0.5">
                <MiniBtn label="Zoom In" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => onZoomBy(1.25)} />
                <MiniBtn label="Zoom Out" icon={<Minus className="w-3.5 h-3.5" />} onClick={() => onZoomBy(0.8)} />
              </div>
              <BigBtn
                active={activeTool === 'pan'}
                label="Pan"
                icon={<Hand className="w-5 h-5 text-[#E2E8F0]" />}
                onClick={() => onSelectTool('pan')}
              />
              <BigBtn
                active={settings.showGrid}
                label="Grid"
                shortcut="F7"
                icon={<Grid className="w-5 h-5 text-[#94A3B8]" />}
                onClick={() => onUpdateSettings({ showGrid: !settings.showGrid })}
              />
              <BigBtn
                active={paperLight}
                label="Paper Bg"
                icon={paperLight ? <Moon className="w-5 h-5 text-[#FACC15]" /> : <Sun className="w-5 h-5 text-[#FACC15]" />}
                onClick={onTogglePaperLight}
              />
              <BigBtn
                active={isFullscreen}
                label={isFullscreen ? 'Exit Full' : 'Full Scrn'}
                icon={isFullscreen ? <Minimize2 className="w-5 h-5 text-[#38BDF8]" /> : <Maximize2 className="w-5 h-5 text-[#38BDF8]" />}
                onClick={onToggleFullscreen}
              />
            </Panel>
            <Panel title="Palettes" last>
              <BigBtn
                active={showInspector}
                label="Properties"
                shortcut="Ctrl+1"
                icon={<PanelRight className="w-5 h-5 text-[#38BDF8]" />}
                onClick={onToggleInspector}
              />
              <BigBtn
                label="Layers"
                icon={<Layers className="w-5 h-5 text-[#38BDF8]" />}
                onClick={onOpenLayersTab}
              />
            </Panel>
          </>
        )}

        {activeTab === 'manage' && (
          <>
            <Panel title="Display">
              <BigBtn
                active={settings.showLineWeight}
                label="Lineweight"
                icon={<Minus className="w-5 h-5 text-[#E2E8F0]" />}
                onClick={() => onUpdateSettings({ showLineWeight: !settings.showLineWeight })}
              />
              <BigBtn
                active={settings.dynamicInput}
                label="Dyn Input"
                shortcut="F12"
                icon={<Type className="w-5 h-5 text-[#38BDF8]" />}
                onClick={() => onUpdateSettings({ dynamicInput: !settings.dynamicInput })}
              />
              <BigBtn
                active={settings.autoDimension}
                label="Auto Dim"
                icon={<Ruler className="w-5 h-5 text-[#4ADE80]" />}
                onClick={() => onUpdateSettings({ autoDimension: !settings.autoDimension })}
              />
            </Panel>
            <Panel title="Color & Text">
              <div className="flex flex-col justify-center gap-1 px-1 text-[10px] text-[#CBD5E1]">
                <span className="leading-none">
                  {hasSelection ? `Selected Color (${CAD_COLORS.length})` : `Line Color (${CAD_COLORS.length})`}
                </span>
                <div className="flex items-center gap-1.5">
                  <div className="grid grid-rows-2 grid-flow-col gap-[3px]">
                    {CAD_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => onApplyColor(c.hex)}
                        title={`${c.name} (${c.hex})`}
                        style={{ backgroundColor: c.hex, width: '4mm', minWidth: '16px' }}
                        className={`h-[22px] rounded-[2px] border cursor-pointer transition-transform ${
                          activeColor.toLowerCase() === c.hex.toLowerCase()
                            ? 'border-white ring-2 ring-[#38BDF8] scale-105 z-10'
                            : 'border-[#525E71] hover:border-white hover:scale-105'
                        }`}
                      />
                    ))}
                  </div>
                  <input
                    type="color"
                    value={activeColor}
                    onChange={(e) => onApplyColor(e.target.value)}
                    title="Pick any custom color"
                    className="w-[22px] h-[47px] p-0 border border-[#525E71] rounded-[2px] bg-transparent cursor-pointer shrink-0"
                  />
                </div>
              </div>
              <BigBtn
                active={activeTool === 'text'}
                label="Text"
                shortcut="T"
                icon={<Type className="w-5 h-5 text-[#E2E8F0]" />}
                onClick={() => onSelectTool('text')}
              />
              <BigBtn
                active={activeTool === 'leader'}
                label="Leader"
                shortcut="LE"
                icon={<CornerUpRight className="w-5 h-5 text-[#38BDF8]" />}
                onClick={() => onSelectTool('leader')}
              />
            </Panel>
            <Panel title="Dimension Setup">
              <BigBtn
                active={activeTool === 'dim_linear'}
                label="Point to Point"
                shortcut="DIM"
                icon={<Ruler className="w-5 h-5 text-[#4ADE80]" />}
                onClick={() => onSelectTool('dim_linear')}
              />
              <BigBtn
                active={activeTool === 'dim_aligned'}
                label="Aligned"
                shortcut="DAL"
                icon={<Ruler className="w-5 h-5 text-[#38BDF8] -rotate-45" />}
                onClick={() => onSelectTool('dim_aligned')}
              />
              <BigBtn
                active={activeTool === 'dim_radius'}
                label="Radius / Dia"
                shortcut="DRA"
                icon={<CircleDot className="w-5 h-5 text-[#FACC15]" />}
                onClick={() => onSelectTool('dim_radius')}
              />
              <div className="flex flex-col justify-center gap-1 px-1 text-[10px] text-[#CBD5E1]">
                <label className="flex items-center gap-1 justify-between">
                  <span className="text-[#94A3B8]">Mode</span>
                  <select
                    value={settings.dimClickMode}
                    onChange={(e) =>
                      onUpdateSettings({ dimClickMode: e.target.value as '2point' | '1click' | '3point' })
                    }
                    className="h-[20px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10px] text-white"
                  >
                    <option value="2point">2-Point</option>
                    <option value="1click">1-Click</option>
                    <option value="3point">3-Point</option>
                  </select>
                </label>
                <label className="flex items-center gap-1 justify-between">
                  <span className="text-[#94A3B8]">Font</span>
                  <select
                    value={settings.dimStyle.fontFamily}
                    onChange={(e) =>
                      onUpdateSettings({
                        dimStyle: { ...settings.dimStyle, fontFamily: e.target.value as DimFontFamily },
                      })
                    }
                    className="h-[20px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10px] text-white"
                  >
                    {DIM_FONT_FAMILIES.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex flex-col justify-center gap-1 px-1 text-[10px] text-[#CBD5E1]">
                <div className="flex items-center gap-1">
                  <label className="flex items-center gap-1" title="Dimension Font Size (px)">
                    <span className="text-[#94A3B8]">Sz</span>
                    <input
                      type="number"
                      min={8}
                      max={32}
                      value={settings.dimStyle.fontSizePx}
                      onChange={(e) => {
                        const n = Math.max(8, Math.min(32, Number(e.target.value) || 13));
                        onUpdateSettings({ dimStyle: { ...settings.dimStyle, fontSizePx: n } });
                      }}
                      className="w-10 h-[20px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10px] font-mono text-white"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        dimStyle: {
                          ...settings.dimStyle,
                          fontWeight: settings.dimStyle.fontWeight === 'bold' ? 'normal' : 'bold',
                        },
                      })
                    }
                    title="Toggle Bold dimension font"
                    className={`h-[20px] px-1.5 rounded-[2px] border text-[10px] font-bold cursor-pointer ${
                      settings.dimStyle.fontWeight === 'bold'
                        ? 'bg-[#2563EB] border-[#60A5FA] text-white'
                        : 'bg-[#252B34] border-[#525E71] text-[#CBD5E1]'
                    }`}
                  >
                    B
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        dimStyle: { ...settings.dimStyle, showUnit: !settings.dimStyle.showUnit },
                      })
                    }
                    title="Show unit next to dimension value"
                    className={`h-[20px] px-1.5 rounded-[2px] border text-[9.5px] cursor-pointer ${
                      settings.dimStyle.showUnit
                        ? 'bg-[#2563EB] border-[#60A5FA] text-white'
                        : 'bg-[#252B34] border-[#525E71] text-[#CBD5E1]'
                    }`}
                  >
                    {docUnit}
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <label className="flex items-center gap-1" title="Decimal Places">
                    <span className="text-[#94A3B8]">Dec</span>
                    <select
                      value={settings.dimStyle.precision}
                      onChange={(e) =>
                        onUpdateSettings({
                          dimStyle: {
                            ...settings.dimStyle,
                            precision: Number(e.target.value) as 0 | 1 | 2 | 3 | 4,
                          },
                        })
                      }
                      className="h-[20px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10px] font-mono text-white"
                    >
                      <option value={0}>0</option>
                      <option value={1}>0.0</option>
                      <option value={2}>0.00</option>
                      <option value={3}>0.000</option>
                      <option value={4}>0.0000</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        dimStyle: { ...settings.dimStyle, showBox: !settings.dimStyle.showBox },
                      })
                    }
                    title="Toggle box outline around dimension text"
                    className={`h-[20px] px-1.5 rounded-[2px] border text-[9.5px] cursor-pointer ${
                      settings.dimStyle.showBox
                        ? 'bg-[#2563EB] border-[#60A5FA] text-white'
                        : 'bg-[#252B34] border-[#525E71] text-[#CBD5E1]'
                    }`}
                  >
                    Box
                  </button>
                  <div className="flex items-center gap-0.5 pl-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          dimStyle: { ...settings.dimStyle, fontSizePx: Math.max(6, settings.dimStyle.fontSizePx - 1) },
                        })
                      }
                      title="Make dimension font smaller"
                      className="px-1 h-[20px] rounded-[2px] bg-[#252B34] hover:bg-[#3B4759] border border-[#525E71] text-[9.5px] font-bold text-white cursor-pointer"
                    >
                      A−
                    </button>
                    <span className="text-[9.5px] font-mono text-[#CBD5E1] min-w-[20px] text-center">
                      {settings.dimStyle.fontSizePx}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          dimStyle: { ...settings.dimStyle, fontSizePx: Math.min(64, settings.dimStyle.fontSizePx + 1) },
                        })
                      }
                      title="Make dimension font bigger"
                      className="px-1 h-[20px] rounded-[2px] bg-[#252B34] hover:bg-[#3B4759] border border-[#525E71] text-[9.5px] font-bold text-white cursor-pointer"
                    >
                      A+
                    </button>
                  </div>
                </div>
              </div>
              <div className="flex flex-col justify-center gap-1 px-1 text-[10px] text-[#CBD5E1]">
                <div className="flex items-center gap-1">
                  <span className="text-[#94A3B8]">Arrow</span>
                  <select
                    value={settings.dimStyle.arrowStyle}
                    onChange={(e) =>
                      onUpdateSettings({
                        dimStyle: { ...settings.dimStyle, arrowStyle: e.target.value as DimArrowStyle },
                      })
                    }
                    className="h-[20px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10px] text-white"
                  >
                    <option value="arrow">Closed Filled</option>
                    <option value="arrow_open">Closed Blank</option>
                    <option value="tick">Tick</option>
                    <option value="dot">Dot</option>
                    <option value="none">None</option>
                  </select>
                  <button
                    type="button"
                    onClick={onOpenDimStyle}
                    title="Open Dimension Style Manager (DIMSTYLE)"
                    className="h-[20px] px-1.5 rounded-[2px] bg-[#2563EB] hover:bg-[#1D4ED8] border border-[#60A5FA]/70 text-[9.5px] font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    Dim Style
                  </button>
                  <input
                    type="number"
                    min={4}
                    max={18}
                    value={settings.dimStyle.arrowSize}
                    onChange={(e) => {
                      const n = Math.max(4, Math.min(18, Number(e.target.value) || 9));
                      onUpdateSettings({ dimStyle: { ...settings.dimStyle, arrowSize: n } });
                    }}
                    title="Arrow size (px)"
                    className="w-9 h-[20px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10px] font-mono text-white"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="flex items-center gap-0.5" title="Dimension Line Color">
                    <span className="text-[#94A3B8]">Ln</span>
                    <input
                      type="color"
                      value={settings.dimStyle.lineColor || '#4ADE80'}
                      onChange={(e) =>
                        onUpdateSettings({ dimStyle: { ...settings.dimStyle, lineColor: e.target.value } })
                      }
                      className="w-4 h-[18px] p-0 border border-[#525E71] rounded-[2px] bg-transparent cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center gap-0.5" title="Dimension Text Color">
                    <span className="text-[#94A3B8]">Tx</span>
                    <input
                      type="color"
                      value={settings.dimStyle.textColor || settings.dimStyle.lineColor || '#4ADE80'}
                      onChange={(e) =>
                        onUpdateSettings({ dimStyle: { ...settings.dimStyle, textColor: e.target.value } })
                      }
                      className="w-4 h-[18px] p-0 border border-[#525E71] rounded-[2px] bg-transparent cursor-pointer"
                    />
                  </label>
                  {(settings.dimStyle.lineColor || settings.dimStyle.textColor) && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          dimStyle: { ...settings.dimStyle, lineColor: '', textColor: '' },
                        })
                      }
                      title="Reset dimension colors to layer color"
                      className="h-[18px] px-1 rounded-[2px] bg-[#252B34] hover:bg-[#3B4759] border border-[#525E71] text-[9px] text-[#CBD5E1] cursor-pointer"
                    >
                      Auto
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-col justify-center gap-1 px-1 text-[10px] text-[#CBD5E1]">
                <label className="flex items-center justify-between gap-1" title="Extension line gap from object">
                  <span className="text-[#94A3B8]">Gap</span>
                  <input
                    type="number"
                    min={0}
                    max={14}
                    value={settings.dimStyle.extOffset}
                    onChange={(e) =>
                      onUpdateSettings({
                        dimStyle: {
                          ...settings.dimStyle,
                          extOffset: Math.max(0, Math.min(14, Number(e.target.value) || 0)),
                        },
                      })
                    }
                    className="w-10 h-[20px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10px] font-mono text-white"
                  />
                </label>
                <label className="flex items-center justify-between gap-1" title="Extension line overshoot beyond dimension line">
                  <span className="text-[#94A3B8]">Ext</span>
                  <input
                    type="number"
                    min={0}
                    max={18}
                    value={settings.dimStyle.extExtend}
                    onChange={(e) =>
                      onUpdateSettings({
                        dimStyle: {
                          ...settings.dimStyle,
                          extExtend: Math.max(0, Math.min(18, Number(e.target.value) || 0)),
                        },
                      })
                    }
                    className="w-10 h-[20px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10px] font-mono text-white"
                  />
                </label>
              </div>
            </Panel>
            <Panel title="Hatch & Civil Symbols">
              <div className="flex items-center gap-2 px-1 h-full">
                <div className="grid grid-cols-3 gap-1 pr-1.5 border-r border-[#4B5565]">
                  {HATCH_QUICK_PRESETS.map((preset) => {
                    const isPresetActive =
                      activeTool === 'hatch' &&
                      settings.hatchPattern === preset.pattern &&
                      (settings.hatchDashStyle ?? 'solid') === preset.dashStyle &&
                      Math.abs(settings.hatchSpacing - preset.spacing) < 0.05;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          onUpdateSettings({
                            hatchPattern: preset.pattern,
                            hatchDashStyle: preset.dashStyle,
                            hatchSpacing: preset.spacing,
                          });
                          onSelectTool('hatch');
                        }}
                        title={preset.title}
                        className={`h-[24px] px-1.5 rounded-[2px] border text-[9.5px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          isPresetActive
                            ? 'bg-[#0284C7] border-[#38BDF8] text-white'
                            : 'bg-[#1E293B] hover:bg-[#334155] border-[#475569] text-[#E2E8F0]'
                        }`}
                      >
                        {preset.shortLabel}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      ['concrete', 'RCC'],
                      ['granular', 'Granular'],
                      ['sand', 'Sand'],
                      ['steel', 'Steel'],
                      ['dashed', '- - -'],
                      ['brick', 'Brick'],
                      ['soil', 'Soil'],
                      ['ansi31', 'Diag 45°'],
                      ['angle30', 'Diag 30°'],
                      ['cross', 'Cross'],
                    ] as const
                  ).map(([id, shortLabel]) => {
                    const active = settings.hatchPattern === id && activeTool === 'hatch';
                    const selected = settings.hatchPattern === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          onUpdateSettings({ hatchPattern: id });
                          onSelectTool('hatch');
                        }}
                        title={`Set hatch to ${HATCH_PATTERNS.find((p) => p.id === id)?.label ?? shortLabel} and click inside any shape`}
                        className={`h-[24px] px-2 rounded-[2px] border text-[10px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#1D4ED8] border-[#60A5FA] text-white'
                            : selected
                              ? 'bg-[#334155] border-[#60A5FA] text-[#E6EAF0]'
                              : 'bg-[#252B34] hover:bg-[#334155] border-[#525E71] text-[#CBD5E1]'
                        }`}
                      >
                        {shortLabel}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-col justify-center gap-1 pl-1.5 border-l border-[#4B5565] text-[10px] text-[#CBD5E1]">
                  <div className="flex items-center gap-1">
                    <select
                      value={settings.hatchPattern}
                      onChange={(e) => {
                        onUpdateSettings({ hatchPattern: e.target.value as HatchPattern });
                        onSelectTool('hatch');
                      }}
                      title="All hatch symbols"
                      className="h-[22px] px-1.5 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10px] text-white cursor-pointer"
                    >
                      {HATCH_PATTERNS.map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                    </select>
                    <div className="flex items-center gap-0.5 pl-1 border-l border-[#4B5565]" title="Symbol line style: Solid, Dotted, Dash-Dash (- - -), or Dash-Dot (- · -)">
                      {(
                        [
                          ['solid', 'Solid', 'Solid lines'],
                          ['dotted', '···', 'Dotted line'],
                          ['dashed', '- -', 'Dash-Dash symbol (- - -)'],
                          ['dashdot', '-·-', 'Dash-Dot symbol (- · -)'],
                        ] as Array<[HatchDashStyle, string, string]>
                      ).map(([styleId, label, title]) => {
                        const isStyleActive = (settings.hatchDashStyle ?? 'solid') === styleId;
                        return (
                          <button
                            key={styleId}
                            type="button"
                            onClick={() => {
                              onUpdateSettings({ hatchDashStyle: styleId });
                              onSelectTool('hatch');
                            }}
                            title={title}
                            className={`h-[22px] px-1.5 rounded-[2px] border text-[9.5px] font-mono cursor-pointer whitespace-nowrap ${
                              isStyleActive
                                ? 'bg-[#0284C7] border-[#38BDF8] text-white font-semibold'
                                : 'bg-[#252B34] hover:bg-[#3B4759] border-[#525E71] text-[#CBD5E1]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[#94A3B8]">Gap</span>
                    {[1, 2, 3, 4, 5].map((mm) => (
                      <button
                        key={mm}
                        type="button"
                        onClick={() => {
                          onUpdateSettings({ hatchSpacing: mm });
                          onSelectTool('hatch');
                        }}
                        title={`Set hatch spacing to ${mm} mm`}
                        className={`h-[20px] px-1.5 rounded-[2px] border text-[9.5px] font-mono cursor-pointer whitespace-nowrap ${
                          Math.abs(settings.hatchSpacing - mm) < 0.05
                            ? 'bg-[#2563EB] border-[#60A5FA] text-white font-semibold'
                            : 'bg-[#252B34] hover:bg-[#3B4759] border-[#525E71] text-[#CBD5E1]'
                        }`}
                      >
                        {mm}mm
                      </button>
                    ))}
                    <input
                      type="number"
                      min={0.5}
                      max={50}
                      step={0.5}
                      value={settings.hatchSpacing}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isFinite(n) && n >= 0.5) {
                          onUpdateSettings({ hatchSpacing: Math.min(50, n) });
                        }
                      }}
                      title="Custom hatch spacing in mm"
                      className="w-10 h-[20px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10px] font-mono text-white text-center"
                    />
                  </div>
                </div>
              </div>
            </Panel>
            <Panel title="Units & Defaults" last>
              <div className="flex items-center gap-2.5 px-1 text-[10px] text-[#CBD5E1]">
                <label className="flex flex-col gap-0.5">
                  <span>Units</span>
                  <select
                    value={docUnit}
                    onChange={(e) => onChangeUnit(e.target.value as DrawingUnit)}
                    className="h-[22px] px-1.5 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white"
                  >
                    {(['mm', 'cm', 'm', 'in', 'ft'] as DrawingUnit[]).map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-0.5">
                  <span>Offset</span>
                  <input
                    type="number"
                    min={0.1}
                    value={settings.offsetDistance}
                    onChange={(e) => { const n = Number(e.target.value); if (n > 0) onUpdateSettings({ offsetDistance: n }); }}
                    className="w-14 h-[22px] px-1.5 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span>Fillet R</span>
                  <input
                    type="number"
                    min={0}
                    value={settings.filletRadius}
                    onChange={(e) => { const n = Number(e.target.value); if (n >= 0) onUpdateSettings({ filletRadius: n }); }}
                    className="w-14 h-[22px] px-1.5 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span>Chamfer</span>
                  <input
                    type="number"
                    min={0.1}
                    value={settings.chamferDistance}
                    onChange={(e) => { const n = Number(e.target.value); if (n > 0) onUpdateSettings({ chamferDistance: n }); }}
                    className="w-14 h-[22px] px-1.5 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span>Array R×C</span>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={settings.arrayRows}
                      onChange={(e) => onUpdateSettings({ arrayRows: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })}
                      className="w-10 h-[22px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white"
                    />
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={settings.arrayCols}
                      onChange={(e) => onUpdateSettings({ arrayCols: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })}
                      className="w-10 h-[22px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white"
                    />
                  </div>
                </label>
                <label className="flex flex-col gap-0.5">
                  <span>Polygon</span>
                  <input
                    type="number"
                    min={3}
                    max={24}
                    value={settings.polygonSides}
                    onChange={(e) => onUpdateSettings({ polygonSides: Math.max(3, Math.min(24, Number(e.target.value) || 6)) })}
                    className="w-12 h-[22px] px-1.5 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span>Text H</span>
                  <input
                    type="number"
                    min={1}
                    value={settings.textHeight}
                    onChange={(e) => { const n = Number(e.target.value); if (n >= 1) onUpdateSettings({ textHeight: n }); }}
                    className="w-12 h-[22px] px-1.5 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white"
                  />
                </label>
              </div>
            </Panel>
          </>
        )}

        {activeTab === 'dimension' && (
          <>
            <Panel title="Measure & Draw">
              <BigBtn
                active={activeTool === 'dim_linear'}
                label="Point to Point"
                shortcut="DIM"
                icon={<Ruler className="w-5 h-5 text-[#4ADE80]" />}
                onClick={() => onSelectTool('dim_linear')}
              />
              <BigBtn
                active={activeTool === 'dim_aligned'}
                label="Aligned"
                shortcut="DAL"
                icon={<Ruler className="w-5 h-5 text-[#38BDF8] -rotate-45" />}
                onClick={() => onSelectTool('dim_aligned')}
              />
              <BigBtn
                active={activeTool === 'dim_angular'}
                label="Angular"
                shortcut="DAN"
                icon={<Triangle className="w-5 h-5 text-[#FACC15]" />}
                onClick={() => onSelectTool('dim_angular')}
              />
              <BigBtn
                active={activeTool === 'dim_radius'}
                label="Radius / Dia"
                shortcut="DRA"
                icon={<CircleDot className="w-5 h-5 text-[#FB923C]" />}
                onClick={() => onSelectTool('dim_radius')}
              />
              <BigBtn
                active={settings.autoDimension}
                label="Auto Dim"
                shortcut="Live"
                icon={<Ruler className="w-5 h-5 text-[#22D3EE]" />}
                onClick={() => onUpdateSettings({ autoDimension: !settings.autoDimension })}
              />
              <BigBtn
                label="Dim Style"
                shortcut="DIMSTYLE"
                icon={<Ruler className="w-5 h-5 text-[#4ADE80]" />}
                onClick={onOpenDimStyle}
              />
            </Panel>

            <Panel title="Mode & Unit">
              <div className="flex flex-col justify-center gap-1.5 px-1 text-[10px] text-[#CBD5E1]">
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#94A3B8]">Click Mode</span>
                  <select
                    value={settings.dimClickMode}
                    onChange={(e) =>
                      onUpdateSettings({ dimClickMode: e.target.value as '2point' | '1click' | '3point' })
                    }
                    className="h-[22px] px-1.5 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] text-white cursor-pointer"
                  >
                    <option value="2point">2-Point (Edge → Pt)</option>
                    <option value="1click">1-Click Line</option>
                    <option value="3point">3-Point (Offset)</option>
                  </select>
                </label>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5">
                    <span className="text-[#94A3B8]">Unit</span>
                    <select
                      value={docUnit}
                      onChange={(e) => onChangeUnit(e.target.value as DrawingUnit)}
                      title="Change drawing & dimension unit"
                      className="h-[22px] px-1.5 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white cursor-pointer"
                    >
                      {(['mm', 'cm', 'm', 'in', 'ft'] as DrawingUnit[]).map((u) => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        dimStyle: { ...settings.dimStyle, showUnit: !settings.dimStyle.showUnit },
                      })
                    }
                    title="Show or hide unit label on dimensions"
                    className={`h-[22px] px-2 rounded-[2px] border text-[10px] font-medium cursor-pointer whitespace-nowrap ${
                      settings.dimStyle.showUnit
                        ? 'bg-[#2563EB] border-[#60A5FA] text-white'
                        : 'bg-[#252B34] border-[#525E71] text-[#CBD5E1]'
                    }`}
                  >
                    {settings.dimStyle.showUnit ? `Show ${docUnit}` : 'Hide Unit'}
                  </button>
                  <label className="flex items-center gap-1" title="Decimal places">
                    <span className="text-[#94A3B8]">Dec</span>
                    <select
                      value={settings.dimStyle.precision}
                      onChange={(e) =>
                        onUpdateSettings({
                          dimStyle: {
                            ...settings.dimStyle,
                            precision: Number(e.target.value) as 0 | 1 | 2 | 3 | 4,
                          },
                        })
                      }
                      className="h-[22px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white cursor-pointer"
                    >
                      <option value={0}>0</option>
                      <option value={1}>0.0</option>
                      <option value={2}>0.00</option>
                      <option value={3}>0.000</option>
                      <option value={4}>0.0000</option>
                    </select>
                  </label>
                </div>
              </div>
            </Panel>

            <Panel title="Dimension Font">
              <div className="flex flex-col justify-center gap-1.5 px-1 text-[10px] text-[#CBD5E1]">
                <div className="flex items-center gap-1.5">
                  <span className="text-[#94A3B8]">Font</span>
                  <select
                    value={settings.dimStyle.fontFamily}
                    onChange={(e) =>
                      onUpdateSettings({
                        dimStyle: { ...settings.dimStyle, fontFamily: e.target.value as DimFontFamily },
                      })
                    }
                    className="h-[22px] px-1.5 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] text-white cursor-pointer"
                  >
                    {DIM_FONT_FAMILIES.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        dimStyle: {
                          ...settings.dimStyle,
                          fontWeight: settings.dimStyle.fontWeight === 'bold' ? 'normal' : 'bold',
                        },
                      })
                    }
                    title="Bold dimension font"
                    className={`h-[22px] px-2.5 rounded-[2px] border text-[10.5px] font-bold cursor-pointer ${
                      settings.dimStyle.fontWeight === 'bold'
                        ? 'bg-[#2563EB] border-[#60A5FA] text-white'
                        : 'bg-[#252B34] border-[#525E71] text-[#CBD5E1]'
                    }`}
                  >
                    B Bold
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        dimStyle: { ...settings.dimStyle, showBox: !settings.dimStyle.showBox },
                      })
                    }
                    title="Toggle outline box around dimension text"
                    className={`h-[22px] px-2.5 rounded-[2px] border text-[10px] cursor-pointer ${
                      settings.dimStyle.showBox
                        ? 'bg-[#2563EB] border-[#60A5FA] text-white'
                        : 'bg-[#252B34] border-[#525E71] text-[#CBD5E1]'
                    }`}
                  >
                    Box
                  </button>
                </div>
              </div>
            </Panel>

            <Panel title="Font Size">
              <div className="flex flex-col justify-center gap-1.5 px-1 text-[10px] text-[#CBD5E1]">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        dimStyle: {
                          ...settings.dimStyle,
                          fontSizePx: Math.max(6, settings.dimStyle.fontSizePx - 1),
                        },
                      })
                    }
                    title="Decrease dimension font size (chota)"
                    className="px-1.5 h-[22px] rounded-[2px] bg-[#252B34] hover:bg-[#3B4759] border border-[#525E71] text-[10.5px] font-bold text-white cursor-pointer"
                  >
                    A−
                  </button>
                  <input
                    type="range"
                    min={6}
                    max={64}
                    value={settings.dimStyle.fontSizePx}
                    onChange={(e) =>
                      onUpdateSettings({
                        dimStyle: { ...settings.dimStyle, fontSizePx: Number(e.target.value) },
                      })
                    }
                    className="w-24 accent-[#38BDF8] cursor-pointer"
                    title="Slide to resize dimension font (6–64 px)"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        dimStyle: {
                          ...settings.dimStyle,
                          fontSizePx: Math.min(64, settings.dimStyle.fontSizePx + 1),
                        },
                      })
                    }
                    title="Increase dimension font size (bada)"
                    className="px-1.5 h-[22px] rounded-[2px] bg-[#252B34] hover:bg-[#3B4759] border border-[#525E71] text-[10.5px] font-bold text-white cursor-pointer"
                  >
                    A+
                  </button>
                  <input
                    type="number"
                    min={6}
                    max={64}
                    value={settings.dimStyle.fontSizePx}
                    onChange={(e) => {
                      const n = Math.max(6, Math.min(64, Number(e.target.value) || 13));
                      onUpdateSettings({ dimStyle: { ...settings.dimStyle, fontSizePx: n } });
                    }}
                    className="w-11 h-[22px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white text-center"
                    title="Type exact font size (6–64 px)"
                  />
                  <span className="text-[9.5px] text-[#94A3B8]">px</span>
                </div>
                <div className="flex items-center gap-0.5">
                  {[8, 10, 12, 14, 18, 24, 32, 48].map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ dimStyle: { ...settings.dimStyle, fontSizePx: sz } })
                      }
                      title={`Set dimension font size to ${sz} px`}
                      className={`h-[20px] min-w-[24px] px-1 rounded-[2px] border text-[9.5px] font-mono cursor-pointer transition-colors ${
                        settings.dimStyle.fontSizePx === sz
                          ? 'bg-[#2563EB] border-[#60A5FA] text-white font-bold'
                          : 'bg-[#252B34] hover:bg-[#3B4759] border-[#4A5669] text-[#CBD5E1]'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </Panel>

            <Panel title="Arrows, Color & Lines" last>
              <div className="flex flex-col justify-center gap-1.5 px-1 text-[10px] text-[#CBD5E1]">
                <div className="flex items-center gap-1.5">
                  <span className="text-[#94A3B8]">Arrow</span>
                  <select
                    value={settings.dimStyle.arrowStyle}
                    onChange={(e) =>
                      onUpdateSettings({
                        dimStyle: { ...settings.dimStyle, arrowStyle: e.target.value as DimArrowStyle },
                      })
                    }
                    className="h-[22px] px-1.5 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] text-white cursor-pointer"
                  >
                    <option value="arrow">Closed Filled</option>
                    <option value="arrow_open">Closed Blank</option>
                    <option value="tick">Tick</option>
                    <option value="dot">Dot</option>
                    <option value="none">None</option>
                  </select>
                  <input
                    type="number"
                    min={4}
                    max={18}
                    value={settings.dimStyle.arrowSize}
                    onChange={(e) => {
                      const n = Math.max(4, Math.min(18, Number(e.target.value) || 9));
                      onUpdateSettings({ dimStyle: { ...settings.dimStyle, arrowSize: n } });
                    }}
                    title="Arrow size (px)"
                    className="w-10 h-[22px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white"
                  />
                  <label className="flex items-center gap-1 ml-1" title="Gap from object edge">
                    <span className="text-[#94A3B8]">Gap</span>
                    <input
                      type="number"
                      min={0}
                      max={14}
                      value={settings.dimStyle.extOffset}
                      onChange={(e) =>
                        onUpdateSettings({
                          dimStyle: {
                            ...settings.dimStyle,
                            extOffset: Math.max(0, Math.min(14, Number(e.target.value) || 0)),
                          },
                        })
                      }
                      className="w-10 h-[22px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white"
                    />
                  </label>
                  <label className="flex items-center gap-1" title="Extension line overshoot">
                    <span className="text-[#94A3B8]">Ext</span>
                    <input
                      type="number"
                      min={0}
                      max={18}
                      value={settings.dimStyle.extExtend}
                      onChange={(e) =>
                        onUpdateSettings({
                          dimStyle: {
                            ...settings.dimStyle,
                            extExtend: Math.max(0, Math.min(18, Number(e.target.value) || 0)),
                          },
                        })
                      }
                      className="w-10 h-[22px] px-1 bg-[#252B34] border border-[#525E71] rounded-[2px] text-[10.5px] font-mono text-white"
                    />
                  </label>
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="flex items-center gap-1" title="Dimension Line Color (default White)">
                    <span className="text-[#94A3B8]">Line</span>
                    <input
                      type="color"
                      value={settings.dimStyle.lineColor || '#FFFFFF'}
                      onChange={(e) =>
                        onUpdateSettings({ dimStyle: { ...settings.dimStyle, lineColor: e.target.value } })
                      }
                      className="w-5 h-[20px] p-0 border border-[#525E71] rounded-[2px] bg-transparent cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center gap-1" title="Dimension Text Color">
                    <span className="text-[#94A3B8]">Text</span>
                    <input
                      type="color"
                      value={settings.dimStyle.textColor || settings.dimStyle.lineColor || '#FFFFFF'}
                      onChange={(e) =>
                        onUpdateSettings({ dimStyle: { ...settings.dimStyle, textColor: e.target.value } })
                      }
                      className="w-5 h-[20px] p-0 border border-[#525E71] rounded-[2px] bg-transparent cursor-pointer"
                    />
                  </label>
                  <div className="flex items-center gap-0.5 pl-0.5">
                    {['#FFFFFF', '#FF4D4D', '#FACC15', '#4ADE80', '#22D3EE', '#60A5FA'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            dimStyle: { ...settings.dimStyle, textColor: hex },
                          })
                        }
                        title={`Dimension text color ${hex}`}
                        style={{ backgroundColor: hex }}
                        className={`w-3.5 h-3.5 rounded-[2px] border cursor-pointer ${
                          (settings.dimStyle.textColor || settings.dimStyle.lineColor || '#FFFFFF').toUpperCase() === hex
                            ? 'border-white ring-1 ring-[#38BDF8]'
                            : 'border-[#525E71]'
                        }`}
                      />
                    ))}
                  </div>
                  {(settings.dimStyle.lineColor !== '#FFFFFF' || settings.dimStyle.textColor) && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          dimStyle: { ...settings.dimStyle, lineColor: '#FFFFFF', textColor: '', extColor: '' },
                        })
                      }
                      title="Reset dimension line to white"
                      className="h-[20px] px-1.5 rounded-[2px] bg-[#252B34] hover:bg-[#3B4759] border border-[#525E71] text-[9.5px] text-[#CBD5E1] cursor-pointer"
                    >
                      White Line
                    </button>
                  )}
                </div>
              </div>
            </Panel>
          </>
        )}

        {activeTab === 'output' && (
          <>
            <Panel title="PDF Sheet (A4 / A3)">
              <BigBtn
                label="PDF A4"
                shortcut="210×297 mm"
                icon={<Download className="w-5 h-5 text-[#F87171]" />}
                onClick={() => onExportPDF({ paperSize: 'a4', orientation: pdfOrientation })}
              />
              <BigBtn
                label="PDF A3"
                shortcut="297×420 mm"
                icon={<Download className="w-5 h-5 text-[#FB7185]" />}
                onClick={() => onExportPDF({ paperSize: 'a3', orientation: pdfOrientation })}
              />
              <div className="flex flex-col justify-center gap-1 px-1.5 text-[10px] text-[#CBD5E1]">
                <span className="text-[#94A3B8]">Page Layout</span>
                <div className="flex flex-col gap-1">
                  {(['landscape', 'portrait'] as PdfOrientation[]).map((orient) => (
                    <button
                      key={orient}
                      type="button"
                      onClick={() => setPdfOrientation(orient)}
                      className={`h-[20px] px-2 rounded-[2px] border text-[10px] cursor-pointer whitespace-nowrap ${
                        pdfOrientation === orient
                          ? 'bg-[#2563EB] border-[#60A5FA] text-white font-semibold'
                          : 'bg-[#252B34] hover:bg-[#3B4759] border-[#525E71] text-[#CBD5E1]'
                      }`}
                    >
                      {orient === 'landscape' ? 'Landscape' : 'Portrait'}
                    </button>
                  ))}
                </div>
              </div>
            </Panel>
            <Panel title="Website Library">
              <BigBtn
                label="Save File"
                shortcut="Ctrl+S"
                icon={<Save className="w-5 h-5 text-[#4ADE80]" />}
                onClick={onOpenSaveModal}
              />
              <BigBtn
                label={`My Files${savedCount > 0 ? ` (${savedCount})` : ''}`}
                shortcut="Ctrl+O"
                icon={<FolderOpen className="w-5 h-5 text-[#FACC15]" />}
                onClick={onOpenLibraryModal}
              />
            </Panel>
            <Panel title="Export Formats" last>
              <BigBtn
                label="Export DXF"
                icon={<Download className="w-5 h-5 text-[#38BDF8]" />}
                onClick={onExportDXF}
              />
              <BigBtn
                label="Export SVG"
                icon={<Download className="w-5 h-5 text-[#A78BFA]" />}
                onClick={onExportSVG}
              />
              <BigBtn
                label="Plot PNG"
                icon={<Printer className="w-5 h-5 text-[#E2E8F0]" />}
                onClick={onExportPNG}
              />
              <BigBtn
                label="Save JSON"
                icon={<Save className="w-5 h-5 text-[#4ADE80]" />}
                onClick={onExportJSON}
              />
              <BigBtn
                label="Import"
                icon={<Upload className="w-5 h-5 text-[#FACC15]" />}
                onClick={onImportClick}
              />
            </Panel>
          </>
        )}
      </div>

      {/* Row 4: File Tabs Bar (Start | Drawing.dlc | +) */}
      <div className="h-[22px] bg-[#252C36] border-b border-[#1A1F26] px-1 flex items-end gap-0.5 text-[10.5px]">
        <button
          type="button"
          onClick={() => setActiveTab('insert')}
          className="px-2.5 h-[19px] text-[#94A3B8] hover:text-white hover:bg-[#303946] rounded-t-[2px] cursor-pointer"
        >
          Start
        </button>
        <button
          type="button"
          onClick={onOpenLibraryModal}
          className="px-2.5 h-[19px] text-[#FDE047] hover:text-white hover:bg-[#303946] rounded-t-[2px] flex items-center gap-1 cursor-pointer"
        >
          <FolderOpen className="w-3 h-3" />
          <span>My Files{savedCount > 0 ? ` (${savedCount})` : ''}</span>
        </button>
        <div className="px-2.5 h-[20px] bg-[#212830] text-[#E6EAF0] border border-b-0 border-[#424E60] rounded-t-[2px] flex items-center gap-2 font-medium relative top-[1px]">
          <span className="truncate max-w-[200px]">{fileTabLabel}</span>
          <button
            type="button"
            onClick={onNewDrawing}
            title="Close / start new blank drawing"
            className="text-[#94A3B8] hover:text-white cursor-pointer"
          >
            <X className="w-2.5 h-2.5" />
          </button>
        </div>
        <button
          type="button"
          onClick={onNewDrawing}
          title="New blank drawing tab"
          className="w-[20px] h-[19px] flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#303946] rounded-t-[2px] cursor-pointer"
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>
    </header>
  );
});

TopRibbon.displayName = 'TopRibbon';
