import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  createFolder,
  deleteDrawingFromLibrary,
  deleteFolder,
  listLibrary,
  moveDrawingToFolder,
  renameDrawingInLibrary,
  renameFolder,
  sanitizeFileName,
  type SavedDrawing,
  type SavedFolder,
} from '../cad/library';
import { exportToDXF, triggerDownload } from '../cad/dxf';

interface SavedLibraryModalProps {
  open: boolean;
  ownerId: string;
  currentSavedId: string | null;
  onClose: () => void;
  onOpenDrawing: (drawing: SavedDrawing) => void;
  onRequestSaveCurrent: () => void;
  onImportFromComputer: () => void;
  onLibraryChange: (counts: { drawings: number; folders: number }) => void;
}

type SortMode = 'newest' | 'name' | 'objects';

function formatSavedTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

export const SavedLibraryModal: React.FC<SavedLibraryModalProps> = ({
  open,
  ownerId,
  currentSavedId,
  onClose,
  onOpenDrawing,
  onRequestSaveCurrent,
  onImportFromComputer,
  onLibraryChange,
}) => {
  const [folders, setFolders] = useState<SavedFolder[]>([]);
  const [drawings, setDrawings] = useState<SavedDrawing[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedFolder, setSelectedFolder] = useState<string>('__all__'); // '__all__' | '__none__' | folderId
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('newest');

  // Folder create / rename / delete state
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);

  // Drawing rename / delete state
  const [editingDrawingId, setEditingDrawingId] = useState<string | null>(null);
  const [editingDrawingName, setEditingDrawingName] = useState('');
  const [confirmDeleteDrawingId, setConfirmDeleteDrawingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listLibrary(ownerId);
      setFolders(data.folders);
      setDrawings(data.drawings);
      onLibraryChange({ drawings: data.drawings.length, folders: data.folders.length });
    } catch {
      setError('Could not load saved drawings.');
    } finally {
      setLoading(false);
    }
  }, [ownerId, onLibraryChange]);

  useEffect(() => {
    if (!open) return;
    setError('');
    setConfirmDeleteDrawingId(null);
    setConfirmDeleteFolderId(null);
    setEditingDrawingId(null);
    setEditingFolderId(null);
    setCreatingFolder(false);
    refresh();
  }, [open, refresh]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f.name])), [folders]);

  const countsByFolder = useMemo(() => {
    const map = new Map<string, number>();
    let unfiled = 0;
    for (const d of drawings) {
      if (!d.folderId || !folderMap.has(d.folderId)) unfiled++;
      else map.set(d.folderId, (map.get(d.folderId) ?? 0) + 1);
    }
    return { map, unfiled };
  }, [drawings, folderMap]);

  const filteredDrawings = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = drawings.filter((d) => {
      if (selectedFolder === '__none__' && d.folderId && folderMap.has(d.folderId)) return false;
      if (selectedFolder !== '__all__' && selectedFolder !== '__none__' && d.folderId !== selectedFolder) return false;
      if (q && !d.name.toLowerCase().includes(q)) return false;
      return true;
    });
    if (sortMode === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name));
    if (sortMode === 'objects') return [...list].sort((a, b) => b.entityCount - a.entityCount);
    return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [drawings, folderMap, search, selectedFolder, sortMode]);

  if (!open) return null;

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    setError('');
    try {
      const created = await createFolder(ownerId, trimmed);
      setNewFolderName('');
      setCreatingFolder(false);
      await refresh();
      setSelectedFolder(created.id);
    } catch {
      setError('Could not create folder.');
    }
  };

  const handleCommitRenameFolder = async () => {
    if (!editingFolderId) return;
    const trimmed = editingFolderName.trim();
    if (trimmed) await renameFolder(ownerId, editingFolderId, trimmed);
    setEditingFolderId(null);
    await refresh();
  };

  const handleConfirmDeleteFolder = async (folderId: string) => {
    await deleteFolder(ownerId, folderId);
    setConfirmDeleteFolderId(null);
    if (selectedFolder === folderId) setSelectedFolder('__all__');
    await refresh();
  };

  const handleCommitRenameDrawing = async () => {
    if (!editingDrawingId) return;
    const trimmed = editingDrawingName.trim();
    if (trimmed) await renameDrawingInLibrary(ownerId, editingDrawingId, trimmed);
    setEditingDrawingId(null);
    await refresh();
  };

  const handleMoveDrawing = async (drawingId: string, nextFolderId: string) => {
    await moveDrawingToFolder(ownerId, drawingId, nextFolderId || null);
    await refresh();
  };

  const handleDeleteDrawing = async (drawingId: string) => {
    await deleteDrawingFromLibrary(ownerId, drawingId);
    setConfirmDeleteDrawingId(null);
    await refresh();
  };

  const handleDownloadJson = (d: SavedDrawing) => {
    const safe = sanitizeFileName(d.name);
    triggerDownload(JSON.stringify(d.doc, null, 2), `${safe}.json`, 'application/json');
  };

  const handleDownloadDxf = (d: SavedDrawing) => {
    const safe = sanitizeFileName(d.name);
    triggerDownload(exportToDXF(d.doc), `${safe}.dxf`, 'application/dxf');
  };

  const activeFolderLabel =
    selectedFolder === '__all__'
      ? 'All Saved Drawings'
      : selectedFolder === '__none__'
      ? 'General (No Folder)'
      : folderMap.get(selectedFolder) ?? 'Folder';

  return (
    <div
      className="fixed inset-0 z-[115] bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 select-none"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[980px] h-[min(680px,88vh)] bg-[#222831] border border-[#475569] rounded-[4px] shadow-2xl flex flex-col overflow-hidden text-[#E6EAF0]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-[#1B2129] border-b border-[#334155] shrink-0 gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-[2px] bg-[#FACC15]/15 border border-[#FACC15]/50 flex items-center justify-center shrink-0">
              <FolderOpen className="w-4 h-4 text-[#FACC15]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[13.5px] font-semibold text-white leading-tight truncate">
                My Saved Drawings &amp; Folders
              </h2>
              <p className="text-[10.5px] text-[#94A3B8] truncate">
                {drawings.length} drawing{drawings.length === 1 ? '' : 's'} • {folders.length} folder{folders.length === 1 ? '' : 's'} saved in this browser (supports 100+)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequestSaveCurrent();
              }}
              className="h-[28px] px-2.5 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Save Current</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onImportFromComputer();
              }}
              className="h-[28px] px-2.5 rounded-[2px] bg-[#2D3644] hover:bg-[#3A4557] border border-[#4D5C70] text-[#E2E8F0] text-[11px] flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#FACC15]" />
              <span className="hidden sm:inline">Import PC</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close library"
              className="p-1 rounded-[2px] text-[#94A3B8] hover:text-white hover:bg-[#334155] cursor-pointer ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Split Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Folder Sidebar */}
          <aside className="w-[195px] sm:w-[220px] bg-[#1A2028] border-r border-[#334155] flex flex-col shrink-0">
            <div className="p-2 border-b border-[#2D3745] flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                Folders
              </span>
              <button
                type="button"
                onClick={() => {
                  setCreatingFolder((v) => !v);
                  setNewFolderName('');
                }}
                title="Create new folder"
                className="flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] text-[10px] bg-[#25303F] hover:bg-[#314156] border border-[#435368] text-[#38BDF8] cursor-pointer"
              >
                <FolderPlus className="w-3 h-3" />
                <span>New</span>
              </button>
            </div>

            {creatingFolder && (
              <div className="p-2 border-b border-[#2D3745] bg-[#151B22] flex items-center gap-1">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateFolder();
                    if (e.key === 'Escape') setCreatingFolder(false);
                  }}
                  placeholder="Folder name..."
                  autoFocus
                  maxLength={60}
                  className="flex-1 min-w-0 h-[26px] px-2 bg-[#1D2530] border border-[#38BDF8] rounded-[2px] text-[11px] text-white placeholder-[#64748B] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCreateFolder}
                  title="Create"
                  className="h-[26px] px-1.5 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] text-white cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto cad-scroll p-1.5 space-y-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setSelectedFolder('__all__')}
                className={`w-full px-2 py-1.5 rounded-[2px] flex items-center justify-between gap-2 text-left cursor-pointer ${
                  selectedFolder === '__all__'
                    ? 'bg-[#2C4B72] text-white font-semibold'
                    : 'text-[#CBD5E1] hover:bg-[#27313E]'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <FolderOpen className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                  <span className="truncate">All Drawings</span>
                </span>
                <span className="text-[10px] font-mono text-[#94A3B8] shrink-0">{drawings.length}</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedFolder('__none__')}
                className={`w-full px-2 py-1.5 rounded-[2px] flex items-center justify-between gap-2 text-left cursor-pointer ${
                  selectedFolder === '__none__'
                    ? 'bg-[#2C4B72] text-white font-semibold'
                    : 'text-[#CBD5E1] hover:bg-[#27313E]'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Folder className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                  <span className="truncate">General</span>
                </span>
                <span className="text-[10px] font-mono text-[#94A3B8] shrink-0">{countsByFolder.unfiled}</span>
              </button>

              {folders.length > 0 && <div className="my-1.5 border-t border-[#2D3745]" />}

              {folders.map((f) => {
                const count = countsByFolder.map.get(f.id) ?? 0;
                const active = selectedFolder === f.id;
                const isEditing = editingFolderId === f.id;
                const isConfirmDel = confirmDeleteFolderId === f.id;

                if (isEditing) {
                  return (
                    <div key={f.id} className="px-1 py-0.5 flex items-center gap-1">
                      <input
                        type="text"
                        value={editingFolderName}
                        onChange={(e) => setEditingFolderName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCommitRenameFolder();
                          if (e.key === 'Escape') setEditingFolderId(null);
                        }}
                        autoFocus
                        maxLength={60}
                        className="flex-1 min-w-0 h-[24px] px-1.5 bg-[#151B22] border border-[#38BDF8] rounded-[2px] text-[11px] text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCommitRenameFolder}
                        className="h-[24px] px-1 bg-[#0EA5E9] text-white rounded-[2px] cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    key={f.id}
                    className={`group rounded-[2px] flex items-center justify-between gap-1 pr-1 ${
                      active ? 'bg-[#2C4B72] text-white font-semibold' : 'text-[#CBD5E1] hover:bg-[#27313E]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedFolder(f.id)}
                      className="flex-1 min-w-0 px-2 py-1.5 flex items-center gap-2 text-left cursor-pointer"
                    >
                      <Folder className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#FACC15]' : 'text-[#EAB308]'}`} />
                      <span className="truncate">{f.name}</span>
                    </button>
                    {isConfirmDel ? (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleConfirmDeleteFolder(f.id)}
                          title="Confirm delete folder (drawings move to General)"
                          className="px-1 py-0.5 text-[9.5px] bg-[#DC2626] text-white rounded-[2px] cursor-pointer"
                        >
                          Del
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteFolderId(null)}
                          className="px-1 py-0.5 text-[9.5px] bg-[#334155] text-[#E2E8F0] rounded-[2px] cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <span className="text-[10px] font-mono text-[#94A3B8] group-hover:hidden px-1">
                          {count}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingFolderId(f.id);
                            setEditingFolderName(f.name);
                          }}
                          title="Rename folder"
                          className="hidden group-hover:flex p-0.5 text-[#CBD5E1] hover:text-white cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteFolderId(f.id)}
                          title="Delete folder"
                          className="hidden group-hover:flex p-0.5 text-[#FCA5A5] hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Right Drawings Grid Area */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#181E26]">
            {/* Search & Sort Toolbar */}
            <div className="px-3 py-2 border-b border-[#2D3745] bg-[#1D242E] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[12px] font-semibold text-white truncate max-w-[200px]">
                  {activeFolderLabel}
                </span>
                <span className="text-[10.5px] font-mono text-[#94A3B8]">
                  ({filteredDrawings.length})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search files..."
                    className="h-[26px] w-40 sm:w-52 pl-7 pr-2 bg-[#141A22] border border-[#3E4C5F] focus:border-[#38BDF8] rounded-[2px] text-[11px] text-white placeholder-[#64748B] focus:outline-none"
                  />
                </div>
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  className="h-[26px] px-2 bg-[#141A22] border border-[#3E4C5F] rounded-[2px] text-[11px] text-[#E2E8F0] cursor-pointer"
                >
                  <option value="newest">Newest</option>
                  <option value="name">Name (A–Z)</option>
                  <option value="objects">Most Objects</option>
                </select>
              </div>
            </div>

            {error && (
              <div className="mx-3 mt-2 px-2.5 py-1.5 rounded-[2px] bg-[#7F1D1D]/50 border border-[#EF4444]/60 text-[11px] text-[#FECACA]">
                {error}
              </div>
            )}

            {/* Cards Grid */}
            <div className="flex-1 overflow-y-auto cad-scroll p-3">
              {loading ? (
                <div className="h-full flex items-center justify-center text-[12px] text-[#94A3B8]">
                  Loading saved drawings...
                </div>
              ) : filteredDrawings.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center gap-2 px-6">
                  <FolderOpen className="w-10 h-10 text-[#475569]" />
                  <div className="text-[13px] font-semibold text-[#CBD5E1]">
                    {search.trim() ? 'No matching drawings found' : 'No saved drawings here yet'}
                  </div>
                  <p className="text-[11px] text-[#64748B] max-w-[340px]">
                    Click <strong className="text-[#CBD5E1]">Save Current</strong> to give your drawing a file name and save it in this folder. You can store 100+ drawings and re-open them anytime.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequestSaveCurrent();
                    }}
                    className="mt-2 h-[30px] px-3.5 rounded-[2px] bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Current Drawing</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredDrawings.map((d) => {
                    const isOpenDoc = currentSavedId === d.id;
                    const isRenaming = editingDrawingId === d.id;
                    const isConfirmDel = confirmDeleteDrawingId === d.id;
                    const folderLabel = d.folderId && folderMap.has(d.folderId) ? folderMap.get(d.folderId) : 'General';

                    return (
                      <div
                        key={d.id}
                        className={`flex flex-col rounded-[3px] border overflow-hidden transition-colors bg-[#202731] ${
                          isOpenDoc ? 'border-[#38BDF8]' : 'border-[#354050] hover:border-[#4D6078]'
                        }`}
                      >
                        {/* Thumbnail */}
                        <button
                          type="button"
                          onClick={() => {
                            onOpenDrawing(d);
                            onClose();
                          }}
                          title="Click to open and edit"
                          className="relative w-full aspect-[280/160] bg-[#141B24] border-b border-[#2D3846] overflow-hidden cursor-pointer group"
                        >
                          <img
                            src={d.thumbnail}
                            alt={d.name}
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                          />
                          {isOpenDoc && (
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-[2px] bg-[#0EA5E9] text-white text-[9px] font-bold tracking-wider">
                              OPEN
                            </span>
                          )}
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-[2px] bg-black/70 text-[#CBD5E1] text-[9.5px] font-mono">
                            {d.entityCount} obj • {d.unit}
                          </span>
                        </button>

                        {/* Details */}
                        <div className="p-2.5 flex flex-col gap-2 flex-1">
                          {isRenaming ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={editingDrawingName}
                                onChange={(e) => setEditingDrawingName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleCommitRenameDrawing();
                                  if (e.key === 'Escape') setEditingDrawingId(null);
                                }}
                                autoFocus
                                maxLength={80}
                                className="flex-1 min-w-0 h-[24px] px-1.5 bg-[#151B22] border border-[#38BDF8] rounded-[2px] text-[11px] text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={handleCommitRenameDrawing}
                                className="h-[24px] px-1.5 rounded-[2px] bg-[#0EA5E9] text-white cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="min-w-0">
                                <div className="text-[12px] font-semibold text-white truncate" title={d.name}>
                                  {d.name}
                                </div>
                                <div className="text-[10px] text-[#94A3B8] truncate">
                                  {folderLabel} • {formatSavedTime(d.updatedAt)}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDrawingId(d.id);
                                  setEditingDrawingName(d.name);
                                }}
                                title="Rename file"
                                className="p-1 text-[#94A3B8] hover:text-white rounded-[2px] hover:bg-[#334155] cursor-pointer shrink-0"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            </div>
                          )}

                          {/* Move to folder selector */}
                          <select
                            value={d.folderId && folderMap.has(d.folderId) ? d.folderId : ''}
                            onChange={(e) => handleMoveDrawing(d.id, e.target.value)}
                            title="Move drawing to folder"
                            className="h-[23px] px-1.5 bg-[#161C24] border border-[#3A4658] rounded-[2px] text-[10px] text-[#CBD5E1] cursor-pointer"
                          >
                            <option value="">Folder: General</option>
                            {folders.map((f) => (
                              <option key={f.id} value={f.id}>
                                Folder: {f.name}
                              </option>
                            ))}
                          </select>

                          {/* Footer Actions */}
                          <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#2D3846] mt-auto">
                            <button
                              type="button"
                              onClick={() => {
                                onOpenDrawing(d);
                                onClose();
                              }}
                              className="flex-1 h-[26px] px-2 rounded-[2px] bg-[#2C4B72] hover:bg-[#365D8D] border border-[#4A90D9]/70 text-white text-[10.5px] font-medium cursor-pointer"
                            >
                              Open &amp; Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadJson(d)}
                              title="Download project file (.json) to computer"
                              className="h-[26px] px-1.5 rounded-[2px] bg-[#28313E] hover:bg-[#364354] border border-[#435066] text-[#4ADE80] text-[10px] font-mono cursor-pointer flex items-center gap-0.5"
                            >
                              <Download className="w-3 h-3" />
                              <span>.json</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadDxf(d)}
                              title="Download CAD file (.dxf) to computer"
                              className="h-[26px] px-1.5 rounded-[2px] bg-[#28313E] hover:bg-[#364354] border border-[#435066] text-[#38BDF8] text-[10px] font-mono cursor-pointer"
                            >
                              .dxf
                            </button>
                            {isConfirmDel ? (
                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDrawing(d.id)}
                                  className="h-[26px] px-1.5 rounded-[2px] bg-[#DC2626] text-white text-[10px] font-semibold cursor-pointer"
                                >
                                  Del
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDrawingId(null)}
                                  className="h-[26px] px-1.5 rounded-[2px] bg-[#334155] text-[#E2E8F0] text-[10px] cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteDrawingId(d.id)}
                                title="Delete saved drawing"
                                className="h-[26px] px-1.5 rounded-[2px] bg-[#28313E] hover:bg-[#7F1D1D] border border-[#435066] text-[#FCA5A5] hover:text-white cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
