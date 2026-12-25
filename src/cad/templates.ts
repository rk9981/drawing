import { createId } from './geometry';
import type { CadDocument, CadEntity, CadLayer } from './types';

function makeDefaultLayers(): CadLayer[] {
  return [
    { id: 'ly_0', name: '0 - Default', color: '#FFFFFF', lineType: 'continuous', lineWeight: 0.25, visible: true, locked: false, printable: true },
    { id: 'ly_walls', name: 'WALLS', color: '#FFFFFF', lineType: 'continuous', lineWeight: 0.5, visible: true, locked: false, printable: true },
    { id: 'ly_doors', name: 'DOORS', color: '#FACC15', lineType: 'continuous', lineWeight: 0.25, visible: true, locked: false, printable: true },
    { id: 'ly_windows', name: 'WINDOWS', color: '#22D3EE', lineType: 'continuous', lineWeight: 0.25, visible: true, locked: false, printable: true },
    { id: 'ly_furniture', name: 'FURNITURE', color: '#94A3B8', lineType: 'continuous', lineWeight: 0.18, visible: true, locked: false, printable: true },
    { id: 'ly_dims', name: 'DIMENSIONS', color: '#4ADE80', lineType: 'continuous', lineWeight: 0.18, visible: true, locked: false, printable: true },
    { id: 'ly_center', name: 'CENTERLINE', color: '#FF4D4D', lineType: 'center', lineWeight: 0.18, visible: true, locked: false, printable: true },
    { id: 'ly_hidden', name: 'HIDDEN', color: '#60A5FA', lineType: 'dashed', lineWeight: 0.18, visible: true, locked: false, printable: true },
    { id: 'ly_text', name: 'TEXT', color: '#38BDF8', lineType: 'continuous', lineWeight: 0.25, visible: true, locked: false, printable: true },
  ];
}

export interface CadTemplateMeta {
  id: string;
  title: string;
  subtitle: string;
  unit: string;
  build: () => CadDocument;
}

