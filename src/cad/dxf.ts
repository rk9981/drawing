import { createId, degToRad, formatNumber, getCombinedBBox, getDimensionGeometry, getPolygonVertices, getRectCorners, radToDeg } from './geometry';
import type { CadDocument, CadEntity, CadLayer } from './types';

function hexToAci(hex: string): number {
  const h = hex.toUpperCase();
  if (h === '#FF4D4D' || h === '#EF4444' || h === '#DC2626') return 1;
  if (h === '#FACC15' || h === '#EAB308' || h === '#F59E0B') return 2;
  if (h === '#4ADE80' || h === '#22C55E' || h === '#16A34A') return 3;
  if (h === '#22D3EE' || h === '#06B6D4' || h === '#2DD4BF') return 4;
  if (h === '#60A5FA' || h === '#3B82F6' || h === '#0EA5E9') return 5;
  if (h === '#E879F9' || h === '#D946EF') return 6;
  if (h === '#FB923C' || h === '#F97316') return 30;
  if (h === '#94A3B8' || h === '#CBD5E1') return 8;
  return 7; // white/black
}

function aciToHex(aci: number): string {
  switch (aci) {
    case 1: return '#FF4D4D';
    case 2: return '#FACC15';
    case 3: return '#4ADE80';
    case 4: return '#22D3EE';
    case 5: return '#60A5FA';
    case 6: return '#E879F9';
    case 8: return '#94A3B8';
    case 30: return '#FB923C';
    default: return '#FFFFFF';
  }
}

/**
 * Exports a standard ASCII DXF (R12 compatible) string for interoperability with desktop CAD tools.
 */
