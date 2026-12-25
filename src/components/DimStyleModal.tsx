import React, { useEffect, useState } from 'react';
import { RotateCcw, Ruler, X } from 'lucide-react';
import {
  DIM_FONT_FAMILIES,
  type DimArrowStyle,
  type DimFontFamily,
  type DimTextAlignment,
  type DimTextVertical,
  type DimensionStyleSettings,
  type DrawingUnit,
} from '../cad/types';
import { formatNumber, getUnitDimDefaults, getUnitDivisorFromMm, resolveUnitDimFormat } from '../cad/geometry';

type DimStyleTab = 'lines' | 'arrows' | 'text' | 'units' | 'fit';

interface DimStyleModalProps {
  open: boolean;
  dimStyle: DimensionStyleSettings;
  docUnit: DrawingUnit;
  onChangeUnit: (u: DrawingUnit) => void;
  onApply: (next: DimensionStyleSettings) => void;
  onClose: () => void;
}

const STYLE_PRESETS: Array<{ id: string; label: string; desc: string; patch: Partial<DimensionStyleSettings> }> = [
  {
    id: 'standard',
    label: 'Standard',
    desc: 'Closed filled arrows, centered 5 m',
    patch: {
      styleName: 'Standard',
      arrowStyle: 'arrow',
      arrowSize: 11,
      textVertical: 'centered',
      textAlignment: 'aligned',
      showBox: false,
      showUnit: false,
      extOffset: 2,
      extExtend: 5,
      dimLineWeight: 1.2,
    },
  },
  {
    id: 'iso25',
    label: 'ISO-25',
    desc: 'Filled arrows, text above line',
    patch: {
      styleName: 'ISO-25',
      arrowStyle: 'arrow',
      arrowSize: 10,
      textVertical: 'above',
      textAlignment: 'aligned',
      textOffset: 4,
      showBox: false,
      showUnit: true,
      extOffset: 2,
      extExtend: 4,
      dimLineWeight: 1.0,
    },
  },
  {
    id: 'architectural',
    label: 'Architectural',
    desc: '45° ticks, bold text above line',
    patch: {
      styleName: 'Architectural',
      arrowStyle: 'tick',
      arrowSize: 10,
      textVertical: 'above',
      textAlignment: 'aligned',
      textOffset: 4,
      fontWeight: 'bold',
      showBox: false,
      showUnit: true,
      extOffset: 3,
      extExtend: 6,
      dimLineWeight: 1.2,
    },
  },
  {
    id: 'open_arrow',
    label: 'Closed Blank',
    desc: 'Hollow outlined arrows, centered',
    patch: {
      styleName: 'Closed Blank',
      arrowStyle: 'arrow_open',
      arrowSize: 12,
      textVertical: 'centered',
      textAlignment: 'aligned',
      showBox: false,
      showUnit: true,
      extOffset: 2,
      extExtend: 5,
      dimLineWeight: 1.2,
    },
  },
  {
    id: 'boxed',
    label: 'Boxed Label',
    desc: 'Framed dimension box with dots',
    patch: {
      styleName: 'Boxed Label',
      arrowStyle: 'dot',
      arrowSize: 10,
      textVertical: 'centered',
      textAlignment: 'horizontal',
      showBox: true,
      showUnit: true,
      extOffset: 2,
      extExtend: 4,
      dimLineWeight: 1.1,
    },
  },
];

function formatPreviewValue(val: number, ds: DimensionStyleSettings, unit: DrawingUnit): string {
  const scale = ds.scaleFactor && ds.scaleFactor > 0 ? ds.scaleFactor : 1000 / 23;
  const scaled = (val * scale) / getUnitDivisorFromMm(unit);
  const fmt = resolveUnitDimFormat(unit, ds);
  let num = fmt.suppressTrailingZeros ? formatNumber(scaled, fmt.precision) : scaled.toFixed(fmt.precision);
  if (ds.decimalSeparator === ',') num = num.replace('.', ',');
  const unitPart = fmt.showUnit ? ` ${unit}` : '';
  return `${ds.prefix ?? ''}${num}${unitPart}${ds.suffix ?? ''}`;
}

