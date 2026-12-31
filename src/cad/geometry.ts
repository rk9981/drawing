import type {
  ArcEntity,
  BoundingBox,
  CadEntity,
  CircleEntity,
  DraftingSettings,
  DrawingUnit,
  GripHandle,
  HatchDashStyle,
  HatchPattern,
  LineEntity,
  Point2D,
  PolarGuide,
  PolygonEntity,
  PolylineEntity,
  RectEntity,
  SnapResult,
  ViewportState,
} from './types';

export const EPS = 1e-6;

/** Divisor from base mm readout into the selected display unit (mm=1, cm=10, m=1000, in=25.4, ft=304.8). */
export function getUnitDivisorFromMm(unit: DrawingUnit | string | undefined): number {
  switch (unit) {
    case 'm':
      return 1000;
    case 'cm':
      return 10;
    case 'in':
      return 25.4;
    case 'ft':
      return 304.8;
    case 'mm':
    default:
      return 1;
  }
}

export function getUnitDimDefaults(
  unit: DrawingUnit
): { precision: 0 | 1 | 2 | 3 | 4; showUnit: boolean; suppressTrailingZeros: boolean } {
  switch (unit) {
    case 'm':
      return { precision: 2, showUnit: true, suppressTrailingZeros: false };
    case 'cm':
      return { precision: 1, showUnit: true, suppressTrailingZeros: true };
    case 'in':
    case 'ft':
      return { precision: 2, showUnit: true, suppressTrailingZeros: false };
    case 'mm':
    default:
      return { precision: 0, showUnit: false, suppressTrailingZeros: true };
  }
}

export function resolveUnitDimFormat(
  unit: DrawingUnit | string | undefined,
  ds?: { precision?: number; showUnit?: boolean; suppressTrailingZeros?: boolean }
): { precision: 0 | 1 | 2 | 3 | 4; showUnit: boolean; suppressTrailingZeros: boolean } {
  if (unit === 'm') {
    const rawPrec = ds?.precision;
    const precision: 0 | 1 | 2 | 3 | 4 =
      rawPrec !== undefined && rawPrec >= 2 ? (Math.min(4, Math.max(2, rawPrec)) as 2 | 3 | 4) : 2;
    return {
      precision,
      showUnit: true,
      suppressTrailingZeros: false,
    };
  }
  if (unit === 'cm') {
    const rawPrec = ds?.precision;
    const precision: 0 | 1 | 2 | 3 | 4 =
      rawPrec !== undefined && rawPrec >= 1 ? (Math.min(4, Math.max(1, rawPrec)) as 1 | 2 | 3 | 4) : 1;
    return {
      precision,
      showUnit: ds?.showUnit ?? true,
      suppressTrailingZeros: ds?.suppressTrailingZeros ?? true,
    };
  }
  if (unit === 'in' || unit === 'ft') {
    const rawPrec = ds?.precision;
    const precision: 0 | 1 | 2 | 3 | 4 =
      rawPrec !== undefined && rawPrec >= 2 ? (Math.min(4, Math.max(2, rawPrec)) as 2 | 3 | 4) : 2;
    return {
      precision,
      showUnit: ds?.showUnit ?? true,
      suppressTrailingZeros: false,
    };
  }
  const mmPrec =
    ds?.precision !== undefined ? (Math.min(4, Math.max(0, ds.precision)) as 0 | 1 | 2 | 3 | 4) : 0;
  return {
    precision: mmPrec,
    showUnit: ds?.showUnit ?? false,
    suppressTrailingZeros: ds?.suppressTrailingZeros ?? true,
  };
}

export function createId(prefix = 'e'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
}

export function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function distSq(a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx * dx + dy * dy;
}

export function angleRad(a: Point2D, b: Point2D): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

export function normalizeAngle(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a;
}

export function isAngleBetweenCCW(angle: number, start: number, end: number): boolean {
  const a = normalizeAngle(angle);
  const s = normalizeAngle(start);
  const e = normalizeAngle(end);
  if (Math.abs(e - s) < EPS) return true;
  if (s < e) return a >= s - EPS && a <= e + EPS;
  return a >= s - EPS || a <= e + EPS;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * World-to-screen and screen-to-world transforms.
 * Note: CAD world Y points UP (+Y is north), screen Y points DOWN.
 */
export function worldToScreen(pt: Point2D, vp: ViewportState): Point2D {
  return {
    x: pt.x * vp.zoom + vp.offsetX,
    y: -pt.y * vp.zoom + vp.offsetY,
  };
}

export function screenToWorld(pt: Point2D, vp: ViewportState): Point2D {
  return {
    x: (pt.x - vp.offsetX) / vp.zoom,
    y: -(pt.y - vp.offsetY) / vp.zoom,
  };
}

export function getPolygonVertices(entity: PolygonEntity): Point2D[] {
  const pts: Point2D[] = [];
  const step = (Math.PI * 2) / Math.max(3, entity.sides);
  for (let i = 0; i < entity.sides; i++) {
    const a = entity.rotation + i * step;
    pts.push({
      x: entity.cx + entity.r * Math.cos(a),
      y: entity.cy + entity.r * Math.sin(a),
    });
  }
  return pts;
}

export function getRectCorners(r: RectEntity): [Point2D, Point2D, Point2D, Point2D] {
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.width, y: r.y },
    { x: r.x + r.width, y: r.y + r.height },
    { x: r.x, y: r.y + r.height },
  ];
}

export interface Segment2D {
  a: Point2D;
  b: Point2D;
}

export function getEntitySegments(entity: CadEntity): Segment2D[] {
  switch (entity.type) {
    case 'line':
      return [{ a: { x: entity.x1, y: entity.y1 }, b: { x: entity.x2, y: entity.y2 } }];
    case 'rect': {
      const c = getRectCorners(entity);
      return [
        { a: c[0], b: c[1] },
        { a: c[1], b: c[2] },
        { a: c[2], b: c[3] },
        { a: c[3], b: c[0] },
      ];
    }
    case 'polyline': {
      const segs: Segment2D[] = [];
      for (let i = 0; i < entity.points.length - 1; i++) {
        segs.push({ a: entity.points[i], b: entity.points[i + 1] });
      }
      if (entity.closed && entity.points.length > 2) {
        segs.push({ a: entity.points[entity.points.length - 1], b: entity.points[0] });
      }
      return segs;
    }
    case 'polygon': {
      const verts = getPolygonVertices(entity);
      const segs: Segment2D[] = [];
      for (let i = 0; i < verts.length; i++) {
        segs.push({ a: verts[i], b: verts[(i + 1) % verts.length] });
      }
      return segs;
    }
    case 'spline': {
      const segs: Segment2D[] = [];
      for (let i = 0; i < entity.points.length - 1; i++) {
        segs.push({ a: entity.points[i], b: entity.points[i + 1] });
      }
      return segs;
    }
    case 'leader':
      return [{ a: { x: entity.x1, y: entity.y1 }, b: { x: entity.x2, y: entity.y2 } }];
    default:
      return [];
  }
}

export function closestPointOnSegment(p: Point2D, a: Point2D, b: Point2D): { point: Point2D; t: number; d: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < EPS) {
    return { point: { x: a.x, y: a.y }, t: 0, d: dist(p, a) };
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const proj = { x: a.x + t * dx, y: a.y + t * dy };
  return { point: proj, t, d: dist(p, proj) };
}

export function lineLineIntersection(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D,
  segmentOnly = true
): Point2D | null {
  const dx1 = a2.x - a1.x;
  const dy1 = a2.y - a1.y;
  const dx2 = b2.x - b1.x;
  const dy2 = b2.y - b1.y;
  const denom = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((b1.x - a1.x) * dy2 - (b1.y - a1.y) * dx2) / denom;
  const u = ((b1.x - a1.x) * dy1 - (b1.y - a1.y) * dx1) / denom;
  if (segmentOnly && (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS)) return null;
  return { x: a1.x + t * dx1, y: a1.y + t * dy1 };
}

export function lineCircleIntersections(
  a: Point2D,
  b: Point2D,
  cx: number,
  cy: number,
  r: number,
  segmentOnly = true
): Point2D[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const fx = a.x - cx;
  const fy = a.y - cy;
  const A = dx * dx + dy * dy;
  if (A < 1e-9) return [];
  const B = 2 * (fx * dx + fy * dy);
  const C = fx * fx + fy * fy - r * r;
  let disc = B * B - 4 * A * C;
  if (disc < -1e-6) return [];
  disc = Math.max(0, disc);
  const sqrtD = Math.sqrt(disc);
  const ts = sqrtD < 1e-6 ? [-B / (2 * A)] : [(-B - sqrtD) / (2 * A), (-B + sqrtD) / (2 * A)];
  const out: Point2D[] = [];
  for (const t of ts) {
    if (!segmentOnly || (t >= -EPS && t <= 1 + EPS)) {
      out.push({ x: a.x + t * dx, y: a.y + t * dy });
    }
  }
  return out;
}

export function circleCircleIntersections(
  c1: Point2D,
  r1: number,
  c2: Point2D,
  r2: number
): Point2D[] {
  const d = dist(c1, c2);
  if (d < EPS || d > r1 + r2 + EPS || d < Math.abs(r1 - r2) - EPS) return [];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const hSq = Math.max(0, r1 * r1 - a * a);
  const h = Math.sqrt(hSq);
  const xm = c1.x + (a * (c2.x - c1.x)) / d;
  const ym = c1.y + (a * (c2.y - c1.y)) / d;
  const rx = -(c2.y - c1.y) * (h / d);
  const ry = (c2.x - c1.x) * (h / d);
  if (h < EPS) return [{ x: xm, y: ym }];
  return [
    { x: xm + rx, y: ym + ry },
    { x: xm - rx, y: ym - ry },
  ];
}

export function entityIntersections(e1: CadEntity, e2: CadEntity): Point2D[] {
  const out: Point2D[] = [];
  const segs1 = getEntitySegments(e1);
  const segs2 = getEntitySegments(e2);

  if (segs1.length && segs2.length) {
    for (const s1 of segs1) {
      for (const s2 of segs2) {
        const pt = lineLineIntersection(s1.a, s1.b, s2.a, s2.b, true);
        if (pt) out.push(pt);
      }
    }
  }

  const getCircular = (e: CadEntity) => {
    if (e.type === 'circle') return { cx: e.cx, cy: e.cy, r: e.r, arc: null as ArcEntity | null };
    if (e.type === 'arc') return { cx: e.cx, cy: e.cy, r: e.r, arc: e };
    return null;
  };
  const c1 = getCircular(e1);
  const c2 = getCircular(e2);

  if (segs1.length && c2) {
    for (const s of segs1) {
      const pts = lineCircleIntersections(s.a, s.b, c2.cx, c2.cy, c2.r, true);
      for (const p of pts) {
        if (!c2.arc || isAngleBetweenCCW(Math.atan2(p.y - c2.cy, p.x - c2.cx), c2.arc.startAngle, c2.arc.endAngle)) {
          out.push(p);
        }
      }
    }
  }
  if (segs2.length && c1) {
    for (const s of segs2) {
      const pts = lineCircleIntersections(s.a, s.b, c1.cx, c1.cy, c1.r, true);
      for (const p of pts) {
        if (!c1.arc || isAngleBetweenCCW(Math.atan2(p.y - c1.cy, p.x - c1.cx), c1.arc.startAngle, c1.arc.endAngle)) {
          out.push(p);
        }
      }
    }
  }
  if (c1 && c2) {
    const pts = circleCircleIntersections({ x: c1.cx, y: c1.cy }, c1.r, { x: c2.cx, y: c2.cy }, c2.r);
    for (const p of pts) {
      const ok1 = !c1.arc || isAngleBetweenCCW(Math.atan2(p.y - c1.cy, p.x - c1.cx), c1.arc.startAngle, c1.arc.endAngle);
      const ok2 = !c2.arc || isAngleBetweenCCW(Math.atan2(p.y - c2.cy, p.x - c2.cx), c2.arc.startAngle, c2.arc.endAngle);
      if (ok1 && ok2) out.push(p);
    }
  }
  return out;
}