export function exportToDXF(doc: CadDocument): string {
  const layerMap = new Map(doc.layers.map((l) => [l.id, l]));
  const lines: string[] = [];
  const push = (code: number | string, val: string | number) => {
    lines.push(String(code), String(val));
  };

  push(0, 'SECTION');
  push(2, 'HEADER');
  push(9, '$ACADVER');
  push(1, 'AC1009');
  push(0, 'ENDSEC');

  // LAYER TABLE
  push(0, 'SECTION');
  push(2, 'TABLES');
  push(0, 'TABLE');
  push(2, 'LAYER');
  push(70, doc.layers.length);

  for (const layer of doc.layers) {
    push(0, 'LAYER');
    push(2, layer.name.replace(/\s+/g, '_'));
    push(70, layer.locked ? 4 : 0);
    push(62, layer.visible ? hexToAci(layer.color) : -hexToAci(layer.color));
    push(6, layer.lineType === 'continuous' ? 'CONTINUOUS' : layer.lineType.toUpperCase());
  }
  push(0, 'ENDTAB');
  push(0, 'ENDSEC');

  // ENTITIES
  push(0, 'SECTION');
  push(2, 'ENTITIES');

  const emitLine = (layerName: string, x1: number, y1: number, x2: number, y2: number, color?: string) => {
    push(0, 'LINE');
    push(8, layerName);
    if (color) push(62, hexToAci(color));
    push(10, formatNumber(x1, 4));
    push(20, formatNumber(y1, 4));
    push(30, 0);
    push(11, formatNumber(x2, 4));
    push(21, formatNumber(y2, 4));
    push(31, 0);
  };

  for (const e of doc.entities) {
    const layerName = (layerMap.get(e.layerId)?.name ?? '0').replace(/\s+/g, '_');
    switch (e.type) {
      case 'line':
        emitLine(layerName, e.x1, e.y1, e.x2, e.y2, e.color);
        break;
      case 'rect': {
        const c = getRectCorners(e);
        for (let i = 0; i < 4; i++) {
          const n = c[(i + 1) % 4];
          emitLine(layerName, c[i].x, c[i].y, n.x, n.y, e.color);
        }
        break;
      }
      case 'polygon': {
        const v = getPolygonVertices(e);
        for (let i = 0; i < v.length; i++) {
          const n = v[(i + 1) % v.length];
          emitLine(layerName, v[i].x, v[i].y, n.x, n.y, e.color);
        }
        break;
      }
      case 'polyline': {
        const total = e.closed ? e.points.length : e.points.length - 1;
        for (let i = 0; i < total; i++) {
          const a = e.points[i];
          const b = e.points[(i + 1) % e.points.length];
          emitLine(layerName, a.x, a.y, b.x, b.y, e.color);
        }
        break;
      }
      case 'circle':
        push(0, 'CIRCLE');
        push(8, layerName);
        if (e.color) push(62, hexToAci(e.color));
        push(10, formatNumber(e.cx, 4));
        push(20, formatNumber(e.cy, 4));
        push(30, 0);
        push(40, formatNumber(e.r, 4));
        break;
      case 'arc':
        push(0, 'ARC');
        push(8, layerName);
        if (e.color) push(62, hexToAci(e.color));
        push(10, formatNumber(e.cx, 4));
        push(20, formatNumber(e.cy, 4));
        push(30, 0);
        push(40, formatNumber(e.r, 4));
        push(50, formatNumber(radToDeg(e.startAngle), 3));
        push(51, formatNumber(radToDeg(e.endAngle), 3));
        break;
      case 'point':
        push(0, 'POINT');
        push(8, layerName);
        push(10, formatNumber(e.x, 4));
        push(20, formatNumber(e.y, 4));
        push(30, 0);
        break;
      case 'text':
        push(0, 'TEXT');
        push(8, layerName);
        if (e.color) push(62, hexToAci(e.color));
        push(10, formatNumber(e.x, 4));
        push(20, formatNumber(e.y, 4));
        push(30, 0);
        push(40, formatNumber(e.height, 4));
        push(50, formatNumber(radToDeg(e.rotation), 3));
        push(1, e.text);
        break;
      case 'dimension': {
        const g = getDimensionGeometry(e);
        emitLine(layerName, e.x1, e.y1, g.d1.x, g.d1.y, e.color);
        emitLine(layerName, e.x2, e.y2, g.d2.x, g.d2.y, e.color);
        emitLine(layerName, g.d1.x, g.d1.y, g.d2.x, g.d2.y, e.color);
        push(0, 'TEXT');
        push(8, layerName);
        push(10, formatNumber(g.mid.x, 4));
        push(20, formatNumber(g.mid.y, 4));
        push(30, 0);
        push(40, formatNumber(e.textHeight, 4));
        push(1, e.textOverride ?? `${formatNumber(g.value, 2)} ${doc.unit}`);
        break;
      }
      case 'radial_dim': {
        const ex = e.cx + e.r * Math.cos(e.angle);
        const ey = e.cy + e.r * Math.sin(e.angle);
        emitLine(layerName, e.cx, e.cy, ex, ey, e.color);
        push(0, 'TEXT');
        push(8, layerName);
        push(10, formatNumber((e.cx + ex) / 2, 4));
        push(20, formatNumber((e.cy + ey) / 2, 4));
        push(30, 0);
        push(40, formatNumber(e.textHeight, 4));
        push(1, e.isDiameter ? `%%c${formatNumber(e.r * 2, 2)}` : `R${formatNumber(e.r, 2)}`);
        break;
      }
      case 'ellipse': {
        // Approximate as 36-segment polyline for R12 compatibility
        const segs = 36;
        for (let i = 0; i < segs; i++) {
          const a1 = (i / segs) * Math.PI * 2;
          const a2 = ((i + 1) / segs) * Math.PI * 2;
          const cos = Math.cos(e.rotation);
          const sin = Math.sin(e.rotation);
          const p1x = e.cx + e.rx * Math.cos(a1) * cos - e.ry * Math.sin(a1) * sin;
          const p1y = e.cy + e.rx * Math.cos(a1) * sin + e.ry * Math.sin(a1) * cos;
          const p2x = e.cx + e.rx * Math.cos(a2) * cos - e.ry * Math.sin(a2) * sin;
          const p2y = e.cy + e.rx * Math.cos(a2) * sin + e.ry * Math.sin(a2) * cos;
          emitLine(layerName, p1x, p1y, p2x, p2y, e.color);
        }
        break;
      }
      case 'hatch': {
        const c = getRectCorners({ ...e, type: 'rect' });
        for (let i = 0; i < 4; i++) {
          const n = c[(i + 1) % 4];
          emitLine(layerName, c[i].x, c[i].y, n.x, n.y, e.color);
        }
        break;
      }
      case 'xline': {
        const len = 1000;
        const d = Math.hypot(e.dx, e.dy) || 1;
        emitLine(layerName, e.x - (e.dx / d) * len, e.y - (e.dy / d) * len, e.x + (e.dx / d) * len, e.y + (e.dy / d) * len, e.color);
        break;
      }
      case 'ray': {
        const len = 1000;
        const d = Math.hypot(e.dx, e.dy) || 1;
        emitLine(layerName, e.x, e.y, e.x + (e.dx / d) * len, e.y + (e.dy / d) * len, e.color);
        break;
      }
      case 'spline': {
        for (let i = 0; i < e.points.length - 1; i++) {
          emitLine(layerName, e.points[i].x, e.points[i].y, e.points[i + 1].x, e.points[i + 1].y, e.color);
        }
        break;
      }
      case 'leader': {
        emitLine(layerName, e.x1, e.y1, e.x2, e.y2, e.color);
        push(0, 'TEXT');
        push(8, layerName);
        push(10, formatNumber(e.x2, 4));
        push(20, formatNumber(e.y2, 4));
        push(30, 0);
        push(40, formatNumber(e.textHeight, 4));
        push(1, e.text);
        break;
      }
      case 'angular_dim': {
        let a1 = Math.atan2(e.p1y - e.cy, e.p1x - e.cx);
        let a2 = Math.atan2(e.p2y - e.cy, e.p2x - e.cx);
        let sweep = a2 - a1;
        while (sweep < 0) sweep += Math.PI * 2;
        if (sweep > Math.PI) {
          const tmp = a1;
          a1 = a2;
          a2 = tmp;
          sweep = Math.PI * 2 - sweep;
        }
        push(0, 'ARC');
        push(8, layerName);
        push(10, formatNumber(e.cx, 4));
        push(20, formatNumber(e.cy, 4));
        push(30, 0);
        push(40, formatNumber(e.radius, 4));
        push(50, formatNumber(radToDeg(a1), 2));
        push(51, formatNumber(radToDeg(a2), 2));
        push(0, 'TEXT');
        push(8, layerName);
        push(10, formatNumber(e.cx + e.radius * Math.cos(a1 + sweep / 2), 4));
        push(20, formatNumber(e.cy + e.radius * Math.sin(a1 + sweep / 2), 4));
        push(30, 0);
        push(40, formatNumber(e.textHeight, 4));
        push(1, `${formatNumber(radToDeg(sweep), 1)}°`);
        break;
      }
    }
  }

  push(0, 'ENDSEC');
  push(0, 'EOF');
  return lines.join('\n');
}

