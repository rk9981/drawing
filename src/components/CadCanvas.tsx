import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Hand, Trash2, X } from 'lucide-react';
import { instantiateBlock } from '../cad/blocks';
import {
  applyGripDrag,
  applyOrthoOrPolar,
  arcFromThreePoints,
  breakLineAtPoint,
  buildRevcloudPoints,
  chamferTwoLines,
  computePolygonArea,
  computeSnap,
  createId,
  degToRad,
  doesEntityCrossBox,
  extendLineToBoundary,
  filletTwoLines,
  findEnclosedHatchBoundary,
  formatNumber,
  getAdaptiveGridStep,
  getCombinedBBox,
  getEntityBBox,
  getEntityGrips,
  getUnitDivisorFromMm,
  hitTestEntity,
  isEntityInsideBox,
  mirrorEntity,
  normalizeAngle,
  offsetEntity,
  radToDeg,
  resolveUnitDimFormat,
  rotateEntity,
  scaleEntity,
  screenToWorld,
  translateEntity,
  trimEntityAtPoint,
  worldToScreen,
} from '../cad/geometry';
import {
  renderEntity,
  renderGrips,
  renderPreview,
  renderUcsIcon,
  renderGrid,
} from '../cad/renderer';
import {
  CAD_COLORS,
  HATCH_PATTERNS,
  type BlockId,
  type CadDocument,
  type CadEntity,
  type CommandOption,
  type DraftingSettings,
  type HatchPattern,
  type LineEntity,
  type Point2D,
  type PreviewState,
  type ToolId,
  type ViewportState,
} from '../cad/types';

export interface CadCanvasHandle {
  zoomExtents: () => void;
  zoomBy: (factor: number) => void;
  feedPoint: (pt: Point2D) => boolean;
  feedDistanceOrValue: (num: number) => boolean;
  finishActive: (closePolyline?: boolean) => void;
  cancelActive: () => void;
  undoLastSegment: () => void;
  exportPngDataUrl: () => string;
  getLastPoint: () => Point2D | null;
  getCursorWorld: () => Point2D;
}

interface CadCanvasProps {
  doc: CadDocument;
  activeTool: ToolId;
  activeBlock: BlockId;
  circleMode: 'radius' | 'diameter' | '2p';
  dimRadiusMode: 'radius' | 'diameter';
  selectedIds: string[];
  settings: DraftingSettings;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenProperties: () => void;
  onUpdateSettings: (patch: Partial<DraftingSettings>) => void;
  onSetSelectedIds: (ids: string[]) => void;
  onCommitEntities: (nextEntities: CadEntity[], logText?: string) => void;
  onCursorMove: (worldPt: Point2D, zoom: number) => void;
  onPromptChange: (prompt: string, options?: CommandOption[]) => void;
  onLog: (kind: 'info' | 'measure' | 'error' | 'prompt', text: string) => void;
  onSelectTool: (tool: ToolId) => void;
}

interface TextInputOverlay {
  screen: Point2D;
  world: Point2D;
  value: string;
  height: number;
  rotationDeg?: number;
  color?: string;
  mode: 'text' | 'leader' | 'dim_override';
  editEntityId?: string;
  startWorld?: Point2D;
}

interface ContextMenuState {
  screen: Point2D;
  targetIds: string[];
  objectLabel?: string;
}

