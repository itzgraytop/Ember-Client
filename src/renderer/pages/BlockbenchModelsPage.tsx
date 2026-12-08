import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Edit3,
  ExternalLink,
  FileArchive,
  FolderOpen,
  Image as ImageIcon,
  Info,
  Layers,
  Link2,
  Play,
  Plug,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BlockbenchAppStatus,
  BlockbenchModelAsset,
  CosmeticCategory,
  CosmeticsStoreState,
  MinecraftAccount,
  ModelCompatibilityStatus,
  NavSection,
  StoreCosmeticItem,
} from '../../shared/types';
import { DEFAULT_COSMETIC_CATEGORIES } from '../../shared/defaults';
import { CapePreview3D } from '../components/CapePreview3D';

interface BlockbenchModelsPageProps {
  activeAccount: MinecraftAccount | null;
  onNotify: (msg: string) => void;
  onNavigate: (section: NavSection) => void;
  onUseModelInShop: (modelId: string) => void;
}

function cleanErr(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '').trim();
}

function compatibilityMeta(status: ModelCompatibilityStatus): {
  label: string;
  color: string;
  bg: string;
  border: string;
  icon: React.ReactNode;
} {
  if (status === 'compatible') {
    return {
      label: 'Compatible',
      color: '#4ade80',
      bg: 'rgba(34, 197, 94, 0.14)',
      border: 'rgba(34, 197, 94, 0.45)',
      icon: <CheckCircle2 size={12} aria-hidden="true" />,
    };
  }
  if (status === 'warning') {
    return {
      label: 'Needs Attention',
      color: '#fbbf24',
      bg: 'rgba(245, 158, 11, 0.14)',
      border: 'rgba(245, 158, 11, 0.45)',
      icon: <AlertTriangle size={12} aria-hidden="true" />,
    };
  }
  return {
    label: 'Incompatible',
    color: '#f87171',
    bg: 'rgba(239, 68, 68, 0.14)',
    border: 'rgba(239, 68, 68, 0.45)',
    icon: <XCircle size={12} aria-hidden="true" />,
  };
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.readAsDataURL(file);
  });
}

function fileToText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.readAsText(file);
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.readAsDataURL(file);
  });
}