export function getEntityBBox(entity: CadEntity): BoundingBox {
  switch (entity.type) {
    case 'line':
      return {
        minX: Math.min(entity.x1, entity.x2),
        minY: Math.min(entity.y1, entity.y2),
        maxX: Math.max(entity.x1, entity.x2),
        maxY: Math.max(entity.y1, entity.y2),
      };
    case 'rect':
    case 'hatch':
      return {
        minX: Math.min(entity.x, entity.x + entity.width),
        minY: Math.min(entity.y, entity.y + entity.height),
        maxX: Math.max(entity.x, entity.x + entity.width),
        maxY: Math.max(entity.y, entity.y + entity.height),
      };
    case 'polyline': {
      if (!entity.points.length) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of entity.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      return { minX, minY, maxX, maxY };
    }
    case 'circle':
    case 'radial_dim':
      return {
        minX: entity.cx - entity.r,
        minY: entity.cy - entity.r,
        maxX: entity.cx + entity.r,
        maxY: entity.cy + entity.r,
      };
    case 'ellipse':
      return {
        minX: entity.cx - Math.max(entity.rx, entity.ry),
        minY: entity.cy - Math.max(entity.rx, entity.ry),
        maxX: entity.cx + Math.max(entity.rx, entity.ry),
        maxY: entity.cy + Math.max(entity.rx, entity.ry),
      };
    case 'arc': {
      const pts: Point2D[] = [
        { x: entity.cx + entity.r * Math.cos(entity.startAngle), y: entity.cy + entity.r * Math.sin(entity.startAngle) },
        { x: entity.cx + entity.r * Math.cos(entity.endAngle), y: entity.cy + entity.r * Math.sin(entity.endAngle) },
      ];
      for (const qa of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
        if (isAngleBetweenCCW(qa, entity.startAngle, entity.endAngle)) {
          pts.push({ x: entity.cx + entity.r * Math.cos(qa), y: entity.cy + entity.r * Math.sin(qa) });
        }
      }
      return {
        minX: Math.min(...pts.map((p) => p.x)),
        minY: Math.min(...pts.map((p) => p.y)),
        maxX: Math.max(...pts.map((p) => p.x)),
        maxY: Math.max(...pts.map((p) => p.y)),
      };
    }
    case 'polygon': {
      const verts = getPolygonVertices(entity);
      return {
        minX: Math.min(...verts.map((p) => p.x)),
        minY: Math.min(...verts.map((p) => p.y)),
        maxX: Math.max(...verts.map((p) => p.x)),
        maxY: Math.max(...verts.map((p) => p.y)),
      };
    }
    case 'point':
      return { minX: entity.x, minY: entity.y, maxX: entity.x, maxY: entity.y };
    case 'text': {
      const approxW = Math.max(entity.height, entity.text.length * entity.height * 0.62);
      const localMinX =
        entity.align === 'center' ? -approxW / 2 : entity.align === 'right' ? -approxW : 0;
      const localMaxX = localMinX + approxW;
      const localMaxY = entity.height * 1.15;
      const cosR = Math.cos(entity.rotation);
      const sinR = Math.sin(entity.rotation);
      const corners = [
        { x: localMinX, y: 0 },
        { x: localMaxX, y: 0 },
        { x: localMaxX, y: localMaxY },
        { x: localMinX, y: localMaxY },
      ].map((c) => ({
        x: entity.x + c.x * cosR - c.y * sinR,
        y: entity.y + c.x * sinR + c.y * cosR,
      }));
      return {
        minX: Math.min(...corners.map((c) => c.x)),
        minY: Math.min(...corners.map((c) => c.y)),
        maxX: Math.max(...corners.map((c) => c.x)),
        maxY: Math.max(...corners.map((c) => c.y)),
      };
    }
    case 'dimension':
      return {
        minX: Math.min(entity.x1, entity.x2, entity.offsetX),
        minY: Math.min(entity.y1, entity.y2, entity.offsetY),
        maxX: Math.max(entity.x1, entity.x2, entity.offsetX),
        maxY: Math.max(entity.y1, entity.y2, entity.offsetY),
      };
    case 'xline': {
      const len = 50000;
      const d = Math.hypot(entity.dx, entity.dy) || 1;
      const ux = (entity.dx / d) * len;
      const uy = (entity.dy / d) * len;
      return {
        minX: Math.min(entity.x - ux, entity.x + ux),
        minY: Math.min(entity.y - uy, entity.y + uy),
        maxX: Math.max(entity.x - ux, entity.x + ux),
        maxY: Math.max(entity.y - uy, entity.y + uy),
      };
    }
    case 'ray': {
      const len = 50000;
      const d = Math.hypot(entity.dx, entity.dy) || 1;
      const ux = (entity.dx / d) * len;
      const uy = (entity.dy / d) * len;
      return {
        minX: Math.min(entity.x, entity.x + ux),
        minY: Math.min(entity.y, entity.y + uy),
        maxX: Math.max(entity.x, entity.x + ux),
        maxY: Math.max(entity.y, entity.y + uy),
      };
    }
    case 'spline': {
      if (!entity.points.length) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of entity.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      return { minX, minY, maxX, maxY };
    }
    case 'leader': {
      const textW = Math.max(entity.textHeight * 2, entity.text.length * entity.textHeight * 0.65);
      return {
        minX: Math.min(entity.x1, entity.x2),
        minY: Math.min(entity.y1, entity.y2),
        maxX: Math.max(entity.x1, entity.x2 + textW),
        maxY: Math.max(entity.y1, entity.y2 + entity.textHeight * 1.4),
      };
    }
    case 'angular_dim':
      return {
        minX: entity.cx - entity.radius,
        minY: entity.cy - entity.radius,
        maxX: entity.cx + entity.radius,
        maxY: entity.cy + entity.radius,
      };
  }
}

export function getCombinedBBox(entities: CadEntity[]): BoundingBox | null {
  if (!entities.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const e of entities) {
    const b = getEntityBBox(e);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return { minX, minY, maxX, maxY };
}

export function distanceToEntity(p: Point2D, entity: CadEntity): number {
  switch (entity.type) {
    case 'line':
      return closestPointOnSegment(p, { x: entity.x1, y: entity.y1 }, { x: entity.x2, y: entity.y2 }).d;
    case 'rect':
    case 'polyline':
    case 'polygon': {
      const segs = getEntitySegments(entity);
      let best = Infinity;
      for (const s of segs) {
        const d = closestPointOnSegment(p, s.a, s.b).d;
        if (d < best) best = d;
      }
      return best;
    }
    case 'circle': {
      const dCenter = Math.hypot(p.x - entity.cx, p.y - entity.cy);
      return Math.abs(dCenter - entity.r);
    }
    case 'arc': {
      const a = Math.atan2(p.y - entity.cy, p.x - entity.cx);
      if (isAngleBetweenCCW(a, entity.startAngle, entity.endAngle)) {
        return Math.abs(Math.hypot(p.x - entity.cx, p.y - entity.cy) - entity.r);
      }
      const p1 = { x: entity.cx + entity.r * Math.cos(entity.startAngle), y: entity.cy + entity.r * Math.sin(entity.startAngle) };
      const p2 = { x: entity.cx + entity.r * Math.cos(entity.endAngle), y: entity.cy + entity.r * Math.sin(entity.endAngle) };
      return Math.min(dist(p, p1), dist(p, p2));
    }
    case 'ellipse': {
      const cos = Math.cos(-entity.rotation);
      const sin = Math.sin(-entity.rotation);
      const dx = p.x - entity.cx;
      const dy = p.y - entity.cy;
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      const rx = Math.max(EPS, entity.rx);
      const ry = Math.max(EPS, entity.ry);
      const ang = Math.atan2(ly / ry, lx / rx);
      const ex = rx * Math.cos(ang);
      const ey = ry * Math.sin(ang);
      return Math.hypot(lx - ex, ly - ey);
    }
    case 'point':
      return Math.hypot(p.x - entity.x, p.y - entity.y);
    case 'text': {
      const approxW = Math.max(entity.height, entity.text.length * entity.height * 0.62);
      const localMinX =
        entity.align === 'center' ? -approxW / 2 : entity.align === 'right' ? -approxW : 0;
      const localMaxX = localMinX + approxW;
      const localMaxY = entity.height * 1.15;
      const dx = p.x - entity.x;
      const dy = p.y - entity.y;
      const cosR = Math.cos(-entity.rotation);
      const sinR = Math.sin(-entity.rotation);
      const lx = dx * cosR - dy * sinR;
      const ly = dx * sinR + dy * cosR;
      const cx = Math.max(localMinX, Math.min(lx, localMaxX));
      const cy = Math.max(0, Math.min(ly, localMaxY));
      return Math.hypot(lx - cx, ly - cy);
    }
    case 'hatch': {
      const b = getEntityBBox(entity);
      if (p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY) return 0;
      const cx = Math.max(b.minX, Math.min(p.x, b.maxX));
      const cy = Math.max(b.minY, Math.min(p.y, b.maxY));
      return Math.hypot(p.x - cx, p.y - cy);
    }
    case 'dimension': {
      const d = getDimensionGeometry(entity);
      return Math.min(
        closestPointOnSegment(p, d.d1, d.d2).d,
        closestPointOnSegment(p, { x: entity.x1, y: entity.y1 }, d.d1).d,
        closestPointOnSegment(p, { x: entity.x2, y: entity.y2 }, d.d2).d
      );
    }
    case 'radial_dim': {
      const end = { x: entity.cx + entity.r * Math.cos(entity.angle), y: entity.cy + entity.r * Math.sin(entity.angle) };
      const start = entity.isDiameter
        ? { x: entity.cx - entity.r * Math.cos(entity.angle), y: entity.cy - entity.r * Math.sin(entity.angle) }
        : { x: entity.cx, y: entity.cy };
      return closestPointOnSegment(p, start, end).d;
    }
    case 'xline': {
      const d = Math.hypot(entity.dx, entity.dy) || 1;
      const nx = -entity.dy / d;
      const ny = entity.dx / d;
      return Math.abs((p.x - entity.x) * nx + (p.y - entity.y) * ny);
    }
    case 'ray': {
      const d = Math.hypot(entity.dx, entity.dy) || 1;
      const ux = entity.dx / d;
      const uy = entity.dy / d;
      const t = Math.max(0, (p.x - entity.x) * ux + (p.y - entity.y) * uy);
      return Math.hypot(p.x - (entity.x + ux * t), p.y - (entity.y + uy * t));
    }
    case 'spline': {
      const segs = getEntitySegments(entity);
      let best = Infinity;
      for (const s of segs) {
        const d = closestPointOnSegment(p, s.a, s.b).d;
        if (d < best) best = d;
      }
      return best;
    }
    case 'leader':
      return closestPointOnSegment(p, { x: entity.x1, y: entity.y1 }, { x: entity.x2, y: entity.y2 }).d;
    case 'angular_dim': {
      const dCenter = Math.hypot(p.x - entity.cx, p.y - entity.cy);
      return Math.abs(dCenter - entity.radius);
    }
  }
}

export function getDimensionGeometry(dim: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  offsetX: number;
  offsetY: number;
  orientation: 'aligned' | 'horizontal' | 'vertical';
}) {
  const p1 = { x: dim.x1, y: dim.y1 };
  const p2 = { x: dim.x2, y: dim.y2 };
  if (dim.orientation === 'horizontal') {
    const d1 = { x: p1.x, y: dim.offsetY };
    const d2 = { x: p2.x, y: dim.offsetY };
    return { d1, d2, mid: { x: (d1.x + d2.x) / 2, y: dim.offsetY }, value: Math.abs(p2.x - p1.x), angle: 0 };
  }
  if (dim.orientation === 'vertical') {
    const d1 = { x: dim.offsetX, y: p1.y };
    const d2 = { x: dim.offsetX, y: p2.y };
    return { d1, d2, mid: { x: dim.offsetX, y: (d1.y + d2.y) / 2 }, value: Math.abs(p2.y - p1.y), angle: Math.PI / 2 };
  }
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < EPS) {
    return { d1: p1, d2: p2, mid: p1, value: 0, angle: 0 };
  }
  const nx = -dy / len;
  const ny = dx / len;
  const signedOffset = (dim.offsetX - p1.x) * nx + (dim.offsetY - p1.y) * ny;
  const d1 = { x: p1.x + nx * signedOffset, y: p1.y + ny * signedOffset };
  const d2 = { x: p2.x + nx * signedOffset, y: p2.y + ny * signedOffset };
  return {
    d1,
    d2,
    mid: { x: (d1.x + d2.x) / 2, y: (d1.y + d2.y) / 2 },
    value: len,
    angle: Math.atan2(dy, dx),
  };
}

export function hitTestEntity(p: Point2D, entities: CadEntity[], tolWorld: number): CadEntity | null {
  let best: CadEntity | null = null;
  let bestDist = tolWorld;
  for (let i = entities.length - 1; i >= 0; i--) {
    const e = entities[i];
    const b = getEntityBBox(e);
    if (p.x < b.minX - tolWorld || p.x > b.maxX + tolWorld || p.y < b.minY - tolWorld || p.y > b.maxY + tolWorld) {
      continue;
    }
    const d = distanceToEntity(p, e);
    if (d <= bestDist) {
      bestDist = d;
      best = e;
    }
  }
  return best;
}

export function isEntityInsideBox(entity: CadEntity, box: BoundingBox): boolean {
  const b = getEntityBBox(entity);
  return b.minX >= box.minX && b.maxX <= box.maxX && b.minY >= box.minY && b.maxY <= box.maxY;
}

export function doesEntityCrossBox(entity: CadEntity, box: BoundingBox): boolean {
  if (isEntityInsideBox(entity, box)) return true;
  const b = getEntityBBox(entity);
  if (b.maxX < box.minX || b.minX > box.maxX || b.maxY < box.minY || b.minY > box.maxY) return false;

  const boxSegs: Segment2D[] = [
    { a: { x: box.minX, y: box.minY }, b: { x: box.maxX, y: box.minY } },
    { a: { x: box.maxX, y: box.minY }, b: { x: box.maxX, y: box.maxY } },
    { a: { x: box.maxX, y: box.maxY }, b: { x: box.minX, y: box.maxY } },
    { a: { x: box.minX, y: box.maxY }, b: { x: box.minX, y: box.minY } },
  ];

  const segs = getEntitySegments(entity);
  if (segs.length) {
    for (const s of segs) {
      if (
        (s.a.x >= box.minX && s.a.x <= box.maxX && s.a.y >= box.minY && s.a.y <= box.maxY) ||
        (s.b.x >= box.minX && s.b.x <= box.maxX && s.b.y >= box.minY && s.b.y <= box.maxY)
      ) {
        return true;
      }
      for (const bs of boxSegs) {
        if (lineLineIntersection(s.a, s.b, bs.a, bs.b, true)) return true;
      }
    }
    return false;
  }

  if (entity.type === 'circle') {
    const cx = Math.max(box.minX, Math.min(entity.cx, box.maxX));
    const cy = Math.max(box.minY, Math.min(entity.cy, box.maxY));
    const dClosest = Math.hypot(entity.cx - cx, entity.cy - cy);
    if (dClosest > entity.r) return false;
    const corners = [
      Math.hypot(entity.cx - box.minX, entity.cy - box.minY),
      Math.hypot(entity.cx - box.maxX, entity.cy - box.minY),
      Math.hypot(entity.cx - box.maxX, entity.cy - box.maxY),
      Math.hypot(entity.cx - box.minX, entity.cy - box.maxY),
    ];
    return Math.max(...corners) >= entity.r;
  }

  return true;
}

