import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  FolderOpen,
  Gift,
  Hammer,
  History,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Link2,
  Move3d,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BlockbenchModelAsset,
  CosmeticCategory,
  CosmeticJavaModelFile,
  CosmeticModelAnimation,
  CosmeticModelTexture,
  CosmeticModelTransform,
  CosmeticRarity,
  CosmeticRigAnchor,
  CosmeticsStoreState,
  MinecraftAccount,
  NavSection,
  StoreAuditEntry,
  StoreCosmeticItem,
} from '../../shared/types';
import {
  DEFAULT_COSMETIC_CATEGORIES,
  DEFAULT_COSMETIC_MODEL_TRANSFORM,
  DEFAULT_COSMETIC_RARITIES,
} from '../../shared/defaults';
import { parseJavaModelGeometry } from '../../shared/javaModelParser';
import { CapePreview3D } from '../components/CapePreview3D';
import { MinecraftAvatar } from '../components/MinecraftAvatar';

interface OwnerStudioPageProps {
  activeAccount: MinecraftAccount | null;
  onNotify: (msg: string) => void;
  onNavigate?: (section: NavSection) => void;
  initialModelId?: string | null;
  onConsumeInitialModel?: () => void;
}

type ShopSection = 'builder' | 'catalog' | 'taxonomy' | 'grants';
type ModelSourceMode = 'library' | 'legacy';
type VisibilityFilter = 'all' | 'published' | 'draft' | 'featured';
type CatalogSort = 'newest' | 'name' | 'price-asc' | 'price-desc';

const ACCENT_SWATCHES = [
  '#dc2626',
  '#e53935',
  '#f97316',
  '#f59e0b',
  '#22c55e',
  '#06b6d4',
  '#3b82f6',
  '#a855f7',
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

const RIG_ANCHORS: Array<{ id: CosmeticRigAnchor; label: string }> = [
  { id: 'head', label: 'Head / Hat' },
  { id: 'body', label: 'Body / Torso' },
  { id: 'back', label: 'Back / Wings' },
  { id: 'right_arm', label: 'Right Arm' },
  { id: 'left_arm', label: 'Left Arm' },
  { id: 'right_leg', label: 'Right Leg' },
  { id: 'left_leg', label: 'Left Leg' },
  { id: 'feet', label: 'Feet / Ground' },
];

const AUDIT_PAGE_SIZE = 15;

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
  let a = (((deg + 180) % 360) + 360) % 360 - 180;
  if (a === -180 && deg > 0) a = 180;
  return Math.round(a);
}

function auditBadgeMeta(action: StoreAuditEntry['action']): { label: string; color: string } {
  switch (action) {
    case 'create_item':
      return { label: 'Created', color: '#4ade80' };
    case 'update_item':
      return { label: 'Updated', color: '#60a5fa' };
    case 'delete_item':
      return { label: 'Deleted', color: '#f87171' };
    case 'grant_item':
      return { label: 'Granted', color: '#c084fc' };
    case 'revoke_item':
      return { label: 'Revoked', color: '#fb923c' };
    case 'claim_free':
      return { label: 'Claimed', color: '#22d3ee' };
    case 'dev_test_purchase':
      return { label: 'Unlocked', color: '#fbbf24' };
    case 'equip_item':
      return { label: 'Equipped', color: '#94a3b8' };
    default:
      return { label: String(action), color: '#94a3b8' };
  }
}

