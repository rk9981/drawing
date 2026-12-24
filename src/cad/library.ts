import { createId, getCombinedBBox, getPolygonVertices, getRectCorners } from './geometry';
import type { CadDocument, CadEntity, DrawingUnit } from './types';

export interface SavedFolder {
  id: string;
  ownerId: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface SavedDrawing {
  id: string;
  ownerId: string;
  folderId: string | null; // null => Unfiled / Root
  name: string;
  unit: DrawingUnit;
  entityCount: number;
  thumbnail: string;
  doc: CadDocument;
  createdAt: number;
  updatedAt: number;
}

export interface ActiveSavedLink {
  drawingId: string | null;
  folderId: string | null;
}

const DB_NAME = 'draftline_cad_library_v1';
const DB_VERSION = 1;
const STORE_FOLDERS = 'folders';
const STORE_DRAWINGS = 'drawings';
const FALLBACK_KEY_PREFIX = 'draftline_cad_lib_fb_v1_';
const ACTIVE_LINK_PREFIX = 'draftline_cad_active_link_v1_';

let dbPromise: Promise<IDBDatabase> | null = null;

function hasIndexedDB(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (!hasIndexedDB()) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FOLDERS)) {
        const fs = db.createObjectStore(STORE_FOLDERS, { keyPath: 'id' });
        fs.createIndex('ownerId', 'ownerId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_DRAWINGS)) {
        const ds = db.createObjectStore(STORE_DRAWINGS, { keyPath: 'id' });
        ds.createIndex('ownerId', 'ownerId', { unique: false });
        ds.createIndex('folderId', 'folderId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Failed to open database'));
    };
  });
  return dbPromise;
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function readFallback(ownerId: string): { folders: SavedFolder[]; drawings: SavedDrawing[] } {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY_PREFIX + ownerId);
    if (!raw) return { folders: [], drawings: [] };
    const parsed = JSON.parse(raw) as { folders?: SavedFolder[]; drawings?: SavedDrawing[] };
    return {
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      drawings: Array.isArray(parsed.drawings) ? parsed.drawings : [],
    };
  } catch {
    return { folders: [], drawings: [] };
  }
}

function writeFallback(ownerId: string, data: { folders: SavedFolder[]; drawings: SavedDrawing[] }) {
  try {
    localStorage.setItem(FALLBACK_KEY_PREFIX + ownerId, JSON.stringify(data));
  } catch {
    // ignore quota errors in fallback mode
  }
}

export function getActiveSavedLink(ownerId: string): ActiveSavedLink {
  try {
    const raw = localStorage.getItem(ACTIVE_LINK_PREFIX + ownerId);
    if (!raw) return { drawingId: null, folderId: null };
    const parsed = JSON.parse(raw) as Partial<ActiveSavedLink>;
    return {
      drawingId: typeof parsed.drawingId === 'string' ? parsed.drawingId : null,
      folderId: typeof parsed.folderId === 'string' ? parsed.folderId : null,
    };
  } catch {
    return { drawingId: null, folderId: null };
  }
}

