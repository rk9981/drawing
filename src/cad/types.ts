export interface Point2D {
  x: number;
  y: number;
}

export type LineType = 'continuous' | 'dotted' | 'dashed' | 'hidden' | 'center' | 'dashdot' | 'phantom';

export type DrawingUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft';

export type SnapType =
  | 'endpoint'
  | 'midpoint'
  | 'center'
  | 'quadrant'
  | 'intersection'
  | 'grid'
  | 'perpendicular';

export interface SnapResult {
  point: Point2D;
  type: SnapType;
  entityId?: string;
}

export interface PolarGuide {
  origin: Point2D;
  angleRad: number;
  label: string;
  snapped?: boolean;
  angleDeg?: number;
}

export type ToolId =
  | 'select'
  | 'pan'
  | 'line'
  | 'polyline'
  | 'xline'
  | 'ray'
  | 'spline'
  | 'revcloud'
  | 'rect'
  | 'circle'
  | 'arc'
  | 'polygon'
  | 'ellipse'
  | 'point'
  | 'text'
  | 'hatch'
  | 'dim_linear'
  | 'dim_aligned'
  | 'dim_angular'
  | 'dim_radius'
  | 'leader'
  | 'measure'
  | 'measure_area'
  | 'move'
  | 'copy'
  | 'rotate'
  | 'mirror'
  | 'scale'
  | 'offset'
  | 'trim'
  | 'extend'
  | 'fillet'
  | 'chamfer'
  | 'break_ent'
  | 'match_prop'
  | 'block_insert';

export type BlockId =
  | 'door_single'
  | 'door_double'
  | 'window'
  | 'bed'
  | 'sofa'
  | 'sink'
  | 'north_arrow'
  | 'title_block';

export interface CadLayer {
  id: string;
  name: string;
  color: string; // hex color
  lineType: LineType;
  lineWeight: number; // mm e.g. 0.25
  visible: boolean;
  locked: boolean;
  printable: boolean;
}

export interface BaseEntity {
  id: string;
  layerId: string;
  color?: string; // undefined => ByLayer
  lineType?: LineType; // undefined => ByLayer
  lineWeight?: number; // undefined => ByLayer
}

