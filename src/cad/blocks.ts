import { createId } from './geometry';
import type { BlockId, CadEntity, Point2D } from './types';

export interface CadBlockDef {
  id: BlockId;
  label: string;
  desc: string;
  category: 'Arch' | 'Furniture' | 'Symbol';
}

export const CAD_BLOCKS: CadBlockDef[] = [
  { id: 'door_single', label: 'Door', desc: 'Single swing door 90', category: 'Arch' },
  { id: 'door_double', label: 'Double Door', desc: 'Double swing door 160', category: 'Arch' },
  { id: 'window', label: 'Window', desc: 'Wall window 120', category: 'Arch' },
  { id: 'bed', label: 'Double Bed', desc: 'Bedroom bed 160×200', category: 'Furniture' },
  { id: 'sofa', label: 'Sofa 3-Seat', desc: 'Living sofa 200×80', category: 'Furniture' },
  { id: 'sink', label: 'Sink', desc: 'Kitchen/bath sink 60×45', category: 'Furniture' },
  { id: 'north_arrow', label: 'North Arrow', desc: 'Drawing orientation symbol', category: 'Symbol' },
  { id: 'title_block', label: 'Title Block', desc: 'Drawing sheet border & title', category: 'Symbol' },
];

export function instantiateBlock(blockId: BlockId, origin: Point2D, layerId: string): CadEntity[] {
  const { x, y } = origin;
  const base = { layerId };

  switch (blockId) {
    case 'door_single':
      return [
        { ...base, id: createId('ln'), type: 'line', x1: x, y1: y, x2: x, y2: y + 90 },
        { ...base, id: createId('ar'), type: 'arc', cx: x, cy: y, r: 90, startAngle: 0, endAngle: Math.PI / 2 },
        { ...base, id: createId('ln'), type: 'line', x1: x, y1: y, x2: x + 90, y2: y, lineType: 'dashed' },
      ];
    case 'door_double':
      return [
        { ...base, id: createId('ln'), type: 'line', x1: x, y1: y, x2: x, y2: y + 80 },
        { ...base, id: createId('ln'), type: 'line', x1: x + 160, y1: y, x2: x + 160, y2: y + 80 },
        { ...base, id: createId('ar'), type: 'arc', cx: x, cy: y, r: 80, startAngle: 0, endAngle: Math.PI / 2 },
        { ...base, id: createId('ar'), type: 'arc', cx: x + 160, cy: y, r: 80, startAngle: Math.PI / 2, endAngle: Math.PI },
      ];
    case 'window':
      return [
        { ...base, id: createId('rc'), type: 'rect', x, y, width: 120, height: 16 },
        { ...base, id: createId('ln'), type: 'line', x1: x, y1: y + 8, x2: x + 120, y2: y + 8 },
        { ...base, id: createId('ln'), type: 'line', x1: x, y1: y + 5, x2: x + 120, y2: y + 5 },
        { ...base, id: createId('ln'), type: 'line', x1: x, y1: y + 11, x2: x + 120, y2: y + 11 },
      ];
    case 'bed':
      return [
        { ...base, id: createId('rc'), type: 'rect', x, y, width: 160, height: 200 },
        { ...base, id: createId('rc'), type: 'rect', x: x + 12, y: y + 150, width: 60, height: 36 },
        { ...base, id: createId('rc'), type: 'rect', x: x + 88, y: y + 150, width: 60, height: 36 },
        { ...base, id: createId('ln'), type: 'line', x1: x, y1: y + 132, x2: x + 160, y2: y + 132 },
        { ...base, id: createId('tx'), type: 'text', x: x + 80, y: y + 60, text: 'BED', height: 14, rotation: 0, align: 'center' },
      ];
    case 'sofa':
      return [
        { ...base, id: createId('rc'), type: 'rect', x, y, width: 200, height: 80 },
        { ...base, id: createId('rc'), type: 'rect', x, y: y + 60, width: 200, height: 20 },
        { ...base, id: createId('rc'), type: 'rect', x, y, width: 20, height: 60 },
        { ...base, id: createId('rc'), type: 'rect', x: x + 180, y, width: 20, height: 60 },
        { ...base, id: createId('ln'), type: 'line', x1: x + 73, y1: y, x2: x + 73, y2: y + 60 },
        { ...base, id: createId('ln'), type: 'line', x1: x + 127, y1: y, x2: x + 127, y2: y + 60 },
      ];
    case 'sink':
      return [
        { ...base, id: createId('rc'), type: 'rect', x, y, width: 60, height: 45 },
        { ...base, id: createId('rc'), type: 'rect', x: x + 6, y: y + 6, width: 48, height: 33 },
        { ...base, id: createId('ci'), type: 'circle', cx: x + 30, cy: y + 22.5, r: 4 },
        { ...base, id: createId('ci'), type: 'circle', cx: x + 30, cy: y + 36, r: 2.5 },
      ];
    case 'north_arrow':
      return [
        { ...base, id: createId('ci'), type: 'circle', cx: x, cy: y, r: 28 },
        {
          ...base,
          id: createId('pl'),
          type: 'polyline',
          points: [
            { x, y: y + 36 },
            { x: x - 11, y: y - 16 },
            { x, y: y - 6 },
            { x: x + 11, y: y - 16 },
          ],
          closed: true,
        },
        { ...base, id: createId('tx'), type: 'text', x, y: y + 44, text: 'N', height: 18, rotation: 0, align: 'center' },
      ];
    case 'title_block':
      return [
        { ...base, id: createId('rc'), type: 'rect', x, y, width: 420, height: 297 },
        { ...base, id: createId('rc'), type: 'rect', x: x + 10, y: y + 10, width: 400, height: 277 },
        { ...base, id: createId('rc'), type: 'rect', x: x + 250, y: y + 10, width: 160, height: 54 },
        { ...base, id: createId('ln'), type: 'line', x1: x + 250, y1: y + 38, x2: x + 410, y2: y + 38 },
        { ...base, id: createId('tx'), type: 'text', x: x + 258, y: y + 46, text: 'PROJECT: DRAFTLINE', height: 10, rotation: 0, align: 'left' },
        { ...base, id: createId('tx'), type: 'text', x: x + 258, y: y + 18, text: 'SCALE 1:100  |  A3', height: 8, rotation: 0, align: 'left' },
      ];
  }
}
