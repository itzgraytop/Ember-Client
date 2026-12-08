import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Box,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  Crown,
  ExternalLink,
  Eye,
  Feather,
  Flame,
  Info,
  RefreshCw,
  Search,
  Shield,
  ShoppingBag,
  Sparkles,
  Tag,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  CosmeticCategory,
  CosmeticsStoreState,
  MinecraftAccount,
  NavSection,
  StoreCosmeticItem,
} from '../../shared/types';
import { DEFAULT_COSMETIC_CATEGORIES, DEFAULT_COSMETIC_RARITIES } from '../../shared/defaults';
import { parseJavaModelGeometry } from '../../shared/javaModelParser';
import { CapePreview3D } from '../components/CapePreview3D';

interface StorePageProps {
  activeAccount: MinecraftAccount | null;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string) => void;
  isStudioPreview?: boolean;
}

type StoreSort = 'newest' | 'price-asc' | 'price-desc' | 'name';

const BUILTIN_3D_CATEGORIES = new Set<string>(['cape', 'wings', 'hat', 'cloak', 'aura']);

function formatPrice(cents: number): string {
  return cents <= 0 ? 'FREE' : `$${(cents / 100).toFixed(2)}`;
}

function categoryIcon(catId: string): React.ReactNode {
  switch (catId) {
    case 'cape':
      return <Shield size={14} aria-hidden="true" />;
    case 'wings':
      return <Feather size={14} aria-hidden="true" />;
    case 'aura':
      return <Sparkles size={14} aria-hidden="true" />;
    case 'hat':
      return <Crown size={14} aria-hidden="true" />;
    case 'cloak':
      return <Shield size={14} aria-hidden="true" />;
    case 'badge':
      return <Award size={14} aria-hidden="true" />;
    default:
      return <Tag size={14} aria-hidden="true" />;
  }
}

function hasReal3dPreview(item: StoreCosmeticItem): boolean {
  if (item.javaModels && item.javaModels.length > 0) return true;
  if (item.category === 'cape') return true;
  return BUILTIN_3D_CATEGORIES.has(item.category);
}

const CosmeticThumb: React.FC<{
  item: StoreCosmeticItem;
  size?: number;
  radius?: number;
}> = ({ item, size = 64, radius = 10 }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const src = item.catalogPhotoDataUrl || item.textureDataUrl;
  const isCustomPhoto = Boolean(item.catalogPhotoDataUrl);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: `radial-gradient(circle at 50% 42%, ${item.previewColor}38 0%, #0b0607 100%)`,
        border: `1px solid ${item.previewColor}66`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        flexShrink: 0,
      }}
    >
      {src && !imgFailed ? (
        <img
          src={src}
          alt={item.name}
          onError={() => setImgFailed(true)}
          style={{
            width: isCustomPhoto ? '100%' : '80%',
            height: isCustomPhoto ? '100%' : '80%',
            objectFit: isCustomPhoto ? 'cover' : 'contain',
            imageRendering: isCustomPhoto ? 'auto' : 'pixelated',
          }}
        />
      ) : (
        <Sparkles size={Math.max(18, Math.round(size * 0.36))} color={item.previewColor} aria-hidden="true" />
      )}
    </div>
  );
};