export function isPointInPolygon(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + EPS) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isHatchableEntity(entity: CadEntity): boolean {
  return (
    entity.type === 'rect' ||
    entity.type === 'circle' ||
    entity.type === 'polygon' ||
    entity.type === 'ellipse' ||
    (entity.type === 'polyline' && entity.points.length >= 3)
  );
}

export function createHatchForEntity(
  entity: CadEntity,
  layerId: string,
  pattern: HatchPattern,
  spacing: number,
  dashStyle: HatchDashStyle = 'solid'
): CadEntity | null {
  const dashProp = dashStyle === 'solid' ? undefined : dashStyle;
  if (entity.type === 'rect') {
    const x = Math.min(entity.x, entity.x + entity.width);
    const y = Math.min(entity.y, entity.y + entity.height);
    const width = Math.abs(entity.width);
    const height = Math.abs(entity.height);
    if (width < 1e-4 || height < 1e-4) return null;
    return {
      id: createId('ht'),
      layerId,
      type: 'hatch',
      x,
      y,
      width,
      height,
      pattern,
      spacing,
      dashStyle: dashProp,
      shape: 'rect',
    };
  }
  if (entity.type === 'circle') {
    if (entity.r < 1e-4) return null;
    return {
      id: createId('ht'),
      layerId,
      type: 'hatch',
      x: entity.cx - entity.r,
      y: entity.cy - entity.r,
      width: entity.r * 2,
      height: entity.r * 2,
      pattern,
      spacing,
      dashStyle: dashProp,
      shape: 'circle',
    };
  }
  if (entity.type === 'ellipse') {
    if (entity.rx < 1e-4 || entity.ry < 1e-4) return null;
    return {
      id: createId('ht'),
      layerId,
      type: 'hatch',
      x: entity.cx - entity.rx,
      y: entity.cy - entity.ry,
      width: entity.rx * 2,
      height: entity.ry * 2,
      pattern,
      spacing,
      dashStyle: dashProp,
      shape: 'circle',
    };
  }
  if (entity.type === 'polygon') {
    const pts = getPolygonVertices(entity);
    if (pts.length < 3) return null;
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    return {
      id: createId('ht'),
      layerId,
      type: 'hatch',
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
      pattern,
      spacing,
      dashStyle: dashProp,
      shape: 'polygon',
      points: pts,
    };
  }
  if (entity.type === 'polyline' && entity.points.length >= 3) {
    const pts = entity.points;
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    return {
      id: createId('ht'),
      layerId,
      type: 'hatch',
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
      pattern,
      spacing,
      dashStyle: dashProp,
      shape: 'polygon',
      points: pts.map((p) => ({ ...p })),
    };
  }
  return null;
}

export function findHatchableEntityAtPoint(
  pt: Point2D,
  entities: CadEntity[],
  _tolWorld: number
): CadEntity | null {
  for (let i = entities.length - 1; i >= 0; i--) {
    const e = entities[i];
    if (e.type === 'rect') {
      const minX = Math.min(e.x, e.x + e.width);
      const maxX = Math.max(e.x, e.x + e.width);
      const minY = Math.min(e.y, e.y + e.height);
      const maxY = Math.max(e.y, e.y + e.height);
      if (pt.x > minX && pt.x < maxX && pt.y > minY && pt.y < maxY) return e;
    } else if (e.type === 'circle') {
      if (Math.hypot(pt.x - e.cx, pt.y - e.cy) < e.r) return e;
    } else if (e.type === 'ellipse') {
      const nx = (pt.x - e.cx) / Math.max(e.rx, EPS);
      const ny = (pt.y - e.cy) / Math.max(e.ry, EPS);
      if (nx * nx + ny * ny < 1.0) return e;
    } else if (e.type === 'polygon') {
      if (isPointInPolygon(pt, getPolygonVertices(e))) return e;
    } else if (e.type === 'polyline' && e.points.length >= 3) {
      if (isPointInPolygon(pt, e.points)) return e;
    }
  }
  return null;
}

function signedPolygonArea(poly: Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

function buildPlanarFaceAtPoint(
  pt: Point2D,
  entities: CadEntity[],
  options?: { mergeTol?: number; bridgeGapTol?: number; closeOpenPolylines?: boolean }
): { points: Point2D[]; area: number } | null {
  const segs: Segment2D[] = [];
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i];
    if (e.type === 'line') {
      if (dist({ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }) > EPS) {
        segs.push({ a: { x: e.x1, y: e.y1 }, b: { x: e.x2, y: e.y2 } });
      }
    } else if (e.type === 'rect') {
      const x0 = Math.min(e.x, e.x + e.width);
      const x1 = Math.max(e.x, e.x + e.width);
      const y0 = Math.min(e.y, e.y + e.height);
      const y1 = Math.max(e.y, e.y + e.height);
      if (x1 - x0 > EPS && y1 - y0 > EPS) {
        segs.push({ a: { x: x0, y: y0 }, b: { x: x1, y: y0 } });
        segs.push({ a: { x: x1, y: y0 }, b: { x: x1, y: y1 } });
        segs.push({ a: { x: x1, y: y1 }, b: { x: x0, y: y1 } });
        segs.push({ a: { x: x0, y: y1 }, b: { x: x0, y: y0 } });
      }
    } else if (e.type === 'polygon') {
      const verts = getPolygonVertices(e);
      for (let j = 0; j < verts.length; j++) {
        const a = verts[j];
        const b = verts[(j + 1) % verts.length];
        if (dist(a, b) > EPS) segs.push({ a, b });
      }
    } else if (e.type === 'polyline' && e.points.length >= 2) {
      for (let j = 0; j < e.points.length - 1; j++) {
        const a = e.points[j];
        const b = e.points[j + 1];
        if (dist(a, b) > EPS) segs.push({ a, b });
      }
      if ((e.closed || options?.closeOpenPolylines) && e.points.length >= 3) {
        const a = e.points[e.points.length - 1];
        const b = e.points[0];
        if (dist(a, b) > EPS) segs.push({ a, b });
      }
    } else if (e.type === 'arc' && e.r > EPS) {
      let sweep = e.endAngle - e.startAngle;
      while (sweep < 0) sweep += Math.PI * 2;
      if (sweep < EPS) continue;
      const steps = Math.max(6, Math.min(20, Math.ceil((sweep / (Math.PI * 2)) * 24)));
      let prev = { x: e.cx + Math.cos(e.startAngle) * e.r, y: e.cy + Math.sin(e.startAngle) * e.r };
      for (let s = 1; s <= steps; s++) {
        const ang = e.startAngle + (sweep * s) / steps;
        const next = { x: e.cx + Math.cos(ang) * e.r, y: e.cy + Math.sin(ang) * e.r };
        if (dist(prev, next) > EPS) segs.push({ a: prev, b: next });
        prev = next;
      }
    }
  }

  if (segs.length < 3 || segs.length > 420) return null;

  // Compute drawing-scale tolerance so near-touching lines close cleanly
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.a.x < minX) minX = s.a.x;
    if (s.b.x < minX) minX = s.b.x;
    if (s.a.x > maxX) maxX = s.a.x;
    if (s.b.x > maxX) maxX = s.b.x;
    if (s.a.y < minY) minY = s.a.y;
    if (s.b.y < minY) minY = s.b.y;
    if (s.a.y > maxY) maxY = s.a.y;
    if (s.b.y > maxY) maxY = s.b.y;
  }
  const span = Math.max(maxX - minX, maxY - minY, 1);
  if (pt.x <= minX || pt.x >= maxX || pt.y <= minY || pt.y >= maxY) return null;
  const mergeTol = options?.mergeTol ?? Math.max(1e-3, Math.min(0.6, span * 0.002));

  // Precompute segment bboxes and collect split parameters t in [0, 1]
  const splitTs: number[][] = segs.map(() => [0, 1]);
  const sBoxes = segs.map((s) => ({
    minX: Math.min(s.a.x, s.b.x) - mergeTol,
    maxX: Math.max(s.a.x, s.b.x) + mergeTol,
    minY: Math.min(s.a.y, s.b.y) - mergeTol,
    maxY: Math.max(s.a.y, s.b.y) + mergeTol,
  }));

  for (let i = 0; i < segs.length; i++) {
    const si = segs[i];
    const bi = sBoxes[i];
    for (let j = i + 1; j < segs.length; j++) {
      const bj = sBoxes[j];
      if (bi.maxX < bj.minX || bi.minX > bj.maxX || bi.maxY < bj.minY || bi.minY > bj.maxY) {
        continue;
      }
      const sj = segs[j];
      const hit = lineLineIntersection(si.a, si.b, sj.a, sj.b, true);
      if (hit) {
        const ti = closestPointOnSegment(hit, si.a, si.b).t;
        const tj = closestPointOnSegment(hit, sj.a, sj.b).t;
        if (ti > 1e-4 && ti < 1 - 1e-4) splitTs[i].push(ti);
        if (tj > 1e-4 && tj < 1 - 1e-4) splitTs[j].push(tj);
      } else {
        // Handle T-junctions where an endpoint nearly touches the interior of another segment
        const p1 = closestPointOnSegment(si.a, sj.a, sj.b);
        if (p1.d <= mergeTol && p1.t > 1e-4 && p1.t < 1 - 1e-4) splitTs[j].push(p1.t);
        const p2 = closestPointOnSegment(si.b, sj.a, sj.b);
        if (p2.d <= mergeTol && p2.t > 1e-4 && p2.t < 1 - 1e-4) splitTs[j].push(p2.t);
        const p3 = closestPointOnSegment(sj.a, si.a, si.b);
        if (p3.d <= mergeTol && p3.t > 1e-4 && p3.t < 1 - 1e-4) splitTs[i].push(p3.t);
        const p4 = closestPointOnSegment(sj.b, si.a, si.b);
        if (p4.d <= mergeTol && p4.t > 1e-4 && p4.t < 1 - 1e-4) splitTs[i].push(p4.t);
      }
    }
  }

  // Merge vertices into unique node IDs
  const nodes: Point2D[] = [];
  const getNode = (p: Point2D): number => {
    for (let i = 0; i < nodes.length; i++) {
      if (Math.hypot(nodes[i].x - p.x, nodes[i].y - p.y) <= mergeTol) return i;
    }
    nodes.push({ x: p.x, y: p.y });
    return nodes.length - 1;
  };

  // Emit deduplicated undirected edges
  const edgeKeys = new Set<string>();
  const adjSets: Array<Set<number>> = [];
  const addEdge = (u: number, v: number) => {
    if (u === v) return;
    const a = Math.min(u, v);
    const b = Math.max(u, v);
    const k = `${a}:${b}`;
    if (edgeKeys.has(k)) return;
    edgeKeys.add(k);
    while (adjSets.length <= b) adjSets.push(new Set());
    adjSets[u].add(v);
    adjSets[v].add(u);
  };

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const ts = splitTs[i].sort((x, y) => x - y);
    let prevNode = getNode(s.a);
    for (let k = 1; k < ts.length; k++) {
      if (ts[k] - ts[k - 1] < 1e-5) continue;
      const t = ts[k];
      const nextPt = { x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t };
      const nextNode = getNode(nextPt);
      addEdge(prevNode, nextNode);
      prevNode = nextNode;
    }
  }

  while (adjSets.length < nodes.length) adjSets.push(new Set());

  // Optional gap-bridging pass: connect nearby open endpoints across rectangle/wall gaps
  const bridgeGapTol = options?.bridgeGapTol ?? 0;
  if (bridgeGapTol > 0) {
    const openNodes: number[] = [];
    for (let i = 0; i < nodes.length; i++) {
      if (adjSets[i].size === 1) openNodes.push(i);
    }

    // 1. Greedily bridge shortest pairs of open (degree-1) endpoints within bridgeGapTol
    const pairs: Array<{ u: number; v: number; d: number }> = [];
    for (let i = 0; i < openNodes.length; i++) {
      const u = openNodes[i];
      for (let j = i + 1; j < openNodes.length; j++) {
        const v = openNodes[j];
        if (adjSets[u].has(v)) continue;
        const d = Math.hypot(nodes[u].x - nodes[v].x, nodes[u].y - nodes[v].y);
        if (d > EPS && d <= bridgeGapTol) {
          pairs.push({ u, v, d });
        }
      }
    }
    pairs.sort((a, b) => a.d - b.d);
    const bridged = new Set<number>();
    for (const pair of pairs) {
      if (bridged.has(pair.u) || bridged.has(pair.v)) continue;
      addEdge(pair.u, pair.v);
      bridged.add(pair.u);
      bridged.add(pair.v);
    }

    // 2. For any remaining open node near an existing edge interior (T-gap), snap a bridge chord
    const segBridgeTol = bridgeGapTol * 0.65;
    for (const u of openNodes) {
      if (adjSets[u].size >= 2) continue;
      const p = nodes[u];
      let bestDist = segBridgeTol;
      let bestHit: { a: number; b: number; pt: Point2D } | null = null;
      for (let a = 0; a < nodes.length; a++) {
        for (const b of adjSets[a]) {
          if (b <= a || a === u || b === u) continue;
          const proj = closestPointOnSegment(p, nodes[a], nodes[b]);
          if (proj.d < bestDist && proj.t > 0.02 && proj.t < 0.98) {
            bestDist = proj.d;
            bestHit = { a, b, pt: proj.point };
          }
        }
      }
      if (bestHit) {
        const splitIdx = nodes.length;
        nodes.push(bestHit.pt);
        adjSets.push(new Set());
        adjSets[bestHit.a].delete(bestHit.b);
        adjSets[bestHit.b].delete(bestHit.a);
        edgeKeys.delete(`${bestHit.a}:${bestHit.b}`);
        addEdge(bestHit.a, splitIdx);
        addEdge(splitIdx, bestHit.b);
        addEdge(u, splitIdx);
      }
    }
  }

  // Iteratively prune dead-end dangling spurs (degree <= 1)
  const nNodes = nodes.length;
  while (adjSets.length < nNodes) adjSets.push(new Set());
  const queue: number[] = [];
  for (let i = 0; i < nNodes; i++) {
    if (adjSets[i].size <= 1) queue.push(i);
  }
  while (queue.length > 0) {
    const u = queue.pop()!;
    if (adjSets[u].size === 0) continue;
    for (const v of adjSets[u]) {
      adjSets[v].delete(u);
      if (adjSets[v].size === 1) queue.push(v);
    }
    adjSets[u].clear();
  }

  // Sort outgoing adjacency lists CCW by angle
  const adj: number[][] = Array.from({ length: nNodes }, (_, u) => {
    const list = Array.from(adjSets[u]);
    list.sort(
      (a, b) =>
        Math.atan2(nodes[a].y - nodes[u].y, nodes[a].x - nodes[u].x) -
        Math.atan2(nodes[b].y - nodes[u].y, nodes[b].x - nodes[u].x)
    );
    return list;
  });

  // Walk every directed half-edge to extract minimal interior CCW faces
  const visited = new Set<string>();
  let bestPoly: Point2D[] | null = null;
  let bestArea = Infinity;

  for (let u0 = 0; u0 < nNodes; u0++) {
    for (let ai = 0; ai < adj[u0].length; ai++) {
      const v0 = adj[u0][ai];
      const startKey = `${u0}>${v0}`;
      if (visited.has(startKey)) continue;

      const cycle: Point2D[] = [];
      let u = u0;
      let v = v0;
      let closed = false;
      for (let step = 0; step < 512; step++) {
        const hk = `${u}>${v}`;
        if (visited.has(hk)) {
          closed = hk === startKey;
          break;
        }
        visited.add(hk);
        cycle.push(nodes[u]);
        const nbrs = adj[v];
        if (nbrs.length < 2) break;
        const backIdx = nbrs.indexOf(u);
        if (backIdx === -1) break;
        // Sharpest LEFT turn keeps the minimal finite face on the LEFT (CCW positive area)
        const nextIdx = (backIdx - 1 + nbrs.length) % nbrs.length;
        u = v;
        v = nbrs[nextIdx];
      }

      if (!closed || cycle.length < 3) continue;
      const area = signedPolygonArea(cycle);
      if (area <= mergeTol * mergeTol) continue;
      if (area >= bestArea) continue;
      if (isPointInPolygon(pt, cycle)) {
        bestArea = area;
        bestPoly = cycle;
      }
    }
  }

  return bestPoly ? { points: bestPoly, area: bestArea } : null;
}

