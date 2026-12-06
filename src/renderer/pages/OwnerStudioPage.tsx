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
  RotateCcw,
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
  const [catalogPhotoDataUrl, setCatalogPhotoDataUrl] = useState<string | null>(null);
  const [sourceZipName, setSourceZipName] = useState<string | undefined>(undefined);
  const [javaModels, setJavaModels] = useState<CosmeticJavaModelFile[]>([]);
  const [selectedJavaModelIdx, setSelectedJavaModelIdx] = useState<number>(0);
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
  const catalogPhotoInputRef = useRef<HTMLInputElement | null>(null);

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
    if (s.categories.length > 0 && !s.categories.some((c) => c.id === category)) {
      setCategory(s.categories[0].id);
    }
    if (s.rarities.length > 0 && !s.rarities.some((r) => r.id === rarity)) {
      setRarity(s.rarities[0].id);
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

  const activeOrderedJavaModels =
    javaModels.length > 1 && selectedJavaModelIdx > 0 && selectedJavaModelIdx < javaModels.length
      ? [
          javaModels[selectedJavaModelIdx],
          ...javaModels.filter((_, idx) => idx !== selectedJavaModelIdx),
        ]
      : javaModels;

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCategory(categories[0]?.id ?? 'cape');
    setDescription('');
    setRarity(rarities[0]?.id ?? 'epic');
    setPriceDollars('4.99');
    setPublished(true);
    setFeatured(false);
    setCheckoutUrl('');
    setPreviewColor('#dc2626');
    setTextureDataUrl(null);
    setCatalogPhotoDataUrl(null);
    setSourceZipName(undefined);
    setJavaModels([]);
    setSelectedJavaModelIdx(0);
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
    setCatalogPhotoDataUrl(item.catalogPhotoDataUrl ?? null);
    setSourceZipName(item.sourceZipName);
    setJavaModels(item.javaModels ?? []);
    setSelectedJavaModelIdx(0);
    setFormError(null);
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const loadZipIntoBuilder = (zip: ScannedCosmeticZip, texIndexOverride?: number) => {
    const texIdx = texIndexOverride ?? selectedTexByZip[zip.zipFileName] ?? 0;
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
    if (looksLikeCape && categories.some((c) => c.id === 'cape')) {
      setCategory('cape');
    } else if (zip.javaModels.length > 0 && category === 'cape') {
      setCategory(categories.find((c) => c.id !== 'cape')?.id ?? categories[0]?.id ?? 'wings');
    }
    setDescription(
      zip.javaModels.length > 0
        ? `Custom 3D cosmetic imported from ${zip.zipFileName} (${zip.javaModels.map((m) => m.fileName).join(', ')}).`
        : `Custom cosmetic imported from ${zip.zipFileName}.`
    );
    setTextureDataUrl(chosenTex ? chosenTex.dataUrl : null);
    setSourceZipName(zip.zipFileName);
    setJavaModels(zip.javaModels);
    setSelectedJavaModelIdx(0);
    setFormError(null);
    onNotify(
      zip.javaModels.length > 0
        ? `Loaded 3D model from "${zip.zipFileName}" into live 3D Preview!`
        : `Loaded "${zip.zipFileName}" into the cosmetic builder.`
    );
  };

  const handleTexturePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (category === 'cape' && javaModels.length === 0 && !file.name.toLowerCase().endsWith('.png')) {
      setFormError('Capes must be 2:1 .png files (64×32, 128×64, 256×128, 512×256, or 1024×512).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Texture image exceeds 2 MB limit.');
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

  const handleCatalogPhotoPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Store catalog photo exceeds 2 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCatalogPhotoDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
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
      onNotify(`Added category "${created.label}".`);
    } catch (err) {
      onNotify(cleanErr(err));
    } finally {
      setMetaBusy(false);
    }
  };

  const handleDeleteCategory = async (id: string, label: string) => {
    if (categories.length <= 1) {
      onNotify('Keep at least one category in the store.');
      return;
    }
    setMetaBusy(true);
    try {
      await window.ember.store.deleteCategory(id);
      const remaining = categories.filter((c) => c.id !== id);
      if (category === id && remaining[0]) setCategory(remaining[0].id);
      await loadState();
      onNotify(`Removed category "${label}".`);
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
      const created = await window.ember.store.createRarity(
        newRarityLabel.trim(),
        newRarityColor,
        actor
      );
      setNewRarityLabel('');
      setRarity(created.id);
      await loadState();
      onNotify(`Added rarity "${created.label}".`);
    } catch (err) {
      onNotify(cleanErr(err));
    } finally {
      setMetaBusy(false);
    }
  };

  const handleDeleteRarity = async (id: string, label: string) => {
    if (rarities.length <= 1) {
      onNotify('Keep at least one rarity in the store.');
      return;
    }
    setMetaBusy(true);
    try {
      await window.ember.store.deleteRarity(id);
      const remaining = rarities.filter((r) => r.id !== id);
      if (rarity === id && remaining[0]) setRarity(remaining[0].id);
      await loadState();
      onNotify(`Removed rarity "${label}".`);
    } catch (err) {
      onNotify(cleanErr(err));
    } finally {
      setMetaBusy(false);
    }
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
            catalogPhotoDataUrl,
            sourceZipName,
            javaModels: activeOrderedJavaModels,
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
            catalogPhotoDataUrl,
            sourceZipName,
            javaModels: activeOrderedJavaModels,
          },
          actor
        );
        onNotify(`Published "${name}" to Ember Client Store!`);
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

  const activeRarity = getRarityDef(rarity);
  const parsedPriceNum = parseFloat(priceDollars);
  const previewPriceLabel =
    !Number.isFinite(parsedPriceNum) || parsedPriceNum <= 0
      ? 'FREE'
      : `$${parsedPriceNum.toFixed(2)}`;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Ember Client Studio — Owner Console</h1>
          <p className="page-subtitle">
            Import 3D <code>.java</code> + <code>.png</code> cosmetics from <code>.zip</code> packages, set custom catalog photos, manage categories & rarities, and publish live.
          </p>
        </div>
        <span className="badge badge-accent" style={{ padding: '5px 12px', fontSize: 12 }}>
          OWNER STUDIO • {state?.items.filter((i) => i.published).length ?? 0} Live Store Items
        </span>
      </div>

      {state && state.mode === 'remote' && state.connected && (
        <div className="banner banner-success">
          <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Live Sync Connected:</strong> Publishing directly to{' '}
            <code>{state.backendUrl}</code>. Additions, edits, removals, categories, rarities, and grants update live for all Ember Client users.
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

      {/* REWORKED: Cosmetic Builder + Live .java 3D Model Studio */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 16, alignItems: 'start' }}>
        <form ref={formCardRef} onSubmit={handleSaveItem} className="card stack" style={{ gap: 14 }}>
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16.5 }}>
                {editingId ? `Editing Cosmetic: ${name}` : 'Cosmetic Studio Builder'}
              </h2>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                Select a <code>.zip</code> from your drop folder to preview its real <code>.java</code> 3D model live, or upload textures directly.
              </div>
            </div>
            {(editingId || sourceZipName || javaModels.length > 0 || catalogPhotoDataUrl) && (
              <button type="button" className="btn btn-sm" onClick={resetForm}>
                <RotateCcw size={12} /> {editingId ? 'Cancel Edit' : 'Reset Builder'}
              </button>
            )}
          </div>

          {formError && <div className="banner banner-danger">{formError}</div>}

          {/* Step 1: Drop Folder .zip Picker (loads real .java 3D model immediately into preview!) */}
          <div className="card-elevated stack" style={{ gap: 10 }}>
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div className="row" style={{ gap: 7 }}>
                <Archive size={15} color="var(--accent-hover)" />
                <strong style={{ fontSize: 13 }}>
                  1. Import from Cosmetic .zip Drop Folder ({scannedZips.length})
                </strong>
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
                  <FolderOpen size={12} /> Open Drop Folder
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const picked = await window.ember.store.pickImportZip();
                    if (picked) {
                      await loadImportZips();
                      loadZipIntoBuilder(picked);
                    }
                  }}
                >
                  <Upload size={12} /> Pick .zip
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={scanningZips}
                  onClick={() => void loadImportZips()}
                  title="Rescan drop folder"
                >
                  <RefreshCw size={12} />
                </button>
              </div>
            </div>

            {importFolderPath && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                <code>{importFolderPath}</code>
              </div>
            )}

            {scannedZips.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Drop any <code>.zip</code> containing a Blockbench <code>.java</code> model + <code>.png</code> texture into this folder and click it here to render its 3D model live.
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                  gap: 8,
                  maxHeight: 220,
                  overflowY: 'auto',
                  paddingRight: 2,
                }}
              >
                {scannedZips.map((zip) => {
                  const isSelected = sourceZipName === zip.zipFileName;
                  const texIdx = selectedTexByZip[zip.zipFileName] ?? 0;
                  const activeTex = zip.textures[texIdx] ?? zip.textures[0] ?? null;
                  const alreadyInShop = (state?.items ?? []).some(
                    (i) => i.sourceZipName === zip.zipFileName
                  );
                  return (
                    <div
                      key={zip.zipFileName}
                      onClick={() => loadZipIntoBuilder(zip)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          loadZipIntoBuilder(zip);
                        }
                      }}
                      style={{
                        padding: 8,
                        borderRadius: 8,
                        background: isSelected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        border: `1px solid ${isSelected ? 'var(--accent)' : 'var(--border-color)'}`,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div className="row" style={{ gap: 8, minWidth: 0 }}>
                        <div
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 6,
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
                              style={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'contain',
                                imageRendering: 'pixelated',
                              }}
                            />
                          ) : (
                            <Archive size={16} color="var(--text-muted)" />
                          )}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontWeight: 700,
                              fontSize: 12.5,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={zip.zipFileName}
                          >
                            {zip.suggestedName}
                          </div>
                          <div className="row" style={{ gap: 4, marginTop: 2, flexWrap: 'wrap' }}>
                            <span className="badge" style={{ fontSize: 10, padding: '1px 5px' }}>
                              <Code2 size={9} /> {zip.javaModels.length} .java
                            </span>
                            <span className="badge" style={{ fontSize: 10, padding: '1px 5px' }}>
                              <ImageIcon size={9} /> {zip.textures.length} .png
                            </span>
                            {alreadyInShop && (
                              <span
                                className="badge badge-success"
                                style={{ fontSize: 10, padding: '1px 5px' }}
                              >
                                In Shop
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {zip.textures.length > 1 && (
                        <div
                          className="row"
                          style={{ gap: 4, flexWrap: 'wrap' }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {zip.textures.map((t, idx) => (
                            <button
                              key={t.entryPath}
                              type="button"
                              className={`btn btn-sm ${idx === texIdx ? 'btn-primary' : ''}`}
                              style={{ padding: '1px 6px', fontSize: 10 }}
                              onClick={() => {
                                setSelectedTexByZip((prev) => ({ ...prev, [zip.zipFileName]: idx }));
                                loadZipIntoBuilder(zip, idx);
                              }}
                            >
                              {t.fileName}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {javaModels.length > 0 && (
              <div
                className="row-between"
                style={{
                  paddingTop: 6,
                  borderTop: '1px solid var(--border-color)',
                  flexWrap: 'wrap',
                  gap: 6,
                }}
              >
                <div className="row" style={{ gap: 6, flexWrap: 'wrap', fontSize: 11.5 }}>
                  <span className="badge badge-success">
                    <Code2 size={11} /> 3D .java Active
                  </span>
                  {javaModels.length > 1 ? (
                    javaModels.map((jm, idx) => (
                      <button
                        key={jm.fileName}
                        type="button"
                        className={`btn btn-sm ${idx === selectedJavaModelIdx ? 'btn-primary' : ''}`}
                        style={{ padding: '2px 7px', fontSize: 11 }}
                        onClick={() => setSelectedJavaModelIdx(idx)}
                      >
                        {jm.fileName}
                      </button>
                    ))
                  ) : (
                    <code>{javaModels[0].fileName}</code>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setJavaModels([]);
                    setSourceZipName(undefined);
                    setSelectedJavaModelIdx(0);
                  }}
                >
                  Clear .java Model
                </button>
              </div>
            )}
          </div>

          {/* Step 2: Store Catalog Photo + 3D Texture */}
          <div className="grid-2">
            <div className="card-elevated stack" style={{ gap: 8 }}>
              <div className="row-between">
                <strong style={{ fontSize: 12.5 }}>2. Store Catalog Photo (Custom Thumbnail)</strong>
                {catalogPhotoDataUrl && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '2px 6px', fontSize: 11 }}
                    onClick={() => setCatalogPhotoDataUrl(null)}
                  >
                    <X size={11} /> Clear
                  </button>
                )}
              </div>
              <div className="row" style={{ gap: 10 }}>
                <div
                  style={{
                    width: 54,
                    height: 54,
                    borderRadius: 8,
                    background: `${previewColor}22`,
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    flexShrink: 0,
                  }}
                >
                  {catalogPhotoDataUrl ? (
                    <img
                      src={catalogPhotoDataUrl}
                      alt="Catalog thumbnail"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <ImageIcon size={20} color="var(--text-muted)" />
                  )}
                </div>
                <div className="stack" style={{ gap: 5, flex: 1 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    Optional photo displayed on the Store card (PNG, JPG, WebP, GIF).
                  </div>
                  <input
                    ref={catalogPhotoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    style={{ display: 'none' }}
                    onChange={handleCatalogPhotoPick}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => catalogPhotoInputRef.current?.click()}
                  >
                    <Upload size={12} /> {catalogPhotoDataUrl ? 'Change Photo' : 'Upload Catalog Photo'}
                  </button>
                </div>
              </div>
            </div>

            <div className="card-elevated stack" style={{ gap: 8 }}>
              <div className="row-between">
                <strong style={{ fontSize: 12.5 }}>
                  {category === 'cape' && javaModels.length === 0
                    ? '3. Cape Texture (.png, 64×32+)'
                    : '3. 3D Model UV Texture (.png)'}
                </strong>
                {textureDataUrl && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '2px 6px', fontSize: 11 }}
                    onClick={() => setTextureDataUrl(null)}
                  >
                    <X size={11} /> Clear
                  </button>
                )}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                {javaModels.length > 0
                  ? 'Auto-filled from your .zip — or upload a different .png UV texture to wrap onto the 3D .java model.'
                  : category === 'cape'
                    ? 'Required 2:1 PNG texture for capes (64×32 up to 1024×512).'
                    : 'Optional texture PNG mapped onto the cosmetic.'}
              </div>
              <input
                id="st-file"
                type="file"
                accept={category === 'cape' && javaModels.length === 0 ? 'image/png' : 'image/png,image/jpeg,image/webp'}
                className="input"
                onChange={handleTexturePick}
                style={{ padding: 5 }}
              />
            </div>
          </div>

          {/* Step 3: Item Details & Labels */}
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
                placeholder="e.g. Crimson Dragon Wings"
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
                    {c.label}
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
                style={{
                  width: '100%',
                  height: 36,
                  background: 'transparent',
                  border: '1px solid var(--border-color)',
                  borderRadius: 6,
                }}
              />
            </div>

            <div>
              <label className="field-label" htmlFor="st-checkout">
                Checkout Link (Optional)
              </label>
              <input
                id="st-checkout"
                className="input"
                value={checkoutUrl}
                onChange={(e) => setCheckoutUrl(e.target.value)}
                placeholder="https://buy.stripe.com/..."
              />
            </div>
          </div>

          <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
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

        {/* Right Sticky Column: Live 3D .java Model Preview + Live Store Card Preview */}
        <div className="stack" style={{ gap: 12 }}>
          <CapePreview3D
            capeDataUrl={category === 'cape' && javaModels.length === 0 ? textureDataUrl : null}
            capeName={name ? `${name} (${getCategoryLabel(category)})` : `New ${getCategoryLabel(category)} Preview`}
            skinUuid={lookedUpPlayer?.uuid ?? activeAccount?.id}
            skinUsername={lookedUpPlayer?.username ?? activeAccount?.username}
            skinUrl={lookedUpPlayer ? undefined : activeAccount?.skinUrl}
            cosmeticCategory={category}
            cosmeticColor={previewColor}
            javaModels={activeOrderedJavaModels}
            modelTextureDataUrl={textureDataUrl}
          />

          {/* Live Store Catalog Card Preview */}
          <div className="card-elevated stack" style={{ gap: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>
              Store Catalog Card Preview
            </div>
            <div className="row-between" style={{ alignItems: 'flex-start', gap: 10 }}>
              <div className="row" style={{ gap: 10, minWidth: 0 }}>
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 9,
                    background: `linear-gradient(135deg, ${previewColor}33, #0d0809)`,
                    border: `1px solid ${previewColor}88`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    flexShrink: 0,
                  }}
                >
                  {catalogPhotoDataUrl ? (
                    <img
                      src={catalogPhotoDataUrl}
                      alt="Catalog preview"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : textureDataUrl ? (
                    <img
                      src={textureDataUrl}
                      alt="Texture preview"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                        imageRendering: 'pixelated',
                      }}
                    />
                  ) : (
                    <Sparkles size={20} color={previewColor} />
                  )}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{name || 'Untitled Cosmetic'}</div>
                  <div className="row" style={{ gap: 4, marginTop: 3, flexWrap: 'wrap' }}>
                    <span className="badge">{getCategoryLabel(category)}</span>
                    <span
                      className="badge"
                      style={{
                        borderColor: `${activeRarity.color}88`,
                        color: activeRarity.color,
                      }}
                    >
                      {activeRarity.label}
                    </span>
                    {javaModels.length > 0 && (
                      <span className="badge">
                        <Code2 size={10} /> 3D Model
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <span className="badge badge-accent">{previewPriceLabel}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Categories & Rarities Manager (Add OR Remove ANY category/rarity) */}
      <div className="grid-2">
        <div className="card stack" style={{ gap: 10 }}>
          <div className="row-between">
            <div className="row">
              <Tag size={15} color="var(--accent-hover)" />
              <h2 style={{ margin: 0, fontSize: 15 }}>Shop Categories ({categories.length})</h2>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              disabled={metaBusy}
              title="Restore default categories & rarities"
              onClick={async () => {
                setMetaBusy(true);
                try {
                  await window.ember.store.resetDefaults();
                  await loadState();
                  onNotify('Restored default categories & rarities.');
                } finally {
                  setMetaBusy(false);
                }
              }}
            >
              <RotateCcw size={11} /> Restore Defaults
            </button>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {categories.map((c) => (
              <span
                key={c.id}
                className="badge"
                style={{ padding: '4px 9px', gap: 6, display: 'inline-flex', alignItems: 'center' }}
              >
                {c.label}
                {categories.length > 1 && (
                  <button
                    type="button"
                    disabled={metaBusy}
                    title={`Remove category "${c.label}"`}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'inline-flex',
                    }}
                    onClick={() => void handleDeleteCategory(c.id, c.label)}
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
            <button
              type="submit"
              className="btn btn-sm btn-primary"
              disabled={metaBusy || !newCategoryLabel.trim()}
            >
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
                {rarities.length > 1 && (
                  <button
                    type="button"
                    disabled={metaBusy}
                    title={`Remove rarity "${r.label}"`}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: r.color,
                      cursor: 'pointer',
                      padding: 0,
                      display: 'inline-flex',
                    }}
                    onClick={() => void handleDeleteRarity(r.id, r.label)}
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
            <button
              type="submit"
              className="btn btn-sm btn-primary"
              disabled={metaBusy || !newRarityLabel.trim()}
            >
              <Plus size={13} /> Add
            </button>
          </form>
        </div>
      </div>

      {/* Store Catalog Management List */}
      <div className="card stack" style={{ gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>
          Store Catalog ({state?.items.length ?? 0} Items)
        </h2>

        <div className="grid-2">
          {(state?.items ?? []).map((item) => {
            const thumb = item.catalogPhotoDataUrl || item.textureDataUrl;
            const isCustomPhoto = Boolean(item.catalogPhotoDataUrl);
            return (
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
                        width: 46,
                        height: 46,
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
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={item.name}
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: isCustomPhoto ? 'cover' : 'contain',
                            imageRendering: !isCustomPhoto && item.category === 'cape' ? 'pixelated' : 'auto',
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
                    {item.checkoutUrl
                      ? 'Stripe/External Checkout Linked'
                      : item.priceCents === 0
                        ? 'Free Claim'
                        : 'Local Dev Unlock'}
                  </div>
                  <div className="row" style={{ gap: 5 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      title={item.published ? 'Hide from player store' : 'Publish to player store'}
                      onClick={async () => {
                        await window.ember.store.updateItem(
                          { id: item.id, published: !item.published },
                          actor
                        );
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
                        await window.ember.store.updateItem(
                          { id: item.id, featured: !item.featured },
                          actor
                        );
                        await loadState();
                      }}
                    >
                      <Star
                        size={12}
                        fill={item.featured ? '#f59e0b' : 'none'}
                        color={item.featured ? '#f59e0b' : 'currentColor'}
                      />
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
            );
          })}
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
                      {i.name} ({getCategoryLabel(i.category)})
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
                          <CheckCircle2 size={13} color="#22c55e" /> {it.name} ({getCategoryLabel(it.category)})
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