export function buildHousePlanTemplate(): CadDocument {
  const layers = makeDefaultLayers();
  const entities: CadEntity[] = [];
  const wall = (x1: number, y1: number, x2: number, y2: number) =>
    entities.push({ id: createId('w'), layerId: 'ly_walls', type: 'line', x1, y1, x2, y2 });
  const rect = (layerId: string, x: number, y: number, w: number, h: number) =>
    entities.push({ id: createId('r'), layerId, type: 'rect', x, y, width: w, height: h });
  const text = (x: number, y: number, t: string, h = 24, align: 'left' | 'center' = 'center') =>
    entities.push({ id: createId('t'), layerId: 'ly_text', type: 'text', x, y, text: t, height: h, rotation: 0, align });
  const dimH = (x1: number, y1: number, x2: number, y2: number, offY: number, override?: string) =>
    entities.push({
      id: createId('d'),
      layerId: 'ly_dims',
      type: 'dimension',
      x1,
      y1,
      x2,
      y2,
      offsetX: (x1 + x2) / 2,
      offsetY: offY,
      orientation: 'horizontal',
      textHeight: 20,
      textOverride: override,
    });
  const dimV = (x1: number, y1: number, x2: number, y2: number, offX: number, override?: string) =>
    entities.push({
      id: createId('d'),
      layerId: 'ly_dims',
      type: 'dimension',
      x1,
      y1,
      x2,
      y2,
      offsetX: offX,
      offsetY: (y1 + y2) / 2,
      orientation: 'vertical',
      textHeight: 20,
      textOverride: override,
    });

  // Outer footprint: 1000 x 720 (representing 10m x 7.2m in cm)
  const W = 1000;
  const H = 720;
  const T = 20;

  // Outer wall double-line
  rect('ly_walls', 0, 0, W, H);
  rect('ly_walls', T, T, W - 2 * T, H - 2 * T);

  // Hatch corner structural columns
  const cols: Array<[number, number]> = [
    [0, 0],
    [W - T, 0],
    [0, H - T],
    [W - T, H - T],
    [520, 0],
    [520, H - T],
    [0, 380],
    [W - T, 380],
  ];
  for (const [cx, cy] of cols) {
    entities.push({
      id: createId('h'),
      layerId: 'ly_walls',
      type: 'hatch',
      x: cx,
      y: cy,
      width: T,
      height: T,
      pattern: 'ansi31',
      spacing: 7,
    });
  }

  // Interior partition walls
  // Vertical split at x=520 (Living/Kitchen left, Bedrooms right)
  rect('ly_walls', 520, T, 14, 240);
  rect('ly_walls', 520, 340, 14, H - 360);

  // Horizontal split at y=380 (Living bottom-left, Kitchen top-left)
  rect('ly_walls', T, 380, 290, 14);
  rect('ly_walls', 390, 380, 130, 14);

  // Horizontal split right side y=360 (Master bed top-right, Bed 2 bottom-right)
  rect('ly_walls', 534, 360, 240, 14);
  rect('ly_walls', 860, 360, 120, 14);

  // Bathroom partition inside top-left right corner
  rect('ly_walls', 340, 394, 14, 306);

  // Doors with swing arcs (yellow)
  const addDoorH = (x: number, y: number, r: number, openUp = true) => {
    entities.push({
      id: createId('dl'),
      layerId: 'ly_doors',
      type: 'line',
      x1: x,
      y1: y,
      x2: x,
      y2: openUp ? y + r : y - r,
    });
    entities.push({
      id: createId('da'),
      layerId: 'ly_doors',
      type: 'arc',
      cx: x,
      cy: y,
      r,
      startAngle: openUp ? 0 : -Math.PI / 2,
      endAngle: openUp ? Math.PI / 2 : 0,
    });
  };
  const addDoorV = (x: number, y: number, r: number, openRight = true) => {
    entities.push({
      id: createId('dl'),
      layerId: 'ly_doors',
      type: 'line',
      x1: x,
      y1: y,
      x2: openRight ? x + r : x - r,
      y2: y,
    });
    entities.push({
      id: createId('da'),
      layerId: 'ly_doors',
      type: 'arc',
      cx: x,
      cy: y,
      r,
      startAngle: openRight ? 0 : Math.PI / 2,
      endAngle: openRight ? Math.PI / 2 : Math.PI,
    });
  };

  // Main entrance door bottom wall
  rect('ly_doors', 210, -2, 95, 24);
  addDoorH(210, 20, 95, true);
  // Living -> Hall
  addDoorV(534, 260, 80, true);
  // Living -> Kitchen
  addDoorH(310, 394, 80, true);
  // Hall -> Master Bed
  addDoorH(774, 374, 82, true);

  // Windows (cyan double bars)
  const winH = (x: number, y: number, w: number) => {
    rect('ly_windows', x, y, w, 20);
    entities.push({ id: createId('wl'), layerId: 'ly_windows', type: 'line', x1: x, y1: y + 7, x2: x + w, y2: y + 7 });
    entities.push({ id: createId('wl'), layerId: 'ly_windows', type: 'line', x1: x, y1: y + 13, x2: x + w, y2: y + 13 });
  };
  const winV = (x: number, y: number, h: number) => {
    rect('ly_windows', x, y, 20, h);
    entities.push({ id: createId('wl'), layerId: 'ly_windows', type: 'line', x1: x + 7, y1: y, x2: x + 7, y2: y + h });
    entities.push({ id: createId('wl'), layerId: 'ly_windows', type: 'line', x1: x + 13, y1: y, x2: x + 13, y2: y + h });
  };
  winH(70, 0, 110);
  winH(690, 0, 140);
  winH(110, H - T, 140);
  winH(690, H - T, 160);
  winV(0, 140, 130);
  winV(W - T, 130, 140);
  winV(W - T, 480, 140);

  // Furniture outlines
  // Living room sofa + coffee table
  rect('ly_furniture', 60, 120, 68, 175);
  rect('ly_furniture', 60, 120, 20, 175);
  rect('ly_furniture', 168, 165, 65, 95);
  entities.push({ id: createId('c'), layerId: 'ly_furniture', type: 'circle', cx: 200, cy: 212, r: 18 });
  // Master Bed (top-right)
  rect('ly_furniture', 760, 485, 190, 165);
  rect('ly_furniture', 905, 500, 35, 60);
  rect('ly_furniture', 905, 575, 35, 60);
  // Bedroom 2 Bed (bottom-right)
  rect('ly_furniture', 780, 80, 170, 145);
  rect('ly_furniture', 905, 92, 35, 52);
  rect('ly_furniture', 905, 160, 35, 52);
  // Kitchen counter
  rect('ly_furniture', 20, 628, 320, 72);
  entities.push({ id: createId('c'), layerId: 'ly_furniture', type: 'circle', cx: 90, cy: 664, r: 18 });
  entities.push({ id: createId('c'), layerId: 'ly_furniture', type: 'circle', cx: 140, cy: 664, r: 14 });
  rect('ly_furniture', 220, 644, 70, 40);
  // Bath fixtures
  rect('ly_furniture', 395, 610, 90, 60);
  entities.push({ id: createId('e'), layerId: 'ly_furniture', type: 'ellipse', cx: 440, cy: 520, rx: 28, ry: 20, rotation: 0 });
  // Dining table
  rect('ly_furniture', 370, 150, 110, 70);
  wall(370, 185, 480, 185);

  // Room labels
  text(275, 290, 'LIVING / DINING', 24);
  text(275, 260, '5.0m × 3.6m', 15);
  text(180, 520, 'KITCHEN', 22);
  text(180, 492, '3.2m × 3.0m', 15);
  text(435, 455, 'BATH', 18);
  text(435, 430, '1.6×3.0m', 13);
  text(690, 560, 'MASTER BED', 22);
  text(690, 532, '4.5m × 3.2m', 15);
  text(690, 225, 'BEDROOM 2', 22);
  text(690, 197, '4.5m × 3.4m', 15);

  // Dimensions
  dimH(0, 0, W, 0, -75, '1000');
  dimH(0, H, 520, H, H + 65, '520');
  dimH(520, H, W, H, H + 65, '480');
  dimV(0, 0, 0, H, -75, '720');
  dimV(W, 0, W, 360, W + 65, '360');
  dimV(W, 360, W, H, W + 65, '360');

  return {
    id: createId('doc'),
    name: '2BHK Floor Plan',
    unit: 'cm',
    gridSpacing: 10,
    snapSpacing: 0.01,
    layers,
    activeLayerId: 'ly_walls',
    entities,
    updatedAt: Date.now(),
  };
}

