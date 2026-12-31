import {
  arcFromThreePoints,
  buildRevcloudPoints,
  degToRad,
  formatNumber,
  getAdaptiveGridStep,
  getDimensionGeometry,
  getEntityGrips,
  getPolygonVertices,
  getUnitDivisorFromMm,
  normalizeAngle,
  radToDeg,
  resolveUnitDimFormat,
  screenToWorld,
  worldToScreen,
} from './geometry';
import type {
  CadDocument,
  CadEntity,
  CadLayer,
  DimensionStyleSettings,
  DraftingSettings,
  HatchDashStyle,
  LineType,
  Point2D,
  PreviewState,
  SnapResult,
  ViewportState,
} from './types';

function darkenForPrint(color: string): string {
  const raw = color.trim();
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(raw);
  if (!hexMatch) return '#0F172A';
  let h = hexMatch[1];
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  // Pure white, near-white, or light neutral grays print as jet-dark border ink (#0F172A)
  if (lum > 0.72 || (maxC - minC < 26 && lum > 0.25)) return '#0F172A';
  if (lum > 0.24) {
    const scale = 0.2 / lum;
    const dr = Math.round(r * scale);
    const dg = Math.round(g * scale);
    const db = Math.round(b * scale);
    return `#${dr.toString(16).padStart(2, '0')}${dg.toString(16).padStart(2, '0')}${db.toString(16).padStart(2, '0')}`;
  }
  return raw;
}

function resolveColor(
  entity: CadEntity,
  layer: CadLayer | undefined,
  paperLight: boolean,
  printMode?: boolean
): string {
  const raw = entity.color ?? layer?.color ?? (paperLight ? '#0F172A' : '#FFFFFF');
  if (printMode) return darkenForPrint(raw);
  // Auto-invert pure white/ink-black so drawings stay legible when toggling Paper Light / Model Dark
  if (paperLight && raw.toUpperCase() === '#FFFFFF') return '#111827';
  if (paperLight && raw.toUpperCase() === '#4ADE80') return '#15803D';
  if (!paperLight && raw.toUpperCase() === '#111827') return '#E6EAF0';
  return raw;
}

function getLineDash(lineType: LineType, scale = 1): number[] {
  switch (lineType) {
    case 'dashed':
      return [10 * scale, 6 * scale];
    case 'hidden':
      return [5 * scale, 4 * scale];
    case 'center':
      return [16 * scale, 4 * scale, 3 * scale, 4 * scale];
    case 'dashdot':
      return [12 * scale, 4 * scale, 2 * scale, 4 * scale];
    case 'phantom':
      return [18 * scale, 4 * scale, 2 * scale, 4 * scale, 2 * scale, 4 * scale];
    case 'dotted':
      return [2 * scale, 4 * scale];
    default:
      return [];
  }
}

