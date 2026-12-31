import React, { forwardRef, memo, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Info, ShieldCheck, Wrench } from 'lucide-react';
import { formatNumber } from '../cad/geometry';
import type { CommandLogEntry, CommandOption, DraftingSettings, DrawingUnit, Point2D } from '../cad/types';
import type { LegalTab } from './LegalModal';

export interface CommandBarHandle {
  updateCoords: (pt: Point2D, zoom: number) => void;
}

interface CommandBarProps {
  prompt: string;
  options: CommandOption[];
  onTriggerOption: (key: string) => void;
  history: CommandLogEntry[];
  onSubmitCommand: (raw: string) => void;
  unit: DrawingUnit;
  onChangeUnit: (u: DrawingUnit) => void;
  settings: DraftingSettings;
  onUpdateSettings: (patch: Partial<DraftingSettings>) => void;
  selectedCount: number;
  onOpenLegal?: (tab: LegalTab) => void;
  onOpenAdmin?: () => void;
}

const POLAR_ANGLES = [5, 10, 15, 22.5, 30, 45, 90] as const;

const OSNAP_ITEMS: Array<{ key: keyof DraftingSettings['osnapModes']; label: string }> = [
  { key: 'endpoint', label: 'Endpoint' },
  { key: 'midpoint', label: 'Midpoint' },
  { key: 'center', label: 'Center' },
  { key: 'quadrant', label: 'Quadrant' },
  { key: 'intersection', label: 'Intersection' },
  { key: 'perpendicular', label: 'Perpendicular' },
];

const SCALE_PRESETS: Array<{ label: string; factor: number }> = [
  { label: '23mm=1m', factor: 1000 / 23 },
  { label: '30mm=1m', factor: 1000 / 30 },
  { label: '1:1', factor: 1 },
  { label: '1:10', factor: 10 },
  { label: '1:20', factor: 20 },
  { label: '1:50', factor: 50 },
  { label: '1:100', factor: 100 },
  { label: '1:200', factor: 200 },
];