export const CadCanvas = memo(
  forwardRef<CadCanvasHandle, CadCanvasProps>(
  (
    {
      doc,
      activeTool,
      activeBlock,
      circleMode,
      dimRadiusMode,
      selectedIds,
      settings,
      canUndo,
      canRedo,
      onUndo,
      onRedo,
      onOpenProperties,
      onUpdateSettings,
      onSetSelectedIds,
      onCommitEntities,
      onCursorMove,
      onPromptChange,
      onLog,
      onSelectTool,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const sizeRef = useRef<{ w: number; h: number }>({ w: 900, h: 600 });

    const [vp, setVp] = useState<ViewportState>({ offsetX: 300, offsetY: 420, zoom: 0.72 });
    const vpRef = useRef(vp);
    vpRef.current = vp;

    const docRef = useRef(doc);
    docRef.current = doc;

    const selectedRef = useRef(selectedIds);
    selectedRef.current = selectedIds;

    const settingsRef = useRef(settings);
    settingsRef.current = settings;

    const circleModeRef = useRef(circleMode);
    circleModeRef.current = circleMode;

    const dimRadiusModeRef = useRef(dimRadiusMode);
    dimRadiusModeRef.current = dimRadiusMode;

    const toolRef = useRef(activeTool);
    toolRef.current = activeTool;

    const pointsRef = useRef<Point2D[]>([]);
    const cursorScreenRef = useRef<Point2D>({ x: 400, y: 300 });
    const cursorWorldRef = useRef<Point2D>({ x: 0, y: 0 });
    const lastRawWorldRef = useRef<Point2D>({ x: 0, y: 0 });
    const insideRef = useRef(false);

    const isPanningRef = useRef(false);
    const panStartRef = useRef<{ sx: number; sy: number; ox: number; oy: number }>({ sx: 0, sy: 0, ox: 0, oy: 0 });
    const spaceDownRef = useRef(false);

    // Track left-button drag-to-draw for Line / Rect / Circle so both click-move-click AND press-drag-release work!
    const dragDrawRef = useRef<{ tool: ToolId; startScreen: Point2D; startWorld: Point2D } | null>(null);

    // Live Dynamic Input typing state (direct numeric Length & Angle entry)
    const dynLengthRef = useRef<string>('');
    const dynAngleRef = useRef<string>('');
    const dynFieldRef = useRef<'length' | 'angle'>('length');

    const selectionBoxStartRef = useRef<Point2D | null>(null);
    const activeGripRef = useRef<{
      entityId: string;
      gripId: string;
      original: CadEntity;
      previewEntity: CadEntity;
    } | null>(null);

    const activeBlockRef = useRef(activeBlock);
    activeBlockRef.current = activeBlock;

    const offsetTargetIdRef = useRef<string | null>(null);
    const pickFirstRef = useRef<{ id: string; clickPt: Point2D } | null>(null);
    const [textOverlay, setTextOverlay] = useState<TextInputOverlay | null>(null);
    const textOverlayRef = useRef<TextInputOverlay | null>(null);
    textOverlayRef.current = textOverlay;
    const textInputRef = useRef<HTMLInputElement>(null);
    const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
    const [isPanningUi, setIsPanningUi] = useState(false);
    const panLockRef = useRef(false);
    const [panLockUi, setPanLockUi] = useState(false);
    const edgePanRafRef = useRef<number | null>(null);

    const stopEdgeAutoPan = useCallback(() => {
      if (edgePanRafRef.current !== null) {
        window.cancelAnimationFrame(edgePanRafRef.current);
        edgePanRafRef.current = null;
      }
    }, []);

    useEffect(() => () => stopEdgeAutoPan(), [stopEdgeAutoPan]);

    // Ensure the floating Text editor always grabs focus cleanly after pointerdown
    useEffect(() => {
      if (!textOverlay) return;
      const id = window.setTimeout(() => {
        textInputRef.current?.focus();
        textInputRef.current?.select();
      }, 10);
      return () => window.clearTimeout(id);
    }, [textOverlay?.screen.x, textOverlay?.screen.y, textOverlay?.editEntityId]);

    useEffect(() => {
      scheduleRenderRef.current();
    }, [textOverlay]);

    const previewRef = useRef<PreviewState>({
      tool: activeTool,
      stage: 0,
      points: [],
      cursorWorld: { x: 0, y: 0 },
      snap: null,
      polarGuide: null,
      selectionBox: null,
      ghostEntities: [],
      dynamicLength: '',
      dynamicAngle: '',
      dynamicField: 'length',
      circleMode,
      dimRadiusMode,
    });

    const rafRef = useRef<number | null>(null);

    const getVisibleEntities = useCallback(() => {
      const d = docRef.current;
      const hidden = new Set(d.layers.filter((l) => !l.visible).map((l) => l.id));
      return d.entities.filter((e) => !hidden.has(e.layerId));
    }, []);

    const getUnlockedVisibleEntities = useCallback(() => {
      const d = docRef.current;
      const blocked = new Set(d.layers.filter((l) => !l.visible || l.locked).map((l) => l.id));
      return d.entities.filter((e) => !blocked.has(e.layerId));
    }, []);

    const drawFrame = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      const { w, h } = sizeRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.floor(w * dpr);
      const targetH = Math.floor(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const curVp = vpRef.current;
      const curDoc = docRef.current;
      const curSettings = settingsRef.current;
      const selIds = selectedRef.current;
      const selSet = selIds.length > 0 ? new Set(selIds) : null;
      const layerMap = new Map<string, (typeof curDoc.layers)[number]>();
      for (let i = 0; i < curDoc.layers.length; i++) {
        const l = curDoc.layers[i];
        layerMap.set(l.id, l);
      }

      renderGrid(ctx, w, h, curVp, curSettings);

      const tl = screenToWorld({ x: 0, y: 0 }, curVp);
      const br = screenToWorld({ x: w, y: h }, curVp);
      const padWorld = 60 / curVp.zoom;
      const viewMinX = Math.min(tl.x, br.x) - padWorld;
      const viewMaxX = Math.max(tl.x, br.x) + padWorld;
      const viewMinY = Math.min(tl.y, br.y) - padWorld;
      const viewMaxY = Math.max(tl.y, br.y) + padWorld;
      const drawGrips = Boolean(selSet && (toolRef.current === 'select' || activeGripRef.current) && selIds.length <= 20);
      const selEntities: CadEntity[] = [];
      const activeGrip = activeGripRef.current;

      const entities = curDoc.entities;
      // Pass 1: Draw hatches UNDERNEATH drawn boundary lines so lines always sit crisply on top
      for (let i = 0; i < entities.length; i++) {
        const e = entities[i];
        if (e.type !== 'hatch') continue;
        const layer = layerMap.get(e.layerId);
        if (layer && !layer.visible) continue;
        const target = activeGrip && activeGrip.entityId === e.id ? activeGrip.previewEntity : e;
        const isSel = selSet ? selSet.has(e.id) : false;
        const b = getEntityBBox(target);
        if (b.maxX < viewMinX || b.minX > viewMaxX || b.maxY < viewMinY || b.minY > viewMaxY) {
          continue;
        }
        renderEntity(ctx, target, layer, curVp, {
          selected: isSel,
          showLineWeight: curSettings.showLineWeight,
          paperLight: curSettings.paperLight,
          unitLabel: curDoc.unit,
          dimStyle: curSettings.dimStyle,
        });
        if (drawGrips && isSel) {
          selEntities.push(target);
        }
      }
      const curTextOv = textOverlayRef.current;
      // Pass 2: Draw all lines, shapes, dimensions, and text ON TOP
      for (let i = 0; i < entities.length; i++) {
        const e = entities[i];
        if (e.type === 'hatch') continue;
        // Hide stale text entity while live-rotated preview is shown for inline editing
        if (curTextOv && curTextOv.mode === 'text' && curTextOv.editEntityId === e.id) continue;
        const layer = layerMap.get(e.layerId);
        if (layer && !layer.visible) continue;

        const target = activeGrip && activeGrip.entityId === e.id ? activeGrip.previewEntity : e;
        const isSel = selSet ? selSet.has(e.id) : false;

        // Viewport culling: skip drawing entities completely outside visible screen
        const b = getEntityBBox(target);
        if (b.maxX < viewMinX || b.minX > viewMaxX || b.maxY < viewMinY || b.minY > viewMaxY) {
          continue;
        }

        renderEntity(ctx, target, layer, curVp, {
          selected: isSel,
          showLineWeight: curSettings.showLineWeight,
          paperLight: curSettings.paperLight,
          unitLabel: curDoc.unit,
          dimStyle: curSettings.dimStyle,
        });
        if (drawGrips && isSel) {
          selEntities.push(target);
        }
      }

      // Live rotating text preview + watch anchor ring while inline Text box is open
      if (curTextOv && curTextOv.mode === 'text') {
        const degNorm =
          typeof curTextOv.rotationDeg === 'number' && Number.isFinite(curTextOv.rotationDeg)
            ? ((Math.round(curTextOv.rotationDeg) % 360) + 360) % 360
            : 0;
        const previewTextEnt: CadEntity = {
          id: '__text_overlay_preview__',
          layerId: curDoc.activeLayerId,
          type: 'text',
          x: curTextOv.world.x,
          y: curTextOv.world.y,
          text: curTextOv.value || 'TEXT',
          height: Math.max(0.5, Number.isFinite(curTextOv.height) ? curTextOv.height : 12),
          rotation: degToRad(degNorm),
          align: 'left',
          ...(curTextOv.color ? { color: curTextOv.color } : {}),
        };
        const activeLayer = layerMap.get(curDoc.activeLayerId);
        renderEntity(ctx, previewTextEnt, activeLayer, curVp, {
          selected: true,
          showLineWeight: curSettings.showLineWeight,
          paperLight: curSettings.paperLight,
          unitLabel: curDoc.unit,
          dimStyle: curSettings.dimStyle,
        });
        // Watch-hand pivot & mini dial around text anchor
        const anchorS = worldToScreen(curTextOv.world, curVp);
        const dialR = Math.max(22, Math.min(54, previewTextEnt.height * curVp.zoom * 1.4));
        ctx.save();
        ctx.beginPath();
        ctx.arc(anchorS.x, anchorS.y, dialR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();
        if (degNorm > 0) {
          ctx.beginPath();
          ctx.arc(anchorS.x, anchorS.y, dialR * 0.55, 0, -degToRad(degNorm), true);
          ctx.strokeStyle = '#22C55E';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
        const handRad = -degToRad(degNorm);
        ctx.beginPath();
        ctx.moveTo(anchorS.x, anchorS.y);
        ctx.lineTo(anchorS.x + Math.cos(handRad) * dialR, anchorS.y + Math.sin(handRad) * dialR);
        ctx.strokeStyle = '#22C55E';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.arc(anchorS.x, anchorS.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (selEntities.length > 0) {
        renderGrips(
          ctx,
          selEntities,
          curVp,
          activeGrip ? { entityId: activeGrip.entityId, gripId: activeGrip.gripId } : null
        );
      }

      renderPreview(ctx, previewRef.current, curVp, curDoc, curSettings, w, h);
      renderUcsIcon(ctx, h, curSettings.paperLight);
    }, []);

    const scheduleRender = useCallback(() => {
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        drawFrame();
      });
    }, [drawFrame]);

    const updatePromptForTool = useCallback(
      (tool: ToolId, stage: number) => {
        const isDia = circleModeRef.current === 'diameter';
        const prompts: Record<ToolId, Array<{ text: string; options?: CommandOption[] }>> = {
          select: [{ text: 'Type a command' }],
          pan: [{ text: 'PAN Drag canvas to pan view (Esc to exit)' }],
          line: [
            { text: 'LINE Specify first point:' },
            {
              text: 'LINE Specify next point or',
              options: [{ label: 'Undo', key: 'U' }],
            },
          ],
          polyline: [
            { text: 'PLINE Specify start point:' },
            {
              text: 'PLINE Specify next point or',
              options: [
                { label: 'Close', key: 'C' },
                { label: 'Undo', key: 'U' },
              ],
            },
          ],
          rect: [
            { text: 'RECTANG Specify first corner point:' },
            {
              text: 'RECTANG Specify other corner point or',
              options: [{ label: 'Dimensions', key: 'D' }],
            },
          ],
          circle: [
            { text: 'CIRCLE Specify center point for circle:' },
            {
              text: isDia ? 'CIRCLE Specify diameter of circle or' : 'CIRCLE Specify radius of circle or',
              options: [isDia ? { label: 'Radius', key: 'R' } : { label: 'Diameter', key: 'D' }],
            },
          ],
          arc: [
            { text: 'ARC Specify start point of arc:' },
            { text: 'ARC Specify second point of arc:' },
            { text: 'ARC Specify end point of arc:' },
          ],
          polygon: [
            { text: `POLYGON Enter number of sides <${settingsRef.current.polygonSides}> — Specify center:` },
            { text: 'POLYGON Specify radius of circle:' },
          ],
          ellipse: [
            { text: 'ELLIPSE Specify center point:' },
            { text: 'ELLIPSE Specify distance to other axis:' },
          ],
          point: [{ text: 'POINT Specify a point:' }],
          text: [{ text: 'TEXT Specify start point of text:' }],
          hatch: [
            { text: 'HATCH Click inside any closed drawn lines / shape to hatch:' },
          ],
          dim_linear:
            settingsRef.current.dimClickMode === '2point'
              ? [
                  { text: 'DIM (2-Point) Click line edge / corner (1st point):' },
                  { text: 'DIM (2-Point) Click 2nd point to show dimension:' },
                ]
              : settingsRef.current.dimClickMode === '1click'
                ? [
                    { text: 'DIM (1-Click) Click a line/rect OR specify 1st point:' },
                    { text: 'DIM Specify 2nd point:' },
                    { text: 'DIM Specify dimension line location:' },
                  ]
                : [
                    { text: 'DIMLINEAR Specify first extension line origin:' },
                    { text: 'DIMLINEAR Specify second extension line origin:' },
                    { text: 'DIMLINEAR Specify dimension line location:' },
                  ],
          dim_radius: [
            {
              text:
                dimRadiusModeRef.current === 'diameter'
                  ? 'DIMDIAMETER Select arc or circle:'
                  : 'DIMRADIUS Select arc or circle:',
            },
          ],
          measure: [
            { text: 'DIST Specify first point:' },
            { text: 'DIST Specify second point:' },
          ],
          move: [
            { text: 'MOVE Select objects, then specify base point:' },
            { text: 'MOVE Specify second point:' },
          ],
          copy: [
            { text: 'COPY Select objects, then specify base point:' },
            { text: 'COPY Specify second point or [Exit]:' },
          ],
          rotate: [
            { text: 'ROTATE Specify base point:' },
            { text: 'ROTATE Specify rotation angle:' },
          ],
          mirror: [
            { text: 'MIRROR Specify first point of mirror line:' },
            { text: 'MIRROR Specify second point of mirror line:' },
          ],
          scale: [
            { text: 'SCALE Specify base point:' },
            { text: 'SCALE Specify scale factor:' },
          ],
          offset: [
            { text: `OFFSET Specify offset distance <${settingsRef.current.offsetDistance}> — Select object:` },
            { text: 'OFFSET Specify point on side to offset:' },
          ],
          trim: [{ text: 'TRIM Select object to trim:' }],
          extend: [{ text: 'EXTEND Select line end to extend to nearest boundary:' }],
          fillet: [
            { text: `FILLET Radius <${settingsRef.current.filletRadius}> — Select first line:` },
            { text: 'FILLET Select second line:' },
          ],
          chamfer: [
            { text: `CHAMFER Distance <${settingsRef.current.chamferDistance}> — Select first line:` },
            { text: 'CHAMFER Select second line:' },
          ],
          break_ent: [{ text: 'BREAK Click line where you want to split it:' }],
          match_prop: [
            { text: 'MATCHPROP Select source object:' },
            { text: 'MATCHPROP Select destination object(s):' },
          ],
          block_insert: [{ text: `INSERT Block "${activeBlockRef.current}" — Specify insertion point:` }],
          xline: [
            { text: 'XLINE Specify a point:' },
            { text: 'XLINE Specify through point:' },
          ],
          ray: [
            { text: 'RAY Specify start point:' },
            { text: 'RAY Specify through point:' },
          ],
          spline: [
            { text: 'SPLINE Specify first point:' },
            { text: 'SPLINE Specify next point (Enter / Right-Click to finish):' },
          ],
          revcloud: [
            { text: 'REVCLOUD Specify first corner:' },
            { text: 'REVCLOUD Specify opposite corner:' },
          ],
          dim_aligned:
            settingsRef.current.dimClickMode === '2point'
              ? [
                  { text: 'DIMALIGNED (2-Point) Click line edge / corner (1st point):' },
                  { text: 'DIMALIGNED (2-Point) Click 2nd point to show dimension:' },
                ]
              : settingsRef.current.dimClickMode === '1click'
                ? [
                    { text: 'DIMALIGNED (1-Click) Click a line/rect OR specify 1st point:' },
                    { text: 'DIMALIGNED Specify 2nd point:' },
                    { text: 'DIMALIGNED Specify dimension line location:' },
                  ]
                : [
                    { text: 'DIMALIGNED Specify first extension origin:' },
                    { text: 'DIMALIGNED Specify second extension origin:' },
                    { text: 'DIMALIGNED Specify dimension line location:' },
                  ],
          dim_angular: [
            { text: 'DIMANGULAR Specify vertex point:' },
            { text: 'DIMANGULAR Specify first angle ray point:' },
            { text: 'DIMANGULAR Specify second angle ray point:' },
          ],
          leader: [
            { text: 'MLEADER Specify arrowhead location:' },
            { text: 'MLEADER Specify leader landing location:' },
          ],
          measure_area: [
            { text: 'AREA Specify first corner point:' },
            { text: 'AREA Specify next point (Enter / Right-Click to calculate):' },
          ],
        };
        const arr = prompts[tool] ?? [{ text: 'Type a command' }];
        const item = arr[Math.min(stage, arr.length - 1)];
        onPromptChange(item.text, item.options);
      },
      [onPromptChange]
    );

    const updatePromptRef = useRef(updatePromptForTool);
    updatePromptRef.current = updatePromptForTool;

    const scheduleRenderRef = useRef<() => void>(() => {});

    const buildModifyGhosts = useCallback(
      (tool: ToolId, pts: Point2D[], cur: Point2D): CadEntity[] => {
        const selSet = new Set(selectedRef.current);
        const sel = docRef.current.entities.filter((e) => selSet.has(e.id));
        if (!sel.length || pts.length < 1) return [];
        const base = pts[0];
        if (tool === 'move' || tool === 'copy') {
          const dx = cur.x - base.x;
          const dy = cur.y - base.y;
          return sel.map((e) => translateEntity(e, dx, dy, `ghost_${e.id}`));
        }
        if (tool === 'rotate') {
          const ang = Math.atan2(cur.y - base.y, cur.x - base.x);
          return sel.map((e) => ({ ...rotateEntity(e, base, ang), id: `ghost_${e.id}` }));
        }
        if (tool === 'mirror') {
          return sel.map((e) => mirrorEntity(e, base, cur, `ghost_${e.id}`));
        }
        if (tool === 'scale') {
          const d = Math.hypot(cur.x - base.x, cur.y - base.y);
          const factor = Math.max(0.1, d / Math.max(20, 60 / vpRef.current.zoom));
          return sel.map((e) => ({ ...scaleEntity(e, base, factor), id: `ghost_${e.id}` }));
        }
        return [];
      },
      []
    );

    const computeSmartWorldPoint = useCallback(
      (rawWorld: Point2D): { pt: Point2D; snap: ReturnType<typeof computeSnap>; polarGuide: PreviewState['polarGuide'] } => {
        const curSettings = settingsRef.current;
        const isDimMeasureTool =
          toolRef.current === 'dim_linear' ||
          toolRef.current === 'dim_aligned' ||
          toolRef.current === 'dim_angular';
        const isPlacingDimOffset =
          (toolRef.current === 'dim_linear' || toolRef.current === 'dim_aligned') &&
          pointsRef.current.length === 2;
        const isDimPickPoint = isDimMeasureTool && !isPlacingDimOffset;
        // Cap OSNAP capture radius at 0.24 world mm (under 1/4 mm) so parallel lines
        // and dimension offset clicks at 1 mm, 2 mm, 3 mm, or 0.5 mm never magnet-snap into an existing line.
        const tolWorld = isDimPickPoint
          ? 16 / vpRef.current.zoom
          : Math.min(0.24, 6 / vpRef.current.zoom);
        const base = pointsRef.current.length > 0 ? pointsRef.current[pointsRef.current.length - 1] : null;
        const adaptiveGridStep =
          curSettings.fixedGridStep && curSettings.fixedGridStep >= 0.01
            ? curSettings.fixedGridStep
            : getAdaptiveGridStep(vpRef.current.zoom, 0.01);
        const activeSnapStep =
          curSettings.fixedGridStep && curSettings.fixedGridStep >= 0.01
            ? curSettings.fixedGridStep
            : Math.min(adaptiveGridStep, 0.5);

        // On step 3 (placing dimension offset line), allow exact free placement at 1mm, 2mm, 3mm, or any distance.
        if (isPlacingDimOffset) {
          if (curSettings.gridSnap && activeSnapStep > 0) {
            const gx = Math.round(rawWorld.x / activeSnapStep) * activeSnapStep;
            const gy = Math.round(rawWorld.y / activeSnapStep) * activeSnapStep;
            return { pt: { x: gx, y: gy }, snap: { point: { x: gx, y: gy }, type: 'grid' }, polarGuide: null };
          }
          return { pt: rawWorld, snap: null, polarGuide: null };
        }

        // 1. OSNAP (endpoint, midpoint, center, quadrant, intersection, perpendicular) takes top priority.
        // Always enable OSNAP during dimension point-picking so clicking a line edge/corner snaps cleanly even if OSNAP toggle is off.
        const osnapSettings = isDimPickPoint
          ? {
              ...curSettings,
              osnap: true,
              gridSnap: false,
              osnapModes: {
                endpoint: true,
                midpoint: true,
                center: true,
                quadrant: true,
                intersection: true,
                perpendicular: true,
              },
            }
          : { ...curSettings, gridSnap: false };
        const osnapHit =
          curSettings.osnap || isDimPickPoint
            ? computeSnap(
                rawWorld,
                getVisibleEntities(),
                tolWorld,
                osnapSettings,
                adaptiveGridStep,
                base
              )
            : null;
        if (osnapHit) {
          return { pt: osnapHit.point, snap: osnapHit, polarGuide: null };
        }

        // 2. Apply ORTHO / POLAR constraint (never skipped by Grid Snap!)
        const constrained = applyOrthoOrPolar(rawWorld, base, curSettings);

        // 3. Apply Grid Snap with at least 0.5 mm precision when no fixed step is chosen
        if (curSettings.gridSnap && activeSnapStep > 0) {
          let gx = Math.round(constrained.point.x / activeSnapStep) * activeSnapStep;
          let gy = Math.round(constrained.point.y / activeSnapStep) * activeSnapStep;

          // Keep strict horizontal/vertical lock when ORTHO + SNAP are both ON
          if (curSettings.ortho && base && constrained.polarGuide) {
            if (Math.abs(Math.sin(constrained.polarGuide.angleRad)) < 1e-3) {
              gy = base.y;
            } else {
              gx = base.x;
            }
          }

          return {
            pt: { x: gx, y: gy },
            snap: { point: { x: gx, y: gy }, type: 'grid' },
            polarGuide: constrained.polarGuide,
          };
        }

        return { pt: constrained.point, snap: null, polarGuide: constrained.polarGuide };
      },
      [getVisibleEntities]
    );

    const getDimLayerId = useCallback(() => {
      const curDoc = docRef.current;
      return (
        curDoc.layers.find((l) => l.name.toUpperCase().includes('DIM'))?.id ??
        curDoc.activeLayerId
      );
    }, []);

    const createAutoDimensionForLine = useCallback((p1: Point2D, p2: Point2D): CadEntity | null => {
      if (!settingsRef.current.autoDimension) return null;
      const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (len < 1e-2) return null;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const nx = -dy / len;
      const ny = dx / len;
      // Place auto dimension cleanly at 1 mm parallel to the line
      const offsetDist = 1;
      const textHeight = Math.max(0.5, Math.min(len * 0.14, 12 / vpRef.current.zoom));
      const orientation: 'aligned' | 'horizontal' | 'vertical' =
        Math.abs(dy) < 1e-3 ? 'horizontal' : Math.abs(dx) < 1e-3 ? 'vertical' : 'aligned';
      return {
        id: createId('dm'),
        layerId: getDimLayerId(),
        type: 'dimension',
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        offsetX: (p1.x + p2.x) / 2 + nx * offsetDist,
        offsetY: (p1.y + p2.y) / 2 + ny * offsetDist,
        orientation,
        textHeight,
      };
    }, [getDimLayerId]);

    const createAutoDimensionsForRect = useCallback((x: number, y: number, w: number, h: number): CadEntity[] => {
      if (!settingsRef.current.autoDimension || w < 1e-2 || h < 1e-2) return [];
      const refSize = Math.min(w, h);
      const off = 1;
      const th = Math.max(0.5, Math.min(refSize * 0.14, 12 / vpRef.current.zoom));
      const layerId = getDimLayerId();
      return [
        {
          id: createId('dm'),
          layerId,
          type: 'dimension',
          x1: x,
          y1: y + h,
          x2: x + w,
          y2: y + h,
          offsetX: x + w / 2,
          offsetY: y + h + off,
          orientation: 'horizontal',
          textHeight: th,
        },
        {
          id: createId('dm'),
          layerId,
          type: 'dimension',
          x1: x + w,
          y1: y,
          x2: x + w,
          y2: y + h,
          offsetX: x + w + off,
          offsetY: y + h / 2,
          orientation: 'vertical',
          textHeight: th,
        },
      ];
    }, [getDimLayerId]);

    const createAutoDimensionForCircle = useCallback((cx: number, cy: number, r: number, isDiameter = false): CadEntity | null => {
      if (!settingsRef.current.autoDimension || r < 1e-2) return null;
      return {
        id: createId('rd'),
        layerId: getDimLayerId(),
        type: 'radial_dim',
        cx,
        cy,
        r,
        angle: Math.PI / 4,
        isDiameter,
        textHeight: Math.max(0.5, Math.min(r * 0.2, 12 / vpRef.current.zoom)),
      };
    }, [getDimLayerId]);

    // Keep viewport zoom strictly under user control (never auto-zoom when finishing short lines/shapes)
    const focusViewIfTiny = useCallback((_cx: number, _cy: number, _worldSpan: number) => {}, []);

    const clearDynamicInput = useCallback(() => {
      dynLengthRef.current = '';
      dynAngleRef.current = '';
      dynFieldRef.current = 'length';
    }, []);

    const resolveDynamicEndpoint = useCallback((base: Point2D, fallbackCursor: Point2D): Point2D => {
      const lenStr = dynLengthRef.current.trim();
      const angStr = dynAngleRef.current.trim();
      const tool = toolRef.current;
      const ds = settingsRef.current.dimStyle;
      const dynScale =
        ds?.scaleFactor && Number.isFinite(ds.scaleFactor) && ds.scaleFactor > 0
          ? ds.scaleFactor
          : 1000 / 23;
      // Next: / Corner: / Radius: dynamic input is always entered in mm
      const typedToWorld = (typed: number) => typed / dynScale;

      // For Rectangle Dynamic Input: field 1 = Width, field 2 = Height (respects mouse quadrant!)
      if (tool === 'rect' || tool === 'hatch') {
        const signX = fallbackCursor.x >= base.x ? 1 : -1;
        const signY = fallbackCursor.y >= base.y ? 1 : -1;
        const useW =
          lenStr !== '' && Number.isFinite(Number(lenStr)) && Number(lenStr) > 0
            ? typedToWorld(Number(lenStr))
            : Math.abs(fallbackCursor.x - base.x);
        const useH =
          angStr !== '' && Number.isFinite(Number(angStr)) && Number(angStr) > 0
            ? typedToWorld(Number(angStr))
            : Math.abs(fallbackCursor.y - base.y);
        if (lenStr === '' && angStr === '') return fallbackCursor;
        return { x: base.x + signX * useW, y: base.y + signY * useH };
      }

      const fallbackLen = Math.hypot(fallbackCursor.x - base.x, fallbackCursor.y - base.y);
      const fallbackAng = Math.atan2(fallbackCursor.y - base.y, fallbackCursor.x - base.x);

      const useLen =
        lenStr !== '' && Number.isFinite(Number(lenStr)) && Number(lenStr) > 0
          ? typedToWorld(Number(lenStr))
          : fallbackLen;
      const useAng =
        angStr !== '' && Number.isFinite(Number(angStr)) ? (Number(angStr) * Math.PI) / 180 : fallbackAng;

      if (lenStr === '' && angStr === '') return fallbackCursor;
      return {
        x: base.x + useLen * Math.cos(useAng),
        y: base.y + useLen * Math.sin(useAng),
      };
    }, []);

    const refreshPreview = useCallback(
      (rawWorld: Point2D) => {
        const tool = toolRef.current;

        // Fast path: idle hover in select/pan mode needs NO snapping and NO full canvas redraw!
        if (tool === 'pan' || (tool === 'select' && !selectionBoxStartRef.current)) {
          cursorWorldRef.current = rawWorld;
          onCursorMove(rawWorld, vpRef.current.zoom);
          return;
        }

        // Fast path: while dragging a selection box, skip expensive OSNAP calculations
        if (tool === 'select' && selectionBoxStartRef.current) {
          cursorWorldRef.current = rawWorld;
          previewRef.current = {
            ...previewRef.current,
            tool,
            cursorWorld: rawWorld,
            snap: null,
            polarGuide: null,
            selectionBox: { start: selectionBoxStartRef.current, end: rawWorld },
          };
          onCursorMove(rawWorld, vpRef.current.zoom);
          scheduleRender();
          return;
        }

        const smart = computeSmartWorldPoint(rawWorld);
        const pts = pointsRef.current;
        let finalCursor = smart.pt;
        if (
          pts.length >= 1 &&
          (tool === 'line' || tool === 'polyline' || tool === 'rect' || tool === 'hatch') &&
          (dynLengthRef.current || dynAngleRef.current)
        ) {
          finalCursor = resolveDynamicEndpoint(pts[pts.length - 1], smart.pt);
        }
        cursorWorldRef.current = finalCursor;
        let ghosts: CadEntity[] = [];

        if (tool === 'offset' && offsetTargetIdRef.current) {
          const target = docRef.current.entities.find((e) => e.id === offsetTargetIdRef.current);
          if (target) {
            const off = offsetEntity(target, settingsRef.current.offsetDistance, finalCursor);
            if (off) ghosts = [{ ...off, id: 'ghost_offset' }];
          }
        } else if (pts.length >= 1 && (tool === 'move' || tool === 'copy' || tool === 'rotate' || tool === 'mirror' || tool === 'scale')) {
          ghosts = buildModifyGhosts(tool, pts, finalCursor);
        }

        previewRef.current = {
          tool,
          stage: pts.length,
          points: [...pts],
          cursorWorld: finalCursor,
          snap: smart.snap,
          polarGuide: smart.polarGuide,
          selectionBox: selectionBoxStartRef.current
            ? { start: selectionBoxStartRef.current, end: rawWorld }
            : null,
          ghostEntities: ghosts,
          dynamicLength: dynLengthRef.current,
          dynamicAngle: dynAngleRef.current,
          dynamicField: dynFieldRef.current,
          circleMode: circleModeRef.current,
          dimRadiusMode: dimRadiusModeRef.current,
        };

        onCursorMove(finalCursor, vpRef.current.zoom);
        scheduleRender();
      },
      [buildModifyGhosts, computeSmartWorldPoint, onCursorMove, resolveDynamicEndpoint, scheduleRender]
    );

    scheduleRenderRef.current = scheduleRender;

    // Reset state ONLY when activeTool actually changes (never wipe mid-draw points on callback re-creation!)
    useEffect(() => {
      pointsRef.current = [];
      selectionBoxStartRef.current = null;
      offsetTargetIdRef.current = null;
      pickFirstRef.current = null;
      activeGripRef.current = null;
      dragDrawRef.current = null;
      clearDynamicInput();
      setTextOverlay(null);
      previewRef.current = {
        ...previewRef.current,
        tool: activeTool,
        stage: 0,
        points: [],
        selectionBox: null,
        ghostEntities: [],
        polarGuide: null,
        dynamicLength: '',
        dynamicAngle: '',
        dynamicField: 'length',
        circleMode: circleModeRef.current,
        dimRadiusMode: dimRadiusModeRef.current,
      };
      updatePromptRef.current(activeTool, 0);
      scheduleRenderRef.current();
    }, [activeTool, clearDynamicInput]);

    const refreshPreviewRef = useRef(refreshPreview);
    refreshPreviewRef.current = refreshPreview;

    // Re-render and refresh active snap/ortho/polar/dyn preview immediately when drafting settings or modes change
    useEffect(() => {
      previewRef.current = {
        ...previewRef.current,
        circleMode,
        dimRadiusMode,
      };
      if (
        toolRef.current === 'circle' ||
        toolRef.current === 'dim_radius' ||
        toolRef.current === 'dim_linear' ||
        toolRef.current === 'dim_aligned'
      ) {
        updatePromptRef.current(toolRef.current, pointsRef.current.length);
      }
      if (insideRef.current && toolRef.current !== 'select' && toolRef.current !== 'pan') {
        refreshPreviewRef.current(lastRawWorldRef.current);
      } else {
        scheduleRender();
      }
    }, [settings, circleMode, dimRadiusMode, activeTool, scheduleRender]);

    // Re-render canvas when doc, selection, or viewport change
    useEffect(() => {
      scheduleRender();
    }, [doc, selectedIds, vp, scheduleRender]);

    // ResizeObserver for crisp high-DPI canvas sizing
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            sizeRef.current = { w: width, h: height };
            scheduleRender();
          }
        }
      });
      ro.observe(container);
      return () => ro.disconnect();
    }, [scheduleRender]);

    const zoomExtents = useCallback(() => {
      const { w, h } = sizeRef.current;
      const visible = getVisibleEntities();
      const bbox = getCombinedBBox(visible);
      if (!bbox) {
        // Blank canvas: 4 px per unit so a 10 cm line is clearly visible at 40 px
        setVp({ offsetX: w / 2, offsetY: h / 2, zoom: 4 });
        return;
      }
      const bw = Math.max(10, bbox.maxX - bbox.minX);
      const bh = Math.max(10, bbox.maxY - bbox.minY);
      const pad = 0.8;
      const nextZoom = Math.min((w * pad) / bw, (h * pad) / bh, 12);
      const cx = (bbox.minX + bbox.maxX) / 2;
      const cy = (bbox.minY + bbox.maxY) / 2;
      setVp({
        zoom: nextZoom,
        offsetX: w / 2 - cx * nextZoom,
        offsetY: h / 2 + cy * nextZoom,
      });
    }, [getVisibleEntities]);

    // Initial zoom-extents once container has size
    const didInitFitRef = useRef(false);
    useEffect(() => {
      if (didInitFitRef.current) return;
      const t = window.setTimeout(() => {
        didInitFitRef.current = true;
        zoomExtents();
      }, 60);
      return () => window.clearTimeout(t);
    }, [zoomExtents]);

    const zoomBy = useCallback((factor: number) => {
      const { w, h } = sizeRef.current;
      const cx = w / 2;
      const cy = h / 2;
      setVp((prev) => {
        const nextZoom = Math.max(0.02, Math.min(80, prev.zoom * factor));
        const worldCenter = screenToWorld({ x: cx, y: cy }, prev);
        return {
          zoom: nextZoom,
          offsetX: cx - worldCenter.x * nextZoom,
          offsetY: cy + worldCenter.y * nextZoom,
        };
      });
    }, []);

    const finishActive = useCallback(
      (closePolyline = false) => {
        const tool = toolRef.current;
        const pts = pointsRef.current;
        if (tool === 'polyline' && pts.length >= 2) {
          const lt = settingsRef.current.activeLineType ?? 'continuous';
          const entity: CadEntity = {
            id: createId('pl'),
            layerId: docRef.current.activeLayerId,
            type: 'polyline',
            points: [...pts],
            closed: closePolyline && pts.length >= 3,
            lineType: lt,
          };
          onCommitEntities([...docRef.current.entities, entity], closePolyline ? 'Polyline closed' : 'Polyline created');
        } else if (tool === 'spline' && pts.length >= 2) {
          const entity: CadEntity = {
            id: createId('sp'),
            layerId: docRef.current.activeLayerId,
            type: 'spline',
            points: [...pts],
          };
          onCommitEntities([...docRef.current.entities, entity], `Spline (${pts.length} pts) created`);
        } else if (tool === 'measure_area' && pts.length >= 3) {
          const res = computePolygonArea(pts);
          onLog(
            'measure',
            `Area = ${formatNumber(res.area, 2)} ${docRef.current.unit}²   Perimeter = ${formatNumber(res.perimeter, 2)} ${docRef.current.unit}`
          );
        }
        pointsRef.current = [];
        offsetTargetIdRef.current = null;
        pickFirstRef.current = null;
        dragDrawRef.current = null;
        clearDynamicInput();
        previewRef.current = {
          ...previewRef.current,
          points: [],
          stage: 0,
          ghostEntities: [],
          polarGuide: null,
          dynamicLength: '',
          dynamicAngle: '',
          dynamicField: 'length',
        };
        updatePromptForTool(tool, 0);
        scheduleRender();
      },
      [clearDynamicInput, onCommitEntities, onLog, scheduleRender, updatePromptForTool]
    );

    const cancelActive = useCallback(() => {
      pointsRef.current = [];
      selectionBoxStartRef.current = null;
      offsetTargetIdRef.current = null;
      pickFirstRef.current = null;
      activeGripRef.current = null;
      dragDrawRef.current = null;
      clearDynamicInput();
      setTextOverlay(null);
      previewRef.current = {
        ...previewRef.current,
        points: [],
        stage: 0,
        selectionBox: null,
        ghostEntities: [],
        polarGuide: null,
        dynamicLength: '',
        dynamicAngle: '',
        dynamicField: 'length',
      };
      onSelectTool('select');
      scheduleRender();
    }, [clearDynamicInput, onSelectTool, scheduleRender]);

    // Core point-picking engine used by both canvas click and command line coordinate entry
    const handlePointAction = useCallback(
      (pt: Point2D, shiftKey = false): boolean => {
        const tool = toolRef.current;
        const curDoc = docRef.current;
        const activeLayerId = curDoc.activeLayerId;
        const activeLayer = curDoc.layers.find((l) => l.id === activeLayerId);
        const tolWorld = 10 / vpRef.current.zoom;

        const guardWritable = () => {
          if (activeLayer?.locked) {
            onLog('error', `Layer "${activeLayer.name}" is locked.`);
            return false;
          }
          return true;
        };

        if (tool === 'select') {
          const hit = hitTestEntity(pt, getUnlockedVisibleEntities(), tolWorld);
          if (hit) {
            if (shiftKey) {
              const set = new Set(selectedRef.current);
              if (set.has(hit.id)) set.delete(hit.id);
              else set.add(hit.id);
              onSetSelectedIds(Array.from(set));
            } else {
              onSetSelectedIds([hit.id]);
            }
          } else if (!shiftKey) {
            onSetSelectedIds([]);
          }
          return true;
        }

        if (tool === 'line') {
          if (!guardWritable()) return false;

          if (pointsRef.current.length === 0) {
            pointsRef.current = [pt];
            clearDynamicInput();
            cursorWorldRef.current = pt;
            updatePromptForTool('line', 1);
          } else {
            const p1 = pointsRef.current[0];
            const finalPt =
              dynLengthRef.current || dynAngleRef.current ? resolveDynamicEndpoint(p1, pt) : pt;
            const len = Math.hypot(finalPt.x - p1.x, finalPt.y - p1.y);
            if (len > 1e-4) {
              const lt = settingsRef.current.activeLineType ?? 'continuous';
              const line: CadEntity = {
                id: createId('ln'),
                layerId: activeLayerId,
                type: 'line',
                x1: p1.x,
                y1: p1.y,
                x2: finalPt.x,
                y2: finalPt.y,
                lineType: lt,
              };
              const autoDim = createAutoDimensionForLine(p1, finalPt);
              const nextEntities = autoDim ? [...curDoc.entities, line, autoDim] : [...curDoc.entities, line];
              const ltSuffix = lt !== 'continuous' ? ` (${lt})` : '';
              const dsLog = settingsRef.current.dimStyle;
              const logScale =
                dsLog?.scaleFactor && Number.isFinite(dsLog.scaleFactor) && dsLog.scaleFactor > 0
                  ? dsLog.scaleFactor
                  : 1000 / 23;
              const logDiv = getUnitDivisorFromMm(curDoc.unit);
              const logFmt = resolveUnitDimFormat(curDoc.unit, dsLog);
              const logVal = (len * logScale) / logDiv;
              const logStr = logFmt.suppressTrailingZeros
                ? formatNumber(logVal, logFmt.precision)
                : Math.abs(logVal) < 1e-6
                  ? (0).toFixed(logFmt.precision)
                  : logVal.toFixed(logFmt.precision);
              onCommitEntities(nextEntities, `Line${ltSuffix} ${logStr} ${curDoc.unit}`);
              focusViewIfTiny((p1.x + finalPt.x) / 2, (p1.y + finalPt.y) / 2, len);
              // Chain continuously for multi-segment LINE drawing
              pointsRef.current = [finalPt];
              cursorWorldRef.current = finalPt;
              clearDynamicInput();
            }
          }
          previewRef.current = {
            ...previewRef.current,
            points: [...pointsRef.current],
            cursorWorld: cursorWorldRef.current,
            stage: pointsRef.current.length,
            dynamicLength: '',
            dynamicAngle: '',
            dynamicField: 'length',
          };
          scheduleRender();
          return true;
        }

        if (tool === 'polyline') {
          if (!guardWritable()) return false;
          pointsRef.current = [...pointsRef.current, pt];
          updatePromptForTool('polyline', 1);
          previewRef.current = { ...previewRef.current, points: [...pointsRef.current], stage: 1 };
          scheduleRender();
          return true;
        }

        if (tool === 'rect') {
          if (!guardWritable()) return false;

          if (pointsRef.current.length === 0) {
            pointsRef.current = [pt];
            clearDynamicInput();
            updatePromptForTool('rect', 1);
          } else {
            const p1 = pointsRef.current[0];
            const finalPt = dynLengthRef.current || dynAngleRef.current ? resolveDynamicEndpoint(p1, pt) : pt;
            const rx = Math.min(p1.x, finalPt.x);
            const ry = Math.min(p1.y, finalPt.y);
            const rw = Math.abs(finalPt.x - p1.x);
            const rh = Math.abs(finalPt.y - p1.y);
            const rect: CadEntity = {
              id: createId('rc'),
              layerId: activeLayerId,
              type: 'rect',
              x: rx,
              y: ry,
              width: rw,
              height: rh,
            };
            if (rw > 1e-4 && rh > 1e-4) {
              const dims = createAutoDimensionsForRect(rx, ry, rw, rh);
              onCommitEntities(
                [...curDoc.entities, rect, ...dims],
                `Rectangle ${formatNumber(rw, 2)}×${formatNumber(rh, 2)} ${curDoc.unit}`
              );
              focusViewIfTiny(rx + rw / 2, ry + rh / 2, Math.max(rw, rh));
            }
            pointsRef.current = [];
            clearDynamicInput();
            updatePromptForTool('rect', 0);
          }
          previewRef.current = {
            ...previewRef.current,
            points: [...pointsRef.current],
            stage: pointsRef.current.length,
            dynamicLength: '',
            dynamicAngle: '',
            dynamicField: 'length',
          };
          scheduleRender();
          return true;
        }

        if (tool === 'hatch') {
          if (!guardWritable()) return false;
          const selIdsNow = selectedRef.current;
          const preferred =
            selIdsNow.length > 0
              ? getVisibleEntities().filter((ent) => selIdsNow.includes(ent.id))
              : undefined;
          const dashStyle = settingsRef.current.hatchDashStyle ?? 'solid';
          const hatch = findEnclosedHatchBoundary(
            pt,
            getVisibleEntities(),
            activeLayerId,
            settingsRef.current.hatchPattern,
            settingsRef.current.hatchSpacing,
            preferred,
            dashStyle
          );
          if (hatch) {
            const patLabel =
              HATCH_PATTERNS.find((p) => p.id === settingsRef.current.hatchPattern)?.label ??
              settingsRef.current.hatchPattern;
            const styleNote =
              dashStyle === 'dotted'
                ? ' (Dotted)'
                : dashStyle === 'dashed'
                  ? ' (- - -)'
                  : dashStyle === 'dashdot'
                    ? ' (- · -)'
                    : '';
            const gapNote =
              settingsRef.current.hatchPattern === 'ansi31' ||
              settingsRef.current.hatchPattern === 'angle30'
                ? ` · ${settingsRef.current.hatchSpacing}mm`
                : '';
            onCommitEntities(
              [...curDoc.entities, hatch],
              `${patLabel}${styleNote}${gapNote} filled inside area`
            );
            scheduleRender();
            return true;
          }
          onLog('error', 'Click inside a rectangle or lines area to fill with hatch / concrete.');
          pointsRef.current = [];
          previewRef.current = { ...previewRef.current, points: [], stage: 0 };
          scheduleRender();
          return false;
        }

        if (tool === 'circle') {
          if (!guardWritable()) return false;

          if (pointsRef.current.length === 0) {
            pointsRef.current = [pt];
            clearDynamicInput();
            updatePromptForTool('circle', 1);
          } else {
            const p0 = pointsRef.current[0];
            const is2P = circleModeRef.current === '2p';
            const c = is2P ? { x: (p0.x + pt.x) / 2, y: (p0.y + pt.y) / 2 } : p0;
            const r = is2P ? Math.hypot(pt.x - p0.x, pt.y - p0.y) / 2 : Math.hypot(pt.x - p0.x, pt.y - p0.y);
            if (r > 1e-4) {
              const isDia = circleModeRef.current === 'diameter' || is2P;
              const circle: CadEntity = {
                id: createId('ci'),
                layerId: activeLayerId,
                type: 'circle',
                cx: c.x,
                cy: c.y,
                r,
              };
              const dim = createAutoDimensionForCircle(c.x, c.y, r, isDia);
              onCommitEntities(
                dim ? [...curDoc.entities, circle, dim] : [...curDoc.entities, circle],
                `Circle ${isDia ? `Ø${formatNumber(r * 2, 2)}` : `R${formatNumber(r, 2)}`} ${curDoc.unit}`
              );
              focusViewIfTiny(c.x, c.y, r * 2);
            }
            pointsRef.current = [];
            clearDynamicInput();
            updatePromptForTool('circle', 0);
          }
          previewRef.current = {
            ...previewRef.current,
            points: [...pointsRef.current],
            stage: pointsRef.current.length,
            dynamicLength: '',
            dynamicAngle: '',
          };
          scheduleRender();
          return true;
        }

        if (tool === 'polygon') {
          if (!guardWritable()) return false;
          if (pointsRef.current.length === 0) {
            pointsRef.current = [pt];
            updatePromptForTool('polygon', 1);
          } else {
            const c = pointsRef.current[0];
            const r = Math.hypot(pt.x - c.x, pt.y - c.y);
            if (r > 1e-4) {
              const poly: CadEntity = {
                id: createId('pg'),
                layerId: activeLayerId,
                type: 'polygon',
                cx: c.x,
                cy: c.y,
                r,
                sides: settingsRef.current.polygonSides,
                rotation: Math.atan2(pt.y - c.y, pt.x - c.x),
              };
              onCommitEntities([...curDoc.entities, poly], `Polygon (${poly.sides} sides)`);
            }
            pointsRef.current = [];
            updatePromptForTool('polygon', 0);
          }
          previewRef.current = { ...previewRef.current, points: [...pointsRef.current], stage: pointsRef.current.length };
          scheduleRender();
          return true;
        }

        if (tool === 'ellipse') {
          if (!guardWritable()) return false;
          if (pointsRef.current.length === 0) {
            pointsRef.current = [pt];
            updatePromptForTool('ellipse', 1);
          } else {
            const c = pointsRef.current[0];
            const rx = Math.abs(pt.x - c.x);
            const ry = Math.abs(pt.y - c.y);
            if (rx > 1e-4 && ry > 1e-4) {
              const el: CadEntity = {
                id: createId('el'),
                layerId: activeLayerId,
                type: 'ellipse',
                cx: c.x,
                cy: c.y,
                rx,
                ry,
                rotation: 0,
              };
              onCommitEntities([...curDoc.entities, el], 'Ellipse created');
            }
            pointsRef.current = [];
            updatePromptForTool('ellipse', 0);
          }
          previewRef.current = { ...previewRef.current, points: [...pointsRef.current], stage: pointsRef.current.length };
          scheduleRender();
          return true;
        }

        if (tool === 'arc') {
          if (!guardWritable()) return false;
          if (pointsRef.current.length < 2) {
            pointsRef.current = [...pointsRef.current, pt];
            updatePromptForTool('arc', pointsRef.current.length);
          } else {
            const arcData = arcFromThreePoints(pointsRef.current[0], pointsRef.current[1], pt);
            if (arcData) {
              const arc: CadEntity = {
                id: createId('ar'),
                layerId: activeLayerId,
                type: 'arc',
                ...arcData,
              };
              onCommitEntities([...curDoc.entities, arc], `Arc R${formatNumber(arcData.r)}`);
            } else {
              onLog('error', 'Arc points cannot be collinear.');
            }
            pointsRef.current = [];
            updatePromptForTool('arc', 0);
          }
          previewRef.current = { ...previewRef.current, points: [...pointsRef.current], stage: pointsRef.current.length };
          scheduleRender();
          return true;
        }

        if (tool === 'point') {
          if (!guardWritable()) return false;
          onCommitEntities([
            ...curDoc.entities,
            { id: createId('pt'), layerId: activeLayerId, type: 'point', x: pt.x, y: pt.y },
          ]);
          return true;
        }

        if (tool === 'text') {
          if (!guardWritable()) return false;
          const sp = worldToScreen(pt, vpRef.current);
          const smartHeight = Math.max(1, Math.round((18 / vpRef.current.zoom) * 10) / 10);
          setTextOverlay({ screen: sp, world: pt, value: '', height: smartHeight, rotationDeg: 0, mode: 'text' });
          return true;
        }

        if (tool === 'leader') {
          if (!guardWritable()) return false;
          if (pointsRef.current.length === 0) {
            pointsRef.current = [pt];
            updatePromptForTool('leader', 1);
            previewRef.current = { ...previewRef.current, points: [pt], stage: 1 };
            scheduleRender();
          } else {
            const startWorld = pointsRef.current[0];
            pointsRef.current = [];
            previewRef.current = { ...previewRef.current, points: [], stage: 0 };
            updatePromptForTool('leader', 0);
            const sp = worldToScreen(pt, vpRef.current);
            const smartHeight = Math.max(1, Math.round((14 / vpRef.current.zoom) * 10) / 10);
            setTextOverlay({ screen: sp, world: pt, value: '', height: smartHeight, mode: 'leader', startWorld });
            scheduleRender();
          }
          return true;
        }

        if (tool === 'xline' || tool === 'ray') {
          if (!guardWritable()) return false;
          if (pointsRef.current.length === 0) {
            pointsRef.current = [pt];
            updatePromptForTool(tool, 1);
          } else {
            const p1 = pointsRef.current[0];
            const dx = pt.x - p1.x;
            const dy = pt.y - p1.y;
            const len = Math.hypot(dx, dy);
            if (len > 1e-4) {
              const ent: CadEntity = {
                id: createId(tool === 'xline' ? 'xl' : 'ry'),
                layerId: activeLayerId,
                type: tool,
                x: p1.x,
                y: p1.y,
                dx: dx / len,
                dy: dy / len,
              };
              onCommitEntities([...curDoc.entities, ent], tool === 'xline' ? 'Construction line added' : 'Ray added');
            }
            pointsRef.current = [];
            updatePromptForTool(tool, 0);
          }
          previewRef.current = { ...previewRef.current, points: [...pointsRef.current], stage: pointsRef.current.length };
          scheduleRender();
          return true;
        }

        if (tool === 'spline' || tool === 'measure_area') {
          if (tool === 'spline' && !guardWritable()) return false;
          pointsRef.current = [...pointsRef.current, pt];
          updatePromptForTool(tool, 1);
          previewRef.current = { ...previewRef.current, points: [...pointsRef.current], stage: 1 };
          scheduleRender();
          return true;
        }

        if (tool === 'revcloud') {
          if (!guardWritable()) return false;
          if (pointsRef.current.length === 0) {
            pointsRef.current = [pt];
            updatePromptForTool('revcloud', 1);
          } else {
            const p1 = pointsRef.current[0];
            if (Math.abs(pt.x - p1.x) > 1e-2 && Math.abs(pt.y - p1.y) > 1e-2) {
              const rc: CadEntity = {
                id: createId('rv'),
                layerId: activeLayerId,
                type: 'polyline',
                points: buildRevcloudPoints(p1.x, p1.y, pt.x, pt.y),
                closed: true,
              };
              onCommitEntities([...curDoc.entities, rc], 'Revision cloud created');
            }
            pointsRef.current = [];
            updatePromptForTool('revcloud', 0);
          }
          previewRef.current = { ...previewRef.current, points: [...pointsRef.current], stage: pointsRef.current.length };
          scheduleRender();
          return true;
        }

        if (tool === 'block_insert') {
          if (!guardWritable()) return false;
          const items = instantiateBlock(activeBlockRef.current, pt, activeLayerId);
          onCommitEntities([...curDoc.entities, ...items], `Inserted block "${activeBlockRef.current}"`);
          return true;
        }

        if (tool === 'dim_angular') {
          if (!guardWritable()) return false;
          if (pointsRef.current.length < 2) {
            pointsRef.current = [...pointsRef.current, pt];
            updatePromptForTool('dim_angular', pointsRef.current.length);
          } else {
            const c = pointsRef.current[0];
            const p1 = pointsRef.current[1];
            const rad = Math.max(12, Math.hypot(p1.x - c.x, p1.y - c.y) * 0.65);
            const dim: CadEntity = {
              id: createId('ad'),
              layerId: getDimLayerId(),
              type: 'angular_dim',
              cx: c.x,
              cy: c.y,
              p1x: p1.x,
              p1y: p1.y,
              p2x: pt.x,
              p2y: pt.y,
              radius: rad,
              textHeight: Math.max(0.5, Math.min(rad * 0.2, 13 / vpRef.current.zoom)),
            };
            onCommitEntities([...curDoc.entities, dim], 'Angular dimension added');
            pointsRef.current = [];
            updatePromptForTool('dim_angular', 0);
          }
          previewRef.current = { ...previewRef.current, points: [...pointsRef.current], stage: pointsRef.current.length };
          scheduleRender();
          return true;
        }

        if (tool === 'dim_linear' || tool === 'dim_aligned') {
          if (!guardWritable()) return false;
          const dimMode = settingsRef.current.dimClickMode ?? '2point';
          if (pointsRef.current.length === 0) {
            // 1-click smart dimension only when dimClickMode === '1click'
            if (dimMode === '1click') {
              const rawClickHit = hitTestEntity(pt, getVisibleEntities(), tolWorld * 1.4);
              if (rawClickHit && rawClickHit.type === 'line') {
                const { x1, y1, x2, y2 } = rawClickHit;
                const dx = x2 - x1;
                const dy = y2 - y1;
                const len = Math.hypot(dx, dy);
                if (len > 1e-3) {
                  const nx = -dy / len;
                  const ny = dx / len;
                  const offDist = 1;
                  const th = Math.max(0.5, Math.min(len * 0.16, 13 / vpRef.current.zoom));
                  const orientation: 'aligned' | 'horizontal' | 'vertical' =
                    tool === 'dim_aligned'
                      ? 'aligned'
                      : Math.abs(dy) < 1e-3
                        ? 'horizontal'
                        : Math.abs(dx) < 1e-3
                          ? 'vertical'
                          : 'aligned';
                  const dim: CadEntity = {
                    id: createId('dm'),
                    layerId: getDimLayerId(),
                    type: 'dimension',
                    x1,
                    y1,
                    x2,
                    y2,
                    offsetX: (x1 + x2) / 2 + nx * offDist,
                    offsetY: (y1 + y2) / 2 + ny * offDist,
                    orientation,
                    textHeight: th,
                  };
                  onCommitEntities(
                    [...curDoc.entities, dim],
                    `Dimension ${formatNumber(len, 2)} ${curDoc.unit} added on line`
                  );
                  scheduleRender();
                  return true;
                }
              } else if (rawClickHit && rawClickHit.type === 'rect') {
                const { x, y, width: w, height: h } = rawClickHit;
                if (w > 1e-3 && h > 1e-3) {
                  const refSize = Math.min(w, h);
                  const off = 1;
                  const th = Math.max(0.5, Math.min(refSize * 0.16, 13 / vpRef.current.zoom));
                  const layerId = getDimLayerId();
                  const dims: CadEntity[] = [
                    {
                      id: createId('dm'),
                      layerId,
                      type: 'dimension',
                      x1: x,
                      y1: y + h,
                      x2: x + w,
                      y2: y + h,
                      offsetX: x + w / 2,
                      offsetY: y + h + off,
                      orientation: 'horizontal',
                      textHeight: th,
                    },
                    {
                      id: createId('dm'),
                      layerId,
                      type: 'dimension',
                      x1: x + w,
                      y1: y,
                      x2: x + w,
                      y2: y + h,
                      offsetX: x + w + off,
                      offsetY: y + h / 2,
                      orientation: 'vertical',
                      textHeight: th,
                    },
                  ];
                  onCommitEntities(
                    [...curDoc.entities, ...dims],
                    `Dimensions ${formatNumber(w, 2)}×${formatNumber(h, 2)} ${curDoc.unit} added on rectangle`
                  );
                  scheduleRender();
                  return true;
                }
              }
            }
            pointsRef.current = [pt];
            updatePromptForTool(tool, 1);
          } else if (pointsRef.current.length === 1) {
            if (dimMode === '2point') {
              const p1 = pointsRef.current[0];
              const p2 = pt;
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const len = Math.hypot(dx, dy);
              if (len > 1e-3) {
                const nx = -dy / len;
                const ny = dx / len;
                const offDist = 1;
                const th = Math.max(0.5, Math.min(Math.max(len, 1) * 0.16, 13 / vpRef.current.zoom));
                const orientation: 'aligned' | 'horizontal' | 'vertical' =
                  tool === 'dim_aligned'
                    ? 'aligned'
                    : Math.abs(dy) < 1e-3
                      ? 'horizontal'
                      : Math.abs(dx) < 1e-3
                        ? 'vertical'
                        : 'aligned';
                const dim: CadEntity = {
                  id: createId('dm'),
                  layerId: getDimLayerId(),
                  type: 'dimension',
                  x1: p1.x,
                  y1: p1.y,
                  x2: p2.x,
                  y2: p2.y,
                  offsetX: (p1.x + p2.x) / 2 + nx * offDist,
                  offsetY: (p1.y + p2.y) / 2 + ny * offDist,
                  orientation,
                  textHeight: th,
                };
                onCommitEntities(
                  [...curDoc.entities, dim],
                  `Dimension ${formatNumber(len, 2)} ${curDoc.unit} added`
                );
              }
              pointsRef.current = [];
              updatePromptForTool(tool, 0);
            } else {
              pointsRef.current = [...pointsRef.current, pt];
              updatePromptForTool(tool, 2);
            }
          } else {
            const p1 = pointsRef.current[0];
            const p2 = pointsRef.current[1];
            const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
            const dx = Math.abs(pt.x - (p1.x + p2.x) / 2);
            const dy = Math.abs(pt.y - (p1.y + p2.y) / 2);
            const orientation: 'aligned' | 'horizontal' | 'vertical' =
              tool === 'dim_aligned'
                ? 'aligned'
                : Math.abs(p2.y - p1.y) < 1e-4 ? 'horizontal' : Math.abs(p2.x - p1.x) < 1e-4 ? 'vertical' : dx > dy ? 'vertical' : 'horizontal';
            let finalOffX = pt.x;
            let finalOffY = pt.y;
            if (orientation === 'aligned' && len > 1e-4) {
              const nx = -(p2.y - p1.y) / len;
              const ny = (p2.x - p1.x) / len;
              const signed = (pt.x - p1.x) * nx + (pt.y - p1.y) * ny;
              if (Math.abs(signed) < 1) {
                const sign = signed >= 0 ? 1 : -1;
                finalOffX = (p1.x + p2.x) / 2 + nx * 1 * sign;
                finalOffY = (p1.y + p2.y) / 2 + ny * 1 * sign;
              }
            } else if (orientation === 'horizontal') {
              if (Math.abs(pt.y - p1.y) < 1) {
                finalOffY = p1.y + (pt.y >= p1.y ? 1 : -1);
              }
            } else if (orientation === 'vertical') {
              if (Math.abs(pt.x - p1.x) < 1) {
                finalOffX = p1.x + (pt.x >= p1.x ? 1 : -1);
              }
            }
            const dim: CadEntity = {
              id: createId('dm'),
              layerId: getDimLayerId(),
              type: 'dimension',
              x1: p1.x,
              y1: p1.y,
              x2: p2.x,
              y2: p2.y,
              offsetX: finalOffX,
              offsetY: finalOffY,
              orientation,
              textHeight: Math.max(0.5, Math.min(Math.max(len, 1) * 0.16, 13 / vpRef.current.zoom)),
            };
            onCommitEntities([...curDoc.entities, dim], tool === 'dim_aligned' ? 'Aligned dimension added' : 'Dimension added');
            pointsRef.current = [];
            updatePromptForTool(tool, 0);
          }
          previewRef.current = { ...previewRef.current, points: [...pointsRef.current], stage: pointsRef.current.length };
          scheduleRender();
          return true;
        }

        if (tool === 'dim_radius') {
          if (!guardWritable()) return false;
          const hit = hitTestEntity(pt, getVisibleEntities(), tolWorld * 1.4);
          if (hit && (hit.type === 'circle' || hit.type === 'arc')) {
            const ang = Math.atan2(pt.y - hit.cy, pt.x - hit.cx);
            const isDia = dimRadiusModeRef.current === 'diameter' || shiftKey;
            const dim: CadEntity = {
              id: createId('rd'),
              layerId: getDimLayerId(),
              type: 'radial_dim',
              cx: hit.cx,
              cy: hit.cy,
              r: hit.r,
              angle: ang,
              isDiameter: isDia,
              textHeight: Math.max(0.5, Math.min(hit.r * 0.25, 13 / vpRef.current.zoom)),
            };
            onCommitEntities(
              [...curDoc.entities, dim],
              isDia ? `Diameter dim Ø${formatNumber(hit.r * 2)}` : `Radial dim R${formatNumber(hit.r)}`
            );
          } else {
            onLog('info', 'Select a circle or arc to place a radial/diameter dimension.');
          }
          return true;
        }

        if (tool === 'measure') {
          if (pointsRef.current.length === 0) {
            pointsRef.current = [pt];
            updatePromptForTool('measure', 1);
          } else {
            const p1 = pointsRef.current[0];
            const dx = pt.x - p1.x;
            const dy = pt.y - p1.y;
            const d = Math.hypot(dx, dy);
            const ang = radToDeg(normalizeAngle(Math.atan2(dy, dx)));
            onLog(
              'measure',
              `Distance = ${formatNumber(d, 3)} ${curDoc.unit}   ΔX = ${formatNumber(dx, 3)}   ΔY = ${formatNumber(dy, 3)}   Angle = ${formatNumber(ang, 2)}°`
            );
            pointsRef.current = [];
            updatePromptForTool('measure', 0);
          }
          previewRef.current = { ...previewRef.current, points: [...pointsRef.current], stage: pointsRef.current.length };
          scheduleRender();
          return true;
        }

        if (tool === 'trim') {
          const hit = hitTestEntity(pt, getUnlockedVisibleEntities(), tolWorld * 1.2);
          if (!hit) return false;
          const pieces = trimEntityAtPoint(hit, pt, curDoc.entities);
          if (pieces === null) {
            onLog('info', 'No intersection found to trim on that segment.');
            return false;
          }
          const next = curDoc.entities.flatMap((e) => (e.id === hit.id ? pieces : [e]));
          onCommitEntities(next, 'Segment trimmed');
          return true;
        }

        if (tool === 'extend') {
          const hit = hitTestEntity(pt, getUnlockedVisibleEntities(), tolWorld * 1.3);
          if (!hit || hit.type !== 'line') {
            onLog('info', 'Click a line near the end you want to extend.');
            return false;
          }
          const extended = extendLineToBoundary(hit, pt, curDoc.entities);
          if (!extended) {
            onLog('info', 'No boundary found in that direction to extend to.');
            return false;
          }
          const next = curDoc.entities.map((e) => (e.id === hit.id ? extended : e));
          onCommitEntities(next, 'Line extended');
          return true;
        }

        if (tool === 'break_ent') {
          const hit = hitTestEntity(pt, getUnlockedVisibleEntities(), tolWorld * 1.3);
          if (!hit || hit.type !== 'line') {
            onLog('info', 'Click on a line segment to break it into two.');
            return false;
          }
          const pair = breakLineAtPoint(hit, pt);
          if (!pair) {
            onLog('info', 'Click closer to the middle of the line to break it.');
            return false;
          }
          const next = curDoc.entities.flatMap((e) => (e.id === hit.id ? pair : [e]));
          onCommitEntities(next, 'Line broken into 2 segments');
          return true;
        }

        if (tool === 'fillet' || tool === 'chamfer') {
          const hit = hitTestEntity(pt, getUnlockedVisibleEntities(), tolWorld * 1.4);
          if (!hit || hit.type !== 'line') {
            onLog('info', `Click a line to ${tool}.`);
            return false;
          }
          if (!pickFirstRef.current) {
            pickFirstRef.current = { id: hit.id, clickPt: pt };
            onSetSelectedIds([hit.id]);
            updatePromptForTool(tool, 1);
            return true;
          }
          const first = curDoc.entities.find((e): e is LineEntity => e.id === pickFirstRef.current?.id && e.type === 'line');
          const firstClick = pickFirstRef.current.clickPt;
          pickFirstRef.current = null;
          onSetSelectedIds([]);
          if (!first || first.id === hit.id) {
            updatePromptForTool(tool, 0);
            return false;
          }
          if (tool === 'fillet') {
            const res = filletTwoLines(first, hit, firstClick, pt, settingsRef.current.filletRadius);
            if (!res) {
              onLog('error', 'Lines are parallel — cannot fillet.');
              updatePromptForTool('fillet', 0);
              return false;
            }
            const next = curDoc.entities.map((e) =>
              e.id === first.id ? res.updated1 : e.id === hit.id ? res.updated2 : e
            );
            if (res.arc) next.push(res.arc);
            onCommitEntities(next, res.arc ? `Fillet R${settingsRef.current.filletRadius}` : 'Corner joined (R0)');
          } else {
            const res = chamferTwoLines(first, hit, firstClick, pt, settingsRef.current.chamferDistance);
            if (!res) {
              onLog('error', 'Cannot chamfer those lines with the current distance.');
              updatePromptForTool('chamfer', 0);
              return false;
            }
            const next = curDoc.entities.map((e) =>
              e.id === first.id ? res.updated1 : e.id === hit.id ? res.updated2 : e
            );
            next.push(res.bevel);
            onCommitEntities(next, `Chamfer ${settingsRef.current.chamferDistance}`);
          }
          updatePromptForTool(tool, 0);
          return true;
        }

        if (tool === 'match_prop') {
          const hit = hitTestEntity(pt, getUnlockedVisibleEntities(), tolWorld * 1.3);
          if (!hit) return false;
          if (!pickFirstRef.current) {
            pickFirstRef.current = { id: hit.id, clickPt: pt };
            onSetSelectedIds([hit.id]);
            updatePromptForTool('match_prop', 1);
            return true;
          }
          const src = curDoc.entities.find((e) => e.id === pickFirstRef.current?.id);
          if (src && hit.id !== src.id) {
            const next = curDoc.entities.map((e) =>
              e.id === hit.id
                ? { ...e, layerId: src.layerId, color: src.color, lineType: src.lineType, lineWeight: src.lineWeight }
                : e
            );
            onCommitEntities(next, 'Properties matched');
          }
          return true;
        }

        if (tool === 'offset') {
          if (!offsetTargetIdRef.current) {
            const hit = hitTestEntity(pt, getUnlockedVisibleEntities(), tolWorld * 1.2);
            if (!hit) return false;
            if (!['line', 'circle', 'arc', 'rect'].includes(hit.type)) {
              onLog('info', 'Offset supports lines, rectangles, circles, and arcs.');
              return false;
            }
            offsetTargetIdRef.current = hit.id;
            updatePromptForTool('offset', 1);
            return true;
          } else {
            const target = curDoc.entities.find((e) => e.id === offsetTargetIdRef.current);
            if (target) {
              const off = offsetEntity(target, settingsRef.current.offsetDistance, pt);
              if (off) {
                onCommitEntities([...curDoc.entities, off], `Offset by ${settingsRef.current.offsetDistance} ${curDoc.unit}`);
              } else {
                onLog('error', 'Offset distance is too large for this object.');
              }
            }
            offsetTargetIdRef.current = null;
            previewRef.current = { ...previewRef.current, ghostEntities: [] };
            updatePromptForTool('offset', 0);
            scheduleRender();
            return true;
          }
        }

        // Transform tools: move, copy, rotate, mirror, scale
        if (tool === 'move' || tool === 'copy' || tool === 'rotate' || tool === 'mirror' || tool === 'scale') {
          if (selectedRef.current.length === 0) {
            const hit = hitTestEntity(pt, getUnlockedVisibleEntities(), tolWorld);
            if (hit) {
              onSetSelectedIds([hit.id]);
              onLog('info', 'Object selected. Now specify base point.');
            }
            return true;
          }

          if (pointsRef.current.length === 0) {
            pointsRef.current = [pt];
            updatePromptForTool(tool, 1);
            previewRef.current = { ...previewRef.current, points: [pt], stage: 1 };
            scheduleRender();
            return true;
          }

          const base = pointsRef.current[0];
          const selSet = new Set(selectedRef.current);

          if (tool === 'move') {
            const dx = pt.x - base.x;
            const dy = pt.y - base.y;
            const next = curDoc.entities.map((e) => (selSet.has(e.id) ? translateEntity(e, dx, dy) : e));
            onCommitEntities(next, `Moved ${selSet.size} object(s)`);
            pointsRef.current = [];
            previewRef.current = { ...previewRef.current, points: [], ghostEntities: [], stage: 0 };
            updatePromptForTool('move', 0);
          } else if (tool === 'copy') {
            const dx = pt.x - base.x;
            const dy = pt.y - base.y;
            const copies = curDoc.entities
              .filter((e) => selSet.has(e.id))
              .map((e) => translateEntity(e, dx, dy, createId('cp')));
            onCommitEntities([...curDoc.entities, ...copies], `Copied ${copies.length} object(s)`);
          } else if (tool === 'rotate') {
            const ang = Math.atan2(pt.y - base.y, pt.x - base.x);
            const next = curDoc.entities.map((e) => (selSet.has(e.id) ? rotateEntity(e, base, ang) : e));
            onCommitEntities(next, `Rotated by ${formatNumber(radToDeg(ang), 1)}°`);
            pointsRef.current = [];
            previewRef.current = { ...previewRef.current, points: [], ghostEntities: [], stage: 0 };
            updatePromptForTool('rotate', 0);
          } else if (tool === 'mirror') {
            const mirrored = curDoc.entities
              .filter((e) => selSet.has(e.id))
              .map((e) => mirrorEntity(e, base, pt, createId('mr')));
            onCommitEntities([...curDoc.entities, ...mirrored], `Mirrored ${mirrored.length} object(s)`);
            pointsRef.current = [];
            previewRef.current = { ...previewRef.current, points: [], ghostEntities: [], stage: 0 };
            updatePromptForTool('mirror', 0);
          } else if (tool === 'scale') {
            const d = Math.hypot(pt.x - base.x, pt.y - base.y);
            const factor = Math.max(0.1, d / Math.max(20, 60 / vpRef.current.zoom));
            const next = curDoc.entities.map((e) => (selSet.has(e.id) ? scaleEntity(e, base, factor) : e));
            onCommitEntities(next, `Scaled ×${formatNumber(factor, 2)}`);
            pointsRef.current = [];
            previewRef.current = { ...previewRef.current, points: [], ghostEntities: [], stage: 0 };
            updatePromptForTool('scale', 0);
          }
          scheduleRender();
          return true;
        }

        return false;
      },
      [
        clearDynamicInput,
        createAutoDimensionForLine,
        getDimLayerId,
        getUnlockedVisibleEntities,
        getVisibleEntities,
        onCommitEntities,
        onLog,
        onSetSelectedIds,
        resolveDynamicEndpoint,
        scheduleRender,
        updatePromptForTool,
      ]
    );

    const feedDistanceOrValue = useCallback(
      (num: number): boolean => {
        const tool = toolRef.current;
        const pts = pointsRef.current;
        const curDoc = docRef.current;
        const dsFeed = settingsRef.current.dimStyle;
        const feedScale =
          dsFeed?.scaleFactor && Number.isFinite(dsFeed.scaleFactor) && dsFeed.scaleFactor > 0
            ? dsFeed.scaleFactor
            : 1000 / 23;
        const feedDiv = getUnitDivisorFromMm(curDoc.unit);
        const feedFmt = resolveUnitDimFormat(curDoc.unit, dsFeed);
        const fmtFeedLog = (v: number) =>
          feedFmt.suppressTrailingZeros
            ? formatNumber(v, feedFmt.precision)
            : Math.abs(v) < 1e-6
              ? (0).toFixed(feedFmt.precision)
              : v.toFixed(feedFmt.precision);
        if (tool === 'line' && pts.length >= 1 && num > 0) {
          const base = pts[pts.length - 1];
          const cur = cursorWorldRef.current;
          const ang = Math.hypot(cur.x - base.x, cur.y - base.y) > 1e-4 ? Math.atan2(cur.y - base.y, cur.x - base.x) : 0;
          const worldLen = num / feedScale;
          const p2 = { x: base.x + worldLen * Math.cos(ang), y: base.y + worldLen * Math.sin(ang) };
          handlePointAction(p2, false);
          return true;
        }
        if (tool === 'circle' && pts.length === 1 && num > 0) {
          const c = pts[0];
          const isDia = circleModeRef.current === 'diameter';
          const r = (isDia ? num / 2 : num) / feedScale;
          const circle: CadEntity = {
            id: createId('ci'),
            layerId: curDoc.activeLayerId,
            type: 'circle',
            cx: c.x,
            cy: c.y,
            r,
          };
          const dim = createAutoDimensionForCircle(c.x, c.y, r, isDia);
          onCommitEntities(
            dim ? [...curDoc.entities, circle, dim] : [...curDoc.entities, circle],
            `Circle ${isDia ? `Ø${fmtFeedLog((r * 2 * feedScale) / feedDiv)}` : `R${fmtFeedLog((r * feedScale) / feedDiv)}`} ${curDoc.unit}`
          );
          focusViewIfTiny(c.x, c.y, r * 2);
          pointsRef.current = [];
          clearDynamicInput();
          previewRef.current = { ...previewRef.current, points: [], stage: 0, dynamicLength: '', dynamicAngle: '' };
          updatePromptForTool('circle', 0);
          scheduleRender();
          return true;
        }
        if (tool === 'rotate' && pts.length === 1 && selectedRef.current.length > 0) {
          const rad = (num * Math.PI) / 180;
          const selSet = new Set(selectedRef.current);
          const next = curDoc.entities.map((e) => (selSet.has(e.id) ? rotateEntity(e, pts[0], rad) : e));
          onCommitEntities(next, `Rotated by ${num}°`);
          pointsRef.current = [];
          previewRef.current = { ...previewRef.current, points: [], ghostEntities: [], stage: 0 };
          updatePromptForTool('rotate', 0);
          scheduleRender();
          return true;
        }
        if (tool === 'scale' && pts.length === 1 && selectedRef.current.length > 0 && num > 0) {
          const selSet = new Set(selectedRef.current);
          const next = curDoc.entities.map((e) => (selSet.has(e.id) ? scaleEntity(e, pts[0], num) : e));
          onCommitEntities(next, `Scaled ×${num}`);
          pointsRef.current = [];
          previewRef.current = { ...previewRef.current, points: [], ghostEntities: [], stage: 0 };
          updatePromptForTool('scale', 0);
          scheduleRender();
          return true;
        }
        return false;
      },
      [clearDynamicInput, createAutoDimensionForCircle, focusViewIfTiny, handlePointAction, onCommitEntities, scheduleRender, updatePromptForTool]
    );

    const undoLastSegment = useCallback(() => {
      if (toolRef.current === 'polyline' && pointsRef.current.length > 1) {
        pointsRef.current = pointsRef.current.slice(0, -1);
        previewRef.current = { ...previewRef.current, points: [...pointsRef.current] };
        scheduleRender();
      } else if (toolRef.current === 'line' && pointsRef.current.length > 0) {
        pointsRef.current = [];
        clearDynamicInput();
        previewRef.current = { ...previewRef.current, points: [], stage: 0 };
        updatePromptForTool('line', 0);
        scheduleRender();
      }
    }, [clearDynamicInput, scheduleRender, updatePromptForTool]);

    useImperativeHandle(ref, () => ({
      zoomExtents,
      zoomBy,
      feedPoint: (pt: Point2D) => handlePointAction(pt, false),
      feedDistanceOrValue,
      finishActive,
      cancelActive,
      undoLastSegment,
      getLastPoint: () => (pointsRef.current.length ? pointsRef.current[pointsRef.current.length - 1] : null),
      getCursorWorld: () => cursorWorldRef.current,
      exportPngDataUrl: () => {
        const canvas = canvasRef.current;
        if (!canvas) return '';
        return canvas.toDataURL('image/png');
      },
    }));

    // Track Spacebar for quick Pan + direct Length/Angle typing while drawing
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
          return;
        }

        if (e.key === 'Escape') {
          setContextMenu(null);
          if (panLockRef.current) {
            e.preventDefault();
            e.stopPropagation();
            panLockRef.current = false;
            setPanLockUi(false);
            scheduleRender();
            return;
          }
        }

        if (e.code === 'Space') {
          e.preventDefault();
          spaceDownRef.current = true;
          setIsPanningUi(true);
          scheduleRender();
          return;
        }

        // Direct Dynamic Input typing when actively drawing Line, Polyline, Rect, Circle, Rotate, or Scale
        const tool = toolRef.current;
        if (
          (tool === 'line' ||
            tool === 'polyline' ||
            tool === 'rect' ||
            tool === 'hatch' ||
            tool === 'circle' ||
            tool === 'rotate' ||
            tool === 'scale') &&
          pointsRef.current.length >= 1
        ) {
          // Tab or comma switches between Length/Angle (Line) or Width/Height (Rectangle)
          if (e.key === 'Tab' || (e.key === ',' && (tool === 'rect' || tool === 'hatch'))) {
            e.preventDefault();
            e.stopPropagation();
            dynFieldRef.current = dynFieldRef.current === 'length' ? 'angle' : 'length';
            refreshPreview(lastRawWorldRef.current);
            return;
          }
          if (/^[0-9.]$/.test(e.key) || (e.key === '-' && (dynFieldRef.current === 'angle' || tool === 'rotate'))) {
            e.preventDefault();
            e.stopPropagation();
            if (dynFieldRef.current === 'length') dynLengthRef.current += e.key;
            else dynAngleRef.current += e.key;
            refreshPreview(lastRawWorldRef.current);
            return;
          }
          if (e.key === 'Backspace' && (dynLengthRef.current || dynAngleRef.current)) {
            e.preventDefault();
            e.stopPropagation();
            if (dynFieldRef.current === 'length') dynLengthRef.current = dynLengthRef.current.slice(0, -1);
            else dynAngleRef.current = dynAngleRef.current.slice(0, -1);
            refreshPreview(lastRawWorldRef.current);
            return;
          }
          if (e.key === 'Enter' && (dynLengthRef.current || dynAngleRef.current)) {
            e.preventDefault();
            e.stopPropagation();
            if ((tool === 'circle' || tool === 'rotate' || tool === 'scale') && dynLengthRef.current) {
              feedDistanceOrValue(Number(dynLengthRef.current));
              clearDynamicInput();
              return;
            }
            const base = pointsRef.current[pointsRef.current.length - 1];
            const pt = resolveDynamicEndpoint(base, cursorWorldRef.current);
            handlePointAction(pt, false);
            return;
          }
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.code === 'Space') {
          spaceDownRef.current = false;
          if (!isPanningRef.current) setIsPanningUi(false);
          scheduleRender();
        }
      };
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('keyup', onKeyUp);
      return () => {
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('keyup', onKeyUp);
      };
    }, [clearDynamicInput, feedDistanceOrValue, handlePointAction, refreshPreview, resolveDynamicEndpoint, scheduleRender]);

    const getLocalPos = (e: React.PointerEvent | React.MouseEvent | React.WheelEvent) => {
      const rect = canvasRef.current!.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const pos = getLocalPos(e);
      cursorScreenRef.current = pos;
      insideRef.current = true;

      // Capture pointer so dragging outside the canvas edge still finishes smoothly
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic events
      }

      // Right click: finish active mid-draw command, otherwise open Context Menu with Delete/Erase
      if (e.button === 2) {
        if (pointsRef.current.length > 0 || offsetTargetIdRef.current) {
          setContextMenu(null);
          finishActive(false);
          return;
        }
        const rawWorld = screenToWorld(pos, vpRef.current);
        const tolWorld = 12 / vpRef.current.zoom;
        const hit = hitTestEntity(rawWorld, getUnlockedVisibleEntities(), tolWorld);
        let targetIds: string[] = [];
        let objectLabel: string | undefined;
        if (hit) {
          if (selectedRef.current.includes(hit.id)) {
            targetIds = [...selectedRef.current];
          } else {
            onSetSelectedIds([hit.id]);
            targetIds = [hit.id];
          }
          objectLabel =
            targetIds.length === 1
              ? hit.type.replace('_', ' ').toUpperCase()
              : `${targetIds.length} objects`;
        } else if (selectedRef.current.length > 0) {
          targetIds = [...selectedRef.current];
          objectLabel = `${targetIds.length} selected`;
        }
        setContextMenu({ screen: pos, targetIds, objectLabel });
        scheduleRender();
        return;
      }

      // Left / middle click closes any open context menu
      if (contextMenu) {
        setContextMenu(null);
      }

      // Middle click, Space + Left click, Pan tool, or mid-draw Pan toggle -> Pan viewport
      if (
        e.button === 1 ||
        (e.button === 0 && (spaceDownRef.current || toolRef.current === 'pan' || panLockRef.current))
      ) {
        e.preventDefault();
        stopEdgeAutoPan();
        isPanningRef.current = true;
        setIsPanningUi(true);
        panStartRef.current = {
          sx: e.clientX,
          sy: e.clientY,
          ox: vpRef.current.offsetX,
          oy: vpRef.current.offsetY,
        };
        return;
      }

      if (e.button !== 0) return;

      // On the 2nd click of a left double-click while drawing Line/Polyline/Spline/Area, finish cleanly (no zoom, no stray micro-segment)
      const activeT = toolRef.current;
      if (
        e.detail >= 2 &&
        (activeT === 'line' || activeT === 'polyline' || activeT === 'spline' || activeT === 'measure_area')
      ) {
        e.preventDefault();
        if (pointsRef.current.length >= 1) {
          finishActive(false);
        }
        return;
      }

      const rawWorld = screenToWorld(pos, vpRef.current);

      // Check grip hit if in select mode (fast zero-filter lookup)
      if (toolRef.current === 'select' && selectedRef.current.length > 0) {
        const curDoc = docRef.current;
        const tolGrip = 9 / vpRef.current.zoom;
        const selIdsNow = selectedRef.current;
        const entities = curDoc.entities;
        const layers = curDoc.layers;
        const isLayerWritable = (layerId: string) => {
          for (let li = 0; li < layers.length; li++) {
            const l = layers[li];
            if (l.id === layerId) return l.visible && !l.locked;
          }
          return true;
        };
        const selSet = selIdsNow.length > 4 ? new Set(selIdsNow) : null;
        // Prioritize rotate handles first with a generous hit radius so small text always rotates cleanly
        for (let pass = 0; pass < 2; pass++) {
          for (let i = 0; i < entities.length; i++) {
            const ent = entities[i];
            if (selSet ? !selSet.has(ent.id) : !selIdsNow.includes(ent.id)) continue;
            if (!isLayerWritable(ent.layerId)) continue;
            const grips = getEntityGrips(ent);
            for (let gi = 0; gi < grips.length; gi++) {
              const g = grips[gi];
              const isRot = g.kind === 'rotate';
              if ((pass === 0) !== isRot) continue;
              const hitR = isRot ? 14 / vpRef.current.zoom : tolGrip;
              if (Math.hypot(rawWorld.x - g.point.x, rawWorld.y - g.point.y) <= hitR) {
                activeGripRef.current = {
                  entityId: ent.id,
                  gripId: g.gripId,
                  original: ent,
                  previewEntity: ent,
                };
                drawFrame();
                return;
              }
            }
          }
        }
      }

      // Select mode: left-click selects directly under mouse (unsnapped!) and paints selection INSTANTLY
      if (toolRef.current === 'select') {
        const tolWorld = 14 / vpRef.current.zoom;
        const curDoc = docRef.current;
        const layers = curDoc.layers;
        let hasBlocked = false;
        for (let li = 0; li < layers.length; li++) {
          if (!layers[li].visible || layers[li].locked) {
            hasBlocked = true;
            break;
          }
        }
        const candidates = hasBlocked ? getUnlockedVisibleEntities() : curDoc.entities;
        const hit = hitTestEntity(rawWorld, candidates, tolWorld);
        if (hit) {
          let nextIds: string[];
          if (e.shiftKey) {
            const set = new Set(selectedRef.current);
            if (set.has(hit.id)) set.delete(hit.id);
            else set.add(hit.id);
            nextIds = Array.from(set);
          } else {
            nextIds = [hit.id];
          }
          selectedRef.current = nextIds;
          // Paint blue selection + grips synchronously BEFORE React re-renders
          drawFrame();
          onSetSelectedIds(nextIds);
          return;
        }
        selectionBoxStartRef.current = rawWorld;
        if (!e.shiftKey && selectedRef.current.length > 0) {
          selectedRef.current = [];
          drawFrame();
          onSetSelectedIds([]);
        }
        return;
      }

      // For 1-click Dimension on a line/rect, pass unsnapped rawWorld only in '1click' mode
      if (
        settingsRef.current.dimClickMode === '1click' &&
        (toolRef.current === 'dim_linear' || toolRef.current === 'dim_aligned') &&
        pointsRef.current.length === 0
      ) {
        const hitDimTarget = hitTestEntity(rawWorld, getVisibleEntities(), 14 / vpRef.current.zoom);
        if (hitDimTarget && (hitDimTarget.type === 'line' || hitDimTarget.type === 'rect')) {
          handlePointAction(rawWorld, e.shiftKey);
          return;
        }
      }

      // For 1-click Hatch strictly inside any closed drawn boundary, always pass unsnapped rawWorld!
      if (toolRef.current === 'hatch') {
        handlePointAction(rawWorld, e.shiftKey);
        return;
      }

      const smart = computeSmartWorldPoint(rawWorld);
      const curTool = toolRef.current;

      // Remember start of drag so both click-move-click AND press-drag-release work seamlessly
      if (
        (curTool === 'line' || curTool === 'rect' || curTool === 'circle' || curTool === 'ellipse') &&
        pointsRef.current.length === 0
      ) {
        dragDrawRef.current = { tool: curTool, startScreen: pos, startWorld: smart.pt };
      } else {
        dragDrawRef.current = null;
      }

      handlePointAction(smart.pt, e.shiftKey);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const pos = getLocalPos(e);
      cursorScreenRef.current = pos;
      insideRef.current = true;

      if (isPanningRef.current) {
        const dx = e.clientX - panStartRef.current.sx;
        const dy = e.clientY - panStartRef.current.sy;
        const nextVp = {
          ...vpRef.current,
          offsetX: panStartRef.current.ox + dx,
          offsetY: panStartRef.current.oy + dy,
        };
        vpRef.current = nextVp;
        setVp(nextVp);
        return;
      }

      const rawWorld = screenToWorld(pos, vpRef.current);
      lastRawWorldRef.current = rawWorld;

      if (activeGripRef.current) {
        const isRotGrip = activeGripRef.current.gripId === 'rot';
        const smart = isRotGrip
          ? { pt: rawWorld, snap: null, polarGuide: null }
          : computeSmartWorldPoint(rawWorld);
        activeGripRef.current.previewEntity = applyGripDrag(
          activeGripRef.current.original,
          activeGripRef.current.gripId,
          smart.pt
        );
        previewRef.current = { ...previewRef.current, snap: smart.snap, polarGuide: smart.polarGuide };
        onCursorMove(smart.pt, vpRef.current.zoom);
        scheduleRender();
        return;
      }

      refreshPreview(rawWorld);

      // Gentle auto-pan when actively drawing near canvas edges (for 2x-3x oversized drawings)
      const w = sizeRef.current.w;
      const h = sizeRef.current.h;
      const edgeZone = 26;
      const nearEdge =
        pointsRef.current.length > 0 &&
        !panLockRef.current &&
        w > 120 &&
        h > 120 &&
        (pos.x < edgeZone || pos.x > w - edgeZone || pos.y < edgeZone || pos.y > h - edgeZone);
      if (nearEdge && edgePanRafRef.current === null) {
        const tick = () => {
          const cur = cursorScreenRef.current;
          const cw = sizeRef.current.w;
          const ch = sizeRef.current.h;
          if (!insideRef.current || isPanningRef.current || panLockRef.current || pointsRef.current.length === 0) {
            edgePanRafRef.current = null;
            return;
          }
          let vx = 0;
          let vy = 0;
          if (cur.x < edgeZone) vx = ((edgeZone - cur.x) / edgeZone) * 11;
          else if (cur.x > cw - edgeZone) vx = -((cur.x - (cw - edgeZone)) / edgeZone) * 11;
          if (cur.y < edgeZone) vy = ((edgeZone - cur.y) / edgeZone) * 11;
          else if (cur.y > ch - edgeZone) vy = -((cur.y - (ch - edgeZone)) / edgeZone) * 11;
          if (vx === 0 && vy === 0) {
            edgePanRafRef.current = null;
            return;
          }
          const nextVp = {
            ...vpRef.current,
            offsetX: vpRef.current.offsetX + vx,
            offsetY: vpRef.current.offsetY + vy,
          };
          vpRef.current = nextVp;
          setVp(nextVp);
          refreshPreviewRef.current(screenToWorld(cur, nextVp));
          edgePanRafRef.current = window.requestAnimationFrame(tick);
        };
        edgePanRafRef.current = window.requestAnimationFrame(tick);
      } else if (!nearEdge) {
        stopEdgeAutoPan();
      }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }

      if (isPanningRef.current) {
        isPanningRef.current = false;
        if (!spaceDownRef.current) setIsPanningUi(false);
        return;
      }

      if (activeGripRef.current) {
        const { entityId, original, previewEntity } = activeGripRef.current;
        activeGripRef.current = null;
        if (JSON.stringify(original) !== JSON.stringify(previewEntity)) {
          const next = docRef.current.entities.map((ent) => (ent.id === entityId ? previewEntity : ent));
          onCommitEntities(next, 'Grip stretch');
        }
        scheduleRender();
        return;
      }

      // Finish press-drag-release drawing if user dragged > 14px before releasing mouse/touch
      if (dragDrawRef.current) {
        const drag = dragDrawRef.current;
        dragDrawRef.current = null;
        const pos = getLocalPos(e);
        const dragDistPx = Math.hypot(pos.x - drag.startScreen.x, pos.y - drag.startScreen.y);
        if (dragDistPx > 14 && pointsRef.current.length === 1 && toolRef.current === drag.tool) {
          const smart = computeSmartWorldPoint(screenToWorld(pos, vpRef.current));
          handlePointAction(smart.pt, e.shiftKey);
          // For single drag-line, end chain cleanly so user sees their drawn line & dimension right away
          if (drag.tool === 'line') {
            pointsRef.current = [];
            previewRef.current = {
              ...previewRef.current,
              points: [],
              stage: 0,
              polarGuide: null,
              dynamicLength: '',
              dynamicAngle: '',
            };
            updatePromptForTool('line', 0);
            scheduleRender();
          }
          return;
        }
      }

      if (selectionBoxStartRef.current) {
        const start = selectionBoxStartRef.current;
        const end = screenToWorld(getLocalPos(e), vpRef.current);
        selectionBoxStartRef.current = null;
        previewRef.current = { ...previewRef.current, selectionBox: null };

        if (Math.hypot(end.x - start.x, end.y - start.y) > 2 / vpRef.current.zoom) {
          const isWindow = end.x >= start.x; // Left->Right = Blue Window, Right->Left = Green Crossing
          const box = {
            minX: Math.min(start.x, end.x),
            maxX: Math.max(start.x, end.x),
            minY: Math.min(start.y, end.y),
            maxY: Math.max(start.y, end.y),
          };
          const hits = getUnlockedVisibleEntities()
            .filter((ent) => (isWindow ? isEntityInsideBox(ent, box) : doesEntityCrossBox(ent, box)))
            .map((ent) => ent.id);
          const nextIds = e.shiftKey
            ? Array.from(new Set([...selectedRef.current, ...hits]))
            : hits;
          const prevLen = selectedRef.current.length;
          selectedRef.current = nextIds;
          drawFrame();
          if (nextIds.length > 0 || prevLen > 0) {
            onSetSelectedIds(nextIds);
          }
        } else {
          drawFrame();
        }
      }
    };

    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      if (contextMenu) setContextMenu(null);
      const pos = getLocalPos(e);
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      setVp((prev) => {
        const nextZoom = Math.max(0.005, Math.min(500, prev.zoom * factor));
        const worldAtCursor = screenToWorld(pos, prev);
        const next = {
          zoom: nextZoom,
          offsetX: pos.x - worldAtCursor.x * nextZoom,
          offsetY: pos.y + worldAtCursor.y * nextZoom,
        };
        vpRef.current = next;
        return next;
      });
    };

    const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.button === 1) {
        zoomExtents();
        return;
      }

      const t = toolRef.current;
      // Left double-click finishes/commits active Line, Polyline, Spline, or Area measurement without changing screen zoom
      if (t === 'polyline' || t === 'line' || t === 'spline' || t === 'measure_area') {
        if (pointsRef.current.length >= 1) {
          finishActive(false);
        }
        return;
      }

      // Double-click on existing text, leader, or dimension in Select mode to edit inline
      const pos = getLocalPos(e);
      const rawWorld = screenToWorld(pos, vpRef.current);
      const tolWorld = 14 / vpRef.current.zoom;
      const hit = hitTestEntity(rawWorld, getUnlockedVisibleEntities(), tolWorld);
      if (hit && t === 'select') {
        if (hit.type === 'text') {
          const degNorm = Math.round(((radToDeg(hit.rotation) % 360) + 360) % 360);
          setTextOverlay({
            screen: pos,
            world: { x: hit.x, y: hit.y },
            value: hit.text,
            height: hit.height,
            rotationDeg: degNorm,
            color: hit.color,
            mode: 'text',
            editEntityId: hit.id,
          });
          return;
        }
        if (hit.type === 'leader') {
          setTextOverlay({
            screen: pos,
            world: { x: hit.x2, y: hit.y2 },
            value: hit.text,
            height: hit.textHeight,
            color: hit.color,
            mode: 'leader',
            editEntityId: hit.id,
            startWorld: { x: hit.x1, y: hit.y1 },
          });
          return;
        }
        if (hit.type === 'dimension') {
          setTextOverlay({
            screen: pos,
            world: { x: hit.offsetX, y: hit.offsetY },
            value: hit.textOverride ?? '',
            height: hit.textHeight,
            color: hit.color,
            mode: 'dim_override',
            editEntityId: hit.id,
          });
          return;
        }
        if (hit.type === 'line') {
          const len = Math.hypot(hit.x2 - hit.x1, hit.y2 - hit.y1);
          onSetSelectedIds([hit.id]);
          onLog('info', `Selected line — Length: ${formatNumber(len, 2)} ${docRef.current.unit}`);
        }
      }
    };

    const commitTextOverlay = () => {
      if (!textOverlay) return;
      const val = textOverlay.value.trim();
      const safeHeight = Math.max(0.5, Number.isFinite(textOverlay.height) ? textOverlay.height : 12);

      const safeRotDeg =
        typeof textOverlay.rotationDeg === 'number' && Number.isFinite(textOverlay.rotationDeg)
          ? ((textOverlay.rotationDeg % 360) + 360) % 360
          : 0;
      const safeRotRad = degToRad(safeRotDeg);

      if (textOverlay.editEntityId) {
        const targetId = textOverlay.editEntityId;
        const nextEntities = docRef.current.entities.map((ent) => {
          if (ent.id !== targetId) return ent;
          if (ent.type === 'text' && val) {
            return {
              ...ent,
              text: val,
              height: safeHeight,
              rotation: safeRotRad,
              ...(textOverlay.color ? { color: textOverlay.color } : {}),
            };
          }
          if (ent.type === 'leader' && val) {
            return { ...ent, text: val, textHeight: safeHeight, ...(textOverlay.color ? { color: textOverlay.color } : {}) };
          }
          if (ent.type === 'dimension') {
            return {
              ...ent,
              textOverride: val || undefined,
              textHeight: safeHeight,
              ...(textOverlay.color ? { color: textOverlay.color } : {}),
            };
          }
          return ent;
        });
        onCommitEntities(nextEntities, 'Label updated');
        setTextOverlay(null);
        return;
      }

      if (val) {
        if (textOverlay.mode === 'leader' && textOverlay.startWorld) {
          const ent: CadEntity = {
            id: createId('ld'),
            layerId: docRef.current.activeLayerId,
            type: 'leader',
            x1: textOverlay.startWorld.x,
            y1: textOverlay.startWorld.y,
            x2: textOverlay.world.x,
            y2: textOverlay.world.y,
            text: val,
            textHeight: safeHeight,
            ...(textOverlay.color ? { color: textOverlay.color } : {}),
          };
          onCommitEntities([...docRef.current.entities, ent], `Leader "${val}" added`);
        } else {
          const ent: CadEntity = {
            id: createId('tx'),
            layerId: docRef.current.activeLayerId,
            type: 'text',
            x: textOverlay.world.x,
            y: textOverlay.world.y,
            text: val,
            height: safeHeight,
            rotation: safeRotRad,
            align: 'left',
            ...(textOverlay.color ? { color: textOverlay.color } : {}),
          };
          onCommitEntities([...docRef.current.entities, ent], `Text "${val}" added${safeRotDeg ? ` (${Math.round(safeRotDeg)}°)` : ''}`);
        }
      }
      setTextOverlay(null);
      if (toolRef.current === 'text' || toolRef.current === 'leader') {
        onSelectTool('select');
      }
    };

    const cursorClass = isPanningUi
      ? 'cad-canvas-panning'
      : activeTool === 'pan' || panLockUi
        ? 'cad-canvas-pan'
        : 'cad-canvas-crosshair';

    return (
      <div
        ref={containerRef}
        className={`relative flex-1 min-w-0 min-h-0 overflow-hidden ${settings.paperLight ? 'bg-[#F8FAFC]' : 'bg-[#212830]'}`}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas
          ref={canvasRef}
          className={`block w-full h-full touch-none ${cursorClass}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerEnter={() => {
            insideRef.current = true;
            scheduleRender();
          }}
          onPointerLeave={() => {
            insideRef.current = false;
            stopEdgeAutoPan();
            scheduleRender();
          }}
          onWheel={handleWheel}
          onDoubleClick={handleDoubleClick}
        />

        {/* Viewport Controls (top-left) */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-2 left-2.5 z-10 flex items-center gap-0.5 text-[10.5px] font-medium select-none"
        >
          <button
            type="button"
            onClick={zoomExtents}
            title="Zoom Extents (Z)"
            className={`px-1.5 py-0.5 rounded-[2px] cursor-pointer transition-colors ${
              settings.paperLight
                ? 'text-[#334155] hover:bg-black/10'
                : 'text-[#CBD5E1] hover:bg-white/10'
            }`}
          >
            [-]
          </button>
          <button
            type="button"
            onClick={zoomExtents}
            title="Top View — Click to Fit Extents"
            className={`px-1.5 py-0.5 rounded-[2px] cursor-pointer transition-colors ${
              settings.paperLight
                ? 'text-[#0F172A] hover:bg-black/10'
                : 'text-[#E2E8F0] hover:bg-white/10'
            }`}
          >
            [Top]
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ paperLight: !settings.paperLight })}
            title="Toggle Visual Background (Model Dark / Paper Light)"
            className={`px-1.5 py-0.5 rounded-[2px] cursor-pointer transition-colors ${
              settings.paperLight
                ? 'text-[#0F172A] hover:bg-black/10'
                : 'text-[#E2E8F0] hover:bg-white/10'
            }`}
          >
            [2D Wireframe]
          </button>
          <span
            className={`mx-1 h-3.5 w-[1px] ${
              settings.paperLight ? 'bg-[#94A3B8]/60' : 'bg-[#475569]'
            }`}
          />
          <button
            type="button"
            onClick={() => {
              if (activeTool === 'pan' && !panLockRef.current) {
                onSelectTool('select');
                return;
              }
              const next = !panLockRef.current;
              panLockRef.current = next;
              setPanLockUi(next);
              if (next) {
                stopEdgeAutoPan();
              } else if (activeTool === 'pan') {
                onSelectTool('select');
              }
            }}
            title="Pan Screen with Left-Click Drag (also available via Right-Click menu)"
            className={`flex items-center gap-1 px-2 py-0.5 rounded-[2px] border cursor-pointer transition-colors ${
              panLockUi || activeTool === 'pan'
                ? 'bg-[#0284C7] border-[#38BDF8] text-white font-semibold shadow-sm'
                : settings.paperLight
                  ? 'bg-white/85 border-[#CBD5E1] text-[#0F172A] hover:bg-[#E2E8F0]'
                  : 'bg-[#2B333E]/90 border-[#4A5568] text-[#E2E8F0] hover:bg-[#3A4656]'
            }`}
          >
            <Hand className="w-3 h-3" />
            <span>Pan (Drag)</span>
          </button>
          {panLockUi && (
            <span className="ml-1.5 px-2 py-0.5 rounded-[2px] bg-[#0F172A]/85 border border-[#38BDF8]/50 text-[#7DD3FC] text-[10px] font-mono">
              Left-drag to move screen • Esc / Right-Click to exit
            </span>
          )}
        </div>

        {/* Orientation Compass Widget (top-right) */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-3 right-4 z-10 flex flex-col items-center select-none"
          title="View Compass — Click TOP to Zoom Extents"
        >
          <div className="relative w-[68px] h-[68px] flex items-center justify-center">
            {/* Outer compass ring */}
            <div
              className={`absolute inset-0 rounded-full border ${
                settings.paperLight ? 'border-[#64748B]/45' : 'border-[#94A3B8]/35'
              }`}
            />
            <span className={`absolute -top-1 text-[9px] font-bold ${settings.paperLight ? 'text-[#334155]' : 'text-[#94A3B8]'}`}>
              N
            </span>
            <span className={`absolute -bottom-1 text-[9px] font-bold ${settings.paperLight ? 'text-[#334155]' : 'text-[#94A3B8]'}`}>
              S
            </span>
            <span className={`absolute -left-0.5 text-[9px] font-bold ${settings.paperLight ? 'text-[#334155]' : 'text-[#94A3B8]'}`}>
              W
            </span>
            <span className={`absolute -right-0.5 text-[9px] font-bold ${settings.paperLight ? 'text-[#334155]' : 'text-[#94A3B8]'}`}>
              E
            </span>
            {/* Center TOP cube face */}
            <button
              type="button"
              onClick={zoomExtents}
              className={`w-[38px] h-[38px] border text-[10px] font-semibold tracking-wider flex items-center justify-center cursor-pointer transition-colors shadow ${
                settings.paperLight
                  ? 'bg-[#E2E8F0]/90 hover:bg-[#CBD5E1] border-[#64748B] text-[#0F172A]'
                  : 'bg-[#475264]/80 hover:bg-[#59687F] border-[#8B98AA] text-[#E6EAF0]'
              }`}
            >
              TOP
            </button>
          </div>
          <span className={`text-[8.5px] tracking-widest mt-0.5 ${settings.paperLight ? 'text-[#475569]' : 'text-[#94A3B8]'}`}>
            WCS
          </span>
        </div>

        {/* Right-Click Context Menu */}
        {contextMenu && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              left: Math.min(Math.max(6, contextMenu.screen.x), Math.max(6, sizeRef.current.w - 258)),
              top: Math.min(Math.max(6, contextMenu.screen.y), Math.max(6, sizeRef.current.h - 420)),
            }}
            className="absolute z-40 w-[250px] bg-[#2D3540] border border-[#5A677A] shadow-2xl py-1 text-[11.5px] text-[#E6EAF0] select-none rounded-[2px]"
          >
            <button
              type="button"
              onClick={() => {
                if (panLockRef.current || activeTool === 'pan') {
                  panLockRef.current = false;
                  setPanLockUi(false);
                  if (activeTool === 'pan') onSelectTool('select');
                } else {
                  panLockRef.current = true;
                  setPanLockUi(true);
                  stopEdgeAutoPan();
                }
                setContextMenu(null);
              }}
              className={`w-full px-2.5 py-1.5 flex items-center justify-between font-semibold cursor-pointer ${
                panLockUi || activeTool === 'pan'
                  ? 'bg-[#0284C7] hover:bg-[#0369A1] text-white'
                  : 'bg-[#0EA5E9]/15 hover:bg-[#0284C7] text-[#7DD3FC] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Hand className="w-3.5 h-3.5" />
                <span>{panLockUi || activeTool === 'pan' ? 'Exit Pan (Select Mode)' : 'Pan (Move Screen)'}</span>
              </span>
              <span className="font-mono text-[10px] opacity-85">P</span>
            </button>
            <div className="my-1 border-t border-[#3F4A5B]" />
            {contextMenu.targetIds.length > 0 && (
              <>
                <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-[#94A3B8] border-b border-[#3F4A5B]">
                  {contextMenu.objectLabel}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const idSet = new Set(contextMenu.targetIds);
                    const nextEntities = docRef.current.entities.filter((ent) => !idSet.has(ent.id));
                    onCommitEntities(nextEntities, `Deleted ${idSet.size} object(s).`);
                    onSetSelectedIds([]);
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between bg-[#DC2626]/20 hover:bg-[#DC2626] hover:text-white text-[#FCA5A5] font-semibold cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </span>
                  <span className="font-mono text-[10px] opacity-80">Del</span>
                </button>
                <div className="px-2.5 py-2 border-y border-[#3F4A5B]">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] text-[#94A3B8]">Color ({CAD_COLORS.length})</span>
                    <input
                      type="color"
                      defaultValue="#38BDF8"
                      onChange={(e) => {
                        const hex = e.target.value;
                        const idSet = new Set(contextMenu.targetIds);
                        const nextEntities = docRef.current.entities.map((ent) =>
                          idSet.has(ent.id) ? { ...ent, color: hex } : ent
                        );
                        onCommitEntities(nextEntities, `Color set to ${hex.toUpperCase()}`);
                      }}
                      title="Custom color"
                      className="w-6 h-4 p-0 border border-[#64748B] rounded-[2px] bg-transparent cursor-pointer"
                    />
                  </div>
                  <div className="grid grid-cols-8 gap-1.5">
                    {CAD_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => {
                          const idSet = new Set(contextMenu.targetIds);
                          const nextEntities = docRef.current.entities.map((ent) =>
                            idSet.has(ent.id) ? { ...ent, color: c.hex } : ent
                          );
                          onCommitEntities(nextEntities, `Color set to ${c.name} (${c.hex})`);
                          setContextMenu(null);
                        }}
                        style={{ backgroundColor: c.hex, minWidth: '4mm' }}
                        title={`${c.name} (${c.hex})`}
                        className="w-full h-[16px] rounded-[2px] border border-[#64748B] hover:border-white hover:scale-105 cursor-pointer transition-transform"
                      />
                    ))}
                  </div>
                </div>
                <div className="my-1 border-t border-[#3F4A5B]" />
                <button
                  type="button"
                  onClick={() => {
                    onSelectTool('move');
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span>Move</span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">M</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTool('copy');
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span>Copy Selection</span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">CO</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTool('rotate');
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span>Rotate</span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">RO</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTool('mirror');
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span>Mirror</span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">MI</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTool('scale');
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span>Scale</span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">SC</span>
                </button>
                <div className="my-1 border-t border-[#3F4A5B]" />
                <button
                  type="button"
                  onClick={() => {
                    onSetSelectedIds([]);
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
                >
                  <span>Deselect All</span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">Esc</span>
                </button>
                <div className="my-1 border-t border-[#3F4A5B]" />
              </>
            )}

            <button
              type="button"
              disabled={!canUndo}
              onClick={() => {
                onUndo();
                setContextMenu(null);
              }}
              className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] disabled:opacity-40 disabled:pointer-events-none text-left cursor-pointer"
            >
              <span>Undo</span>
              <span className="font-mono text-[10px] text-[#94A3B8]">Ctrl+Z</span>
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={() => {
                onRedo();
                setContextMenu(null);
              }}
              className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] disabled:opacity-40 disabled:pointer-events-none text-left cursor-pointer"
            >
              <span>Redo</span>
              <span className="font-mono text-[10px] text-[#94A3B8]">Ctrl+Y</span>
            </button>
            <div className="my-1 border-t border-[#3F4A5B]" />
            <button
              type="button"
              onClick={() => {
                zoomExtents();
                setContextMenu(null);
              }}
              className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
            >
              <span>Zoom Extents</span>
              <span className="font-mono text-[10px] text-[#94A3B8]">Z</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onSetSelectedIds(docRef.current.entities.map((ent) => ent.id));
                setContextMenu(null);
              }}
              className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
            >
              <span>Select All</span>
              <span className="font-mono text-[10px] text-[#94A3B8]">Ctrl+A</span>
            </button>
            <button
              type="button"
              disabled={docRef.current.entities.length === 0}
              onClick={() => {
                const count = docRef.current.entities.length;
                onCommitEntities([], `Cleared screen (${count} object(s) deleted).`);
                onSetSelectedIds([]);
                setContextMenu(null);
              }}
              className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[#DC2626] text-[#FCA5A5] hover:text-white disabled:opacity-40 disabled:pointer-events-none text-left cursor-pointer"
            >
              <span>Clear Screen / Delete All</span>
              <span className="font-mono text-[10px] opacity-80">Ctrl+Z</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenProperties();
                setContextMenu(null);
              }}
              className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[#2C4B72] text-left cursor-pointer"
            >
              <span>Properties</span>
              <span className="font-mono text-[10px] text-[#94A3B8]">Ctrl+1</span>
            </button>
          </div>
        )}

        {/* Inline floating Text / Leader / Dimension label input */}
        {textOverlay && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute z-40 flex flex-wrap items-center gap-1.5 max-w-[92vw] bg-[#1B2129] border border-[#0EA5E9] rounded-[3px] shadow-2xl p-1.5"
            style={{
              left: Math.min(Math.max(8, textOverlay.screen.x), Math.max(8, sizeRef.current.w - 480)),
              top: Math.min(Math.max(8, textOverlay.screen.y + 42), Math.max(8, sizeRef.current.h - 92)),
            }}
          >
            <input
              ref={textInputRef}
              type="text"
              autoFocus
              value={textOverlay.value}
              placeholder={
                textOverlay.mode === 'leader'
                  ? 'Type leader note...'
                  : textOverlay.mode === 'dim_override'
                    ? 'Custom dim label (empty=auto)...'
                    : 'Type text here...'
              }
              onChange={(e) => setTextOverlay({ ...textOverlay, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitTextOverlay();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setTextOverlay(null);
                  if (toolRef.current === 'text' || toolRef.current === 'leader') {
                    onSelectTool('select');
                  }
                }
              }}
              className="bg-[#0F1318] border border-[#334155] focus:border-[#38BDF8] text-[12.5px] font-mono text-white px-2 py-1 rounded-[2px] focus:outline-none w-48 select-text"
            />
            <label className="flex items-center gap-1 text-[10px] text-[#94A3B8]" title="Text height">
              <span>Size</span>
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={textOverlay.height}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n)) setTextOverlay({ ...textOverlay, height: n });
                }}
                className="w-12 bg-[#0F1318] border border-[#334155] rounded-[2px] px-1 py-1 text-[11px] font-mono text-white focus:outline-none"
              />
            </label>
            {textOverlay.mode === 'text' && (
              <div className="flex items-center gap-1" title="Rotate text in 1° steps (0°–359°)">
                <span className="text-[10px] text-[#94A3B8]">Angle</span>
                <button
                  type="button"
                  title="Rotate -1°"
                  onClick={() => {
                    const cur = Math.round(textOverlay.rotationDeg ?? 0);
                    setTextOverlay({ ...textOverlay, rotationDeg: (((cur - 1) % 360) + 360) % 360 });
                  }}
                  className="px-1 py-0.5 rounded-[2px] text-[10px] font-mono bg-[#0F1318] border border-[#334155] text-[#CBD5E1] hover:border-[#38BDF8] cursor-pointer"
                >
                  −1°
                </button>
                <input
                  type="number"
                  min={0}
                  max={359}
                  step={1}
                  value={Math.round((((textOverlay.rotationDeg ?? 0) % 360) + 360) % 360) % 360}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (Number.isFinite(n)) setTextOverlay({ ...textOverlay, rotationDeg: ((Math.round(n) % 360) + 360) % 360 });
                  }}
                  className="w-12 bg-[#0F1318] border border-[#334155] rounded-[2px] px-1 py-1 text-[11px] font-mono text-white text-center focus:outline-none"
                />
                <button
                  type="button"
                  title="Rotate +1°"
                  onClick={() => {
                    const cur = Math.round(textOverlay.rotationDeg ?? 0);
                    setTextOverlay({ ...textOverlay, rotationDeg: (((cur + 1) % 360) + 360) % 360 });
                  }}
                  className="px-1 py-0.5 rounded-[2px] text-[10px] font-mono bg-[#0F1318] border border-[#334155] text-[#CBD5E1] hover:border-[#38BDF8] cursor-pointer"
                >
                  +1°
                </button>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={1}
                  value={Math.round((((textOverlay.rotationDeg ?? 0) % 360) + 360) % 360) % 360}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (Number.isFinite(n)) setTextOverlay({ ...textOverlay, rotationDeg: n % 360 });
                  }}
                  title="Drag to rotate text smoothly (1°–360°)"
                  className="w-24 accent-[#22C55E] cursor-pointer"
                />
                {[0, 90, 180, 270].map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => setTextOverlay({ ...textOverlay, rotationDeg: deg })}
                    className={`px-1 py-0.5 rounded-[2px] text-[10px] font-mono border cursor-pointer ${
                      Math.round((((textOverlay.rotationDeg ?? 0) % 360) + 360) % 360) % 360 === deg
                        ? 'bg-[#0EA5E9] border-[#38BDF8] text-white'
                        : 'bg-[#0F1318] border-[#334155] text-[#CBD5E1] hover:border-[#38BDF8]'
                    }`}
                  >
                    {deg}°
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center gap-1.5" title={`Text color (${CAD_COLORS.length} colors)`}>
              <div className="grid grid-cols-10 gap-1">
                {CAD_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setTextOverlay({ ...textOverlay, color: c.hex })}
                    style={{ backgroundColor: c.hex, minWidth: '4mm' }}
                    title={`${c.name} (${c.hex})`}
                    className={`w-[20px] h-[14px] rounded-[2px] border cursor-pointer transition-transform ${
                      textOverlay.color?.toLowerCase() === c.hex.toLowerCase()
                        ? 'border-white ring-2 ring-[#38BDF8] scale-105 z-10'
                        : 'border-[#475569] hover:border-white hover:scale-105'
                    }`}
                  />
                ))}
              </div>
              <input
                type="color"
                value={textOverlay.color ?? '#FFFFFF'}
                onChange={(e) => setTextOverlay({ ...textOverlay, color: e.target.value })}
                title="Custom text color"
                className="w-6 h-[68px] p-0 border border-[#475569] rounded-[2px] bg-transparent cursor-pointer shrink-0"
              />
            </div>
            <button
              type="button"
              onClick={commitTextOverlay}
              className="px-2.5 py-1 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[11px] font-semibold cursor-pointer"
            >
              OK
            </button>
            <button
              type="button"
              onClick={() => {
                setTextOverlay(null);
                if (toolRef.current === 'text' || toolRef.current === 'leader') {
                  onSelectTool('select');
                }
              }}
              title="Cancel (Esc)"
              className="p-1 rounded-[2px] text-[#94A3B8] hover:text-white hover:bg-[#334155] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  }
  )
);

CadCanvas.displayName = 'CadCanvas';
