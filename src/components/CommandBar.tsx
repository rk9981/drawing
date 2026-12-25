import React, { forwardRef, memo, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Wrench } from 'lucide-react';
import { formatNumber } from '../cad/geometry';
import type { CommandLogEntry, CommandOption, DraftingSettings, DrawingUnit, Point2D } from '../cad/types';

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
}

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
      },
      ref
    ) => {
      const [input, setInput] = useState('');
      const [expanded, setExpanded] = useState(false);
      const logRef = useRef<HTMLDivElement>(null);
      const coordRef = useRef<HTMLSpanElement>(null);
      const zoomRef = useRef<HTMLSpanElement>(null);
      const lastZoomRef = useRef<number>(-1);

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
      className={`px-1.5 h-[22px] rounded-[2px] text-[10px] font-mono font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
        active
          ? 'bg-[#2C4B72] border-[#4A90D9] text-[#E0F2FE]'
          : 'border-transparent text-[#9AA5B4] hover:text-white hover:bg-[#3A4352]'
      }`}
    >
      {label}
    </button>
  );

  return (
    <footer className="flex flex-col shrink-0 z-20 select-none">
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
        <div className="w-5 h-5 flex items-center justify-center rounded-[2px] bg-[#CBD5E1] text-[#334155] shrink-0" title="Command Line">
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

      {/* Bottom Model / Layout Tabs + Status Bar */}
      <div className="h-[26px] bg-[#2C333E] border-t border-[#1C222B] px-2 flex items-center justify-between gap-2 overflow-x-auto cad-scroll">
        {/* Left: Model / Layout1 Tabs + Live Coordinates */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center h-[26px]">
            <button
              type="button"
              onClick={() => onUpdateSettings({ paperLight: false })}
              className={`px-2.5 h-[22px] text-[10.5px] border-r border-[#1F252E] cursor-pointer ${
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
              className={`px-2.5 h-[22px] text-[10.5px] border-r border-[#1F252E] cursor-pointer ${
                settings.paperLight
                  ? 'bg-[#F8FAFC] text-[#0F172A] font-semibold border-t-2 border-t-[#4A90D9]'
                  : 'text-[#9AA5B4] hover:text-white hover:bg-[#3A4352]'
              }`}
            >
              Layout1
            </button>
          </div>

          <div className="flex items-center gap-2 font-mono text-[10.5px] tabular-nums text-[#CBD5E1] whitespace-nowrap">
            <span ref={coordRef}>0.00, 0.00, 0.00</span>
            <span className="text-[#566275]">|</span>
            <span ref={zoomRef} className="text-[#94A3B8]">100%</span>
            {selectedCount > 0 && (
              <>
                <span className="text-[#566275]">|</span>
                <span className="text-[#60A5FA]">{selectedCount} sel</span>
              </>
            )}
          </div>
        </div>

        {/* Right: Status Bar Toggles */}
        <div className="flex items-center gap-0.5 shrink-0">
          <select
            value={unit}
            onChange={(e) => onChangeUnit(e.target.value as DrawingUnit)}
            title="Drawing Units"
            className="bg-[#232933] border border-[#495466] rounded-[2px] px-1.5 h-[20px] text-[10px] font-mono text-[#E2E8F0] mr-1 cursor-pointer"
          >
            <option value="mm">mm</option>
            <option value="cm">cm</option>
            <option value="m">m</option>
            <option value="in">in</option>
            <option value="ft">ft</option>
          </select>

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
            title="Grid & Snap spacing (ultra-fine minimum 0.01mm)"
            className="h-[19px] px-1 bg-[#1B2129] border border-[#455061] rounded-[2px] text-[9.5px] font-mono text-[#E2E8F0] focus:outline-none focus:border-[#38BDF8] cursor-pointer"
          >
            <option value={0}>Auto (0.01mm+)</option>
            <option value={0.01}>0.01{unit}</option>
            <option value={0.05}>0.05{unit}</option>
            <option value={0.1}>0.1{unit}</option>
            <option value={0.25}>0.25{unit} (¼)</option>
            <option value={0.5}>0.5{unit} (½)</option>
            <option value={1}>1{unit}</option>
            <option value={2}>2{unit}</option>
            <option value={5}>5{unit}</option>
            <option value={10}>10{unit}</option>
          </select>
          <StatusToggle
            active={settings.dynamicInput}
            label="DYN"
            title="Dynamic Input (F12)"
            onClick={() => onUpdateSettings({ dynamicInput: !settings.dynamicInput })}
          />
          <StatusToggle
            active={settings.ortho}
            label="ORTHO"
            title="Restrict cursor orthogonally (F8)"
            onClick={() => onUpdateSettings({ ortho: !settings.ortho })}
          />
          <StatusToggle
            active={settings.polar}
            label="POLAR"
            title="Polar tracking (F10)"
            onClick={() => onUpdateSettings({ polar: !settings.polar })}
          />
          <StatusToggle
            active={settings.osnap}
            label="OSNAP"
            title="Object Snap (F3)"
            onClick={() => onUpdateSettings({ osnap: !settings.osnap })}
          />
          <StatusToggle
            active={settings.showLineWeight}
            label="LWT"
            title="Show/Hide Lineweight"
            onClick={() => onUpdateSettings({ showLineWeight: !settings.showLineWeight })}
          />
          <StatusToggle
            active={settings.autoDimension}
            label="ADIM"
            title="Auto-place permanent dimensions on drawn shapes"
            onClick={() => onUpdateSettings({ autoDimension: !settings.autoDimension })}
          />
        </div>
      </div>
    </footer>
  );
    }
  )
);

CommandBar.displayName = 'CommandBar';
