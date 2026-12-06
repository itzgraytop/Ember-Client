import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Edit3,
  Eye,
  EyeOff,
  Gift,
  Image as ImageIcon,
  Move3d,
  Plus,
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
  CosmeticModelTransform,
  CosmeticRarity,
  CosmeticRigAnchor,
  CosmeticsStoreState,
  MinecraftAccount,
  StoreCosmeticItem,
} from '../../shared/types';
import {
  DEFAULT_COSMETIC_CATEGORIES,
  DEFAULT_COSMETIC_MODEL_TRANSFORM,
  DEFAULT_COSMETIC_RARITIES,
} from '../../shared/defaults';
import { CapePreview3D } from '../components/CapePreview3D';
import { parseJavaModelGeometry } from '../utils/javaModelParser';

interface OwnerStudioPageProps {
  activeAccount: MinecraftAccount | null;
  onNotify: (msg: string) => void;
}

function cleanErr(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '').trim();
}

function humanizeName(fileName: string): string {
  return fileName
    .replace(/\.(java|png|jpg|jpeg|webp)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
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
  const [textureFileName, setTextureFileName] = useState<string | null>(null);
  const [textureDims, setTextureDims] = useState<{ w: number; h: number } | null>(null);
  const [catalogPhotoDataUrl, setCatalogPhotoDataUrl] = useState<string | null>(null);
  const [javaModel, setJavaModel] = useState<CosmeticJavaModelFile | null>(null);
  const [modelTransform, setModelTransform] = useState<CosmeticModelTransform>({
    ...DEFAULT_COSMETIC_MODEL_TRANSFORM,
  });
  const [showRigGizmo, setShowRigGizmo] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Custom Categories & Rarities State
  const [newCategoryLabel, setNewCategoryLabel] = useState('');
  const [newRarityLabel, setNewRarityLabel] = useState('');
  const [newRarityColor, setNewRarityColor] = useState('#ec4899');
  const [metaBusy, setMetaBusy] = useState(false);

  const formCardRef = useRef<HTMLFormElement | null>(null);
  const javaInputRef = useRef<HTMLInputElement | null>(null);
  const textureInputRef = useRef<HTMLInputElement | null>(null);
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

  useEffect(() => {
    void loadState();
    const unsubStore = window.ember.store.onUpdated(() => {
      void loadState();
    });
    return () => {
      unsubStore();
    };
  }, []);

  const categories = state?.categories ?? DEFAULT_COSMETIC_CATEGORIES;
  const rarities = state?.rarities ?? DEFAULT_COSMETIC_RARITIES;

  const getCategoryLabel = (catId: string): string =>
    categories.find((c) => c.id === catId)?.label ?? catId;

  const getRarityDef = (rarityId: string) =>
    rarities.find((r) => r.id === rarityId) ?? { id: rarityId, label: rarityId, color: '#a1a1aa' };

  const parsedModelStats = useMemo(() => {
    if (!javaModel?.content) return null;
    return parseJavaModelGeometry(javaModel.content);
  }, [javaModel]);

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
    setTextureFileName(null);
    setTextureDims(null);
    setCatalogPhotoDataUrl(null);
    setJavaModel(null);
    setModelTransform({ ...DEFAULT_COSMETIC_MODEL_TRANSFORM });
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
    setTextureFileName(item.textureDataUrl ? `${item.name}.png` : null);
    setTextureDims(item.width && item.height ? { w: item.width, h: item.height } : null);
    setCatalogPhotoDataUrl(item.catalogPhotoDataUrl ?? null);
    setJavaModel(item.javaModels?.[0] ?? null);
    setModelTransform(
      item.modelTransform
        ? { ...DEFAULT_COSMETIC_MODEL_TRANSFORM, ...item.modelTransform }
        : { ...DEFAULT_COSMETIC_MODEL_TRANSFORM }
    );
    setFormError(null);
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleJavaModelPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.java')) {
      setFormError('Please select a Blockbench exported .java model file.');
      e.target.value = '';
      return;
    }
    if (file.size > 512 * 1024) {
      setFormError('Java model file exceeds 512 KB limit.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseJavaModelGeometry(content);
      if (parsed.totalCubes === 0) {
        setFormError(
          `Loaded "${file.name}", but no 3D cuboids were found. Export from Blockbench as a Java Entity Model (Fabric/Yarn, Forge/Mojang, or Modded Entity).`
        );
      }
      const modelEntry: CosmeticJavaModelFile = {
        fileName: file.name,
        className: parsed.className,
        textureWidth: parsed.textureWidth,
        textureHeight: parsed.textureHeight,
        partNames: parsed.bones.map((b) => b.id),
        content,
      };
      setJavaModel(modelEntry);
      if (!name.trim()) {
        setName(humanizeName(file.name));
      }
      if (category === 'cape') {
        const nonCape = categories.find((c) => c.id !== 'cape');
        if (nonCape) setCategory(nonCape.id);
      }
      if (parsed.totalCubes > 0) {
        onNotify(
          `Loaded "${file.name}" (${parsed.bones.length} bones, ${parsed.totalCubes} cuboids, ${parsed.textureWidth}×${parsed.textureHeight} UV) into 3D Preview!`
        );
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleTexturePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.png')) {
      setFormError('Texture file must be a .png image.');
      e.target.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Texture PNG exceeds 2 MB limit.');
      e.target.value = '';
      return;
    }
    if (!name.trim()) {
      setName(humanizeName(file.name));
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const dataUrl = reader.result;
        setTextureDataUrl(dataUrl);
        setTextureFileName(file.name);
        const img = new Image();
        img.onload = () => setTextureDims({ w: img.width, h: img.height });
        img.src = dataUrl;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCatalogPhotoPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Store catalog photo exceeds 2 MB limit.');
      e.target.value = '';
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
    const javaModelsPayload = javaModel ? [javaModel] : [];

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
            javaModels: javaModelsPayload,
            modelTransform: javaModel ? modelTransform : undefined,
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
            javaModels: javaModelsPayload,
            modelTransform: javaModel ? modelTransform : undefined,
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

  const activeJavaModels = javaModel ? [javaModel] : [];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Ember Client Studio — Owner Console</h1>
          <p className="page-subtitle">
            Import a Blockbench <code>.java</code> 3D model + <code>.png</code> texture directly, add a custom store catalog photo, manage categories & rarities, and publish live.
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

      {/* Two-File Blockbench Cosmetic Builder + Live 3D Studio */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 16, alignItems: 'start' }}>
        <form ref={formCardRef} onSubmit={handleSaveItem} className="card stack" style={{ gap: 14 }}>
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16.5 }}>
                {editingId ? `Editing Cosmetic: ${name}` : 'Cosmetic Studio Builder'}
              </h2>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                Pick your Blockbench <code>.java</code> model (pivots, rotations & bones load directly) and your <code>.png</code> texture.
              </div>
            </div>
            {(editingId || javaModel || textureDataUrl || catalogPhotoDataUrl) && (
              <button type="button" className="btn btn-sm" onClick={resetForm}>
                <RotateCcw size={12} /> {editingId ? 'Cancel Edit' : 'Reset Builder'}
              </button>
            )}
          </div>

          {formError && <div className="banner banner-danger">{formError}</div>}

          {/* Two Direct File Imports: 1) Blockbench .java Model + 2) .png Texture */}
          <div className="grid-2">
            {/* Import 1: Blockbench .java Model */}
            <div
              className="card-elevated stack"
              style={{
                gap: 9,
                borderColor: javaModel ? 'var(--accent)' : 'var(--border-color)',
              }}
            >
              <div className="row-between">
                <div className="row" style={{ gap: 6 }}>
                  <Code2 size={15} color="var(--accent-hover)" />
                  <strong style={{ fontSize: 13 }}>1. Blockbench Model (.java)</strong>
                </div>
                {javaModel && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '2px 6px', fontSize: 11 }}
                    onClick={() => setJavaModel(null)}
                  >
                    <X size={11} /> Clear
                  </button>
                )}
              </div>

              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                {javaModel && parsedModelStats ? (
                  <div className="stack" style={{ gap: 3 }}>
                    <div>
                      <code>{javaModel.fileName}</code>
                    </div>
                    <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
                      <span className="badge badge-success">
                        {parsedModelStats.bones.length} bones • {parsedModelStats.totalCubes} cuboids
                      </span>
                      <span className="badge">
                        UV {parsedModelStats.textureWidth}×{parsedModelStats.textureHeight}
                      </span>
                    </div>
                  </div>
                ) : (
                  'Optional for standard capes. Required for 3D Blockbench cosmetics — pivots, bone hierarchy & rotations are read straight from this file.'
                )}
              </div>

              <input
                ref={javaInputRef}
                type="file"
                accept=".java"
                style={{ display: 'none' }}
                onChange={handleJavaModelPick}
              />
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => javaInputRef.current?.click()}
              >
                <Upload size={12} /> {javaModel ? 'Change .java Model' : 'Pick .java Model'}
              </button>
            </div>

            {/* Import 2: .png Texture */}
            <div
              className="card-elevated stack"
              style={{
                gap: 9,
                borderColor: textureDataUrl ? 'var(--accent)' : 'var(--border-color)',
              }}
            >
              <div className="row-between">
                <div className="row" style={{ gap: 6 }}>
                  <ImageIcon size={15} color="var(--accent-hover)" />
                  <strong style={{ fontSize: 13 }}>2. Texture File (.png)</strong>
                </div>
                {textureDataUrl && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '2px 6px', fontSize: 11 }}
                    onClick={() => {
                      setTextureDataUrl(null);
                      setTextureFileName(null);
                      setTextureDims(null);
                    }}
                  >
                    <X size={11} /> Clear
                  </button>
                )}
              </div>

              <div className="row" style={{ gap: 10 }}>
                <div
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: 7,
                    background: '#0d0809',
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    flexShrink: 0,
                  }}
                >
                  {textureDataUrl ? (
                    <img
                      src={textureDataUrl}
                      alt="Model texture"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                        imageRendering: 'pixelated',
                      }}
                    />
                  ) : (
                    <ImageIcon size={18} color="var(--text-muted)" />
                  )}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', minWidth: 0, flex: 1 }}>
                  {textureDataUrl ? (
                    <div className="stack" style={{ gap: 3 }}>
                      <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <code>{textureFileName || 'texture.png'}</code>
                      </div>
                      {textureDims && (
                        <span className="badge badge-success">
                          {textureDims.w}×{textureDims.h} PNG
                        </span>
                      )}
                    </div>
                  ) : (
                    'Wraps onto the .java model UV map (or serves as the 2:1 cape PNG for capes).'
                  )}
                </div>
              </div>

              <input
                ref={textureInputRef}
                type="file"
                accept="image/png,.png"
                style={{ display: 'none' }}
                onChange={handleTexturePick}
              />
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => textureInputRef.current?.click()}
              >
                <Upload size={12} /> {textureDataUrl ? 'Change .png Texture' : 'Pick .png Texture'}
              </button>
            </div>
          </div>

          {/* Optional Step 3: Store Catalog Display Photo */}
          <div className="card-elevated row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
            <div className="row" style={{ gap: 10, flex: 1, minWidth: 220 }}>
              <div
                style={{
                  width: 50,
                  height: 50,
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
                  <ImageIcon size={19} color="var(--text-muted)" />
                )}
              </div>
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: 12.5 }}>
                  3. Store Catalog Photo (Optional Custom Thumbnail)
                </strong>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                  Custom display image shown on the Store & Locker cards (PNG, JPG, WebP, or GIF).
                </div>
              </div>
            </div>
            <div className="row" style={{ gap: 6 }}>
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
                <Upload size={12} /> {catalogPhotoDataUrl ? 'Change Photo' : 'Upload Photo'}
              </button>
              {catalogPhotoDataUrl && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setCatalogPhotoDataUrl(null)}
                >
                  <X size={12} /> Clear
                </button>
              )}
            </div>
          </div>

          {/* Step 4: Live 3D Model Rig & Rotation Editor */}
          {javaModel && (
            <div className="card-elevated stack" style={{ gap: 10, borderColor: 'var(--accent)' }}>
              <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div className="row" style={{ gap: 7 }}>
                  <Move3d size={15} color="var(--accent-hover)" />
                  <strong style={{ fontSize: 13 }}>
                    4. 3D Player Rig & Rotation Editor
                  </strong>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <label className="row" style={{ gap: 5, fontSize: 11.5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={showRigGizmo}
                      onChange={(e) => setShowRigGizmo(e.target.checked)}
                      style={{ accentColor: 'var(--accent)' }}
                    />
                    Pivot Gizmo
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setModelTransform({ ...DEFAULT_COSMETIC_MODEL_TRANSFORM })}
                  >
                    <RotateCcw size={11} /> Reset Rig
                  </button>
                </div>
              </div>

              {/* Anchor Bone + Quick Presets */}
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <div style={{ minWidth: 165 }}>
                  <label className="field-label" style={{ fontSize: 11 }}>
                    Attach To Player Part
                  </label>
                  <select
                    className="select"
                    style={{ padding: '5px 8px', fontSize: 12 }}
                    value={modelTransform.anchor}
                    onChange={(e) =>
                      setModelTransform((prev) => ({
                        ...prev,
                        anchor: e.target.value as CosmeticRigAnchor,
                      }))
                    }
                  >
                    <option value="body">Body / Torso</option>
                    <option value="head">Head / Hat</option>
                    <option value="back">Back / Wings / Cape</option>
                    <option value="right_arm">Right Arm (Swings)</option>
                    <option value="left_arm">Left Arm (Swings)</option>
                    <option value="right_leg">Right Leg (Swings)</option>
                    <option value="left_leg">Left Leg (Swings)</option>
                    <option value="feet">Feet / Ground</option>
                  </select>
                </div>

                <div style={{ flex: 1 }}>
                  <div className="field-label" style={{ fontSize: 11 }}>
                    Quick Rig Presets
                  </div>
                  <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
                    {[
                      { label: 'Blockbench Default', preset: { anchor: 'body' as CosmeticRigAnchor, offsetX: 0, offsetY: 0, offsetZ: 0, rotX: 0, rotY: 0, rotZ: 0, scale: 1 } },
                      { label: 'Head / Hat', preset: { anchor: 'head' as CosmeticRigAnchor, offsetX: 0, offsetY: 0, offsetZ: 0, rotX: 0, rotY: 0, rotZ: 0, scale: 1 } },
                      { label: 'Back / Wings', preset: { anchor: 'back' as CosmeticRigAnchor, offsetX: 0, offsetY: 0, offsetZ: 2, rotX: 0, rotY: 0, rotZ: 0, scale: 1 } },
                      { label: 'Flip 180°', preset: { ...modelTransform, rotY: ((modelTransform.rotY + 180 + 180) % 360) - 180 } },
                      { label: 'Turn +90°', preset: { ...modelTransform, rotY: ((modelTransform.rotY + 90 + 180) % 360) - 180 } },
                    ].map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: '4px 8px', fontSize: 11 }}
                        onClick={() => setModelTransform(p.preset)}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Position X / Y / Z */}
              <div className="grid-3">
                {(
                  [
                    { key: 'offsetX', label: 'Position X (Left / Right)' },
                    { key: 'offsetY', label: 'Position Y (Up / Down)' },
                    { key: 'offsetZ', label: 'Position Z (Front / Back)' },
                  ] as const
                ).map(({ key, label }) => (
                  <div key={key} className="stack" style={{ gap: 4 }}>
                    <div className="row-between" style={{ fontSize: 11 }}>
                      <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
                      <input
                        type="number"
                        step={0.25}
                        min={-32}
                        max={32}
                        value={modelTransform[key]}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          setModelTransform((prev) => ({
                            ...prev,
                            [key]: Number.isFinite(v) ? v : 0,
                          }));
                        }}
                        style={{
                          width: 56,
                          padding: '2px 5px',
                          fontSize: 11,
                          background: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--border-color)',
                          borderRadius: 4,
                        }}
                      />
                    </div>
                    <input
                      type="range"
                      min={-24}
                      max={24}
                      step={0.25}
                      value={Math.max(-24, Math.min(24, modelTransform[key]))}
                      onChange={(e) =>
                        setModelTransform((prev) => ({ ...prev, [key]: parseFloat(e.target.value) }))
                      }
                      style={{ width: '100%', accentColor: 'var(--accent)' }}
                    />
                  </div>
                ))}
              </div>

              {/* Rotation X / Y / Z */}
              <div className="grid-3">
                {(
                  [
                    { key: 'rotX', label: 'Rotate X (Pitch °)' },
                    { key: 'rotY', label: 'Rotate Y (Yaw °)' },
                    { key: 'rotZ', label: 'Rotate Z (Roll °)' },
                  ] as const
                ).map(({ key, label }) => (
                  <div key={key} className="stack" style={{ gap: 4 }}>
                    <div className="row-between" style={{ fontSize: 11 }}>
                      <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
                      <input
                        type="number"
                        step={1}
                        min={-180}
                        max={180}
                        value={modelTransform[key]}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          setModelTransform((prev) => ({
                            ...prev,
                            [key]: Number.isFinite(v) ? v : 0,
                          }));
                        }}
                        style={{
                          width: 56,
                          padding: '2px 5px',
                          fontSize: 11,
                          background: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--border-color)',
                          borderRadius: 4,
                        }}
                      />
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      value={Math.max(-180, Math.min(180, modelTransform[key]))}
                      onChange={(e) =>
                        setModelTransform((prev) => ({ ...prev, [key]: parseFloat(e.target.value) }))
                      }
                      style={{ width: '100%', accentColor: 'var(--accent)' }}
                    />
                  </div>
                ))}
              </div>

              {/* Scale */}
              <div className="row" style={{ gap: 10 }}>
                <span style={{ fontSize: 11.5, color: 'var(--text-secondary)', minWidth: 85 }}>
                  Scale ({modelTransform.scale.toFixed(2)}×)
                </span>
                <input
                  type="range"
                  min={0.25}
                  max={2.5}
                  step={0.05}
                  value={Math.max(0.25, Math.min(2.5, modelTransform.scale))}
                  onChange={(e) =>
                    setModelTransform((prev) => ({ ...prev, scale: parseFloat(e.target.value) }))
                  }
                  style={{ flex: 1, accentColor: 'var(--accent)' }}
                />
                <input
                  type="number"
                  step={0.05}
                  min={0.25}
                  max={3}
                  value={modelTransform.scale}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setModelTransform((prev) => ({
                      ...prev,
                      scale: Number.isFinite(v) ? Math.max(0.15, Math.min(3.5, v)) : 1,
                    }));
                  }}
                  style={{
                    width: 60,
                    padding: '2px 5px',
                    fontSize: 11,
                    background: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 4,
                  }}
                />
              </div>
            </div>
          )}

          {/* Item Labels, Category, Rarity & Pricing */}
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
            capeDataUrl={category === 'cape' && !javaModel ? textureDataUrl : null}
            capeName={name ? `${name} (${getCategoryLabel(category)})` : `New ${getCategoryLabel(category)} Preview`}
            skinUuid={lookedUpPlayer?.uuid ?? activeAccount?.id}
            skinUsername={lookedUpPlayer?.username ?? activeAccount?.username}
            skinUrl={lookedUpPlayer ? undefined : activeAccount?.skinUrl}
            cosmeticCategory={category}
            cosmeticColor={previewColor}
            javaModels={activeJavaModels}
            modelTextureDataUrl={textureDataUrl}
            modelTransform={javaModel ? modelTransform : null}
            showRigGizmo={Boolean(javaModel && showRigGizmo)}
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
                    {javaModel && (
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
                            <Code2 size={10} /> .java 3D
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