export function setActiveSavedLink(ownerId: string, link: ActiveSavedLink) {
  try {
    localStorage.setItem(ACTIVE_LINK_PREFIX + ownerId, JSON.stringify(link));
  } catch {
    // ignore
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function entityStroke(e: CadEntity, layerColorMap: Map<string, string>): string {
  const c = e.color ?? layerColorMap.get(e.layerId) ?? '#E2E8F0';
  return c === '#111827' ? '#CBD5E1' : c;
}

/**
 * Generates a crisp, lightweight SVG data URL preview of a CAD document
 * suitable for rendering inside <img> tags in the Saved Folders library.
 */
export function generateDrawingThumbnail(doc: CadDocument): string {
  const W = 280;
  const H = 160;
  const layerColorMap = new Map(doc.layers.map((l) => [l.id, l.color]));
  const visibleLayers = new Set(doc.layers.filter((l) => l.visible).map((l) => l.id));
  const entities = doc.entities.filter((e) => visibleLayers.has(e.layerId));

  if (entities.length === 0) {
    const emptySvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="#141B24"/>
      <g stroke="#1F2B3A" stroke-width="1">
        ${Array.from({ length: 14 }, (_, i) => `<line x1="${i * 20}" y1="0" x2="${i * 20}" y2="${H}"/>`).join('')}
        ${Array.from({ length: 8 }, (_, i) => `<line x1="0" y1="${i * 20}" x2="${W}" y2="${i * 20}"/>`).join('')}
      </g>
      <text x="${W / 2}" y="${H / 2 + 4}" text-anchor="middle" fill="#64748B" font-family="sans-serif" font-size="11">Empty Drawing</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(emptySvg)}`;
  }

  const bbox = getCombinedBBox(entities);
  const minX = bbox?.minX ?? -50;
  const minY = bbox?.minY ?? -50;
  const maxX = bbox?.maxX ?? 50;
  const maxY = bbox?.maxY ?? 50;
  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  const pad = 14;
  const scale = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
  const ox = (W - bw * scale) / 2;
  const oy = (H - bh * scale) / 2;
  const tx = (x: number) => (ox + (x - minX) * scale).toFixed(1);
  const ty = (y: number) => (oy + (maxY - y) * scale).toFixed(1);

  const parts: string[] = [];
  const cap = Math.min(entities.length, 400);

  for (let i = 0; i < cap; i++) {
    const e = entities[i];
    const stroke = escapeXml(entityStroke(e, layerColorMap));

    switch (e.type) {
      case 'line':
        parts.push(`<line x1="${tx(e.x1)}" y1="${ty(e.y1)}" x2="${tx(e.x2)}" y2="${ty(e.y2)}" stroke="${stroke}" stroke-width="1.25" stroke-linecap="round"/>`);
        break;
      case 'rect': {
        const c = getRectCorners(e);
        const pts = c.map((p) => `${tx(p.x)},${ty(p.y)}`).join(' ');
        parts.push(`<polygon points="${pts}" fill="none" stroke="${stroke}" stroke-width="1.25"/>`);
        break;
      }
      case 'polyline': {
        if (e.points.length >= 2) {
          const pts = e.points.map((p) => `${tx(p.x)},${ty(p.y)}`).join(' ');
          parts.push(
            e.closed
              ? `<polygon points="${pts}" fill="none" stroke="${stroke}" stroke-width="1.25"/>`
              : `<polyline points="${pts}" fill="none" stroke="${stroke}" stroke-width="1.25"/>`
          );
        }
        break;
      }
      case 'spline': {
        if (e.points.length >= 2) {
          const pts = e.points.map((p) => `${tx(p.x)},${ty(p.y)}`).join(' ');
          parts.push(`<polyline points="${pts}" fill="none" stroke="${stroke}" stroke-width="1.15"/>`);
        }
        break;
      }
      case 'circle':
        parts.push(
          `<circle cx="${tx(e.cx)}" cy="${ty(e.cy)}" r="${Math.max(0.8, e.r * scale).toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="1.25"/>`
        );
        break;
      case 'ellipse':
        parts.push(
          `<ellipse cx="${tx(e.cx)}" cy="${ty(e.cy)}" rx="${Math.max(0.8, e.rx * scale).toFixed(1)}" ry="${Math.max(0.8, e.ry * scale).toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="1.2" transform="rotate(${((-e.rotation * 180) / Math.PI).toFixed(1)} ${tx(e.cx)} ${ty(e.cy)})"/>`
        );
        break;
      case 'polygon': {
        const v = getPolygonVertices(e);
        const pts = v.map((p) => `${tx(p.x)},${ty(p.y)}`).join(' ');
        parts.push(`<polygon points="${pts}" fill="none" stroke="${stroke}" stroke-width="1.25"/>`);
        break;
      }
      case 'arc': {
        const sx = e.cx + e.r * Math.cos(e.startAngle);
        const sy = e.cy + e.r * Math.sin(e.startAngle);
        const ex = e.cx + e.r * Math.cos(e.endAngle);
        const ey = e.cy + e.r * Math.sin(e.endAngle);
        let sweep = e.endAngle - e.startAngle;
        while (sweep < 0) sweep += Math.PI * 2;
        const largeArc = sweep > Math.PI ? 1 : 0;
        const rPx = Math.max(0.8, e.r * scale).toFixed(1);
        parts.push(
          `<path d="M ${tx(sx)} ${ty(sy)} A ${rPx} ${rPx} 0 ${largeArc} 0 ${tx(ex)} ${ty(ey)}" fill="none" stroke="${stroke}" stroke-width="1.2"/>`
        );
        break;
      }
      case 'hatch': {
        if (e.shape === 'circle') {
          parts.push(
            `<circle cx="${tx(e.x + e.width / 2)}" cy="${ty(e.y + e.height / 2)}" r="${Math.max(1, (Math.min(Math.abs(e.width), Math.abs(e.height)) / 2) * scale).toFixed(1)}" fill="${stroke}" fill-opacity="0.18" stroke="${stroke}" stroke-opacity="0.45" stroke-width="0.9"/>`
          );
        } else if (e.points && e.points.length >= 3) {
          const pts = e.points.map((p) => `${tx(p.x)},${ty(p.y)}`).join(' ');
          parts.push(`<polygon points="${pts}" fill="${stroke}" fill-opacity="0.18" stroke="${stroke}" stroke-opacity="0.45" stroke-width="0.9"/>`);
        } else {
          const x1 = Math.min(e.x, e.x + e.width);
          const y1 = Math.max(e.y, e.y + e.height);
          parts.push(
            `<rect x="${tx(x1)}" y="${ty(y1)}" width="${Math.max(1, Math.abs(e.width) * scale).toFixed(1)}" height="${Math.max(1, Math.abs(e.height) * scale).toFixed(1)}" fill="${stroke}" fill-opacity="0.18" stroke="${stroke}" stroke-opacity="0.45" stroke-width="0.9"/>`
          );
        }
        break;
      }
      case 'dimension':
        parts.push(
          `<line x1="${tx(e.x1)}" y1="${ty(e.y1)}" x2="${tx(e.x2)}" y2="${ty(e.y2)}" stroke="#4ADE80" stroke-width="0.9" stroke-dasharray="3 2" opacity="0.8"/>`
        );
        break;
      case 'leader':
        parts.push(
          `<line x1="${tx(e.x1)}" y1="${ty(e.y1)}" x2="${tx(e.x2)}" y2="${ty(e.y2)}" stroke="#38BDF8" stroke-width="0.95"/>`
        );
        break;
      case 'point':
        parts.push(`<circle cx="${tx(e.x)}" cy="${ty(e.y)}" r="1.4" fill="${stroke}"/>`);
        break;
      case 'text':
        parts.push(
          `<rect x="${tx(e.x)}" y="${ty(e.y)}" width="14" height="3" rx="1" fill="${stroke}" opacity="0.65"/>`
        );
        break;
      default:
        break;
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <rect width="${W}" height="${H}" fill="#141B24"/>
    <g stroke="#1D2735" stroke-width="1">
      ${Array.from({ length: 10 }, (_, i) => `<line x1="${i * 28}" y1="0" x2="${i * 28}" y2="${H}"/>`).join('')}
      ${Array.from({ length: 6 }, (_, i) => `<line x1="0" y1="${i * 28}" x2="${W}" y2="${i * 28}"/>`).join('')}
    </g>
    ${parts.join('')}
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export async function listLibrary(
  ownerId: string
): Promise<{ folders: SavedFolder[]; drawings: SavedDrawing[] }> {
  try {
    const db = await openDB();
    const tx = db.transaction([STORE_FOLDERS, STORE_DRAWINGS], 'readonly');
    const folderReq = tx.objectStore(STORE_FOLDERS).index('ownerId').getAll(ownerId);
    const drawingReq = tx.objectStore(STORE_DRAWINGS).index('ownerId').getAll(ownerId);
    const [folders, drawings] = await Promise.all([idbReq(folderReq), idbReq(drawingReq)]);
    return {
      folders: (folders as SavedFolder[]).sort((a, b) => a.name.localeCompare(b.name)),
      drawings: (drawings as SavedDrawing[]).sort((a, b) => b.updatedAt - a.updatedAt),
    };
  } catch {
    const fb = readFallback(ownerId);
    return {
      folders: [...fb.folders].sort((a, b) => a.name.localeCompare(b.name)),
      drawings: [...fb.drawings].sort((a, b) => b.updatedAt - a.updatedAt),
    };
  }
}

export async function countUserLibrary(
  ownerId: string
): Promise<{ drawings: number; folders: number }> {
  try {
    const db = await openDB();
    const tx = db.transaction([STORE_FOLDERS, STORE_DRAWINGS], 'readonly');
    const fCount = await idbReq(tx.objectStore(STORE_FOLDERS).index('ownerId').count(ownerId));
    const dCount = await idbReq(tx.objectStore(STORE_DRAWINGS).index('ownerId').count(ownerId));
    return { drawings: Number(dCount) || 0, folders: Number(fCount) || 0 };
  } catch {
    const fb = readFallback(ownerId);
    return { drawings: fb.drawings.length, folders: fb.folders.length };
  }
}

export async function createFolder(ownerId: string, rawName: string): Promise<SavedFolder> {
  const name = rawName.trim().slice(0, 60);
  if (!name) throw new Error('Folder name is required.');
  const now = Date.now();
  const folder: SavedFolder = {
    id: createId('fld'),
    ownerId,
    name,
    createdAt: now,
    updatedAt: now,
  };
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_FOLDERS, 'readwrite');
    await idbReq(tx.objectStore(STORE_FOLDERS).put(folder));
  } catch {
    const fb = readFallback(ownerId);
    fb.folders.push(folder);
    writeFallback(ownerId, fb);
  }
  return folder;
}