export const CommandBar = memo(
  forwardRef<CommandBarHandle, CommandBarProps>(
    (
      {
        prompt,
        options,
        onTriggerOption,
        history,
        onSubmitCommand,
        unit,
        onChangeUnit,
        settings,
        onUpdateSettings,
        selectedCount,
        onOpenLegal,
        onOpenAdmin,
      },
      ref
    ) => {
      const [input, setInput] = useState('');
      const [expanded, setExpanded] = useState(false);
      const [openMenu, setOpenMenu] = useState<'polar' | 'osnap' | null>(null);
      const logRef = useRef<HTMLDivElement>(null);
      const coordRef = useRef<HTMLSpanElement>(null);
      const zoomRef = useRef<HTMLSpanElement>(null);
      const lastZoomRef = useRef<number>(-1);
      const menuWrapRef = useRef<HTMLDivElement>(null);

      useImperativeHandle(
        ref,
        () => ({
          updateCoords: (pt: Point2D, zoom: number) => {
            if (coordRef.current) {
              coordRef.current.textContent = `${formatNumber(pt.x, 2)}, ${formatNumber(pt.y, 2)}, 0.00`;
            }
            const pct = Math.round(zoom * 100);
            if (zoomRef.current && pct !== lastZoomRef.current) {
              lastZoomRef.current = pct;
              zoomRef.current.textContent = `${pct}%`;
            }
          },
        }),
        []
      );

      useEffect(() => {
        if (logRef.current) {
          logRef.current.scrollTop = logRef.current.scrollHeight;
        }
      }, [history, expanded]);

      useEffect(() => {
        if (!openMenu) return;
        const onDown = (e: PointerEvent) => {
          if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
            setOpenMenu(null);
          }
        };
        const onKey = (e: KeyboardEvent) => {
          if (e.key === 'Escape') setOpenMenu(null);
        };
        window.addEventListener('pointerdown', onDown);
        window.addEventListener('keydown', onKey);
        return () => {
          window.removeEventListener('pointerdown', onDown);
          window.removeEventListener('keydown', onKey);
        };
      }, [openMenu]);

      const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onSubmitCommand(input);
        setInput('');
      };

      const StatusToggle: React.FC<{
        active: boolean;
        label: string;
        title: string;
        onClick: () => void;
      }> = ({ active, label, title, onClick }) => (
        <button
          type="button"
          onClick={onClick}
          title={title}
          className={`px-1.5 h-[21px] rounded-[2px] text-[9.5px] font-mono font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
            active
              ? 'bg-[#2C4B72] border-[#4A90D9] text-[#E0F2FE]'
              : 'border-transparent text-[#A4B0C0] hover:text-white hover:bg-[#3A4352]'
          }`}
        >
          {label}
        </button>
      );

      const curScale =
        settings.dimStyle?.scaleFactor && settings.dimStyle.scaleFactor > 0
          ? settings.dimStyle.scaleFactor
          : 1000 / 23;
      const matchedScale = SCALE_PRESETS.find((p) => Math.abs(p.factor - curScale) < 0.05);
      const scaleValue = matchedScale ? String(matchedScale.factor) : 'custom';

      return (
        <footer className="relative flex flex-col shrink-0 z-20 select-none">
          {/* Expandable Command History (F2-style) */}
          {expanded && (
            <div
              ref={logRef}
              className="h-32 overflow-y-auto cad-scroll px-3 py-1.5 bg-[#1B2129] border-t border-[#434D5D] font-mono text-[11px] space-y-0.5"
            >
              {history.map((entry) => (
                <div
                  key={entry.id}
                  className={
                    entry.kind === 'error'
                      ? 'text-red-400'
                      : entry.kind === 'measure'
                        ? 'text-[#4ADE80]'
                        : entry.kind === 'command'
                          ? 'text-[#60A5FA]'
                          : 'text-[#CBD5E1]'
                  }
                >
                  {entry.text}
                </div>
              ))}
            </div>
          )}

          {/* Command Line Row */}
          <form
            onSubmit={handleSubmit}
            className="h-[30px] px-2 bg-[#E9EDF2] border-t border-b border-[#8C96A5] flex items-center gap-1.5 text-[#1E293B]"
          >
            <div
              className="w-5 h-5 flex items-center justify-center rounded-[2px] bg-[#CBD5E1] text-[#334155] shrink-0"
              title="Command Line"
            >
              <Wrench className="w-3 h-3" />
            </div>
            <span className="font-mono text-[11.5px] font-semibold text-[#1E293B] whitespace-nowrap shrink-0">
              {prompt}
            </span>

            {/* Clickable command bracket options like [Undo] [Close] [Dimensions] [Diameter] */}
            {options.length > 0 && (
              <div className="flex items-center gap-1 shrink-0 font-mono text-[11px]">
                <span className="text-[#475569]">[</span>
                {options.map((opt, idx) => (
                  <React.Fragment key={opt.key}>
                    <button
                      type="button"
                      onClick={() => onTriggerOption(opt.key)}
                      className="px-1 rounded-[2px] text-[#0369A1] hover:bg-[#BFDBFE] font-semibold underline decoration-[#38BDF8]/70 cursor-pointer"
                    >
                      {opt.label}
                    </button>
                    {idx < options.length - 1 && <span className="text-[#64748B]">/</span>}
                  </React.Fragment>
                ))}
                <span className="text-[#475569]">]:</span>
              </div>
            )}

            <input
              id="cad-command-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={options.length ? '' : 'Type a command (L, PL, REC, C, A, M, CO, O, TR, DIM, Z)'}
              autoComplete="off"
              spellCheck={false}
              className="flex-1 bg-transparent text-[11.5px] font-mono text-[#0F172A] placeholder-[#64748B] focus:outline-none min-w-[90px]"
            />
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? 'Hide command history' : 'Show command history'}
              className="p-0.5 text-[#475569] hover:text-[#0F172A] hover:bg-[#CBD5E1] rounded-[2px] cursor-pointer shrink-0"
            >
              {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </form>

          {/* Bottom Model / Layout Tabs + Full Classic CAD Status Bar */}
          <div
            ref={menuWrapRef}
            className="relative min-h-[28px] bg-[#2C333E] border-t border-[#1C222B] px-2 py-0.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1"
          >
            {/* Left: Model / Layout1 Tabs + Live Coordinates */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center h-[24px]">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ paperLight: false })}
                  className={`px-2 h-[22px] text-[10px] border-r border-[#1F252E] cursor-pointer ${
                    !settings.paperLight
                      ? 'bg-[#212830] text-white font-semibold border-t-2 border-t-[#4A90D9]'
                      : 'text-[#9AA5B4] hover:text-white hover:bg-[#3A4352]'
                  }`}
                >
                  Model
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ paperLight: true })}
                  className={`px-2 h-[22px] text-[10px] border-r border-[#1F252E] cursor-pointer ${
                    settings.paperLight
                      ? 'bg-[#F8FAFC] text-[#0F172A] font-semibold border-t-2 border-t-[#4A90D9]'
                      : 'text-[#9AA5B4] hover:text-white hover:bg-[#3A4352]'
                  }`}
                >
                  Layout1
                </button>
              </div>

              <div className="flex items-center gap-1.5 font-mono text-[10px] tabular-nums text-[#CBD5E1] whitespace-nowrap">
                <span ref={coordRef}>0.00, 0.00, 0.00</span>
                <span className="text-[#566275]">|</span>
                <span ref={zoomRef} className="text-[#94A3B8]">
                  100%
                </span>
                {selectedCount > 0 && (
                  <>
                    <span className="text-[#566275]">|</span>
                    <span className="text-[#60A5FA]">{selectedCount} sel</span>
                  </>
                )}
              </div>
            </div>

            {/* Right: Complete CAD Drafting Status Toggles */}
            <div className="flex flex-wrap items-center gap-0.5 shrink-0">
              <StatusToggle
                active={!settings.paperLight}
                label={settings.paperLight ? 'PAPER' : 'MODEL'}
                title="Toggle Model / Paper Space"
                onClick={() => onUpdateSettings({ paperLight: !settings.paperLight })}
              />
              <StatusToggle
                active={settings.showGrid}
                label="GRID"
                title="Display drawing grid (F7)"
                onClick={() => onUpdateSettings({ showGrid: !settings.showGrid })}
              />
              <StatusToggle
                active={settings.gridSnap}
                label="SNAP"
                title="Snap mode (F9)"
                onClick={() => onUpdateSettings({ gridSnap: !settings.gridSnap })}
              />
              <select
                value={settings.fixedGridStep ?? 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onUpdateSettings({ fixedGridStep: v > 0 ? v : undefined });
                }}
                title="Grid & Snap spacing (minimum 0.01mm)"
                className="h-[20px] px-1 bg-[#1B2129] border border-[#455061] rounded-[2px] text-[9.5px] font-mono text-[#E2E8F0] focus:outline-none focus:border-[#38BDF8] cursor-pointer"
              >
                <option value={0}>Auto</option>
                <option value={0.01}>0.01</option>
                <option value={0.05}>0.05</option>
                <option value={0.1}>0.1</option>
                <option value={0.25}>¼</option>
                <option value={0.5}>½</option>
                <option value={1}>1</option>
                <option value={2}>2</option>
                <option value={5}>5</option>
                <option value={10}>10</option>
              </select>

              <span className="mx-0.5 h-3.5 w-[1px] bg-[#455061]" />

              <StatusToggle
                active={settings.dynamicInput}
                label="DYN"
                title="Dynamic Input — live length & angle boxes near cursor (F12)"
                onClick={() => onUpdateSettings({ dynamicInput: !settings.dynamicInput })}
              />
              <StatusToggle
                active={settings.ortho}
                label="ORTHO"
                title="Ortho Mode — lock cursor 0°/90° (F8)"
                onClick={() =>
                  onUpdateSettings({
                    ortho: !settings.ortho,
                    polar: !settings.ortho ? false : settings.polar,
                  })
                }
              />

              {/* POLAR + Angle Picker Popover */}
              <div className="relative flex items-center">
                <StatusToggle
                  active={settings.polar}
                  label={`POLAR ${settings.polarAngleDeg}°`}
                  title="Polar Tracking (F10)"
                  onClick={() =>
                    onUpdateSettings({
                      polar: !settings.polar,
                      ortho: !settings.polar ? false : settings.ortho,
                    })
                  }
                />
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'polar' ? null : 'polar'))}
                  title="Choose Polar Tracking angle increment"
                  className="h-[21px] px-0.5 rounded-[2px] text-[#9AA5B4] hover:text-white hover:bg-[#3A4352] cursor-pointer"
                >
                  <ChevronUp className="w-3 h-3" />
                </button>
                {openMenu === 'polar' && (
                  <div className="absolute bottom-[27px] right-0 z-50 w-[124px] bg-[#222831] border border-[#525E71] rounded-[3px] shadow-2xl py-1 text-[10.5px] font-mono text-[#E2E8F0]">
                    <div className="px-2 py-0.5 text-[9px] uppercase tracking-wider text-[#94A3B8] border-b border-[#334155]">
                      Polar Angle
                    </div>
                    {POLAR_ANGLES.map((ang) => {
                      const active = settings.polarAngleDeg === ang;
                      return (
                        <button
                          key={ang}
                          type="button"
                          onClick={() => {
                            onUpdateSettings({ polarAngleDeg: ang, polar: true, ortho: false });
                            setOpenMenu(null);
                          }}
                          className={`w-full px-2.5 py-1 flex items-center justify-between cursor-pointer text-left ${
                            active ? 'bg-[#2563EB] text-white font-bold' : 'hover:bg-[#334155]'
                          }`}
                        >
                          <span>{ang}°</span>
                          {active && <span>✓</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* OSNAP + Modes Popover */}
              <div className="relative flex items-center">
                <StatusToggle
                  active={settings.osnap}
                  label="OSNAP"
                  title="Object Snap (F3)"
                  onClick={() => onUpdateSettings({ osnap: !settings.osnap })}
                />
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'osnap' ? null : 'osnap'))}
                  title="Configure Object Snap modes"
                  className="h-[21px] px-0.5 rounded-[2px] text-[#9AA5B4] hover:text-white hover:bg-[#3A4352] cursor-pointer"
                >
                  <ChevronUp className="w-3 h-3" />
                </button>
                {openMenu === 'osnap' && (
                  <div className="absolute bottom-[27px] right-0 z-50 w-[162px] bg-[#222831] border border-[#525E71] rounded-[3px] shadow-2xl py-1 text-[10.5px] font-mono text-[#E2E8F0]">
                    <div className="px-2.5 py-0.5 flex items-center justify-between text-[9px] uppercase tracking-wider text-[#94A3B8] border-b border-[#334155]">
                      <span>Object Snap</span>
                      <button
                        type="button"
                        onClick={() => {
                          const allOn = OSNAP_ITEMS.every((it) => settings.osnapModes[it.key]);
                          onUpdateSettings({
                            osnap: !allOn,
                            osnapModes: {
                              endpoint: !allOn,
                              midpoint: !allOn,
                              center: !allOn,
                              quadrant: !allOn,
                              intersection: !allOn,
                              perpendicular: !allOn,
                            },
                          });
                        }}
                        className="text-[#38BDF8] hover:underline cursor-pointer normal-case"
                      >
                        {OSNAP_ITEMS.every((it) => settings.osnapModes[it.key]) ? 'Clear' : 'All'}
                      </button>
                    </div>
                    {OSNAP_ITEMS.map((item) => {
                      const checked = settings.osnapModes[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              osnap: true,
                              osnapModes: { ...settings.osnapModes, [item.key]: !checked },
                            })
                          }
                          className="w-full px-2.5 py-1 flex items-center justify-between hover:bg-[#334155] cursor-pointer text-left"
                        >
                          <span className={checked ? 'text-white font-semibold' : 'text-[#94A3B8]'}>
                            {item.label}
                          </span>
                          <span className={checked ? 'text-[#4ADE80]' : 'text-[#475569]'}>
                            {checked ? '✓' : '○'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <span className="mx-0.5 h-3.5 w-[1px] bg-[#455061]" />

              <StatusToggle
                active={settings.showLineWeight}
                label="LWT"
                title="Show / Hide Lineweight Display"
                onClick={() => onUpdateSettings({ showLineWeight: !settings.showLineWeight })}
              />
              <StatusToggle
                active={settings.autoDimension}
                label="ADIM"
                title="Auto-place dimensions on drawn lines & shapes"
                onClick={() => onUpdateSettings({ autoDimension: !settings.autoDimension })}
              />

              <select
                value={scaleValue}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v > 0) {
                    onUpdateSettings({
                      dimStyle: { ...settings.dimStyle, scaleFactor: v },
                    });
                  }
                }}
                title="Annotation / Dimension Scale (23mm drawn = 1m / 1000mm)"
                className="h-[20px] px-1 bg-[#1B2129] border border-[#455061] rounded-[2px] text-[9.5px] font-mono text-[#7DD3FC] focus:outline-none focus:border-[#38BDF8] cursor-pointer"
              >
                {SCALE_PRESETS.map((p) => (
                  <option key={p.label} value={String(p.factor)}>
                    {p.label}
                  </option>
                ))}
                {scaleValue === 'custom' && (
                  <option value="custom">×{formatNumber(curScale, 2)}</option>
                )}
              </select>

              <select
                value={unit}
                onChange={(e) => onChangeUnit(e.target.value as DrawingUnit)}
                title="Drawing Units"
                className="bg-[#232933] border border-[#495466] rounded-[2px] px-1 h-[20px] text-[9.5px] font-mono text-[#E2E8F0] cursor-pointer"
              >
                <option value="mm">mm</option>
                <option value="cm">cm</option>
                <option value="m">m</option>
                <option value="in">in</option>
                <option value="ft">ft</option>
              </select>

              {onOpenLegal && (
                <button
                  type="button"
                  onClick={() => onOpenLegal('disclaimer')}
                  title="About, Disclaimer, Privacy Policy, Terms & Licenses"
                  className="inline-flex items-center gap-1 h-[20px] px-1.5 rounded-[2px] bg-[#232933] border border-[#495466] hover:border-[#38BDF8] text-[9.5px] text-[#CBD5E1] hover:text-white cursor-pointer"
                >
                  <Info className="w-3 h-3 text-[#38BDF8]" />
                  <span>Legal</span>
                </button>
              )}

              {onOpenAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  title="Owner Payment Verification Admin Panel"
                  className="inline-flex items-center gap-1 h-[20px] px-1.5 rounded-[2px] bg-[#232933] border border-[#495466] hover:border-[#38BDF8] text-[9.5px] text-[#CBD5E1] hover:text-white cursor-pointer"
                >
                  <ShieldCheck className="w-3 h-3 text-[#4ADE80]" />
                  <span>Admin</span>
                </button>
              )}
            </div>
          </div>
        </footer>
      );
    }
  )
);

CommandBar.displayName = 'CommandBar';
