import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  FileCode2,
  Gift,
  History,
  Image as ImageIcon,
  Layers,
  Move3d,
  Package,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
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
  StoreAuditEntry,
  StoreCosmeticItem,
} from '../../shared/types';
import {
  DEFAULT_COSMETIC_CATEGORIES,
  DEFAULT_COSMETIC_MODEL_TRANSFORM,
  DEFAULT_COSMETIC_RARITIES,
} from '../../shared/defaults';
import { CapePreview3D } from '../components/CapePreview3D';
import { MinecraftAvatar } from '../components/MinecraftAvatar';
import { parseJavaModelGeometry } from '../utils/javaModelParser';

interface OwnerStudioPageProps {
  activeAccount: MinecraftAccount | null;
  onNotify: (msg: string) => void;
}

type StudioTab = 'catalog' | 'builder' | 'taxonomy' | 'grants';
type BuilderSubTab = 'files' | 'rig' | 'details';
type CatalogStatusFilter = 'all' | 'live' | 'draft' | 'featured' | '3d';
type CatalogSort = 'newest' | 'name' | 'price-asc' | 'price-desc';

const ACCENT_SWATCHES = [
  '#dc2626',
  '#f97316',
  '#f59e0b',
  '#22c55e',
  '#06b6d4',
  '#3b82f6',
  '#a855f7',
  '#ec4899',
];

const RARITY_COLOR_SWATCHES = [
  '#9ca3af',
  '#3b82f6',
  '#a855f7',
  '#f59e0b',
  '#ef4444',
  '#ec4899',
  '#14b8a6',
  '#eab308',
];

const RIG_ANCHORS: Array<{ id: CosmeticRigAnchor; label: string; hint: string }> = [
  { id: 'head', label: 'Head / Hat', hint: 'Sits on head' },
  { id: 'body', label: 'Body / Torso', hint: 'Chest & torso' },
  { id: 'back', label: 'Back / Wings', hint: 'Behind torso' },
  { id: 'right_arm', label: 'Right Arm', hint: 'Swings walking' },
  { id: 'left_arm', label: 'Left Arm', hint: 'Swings walking' },
  { id: 'right_leg', label: 'Right Leg', hint: 'Swings walking' },
  { id: 'left_leg', label: 'Left Leg', hint: 'Swings walking' },
  { id: 'feet', label: 'Feet / Ground', hint: 'Base / aura' },
];

const PRICE_PRESETS = [
  { label: 'Free', value: '0.00' },
  { label: '$1.99', value: '1.99' },
  { label: '$4.99', value: '4.99' },
  { label: '$9.99', value: '9.99' },
];

function cleanErr(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '').trim();
}