export interface LineEntity extends BaseEntity {
  type: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PolylineEntity extends BaseEntity {
  type: 'polyline';
  points: Point2D[];
  closed: boolean;
}

export interface RectEntity extends BaseEntity {
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CircleEntity extends BaseEntity {
  type: 'circle';
  cx: number;
  cy: number;
  r: number;
}

export interface ArcEntity extends BaseEntity {
  type: 'arc';
  cx: number;
  cy: number;
  r: number;
  startAngle: number; // radians, CCW from +X
  endAngle: number; // radians, CCW from +X
}

export interface EllipseEntity extends BaseEntity {
  type: 'ellipse';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotation: number; // radians
}

export interface PolygonEntity extends BaseEntity {
  type: 'polygon';
  cx: number;
  cy: number;
  r: number;
  sides: number;
  rotation: number; // radians
}

export interface PointEntity extends BaseEntity {
  type: 'point';
  x: number;
  y: number;
}

export interface TextEntity extends BaseEntity {
  type: 'text';
  x: number;
  y: number;
  text: string;
  height: number; // world units
  rotation: number; // radians
  align?: 'left' | 'center' | 'right';
}

export interface DimensionEntity extends BaseEntity {
  type: 'dimension';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  offsetX: number; // dimension line anchor point
  offsetY: number;
  textOverride?: string;
  textHeight: number;
  orientation: 'aligned' | 'horizontal' | 'vertical';
}

export interface RadialDimensionEntity extends BaseEntity {
  type: 'radial_dim';
  cx: number;
  cy: number;
  r: number;
  angle: number;
  isDiameter: boolean;
  textHeight: number;
}

export type HatchPattern =
  | 'ansi31'
  | 'angle30'
  | 'cross'
  | 'horizontal'
  | 'vertical'
  | 'dots'
  | 'concrete'
  | 'granular'
  | 'sand'
  | 'steel'
  | 'brick'
  | 'soil'
  | 'dashed'
  | 'dashdot';

export type HatchDashStyle = 'solid' | 'dotted' | 'dashed' | 'dashdot';

export const HATCH_PATTERNS: Array<{ id: HatchPattern; label: string }> = [
  { id: 'ansi31', label: 'Diagonal (45°)' },
  { id: 'angle30', label: 'Diagonal (30°)' },
  { id: 'cross', label: 'Cross Hatch' },
  { id: 'concrete', label: 'RCC / Concrete' },
  { id: 'granular', label: 'Granular / Gravel' },
  { id: 'sand', label: 'Sand' },
  { id: 'steel', label: 'Steel / Metal' },
  { id: 'dashed', label: 'Dashed (- - -)' },
  { id: 'dashdot', label: 'Dash-Dot (- · -)' },
  { id: 'brick', label: 'Brick Masonry' },
  { id: 'soil', label: 'Soil / Earth' },
  { id: 'horizontal', label: 'Horizontal' },
  { id: 'vertical', label: 'Vertical' },
  { id: 'dots', label: 'Dots' },
];

export interface HatchQuickPreset {
  id: string;
  label: string;
  shortLabel: string;
  pattern: HatchPattern;
  dashStyle: HatchDashStyle;
  spacing: number;
  title: string;
}

export const HATCH_QUICK_PRESETS: HatchQuickPreset[] = [
  {
    id: '45_dotted',
    label: '45° Dotted',
    shortLabel: '45° Dot',
    pattern: 'ansi31',
    dashStyle: 'dotted',
    spacing: 2,
    title: '45° dotted hatching lines (2 mm spacing)',
  },
  {
    id: '45_1mm',
    label: '45° · 1mm',
    shortLabel: '45° 1mm',
    pattern: 'ansi31',
    dashStyle: 'solid',
    spacing: 1,
    title: '45° solid hatching lines with 1 mm gap',
  },
  {
    id: '45_2mm',
    label: '45° · 2mm',
    shortLabel: '45° 2mm',
    pattern: 'ansi31',
    dashStyle: 'solid',
    spacing: 2,
    title: '45° solid hatching lines with 2 mm gap',
  },
  {
    id: '30_1mm',
    label: '30° · 1mm',
    shortLabel: '30° 1mm',
    pattern: 'angle30',
    dashStyle: 'solid',
    spacing: 1,
    title: '30° solid hatching lines with 1 mm gap',
  },
  {
    id: '30_2mm',
    label: '30° · 2mm',
    shortLabel: '30° 2mm',
    pattern: 'angle30',
    dashStyle: 'solid',
    spacing: 2,
    title: '30° solid hatching lines with 2 mm gap',
  },
  {
    id: '30_dotted',
    label: '30° Dotted',
    shortLabel: '30° Dot',
    pattern: 'angle30',
    dashStyle: 'dotted',
    spacing: 2,
    title: '30° dotted hatching lines (2 mm spacing)',
  },
];

export interface HatchEntity extends BaseEntity {
  type: 'hatch';
  x: number;
  y: number;
  width: number;
  height: number;
  pattern: HatchPattern;
  spacing: number;
  dashStyle?: HatchDashStyle;
  shape?: 'rect' | 'circle' | 'polygon';
  points?: Point2D[];
}

export interface XLineEntity extends BaseEntity {
  type: 'xline';
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export interface RayEntity extends BaseEntity {
  type: 'ray';
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export interface SplineEntity extends BaseEntity {
  type: 'spline';
  points: Point2D[];
}

export interface LeaderEntity extends BaseEntity {
  type: 'leader';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  text: string;
  textHeight: number;
}

export interface AngularDimensionEntity extends BaseEntity {
  type: 'angular_dim';
  cx: number;
  cy: number;
  p1x: number;
  p1y: number;
  p2x: number;
  p2y: number;
  radius: number;
  textHeight: number;
}

export type CadEntity =
  | LineEntity
  | PolylineEntity
  | RectEntity
  | CircleEntity
  | ArcEntity
  | EllipseEntity
  | PolygonEntity
  | PointEntity
  | TextEntity
  | DimensionEntity
  | RadialDimensionEntity
  | HatchEntity
  | XLineEntity
  | RayEntity
  | SplineEntity
  | LeaderEntity
  | AngularDimensionEntity;

export interface CadDocument {
  id: string;
  name: string;
  unit: DrawingUnit;
  gridSpacing: number;
  snapSpacing: number;
  layers: CadLayer[];
  activeLayerId: string;
  entities: CadEntity[];
  updatedAt: number;
}

export interface ViewportState {
  /** World X coordinate centered at screen (0,0) offset */
  offsetX: number; // screen px translation of world origin X
  offsetY: number; // screen px translation of world origin Y
  zoom: number; // screen pixels per world unit
}

export type DimFontFamily = 'IBM Plex Mono' | 'Inter' | 'Arial' | 'Georgia' | 'Courier New';
export type DimArrowStyle = 'arrow' | 'arrow_open' | 'tick' | 'dot' | 'none';
export type DimTextVertical = 'centered' | 'above' | 'below';
export type DimTextAlignment = 'aligned' | 'horizontal';

export interface DimensionStyleSettings {
  fontFamily: DimFontFamily;
  fontSizePx: number;
  fontWeight: 'normal' | 'bold';
  precision: 0 | 1 | 2 | 3 | 4;
  showUnit: boolean;
  arrowStyle: DimArrowStyle;
  arrowSize: number;
  textColor: string; // '' => match dimension line color
  lineColor: string; // '' => match entity/layer color
  showBox: boolean;
  extOffset: number; // px gap from measured point
  extExtend: number; // px overshoot past dimension line
  // Extended CAD Dimension Style Manager options
  styleName?: string;
  extColor?: string; // '' => match lineColor
  dimLineWeight?: number; // px stroke width
  suppressDimLine1?: boolean;
  suppressDimLine2?: boolean;
  suppressExtLine1?: boolean;
  suppressExtLine2?: boolean;
  textVertical?: DimTextVertical;
  textAlignment?: DimTextAlignment;
  textOffset?: number; // px gap from dimension line when above/below
  prefix?: string;
  suffix?: string;
  decimalSeparator?: '.' | ',';
  suppressTrailingZeros?: boolean;
  scaleFactor?: number; // measurement multiplier (default 1)
  overallScale?: number; // visual scale multiplier for text & arrows (default 1)
}

export interface DraftingSettings {
  showGrid: boolean;
  gridSnap: boolean;
  ortho: boolean;
  polar: boolean;
  osnap: boolean;
  showLineWeight: boolean;
  dynamicInput: boolean;
  autoDimension: boolean;
  dimClickMode: '2point' | '1click' | '3point';
  dimStyle: DimensionStyleSettings;
  paperLight: boolean;
  osnapModes: {
    endpoint: boolean;
    midpoint: boolean;
    center: boolean;
    quadrant: boolean;
    intersection: boolean;
    perpendicular: boolean;
  };
  polarAngleDeg: number; // e.g. 45
  polygonSides: number;
  offsetDistance: number;
  filletRadius: number;
  chamferDistance: number;
  arrayRows: number;
  arrayCols: number;
  arraySpacingX: number;
  arraySpacingY: number;
  textHeight: number;
  hatchPattern: HatchPattern;
  hatchSpacing: number;
  hatchDashStyle: HatchDashStyle;
  activeLineType: LineType;
  fixedGridStep?: number; // undefined/0 => Auto (min 0.01mm), else exact step (0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10)
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface GripHandle {
  entityId: string;
  gripId: string;
  point: Point2D;
  kind: 'endpoint' | 'midpoint' | 'center' | 'corner' | 'radius' | 'offset' | 'rotate';
}

export interface CommandLogEntry {
  id: string;
  kind: 'command' | 'prompt' | 'info' | 'error' | 'measure';
  text: string;
}

export interface PreviewState {
  tool: ToolId;
  stage: number;
  points: Point2D[];
  cursorWorld: Point2D;
  snap: SnapResult | null;
  polarGuide: PolarGuide | null;
  selectionBox: { start: Point2D; end: Point2D } | null;
  ghostEntities: CadEntity[];
  measureResult?: {
    distance: number;
    dx: number;
    dy: number;
    angleDeg: number;
  } | null;
  dynamicValue?: string;
  dynamicLength?: string;
  dynamicAngle?: string;
  dynamicField?: 'length' | 'angle';
  circleMode?: 'radius' | 'diameter' | '2p';
  dimRadiusMode?: 'radius' | 'diameter';
}

export type RibbonTabId = 'home' | 'insert' | 'annotate' | 'parametric' | 'view' | 'manage' | 'dimension' | 'output';

export interface CommandOption {
  label: string;
  key: string;
}

export interface ExactDrawConfig {
  mode: 'free' | 'exact';
  lineLength: number;
  lineAngleDeg: number;
  rectWidth: number;
  rectHeight: number;
  circleRadius: number;
  circleIsDiameter: boolean;
}

/** Standard CAD color swatches (40 colors) */
export const CAD_COLORS: Array<{ name: string; hex: string }> = [
  // Neutrals (8)
  { name: 'White', hex: '#FFFFFF' },
  { name: 'Silver', hex: '#E2E8F0' },
  { name: 'Light Gray', hex: '#CBD5E1' },
  { name: 'Gray', hex: '#94A3B8' },
  { name: 'Slate', hex: '#64748B' },
  { name: 'Charcoal', hex: '#334155' },
  { name: 'Graphite', hex: '#1E293B' },
  { name: 'Ink Black', hex: '#111827' },
  // Reds & Pinks (8)
  { name: 'Light Red', hex: '#FCA5A5' },
  { name: 'Red', hex: '#FF4D4D' },
  { name: 'Crimson', hex: '#DC2626' },
  { name: 'Dark Red', hex: '#991B1B' },
  { name: 'Coral', hex: '#FB7185' },
  { name: 'Pink', hex: '#F472B6' },
  { name: 'Hot Pink', hex: '#EC4899' },
  { name: 'Deep Rose', hex: '#BE185D' },
  // Oranges, Browns & Yellows (8)
  { name: 'Peach', hex: '#FDBA74' },
  { name: 'Orange', hex: '#FB923C' },
  { name: 'Dark Orange', hex: '#EA580C' },
  { name: 'Brown', hex: '#A16207' },
  { name: 'Saddle', hex: '#78350F' },
  { name: 'Amber', hex: '#F59E0B' },
  { name: 'Gold', hex: '#EAB308' },
  { name: 'Yellow', hex: '#FACC15' },
  // Greens & Teals (8)
  { name: 'Soft Lime', hex: '#D9F99D' },
  { name: 'Lime', hex: '#A3E635' },
  { name: 'Light Green', hex: '#86EFAC' },
  { name: 'Green', hex: '#4ADE80' },
  { name: 'Emerald', hex: '#22C55E' },
  { name: 'Forest', hex: '#15803D' },
  { name: 'Mint', hex: '#5EEAD4' },
  { name: 'Teal', hex: '#14B8A6' },
  // Blues & Purples (8)
  { name: 'Cyan', hex: '#22D3EE' },
  { name: 'Sky', hex: '#38BDF8' },
  { name: 'Blue', hex: '#60A5FA' },
  { name: 'Royal Blue', hex: '#2563EB' },
  { name: 'Navy', hex: '#1E40AF' },
  { name: 'Lavender', hex: '#C4B5FD' },
  { name: 'Violet', hex: '#8B5CF6' },
  { name: 'Magenta', hex: '#E879F9' },
];

export const LINE_WEIGHTS = [0.13, 0.18, 0.25, 0.35, 0.5, 0.7, 1.0];

export const LINE_TYPES: Array<{ id: LineType; label: string }> = [
  { id: 'continuous', label: 'Continuous' },
  { id: 'dotted', label: 'Dotted' },
  { id: 'dashed', label: 'Dashed' },
  { id: 'hidden', label: 'Hidden' },
  { id: 'center', label: 'Center' },
  { id: 'dashdot', label: 'Dash-Dot' },
  { id: 'phantom', label: 'Phantom' },
];

export const DIM_FONT_FAMILIES: Array<{ id: DimFontFamily; label: string }> = [
  { id: 'IBM Plex Mono', label: 'Mono (CAD)' },
  { id: 'Inter', label: 'Sans (Inter)' },
  { id: 'Arial', label: 'Arial' },
  { id: 'Georgia', label: 'Serif' },
  { id: 'Courier New', label: 'Courier' },
];
