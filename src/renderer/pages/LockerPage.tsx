import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Search,
  Shield,
  ShoppingBag,
  Sparkles,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import type {
  CosmeticCategory,
  CosmeticsStoreState,
  MinecraftAccount,
  NavSection,
  StoreCosmeticItem,
} from '../../shared/types';
import { DEFAULT_COSMETIC_CATEGORIES } from '../../shared/defaults';
import { CapePreview3D, type EquippedCosmeticLayer } from '../components/CapePreview3D';

interface LockerPageProps {
  activeAccount: MinecraftAccount | null;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string) => void;
}

export const LockerPage: React.FC<LockerPageProps> = ({
  activeAccount,
  onNavigate,
  onNotify,
}) => {
  const [state, setState] = useState<CosmeticsStoreState | null>(null);
  const [activeSlot, setActiveSlot] = useState<CosmeticCategory | 'all'>('all');
  const [query, setQuery] = useState('');

  const slots = state?.categories ?? DEFAULT_COSMETIC_CATEGORIES;

  const loadState = async () => {
    setState(await window.ember.store.getState());
  };

  useEffect(() => {
    void loadState();
    const unsub = window.ember.store.onUpdated(() => {
      void loadState();
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (activeSlot !== 'all' && slots.length > 0 && !slots.some((s) => s.id === activeSlot)) {
      setActiveSlot('all');
    }
  }, [slots, activeSlot]);

  const playerUuid = activeAccount?.id ?? 'local-preview-player';
  const playerName = activeAccount?.username ?? 'Local Player';
  const inventory = state?.inventories.find((i) => i.uuid === playerUuid) ?? null;
  const optedIn = inventory?.optedIn ?? true;

  const ownedItems = useMemo(
    () => (state?.items ?? []).filter((i) => inventory?.ownedItemIds.includes(i.id)),
    [state?.items, inventory?.ownedItemIds]
  );

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ownedItems.filter((item) => {
      if (activeSlot !== 'all' && item.category !== activeSlot) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.description.toLowerCase().includes(q) &&
        !item.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [ownedItems, activeSlot, query]);

  const allEquippedItems: StoreCosmeticItem[] = useMemo(() => {
    if (!inventory?.equipped) return [];
    const seen = new Set<string>();
    const list: StoreCosmeticItem[] = [];
    for (const itemId of Object.values(inventory.equipped)) {
      if (!itemId || seen.has(itemId)) continue;
      const found = ownedItems.find((i) => i.id === itemId);
      if (found) {
        seen.add(itemId);
        list.push(found);
      }
    }
    return list;
  }, [inventory, ownedItems]);

  const equippedLayers: EquippedCosmeticLayer[] = useMemo(
    () =>
      optedIn
        ? allEquippedItems.map((item) => ({
            id: item.id,
            name: item.name,
            category: item.category,
            previewColor: item.previewColor,
            textureDataUrl: item.textureDataUrl,
            modelTextures: item.modelTextures ?? null,
            modelAnimations: item.modelAnimations ?? null,
            javaModels: item.javaModels,
            modelTransform: item.modelTransform,
          }))
        : [],
    [optedIn, allEquippedItems]
  );

  const getCategoryLabel = (catId: string): string =>
    slots.find((s) => s.id === catId)?.label ?? catId;

  const handleEquip = async (category: CosmeticCategory, itemId: string | null) => {
    try {
      await window.ember.store.equip({
        uuid: playerUuid,
        username: playerName,
        category,
        itemId,
      });
      await loadState();
      onNotify(
        itemId
          ? `Equipped ${getCategoryLabel(category)} cosmetic.`
          : `Unequipped ${getCategoryLabel(category)}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
    }
  };

  const handleOptToggle = async () => {
    await window.ember.store.setOptIn({
      uuid: playerUuid,
      username: playerName,
      optedIn: !optedIn,
    });
    await loadState();
    onNotify(
      !optedIn
        ? 'Opted back in to Ember capes & cosmetics.'
        : 'Opted out of Ember capes & cosmetics.'
    );
  };

  return (
    <div className="ec-page">
      {/* Header */}
      <div className="ec-page-header">
        <div>
          <h1 className="ec-page-title">My Locker</h1>
          <p className="ec-page-subtitle">
            Manage owned capes and cosmetics for <strong>{playerName}</strong>. Multiple slots can
            be equipped together; official Mojang capes are never overwritten.
          </p>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="ec-btn ec-btn-sm" onClick={() => void handleOptToggle()}>
            {optedIn ? <UserX size={14} aria-hidden="true" /> : <UserCheck size={14} aria-hidden="true" />}
            {optedIn ? 'Opt Out of Cosmetics' : 'Opt In to Cosmetics'}
          </button>
          <button
            type="button"
            className="ec-btn ec-btn-sm ec-btn-primary"
            onClick={() => onNavigate('store')}
          >
            <ShoppingBag size={14} aria-hidden="true" /> Browse Store
          </button>
        </div>
      </div>

      {!optedIn && (
        <div className="banner banner-warning">
          You have opted out of Ember Client capes and cosmetics. Click <strong>Opt In to Cosmetics</strong>{' '}
          above anytime to re-enable them.
        </div>
      )}

      {/* Category Filter Strip + Search */}
      <div className="row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div className="ec-tabs" role="tablist" aria-label="Cosmetic slot filters">
          <button
            type="button"
            role="tab"
            aria-selected={activeSlot === 'all'}
            className={`ec-tab ${activeSlot === 'all' ? 'active' : ''}`}
            onClick={() => setActiveSlot('all')}
          >
            All <span className="ec-tab-count">{ownedItems.length}</span>
          </button>
          {slots.map((slot) => {
            const count = ownedItems.filter((i) => i.category === slot.id).length;
            return (
              <button
                key={slot.id}
                type="button"
                role="tab"
                aria-selected={activeSlot === slot.id}
                className={`ec-tab ${activeSlot === slot.id ? 'active' : ''}`}
                onClick={() => setActiveSlot(slot.id)}
              >
                {slot.label} <span className="ec-tab-count">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="ec-search-wrap" style={{ flex: '1 1 200px', maxWidth: 280 }}>
          <Search size={14} className="ec-search-icon" aria-hidden="true" />
          <input
            className="ec-search-input"
            aria-label="Search owned cosmetics"
            placeholder="Search locker..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Main Wardrobe Split: Owned Cosmetics Grid + Sticky 3D Preview Panel */}
      <div className="ec-locker-layout">
        {/* Left: Owned Cosmetics Grid */}
        <section className="stack" style={{ gap: 12, minWidth: 0 }} aria-label="Owned Cosmetics">
          {ownedItems.length === 0 ? (
            <div className="ec-panel stack" style={{ alignItems: 'center', padding: '44px 20px', gap: 10 }}>
              <Sparkles size={26} color="var(--accent-hover)" aria-hidden="true" />
              <strong style={{ fontSize: 15 }}>Your locker is empty</strong>
              <span style={{ fontSize: 13, color: 'var(--text-secondary)', textAlign: 'center' }}>
                Claim free cosmetics or browse the Ember Store to build your loadout.
              </span>
              <button
                type="button"
                className="ec-btn ec-btn-sm ec-btn-primary"
                onClick={() => onNavigate('store')}
              >
                <ShoppingBag size={14} aria-hidden="true" /> Visit Store
              </button>
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="ec-panel stack" style={{ alignItems: 'center', padding: '36px 20px', gap: 8 }}>
              <strong style={{ fontSize: 14.5 }}>
                No owned cosmetics in{' '}
                {activeSlot === 'all' ? 'this search' : getCategoryLabel(activeSlot)}
              </strong>
              <div className="row" style={{ gap: 8 }}>
                {query && (
                  <button type="button" className="ec-btn ec-btn-sm" onClick={() => setQuery('')}>
                    Clear Search
                  </button>
                )}
                <button
                  type="button"
                  className="ec-btn ec-btn-sm ec-btn-primary"
                  onClick={() => onNavigate('store')}
                >
                  Browse Store
                </button>
              </div>
            </div>
          ) : (
            <div className="ec-locker-grid">
              {visibleItems.map((item) => {
                const isEquipped = inventory?.equipped[item.category] === item.id;
                const src = item.catalogPhotoDataUrl || item.textureDataUrl;
                const isCustomPhoto = Boolean(item.catalogPhotoDataUrl);

                return (
                  <article
                    key={item.id}
                    className={`ec-locker-card ${isEquipped ? 'is-equipped' : ''}`}
                  >
                    <div
                      style={{
                        height: 118,
                        borderRadius: 9,
                        background: `radial-gradient(circle at 50% 45%, ${item.previewColor}33 0%, #0b090b 100%)`,
                        border: `1px solid ${item.previewColor}55`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                        position: 'relative',
                      }}
                    >
                      {src ? (
                        <img
                          src={src}
                          alt={item.name}
                          style={{
                            width: isCustomPhoto ? '100%' : '76%',
                            height: isCustomPhoto ? '100%' : '76%',
                            objectFit: isCustomPhoto ? 'cover' : 'contain',
                            imageRendering: isCustomPhoto ? 'auto' : 'pixelated',
                          }}
                        />
                      ) : (
                        <Sparkles size={32} color={item.previewColor} aria-hidden="true" />
                      )}

                      {isEquipped && (
                        <span
                          className="badge badge-success"
                          style={{ position: 'absolute', top: 8, right: 8, fontSize: 10.5 }}
                        >
                          <CheckCircle2 size={11} aria-hidden="true" /> Active
                        </span>
                      )}
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div className="row-between" style={{ gap: 6 }}>
                        <strong
                          style={{
                            fontSize: 14,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.name}
                        </strong>
                        <span className="badge" style={{ fontSize: 10.5 }}>
                          {getCategoryLabel(item.category)}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--text-secondary)',
                          marginTop: 4,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          minHeight: 32,
                        }}
                      >
                        {item.description}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!optedIn}
                      className={`ec-btn ec-btn-sm ${isEquipped ? 'ec-btn-danger' : 'ec-btn-play'}`}
                      style={{ width: '100%', marginTop: 'auto' }}
                      onClick={() => void handleEquip(item.category, isEquipped ? null : item.id)}
                    >
                      {isEquipped ? 'Unequip' : 'Equip'}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Sticky 3D Preview & Active Loadout */}
        <aside className="stack" style={{ gap: 12, position: 'sticky', top: 0 }} aria-label="3D Loadout Preview">
          <div className="ec-panel stack" style={{ gap: 12, padding: 14 }}>
            <div className="row-between">
              <strong style={{ fontSize: 14 }}>Preview</strong>
              <span className={`badge ${allEquippedItems.length > 0 ? 'badge-accent' : ''}`}>
                {allEquippedItems.length} Applied
              </span>
            </div>

            <CapePreview3D
              capeDataUrl={null}
              capeName={
                optedIn && allEquippedItems.length > 0
                  ? allEquippedItems.length === 1
                    ? `Wearing: ${allEquippedItems[0].name}`
                    : `Wearing ${allEquippedItems.length} Cosmetics`
                  : 'Your Minecraft Skin'
              }
              skinUuid={activeAccount?.id}
              skinUsername={activeAccount?.username}
              skinUrl={activeAccount?.skinUrl}
              equippedCosmetics={equippedLayers}
              canvasHeight={280}
            />
          </div>

          <div className="ec-panel stack" style={{ gap: 8, padding: 14 }}>
            <div className="row-between">
              <div className="row" style={{ gap: 7 }}>
                <Shield size={14} color="var(--accent-hover)" aria-hidden="true" />
                <strong style={{ fontSize: 13.5 }}>Equipped Loadout</strong>
              </div>
              <span className="badge">{slots.length} Slots</span>
            </div>

            {slots.map((slot) => {
              const eqId = inventory?.equipped[slot.id] ?? null;
              const eqItem = ownedItems.find((i) => i.id === eqId);
              return (
                <div key={slot.id} className="row-between" style={{ fontSize: 12.5, gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => setActiveSlot(slot.id)}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      color: activeSlot === slot.id ? 'var(--text-primary)' : 'var(--text-secondary)',
                      fontWeight: activeSlot === slot.id ? 600 : 400,
                      cursor: 'pointer',
                      fontSize: 12.5,
                    }}
                  >
                    {slot.label}
                  </button>
                  <div className="row" style={{ gap: 5 }}>
                    <span className={`badge ${eqItem ? 'badge-success' : ''}`}>
                      {eqItem ? eqItem.name : 'None'}
                    </span>
                    {eqItem && (
                      <button
                        type="button"
                        className="ec-btn ec-btn-sm"
                        style={{ padding: '2px 5px' }}
                        aria-label={`Unequip ${eqItem.name}`}
                        title={`Unequip ${eqItem.name}`}
                        onClick={() => void handleEquip(slot.id, null)}
                      >
                        <X size={11} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
};