/**
 * Finds the tightest closed drawn boundary strictly containing `pt`.
 * Supports individual line loops, split rooms/rectangles, polylines, polygons, arcs, circles, and ellipses.
 * Automatically bridges small gaps between rectangle/line corners or edges so one click fills the full area.
 * If `preferredEntities` (currently selected entities) form a valid closed boundary around `pt`, prefers that.
 */
export function findEnclosedHatchBoundary(
  pt: Point2D,
  entities: CadEntity[],
  layerId: string,
  pattern: HatchPattern,
  spacing: number,
  preferredEntities?: CadEntity[],
  dashStyle: HatchDashStyle = 'solid'
): CadEntity | null {
  const dashProp = dashStyle === 'solid' ? undefined : dashStyle;

  const makeFaceHatch = (points: Point2D[]): CadEntity | null => {
    const minX = Math.min(...points.map((p) => p.x));
    const maxX = Math.max(...points.map((p) => p.x));
    const minY = Math.min(...points.map((p) => p.y));
    const maxY = Math.max(...points.map((p) => p.y));
    if (maxX - minX <= EPS || maxY - minY <= EPS) return null;
    return {
      id: createId('ht'),
      layerId,
      type: 'hatch',
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
      pattern,
      spacing,
      dashStyle: dashProp,
      shape: 'polygon',
      points,
    };
  };

  const computeSpan = (pool: CadEntity[]): number => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const b = getEntityBBox(pool[i]);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    return Number.isFinite(minX) ? Math.max(maxX - minX, maxY - minY, 1) : 100;
  };

  const findIn = (pool: CadEntity[]): CadEntity | null => {
    let bestEntity: CadEntity | null = null;
    let bestArea = Infinity;

    // 1. Check exact curved closed shapes (circle & ellipse) strictly containing pt
    for (let i = 0; i < pool.length; i++) {
      const e = pool[i];
      if (e.type === 'circle' && e.r > EPS) {
        if (Math.hypot(pt.x - e.cx, pt.y - e.cy) < e.r) {
          const area = Math.PI * e.r * e.r;
          if (area < bestArea) {
            bestArea = area;
            bestEntity = createHatchForEntity(e, layerId, pattern, spacing, dashStyle);
          }
        }
      } else if (e.type === 'ellipse' && e.rx > EPS && e.ry > EPS) {
        const nx = (pt.x - e.cx) / e.rx;
        const ny = (pt.y - e.cy) / e.ry;
        if (nx * nx + ny * ny < 1.0) {
          const area = Math.PI * e.rx * e.ry;
          if (area < bestArea) {
            bestArea = area;
            bestEntity = createHatchForEntity(e, layerId, pattern, spacing, dashStyle);
          }
        }
      }
    }

    // 2. Pass 1: Strict minimal closed planar face
    const face = buildPlanarFaceAtPoint(pt, pool);
    if (face && face.area < bestArea) {
      const h = makeFaceHatch(face.points);
      if (h) {
        bestArea = face.area;
        bestEntity = h;
      }
    }
    if (bestEntity) return bestEntity;

    // 3. Pass 2: Gap-tolerant planar face (bridges corner gaps, T-gaps & mid-edge openings in 1 click)
    const span = computeSpan(pool);
    const gapMergeTol = Math.max(0.8, Math.min(8, span * 0.015));
    const bridgeGapTol = Math.max(10, Math.min(180, span * 0.45));
    const bridgedFace = buildPlanarFaceAtPoint(pt, pool, {
      mergeTol: gapMergeTol,
      bridgeGapTol,
      closeOpenPolylines: true,
    });
    if (bridgedFace) {
      const h = makeFaceHatch(bridgedFace.points);
      if (h) return h;
    }

    // 4. Pass 3: Tightest enclosing rect / polygon / open 3+ vertex polyline containing pt
    let fallbackEntity: CadEntity | null = null;
    let fallbackArea = Infinity;
    for (let i = 0; i < pool.length; i++) {
      const e = pool[i];
      if (e.type === 'rect') {
        const minX = Math.min(e.x, e.x + e.width);
        const maxX = Math.max(e.x, e.x + e.width);
        const minY = Math.min(e.y, e.y + e.height);
        const maxY = Math.max(e.y, e.y + e.height);
        if (pt.x > minX && pt.x < maxX && pt.y > minY && pt.y < maxY) {
          const area = (maxX - minX) * (maxY - minY);
          if (area < fallbackArea) {
            fallbackArea = area;
            fallbackEntity = createHatchForEntity(e, layerId, pattern, spacing, dashStyle);
          }
        }
      } else if (e.type === 'polygon') {
        const verts = getPolygonVertices(e);
        if (isPointInPolygon(pt, verts)) {
          const area = Math.abs(signedPolygonArea(verts));
          if (area > EPS && area < fallbackArea) {
            fallbackArea = area;
            fallbackEntity = createHatchForEntity(e, layerId, pattern, spacing, dashStyle);
          }
        }
      } else if (e.type === 'polyline' && e.points.length >= 3) {
        if (isPointInPolygon(pt, e.points)) {
          const area = Math.abs(signedPolygonArea(e.points));
          if (area > EPS && area < fallbackArea) {
            fallbackArea = area;
            fallbackEntity = createHatchForEntity(e, layerId, pattern, spacing, dashStyle);
          }
        }
      }
    }

    return fallbackEntity;
  };

  if (preferredEntities && preferredEntities.length > 0) {
    const selHit = findIn(preferredEntities);
    if (selHit) return selHit;
  }
  return findIn(entities);
}