export async function renameFolder(
  ownerId: string,
  folderId: string,
  rawName: string
): Promise<void> {
  const name = rawName.trim().slice(0, 60);
  if (!name) return;
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_FOLDERS, 'readwrite');
    const store = tx.objectStore(STORE_FOLDERS);
    const existing = (await idbReq(store.get(folderId))) as SavedFolder | undefined;
    if (!existing || existing.ownerId !== ownerId) return;
    await idbReq(store.put({ ...existing, name, updatedAt: Date.now() }));
  } catch {
    const fb = readFallback(ownerId);
    const target = fb.folders.find((f) => f.id === folderId && f.ownerId === ownerId);
    if (target) {
      target.name = name;
      target.updatedAt = Date.now();
      writeFallback(ownerId, fb);
    }
  }
}

export async function deleteFolder(ownerId: string, folderId: string): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction([STORE_FOLDERS, STORE_DRAWINGS], 'readwrite');
    const fStore = tx.objectStore(STORE_FOLDERS);
    const dStore = tx.objectStore(STORE_DRAWINGS);
    const existing = (await idbReq(fStore.get(folderId))) as SavedFolder | undefined;
    if (!existing || existing.ownerId !== ownerId) return;
    const allDrawings = (await idbReq(dStore.index('ownerId').getAll(ownerId))) as SavedDrawing[];
    for (const d of allDrawings) {
      if (d.folderId === folderId) {
        dStore.put({ ...d, folderId: null });
      }
    }
    await idbReq(fStore.delete(folderId));
  } catch {
    const fb = readFallback(ownerId);
    fb.folders = fb.folders.filter((f) => !(f.id === folderId && f.ownerId === ownerId));
    fb.drawings = fb.drawings.map((d) =>
      d.folderId === folderId ? { ...d, folderId: null } : d
    );
    writeFallback(ownerId, fb);
  }
}