export const BlockbenchModelsPage: React.FC<BlockbenchModelsPageProps> = ({
  activeAccount,
  onNotify,
  onNavigate,
  onUseModelInShop,
}) => {
  const [models, setModels] = useState<BlockbenchModelAsset[]>([]);
  const [storeState, setStoreState] = useState<CosmeticsStoreState | null>(null);
  const [bbStatus, setBbStatus] = useState<BlockbenchAppStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [importingLabel, setImportingLabel] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<{
    kind: 'error' | 'success' | 'warning';
    text: string;
  } | null>(null);

  // Filters & Selection
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [compatFilter, setCompatFilter] = useState<'all' | ModelCompatibilityStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Modals / Panels
  const [showBlockbenchModal, setShowBlockbenchModal] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [tokenCopied, setTokenCopied] = useState(false);

  // Safe Delete / Replace Confirmation State
  const [deleteDialog, setDeleteDialog] = useState<{
    model: BlockbenchModelAsset;
    linkedItems: Array<{ id: string; name: string; published: boolean }>;
  } | null>(null);
  const [replaceSyncPrompt, setReplaceSyncPrompt] = useState<{
    model: BlockbenchModelAsset;
    linkedItems: StoreCosmeticItem[];
  } | null>(null);

  // Manual .bbmodel / .java + multi-.png Import Form State
  const [manualName, setManualName] = useState('');
  const [manualType, setManualType] = useState<CosmeticCategory>('wings');
  const [manualJavaFile, setManualJavaFile] = useState<{ name: string; content: string } | null>(null);
  const [manualTexFiles, setManualTexFiles] = useState<Array<{ name: string; dataUrl: string }>>([]);
  const [manualBbFile, setManualBbFile] = useState<{ name: string; content: string } | null>(null);
  const [manualErr, setManualErr] = useState<string | null>(null);
  const manualJavaRef = useRef<HTMLInputElement | null>(null);
  const manualTexRef = useRef<HTMLInputElement | null>(null);
  const manualBbRef = useRef<HTMLInputElement | null>(null);

  const actor = activeAccount?.username ?? 'Owner (Ember Studio)';

  const refreshAll = async (selectModelId?: string) => {
    try {
      const [list, st, appSt] = await Promise.all([
        window.ember.models.list(),
        window.ember.store.getState(),
        window.ember.models.appStatus(),
      ]);
      setModels(list);
      setStoreState(st);
      setBbStatus(appSt);
      setSelectedId((prev) => {
        if (selectModelId && list.some((m) => m.id === selectModelId)) return selectModelId;
        if (prev && list.some((m) => m.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      setImportFeedback({ kind: 'error', text: cleanErr(err) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshAll();
    const unsubModels = window.ember.models.onUpdated((evt) => {
      void refreshAll(evt?.importedId);
      if (evt?.importedName) {
        onNotify(`Model "${evt.importedName}" imported into Blockbench Models (unpublished).`);
      }
    });
    const unsubStore = window.ember.store.onUpdated(() => {
      void window.ember.store.getState().then(setStoreState);
    });
    return () => {
      unsubModels();
      unsubStore();
    };
  }, []);

  const categories = storeState?.categories ?? DEFAULT_COSMETIC_CATEGORIES;
  const storeItems = storeState?.items ?? [];

  const linkedItemsByModelId = useMemo(() => {
    const map = new Map<string, StoreCosmeticItem[]>();
    for (const item of storeItems) {
      if (!item.modelId) continue;
      const list = map.get(item.modelId) ?? [];
      list.push(item);
      map.set(item.modelId, list);
    }
    return map;
  }, [storeItems]);

  const getCategoryLabel = (catId: string): string =>
    categories.find((c) => c.id === catId)?.label ?? catId;

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return models.filter((m) => {
      if (typeFilter !== 'all' && m.cosmeticType !== typeFilter) return false;
      if (compatFilter !== 'all' && m.compatibility !== compatFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        getCategoryLabel(m.cosmeticType).toLowerCase().includes(q) ||
        (m.sourceFileName?.toLowerCase().includes(q) ?? false) ||
        (m.javaModel?.fileName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [models, search, typeFilter, compatFilter, categories]);

  const selectedModel = useMemo(
    () => models.find((m) => m.id === selectedId) ?? null,
    [models, selectedId]
  );

  const selectedLinkedItems = selectedModel
    ? linkedItemsByModelId.get(selectedModel.id) ?? []
    : [];

  const stats = useMemo(() => {
    const compatible = models.filter((m) => m.compatibility === 'compatible').length;
    const warnings = models.filter((m) => m.compatibility === 'warning').length;
    const incompatible = models.filter((m) => m.compatibility === 'incompatible').length;
    return { total: models.length, compatible, warnings, incompatible };
  }, [models]);

  // Import handlers
  const handlePickPackage = async (replaceModel?: BlockbenchModelAsset) => {
    setImportFeedback(null);
    setImportingLabel(
      replaceModel ? `Replacing "${replaceModel.name}"...` : 'Validating and importing package...'
    );
    try {
      const imported = await window.ember.models.pickAndImportPackage(replaceModel?.id);
      if (!imported) {
        setImportingLabel(null);
        return;
      }
      await refreshAll(imported.id);
      const linked = linkedItemsByModelId.get(imported.id) ?? [];
      if (replaceModel && linked.length > 0) {
        setReplaceSyncPrompt({ model: imported, linkedItems: linked });
      }
      setImportFeedback({
        kind: imported.compatibility === 'incompatible' ? 'warning' : 'success',
        text:
          imported.compatibility === 'incompatible'
            ? `Imported "${imported.name}" with compatibility errors — inspect validation details before using in Cosmetic Shop.`
            : replaceModel
              ? `Replaced "${imported.name}" in the Model Library.`
              : `Imported "${imported.name}" into Blockbench Models (not published to the player store).`,
      });
    } catch (err) {
      setImportFeedback({ kind: 'error', text: cleanErr(err) });
    } finally {
      setImportingLabel(null);
    }
  };

  const handleDroppedFiles = async (fileList: FileList) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setImportFeedback(null);

    const zipFile = files.find((f) => f.name.toLowerCase().endsWith('.zip'));
    if (zipFile) {
      if (zipFile.size > 10 * 1024 * 1024) {
        setImportFeedback({ kind: 'error', text: `"${zipFile.name}" exceeds the 10 MB package limit.` });
        return;
      }
      setImportingLabel(`Importing "${zipFile.name}"...`);
      try {
        const b64 = await fileToBase64(zipFile);
        const imported = await window.ember.models.importPackageBase64(zipFile.name, b64);
        await refreshAll(imported.id);
        setImportFeedback({
          kind: imported.compatibility === 'incompatible' ? 'warning' : 'success',
          text:
            imported.compatibility === 'incompatible'
              ? `Imported "${imported.name}", but it has compatibility errors. Review the inspector panel.`
              : `Imported "${imported.name}" into Blockbench Models (unpublished).`,
        });
      } catch (err) {
        setImportFeedback({ kind: 'error', text: cleanErr(err) });
      } finally {
        setImportingLabel(null);
      }
      return;
    }

    // Check for unsupported Bedrock .geo.json dropped directly
    const geoFile = files.find((f) => f.name.toLowerCase().endsWith('.geo.json'));
    const bbmodelFile = files.find(
      (f) =>
        f.name.toLowerCase().endsWith('.bbmodel') ||
        (f.name.toLowerCase().endsWith('.json') && !f.name.toLowerCase().endsWith('.geo.json'))
    );
    const javaFile = files.find((f) => f.name.toLowerCase().endsWith('.java'));
    const pngFiles = files.filter((f) => f.name.toLowerCase().endsWith('.png'));

    if (geoFile && !javaFile && !bbmodelFile) {
      setImportFeedback({
        kind: 'error',
        text: `"${geoFile.name}" is a Bedrock .geo.json model, which is not supported directly. Drop your Blockbench .bbmodel project or use the Ember Blockbench plugin.`,
      });
      return;
    }

    if (bbmodelFile || javaFile || pngFiles.length > 0) {
      setImportingLabel(`Importing ${bbmodelFile?.name || javaFile?.name || pngFiles[0]?.name}...`);
      try {
        const bbmodelContent = bbmodelFile ? await fileToText(bbmodelFile) : null;
        const javaContent = javaFile ? await fileToText(javaFile) : null;
        const loadedPngs = await Promise.all(
          pngFiles.map(async (f) => ({ name: f.name, dataUrl: await fileToDataUrl(f) }))
        );
        const imported = await window.ember.models.importManualFiles({
          cosmeticType: javaFile || bbmodelFile ? 'wings' : 'cape',
          javaFileName: javaFile?.name ?? null,
          javaContent,
          textureFileName: loadedPngs[0]?.name ?? null,
          textureDataUrl: loadedPngs[0]?.dataUrl ?? null,
          extraTextures: loadedPngs.slice(1),
          bbmodelFileName: bbmodelFile?.name ?? null,
          bbmodelContent,
        });
        await refreshAll(imported.id);
        setImportFeedback({
          kind: imported.compatibility === 'incompatible' ? 'warning' : 'success',
          text:
            imported.compatibility === 'incompatible'
              ? `Imported "${imported.name}", but it has compatibility errors. Review the inspector panel.`
              : `Imported "${imported.name}" (${imported.formatVersion}) into Blockbench Models (unpublished).`,
        });
      } catch (err) {
        setImportFeedback({ kind: 'error', text: cleanErr(err) });
      } finally {
        setImportingLabel(null);
      }
      return;
    }

    setImportFeedback({
      kind: 'error',
      text: `Unsupported file "${files[0].name}". Drop a Blockbench .bbmodel (Generic Model or Modded Entity), .embercosmetic.zip package, .json model, or .java + .png files.`,
    });
  };

  const handleManualImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualErr(null);
    if (!manualJavaFile && manualTexFiles.length === 0 && !manualBbFile) {
      setManualErr(
        'Select a Blockbench .bbmodel / .json model, a .java EntityModel, or a 2:1 cape .png texture.'
      );
      return;
    }
    setImportingLabel('Validating and importing files...');
    try {
      const imported = await window.ember.models.importManualFiles({
        name: manualName.trim() || undefined,
        cosmeticType: manualType,
        javaFileName: manualJavaFile?.name ?? null,
        javaContent: manualJavaFile?.content ?? null,
        textureFileName: manualTexFiles[0]?.name ?? null,
        textureDataUrl: manualTexFiles[0]?.dataUrl ?? null,
        extraTextures: manualTexFiles.slice(1),
        bbmodelFileName: manualBbFile?.name ?? null,
        bbmodelContent: manualBbFile?.content ?? null,
      });
      setShowManualModal(false);
      setManualName('');
      setManualJavaFile(null);
      setManualTexFiles([]);
      setManualBbFile(null);
      await refreshAll(imported.id);
      setImportFeedback({
        kind: imported.compatibility === 'incompatible' ? 'warning' : 'success',
        text: `Imported "${imported.name}" into Blockbench Models (unpublished).`,
      });
    } catch (err) {
      setManualErr(cleanErr(err));
    } finally {
      setImportingLabel(null);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingId || !renameValue.trim()) return;
    try {
      const updated = await window.ember.models.rename(renamingId, renameValue.trim());
      setRenamingId(null);
      await refreshAll(updated.id);
      onNotify(`Renamed model to "${updated.name}".`);
    } catch (err) {
      onNotify(cleanErr(err));
    }
  };

  const handleRequestDelete = async (model: BlockbenchModelAsset) => {
    const res = await window.ember.models.delete(model.id, { forceUnlink: false, actor });
    if (!res.deleted && res.blockedByItems && res.blockedByItems.length > 0) {
      setDeleteDialog({ model, linkedItems: res.blockedByItems });
      return;
    }
    if (res.deleted) {
      await refreshAll();
      onNotify(`Removed "${model.name}" from Blockbench Models.`);
    }
  };

  const handleConfirmUnlinkDelete = async () => {
    if (!deleteDialog) return;
    const { model } = deleteDialog;
    try {
      await window.ember.models.delete(model.id, { forceUnlink: true, actor });
      setDeleteDialog(null);
      await refreshAll();
      onNotify(`Removed "${model.name}" from library (existing store listings kept their saved copies).`);
    } catch (err) {
      onNotify(cleanErr(err));
    }
  };

  const handleLaunchBlockbench = async (modelId?: string) => {
    const res = await window.ember.models.launchBlockbench(modelId);
    if (res.launched) {
      onNotify(res.message);
    } else {
      setShowBlockbenchModal(true);
    }
  };

  const handleCopyToken = async () => {
    if (!bbStatus?.bridgeToken) return;
    try {
      await navigator.clipboard.writeText(bbStatus.bridgeToken);
      setTokenCopied(true);
      onNotify('Copied Ember Bridge Token to clipboard.');
      setTimeout(() => setTokenCopied(false), 2000);
    } catch {
      onNotify('Could not copy automatically — select and copy the token manually.');
    }
  };

  return (
    <div
      className="stack"
      style={{ gap: 16 }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        if (e.dataTransfer.files?.length) {
          void handleDroppedFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Page Header */}
      <div className="row-between" style={{ gap: 14, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ borderLeft: '3px solid var(--accent)', paddingLeft: 12 }}>
          <h1 className="page-title" style={{ fontSize: 23 }}>
            Blockbench Models
          </h1>
          <p className="page-subtitle">
            Import, validate, and preview cosmetic models locally. Models stay unpublished until you
            create and publish a listing in Cosmetic Shop.
          </p>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn"
            onClick={() => setShowBlockbenchModal(true)}
          >
            <Box size={15} color="var(--accent-hover)" /> Create in Blockbench
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setManualErr(null);
              setShowManualModal(true);
            }}
          >
            <Code2 size={15} /> Import .bbmodel / .java
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={Boolean(importingLabel)}
            onClick={() => void handlePickPackage()}
          >
            <Upload size={15} /> Import Model / Package
          </button>
        </div>
      </div>

      {/* Compact Plugin Transfer Bridge Bar */}
      <div
        className="card row-between"
        style={{
          padding: '10px 14px',
          gap: 12,
          flexWrap: 'wrap',
          background: 'var(--bg-surface)',
        }}
      >
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <span
            className={`badge ${bbStatus?.bridgeRunning ? 'badge-success' : ''}`}
            style={{ padding: '4px 10px', fontSize: 11.5 }}
          >
            <Plug size={12} />
            {bbStatus?.bridgeRunning
              ? `Blockbench Plugin Bridge Active (127.0.0.1:${bbStatus.bridgePort})`
              : 'Blockbench Plugin Bridge Paused'}
          </span>
          {bbStatus?.bridgeRunning && (
            <div className="row" style={{ gap: 6 }}>
              <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>Session Token:</span>
              <code
                style={{
                  fontSize: 11.5,
                  padding: '2px 7px',
                  borderRadius: 5,
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-color)',
                  userSelect: 'all',
                }}
              >
                {bbStatus.bridgeToken}
              </code>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '3px 8px' }}
                onClick={() => void handleCopyToken()}
                aria-label="Copy Blockbench bridge session token"
              >
                {tokenCopied ? <Check size={12} color="#4ade80" /> : <Copy size={12} />}
                {tokenCopied ? 'Copied' : 'Copy'}
              </button>
            </div>
          )}
        </div>

        <div className="row" style={{ gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={async () => {
              const next = await window.ember.models.toggleBridge(!bbStatus?.bridgeRunning);
              setBbStatus(next);
            }}
          >
            {bbStatus?.bridgeRunning ? 'Pause Bridge' : 'Enable Bridge'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void window.ember.models.revealPlugin()}
          >
            <FolderOpen size={12} /> Plugin File
          </button>
        </div>
      </div>

      {/* Drag & Drop / Import Progress / Feedback */}
      {dragActive && (
        <div
          className="banner"
          style={{
            borderColor: 'var(--accent)',
            background: 'var(--accent-soft)',
            color: 'var(--text-primary)',
            justifyContent: 'center',
            padding: 18,
          }}
        >
          <FileArchive size={18} color="var(--accent-hover)" />
          <strong>
            Drop a Blockbench .bbmodel (Generic Model or Modded Entity), .embercosmetic.zip package,
            or .java + .png files anywhere to import
          </strong>
        </div>
      )}

      {importingLabel && (
        <div className="banner" style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)' }}>
          <RefreshCw size={15} color="var(--accent-hover)" />
          <span>{importingLabel}</span>
        </div>
      )}

      {importFeedback && (
        <div
          className={`banner ${
            importFeedback.kind === 'error'
              ? 'banner-danger'
              : importFeedback.kind === 'warning'
                ? 'banner-warning'
                : 'banner-success'
          } row-between`}
        >
          <div className="row" style={{ gap: 8 }}>
            {importFeedback.kind === 'error' ? (
              <XCircle size={15} style={{ flexShrink: 0 }} />
            ) : importFeedback.kind === 'warning' ? (
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
            ) : (
              <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
            )}
            <span>{importFeedback.text}</span>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '2px 6px' }}
            aria-label="Dismiss message"
            onClick={() => setImportFeedback(null)}
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="card row-between" style={{ padding: '11px 14px', gap: 10, flexWrap: 'wrap' }}>
        <div className="row" style={{ gap: 8, flex: '1 1 280px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: '1 1 210px', maxWidth: 320 }}>
            <Search
              size={14}
              color="var(--text-muted)"
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 32, paddingTop: 7, paddingBottom: 7 }}
              placeholder="Search imported models..."
              aria-label="Search Blockbench models"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="select"
            aria-label="Filter by cosmetic type"
            style={{ width: 'auto', minWidth: 135, padding: '7px 10px', fontSize: 12.5 }}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="all">All Types</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            className="select"
            aria-label="Filter by compatibility"
            style={{ width: 'auto', minWidth: 145, padding: '7px 10px', fontSize: 12.5 }}
            value={compatFilter}
            onChange={(e) => setCompatFilter(e.target.value as 'all' | ModelCompatibilityStatus)}
          >
            <option value="all">All Statuses ({stats.total})</option>
            <option value="compatible">Compatible ({stats.compatible})</option>
            <option value="warning">Needs Attention ({stats.warnings})</option>
            <option value="incompatible">Incompatible ({stats.incompatible})</option>
          </select>
        </div>

        <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
          Showing {filteredModels.length} of {models.length}{' '}
          {models.length === 1 ? 'model' : 'models'}
        </span>
      </div>

      {/* Main Split: Model Grid + Live Inspector */}
      {loading ? (
        <div className="card" style={{ padding: 36, textAlign: 'center', color: 'var(--text-secondary)' }}>
          Loading Blockbench Model Library...
        </div>
      ) : models.length === 0 ? (
        <div
          className="card stack"
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            padding: '44px 24px',
            gap: 12,
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: 54,
              height: 54,
              borderRadius: 12,
              background: 'var(--accent-soft)',
              border: '1px solid var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Box size={26} color="var(--accent-hover)" />
          </div>
          <h2 style={{ margin: 0, fontSize: 17 }}>No Blockbench Models Imported Yet</h2>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', maxWidth: 480 }}>
            Build a <strong>Generic Model</strong> or <strong>Modded Entity</strong> in Blockbench
            and send it with the Ember Client plugin, drop a <code>.bbmodel</code> or{' '}
            <code>.embercosmetic.zip</code> here, or import a <code>.java</code> model and{' '}
            <code>.png</code> texture.
          </p>
          <div className="row" style={{ gap: 8, marginTop: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handlePickPackage()}
            >
              <Upload size={14} /> Import .bbmodel / Package
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setShowManualModal(true)}
            >
              <Code2 size={14} /> Import Files
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setShowBlockbenchModal(true)}
            >
              <Box size={14} /> Create in Blockbench
            </button>
          </div>
        </div>
      ) : (
        <div className={selectedModel ? 'studio-library-split' : ''}>
          {/* Model Library Grid */}
          {filteredModels.length === 0 ? (
            <div className="card stack" style={{ alignItems: 'center', padding: 36, gap: 10 }}>
              <Search size={22} color="var(--text-muted)" />
              <div style={{ fontWeight: 700 }}>No models match your filters</div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setSearch('');
                  setTypeFilter('all');
                  setCompatFilter('all');
                }}
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))',
                gap: 12,
              }}
            >
              {filteredModels.map((model) => {
                const compat = compatibilityMeta(model.compatibility);
                const linked = linkedItemsByModelId.get(model.id) ?? [];
                const active = selectedId === model.id;
                const thumb = model.thumbnailDataUrl || model.textureDataUrl;
                const isThumbPhoto = Boolean(model.thumbnailDataUrl);

                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => setSelectedId(model.id)}
                    className="card"
                    style={{
                      padding: 0,
                      overflow: 'hidden',
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      borderColor: active ? 'var(--accent)' : 'var(--border-color)',
                      boxShadow: active ? '0 0 0 1px var(--accent)' : 'none',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {/* Preview Banner */}
                    <div
                      style={{
                        position: 'relative',
                        height: 118,
                        width: '100%',
                        background:
                          'radial-gradient(circle at 50% 40%, rgba(220,38,38,0.16) 0%, #0a0607 100%)',
                        borderBottom: '1px solid var(--border-color)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                      }}
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={model.name}
                          style={{
                            width: isThumbPhoto ? '100%' : '72%',
                            height: isThumbPhoto ? '100%' : '72%',
                            objectFit: isThumbPhoto ? 'cover' : 'contain',
                            imageRendering: isThumbPhoto ? 'auto' : 'pixelated',
                          }}
                        />
                      ) : (
                        <Box size={28} color="var(--text-muted)" />
                      )}

                      <span
                        className="badge"
                        style={{
                          position: 'absolute',
                          top: 8,
                          left: 8,
                          background: 'rgba(10, 6, 7, 0.86)',
                          borderColor: compat.border,
                          color: compat.color,
                        }}
                      >
                        {compat.icon} {compat.label}
                      </span>

                      {linked.length > 0 && (
                        <span
                          className="badge badge-accent"
                          style={{
                            position: 'absolute',
                            top: 8,
                            right: 8,
                            background: 'rgba(220, 38, 38, 0.85)',
                            color: '#fff',
                          }}
                        >
                          <Link2 size={10} /> {linked.length} in Store
                        </span>
                      )}
                    </div>

                    {/* Metadata */}
                    <div className="stack" style={{ padding: 11, gap: 6, width: '100%' }}>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: 13.5,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {model.name}
                      </div>

                      <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
                        <span className="badge">{getCategoryLabel(model.cosmeticType)}</span>
                        <span className="badge">
                          {model.supportedEdition === 'java' ? 'Java Edition' : 'Unsupported'}
                        </span>
                      </div>

                      <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                        {model.formatVersion}
                        {model.javaModel ? ` • ${model.boneCount} bones, ${model.cubeCount} cubes` : ''}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Selected Model Inspector Panel */}
          {selectedModel && (
            <div className="card stack" style={{ gap: 12, position: 'sticky', top: 0 }}>
              {/* Inspector Header + Rename */}
              {renamingId === selectedModel.id ? (
                <form onSubmit={handleRenameSubmit} className="row" style={{ gap: 6 }}>
                  <input
                    className="input"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    aria-label="New model name"
                    autoFocus
                  />
                  <button type="submit" className="btn btn-sm btn-primary">
                    Save
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setRenamingId(null)}
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <div className="row-between" style={{ gap: 8, alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <h2 style={{ margin: 0, fontSize: 16.5 }}>{selectedModel.name}</h2>
                    <div className="row" style={{ gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                      {(() => {
                        const c = compatibilityMeta(selectedModel.compatibility);
                        return (
                          <span
                            className="badge"
                            style={{ background: c.bg, borderColor: c.border, color: c.color }}
                          >
                            {c.icon} {c.label}
                          </span>
                        );
                      })()}
                      <span className="badge">{getCategoryLabel(selectedModel.cosmeticType)}</span>
                      <span className="badge">
                        {selectedModel.supportedEdition === 'java' ? 'Java Edition' : 'Unsupported'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    title="Rename model"
                    aria-label="Rename model"
                    onClick={() => {
                      setRenamingId(selectedModel.id);
                      setRenameValue(selectedModel.name);
                    }}
                  >
                    <Edit3 size={12} />
                  </button>
                </div>
              )}

              {/* Live 3D Preview */}
              <CapePreview3D
                capeDataUrl={
                  selectedModel.formatKind === 'cape-png' ? selectedModel.textureDataUrl : null
                }
                capeName={selectedModel.name}
                skinUuid={activeAccount?.id}
                skinUsername={activeAccount?.username}
                skinUrl={activeAccount?.skinUrl}
                cosmeticCategory={selectedModel.cosmeticType}
                javaModels={selectedModel.javaModel ? [selectedModel.javaModel] : []}
                modelTextureDataUrl={selectedModel.textureDataUrl}
                modelTextures={selectedModel.textures ?? null}
                modelAnimations={selectedModel.animations ?? null}
                modelTransform={selectedModel.javaModel ? selectedModel.defaultTransform : null}
                canvasHeight={280}
                onCaptureSnapshot={async (dataUrl) => {
                  try {
                    const updated = await window.ember.models.updateMetadata(selectedModel.id, {
                      thumbnailDataUrl: dataUrl,
                    });
                    await refreshAll(updated.id);
                    onNotify(`Saved 3D thumbnail for "${updated.name}".`);
                  } catch (err) {
                    onNotify(cleanErr(err));
                  }
                }}
              />

              {/* Primary Action: Use in Cosmetic Shop */}
              <div className="stack" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={selectedModel.compatibility === 'incompatible'}
                  onClick={() => onUseModelInShop(selectedModel.id)}
                  style={{ width: '100%' }}
                >
                  <Sparkles size={14} /> Use in Cosmetic Shop <ArrowRight size={14} />
                </button>
                {selectedModel.compatibility === 'incompatible' && (
                  <div style={{ fontSize: 11.5, color: '#f87171' }}>
                    Resolve the validation error(s) below or replace this model before using it in a
                    store listing.
                  </div>
                )}
              </div>

              {/* Validation Results */}
              <div className="card-elevated stack" style={{ gap: 7, padding: 12 }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: 'var(--text-muted)',
                  }}
                >
                  Validation &amp; Compatibility
                </div>
                {selectedModel.issues.length === 0 ? (
                  <div className="row" style={{ gap: 7, fontSize: 12, color: '#4ade80' }}>
                    <CheckCircle2 size={14} />
                    <span>All format, geometry, and texture checks passed for Java Edition.</span>
                  </div>
                ) : (
                  selectedModel.issues.map((iss, idx) => (
                    <div
                      key={`${iss.code}-${idx}`}
                      className="row"
                      style={{
                        gap: 7,
                        alignItems: 'flex-start',
                        fontSize: 12,
                        color: iss.severity === 'error' ? '#fca5a5' : '#fde68a',
                      }}
                    >
                      {iss.severity === 'error' ? (
                        <XCircle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                      ) : (
                        <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                      )}
                      <span>{iss.message}</span>
                    </div>
                  ))
                )}
              </div>

              {/* Texture & Asset Metadata */}
              <div className="card-elevated stack" style={{ gap: 8, padding: 12, fontSize: 12 }}>
                <div className="row" style={{ gap: 10 }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 7,
                      background: '#0a0607',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      flexShrink: 0,
                    }}
                  >
                    {selectedModel.textureDataUrl ? (
                      <img
                        src={selectedModel.textureDataUrl}
                        alt="Model texture"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'contain',
                          imageRendering: 'pixelated',
                        }}
                      />
                    ) : (
                      <ImageIcon size={17} color="var(--text-muted)" />
                    )}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>
                      {selectedModel.textures && selectedModel.textures.length > 1
                        ? `${selectedModel.textures.length} Textures (${selectedModel.textures.map((t) => t.name).join(', ')})`
                        : selectedModel.textureFileName || 'No PNG texture attached'}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                      {selectedModel.textureWidth && selectedModel.textureHeight
                        ? `${selectedModel.textureWidth}×${selectedModel.textureHeight} px PNG`
                        : 'Missing texture'}
                      {selectedModel.javaModel?.textureWidth
                        ? ` • Model UV ${selectedModel.javaModel.textureWidth}×${selectedModel.javaModel.textureHeight}`
                        : ''}
                    </div>
                  </div>
                </div>

                {selectedModel.textures && selectedModel.textures.length > 1 && (
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {selectedModel.textures.map((tex) => (
                      <div
                        key={`${tex.index}-${tex.name}`}
                        className="row"
                        style={{
                          gap: 6,
                          padding: '3px 7px',
                          borderRadius: 6,
                          background: '#0a0607',
                          border: '1px solid var(--border-color)',
                          fontSize: 11,
                        }}
                      >
                        <img
                          src={tex.dataUrl}
                          alt={tex.name}
                          style={{
                            width: 18,
                            height: 18,
                            objectFit: 'contain',
                            imageRendering: 'pixelated',
                          }}
                        />
                        <span>
                          #{tex.index} {tex.name}
                          {tex.width && tex.height ? ` (${tex.width}×${tex.height})` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {selectedModel.animations && selectedModel.animations.length > 0 && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    Animations:{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {selectedModel.animations
                        .map((a) => `${a.name} (${a.length.toFixed(2)}s, ${a.loop})`)
                        .join(', ')}
                    </strong>
                  </div>
                )}

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 6,
                    paddingTop: 6,
                    borderTop: '1px solid var(--border-color)',
                    fontSize: 11.5,
                    color: 'var(--text-secondary)',
                  }}
                >
                  <div>
                    Format: <strong style={{ color: 'var(--text-primary)' }}>{selectedModel.formatVersion}</strong>
                  </div>
                  <div>
                    Geometry:{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {selectedModel.boneCount} bones / {selectedModel.cubeCount} cubes
                    </strong>
                  </div>
                  <div>
                    Source:{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {selectedModel.source === 'blockbench-plugin'
                        ? 'Blockbench Plugin'
                        : selectedModel.source === 'package-import'
                          ? 'Package Import'
                          : 'Manual Files'}
                    </strong>
                  </div>
                  <div>
                    Editable Source:{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {selectedModel.hasBbmodelSource ? '.bbmodel saved' : 'None'}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Linked Store Items */}
              <div className="card-elevated stack" style={{ gap: 6, padding: 12 }}>
                <div className="row-between">
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: 'var(--text-muted)',
                    }}
                  >
                    Store Usage ({selectedLinkedItems.length})
                  </span>
                  {selectedLinkedItems.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '2px 8px', fontSize: 11 }}
                      onClick={() => onNavigate('studio')}
                    >
                      Open Cosmetic Shop
                    </button>
                  )}
                </div>
                {selectedLinkedItems.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Not linked to any store listing yet.
                  </div>
                ) : (
                  selectedLinkedItems.map((item) => (
                    <div key={item.id} className="row-between" style={{ fontSize: 12 }}>
                      <span style={{ fontWeight: 600 }}>{item.name}</span>
                      <span className={`badge ${item.published ? 'badge-success' : 'badge-warning'}`}>
                        {item.published ? 'Published' : 'Draft'}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {/* Inspector Management Actions */}
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => void handlePickPackage(selectedModel)}
                >
                  <RefreshCw size={12} /> Replace Package
                </button>
                {selectedModel.hasBbmodelSource && bbStatus?.desktopInstalled && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleLaunchBlockbench(selectedModel.id)}
                  >
                    <Play size={12} /> Edit in Blockbench
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  aria-label={`Remove ${selectedModel.name}`}
                  onClick={() => void handleRequestDelete(selectedModel)}
                >
                  <Trash2 size={12} /> Remove
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: CREATE IN BLOCKBENCH & PLUGIN SETUP                          */}
      {/* =================================================================== */}
      {showBlockbenchModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create in Blockbench"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
          onClick={() => setShowBlockbenchModal(false)}
        >
          <div
            className="card stack"
            style={{ maxWidth: 560, width: '100%', gap: 14 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row-between">
              <div className="row" style={{ gap: 8 }}>
                <Box size={18} color="var(--accent-hover)" />
                <h2 style={{ margin: 0, fontSize: 16.5 }}>Create in Blockbench</h2>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Close modal"
                onClick={() => setShowBlockbenchModal(false)}
              >
                <X size={13} />
              </button>
            </div>

            <div className="card-elevated stack" style={{ gap: 10 }}>
              <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>Blockbench Desktop</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {bbStatus?.desktopInstalled
                      ? `Detected at ${bbStatus.desktopPath}`
                      : 'Not detected in standard install folders. You can use Blockbench Web or install Blockbench Desktop from blockbench.net.'}
                  </div>
                </div>
                <span className={`badge ${bbStatus?.desktopInstalled ? 'badge-success' : ''}`}>
                  {bbStatus?.desktopInstalled ? 'Installed' : 'Not Detected'}
                </span>
              </div>

              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {bbStatus?.desktopInstalled && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      void handleLaunchBlockbench();
                      setShowBlockbenchModal(false);
                    }}
                  >
                    <Play size={14} /> Launch Blockbench Desktop
                  </button>
                )}
                <button
                  type="button"
                  className={`btn ${bbStatus?.desktopInstalled ? '' : 'btn-primary'}`}
                  onClick={() => void window.ember.system.openExternal('https://web.blockbench.net/')}
                >
                  <ExternalLink size={14} /> Open Blockbench Web
                </button>
                {!bbStatus?.desktopInstalled && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void window.ember.system.openExternal('https://www.blockbench.net/downloads')}
                  >
                    <ExternalLink size={14} /> Download Blockbench
                  </button>
                )}
              </div>
            </div>

            <div className="card-elevated stack" style={{ gap: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                Connect the Ember Client Blockbench Plugin
              </div>
              <ol
                style={{
                  margin: 0,
                  paddingLeft: 18,
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <li>
                  In Blockbench, open <strong>File → Plugins… → Load Plugin from File</strong>.
                </li>
                <li>
                  Select <code>ember_cosmetics.js</code> (click <strong>Reveal Plugin File</strong>{' '}
                  below to locate it).
                </li>
                <li>
                  Use <strong>Ember Client → Send Cosmetic to Ember</strong> (paste the session
                  token) or <strong>Export Ember Cosmetic</strong> to save an{' '}
                  <code>.embercosmetic.zip</code> package.
                </li>
              </ol>
              <div className="row" style={{ gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void window.ember.models.revealPlugin()}
                >
                  <FolderOpen size={13} /> Reveal Plugin File
                </button>
                <button type="button" className="btn btn-sm" onClick={() => void handleCopyToken()}>
                  <Copy size={13} /> Copy Session Token
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: MANUAL .JAVA + .PNG IMPORT                                   */}
      {/* =================================================================== */}
      {showManualModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Import Java model and PNG texture"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
          onClick={() => setShowManualModal(false)}
        >
          <form
            onSubmit={handleManualImportSubmit}
            className="card stack"
            style={{ maxWidth: 520, width: '100%', gap: 13 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row-between">
              <div className="row" style={{ gap: 8 }}>
                <Code2 size={17} color="var(--accent-hover)" />
                <h2 style={{ margin: 0, fontSize: 16 }}>Import Supported Model &amp; Texture Files</h2>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Close modal"
                onClick={() => setShowManualModal(false)}
              >
                <X size={13} />
              </button>
            </div>

            {manualErr && <div className="banner banner-danger">{manualErr}</div>}

            <div className="grid-2">
              <div>
                <label className="field-label" htmlFor="man-name">
                  Model Name (Optional)
                </label>
                <input
                  id="man-name"
                  className="input"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Auto-filled from file name"
                />
              </div>
              <div>
                <label className="field-label" htmlFor="man-type">
                  Cosmetic Type
                </label>
                <select
                  id="man-type"
                  className="select"
                  value={manualType}
                  onChange={(e) => setManualType(e.target.value as CosmeticCategory)}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* .java Picker */}
            <div className="card-elevated row-between" style={{ gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>Blockbench Java Model (.java)</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  {manualJavaFile ? manualJavaFile.name : 'Required for 3D cosmetics (optional for 2:1 capes)'}
                </div>
              </div>
              <input
                ref={manualJavaRef}
                type="file"
                accept=".java"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setManualJavaFile({ name: f.name, content: await fileToText(f) });
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => manualJavaRef.current?.click()}
              >
                <Upload size={12} /> {manualJavaFile ? 'Change' : 'Pick .java'}
              </button>
            </div>

            {/* .png Picker (supports multiple PNG textures) */}
            <div className="card-elevated row-between" style={{ gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>Texture File(s) (.png)</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  {manualTexFiles.length > 0
                    ? manualTexFiles.map((t) => t.name).join(', ')
                    : 'Optional if .bbmodel embeds textures — select 1 or multiple PNGs'}
                </div>
              </div>
              <input
                ref={manualTexRef}
                type="file"
                accept="image/png,.png"
                multiple
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const list = e.target.files ? Array.from(e.target.files) : [];
                  if (list.length > 0) {
                    const loaded = await Promise.all(
                      list.map(async (f) => ({ name: f.name, dataUrl: await fileToDataUrl(f) }))
                    );
                    setManualTexFiles(loaded);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => manualTexRef.current?.click()}
              >
                <Upload size={12} /> {manualTexFiles.length > 0 ? 'Change' : 'Pick .png(s)'}
              </button>
            </div>

            {/* Blockbench .bbmodel / .json Project Picker */}
            <div className="card-elevated row-between" style={{ gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>
                  Blockbench Model (.bbmodel / .json)
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  {manualBbFile
                    ? manualBbFile.name
                    : 'Generic Model, Modded Entity, or Java Block/Item (auto-extracts embedded texture)'}
                </div>
              </div>
              <input
                ref={manualBbRef}
                type="file"
                accept=".bbmodel,.json"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setManualBbFile({ name: f.name, content: await fileToText(f) });
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => manualBbRef.current?.click()}
              >
                <Upload size={12} /> {manualBbFile ? 'Change' : 'Pick .bbmodel'}
              </button>
            </div>

            <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setShowManualModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={Boolean(importingLabel)}>
                <Upload size={14} /> Import to Library
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: SAFE DELETE CONFIRMATION FOR LINKED MODELS                   */}
      {/* =================================================================== */}
      {deleteDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm model removal"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
          onClick={() => setDeleteDialog(null)}
        >
          <div
            className="card stack"
            style={{ maxWidth: 480, width: '100%', gap: 12 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row" style={{ gap: 8 }}>
              <AlertTriangle size={18} color="#f59e0b" />
              <h2 style={{ margin: 0, fontSize: 16 }}>Model Is Used by Store Listings</h2>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              <strong>{deleteDialog.model.name}</strong> is linked to{' '}
              {deleteDialog.linkedItems.length} store{' '}
              {deleteDialog.linkedItems.length === 1 ? 'listing' : 'listings'}:
            </p>
            <div className="card-elevated stack" style={{ gap: 6, padding: 10 }}>
              {deleteDialog.linkedItems.map((it) => (
                <div key={it.id} className="row-between" style={{ fontSize: 12.5 }}>
                  <span>{it.name}</span>
                  <span className={`badge ${it.published ? 'badge-success' : 'badge-warning'}`}>
                    {it.published ? 'Published' : 'Draft'}
                  </span>
                </div>
              ))}
            </div>
            <div className="row" style={{ gap: 7, fontSize: 12, color: 'var(--text-secondary)' }}>
              <Info size={14} style={{ flexShrink: 0 }} />
              <span>
                Removing this model from the library will unlink it from these listings while
                keeping their already-saved model &amp; texture snapshots intact so the store will
                not break.
              </span>
            </div>
            <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setDeleteDialog(null)}>
                Keep Model
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void handleConfirmUnlinkDelete()}
              >
                <Trash2 size={13} /> Unlink &amp; Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: SYNC REPLACED MODEL TO LINKED STORE ITEMS?                   */}
      {/* =================================================================== */}
      {replaceSyncPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Update linked store items"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
          onClick={() => setReplaceSyncPrompt(null)}
        >
          <div
            className="card stack"
            style={{ maxWidth: 480, width: '100%', gap: 12 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row" style={{ gap: 8 }}>
              <Layers size={18} color="var(--accent-hover)" />
              <h2 style={{ margin: 0, fontSize: 16 }}>Update Linked Store Listings?</h2>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              <strong>{replaceSyncPrompt.model.name}</strong> was replaced in the Model Library.{' '}
              {replaceSyncPrompt.linkedItems.length} store{' '}
              {replaceSyncPrompt.linkedItems.length === 1 ? 'listing uses' : 'listings use'} this
              model. Would you like to push the updated model &amp; texture to those listings now,
              or keep their current store snapshots unchanged?
            </p>
            <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setReplaceSyncPrompt(null)}>
                Keep Store Unchanged
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={replaceSyncPrompt.model.compatibility === 'incompatible'}
                onClick={async () => {
                  const target = replaceSyncPrompt.model;
                  setReplaceSyncPrompt(null);
                  try {
                    const count = await window.ember.models.syncToLinkedItems(target.id, actor);
                    onNotify(`Updated ${count} linked store listing(s) with "${target.name}".`);
                  } catch (err) {
                    onNotify(cleanErr(err));
                  }
                }}
              >
                <RefreshCw size={13} /> Update Linked Listings
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