export const StorePage: React.FC<StorePageProps> = ({
  activeAccount,
  onNavigate,
  onNotify,
  isStudioPreview = false,
}) => {
  const [state, setState] = useState<CosmeticsStoreState | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Filters & Navigation
  const [category, setCategory] = useState<CosmeticCategory | 'all'>('all');
  const [selectedRarities, setSelectedRarities] = useState<string[]>([]);
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<StoreSort>('newest');
  const [recentViewActive, setRecentViewActive] = useState(false);
  const [featuredIndex, setFeaturedIndex] = useState(0);

  // Selected item & contextual preview drawer
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [featuredImgFailed, setFeaturedImgFailed] = useState(false);
  const drawerRef = useRef<HTMLElement | null>(null);

  const loadState = async (showSpinner = false) => {
    if (showSpinner) setSyncing(true);
    setSyncError(null);
    try {
      const s = await window.ember.store.getState();
      setState(s);
      setSelectedItemId((cur) => {
        if (cur && s.items.some((i) => i.id === cur && i.published)) return cur;
        const firstFeatured = s.items.find((i) => i.published && i.featured);
        const firstPublished = s.items.find((i) => i.published);
        return (firstFeatured ?? firstPublished)?.id ?? null;
      });
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  };

  useEffect(() => {
    void loadState();
    const unsub = window.ember.store.onUpdated(() => {
      void loadState();
    });
    return unsub;
  }, []);

  const categories = state?.categories ?? DEFAULT_COSMETIC_CATEGORIES;
  const rarities = state?.rarities ?? DEFAULT_COSMETIC_RARITIES;

  const getCategoryLabel = (catId: string): string =>
    categories.find((c) => c.id === catId)?.label ?? catId;

  const getRarityInfo = (rarityId: string) =>
    rarities.find((r) => r.id === rarityId) ?? { id: rarityId, label: rarityId, color: '#a1a1aa' };

  const playerUuid = activeAccount?.id ?? 'local-preview-player';
  const playerName = activeAccount?.username ?? 'Local Player';
  const inventory = state?.inventories.find((i) => i.uuid === playerUuid) ?? null;

  const allPublishedItems = useMemo(
    () => (state?.items ?? []).filter((item) => item.published),
    [state?.items]
  );

  const ownedSet = useMemo(() => {
    const raw = new Set(inventory?.ownedItemIds ?? []);
    return raw;
  }, [inventory?.ownedItemIds]);

  const ownedLockerCount = useMemo(
    () => (state?.items ?? []).filter((i) => ownedSet.has(i.id)).length,
    [state?.items, ownedSet]
  );

  const ownedPublishedCount = useMemo(
    () => allPublishedItems.filter((i) => ownedSet.has(i.id)).length,
    [allPublishedItems, ownedSet]
  );

  const featuredItems = useMemo(
    () =>
      allPublishedItems
        .filter((item) => item.featured)
        .sort(
          (a, b) =>
            Date.parse(b.updatedAt || b.createdAt || '0') -
            Date.parse(a.updatedAt || a.createdAt || '0')
        ),
    [allPublishedItems]
  );

  const activeFeatured: StoreCosmeticItem | null =
    featuredItems.length > 0 ? featuredItems[featuredIndex % featuredItems.length] : null;

  useEffect(() => {
    setFeaturedImgFailed(false);
  }, [activeFeatured?.id]);

  // Filtered & sorted catalog
  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = allPublishedItems.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (selectedRarities.length > 0 && !selectedRarities.includes(item.rarity)) return false;
      if (ownedOnly && !ownedSet.has(item.id)) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.description.toLowerCase().includes(q) &&
        !getCategoryLabel(item.category).toLowerCase().includes(q) &&
        !getRarityInfo(item.rarity).label.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'price-asc') return a.priceCents - b.priceCents;
      if (sortBy === 'price-desc') return b.priceCents - a.priceCents;
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      return (
        Date.parse(b.updatedAt || b.createdAt || '0') -
        Date.parse(a.updatedAt || a.createdAt || '0')
      );
    });
  }, [allPublishedItems, category, selectedRarities, ownedOnly, ownedSet, query, sortBy, categories, rarities]);

  const selectedItem = useMemo(
    () => allPublishedItems.find((i) => i.id === selectedItemId) ?? null,
    [allPublishedItems, selectedItemId]
  );

  // Real parsed geometry metadata for the selected item (never fabricated)
  const selectedJavaMeta = useMemo(() => {
    const jm = selectedItem?.javaModels?.[0];
    if (!jm?.content) return null;
    return parseJavaModelGeometry(jm.content);
  }, [selectedItem]);

  const toggleRarity = (rarityId: string) => {
    setSelectedRarities((prev) =>
      prev.includes(rarityId) ? prev.filter((r) => r !== rarityId) : [...prev, rarityId]
    );
  };

  const resetFilters = () => {
    setCategory('all');
    setSelectedRarities([]);
    setOwnedOnly(false);
    setQuery('');
    setRecentViewActive(false);
  };

  const openItemPreview = (item: StoreCosmeticItem, scrollToDrawer = false) => {
    setSelectedItemId(item.id);
    setDrawerOpen(true);
    if (scrollToDrawer) {
      requestAnimationFrame(() => {
        drawerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      const s = await window.ember.store.syncNow();
      setState(s);
      onNotify(
        s.mode === 'remote' && !s.connected
          ? s.statusMessage
          : 'Synced latest Ember Cosmetics Store items.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSyncError(msg);
      onNotify(`Sync failed: ${msg}`);
    } finally {
      setSyncing(false);
    }
  };

  const handleBuyOrClaim = async (item: StoreCosmeticItem) => {
    if (!activeAccount && state?.mode === 'remote') {
      onNotify('Sign in with your Microsoft account first to buy or claim cosmetics.');
      onNavigate('accounts');
      return;
    }

    setBusyId(item.id);
    try {
      const res = await window.ember.store.purchaseOrClaim({
        uuid: playerUuid,
        username: playerName,
        itemId: item.id,
        allowLocalDevUnlock: state?.mode === 'local-dev',
      });

      if (res.status === 'checkout-required' && res.checkoutUrl) {
        await window.ember.system.openExternal(res.checkoutUrl);
        onNotify(res.message);
      } else {
        await loadState();
        onNotify(res.message);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  // Real live-sync badge state (never falsely reports Connected)
  const syncBadge = useMemo(() => {
    if (syncing) {
      return {
        label: 'Syncing...',
        color: '#fde68a',
        bg: 'rgba(245, 158, 11, 0.14)',
        border: 'rgba(245, 158, 11, 0.45)',
        dot: '#f59e0b',
        title: 'Syncing store catalog',
      };
    }
    if (syncError || (state?.mode === 'remote' && !state.connected)) {
      return {
        label: 'Sync Error',
        color: '#fca5a5',
        bg: 'rgba(239, 68, 68, 0.14)',
        border: 'rgba(239, 68, 68, 0.5)',
        dot: '#ef4444',
        title: syncError || state?.statusMessage || 'Remote store unreachable',
      };
    }
    if (state?.mode === 'remote' && state.liveSyncState === 'reconnecting') {
      return {
        label: 'Reconnecting',
        color: '#fde68a',
        bg: 'rgba(245, 158, 11, 0.14)',
        border: 'rgba(245, 158, 11, 0.45)',
        dot: '#f59e0b',
        title: `Reconnecting to ${state.backendUrl}`,
      };
    }
    if (state?.mode === 'remote' && state.connected) {
      return {
        label: 'Live Sync',
        color: '#4ade80',
        bg: 'rgba(34, 197, 94, 0.13)',
        border: 'rgba(34, 197, 94, 0.45)',
        dot: '#22c55e',
        title: `Connected to ${state.backendUrl}`,
      };
    }
    return {
      label: 'Local Mode',
      color: '#fde68a',
      bg: 'rgba(245, 158, 11, 0.12)',
      border: 'rgba(245, 158, 11, 0.4)',
      dot: '#f59e0b',
      title: state?.statusMessage || 'Running in local store mode',
    };
  }, [state, syncing, syncError]);

  const acquisitionLabel = (item: StoreCosmeticItem): string => {
    if (busyId === item.id) return 'Processing...';
    if (item.priceCents <= 0) return 'Claim Free';
    if (item.checkoutUrl) return `Buy ${formatPrice(item.priceCents)}`;
    if (state?.mode === 'local-dev') return 'Unlock (Dev)';
    return `Buy ${formatPrice(item.priceCents)}`;
  };

  const hasActiveFilters =
    category !== 'all' || selectedRarities.length > 0 || ownedOnly || Boolean(query.trim());

  const showDrawer = drawerOpen && Boolean(selectedItem);

  return (
    <div className="stack store-page-shell" style={{ gap: 14 }}>
      {/* 1. COMPACT STORE HEADER BAR */}
      <header
        className="card row-between"
        style={{
          padding: '10px 14px',
          gap: 12,
          flexWrap: 'wrap',
          background: 'linear-gradient(90deg, rgba(220,38,38,0.12) 0%, var(--bg-surface) 42%)',
        }}
      >
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 8 }}>
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Flame size={16} color="var(--accent-hover)" aria-hidden="true" />
            </div>
            <div>
              <h1
                style={{
                  margin: 0,
                  fontSize: 15,
                  fontWeight: 800,
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  lineHeight: 1.2,
                }}
              >
                {isStudioPreview ? 'Client Store Preview' : 'Ember Cosmetics'}
              </h1>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                Official Ember Client cosmetics store
              </div>
            </div>
          </div>

          <div
            className="store-header-divider"
            style={{
              width: 1,
              height: 22,
              background: 'var(--border-color)',
            }}
            aria-hidden="true"
          />

          <nav className="row" style={{ gap: 6 }} aria-label="Cosmetics Store Navigation">
            <button
              type="button"
              className={`btn btn-sm ${!recentViewActive ? 'btn-primary' : ''}`}
              onClick={() => {
                setRecentViewActive(false);
                resetFilters();
              }}
            >
              <ShoppingBag size={13} /> Store
            </button>
            {!isStudioPreview && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onNavigate('locker')}
              >
                <Sparkles size={13} /> My Locker
              </button>
            )}
            <button
              type="button"
              className={`btn btn-sm ${recentViewActive ? 'btn-primary' : ''}`}
              onClick={() => {
                setRecentViewActive(true);
                setSortBy('newest');
                setCategory('all');
                setOwnedOnly(false);
              }}
            >
              <Clock size={13} /> Recently Added
            </button>
          </nav>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span
            title={syncBadge.title}
            role="status"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 99,
              fontSize: 11.5,
              fontWeight: 700,
              letterSpacing: '0.03em',
              background: syncBadge.bg,
              border: `1px solid ${syncBadge.border}`,
              color: syncBadge.color,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 7,
                height: 7,
                borderRadius: 99,
                background: syncBadge.dot,
              }}
            />
            {syncBadge.label}
          </span>

          <button
            type="button"
            className="btn btn-sm"
            disabled={syncing}
            onClick={() => void handleSyncNow()}
            aria-label="Sync latest cosmetics now"
          >
            <RefreshCw size={12} /> {syncing ? 'Syncing' : 'Sync Now'}
          </button>

          {!isStudioPreview && (
            <button
              type="button"
              className="btn btn-sm"
              style={{
                borderColor: 'var(--accent)',
                background: 'var(--accent-soft)',
                color: '#fecaca',
              }}
              onClick={() => onNavigate('locker')}
              aria-label={`Open My Locker (${ownedLockerCount} owned)`}
            >
              <ShoppingBag size={12} /> {ownedLockerCount} Owned
            </button>
          )}
        </div>
      </header>

      {/* Compact Visual-Only & Opt-In Notice + Real Sync / Mode Warnings */}
      <div
        className="banner"
        style={{ padding: '8px 12px', fontSize: 12, alignItems: 'center' }}
      >
        <Info size={14} style={{ flexShrink: 0, color: 'var(--accent-hover)' }} aria-hidden="true" />
        <span>
          Cosmetics and custom capes are purely visual, visible only to opted-in players running
          Ember Client, and never replace official Minecraft or Microsoft capes.
        </span>
      </div>

      {state && state.mode === 'remote' && !state.connected && (
        <div className="banner banner-danger" role="alert">
          <WifiOff size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Store Sync Offline:</strong> {state.statusMessage}
          </div>
        </div>
      )}

      {syncError && (
        <div className="banner banner-danger" role="alert">
          <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Could not refresh store:</strong> {syncError}
          </div>
        </div>
      )}

      {state && state.mode === 'local-dev' && (
        <div className="banner banner-warning" style={{ padding: '8px 12px', fontSize: 12 }}>
          <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Local Store Mode:</strong> Showing locally published cosmetics. Paid items
            without an external checkout link use Local Dev Preview unlock (no real charge).
          </div>
        </div>
      )}

      {/* 2. FEATURED COSMETIC BANNER (Only shown when real featured items exist) */}
      {activeFeatured && (
        <section
          className="store-featured-banner"
          aria-label={`Featured cosmetic: ${activeFeatured.name}`}
        >
          <div className="stack" style={{ gap: 10, position: 'relative', zIndex: 1 }}>
            <div
              className="row"
              style={{
                gap: 8,
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: '0.11em',
                textTransform: 'uppercase',
                color: '#fca5a5',
              }}
            >
              <span
                aria-hidden="true"
                style={{ width: 3, height: 13, borderRadius: 2, background: 'var(--accent)' }}
              />
              Featured Cosmetic
              {featuredItems.length > 1 && (
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                  ({(featuredIndex % featuredItems.length) + 1}/{featuredItems.length})
                </span>
              )}
            </div>

            <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <h2
                style={{
                  margin: 0,
                  fontSize: 28,
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                  lineHeight: 1.15,
                }}
              >
                {activeFeatured.name}
              </h2>
              {(() => {
                const r = getRarityInfo(activeFeatured.rarity);
                return (
                  <span
                    className="badge"
                    style={{
                      padding: '3px 10px',
                      fontSize: 11.5,
                      borderColor: `${r.color}99`,
                      color: r.color,
                      background: `${r.color}1c`,
                    }}
                  >
                    {r.label}
                  </span>
                );
              })()}
              {ownedSet.has(activeFeatured.id) && (
                <span className="badge badge-success" style={{ padding: '3px 10px', fontSize: 11.5 }}>
                  <CheckCircle2 size={12} /> Owned
                </span>
              )}
            </div>

            <p
              style={{
                margin: 0,
                fontSize: 13.5,
                color: 'var(--text-secondary)',
                maxWidth: 520,
              }}
            >
              {activeFeatured.description}
            </p>

            <div className="row" style={{ gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
              <span
                style={{
                  padding: '7px 14px',
                  borderRadius: 9,
                  background: 'rgba(10, 6, 7, 0.72)',
                  border: '1px solid var(--border-strong)',
                  fontWeight: 800,
                  fontSize: 14,
                  color: activeFeatured.priceCents === 0 ? '#4ade80' : '#fff',
                }}
              >
                {formatPrice(activeFeatured.priceCents)}
              </span>

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => openItemPreview(activeFeatured, true)}
              >
                <Eye size={14} /> Preview Cosmetic
              </button>

              <button
                type="button"
                className="btn"
                onClick={() => openItemPreview(activeFeatured, true)}
              >
                <ExternalLink size={14} /> View Details
              </button>

              {featuredItems.length > 1 && (
                <div className="row" style={{ gap: 4, marginLeft: 4 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label="Previous featured cosmetic"
                    onClick={() =>
                      setFeaturedIndex(
                        (i) => (i - 1 + featuredItems.length) % featuredItems.length
                      )
                    }
                  >
                    <ChevronLeft size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label="Next featured cosmetic"
                    onClick={() => setFeaturedIndex((i) => (i + 1) % featuredItems.length)}
                  >
                    <ChevronRight size={13} />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Featured Artwork Stage */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 150,
              position: 'relative',
            }}
          >
            <div
              style={{
                width: 170,
                height: 170,
                borderRadius: 16,
                background: `radial-gradient(circle at 50% 45%, ${activeFeatured.previewColor}44 0%, rgba(9,6,7,0.75) 75%)`,
                border: `1px solid ${activeFeatured.previewColor}77`,
                boxShadow: `0 14px 36px ${activeFeatured.previewColor}33`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              {(activeFeatured.catalogPhotoDataUrl || activeFeatured.textureDataUrl) &&
              !featuredImgFailed ? (
                <img
                  src={activeFeatured.catalogPhotoDataUrl || activeFeatured.textureDataUrl || ''}
                  alt={activeFeatured.name}
                  onError={() => setFeaturedImgFailed(true)}
                  style={{
                    width: activeFeatured.catalogPhotoDataUrl ? '100%' : '82%',
                    height: activeFeatured.catalogPhotoDataUrl ? '100%' : '82%',
                    objectFit: activeFeatured.catalogPhotoDataUrl ? 'cover' : 'contain',
                    imageRendering: activeFeatured.catalogPhotoDataUrl ? 'auto' : 'pixelated',
                  }}
                />
              ) : (
                <Sparkles size={48} color={activeFeatured.previewColor} aria-hidden="true" />
              )}
            </div>
          </div>
        </section>
      )}

      {/* 3. MAIN 3-COLUMN WORKSPACE: BROWSE RAIL | CATALOG GRID | 3D PREVIEW DRAWER */}
      <div className={`store-workspace ${showDrawer ? 'has-drawer' : ''}`}>
        {/* LEFT BROWSE & RARITY FILTER RAIL */}
        <aside className="card stack" style={{ gap: 14, padding: 14 }} aria-label="Browse filters">
          <div className="stack" style={{ gap: 4 }}>
            <div
              style={{
                fontSize: 13.5,
                fontWeight: 700,
                paddingLeft: 4,
                marginBottom: 4,
              }}
            >
              Browse
            </div>

            <button
              type="button"
              className={`store-browse-item ${category === 'all' ? 'active' : ''}`}
              onClick={() => setCategory('all')}
              aria-current={category === 'all' ? 'true' : undefined}
            >
              <span className="row" style={{ gap: 8, minWidth: 0 }}>
                <Box size={14} aria-hidden="true" />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  All Cosmetics
                </span>
              </span>
              <span style={{ fontSize: 11.5, opacity: 0.8 }}>{allPublishedItems.length}</span>
            </button>

            {categories.map((cat) => {
              const count = allPublishedItems.filter((i) => i.category === cat.id).length;
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`store-browse-item ${active ? 'active' : ''}`}
                  onClick={() => setCategory(cat.id)}
                  aria-current={active ? 'true' : undefined}
                >
                  <span className="row" style={{ gap: 8, minWidth: 0 }}>
                    {categoryIcon(cat.id)}
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {cat.label}
                    </span>
                  </span>
                  <span style={{ fontSize: 11.5, opacity: 0.75 }}>{count}</span>
                </button>
              );
            })}
          </div>

          <div style={{ height: 1, background: 'var(--border-color)' }} />

          {/* Rarity Filter */}
          <div className="stack" style={{ gap: 6 }}>
            <div className="row-between" style={{ paddingLeft: 4 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>Rarity</span>
              {selectedRarities.length > 0 && (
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
                  onClick={() => setSelectedRarities([])}
                >
                  Clear
                </button>
              )}
            </div>

            {rarities.map((r) => {
              const checked = selectedRarities.includes(r.id);
              const count = allPublishedItems.filter((i) => i.rarity === r.id).length;
              return (
                <label
                  key={r.id}
                  className="row-between"
                  style={{
                    padding: '4px 4px',
                    cursor: 'pointer',
                    fontSize: 12.5,
                    color: checked ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <span className="row" style={{ gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRarity(r.id)}
                      style={{ accentColor: r.color, cursor: 'pointer' }}
                    />
                    <span
                      aria-hidden="true"
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 99,
                        background: r.color,
                        flexShrink: 0,
                      }}
                    />
                    <span>{r.label}</span>
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{count}</span>
                </label>
              );
            })}
          </div>

          <div style={{ height: 1, background: 'var(--border-color)' }} />

          {/* Owned Only Filter Toggle */}
          <div className="row-between" style={{ padding: '2px 4px' }}>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>Owned only</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {ownedPublishedCount} in store
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={ownedOnly}
              aria-label="Show owned cosmetics only"
              className="studio-toggle"
              onClick={() => setOwnedOnly((v) => !v)}
            >
              <span className="studio-toggle-knob" />
            </button>
          </div>
        </aside>

        {/* CENTER MAIN PRODUCT CATALOG */}
        <section className="stack" style={{ gap: 12, minWidth: 0 }} aria-label="Cosmetics catalog">
          {/* Catalog Toolbar */}
          <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>
                {category === 'all' ? 'All Cosmetics' : getCategoryLabel(category)}
              </h2>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                {visibleItems.length === allPublishedItems.length
                  ? `${allPublishedItems.length} ${allPublishedItems.length === 1 ? 'cosmetic' : 'cosmetics'} available`
                  : `Showing ${visibleItems.length} of ${allPublishedItems.length} cosmetics`}
              </div>
            </div>

            <div className="row" style={{ gap: 8, flexWrap: 'wrap', flex: '1 1 280px', justifyContent: 'flex-end' }}>
              <div style={{ position: 'relative', flex: '1 1 180px', maxWidth: 260 }}>
                <Search
                  size={14}
                  color="var(--text-muted)"
                  style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
                />
                <input
                  className="input"
                  aria-label="Search cosmetics"
                  style={{ paddingLeft: 32, paddingTop: 7, paddingBottom: 7, fontSize: 12.5 }}
                  placeholder="Search cosmetics..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>

              <select
                className="select"
                aria-label="Sort cosmetics"
                style={{ width: 'auto', minWidth: 148, padding: '7px 10px', fontSize: 12.5 }}
                value={sortBy}
                onChange={(e) => {
                  const next = e.target.value as StoreSort;
                  setSortBy(next);
                  if (next !== 'newest') setRecentViewActive(false);
                }}
              >
                <option value="newest">Sort: Newest</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="name">Name: A–Z</option>
              </select>

              {!showDrawer && selectedItem && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setDrawerOpen(true)}
                >
                  <Eye size={13} /> Show Preview
                </button>
              )}
            </div>
          </div>

          {/* Catalog Content States */}
          {loading ? (
            <div
              className="card"
              style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}
            >
              Loading Ember Cosmetics Store...
            </div>
          ) : allPublishedItems.length === 0 ? (
            <div
              className="card stack"
              style={{ alignItems: 'center', padding: '44px 20px', gap: 10, textAlign: 'center' }}
            >
              <Sparkles size={28} color="var(--accent-hover)" />
              <div style={{ fontWeight: 700, fontSize: 15.5 }}>No cosmetics published yet</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', maxWidth: 380 }}>
                When cosmetics are published in Owner Studio, they appear here automatically via live
                sync.
              </div>
              <button type="button" className="btn btn-sm" onClick={() => void handleSyncNow()}>
                <RefreshCw size={13} /> Check Again
              </button>
            </div>
          ) : visibleItems.length === 0 ? (
            <div
              className="card stack"
              style={{ alignItems: 'center', padding: '38px 20px', gap: 10, textAlign: 'center' }}
            >
              <Search size={24} color="var(--text-muted)" />
              <div style={{ fontWeight: 700, fontSize: 15 }}>No cosmetics match your filters</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Try clearing your search, rarity filters, or switching back to All Cosmetics.
              </div>
              {hasActiveFilters && (
                <button type="button" className="btn btn-sm btn-primary" onClick={resetFilters}>
                  Reset All Filters
                </button>
              )}
            </div>
          ) : (
            <div className="store-product-grid">
              {visibleItems.map((item) => {
                const owned = ownedSet.has(item.id);
                const rarityInfo = getRarityInfo(item.rarity);
                const isSelected = showDrawer && selectedItem?.id === item.id;

                return (
                  <article
                    key={item.id}
                    aria-label={`${item.name}, ${getCategoryLabel(item.category)}, ${rarityInfo.label}, ${formatPrice(item.priceCents)}${owned ? ', Owned' : ''}`}
                    className={`store-product-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => openItemPreview(item)}
                  >
                    {/* Card Top: Thumbnail + Title / Category / Rarity / Description */}
                    <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
                      <CosmeticThumb item={item} size={66} radius={10} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openItemPreview(item);
                          }}
                          style={{
                            display: 'block',
                            width: '100%',
                            padding: 0,
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--text-primary)',
                            textAlign: 'left',
                            cursor: 'pointer',
                            fontWeight: 700,
                            fontSize: 14.5,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {item.name}
                        </button>

                        <div className="row" style={{ gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                            {getCategoryLabel(item.category)}
                          </span>
                          <span
                            className="badge"
                            style={{
                              fontSize: 10.5,
                              padding: '1px 7px',
                              borderColor: `${rarityInfo.color}88`,
                              color: rarityInfo.color,
                              background: `${rarityInfo.color}18`,
                            }}
                          >
                            {rarityInfo.label}
                          </span>
                        </div>

                        <p
                          style={{
                            margin: '6px 0 0',
                            fontSize: 12,
                            color: 'var(--text-secondary)',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                            minHeight: 34,
                          }}
                        >
                          {item.description}
                        </p>
                      </div>
                    </div>

                    {/* Card Footer: Price + Non-Contradictory Owned / Action Controls */}
                    <div
                      className="row-between"
                      style={{
                        marginTop: 'auto',
                        paddingTop: 9,
                        borderTop: '1px solid var(--border-color)',
                        gap: 8,
                      }}
                    >
                      <span
                        style={{
                          padding: '5px 10px',
                          borderRadius: 7,
                          background: 'var(--bg-elevated)',
                          border: '1px solid var(--border-color)',
                          fontWeight: 700,
                          fontSize: 12.5,
                          color: item.priceCents === 0 ? '#4ade80' : 'var(--text-primary)',
                        }}
                      >
                        {formatPrice(item.priceCents)}
                      </span>

                      {owned ? (
                        <div className="row" style={{ gap: 6 }}>
                          <span className="badge badge-success" style={{ padding: '5px 10px', fontSize: 11.5 }}>
                            <CheckCircle2 size={12} /> Owned
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm"
                            aria-label={`Preview ${item.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              openItemPreview(item);
                            }}
                          >
                            <Eye size={12} /> Preview
                          </button>
                        </div>
                      ) : (
                        <div className="row" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            aria-label={`Preview ${item.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              openItemPreview(item);
                            }}
                          >
                            <Eye size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={busyId === item.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleBuyOrClaim(item);
                            }}
                          >
                            {item.checkoutUrl ? <ExternalLink size={12} /> : <ShoppingBag size={12} />}
                            {acquisitionLabel(item)}
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* RIGHT CONTEXTUAL 3D PREVIEW & DETAILS DRAWER */}
        {showDrawer && selectedItem && (
          <aside
            ref={drawerRef}
            className="card stack store-preview-drawer"
            style={{ gap: 12, padding: 14 }}
            aria-label={`Preview and details for ${selectedItem.name}`}
          >
            {/* Drawer Header */}
            <div
              className="row-between"
              style={{ paddingBottom: 8, borderBottom: '1px solid var(--border-color)' }}
            >
              <div
                className="row"
                style={{
                  gap: 7,
                  fontSize: 11.5,
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: 'var(--text-secondary)',
                }}
              >
                <Box size={14} color="var(--accent-hover)" aria-hidden="true" />
                {hasReal3dPreview(selectedItem) ? '3D Preview' : 'Cosmetic Details'}
              </div>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '3px 6px' }}
                aria-label="Close preview drawer"
                onClick={() => setDrawerOpen(false)}
              >
                <X size={13} />
              </button>
            </div>

            {/* Selected Item Title + Rarity + Owned */}
            <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <div style={{ fontWeight: 800, fontSize: 16.5 }}>{selectedItem.name}</div>
              <div className="row" style={{ gap: 5 }}>
                {(() => {
                  const r = getRarityInfo(selectedItem.rarity);
                  return (
                    <span
                      className="badge"
                      style={{
                        borderColor: `${r.color}88`,
                        color: r.color,
                        background: `${r.color}18`,
                      }}
                    >
                      {r.label}
                    </span>
                  );
                })()}
                {ownedSet.has(selectedItem.id) && (
                  <span className="badge badge-success">
                    <Check size={11} /> Owned
                  </span>
                )}
              </div>
            </div>

            {/* Real 3D Preview OR Clean Artwork Showcase when no 3D model/slot exists */}
            {hasReal3dPreview(selectedItem) ? (
              <CapePreview3D
                capeDataUrl={
                  selectedItem.category === 'cape' &&
                  !(selectedItem.javaModels && selectedItem.javaModels.length > 0)
                    ? selectedItem.textureDataUrl
                    : null
                }
                capeName={`${selectedItem.name} (${getCategoryLabel(selectedItem.category)})`}
                skinUuid={activeAccount?.id}
                skinUsername={activeAccount?.username}
                skinUrl={activeAccount?.skinUrl}
                cosmeticCategory={selectedItem.category}
                cosmeticColor={selectedItem.previewColor}
                javaModels={selectedItem.javaModels ?? null}
                modelTextureDataUrl={selectedItem.textureDataUrl}
                modelTextures={selectedItem.modelTextures ?? null}
                modelAnimations={selectedItem.modelAnimations ?? null}
                modelTransform={selectedItem.modelTransform ?? null}
                canvasHeight={265}
              />
            ) : (
              <div
                className="card-elevated stack"
                style={{
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '28px 16px',
                  gap: 10,
                  background: `radial-gradient(circle at 50% 40%, ${selectedItem.previewColor}28 0%, #0a0607 100%)`,
                }}
              >
                <CosmeticThumb item={selectedItem} size={112} radius={14} />
                <span className="badge">{getCategoryLabel(selectedItem.category)} Artwork</span>
              </div>
            )}

            {/* Real Factual Metadata Only */}
            <div className="stack" style={{ gap: 6, fontSize: 12 }}>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap', color: 'var(--text-secondary)' }}>
                <span className="badge">{getCategoryLabel(selectedItem.category)}</span>
                {selectedJavaMeta && (
                  <>
                    <span className="badge">
                      <Code2 size={11} /> Java model
                    </span>
                    <span className="badge">
                      {selectedItem.textureDataUrl ? 'Textured' : 'Untextured'}
                    </span>
                    <span className="badge">
                      UV {selectedJavaMeta.textureWidth}×{selectedJavaMeta.textureHeight}
                    </span>
                    <span className="badge">
                      {selectedJavaMeta.bones.length} bones • {selectedJavaMeta.totalCubes} cubes
                    </span>
                  </>
                )}
                {!selectedJavaMeta &&
                  selectedItem.category === 'cape' &&
                  selectedItem.width &&
                  selectedItem.height && (
                    <span className="badge">
                      Cape PNG • {selectedItem.width}×{selectedItem.height}
                    </span>
                  )}
              </div>

              <p style={{ margin: '2px 0 0', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                {selectedItem.description}
              </p>
            </div>

            {/* Bottom Drawer Action Bar */}
            <div
              className="row-between"
              style={{
                paddingTop: 10,
                borderTop: '1px solid var(--border-color)',
                gap: 10,
              }}
            >
              <div
                style={{
                  fontWeight: 800,
                  fontSize: 16,
                  color: selectedItem.priceCents === 0 ? '#4ade80' : 'var(--text-primary)',
                }}
              >
                {formatPrice(selectedItem.priceCents)}
              </div>

              {ownedSet.has(selectedItem.id) ? (
                !isStudioPreview ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                    onClick={() => onNavigate('locker')}
                  >
                    <ExternalLink size={14} /> Open in My Locker
                  </button>
                ) : (
                  <span className="badge badge-success" style={{ padding: '6px 12px' }}>
                    <CheckCircle2 size={13} /> Owned
                  </span>
                )
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  disabled={busyId === selectedItem.id}
                  onClick={() => void handleBuyOrClaim(selectedItem)}
                >
                  {selectedItem.checkoutUrl ? (
                    <ExternalLink size={14} />
                  ) : (
                    <ShoppingBag size={14} />
                  )}
                  {acquisitionLabel(selectedItem)}
                </button>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