export function renderGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  vp: ViewportState,
  settings: DraftingSettings
) {
  const bg = settings.paperLight ? '#F8FAFC' : '#212830';
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  if (settings.showGrid) {
    // Adaptive ultra-fine grid spacing (minimum 0.01mm) shared with SNAP so grid snap lands on visible intersections
    const fixed = settings.fixedGridStep && settings.fixedGridStep >= 0.01 ? settings.fixedGridStep : 0;
    const minor =
      fixed > 0 && fixed * vp.zoom >= 3
        ? fixed
        : getAdaptiveGridStep(vp.zoom, fixed > 0 ? fixed : 0.01);

    const major =
      minor <= 0.01
        ? 0.1
        : minor <= 0.05
          ? 0.5
          : minor <= 0.1 || minor === 0.25
            ? 1
            : minor === 0.5 || minor === 1
              ? 5
              : minor * 5;
    const topLeft = screenToWorld({ x: 0, y: 0 }, vp);
    const botRight = screenToWorld({ x: width, y: height }, vp);

    const startX = Math.floor(topLeft.x / minor) * minor;
    const endX = Math.ceil(botRight.x / minor) * minor;
    const startY = Math.floor(botRight.y / minor) * minor;
    const endY = Math.ceil(topLeft.y / minor) * minor;

    const pxGap = minor * vp.zoom;
    const minorAlphaLight = pxGap < 4.5 ? 0.1 : pxGap < 7 ? 0.14 : 0.24;
    const minorAlphaDark = pxGap < 4.5 ? 0.04 : pxGap < 7 ? 0.055 : 0.09;
    const minorColor = settings.paperLight
      ? `rgba(148, 163, 184, ${minorAlphaLight})`
      : `rgba(148, 163, 184, ${minorAlphaDark})`;
    const majorColor = settings.paperLight ? 'rgba(100, 116, 139, 0.36)' : 'rgba(148, 163, 184, 0.19)';

    // Minor grid lines
    ctx.beginPath();
    ctx.lineWidth = 1;
    ctx.strokeStyle = minorColor;
    for (let x = startX; x <= endX; x += minor) {
      if (Math.abs(Math.round(x / major) * major - x) < minor * 0.01) continue;
      const sx = Math.round(x * vp.zoom + vp.offsetX) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let y = startY; y <= endY; y += minor) {
      if (Math.abs(Math.round(y / major) * major - y) < minor * 0.01) continue;
      const sy = Math.round(-y * vp.zoom + vp.offsetY) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();

    // Major grid lines
    ctx.beginPath();
    ctx.lineWidth = 1;
    ctx.strokeStyle = majorColor;
    for (let x = startX; x <= endX; x += minor) {
      if (Math.abs(Math.round(x / major) * major - x) >= minor * 0.01) continue;
      const sx = Math.round(x * vp.zoom + vp.offsetX) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let y = startY; y <= endY; y += minor) {
      if (Math.abs(Math.round(y / major) * major - y) >= minor * 0.01) continue;
      const sy = Math.round(-y * vp.zoom + vp.offsetY) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();
  }

  // World Origin X (Red) and Y (Green) axes
  const origin = worldToScreen({ x: 0, y: 0 }, vp);
  const ox = Math.round(origin.x) + 0.5;
  const oy = Math.round(origin.y) + 0.5;

  if (oy >= -1 && oy <= height + 1) {
    ctx.beginPath();
    ctx.strokeStyle = settings.paperLight ? 'rgba(220, 38, 38, 0.45)' : 'rgba(239, 68, 68, 0.42)';
    ctx.lineWidth = 1;
    ctx.moveTo(0, oy);
    ctx.lineTo(width, oy);
    ctx.stroke();
  }

  if (ox >= -1 && ox <= width + 1) {
    ctx.beginPath();
    ctx.strokeStyle = settings.paperLight ? 'rgba(22, 163, 74, 0.45)' : 'rgba(34, 197, 94, 0.42)';
    ctx.lineWidth = 1;
    ctx.moveTo(ox, 0);
    ctx.lineTo(ox, height);
    ctx.stroke();
  }
}

export function renderUcsIcon(ctx: CanvasRenderingContext2D, height: number, paperLight: boolean) {
  const x = 32;
  const y = height - 28;
  const len = 46;

  ctx.save();
  // Origin box (hairline square)
  ctx.strokeStyle = paperLight ? '#334155' : '#CBD5E1';
  ctx.lineWidth = 1.25;
  ctx.strokeRect(x - 4, y - 4, 8, 8);

  // X Axis with arrowhead
  ctx.beginPath();
  ctx.strokeStyle = '#EF4444';
  ctx.fillStyle = '#EF4444';
  ctx.lineWidth = 1.6;
  ctx.moveTo(x + 4, y);
  ctx.lineTo(x + len, y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + len + 4, y);
  ctx.lineTo(x + len - 3, y - 3);
  ctx.lineTo(x + len - 3, y + 3);
  ctx.closePath();
  ctx.fill();

  // Y Axis with arrowhead
  ctx.beginPath();
  ctx.strokeStyle = '#22C55E';
  ctx.fillStyle = '#22C55E';
  ctx.lineWidth = 1.6;
  ctx.moveTo(x, y - 4);
  ctx.lineTo(x, y - len);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y - len - 4);
  ctx.lineTo(x - 3, y - len + 3);
  ctx.lineTo(x + 3, y - len + 3);
  ctx.closePath();
  ctx.fill();

  // Labels
  ctx.font = '600 10px "IBM Plex Mono", monospace';
  ctx.fillStyle = paperLight ? '#0F172A' : '#E2E8F0';
  ctx.fillText('X', x + len + 7, y + 3);
  ctx.fillText('Y', x - 3, y - len - 8);
  ctx.restore();
}

// Seamless offscreen CanvasPattern cache for instant O(1) hatch rendering
const hatchPatternCache = new Map<string, CanvasPattern | null>();
const MAX_HATCH_CACHE = 180;

function hatchHash(a: number, b: number, c: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

function getHatchCanvasPattern(
  targetCtx: CanvasRenderingContext2D,
  pat: string,
  rawStepPx: number,
  color: string,
  alpha: number,
  dashStyle: HatchDashStyle = 'solid',
  lineWidth = 0.9
): CanvasPattern | null {
  // Quantize spacing into tight integer buckets so zooming and 1mm-5mm presets stay crisp
  const qStep = Math.max(2, Math.min(48, Math.round(rawStepPx)));
  const key = `${pat}|${qStep}|${color}|${alpha.toFixed(2)}|${dashStyle}|${lineWidth.toFixed(1)}`;
  if (hatchPatternCache.has(key)) {
    return hatchPatternCache.get(key) ?? null;
  }

  let tw = 32;
  let th = 32;
  if (pat === 'ansi31' || pat === 'angle30' || pat === 'cross') {
    tw = dashStyle === 'solid' ? qStep : Math.max(12, Math.min(64, qStep * 2));
    th = dashStyle === 'solid' ? qStep : Math.max(12, Math.min(64, qStep * 2));
  } else if (pat === 'steel') {
    tw = th = Math.max(14, Math.min(76, Math.round(qStep * 2.8)));
  } else if (pat === 'horizontal') {
    tw = dashStyle === 'solid' ? 16 : 24;
    th = qStep;
  } else if (pat === 'vertical') {
    tw = qStep;
    th = dashStyle === 'solid' ? 16 : 24;
  } else if (pat === 'dashed') {
    tw = Math.max(16, Math.min(48, Math.round(qStep * 3)));
    th = Math.max(4, Math.min(36, qStep * 2));
  } else if (pat === 'dashdot') {
    tw = Math.max(20, Math.min(56, Math.round(qStep * 3.5)));
    th = Math.max(4, Math.min(36, qStep * 2));
  } else if (pat === 'dots') {
    tw = th = dashStyle === 'solid' ? Math.max(5, Math.min(36, qStep)) : Math.max(14, Math.min(42, qStep * 2));
  } else if (pat === 'sand') {
    tw = th = Math.max(36, Math.min(96, Math.round(qStep * 9)));
  } else if (pat === 'concrete') {
    tw = th = Math.max(56, Math.min(128, Math.round(qStep * 14)));
  } else if (pat === 'granular') {
    tw = th = Math.max(48, Math.min(112, Math.round(qStep * 11)));
  } else if (pat === 'brick') {
    const ch = Math.max(6, Math.min(32, Math.round(qStep * 1.5)));
    tw = Math.max(14, Math.round(ch * 2.1));
    th = ch * 2;
  } else if (pat === 'soil') {
    const cell = Math.max(14, Math.min(44, Math.round(qStep * 2.8)));
    tw = th = cell * 2;
  }

  const tile = document.createElement('canvas');
  tile.width = tw;
  tile.height = th;
  const t = tile.getContext('2d');
  if (!t) return null;

  t.strokeStyle = color;
  t.fillStyle = color;
  t.lineWidth = lineWidth;
  t.globalAlpha = alpha;
  t.lineCap = 'round';
  t.lineJoin = 'round';

  const applyDash = () => {
    if (dashStyle === 'dotted') {
      t.setLineDash([Math.max(0.9, lineWidth * 1.1), Math.max(2.6, Math.min(5.5, qStep * 0.65))]);
    } else if (dashStyle === 'dashed') {
      t.setLineDash([Math.max(3.5, Math.min(7, qStep * 0.85)), Math.max(2.5, Math.min(5, qStep * 0.55))]);
    } else if (dashStyle === 'dashdot') {
      t.setLineDash([Math.max(5, Math.min(9, qStep * 1.1)), 3, 1.2, 3]);
    } else {
      t.setLineDash([]);
    }
  };

  if (pat === 'ansi31' || pat === 'angle30' || pat === 'cross') {
    applyDash();
    const diagStep = dashStyle === 'solid' ? th : qStep;
    t.beginPath();
    for (let off = -tw; off <= tw * 2; off += diagStep) {
      t.moveTo(off, th);
      t.lineTo(off + th, 0);
      if (pat === 'cross') {
        t.moveTo(off, 0);
        t.lineTo(off + th, th);
      }
    }
    t.stroke();
  } else if (pat === 'steel') {
    applyDash();
    const gap = Math.max(2.5, tw * 0.24);
    t.beginPath();
    for (const off of [-tw, 0, tw]) {
      t.moveTo(off, th);
      t.lineTo(off + tw, 0);
      t.moveTo(off + gap, th);
      t.lineTo(off + gap + tw, 0);
    }
    t.stroke();
  } else if (pat === 'dashed') {
    // Crisp staggered - - - dashed lines
    t.setLineDash([]);
    const dashLen = Math.max(4, tw * 0.34);
    const y0 = Math.floor(th * 0.25) + 0.5;
    const y1 = Math.floor(th * 0.75) + 0.5;
    t.beginPath();
    t.moveTo(0, y0);
    t.lineTo(dashLen, y0);
    t.moveTo(tw * 0.5, y0);
    t.lineTo(tw * 0.5 + dashLen, y0);
    t.moveTo(tw * 0.25, y1);
    t.lineTo(tw * 0.25 + dashLen, y1);
    t.moveTo(tw * 0.75, y1);
    t.lineTo(tw, y1);
    if (tw * 0.75 + dashLen > tw) {
      t.moveTo(0, y1);
      t.lineTo(tw * 0.75 + dashLen - tw, y1);
    }
    t.stroke();
  } else if (pat === 'dashdot') {
    // Crisp staggered - · - · - lines
    t.setLineDash([]);
    const dashLen = Math.max(5, tw * 0.34);
    const y0 = Math.floor(th * 0.25) + 0.5;
    const y1 = Math.floor(th * 0.75) + 0.5;
    t.beginPath();
    t.moveTo(0, y0);
    t.lineTo(dashLen, y0);
    t.moveTo(tw * 0.5, y0);
    t.lineTo(tw * 0.5 + dashLen, y0);
    t.moveTo(tw * 0.25, y1);
    t.lineTo(tw * 0.25 + dashLen, y1);
    t.moveTo(tw * 0.75, y1);
    t.lineTo(Math.min(tw, tw * 0.75 + dashLen), y1);
    t.stroke();
    t.fillRect(tw * 0.42 - 0.7, y0 - 0.7, 1.4, 1.4);
    t.fillRect(tw * 0.92 - 0.7, y0 - 0.7, 1.4, 1.4);
    t.fillRect(tw * 0.17 - 0.7, y1 - 0.7, 1.4, 1.4);
    t.fillRect(tw * 0.67 - 0.7, y1 - 0.7, 1.4, 1.4);
  } else if (pat === 'horizontal') {
    applyDash();
    const y = Math.floor(th * 0.5) + 0.5;
    t.beginPath();
    t.moveTo(0, y);
    t.lineTo(tw, y);
    t.stroke();
  } else if (pat === 'vertical') {
    applyDash();
    const x = Math.floor(tw * 0.5) + 0.5;
    t.beginPath();
    t.moveTo(x, 0);
    t.lineTo(x, th);
    t.stroke();
  } else if (pat === 'dots') {
    t.fillRect(tw * 0.5 - 0.9, th * 0.5 - 0.9, 1.8, 1.8);
    if (dashStyle !== 'solid') {
      const y = Math.floor(th * 0.25) + 0.5;
      t.beginPath();
      t.moveTo(2, y);
      t.lineTo(Math.min(tw - 2, 7), y);
      t.stroke();
    }
  } else if (pat === 'sand') {
    const count = Math.max(36, Math.round((tw * th) / 70));
    for (let i = 0; i < count; i++) {
      const rx = hatchHash(i, 1, qStep) * tw;
      const ry = hatchHash(i, 2, qStep) * th;
      const sz = i % 4 === 0 ? 1.6 : 1.05;
      t.fillRect(rx, ry, sz, sz);
    }
    if (dashStyle !== 'solid') {
      // Crisp - - - (or - · -) dash symbol overlay for Sand
      const dashLen = dashStyle === 'dashdot' ? 6.5 : 5;
      const dashCount = Math.max(10, Math.round((tw * th) / 220));
      t.setLineDash([]);
      t.beginPath();
      for (let i = 0; i < dashCount; i++) {
        const dx = hatchHash(i, 23, qStep) * tw;
        const dy = Math.round(hatchHash(i, 29, qStep) * th) + 0.5;
        t.moveTo(dx, dy);
        t.lineTo(dx + dashLen, dy);
        if (dx + dashLen > tw) {
          t.moveTo(0, dy);
          t.lineTo(dx + dashLen - tw, dy);
        }
        if (dashStyle === 'dashdot') {
          t.fillRect((dx + dashLen + 2.2) % tw, dy - 0.7, 1.4, 1.4);
        }
      }
      t.stroke();
    }
  } else if (pat === 'concrete') {
    // Authentic RCC / Concrete: graded crushed-aggregate triangles at 1/2, 1/4 & 1/6 of base size + high-density fine sand
    applyDash();
    const baseCell = tw / 3;
    const baseRad = baseCell * 0.255;

    const drawTriangle = (
      cx: number,
      cy: number,
      rad: number,
      seedA: number,
      seedB: number,
      strokeW: number
    ) => {
      const rot = hatchHash(seedA, seedB, 4) * Math.PI * 2;
      const a0 = rot;
      const a1 = rot + 1.85 + hatchHash(seedA, seedB, 5) * 0.45;
      const a2 = rot + 4.0 + hatchHash(seedA, seedB, 6) * 0.5;
      const r0 = rad;
      const r1 = rad * 0.9;
      const r2 = rad * 1.1;
      t.lineWidth = strokeW;
      t.beginPath();
      t.moveTo(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0);
      t.lineTo(cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1);
      t.lineTo(cx + Math.cos(a2) * r2, cy + Math.sin(a2) * r2);
      t.closePath();
      t.stroke();
    };

    // Tier 1: 1/2 size aggregate triangles (half of previous size)
    const halfGrid = 3;
    const halfCell = tw / halfGrid;
    const halfStroke = Math.max(0.7, lineWidth * 0.88);
    for (let r = 0; r < halfGrid; r++) {
      for (let c = 0; c < halfGrid; c++) {
        const cx = (c + 0.18 + hatchHash(c, r, 1) * 0.64) * halfCell;
        const cy = (r + 0.18 + hatchHash(c, r, 2) * 0.64) * halfCell;
        drawTriangle(cx, cy, baseRad * 0.5, c + 1, r + 1, halfStroke);
      }
    }

    // Tier 2: 1/4 size aggregate triangles
    const quarterCount = 12;
    const quarterStroke = Math.max(0.55, lineWidth * 0.68);
    for (let i = 0; i < quarterCount; i++) {
      const cx = (0.06 + hatchHash(i, 31, qStep) * 0.88) * tw;
      const cy = (0.06 + hatchHash(i, 37, qStep) * 0.88) * th;
      drawTriangle(cx, cy, baseRad * 0.25, i + 17, 3, quarterStroke);
    }

    // Tier 3: 1/6 size micro-aggregate triangles
    const sixthCount = 16;
    const sixthStroke = Math.max(0.45, lineWidth * 0.54);
    for (let i = 0; i < sixthCount; i++) {
      const cx = (0.04 + hatchHash(i, 41, qStep) * 0.92) * tw;
      const cy = (0.04 + hatchHash(i, 43, qStep) * 0.92) * th;
      drawTriangle(cx, cy, baseRad / 6, i + 53, 7, sixthStroke);
    }

    // Restore base stroke width for dashes
    t.lineWidth = lineWidth;

    // High-density fine sand symbol (stippling grains scaled smoothly to tile area)
    const dotCount = Math.max(110, Math.round((tw * th) / 48));
    for (let i = 0; i < dotCount; i++) {
      const dx = hatchHash(i, 11, qStep) * tw;
      const dy = hatchHash(i, 17, qStep) * th;
      const sz = i % 5 === 0 ? 1.35 : i % 2 === 0 ? 1.05 : 0.82;
      t.fillRect(dx, dy, sz, sz);
    }
    if (dashStyle !== 'solid') {
      // Crisp - - - dashes between RCC aggregates
      t.setLineDash([]);
      const dashLen = dashStyle === 'dashdot' ? 7 : 5.2;
      const rows = 4;
      t.beginPath();
      for (let r = 0; r < rows; r++) {
        const ry = Math.round(((r + 0.5) / rows) * th) + 0.5;
        const offset = (r % 2) * (tw * 0.22);
        for (let k = 0; k < 3; k++) {
          const rx = (offset + k * (tw / 3)) % tw;
          t.moveTo(rx, ry);
          t.lineTo(rx + dashLen, ry);
          if (dashStyle === 'dashdot') {
            t.fillRect((rx + dashLen + 2.5) % tw, ry - 0.7, 1.4, 1.4);
          }
        }
      }
      t.stroke();
    }
  } else if (pat === 'granular') {
    // Packed rounded gravel pebbles wrapped seamlessly across edges
    applyDash();
    const rows = 4;
    const cols = 4;
    const cw = tw / cols;
    const ch = th / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const stagger = (r % 2) * cw * 0.5;
        const cx = (c * cw + stagger + cw * 0.35 + hatchHash(c, r, 1) * cw * 0.25) % tw;
        const cy = r * ch + ch * 0.35 + hatchHash(c, r, 2) * ch * 0.25;
        const rx = cw * (0.28 + hatchHash(c, r, 3) * 0.12);
        const ry = ch * (0.22 + hatchHash(c, r, 4) * 0.1);
        const ang = hatchHash(c, r, 5) * Math.PI;
        for (const ox of [-tw, 0, tw]) {
          for (const oy of [-th, 0, th]) {
            const px = cx + ox;
            const py = cy + oy;
            if (px + rx < -1 || px - rx > tw + 1 || py + ry < -1 || py - ry > th + 1) continue;
            t.beginPath();
            t.ellipse(px, py, rx, ry, ang, 0, Math.PI * 2);
            t.stroke();
          }
        }
      }
    }
  } else if (pat === 'brick') {
    applyDash();
    const ch = th / 2;
    t.beginPath();
    t.moveTo(0, 0.5);
    t.lineTo(tw, 0.5);
    t.moveTo(0, ch + 0.5);
    t.lineTo(tw, ch + 0.5);
    t.moveTo(0.5, 0);
    t.lineTo(0.5, ch);
    t.moveTo(tw * 0.5, ch);
    t.lineTo(tw * 0.5, th);
    t.stroke();
  } else if (pat === 'soil') {
    applyDash();
    const cell = tw / 2;
    const step = cell / 3.5;
    t.beginPath();
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        const bx = c * cell;
        const by = r * cell;
        if ((r + c) % 2 === 0) {
          for (let k = 0; k < 3; k++) {
            const yy = by + (k + 0.5) * step + 0.5;
            t.moveTo(bx + 1, yy);
            t.lineTo(bx + cell - 1, yy);
          }
        } else {
          for (let k = 0; k < 3; k++) {
            const xx = bx + (k + 0.5) * step + 0.5;
            t.moveTo(xx, by + 1);
            t.lineTo(xx, by + cell - 1);
          }
        }
      }
    }
    t.stroke();
  }

  const pattern = targetCtx.createPattern(tile, 'repeat');
  if (hatchPatternCache.size >= MAX_HATCH_CACHE) {
    hatchPatternCache.clear();
  }
  hatchPatternCache.set(key, pattern);
  return pattern;
}

