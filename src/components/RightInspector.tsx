import React, { useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import { formatNumber, radToDeg, degToRad } from '../cad/geometry';
import { CAD_TEMPLATES } from '../cad/templates';
import {
  CAD_COLORS,
  HATCH_PATTERNS,
  LINE_TYPES,
  LINE_WEIGHTS,
  type CadDocument,
  type CadEntity,
  type CadLayer,
  type DraftingSettings,
  type HatchDashStyle,
  type HatchPattern,
  type LineType,
} from '../cad/types';

export type InspectorTab = 'properties' | 'layers' | 'templates';

interface RightInspectorProps {
  doc: CadDocument;
  selectedIds: string[];
  settings: DraftingSettings;
  activeTab?: InspectorTab;
  onChangeTab?: (tab: InspectorTab) => void;
  onUpdateSettings: (patch: Partial<DraftingSettings>) => void;
  onUpdateEntities: (ids: string[], updater: (e: CadEntity) => CadEntity) => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  onAddLayer: () => void;
  onUpdateLayer: (layerId: string, patch: Partial<CadLayer>) => void;
  onDeleteLayer: (layerId: string) => void;
  onSetActiveLayer: (layerId: string) => void;
  onLoadTemplate: (templateId: string) => void;
}

const NumField: React.FC<{
  label: string;
  value: number;
  onChange: (n: number) => void;
  step?: number;
}> = ({ label, value, onChange, step = 1 }) => (
  <label className="flex flex-col gap-0.5 min-w-0">
    <span className="text-[10px] text-[#8E99A8] font-medium">{label}</span>
    <input
      type="number"
      step={step}
      value={Number(value.toFixed(3))}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (Number.isFinite(n)) onChange(n);
      }}
      className="bg-[#16191E] border border-[#303744] focus:border-[#0EA5E9] rounded px-2 py-1 text-xs font-mono tabular-nums text-[#E6EAF0] focus:outline-none w-full"
    />
  </label>
);