function humanizeName(fileName: string): string {
  return fileName
    .replace(/\.(java|png|jpg|jpeg|webp|gif)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function wrapAngle180(deg: number): number {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a === -180 && deg > 0) a = 180;
  return Math.round(a);
}

function auditBadgeStyle(action: StoreAuditEntry['action']): { label: string; color: string } {
  switch (action) {
    case 'create_item':
      return { label: 'CREATED', color: '#22c55e' };
    case 'update_item':
      return { label: 'UPDATED', color: '#3b82f6' };
    case 'delete_item':
      return { label: 'DELETED', color: '#ef4444' };
    case 'grant_item':
      return { label: 'GRANTED', color: '#a855f7' };
    case 'revoke_item':
      return { label: 'REVOKED', color: '#f97316' };
    case 'claim_free':
      return { label: 'CLAIMED', color: '#06b6d4' };
    case 'dev_test_purchase':
      return { label: 'UNLOCKED', color: '#f59e0b' };
    case 'equip_item':
      return { label: 'EQUIPPED', color: '#94a3b8' };
    default:
      return { label: String(action).toUpperCase(), color: '#94a3b8' };
  }
}

export const OwnerStudioPage: React.FC<OwnerStudioPageProps> = ({ activeAccount, onNotify }) => {
  const [state, setState] = useState<CosmeticsStoreState | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>('catalog');
  const [builderTab, setBuilderTab] = useState<BuilderSubTab>('files');

  // Catalog Filters
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCategory, setCatalogCategory] = useState<string>('all');
  const [catalogStatus, setCatalogStatus] = useState<CatalogStatusFilter>('all');
  const [catalogSort, setCatalogSort] = useState<CatalogSort>('newest');

  // Builder / Editor Form State
  const [editingId, setEditingId] = useState<string | null>(null);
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
  const [rigFineStep, setRigFineStep] = useState(false);
  const [dragZone, setDragZone] = useState<'java' | 'texture' | 'photo' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Taxonomy (Categories & Rarities) State
  const [newCategoryLabel, setNewCategoryLabel] = useState('');
  const [newRarityLabel, setNewRarityLabel] = useState('');
  const [newRarityColor, setNewRarityColor] = useState('#ec4899');
  const [metaBusy, setMetaBusy] = useState(false);

  // Grants & Audit State
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookedUpPlayer, setLookedUpPlayer] = useState<{
    uuid: string;
    formattedUuid: string;
    username: string;
  } | null>(null);
  const [grantItemId, setGrantItemId] = useState('');
  const [lookupErr, setLookupErr] = useState<string | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');

  const javaInputRef = useRef<HTMLInputElement | null>(null);
  const textureInputRef = useRef<HTMLInputElement | null>(null);
  const catalogPhotoInputRef = useRef<HTMLInputElement | null>(null);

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
  const items = state?.items ?? [];

  const getCategoryLabel = (catId: string): string =>
    categories.find((c) => c.id === catId)?.label ?? catId;

  const getRarityDef = (rarityId: string) =>
    rarities.find((r) => r.id === rarityId) ?? { id: rarityId, label: rarityId, color: '#a1a1aa' };

  const parsedModelStats = useMemo(() => {
    if (!javaModel?.content) return null;
    return parseJavaModelGeometry(javaModel.content);
  }, [javaModel]);

  const kpis = useMemo(() => {
    const live = items.filter((i) => i.published).length;
    const drafts = items.length - live;
    const models3d = items.filter((i) => i.javaModels && i.javaModels.length > 0).length;
    const featuredCount = items.filter((i) => i.featured).length;
    return { total: items.length, live, drafts, models3d, featuredCount };
  }, [items]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    let list = items.filter((item) => {
      if (catalogCategory !== 'all' && item.category !== catalogCategory) return false;
      if (catalogStatus === 'live' && !item.published) return false;
      if (catalogStatus === 'draft' && item.published) return false;
      if (catalogStatus === 'featured' && !item.featured) return false;
      if (catalogStatus === '3d' && !(item.javaModels && item.javaModels.length > 0)) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        getCategoryLabel(item.category).toLowerCase().includes(q) ||
        getRarityDef(item.rarity).label.toLowerCase().includes(q)
      );
    });

    list = [...list].sort((a, b) => {
      if (catalogSort === 'name') return a.name.localeCompare(b.name);
      if (catalogSort === 'price-asc') return a.priceCents - b.priceCents;
      if (catalogSort === 'price-desc') return b.priceCents - a.priceCents;
      return Date.parse(b.updatedAt || b.createdAt || '0') - Date.parse(a.updatedAt || a.createdAt || '0');
    });

    return list;
  }, [items, catalogSearch, catalogCategory, catalogStatus, catalogSort, categories, rarities]);

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    const all = state?.auditLog ?? [];
    if (!q) return all.slice(0, 60);
    return all
      .filter(
        (e) =>
          e.details.toLowerCase().includes(q) ||
          e.actor.toLowerCase().includes(q) ||
          e.action.toLowerCase().includes(q) ||
          (e.itemName && e.itemName.toLowerCase().includes(q)) ||
          (e.targetUsername && e.targetUsername.toLowerCase().includes(q))
      )
      .slice(0, 60);
  }, [state?.auditLog, auditSearch]);

  const resetBuilder = () => {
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
    setBuilderTab('files');
  };

  const openNewCosmetic = () => {
    resetBuilder();
    setActiveTab('builder');
  };

  const openEditCosmetic = (item: StoreCosmeticItem, initialSubTab: BuilderSubTab = 'files') => {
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
    setBuilderTab(initialSubTab);
    setActiveTab('builder');
  };

  const openDuplicateCosmetic = (item: StoreCosmeticItem) => {
    openEditCosmetic(item, 'details');
    setEditingId(null);
    setName(`${item.name} Copy`);
    setPublished(false);
    onNotify(`Duplicated "${item.name}" as a new draft.`);
  };

  // Direct file processors (used by both click-pick and drag-and-drop)
  const processJavaModelFile = (file: File) => {
    setFormError(null);
    if (!file.name.toLowerCase().endsWith('.java')) {
      setFormError('Please select a Blockbench exported .java model file.');
      return;
    }
    if (file.size > 512 * 1024) {
      setFormError('Java model file exceeds 512 KB limit.');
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
          `Loaded "${file.name}" (${parsed.bones.length} bones, ${parsed.totalCubes} cuboids, ${parsed.textureWidth}×${parsed.textureHeight} UV).`
        );
      }
    };
    reader.readAsText(file);
  };

  const processTextureFile = (file: File) => {
    setFormError(null);
    if (!file.name.toLowerCase().endsWith('.png')) {
      setFormError('Texture file must be a .png image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Texture PNG exceeds 2 MB limit.');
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
  };

  const processCatalogPhotoFile = (file: File) => {
    setFormError(null);
    if (!/\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
      setFormError('Catalog photo must be PNG, JPG, WebP, or GIF.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Store catalog photo exceeds 2 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCatalogPhotoDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveItem = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Please enter an Item Name before saving.');
      setBuilderTab('details');
      return;
    }
    const parsedDollars = parseFloat(priceDollars);
    const priceCents = Number.isFinite(parsedDollars) ? Math.max(0, Math.round(parsedDollars * 100)) : 0;
    const javaModelsPayload = javaModel ? [javaModel] : [];

    setSaving(true);
    try {
      if (editingId) {
        await window.ember.store.updateItem(
          {
            id: editingId,
            name: name.trim(),
            category,
            description: description.trim(),
            rarity,
            priceCents,
            published,
            featured,
            checkoutUrl: checkoutUrl.trim(),
            previewColor,
            textureDataUrl,
            catalogPhotoDataUrl,
            javaModels: javaModelsPayload,
            modelTransform: javaModel ? modelTransform : undefined,
          },
          actor
        );
        onNotify(`Saved "${name.trim()}" — synced live to Ember Store.`);
      } else {
        await window.ember.store.createItem(
          {
            name: name.trim(),
            category,
            description: description.trim(),
            rarity,
            priceCents,
            published,
            featured,
            checkoutUrl: checkoutUrl.trim(),
            previewColor,
            textureDataUrl,
            catalogPhotoDataUrl,
            javaModels: javaModelsPayload,
            modelTransform: javaModel ? modelTransform : undefined,
          },
          actor
        );
        onNotify(`Published "${name.trim()}" to Ember Store!`);
      }
      resetBuilder();
      await loadState();
      setActiveTab('catalog');
    } catch (err) {
      setFormError(cleanErr(err));
    } finally {
      setSaving(false);
    }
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
      if (catalogCategory === id) setCatalogCategory('all');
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

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupQuery.trim()) return;
    setLookupErr(null);
    setLookupBusy(true);
    try {
      const player = await window.ember.capes.lookupPlayer(lookupQuery.trim());
      setLookedUpPlayer(player);
    } catch (err) {
      setLookedUpPlayer(null);
      setLookupErr(cleanErr(err));
    } finally {
      setLookupBusy(false);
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

  const posStep = rigFineStep ? 0.1 : 0.25;
  const rotStep = rigFineStep ? 1 : 5;

  return (
    <div className="stack" style={{ gap: 14 }}>
      {/* Top Studio Command Header */}
      <div
        className="card"
        style={{
          padding: '14px 18px',
          background:
            'linear-gradient(135deg, rgba(220, 38, 38, 0.12) 0%, var(--bg-surface) 58%)',
        }}
      >
        <div className="row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 10,
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Crown size={20} color="var(--accent-hover)" />
            </div>
            <div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <h1 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>
                  Cosmetic Shop Studio
                </h1>
                {state?.mode === 'remote' && state.connected && (
                  <span
                    className="badge badge-success"
                    title={`Live synced to ${state.backendUrl}`}
                    style={{ fontSize: 11 }}
                  >
                    ● Live Sync
                  </span>
                )}
                {state?.mode === 'remote' && !state.connected && (
                  <span className="badge badge-danger" style={{ fontSize: 11 }}>
                    ● Backend Offline
                  </span>
                )}
                {state?.mode === 'local-dev' && (
                  <span className="badge badge-warning" style={{ fontSize: 11 }}>
                    ● Local Mode
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                {kpis.live} Live • {kpis.drafts} Drafts • {kpis.models3d} 3D Models •{' '}
                {categories.length} Categories
                {state?.mode === 'remote' && state.connected ? ` • ${state.backendUrl}` : ''}
              </div>
            </div>
          </div>

          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={openNewCosmetic}
            >
              <Plus size={15} /> New Cosmetic
            </button>
          </div>
        </div>

        {/* Show alert bar ONLY when backend is unreachable or local-only */}
        {state && state.mode === 'remote' && !state.connected && (
          <div className="banner banner-danger" style={{ marginTop: 12 }}>
            <AlertTriangle size={15} style={{ flexShrink: 0 }} />
            <div style={{ fontSize: 12.5 }}>
              <strong>Remote Store Unreachable:</strong> {state.statusMessage}
            </div>
          </div>
        )}
        {state && state.mode === 'local-dev' && (
          <div className="banner banner-warning" style={{ marginTop: 12 }}>
            <AlertTriangle size={15} style={{ flexShrink: 0 }} />
            <div style={{ fontSize: 12.5 }}>
              <strong>Local Mode (This PC Only):</strong> Configure your hosted backend URL &amp;
              Admin Token in <strong>Settings</strong> so shop updates sync to all players.
            </div>
          </div>
        )}
      </div>

      {/* Studio Sub-Navigation Bar */}
      <div
        className="row-between"
        style={{
          gap: 8,
          flexWrap: 'wrap',
          borderBottom: '1px solid var(--border-color)',
          paddingBottom: 10,
        }}
      >
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {(
            [
              {
                id: 'catalog' as StudioTab,
                label: 'Catalog',
                icon: <Package size={14} />,
                pill: String(kpis.total),
              },
              {
                id: 'builder' as StudioTab,
                label: editingId ? 'Edit & 3D Rig' : 'Cosmetic Builder',
                icon: <Move3d size={14} />,
                pill: editingId ? 'Editing' : javaModel ? '3D Ready' : undefined,
              },
              {
                id: 'taxonomy' as StudioTab,
                label: 'Categories & Rarities',
                icon: <Tag size={14} />,
                pill: `${categories.length} / ${rarities.length}`,
              },
              {
                id: 'grants' as StudioTab,
                label: 'Player Grants & Log',
                icon: <Gift size={14} />,
                pill: undefined,
              },
            ]
          ).map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                style={{
                  padding: '7px 13px',
                  fontSize: 12.5,
                }}
                onClick={() => setActiveTab(t.id)}
              >
                {t.icon}
                {t.label}
                {t.pill && (
                  <span
                    style={{
                      fontSize: 10.5,
                      padding: '1px 6px',
                      borderRadius: 99,
                      background: active ? 'rgba(0,0,0,0.28)' : 'var(--bg-surface)',
                      color: active ? '#fff' : 'var(--text-secondary)',
                    }}
                  >
                    {t.pill}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTab === 'builder' && (
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setActiveTab('catalog')}
            >
              <ArrowLeft size={13} /> Back to Catalog
            </button>
            {(editingId || javaModel || textureDataUrl || catalogPhotoDataUrl || name) && (
              <button type="button" className="btn btn-sm" onClick={resetBuilder}>
                <RotateCcw size={13} /> {editingId ? 'Cancel Edit' : 'Reset'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* TAB 1: CATALOG MANAGER                                              */}
      {/* =================================================================== */}
      {activeTab === 'catalog' && (
        <div className="stack" style={{ gap: 12 }}>
          {/* Search + Status + Sort Toolbar */}
          <div className="card stack" style={{ gap: 10, padding: '12px 14px' }}>
            <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 380 }}>
                <Search
                  size={14}
                  color="var(--text-muted)"
                  style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 32, paddingTop: 7, paddingBottom: 7 }}
                  placeholder="Search cosmetics by name, category, rarity..."
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                />
              </div>

              <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
                {(
                  [
                    { id: 'all', label: `All (${kpis.total})` },
                    { id: 'live', label: `Live (${kpis.live})` },
                    { id: 'draft', label: `Drafts (${kpis.drafts})` },
                    { id: 'featured', label: `Featured (${kpis.featuredCount})` },
                    { id: '3d', label: `3D .java (${kpis.models3d})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`btn btn-sm ${catalogStatus === f.id ? 'btn-primary' : ''}`}
                    style={{ fontSize: 11.5, padding: '5px 9px' }}
                    onClick={() => setCatalogStatus(f.id)}
                  >
                    {f.label}
                  </button>
                ))}

                <select
                  className="select"
                  value={catalogSort}
                  onChange={(e) => setCatalogSort(e.target.value as CatalogSort)}
                  style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }}
                >
                  <option value="newest">Sort: Recently Updated</option>
                  <option value="name">Sort: Name A–Z</option>
                  <option value="price-asc">Sort: Price Low → High</option>
                  <option value="price-desc">Sort: Price High → Low</option>
                </select>
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn btn-sm ${catalogCategory === 'all' ? 'btn-primary' : ''}`}
                style={{ fontSize: 11.5, padding: '4px 10px', borderRadius: 99 }}
                onClick={() => setCatalogCategory('all')}
              >
                All Categories
              </button>
              {categories.map((cat) => {
                const count = items.filter((i) => i.category === cat.id).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={`btn btn-sm ${catalogCategory === cat.id ? 'btn-primary' : ''}`}
                    style={{ fontSize: 11.5, padding: '4px 10px', borderRadius: 99 }}
                    onClick={() => setCatalogCategory(cat.id)}
                  >
                    {cat.label} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Catalog Cards Grid */}
          {filteredCatalog.length === 0 ? (
            <div
              className="card stack"
              style={{ alignItems: 'center', justifyContent: 'center', padding: '44px 20px', gap: 10 }}
            >
              <Sparkles size={28} color="var(--accent-hover)" />
              <div style={{ fontWeight: 700, fontSize: 15 }}>
                {items.length === 0 ? 'Your Cosmetic Shop is empty' : 'No matching cosmetics'}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', textAlign: 'center', maxWidth: 380 }}>
                {items.length === 0
                  ? 'Import a Blockbench .java model + .png texture or a custom cape to publish your first item.'
                  : 'Try clearing your search or switching category/status filters.'}
              </div>
              <div className="row" style={{ gap: 8, marginTop: 4 }}>
                {items.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setCatalogSearch('');
                      setCatalogCategory('all');
                      setCatalogStatus('all');
                    }}
                  >
                    Clear Filters
                  </button>
                )}
                <button type="button" className="btn btn-sm btn-primary" onClick={openNewCosmetic}>
                  <Plus size={13} /> Create Cosmetic
                </button>
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(268px, 1fr))',
                gap: 12,
              }}
            >
              {filteredCatalog.map((item) => {
                const thumb = item.catalogPhotoDataUrl || item.textureDataUrl;
                const isCustomPhoto = Boolean(item.catalogPhotoDataUrl);
                const rarityDef = getRarityDef(item.rarity);
                const has3d = Boolean(item.javaModels && item.javaModels.length > 0);
                return (
                  <div
                    key={item.id}
                    className="card"
                    style={{
                      padding: 0,
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                      opacity: item.published ? 1 : 0.76,
                      borderColor: item.featured ? `${rarityDef.color}99` : 'var(--border-color)',
                    }}
                  >
                    {/* Rarity Top Accent Strip */}
                    <div style={{ height: 3, background: rarityDef.color }} />

                    {/* Visual Preview Banner */}
                    <div
                      style={{
                        position: 'relative',
                        height: 132,
                        background: `radial-gradient(circle at 50% 40%, ${item.previewColor}33 0%, #0b0708 100%)`,
                        borderBottom: '1px solid var(--border-color)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                        cursor: 'pointer',
                      }}
                      onClick={() => openEditCosmetic(item, has3d ? 'rig' : 'files')}
                      title="Click to open in Builder & 3D Rig Editor"
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={item.name}
                          style={{
                            width: isCustomPhoto ? '100%' : '76%',
                            height: isCustomPhoto ? '100%' : '76%',
                            objectFit: isCustomPhoto ? 'cover' : 'contain',
                            imageRendering: !isCustomPhoto ? 'pixelated' : 'auto',
                          }}
                        />
                      ) : (
                        <Sparkles size={32} color={item.previewColor} />
                      )}

                      {/* Top-Left Status Pills */}
                      <div
                        className="row"
                        style={{ position: 'absolute', top: 8, left: 8, gap: 4 }}
                      >
                        <span
                          className={`badge ${item.published ? 'badge-success' : 'badge-warning'}`}
                          style={{ backdropFilter: 'blur(6px)', background: 'rgba(12,8,9,0.82)' }}
                        >
                          {item.published ? 'Live' : 'Draft'}
                        </span>
                        {has3d && (
                          <span
                            className="badge"
                            style={{ backdropFilter: 'blur(6px)', background: 'rgba(12,8,9,0.82)' }}
                          >
                            <Code2 size={10} /> 3D
                          </span>
                        )}
                      </div>

                      {/* Top-Right Price & Star */}
                      <div
                        className="row"
                        style={{ position: 'absolute', top: 8, right: 8, gap: 4 }}
                      >
                        {item.featured && (
                          <span
                            className="badge"
                            style={{
                              background: 'rgba(245, 158, 11, 0.22)',
                              borderColor: '#f59e0b',
                              color: '#fde68a',
                            }}
                          >
                            <Star size={10} fill="#f59e0b" color="#f59e0b" />
                          </span>
                        )}
                        <span
                          className="badge badge-accent"
                          style={{ background: 'rgba(220, 38, 38, 0.88)', color: '#fff' }}
                        >
                          {item.priceCents === 0 ? 'FREE' : `$${(item.priceCents / 100).toFixed(2)}`}
                        </span>
                      </div>
                    </div>

                    {/* Card Details */}
                    <div className="stack" style={{ padding: 12, gap: 8, flex: 1 }}>
                      <div>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: 14,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {item.name}
                        </div>
                        <div className="row" style={{ gap: 5, marginTop: 4, flexWrap: 'wrap' }}>
                          <span className="badge">{getCategoryLabel(item.category)}</span>
                          <span
                            className="badge"
                            style={{
                              borderColor: `${rarityDef.color}88`,
                              color: rarityDef.color,
                            }}
                          >
                            {rarityDef.label}
                          </span>
                        </div>
                      </div>

                      <div
                        style={{
                          fontSize: 11.5,
                          color: 'var(--text-secondary)',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          minHeight: 32,
                        }}
                      >
                        {item.description || 'No description added yet.'}
                      </div>

                      {/* Card Action Bar */}
                      <div
                        className="row-between"
                        style={{
                          marginTop: 'auto',
                          paddingTop: 8,
                          borderTop: '1px solid var(--border-color)',
                          gap: 6,
                        }}
                      >
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          style={{ flex: 1 }}
                          onClick={() => openEditCosmetic(item, 'files')}
                        >
                          <Edit3 size={12} /> Edit {has3d ? '& Rig' : ''}
                        </button>
                        <div className="row" style={{ gap: 4 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '5px 7px' }}
                            title="Duplicate as new draft"
                            onClick={() => openDuplicateCosmetic(item)}
                          >
                            <Copy size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '5px 7px' }}
                            title={item.published ? 'Unpublish (move to drafts)' : 'Publish live'}
                            onClick={async () => {
                              await window.ember.store.updateItem(
                                { id: item.id, published: !item.published },
                                actor
                              );
                              await loadState();
                              onNotify(
                                item.published
                                  ? `Moved "${item.name}" to Drafts.`
                                  : `Published "${item.name}" live.`
                              );
                            }}
                          >
                            {item.published ? <EyeOff size={12} /> : <Eye size={12} />}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '5px 7px' }}
                            title={item.featured ? 'Remove from featured' : 'Mark as featured'}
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
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            style={{ padding: '5px 7px' }}
                            title={`Delete "${item.name}"`}
                            onClick={async () => {
                              if (!confirm(`Delete "${item.name}" permanently from the store?`)) return;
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
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: SPLIT-SCREEN COSMETIC BUILDER & 3D RIG WORKBENCH             */}
      {/* =================================================================== */}
      {activeTab === 'builder' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(350px, 415px) minmax(0, 1fr)',
            gap: 16,
            alignItems: 'start',
          }}
        >
          {/* LEFT STICKY STAGE: Large Live 3D Viewport + Live Store Card Preview */}
          <div className="stack" style={{ gap: 12, position: 'sticky', top: 0 }}>
            <CapePreview3D
              capeDataUrl={category === 'cape' && !javaModel ? textureDataUrl : null}
              capeName={
                name
                  ? `${name} (${getCategoryLabel(category)})`
                  : `New ${getCategoryLabel(category)}`
              }
              skinUuid={lookedUpPlayer?.uuid ?? activeAccount?.id}
              skinUsername={lookedUpPlayer?.username ?? activeAccount?.username}
              skinUrl={lookedUpPlayer ? undefined : activeAccount?.skinUrl}
              cosmeticCategory={category}
              cosmeticColor={previewColor}
              javaModels={activeJavaModels}
              modelTextureDataUrl={textureDataUrl}
              modelTransform={javaModel ? modelTransform : null}
              showRigGizmo={Boolean(javaModel && showRigGizmo)}
              canvasHeight={350}
              onCaptureSnapshot={(dataUrl) => {
                setCatalogPhotoDataUrl(dataUrl);
                onNotify('Snapped 3D viewport as the Store Catalog Photo!');
              }}
            />

            {/* Live Store Card Preview */}
            <div className="card stack" style={{ gap: 8, padding: 12 }}>
              <div className="row-between">
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--text-muted)',
                  }}
                >
                  Player Store Card Preview
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {published ? 'Visible to players' : 'Hidden draft'}
                </span>
              </div>
              <div className="row-between" style={{ gap: 10, alignItems: 'center' }}>
                <div className="row" style={{ gap: 10, minWidth: 0 }}>
                  <div
                    style={{
                      width: 54,
                      height: 54,
                      borderRadius: 9,
                      background: `linear-gradient(135deg, ${previewColor}33, #0b0708)`,
                      border: `1px solid ${activeRarity.color}88`,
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
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 13.5,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {name.trim() || 'Untitled Cosmetic'}
                    </div>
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
                          <Code2 size={10} /> 3D
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span className="badge badge-accent" style={{ fontSize: 12, padding: '3px 9px' }}>
                  {previewPriceLabel}
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT INSPECTOR PANEL (3 Clean Tabs + Persistent Save Footer) */}
          <form onSubmit={handleSaveItem} className="card stack" style={{ gap: 14, padding: 0, overflow: 'hidden' }}>
            {/* Inspector Header + Sub-tabs */}
            <div
              style={{
                padding: '12px 16px',
                borderBottom: '1px solid var(--border-color)',
                background: 'var(--bg-elevated)',
              }}
            >
              <div className="row-between" style={{ marginBottom: 10, gap: 8 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  {editingId ? `Editing: ${name || 'Cosmetic'}` : 'Create New Cosmetic'}
                </div>
                <span className="badge">
                  {editingId ? 'Existing Item' : 'New Draft'}
                </span>
              </div>

              <div className="grid-3" style={{ gap: 6 }}>
                {(
                  [
                    {
                      id: 'files' as BuilderSubTab,
                      label: '1. Files',
                      icon: <FileCode2 size={13} />,
                      ready: Boolean(javaModel || textureDataUrl),
                    },
                    {
                      id: 'rig' as BuilderSubTab,
                      label: '2. 3D Rig',
                      icon: <Move3d size={13} />,
                      ready: Boolean(javaModel),
                    },
                    {
                      id: 'details' as BuilderSubTab,
                      label: '3. Details & Price',
                      icon: <SlidersHorizontal size={13} />,
                      ready: Boolean(name.trim()),
                    },
                  ]
                ).map((st) => {
                  const active = builderTab === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                      style={{
                        justifyContent: 'center',
                        padding: '8px 10px',
                        fontSize: 12,
                      }}
                      onClick={() => setBuilderTab(st.id)}
                    >
                      {st.icon}
                      <span>{st.label}</span>
                      {st.ready && (
                        <Check
                          size={12}
                          color={active ? '#fff' : '#22c55e'}
                          style={{ flexShrink: 0 }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Inspector Body */}
            <div className="stack" style={{ padding: '0 16px', gap: 14 }}>
              {formError && <div className="banner banner-danger">{formError}</div>}

              {/* SUB-TAB 1: FILES & ASSETS */}
              {builderTab === 'files' && (
                <div className="stack" style={{ gap: 12 }}>
                  {/* 1. Blockbench .java Model Dropzone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragZone('java');
                    }}
                    onDragLeave={() => setDragZone((z) => (z === 'java' ? null : z))}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragZone(null);
                      const file = e.dataTransfer.files?.[0];
                      if (file) processJavaModelFile(file);
                    }}
                    style={{
                      padding: 14,
                      borderRadius: 10,
                      background:
                        dragZone === 'java' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      border: `1.5px dashed ${
                        dragZone === 'java' || javaModel
                          ? 'var(--accent)'
                          : 'var(--border-strong)'
                      }`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div className="row-between" style={{ gap: 8 }}>
                      <div className="row" style={{ gap: 8 }}>
                        <Code2 size={17} color="var(--accent-hover)" />
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                            Blockbench 3D Model (.java)
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                            Drop or pick your exported Java Entity Model — pivots, bones &amp; rotations load automatically.
                          </div>
                        </div>
                      </div>
                      {javaModel && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setJavaModel(null)}
                        >
                          <X size={12} /> Clear
                        </button>
                      )}
                    </div>

                    {javaModel && parsedModelStats ? (
                      <div
                        className="row-between"
                        style={{
                          padding: '9px 11px',
                          borderRadius: 8,
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--border-color)',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div className="stack" style={{ gap: 4 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 600 }}>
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
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => setBuilderTab('rig')}
                        >
                          <Move3d size={12} /> Open 3D Rig Editor
                        </button>
                      </div>
                    ) : null}

                    <input
                      ref={javaInputRef}
                      type="file"
                      accept=".java"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) processJavaModelFile(f);
                        e.target.value = '';
                      }}
                    />
                    <div className="row" style={{ gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => javaInputRef.current?.click()}
                      >
                        <Upload size={12} /> {javaModel ? 'Replace .java Model' : 'Pick .java Model'}
                      </button>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        Optional for flat 2:1 capes • Drag &amp; drop supported
                      </span>
                    </div>
                  </div>

                  {/* 2. Texture .png Dropzone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragZone('texture');
                    }}
                    onDragLeave={() => setDragZone((z) => (z === 'texture' ? null : z))}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragZone(null);
                      const file = e.dataTransfer.files?.[0];
                      if (file) processTextureFile(file);
                    }}
                    style={{
                      padding: 14,
                      borderRadius: 10,
                      background:
                        dragZone === 'texture' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      border: `1.5px dashed ${
                        dragZone === 'texture' || textureDataUrl
                          ? 'var(--accent)'
                          : 'var(--border-strong)'
                      }`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div className="row-between" style={{ gap: 10 }}>
                      <div className="row" style={{ gap: 10, minWidth: 0 }}>
                        <div
                          style={{
                            width: 52,
                            height: 52,
                            borderRadius: 8,
                            background: '#0b0708',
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
                              alt="Texture"
                              style={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'contain',
                                imageRendering: 'pixelated',
                              }}
                            />
                          ) : (
                            <ImageIcon size={20} color="var(--text-muted)" />
                          )}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                            Texture File (.png)
                          </div>
                          {textureDataUrl ? (
                            <div className="row" style={{ gap: 6, marginTop: 3, flexWrap: 'wrap' }}>
                              <code style={{ fontSize: 11.5 }}>{textureFileName || 'texture.png'}</code>
                              {textureDims && (
                                <span className="badge badge-success">
                                  {textureDims.w}×{textureDims.h} px
                                </span>
                              )}
                            </div>
                          ) : (
                            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                              Wraps onto your .java model UV map, or acts as the cape texture for standard capes.
                            </div>
                          )}
                        </div>
                      </div>
                      {textureDataUrl && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setTextureDataUrl(null);
                            setTextureFileName(null);
                            setTextureDims(null);
                          }}
                        >
                          <X size={12} /> Clear
                        </button>
                      )}
                    </div>

                    <input
                      ref={textureInputRef}
                      type="file"
                      accept="image/png,.png"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) processTextureFile(f);
                        e.target.value = '';
                      }}
                    />
                    <div className="row" style={{ gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => textureInputRef.current?.click()}
                      >
                        <Upload size={12} /> {textureDataUrl ? 'Replace .png Texture' : 'Pick .png Texture'}
                      </button>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        PNG up to 2 MB • Drag &amp; drop supported
                      </span>
                    </div>
                  </div>

                  {/* 3. Optional Custom Store Catalog Photo */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragZone('photo');
                    }}
                    onDragLeave={() => setDragZone((z) => (z === 'photo' ? null : z))}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragZone(null);
                      const file = e.dataTransfer.files?.[0];
                      if (file) processCatalogPhotoFile(file);
                    }}
                    style={{
                      padding: 14,
                      borderRadius: 10,
                      background:
                        dragZone === 'photo' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      border: `1px solid ${
                        dragZone === 'photo' || catalogPhotoDataUrl
                          ? 'var(--accent)'
                          : 'var(--border-color)'
                      }`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div className="row" style={{ gap: 10, flex: 1, minWidth: 200 }}>
                      <div
                        style={{
                          width: 52,
                          height: 52,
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
                            alt="Catalog photo"
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <ImageIcon size={20} color="var(--text-muted)" />
                        )}
                      </div>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>
                          Store Catalog Photo (Optional)
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                          Custom card thumbnail (PNG/JPG/WebP/GIF) — or click <strong>Snap</strong> on the 3D preview!
                        </div>
                      </div>
                    </div>

                    <div className="row" style={{ gap: 6 }}>
                      <input
                        ref={catalogPhotoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) processCatalogPhotoFile(f);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => catalogPhotoInputRef.current?.click()}
                      >
                        <Upload size={12} /> {catalogPhotoDataUrl ? 'Change' : 'Upload Photo'}
                      </button>
                      {catalogPhotoDataUrl && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setCatalogPhotoDataUrl(null)}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-TAB 2: 3D RIG & ROTATION EDITOR */}
              {builderTab === 'rig' && (
                <div className="stack" style={{ gap: 14 }}>
                  {!javaModel ? (
                    <div
                      className="card-elevated stack"
                      style={{
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '32px 18px',
                        gap: 10,
                        textAlign: 'center',
                      }}
                    >
                      <Box size={28} color="var(--accent-hover)" />
                      <div style={{ fontWeight: 700, fontSize: 14.5 }}>
                        No Blockbench .java Model Loaded Yet
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', maxWidth: 340 }}>
                        Load a <code>.java</code> model first to attach it to a player body part,
                        nudge its X/Y/Z position, rotate, and scale it live on the player.
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => javaInputRef.current?.click()}
                      >
                        <Upload size={12} /> Pick .java Model
                      </button>
                      <input
                        ref={javaInputRef}
                        type="file"
                        accept=".java"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) processJavaModelFile(f);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  ) : (
                    <>
                      {/* Attach To Player Bone Selector Grid */}
                      <div className="stack" style={{ gap: 7 }}>
                        <div className="row-between">
                          <span className="field-label" style={{ marginBottom: 0 }}>
                            Attach To Player Part
                          </span>
                          <div className="row" style={{ gap: 8 }}>
                            <label
                              className="row"
                              style={{ gap: 5, fontSize: 11.5, cursor: 'pointer', color: 'var(--text-secondary)' }}
                            >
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
                              className={`btn btn-sm ${rigFineStep ? 'btn-primary' : ''}`}
                              style={{ padding: '3px 8px', fontSize: 11 }}
                              onClick={() => setRigFineStep((v) => !v)}
                              title="Toggle fine precision step (0.1 px / 1°)"
                            >
                              {rigFineStep ? 'Fine Step' : 'Normal Step'}
                            </button>
                          </div>
                        </div>

                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                            gap: 6,
                          }}
                        >
                          {RIG_ANCHORS.map((a) => {
                            const selected = modelTransform.anchor === a.id;
                            return (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() =>
                                  setModelTransform((prev) => ({ ...prev, anchor: a.id }))
                                }
                                style={{
                                  padding: '7px 8px',
                                  borderRadius: 7,
                                  border: `1px solid ${
                                    selected ? 'var(--accent)' : 'var(--border-color)'
                                  }`,
                                  background: selected ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                                  color: 'var(--text-primary)',
                                  textAlign: 'left',
                                  cursor: 'pointer',
                                }}
                              >
                                <div style={{ fontSize: 12, fontWeight: 600 }}>{a.label}</div>
                                <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                                  {a.hint}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Quick Rig Actions */}
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setModelTransform((prev) => ({
                              ...prev,
                              rotY: wrapAngle180(prev.rotY - 90),
                            }))
                          }
                        >
                          Turn -90°
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setModelTransform((prev) => ({
                              ...prev,
                              rotY: wrapAngle180(prev.rotY + 90),
                            }))
                          }
                        >
                          Turn +90°
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setModelTransform((prev) => ({
                              ...prev,
                              rotY: wrapAngle180(prev.rotY + 180),
                            }))
                          }
                        >
                          Flip 180°
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setModelTransform({
                              anchor: 'back',
                              offsetX: 0,
                              offsetY: 0,
                              offsetZ: 2,
                              rotX: 0,
                              rotY: 0,
                              rotZ: 0,
                              scale: 1,
                            })
                          }
                        >
                          Wings Preset
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ marginLeft: 'auto' }}
                          onClick={() =>
                            setModelTransform({ ...DEFAULT_COSMETIC_MODEL_TRANSFORM })
                          }
                        >
                          <RotateCcw size={11} /> Reset All
                        </button>
                      </div>

                      {/* Position X / Y / Z */}
                      <div className="card-elevated stack" style={{ gap: 9, padding: 12 }}>
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.06em',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          Position Offset (Minecraft Pixels)
                        </div>
                        {(
                          [
                            { key: 'offsetX', axis: 'X', desc: 'Left / Right', color: '#ef4444' },
                            { key: 'offsetY', axis: 'Y', desc: 'Up / Down', color: '#22c55e' },
                            { key: 'offsetZ', axis: 'Z', desc: 'Front / Back', color: '#3b82f6' },
                          ] as const
                        ).map(({ key, axis, desc, color }) => (
                          <div key={key} className="row" style={{ gap: 8 }}>
                            <span
                              style={{
                                width: 22,
                                height: 22,
                                borderRadius: 5,
                                background: `${color}26`,
                                border: `1px solid ${color}88`,
                                color,
                                fontWeight: 700,
                                fontSize: 11,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              {axis}
                            </span>
                            <span
                              style={{
                                fontSize: 11.5,
                                color: 'var(--text-secondary)',
                                width: 78,
                                flexShrink: 0,
                              }}
                            >
                              {desc}
                            </span>
                            <input
                              type="range"
                              min={-24}
                              max={24}
                              step={posStep}
                              value={Math.max(-24, Math.min(24, modelTransform[key]))}
                              onChange={(e) =>
                                setModelTransform((prev) => ({
                                  ...prev,
                                  [key]: parseFloat(e.target.value),
                                }))
                              }
                              style={{ flex: 1, accentColor: color }}
                            />
                            <input
                              type="number"
                              step={posStep}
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
                              className="input"
                              style={{ width: 64, padding: '3px 6px', fontSize: 12 }}
                            />
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ padding: '3px 6px', fontSize: 10.5 }}
                              title={`Zero ${axis}`}
                              onClick={() =>
                                setModelTransform((prev) => ({ ...prev, [key]: 0 }))
                              }
                            >
                              0
                            </button>
                          </div>
                        ))}
                      </div>

                      {/* Rotation X / Y / Z */}
                      <div className="card-elevated stack" style={{ gap: 9, padding: 12 }}>
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.06em',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          Rotation (Degrees)
                        </div>
                        {(
                          [
                            { key: 'rotX', axis: 'X', desc: 'Pitch °', color: '#ef4444' },
                            { key: 'rotY', axis: 'Y', desc: 'Yaw °', color: '#22c55e' },
                            { key: 'rotZ', axis: 'Z', desc: 'Roll °', color: '#3b82f6' },
                          ] as const
                        ).map(({ key, axis, desc, color }) => (
                          <div key={key} className="row" style={{ gap: 8 }}>
                            <span
                              style={{
                                width: 22,
                                height: 22,
                                borderRadius: 5,
                                background: `${color}26`,
                                border: `1px solid ${color}88`,
                                color,
                                fontWeight: 700,
                                fontSize: 11,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              {axis}
                            </span>
                            <span
                              style={{
                                fontSize: 11.5,
                                color: 'var(--text-secondary)',
                                width: 78,
                                flexShrink: 0,
                              }}
                            >
                              {desc}
                            </span>
                            <input
                              type="range"
                              min={-180}
                              max={180}
                              step={rotStep}
                              value={Math.max(-180, Math.min(180, modelTransform[key]))}
                              onChange={(e) =>
                                setModelTransform((prev) => ({
                                  ...prev,
                                  [key]: parseFloat(e.target.value),
                                }))
                              }
                              style={{ flex: 1, accentColor: color }}
                            />
                            <input
                              type="number"
                              step={rotStep}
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
                              className="input"
                              style={{ width: 64, padding: '3px 6px', fontSize: 12 }}
                            />
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ padding: '3px 6px', fontSize: 10.5 }}
                              title={`Reset ${desc}`}
                              onClick={() =>
                                setModelTransform((prev) => ({ ...prev, [key]: 0 }))
                              }
                            >
                              0°
                            </button>
                          </div>
                        ))}
                      </div>

                      {/* Scale */}
                      <div className="card-elevated row" style={{ gap: 10, padding: 12 }}>
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: 'var(--text-secondary)',
                            width: 108,
                            flexShrink: 0,
                          }}
                        >
                          Scale ({modelTransform.scale.toFixed(2)}×)
                        </span>
                        <input
                          type="range"
                          min={0.25}
                          max={2.5}
                          step={0.05}
                          value={Math.max(0.25, Math.min(2.5, modelTransform.scale))}
                          onChange={(e) =>
                            setModelTransform((prev) => ({
                              ...prev,
                              scale: parseFloat(e.target.value),
                            }))
                          }
                          style={{ flex: 1, accentColor: 'var(--accent)' }}
                        />
                        <input
                          type="number"
                          step={0.05}
                          min={0.15}
                          max={3.5}
                          value={modelTransform.scale}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            setModelTransform((prev) => ({
                              ...prev,
                              scale: Number.isFinite(v) ? Math.max(0.15, Math.min(3.5, v)) : 1,
                            }));
                          }}
                          className="input"
                          style={{ width: 64, padding: '3px 6px', fontSize: 12 }}
                        />
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '3px 7px', fontSize: 10.5 }}
                          onClick={() => setModelTransform((prev) => ({ ...prev, scale: 1 }))}
                        >
                          1×
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* SUB-TAB 3: STORE DETAILS & PRICING */}
              {builderTab === 'details' && (
                <div className="stack" style={{ gap: 13 }}>
                  <div>
                    <label className="field-label" htmlFor="st-name">
                      Cosmetic Name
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
                    <label className="field-label" htmlFor="st-desc">
                      Store Description
                    </label>
                    <textarea
                      id="st-desc"
                      className="textarea"
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Short description shown to players in the Cosmetic Store..."
                    />
                  </div>

                  <div className="grid-2">
                    <div>
                      <div className="row-between">
                        <label className="field-label" htmlFor="st-cat">
                          Category
                        </label>
                        <button
                          type="button"
                          style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--accent-hover)',
                            fontSize: 11,
                            cursor: 'pointer',
                            padding: 0,
                          }}
                          onClick={() => setActiveTab('taxonomy')}
                        >
                          Manage
                        </button>
                      </div>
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
                      <div className="row-between">
                        <label className="field-label" htmlFor="st-rarity">
                          Rarity
                        </label>
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 99,
                            background: activeRarity.color,
                            display: 'inline-block',
                          }}
                        />
                      </div>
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

                  {/* Price + Quick Price Presets */}
                  <div className="grid-2">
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
                      <div className="row" style={{ gap: 4, marginTop: 6 }}>
                        {PRICE_PRESETS.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            className={`btn btn-sm ${priceDollars === p.value ? 'btn-primary' : ''}`}
                            style={{ padding: '2px 7px', fontSize: 11 }}
                            onClick={() => setPriceDollars(p.value)}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="field-label" htmlFor="st-color">
                        Glow / Accent Color
                      </label>
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        {ACCENT_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => setPreviewColor(hex)}
                            title={hex}
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: 6,
                              background: hex,
                              border:
                                previewColor.toLowerCase() === hex
                                  ? '2px solid #fff'
                                  : '1px solid rgba(255,255,255,0.2)',
                              cursor: 'pointer',
                              padding: 0,
                            }}
                          />
                        ))}
                        <input
                          id="st-color"
                          type="color"
                          value={previewColor}
                          onChange={(e) => setPreviewColor(e.target.value)}
                          title="Custom color"
                          style={{
                            width: 30,
                            height: 24,
                            background: 'transparent',
                            border: '1px solid var(--border-color)',
                            borderRadius: 5,
                            cursor: 'pointer',
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="field-label" htmlFor="st-checkout">
                      External Checkout Link (Optional — Stripe / Tebex / Ko-fi)
                    </label>
                    <input
                      id="st-checkout"
                      className="input"
                      value={checkoutUrl}
                      onChange={(e) => setCheckoutUrl(e.target.value)}
                      placeholder="https://buy.stripe.com/..."
                    />
                  </div>

                  {/* Visibility Toggle Cards */}
                  <div className="grid-2">
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: published ? 'rgba(34,197,94,0.1)' : 'var(--bg-elevated)',
                        border: `1px solid ${published ? 'rgba(34,197,94,0.45)' : 'var(--border-color)'}`,
                        cursor: 'pointer',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 12.5 }}>Published in Store</div>
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                          {published ? 'Live for all players' : 'Saved as hidden draft'}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={published}
                        onChange={(e) => setPublished(e.target.checked)}
                        style={{ width: 16, height: 16, accentColor: '#22c55e' }}
                      />
                    </label>

                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: featured ? 'rgba(245,158,11,0.1)' : 'var(--bg-elevated)',
                        border: `1px solid ${featured ? 'rgba(245,158,11,0.45)' : 'var(--border-color)'}`,
                        cursor: 'pointer',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 12.5 }}>Featured Cosmetic</div>
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                          {featured ? 'Highlighted in Store' : 'Standard listing'}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={featured}
                        onChange={(e) => setFeatured(e.target.checked)}
                        style={{ width: 16, height: 16, accentColor: '#f59e0b' }}
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Persistent Inspector Footer Bar */}
            <div
              className="row-between"
              style={{
                padding: '12px 16px',
                borderTop: '1px solid var(--border-color)',
                background: 'var(--bg-elevated)',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <span className={`badge ${name.trim() ? 'badge-success' : ''}`}>
                  {name.trim() ? '✓ Name' : '○ Name'}
                </span>
                <span className={`badge ${javaModel ? 'badge-success' : ''}`}>
                  {javaModel ? '✓ .java 3D' : '○ .java'}
                </span>
                <span className={`badge ${textureDataUrl ? 'badge-success' : ''}`}>
                  {textureDataUrl ? '✓ .png' : '○ .png'}
                </span>
              </div>

              <div className="row" style={{ gap: 8 }}>
                {builderTab === 'files' && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setBuilderTab(javaModel ? 'rig' : 'details')}
                  >
                    Next: {javaModel ? '3D Rig →' : 'Details →'}
                  </button>
                )}
                {builderTab === 'rig' && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setBuilderTab('details')}
                  >
                    Next: Details →
                  </button>
                )}
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {editingId ? <Check size={14} /> : <Upload size={14} />}
                  {saving
                    ? 'Saving...'
                    : editingId
                      ? 'Save Changes'
                      : published
                        ? 'Publish to Store'
                        : 'Save Draft'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: CATEGORIES & RARITIES MANAGER                                */}
      {/* =================================================================== */}
      {activeTab === 'taxonomy' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          {/* Categories Panel */}
          <div className="card stack" style={{ gap: 12 }}>
            <div className="row-between" style={{ gap: 8 }}>
              <div className="row" style={{ gap: 8 }}>
                <Layers size={16} color="var(--accent-hover)" />
                <div>
                  <h2 style={{ margin: 0, fontSize: 15.5 }}>
                    Shop Categories ({categories.length})
                  </h2>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    Add or remove any store tab — syncs live for all players.
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={metaBusy}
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

            <form onSubmit={handleAddCategory} className="row" style={{ gap: 6 }}>
              <input
                className="input"
                placeholder="Add category (e.g. Pets, Swords, Back Bling)..."
                value={newCategoryLabel}
                onChange={(e) => setNewCategoryLabel(e.target.value)}
                maxLength={32}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={metaBusy || !newCategoryLabel.trim()}
              >
                <Plus size={14} /> Add
              </button>
            </form>

            <div className="stack" style={{ gap: 6 }}>
              {categories.map((c) => {
                const count = items.filter((i) => i.category === c.id).length;
                return (
                  <div
                    key={c.id}
                    className="row-between"
                    style={{
                      padding: '8px 11px',
                      borderRadius: 8,
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    <div className="row" style={{ gap: 8 }}>
                      <Tag size={13} color="var(--accent-hover)" />
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{c.label}</span>
                      <span className="badge" style={{ fontSize: 10.5 }}>
                        {count} {count === 1 ? 'item' : 'items'}
                      </span>
                    </div>
                    {categories.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        style={{ padding: '3px 7px' }}
                        disabled={metaBusy}
                        title={`Remove category "${c.label}"`}
                        onClick={() => void handleDeleteCategory(c.id, c.label)}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Rarities Panel */}
          <div className="card stack" style={{ gap: 12 }}>
            <div className="row" style={{ gap: 8 }}>
              <Sparkles size={16} color="var(--accent-hover)" />
              <div>
                <h2 style={{ margin: 0, fontSize: 15.5 }}>
                  Shop Rarities ({rarities.length})
                </h2>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  Customize rarity tiers and badge glow colors.
                </div>
              </div>
            </div>

            <form onSubmit={handleAddRarity} className="stack" style={{ gap: 8 }}>
              <div className="row" style={{ gap: 6 }}>
                <input
                  className="input"
                  placeholder="Add rarity (e.g. Mythic, Founder, Seasonal)..."
                  value={newRarityLabel}
                  onChange={(e) => setNewRarityLabel(e.target.value)}
                  maxLength={32}
                />
                <input
                  type="color"
                  value={newRarityColor}
                  onChange={(e) => setNewRarityColor(e.target.value)}
                  title="Rarity color"
                  style={{
                    width: 40,
                    height: 36,
                    background: 'transparent',
                    border: '1px solid var(--border-color)',
                    borderRadius: 6,
                    flexShrink: 0,
                    cursor: 'pointer',
                  }}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={metaBusy || !newRarityLabel.trim()}
                >
                  <Plus size={14} /> Add
                </button>
              </div>
              <div className="row" style={{ gap: 5 }}>
                {RARITY_COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setNewRarityColor(hex)}
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 99,
                      background: hex,
                      border:
                        newRarityColor.toLowerCase() === hex
                          ? '2px solid #fff'
                          : '1px solid rgba(255,255,255,0.2)',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  />
                ))}
              </div>
            </form>

            <div className="stack" style={{ gap: 6 }}>
              {rarities.map((r) => {
                const count = items.filter((i) => i.rarity === r.id).length;
                return (
                  <div
                    key={r.id}
                    className="row-between"
                    style={{
                      padding: '8px 11px',
                      borderRadius: 8,
                      background: 'var(--bg-elevated)',
                      border: `1px solid ${r.color}55`,
                    }}
                  >
                    <div className="row" style={{ gap: 8 }}>
                      <span
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: 99,
                          background: r.color,
                          boxShadow: `0 0 8px ${r.color}`,
                          flexShrink: 0,
                        }}
                      />
                      <span style={{ fontWeight: 700, fontSize: 13, color: r.color }}>
                        {r.label}
                      </span>
                      <span className="badge" style={{ fontSize: 10.5 }}>
                        {count} {count === 1 ? 'item' : 'items'}
                      </span>
                    </div>
                    {rarities.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        style={{ padding: '3px 7px' }}
                        disabled={metaBusy}
                        title={`Remove rarity "${r.label}"`}
                        onClick={() => void handleDeleteRarity(r.id, r.label)}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: PLAYER GRANTS & STUDIO AUDIT LOG                             */}
      {/* =================================================================== */}
      {activeTab === 'grants' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          {/* Player Grant / Revoke Manager */}
          <div className="card stack" style={{ gap: 12 }}>
            <div className="row" style={{ gap: 8 }}>
              <Gift size={16} color="var(--accent-hover)" />
              <div>
                <h2 style={{ margin: 0, fontSize: 15.5 }}>Grant Cosmetics to Players</h2>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  Look up any Minecraft player to grant or revoke cosmetics instantly.
                </div>
              </div>
            </div>

            <form onSubmit={handleLookup} className="row" style={{ gap: 6 }}>
              <input
                className="input"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                placeholder="Minecraft username or UUID..."
              />
              <button type="submit" className="btn btn-primary" disabled={lookupBusy}>
                <Search size={14} /> {lookupBusy ? 'Searching...' : 'Lookup'}
              </button>
            </form>

            {lookupErr && <div className="banner banner-danger">{lookupErr}</div>}

            {lookedUpPlayer ? (
              <div className="card-elevated stack" style={{ gap: 12 }}>
                <div className="row-between" style={{ gap: 10 }}>
                  <div className="row" style={{ gap: 10, minWidth: 0 }}>
                    <MinecraftAvatar
                      uuid={lookedUpPlayer.uuid}
                      username={lookedUpPlayer.username}
                      size={40}
                      borderRadius={8}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{lookedUpPlayer.username}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                        <code>{lookedUpPlayer.formattedUuid}</code>
                      </div>
                    </div>
                  </div>
                  <span className="badge badge-accent">
                    {playerInventory?.ownedItemIds.length ?? 0} Owned
                  </span>
                </div>

                <div className="row" style={{ gap: 6 }}>
                  <select
                    className="select"
                    value={grantItemId}
                    onChange={(e) => setGrantItemId(e.target.value)}
                  >
                    {items.map((i) => (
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
                    <Gift size={13} /> Grant
                  </button>
                </div>

                <div className="stack" style={{ gap: 6 }}>
                  <div className="field-label" style={{ marginBottom: 0 }}>
                    Owned Cosmetics
                  </div>
                  {!playerInventory || playerInventory.ownedItemIds.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      This player does not own any store cosmetics yet.
                    </div>
                  ) : (
                    playerInventory.ownedItemIds.map((id) => {
                      const it = items.find((x) => x.id === id);
                      if (!it) return null;
                      return (
                        <div
                          key={id}
                          className="row-between"
                          style={{
                            padding: '6px 9px',
                            borderRadius: 7,
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-color)',
                            fontSize: 12.5,
                          }}
                        >
                          <div className="row" style={{ gap: 7, minWidth: 0 }}>
                            <CheckCircle2 size={13} color="#22c55e" />
                            <span style={{ fontWeight: 600 }}>{it.name}</span>
                            <span className="badge">{getCategoryLabel(it.category)}</span>
                          </div>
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
                              onNotify(`Revoked "${it.name}" from ${lookedUpPlayer.username}.`);
                            }}
                          >
                            Revoke
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div
                className="card-elevated"
                style={{ fontSize: 12, color: 'var(--text-secondary)', textAlign: 'center', padding: 24 }}
              >
                Enter a Minecraft username or UUID above to inspect their Locker and grant cosmetics.
              </div>
            )}
          </div>

          {/* Studio Activity / Audit Log */}
          <div className="card stack" style={{ gap: 12 }}>
            <div className="row-between" style={{ gap: 8 }}>
              <div className="row" style={{ gap: 8 }}>
                <History size={16} color="var(--accent-hover)" />
                <h2 style={{ margin: 0, fontSize: 15.5 }}>Studio Activity Log</h2>
              </div>
              <span className="badge">{state?.auditLog.length ?? 0} Events</span>
            </div>

            <div style={{ position: 'relative' }}>
              <Search
                size={13}
                color="var(--text-muted)"
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                className="input"
                style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 12 }}
                placeholder="Filter activity by item, player, or action..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
              />
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                maxHeight: 420,
                overflowY: 'auto',
              }}
            >
              {filteredAudit.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', padding: 12 }}>
                  No activity logged yet. Store publishes, edits, grants, and claims appear here.
                </div>
              ) : (
                filteredAudit.map((entry) => {
                  const badge = auditBadgeStyle(entry.action);
                  return (
                    <div
                      key={entry.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 7,
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-color)',
                        fontSize: 12,
                      }}
                    >
                      <div className="row-between" style={{ gap: 6, marginBottom: 3 }}>
                        <span
                          className="badge"
                          style={{
                            fontSize: 10,
                            borderColor: `${badge.color}66`,
                            color: badge.color,
                          }}
                        >
                          {badge.label}
                        </span>
                        <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                          {new Date(entry.timestamp).toLocaleString()}
                        </span>
                      </div>
                      <div style={{ color: 'var(--text-primary)' }}>{entry.details}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        by {entry.actor}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