/**
 * Basic ASCII DXF importer supporting LINE, CIRCLE, ARC, LWPOLYLINE, POINT, TEXT, and LAYER records.
 */
export function importFromDXF(raw: string, fileName = 'Imported DXF'): CadDocument {
  const rawLines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const pairs: Array<{ code: number; value: string }> = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = Number(rawLines[i].trim());
    const value = rawLines[i + 1].trim();
    if (!Number.isNaN(code)) pairs.push({ code, value });
  }

  const layers: CadLayer[] = [];
  const layerByName = new Map<string, CadLayer>();
  const ensureLayer = (name: string, colorIndex = 7): CadLayer => {
    const clean = name || '0';
    const existing = layerByName.get(clean);
    if (existing) return existing;
    const layer: CadLayer = {
      id: createId('ly'),
      name: clean,
      color: aciToHex(Math.abs(colorIndex)),
      lineType: 'continuous',
      lineWeight: 0.25,
      visible: colorIndex >= 0,
      locked: false,
      printable: true,
    };
    layers.push(layer);
    layerByName.set(clean, layer);
    return layer;
  };
  ensureLayer('0', 7);

  const entities: CadEntity[] = [];
  let section = '';
  let i = 0;

  while (i < pairs.length) {
    const { code, value } = pairs[i];
    if (code === 0 && value === 'SECTION') {
      if (i + 1 < pairs.length && pairs[i + 1].code === 2) {
        section = pairs[i + 1].value;
        i += 2;
        continue;
      }
    }
    if (code === 0 && value === 'ENDSEC') {
      section = '';
      i++;
      continue;
    }

    if (section === 'ENTITIES' && code === 0) {
      const entityType = value;
      const fields: Array<{ code: number; value: string }> = [];
      i++;
      while (i < pairs.length && pairs[i].code !== 0) {
        fields.push(pairs[i]);
        i++;
      }
      const getNum = (c: number, fallback = 0) => {
        const f = fields.find((x) => x.code === c);
        const n = f ? Number(f.value) : NaN;
        return Number.isFinite(n) ? n : fallback;
      };
      const getStr = (c: number, fallback = '') => fields.find((x) => x.code === c)?.value ?? fallback;
      const layer = ensureLayer(getStr(8, '0'), 7);
      const colorCode = fields.find((x) => x.code === 62);
      const color = colorCode ? aciToHex(Number(colorCode.value)) : undefined;

      if (entityType === 'LINE') {
        entities.push({
          id: createId('ln'),
          layerId: layer.id,
          color,
          type: 'line',
          x1: getNum(10),
          y1: getNum(20),
          x2: getNum(11),
          y2: getNum(21),
        });
      } else if (entityType === 'CIRCLE') {
        const r = getNum(40, 1);
        if (r > 0) {
          entities.push({
            id: createId('ci'),
            layerId: layer.id,
            color,
            type: 'circle',
            cx: getNum(10),
            cy: getNum(20),
            r,
          });
        }
      } else if (entityType === 'ARC') {
        const r = getNum(40, 1);
        if (r > 0) {
          entities.push({
            id: createId('ar'),
            layerId: layer.id,
            color,
            type: 'arc',
            cx: getNum(10),
            cy: getNum(20),
            r,
            startAngle: degToRad(getNum(50, 0)),
            endAngle: degToRad(getNum(51, 90)),
          });
        }
      } else if (entityType === 'LWPOLYLINE') {
        const pts: Array<{ x: number; y: number }> = [];
        for (let f = 0; f < fields.length; f++) {
          if (fields[f].code === 10) {
            const x = Number(fields[f].value);
            const yField = fields.slice(f + 1).find((k) => k.code === 20);
            const y = yField ? Number(yField.value) : 0;
            if (Number.isFinite(x) && Number.isFinite(y)) pts.push({ x, y });
          }
        }
        if (pts.length >= 2) {
          entities.push({
            id: createId('pl'),
            layerId: layer.id,
            color,
            type: 'polyline',
            points: pts,
            closed: (getNum(70, 0) & 1) === 1,
          });
        }
      } else if (entityType === 'POINT') {
        entities.push({
          id: createId('pt'),
          layerId: layer.id,
          color,
          type: 'point',
          x: getNum(10),
          y: getNum(20),
        });
      } else if (entityType === 'TEXT' || entityType === 'MTEXT') {
        const text = getStr(1, '');
        if (text) {
          entities.push({
            id: createId('tx'),
            layerId: layer.id,
            color,
            type: 'text',
            x: getNum(10),
            y: getNum(20),
            text,
            height: Math.max(0.5, getNum(40, 10)),
            rotation: degToRad(getNum(50, 0)),
          });
        }
      }
      continue;
    }

    if (section === 'TABLES' && code === 0 && value === 'LAYER') {
      const fields: Array<{ code: number; value: string }> = [];
      i++;
      while (i < pairs.length && pairs[i].code !== 0) {
        fields.push(pairs[i]);
        i++;
      }
      const name = fields.find((x) => x.code === 2)?.value;
      const colorIndex = Number(fields.find((x) => x.code === 62)?.value ?? 7);
      if (name) ensureLayer(name, Number.isFinite(colorIndex) ? colorIndex : 7);
      continue;
    }

    i++;
  }

  return {
    id: createId('doc'),
    name: fileName.replace(/\.dxf$/i, ''),
    unit: 'mm',
    gridSpacing: 0.01,
    snapSpacing: 0.01,
    layers,
    activeLayerId: layers[0].id,
    entities,
    updatedAt: Date.now(),
  };
}