export const RightInspector: React.FC<RightInspectorProps> = React.memo(({
  doc,
  selectedIds,
  settings,
  activeTab: controlledTab,
  onChangeTab,
  onUpdateSettings,
  onUpdateEntities,
  onDeleteSelected,
  onDuplicateSelected,
  onAddLayer,
  onUpdateLayer,
  onDeleteLayer,
  onSetActiveLayer,
  onLoadTemplate,
}) => {
  const [internalTab, setInternalTab] = useState<InspectorTab>('properties');
  const tab = controlledTab ?? internalTab;
  const setTab = (next: InspectorTab) => {
    setInternalTab(next);
    onChangeTab?.(next);
  };
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);

  const selectedEntities = doc.entities.filter((e) => selectedIds.includes(e.id));
  const single = selectedEntities.length === 1 ? selectedEntities[0] : null;

  const activeLayer = doc.layers.find((l) => l.id === doc.activeLayerId);

  const entityCountByLayer = new Map<string, number>();
  for (const e of doc.entities) {
    entityCountByLayer.set(e.layerId, (entityCountByLayer.get(e.layerId) ?? 0) + 1);
  }

  return (
    <aside className="w-[260px] bg-[#2D3440] border-l border-[#465265] flex flex-col shrink-0 h-full overflow-hidden">
      {/* Palette Header */}
      <div className="h-[24px] px-2.5 bg-[#222831] border-b border-[#3D4758] flex items-center justify-between text-[10px] font-semibold tracking-wider uppercase text-[#CBD5E1] shrink-0">
        <span>{tab === 'properties' ? 'Properties' : tab === 'layers' ? 'Layer Properties' : 'Templates'}</span>
        <span className="font-mono text-[#64748B]">CTRL+1</span>
      </div>

      {/* Tab Selector */}
      <div className="grid grid-cols-3 border-b border-[#434F61] bg-[#262C36] shrink-0">
        {(
          [
            { id: 'properties', label: 'Properties' },
            { id: 'layers', label: `Layers (${doc.layers.length})` },
            { id: 'templates', label: 'Templates' },
          ] as Array<{ id: InspectorTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`py-2 text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer border-b-2 ${
              tab === t.id
                ? 'border-[#4A90D9] text-white bg-[#353E4C]'
                : 'border-transparent text-[#9AA5B4] hover:text-[#E2E8F0]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto cad-scroll p-3 space-y-4">
        {tab === 'properties' && (
          <>
            {selectedEntities.length === 0 ? (
              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-semibold text-[#E6EAF0] mb-1">Drawing Summary</h3>
                  <p className="text-[11px] text-[#8E99A8]">
                    Select any object on the canvas to inspect or edit exact geometry, layer, color, and lineweight.
                  </p>
                </div>

                <div className="divide-y divide-[#2A313C] border-t border-b border-[#2A313C] text-xs">
                  <div className="flex justify-between py-2">
                    <span className="text-[#8E99A8]">Total Objects</span>
                    <span className="font-mono tabular-nums text-[#E6EAF0]">{doc.entities.length}</span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-[#8E99A8]">Active Layer</span>
                    <span className="flex items-center gap-1.5 text-[#E6EAF0]">
                      <span
                        className="w-2.5 h-2.5 rounded-sm border border-white/20"
                        style={{ backgroundColor: activeLayer?.color ?? '#fff' }}
                      />
                      {activeLayer?.name ?? '0'}
                    </span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-[#8E99A8]">Units</span>
                    <span className="font-mono text-[#E6EAF0]">{doc.unit}</span>
                  </div>
                </div>

                {/* Tool Defaults */}
                <div className="space-y-2.5 pt-1">
                  <h3 className="text-xs font-semibold text-[#E6EAF0]">Drafting Defaults</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <NumField
                      label="Polygon Sides"
                      value={settings.polygonSides}
                      onChange={(n) => onUpdateSettings({ polygonSides: Math.max(3, Math.min(24, Math.round(n))) })}
                    />
                    <NumField
                      label="Offset Dist"
                      value={settings.offsetDistance}
                      onChange={(n) => onUpdateSettings({ offsetDistance: Math.max(0.1, n) })}
                    />
                    <NumField
                      label="Text Height"
                      value={settings.textHeight}
                      onChange={(n) => onUpdateSettings({ textHeight: Math.max(1, n) })}
                    />
                    <NumField
                      label="Polar Angle °"
                      value={settings.polarAngleDeg}
                      onChange={(n) => onUpdateSettings({ polarAngleDeg: Math.max(1, Math.min(90, n)) })}
                    />
                    <NumField
                      label="Fillet Radius"
                      value={settings.filletRadius}
                      onChange={(n) => onUpdateSettings({ filletRadius: Math.max(0, n) })}
                    />
                    <NumField
                      label="Chamfer Dist"
                      value={settings.chamferDistance}
                      onChange={(n) => onUpdateSettings({ chamferDistance: Math.max(0.1, n) })}
                    />
                    <NumField
                      label="Array Rows"
                      value={settings.arrayRows}
                      onChange={(n) => onUpdateSettings({ arrayRows: Math.max(1, Math.min(20, Math.round(n))) })}
                    />
                    <NumField
                      label="Array Cols"
                      value={settings.arrayCols}
                      onChange={(n) => onUpdateSettings({ arrayCols: Math.max(1, Math.min(20, Math.round(n))) })}
                    />
                    <NumField
                      label="Array Spc X"
                      value={settings.arraySpacingX}
                      onChange={(n) => onUpdateSettings({ arraySpacingX: n })}
                    />
                    <NumField
                      label="Array Spc Y"
                      value={settings.arraySpacingY}
                      onChange={(n) => onUpdateSettings({ arraySpacingY: n })}
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] text-[#8E99A8] font-medium">Grid &amp; Snap Step (min 0.01{doc.unit})</span>
                    <div className="grid grid-cols-5 gap-1">
                      {([0, 0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10] as const).map((stepVal) => {
                        const cur = settings.fixedGridStep ?? 0;
                        const active = cur === stepVal;
                        return (
                          <button
                            key={stepVal}
                            type="button"
                            onClick={() => onUpdateSettings({ fixedGridStep: stepVal > 0 ? stepVal : undefined })}
                            className={`py-0.5 rounded border text-[9px] font-mono cursor-pointer ${
                              active
                                ? 'bg-[#2563EB] border-[#60A5FA] text-white font-semibold'
                                : 'bg-[#16191E] hover:bg-[#243040] border-[#303744] text-[#CBD5E1]'
                            }`}
                          >
                            {stepVal === 0 ? 'Auto' : stepVal === 0.25 ? '¼' : stepVal === 0.5 ? '½' : `${stepVal}`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-[#8E99A8] font-medium">Dimension Font Size</span>
                      <span className="text-[10px] font-mono text-[#CBD5E1]">{settings.dimStyle.fontSizePx}px</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            dimStyle: { ...settings.dimStyle, fontSizePx: Math.max(6, settings.dimStyle.fontSizePx - 1) },
                          })
                        }
                        className="px-1.5 py-0.5 rounded border border-[#303744] bg-[#16191E] hover:bg-[#243040] text-[10px] font-bold text-white cursor-pointer"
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
                        className="flex-1 accent-[#38BDF8] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            dimStyle: { ...settings.dimStyle, fontSizePx: Math.min(64, settings.dimStyle.fontSizePx + 1) },
                          })
                        }
                        className="px-1.5 py-0.5 rounded border border-[#303744] bg-[#16191E] hover:bg-[#243040] text-[10px] font-bold text-white cursor-pointer"
                      >
                        A+
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] text-[#8E99A8] font-medium">Hatch Pattern</span>
                      <select
                        value={settings.hatchPattern}
                        onChange={(e) => onUpdateSettings({ hatchPattern: e.target.value as HatchPattern })}
                        className="bg-[#16191E] border border-[#303744] rounded px-2 py-1 text-xs text-[#E6EAF0]"
                      >
                        {HATCH_PATTERNS.map((p) => (
                          <option key={p.id} value={p.id}>{p.label}</option>
                        ))}
                      </select>
                    </label>
                    <NumField
                      label="Hatch Spacing (mm)"
                      step={0.5}
                      value={settings.hatchSpacing}
                      onChange={(n) => onUpdateSettings({ hatchSpacing: Math.max(0.5, Math.min(50, n)) })}
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((mm) => (
                      <button
                        key={mm}
                        type="button"
                        onClick={() => onUpdateSettings({ hatchSpacing: mm })}
                        className={`flex-1 py-0.5 rounded border text-[10px] font-mono cursor-pointer ${
                          Math.abs(settings.hatchSpacing - mm) < 0.05
                            ? 'bg-[#2563EB] border-[#60A5FA] text-white font-semibold'
                            : 'bg-[#16191E] hover:bg-[#243040] border-[#303744] text-[#CBD5E1]'
                        }`}
                      >
                        {mm}mm
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] text-[#8E99A8] font-medium">Hatch Symbol Style</span>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          ['solid', 'Solid'],
                          ['dotted', 'Dotted'],
                          ['dashed', 'Dash'],
                          ['dashdot', 'D-Dot'],
                        ] as Array<[HatchDashStyle, string]>
                      ).map(([styleId, label]) => (
                        <button
                          key={styleId}
                          type="button"
                          onClick={() => onUpdateSettings({ hatchDashStyle: styleId })}
                          className={`py-1 rounded border text-[10px] font-mono cursor-pointer ${
                            (settings.hatchDashStyle ?? 'solid') === styleId
                              ? 'bg-[#0284C7] border-[#38BDF8] text-white font-semibold'
                              : 'bg-[#16191E] hover:bg-[#243040] border-[#303744] text-[#CBD5E1]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* OSNAP Modes */}
                <div className="space-y-2 pt-2 border-t border-[#2A313C]">
                  <h3 className="text-xs font-semibold text-[#E6EAF0]">Object Snap Modes</h3>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    {(
                      [
                        ['endpoint', 'Endpoint'],
                        ['midpoint', 'Midpoint'],
                        ['center', 'Center'],
                        ['quadrant', 'Quadrant'],
                        ['intersection', 'Intersect'],
                        ['perpendicular', 'Perpendicular'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-1.5 text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settings.osnapModes[key]}
                          onChange={(e) =>
                            onUpdateSettings({
                              osnapModes: { ...settings.osnapModes, [key]: e.target.checked },
                            })
                          }
                          className="accent-[#0EA5E9]"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold text-white">
                      {single ? single.type.replace('_', ' ').toUpperCase() : `${selectedEntities.length} Objects Selected`}
                    </h3>
                    <p className="text-[10px] text-[#8E99A8] font-mono">
                      {single ? single.id : 'Batch edit shared properties'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onDuplicateSelected}
                      title="Duplicate"
                      className="p-1.5 rounded text-[#CBD5E1] hover:bg-[#2A313C] hover:text-white cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onDeleteSelected}
                      title="Delete"
                      className="p-1.5 rounded text-red-400 hover:bg-red-500/20 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* General Properties */}
                <div className="space-y-2.5 pt-2 border-t border-[#2A313C]">
                  <label className="flex flex-col gap-0.5">
                    <span className="text-[10px] text-[#8E99A8] font-medium">Layer</span>
                    <select
                      value={single ? single.layerId : ''}
                      onChange={(e) => {
                        if (!e.target.value) return;
                        onUpdateEntities(selectedIds, (ent) => ({ ...ent, layerId: e.target.value }));
                      }}
                      className="bg-[#16191E] border border-[#303744] rounded px-2 py-1.5 text-xs text-[#E6EAF0]"
                    >
                      {!single && <option value="">Mixed / Keep</option>}
                      {doc.layers.map((ly) => (
                        <option key={ly.id} value={ly.id}>
                          {ly.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-[#8E99A8] font-medium">
                        Color ({CAD_COLORS.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateEntities(selectedIds, (ent) => ({ ...ent, color: undefined }))}
                        className="text-[10px] text-[#38BDF8] hover:underline cursor-pointer"
                      >
                        ByLayer
                      </button>
                    </div>
                    <div className="grid grid-cols-8 gap-1.5">
                      {CAD_COLORS.map((c) => {
                        const isActive = single?.color?.toUpperCase() === c.hex.toUpperCase();
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            title={`${c.name} (${c.hex})`}
                            onClick={() => onUpdateEntities(selectedIds, (ent) => ({ ...ent, color: c.hex }))}
                            className={`w-full h-[18px] rounded-[2px] border cursor-pointer transition-transform ${
                              isActive
                                ? 'border-white ring-2 ring-[#38BDF8] scale-105 z-10'
                                : 'border-white/20 hover:border-white hover:scale-105'
                            }`}
                            style={{ backgroundColor: c.hex, minWidth: '4mm' }}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] text-[#8E99A8] font-medium">Line Type</span>
                      <select
                        value={single?.lineType ?? 'bylayer'}
                        onChange={(e) => {
                          const v = e.target.value;
                          onUpdateEntities(selectedIds, (ent) => ({
                            ...ent,
                            lineType: v === 'bylayer' ? undefined : (v as LineType),
                          }));
                        }}
                        className="bg-[#16191E] border border-[#303744] rounded px-2 py-1 text-xs text-[#E6EAF0]"
                      >
                        <option value="bylayer">ByLayer</option>
                        {LINE_TYPES.map((lt) => (
                          <option key={lt.id} value={lt.id}>
                            {lt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] text-[#8E99A8] font-medium">Weight (mm)</span>
                      <select
                        value={single?.lineWeight ?? 'bylayer'}
                        onChange={(e) => {
                          const v = e.target.value;
                          onUpdateEntities(selectedIds, (ent) => ({
                            ...ent,
                            lineWeight: v === 'bylayer' ? undefined : Number(v),
                          }));
                        }}
                        className="bg-[#16191E] border border-[#303744] rounded px-2 py-1 text-xs font-mono text-[#E6EAF0]"
                      >
                        <option value="bylayer">ByLayer</option>
                        {LINE_WEIGHTS.map((w) => (
                          <option key={w} value={w}>
                            {w.toFixed(2)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                {/* Single Entity Geometry */}
                {single && (
                  <div className="space-y-2.5 pt-2.5 border-t border-[#2A313C]">
                    <h4 className="text-[11px] font-semibold text-[#CBD5E1]">Geometry</h4>

                    {single.type === 'line' && (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <NumField
                            label="Start X"
                            value={single.x1}
                            onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'line' ? { ...e, x1: v } : e))}
                          />
                          <NumField
                            label="Start Y"
                            value={single.y1}
                            onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'line' ? { ...e, y1: v } : e))}
                          />
                          <NumField
                            label="End X"
                            value={single.x2}
                            onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'line' ? { ...e, x2: v } : e))}
                          />
                          <NumField
                            label="End Y"
                            value={single.y2}
                            onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'line' ? { ...e, y2: v } : e))}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] text-[#94A3B8] pt-1 font-mono tabular-nums">
                          <span>Len: {formatNumber(Math.hypot(single.x2 - single.x1, single.y2 - single.y1), 2)} {doc.unit}</span>
                          <span>∠ {formatNumber(radToDeg(Math.atan2(single.y2 - single.y1, single.x2 - single.x1)), 1)}°</span>
                        </div>
                      </>
                    )}

                    {single.type === 'rect' && (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <NumField
                            label="Origin X"
                            value={single.x}
                            onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'rect' ? { ...e, x: v } : e))}
                          />
                          <NumField
                            label="Origin Y"
                            value={single.y}
                            onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'rect' ? { ...e, y: v } : e))}
                          />
                          <NumField
                            label="Width"
                            value={single.width}
                            onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'rect' ? { ...e, width: v } : e))}
                          />
                          <NumField
                            label="Height"
                            value={single.height}
                            onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'rect' ? { ...e, height: v } : e))}
                          />
                        </div>
                        <div className="text-[11px] text-[#94A3B8] font-mono tabular-nums">
                          Area: {formatNumber(Math.abs(single.width * single.height), 2)} {doc.unit}²
                        </div>
                      </>
                    )}

                    {single.type === 'circle' && (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <NumField
                            label="Center X"
                            value={single.cx}
                            onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'circle' ? { ...e, cx: v } : e))}
                          />
                          <NumField
                            label="Center Y"
                            value={single.cy}
                            onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'circle' ? { ...e, cy: v } : e))}
                          />
                          <NumField
                            label="Radius"
                            value={single.r}
                            onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'circle' ? { ...e, r: Math.max(0.1, v) } : e))}
                          />
                          <NumField
                            label="Diameter"
                            value={single.r * 2}
                            onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'circle' ? { ...e, r: Math.max(0.1, v / 2) } : e))}
                          />
                        </div>
                        <div className="text-[11px] text-[#94A3B8] font-mono tabular-nums">
                          Circumference: {formatNumber(Math.PI * 2 * single.r, 2)} {doc.unit}
                        </div>
                      </>
                    )}

                    {single.type === 'arc' && (
                      <div className="grid grid-cols-2 gap-2">
                        <NumField
                          label="Center X"
                          value={single.cx}
                          onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'arc' ? { ...e, cx: v } : e))}
                        />
                        <NumField
                          label="Center Y"
                          value={single.cy}
                          onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'arc' ? { ...e, cy: v } : e))}
                        />
                        <NumField
                          label="Radius"
                          value={single.r}
                          onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'arc' ? { ...e, r: Math.max(0.1, v) } : e))}
                        />
                        <NumField
                          label="Start °"
                          value={radToDeg(single.startAngle)}
                          onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'arc' ? { ...e, startAngle: degToRad(v) } : e))}
                        />
                        <NumField
                          label="End °"
                          value={radToDeg(single.endAngle)}
                          onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'arc' ? { ...e, endAngle: degToRad(v) } : e))}
                        />
                      </div>
                    )}

                    {single.type === 'polygon' && (
                      <div className="grid grid-cols-2 gap-2">
                        <NumField
                          label="Center X"
                          value={single.cx}
                          onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'polygon' ? { ...e, cx: v } : e))}
                        />
                        <NumField
                          label="Center Y"
                          value={single.cy}
                          onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'polygon' ? { ...e, cy: v } : e))}
                        />
                        <NumField
                          label="Radius"
                          value={single.r}
                          onChange={(v) => onUpdateEntities([single.id], (e) => (e.type === 'polygon' ? { ...e, r: Math.max(0.1, v) } : e))}
                        />
                        <NumField
                          label="Sides"
                          value={single.sides}
                          onChange={(v) =>
                            onUpdateEntities([single.id], (e) =>
                              e.type === 'polygon' ? { ...e, sides: Math.max(3, Math.round(v)) } : e
                            )
                          }
                        />
                      </div>
                    )}

                    {single.type === 'text' && (
                      <div className="space-y-2">
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[10px] text-[#8E99A8] font-medium">Content</span>
                          <input
                            type="text"
                            value={single.text}
                            onChange={(ev) =>
                              onUpdateEntities([single.id], (e) => (e.type === 'text' ? { ...e, text: ev.target.value } : e))
                            }
                            className="bg-[#16191E] border border-[#303744] rounded px-2 py-1 text-xs text-white"
                          />
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <NumField
                            label="Height"
                            value={single.height}
                            onChange={(v) =>
                              onUpdateEntities([single.id], (e) => (e.type === 'text' ? { ...e, height: Math.max(0.5, v) } : e))
                            }
                          />
                          <NumField
                            label="Angle °"
                            value={Math.round((((radToDeg(single.rotation) % 360) + 360) % 360) * 10) / 10}
                            onChange={(v) =>
                              onUpdateEntities([single.id], (e) =>
                                e.type === 'text' ? { ...e, rotation: degToRad(((v % 360) + 360) % 360) } : e
                              )
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              title="Rotate -1°"
                              onClick={() =>
                                onUpdateEntities([single.id], (e) => {
                                  if (e.type !== 'text') return e;
                                  const cur = Math.round(((radToDeg(e.rotation) % 360) + 360) % 360);
                                  return { ...e, rotation: degToRad((((cur - 1) % 360) + 360) % 360) };
                                })
                              }
                              className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono bg-[#16191E] border border-[#303744] text-[#CBD5E1] hover:border-[#38BDF8] cursor-pointer shrink-0"
                            >
                              −1°
                            </button>
                            <input
                              type="range"
                              min={0}
                              max={359}
                              step={1}
                              value={Math.round(((radToDeg(single.rotation) % 360) + 360) % 360) % 360}
                              onChange={(ev) =>
                                onUpdateEntities([single.id], (e) =>
                                  e.type === 'text' ? { ...e, rotation: degToRad(Number(ev.target.value)) } : e
                                )
                              }
                              className="flex-1 min-w-0 accent-[#0EA5E9] cursor-pointer"
                              title="Rotate text in 1° steps (0°–359°)"
                            />
                            <button
                              type="button"
                              title="Rotate +1°"
                              onClick={() =>
                                onUpdateEntities([single.id], (e) => {
                                  if (e.type !== 'text') return e;
                                  const cur = Math.round(((radToDeg(e.rotation) % 360) + 360) % 360);
                                  return { ...e, rotation: degToRad((((cur + 1) % 360) + 360) % 360) };
                                })
                              }
                              className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono bg-[#16191E] border border-[#303744] text-[#CBD5E1] hover:border-[#38BDF8] cursor-pointer shrink-0"
                            >
                              +1°
                            </button>
                          </div>
                          <div className="grid grid-cols-5 gap-1">
                            {[0, 45, 90, 180, 270].map((deg) => {
                              const curDeg = Math.round(((radToDeg(single.rotation) % 360) + 360) % 360) % 360;
                              return (
                                <button
                                  key={deg}
                                  type="button"
                                  onClick={() =>
                                    onUpdateEntities([single.id], (e) =>
                                      e.type === 'text' ? { ...e, rotation: degToRad(deg) } : e
                                    )
                                  }
                                  className={`py-0.5 rounded-[2px] text-[10px] font-mono border cursor-pointer ${
                                    curDeg === deg
                                      ? 'bg-[#0EA5E9] border-[#38BDF8] text-white'
                                      : 'bg-[#16191E] border-[#303744] text-[#CBD5E1] hover:border-[#38BDF8]'
                                  }`}
                                >
                                  {deg}°
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}

                    {single.type === 'hatch' && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex flex-col gap-0.5">
                            <span className="text-[10px] text-[#8E99A8] font-medium">Pattern</span>
                            <select
                              value={single.pattern}
                              onChange={(ev) =>
                                onUpdateEntities([single.id], (e) =>
                                  e.type === 'hatch' ? { ...e, pattern: ev.target.value as HatchPattern } : e
                                )
                              }
                              className="bg-[#16191E] border border-[#303744] rounded px-2 py-1 text-xs text-[#E6EAF0]"
                            >
                              {HATCH_PATTERNS.map((p) => (
                                <option key={p.id} value={p.id}>{p.label}</option>
                              ))}
                            </select>
                          </label>
                          <NumField
                            label="Spacing (mm)"
                            step={0.5}
                            value={single.spacing}
                            onChange={(v) =>
                              onUpdateEntities([single.id], (e) =>
                                e.type === 'hatch' ? { ...e, spacing: Math.max(0.5, Math.min(50, v)) } : e
                              )
                            }
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((mm) => (
                            <button
                              key={mm}
                              type="button"
                              onClick={() =>
                                onUpdateEntities([single.id], (e) =>
                                  e.type === 'hatch' ? { ...e, spacing: mm } : e
                                )
                              }
                              className={`flex-1 py-0.5 rounded border text-[10px] font-mono cursor-pointer ${
                                Math.abs(single.spacing - mm) < 0.05
                                  ? 'bg-[#2563EB] border-[#60A5FA] text-white font-semibold'
                                  : 'bg-[#16191E] hover:bg-[#243040] border-[#303744] text-[#CBD5E1]'
                              }`}
                            >
                              {mm}mm
                            </button>
                          ))}
                        </div>
                        <div className="space-y-1">
                          <span className="text-[10px] text-[#8E99A8] font-medium">Symbol Style</span>
                          <div className="grid grid-cols-4 gap-1">
                            {(
                              [
                                ['solid', 'Solid'],
                                ['dotted', 'Dotted'],
                                ['dashed', 'Dash'],
                                ['dashdot', 'D-Dot'],
                              ] as Array<[HatchDashStyle, string]>
                            ).map(([styleId, label]) => (
                              <button
                                key={styleId}
                                type="button"
                                onClick={() =>
                                  onUpdateEntities([single.id], (e) =>
                                    e.type === 'hatch'
                                      ? { ...e, dashStyle: styleId === 'solid' ? undefined : styleId }
                                      : e
                                  )
                                }
                                className={`py-1 rounded border text-[10px] font-mono cursor-pointer ${
                                  (single.dashStyle ?? 'solid') === styleId
                                    ? 'bg-[#0284C7] border-[#38BDF8] text-white font-semibold'
                                    : 'bg-[#16191E] hover:bg-[#243040] border-[#303744] text-[#CBD5E1]'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {single.type === 'dimension' && (
                      <div className="space-y-2">
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[10px] text-[#8E99A8] font-medium">Override Label</span>
                          <input
                            type="text"
                            placeholder="Auto"
                            value={single.textOverride ?? ''}
                            onChange={(ev) =>
                              onUpdateEntities([single.id], (e) =>
                                e.type === 'dimension'
                                  ? { ...e, textOverride: ev.target.value || undefined }
                                  : e
                              )
                            }
                            className="bg-[#16191E] border border-[#303744] rounded px-2 py-1 text-xs font-mono text-white"
                          />
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex flex-col gap-0.5">
                            <span className="text-[10px] text-[#8E99A8] font-medium">Orientation</span>
                            <select
                              value={single.orientation}
                              onChange={(ev) =>
                                onUpdateEntities([single.id], (e) =>
                                  e.type === 'dimension'
                                    ? { ...e, orientation: ev.target.value as 'aligned' | 'horizontal' | 'vertical' }
                                    : e
                                )
                              }
                              className="bg-[#16191E] border border-[#303744] rounded px-2 py-1 text-xs text-[#E6EAF0]"
                            >
                              <option value="horizontal">Horizontal</option>
                              <option value="vertical">Vertical</option>
                              <option value="aligned">Aligned</option>
                            </select>
                          </label>
                          <NumField
                            label="Text Size"
                            value={single.textHeight}
                            onChange={(v) =>
                              onUpdateEntities([single.id], (e) =>
                                e.type === 'dimension' ? { ...e, textHeight: Math.max(1, v) } : e
                              )
                            }
                          />
                        </div>
                      </div>
                    )}

                    {single.type === 'radial_dim' && (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[10px] text-[#8E99A8] font-medium">Mode</span>
                          <select
                            value={single.isDiameter ? 'dia' : 'rad'}
                            onChange={(ev) =>
                              onUpdateEntities([single.id], (e) =>
                                e.type === 'radial_dim' ? { ...e, isDiameter: ev.target.value === 'dia' } : e
                              )
                            }
                            className="bg-[#16191E] border border-[#303744] rounded px-2 py-1 text-xs text-[#E6EAF0]"
                          >
                            <option value="rad">Radius (R)</option>
                            <option value="dia">Diameter (Ø)</option>
                          </select>
                        </label>
                        <NumField
                          label="Text Size"
                          value={single.textHeight}
                          onChange={(v) =>
                            onUpdateEntities([single.id], (e) =>
                              e.type === 'radial_dim' ? { ...e, textHeight: Math.max(1, v) } : e
                            )
                          }
                        />
                      </div>
                    )}

                    {single.type === 'leader' && (
                      <div className="space-y-2">
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[10px] text-[#8E99A8] font-medium">Leader Note</span>
                          <input
                            type="text"
                            value={single.text}
                            onChange={(ev) =>
                              onUpdateEntities([single.id], (e) =>
                                e.type === 'leader' ? { ...e, text: ev.target.value } : e
                              )
                            }
                            className="bg-[#16191E] border border-[#303744] rounded px-2 py-1 text-xs text-white"
                          />
                        </label>
                        <NumField
                          label="Text Height"
                          value={single.textHeight}
                          onChange={(v) =>
                            onUpdateEntities([single.id], (e) =>
                              e.type === 'leader' ? { ...e, textHeight: Math.max(1, v) } : e
                            )
                          }
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {tab === 'layers' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">Layer Manager</span>
              <button
                type="button"
                onClick={onAddLayer}
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#0EA5E9]/15 text-[#38BDF8] hover:bg-[#0EA5E9]/25 text-[11px] font-medium cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add</span>
              </button>
            </div>

            <div className="space-y-1">
              {doc.layers.map((layer) => {
                const isActive = layer.id === doc.activeLayerId;
                const count = entityCountByLayer.get(layer.id) ?? 0;
                return (
                  <div
                    key={layer.id}
                    className={`rounded border px-2 py-1.5 transition-colors ${
                      isActive
                        ? 'bg-[#0EA5E9]/12 border-[#0EA5E9]/50'
                        : 'bg-[#16191E] border-[#2B323D] hover:border-[#3D4757]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSetActiveLayer(layer.id)}
                        title="Set as active drawing layer"
                        className="flex-1 flex items-center gap-2 min-w-0 text-left cursor-pointer"
                      >
                        <input
                          type="color"
                          value={layer.color}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => onUpdateLayer(layer.id, { color: e.target.value })}
                          className="w-3.5 h-3.5 rounded-sm cursor-pointer bg-transparent border-0 p-0 shrink-0"
                          title="Change layer color"
                        />
                        {editingLayerId === layer.id ? (
                          <input
                            type="text"
                            autoFocus
                            defaultValue={layer.name}
                            onClick={(e) => e.stopPropagation()}
                            onBlur={(e) => {
                              const next = e.target.value.trim();
                              if (next) onUpdateLayer(layer.id, { name: next });
                              setEditingLayerId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                              if (e.key === 'Escape') setEditingLayerId(null);
                            }}
                            className="bg-[#252B34] border border-[#0EA5E9] px-1 rounded text-xs text-white w-full"
                          />
                        ) : (
                          <span
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              setEditingLayerId(layer.id);
                            }}
                            className={`text-xs truncate ${isActive ? 'font-semibold text-white' : 'text-[#CBD5E1]'}`}
                          >
                            {layer.name}
                          </span>
                        )}
                      </button>

                      <span className="text-[10px] font-mono tabular-nums text-[#64748B] shrink-0">
                        {count}
                      </span>

                      <button
                        type="button"
                        onClick={() => onUpdateLayer(layer.id, { visible: !layer.visible })}
                        title={layer.visible ? 'Hide layer' : 'Show layer'}
                        className="p-0.5 text-[#94A3B8] hover:text-white cursor-pointer"
                      >
                        {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-[#64748B]" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateLayer(layer.id, { locked: !layer.locked })}
                        title={layer.locked ? 'Unlock layer' : 'Lock layer'}
                        className="p-0.5 text-[#94A3B8] hover:text-white cursor-pointer"
                      >
                        {layer.locked ? <Lock className="w-3.5 h-3.5 text-amber-400" /> : <Unlock className="w-3.5 h-3.5" />}
                      </button>
                      {doc.layers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteLayer(layer.id)}
                          title="Delete layer"
                          className="p-0.5 text-[#64748B] hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {isActive && (
                      <div className="grid grid-cols-2 gap-1.5 mt-2 pt-1.5 border-t border-[#2E3846]">
                        <select
                          value={layer.lineType}
                          onChange={(e) => onUpdateLayer(layer.id, { lineType: e.target.value as LineType })}
                          className="bg-[#1B2028] border border-[#303744] rounded px-1.5 py-0.5 text-[10px] text-[#CBD5E1]"
                        >
                          {LINE_TYPES.map((lt) => (
                            <option key={lt.id} value={lt.id}>
                              {lt.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={layer.lineWeight}
                          onChange={(e) => onUpdateLayer(layer.id, { lineWeight: Number(e.target.value) })}
                          className="bg-[#1B2028] border border-[#303744] rounded px-1.5 py-0.5 text-[10px] font-mono text-[#CBD5E1]"
                        >
                          {LINE_WEIGHTS.map((w) => (
                            <option key={w} value={w}>
                              {w.toFixed(2)} mm
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'templates' && (
          <div className="space-y-2.5">
            <div>
              <h3 className="text-xs font-semibold text-white mb-0.5">Drawing Templates</h3>
              <p className="text-[11px] text-[#8E99A8]">
                Load a sample blueprint or start from a blank model space.
              </p>
            </div>
            <div className="space-y-2">
              {CAD_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onLoadTemplate(tpl.id)}
                  className="w-full text-left p-2.5 rounded border border-[#2D343F] bg-[#16191E] hover:border-[#0EA5E9] hover:bg-[#1E2530] transition-colors cursor-pointer"
                >
                  <div className="flex items-start gap-2.5">
                    <FileText className="w-4 h-4 text-[#38BDF8] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white">{tpl.title}</div>
                      <div className="text-[11px] text-[#8E99A8] mt-0.5">{tpl.subtitle}</div>
                      <div className="text-[10px] font-mono text-[#64748B] mt-1">Units: {tpl.unit}</div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
});