export const DimStyleModal: React.FC<DimStyleModalProps> = ({
  open,
  dimStyle,
  docUnit,
  onChangeUnit,
  onApply,
  onClose,
}) => {
  const [tab, setTab] = useState<DimStyleTab>('lines');
  const [draft, setDraft] = useState<DimensionStyleSettings>(dimStyle);

  useEffect(() => {
    if (open) {
      const fmt = resolveUnitDimFormat(docUnit, dimStyle);
      setDraft({ ...dimStyle, precision: fmt.precision, showUnit: fmt.showUnit, suppressTrailingZeros: fmt.suppressTrailingZeros });
    }
  }, [open, dimStyle, docUnit]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const update = (patch: Partial<DimensionStyleSettings>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const handleReset = () => {
    setDraft({
      styleName: 'Standard',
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
      dimLineWeight: 1.2,
      suppressDimLine1: false,
      suppressDimLine2: false,
      suppressExtLine1: false,
      suppressExtLine2: false,
      textVertical: 'centered',
      textAlignment: 'aligned',
      textOffset: 4,
      prefix: '',
      suffix: '',
      decimalSeparator: '.',
      suppressTrailingZeros: true,
      scaleFactor: 1000 / 23,
      overallScale: 1,
    });
  };

  // Live Preview geometry constants
  const lineCol = draft.lineColor || '#FFFFFF';
  const extCol = draft.extColor || lineCol;
  const txtCol = draft.textColor || lineCol;
  const lw = draft.dimLineWeight ?? 1.2;
  const oScale = Math.max(0.5, Math.min(2.2, draft.overallScale ?? 1));
  const aSz = Math.min(18, Math.max(5, (draft.arrowSize ?? 11) * oScale));
  const fPx = Math.min(20, Math.max(9, (draft.fontSizePx ?? 13) * 0.88 * oScale));
  const fWeight = draft.fontWeight === 'normal' ? 500 : 700;
  const extOff = Math.min(12, (draft.extOffset ?? 2) * oScale);
  const extExt = Math.min(14, (draft.extExtend ?? 5) * oScale);
  const fullExtH = Math.max(0, 26 - extOff) + extExt;
  const stubH = fullExtH / 6;
  const overH = extExt > 0 ? Math.min(extExt, stubH * 0.28) : 0;
  const backH = stubH - overH;
  const fullExtV = Math.max(0, 42 - extOff) + extExt;
  const stubV = fullExtV / 6;
  const overV = extExt > 0 ? Math.min(extExt, stubV * 0.28) : 0;
  const backV = stubV - overV;
  const tv = draft.textVertical ?? 'centered';
  const ta = draft.textAlignment ?? 'aligned';
  const tOff = Math.min(14, (draft.textOffset ?? 4) * oScale);
  const labelH = formatPreviewValue(5, draft, docUnit);
  const labelV = formatPreviewValue(3, draft, docUnit);
  const gapH = tv === 'centered' ? Math.min(58, Math.max(22, labelH.length * fPx * 0.36 + 7)) : 0;
  const gapV = tv === 'centered' ? Math.min(34, Math.max(14, fPx * 0.72 + 5)) : 0;
  const yTextH = tv === 'above' ? 38 - fPx * 0.55 - tOff : tv === 'below' ? 38 + fPx * 0.55 + tOff : 38;
  const xTextV = tv === 'above' ? 256 - fPx * 0.55 - tOff : tv === 'below' ? 256 + fPx * 0.55 + tOff : 256;

  const renderMarkerSvg = (tx: number, ty: number, dirRad: number) => {
    const st = draft.arrowStyle;
    if (st === 'none') return null;
    if (st === 'dot') {
      return <circle cx={tx} cy={ty} r={Math.max(2, aSz * 0.28)} fill={lineCol} />;
    }
    if (st === 'tick') {
      const half = Math.max(4, aSz * 0.55);
      const tAng = dirRad + Math.PI / 4;
      return (
        <line
          x1={tx - Math.cos(tAng) * half}
          y1={ty - Math.sin(tAng) * half}
          x2={tx + Math.cos(tAng) * half}
          y2={ty + Math.sin(tAng) * half}
          stroke={lineCol}
          strokeWidth={Math.max(1.8, lw + 0.5)}
        />
      );
    }
    const p1x = tx - aSz * Math.cos(dirRad - 0.3);
    const p1y = ty - aSz * Math.sin(dirRad - 0.3);
    const p2x = tx - aSz * Math.cos(dirRad + 0.3);
    const p2y = ty - aSz * Math.sin(dirRad + 0.3);
    return (
      <polygon
        points={`${tx},${ty} ${p1x},${p1y} ${p2x},${p2y}`}
        fill={st === 'arrow_open' ? '#141B24' : lineCol}
        stroke={st === 'arrow_open' ? lineCol : 'none'}
        strokeWidth={st === 'arrow_open' ? Math.max(1, lw) : 0}
      />
    );
  };

  return (
    <div
      className="fixed inset-0 z-[125] bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-3 select-none"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[740px] max-h-[90vh] bg-[#222831] border border-[#475569] rounded-[4px] shadow-2xl flex flex-col overflow-hidden text-[#E6EAF0]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-[#1B2129] border-b border-[#334155] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-[2px] bg-[#0EA5E9]/20 border border-[#38BDF8]/50 flex items-center justify-center">
              <Ruler className="w-4 h-4 text-[#38BDF8]" />
            </div>
            <div>
              <h2 className="text-[13.5px] font-semibold text-white leading-tight">
                Dimension Style Manager <span className="text-[10.5px] font-mono text-[#94A3B8] ml-1">DIMSTYLE</span>
              </h2>
              <p className="text-[10.5px] text-[#94A3B8]">
                Current style: <strong className="text-[#38BDF8]">{draft.styleName ?? 'Standard'}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Dimension Style Manager"
            className="p-1 rounded-[2px] text-[#94A3B8] hover:text-white hover:bg-[#334155] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Preview Window */}
        <div className="px-4 py-2.5 bg-[#141B24] border-b border-[#334155] shrink-0">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[9.5px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              Live Preview
            </span>
            <div className="flex flex-wrap gap-1">
              {STYLE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => update(p.patch)}
                  title={p.desc}
                  className={`px-2 py-0.5 rounded-[2px] text-[10px] border cursor-pointer ${
                    draft.styleName === p.label
                      ? 'bg-[#2563EB] border-[#60A5FA] text-white font-semibold'
                      : 'bg-[#1E2631] border-[#3E4C5F] text-[#CBD5E1] hover:bg-[#2A3544]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <svg viewBox="0 0 320 148" className="w-full h-[140px] rounded-[2px] border border-[#283342] bg-[#11171F]">
            {/* Grid */}
            <g stroke="#1C2634" strokeWidth="1">
              {Array.from({ length: 16 }, (_, i) => (
                <line key={`gx${i}`} x1={i * 20} y1={0} x2={i * 20} y2={148} />
              ))}
              {Array.from({ length: 8 }, (_, i) => (
                <line key={`gy${i}`} x1={0} y1={i * 20} x2={320} y2={i * 20} />
              ))}
            </g>
            {/* Sample rectangle geometry */}
            <rect x="48" y="64" width="166" height="62" fill="none" stroke="#E2E8F0" strokeWidth="1.5" />

            {/* Horizontal Dimension (5 m) */}
            {!draft.suppressExtLine1 && (
              <line x1="48" y1={38 + backH} x2="48" y2={38 - overH} stroke={extCol} strokeWidth={lw} />
            )}
            {!draft.suppressExtLine2 && (
              <line x1="214" y1={38 + backH} x2="214" y2={38 - overH} stroke={extCol} strokeWidth={lw} />
            )}
            {!draft.suppressDimLine1 && (
              <line x1="48" y1="38" x2={tv === 'centered' ? 131 - gapH : 131} y2="38" stroke={lineCol} strokeWidth={lw} />
            )}
            {!draft.suppressDimLine2 && (
              <line x1={tv === 'centered' ? 131 + gapH : 131} y1="38" x2="214" y2="38" stroke={lineCol} strokeWidth={lw} />
            )}
            {!draft.suppressDimLine1 && renderMarkerSvg(48, 38, Math.PI)}
            {!draft.suppressDimLine2 && renderMarkerSvg(214, 38, 0)}
            {draft.showBox && (
              <rect
                x={131 - (labelH.length * fPx * 0.34 + 6)}
                y={yTextH - fPx * 0.65}
                width={labelH.length * fPx * 0.68 + 12}
                height={fPx * 1.3}
                fill="#0F172A"
                stroke={lineCol}
                strokeWidth="0.9"
              />
            )}
            <text
              x="131"
              y={yTextH}
              fill={txtCol}
              fontFamily={draft.fontFamily}
              fontSize={fPx}
              fontWeight={fWeight}
              textAnchor="middle"
              dominantBaseline="middle"
            >
              {labelH}
            </text>

            {/* Vertical Dimension (3 m) */}
            {!draft.suppressExtLine1 && (
              <line x1={256 - backV} y1="64" x2={256 + overV} y2="64" stroke={extCol} strokeWidth={lw} />
            )}
            {!draft.suppressExtLine2 && (
              <line x1={256 - backV} y1="126" x2={256 + overV} y2="126" stroke={extCol} strokeWidth={lw} />
            )}
            {!draft.suppressDimLine1 && (
              <line x1="256" y1="64" x2="256" y2={tv === 'centered' ? 95 - gapV : 95} stroke={lineCol} strokeWidth={lw} />
            )}
            {!draft.suppressDimLine2 && (
              <line x1="256" y1={tv === 'centered' ? 95 + gapV : 95} y2="126" x2="256" stroke={lineCol} strokeWidth={lw} />
            )}
            {!draft.suppressDimLine1 && renderMarkerSvg(256, 64, -Math.PI / 2)}
            {!draft.suppressDimLine2 && renderMarkerSvg(256, 126, Math.PI / 2)}
            <text
              x={ta === 'aligned' ? xTextV : 256}
              y="95"
              fill={txtCol}
              fontFamily={draft.fontFamily}
              fontSize={fPx}
              fontWeight={fWeight}
              textAnchor="middle"
              dominantBaseline="middle"
              transform={ta === 'aligned' ? `rotate(-90 ${xTextV} 95)` : undefined}
            >
              {labelV}
            </text>
          </svg>
        </div>

        {/* Classic CAD Tabs */}
        <div className="flex items-end gap-0.5 px-3 pt-2 bg-[#1D232C] border-b border-[#3B4656] overflow-x-auto shrink-0">
          {([
            { id: 'lines', label: 'Lines' },
            { id: 'arrows', label: 'Symbols & Arrows' },
            { id: 'text', label: 'Text' },
            { id: 'units', label: 'Primary Units' },
            { id: 'fit', label: 'Fit & Scale' },
          ] as Array<{ id: DimStyleTab; label: string }>).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-[11px] rounded-t-[2px] border border-b-0 whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-[#222831] border-[#525E71] text-white font-semibold relative top-[1px]'
                  : 'border-transparent text-[#94A3B8] hover:text-white hover:bg-[#27303D]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto cad-scroll p-4 text-[11.5px]">
          {tab === 'lines' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3 bg-[#1A2029] border border-[#334155] rounded-[3px] space-y-2.5">
                <div className="text-[11px] font-semibold text-[#38BDF8] border-b border-[#2D3745] pb-1">
                  Dimension Lines
                </div>
                <div className="space-y-1.5">
                  <label className="flex items-center justify-between gap-2">
                    <span className="text-[#CBD5E1]">Color</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={draft.lineColor || '#FFFFFF'}
                        onChange={(e) => update({ lineColor: e.target.value })}
                        className="w-7 h-6 p-0 border border-[#475569] rounded-[2px] bg-transparent cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => update({ lineColor: '#FFFFFF' })}
                        className="px-2 py-0.5 text-[10px] rounded-[2px] bg-[#26303E] border border-[#475569] text-[#CBD5E1] cursor-pointer"
                      >
                        White
                      </button>
                    </div>
                  </label>
                  <div className="flex items-center gap-1">
                    {['#FFFFFF', '#FF4D4D', '#FACC15', '#4ADE80', '#22D3EE', '#60A5FA', '#FB923C', '#E879F9'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => update({ lineColor: hex })}
                        title={`Set dimension line color to ${hex}`}
                        style={{ backgroundColor: hex }}
                        className={`w-5 h-5 rounded-[2px] border cursor-pointer ${
                          (draft.lineColor || '#FFFFFF').toUpperCase() === hex ? 'border-white ring-1 ring-[#38BDF8]' : 'border-[#475569]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1]">Lineweight (px)</span>
                  <select
                    value={draft.dimLineWeight ?? 1.2}
                    onChange={(e) => update({ dimLineWeight: Number(e.target.value) })}
                    className="h-[26px] w-28 px-2 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] text-white cursor-pointer"
                  >
                    <option value={0.8}>0.8 px (Thin)</option>
                    <option value={1.0}>1.0 px</option>
                    <option value={1.2}>1.2 px (Default)</option>
                    <option value={1.6}>1.6 px</option>
                    <option value={2.0}>2.0 px (Thick)</option>
                    <option value={2.6}>2.6 px (Bold)</option>
                  </select>
                </label>
                <div className="pt-1 space-y-1.5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!draft.suppressDimLine1}
                      onChange={(e) => update({ suppressDimLine1: e.target.checked })}
                      className="accent-[#38BDF8]"
                    />
                    <span className="text-[#CBD5E1]">Suppress Dim Line 1</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!draft.suppressDimLine2}
                      onChange={(e) => update({ suppressDimLine2: e.target.checked })}
                      className="accent-[#38BDF8]"
                    />
                    <span className="text-[#CBD5E1]">Suppress Dim Line 2</span>
                  </label>
                </div>
              </div>

              <div className="p-3 bg-[#1A2029] border border-[#334155] rounded-[3px] space-y-2.5">
                <div className="text-[11px] font-semibold text-[#38BDF8] border-b border-[#2D3745] pb-1">
                  Extension Lines
                </div>
                <div className="space-y-1.5">
                  <label className="flex items-center justify-between gap-2">
                    <span className="text-[#CBD5E1]">Color</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={draft.extColor || draft.lineColor || '#FFFFFF'}
                        onChange={(e) => update({ extColor: e.target.value })}
                        className="w-7 h-6 p-0 border border-[#475569] rounded-[2px] bg-transparent cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => update({ extColor: '' })}
                        className="px-2 py-0.5 text-[10px] rounded-[2px] bg-[#26303E] border border-[#475569] text-[#CBD5E1] cursor-pointer"
                      >
                        Match Dim
                      </button>
                    </div>
                  </label>
                  <div className="flex items-center gap-1">
                    {['#FFFFFF', '#FF4D4D', '#FACC15', '#4ADE80', '#22D3EE', '#60A5FA', '#FB923C', '#E879F9'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => update({ extColor: hex })}
                        title={`Set extension line color to ${hex}`}
                        style={{ backgroundColor: hex }}
                        className={`w-5 h-5 rounded-[2px] border cursor-pointer ${
                          (draft.extColor || draft.lineColor || '#FFFFFF').toUpperCase() === hex ? 'border-white ring-1 ring-[#38BDF8]' : 'border-[#475569]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1]">Extend beyond dim lines</span>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={draft.extExtend}
                    onChange={(e) => update({ extExtend: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })}
                    className="h-[26px] w-20 px-2 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] font-mono text-white"
                  />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1]">Offset from origin</span>
                  <input
                    type="number"
                    min={0}
                    max={18}
                    value={draft.extOffset}
                    onChange={(e) => update({ extOffset: Math.max(0, Math.min(18, Number(e.target.value) || 0)) })}
                    className="h-[26px] w-20 px-2 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] font-mono text-white"
                  />
                </label>
                <div className="pt-1 space-y-1.5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!draft.suppressExtLine1}
                      onChange={(e) => update({ suppressExtLine1: e.target.checked })}
                      className="accent-[#38BDF8]"
                    />
                    <span className="text-[#CBD5E1]">Suppress Ext Line 1</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!draft.suppressExtLine2}
                      onChange={(e) => update({ suppressExtLine2: e.target.checked })}
                      className="accent-[#38BDF8]"
                    />
                    <span className="text-[#CBD5E1]">Suppress Ext Line 2</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {tab === 'arrows' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3 bg-[#1A2029] border border-[#334155] rounded-[3px] space-y-3">
                <div className="text-[11px] font-semibold text-[#38BDF8] border-b border-[#2D3745] pb-1">
                  Arrowheads
                </div>
                <div className="space-y-1.5">
                  {([
                    { id: 'arrow', label: 'Closed Filled', glyph: '◄── ──►' },
                    { id: 'arrow_open', label: 'Closed Blank (Open)', glyph: '◁── ──▷' },
                    { id: 'tick', label: 'Architectural Tick', glyph: '/── ──/' },
                    { id: 'dot', label: 'Dot', glyph: '●── ──●' },
                    { id: 'none', label: 'None', glyph: '───────' },
                  ] as Array<{ id: DimArrowStyle; label: string; glyph: string }>).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => update({ arrowStyle: a.id })}
                      className={`w-full px-3 py-1.5 rounded-[2px] border flex items-center justify-between text-[11px] cursor-pointer ${
                        draft.arrowStyle === a.id
                          ? 'bg-[#2C4B72] border-[#60A5FA] text-white font-semibold'
                          : 'bg-[#141A22] border-[#334155] text-[#CBD5E1] hover:bg-[#1E2733]'
                      }`}
                    >
                      <span>{a.label}</span>
                      <span className="font-mono text-[11px] opacity-85">{a.glyph}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 bg-[#1A2029] border border-[#334155] rounded-[3px] space-y-3">
                <div className="text-[11px] font-semibold text-[#38BDF8] border-b border-[#2D3745] pb-1">
                  Arrow Size
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[#CBD5E1]">Arrow size (px)</span>
                    <input
                      type="number"
                      min={4}
                      max={24}
                      value={draft.arrowSize}
                      onChange={(e) => update({ arrowSize: Math.max(4, Math.min(24, Number(e.target.value) || 11)) })}
                      className="h-[26px] w-20 px-2 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] font-mono text-white"
                    />
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={24}
                    value={draft.arrowSize}
                    onChange={(e) => update({ arrowSize: Number(e.target.value) })}
                    className="w-full accent-[#38BDF8] cursor-pointer"
                  />
                  <p className="text-[10px] text-[#94A3B8]">
                    Bigger arrow size makes arrowheads easier to read on large A3/A4 sheets and zoomed-out plans.
                  </p>
                </div>
              </div>
            </div>
          )}

          {tab === 'text' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3 bg-[#1A2029] border border-[#334155] rounded-[3px] space-y-2.5">
                <div className="text-[11px] font-semibold text-[#38BDF8] border-b border-[#2D3745] pb-1">
                  Text Appearance
                </div>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1]">Font style</span>
                  <select
                    value={draft.fontFamily}
                    onChange={(e) => update({ fontFamily: e.target.value as DimFontFamily })}
                    className="h-[26px] w-36 px-2 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] text-white cursor-pointer"
                  >
                    {DIM_FONT_FAMILIES.map((f) => (
                      <option key={f.id} value={f.id}>{f.label}</option>
                    ))}
                  </select>
                </label>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#CBD5E1]">Text height (px)</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => update({ fontSizePx: Math.max(6, draft.fontSizePx - 1) })}
                        title="Smaller font"
                        className="px-1.5 h-[24px] rounded-[2px] bg-[#26303E] hover:bg-[#334155] border border-[#475569] text-[10.5px] font-bold text-white cursor-pointer"
                      >
                        A−
                      </button>
                      <input
                        type="number"
                        min={6}
                        max={64}
                        value={draft.fontSizePx}
                        onChange={(e) => update({ fontSizePx: Math.max(6, Math.min(64, Number(e.target.value) || 13)) })}
                        className="h-[24px] w-14 px-1.5 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] font-mono text-white text-center"
                      />
                      <button
                        type="button"
                        onClick={() => update({ fontSizePx: Math.min(64, draft.fontSizePx + 1) })}
                        title="Bigger font"
                        className="px-1.5 h-[24px] rounded-[2px] bg-[#26303E] hover:bg-[#334155] border border-[#475569] text-[10.5px] font-bold text-white cursor-pointer"
                      >
                        A+
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={64}
                    value={draft.fontSizePx}
                    onChange={(e) => update({ fontSizePx: Number(e.target.value) })}
                    className="w-full accent-[#38BDF8] cursor-pointer"
                  />
                  <div className="flex items-center gap-1">
                    {[8, 10, 13, 18, 24, 32, 48].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => update({ fontSizePx: sz })}
                        className={`flex-1 py-0.5 rounded-[2px] border text-[9.5px] font-mono cursor-pointer ${
                          draft.fontSizePx === sz
                            ? 'bg-[#2563EB] border-[#60A5FA] text-white font-semibold'
                            : 'bg-[#141A22] border-[#3E4C5F] text-[#CBD5E1] hover:bg-[#1E2733]'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="flex items-center justify-between gap-2">
                    <span className="text-[#CBD5E1]">Text color</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={draft.textColor || draft.lineColor || '#FFFFFF'}
                        onChange={(e) => update({ textColor: e.target.value })}
                        className="w-7 h-6 p-0 border border-[#475569] rounded-[2px] bg-transparent cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => update({ textColor: '' })}
                        className="px-2 py-0.5 text-[10px] rounded-[2px] bg-[#26303E] border border-[#475569] text-[#CBD5E1] cursor-pointer"
                      >
                        Match Dim
                      </button>
                    </div>
                  </label>
                  <div className="flex items-center gap-1">
                    {['#FFFFFF', '#FF4D4D', '#FACC15', '#4ADE80', '#22D3EE', '#60A5FA', '#FB923C', '#E879F9'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => update({ textColor: hex })}
                        title={`Set dimension text color to ${hex}`}
                        style={{ backgroundColor: hex }}
                        className={`w-5 h-5 rounded-[2px] border cursor-pointer ${
                          (draft.textColor || draft.lineColor || '#FFFFFF').toUpperCase() === hex ? 'border-white ring-1 ring-[#38BDF8]' : 'border-[#475569]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-4 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.fontWeight === 'bold'}
                      onChange={(e) => update({ fontWeight: e.target.checked ? 'bold' : 'normal' })}
                      className="accent-[#38BDF8]"
                    />
                    <span className="text-[#CBD5E1]">Bold</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.showBox}
                      onChange={(e) => update({ showBox: e.target.checked })}
                      className="accent-[#38BDF8]"
                    />
                    <span className="text-[#CBD5E1]">Draw frame around text</span>
                  </label>
                </div>
              </div>

              <div className="p-3 bg-[#1A2029] border border-[#334155] rounded-[3px] space-y-2.5">
                <div className="text-[11px] font-semibold text-[#38BDF8] border-b border-[#2D3745] pb-1">
                  Text Placement &amp; Alignment
                </div>
                <div className="space-y-1">
                  <span className="text-[10.5px] text-[#94A3B8]">Vertical</span>
                  <div className="grid grid-cols-3 gap-1">
                    {([
                      { id: 'centered', label: 'Centered' },
                      { id: 'above', label: 'Above' },
                      { id: 'below', label: 'Below' },
                    ] as Array<{ id: DimTextVertical; label: string }>).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => update({ textVertical: v.id })}
                        className={`py-1 rounded-[2px] border text-[10.5px] cursor-pointer ${
                          (draft.textVertical ?? 'centered') === v.id
                            ? 'bg-[#2563EB] border-[#60A5FA] text-white font-semibold'
                            : 'bg-[#141A22] border-[#3E4C5F] text-[#CBD5E1]'
                        }`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="text-[10.5px] text-[#94A3B8]">Text Alignment</span>
                  <div className="grid grid-cols-2 gap-1">
                    {([
                      { id: 'aligned', label: 'Aligned with Line' },
                      { id: 'horizontal', label: 'Always Horizontal' },
                    ] as Array<{ id: DimTextAlignment; label: string }>).map((al) => (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => update({ textAlignment: al.id })}
                        className={`py-1 rounded-[2px] border text-[10.5px] cursor-pointer ${
                          (draft.textAlignment ?? 'aligned') === al.id
                            ? 'bg-[#2563EB] border-[#60A5FA] text-white font-semibold'
                            : 'bg-[#141A22] border-[#3E4C5F] text-[#CBD5E1]'
                        }`}
                      >
                        {al.label}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[#CBD5E1]">Offset from dim line (px)</span>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={draft.textOffset ?? 4}
                    onChange={(e) => update({ textOffset: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })}
                    className="h-[26px] w-20 px-2 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] font-mono text-white"
                  />
                </label>
              </div>
            </div>
          )}

          {tab === 'units' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3 bg-[#1A2029] border border-[#334155] rounded-[3px] space-y-2.5">
                <div className="text-[11px] font-semibold text-[#38BDF8] border-b border-[#2D3745] pb-1">
                  Linear Dimensions
                </div>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1]">Drawing unit</span>
                  <select
                    value={docUnit}
                    onChange={(e) => {
                      const nextUnit = e.target.value as DrawingUnit;
                      onChangeUnit(nextUnit);
                      const defaults = getUnitDimDefaults(nextUnit);
                      update({
                        precision: defaults.precision,
                        showUnit: defaults.showUnit,
                        suppressTrailingZeros: defaults.suppressTrailingZeros,
                      });
                    }}
                    className="h-[26px] w-28 px-2 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] font-mono text-white cursor-pointer"
                  >
                    <option value="mm">mm (Millimeter)</option>
                    <option value="cm">cm (Centimeter)</option>
                    <option value="m">m (Meter)</option>
                    <option value="in">in (Inch)</option>
                    <option value="ft">ft (Feet)</option>
                  </select>
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1]">Precision</span>
                  <select
                    value={draft.precision}
                    onChange={(e) => update({ precision: Number(e.target.value) as 0 | 1 | 2 | 3 | 4 })}
                    className="h-[26px] w-28 px-2 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] font-mono text-white cursor-pointer"
                  >
                    <option value={0}>0</option>
                    <option value={1}>0.0</option>
                    <option value={2}>0.00</option>
                    <option value={3}>0.000</option>
                    <option value={4}>0.0000</option>
                  </select>
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1]">Decimal separator</span>
                  <select
                    value={draft.decimalSeparator ?? '.'}
                    onChange={(e) => update({ decimalSeparator: e.target.value as '.' | ',' })}
                    className="h-[26px] w-28 px-2 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] text-white cursor-pointer"
                  >
                    <option value=".">Period ( . )</option>
                    <option value=",">Comma ( , )</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.showUnit}
                    onChange={(e) => update({ showUnit: e.target.checked })}
                    className="accent-[#38BDF8]"
                  />
                  <span className="text-[#CBD5E1]">Show unit label (e.g. 5 {docUnit})</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.suppressTrailingZeros ?? (docUnit !== 'm')}
                    onChange={(e) => update({ suppressTrailingZeros: e.target.checked })}
                    className="accent-[#38BDF8]"
                  />
                  <span className="text-[#CBD5E1]">Suppress trailing zeros (5.00 → 5)</span>
                </label>
              </div>

              <div className="p-3 bg-[#1A2029] border border-[#334155] rounded-[3px] space-y-2.5">
                <div className="text-[11px] font-semibold text-[#38BDF8] border-b border-[#2D3745] pb-1">
                  Prefix, Suffix &amp; Scale Factor
                </div>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1]">Prefix</span>
                  <input
                    type="text"
                    value={draft.prefix ?? ''}
                    onChange={(e) => update({ prefix: e.target.value })}
                    placeholder="e.g. L="
                    maxLength={12}
                    className="h-[26px] w-32 px-2 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] text-white placeholder-[#64748B]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1]">Suffix</span>
                  <input
                    type="text"
                    value={draft.suffix ?? ''}
                    onChange={(e) => update({ suffix: e.target.value })}
                    placeholder="e.g.  typ."
                    maxLength={12}
                    className="h-[26px] w-32 px-2 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] text-white placeholder-[#64748B]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1]">Measurement scale factor</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.001"
                    max="1000"
                    value={draft.scaleFactor ?? 1}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      update({ scaleFactor: Number.isFinite(v) && v > 0 ? v : 1 });
                    }}
                    className="h-[26px] w-24 px-2 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] font-mono text-white"
                  />
                </label>
                <p className="text-[10px] text-[#94A3B8]">
                  Use scale factor 1 for actual 1:1 length. Example: 0.01 converts cm drawing values to m labels.
                </p>
              </div>
            </div>
          )}

          {tab === 'fit' && (
            <div className="p-3 bg-[#1A2029] border border-[#334155] rounded-[3px] space-y-3 max-w-[460px]">
              <div className="text-[11px] font-semibold text-[#38BDF8] border-b border-[#2D3745] pb-1">
                Scale for Dimension Features
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[#CBD5E1]">Overall scale (Text, Arrows &amp; Offsets)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    max="3"
                    value={draft.overallScale ?? 1}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      update({ overallScale: Number.isFinite(v) ? Math.max(0.5, Math.min(3, v)) : 1 });
                    }}
                    className="h-[26px] w-20 px-2 bg-[#141A22] border border-[#475569] rounded-[2px] text-[11px] font-mono text-white"
                  />
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.5}
                  step={0.1}
                  value={draft.overallScale ?? 1}
                  onChange={(e) => update({ overallScale: Number(e.target.value) })}
                  className="w-full accent-[#38BDF8] cursor-pointer"
                />
                <div className="flex gap-1.5 pt-1">
                  {[0.75, 1, 1.25, 1.5, 2].map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => update({ overallScale: sc })}
                      className={`px-2.5 py-1 rounded-[2px] border text-[10.5px] font-mono cursor-pointer ${
                        (draft.overallScale ?? 1) === sc
                          ? 'bg-[#2563EB] border-[#60A5FA] text-white font-semibold'
                          : 'bg-[#141A22] border-[#3E4C5F] text-[#CBD5E1]'
                      }`}
                    >
                      {sc}×
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[10.5px] text-[#94A3B8]">
                Adjust overall scale to resize arrows, text height, extension gaps, and offsets together while keeping proportions identical.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-[#1B2129] border-t border-[#334155] shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="h-[30px] px-3 rounded-[2px] bg-[#26303E] hover:bg-[#334155] border border-[#475569] text-[11px] text-[#CBD5E1] flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Default</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-[30px] px-3.5 rounded-[2px] bg-[#2C3542] hover:bg-[#3A4556] border border-[#475569] text-[11.5px] text-[#E2E8F0] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onApply(draft);
                onClose();
              }}
              className="h-[30px] px-4 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[11.5px] font-semibold cursor-pointer"
            >
              Set Current &amp; OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