/**
 * Exports clean scaled SVG vector artwork matching layer colors, line weights, and dash patterns.
 */
export function exportToSVG(doc: CadDocument, paperLight = false): string {
  const bbox = getCombinedBBox(doc.entities) ?? { minX: -100, minY: -100, maxX: 100, maxY: 100 };
  const pad = Math.max(bbox.maxX - bbox.minX, bbox.maxY - bbox.minY, 40) * 0.08;
  const minX = bbox.minX - pad;
  const maxX = bbox.maxX + pad;
  const minY = bbox.minY - pad;
  const maxY = bbox.maxY + pad;
  const w = maxX - minX;
  const h = maxY - minY;
  const bg = paperLight ? '#FFFFFF' : '#1E2228';
  const layerMap = new Map(doc.layers.map((l) => [l.id, l]));

  const dashAttr = (lt: string) => {
    const u = Math.max(w, h) * 0.008;
    if (lt === 'dashed') return ` stroke-dasharray="${u * 2} ${u * 1.2}"`;
    if (lt === 'hidden') return ` stroke-dasharray="${u} ${u * 0.8}"`;
    if (lt === 'center') return ` stroke-dasharray="${u * 3} ${u * 0.8} ${u * 0.6} ${u * 0.8}"`;
    if (lt === 'dotted') return ` stroke-dasharray="${u * 0.4} ${u * 0.8}"`;
    return '';
  };

  const escapeXml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const body: string[] = [];
  for (const e of doc.entities) {
    const layer = layerMap.get(e.layerId);
    if (layer && !layer.visible) continue;
    let color = e.color ?? layer?.color ?? (paperLight ? '#111827' : '#FFFFFF');
    if (paperLight && color.toUpperCase() === '#FFFFFF') color = '#111827';
    if (!paperLight && color.toUpperCase() === '#111827') color = '#E6EAF0';
    const lt = e.lineType ?? layer?.lineType ?? 'continuous';
    const sw = Math.max(w, h) * 0.0016 * ((e.lineWeight ?? layer?.lineWeight ?? 0.25) / 0.25);
    const baseStyle = `fill="none" stroke="${color}" stroke-width="${formatNumber(sw, 3)}" stroke-linecap="round"${dashAttr(lt)}`;
    // Flip Y for SVG
    const sy = (y: number) => maxY - (y - minY);

    switch (e.type) {
      case 'line':
        body.push(`<line x1="${formatNumber(e.x1)}" y1="${formatNumber(sy(e.y1))}" x2="${formatNumber(e.x2)}" y2="${formatNumber(sy(e.y2))}" ${baseStyle}/>`);
        break;
      case 'rect':
        body.push(
          `<rect x="${formatNumber(Math.min(e.x, e.x + e.width))}" y="${formatNumber(sy(Math.max(e.y, e.y + e.height)))}" width="${formatNumber(Math.abs(e.width))}" height="${formatNumber(Math.abs(e.height))}" ${baseStyle}/>`
        );
        break;
      case 'circle':
        body.push(`<circle cx="${formatNumber(e.cx)}" cy="${formatNumber(sy(e.cy))}" r="${formatNumber(e.r)}" ${baseStyle}/>`);
        break;
      case 'polyline': {
        const pts = e.points.map((p) => `${formatNumber(p.x)},${formatNumber(sy(p.y))}`).join(' ');
        body.push(e.closed ? `<polygon points="${pts}" ${baseStyle}/>` : `<polyline points="${pts}" ${baseStyle}/>`);
        break;
      }
      case 'polygon': {
        const pts = getPolygonVertices(e).map((p) => `${formatNumber(p.x)},${formatNumber(sy(p.y))}`).join(' ');
        body.push(`<polygon points="${pts}" ${baseStyle}/>`);
        break;
      }
      case 'arc': {
        const x1 = e.cx + e.r * Math.cos(e.startAngle);
        const y1 = sy(e.cy + e.r * Math.sin(e.startAngle));
        const x2 = e.cx + e.r * Math.cos(e.endAngle);
        const y2 = sy(e.cy + e.r * Math.sin(e.endAngle));
        let sweep = e.endAngle - e.startAngle;
        while (sweep < 0) sweep += Math.PI * 2;
        const largeArc = sweep > Math.PI ? 1 : 0;
        body.push(`<path d="M ${formatNumber(x1)} ${formatNumber(y1)} A ${formatNumber(e.r)} ${formatNumber(e.r)} 0 ${largeArc} 0 ${formatNumber(x2)} ${formatNumber(y2)}" ${baseStyle}/>`);
        break;
      }
      case 'text': {
        const tx = formatNumber(e.x);
        const ty = formatNumber(sy(e.y));
        const rotDeg = formatNumber(-radToDeg(e.rotation), 2);
        const transformAttr = Math.abs(e.rotation) > 1e-4 ? ` transform="rotate(${rotDeg} ${tx} ${ty})"` : '';
        body.push(
          `<text x="${tx}" y="${ty}"${transformAttr} fill="${color}" font-family="IBM Plex Mono, monospace" font-size="${formatNumber(e.height)}" text-anchor="${e.align === 'center' ? 'middle' : e.align === 'right' ? 'end' : 'start'}">${escapeXml(e.text)}</text>`
        );
        break;
      }
      case 'dimension': {
        const g = getDimensionGeometry(e);
        const dimLabel = e.textOverride ?? `${formatNumber(g.value, 2)} ${doc.unit}`;
        const d1x = g.d1.x;
        const d1y = sy(g.d1.y);
        const d2x = g.d2.x;
        const d2y = sy(g.d2.y);
        const midX = g.mid.x;
        const midY = sy(g.mid.y);
        const dx = d2x - d1x;
        const dy = d2y - d1y;
        const span = Math.hypot(dx, dy) || 1;
        const ang = Math.atan2(dy, dx);
        const ux = dx / span;
        const uy = dy / span;
        const aLen = Math.min(e.textHeight * 0.75, span * 0.28);
        const gap = Math.min(span * 0.35, Math.max(e.textHeight * 0.6, dimLabel.length * e.textHeight * 0.34 + e.textHeight * 0.35));

        const drawSvgExt = (ox: number, oy: number, dxp: number, dyp: number) => {
          const ex = dxp - ox;
          const ey = dyp - oy;
          const el = Math.hypot(ex, ey);
          if (el < 1e-3) return;
          const eux = ex / el;
          const euy = ey / el;
          const stubLen = el / 6;
          const overLen = stubLen * 0.28;
          const backLen = stubLen - overLen;
          body.push(
            `<line x1="${formatNumber(dxp - eux * backLen)}" y1="${formatNumber(dyp - euy * backLen)}" x2="${formatNumber(dxp + eux * overLen)}" y2="${formatNumber(dyp + euy * overLen)}" ${baseStyle}/>`
          );
        };
        drawSvgExt(e.x1, sy(e.y1), d1x, d1y);
        drawSvgExt(e.x2, sy(e.y2), d2x, d2y);
        if (span > gap * 2 + 2) {
          body.push(`<line x1="${formatNumber(d1x)}" y1="${formatNumber(d1y)}" x2="${formatNumber(midX - ux * gap)}" y2="${formatNumber(midY - uy * gap)}" ${baseStyle}/>`);
          body.push(`<line x1="${formatNumber(midX + ux * gap)}" y1="${formatNumber(midY + uy * gap)}" x2="${formatNumber(d2x)}" y2="${formatNumber(d2y)}" ${baseStyle}/>`);
        } else {
          body.push(`<line x1="${formatNumber(d1x)}" y1="${formatNumber(d1y)}" x2="${formatNumber(d2x)}" y2="${formatNumber(d2y)}" ${baseStyle}/>`);
        }
        const arrowPoly = (tx: number, ty: number, dir: number) => {
          const p1x = tx - aLen * Math.cos(dir - 0.3);
          const p1y = ty - aLen * Math.sin(dir - 0.3);
          const p2x = tx - aLen * Math.cos(dir + 0.3);
          const p2y = ty - aLen * Math.sin(dir + 0.3);
          return `<polygon points="${formatNumber(tx)},${formatNumber(ty)} ${formatNumber(p1x)},${formatNumber(p1y)} ${formatNumber(p2x)},${formatNumber(p2y)}" fill="${color}"/>`;
        };
        body.push(arrowPoly(d1x, d1y, ang + Math.PI));
        body.push(arrowPoly(d2x, d2y, ang));
        body.push(
          `<text x="${formatNumber(midX)}" y="${formatNumber(midY)}" fill="${color}" font-family="IBM Plex Mono, monospace" font-size="${formatNumber(e.textHeight)}" text-anchor="middle" dominant-baseline="middle">${escapeXml(dimLabel)}</text>`
        );
        break;
      }
      case 'radial_dim': {
        const ex = e.cx + e.r * Math.cos(e.angle);
        const ey = e.cy + e.r * Math.sin(e.angle);
        body.push(`<line x1="${formatNumber(e.cx)}" y1="${formatNumber(sy(e.cy))}" x2="${formatNumber(ex)}" y2="${formatNumber(sy(ey))}" ${baseStyle}/>`);
        body.push(
          `<text x="${formatNumber((e.cx + ex) / 2)}" y="${formatNumber(sy((e.cy + ey) / 2))}" fill="${color}" font-family="IBM Plex Mono, monospace" font-size="${formatNumber(e.textHeight)}" text-anchor="middle">${escapeXml(e.isDiameter ? `Ø${formatNumber(e.r * 2, 2)}` : `R${formatNumber(e.r, 2)}`)}</text>`
        );
        break;
      }
      case 'xline': {
        const len = Math.max(w, h) * 2;
        const d = Math.hypot(e.dx, e.dy) || 1;
        body.push(
          `<line x1="${formatNumber(e.x - (e.dx / d) * len)}" y1="${formatNumber(sy(e.y - (e.dy / d) * len))}" x2="${formatNumber(e.x + (e.dx / d) * len)}" y2="${formatNumber(sy(e.y + (e.dy / d) * len))}" ${baseStyle}/>`
        );
        break;
      }
      case 'ray': {
        const len = Math.max(w, h) * 2;
        const d = Math.hypot(e.dx, e.dy) || 1;
        body.push(
          `<line x1="${formatNumber(e.x)}" y1="${formatNumber(sy(e.y))}" x2="${formatNumber(e.x + (e.dx / d) * len)}" y2="${formatNumber(sy(e.y + (e.dy / d) * len))}" ${baseStyle}/>`
        );
        break;
      }
      case 'spline': {
        const pts = e.points.map((p) => `${formatNumber(p.x)},${formatNumber(sy(p.y))}`).join(' ');
        body.push(`<polyline points="${pts}" ${baseStyle}/>`);
        break;
      }
      case 'leader': {
        body.push(`<line x1="${formatNumber(e.x1)}" y1="${formatNumber(sy(e.y1))}" x2="${formatNumber(e.x2)}" y2="${formatNumber(sy(e.y2))}" ${baseStyle}/>`);
        body.push(
          `<text x="${formatNumber(e.x2)}" y="${formatNumber(sy(e.y2))}" fill="${color}" font-family="IBM Plex Mono, monospace" font-size="${formatNumber(e.textHeight)}">${escapeXml(e.text)}</text>`
        );
        break;
      }
      case 'angular_dim': {
        let a1 = Math.atan2(e.p1y - e.cy, e.p1x - e.cx);
        let a2 = Math.atan2(e.p2y - e.cy, e.p2x - e.cx);
        let sweep = a2 - a1;
        while (sweep < 0) sweep += Math.PI * 2;
        if (sweep > Math.PI) {
          const tmp = a1;
          a1 = a2;
          a2 = tmp;
          sweep = Math.PI * 2 - sweep;
        }
        const mx = e.cx + e.radius * Math.cos(a1 + sweep / 2);
        const my = e.cy + e.radius * Math.sin(a1 + sweep / 2);
        body.push(
          `<text x="${formatNumber(mx)}" y="${formatNumber(sy(my))}" fill="${color}" font-family="IBM Plex Mono, monospace" font-size="${formatNumber(e.textHeight)}" text-anchor="middle">${escapeXml(`${formatNumber(radToDeg(sweep), 1)}°`)}</text>`
        );
        break;
      }
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${formatNumber(minX)} ${formatNumber(minY)} ${formatNumber(w)} ${formatNumber(h)}" width="1200" height="${Math.round((h / w) * 1200)}">
  <rect x="${formatNumber(minX)}" y="${formatNumber(minY)}" width="${formatNumber(w)}" height="${formatNumber(h)}" fill="${bg}"/>
  ${body.join('\n  ')}
</svg>`;
}

export function triggerDownload(content: string | Blob, filename: string, mime = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke errors
    }
  }, 15000);
}