export function buildFlangePlateTemplate(): CadDocument {
  const layers = makeDefaultLayers();
  const entities: CadEntity[] = [];

  // Centerlines
  entities.push({ id: createId('cl'), layerId: 'ly_center', type: 'line', x1: -165, y1: 0, x2: 165, y2: 0 });
  entities.push({ id: createId('cl'), layerId: 'ly_center', type: 'line', x1: 0, y1: -165, x2: 0, y2: 165 });

  // Outer flange & inner bore
  entities.push({ id: createId('c'), layerId: 'ly_walls', type: 'circle', cx: 0, cy: 0, r: 120 });
  entities.push({ id: createId('c'), layerId: 'ly_walls', type: 'circle', cx: 0, cy: 0, r: 58 });
  entities.push({ id: createId('c'), layerId: 'ly_walls', type: 'circle', cx: 0, cy: 0, r: 36 });

  // Bolt circle (dashed center)
  const bcd = 90;
  entities.push({ id: createId('c'), layerId: 'ly_center', type: 'circle', cx: 0, cy: 0, r: bcd });

  // 8 bolt holes
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const bx = bcd * Math.cos(a);
    const by = bcd * Math.sin(a);
    entities.push({ id: createId('c'), layerId: 'ly_walls', type: 'circle', cx: bx, cy: by, r: 10 });
    entities.push({
      id: createId('cl'),
      layerId: 'ly_center',
      type: 'line',
      x1: bx - 14 * Math.cos(a),
      y1: by - 14 * Math.sin(a),
      x2: bx + 14 * Math.cos(a),
      y2: by + 14 * Math.sin(a),
    });
  }

  // Keyway slot at top of bore
  entities.push({ id: createId('r'), layerId: 'ly_walls', type: 'rect', x: -8, y: 31, width: 16, height: 14 });

  // Outer hex boss outline on inner bore
  entities.push({
    id: createId('pg'),
    layerId: 'ly_hidden',
    type: 'polygon',
    cx: 0,
    cy: 0,
    r: 50,
    sides: 6,
    rotation: 0,
  });

  // Radial / Diameter dims
  entities.push({
    id: createId('rd'),
    layerId: 'ly_dims',
    type: 'radial_dim',
    cx: 0,
    cy: 0,
    r: 120,
    angle: Math.PI / 6,
    isDiameter: true,
    textHeight: 9,
  });
  entities.push({
    id: createId('rd'),
    layerId: 'ly_dims',
    type: 'radial_dim',
    cx: 0,
    cy: 0,
    r: 36,
    angle: -Math.PI / 3,
    isDiameter: true,
    textHeight: 8,
  });

  // Linear overall dimension
  entities.push({
    id: createId('d'),
    layerId: 'ly_dims',
    type: 'dimension',
    x1: -120,
    y1: 0,
    x2: 120,
    y2: 0,
    offsetX: 0,
    offsetY: -152,
    orientation: 'horizontal',
    textHeight: 9,
  });

  entities.push({
    id: createId('t'),
    layerId: 'ly_text',
    type: 'text',
    x: 0,
    y: -178,
    text: 'FLANGE PLATE — 8× Ø20 BCD 180',
    height: 10,
    rotation: 0,
    align: 'center',
  });

  return {
    id: createId('doc'),
    name: 'Mechanical Flange Plate',
    unit: 'mm',
    gridSpacing: 5,
    snapSpacing: 0.01,
    layers,
    activeLayerId: 'ly_walls',
    entities,
    updatedAt: Date.now(),
  };
}

export function buildBlankTemplate(): CadDocument {
  const layers = makeDefaultLayers();
  return {
    id: createId('doc'),
    name: 'Untitled Drawing',
    unit: 'mm',
    gridSpacing: 0.01,
    snapSpacing: 0.01,
    layers,
    activeLayerId: 'ly_0',
    entities: [],
    updatedAt: Date.now(),
  };
}

export const CAD_TEMPLATES: CadTemplateMeta[] = [
  {
    id: 'house_plan',
    title: '2BHK House Floor Plan',
    subtitle: 'Walls, doors, windows, furniture & dims',
    unit: 'cm',
    build: buildHousePlanTemplate,
  },
  {
    id: 'flange_plate',
    title: 'Mechanical Flange Plate',
    subtitle: 'Bolt circle, bore, keyway & centerlines',
    unit: 'mm',
    build: buildFlangePlateTemplate,
  },
  {
    id: 'blank',
    title: 'Blank Drawing',
    subtitle: 'Start fresh with empty model space',
    unit: 'mm',
    build: buildBlankTemplate,
  },
];