export function computeSnap(
  cursorWorld: Point2D,
  entities: CadEntity[],
  snapTolWorld: number,
  settings: DraftingSettings,
  gridSnapStep: number,
  basePoint?: Point2D | null
): SnapResult | null {
  let best: SnapResult | null = null;
  let bestDist = snapTolWorld;

  if (settings.osnap) {
    const modes = settings.osnapModes;
    const nearEntities: CadEntity[] = [];

    for (const e of entities) {
      const b = getEntityBBox(e);
      if (
        cursorWorld.x >= b.minX - snapTolWorld * 2 &&
        cursorWorld.x <= b.maxX + snapTolWorld * 2 &&
        cursorWorld.y >= b.minY - snapTolWorld * 2 &&
        cursorWorld.y <= b.maxY + snapTolWorld * 2
      ) {
        nearEntities.push(e);
      }

      const tryCandidate = (pt: Point2D, type: SnapResult['type'], priorityBoost = 0) => {
        const d = Math.hypot(cursorWorld.x - pt.x, cursorWorld.y - pt.y);
        if (d <= snapTolWorld && d - priorityBoost < bestDist) {
          bestDist = d - priorityBoost;
          best = { point: pt, type, entityId: e.id };
        }
      };

      if (e.type === 'line') {
        const p1 = { x: e.x1, y: e.y1 };
        const p2 = { x: e.x2, y: e.y2 };
        if (modes.endpoint) {
          tryCandidate(p1, 'endpoint', snapTolWorld * 0.08);
          tryCandidate(p2, 'endpoint', snapTolWorld * 0.08);
        }
        if (modes.midpoint) {
          tryCandidate({ x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, 'midpoint');
        }
        if (modes.perpendicular && basePoint) {
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const lenSq = dx * dx + dy * dy;
          if (lenSq > EPS) {
            const t = ((basePoint.x - p1.x) * dx + (basePoint.y - p1.y) * dy) / lenSq;
            if (t >= 0 && t <= 1) {
              tryCandidate({ x: p1.x + t * dx, y: p1.y + t * dy }, 'perpendicular', -snapTolWorld * 0.05);
            }
          }
        }
      } else if (e.type === 'rect') {
        const c = getRectCorners(e);
        if (modes.endpoint) c.forEach((pt) => tryCandidate(pt, 'endpoint', snapTolWorld * 0.08));
        if (modes.midpoint) {
          for (let i = 0; i < 4; i++) {
            const n = c[(i + 1) % 4];
            tryCandidate({ x: (c[i].x + n.x) / 2, y: (c[i].y + n.y) / 2 }, 'midpoint');
          }
        }
        if (modes.center) {
          tryCandidate({ x: e.x + e.width / 2, y: e.y + e.height / 2 }, 'center');
        }
      } else if (e.type === 'polyline') {
        if (modes.endpoint) e.points.forEach((pt) => tryCandidate(pt, 'endpoint', snapTolWorld * 0.08));
        if (modes.midpoint) {
          const segs = getEntitySegments(e);
          segs.forEach((s) => tryCandidate({ x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }, 'midpoint'));
        }
      } else if (e.type === 'polygon') {
        const verts = getPolygonVertices(e);
        if (modes.endpoint) verts.forEach((pt) => tryCandidate(pt, 'endpoint', snapTolWorld * 0.08));
        if (modes.center) tryCandidate({ x: e.cx, y: e.cy }, 'center');
        if (modes.midpoint) {
          for (let i = 0; i < verts.length; i++) {
            const n = verts[(i + 1) % verts.length];
            tryCandidate({ x: (verts[i].x + n.x) / 2, y: (verts[i].y + n.y) / 2 }, 'midpoint');
          }
        }
      } else if (e.type === 'circle') {
        if (modes.center) tryCandidate({ x: e.cx, y: e.cy }, 'center', snapTolWorld * 0.04);
        if (modes.quadrant) {
          tryCandidate({ x: e.cx + e.r, y: e.cy }, 'quadrant');
          tryCandidate({ x: e.cx - e.r, y: e.cy }, 'quadrant');
          tryCandidate({ x: e.cx, y: e.cy + e.r }, 'quadrant');
          tryCandidate({ x: e.cx, y: e.cy - e.r }, 'quadrant');
        }
      } else if (e.type === 'arc') {
        if (modes.center) tryCandidate({ x: e.cx, y: e.cy }, 'center');
        if (modes.endpoint) {
          tryCandidate({ x: e.cx + e.r * Math.cos(e.startAngle), y: e.cy + e.r * Math.sin(e.startAngle) }, 'endpoint', snapTolWorld * 0.08);
          tryCandidate({ x: e.cx + e.r * Math.cos(e.endAngle), y: e.cy + e.r * Math.sin(e.endAngle) }, 'endpoint', snapTolWorld * 0.08);
        }
        if (modes.midpoint) {
          let sweep = normalizeAngle(e.endAngle - e.startAngle);
          const midA = e.startAngle + sweep / 2;
          tryCandidate({ x: e.cx + e.r * Math.cos(midA), y: e.cy + e.r * Math.sin(midA) }, 'midpoint');
        }
      } else if (e.type === 'ellipse') {
        if (modes.center) tryCandidate({ x: e.cx, y: e.cy }, 'center');
      } else if (e.type === 'point') {
        if (modes.endpoint) tryCandidate({ x: e.x, y: e.y }, 'endpoint', snapTolWorld * 0.08);
      }
    }

    // Intersections among near entities
    if (modes.intersection && nearEntities.length >= 2) {
      const cap = Math.min(nearEntities.length, 24);
      for (let i = 0; i < cap; i++) {
        for (let j = i + 1; j < cap; j++) {
          const pts = entityIntersections(nearEntities[i], nearEntities[j]);
          for (const pt of pts) {
            const d = Math.hypot(cursorWorld.x - pt.x, cursorWorld.y - pt.y);
            if (d <= snapTolWorld && d < bestDist + snapTolWorld * 0.05) {
              bestDist = d;
              best = { point: pt, type: 'intersection' };
            }
          }
        }
      }
    }
  }

  if (!best && settings.gridSnap && gridSnapStep > 0) {
    const gx = Math.round(cursorWorld.x / gridSnapStep) * gridSnapStep;
    const gy = Math.round(cursorWorld.y / gridSnapStep) * gridSnapStep;
    return { point: { x: gx, y: gy }, type: 'grid' };
  }

  return best;
}

export function getAdaptiveGridStep(zoom: number, minStep = 0.01): number {
  const minPx = 5;
  const rawWorldStep = minPx / Math.max(zoom, 0.001);
  const pow10 = Math.pow(10, Math.floor(Math.log10(rawWorldStep)));
  const norm = rawWorldStep / pow10;
  let step: number;
  if (norm > 5) step = 10 * pow10;
  else if (norm > 2) step = 5 * pow10;
  else if (norm > 1) step = 2 * pow10;
  else step = pow10;
  return Math.max(minStep, step);
}

export function applyOrthoOrPolar(
  pt: Point2D,
  base: Point2D | null,
  settings: DraftingSettings
): { point: Point2D; polarGuide: PolarGuide | null } {
  if (!base) return { point: pt, polarGuide: null };
  const dx = pt.x - base.x;
  const dy = pt.y - base.y;
  const r = Math.hypot(dx, dy);
  if (r < EPS) return { point: pt, polarGuide: null };

  if (settings.ortho) {
    if (Math.abs(dx) >= Math.abs(dy)) {
      const deg = dx >= 0 ? 0 : 180;
      return {
        point: { x: pt.x, y: base.y },
        polarGuide: { origin: base, angleRad: dx >= 0 ? 0 : Math.PI, label: `${deg}°`, snapped: true, angleDeg: deg },
      };
    }
    const deg = dy >= 0 ? 90 : 270;
    return {
      point: { x: base.x, y: pt.y },
      polarGuide: { origin: base, angleRad: dy >= 0 ? Math.PI / 2 : -Math.PI / 2, label: `${deg}°`, snapped: true, angleDeg: deg },
    };
  }

  if (settings.polar) {
    const stepDeg = Math.max(1, Math.min(90, Math.round(settings.polarAngleDeg || 45)));
    const rawA = Math.atan2(dy, dx);
    const normDeg = radToDeg(normalizeAngle(rawA)); // 0 .. < 360

    // Always track to exact 1° precision so even a 1° movement updates the angle & markings
    const exact1Deg = Math.round(normDeg) % 360;

    // Snap lock onto configured polar step increment (when step === 1, snap every 1°)
    const nearestStepDeg = (Math.round(normDeg / stepDeg) * stepDeg) % 360;
    const rawDiff = Math.abs(normDeg - nearestStepDeg);
    const stepDiff = Math.min(rawDiff, 360 - rawDiff);
    const snapTol = stepDeg === 1 ? 0.51 : Math.min(3.0, stepDeg * 0.42);

    if (stepDiff <= snapTol) {
      const snappedRad = degToRad(nearestStepDeg);
      return {
        point: { x: base.x + r * Math.cos(snappedRad), y: base.y + r * Math.sin(snappedRad) },
        polarGuide: {
          origin: base,
          angleRad: snappedRad,
          label: `${nearestStepDeg}°`,
          snapped: true,
          angleDeg: nearestStepDeg,
        },
      };
    }

    // Between major step increments: keep smooth cursor tracking while reporting exact 1° angle marking
    return {
      point: pt,
      polarGuide: {
        origin: base,
        angleRad: rawA,
        label: `${exact1Deg}°`,
        snapped: false,
        angleDeg: exact1Deg,
      },
    };
  }

  return { point: pt, polarGuide: null };
}

export function getEntityGrips(entity: CadEntity): GripHandle[] {
  switch (entity.type) {
    case 'line':
      return [
        { entityId: entity.id, gripId: 'p1', point: { x: entity.x1, y: entity.y1 }, kind: 'endpoint' },
        { entityId: entity.id, gripId: 'mid', point: { x: (entity.x1 + entity.x2) / 2, y: (entity.y1 + entity.y2) / 2 }, kind: 'midpoint' },
        { entityId: entity.id, gripId: 'p2', point: { x: entity.x2, y: entity.y2 }, kind: 'endpoint' },
      ];
    case 'rect':
      return [
        { entityId: entity.id, gripId: 'bl', point: { x: entity.x, y: entity.y }, kind: 'corner' },
        { entityId: entity.id, gripId: 'br', point: { x: entity.x + entity.width, y: entity.y }, kind: 'corner' },
        { entityId: entity.id, gripId: 'tr', point: { x: entity.x + entity.width, y: entity.y + entity.height }, kind: 'corner' },
        { entityId: entity.id, gripId: 'tl', point: { x: entity.x, y: entity.y + entity.height }, kind: 'corner' },
        { entityId: entity.id, gripId: 'c', point: { x: entity.x + entity.width / 2, y: entity.y + entity.height / 2 }, kind: 'center' },
      ];
    case 'polyline':
      return entity.points.map((pt, i) => ({
        entityId: entity.id,
        gripId: `v_${i}`,
        point: { ...pt },
        kind: 'endpoint',
      }));
    case 'circle':
      return [
        { entityId: entity.id, gripId: 'c', point: { x: entity.cx, y: entity.cy }, kind: 'center' },
        { entityId: entity.id, gripId: 'q0', point: { x: entity.cx + entity.r, y: entity.cy }, kind: 'radius' },
        { entityId: entity.id, gripId: 'q1', point: { x: entity.cx, y: entity.cy + entity.r }, kind: 'radius' },
        { entityId: entity.id, gripId: 'q2', point: { x: entity.cx - entity.r, y: entity.cy }, kind: 'radius' },
        { entityId: entity.id, gripId: 'q3', point: { x: entity.cx, y: entity.cy - entity.r }, kind: 'radius' },
      ];
    case 'arc': {
      const midA = entity.startAngle + normalizeAngle(entity.endAngle - entity.startAngle) / 2;
      return [
        { entityId: entity.id, gripId: 'c', point: { x: entity.cx, y: entity.cy }, kind: 'center' },
        { entityId: entity.id, gripId: 's', point: { x: entity.cx + entity.r * Math.cos(entity.startAngle), y: entity.cy + entity.r * Math.sin(entity.startAngle) }, kind: 'endpoint' },
        { entityId: entity.id, gripId: 'm', point: { x: entity.cx + entity.r * Math.cos(midA), y: entity.cy + entity.r * Math.sin(midA) }, kind: 'radius' },
        { entityId: entity.id, gripId: 'e', point: { x: entity.cx + entity.r * Math.cos(entity.endAngle), y: entity.cy + entity.r * Math.sin(entity.endAngle) }, kind: 'endpoint' },
      ];
    }
    case 'polygon':
      return [
        { entityId: entity.id, gripId: 'c', point: { x: entity.cx, y: entity.cy }, kind: 'center' },
        { entityId: entity.id, gripId: 'r', point: { x: entity.cx + entity.r * Math.cos(entity.rotation), y: entity.cy + entity.r * Math.sin(entity.rotation) }, kind: 'radius' },
      ];
    case 'ellipse':
      return [
        { entityId: entity.id, gripId: 'c', point: { x: entity.cx, y: entity.cy }, kind: 'center' },
        { entityId: entity.id, gripId: 'rx', point: { x: entity.cx + entity.rx * Math.cos(entity.rotation), y: entity.cy + entity.rx * Math.sin(entity.rotation) }, kind: 'radius' },
        { entityId: entity.id, gripId: 'ry', point: { x: entity.cx - entity.ry * Math.sin(entity.rotation), y: entity.cy + entity.ry * Math.cos(entity.rotation) }, kind: 'radius' },
      ];
    case 'point':
      return [{ entityId: entity.id, gripId: 'p', point: { x: entity.x, y: entity.y }, kind: 'center' }];
    case 'text': {
      const approxW = Math.max(entity.height, entity.text.length * entity.height * 0.62);
      const handleDist =
        entity.align === 'center'
          ? approxW * 0.5 + entity.height * 1.5
          : approxW + entity.height * 1.5;
      const rotPt = {
        x: entity.x + Math.cos(entity.rotation) * handleDist,
        y: entity.y + Math.sin(entity.rotation) * handleDist,
      };
      return [
        { entityId: entity.id, gripId: 'p', point: { x: entity.x, y: entity.y }, kind: 'center' },
        { entityId: entity.id, gripId: 'rot', point: rotPt, kind: 'rotate' },
      ];
    }
    case 'dimension':
      return [
        { entityId: entity.id, gripId: 'p1', point: { x: entity.x1, y: entity.y1 }, kind: 'endpoint' },
        { entityId: entity.id, gripId: 'p2', point: { x: entity.x2, y: entity.y2 }, kind: 'endpoint' },
        { entityId: entity.id, gripId: 'off', point: getDimensionGeometry(entity).mid, kind: 'offset' },
      ];
    case 'radial_dim':
      return [
        { entityId: entity.id, gripId: 'c', point: { x: entity.cx, y: entity.cy }, kind: 'center' },
        { entityId: entity.id, gripId: 'tip', point: { x: entity.cx + entity.r * Math.cos(entity.angle), y: entity.cy + entity.r * Math.sin(entity.angle) }, kind: 'radius' },
      ];
    case 'hatch':
      return [
        { entityId: entity.id, gripId: 'bl', point: { x: entity.x, y: entity.y }, kind: 'corner' },
        { entityId: entity.id, gripId: 'tr', point: { x: entity.x + entity.width, y: entity.y + entity.height }, kind: 'corner' },
      ];
    case 'xline':
    case 'ray':
      return [
        { entityId: entity.id, gripId: 'o', point: { x: entity.x, y: entity.y }, kind: 'center' },
        { entityId: entity.id, gripId: 'dir', point: { x: entity.x + entity.dx * 60, y: entity.y + entity.dy * 60 }, kind: 'endpoint' },
      ];
    case 'spline':
      return entity.points.map((pt, i) => ({
        entityId: entity.id,
        gripId: `v_${i}`,
        point: { ...pt },
        kind: 'endpoint',
      }));
    case 'leader':
      return [
        { entityId: entity.id, gripId: 'p1', point: { x: entity.x1, y: entity.y1 }, kind: 'endpoint' },
        { entityId: entity.id, gripId: 'p2', point: { x: entity.x2, y: entity.y2 }, kind: 'endpoint' },
      ];
    case 'angular_dim':
      return [
        { entityId: entity.id, gripId: 'c', point: { x: entity.cx, y: entity.cy }, kind: 'center' },
      ];
  }
}

export function applyGripDrag(entity: CadEntity, gripId: string, newPt: Point2D): CadEntity {
  switch (entity.type) {
    case 'line': {
      if (gripId === 'p1') return { ...entity, x1: newPt.x, y1: newPt.y };
      if (gripId === 'p2') return { ...entity, x2: newPt.x, y2: newPt.y };
      if (gripId === 'mid') {
        const mx = (entity.x1 + entity.x2) / 2;
        const my = (entity.y1 + entity.y2) / 2;
        const dx = newPt.x - mx;
        const dy = newPt.y - my;
        return { ...entity, x1: entity.x1 + dx, y1: entity.y1 + dy, x2: entity.x2 + dx, y2: entity.y2 + dy };
      }
      return entity;
    }
    case 'rect': {
      const x1 = entity.x;
      const y1 = entity.y;
      const x2 = entity.x + entity.width;
      const y2 = entity.y + entity.height;
      if (gripId === 'bl') return { ...entity, x: newPt.x, y: newPt.y, width: x2 - newPt.x, height: y2 - newPt.y };
      if (gripId === 'br') return { ...entity, y: newPt.y, width: newPt.x - x1, height: y2 - newPt.y };
      if (gripId === 'tr') return { ...entity, width: newPt.x - x1, height: newPt.y - y1 };
      if (gripId === 'tl') return { ...entity, x: newPt.x, width: x2 - newPt.x, height: newPt.y - y1 };
      if (gripId === 'c') return { ...entity, x: newPt.x - entity.width / 2, y: newPt.y - entity.height / 2 };
      return entity;
    }
    case 'polyline': {
      const idx = Number(gripId.replace('v_', ''));
      if (!Number.isNaN(idx) && entity.points[idx]) {
        const nextPts = [...entity.points];
        nextPts[idx] = { x: newPt.x, y: newPt.y };
        return { ...entity, points: nextPts };
      }
      return entity;
    }
    case 'circle': {
      if (gripId === 'c') return { ...entity, cx: newPt.x, cy: newPt.y };
      return { ...entity, r: Math.max(0.1, Math.hypot(newPt.x - entity.cx, newPt.y - entity.cy)) };
    }
    case 'arc': {
      if (gripId === 'c') return { ...entity, cx: newPt.x, cy: newPt.y };
      if (gripId === 'm') return { ...entity, r: Math.max(0.1, Math.hypot(newPt.x - entity.cx, newPt.y - entity.cy)) };
      if (gripId === 's') return { ...entity, startAngle: Math.atan2(newPt.y - entity.cy, newPt.x - entity.cx) };
      if (gripId === 'e') return { ...entity, endAngle: Math.atan2(newPt.y - entity.cy, newPt.x - entity.cx) };
      return entity;
    }
    case 'polygon': {
      if (gripId === 'c') return { ...entity, cx: newPt.x, cy: newPt.y };
      return {
        ...entity,
        r: Math.max(0.1, Math.hypot(newPt.x - entity.cx, newPt.y - entity.cy)),
        rotation: Math.atan2(newPt.y - entity.cy, newPt.x - entity.cx),
      };
    }
    case 'ellipse': {
      if (gripId === 'c') return { ...entity, cx: newPt.x, cy: newPt.y };
      if (gripId === 'rx') return { ...entity, rx: Math.max(0.1, Math.hypot(newPt.x - entity.cx, newPt.y - entity.cy)), rotation: Math.atan2(newPt.y - entity.cy, newPt.x - entity.cx) };
      if (gripId === 'ry') return { ...entity, ry: Math.max(0.1, Math.hypot(newPt.x - entity.cx, newPt.y - entity.cy)) };
      return entity;
    }
    case 'point':
      return { ...entity, x: newPt.x, y: newPt.y };
    case 'text': {
      if (gripId === 'rot') {
        const dx = newPt.x - entity.x;
        const dy = newPt.y - entity.y;
        if (Math.hypot(dx, dy) < EPS) return entity;
        // Watch-style exact 1-degree step rotation (0°–359°)
        const rawDeg = radToDeg(normalizeAngle(Math.atan2(dy, dx)));
        const steppedDeg = Math.round(rawDeg) % 360;
        return { ...entity, rotation: degToRad(steppedDeg) };
      }
      return { ...entity, x: newPt.x, y: newPt.y };
    }
    case 'dimension': {
      if (gripId === 'p1') return { ...entity, x1: newPt.x, y1: newPt.y };
      if (gripId === 'p2') return { ...entity, x2: newPt.x, y2: newPt.y };
      if (gripId === 'off') return { ...entity, offsetX: newPt.x, offsetY: newPt.y };
      return entity;
    }
    case 'radial_dim': {
      if (gripId === 'c') return { ...entity, cx: newPt.x, cy: newPt.y };
      return { ...entity, angle: Math.atan2(newPt.y - entity.cy, newPt.x - entity.cx) };
    }
    case 'hatch': {
      const x2 = entity.x + entity.width;
      const y2 = entity.y + entity.height;
      if (gripId === 'bl') return { ...entity, x: newPt.x, y: newPt.y, width: x2 - newPt.x, height: y2 - newPt.y };
      if (gripId === 'tr') return { ...entity, width: newPt.x - entity.x, height: newPt.y - entity.y };
      return entity;
    }
    case 'xline':
    case 'ray': {
      if (gripId === 'o') return { ...entity, x: newPt.x, y: newPt.y };
      const dx = newPt.x - entity.x;
      const dy = newPt.y - entity.y;
      const len = Math.hypot(dx, dy);
      if (len < EPS) return entity;
      return { ...entity, dx: dx / len, dy: dy / len };
    }
    case 'spline': {
      const idx = Number(gripId.replace('v_', ''));
      if (!Number.isNaN(idx) && entity.points[idx]) {
        const nextPts = [...entity.points];
        nextPts[idx] = { x: newPt.x, y: newPt.y };
        return { ...entity, points: nextPts };
      }
      return entity;
    }
    case 'leader': {
      if (gripId === 'p1') return { ...entity, x1: newPt.x, y1: newPt.y };
      if (gripId === 'p2') return { ...entity, x2: newPt.x, y2: newPt.y };
      return entity;
    }
    case 'angular_dim':
      return { ...entity, cx: newPt.x, cy: newPt.y };
  }
}

export function translateEntity(entity: CadEntity, dx: number, dy: number, newId?: string): CadEntity {
  const id = newId ?? entity.id;
  switch (entity.type) {
    case 'line':
      return { ...entity, id, x1: entity.x1 + dx, y1: entity.y1 + dy, x2: entity.x2 + dx, y2: entity.y2 + dy };
    case 'rect':
    case 'point':
    case 'text':
      return { ...entity, id, x: entity.x + dx, y: entity.y + dy };
    case 'hatch':
      return {
        ...entity,
        id,
        x: entity.x + dx,
        y: entity.y + dy,
        ...(entity.points ? { points: entity.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) } : {}),
      };
    case 'polyline':
      return { ...entity, id, points: entity.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
    case 'circle':
    case 'arc':
    case 'ellipse':
    case 'polygon':
    case 'radial_dim':
      return { ...entity, id, cx: entity.cx + dx, cy: entity.cy + dy };
    case 'dimension':
      return {
        ...entity,
        id,
        x1: entity.x1 + dx,
        y1: entity.y1 + dy,
        x2: entity.x2 + dx,
        y2: entity.y2 + dy,
        offsetX: entity.offsetX + dx,
        offsetY: entity.offsetY + dy,
      };
    case 'xline':
    case 'ray':
      return { ...entity, id, x: entity.x + dx, y: entity.y + dy };
    case 'spline':
      return { ...entity, id, points: entity.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
    case 'leader':
      return { ...entity, id, x1: entity.x1 + dx, y1: entity.y1 + dy, x2: entity.x2 + dx, y2: entity.y2 + dy };
    case 'angular_dim':
      return {
        ...entity,
        id,
        cx: entity.cx + dx,
        cy: entity.cy + dy,
        p1x: entity.p1x + dx,
        p1y: entity.p1y + dy,
        p2x: entity.p2x + dx,
        p2y: entity.p2y + dy,
      };
  }
}

function rotatePoint(p: Point2D, origin: Point2D, rad: number): Point2D {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - origin.x;
  const dy = p.y - origin.y;
  return { x: origin.x + dx * cos - dy * sin, y: origin.y + dx * sin + dy * cos };
}

export function rotateEntity(entity: CadEntity, origin: Point2D, rad: number): CadEntity {
  switch (entity.type) {
    case 'line': {
      const p1 = rotatePoint({ x: entity.x1, y: entity.y1 }, origin, rad);
      const p2 = rotatePoint({ x: entity.x2, y: entity.y2 }, origin, rad);
      return { ...entity, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    case 'rect': {
      const corners = getRectCorners(entity).map((c) => rotatePoint(c, origin, rad));
      const poly: PolylineEntity = {
        id: entity.id,
        layerId: entity.layerId,
        color: entity.color,
        lineType: entity.lineType,
        lineWeight: entity.lineWeight,
        type: 'polyline',
        points: corners,
        closed: true,
      };
      return poly;
    }
    case 'polyline':
      return { ...entity, points: entity.points.map((p) => rotatePoint(p, origin, rad)) };
    case 'circle': {
      const c = rotatePoint({ x: entity.cx, y: entity.cy }, origin, rad);
      return { ...entity, cx: c.x, cy: c.y };
    }
    case 'arc': {
      const c = rotatePoint({ x: entity.cx, y: entity.cy }, origin, rad);
      return { ...entity, cx: c.x, cy: c.y, startAngle: entity.startAngle + rad, endAngle: entity.endAngle + rad };
    }
    case 'ellipse':
    case 'polygon': {
      const c = rotatePoint({ x: entity.cx, y: entity.cy }, origin, rad);
      return { ...entity, cx: c.x, cy: c.y, rotation: entity.rotation + rad };
    }
    case 'point': {
      const p = rotatePoint({ x: entity.x, y: entity.y }, origin, rad);
      return { ...entity, x: p.x, y: p.y };
    }
    case 'text': {
      const p = rotatePoint({ x: entity.x, y: entity.y }, origin, rad);
      return { ...entity, x: p.x, y: p.y, rotation: entity.rotation + rad };
    }
    case 'dimension': {
      const p1 = rotatePoint({ x: entity.x1, y: entity.y1 }, origin, rad);
      const p2 = rotatePoint({ x: entity.x2, y: entity.y2 }, origin, rad);
      const o = rotatePoint({ x: entity.offsetX, y: entity.offsetY }, origin, rad);
      return { ...entity, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, offsetX: o.x, offsetY: o.y, orientation: 'aligned' };
    }
    case 'radial_dim': {
      const c = rotatePoint({ x: entity.cx, y: entity.cy }, origin, rad);
      return { ...entity, cx: c.x, cy: c.y, angle: entity.angle + rad };
    }
    case 'hatch': {
      const p = rotatePoint({ x: entity.x, y: entity.y }, origin, rad);
      return { ...entity, x: p.x, y: p.y };
    }
    case 'xline':
    case 'ray': {
      const p = rotatePoint({ x: entity.x, y: entity.y }, origin, rad);
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      return { ...entity, x: p.x, y: p.y, dx: entity.dx * cos - entity.dy * sin, dy: entity.dx * sin + entity.dy * cos };
    }
    case 'spline':
      return { ...entity, points: entity.points.map((p) => rotatePoint(p, origin, rad)) };
    case 'leader': {
      const p1 = rotatePoint({ x: entity.x1, y: entity.y1 }, origin, rad);
      const p2 = rotatePoint({ x: entity.x2, y: entity.y2 }, origin, rad);
      return { ...entity, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    case 'angular_dim': {
      const c = rotatePoint({ x: entity.cx, y: entity.cy }, origin, rad);
      const p1 = rotatePoint({ x: entity.p1x, y: entity.p1y }, origin, rad);
      const p2 = rotatePoint({ x: entity.p2x, y: entity.p2y }, origin, rad);
      return { ...entity, cx: c.x, cy: c.y, p1x: p1.x, p1y: p1.y, p2x: p2.x, p2y: p2.y };
    }
  }
}

function mirrorPoint(p: Point2D, a: Point2D, b: Point2D): Point2D {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < EPS) return { ...p };
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  const fx = a.x + t * dx;
  const fy = a.y + t * dy;
  return { x: 2 * fx - p.x, y: 2 * fy - p.y };
}

export function mirrorEntity(entity: CadEntity, a: Point2D, b: Point2D, newId?: string): CadEntity {
  const id = newId ?? entity.id;
  const axisA = Math.atan2(b.y - a.y, b.x - a.x);
  switch (entity.type) {
    case 'line': {
      const p1 = mirrorPoint({ x: entity.x1, y: entity.y1 }, a, b);
      const p2 = mirrorPoint({ x: entity.x2, y: entity.y2 }, a, b);
      return { ...entity, id, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    case 'rect': {
      const corners = getRectCorners(entity).map((c) => mirrorPoint(c, a, b));
      return {
        id,
        layerId: entity.layerId,
        color: entity.color,
        lineType: entity.lineType,
        lineWeight: entity.lineWeight,
        type: 'polyline',
        points: corners,
        closed: true,
      };
    }
    case 'polyline':
      return { ...entity, id, points: entity.points.map((p) => mirrorPoint(p, a, b)) };
    case 'circle': {
      const c = mirrorPoint({ x: entity.cx, y: entity.cy }, a, b);
      return { ...entity, id, cx: c.x, cy: c.y };
    }
    case 'arc': {
      const c = mirrorPoint({ x: entity.cx, y: entity.cy }, a, b);
      const s = 2 * axisA - entity.endAngle;
      const e = 2 * axisA - entity.startAngle;
      return { ...entity, id, cx: c.x, cy: c.y, startAngle: s, endAngle: e };
    }
    case 'ellipse':
    case 'polygon': {
      const c = mirrorPoint({ x: entity.cx, y: entity.cy }, a, b);
      return { ...entity, id, cx: c.x, cy: c.y, rotation: 2 * axisA - entity.rotation };
    }
    case 'point':
    case 'text': {
      const p = mirrorPoint({ x: entity.x, y: entity.y }, a, b);
      return { ...entity, id, x: p.x, y: p.y };
    }
    case 'dimension': {
      const p1 = mirrorPoint({ x: entity.x1, y: entity.y1 }, a, b);
      const p2 = mirrorPoint({ x: entity.x2, y: entity.y2 }, a, b);
      const o = mirrorPoint({ x: entity.offsetX, y: entity.offsetY }, a, b);
      return { ...entity, id, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, offsetX: o.x, offsetY: o.y };
    }
    case 'radial_dim': {
      const c = mirrorPoint({ x: entity.cx, y: entity.cy }, a, b);
      return { ...entity, id, cx: c.x, cy: c.y, angle: 2 * axisA - entity.angle };
    }
    case 'hatch': {
      const p1 = mirrorPoint({ x: entity.x, y: entity.y }, a, b);
      const p2 = mirrorPoint({ x: entity.x + entity.width, y: entity.y + entity.height }, a, b);
      return {
        ...entity,
        id,
        x: Math.min(p1.x, p2.x),
        y: Math.min(p1.y, p2.y),
        width: Math.abs(p2.x - p1.x),
        height: Math.abs(p2.y - p1.y),
        ...(entity.points ? { points: entity.points.map((p) => mirrorPoint(p, a, b)) } : {}),
      };
    }
    case 'xline':
    case 'ray': {
      const p1 = mirrorPoint({ x: entity.x, y: entity.y }, a, b);
      const p2 = mirrorPoint({ x: entity.x + entity.dx, y: entity.y + entity.dy }, a, b);
      return { ...entity, id, x: p1.x, y: p1.y, dx: p2.x - p1.x, dy: p2.y - p1.y };
    }
    case 'spline':
      return { ...entity, id, points: entity.points.map((p) => mirrorPoint(p, a, b)) };
    case 'leader': {
      const p1 = mirrorPoint({ x: entity.x1, y: entity.y1 }, a, b);
      const p2 = mirrorPoint({ x: entity.x2, y: entity.y2 }, a, b);
      return { ...entity, id, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    case 'angular_dim': {
      const c = mirrorPoint({ x: entity.cx, y: entity.cy }, a, b);
      const p1 = mirrorPoint({ x: entity.p1x, y: entity.p1y }, a, b);
      const p2 = mirrorPoint({ x: entity.p2x, y: entity.p2y }, a, b);
      return { ...entity, id, cx: c.x, cy: c.y, p1x: p1.x, p1y: p1.y, p2x: p2.x, p2y: p2.y };
    }
  }
}

export function scaleEntity(entity: CadEntity, origin: Point2D, factor: number): CadEntity {
  const f = Math.max(0.01, Math.abs(factor));
  const sp = (p: Point2D) => ({ x: origin.x + (p.x - origin.x) * f, y: origin.y + (p.y - origin.y) * f });
  switch (entity.type) {
    case 'line': {
      const p1 = sp({ x: entity.x1, y: entity.y1 });
      const p2 = sp({ x: entity.x2, y: entity.y2 });
      return { ...entity, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    case 'rect': {
      const p = sp({ x: entity.x, y: entity.y });
      return { ...entity, x: p.x, y: p.y, width: entity.width * f, height: entity.height * f };
    }
    case 'hatch': {
      const p = sp({ x: entity.x, y: entity.y });
      return {
        ...entity,
        x: p.x,
        y: p.y,
        width: entity.width * f,
        height: entity.height * f,
        spacing: entity.spacing * f,
        ...(entity.points ? { points: entity.points.map(sp) } : {}),
      };
    }
    case 'polyline':
      return { ...entity, points: entity.points.map(sp) };
    case 'circle':
    case 'arc':
    case 'polygon': {
      const c = sp({ x: entity.cx, y: entity.cy });
      return { ...entity, cx: c.x, cy: c.y, r: entity.r * f };
    }
    case 'ellipse': {
      const c = sp({ x: entity.cx, y: entity.cy });
      return { ...entity, cx: c.x, cy: c.y, rx: entity.rx * f, ry: entity.ry * f };
    }
    case 'point': {
      const p = sp({ x: entity.x, y: entity.y });
      return { ...entity, x: p.x, y: p.y };
    }
    case 'text': {
      const p = sp({ x: entity.x, y: entity.y });
      return { ...entity, x: p.x, y: p.y, height: entity.height * f };
    }
    case 'dimension': {
      const p1 = sp({ x: entity.x1, y: entity.y1 });
      const p2 = sp({ x: entity.x2, y: entity.y2 });
      const o = sp({ x: entity.offsetX, y: entity.offsetY });
      return { ...entity, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, offsetX: o.x, offsetY: o.y, textHeight: entity.textHeight * f };
    }
    case 'radial_dim': {
      const c = sp({ x: entity.cx, y: entity.cy });
      return { ...entity, cx: c.x, cy: c.y, r: entity.r * f, textHeight: entity.textHeight * f };
    }
    case 'xline':
    case 'ray': {
      const p = sp({ x: entity.x, y: entity.y });
      return { ...entity, x: p.x, y: p.y };
    }
    case 'spline':
      return { ...entity, points: entity.points.map(sp) };
    case 'leader': {
      const p1 = sp({ x: entity.x1, y: entity.y1 });
      const p2 = sp({ x: entity.x2, y: entity.y2 });
      return { ...entity, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, textHeight: entity.textHeight * f };
    }
    case 'angular_dim': {
      const c = sp({ x: entity.cx, y: entity.cy });
      const p1 = sp({ x: entity.p1x, y: entity.p1y });
      const p2 = sp({ x: entity.p2x, y: entity.p2y });
      return { ...entity, cx: c.x, cy: c.y, p1x: p1.x, p1y: p1.y, p2x: p2.x, p2y: p2.y, radius: entity.radius * f, textHeight: entity.textHeight * f };
    }
  }
}

export function offsetEntity(entity: CadEntity, distance: number, sidePoint: Point2D): CadEntity | null {
  const d = Math.abs(distance);
  if (d < EPS) return null;

  if (entity.type === 'line') {
    const dx = entity.x2 - entity.x1;
    const dy = entity.y2 - entity.y1;
    const len = Math.hypot(dx, dy);
    if (len < EPS) return null;
    const nx = -dy / len;
    const ny = dx / len;
    const side = (sidePoint.x - entity.x1) * nx + (sidePoint.y - entity.y1) * ny;
    const sign = side >= 0 ? 1 : -1;
    return {
      ...entity,
      id: createId('ln'),
      x1: entity.x1 + nx * d * sign,
      y1: entity.y1 + ny * d * sign,
      x2: entity.x2 + nx * d * sign,
      y2: entity.y2 + ny * d * sign,
    };
  }

  if (entity.type === 'circle') {
    const distFromC = Math.hypot(sidePoint.x - entity.cx, sidePoint.y - entity.cy);
    const nextR = distFromC >= entity.r ? entity.r + d : entity.r - d;
    if (nextR <= EPS) return null;
    return { ...entity, id: createId('ci'), r: nextR };
  }

  if (entity.type === 'arc') {
    const distFromC = Math.hypot(sidePoint.x - entity.cx, sidePoint.y - entity.cy);
    const nextR = distFromC >= entity.r ? entity.r + d : entity.r - d;
    if (nextR <= EPS) return null;
    return { ...entity, id: createId('ar'), r: nextR };
  }

  if (entity.type === 'rect') {
    const xMin = Math.min(entity.x, entity.x + entity.width);
    const yMin = Math.min(entity.y, entity.y + entity.height);
    const w = Math.abs(entity.width);
    const h = Math.abs(entity.height);
    const inside =
      sidePoint.x > xMin && sidePoint.x < xMin + w && sidePoint.y > yMin && sidePoint.y < yMin + h;
    if (inside) {
      if (w - 2 * d <= EPS || h - 2 * d <= EPS) return null;
      return { ...entity, id: createId('rc'), x: xMin + d, y: yMin + d, width: w - 2 * d, height: h - 2 * d };
    }
    return { ...entity, id: createId('rc'), x: xMin - d, y: yMin - d, width: w + 2 * d, height: h + 2 * d };
  }

  return null;
}

/**
 * Trim a line or arc at its nearest intersection points surrounding `clickPt`.
 * Returns replacement entities (0, 1, or 2 pieces) or null if untrimmable.
 */
export function trimEntityAtPoint(
  target: CadEntity,
  clickPt: Point2D,
  allEntities: CadEntity[]
): CadEntity[] | null {
  const others = allEntities.filter((e) => e.id !== target.id);

  if (target.type === 'line') {
    const p1 = { x: target.x1, y: target.y1 };
    const p2 = { x: target.x2, y: target.y2 };
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < EPS) return null;

    const ts: number[] = [0, 1];
    for (const o of others) {
      const pts = entityIntersections(target, o);
      for (const ip of pts) {
        const t = ((ip.x - p1.x) * dx + (ip.y - p1.y) * dy) / lenSq;
        if (t > EPS && t < 1 - EPS) ts.push(t);
      }
    }
    ts.sort((a, b) => a - b);
    const uniqueTs = ts.filter((t, i) => i === 0 || Math.abs(t - ts[i - 1]) > 1e-4);
    if (uniqueTs.length <= 2) return null;

    const clickT = closestPointOnSegment(clickPt, p1, p2).t;
    let segIdx = 0;
    for (let i = 0; i < uniqueTs.length - 1; i++) {
      if (clickT >= uniqueTs[i] - EPS && clickT <= uniqueTs[i + 1] + EPS) {
        segIdx = i;
        break;
      }
    }

    const result: CadEntity[] = [];
    const at = (t: number) => ({ x: p1.x + t * dx, y: p1.y + t * dy });
    if (segIdx > 0) {
      const b = at(uniqueTs[segIdx]);
      result.push({ ...target, id: createId('ln'), x1: p1.x, y1: p1.y, x2: b.x, y2: b.y });
    }
    if (segIdx < uniqueTs.length - 2) {
      const a = at(uniqueTs[segIdx + 1]);
      result.push({ ...target, id: createId('ln'), x1: a.x, y1: a.y, x2: p2.x, y2: p2.y });
    }
    return result;
  }

  if (target.type === 'circle') {
    const angles: number[] = [];
    for (const o of others) {
      const pts = entityIntersections(target, o);
      for (const ip of pts) {
        angles.push(normalizeAngle(Math.atan2(ip.y - target.cy, ip.x - target.cx)));
      }
    }
    angles.sort((a, b) => a - b);
    const unique = angles.filter((a, i) => i === 0 || Math.abs(a - angles[i - 1]) > 1e-3);
    if (unique.length < 2) return null;

    const clickA = normalizeAngle(Math.atan2(clickPt.y - target.cy, clickPt.x - target.cx));
    let hitIdx = 0;
    for (let i = 0; i < unique.length; i++) {
      const s = unique[i];
      const e = unique[(i + 1) % unique.length];
      if (isAngleBetweenCCW(clickA, s, e)) {
        hitIdx = i;
        break;
      }
    }
    const arc: ArcEntity = {
      id: createId('ar'),
      layerId: target.layerId,
      color: target.color,
      lineType: target.lineType,
      lineWeight: target.lineWeight,
      type: 'arc',
      cx: target.cx,
      cy: target.cy,
      r: target.r,
      startAngle: unique[(hitIdx + 1) % unique.length],
      endAngle: unique[hitIdx],
    };
    return [arc];
  }

  return null;
}

/**
 * Parse CAD coordinate input string relative to optional base point:
 * - "100,50" -> absolute (100, 50)
 * - "@100,50" -> relative (+100, +50)
 * - "@120<45" -> relative polar (distance 120, angle 45 deg)
 * - "120<45" -> polar from base if base exists, else from origin
 * - "150" -> direct distance along cursor direction (requires base & cursorDir)
 */
export function parseCoordinateInput(
  raw: string,
  base: Point2D | null,
  cursorWorld: Point2D | null
): Point2D | null {
  const s = raw.trim();
  if (!s) return null;

  // @dist<angle or dist<angle
  const polarMatch = s.match(/^(@?)(-?\d*\.?\d+)\s*<\s*(-?\d*\.?\d+)$/);
  if (polarMatch) {
    const isRel = polarMatch[1] === '@' || !!base;
    const d = Number(polarMatch[2]);
    const ang = degToRad(Number(polarMatch[3]));
    const ref = isRel && base ? base : { x: 0, y: 0 };
    return { x: ref.x + d * Math.cos(ang), y: ref.y + d * Math.sin(ang) };
  }

  // @x,y or x,y
  const xyMatch = s.match(/^(@?)(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)$/);
  if (xyMatch) {
    const isRel = xyMatch[1] === '@';
    const x = Number(xyMatch[2]);
    const y = Number(xyMatch[3]);
    if (isRel && base) return { x: base.x + x, y: base.y + y };
    return { x, y };
  }

  // Direct distance along cursor vector
  const numMatch = s.match(/^(-?\d*\.?\d+)$/);
  if (numMatch && base && cursorWorld) {
    const d = Number(numMatch[1]);
    const ang = Math.atan2(cursorWorld.y - base.y, cursorWorld.x - base.x);
    return { x: base.x + d * Math.cos(ang), y: base.y + d * Math.sin(ang) };
  }

  return null;
}

export function arcFromThreePoints(p1: Point2D, p2: Point2D, p3: Point2D): { cx: number; cy: number; r: number; startAngle: number; endAngle: number } | null {
  const ax = p1.x;
  const ay = p1.y;
  const bx = p2.x;
  const by = p2.y;
  const cx = p3.x;
  const cy = p3.y;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-6) return null;
  const ux =
    ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
  const uy =
    ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  const r = Math.hypot(ax - ux, ay - uy);
  const a1 = Math.atan2(p1.y - uy, p1.x - ux);
  const a2 = Math.atan2(p2.y - uy, p2.x - ux);
  const a3 = Math.atan2(p3.y - uy, p3.x - ux);

  // Choose CCW direction that passes through p2
  if (isAngleBetweenCCW(a2, a1, a3)) {
    return { cx: ux, cy: uy, r, startAngle: a1, endAngle: a3 };
  }
  return { cx: ux, cy: uy, r, startAngle: a3, endAngle: a1 };
}

export function formatNumber(n: number, precision = 2): string {
  if (Math.abs(n) < 1e-6) return '0';
  const rounded = Number(n.toFixed(precision));
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(precision).replace(/\.?0+$/, '');
}

/**
 * Extend a line endpoint nearest to `clickPt` until it hits the closest boundary segment/circle/arc.
 */
export function extendLineToBoundary(
  target: LineEntity,
  clickPt: Point2D,
  allEntities: CadEntity[]
): LineEntity | null {
  const p1 = { x: target.x1, y: target.y1 };
  const p2 = { x: target.x2, y: target.y2 };
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < EPS) return null;

  const extendEnd = dist(clickPt, p2) <= dist(clickPt, p1);
  const anchor = extendEnd ? p2 : p1;
  const ux = (extendEnd ? dx : -dx) / len;
  const uy = (extendEnd ? dy : -dy) / len;
  const far = { x: anchor.x + ux * 100000, y: anchor.y + uy * 100000 };

  let bestT = Infinity;
  let bestPt: Point2D | null = null;
  const tryHit = (pt: Point2D) => {
    const t = (pt.x - anchor.x) * ux + (pt.y - anchor.y) * uy;
    if (t > 1e-3 && t < bestT) {
      bestT = t;
      bestPt = pt;
    }
  };

  for (const e of allEntities) {
    if (e.id === target.id) continue;
    const segs = getEntitySegments(e);
    for (const s of segs) {
      const ip = lineLineIntersection(anchor, far, s.a, s.b, true);
      if (ip) tryHit(ip);
    }
    if (e.type === 'circle' || e.type === 'arc') {
      const pts = lineCircleIntersections(anchor, far, e.cx, e.cy, e.r, true);
      for (const ip of pts) {
        if (e.type === 'circle' || isAngleBetweenCCW(Math.atan2(ip.y - e.cy, ip.x - e.cx), e.startAngle, e.endAngle)) {
          tryHit(ip);
        }
      }
    }
  }

  if (!bestPt) return null;
  const bp: Point2D = bestPt;
  return extendEnd
    ? { ...target, x2: bp.x, y2: bp.y }
    : { ...target, x1: bp.x, y1: bp.y };
}

/**
 * Fillet two lines: trims/extends both to their intersection (radius = 0) or adds a tangent fillet arc.
 */
export function filletTwoLines(
  l1: LineEntity,
  l2: LineEntity,
  p1Click: Point2D,
  p2Click: Point2D,
  radius: number
): { updated1: LineEntity; updated2: LineEntity; arc?: ArcEntity } | null {
  const a1 = { x: l1.x1, y: l1.y1 };
  const a2 = { x: l1.x2, y: l1.y2 };
  const b1 = { x: l2.x1, y: l2.y1 };
  const b2 = { x: l2.x2, y: l2.y2 };
  const ip = lineLineIntersection(a1, a2, b1, b2, false);
  if (!ip) return null;

  const keep1End = dist(p1Click, a2) >= dist(p1Click, a1) ? a2 : a1;
  const keep2End = dist(p2Click, b2) >= dist(p2Click, b1) ? b2 : b1;
  const r = Math.max(0, radius);

  if (r <= EPS) {
    return {
      updated1: { ...l1, x1: keep1End.x, y1: keep1End.y, x2: ip.x, y2: ip.y },
      updated2: { ...l2, x1: keep2End.x, y1: keep2End.y, x2: ip.x, y2: ip.y },
    };
  }

  const d1 = dist(ip, keep1End);
  const d2 = dist(ip, keep2End);
  if (d1 < EPS || d2 < EPS) return null;
  const u1 = { x: (keep1End.x - ip.x) / d1, y: (keep1End.y - ip.y) / d1 };
  const u2 = { x: (keep2End.x - ip.x) / d2, y: (keep2End.y - ip.y) / d2 };
  const dot = Math.max(-0.9999, Math.min(0.9999, u1.x * u2.x + u1.y * u2.y));
  const halfAng = Math.acos(dot) / 2;
  const tanDist = r / Math.tan(halfAng);
  if (!Number.isFinite(tanDist) || tanDist <= EPS || tanDist > d1 || tanDist > d2) {
    return {
      updated1: { ...l1, x1: keep1End.x, y1: keep1End.y, x2: ip.x, y2: ip.y },
      updated2: { ...l2, x1: keep2End.x, y1: keep2End.y, x2: ip.x, y2: ip.y },
    };
  }

  const t1 = { x: ip.x + u1.x * tanDist, y: ip.y + u1.y * tanDist };
  const t2 = { x: ip.x + u2.x * tanDist, y: ip.y + u2.y * tanDist };
  const bisX = u1.x + u2.x;
  const bisY = u1.y + u2.y;
  const bisLen = Math.hypot(bisX, bisY);
  if (bisLen < EPS) return null;
  const centerDist = r / Math.sin(halfAng);
  const cx = ip.x + (bisX / bisLen) * centerDist;
  const cy = ip.y + (bisY / bisLen) * centerDist;

  const ang1 = Math.atan2(t1.y - cy, t1.x - cx);
  const ang2 = Math.atan2(t2.y - cy, t2.x - cx);
  const cross = u1.x * u2.y - u1.y * u2.x;
  const arc: ArcEntity = {
    id: createId('ar'),
    layerId: l1.layerId,
    color: l1.color,
    lineType: l1.lineType,
    lineWeight: l1.lineWeight,
    type: 'arc',
    cx,
    cy,
    r,
    startAngle: cross >= 0 ? ang2 : ang1,
    endAngle: cross >= 0 ? ang1 : ang2,
  };

  return {
    updated1: { ...l1, x1: keep1End.x, y1: keep1End.y, x2: t1.x, y2: t1.y },
    updated2: { ...l2, x1: keep2End.x, y1: keep2End.y, x2: t2.x, y2: t2.y },
    arc,
  };
}

/**
 * Chamfer two lines with equal bevel distance.
 */
export function chamferTwoLines(
  l1: LineEntity,
  l2: LineEntity,
  p1Click: Point2D,
  p2Click: Point2D,
  distance: number
): { updated1: LineEntity; updated2: LineEntity; bevel: LineEntity } | null {
  const a1 = { x: l1.x1, y: l1.y1 };
  const a2 = { x: l1.x2, y: l1.y2 };
  const b1 = { x: l2.x1, y: l2.y1 };
  const b2 = { x: l2.x2, y: l2.y2 };
  const ip = lineLineIntersection(a1, a2, b1, b2, false);
  if (!ip) return null;

  const keep1End = dist(p1Click, a2) >= dist(p1Click, a1) ? a2 : a1;
  const keep2End = dist(p2Click, b2) >= dist(p2Click, b1) ? b2 : b1;
  const d1 = dist(ip, keep1End);
  const d2 = dist(ip, keep2End);
  const cDist = Math.max(0.1, distance);
  if (d1 <= cDist || d2 <= cDist) return null;

  const t1 = { x: ip.x + ((keep1End.x - ip.x) / d1) * cDist, y: ip.y + ((keep1End.y - ip.y) / d1) * cDist };
  const t2 = { x: ip.x + ((keep2End.x - ip.x) / d2) * cDist, y: ip.y + ((keep2End.y - ip.y) / d2) * cDist };
  const bevel: LineEntity = {
    id: createId('ln'),
    layerId: l1.layerId,
    color: l1.color,
    lineType: l1.lineType,
    lineWeight: l1.lineWeight,
    type: 'line',
    x1: t1.x,
    y1: t1.y,
    x2: t2.x,
    y2: t2.y,
  };
  return {
    updated1: { ...l1, x1: keep1End.x, y1: keep1End.y, x2: t1.x, y2: t1.y },
    updated2: { ...l2, x1: keep2End.x, y1: keep2End.y, x2: t2.x, y2: t2.y },
    bevel,
  };
}

/**
 * Break a line into two separate line segments at the click point.
 */
export function breakLineAtPoint(line: LineEntity, pt: Point2D): [LineEntity, LineEntity] | null {
  const p1 = { x: line.x1, y: line.y1 };
  const p2 = { x: line.x2, y: line.y2 };
  const proj = closestPointOnSegment(pt, p1, p2);
  if (proj.t <= 0.03 || proj.t >= 0.97) return null;
  return [
    { ...line, id: createId('ln'), x2: proj.point.x, y2: proj.point.y },
    { ...line, id: createId('ln'), x1: proj.point.x, y1: proj.point.y },
  ];
}

/**
 * Explode compound entities (rect, polyline, polygon) into individual lines.
 */
export function explodeEntity(entity: CadEntity): LineEntity[] | null {
  if (entity.type !== 'rect' && entity.type !== 'polyline' && entity.type !== 'polygon') return null;
  const segs = getEntitySegments(entity);
  if (!segs.length) return null;
  return segs.map((s) => ({
    id: createId('ln'),
    layerId: entity.layerId,
    color: entity.color,
    lineType: entity.lineType,
    lineWeight: entity.lineWeight,
    type: 'line',
    x1: s.a.x,
    y1: s.a.y,
    x2: s.b.x,
    y2: s.b.y,
  }));
}

/**
 * Join connected line segments into a single PolylineEntity.
 */
export function joinLinesToPolyline(lines: LineEntity[]): PolylineEntity | null {
  if (lines.length < 2) return null;
  const pool = lines.map((l) => ({ a: { x: l.x1, y: l.y1 }, b: { x: l.x2, y: l.y2 } }));
  const first = pool.shift()!;
  const chain: Point2D[] = [first.a, first.b];
  const tol = 1e-2;
  let progressed = true;
  while (pool.length && progressed) {
    progressed = false;
    const head = chain[0];
    const tail = chain[chain.length - 1];
    for (let i = 0; i < pool.length; i++) {
      const seg = pool[i];
      if (dist(tail, seg.a) <= tol) {
        chain.push(seg.b);
        pool.splice(i, 1);
        progressed = true;
        break;
      }
      if (dist(tail, seg.b) <= tol) {
        chain.push(seg.a);
        pool.splice(i, 1);
        progressed = true;
        break;
      }
      if (dist(head, seg.b) <= tol) {
        chain.unshift(seg.a);
        pool.splice(i, 1);
        progressed = true;
        break;
      }
      if (dist(head, seg.a) <= tol) {
        chain.unshift(seg.b);
        pool.splice(i, 1);
        progressed = true;
        break;
      }
    }
  }
  const closed = chain.length > 2 && dist(chain[0], chain[chain.length - 1]) <= tol;
  if (closed) chain.pop();
  const base = lines[0];
  return {
    id: createId('pl'),
    layerId: base.layerId,
    color: base.color,
    lineType: base.lineType,
    lineWeight: base.lineWeight,
    type: 'polyline',
    points: chain,
    closed,
  };
}

/**
 * Create a rectangular array of copies of the selected entities.
 */
export function arrayEntitiesRect(
  entities: CadEntity[],
  rows: number,
  cols: number,
  spacingX: number,
  spacingY: number
): CadEntity[] {
  const rCount = Math.max(1, Math.min(20, Math.round(rows)));
  const cCount = Math.max(1, Math.min(20, Math.round(cols)));
  const out: CadEntity[] = [];
  for (let r = 0; r < rCount; r++) {
    for (let c = 0; c < cCount; c++) {
      if (r === 0 && c === 0) continue;
      for (const e of entities) {
        out.push(translateEntity(e, c * spacingX, r * spacingY, createId('ar')));
      }
    }
  }
  return out;
}

/**
 * Build scalloped Revision Cloud polyline points around a rectangle.
 */
export function buildRevcloudPoints(x1: number, y1: number, x2: number, y2: number): Point2D[] {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  const w = maxX - minX;
  const h = maxY - minY;
  const arcLen = Math.max(8, Math.min(w, h) / 6);
  const bulge = arcLen * 0.34;
  const pts: Point2D[] = [];

  const pushEdge = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number) => {
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(2, Math.round(len / arcLen));
    for (let i = 0; i < n; i++) {
      const t0 = i / n;
      const t1 = (i + 1) / n;
      const sx = ax + (bx - ax) * t0;
      const sy = ay + (by - ay) * t0;
      const ex = ax + (bx - ax) * t1;
      const ey = ay + (by - ay) * t1;
      pts.push({ x: sx, y: sy });
      for (let s = 1; s <= 3; s++) {
        const u = s / 4;
        const bump = Math.sin(u * Math.PI) * bulge;
        pts.push({
          x: sx + (ex - sx) * u + nx * bump,
          y: sy + (ey - sy) * u + ny * bump,
        });
      }
    }
  };

  pushEdge(minX, minY, maxX, minY, 0, -1);
  pushEdge(maxX, minY, maxX, maxY, 1, 0);
  pushEdge(maxX, maxY, minX, maxY, 0, 1);
  pushEdge(minX, maxY, minX, minY, -1, 0);
  return pts;
}

/**
 * Shoelace polygon area & perimeter calculator for MEASURE AREA (AA).
 */
export function computePolygonArea(points: Point2D[]): { area: number; perimeter: number } {
  if (points.length < 3) return { area: 0, perimeter: 0 };
  let sum = 0;
  let perim = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
    perim += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return { area: Math.abs(sum) / 2, perimeter: perim };
}