export async function saveDrawingToLibrary(params: {
  ownerId: string;
  id?: string | null;
  folderId: string | null;
  name: string;
  doc: CadDocument;
}): Promise<SavedDrawing> {
  const cleanName = params.name.trim().slice(0, 80) || 'Untitled Drawing';
  const now = Date.now();
  const clonedDoc: CadDocument = JSON.parse(JSON.stringify({ ...params.doc, name: cleanName, updatedAt: now }));
  const thumbnail = generateDrawingThumbnail(clonedDoc);

  let existing: SavedDrawing | undefined;
  if (params.id) {
    try {
      const db = await openDB();
      const tx = db.transaction(STORE_DRAWINGS, 'readonly');
      const found = (await idbReq(tx.objectStore(STORE_DRAWINGS).get(params.id))) as SavedDrawing | undefined;
      if (found && found.ownerId === params.ownerId) existing = found;
    } catch {
      const fb = readFallback(params.ownerId);
      existing = fb.drawings.find((d) => d.id === params.id);
    }
  }

  const record: SavedDrawing = {
    id: existing ? existing.id : createId('drw'),
    ownerId: params.ownerId,
    folderId: params.folderId ?? null,
    name: cleanName,
    unit: clonedDoc.unit,
    entityCount: clonedDoc.entities.length,
    thumbnail,
    doc: clonedDoc,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  };

  try {
    const db = await openDB();
    const tx = db.transaction(STORE_DRAWINGS, 'readwrite');
    await idbReq(tx.objectStore(STORE_DRAWINGS).put(record));
  } catch {
    const fb = readFallback(params.ownerId);
    const idx = fb.drawings.findIndex((d) => d.id === record.id);
    if (idx >= 0) fb.drawings[idx] = record;
    else fb.drawings.unshift(record);
    writeFallback(params.ownerId, fb);
  }

  setActiveSavedLink(params.ownerId, { drawingId: record.id, folderId: record.folderId });
  return record;
}