export const OwnerStudioPage: React.FC<OwnerStudioPageProps> = ({
  activeAccount,
  onNotify,
  onNavigate,
  initialModelId,
  onConsumeInitialModel,
}) => {
  const [state, setState] = useState<CosmeticsStoreState | null>(null);
  const [libraryModels, setLibraryModels] = useState<BlockbenchModelAsset[]>([]);
  const [syncingNow, setSyncingNow] = useState(false);

  // Section Navigation (Builder is default, preserving unsaved builder state across switches)
  const [section, setSection] = useState<ShopSection>('builder');

  // Builder State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [modelSourceMode, setModelSourceMode] = useState<ModelSourceMode>('library');
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [rigOpen, setRigOpen] = useState(false);
  const [showRigGizmo, setShowRigGizmo] = useState(true);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<CosmeticCategory>('wings');
  const [description, setDescription] = useState('');
  const [rarity, setRarity] = useState<CosmeticRarity>('epic');
  const [priceDollars, setPriceDollars] = useState('4.99');
  const [published, setPublished] = useState(true);
  const [featured, setFeatured] = useState(false);
  const [checkoutUrl, setCheckoutUrl] = useState('');
  const [previewColor, setPreviewColor] = useState('#e53935');
  const [textureDataUrl, setTextureDataUrl] = useState<string | null>(null);
  const [modelTextures, setModelTextures] = useState<CosmeticModelTexture[] | null>(null);
  const [modelAnimations, setModelAnimations] = useState<CosmeticModelAnimation[] | null>(null);
  const [textureFileName, setTextureFileName] = useState<string | null>(null);
  const [textureDims, setTextureDims] = useState<{ w: number; h: number } | null>(null);
  const [catalogPhotoDataUrl, setCatalogPhotoDataUrl] = useState<string | null>(null);
  const [javaModel, setJavaModel] = useState<CosmeticJavaModelFile | null>(null);
  const [modelTransform, setModelTransform] = useState<CosmeticModelTransform>({
    ...DEFAULT_COSMETIC_MODEL_TRANSFORM,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Catalog Filters & Delete Confirmation
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCategory, setCatalogCategory] = useState<string>('all');
  const [catalogRarity, setCatalogRarity] = useState<string>('all');
  const [catalogVisibility, setCatalogVisibility] = useState<VisibilityFilter>('all');
  const [catalogSort, setCatalogSort] = useState<CatalogSort>('newest');
  const [deleteConfirmItem, setDeleteConfirmItem] = useState<StoreCosmeticItem | null>(null);

  // Categories & Rarities State
  const [newCategoryLabel, setNewCategoryLabel] = useState('');
  const [catFormError, setCatFormError] = useState<string | null>(null);
  const [newRarityLabel, setNewRarityLabel] = useState('');
  const [newRarityColor, setNewRarityColor] = useState('#ec4899');
  const [rarityFormError, setRarityFormError] = useState<string | null>(null);
  const [metaBusy, setMetaBusy] = useState(false);

  // Player Grants & Audit Log State
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookedUpPlayer, setLookedUpPlayer] = useState<{
    uuid: string;
    formattedUuid: string;
    username: string;
  } | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupErr, setLookupErr] = useState<string | null>(null);
  const [grantItemId, setGrantItemId] = useState('');
  const [confirmingGrant, setConfirmingGrant] = useState(false);
  const [grantFeedback, setGrantFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditPage, setAuditPage] = useState(0);

  const javaInputRef = useRef<HTMLInputElement | null>(null);
  const textureInputRef = useRef<HTMLInputElement | null>(null);
  const catalogPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const actor = activeAccount?.username ?? 'Owner (Ember Studio)';

  const loadAll = async () => {
    const [st, models] = await Promise.all([
      window.ember.store.getState(),
      window.ember.models.list().catch(() => [] as BlockbenchModelAsset[]),
    ]);
    setState(st);
    setLibraryModels(models);
    if (!grantItemId && st.items.length > 0) {
      setGrantItemId(st.items[0].id);
    }
    if (st.categories.length > 0 && !st.categories.some((c) => c.id === category)) {
      setCategory(st.categories[0].id);
    }
    if (st.rarities.length > 0 && !st.rarities.some((r) => r.id === rarity)) {
      setRarity(st.rarities[0].id);
    }
  };

  useEffect(() => {
    void loadAll();
    const unsubStore = window.ember.store.onUpdated(() => void loadAll());
    const unsubModels = window.ember.models.onUpdated(() => {
      void window.ember.models.list().then(setLibraryModels).catch(() => undefined);
    });
    return () => {
      unsubStore();
      unsubModels();
    };
  }, []);

  const categories = state?.categories ?? DEFAULT_COSMETIC_CATEGORIES;
  const rarities = state?.rarities ?? DEFAULT_COSMETIC_RARITIES;
  const items = state?.items ?? [];

  const getCategoryLabel = (catId: string): string =>
    categories.find((c) => c.id === catId)?.label ?? catId;

  const getRarityDef = (rarityId: string) =>
    rarities.find((r) => r.id === rarityId) ?? { id: rarityId, label: rarityId, color: '#a1a1aa' };

  const selectedLibraryModel = useMemo(
    () => (selectedModelId ? libraryModels.find((m) => m.id === selectedModelId) ?? null : null),
    [libraryModels, selectedModelId]
  );

  const applyLibraryModelToBuilder = (model: BlockbenchModelAsset) => {
    if (model.compatibility === 'incompatible') return;
    setModelSourceMode('library');
    setSelectedModelId(model.id);
    setJavaModel(model.javaModel);
    setTextureDataUrl(model.textureDataUrl);
    setModelTextures(model.textures ?? null);
    setModelAnimations(model.animations ?? null);
    setTextureFileName(model.textureFileName);
    setTextureDims(
      model.textureWidth && model.textureHeight
        ? { w: model.textureWidth, h: model.textureHeight }
        : null
    );
    setModelTransform({ ...DEFAULT_COSMETIC_MODEL_TRANSFORM, ...model.defaultTransform });
    if (!name.trim()) setName(model.name);
    if (categories.some((c) => c.id === model.cosmeticType)) {
      setCategory(model.cosmeticType);
    }
    if (!catalogPhotoDataUrl && model.thumbnailDataUrl) {
      setCatalogPhotoDataUrl(model.thumbnailDataUrl);
    }
    setFormError(null);
    setShowModelPicker(false);
  };

  // Support deep-link from Blockbench Models ("Use in Cosmetic Shop")
  useEffect(() => {
    if (!initialModelId || libraryModels.length === 0) return;
    const found = libraryModels.find((m) => m.id === initialModelId);
    if (found && found.compatibility !== 'incompatible') {
      setEditingId(null);
      setName(found.name);
      setDescription('');
      setCatalogPhotoDataUrl(found.thumbnailDataUrl);
      applyLibraryModelToBuilder(found);
      setSection('builder');
      onNotify(`Loaded "${found.name}" into Cosmetic Shop Builder.`);
    }
    onConsumeInitialModel?.();
  }, [initialModelId, libraryModels]);

  const hasUnsavedBuilderWork = Boolean(
    editingId || name.trim() || description.trim() || selectedModelId || javaModel || textureDataUrl
  );

  const resetBuilder = () => {
    setEditingId(null);
    setSelectedModelId(null);
    setModelSourceMode('library');
    setName('');
    setCategory(categories[0]?.id ?? 'wings');
    setDescription('');
    setRarity(rarities[0]?.id ?? 'epic');
    setPriceDollars('4.99');
    setPublished(true);
    setFeatured(false);
    setCheckoutUrl('');
    setPreviewColor('#e53935');
    setTextureDataUrl(null);
    setModelTextures(null);
    setModelAnimations(null);
    setTextureFileName(null);
    setTextureDims(null);
    setCatalogPhotoDataUrl(null);
    setJavaModel(null);
    setModelTransform({ ...DEFAULT_COSMETIC_MODEL_TRANSFORM });
    setRigOpen(false);
    setFormError(null);
    setFormSuccess(null);
  };

  const startEditingItem = (item: StoreCosmeticItem) => {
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
    setModelTextures(item.modelTextures ?? null);
    setModelAnimations(item.modelAnimations ?? null);
    setTextureFileName(item.textureDataUrl ? `${item.name}.png` : null);
    setTextureDims(item.width && item.height ? { w: item.width, h: item.height } : null);
    setCatalogPhotoDataUrl(item.catalogPhotoDataUrl ?? null);
    setJavaModel(item.javaModels?.[0] ?? null);
    setModelTransform(
      item.modelTransform
        ? { ...DEFAULT_COSMETIC_MODEL_TRANSFORM, ...item.modelTransform }
        : { ...DEFAULT_COSMETIC_MODEL_TRANSFORM }
    );
    if (item.modelId && libraryModels.some((m) => m.id === item.modelId)) {
      setModelSourceMode('library');
      setSelectedModelId(item.modelId);
    } else {
      setModelSourceMode('legacy');
      setSelectedModelId(item.modelId ?? null);
    }
    setFormError(null);
    setFormSuccess(null);
    setSection('builder');
  };

  // Legacy manual pickers
  const handleLegacyJavaPick = (file: File) => {
    setFormError(null);
    if (!file.name.toLowerCase().endsWith('.java')) {
      setFormError('Please select a Blockbench exported .java model file.');
      return;
    }
    if (file.size > 512 * 1024) {
      setFormError('Java model file exceeds the 512 KB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseJavaModelGeometry(content);
      if (parsed.totalCubes === 0) {
        setFormError(
          `Loaded "${file.name}", but no 3D cuboids were found. Export as a Minecraft Java EntityModel.`
        );
      }
      setJavaModel({
        fileName: file.name,
        className: parsed.className,
        textureWidth: parsed.textureWidth,
        textureHeight: parsed.textureHeight,
        partNames: parsed.bones.map((b) => b.id),
        content,
      });
      setSelectedModelId(null);
      if (!name.trim()) setName(humanizeName(file.name));
    };
    reader.readAsText(file);
  };

  const handleLegacyTexturePick = (file: File) => {
    setFormError(null);
    if (!file.name.toLowerCase().endsWith('.png')) {
      setFormError('Texture file must be a .png image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Texture PNG exceeds the 2 MB limit.');
      return;
    }
    if (!name.trim()) setName(humanizeName(file.name));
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

  const handleCatalogPhotoPick = (file: File) => {
    setFormError(null);
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Catalog photo exceeds the 2 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCatalogPhotoDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  // Save / Publish handler (explicit targetPublished prevents silent publishing of drafts)
  const submitCosmetic = async (targetPublished: boolean) => {
    setFormError(null);
    setFormSuccess(null);

    if (!name.trim()) {
      setFormError('Item name is required.');
      return;
    }

    if (selectedLibraryModel && selectedLibraryModel.compatibility === 'incompatible') {
      setFormError(
        `Selected model "${selectedLibraryModel.name}" is incompatible. Resolve its errors in Blockbench Models or choose a compatible model.`
      );
      return;
    }

    if (category === 'cape' && !textureDataUrl) {
      setFormError('Capes require a validated 2:1 PNG texture (e.g. 64×32 or 128×64).');
      return;
    }

    const parsedDollars = parseFloat(priceDollars);
    if (!Number.isFinite(parsedDollars) || parsedDollars < 0) {
      setFormError('Price must be 0 or a positive USD amount.');
      return;
    }
    const priceCents = Math.max(0, Math.round(parsedDollars * 100));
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
            published: targetPublished,
            featured,
            checkoutUrl: checkoutUrl.trim(),
            previewColor,
            textureDataUrl,
            modelTextures: modelTextures ?? undefined,
            modelAnimations: modelAnimations ?? undefined,
            catalogPhotoDataUrl,
            modelId: selectedModelId,
            modelName: selectedLibraryModel?.name ?? null,
            javaModels: javaModelsPayload,
            modelTransform: javaModel ? modelTransform : undefined,
          },
          actor
        );
        const msg = `Saved changes to "${name.trim()}".`;
        setFormSuccess(msg);
        onNotify(msg);
      } else {
        await window.ember.store.createItem(
          {
            name: name.trim(),
            category,
            description: description.trim(),
            rarity,
            priceCents,
            published: targetPublished,
            featured,
            checkoutUrl: checkoutUrl.trim(),
            previewColor,
            textureDataUrl,
            modelTextures: modelTextures ?? undefined,
            modelAnimations: modelAnimations ?? undefined,
            catalogPhotoDataUrl,
            modelId: selectedModelId,
            modelName: selectedLibraryModel?.name ?? null,
            javaModels: javaModelsPayload,
            modelTransform: javaModel ? modelTransform : undefined,
          },
          actor
        );
        const msg = targetPublished
          ? `Published "${name.trim()}" to the player store!`
          : `Saved "${name.trim()}" as a hidden draft.`;
        resetBuilder();
        setFormSuccess(msg);
        onNotify(msg);
      }
      await loadAll();
    } catch (err) {
      setFormError(cleanErr(err));
    } finally {
      setSaving(false);
    }
  };

  // Catalog filtering & sorting
  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const list = items.filter((item) => {
      if (catalogCategory !== 'all' && item.category !== catalogCategory) return false;
      if (catalogRarity !== 'all' && item.rarity !== catalogRarity) return false;
      if (catalogVisibility === 'published' && !item.published) return false;
      if (catalogVisibility === 'draft' && item.published) return false;
      if (catalogVisibility === 'featured' && !item.featured) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (catalogSort === 'name') return a.name.localeCompare(b.name);
      if (catalogSort === 'price-asc') return a.priceCents - b.priceCents;
      if (catalogSort === 'price-desc') return b.priceCents - a.priceCents;
      return Date.parse(b.updatedAt || b.createdAt || '0') - Date.parse(a.updatedAt || a.createdAt || '0');
    });
  }, [items, catalogSearch, catalogCategory, catalogRarity, catalogVisibility, catalogSort]);

  const recentlyPublished = useMemo(
    () =>
      items
        .filter((i) => i.published)
        .sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt))
        .slice(0, 4),
    [items]
  );

  // Taxonomy handlers with blank & duplicate validation
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatFormError(null);
    const trimmed = newCategoryLabel.trim();
    if (!trimmed) {
      setCatFormError('Enter a category name.');
      return;
    }
    if (categories.some((c) => c.label.toLowerCase() === trimmed.toLowerCase())) {
      setCatFormError(`Category "${trimmed}" already exists.`);
      return;
    }
    setMetaBusy(true);
    try {
      const created = await window.ember.store.createCategory(trimmed, actor);
      setNewCategoryLabel('');
      setCategory(created.id);
      await loadAll();
      onNotify(`Added category "${created.label}".`);
    } catch (err) {
      setCatFormError(cleanErr(err));
    } finally {
      setMetaBusy(false);
    }
  };

  const handleDeleteCategory = async (id: string, label: string) => {
    setCatFormError(null);
    if (categories.length <= 1) {
      setCatFormError('At least one category must remain in the store.');
      return;
    }
    setMetaBusy(true);
    try {
      await window.ember.store.deleteCategory(id);
      const remaining = categories.filter((c) => c.id !== id);
      if (category === id && remaining[0]) setCategory(remaining[0].id);
      if (catalogCategory === id) setCatalogCategory('all');
      await loadAll();
      onNotify(`Removed category "${label}".`);
    } catch (err) {
      setCatFormError(cleanErr(err));
    } finally {
      setMetaBusy(false);
    }
  };

  const handleAddRarity = async (e: React.FormEvent) => {
    e.preventDefault();
    setRarityFormError(null);
    const trimmed = newRarityLabel.trim();
    if (!trimmed) {
      setRarityFormError('Enter a rarity name.');
      return;
    }
    if (rarities.some((r) => r.label.toLowerCase() === trimmed.toLowerCase())) {
      setRarityFormError(`Rarity "${trimmed}" already exists.`);
      return;
    }
    setMetaBusy(true);
    try {
      const created = await window.ember.store.createRarity(trimmed, newRarityColor, actor);
      setNewRarityLabel('');
      setRarity(created.id);
      await loadAll();
      onNotify(`Added rarity "${created.label}".`);
    } catch (err) {
      setRarityFormError(cleanErr(err));
    } finally {
      setMetaBusy(false);
    }
  };

  const handleDeleteRarity = async (id: string, label: string) => {
    setRarityFormError(null);
    if (rarities.length <= 1) {
      setRarityFormError('At least one rarity must remain in the store.');
      return;
    }
    setMetaBusy(true);
    try {
      await window.ember.store.deleteRarity(id);
      const remaining = rarities.filter((r) => r.id !== id);
      if (rarity === id && remaining[0]) setRarity(remaining[0].id);
      if (catalogRarity === id) setCatalogRarity('all');
      await loadAll();
      onNotify(`Removed rarity "${label}".`);
    } catch (err) {
      setRarityFormError(cleanErr(err));
    } finally {
      setMetaBusy(false);
    }
  };

  // Player Grant lookup
  const handleLookupPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupErr(null);
    setGrantFeedback(null);
    setConfirmingGrant(false);
    if (!lookupQuery.trim()) {
      setLookupErr('Enter a Minecraft username or UUID.');
      return;
    }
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
    ? state?.inventories.find((i) => i.uuid === lookedUpPlayer.uuid) ?? null
    : null;
  const targetGrantItem = items.find((i) => i.id === grantItemId) ?? null;

  // Paginated Audit Log
  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    const list = state?.auditLog ?? [];
    if (!q) return list;
    return list.filter(
      (entry) =>
        entry.details.toLowerCase().includes(q) ||
        entry.actor.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        (entry.itemName?.toLowerCase().includes(q) ?? false) ||
        (entry.targetUsername?.toLowerCase().includes(q) ?? false)
    );
  }, [state?.auditLog, auditSearch]);

  const totalAuditPages = Math.max(1, Math.ceil(filteredAudit.length / AUDIT_PAGE_SIZE));
  const clampedAuditPage = Math.min(auditPage, totalAuditPages - 1);
  const pagedAudit = filteredAudit.slice(
    clampedAuditPage * AUDIT_PAGE_SIZE,
    (clampedAuditPage + 1) * AUDIT_PAGE_SIZE
  );

  // Live Sync Status Pill (honest: never displays Connected unless truly connected)
  const syncStatus = useMemo(() => {
    if (!state) {
      return {
        label: 'Checking Sync...',
        color: 'var(--text-secondary)',
        bg: 'var(--bg-elevated)',
        border: 'var(--border-color)',
        title: 'Loading store backend status',
        icon: <RefreshCw size={13} />,
      };
    }
    if (state.mode === 'local-dev') {
      return {
        label: 'Local Mode (Offline)',
        color: '#fbbf24',
        bg: 'rgba(245, 158, 11, 0.12)',
        border: 'rgba(245, 158, 11, 0.45)',
        title: state.statusMessage,
        icon: <WifiOff size={13} />,
      };
    }
    if (!state.connected || state.liveSyncState === 'disconnected') {
      return {
        label: 'Sync Disconnected',
        color: '#fca5a5',
        bg: 'rgba(239, 68, 68, 0.14)',
        border: 'rgba(239, 68, 68, 0.5)',
        title: state.statusMessage,
        icon: <WifiOff size={13} />,
      };
    }
    if (state.liveSyncState === 'reconnecting') {
      return {
        label: 'Sync Reconnecting...',
        color: '#fde68a',
        bg: 'rgba(245, 158, 11, 0.14)',
        border: 'rgba(245, 158, 11, 0.45)',
        title: `Reconnecting live stream to ${state.backendUrl}`,
        icon: <RefreshCw size={13} />,
      };
    }
    return {
      label: 'Live Sync Connected',
      color: '#4ade80',
      bg: 'rgba(34, 197, 94, 0.13)',
      border: 'rgba(34, 197, 94, 0.48)',
      title: `Connected to ${state.backendUrl}`,
      icon: <Link2 size={13} />,
    };
  }, [state]);

  const activeRarity = getRarityDef(rarity);
  const parsedPriceNum = parseFloat(priceDollars);
  const previewPriceLabel =
    !Number.isFinite(parsedPriceNum) || parsedPriceNum <= 0
      ? 'FREE'
      : `$${parsedPriceNum.toFixed(2)}`;
  const activeJavaModels = javaModel ? [javaModel] : [];

  const filteredPickerModels = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return libraryModels;
    return libraryModels.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        getCategoryLabel(m.cosmeticType).toLowerCase().includes(q)
    );
  }, [libraryModels, pickerQuery, categories]);

  return (
    <div className="stack" style={{ gap: 16 }}>
      {/* Page Heading + Honest Compact Live-Sync Indicator */}
      <div className="row-between" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ borderLeft: '3px solid var(--accent)', paddingLeft: 12 }}>
          <h1 className="page-title" style={{ fontSize: 24 }}>
            Cosmetic Shop
          </h1>
          <p className="page-subtitle">Build, organize, and publish cosmetics.</p>
        </div>

        <div className="row" style={{ gap: 8 }}>
          <div
            title={syncStatus.title}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '7px 13px',
              borderRadius: 8,
              background: syncStatus.bg,
              border: `1px solid ${syncStatus.border}`,
              color: syncStatus.color,
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            {syncStatus.icon}
            <span>{syncStatus.label}</span>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            disabled={syncingNow}
            aria-label="Refresh live sync status"
            title="Refresh live sync"
            onClick={async () => {
              setSyncingNow(true);
              try {
                const st = await window.ember.store.syncNow();
                setState(st);
                onNotify(st.connected ? 'Synced with Ember Store backend.' : st.statusMessage);
              } finally {
                setSyncingNow(false);
              }
            }}
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {/* Show real connection warning banner if remote backend is down or local-only */}
      {state && state.mode === 'remote' && !state.connected && (
        <div className="banner banner-danger" role="alert">
          <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Remote Store Disconnected:</strong> {state.statusMessage}
          </div>
        </div>
      )}

      {/* 4-Section Navigation Bar */}
      <div className="studio-section-nav" role="tablist" aria-label="Cosmetic Shop Sections">
        {(
          [
            {
              id: 'builder' as ShopSection,
              label: editingId ? 'Builder (Editing)' : 'Builder',
              icon: <Hammer size={14} />,
              dot: hasUnsavedBuilderWork && section !== 'builder',
            },
            {
              id: 'catalog' as ShopSection,
              label: `Catalog (${items.length})`,
              icon: <LayoutGrid size={14} />,
              dot: false,
            },
            {
              id: 'taxonomy' as ShopSection,
              label: 'Categories & Rarities',
              icon: <Layers size={14} />,
              dot: false,
            },
            {
              id: 'grants' as ShopSection,
              label: 'Player Grants & Audit Log',
              icon: <History size={14} />,
              dot: false,
            },
          ]
        ).map((tab) => {
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`studio-section-tab ${active ? 'active' : ''}`}
              onClick={() => setSection(tab.id)}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.dot && (
                <span
                  title="Unsaved builder changes preserved"
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 99,
                    background: '#f59e0b',
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* SECTION 1: BUILDER                                                  */}
      {/* =================================================================== */}
      {section === 'builder' && (
        <div className="stack" style={{ gap: 16 }}>
          <div className="studio-builder-grid">
            {/* Left Column: Create / Edit Cosmetic Form */}
            <div className="card stack" style={{ gap: 16 }}>
              <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: 17.5 }}>
                  {editingId ? `Edit cosmetic — ${name || 'Untitled'}` : 'Create a cosmetic'}
                </h2>
                {hasUnsavedBuilderWork && (
                  <button type="button" className="btn btn-sm" onClick={resetBuilder}>
                    <RotateCcw size={12} /> {editingId ? 'Cancel Edit' : 'Reset'}
                  </button>
                )}
              </div>

              {formError && (
                <div className="banner banner-danger" role="alert">
                  <XCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{formError}</span>
                </div>
              )}
              {formSuccess && (
                <div className="banner banner-success" role="status">
                  <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{formSuccess}</span>
                </div>
              )}

              {/* STEP 1: CHOOSE MODEL */}
              <div className="stack" style={{ gap: 10 }}>
                <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                    <span className="studio-step-badge" aria-hidden="true">
                      1
                    </span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14.5 }}>Choose model</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        Select a compatible model from Blockbench Models or upload legacy files.
                      </div>
                    </div>
                  </div>

                  <div className="tabs" role="group" aria-label="Model source mode">
                    <button
                      type="button"
                      className={`tab-btn ${modelSourceMode === 'library' ? 'active' : ''}`}
                      onClick={() => setModelSourceMode('library')}
                    >
                      Model Library
                    </button>
                    <button
                      type="button"
                      className={`tab-btn ${modelSourceMode === 'legacy' ? 'active' : ''}`}
                      onClick={() => setModelSourceMode('legacy')}
                    >
                      Legacy Upload
                    </button>
                  </div>
                </div>

                {modelSourceMode === 'library' ? (
                  <div
                    className="card-elevated row-between"
                    style={{
                      padding: '11px 13px',
                      gap: 12,
                      flexWrap: 'wrap',
                      borderColor: selectedLibraryModel ? 'var(--border-strong)' : 'var(--border-color)',
                    }}
                  >
                    {selectedLibraryModel ? (
                      <div className="row" style={{ gap: 10, minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: 8,
                            background: '#0a0607',
                            border: '1px solid var(--border-color)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            overflow: 'hidden',
                            flexShrink: 0,
                          }}
                        >
                          {selectedLibraryModel.thumbnailDataUrl ||
                          selectedLibraryModel.textureDataUrl ? (
                            <img
                              src={
                                selectedLibraryModel.thumbnailDataUrl ||
                                selectedLibraryModel.textureDataUrl ||
                                ''
                              }
                              alt={selectedLibraryModel.name}
                              style={{
                                width: '100%',
                                height: '100%',
                                objectFit: selectedLibraryModel.thumbnailDataUrl
                                  ? 'cover'
                                  : 'contain',
                                imageRendering: selectedLibraryModel.thumbnailDataUrl
                                  ? 'auto'
                                  : 'pixelated',
                              }}
                            />
                          ) : (
                            <Box size={18} color="var(--accent-hover)" />
                          )}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 13.5 }}>{selectedLibraryModel.name}</strong>
                            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                              • {getCategoryLabel(selectedLibraryModel.cosmeticType)}
                            </span>
                            {selectedLibraryModel.compatibility === 'compatible' ? (
                              <span className="badge badge-success">
                                <CheckCircle2 size={11} /> Compatible
                              </span>
                            ) : selectedLibraryModel.compatibility === 'warning' ? (
                              <span className="badge badge-warning">
                                <AlertTriangle size={11} /> Needs Attention
                              </span>
                            ) : (
                              <span className="badge badge-danger">
                                <XCircle size={11} /> Incompatible
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {selectedLibraryModel.formatVersion} • Java Edition
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="row" style={{ gap: 10, flex: 1 }}>
                        <Box size={18} color="var(--text-muted)" />
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>No library model selected</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                            {libraryModels.length > 0
                              ? `${libraryModels.filter((m) => m.compatibility !== 'incompatible').length} usable model(s) in your library`
                              : 'Import models in the Blockbench Models tab first, or use Legacy Upload.'}
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setPickerQuery('');
                          setShowModelPicker(true);
                        }}
                      >
                        <FolderOpen size={13} /> Browse Models
                      </button>
                      {selectedLibraryModel && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          aria-label="Clear selected model"
                          onClick={() => {
                            setSelectedModelId(null);
                            setJavaModel(null);
                            setTextureDataUrl(null);
                            setTextureFileName(null);
                            setTextureDims(null);
                          }}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  /* Legacy .java + .png File Upload Flow */
                  <div className="grid-2">
                    <div className="card-elevated stack" style={{ gap: 8, padding: 12 }}>
                      <div className="row-between">
                        <strong style={{ fontSize: 12.5 }}>Java Model (.java)</strong>
                        {javaModel && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '2px 6px' }}
                            aria-label="Clear Java model"
                            onClick={() => setJavaModel(null)}
                          >
                            <X size={11} />
                          </button>
                        )}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        {javaModel
                          ? `${javaModel.fileName} (${javaModel.partNames.length} parts)`
                          : 'Optional for 2:1 capes; required for 3D cosmetics.'}
                      </div>
                      <input
                        ref={javaInputRef}
                        type="file"
                        accept=".java"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleLegacyJavaPick(f);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => javaInputRef.current?.click()}
                      >
                        <Upload size={12} /> {javaModel ? 'Replace .java' : 'Upload .java'}
                      </button>
                    </div>

                    <div className="card-elevated stack" style={{ gap: 8, padding: 12 }}>
                      <div className="row-between">
                        <strong style={{ fontSize: 12.5 }}>Texture (.png)</strong>
                        {textureDataUrl && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '2px 6px' }}
                            aria-label="Clear PNG texture"
                            onClick={() => {
                              setTextureDataUrl(null);
                              setTextureFileName(null);
                              setTextureDims(null);
                            }}
                          >
                            <X size={11} />
                          </button>
                        )}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        {textureDataUrl
                          ? `${textureFileName || 'texture.png'}${textureDims ? ` (${textureDims.w}×${textureDims.h})` : ''}`
                          : 'UV texture for 3D models or 2:1 cape PNG.'}
                      </div>
                      <input
                        ref={textureInputRef}
                        type="file"
                        accept="image/png,.png"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleLegacyTexturePick(f);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => textureInputRef.current?.click()}
                      >
                        <Upload size={12} /> {textureDataUrl ? 'Replace .png' : 'Upload .png'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Collapsible 3D Rig & Rotation Controls when a .java model is loaded */}
                {javaModel && (
                  <div className="card-elevated" style={{ padding: '9px 12px' }}>
                    <button
                      type="button"
                      className="row-between"
                      style={{
                        width: '100%',
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-primary)',
                        cursor: 'pointer',
                        padding: 0,
                        fontSize: 12.5,
                        fontWeight: 600,
                      }}
                      aria-expanded={rigOpen}
                      onClick={() => setRigOpen((v) => !v)}
                    >
                      <span className="row" style={{ gap: 7 }}>
                        <Move3d size={14} color="var(--accent-hover)" />
                        3D Player Rig &amp; Rotation
                        <span className="badge" style={{ fontSize: 10.5 }}>
                          Anchor: {RIG_ANCHORS.find((a) => a.id === modelTransform.anchor)?.label} •{' '}
                          {modelTransform.scale.toFixed(2)}×
                        </span>
                      </span>
                      {rigOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>

                    {rigOpen && (
                      <div className="stack" style={{ gap: 10, marginTop: 12 }}>
                        <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                            <label className="field-label" htmlFor="rig-anchor" style={{ marginBottom: 0 }}>
                              Attach To:
                            </label>
                            <select
                              id="rig-anchor"
                              className="select"
                              style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                              value={modelTransform.anchor}
                              onChange={(e) =>
                                setModelTransform((prev) => ({
                                  ...prev,
                                  anchor: e.target.value as CosmeticRigAnchor,
                                }))
                              }
                            >
                              {RIG_ANCHORS.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                setModelTransform((p) => ({ ...p, rotY: wrapAngle180(p.rotY + 90) }))
                              }
                            >
                              +90°
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                setModelTransform((p) => ({ ...p, rotY: wrapAngle180(p.rotY + 180) }))
                              }
                            >
                              Flip 180°
                            </button>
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
                              Reset
                            </button>
                          </div>
                        </div>

                        <div className="grid-3">
                          {(
                            [
                              { key: 'offsetX', label: 'Offset X' },
                              { key: 'offsetY', label: 'Offset Y' },
                              { key: 'offsetZ', label: 'Offset Z' },
                            ] as const
                          ).map(({ key, label }) => (
                            <div key={key} className="stack" style={{ gap: 3 }}>
                              <div className="row-between" style={{ fontSize: 11 }}>
                                <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
                                <span>{modelTransform[key]}</span>
                              </div>
                              <input
                                type="range"
                                min={-24}
                                max={24}
                                step={0.25}
                                aria-label={label}
                                value={Math.max(-24, Math.min(24, modelTransform[key]))}
                                onChange={(e) =>
                                  setModelTransform((p) => ({ ...p, [key]: parseFloat(e.target.value) }))
                                }
                                style={{ width: '100%', accentColor: 'var(--accent)' }}
                              />
                            </div>
                          ))}
                        </div>

                        <div className="grid-3">
                          {(
                            [
                              { key: 'rotX', label: 'Rotate X°' },
                              { key: 'rotY', label: 'Rotate Y°' },
                              { key: 'rotZ', label: 'Rotate Z°' },
                            ] as const
                          ).map(({ key, label }) => (
                            <div key={key} className="stack" style={{ gap: 3 }}>
                              <div className="row-between" style={{ fontSize: 11 }}>
                                <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
                                <span>{modelTransform[key]}°</span>
                              </div>
                              <input
                                type="range"
                                min={-180}
                                max={180}
                                step={1}
                                aria-label={label}
                                value={Math.max(-180, Math.min(180, modelTransform[key]))}
                                onChange={(e) =>
                                  setModelTransform((p) => ({ ...p, [key]: parseFloat(e.target.value) }))
                                }
                                style={{ width: '100%', accentColor: 'var(--accent)' }}
                              />
                            </div>
                          ))}
                        </div>

                        <div className="row" style={{ gap: 8 }}>
                          <span style={{ fontSize: 11.5, color: 'var(--text-secondary)', minWidth: 74 }}>
                            Scale {modelTransform.scale.toFixed(2)}×
                          </span>
                          <input
                            type="range"
                            min={0.25}
                            max={2.5}
                            step={0.05}
                            aria-label="Model scale"
                            value={Math.max(0.25, Math.min(2.5, modelTransform.scale))}
                            onChange={(e) =>
                              setModelTransform((p) => ({ ...p, scale: parseFloat(e.target.value) }))
                            }
                            style={{ flex: 1, accentColor: 'var(--accent)' }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div style={{ height: 1, background: 'var(--border-color)' }} />

              {/* STEP 2: STORE DETAILS */}
              <div className="stack" style={{ gap: 12 }}>
                <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                  <span className="studio-step-badge" aria-hidden="true">
                    2
                  </span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14.5 }}>Store details</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Set how this cosmetic appears in your store.
                    </div>
                  </div>
                </div>

                {/* Row 1: Name, Category, Rarity */}
                <div className="grid-3">
                  <div>
                    <label className="field-label" htmlFor="shop-name">
                      Item name
                    </label>
                    <input
                      id="shop-name"
                      className="input"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Demon Wings"
                      required
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="shop-cat">
                      Category
                    </label>
                    <select
                      id="shop-cat"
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
                    <label className="field-label" htmlFor="shop-rarity">
                      Rarity
                    </label>
                    <select
                      id="shop-rarity"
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

                {/* Row 2: Description + Price + Accent Color + Featured */}
                <div className="studio-details-row">
                  <div>
                    <label className="field-label" htmlFor="shop-desc">
                      Description
                    </label>
                    <textarea
                      id="shop-desc"
                      className="textarea"
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Describe how this cosmetic looks in Ember Client..."
                    />
                  </div>

                  <div>
                    <label className="field-label" htmlFor="shop-price">
                      Price (USD)
                    </label>
                    <input
                      id="shop-price"
                      type="number"
                      min={0}
                      step={0.01}
                      className="input"
                      value={priceDollars}
                      onChange={(e) => setPriceDollars(e.target.value)}
                    />
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 3 }}>
                      0 = Free
                    </div>
                  </div>

                  <div>
                    <label className="field-label" htmlFor="shop-color-hex">
                      Accent color
                    </label>
                    <div className="row" style={{ gap: 6 }}>
                      <input
                        type="color"
                        aria-label="Pick accent color"
                        value={previewColor}
                        onChange={(e) => setPreviewColor(e.target.value)}
                        style={{
                          width: 34,
                          height: 34,
                          background: 'transparent',
                          border: '1px solid var(--border-color)',
                          borderRadius: 6,
                          cursor: 'pointer',
                          flexShrink: 0,
                          padding: 2,
                        }}
                      />
                      <input
                        id="shop-color-hex"
                        className="input"
                        style={{ padding: '7px 8px', fontSize: 12, fontFamily: 'monospace' }}
                        value={previewColor.toUpperCase()}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (/^#[0-9a-fA-F]{0,6}$/.test(v)) setPreviewColor(v);
                        }}
                      />
                    </div>
                    <div className="row" style={{ gap: 4, marginTop: 5, flexWrap: 'wrap' }}>
                      {ACCENT_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Set accent color ${hex}`}
                          onClick={() => setPreviewColor(hex)}
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: 4,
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
                    </div>
                  </div>

                  <div>
                    <span className="field-label">Featured</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={featured}
                      aria-label="Toggle featured cosmetic"
                      className="studio-toggle"
                      style={{ marginTop: 5 }}
                      onClick={() => setFeatured((v) => !v)}
                    >
                      <span className="studio-toggle-knob" />
                    </button>
                  </div>
                </div>

                {/* Row 3: Optional Checkout Link & Optional Catalog Photo */}
                <div className="grid-2">
                  <div>
                    <label className="field-label" htmlFor="shop-checkout">
                      Checkout link (optional)
                    </label>
                    <input
                      id="shop-checkout"
                      className="input"
                      value={checkoutUrl}
                      onChange={(e) => setCheckoutUrl(e.target.value)}
                      placeholder="https://buy.stripe.com/..."
                    />
                  </div>

                  <div>
                    <span className="field-label">Catalog photo (optional)</span>
                    <div className="row" style={{ gap: 6 }}>
                      <input
                        ref={catalogPhotoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleCatalogPhotoPick(f);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => catalogPhotoInputRef.current?.click()}
                      >
                        <ImageIcon size={13} />{' '}
                        {catalogPhotoDataUrl ? 'Change Catalog Photo' : 'Upload Photo (or Snap 3D)'}
                      </button>
                      {catalogPhotoDataUrl && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          aria-label="Remove catalog photo"
                          onClick={() => setCatalogPhotoDataUrl(null)}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Row: Explicit Draft vs Publish / Save Changes */}
                <div
                  className="row-between"
                  style={{
                    paddingTop: 10,
                    borderTop: '1px solid var(--border-color)',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  {editingId ? (
                    <label className="row" style={{ gap: 7, fontSize: 12.5, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={published}
                        onChange={(e) => setPublished(e.target.checked)}
                        style={{ accentColor: 'var(--accent)' }}
                      />
                      Published in Player Store
                    </label>
                  ) : (
                    <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                      Drafts stay hidden from players until published.
                    </span>
                  )}

                  <div className="row" style={{ gap: 8 }}>
                    {editingId ? (
                      <>
                        <button type="button" className="btn" onClick={resetBuilder}>
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={saving}
                          onClick={() => void submitCosmetic(published)}
                        >
                          <Save size={14} /> {saving ? 'Saving...' : 'Save Changes'}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn"
                          disabled={saving}
                          onClick={() => void submitCosmetic(false)}
                        >
                          Save Draft
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={saving}
                          onClick={() => void submitCosmetic(true)}
                        >
                          <Upload size={14} /> {saving ? 'Publishing...' : 'Publish to Store'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Live 3D Preview + Store Card Preview */}
            <div className="card stack" style={{ gap: 14 }}>
              <CapePreview3D
                capeDataUrl={category === 'cape' && !javaModel ? textureDataUrl : null}
                capeName={name.trim() || `New ${getCategoryLabel(category)}`}
                skinUuid={activeAccount?.id}
                skinUsername={activeAccount?.username}
                skinUrl={activeAccount?.skinUrl}
                cosmeticCategory={category}
                cosmeticColor={previewColor}
                javaModels={activeJavaModels}
                modelTextureDataUrl={textureDataUrl}
                modelTextures={modelTextures}
                modelAnimations={modelAnimations}
                modelTransform={javaModel ? modelTransform : null}
                showRigGizmo={Boolean(javaModel && rigOpen && showRigGizmo)}
                canvasHeight={310}
                onCaptureSnapshot={(dataUrl) => {
                  setCatalogPhotoDataUrl(dataUrl);
                  onNotify('Captured 3D snapshot as Store Catalog Photo.');
                }}
              />

              {/* Store Card Preview */}
              <div className="stack" style={{ gap: 7 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Store card preview
                </div>
                <div
                  className="card-elevated row-between"
                  style={{
                    padding: '11px 13px',
                    gap: 12,
                    borderColor: `${activeRarity.color}66`,
                  }}
                >
                  <div className="row" style={{ gap: 11, minWidth: 0 }}>
                    <div
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: 9,
                        background: `linear-gradient(135deg, ${previewColor}33, #0b0708)`,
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
                          alt="Store card preview"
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
                          fontSize: 14,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {name.trim() || 'Untitled Cosmetic'}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        {getCategoryLabel(category)}
                      </div>
                      <span
                        className="badge"
                        style={{
                          marginTop: 4,
                          borderColor: `${activeRarity.color}88`,
                          color: activeRarity.color,
                          background: `${activeRarity.color}18`,
                        }}
                      >
                        <Crown size={10} aria-hidden="true" /> {activeRarity.label}
                      </span>
                    </div>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 15, whiteSpace: 'nowrap' }}>
                    {previewPriceLabel}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Recently Published Strip (Matching Reference Layout) */}
          <div className="card stack" style={{ gap: 12 }}>
            <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 15.5 }}>Recently published</h2>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Your latest live cosmetics in the player store.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSection('catalog')}
              >
                View Catalog <ArrowRight size={13} />
              </button>
            </div>

            {recentlyPublished.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                No published cosmetics yet. Create one above and click <strong>Publish to Store</strong>.
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
                  gap: 10,
                }}
              >
                {recentlyPublished.map((item) => {
                  const thumb = item.catalogPhotoDataUrl || item.textureDataUrl;
                  const rarityDef = getRarityDef(item.rarity);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="card-elevated row-between"
                      onClick={() => startEditingItem(item)}
                      style={{
                        padding: '10px 12px',
                        gap: 10,
                        textAlign: 'left',
                        cursor: 'pointer',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div className="row" style={{ gap: 10, minWidth: 0 }}>
                        <div
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: 8,
                            background: `${item.previewColor}28`,
                            border: `1px solid ${item.previewColor}77`,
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
                                objectFit: item.catalogPhotoDataUrl ? 'cover' : 'contain',
                                imageRendering: item.catalogPhotoDataUrl ? 'auto' : 'pixelated',
                              }}
                            />
                          ) : (
                            <Sparkles size={16} color={item.previewColor} />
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
                            {item.name}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                            {getCategoryLabel(item.category)}
                          </div>
                          <span
                            className="badge"
                            style={{
                              marginTop: 3,
                              fontSize: 10,
                              borderColor: `${rarityDef.color}77`,
                              color: rarityDef.color,
                            }}
                          >
                            <Crown size={9} aria-hidden="true" /> {rarityDef.label}
                          </span>
                        </div>
                      </div>
                      <span style={{ fontWeight: 700, fontSize: 13.5, whiteSpace: 'nowrap' }}>
                        {item.priceCents === 0 ? 'FREE' : `$${(item.priceCents / 100).toFixed(2)}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SECTION 2: CATALOG                                                  */}
      {/* =================================================================== */}
      {section === 'catalog' && (
        <div className="stack" style={{ gap: 14 }}>
          <div className="card stack" style={{ gap: 10, padding: '12px 14px' }}>
            <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
              <div className="row" style={{ gap: 8, flex: '1 1 300px', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 300 }}>
                  <Search
                    size={14}
                    color="var(--text-muted)"
                    style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
                  />
                  <input
                    className="input"
                    style={{ paddingLeft: 32, paddingTop: 7, paddingBottom: 7 }}
                    placeholder="Search catalog by item name..."
                    aria-label="Search store catalog by item name"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                  />
                </div>

                <select
                  className="select"
                  aria-label="Filter catalog by category"
                  style={{ width: 'auto', minWidth: 130, padding: '7px 10px', fontSize: 12.5 }}
                  value={catalogCategory}
                  onChange={(e) => setCatalogCategory(e.target.value)}
                >
                  <option value="all">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>

                <select
                  className="select"
                  aria-label="Filter catalog by rarity"
                  style={{ width: 'auto', minWidth: 125, padding: '7px 10px', fontSize: 12.5 }}
                  value={catalogRarity}
                  onChange={(e) => setCatalogRarity(e.target.value)}
                >
                  <option value="all">All Rarities</option>
                  {rarities.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>

                <select
                  className="select"
                  aria-label="Filter catalog by visibility"
                  style={{ width: 'auto', minWidth: 125, padding: '7px 10px', fontSize: 12.5 }}
                  value={catalogVisibility}
                  onChange={(e) => setCatalogVisibility(e.target.value as VisibilityFilter)}
                >
                  <option value="all">All Statuses</option>
                  <option value="published">Published</option>
                  <option value="draft">Drafts</option>
                  <option value="featured">Featured</option>
                </select>

                <select
                  className="select"
                  aria-label="Sort catalog"
                  style={{ width: 'auto', minWidth: 145, padding: '7px 10px', fontSize: 12.5 }}
                  value={catalogSort}
                  onChange={(e) => setCatalogSort(e.target.value as CatalogSort)}
                >
                  <option value="newest">Sort: Newest</option>
                  <option value="name">Sort: Name A–Z</option>
                  <option value="price-asc">Sort: Price Low–High</option>
                  <option value="price-desc">Sort: Price High–Low</option>
                </select>
              </div>

              <div className="row" style={{ gap: 8 }}>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {filteredCatalog.length} of {items.length}{' '}
                  {items.length === 1 ? 'item' : 'items'}
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    resetBuilder();
                    setSection('builder');
                  }}
                >
                  <Plus size={13} /> New Cosmetic
                </button>
              </div>
            </div>
          </div>

          {items.length === 0 ? (
            <div className="card stack" style={{ alignItems: 'center', padding: '44px 20px', gap: 10 }}>
              <Sparkles size={26} color="var(--accent-hover)" />
              <div style={{ fontWeight: 700, fontSize: 15.5 }}>No cosmetics in your catalog yet</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Switch to the Builder tab to create your first cosmetic listing.
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  resetBuilder();
                  setSection('builder');
                }}
              >
                <Plus size={14} /> Open Builder
              </button>
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className="card stack" style={{ alignItems: 'center', padding: '38px 20px', gap: 10 }}>
              <Search size={22} color="var(--text-muted)" />
              <div style={{ fontWeight: 700, fontSize: 15 }}>No catalog items match your filters</div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setCatalogSearch('');
                  setCatalogCategory('all');
                  setCatalogRarity('all');
                  setCatalogVisibility('all');
                }}
              >
                Clear All Filters
              </button>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))',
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
                      opacity: item.published ? 1 : 0.78,
                    }}
                  >
                    <div style={{ height: 3, background: rarityDef.color }} />

                    <div
                      style={{
                        position: 'relative',
                        height: 128,
                        background: `radial-gradient(circle at 50% 40%, ${item.previewColor}33 0%, #0a0607 100%)`,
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
                          alt={item.name}
                          style={{
                            width: isCustomPhoto ? '100%' : '74%',
                            height: isCustomPhoto ? '100%' : '74%',
                            objectFit: isCustomPhoto ? 'cover' : 'contain',
                            imageRendering: isCustomPhoto ? 'auto' : 'pixelated',
                          }}
                        />
                      ) : (
                        <Sparkles size={28} color={item.previewColor} />
                      )}

                      <div className="row" style={{ position: 'absolute', top: 8, left: 8, gap: 4 }}>
                        <span
                          className={`badge ${item.published ? 'badge-success' : 'badge-warning'}`}
                          style={{ background: 'rgba(10,6,7,0.85)' }}
                        >
                          {item.published ? 'Published' : 'Draft'}
                        </span>
                        {has3d && (
                          <span className="badge" style={{ background: 'rgba(10,6,7,0.85)' }}>
                            <Code2 size={10} /> 3D .java
                          </span>
                        )}
                      </div>

                      <div className="row" style={{ position: 'absolute', top: 8, right: 8, gap: 4 }}>
                        {item.featured && (
                          <span
                            className="badge"
                            title="Featured item"
                            style={{
                              background: 'rgba(245, 158, 11, 0.25)',
                              borderColor: '#f59e0b',
                              color: '#fde68a',
                            }}
                          >
                            <Star size={10} fill="#f59e0b" color="#f59e0b" /> Featured
                          </span>
                        )}
                        <span
                          className="badge badge-accent"
                          style={{ background: 'rgba(220,38,38,0.88)', color: '#fff' }}
                        >
                          {item.priceCents === 0 ? 'FREE' : `$${(item.priceCents / 100).toFixed(2)}`}
                        </span>
                      </div>
                    </div>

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
                            style={{ borderColor: `${rarityDef.color}88`, color: rarityDef.color }}
                          >
                            <Crown size={9} aria-hidden="true" /> {rarityDef.label}
                          </span>
                          {item.modelName && (
                            <span className="badge" title="Linked Blockbench Model">
                              <Box size={9} /> {item.modelName}
                            </span>
                          )}
                        </div>
                      </div>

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
                          onClick={() => startEditingItem(item)}
                        >
                          <Edit3 size={12} /> Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          title={item.published ? 'Move to Drafts' : 'Publish to Store'}
                          aria-label={item.published ? `Hide ${item.name}` : `Publish ${item.name}`}
                          onClick={async () => {
                            await window.ember.store.updateItem(
                              { id: item.id, published: !item.published },
                              actor
                            );
                            await loadAll();
                            onNotify(
                              item.published
                                ? `Moved "${item.name}" to Drafts.`
                                : `Published "${item.name}".`
                            );
                          }}
                        >
                          {item.published ? <EyeOff size={12} /> : <Eye size={12} />}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          title={item.featured ? 'Unfeature' : 'Feature'}
                          aria-label={item.featured ? `Unfeature ${item.name}` : `Feature ${item.name}`}
                          onClick={async () => {
                            await window.ember.store.updateItem(
                              { id: item.id, featured: !item.featured },
                              actor
                            );
                            await loadAll();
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
                          title={`Delete ${item.name}`}
                          aria-label={`Delete ${item.name}`}
                          onClick={() => setDeleteConfirmItem(item)}
                        >
                          <Trash2 size={12} />
                        </button>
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
      {/* SECTION 3: CATEGORIES & RARITIES                                    */}
      {/* =================================================================== */}
      {section === 'taxonomy' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          {/* Categories Panel */}
          <div className="card stack" style={{ gap: 12 }}>
            <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <div className="row" style={{ gap: 8 }}>
                <Tag size={16} color="var(--accent-hover)" />
                <div>
                  <h2 style={{ margin: 0, fontSize: 16 }}>Categories ({categories.length})</h2>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Manage store sections synced to all players.
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={metaBusy}
                onClick={async () => {
                  setMetaBusy(true);
                  setCatFormError(null);
                  try {
                    await window.ember.store.resetDefaults();
                    await loadAll();
                    onNotify('Restored default categories & rarities.');
                  } catch (err) {
                    setCatFormError(cleanErr(err));
                  } finally {
                    setMetaBusy(false);
                  }
                }}
              >
                <RotateCcw size={12} /> Restore Defaults
              </button>
            </div>

            {catFormError && <div className="banner banner-danger">{catFormError}</div>}

            <form onSubmit={handleAddCategory} className="row" style={{ gap: 6 }}>
              <input
                className="input"
                aria-label="New category name"
                placeholder="New category name (e.g. Pets, Swords)..."
                value={newCategoryLabel}
                onChange={(e) => {
                  setNewCategoryLabel(e.target.value);
                  setCatFormError(null);
                }}
                maxLength={32}
              />
              <button type="submit" className="btn btn-primary" disabled={metaBusy}>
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
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{c.label}</span>
                      <span className="badge">
                        {count} {count === 1 ? 'item' : 'items'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      disabled={metaBusy || categories.length <= 1}
                      aria-label={`Remove category ${c.label}`}
                      title={
                        categories.length <= 1
                          ? 'Keep at least one category'
                          : `Remove category "${c.label}"`
                      }
                      onClick={() => void handleDeleteCategory(c.id, c.label)}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Rarities Panel */}
          <div className="card stack" style={{ gap: 12 }}>
            <div className="row" style={{ gap: 8 }}>
              <Crown size={16} color="var(--accent-hover)" />
              <div>
                <h2 style={{ margin: 0, fontSize: 16 }}>Rarities ({rarities.length})</h2>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Define rarity labels and badge colors.
                </div>
              </div>
            </div>

            {rarityFormError && <div className="banner banner-danger">{rarityFormError}</div>}

            <form onSubmit={handleAddRarity} className="stack" style={{ gap: 8 }}>
              <div className="row" style={{ gap: 6 }}>
                <input
                  className="input"
                  aria-label="New rarity name"
                  placeholder="New rarity name (e.g. Founder, Mythic)..."
                  value={newRarityLabel}
                  onChange={(e) => {
                    setNewRarityLabel(e.target.value);
                    setRarityFormError(null);
                  }}
                  maxLength={32}
                />
                <input
                  type="color"
                  aria-label="Rarity color"
                  value={newRarityColor}
                  onChange={(e) => setNewRarityColor(e.target.value)}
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
                <button type="submit" className="btn btn-primary" disabled={metaBusy}>
                  <Plus size={14} /> Add
                </button>
              </div>
              <div className="row" style={{ gap: 5 }}>
                {RARITY_COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Select rarity color ${hex}`}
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
                        aria-hidden="true"
                        style={{
                          width: 11,
                          height: 11,
                          borderRadius: 99,
                          background: r.color,
                          flexShrink: 0,
                        }}
                      />
                      <span style={{ fontWeight: 700, fontSize: 13, color: r.color }}>
                        {r.label}
                      </span>
                      <span className="badge">
                        {count} {count === 1 ? 'item' : 'items'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      disabled={metaBusy || rarities.length <= 1}
                      aria-label={`Remove rarity ${r.label}`}
                      onClick={() => void handleDeleteRarity(r.id, r.label)}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SECTION 4: PLAYER GRANTS & AUDIT LOG                                */}
      {/* =================================================================== */}
      {section === 'grants' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          {/* Player Grants */}
          <div className="card stack" style={{ gap: 12 }}>
            <div className="row" style={{ gap: 8 }}>
              <Gift size={16} color="var(--accent-hover)" />
              <div>
                <h2 style={{ margin: 0, fontSize: 16 }}>Player Grants</h2>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Look up a Minecraft username or UUID to grant or revoke store cosmetics.
                </div>
              </div>
            </div>

            <form onSubmit={handleLookupPlayer} className="row" style={{ gap: 6 }}>
              <input
                className="input"
                aria-label="Minecraft username or UUID"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                placeholder="Minecraft username or UUID..."
              />
              <button type="submit" className="btn btn-primary" disabled={lookupBusy}>
                <Search size={14} /> {lookupBusy ? 'Searching...' : 'Lookup'}
              </button>
            </form>

            {lookupErr && (
              <div className="banner banner-danger" role="alert">
                {lookupErr}
              </div>
            )}
            {grantFeedback && (
              <div
                className={`banner ${grantFeedback.kind === 'error' ? 'banner-danger' : 'banner-success'}`}
                role="status"
              >
                {grantFeedback.text}
              </div>
            )}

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

                {/* Grant Target Selector + Explicit Confirmation */}
                <div className="stack" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <select
                      className="select"
                      aria-label="Select cosmetic to grant"
                      value={grantItemId}
                      onChange={(e) => {
                        setGrantItemId(e.target.value);
                        setConfirmingGrant(false);
                      }}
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
                      disabled={!targetGrantItem}
                      onClick={() => setConfirmingGrant(true)}
                    >
                      <Gift size={13} /> Grant
                    </button>
                  </div>

                  {confirmingGrant && targetGrantItem && (
                    <div
                      className="banner row-between"
                      style={{
                        borderColor: 'var(--accent)',
                        background: 'var(--accent-soft)',
                        color: 'var(--text-primary)',
                        flexWrap: 'wrap',
                        gap: 8,
                      }}
                    >
                      <span>
                        Confirm granting <strong>{targetGrantItem.name}</strong> to{' '}
                        <strong>{lookedUpPlayer.username}</strong>?
                      </span>
                      <div className="row" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setConfirmingGrant(false)}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={async () => {
                            try {
                              await window.ember.store.grantItem({
                                uuid: lookedUpPlayer.uuid,
                                username: lookedUpPlayer.username,
                                itemId: targetGrantItem.id,
                                actor,
                              });
                              setConfirmingGrant(false);
                              await loadAll();
                              const msg = `Granted "${targetGrantItem.name}" to ${lookedUpPlayer.username}.`;
                              setGrantFeedback({ kind: 'success', text: msg });
                              onNotify(msg);
                            } catch (err) {
                              setGrantFeedback({ kind: 'error', text: cleanErr(err) });
                            }
                          }}
                        >
                          <Check size={12} /> Confirm Grant
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Owned Cosmetics */}
                <div className="stack" style={{ gap: 6 }}>
                  <div className="field-label" style={{ marginBottom: 0 }}>
                    Owned Cosmetics
                  </div>
                  {!playerInventory || playerInventory.ownedItemIds.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {lookedUpPlayer.username} does not own any store cosmetics yet.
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
                            <CheckCircle2 size={13} color="#4ade80" />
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
                              await loadAll();
                              const msg = `Revoked "${it.name}" from ${lookedUpPlayer.username}.`;
                              setGrantFeedback({ kind: 'success', text: msg });
                              onNotify(msg);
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
                style={{ padding: 24, textAlign: 'center', fontSize: 12.5, color: 'var(--text-secondary)' }}
              >
                Search for a player above to inspect their owned cosmetics and grant or revoke items.
              </div>
            )}
          </div>

          {/* Audit Log (Paginated + Searchable) */}
          <div className="card stack" style={{ gap: 12 }}>
            <div className="row-between" style={{ gap: 8 }}>
              <div className="row" style={{ gap: 8 }}>
                <History size={16} color="var(--accent-hover)" />
                <h2 style={{ margin: 0, fontSize: 16 }}>Audit Log</h2>
              </div>
              <span className="badge">{filteredAudit.length} Records</span>
            </div>

            <div style={{ position: 'relative' }}>
              <Search
                size={13}
                color="var(--text-muted)"
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                className="input"
                aria-label="Filter audit log"
                style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 12 }}
                placeholder="Filter by action, item, or player..."
                value={auditSearch}
                onChange={(e) => {
                  setAuditSearch(e.target.value);
                  setAuditPage(0);
                }}
              />
            </div>

            <div className="stack" style={{ gap: 6 }}>
              {pagedAudit.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', padding: 14 }}>
                  No audit records found.
                </div>
              ) : (
                pagedAudit.map((entry) => {
                  const badge = auditBadgeMeta(entry.action);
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
                        Actor: {entry.actor}
                        {entry.targetUsername ? ` • Player: ${entry.targetUsername}` : ''}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {totalAuditPages > 1 && (
              <div className="row-between" style={{ paddingTop: 6, borderTop: '1px solid var(--border-color)' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={clampedAuditPage <= 0}
                  onClick={() => setAuditPage((p) => Math.max(0, p - 1))}
                >
                  <ChevronLeft size={13} /> Prev
                </button>
                <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  Page {clampedAuditPage + 1} of {totalAuditPages}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={clampedAuditPage >= totalAuditPages - 1}
                  onClick={() => setAuditPage((p) => Math.min(totalAuditPages - 1, p + 1))}
                >
                  Next <ChevronRight size={13} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: SELECT MODEL FROM BLOCKBENCH MODELS LIBRARY                  */}
      {/* =================================================================== */}
      {showModelPicker && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Choose a Blockbench model"
          className="modal-backdrop"
          onClick={() => setShowModelPicker(false)}
        >
          <div className="modal-panel stack" style={{ gap: 12 }} onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <div className="row" style={{ gap: 8 }}>
                <Box size={18} color="var(--accent-hover)" />
                <h2 style={{ margin: 0, fontSize: 16.5 }}>Choose a Blockbench Model</h2>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Close model picker"
                onClick={() => setShowModelPicker(false)}
              >
                <X size={13} />
              </button>
            </div>

            <div className="row" style={{ gap: 8 }}>
              <div style={{ position: 'relative', flex: 1 }}>
                <Search
                  size={14}
                  color="var(--text-muted)"
                  style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 32 }}
                  placeholder="Search models..."
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  autoFocus
                />
              </div>
              {onNavigate && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setShowModelPicker(false);
                    onNavigate('models');
                  }}
                >
                  Manage Library <ArrowRight size={12} />
                </button>
              )}
            </div>

            {filteredPickerModels.length === 0 ? (
              <div className="card-elevated stack" style={{ alignItems: 'center', padding: 28, gap: 8 }}>
                <Box size={24} color="var(--text-muted)" />
                <div style={{ fontWeight: 600 }}>
                  {libraryModels.length === 0
                    ? 'No Blockbench models imported yet'
                    : 'No models match your search'}
                </div>
                {onNavigate && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      setShowModelPicker(false);
                      onNavigate('models');
                    }}
                  >
                    Open Blockbench Models
                  </button>
                )}
              </div>
            ) : (
              <div className="stack" style={{ gap: 8, maxHeight: 390, overflowY: 'auto' }}>
                {filteredPickerModels.map((model) => {
                  const incompatible = model.compatibility === 'incompatible';
                  const thumb = model.thumbnailDataUrl || model.textureDataUrl;
                  return (
                    <div
                      key={model.id}
                      className="card-elevated row-between"
                      style={{
                        padding: '10px 12px',
                        gap: 10,
                        opacity: incompatible ? 0.72 : 1,
                        borderColor:
                          selectedModelId === model.id ? 'var(--accent)' : 'var(--border-color)',
                      }}
                    >
                      <div className="row" style={{ gap: 10, minWidth: 0, flex: 1 }}>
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
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={model.name}
                              style={{
                                width: '100%',
                                height: '100%',
                                objectFit: model.thumbnailDataUrl ? 'cover' : 'contain',
                                imageRendering: model.thumbnailDataUrl ? 'auto' : 'pixelated',
                              }}
                            />
                          ) : (
                            <Box size={18} color="var(--text-muted)" />
                          )}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 13.5 }}>{model.name}</strong>
                            <span className="badge">{getCategoryLabel(model.cosmeticType)}</span>
                            {model.compatibility === 'compatible' ? (
                              <span className="badge badge-success">
                                <CheckCircle2 size={10} /> Compatible
                              </span>
                            ) : model.compatibility === 'warning' ? (
                              <span className="badge badge-warning">
                                <AlertTriangle size={10} /> Warning
                              </span>
                            ) : (
                              <span className="badge badge-danger">
                                <XCircle size={10} /> Incompatible
                              </span>
                            )}
                          </div>
                          {incompatible && model.issues[0] ? (
                            <div style={{ fontSize: 11.5, color: '#fca5a5', marginTop: 3 }}>
                              {model.issues[0].message}
                            </div>
                          ) : (
                            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                              {model.formatVersion} • {model.boneCount} bones, {model.cubeCount} cubes
                            </div>
                          )}
                        </div>
                      </div>

                      {incompatible ? (
                        onNavigate && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setShowModelPicker(false);
                              onNavigate('models');
                            }}
                          >
                            Fix in Library
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => applyLibraryModelToBuilder(model)}
                        >
                          Select
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: CONFIRM STORE ITEM DELETION                                  */}
      {/* =================================================================== */}
      {deleteConfirmItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm item deletion"
          className="modal-backdrop"
          onClick={() => setDeleteConfirmItem(null)}
        >
          <div
            className="modal-panel stack"
            style={{ maxWidth: 440, gap: 12 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row" style={{ gap: 8 }}>
              <AlertTriangle size={18} color="#f87171" />
              <h2 style={{ margin: 0, fontSize: 16 }}>Delete Store Listing?</h2>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              Permanently remove <strong>{deleteConfirmItem.name}</strong> from the Ember Client
              Store? Any linked model in <strong>Blockbench Models</strong> will stay safely in your
              library.
            </p>
            <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn"
                onClick={() => setDeleteConfirmItem(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  const target = deleteConfirmItem;
                  setDeleteConfirmItem(null);
                  await window.ember.store.deleteItem(target.id, actor);
                  if (editingId === target.id) resetBuilder();
                  await loadAll();
                  onNotify(`Deleted "${target.name}" from the store.`);
                }}
              >
                <Trash2 size={13} /> Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
