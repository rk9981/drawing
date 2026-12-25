import { jsPDF } from 'jspdf';
import { getCombinedBBox } from './geometry';
import { renderEntity } from './renderer';
import type { CadDocument, CadLayer, DraftingSettings, ViewportState } from './types';

export type PdfPaperSize = 'a4' | 'a3';
export type PdfOrientation = 'landscape' | 'portrait';

export interface PdfExportOptions {
  paperSize?: PdfPaperSize;
  orientation?: PdfOrientation;
}

/**
 * Generates and downloads a print-ready A4 or A3 PDF sheet with
 * crisp white-paper rendering, border frame, and engineering title block.
 */
export function exportDocumentToPDF(
  doc: CadDocument,
  settings: DraftingSettings,
  options?: PdfExportOptions
): string {
  const paperSize: PdfPaperSize = options?.paperSize ?? 'a4';
  const orientation: PdfOrientation = options?.orientation ?? 'landscape';
  const safeName = doc.name.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase() || 'drawing';

  // ISO dimensions in mm: A4 = 210x297, A3 = 297x420
  const shortSide = paperSize === 'a3' ? 297 : 210;
  const longSide = paperSize === 'a3' ? 420 : 297;
  const pageW = orientation === 'landscape' ? longSide : shortSide;
  const pageH = orientation === 'landscape' ? shortSide : longSide;
  const margin = paperSize === 'a3' ? 12 : 10;
  const titleBlockH = paperSize === 'a3' ? 18 : 16;

  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: paperSize,
    compress: true,
  });

  // Outer engineering border (dark crisp print ink)
  pdf.setDrawColor(15, 23, 42);
  pdf.setLineWidth(paperSize === 'a3' ? 0.65 : 0.55);
  pdf.rect(margin, margin, pageW - margin * 2, pageH - margin * 2);

  // Inner drawing area box (above title strip)
  const plotX = margin + 2;
  const plotY = margin + 2;
  const plotW = pageW - margin * 2 - 4;
  const plotH = pageH - margin * 2 - titleBlockH - 4;

  // High-DPI offscreen canvas (balanced memory for A4 and A3 sheets)
  const pxPerMm = paperSize === 'a3' ? 8 : 10;
  const canvasW = Math.round(plotW * pxPerMm);
  const canvasH = Math.round(plotH * pxPerMm);
  const off = document.createElement('canvas');
  off.width = canvasW;
  off.height = canvasH;
  const ctx = off.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasW, canvasH);

    const layerMap = new Map<string, CadLayer>();
    for (let i = 0; i < doc.layers.length; i++) {
      layerMap.set(doc.layers[i].id, doc.layers[i]);
    }
    const visible = doc.entities.filter((e) => layerMap.get(e.layerId)?.visible !== false);
    const bbox = getCombinedBBox(visible);

    if (bbox) {
      const spanX = Math.max(bbox.maxX - bbox.minX, 1);
      const spanY = Math.max(bbox.maxY - bbox.minY, 1);
      const pad = 0.08;
      const availW = canvasW * (1 - pad * 2);
      const availH = canvasH * (1 - pad * 2);
      const zoom = Math.min(availW / spanX, availH / spanY);
      const cx = (bbox.minX + bbox.maxX) / 2;
      const cy = (bbox.minY + bbox.maxY) / 2;

      const vp: ViewportState = {
        zoom,
        offsetX: canvasW / 2 - cx * zoom,
        offsetY: canvasH / 2 + cy * zoom,
      };

      const renderOpts = {
        selected: false,
        showLineWeight: settings.showLineWeight,
        paperLight: true,
        unitLabel: doc.unit,
        dimStyle: settings.dimStyle,
        printMode: true,
      };

      // Pass 1: Hatches underneath drawn boundary lines
      for (let i = 0; i < visible.length; i++) {
        const e = visible[i];
        if (e.type !== 'hatch') continue;
        renderEntity(ctx, e, layerMap.get(e.layerId), vp, renderOpts);
      }
      // Pass 2: Geometry, dimensions, and text on top
      for (let i = 0; i < visible.length; i++) {
        const e = visible[i];
        if (e.type === 'hatch') continue;
        renderEntity(ctx, e, layerMap.get(e.layerId), vp, renderOpts);
      }
    } else {
      ctx.fillStyle = '#64748B';
      ctx.font = '28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Empty Drawing', canvasW / 2, canvasH / 2);
    }

    const imgData = off.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', plotX, plotY, plotW, plotH, undefined, 'FAST');
  }

  // Title block divider & proportional info columns (works for A4/A3 & Portrait/Landscape)
  const tbY = pageH - margin - titleBlockH;
  const innerW = pageW - margin * 2;
  pdf.setDrawColor(15, 23, 42);
  pdf.setLineWidth(0.45);
  pdf.line(margin, tbY, pageW - margin, tbY);

  const col1 = margin + innerW * 0.44;
  const col2 = margin + innerW * 0.58;
  const col3 = margin + innerW * 0.71;
  const col4 = margin + innerW * 0.84;
  pdf.line(col1, tbY, col1, pageH - margin);
  pdf.line(col2, tbY, col2, pageH - margin);
  pdf.line(col3, tbY, col3, pageH - margin);
  pdf.line(col4, tbY, col4, pageH - margin);

  pdf.setTextColor(30, 41, 59);
  pdf.setFontSize(paperSize === 'a3' ? 7.5 : 6.5);
  pdf.text('DRAWING TITLE', margin + 3, tbY + 4.5);
  pdf.text('SHEET', col1 + 2.5, tbY + 4.5);
  pdf.text('UNIT', col2 + 2.5, tbY + 4.5);
  pdf.text('OBJECTS', col3 + 2.5, tbY + 4.5);
  pdf.text('DATE', col4 + 2.5, tbY + 4.5);

  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(paperSize === 'a3' ? 11.5 : 9.5);
  pdf.setFont('helvetica', 'bold');
  const maxTitleChars = Math.max(18, Math.floor((innerW * 0.44) / 2.6));
  pdf.text(doc.name.slice(0, maxTitleChars), margin + 3, tbY + (paperSize === 'a3' ? 12.5 : 11.5));
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(paperSize === 'a3' ? 10 : 8.5);
  pdf.text(paperSize.toUpperCase(), col1 + 2.5, tbY + (paperSize === 'a3' ? 12.5 : 11.5));
  pdf.text(doc.unit, col2 + 2.5, tbY + (paperSize === 'a3' ? 12.5 : 11.5));
  pdf.text(String(doc.entities.length), col3 + 2.5, tbY + (paperSize === 'a3' ? 12.5 : 11.5));
  pdf.text(new Date().toLocaleDateString(), col4 + 2.5, tbY + (paperSize === 'a3' ? 12.5 : 11.5));

  const outName = `${safeName}_${paperSize.toUpperCase()}.pdf`;
  pdf.save(outName);
  return outName;
}
