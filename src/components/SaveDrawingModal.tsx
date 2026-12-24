import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  FolderPlus,
  HardDrive,
  MonitorDown,
  Save,
  X,
} from 'lucide-react';
import {
  createFolder,
  generateDrawingThumbnail,
  listLibrary,
  saveDrawingToLibrary,
  type SavedDrawing,
  type SavedFolder,
} from '../cad/library';
import type { CadDocument } from '../cad/types';

export type ComputerSaveFormat = 'json' | 'dxf' | 'pdf_a4' | 'pdf_a3' | 'svg' | 'png';

interface SaveDrawingModalProps {
  open: boolean;
  ownerId: string;
  doc: CadDocument;
  currentSavedId: string | null;
  currentFolderId: string | null;
  onClose: () => void;
  onSaved: (record: SavedDrawing | null, savedName: string, computerFormat: ComputerSaveFormat | null) => void;
}

export const SaveDrawingModal: React.FC<SaveDrawingModalProps> = ({
  open,
  ownerId,
  doc,
  currentSavedId,
  currentFolderId,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState(doc.name);
  const [folders, setFolders] = useState<SavedFolder[]>([]);
  const [folderId, setFolderId] = useState<string>(currentFolderId ?? '');
  const [saveMode, setSaveMode] = useState<'update' | 'copy'>(currentSavedId ? 'update' : 'copy');
  const [saveToWebsite, setSaveToWebsite] = useState(true);
  const [saveToComputer, setSaveToComputer] = useState(false);
  const [computerFormat, setComputerFormat] = useState<ComputerSaveFormat>('json');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const thumbnail = useMemo(() => (open ? generateDrawingThumbnail(doc) : ''), [open, doc]);

  useEffect(() => {
    if (!open) return;
    setName(doc.name || 'Untitled Drawing');
    setFolderId(currentFolderId ?? '');
    setSaveMode(currentSavedId ? 'update' : 'copy');
    setSaveToWebsite(true);
    setCreatingFolder(false);
    setNewFolderName('');
    setError('');
    listLibrary(ownerId)
      .then((res) => setFolders(res.folders))
      .catch(() => setFolders([]));
  }, [open, ownerId, doc.name, currentSavedId, currentFolderId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleAddFolder = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setError('Please enter a folder name.');
      return;
    }
    setError('');
    try {
      const created = await createFolder(ownerId, trimmed);
      setFolders((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setFolderId(created.id);
      setNewFolderName('');
      setCreatingFolder(false);
    } catch {
      setError('Could not create folder. Please try again.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Please enter a file name.');
      return;
    }
    if (!saveToWebsite && !saveToComputer) {
      setError('Select at least one option: Save in Website or Save to Computer.');
      return;
    }

    setError('');
    setBusy(true);
    try {
      let savedRecord: SavedDrawing | null = null;
      if (saveToWebsite) {
        savedRecord = await saveDrawingToLibrary({
          ownerId,
          id: saveMode === 'update' ? currentSavedId : null,
          folderId: folderId || null,
          name: cleanName,
          doc,
        });
      }
      onSaved(savedRecord, cleanName, saveToComputer ? computerFormat : null);
      onClose();
    } catch {
      setError('Could not save drawing. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-4 select-none"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[460px] bg-[#222831] border border-[#475569] rounded-[4px] shadow-2xl overflow-hidden text-[#E6EAF0]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#1B2129] border-b border-[#334155]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-[2px] bg-[#0EA5E9]/20 border border-[#38BDF8]/50 flex items-center justify-center">
              <Save className="w-4 h-4 text-[#38BDF8]" />
            </div>
            <div>
              <h2 className="text-[13px] font-semibold text-white leading-tight">Save Drawing</h2>
              <p className="text-[10.5px] text-[#94A3B8]">
                Save inside Website (My Files) &amp;/or download to Computer
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save dialog"
            className="p-1 rounded-[2px] text-[#94A3B8] hover:text-white hover:bg-[#334155] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5 text-xs">
          {/* Preview strip */}
          <div className="flex items-center gap-3 p-2 bg-[#161C24] border border-[#334155] rounded-[3px]">
            <img
              src={thumbnail}
              alt="Drawing preview"
              className="w-[104px] h-[60px] rounded-[2px] border border-[#2D3846] bg-[#141B24] object-cover shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-[11px] font-semibold text-white truncate">
                {name.trim() || 'Untitled Drawing'}
              </div>
              <div className="text-[10.5px] text-[#94A3B8] flex items-center gap-2">
                <span>{doc.entities.length} objects</span>
                <span>•</span>
                <span>{doc.layers.length} layers</span>
                <span>•</span>
                <span className="uppercase">{doc.unit}</span>
              </div>
              {currentSavedId && (
                <div className="flex items-center gap-1 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setSaveMode('update')}
                    className={`px-2 py-0.5 rounded-[2px] text-[10px] border cursor-pointer ${
                      saveMode === 'update'
                        ? 'bg-[#2563EB] border-[#60A5FA] text-white font-medium'
                        : 'bg-[#1F2732] border-[#475569] text-[#CBD5E1] hover:bg-[#2C3747]'
                    }`}
                  >
                    Update Existing
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaveMode('copy')}
                    className={`px-2 py-0.5 rounded-[2px] text-[10px] border cursor-pointer ${
                      saveMode === 'copy'
                        ? 'bg-[#2563EB] border-[#60A5FA] text-white font-medium'
                        : 'bg-[#1F2732] border-[#475569] text-[#CBD5E1] hover:bg-[#2C3747]'
                    }`}
                  >
                    Save As New
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* File name */}
          <div className="space-y-1">
            <label htmlFor="cad-save-filename" className="block text-[11px] font-medium text-[#CBD5E1]">
              File Name
            </label>
            <input
              id="cad-save-filename"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              autoFocus
              maxLength={80}
              placeholder="e.g. Ground Floor Plan, Beam Detail..."
              className="w-full h-[34px] px-2.5 bg-[#151B22] border border-[#475569] focus:border-[#38BDF8] rounded-[2px] text-[12px] text-white placeholder-[#64748B] focus:outline-none"
            />
          </div>

          {/* Folder selector + inline create */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label htmlFor="cad-save-folder" className="text-[11px] font-medium text-[#CBD5E1]">
                Folder (Website Library)
              </label>
              <button
                type="button"
                onClick={() => setCreatingFolder((v) => !v)}
                className="flex items-center gap-1 text-[10.5px] text-[#38BDF8] hover:text-[#7DD3FC] cursor-pointer"
              >
                <FolderPlus className="w-3 h-3" />
                <span>{creatingFolder ? 'Cancel' : 'New Folder'}</span>
              </button>
            </div>
            {creatingFolder ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddFolder();
                    }
                  }}
                  placeholder="Folder name (e.g. Client Plans)"
                  maxLength={60}
                  className="flex-1 h-[32px] px-2.5 bg-[#151B22] border border-[#38BDF8] rounded-[2px] text-[11.5px] text-white placeholder-[#64748B] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddFolder}
                  className="h-[32px] px-3 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Create
                </button>
              </div>
            ) : (
              <select
                id="cad-save-folder"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                disabled={!saveToWebsite}
                className="w-full h-[32px] px-2 bg-[#151B22] border border-[#475569] focus:border-[#38BDF8] rounded-[2px] text-[11.5px] text-white focus:outline-none disabled:opacity-45 cursor-pointer"
              >
                <option value="">General / No Folder</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Save destinations */}
          <div className="space-y-2 pt-1">
            <label
              className={`flex items-start gap-2.5 p-2.5 rounded-[3px] border cursor-pointer transition-colors ${
                saveToWebsite
                  ? 'bg-[#1D3550]/60 border-[#38BDF8]/70'
                  : 'bg-[#1A2029] border-[#334155] hover:border-[#475569]'
              }`}
            >
              <input
                type="checkbox"
                checked={saveToWebsite}
                onChange={(e) => setSaveToWebsite(e.target.checked)}
                className="mt-0.5 accent-[#38BDF8] cursor-pointer"
              />
              <HardDrive className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="text-[11.5px] font-semibold text-white">Save in Website (My Files)</div>
                <div className="text-[10px] text-[#94A3B8]">
                  Re-open &amp; edit anytime (supports 100+ drawings &amp; folders)
                </div>
              </div>
            </label>

            <div
              className={`p-2.5 rounded-[3px] border transition-colors ${
                saveToComputer
                  ? 'bg-[#1C3A2C]/55 border-[#4ADE80]/70'
                  : 'bg-[#1A2029] border-[#334155] hover:border-[#475569]'
              }`}
            >
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveToComputer}
                  onChange={(e) => setSaveToComputer(e.target.checked)}
                  className="mt-0.5 accent-[#4ADE80] cursor-pointer"
                />
                <MonitorDown className="w-4 h-4 text-[#4ADE80] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="text-[11.5px] font-semibold text-white">Also Save to Computer</div>
                  <div className="text-[10px] text-[#94A3B8]">
                    Download a copy directly to your PC / laptop
                  </div>
                </div>
              </label>
              {saveToComputer && (
                <div className="mt-2 pl-6 flex items-center gap-2">
                  <span className="text-[10.5px] text-[#CBD5E1] shrink-0">Format:</span>
                  <select
                    value={computerFormat}
                    onChange={(e) => setComputerFormat(e.target.value as ComputerSaveFormat)}
                    className="flex-1 h-[26px] px-2 bg-[#151B22] border border-[#475569] rounded-[2px] text-[11px] text-white cursor-pointer"
                  >
                    <option value="json">CAD Project (.json — editable)</option>
                    <option value="dxf">Vector CAD (.dxf)</option>
                    <option value="pdf_a4">PDF Sheet — A4 (.pdf)</option>
                    <option value="pdf_a3">PDF Sheet — A3 (.pdf)</option>
                    <option value="svg">Vector Image (.svg)</option>
                    <option value="png">Image (.png)</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          {error && (
            <div className="px-2.5 py-1.5 rounded-[2px] bg-[#7F1D1D]/50 border border-[#EF4444]/60 text-[11px] text-[#FECACA]">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#334155]">
            <button
              type="button"
              onClick={onClose}
              className="h-[32px] px-3.5 rounded-[2px] bg-[#2C3542] hover:bg-[#3A4556] border border-[#475569] text-[11.5px] text-[#E2E8F0] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="h-[32px] px-4 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-50 text-white text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {saveToComputer && !saveToWebsite ? (
                <Download className="w-3.5 h-3.5" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>
                {busy
                  ? 'Saving...'
                  : saveToWebsite && saveToComputer
                  ? 'Save & Download'
                  : saveToComputer
                  ? 'Download to Computer'
                  : saveMode === 'update' && currentSavedId
                  ? 'Update Saved File'
                  : 'Save in Website'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