export function renderEntity(
  ctx: CanvasRenderingContext2D,
  entity: CadEntity,
  layer: CadLayer | undefined,
  vp: ViewportState,
  options: {
    selected: boolean;
    showLineWeight: boolean;
    paperLight: boolean;
    isGhost?: boolean;
    unitLabel?: string;
    dimStyle?: DimensionStyleSettings;
    printMode?: boolean;
  }
) {
  const { selected, showLineWeight, paperLight, isGhost, dimStyle, unitLabel, printMode } = options;
  const baseColor = resolveColor(entity, layer, paperLight, printMode);
  const strokeColor = selected ? '#38BDF8' : baseColor;
  const lineType: LineType = entity.lineType ?? layer?.lineType ?? 'continuous';
  const weightMm = entity.lineWeight ?? layer?.lineWeight ?? 0.25;
  const strokeW = printMode
    ? Math.max(4.0, showLineWeight ? weightMm * 10 : 4.2)
    : selected
      ? Math.max(2, showLineWeight ? weightMm * 3.8 + 0.8 : 2)
      : showLineWeight
        ? Math.max(1, weightMm * 3.8)
        : 1.2;

  ctx.save();
  if (isGhost) ctx.globalAlpha = 0.72;
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineWidth = strokeW;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash(getLineDash(lineType, printMode ? 2.5 : 1));

  switch (entity.type) {
    case 'line': {
      const p1 = worldToScreen({ x: entity.x1, y: entity.y1 }, vp);
      const p2 = worldToScreen({ x: entity.x2, y: entity.y2 }, vp);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      break;
    }

    case 'rect': {
      const p1 = worldToScreen({ x: entity.x, y: entity.y }, vp);
      const p2 = worldToScreen({ x: entity.x + entity.width, y: entity.y + entity.height }, vp);
      ctx.strokeRect(
        Math.min(p1.x, p2.x),
        Math.min(p1.y, p2.y),
        Math.abs(p2.x - p1.x),
        Math.abs(p2.y - p1.y)
      );
      break;
    }

    case 'polyline': {
      if (entity.points.length < 2) break;
      ctx.beginPath();
      const first = worldToScreen(entity.points[0], vp);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < entity.points.length; i++) {
        const sp = worldToScreen(entity.points[i], vp);
        ctx.lineTo(sp.x, sp.y);
      }
      if (entity.closed) ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'circle': {
      const c = worldToScreen({ x: entity.cx, y: entity.cy }, vp);
      const r = entity.r * vp.zoom;
      if (r < 0.25) break;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'arc': {
      const c = worldToScreen({ x: entity.cx, y: entity.cy }, vp);
      const r = entity.r * vp.zoom;
      if (r < 0.25) break;
      // Because screen Y is flipped, CCW world angles draw clockwise=true in canvas
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, -entity.startAngle, -entity.endAngle, true);
      ctx.stroke();
      break;
    }

    case 'ellipse': {
      const c = worldToScreen({ x: entity.cx, y: entity.cy }, vp);
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, Math.max(0.5, entity.rx * vp.zoom), Math.max(0.5, entity.ry * vp.zoom), -entity.rotation, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'polygon': {
      const verts = getPolygonVertices(entity);
      if (verts.length < 3) break;
      ctx.beginPath();
      const first = worldToScreen(verts[0], vp);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < verts.length; i++) {
        const p = worldToScreen(verts[i], vp);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'point': {
      const p = worldToScreen({ x: entity.x, y: entity.y }, vp);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(p.x - 5, p.y - 5);
      ctx.lineTo(p.x + 5, p.y + 5);
      ctx.moveTo(p.x + 5, p.y - 5);
      ctx.lineTo(p.x - 5, p.y + 5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'text': {
      const p = worldToScreen({ x: entity.x, y: entity.y }, vp);
      const pxSize = Math.max(printMode ? 14 : 6, entity.height * vp.zoom);
      ctx.setLineDash([]);
      ctx.translate(p.x, p.y);
      ctx.rotate(-entity.rotation);
      ctx.font = `${printMode ? '700' : '500'} ${pxSize}px "IBM Plex Mono", monospace`;
      ctx.textAlign = entity.align ?? 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(entity.text, 0, 0);
      break;
    }

    case 'hatch': {
      const p1 = worldToScreen({ x: entity.x, y: entity.y }, vp);
      const p2 = worldToScreen({ x: entity.x + entity.width, y: entity.y + entity.height }, vp);
      const left = Math.min(p1.x, p2.x);
      const top = Math.min(p1.y, p2.y);
      const w = Math.abs(p2.x - p1.x);
      const h = Math.abs(p2.y - p1.y);
      if (w < 0.5 || h < 0.5) break;

      const traceClipPath = () => {
        ctx.beginPath();
        if (entity.points && entity.points.length >= 3) {
          const sp0 = worldToScreen(entity.points[0], vp);
          ctx.moveTo(sp0.x, sp0.y);
          for (let i = 1; i < entity.points.length; i++) {
            const spi = worldToScreen(entity.points[i], vp);
            ctx.lineTo(spi.x, spi.y);
          }
          ctx.closePath();
        } else if (entity.shape === 'circle') {
          ctx.ellipse(left + w / 2, top + h / 2, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
        } else {
          ctx.rect(left, top, w, h);
        }
      };

      const alpha = isGhost ? 0.5 : printMode ? 1.0 : 0.88;
      const hatchDash = entity.dashStyle ?? 'solid';
      const hatchLW = printMode ? 2.2 : 0.9;

      if (entity.pattern === 'ansi31' || entity.pattern === 'angle30') {
        // Direct clipped parallel lines for exact 45° / 30° angle and exact perpendicular mm spacing
        const angleDeg = entity.pattern === 'angle30' ? 30 : 45;
        const angleRad = (angleDeg * Math.PI) / 180;
        const cosA = Math.cos(angleRad);
        const sinA = Math.sin(angleRad);
        // Unit direction vector (dx, dy) upward-right in screen space, normal (nx, ny)
        const dx = cosA;
        const dy = -sinA;
        const nx = sinA;
        const ny = cosA;

        const corners = [
          { x: left, y: top },
          { x: left + w, y: top },
          { x: left + w, y: top + h },
          { x: left, y: top + h },
        ];
        let minN = Infinity;
        let maxN = -Infinity;
        let minD = Infinity;
        let maxD = -Infinity;
        for (const c of corners) {
          const pn = c.x * nx + c.y * ny;
          const pd = c.x * dx + c.y * dy;
          if (pn < minN) minN = pn;
          if (pn > maxN) maxN = pn;
          if (pd < minD) minD = pd;
          if (pd > maxD) maxD = pd;
        }
        const spanN = maxN - minN;
        // Exact perpendicular distance between adjacent hatching lines = spacing * vp.zoom
        let stepPx = Math.max(2, entity.spacing * vp.zoom);
        const maxLines = 480;
        if (spanN / stepPx > maxLines) {
          stepPx = spanN / maxLines;
        }

        ctx.save();
        traceClipPath();
        ctx.clip();
        ctx.strokeStyle = strokeColor;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = hatchLW;
        ctx.lineCap = 'round';
        if (hatchDash === 'dotted') {
          ctx.setLineDash([Math.max(0.8, hatchLW * 0.9), Math.max(3.0, Math.min(8, Math.max(3.5, stepPx * 0.48)))]);
        } else if (hatchDash === 'dashed') {
          ctx.setLineDash([Math.max(4, Math.min(10, stepPx * 0.9)), Math.max(2.5, Math.min(6, stepPx * 0.55))]);
        } else if (hatchDash === 'dashdot') {
          ctx.setLineDash([Math.max(5.5, Math.min(12, stepPx * 1.15)), 3, 1.1, 3]);
        } else {
          ctx.setLineDash([]);
        }

        const startIdx = Math.floor(minN / stepPx);
        const endIdx = Math.ceil(maxN / stepPx);
        ctx.beginPath();
        for (let k = startIdx; k <= endIdx; k++) {
          const nVal = k * stepPx;
          const sx = nVal * nx + (minD - 2) * dx;
          const sy = nVal * ny + (minD - 2) * dy;
          const ex = nVal * nx + (maxD + 2) * dx;
          const ey = nVal * ny + (maxD + 2) * dy;
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
        }
        ctx.stroke();
        ctx.restore();
      } else {
        const rawStep = Math.max(2, entity.spacing * vp.zoom);
        const pattern = getHatchCanvasPattern(
          ctx,
          entity.pattern,
          rawStep,
          strokeColor,
          alpha,
          hatchDash,
          hatchLW
        );

        ctx.setLineDash([]);
        if (pattern) {
          traceClipPath();
          if (typeof DOMMatrix !== 'undefined' && typeof pattern.setTransform === 'function') {
            pattern.setTransform(new DOMMatrix().translate(left, top));
            ctx.fillStyle = pattern;
            ctx.fill();
          } else {
            ctx.save();
            ctx.clip();
            ctx.translate(left, top);
            ctx.fillStyle = pattern;
            ctx.fillRect(0, 0, w, h);
            ctx.restore();
          }
        }
      }

      if (selected) {
        ctx.lineWidth = Math.max(2, strokeW);
        traceClipPath();
        ctx.stroke();
      }
      break;
    }

    case 'dimension': {
      const ds = dimStyle;
      const adaptDimCol = (c: string) => {
        if (printMode) return darkenForPrint(c);
        const u = c.toUpperCase();
        if (paperLight && u === '#FFFFFF') return '#111827';
        if (!paperLight && u === '#111827') return '#FFFFFF';
        return c;
      };
      const baseOverallScale = Math.max(0.4, Math.min(4, ds?.overallScale ?? 1));
      const overallScale = printMode ? baseOverallScale * 2.15 : baseOverallScale;
      const rawLineCol = entity.color ?? (ds?.lineColor || baseColor);
      const dimLineColor = selected ? '#38BDF8' : adaptDimCol(rawLineCol);
      const dimExtColor = selected ? '#38BDF8' : adaptDimCol(ds?.extColor || rawLineCol);
      const dimTextColor = selected ? '#38BDF8' : adaptDimCol(ds?.textColor || rawLineCol);
      const arrowStyle = ds?.arrowStyle ?? 'arrow';
      const arrowSize = (ds?.arrowSize ?? 11) * overallScale;
      const fontFamily = ds?.fontFamily ?? 'IBM Plex Mono';
      const fontWeight = printMode ? '700' : ds?.fontWeight === 'normal' ? '500' : '700';
      const resolvedFmt = resolveUnitDimFormat(unitLabel, ds);
      const precision = resolvedFmt.precision;
      const showUnit = resolvedFmt.showUnit;
      const showBox = ds?.showBox ?? false;
      const extOffset = (ds?.extOffset ?? 2) * overallScale;
      const extExtend = (ds?.extExtend ?? 5) * overallScale;
      const textVertical = ds?.textVertical ?? 'centered';
      const textAlignment = ds?.textAlignment ?? 'aligned';
      const textOffset = (ds?.textOffset ?? 4) * overallScale;
      const dimLW = printMode
        ? Math.max(3.6, (ds?.dimLineWeight ?? 1.2) * 2.8)
        : selected
          ? Math.max(1.8, (ds?.dimLineWeight ?? 1.2) + 0.6)
          : (ds?.dimLineWeight ?? 1.2);
      const scaleFactor =
        ds?.scaleFactor && Number.isFinite(ds.scaleFactor) && ds.scaleFactor > 0
          ? ds.scaleFactor
          : 1000 / 23;
      const decSep = ds?.decimalSeparator ?? '.';
      const suppressZeros = resolvedFmt.suppressTrailingZeros;
      const prefix = ds?.prefix ?? '';
      const suffix = ds?.suffix ?? '';

      const g = getDimensionGeometry(entity);
      const sp1 = worldToScreen({ x: entity.x1, y: entity.y1 }, vp);
      const sp2 = worldToScreen({ x: entity.x2, y: entity.y2 }, vp);
      const sd1 = worldToScreen(g.d1, vp);
      const sd2 = worldToScreen(g.d2, vp);
      const smid = worldToScreen(g.mid, vp);

      ctx.setLineDash([]);
      ctx.lineWidth = dimLW;

      // Extension lines kept compact (1/6th of full extension length) anchored at each arrow tip
      const drawExt = (orig: Point2D, dimPt: Point2D) => {
        const ex = dimPt.x - orig.x;
        const ey = dimPt.y - orig.y;
        const el = Math.hypot(ex, ey);
        if (el < 1e-3) return;
        const ux = ex / el;
        const uy = ey / el;
        const startGap = Math.min(extOffset, Math.max(0, el - 1));
        const fullExtLen = Math.max(0, el - startGap) + extExtend;
        const stubLen = fullExtLen / 6;
        const overLen = extExtend > 0 ? Math.min(extExtend, stubLen * 0.28) : 0;
        const backLen = stubLen - overLen;
        ctx.beginPath();
        ctx.moveTo(dimPt.x - ux * backLen, dimPt.y - uy * backLen);
        ctx.lineTo(dimPt.x + ux * overLen, dimPt.y + uy * overLen);
        ctx.stroke();
      };
      ctx.strokeStyle = dimExtColor;
      if (!ds?.suppressExtLine1) drawExt(sp1, sd1);
      if (!ds?.suppressExtLine2) drawExt(sp2, sd2);

      // Measure label with Primary Units formatting (scale factor, unit conversion, separator, trailing zeros, prefix/suffix)
      const unitDivisor = getUnitDivisorFromMm(unitLabel);
      const scaledVal = (g.value * scaleFactor) / unitDivisor;
      let numStr = suppressZeros
        ? formatNumber(scaledVal, precision)
        : Math.abs(scaledVal) < 1e-6
          ? (0).toFixed(precision)
          : scaledVal.toFixed(precision);
      if (decSep === ',') numStr = numStr.replace('.', ',');
      const unitPart = showUnit && unitLabel ? ` ${unitLabel}` : '';
      const label = entity.textOverride ?? `${prefix}${numStr}${unitPart}${suffix}`;
      const baseFontPx = ds ? Math.max(6, Math.min(64, ds.fontSizePx)) : Math.max(11, Math.min(24, entity.textHeight * vp.zoom));
      const fontPx = printMode
        ? Math.max(14, Math.min(180, baseFontPx * overallScale))
        : Math.max(6, Math.min(80, baseFontPx * overallScale));
      ctx.font = `${fontWeight} ${fontPx}px "${fontFamily}", sans-serif`;
      const tw = ctx.measureText(label).width;

      const ang = Math.atan2(sd2.y - sd1.y, sd2.x - sd1.x);
      const spanPx = Math.hypot(sd2.x - sd1.x, sd2.y - sd1.y);
      const aLen = Math.min(arrowSize, Math.max(5, spanPx * 0.35));
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      const gapHalf = tw / 2 + 5;

      // Dimension line — splits around centered text, stays continuous for Above/Below
      ctx.strokeStyle = dimLineColor;
      ctx.fillStyle = dimLineColor;
      const shouldSplit = textVertical === 'centered' && spanPx > gapHalf * 2 + 6;
      const pMid1 = { x: smid.x - ux * gapHalf, y: smid.y - uy * gapHalf };
      const pMid2 = { x: smid.x + ux * gapHalf, y: smid.y + uy * gapHalf };
      if (!ds?.suppressDimLine1) {
        ctx.beginPath();
        ctx.moveTo(sd1.x, sd1.y);
        ctx.lineTo(shouldSplit ? pMid1.x : smid.x, shouldSplit ? pMid1.y : smid.y);
        ctx.stroke();
      }
      if (!ds?.suppressDimLine2) {
        ctx.beginPath();
        ctx.moveTo(shouldSplit ? pMid2.x : smid.x, shouldSplit ? pMid2.y : smid.y);
        ctx.lineTo(sd2.x, sd2.y);
        ctx.stroke();
      }

      // Crisp arrowheads (Closed Filled / Closed Blank / Architectural Tick / Dot / None)
      const drawMarker = (tip: Point2D, dir: number) => {
        if (arrowStyle === 'none') return;
        if (arrowStyle === 'tick') {
          const half = Math.max(4, aLen * 0.6);
          const tickAng = ang + Math.PI / 4;
          ctx.save();
          ctx.lineWidth = selected ? 2.2 : Math.max(1.8, dimLW + 0.5);
          ctx.beginPath();
          ctx.moveTo(tip.x - Math.cos(tickAng) * half, tip.y - Math.sin(tickAng) * half);
          ctx.lineTo(tip.x + Math.cos(tickAng) * half, tip.y + Math.sin(tickAng) * half);
          ctx.stroke();
          ctx.restore();
        } else if (arrowStyle === 'dot') {
          ctx.beginPath();
          ctx.arc(tip.x, tip.y, Math.max(2, aLen * 0.3), 0, Math.PI * 2);
          ctx.fill();
        } else if (arrowStyle === 'arrow_open') {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(tip.x, tip.y);
          ctx.lineTo(tip.x - aLen * Math.cos(dir - 0.32), tip.y - aLen * Math.sin(dir - 0.32));
          ctx.lineTo(tip.x - aLen * Math.cos(dir + 0.32), tip.y - aLen * Math.sin(dir + 0.32));
          ctx.closePath();
          ctx.fillStyle = paperLight ? '#F8FAFC' : '#212830';
          ctx.fill();
          ctx.strokeStyle = dimLineColor;
          ctx.lineWidth = Math.max(1.1, dimLW);
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.moveTo(tip.x, tip.y);
          ctx.lineTo(tip.x - aLen * Math.cos(dir - 0.3), tip.y - aLen * Math.sin(dir - 0.3));
          ctx.lineTo(tip.x - aLen * Math.cos(dir + 0.3), tip.y - aLen * Math.sin(dir + 0.3));
          ctx.closePath();
          ctx.fill();
        }
      };
      if (!ds?.suppressDimLine1) drawMarker(sd1, ang + Math.PI);
      if (!ds?.suppressDimLine2) drawMarker(sd2, ang);

      // Dimension text placement & alignment
      let textAng = ang;
      if (textAng > Math.PI / 2 || textAng < -Math.PI / 2) textAng += Math.PI;
      const normalShift =
        textVertical === 'above'
          ? -(fontPx / 2 + textOffset)
          : textVertical === 'below'
            ? fontPx / 2 + textOffset
            : 0;

      ctx.save();
      ctx.translate(smid.x, smid.y);
      if (textAlignment === 'aligned') {
        ctx.rotate(textAng);
        ctx.translate(0, normalShift);
      } else {
        // Horizontal text — shift perpendicularly relative to line angle so it stays cleanly clear of the line
        ctx.translate(-Math.sin(textAng) * normalShift, Math.cos(textAng) * normalShift);
      }
      ctx.font = `${fontWeight} ${fontPx}px "${fontFamily}", sans-serif`;
      if (showBox) {
        ctx.fillStyle = paperLight ? 'rgba(248, 250, 252, 0.96)' : 'rgba(15, 23, 42, 0.92)';
        ctx.strokeStyle = dimLineColor;
        ctx.lineWidth = 0.9;
        ctx.fillRect(-tw / 2 - 4, -fontPx / 2 - 2, tw + 8, fontPx + 4);
        ctx.strokeRect(-tw / 2 - 4, -fontPx / 2 - 2, tw + 8, fontPx + 4);
      } else if (textVertical === 'centered' && spanPx <= gapHalf * 2 + 6) {
        ctx.fillStyle = paperLight ? 'rgba(248, 250, 252, 0.92)' : 'rgba(33, 40, 48, 0.92)';
        ctx.fillRect(-tw / 2 - 3, -fontPx / 2 - 1, tw + 6, fontPx + 2);
      }
      ctx.fillStyle = dimTextColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0);
      ctx.restore();
      break;
    }

    case 'radial_dim': {
      const ds = dimStyle;
      const adaptRadCol = (c: string) => {
        if (printMode) return darkenForPrint(c);
        const u = c.toUpperCase();
        if (paperLight && u === '#FFFFFF') return '#111827';
        if (!paperLight && u === '#111827') return '#FFFFFF';
        return c;
      };
      const radPrintScale = printMode ? 2.15 : 1;
      const rawRadCol = entity.color ?? (ds?.lineColor || baseColor);
      const dimLineColor = selected ? '#38BDF8' : adaptRadCol(rawRadCol);
      const dimTextColor = selected ? '#38BDF8' : adaptRadCol(ds?.textColor || rawRadCol);
      const fontFamily = ds?.fontFamily ?? 'IBM Plex Mono';
      const fontWeight = printMode ? '700' : ds?.fontWeight === 'normal' ? '500' : '700';
      const radFmt = resolveUnitDimFormat(unitLabel, ds);
      const precision = radFmt.precision;
      const showUnit = radFmt.showUnit;
      const radScaleFactor =
        ds?.scaleFactor && Number.isFinite(ds.scaleFactor) && ds.scaleFactor > 0
          ? ds.scaleFactor
          : 1000 / 23;
      const arrowSize = (ds?.arrowSize ?? 11) * radPrintScale;

      const c = worldToScreen({ x: entity.cx, y: entity.cy }, vp);
      const edgeW = {
        x: entity.cx + entity.r * Math.cos(entity.angle),
        y: entity.cy + entity.r * Math.sin(entity.angle),
      };
      const edgeS = worldToScreen(edgeW, vp);
      const oppS = worldToScreen(
        {
          x: entity.cx - entity.r * Math.cos(entity.angle),
          y: entity.cy - entity.r * Math.sin(entity.angle),
        },
        vp
      );
      const start = entity.isDiameter ? oppS : c;
      ctx.setLineDash([]);
      ctx.strokeStyle = dimLineColor;
      ctx.fillStyle = dimLineColor;
      ctx.lineWidth = printMode ? 3.4 : selected ? 1.8 : 1.1;

      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(edgeS.x, edgeS.y);
      ctx.stroke();

      const ang = Math.atan2(edgeS.y - start.y, edgeS.x - start.x);
      if ((ds?.arrowStyle ?? 'arrow') === 'dot') {
        ctx.beginPath();
        ctx.arc(edgeS.x, edgeS.y, Math.max(2, arrowSize * 0.3), 0, Math.PI * 2);
        ctx.fill();
      } else if ((ds?.arrowStyle ?? 'arrow') !== 'none') {
        ctx.beginPath();
        ctx.moveTo(edgeS.x, edgeS.y);
        ctx.lineTo(edgeS.x - arrowSize * Math.cos(ang - 0.3), edgeS.y - arrowSize * Math.sin(ang - 0.3));
        ctx.lineTo(edgeS.x - arrowSize * Math.cos(ang + 0.3), edgeS.y - arrowSize * Math.sin(ang + 0.3));
        ctx.closePath();
        ctx.fill();
      }

      const radUnitDiv = getUnitDivisorFromMm(unitLabel);
      const radSuppress = radFmt.suppressTrailingZeros;
      const fmtRad = (v: number) =>
        radSuppress
          ? formatNumber(v, precision)
          : Math.abs(v) < 1e-6
            ? (0).toFixed(precision)
            : v.toFixed(precision);
      const unitSuffix = showUnit && unitLabel ? ` ${unitLabel}` : '';
      const label = entity.isDiameter
        ? `Ø${fmtRad((entity.r * 2 * radScaleFactor) / radUnitDiv)}${unitSuffix}`
        : `R${fmtRad((entity.r * radScaleFactor) / radUnitDiv)}${unitSuffix}`;
      const baseRadFont = ds ? Math.max(6, Math.min(64, ds.fontSizePx)) : Math.max(9, Math.min(24, entity.textHeight * vp.zoom));
      const fontPx = printMode ? Math.max(14, Math.min(140, baseRadFont * radPrintScale)) : baseRadFont;
      const labelPos = {
        x: (start.x + edgeS.x) / 2,
        y: (start.y + edgeS.y) / 2,
      };
      ctx.font = `${fontWeight} ${fontPx}px "${fontFamily}", sans-serif`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = paperLight ? 'rgba(248, 250, 252, 0.96)' : 'rgba(15, 23, 42, 0.92)';
      ctx.fillRect(labelPos.x - tw / 2 - 3, labelPos.y - fontPx / 2 - 2, tw + 6, fontPx + 4);
      if (ds?.showBox ?? true) {
        ctx.strokeStyle = dimLineColor;
        ctx.lineWidth = 0.8;
        ctx.strokeRect(labelPos.x - tw / 2 - 3, labelPos.y - fontPx / 2 - 2, tw + 6, fontPx + 4);
      }
      ctx.fillStyle = dimTextColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, labelPos.x, labelPos.y);
      break;
    }

    case 'xline': {
      const len = 100000;
      const d = Math.hypot(entity.dx, entity.dy) || 1;
      const ux = entity.dx / d;
      const uy = entity.dy / d;
      const p1 = worldToScreen({ x: entity.x - ux * len, y: entity.y - uy * len }, vp);
      const p2 = worldToScreen({ x: entity.x + ux * len, y: entity.y + uy * len }, vp);
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      break;
    }

    case 'ray': {
      const len = 100000;
      const d = Math.hypot(entity.dx, entity.dy) || 1;
      const ux = entity.dx / d;
      const uy = entity.dy / d;
      const p1 = worldToScreen({ x: entity.x, y: entity.y }, vp);
      const p2 = worldToScreen({ x: entity.x + ux * len, y: entity.y + uy * len }, vp);
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      break;
    }

    case 'spline': {
      if (entity.points.length < 2) break;
      const sPts = entity.points.map((pt) => worldToScreen(pt, vp));
      ctx.beginPath();
      ctx.moveTo(sPts[0].x, sPts[0].y);
      if (sPts.length === 2) {
        ctx.lineTo(sPts[1].x, sPts[1].y);
      } else {
        for (let i = 1; i < sPts.length - 1; i++) {
          const xc = (sPts[i].x + sPts[i + 1].x) / 2;
          const yc = (sPts[i].y + sPts[i + 1].y) / 2;
          ctx.quadraticCurveTo(sPts[i].x, sPts[i].y, xc, yc);
        }
        const last = sPts[sPts.length - 1];
        ctx.lineTo(last.x, last.y);
      }
      ctx.stroke();
      break;
    }

    case 'leader': {
      const s1 = worldToScreen({ x: entity.x1, y: entity.y1 }, vp);
      const s2 = worldToScreen({ x: entity.x2, y: entity.y2 }, vp);
      const ldScale = printMode ? 2.0 : 1;
      const landing = (s2.x >= s1.x ? 18 : -18) * ldScale;
      ctx.setLineDash([]);
      ctx.lineWidth = printMode ? 3.4 : selected ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.lineTo(s2.x + landing, s2.y);
      ctx.stroke();

      const ang = Math.atan2(s1.y - s2.y, s1.x - s2.x);
      const aLen = 9 * ldScale;
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(s1.x - aLen * Math.cos(ang - 0.32), s1.y - aLen * Math.sin(ang - 0.32));
      ctx.lineTo(s1.x - aLen * Math.cos(ang + 0.32), s1.y - aLen * Math.sin(ang + 0.32));
      ctx.closePath();
      ctx.fill();

      const pxSize = Math.max(9, Math.min(20, entity.textHeight * vp.zoom)) * ldScale;
      ctx.font = `${printMode ? '700' : '500'} ${pxSize}px "IBM Plex Mono", monospace`;
      ctx.textAlign = s2.x >= s1.x ? 'left' : 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(entity.text, s2.x + landing + (s2.x >= s1.x ? 5 : -5), s2.y);
      break;
    }

    case 'angular_dim': {
      const ds = dimStyle;
      const rawAngCol = entity.color ?? (ds?.lineColor || baseColor);
      const dimLineColor = selected ? '#38BDF8' : printMode ? darkenForPrint(rawAngCol) : rawAngCol;
      const dimTextColor = selected ? '#38BDF8' : printMode ? darkenForPrint(ds?.textColor || rawAngCol) : (ds?.textColor || dimLineColor);
      const fontFamily = ds?.fontFamily ?? 'IBM Plex Mono';
      const fontWeight = printMode ? '700' : ds?.fontWeight === 'normal' ? '500' : '700';

      const c = worldToScreen({ x: entity.cx, y: entity.cy }, vp);
      const rPx = Math.max(12, entity.radius * vp.zoom);
      let a1 = Math.atan2(entity.p1y - entity.cy, entity.p1x - entity.cx);
      let a2 = Math.atan2(entity.p2y - entity.cy, entity.p2x - entity.cx);
      let sweep = normalizeAngle(a2 - a1);
      if (sweep > Math.PI) {
        const tmp = a1;
        a1 = a2;
        a2 = tmp;
        sweep = Math.PI * 2 - sweep;
      }
      ctx.setLineDash([]);
      ctx.strokeStyle = dimLineColor;
      ctx.lineWidth = printMode ? 3.4 : selected ? 1.8 : 1.1;

      const s1 = worldToScreen({ x: entity.cx + entity.radius * Math.cos(a1), y: entity.cy + entity.radius * Math.sin(a1) }, vp);
      const s2 = worldToScreen({ x: entity.cx + entity.radius * Math.cos(a2), y: entity.cy + entity.radius * Math.sin(a2) }, vp);
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(s1.x, s1.y);
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(c.x, c.y, rPx, -a1, -a2, true);
      ctx.stroke();

      const midA = a1 + sweep / 2;
      const lm = worldToScreen(
        { x: entity.cx + entity.radius * Math.cos(midA), y: entity.cy + entity.radius * Math.sin(midA) },
        vp
      );
      const label = `${formatNumber(radToDeg(sweep), 1)}°`;
      const baseAngFont = ds ? Math.max(6, Math.min(64, ds.fontSizePx)) : Math.max(9, Math.min(24, entity.textHeight * vp.zoom));
      const fontPx = printMode ? Math.max(14, Math.min(140, baseAngFont * 2.15)) : baseAngFont;
      ctx.font = `${fontWeight} ${fontPx}px "${fontFamily}", sans-serif`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = paperLight ? 'rgba(248, 250, 252, 0.96)' : 'rgba(15, 23, 42, 0.92)';
      ctx.fillRect(lm.x - tw / 2 - 3, lm.y - fontPx / 2 - 2, tw + 6, fontPx + 4);
      ctx.fillStyle = dimTextColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lm.x, lm.y);
      break;
    }
  }

  ctx.restore();
}

export function renderGrips(
  ctx: CanvasRenderingContext2D,
  entities: CadEntity[],
  vp: ViewportState,
  activeGrip?: { entityId: string; gripId: string } | null
) {
  ctx.save();
  for (const e of entities) {
    const grips = getEntityGrips(e);
    for (const g of grips) {
      const s = worldToScreen(g.point, vp);
      const isActive = activeGrip && activeGrip.entityId === g.entityId && activeGrip.gripId === g.gripId;
      const size = isActive ? 9 : 7;
      if (g.kind === 'rotate') {
        const anchorGrip = grips[0];
        if (anchorGrip) {
          const sa = worldToScreen(anchorGrip.point, vp);
          const handR = Math.hypot(s.x - sa.x, s.y - sa.y);

          // Watch-dial protractor ring with ticks & swept arc while actively rotating
          if (e.type === 'text' && isActive && handR > 8) {
            const curDeg = Math.round(((radToDeg(e.rotation) % 360) + 360) % 360) % 360;
            ctx.save();
            // Outer watch ring
            ctx.beginPath();
            ctx.arc(sa.x, sa.y, handR, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
            ctx.lineWidth = 1.25;
            ctx.stroke();

            // Swept angle arc from 0° to current angle (CCW math angle = clockwise on flipped Y)
            if (curDeg > 0) {
              ctx.beginPath();
              ctx.arc(sa.x, sa.y, Math.max(12, handR * 0.42), 0, -degToRad(curDeg), true);
              ctx.strokeStyle = '#22C55E';
              ctx.lineWidth = 2;
              ctx.stroke();
            }

            // Watch dial ticks: 5° minor, 15° medium, 90° major
            for (let d = 0; d < 360; d += 5) {
              const rad = -degToRad(d);
              const isMajor = d % 90 === 0;
              const isMed = d % 15 === 0;
              const tickLen = isMajor ? 9 : isMed ? 6 : 3;
              const innerR = Math.max(2, handR - tickLen);
              ctx.beginPath();
              ctx.moveTo(sa.x + Math.cos(rad) * innerR, sa.y + Math.sin(rad) * innerR);
              ctx.lineTo(sa.x + Math.cos(rad) * handR, sa.y + Math.sin(rad) * handR);
              ctx.strokeStyle = isMajor ? '#38BDF8' : isMed ? 'rgba(148, 163, 184, 0.8)' : 'rgba(148, 163, 184, 0.35)';
              ctx.lineWidth = isMajor ? 1.5 : 1;
              ctx.stroke();
            }

            // Cardinal labels (0°, 90°, 180°, 270°)
            ctx.font = '600 9px "IBM Plex Mono", monospace';
            ctx.fillStyle = '#94A3B8';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (const q of [0, 90, 180, 270]) {
              const rad = -degToRad(q);
              const lr = handR + 13;
              ctx.fillText(`${q}°`, sa.x + Math.cos(rad) * lr, sa.y + Math.sin(rad) * lr);
            }
            ctx.restore();
          }

          // Watch-hand pointer line
          ctx.save();
          if (!isActive) ctx.setLineDash([4, 3]);
          ctx.strokeStyle = isActive ? '#F43F5E' : '#22C55E';
          ctx.lineWidth = isActive ? 1.75 : 1.25;
          ctx.beginPath();
          ctx.moveTo(sa.x, sa.y);
          ctx.lineTo(s.x, s.y);
          ctx.stroke();
          ctx.restore();
        }
        const hr = isActive ? 6.5 : 5.5;
        ctx.fillStyle = isActive ? '#F43F5E' : '#22C55E';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(s.x, s.y, hr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (e.type === 'text' && isActive) {
          const deg = Math.round(((radToDeg(e.rotation) % 360) + 360) % 360) % 360;
          const lbl = `${deg}°`;
          ctx.save();
          ctx.font = '700 11px "IBM Plex Mono", monospace';
          const tw = ctx.measureText(lbl).width;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
          ctx.strokeStyle = '#22C55E';
          ctx.lineWidth = 1.2;
          ctx.fillRect(s.x + 12, s.y - 20, tw + 12, 20);
          ctx.strokeRect(s.x + 12, s.y - 20, tw + 12, 20);
          ctx.fillStyle = '#86EFAC';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(lbl, s.x + 18, s.y - 10);
          ctx.restore();
        }
        continue;
      }
      ctx.fillStyle = isActive ? '#F43F5E' : '#0EA5E9';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1;
      if (g.kind === 'midpoint') {
        ctx.fillRect(s.x - size * 0.65, s.y - size * 0.35, size * 1.3, size * 0.7);
        ctx.strokeRect(s.x - size * 0.65, s.y - size * 0.35, size * 1.3, size * 0.7);
      } else {
        ctx.fillRect(s.x - size / 2, s.y - size / 2, size, size);
        ctx.strokeRect(s.x - size / 2, s.y - size / 2, size, size);
      }
    }
  }
  ctx.restore();
}

export function renderSnapMarker(ctx: CanvasRenderingContext2D, snap: SnapResult, vp: ViewportState) {
  const s = worldToScreen(snap.point, vp);
  const r = 6.5;
  ctx.save();
  ctx.strokeStyle = snap.type === 'grid' ? '#38BDF8' : '#22C55E';
  ctx.lineWidth = 2;

  switch (snap.type) {
    case 'endpoint': {
      // Exact 1/4mm (0.25mm) world-sized square (clamped 3px..24px so it stays sharp at every zoom)
      const epHalf = Math.max(1.5, Math.min(12, (0.25 * vp.zoom) / 2));
      ctx.lineWidth = epHalf < 3.5 ? 1.25 : 1.75;
      ctx.strokeRect(s.x - epHalf, s.y - epHalf, epHalf * 2, epHalf * 2);
      break;
    }
    case 'midpoint':
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - r - 1);
      ctx.lineTo(s.x - r - 1, s.y + r);
      ctx.lineTo(s.x + r + 1, s.y + r);
      ctx.closePath();
      ctx.stroke();
      break;
    case 'center':
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'quadrant':
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - r - 1);
      ctx.lineTo(s.x + r + 1, s.y);
      ctx.lineTo(s.x, s.y + r + 1);
      ctx.lineTo(s.x - r - 1, s.y);
      ctx.closePath();
      ctx.stroke();
      break;
    case 'intersection':
      ctx.beginPath();
      ctx.moveTo(s.x - r, s.y - r);
      ctx.lineTo(s.x + r, s.y + r);
      ctx.moveTo(s.x + r, s.y - r);
      ctx.lineTo(s.x - r, s.y + r);
      ctx.stroke();
      break;
    case 'perpendicular':
      ctx.beginPath();
      ctx.moveTo(s.x - r, s.y + r);
      ctx.lineTo(s.x - r, s.y - r);
      ctx.lineTo(s.x + r, s.y - r);
      ctx.moveTo(s.x - r, s.y);
      ctx.lineTo(s.x, s.y);
      ctx.lineTo(s.x, s.y - r);
      ctx.stroke();
      break;
    case 'grid':
      ctx.beginPath();
      ctx.moveTo(s.x - 4, s.y);
      ctx.lineTo(s.x + 4, s.y);
      ctx.moveTo(s.x, s.y - 4);
      ctx.lineTo(s.x, s.y + 4);
      ctx.stroke();
      break;
  }

  // Tiny snap tag label
  const tag =
    snap.type === 'endpoint'
      ? 'Endpoint'
      : snap.type === 'midpoint'
        ? 'Midpoint'
        : snap.type === 'center'
          ? 'Center'
          : snap.type === 'quadrant'
            ? 'Quadrant'
            : snap.type === 'intersection'
              ? 'Intersection'
              : snap.type === 'perpendicular'
                ? 'Perpendicular'
                : 'Grid';
  ctx.font = '500 10px "IBM Plex Mono", monospace';
  const tw = ctx.measureText(tag).width;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fillRect(s.x + 10, s.y - 22, tw + 8, 16);
  ctx.strokeStyle = snap.type === 'grid' ? '#38BDF8' : '#22C55E';
  ctx.lineWidth = 1;
  ctx.strokeRect(s.x + 10, s.y - 22, tw + 8, 16);
  ctx.fillStyle = '#E2E8F0';
  ctx.textBaseline = 'middle';
  ctx.fillText(tag, s.x + 14, s.y - 14);
  ctx.restore();
}

export function renderPreview(
  ctx: CanvasRenderingContext2D,
  preview: PreviewState,
  vp: ViewportState,
  doc: CadDocument,
  settings: DraftingSettings,
  width: number,
  height: number
) {
  // Polar / Ortho tracking guide ray + protractor arc with 1° tick markings + live angle badge
  if (preview.polarGuide) {
    const o = worldToScreen(preview.polarGuide.origin, vp);
    const curScreen = worldToScreen(preview.cursorWorld, vp);
    const segPx = Math.hypot(curScreen.x - o.x, curScreen.y - o.y);
    const angleRad = preview.polarGuide.angleRad;
    const angleDeg = preview.polarGuide.angleDeg ?? Math.round(radToDeg(normalizeAngle(angleRad))) % 360;
    const isSnapped = preview.polarGuide.snapped !== false;
    const dx = Math.cos(angleRad);
    const dy = -Math.sin(angleRad);
    const maxLen = Math.hypot(width, height) * 1.5;
    const guideColor = settings.ortho
      ? '#38BDF8'
      : isSnapped
        ? '#22C55E'
        : '#F59E0B';

    ctx.save();

    // Draw subtle 0° horizontal reference + protractor degree arc with 1° tick markings when in Polar mode
    if (!settings.ortho && segPx > 14) {
      const arcR = Math.max(36, Math.min(68, segPx * 0.65));

      // 0° horizontal reference axis
      ctx.strokeStyle = settings.paperLight ? 'rgba(71, 85, 105, 0.35)' : 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(o.x, o.y);
      ctx.lineTo(o.x + arcR + 18, o.y);
      ctx.stroke();

      // Subtle full protractor ring for visual orientation
      ctx.setLineDash([]);
      ctx.strokeStyle = settings.paperLight ? 'rgba(100, 116, 139, 0.18)' : 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(o.x, o.y, arcR, 0, Math.PI * 2);
      ctx.stroke();

      // Sweep arc from 0° CCW to current angle
      ctx.strokeStyle = guideColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(o.x, o.y, arcR, 0, -angleRad, true);
      ctx.stroke();

      // Degree tick marks around current angle (±15° at 1° spacing) + major 15° ticks all around
      for (let d = 0; d < 360; d += 15) {
        const tr = -degToRad(d);
        const isCardinal = d % 90 === 0;
        const inner = arcR - (isCardinal ? 6 : 4);
        const outer = arcR + (isCardinal ? 5 : 2);
        ctx.strokeStyle = isCardinal
          ? settings.paperLight
            ? 'rgba(15, 23, 42, 0.5)'
            : 'rgba(226, 232, 240, 0.5)'
          : settings.paperLight
            ? 'rgba(71, 85, 105, 0.35)'
            : 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = isCardinal ? 1.2 : 0.8;
        ctx.beginPath();
        ctx.moveTo(o.x + Math.cos(tr) * inner, o.y + Math.sin(tr) * inner);
        ctx.lineTo(o.x + Math.cos(tr) * outer, o.y + Math.sin(tr) * outer);
        ctx.stroke();
      }
      // Fine 1° vernier ticks around the active angle (±12°)
      for (let delta = -12; delta <= 12; delta++) {
        const deg = (angleDeg + delta + 360) % 360;
        const tr = -degToRad(deg);
        const isCurrent = delta === 0;
        const isFive = deg % 5 === 0;
        const inner = arcR - (isCurrent ? 9 : isFive ? 6 : 3);
        const outer = arcR + (isCurrent ? 8 : isFive ? 4 : 2);
        ctx.strokeStyle = isCurrent
          ? guideColor
          : settings.paperLight
            ? 'rgba(15, 23, 42, 0.42)'
            : 'rgba(203, 213, 225, 0.45)';
        ctx.lineWidth = isCurrent ? 2 : isFive ? 1 : 0.7;
        ctx.beginPath();
        ctx.moveTo(o.x + Math.cos(tr) * inner, o.y + Math.sin(tr) * inner);
        ctx.lineTo(o.x + Math.cos(tr) * outer, o.y + Math.sin(tr) * outer);
        ctx.stroke();
      }

      // Highlight dot right on the protractor arc at the exact angle
      const dotX = o.x + Math.cos(-angleRad) * arcR;
      const dotY = o.y + Math.sin(-angleRad) * arcR;
      ctx.fillStyle = guideColor;
      ctx.beginPath();
      ctx.arc(dotX, dotY, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active tracking guide ray
    ctx.strokeStyle = guideColor;
    ctx.globalAlpha = isSnapped ? 0.8 : 0.55;
    ctx.lineWidth = isSnapped ? 1.3 : 1;
    ctx.setLineDash(isSnapped ? [6, 4] : [3, 4]);
    ctx.beginPath();
    ctx.moveTo(o.x, o.y);
    ctx.lineTo(o.x + dx * maxLen, o.y + dy * maxLen);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Crisp live angle badge
    const tag = settings.ortho
      ? `Ortho: ${preview.polarGuide.label}`
      : isSnapped
        ? `Polar: ${preview.polarGuide.label} ✓`
        : `Polar: ${preview.polarGuide.label}`;
    ctx.setLineDash([]);
    ctx.font = '700 10.5px "IBM Plex Mono", monospace';
    const tw = ctx.measureText(tag).width;
    const badgeDist = !settings.ortho ? Math.max(66, Math.min(96, segPx * 0.75 + 24)) : 64;
    const tx = Math.min(width - tw - 14, Math.max(8, o.x + dx * badgeDist - tw / 2));
    const ty = Math.min(height - 24, Math.max(8, o.y + dy * badgeDist - 18));
    ctx.fillStyle = settings.paperLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(15, 23, 42, 0.94)';
    ctx.strokeStyle = guideColor;
    ctx.lineWidth = 1.2;
    ctx.fillRect(tx, ty, tw + 10, 18);
    ctx.strokeRect(tx, ty, tw + 10, 18);
    ctx.fillStyle = settings.paperLight ? '#0F172A' : guideColor;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(tag, tx + 5, ty + 9);
    ctx.restore();
  }

  // Ghost entities (e.g. Move / Copy / Rotate / Mirror / Scale / Offset preview)
  if (preview.ghostEntities.length) {
    const layerMap = new Map(doc.layers.map((l) => [l.id, l]));
    for (const ge of preview.ghostEntities) {
      renderEntity(ctx, ge, layerMap.get(ge.layerId), vp, {
        selected: false,
        showLineWeight: false,
        paperLight: settings.paperLight,
        isGhost: true,
        unitLabel: doc.unit,
        dimStyle: settings.dimStyle,
      });
    }
  }

  // Ghost entities rendered above; live Dynamic Input handles exact dimensions

  // Selection box (Blue = Window / Left->Right, Green = Crossing / Right->Left)
  if (preview.selectionBox) {
    const s1 = worldToScreen(preview.selectionBox.start, vp);
    const s2 = worldToScreen(preview.selectionBox.end, vp);
    const isWindow = s2.x >= s1.x;
    const x = Math.min(s1.x, s2.x);
    const y = Math.min(s1.y, s2.y);
    const w = Math.abs(s2.x - s1.x);
    const h = Math.abs(s2.y - s1.y);
    ctx.save();
    ctx.fillStyle = isWindow ? 'rgba(14, 165, 233, 0.16)' : 'rgba(34, 197, 94, 0.16)';
    ctx.strokeStyle = isWindow ? '#38BDF8' : '#4ADE80';
    ctx.lineWidth = 1.25;
    if (!isWindow) ctx.setLineDash([6, 4]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  // Tool rubber-band geometry
  const pts = preview.points;
  const cur = preview.cursorWorld;
  const sc = worldToScreen(cur, vp);
  const accent = settings.paperLight ? '#0284C7' : '#38BDF8';
  const layerColor =
    doc.layers.find((l) => l.id === doc.activeLayerId)?.color ?? accent;

  ctx.save();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([5, 4]);

  const isDimTool =
    preview.tool === 'dim_linear' ||
    preview.tool === 'dim_aligned' ||
    preview.tool === 'dim_angular' ||
    preview.tool === 'measure';
  const showLiveDims = isDimTool || settings.autoDimension;

  const drawLiveLineDimension = (from: Point2D, to: Point2D, showAngleArc = true) => {
    const p1 = worldToScreen(from, vp);
    const p2 = worldToScreen(to, vp);
    const dxS = p2.x - p1.x;
    const dyS = p2.y - p1.y;
    const lenS = Math.hypot(dxS, dyS);
    const lenW = Math.hypot(to.x - from.x, to.y - from.y);
    const angW = normalizeAngle(Math.atan2(to.y - from.y, to.x - from.x));
    const angDeg = radToDeg(angW);

    // Live rubber-band line (reflects active Line Type like Dotted / Dashed / Center)
    ctx.save();
    ctx.setLineDash(
      preview.tool === 'line' || preview.tool === 'polyline'
        ? getLineDash(settings.activeLineType ?? 'continuous', 1)
        : []
    );
    ctx.lineCap = 'round';
    ctx.strokeStyle = settings.paperLight ? '#0284C7' : '#38BDF8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Start anchor marker (crisp square)
    ctx.fillStyle = settings.paperLight ? '#FFFFFF' : '#0F172A';
    ctx.strokeStyle = '#22C55E';
    ctx.lineWidth = 1.8;
    ctx.fillRect(p1.x - 4, p1.y - 4, 8, 8);
    ctx.strokeRect(p1.x - 4, p1.y - 4, 8, 8);

    // Current endpoint dot
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(p2.x, p2.y, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Only draw live dimension lines, arrows, and labels when Dimension/Measure tool is active or Auto Dim is enabled
    if (showLiveDims && lenS > 18) {
      // Offset live dimension line perpendicular to segment
      const nx = -dyS / lenS;
      const ny = dxS / lenS;
      const off = -Math.max(4, Math.min(18, 1 * vp.zoom));
      const d1 = { x: p1.x + nx * off, y: p1.y + ny * off };
      const d2 = { x: p2.x + nx * off, y: p2.y + ny * off };
      const extDir = off >= 0 ? 1 : -1;

      ctx.strokeStyle = settings.paperLight ? 'rgba(2, 132, 199, 0.72)' : 'rgba(74, 222, 128, 0.8)';
      ctx.fillStyle = settings.paperLight ? '#0284C7' : '#4ADE80';
      ctx.lineWidth = 1;

      // Extension lines
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(p1.x + nx * 4 * extDir, p1.y + ny * 4 * extDir);
      ctx.lineTo(d1.x + nx * 5 * extDir, d1.y + ny * 5 * extDir);
      ctx.moveTo(p2.x + nx * 4 * extDir, p2.y + ny * 4 * extDir);
      ctx.lineTo(d2.x + nx * 5 * extDir, d2.y + ny * 5 * extDir);
      ctx.stroke();

      // Main dimension line
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(d1.x, d1.y);
      ctx.lineTo(d2.x, d2.y);
      ctx.stroke();

      // Arrowheads
      const dirA = Math.atan2(d2.y - d1.y, d2.x - d1.x);
      const aLen = Math.min(8, Math.max(4, lenS * 0.16));
      const drawArrow = (tip: Point2D, dir: number) => {
        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        ctx.lineTo(tip.x - aLen * Math.cos(dir - 0.34), tip.y - aLen * Math.sin(dir - 0.34));
        ctx.lineTo(tip.x - aLen * Math.cos(dir + 0.34), tip.y - aLen * Math.sin(dir + 0.34));
        ctx.closePath();
        ctx.fill();
      };
      drawArrow(d1, dirA + Math.PI);
      drawArrow(d2, dirA);

      // Length badge centered on live dimension line (honors Dimension Setup scale/font/size/precision/color)
      const ds = settings.dimStyle;
      const liveScale =
        ds?.scaleFactor && Number.isFinite(ds.scaleFactor) && ds.scaleFactor > 0
          ? ds.scaleFactor
          : 1000 / 23;
      const liveUnitDiv = getUnitDivisorFromMm(doc.unit);
      const liveFmt = resolveUnitDimFormat(doc.unit, ds);
      const livePrec = liveFmt.precision;
      const liveSuppress = liveFmt.suppressTrailingZeros;
      const fmtLive = (v: number) =>
        liveSuppress
          ? formatNumber(v, livePrec)
          : Math.abs(v) < 1e-6
            ? (0).toFixed(livePrec)
            : v.toFixed(livePrec);
      const rawLiveMm =
        preview.dynamicLength !== undefined &&
        preview.dynamicLength !== '' &&
        Number.isFinite(Number(preview.dynamicLength))
          ? Number(preview.dynamicLength)
          : lenW * liveScale;
      const liveDisplayVal = fmtLive(rawLiveMm / liveUnitDiv);
      const lenText = liveFmt.showUnit ? `${liveDisplayVal} ${doc.unit}` : liveDisplayVal;
      const mid = { x: (d1.x + d2.x) / 2, y: (d1.y + d2.y) / 2 };
      const liveFontPx = ds ? Math.max(8, Math.min(48, ds.fontSizePx)) : 11;
      const liveFontFamily = ds?.fontFamily ?? 'IBM Plex Mono';
      const liveFontWeight = ds?.fontWeight === 'normal' ? '500' : '700';
      ctx.font = `${liveFontWeight} ${liveFontPx}px "${liveFontFamily}", sans-serif`;
      const tw = ctx.measureText(lenText).width;
      const lenFocused = preview.dynamicField === 'length' || !!preview.dynamicLength;
      ctx.fillStyle = lenFocused
        ? '#0EA5E9'
        : settings.paperLight
          ? 'rgba(255, 255, 255, 0.94)'
          : 'rgba(15, 23, 42, 0.92)';
      ctx.strokeStyle = lenFocused
        ? '#E0F2FE'
        : ds?.lineColor || (settings.paperLight ? '#0284C7' : '#4ADE80');
      ctx.lineWidth = 1.1;
      ctx.fillRect(mid.x - tw / 2 - 6, mid.y - liveFontPx / 2 - 4, tw + 12, liveFontPx + 8);
      ctx.strokeRect(mid.x - tw / 2 - 6, mid.y - liveFontPx / 2 - 4, tw + 12, liveFontPx + 8);
      ctx.fillStyle = lenFocused
        ? '#FFFFFF'
        : ds?.textColor || (settings.paperLight ? '#0F172A' : '#86EFAC');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lenText, mid.x, mid.y);
    }

    // Horizontal reference ray + angle arc (only when Dimension/Measure tool or Auto Dim is active)
    if (showLiveDims && showAngleArc && lenS > 28) {
      const arcR = Math.min(48, Math.max(22, lenS * 0.36));
      ctx.strokeStyle = settings.paperLight ? 'rgba(100, 116, 139, 0.55)' : 'rgba(148, 163, 184, 0.5)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p1.x + arcR + 14, p1.y);
      ctx.stroke();

      // Arc sweeping CCW from +X axis to line direction
      ctx.setLineDash([]);
      ctx.strokeStyle = settings.paperLight ? '#D97706' : '#FACC15';
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, arcR, 0, -angW, true);
      ctx.stroke();

      const midAng = angW / 2;
      const ax = p1.x + (arcR + 18) * Math.cos(midAng);
      const ay = p1.y - (arcR + 18) * Math.sin(midAng);
      const angText =
        preview.dynamicAngle !== undefined && preview.dynamicAngle !== ''
          ? `${preview.dynamicAngle}°`
          : `${formatNumber(angDeg, 1)}°`;
      const angFocused = preview.dynamicField === 'angle' || !!preview.dynamicAngle;
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      const atw = ctx.measureText(angText).width;
      ctx.fillStyle = angFocused
        ? '#D97706'
        : settings.paperLight
          ? 'rgba(255, 255, 255, 0.92)'
          : 'rgba(15, 23, 42, 0.9)';
      ctx.strokeStyle = angFocused ? '#FEF3C7' : '#FACC15';
      ctx.lineWidth = 1;
      ctx.fillRect(ax - atw / 2 - 4, ay - 8, atw + 8, 16);
      ctx.strokeRect(ax - atw / 2 - 4, ay - 8, atw + 8, 16);
      ctx.fillStyle = angFocused ? '#FFFFFF' : settings.paperLight ? '#92400E' : '#FDE047';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(angText, ax, ay);
    }

    ctx.restore();
  };

  if (preview.tool === 'line' && pts.length >= 1) {
    drawLiveLineDimension(pts[pts.length - 1], cur, true);
  } else if (preview.tool === 'measure' && pts.length >= 1) {
    drawLiveLineDimension(pts[0], cur, true);
  } else if ((preview.tool === 'move' || preview.tool === 'copy' || preview.tool === 'mirror') && pts.length >= 1) {
    const p1 = worldToScreen(pts[0], vp);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(sc.x, sc.y);
    ctx.stroke();
  } else if (preview.tool === 'polyline' && pts.length >= 1) {
    ctx.setLineDash([]);
    ctx.strokeStyle = layerColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    const s0 = worldToScreen(pts[0], vp);
    ctx.moveTo(s0.x, s0.y);
    for (let i = 1; i < pts.length; i++) {
      const si = worldToScreen(pts[i], vp);
      ctx.lineTo(si.x, si.y);
    }
    ctx.stroke();

    drawLiveLineDimension(pts[pts.length - 1], cur, true);
  } else if ((preview.tool === 'rect' || preview.tool === 'hatch') && pts.length >= 1) {
    const p1 = worldToScreen(pts[0], vp);
    ctx.setLineDash([]);
    ctx.lineWidth = 1.6;
    const rx = Math.min(p1.x, sc.x);
    const ry = Math.min(p1.y, sc.y);
    const rw = Math.abs(sc.x - p1.x);
    const rh = Math.abs(sc.y - p1.y);
    ctx.fillStyle = settings.paperLight ? 'rgba(2, 132, 199, 0.06)' : 'rgba(56, 189, 248, 0.08)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeRect(rx, ry, rw, rh);

    // Live Width & Height labels on Rectangle edges only when Auto Dim is explicitly enabled
    if (showLiveDims) {
      const wWorld = Math.abs(cur.x - pts[0].x);
      const hWorld = Math.abs(cur.y - pts[0].y);
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const drawEdgeBadge = (bx: number, by: number, txt: string) => {
        const tw = ctx.measureText(txt).width;
        ctx.fillStyle = settings.paperLight ? 'rgba(255,255,255,0.92)' : 'rgba(15,23,42,0.9)';
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1;
        ctx.fillRect(bx - tw / 2 - 4, by - 8, tw + 8, 16);
        ctx.strokeRect(bx - tw / 2 - 4, by - 8, tw + 8, 16);
        ctx.fillStyle = settings.paperLight ? '#0F172A' : '#E0F2FE';
        ctx.fillText(txt, bx, by);
      };
      if (rw > 34) drawEdgeBadge(rx + rw / 2, ry - 14, formatNumber(wWorld, 2));
      if (rh > 26) drawEdgeBadge(rx + rw + 28, ry + rh / 2, formatNumber(hWorld, 2));
    }
  } else if (preview.tool === 'circle' && pts.length >= 1) {
    const is2P = preview.circleMode === '2p';
    const centerW = is2P ? { x: (pts[0].x + cur.x) / 2, y: (pts[0].y + cur.y) / 2 } : pts[0];
    const rW = is2P ? Math.hypot(cur.x - pts[0].x, cur.y - pts[0].y) / 2 : Math.hypot(cur.x - pts[0].x, cur.y - pts[0].y);
    const c = worldToScreen(centerW, vp);
    const r = rW * vp.zoom;
    ctx.setLineDash([]);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.stroke();
    if (showLiveDims) {
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      const sStart = worldToScreen(pts[0], vp);
      ctx.moveTo(is2P ? sStart.x : c.x, is2P ? sStart.y : c.y);
      ctx.lineTo(sc.x, sc.y);
      ctx.stroke();
      drawLiveLineDimension(pts[0], cur, false);
    }
  } else if ((preview.tool === 'xline' || preview.tool === 'ray') && pts.length >= 1) {
    const dx = cur.x - pts[0].x;
    const dy = cur.y - pts[0].y;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    const far = 50000;
    const p1 = preview.tool === 'xline'
      ? worldToScreen({ x: pts[0].x - ux * far, y: pts[0].y - uy * far }, vp)
      : worldToScreen(pts[0], vp);
    const p2 = worldToScreen({ x: pts[0].x + ux * far, y: pts[0].y + uy * far }, vp);
    ctx.setLineDash([8, 5]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  } else if (preview.tool === 'spline' && pts.length >= 1) {
    const allPts = [...pts, cur].map((pt) => worldToScreen(pt, vp));
    ctx.setLineDash([]);
    ctx.strokeStyle = layerColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(allPts[0].x, allPts[0].y);
    if (allPts.length === 2) {
      ctx.lineTo(allPts[1].x, allPts[1].y);
    } else {
      for (let i = 1; i < allPts.length - 1; i++) {
        ctx.quadraticCurveTo(allPts[i].x, allPts[i].y, (allPts[i].x + allPts[i + 1].x) / 2, (allPts[i].y + allPts[i + 1].y) / 2);
      }
      ctx.lineTo(allPts[allPts.length - 1].x, allPts[allPts.length - 1].y);
    }
    ctx.stroke();
  } else if (preview.tool === 'revcloud' && pts.length >= 1) {
    const rcPts = buildRevcloudPoints(pts[0].x, pts[0].y, cur.x, cur.y);
    if (rcPts.length > 2) {
      ctx.setLineDash([]);
      ctx.strokeStyle = layerColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const s0 = worldToScreen(rcPts[0], vp);
      ctx.moveTo(s0.x, s0.y);
      for (let i = 1; i < rcPts.length; i++) {
        const si = worldToScreen(rcPts[i], vp);
        ctx.lineTo(si.x, si.y);
      }
      ctx.closePath();
      ctx.stroke();
    }
  } else if (preview.tool === 'leader' && pts.length >= 1) {
    const p1 = worldToScreen(pts[0], vp);
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(sc.x, sc.y);
    ctx.lineTo(sc.x + (sc.x >= p1.x ? 18 : -18), sc.y);
    ctx.stroke();
  } else if (preview.tool === 'measure_area' && pts.length >= 1) {
    ctx.setLineDash([5, 4]);
    ctx.fillStyle = 'rgba(34, 197, 94, 0.14)';
    ctx.strokeStyle = '#4ADE80';
    ctx.beginPath();
    const s0 = worldToScreen(pts[0], vp);
    ctx.moveTo(s0.x, s0.y);
    for (let i = 1; i < pts.length; i++) {
      const si = worldToScreen(pts[i], vp);
      ctx.lineTo(si.x, si.y);
    }
    ctx.lineTo(sc.x, sc.y);
    if (pts.length >= 2) ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (preview.tool === 'polygon' && pts.length >= 1) {
    const r = Math.hypot(cur.x - pts[0].x, cur.y - pts[0].y);
    const rot = Math.atan2(cur.y - pts[0].y, cur.x - pts[0].x);
    const verts = getPolygonVertices({
      id: 'p',
      layerId: doc.activeLayerId,
      type: 'polygon',
      cx: pts[0].x,
      cy: pts[0].y,
      r,
      sides: settings.polygonSides,
      rotation: rot,
    });
    if (verts.length >= 3) {
      ctx.beginPath();
      const s0 = worldToScreen(verts[0], vp);
      ctx.moveTo(s0.x, s0.y);
      for (let i = 1; i < verts.length; i++) {
        const si = worldToScreen(verts[i], vp);
        ctx.lineTo(si.x, si.y);
      }
      ctx.closePath();
      ctx.stroke();
    }
  } else if (preview.tool === 'ellipse' && pts.length >= 1) {
    const c = worldToScreen(pts[0], vp);
    const rx = Math.abs(cur.x - pts[0].x) * vp.zoom;
    const ry = Math.abs(cur.y - pts[0].y) * vp.zoom;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (preview.tool === 'arc') {
    if (pts.length === 1) {
      drawLiveLineDimension(pts[0], cur, true);
    } else if (pts.length === 2) {
      const arc = arcFromThreePoints(pts[0], pts[1], cur);
      if (arc) {
        const c = worldToScreen({ x: arc.cx, y: arc.cy }, vp);
        ctx.setLineDash([]);
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(c.x, c.y, arc.r * vp.zoom, -arc.startAngle, -arc.endAngle, true);
        ctx.stroke();
      }
    }
  } else if (preview.tool === 'dim_angular') {
    if (pts.length === 1) {
      drawLiveLineDimension(pts[0], cur, false);
    } else if (pts.length === 2) {
      renderEntity(
        ctx,
        {
          id: 'ang_prev',
          layerId: doc.activeLayerId,
          type: 'angular_dim',
          cx: pts[0].x,
          cy: pts[0].y,
          p1x: pts[1].x,
          p1y: pts[1].y,
          p2x: cur.x,
          p2y: cur.y,
          radius: Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) * 0.65),
          textHeight: settings.textHeight,
        },
        doc.layers.find((l) => l.id === doc.activeLayerId),
        vp,
        {
          selected: false,
          showLineWeight: false,
          paperLight: settings.paperLight,
          isGhost: true,
          unitLabel: doc.unit,
          dimStyle: settings.dimStyle,
        }
      );
    }
  } else if (preview.tool === 'dim_linear' || preview.tool === 'dim_aligned') {
    if (pts.length === 1) {
      drawLiveLineDimension(pts[0], cur, false);
    } else if (pts.length === 2) {
      const p1 = pts[0];
      const p2 = pts[1];
      const dx = Math.abs(cur.x - (p1.x + p2.x) / 2);
      const dy = Math.abs(cur.y - (p1.y + p2.y) / 2);
      const orientation: 'aligned' | 'horizontal' | 'vertical' =
        preview.tool === 'dim_aligned'
          ? 'aligned'
          : Math.abs(p2.y - p1.y) < 1e-4 ? 'horizontal' : Math.abs(p2.x - p1.x) < 1e-4 ? 'vertical' : dx > dy ? 'vertical' : 'horizontal';
      const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      let prevOffX = cur.x;
      let prevOffY = cur.y;
      if (orientation === 'aligned' && len > 1e-4) {
        const nx = -(p2.y - p1.y) / len;
        const ny = (p2.x - p1.x) / len;
        const signed = (cur.x - p1.x) * nx + (cur.y - p1.y) * ny;
        if (Math.abs(signed) < 1) {
          const sign = signed >= 0 ? 1 : -1;
          prevOffX = (p1.x + p2.x) / 2 + nx * 1 * sign;
          prevOffY = (p1.y + p2.y) / 2 + ny * 1 * sign;
        }
      } else if (orientation === 'horizontal') {
        if (Math.abs(cur.y - p1.y) < 1) {
          prevOffY = p1.y + (cur.y >= p1.y ? 1 : -1);
        }
      } else if (orientation === 'vertical') {
        if (Math.abs(cur.x - p1.x) < 1) {
          prevOffX = p1.x + (cur.x >= p1.x ? 1 : -1);
        }
      }
      renderEntity(
        ctx,
        {
          id: 'dim_prev',
          layerId: doc.activeLayerId,
          type: 'dimension',
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          offsetX: prevOffX,
          offsetY: prevOffY,
          orientation,
          textHeight: settings.textHeight,
        },
        doc.layers.find((l) => l.id === doc.activeLayerId),
        vp,
        {
          selected: false,
          showLineWeight: false,
          paperLight: settings.paperLight,
          isGhost: true,
          unitLabel: doc.unit,
          dimStyle: settings.dimStyle,
        }
      );
    }
  }
  ctx.restore();

  // Dynamic Input Boxes near cursor (shown when DYN is enabled or while actively typing a value)
  const isActivelyTyping = Boolean(preview.dynamicLength || preview.dynamicAngle);
  if ((settings.dynamicInput || isActivelyTyping) && preview.tool !== 'select' && preview.tool !== 'pan') {
    ctx.save();
    ctx.font = '500 11px "IBM Plex Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    const drawBox = (x: number, y: number, text: string, active: boolean, dark = settings.paperLight) => {
      const tw = ctx.measureText(text).width;
      const bw = Math.max(38, tw + 12);
      const bh = 20;
      ctx.fillStyle = active
        ? '#2563EB'
        : dark
          ? 'rgba(255,255,255,0.96)'
          : '#2C3440';
      ctx.strokeStyle = active
        ? '#93C5FD'
        : dark
          ? '#64748B'
          : '#606D80';
      ctx.lineWidth = 1;
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeRect(x, y, bw, bh);
      ctx.fillStyle = active ? '#FFFFFF' : dark ? '#0F172A' : '#E6EAF0';
      ctx.fillText(text, x + 6, y + bh / 2);
      return bw;
    };

    const bxBase = Math.min(width - 240, Math.max(10, sc.x + 18));
    const byBase = Math.min(height - 34, Math.max(10, sc.y + 18));

    if (pts.length === 0) {
      // Stage 0: show cursor coordinate prompt boxes when DYN is enabled
      const promptShort =
        preview.tool === 'line'
          ? 'First point:'
          : preview.tool === 'rect'
            ? 'First corner:'
            : preview.tool === 'circle'
              ? 'Center:'
              : preview.tool === 'polyline'
                ? 'Start point:'
                : preview.tool === 'arc'
                  ? 'Start point:'
                  : preview.tool === 'polygon'
                    ? 'Center:'
                    : preview.tool === 'ellipse'
                      ? 'Center:'
                      : preview.tool === 'dim_linear' || preview.tool === 'dim_aligned'
                        ? 'Select line / pt:'
                        : 'Cursor:';
      const w0 = drawBox(bxBase, byBase, promptShort, false);
      const w1 = drawBox(bxBase + w0 + 4, byBase, formatNumber(cur.x, 1), false);
      drawBox(bxBase + w0 + w1 + 8, byBase, formatNumber(cur.y, 1), false);
    } else {
      const base = pts[pts.length - 1];
      const d = Math.hypot(cur.x - base.x, cur.y - base.y);
      const aDeg = radToDeg(normalizeAngle(Math.atan2(cur.y - base.y, cur.x - base.x)));
      const wVal = Math.abs(cur.x - base.x);
      const hVal = Math.abs(cur.y - base.y);

      const dimDs = settings.dimStyle;
      const dynScale =
        dimDs?.scaleFactor && Number.isFinite(dimDs.scaleFactor) && dimDs.scaleFactor > 0
          ? dimDs.scaleFactor
          : 1000 / 23;
      // Cursor dynamic input (Next:, Corner:, Radius:, etc.) always displays length in integer mm
      const fmtDyn = (rawVal: number) => String(Math.round(rawVal * dynScale));

      if (preview.tool === 'rect' || preview.tool === 'hatch') {
        const fW = preview.dynamicLength ? preview.dynamicLength : fmtDyn(wVal);
        const fH = preview.dynamicAngle ? preview.dynamicAngle : fmtDyn(hVal);
        const w0 = drawBox(bxBase, byBase, 'Corner:', false);
        const w1 = drawBox(bxBase + w0 + 4, byBase, fW, preview.dynamicField === 'length');
        drawBox(bxBase + w0 + w1 + 8, byBase, fH, preview.dynamicField === 'angle');
      } else if (preview.tool === 'circle') {
        const isDia = preview.circleMode === 'diameter';
        const val = preview.dynamicLength ? preview.dynamicLength : fmtDyn(isDia ? d * 2 : d);
        const w0 = drawBox(bxBase, byBase, isDia ? 'Diameter:' : 'Radius:', false);
        drawBox(bxBase + w0 + 4, byBase, val, true);
      } else if (preview.tool === 'line' || preview.tool === 'polyline') {
        const lPart = preview.dynamicLength ? preview.dynamicLength : fmtDyn(d);
        const aPart = preview.dynamicAngle ? `${preview.dynamicAngle}°` : `${formatNumber(aDeg, 1)}°`;
        const w0 = drawBox(bxBase, byBase, 'Next:', false);
        const w1 = drawBox(bxBase + w0 + 4, byBase, lPart, preview.dynamicField === 'length');
        drawBox(bxBase + w0 + w1 + 8, byBase, aPart, preview.dynamicField === 'angle');
      } else if (preview.tool === 'polygon') {
        drawBox(bxBase, byBase, `Radius: ${fmtDyn(d)}`, true);
      } else if (preview.tool === 'ellipse') {
        drawBox(bxBase, byBase, `${fmtDyn(wVal)} × ${fmtDyn(hVal)}`, false);
      } else if (preview.tool === 'rotate') {
        drawBox(bxBase, byBase, `Angle: ${preview.dynamicLength || formatNumber(aDeg, 1)}°`, true);
      } else if (preview.tool === 'scale') {
        drawBox(bxBase, byBase, `Scale: ${preview.dynamicLength || '1.0'}`, true);
      } else {
        drawBox(bxBase, byBase, `${fmtDyn(d)}  ∠ ${formatNumber(aDeg, 1)}°`, false);
      }
    }
    ctx.restore();
  }

  // OSNAP marker
  if (preview.snap) {
    renderSnapMarker(ctx, preview.snap, vp);
  }
}

export function renderCrosshair(
  _ctx: CanvasRenderingContext2D,
  _screenPt: Point2D,
  _width: number,
  _height: number,
  _showPickbox: boolean,
  _paperLight: boolean
) {
  // Full-screen plus-shape crosshair lines intentionally disabled per user preference.
}