export async function renameDrawingInLibrary(
  ownerId: string,
  drawingId: string,
  rawName: string
): Promise<void> {
  const name = rawName.trim().slice(0, 80);
  if (!name) return;
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_DRAWINGS, 'readwrite');
    const store = tx.objectStore(STORE_DRAWINGS);
    const existing = (await idbReq(store.get(drawingId))) as SavedDrawing | undefined;
    if (!existing || existing.ownerId !== ownerId) return;
    await idbReq(
      store.put({
        ...existing,
        name,
        doc: { ...existing.doc, name, updatedAt: Date.now() },
        updatedAt: Date.now(),
      })
    );
  } catch {
    const fb = readFallback(ownerId);
    const target = fb.drawings.find((d) => d.id === drawingId && d.ownerId === ownerId);
    if (target) {
      target.name = name;
      target.doc = { ...target.doc, name, updatedAt: Date.now() };
      target.updatedAt = Date.now();
      writeFallback(ownerId, fb);
    }
  }
}

export async function moveDrawingToFolder(
  ownerId: string,
  drawingId: string,
  folderId: string | null
): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_DRAWINGS, 'readwrite');
    const store = tx.objectStore(STORE_DRAWINGS);
    const existing = (await idbReq(store.get(drawingId))) as SavedDrawing | undefined;
    if (!existing || existing.ownerId !== ownerId) return;
    await idbReq(store.put({ ...existing, folderId, updatedAt: Date.now() }));
  } catch {
    const fb = readFallback(ownerId);
    const target = fb.drawings.find((d) => d.id === drawingId && d.ownerId === ownerId);
    if (target) {
      target.folderId = folderId;
      target.updatedAt = Date.now();
      writeFallback(ownerId, fb);
    }
  }
}

export async function deleteDrawingFromLibrary(ownerId: string, drawingId: string): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_DRAWINGS, 'readwrite');
    const store = tx.objectStore(STORE_DRAWINGS);
    const existing = (await idbReq(store.get(drawingId))) as SavedDrawing | undefined;
    if (!existing || existing.ownerId !== ownerId) return;
    await idbReq(store.delete(drawingId));
  } catch {
    const fb = readFallback(ownerId);
    fb.drawings = fb.drawings.filter((d) => !(d.id === drawingId && d.ownerId === ownerId));
    writeFallback(ownerId, fb);
  }
}

export function sanitizeFileName(name: string): string {
  return name.trim().replace(/[^a-z0-9_\-\s]+/gi, '').replace(/\s+/g, '_').toLowerCase() || 'drawing';
}
