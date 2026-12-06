import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Code2,
  Edit3,
  Eye,
  EyeOff,
  FolderOpen,
  Gift,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CosmeticCategory,
  CosmeticJavaModelFile,
  CosmeticRarity,
  CosmeticsStoreState,
  MinecraftAccount,
  ScannedCosmeticZip,
  StoreCosmeticItem,
} from '../../shared/types';
import { DEFAULT_COSMETIC_CATEGORIES, DEFAULT_COSMETIC_RARITIES } from '../../shared/defaults';
import { CapePreview3D } from '../components/CapePreview3D';

interface OwnerStudioPageProps {
  activeAccount: MinecraftAccount | null;
  onNotify: (msg: string) => void;
}

function cleanErr(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '').trim();
}

export const OwnerStudioPage: React.FC<OwnerStudioPageProps> = ({ activeAccount, onNotify }) => {
  const [state, setState] = useState<CosmeticsStoreState | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Create / Edit Form State
  const [name, setName] = useState('');
  const [category, setCategory] = useState<CosmeticCategory>('cape');
  const [description, setDescription] = useState('');
  const [rarity, setRarity] = useState<CosmeticRarity>('epic');
  const [priceDollars, setPriceDollars] = useState('4.99');
  const [published, setPublished] = useState(true);
  const [featured, setFeatured] = useState(false);
  const [checkoutUrl, setCheckoutUrl] = useState('');
  const [previewColor, setPreviewColor] = useState('#dc2626');
  const [textureDataUrl, setTextureDataUrl] = useState<string | null>(null);
  const [sourceZipName, setSourceZipName] = useState<string | undefined>(undefined);
  const [javaModels, setJavaModels] = useState<CosmeticJavaModelFile[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Zip Import Folder State
  const [importFolderPath, setImportFolderPath] = useState<string>('');
  const [scannedZips, setScannedZips] = useState<ScannedCosmeticZip[]>([]);
  const [selectedTexByZip, setSelectedTexByZip] = useState<Record<string, number>>({});
  const [scanningZips, setScanningZips] = useState(false);

  // Custom Categories & Rarities State
  const [newCategoryLabel, setNewCategoryLabel] = useState('');
  const [newRarityLabel, setNewRarityLabel] = useState('');
  const [newRarityColor, setNewRarityColor] = useState('#ec4899');
  const [metaBusy, setMetaBusy] = useState(false);

  const formCardRef = useRef<HTMLFormElement | null>(null);

  // Player Grant Lookup State
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookedUpPlayer, setLookedUpPlayer] = useState<{
    uuid: string;
    formattedUuid: string;
    username: string;
  } | null>(null);
  const [grantItemId, setGrantItemId] = useState('');
  const [lookupErr, setLookupErr] = useState<string | null>(null);

  const actor = activeAccount?.username ?? 'Owner (Ember Studio)';

  const loadState = async () => {
    const s = await window.ember.store.getState();
    setState(s);
    if (!grantItemId && s.items.length > 0) {
      setGrantItemId(s.items[0].id);
    }
  };

  const loadImportZips = async () => {
    setScanningZips(true);
    try {
      const res = await window.ember.store.scanImportZips();
      setImportFolderPath(res.folderPath);
      setScannedZips(res.zips);
    } catch {
      // ignore if locked or unavailable
    } finally {
      setScanningZips(false);
    }
  };

  useEffect(() => {
    void loadState();
    void loadImportZips();
    const unsubStore = window.ember.store.onUpdated(() => {
      void loadState();
    });
    const unsubImports = window.ember.store.onImportsUpdated(() => {
      void loadImportZips();
    });
    return () => {
      unsubStore();
      unsubImports();
    };
  }, []);

  const categories = state?.categories ?? DEFAULT_COSMETIC_CATEGORIES;
  const rarities = state?.rarities ?? DEFAULT_COSMETIC_RARITIES;

  const getCategoryLabel = (catId: string): string =>
    categories.find((c) => c.id === catId)?.label ?? catId;

  const getRarityDef = (rarityId: string) =>
    rarities.find((r) => r.id === rarityId) ?? { id: rarityId, label: rarityId, color: '#a1a1aa' };

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCategory('cape');
    setDescription('');
    setRarity('epic');
    setPriceDollars('4.99');
    setPublished(true);
    setFeatured(false);
    setCheckoutUrl('');
    setPreviewColor('#dc2626');
    setTextureDataUrl(null);
    setSourceZipName(undefined);
    setJavaModels([]);
    setFormError(null);
  };

  const startEditing = (item: StoreCosmeticItem) => {
    setEditingId(item.id);
    setName(item.name);
    setCategory(item.category);
    setDescription(item.description);
    setRarity(item.rarity);
    setPriceDollars((item.priceCents / 100).toFixed(2));
    setPublished(item.published);
    setFeatured(item.featured);
    setCheckoutUrl(item.checkoutUrl);
    setPreviewColor(item.previewColor);
    setTextureDataUrl(item.textureDataUrl);
    setSourceZipName(item.sourceZipName);
    setJavaModels(item.javaModels ?? []);
    setFormError(null);
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const loadZipIntoForm = (zip: ScannedCosmeticZip) => {
    const texIdx = selectedTexByZip[zip.zipFileName] ?? 0;
    const chosenTex = zip.textures[texIdx] ?? zip.textures[0] ?? null;
    const looksLikeCape =
      chosenTex &&
      chosenTex.width &&
      chosenTex.height &&
      chosenTex.width === chosenTex.height * 2 &&
      [64, 128, 256, 512, 1024].includes(chosenTex.width) &&
      zip.javaModels.length === 0;

    setEditingId(null);
    setName(zip.suggestedName);
    setCategory(looksLikeCape ? 'cape' : categories.find((c) => c.id !== 'cape')?.id ?? 'wings');
    setDescription(
      zip.javaModels.length > 0
        ? `Custom cosmetic imported from ${zip.zipFileName} (${zip.javaModels.map((m) => m.fileName).join(', ')}).`
        : `Custom cosmetic imported from ${zip.zipFileName}.`
    );
    setTextureDataUrl(chosenTex ? chosenTex.dataUrl : null);
    setSourceZipName(zip.zipFileName);
    setJavaModels(zip.javaModels);
    setFormError(null);
    onNotify(`Loaded "${zip.zipFileName}" into the shop form — label it and click Publish to Store!`);
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryLabel.trim()) return;
    setMetaBusy(true);
    try {
      const created = await window.ember.store.createCategory(newCategoryLabel.trim(), actor);
      setNewCategoryLabel('');
      setCategory(created.id);
      await loadState();
      onNotify(`Created category "${created.label}".`);
    } catch (err) {
      onNotify(cleanErr(err));
    } finally {
      setMetaBusy(false);
    }
  };

  const handleAddRarity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRarityLabel.trim()) return;
    setMetaBusy(true);
    try {
      const created = await window.ember.store.createRarity(newRarityLabel.trim(), newRarityColor, actor);
      setNewRarityLabel('');
      setRarity(created.id);
      await loadState();
      onNotify(`Created rarity "${created.label}".`);
    } catch (err) {
      onNotify(cleanErr(err));
    } finally {
      setMetaBusy(false);
    }
  };

  const handleTexturePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (category === 'cape' && !file.name.toLowerCase().endsWith('.png')) {
      setFormError('Capes must be 2:1 .png files (64×32, 128×64, 256×128, 512×256, or 1024×512).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Image exceeds 2 MB limit.');
      return;
    }
    if (!name) {
      setName(file.name.replace(/\.(png|jpg|jpeg|webp)$/i, ''));
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setTextureDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsedDollars = parseFloat(priceDollars);
    const priceCents = Number.isFinite(parsedDollars) ? Math.max(0, Math.round(parsedDollars * 100)) : 0;

    setSaving(true);
    try {
      if (editingId) {
        await window.ember.store.updateItem(
          {
            id: editingId,
            name,
            category,
            description,
            rarity,
            priceCents,
            published,
            featured,
            checkoutUrl,
            previewColor,
            textureDataUrl,
            sourceZipName,
            javaModels,
          },
          actor
        );
        onNotify(`Updated "${name}" — synced to Ember Client Store.`);
      } else {
        await window.ember.store.createItem(
          {
            name,
            category,
            description,
            rarity,
            priceCents,
            published,
            featured,
            checkoutUrl,
            previewColor,
            textureDataUrl,
            sourceZipName,
            javaModels,
          },
          actor
        );
        onNotify(`Added "${name}" to Ember Client Store!`);
      }
      resetForm();
      await loadState();
    } catch (err) {
      setFormError(cleanErr(err));
    } finally {
      setSaving(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupErr(null);
    try {
      const player = await window.ember.capes.lookupPlayer(lookupQuery);
      setLookedUpPlayer(player);
    } catch (err) {
      setLookedUpPlayer(null);
      setLookupErr(cleanErr(err));
    }
  };

  const playerInventory = lookedUpPlayer
    ? state?.inventories.find((i) => i.uuid === lookedUpPlayer.uuid)
    : null;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Ember Client Studio — Owner Console</h1>
          <p className="page-subtitle">
            Add, price, preview, and publish capes & cosmetics. Published items appear immediately in the Ember Client player store.
          </p>
        </div>
        <span className="badge badge-accent" style={{ padding: '5px 12px', fontSize: 12 }}>
          OWNER / DEV APP • {state?.items.filter((i) => i.published).length ?? 0} Live Store Items
        </span>
      </div>

      {state && state.mode === 'remote' && state.connected && (
        <div className="banner banner-success">
          <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Live Sync Connected:</strong> Publishing directly to{' '}
            <code>{state.backendUrl}</code>. Additions, edits, removals, and grants update automatically for all Ember Client users within 15 seconds.
          </div>
        </div>
      )}

      {state && state.mode === 'remote' && !state.connected && (
        <div className="banner banner-danger">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Remote Store Unreachable:</strong> {state.statusMessage}
          </div>
        </div>
      )}

      {state && state.mode === 'local-dev' && (
        <div className="banner banner-warning">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Local Store Mode (This PC Only):</strong> Changes made here will <strong>not</strong> sync to other people until you configure your hosted backend URL and Admin Token in <strong>Settings</strong>.
          </div>
        </div>
      )}

      {/* Cosmetic .zip Drop Folder (.java + .png Importer) */}
      <div className="card stack" style={{ gap: 12 }}>
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="row" style={{ gap: 8 }}>
            <Archive size={17} color="var(--accent-hover)" />
            <div>
              <h2 style={{ margin: 0, fontSize: 16 }}>
                Cosmetic .zip Import Folder (.java Models & .png Textures)
              </h2>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                Drop <code>.zip</code> files containing <code>.java</code> models and <code>.png</code> textures into this folder — they appear below automatically so you can label and publish them.
              </div>
            </div>
          </div>

          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={async () => {
                const dir = await window.ember.store.openImportFolder();
                setImportFolderPath(dir);
              }}
            >
              <FolderOpen size={13} /> Open Import Folder
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                const picked = await window.ember.store.pickImportZip();
                if (picked) {
                  await loadImportZips();
                  loadZipIntoForm(picked);
                }
              }}
            >
              <Upload size={13} /> Pick .zip File
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={scanningZips}
              onClick={() => void loadImportZips()}
            >
              <RefreshCw size={13} /> {scanningZips ? 'Scanning...' : 'Rescan'}
            </button>
          </div>
        </div>

        {importFolderPath && (
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', wordBreak: 'break-all' }}>
            Folder: <code>{importFolderPath}</code>
          </div>
        )}

        {scannedZips.length === 0 ? (
          <div className="banner">
            <div>
              No <code>.zip</code> files in the import folder yet. Click <strong>Open Import Folder</strong> and drop any cosmetic <code>.zip</code> (with <code>.java</code> and/or <code>.png</code> files inside), or click <strong>Pick .zip File</strong>.
            </div>
          </div>
        ) : (
          <div className="grid-2">
            {scannedZips.map((zip) => {
              const selectedTexIdx = selectedTexByZip[zip.zipFileName] ?? 0;
              const activeTex = zip.textures[selectedTexIdx] ?? zip.textures[0] ?? null;
              const alreadyImported = (state?.items ?? []).some((i) => i.sourceZipName === zip.zipFileName);

              return (
                <div key={zip.zipFileName} className="card-elevated stack" style={{ gap: 9 }}>
                  <div className="row-between" style={{ alignItems: 'flex-start', gap: 10 }}>
                    <div className="row" style={{ gap: 10, minWidth: 0 }}>
                      <div
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: 8,
                          background: '#0d0809',
                          border: '1px solid var(--border-color)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
                          flexShrink: 0,
                        }}
                      >
                        {activeTex ? (
                          <img
                            src={activeTex.dataUrl}
                            alt={activeTex.fileName}
                            style={{ width: '100%', height: '100%', objectFit: 'contain', imageRendering: 'pixelated' }}
                          />
                        ) : (
                          <Archive size={18} color="var(--text-muted)" />
                        )}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 13.5, wordBreak: 'break-word' }}>
                          {zip.zipFileName}
                        </div>
                        <div className="row" style={{ gap: 5, marginTop: 3, flexWrap: 'wrap' }}>
                          <span className="badge">
                            <Code2 size={10} /> {zip.javaModels.length} .java
                          </span>
                          <span className="badge">
                            <ImageIcon size={10} /> {zip.textures.length} .png
                          </span>
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {(zip.fileSize / 1024).toFixed(1)} KB
                          </span>
                          {alreadyImported && <span className="badge badge-success">In Shop</span>}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => loadZipIntoForm(zip)}
                    >
                      <Plus size={12} /> Load to Form
                    </button>
                  </div>

                  {zip.javaModels.length > 0 && (
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                      {zip.javaModels.map((jm) => (
                        <div key={jm.fileName}>
                          <code>{jm.fileName}</code>
                          {jm.className ? ` • class ${jm.className}` : ''}
                          {jm.textureWidth && jm.textureHeight ? ` • ${jm.textureWidth}×${jm.textureHeight}` : ''}
                          {jm.partNames.length > 0 ? ` • ${jm.partNames.length} parts` : ''}
                        </div>
                      ))}
                    </div>
                  )}

                  {zip.textures.length > 1 && (
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Texture:</span>
                      {zip.textures.map((t, idx) => (
                        <button
                          key={t.entryPath}
                          type="button"
                          className={`btn btn-sm ${idx === selectedTexIdx ? 'btn-primary' : ''}`}
                          style={{ padding: '2px 7px', fontSize: 11 }}
                          onClick={() =>
                            setSelectedTexByZip((prev) => ({ ...prev, [zip.zipFileName]: idx }))
                          }
                        >
                          {t.fileName} {t.width && t.height ? `(${t.width}×${t.height})` : ''}
                        </button>
                      ))}
                    </div>
                  )}

                  {zip.warnings.length > 0 && (
                    <div style={{ fontSize: 11.5, color: '#f59e0b' }}>{zip.warnings.join(' ')}</div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Custom Categories & Rarities Manager */}
      <div className="grid-2">
        <div className="card stack" style={{ gap: 10 }}>
          <div className="row">
            <Tag size={15} color="var(--accent-hover)" />
            <h2 style={{ margin: 0, fontSize: 15 }}>Shop Categories ({categories.length})</h2>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {categories.map((c) => (
              <span
                key={c.id}
                className="badge"
                style={{ padding: '4px 9px', gap: 6, display: 'inline-flex', alignItems: 'center' }}
              >
                {c.label}
                {!c.builtIn && (
                  <button
                    type="button"
                    title={`Delete category "${c.label}"`}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'inline-flex',
                    }}
                    onClick={async () => {
                      await window.ember.store.deleteCategory(c.id);
                      if (category === c.id) setCategory('cape');
                      await loadState();
                      onNotify(`Removed category "${c.label}".`);
                    }}
                  >
                    <X size={11} />
                  </button>
                )}
              </span>
            ))}
          </div>
          <form onSubmit={handleAddCategory} className="row" style={{ gap: 6 }}>
            <input
              className="input"
              placeholder="New category name (e.g. Pets, Back Bling, Swords)..."
              value={newCategoryLabel}
              onChange={(e) => setNewCategoryLabel(e.target.value)}
              maxLength={32}
            />
            <button type="submit" className="btn btn-sm btn-primary" disabled={metaBusy || !newCategoryLabel.trim()}>
              <Plus size={13} /> Add
            </button>
          </form>
        </div>

        <div className="card stack" style={{ gap: 10 }}>
          <div className="row">
            <Sparkles size={15} color="var(--accent-hover)" />
            <h2 style={{ margin: 0, fontSize: 15 }}>Shop Rarities ({rarities.length})</h2>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {rarities.map((r) => (
              <span
                key={r.id}
                className="badge"
                style={{
                  padding: '4px 9px',
                  gap: 6,
                  display: 'inline-flex',
                  alignItems: 'center',
                  borderColor: `${r.color}88`,
                  color: r.color,
                }}
              >
                {r.label}
                {!r.builtIn && (
                  <button
                    type="button"
                    title={`Delete rarity "${r.label}"`}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: r.color,
                      cursor: 'pointer',
                      padding: 0,
                      display: 'inline-flex',
                    }}
                    onClick={async () => {
                      await window.ember.store.deleteRarity(r.id);
                      if (rarity === r.id) setRarity('epic');
                      await loadState();
                      onNotify(`Removed rarity "${r.label}".`);
                    }}
                  >
                    <X size={11} />
                  </button>
                )}
              </span>
            ))}
          </div>
          <form onSubmit={handleAddRarity} className="row" style={{ gap: 6 }}>
            <input
              className="input"
              placeholder="New rarity name (e.g. Mythic, Seasonal)..."
              value={newRarityLabel}
              onChange={(e) => setNewRarityLabel(e.target.value)}
              maxLength={32}
            />
            <input
              type="color"
              value={newRarityColor}
              onChange={(e) => setNewRarityColor(e.target.value)}
              title="Rarity badge color"
              style={{
                width: 42,
                height: 34,
                background: 'transparent',
                border: '1px solid var(--border-color)',
                borderRadius: 6,
                flexShrink: 0,
              }}
            />
            <button type="submit" className="btn btn-sm btn-primary" disabled={metaBusy || !newRarityLabel.trim()}>
              <Plus size={13} /> Add
            </button>
          </form>
        </div>
      </div>

      {/* Create / Edit Item Form + Live 3D Preview */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 16, alignItems: 'start' }}>
        <form ref={formCardRef} onSubmit={handleSaveItem} className="card stack" style={{ gap: 12 }}>
          <div className="row-between">
            <h2 style={{ margin: 0, fontSize: 16 }}>
              {editingId ? `Editing Cosmetic: ${name}` : 'Add New Cape or Cosmetic to Store'}
            </h2>
            {(editingId || sourceZipName || javaModels.length > 0) && (
              <button type="button" className="btn btn-sm" onClick={resetForm}>
                {editingId ? 'Cancel Edit' : 'Reset Form'}
              </button>
            )}
          </div>

          {formError && <div className="banner banner-danger">{formError}</div>}

          {(sourceZipName || javaModels.length > 0) && (
            <div className="banner banner-success">
              <Code2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ flex: 1, fontSize: 12 }}>
                <strong>Imported Package Attached:</strong>{' '}
                {sourceZipName ? <code>{sourceZipName}</code> : 'Custom Model'}{' '}
                {javaModels.length > 0 && (
                  <>
                    • {javaModels.length} Java model file{javaModels.length === 1 ? '' : 's'} (
                    {javaModels.map((m) => m.fileName).join(', ')})
                  </>
                )}
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setSourceZipName(undefined);
                  setJavaModels([]);
                }}
              >
                Detach
              </button>
            </div>
          )}

          <div className="grid-3">
            <div>
              <label className="field-label" htmlFor="st-name">
                Item Name
              </label>
              <input
                id="st-name"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Crimson Flame Cape"
                required
              />
            </div>

            <div>
              <label className="field-label" htmlFor="st-cat">
                Category
              </label>
              <select
                id="st-cat"
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value as CosmeticCategory)}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id === 'cape' ? `${c.label} (2:1 PNG + 3D)` : c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="field-label" htmlFor="st-rarity">
                Rarity
              </label>
              <select
                id="st-rarity"
                className="select"
                value={rarity}
                onChange={(e) => setRarity(e.target.value as CosmeticRarity)}
              >
                {rarities.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor="st-desc">
              Store Description
            </label>
            <input
              id="st-desc"
              className="input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe how this cape or cosmetic looks in-game..."
            />
          </div>

          <div className="grid-3">
            <div>
              <label className="field-label" htmlFor="st-price">
                Price (USD, 0 = Free)
              </label>
              <input
                id="st-price"
                type="number"
                min={0}
                step={0.01}
                className="input"
                value={priceDollars}
                onChange={(e) => setPriceDollars(e.target.value)}
              />
            </div>

            <div>
              <label className="field-label" htmlFor="st-color">
                Glow / Accent Color
              </label>
              <input
                id="st-color"
                type="color"
                value={previewColor}
                onChange={(e) => setPreviewColor(e.target.value)}
                style={{ width: '100%', height: 36, background: 'transparent', border: '1px solid var(--border-color)', borderRadius: 6 }}
              />
            </div>

            <div>
              <label className="field-label" htmlFor="st-file">
                {category === 'cape' ? 'Cape Texture (.png, 64×32+)' : 'Preview Image (Optional)'}
              </label>
              <input
                id="st-file"
                type="file"
                accept={category === 'cape' ? 'image/png' : 'image/png,image/jpeg,image/webp'}
                className="input"
                onChange={handleTexturePick}
                style={{ padding: 5 }}
              />
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor="st-checkout">
              Checkout Link (Optional — Stripe Payment Link / Tebex / Ko-fi `https://...`)
            </label>
            <input
              id="st-checkout"
              className="input"
              value={checkoutUrl}
              onChange={(e) => setCheckoutUrl(e.target.value)}
              placeholder="https://buy.stripe.com/... (leave blank for Free or Local Dev Preview)"
            />
          </div>

          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <div className="row" style={{ gap: 16 }}>
              <label className="row" style={{ gap: 6, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={published}
                  onChange={(e) => setPublished(e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                Published in Player Store
              </label>
              <label className="row" style={{ gap: 6, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                Featured Item
              </label>
            </div>

            <button type="submit" className="btn btn-primary" disabled={saving}>
              {editingId ? <Upload size={14} /> : <Plus size={14} />}
              {saving ? 'Saving...' : editingId ? 'Save Store Item' : 'Publish to Store'}
            </button>
          </div>
        </form>

        <CapePreview3D
          capeDataUrl={category === 'cape' ? textureDataUrl : null}
          capeName={name ? `${name} (${category})` : `New ${category} Preview`}
          skinUuid={lookedUpPlayer?.uuid ?? activeAccount?.id}
          skinUsername={lookedUpPlayer?.username ?? activeAccount?.username}
          skinUrl={lookedUpPlayer ? undefined : activeAccount?.skinUrl}
          cosmeticCategory={category}
          cosmeticColor={previewColor}
        />
      </div>

      {/* Store Catalog Management List */}
      <div className="card stack" style={{ gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>
          Store Catalog ({state?.items.length ?? 0} Items)
        </h2>

        <div className="grid-2">
          {(state?.items ?? []).map((item) => (
            <div
              key={item.id}
              className="card-elevated stack"
              style={{
                gap: 8,
                opacity: item.published ? 1 : 0.68,
              }}
            >
              <div className="row-between">
                <div className="row" style={{ gap: 10, minWidth: 0 }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 8,
                      background: `${item.previewColor}28`,
                      border: `1px solid ${item.previewColor}88`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      flexShrink: 0,
                    }}
                  >
                    {item.textureDataUrl ? (
                      <img
                        src={item.textureDataUrl}
                        alt={item.name}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'contain',
                          imageRendering: item.category === 'cape' ? 'pixelated' : 'auto',
                        }}
                      />
                    ) : (
                      <Sparkles size={18} color={item.previewColor} />
                    )}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{item.name}</div>
                    <div className="row" style={{ gap: 5, marginTop: 2, flexWrap: 'wrap' }}>
                      <span className="badge">{getCategoryLabel(item.category)}</span>
                      <span
                        className="badge"
                        style={{
                          borderColor: `${getRarityDef(item.rarity).color}88`,
                          color: getRarityDef(item.rarity).color,
                        }}
                      >
                        {getRarityDef(item.rarity).label}
                      </span>
                      <span className="badge badge-accent">
                        {item.priceCents === 0 ? 'FREE' : `$${(item.priceCents / 100).toFixed(2)}`}
                      </span>
                      {item.javaModels && item.javaModels.length > 0 && (
                        <span className="badge">
                          <Code2 size={10} /> {item.javaModels.length} .java
                        </span>
                      )}
                      <span className={`badge ${item.published ? 'badge-success' : 'badge-warning'}`}>
                        {item.published ? 'Live in Store' : 'Hidden Draft'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="row-between">
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  {item.checkoutUrl ? 'Stripe/External Checkout Linked' : item.priceCents === 0 ? 'Free Claim' : 'Local Dev Unlock'}
                </div>
                <div className="row" style={{ gap: 5 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    title={item.published ? 'Hide from player store' : 'Publish to player store'}
                    onClick={async () => {
                      await window.ember.store.updateItem({ id: item.id, published: !item.published }, actor);
                      await loadState();
                    }}
                  >
                    {item.published ? <EyeOff size={12} /> : <Eye size={12} />}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    title="Toggle featured"
                    onClick={async () => {
                      await window.ember.store.updateItem({ id: item.id, featured: !item.featured }, actor);
                      await loadState();
                    }}
                  >
                    <Star size={12} fill={item.featured ? '#f59e0b' : 'none'} color={item.featured ? '#f59e0b' : 'currentColor'} />
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => startEditing(item)}>
                    <Edit3 size={12} /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={async () => {
                      if (!confirm(`Delete "${item.name}" from the store?`)) return;
                      await window.ember.store.deleteItem(item.id, actor);
                      await loadState();
                      onNotify(`Deleted "${item.name}".`);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Owner Grant / Revoke + Audit Log */}
      <div className="grid-2">
        <div className="card stack" style={{ gap: 12 }}>
          <div className="row">
            <Gift size={16} color="var(--accent-hover)" />
            <h2 style={{ margin: 0, fontSize: 16 }}>Grant Cosmetics to Players</h2>
          </div>

          <form onSubmit={handleLookup} className="row">
            <input
              className="input"
              value={lookupQuery}
              onChange={(e) => setLookupQuery(e.target.value)}
              placeholder="Minecraft username or UUID..."
            />
            <button type="submit" className="btn btn-primary">
              <Search size={14} /> Lookup
            </button>
          </form>

          {lookupErr && <div className="banner banner-danger">{lookupErr}</div>}

          {lookedUpPlayer && (
            <div className="card-elevated stack" style={{ gap: 10 }}>
              <div>
                <strong>{lookedUpPlayer.username}</strong>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  UUID: <code>{lookedUpPlayer.formattedUuid}</code>
                </div>
              </div>

              <div className="row">
                <select
                  className="select"
                  value={grantItemId}
                  onChange={(e) => setGrantItemId(e.target.value)}
                >
                  {(state?.items ?? []).map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.category})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!grantItemId}
                  onClick={async () => {
                    await window.ember.store.grantItem({
                      uuid: lookedUpPlayer.uuid,
                      username: lookedUpPlayer.username,
                      itemId: grantItemId,
                      actor,
                    });
                    await loadState();
                    onNotify(`Granted cosmetic to ${lookedUpPlayer.username}.`);
                  }}
                >
                  Grant
                </button>
              </div>

              {playerInventory && playerInventory.ownedItemIds.length > 0 && (
                <div className="stack" style={{ gap: 6 }}>
                  <span className="field-label" style={{ marginBottom: 0 }}>
                    Owned by {lookedUpPlayer.username}:
                  </span>
                  {playerInventory.ownedItemIds.map((id) => {
                    const it = state?.items.find((x) => x.id === id);
                    if (!it) return null;
                    return (
                      <div key={id} className="row-between" style={{ fontSize: 12.5 }}>
                        <span className="row">
                          <CheckCircle2 size={13} color="#22c55e" /> {it.name} ({it.category})
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={async () => {
                            await window.ember.store.revokeItem({
                              uuid: lookedUpPlayer.uuid,
                              username: lookedUpPlayer.username,
                              itemId: id,
                              actor,
                            });
                            await loadState();
                          }}
                        >
                          Revoke
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="card stack" style={{ gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Studio Audit Log</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
            {(state?.auditLog ?? []).length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Store publishing, edits, grants, and claims are logged here.
              </div>
            ) : (
              (state?.auditLog ?? []).slice(0, 35).map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    padding: '7px 10px',
                    borderRadius: 6,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-color)',
                    fontSize: 12,
                  }}
                >
                  <div className="row-between">
                    <span className="badge">{entry.action}</span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {new Date(entry.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <div style={{ marginTop: 3 }}>{entry.details}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
