import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  ExternalLink,
  Eye,
  Info,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import type {
  CosmeticCategory,
  CosmeticsStoreState,
  MinecraftAccount,
  NavSection,
  StoreCosmeticItem,
} from '../../shared/types';
import { DEFAULT_COSMETIC_CATEGORIES, DEFAULT_COSMETIC_RARITIES } from '../../shared/defaults';
import { CapePreview3D } from '../components/CapePreview3D';

interface StorePageProps {
  activeAccount: MinecraftAccount | null;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string) => void;
  isStudioPreview?: boolean;
}

function formatPrice(cents: number): string {
  return cents <= 0 ? 'FREE' : `$${(cents / 100).toFixed(2)}`;
}

export const StorePage: React.FC<StorePageProps> = ({
  activeAccount,
  onNavigate,
  onNotify,
  isStudioPreview = false,
}) => {
  const [state, setState] = useState<CosmeticsStoreState | null>(null);
  const [category, setCategory] = useState<CosmeticCategory | 'all'>('all');
  const [query, setQuery] = useState('');
  const [previewItem, setPreviewItem] = useState<StoreCosmeticItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadState = async () => {
    const s = await window.ember.store.getState();
    setState(s);
    setPreviewItem((cur) => {
      if (cur && s.items.some((i) => i.id === cur.id && i.published)) return cur;
      return s.items.find((i) => i.published && i.category === 'cape') ?? s.items.find((i) => i.published) ?? null;
    });
  };

  useEffect(() => {
    void loadState();
    const unsub = window.ember.store.onUpdated(() => {
      void loadState();
    });
    return unsub;
  }, []);

  const categoriesList = useMemo(
    () => [
      { id: 'all', label: 'All Items' },
      ...(state?.categories ?? DEFAULT_COSMETIC_CATEGORIES),
    ],
    [state?.categories]
  );

  const raritiesList = state?.rarities ?? DEFAULT_COSMETIC_RARITIES;
  const getCategoryLabel = (catId: string) =>
    (state?.categories ?? DEFAULT_COSMETIC_CATEGORIES).find((c) => c.id === catId)?.label ?? catId;
  const getRarityInfo = (rarityId: string) =>
    raritiesList.find((r) => r.id === rarityId) ?? { id: rarityId, label: rarityId, color: '#a1a1aa' };

  const publishedItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (state?.items ?? []).filter((item) => {
      if (!item.published) return false;
      if (category !== 'all' && item.category !== category) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [state, category, query]);

  const playerUuid = activeAccount?.id ?? 'local-preview-player';
  const playerName = activeAccount?.username ?? 'Local Player';
  const inventory = state?.inventories.find((i) => i.uuid === playerUuid) ?? null;
  const ownedSet = new Set(inventory?.ownedItemIds ?? []);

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

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">
            {isStudioPreview ? 'Client Store Preview' : 'Ember Cosmetics Store'}
          </h1>
          <p className="page-subtitle">
            Browse and preview official Ember Client capes, wings, auras, hats, cloaks, and badges.
          </p>
        </div>

        <div className="row" style={{ flexWrap: 'wrap' }}>
          {state?.mode === 'remote' && state.connected && (
            <span className="badge badge-success" style={{ padding: '5px 10px' }}>
              <CheckCircle2 size={12} /> Live Auto-Sync Active
            </span>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={async () => {
              await window.ember.store.syncNow();
              await loadState();
              onNotify('Synced latest store items.');
            }}
          >
            <RefreshCw size={13} /> Sync Now
          </button>
          {!isStudioPreview && (
            <button type="button" className="btn btn-primary" onClick={() => onNavigate('locker')}>
              <Sparkles size={15} /> Open My Locker ({ownedSet.size} Owned)
            </button>
          )}
        </div>
      </div>

      {state && state.mode === 'local-dev' && (
        <div className="banner banner-warning">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Local Store Mode:</strong> Items you publish in{' '}
            <strong>Ember Client Studio</strong> appear here instantly. Paid items without a Stripe/Tebex
            checkout link use <em>Local Dev Preview</em> unlock (no real money charged).
          </div>
        </div>
      )}

      <div className="banner">
        <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
        <div>
          Cosmetics and custom capes are purely visual, visible only to opted-in players running Ember Client,
          and never overwrite official Mojang/Microsoft capes.
        </div>
      </div>

      {/* Category & Search Bar */}
      <div className="card row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="tabs" style={{ flexWrap: 'wrap' }}>
          {categoriesList.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`tab-btn ${category === c.id ? 'active' : ''}`}
              onClick={() => setCategory(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="row" style={{ minWidth: 220, flex: '0 1 280px' }}>
          <Search size={14} color="var(--text-secondary)" />
          <input
            className="input"
            placeholder="Search store items..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Main Split: Store Grid + Live Preview Sidebar */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 16, alignItems: 'start' }}>
        <div className="grid-2">
          {publishedItems.map((item) => {
            const owned = ownedSet.has(item.id);
            const rarityInfo = getRarityInfo(item.rarity);
            const rarityColor = rarityInfo.color;
            const isPreviewing = previewItem?.id === item.id;

            return (
              <div
                key={item.id}
                className="card stack"
                style={{
                  gap: 10,
                  borderColor: isPreviewing ? 'var(--accent)' : 'var(--border-color)',
                }}
              >
                <div className="row-between" style={{ alignItems: 'flex-start' }}>
                  <div className="row" style={{ gap: 10, minWidth: 0 }}>
                    <div
                      style={{
                        width: 54,
                        height: 54,
                        borderRadius: 9,
                        background: `linear-gradient(135deg, ${item.previewColor}33, #0d0809)`,
                        border: `1px solid ${item.previewColor}88`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                        flexShrink: 0,
                      }}
                    >
                      {item.catalogPhotoDataUrl ? (
                        <img
                          src={item.catalogPhotoDataUrl}
                          alt={item.name}
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                          }}
                        />
                      ) : item.textureDataUrl ? (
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
                        <Sparkles size={22} color={item.previewColor} />
                      )}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14.5 }}>{item.name}</div>
                      <div className="row" style={{ gap: 5, marginTop: 3, flexWrap: 'wrap' }}>
                        <span className="badge">{getCategoryLabel(item.category)}</span>
                        <span
                          className="badge"
                          style={{
                            borderColor: `${rarityColor}88`,
                            color: rarityColor,
                          }}
                        >
                          {rarityInfo.label}
                        </span>
                        {item.javaModels && item.javaModels.length > 0 && (
                          <span className="badge">
                            <Code2 size={10} /> 3D Model
                          </span>
                        )}
                        {item.featured && <span className="badge badge-accent">Featured</span>}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`badge ${item.priceCents === 0 ? 'badge-success' : 'badge-accent'}`}
                    style={{ fontSize: 12, padding: '3px 9px' }}
                  >
                    {formatPrice(item.priceCents)}
                  </span>
                </div>

                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', minHeight: 34 }}>
                  {item.description}
                </div>

                <div className="row-between" style={{ marginTop: 'auto' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setPreviewItem(item)}
                  >
                    <Eye size={13} /> Preview
                  </button>

                  {owned ? (
                    <span className="badge badge-success" style={{ padding: '5px 10px' }}>
                      <CheckCircle2 size={13} /> Owned
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={busyId === item.id}
                      onClick={() => void handleBuyOrClaim(item)}
                    >
                      {item.checkoutUrl ? <ExternalLink size={13} /> : <ShoppingBag size={13} />}
                      {busyId === item.id
                        ? 'Processing...'
                        : item.priceCents === 0
                          ? 'Claim Free'
                          : item.checkoutUrl
                            ? `Buy ${formatPrice(item.priceCents)}`
                            : `Unlock (Dev Preview)`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {publishedItems.length === 0 && (
            <div className="card" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 34 }}>
              <div style={{ color: 'var(--text-secondary)' }}>
                No published cosmetics match this filter yet. Publish capes or cosmetics in{' '}
                <strong>Ember Client Studio</strong> and they will appear here automatically.
              </div>
            </div>
          )}
        </div>

        {/* Live 3D Showcase Sidebar */}
        <aside className="stack" style={{ gap: 12 }}>
          <CapePreview3D
            capeDataUrl={
              previewItem?.category === 'cape' && !(previewItem.javaModels && previewItem.javaModels.length > 0)
                ? previewItem.textureDataUrl
                : null
            }
            capeName={previewItem ? `${previewItem.name} (${getCategoryLabel(previewItem.category)})` : undefined}
            skinUuid={activeAccount?.id}
            skinUsername={activeAccount?.username}
            skinUrl={activeAccount?.skinUrl}
            cosmeticCategory={previewItem?.category ?? null}
            cosmeticColor={previewItem?.previewColor ?? null}
            javaModels={previewItem?.javaModels ?? null}
            modelTextureDataUrl={previewItem?.textureDataUrl ?? null}
            modelTransform={previewItem?.modelTransform ?? null}
          />

          {previewItem && (
            <div className="card stack" style={{ gap: 8 }}>
              <div className="row-between">
                <strong>{previewItem.name}</strong>
                <span className="badge badge-accent">{formatPrice(previewItem.priceCents)}</span>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                {previewItem.description}
              </div>
              {previewItem.category === 'cape' && previewItem.width && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Texture: {previewItem.width}×{previewItem.height} PNG
                </div>
              )}
              {previewItem.category !== 'cape' && (
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  3D model preview renders custom cape textures live; non-cape cosmetics display their
                  rarity, artwork, and slot preview here.
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
