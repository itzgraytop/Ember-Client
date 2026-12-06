import React, { useEffect, useState } from 'react';
import { CheckCircle2, Shield, ShoppingBag, Sparkles, UserCheck, UserX } from 'lucide-react';
import type {
  CosmeticCategory,
  CosmeticsStoreState,
  MinecraftAccount,
  NavSection,
  StoreCosmeticItem,
} from '../../shared/types';
import { DEFAULT_COSMETIC_CATEGORIES } from '../../shared/defaults';
import { CapePreview3D } from '../components/CapePreview3D';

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
  const [activeSlot, setActiveSlot] = useState<CosmeticCategory>('cape');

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

  const playerUuid = activeAccount?.id ?? 'local-preview-player';
  const playerName = activeAccount?.username ?? 'Local Player';
  const inventory = state?.inventories.find((i) => i.uuid === playerUuid) ?? null;
  const optedIn = inventory?.optedIn ?? true;

  const ownedItems = (state?.items ?? []).filter((i) => inventory?.ownedItemIds.includes(i.id));
  const slotItems = ownedItems.filter((i) => i.category === activeSlot);
  const equippedCape: StoreCosmeticItem | null =
    ownedItems.find((i) => i.id === inventory?.equipped.cape && i.category === 'cape') ?? null;
  const equippedInActiveSlot: StoreCosmeticItem | null =
    ownedItems.find((i) => i.id === inventory?.equipped[activeSlot]) ?? null;

  const handleEquip = async (category: CosmeticCategory, itemId: string | null) => {
    try {
      await window.ember.store.equip({
        uuid: playerUuid,
        username: playerName,
        category,
        itemId,
      });
      await loadState();
      onNotify(itemId ? `Equipped ${category} cosmetic!` : `Unequipped ${category}.`);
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
    onNotify(!optedIn ? 'Opted back in to Ember capes & cosmetics.' : 'Opted out of Ember capes & cosmetics.');
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">My Locker — Capes & Cosmetics</h1>
          <p className="page-subtitle">
            Equip owned capes and cosmetics for {playerName}. Official Mojang capes are never overwritten.
          </p>
        </div>

        <div className="row">
          <button type="button" className="btn btn-sm" onClick={() => void handleOptToggle()}>
            {optedIn ? <UserX size={14} /> : <UserCheck size={14} />}
            {optedIn ? 'Opt Out of Ember Cosmetics' : 'Opt In to Ember Cosmetics'}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('store')}>
            <ShoppingBag size={14} /> Browse Store
          </button>
        </div>
      </div>

      {!optedIn && (
        <div className="banner banner-warning">
          You have opted out of Ember Client capes and cosmetics. Click <strong>Opt In</strong> above anytime to re-enable them.
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 16, alignItems: 'start' }}>
        <div className="stack" style={{ gap: 12 }}>
          <CapePreview3D
            capeDataUrl={
              optedIn && !(equippedInActiveSlot?.javaModels && equippedInActiveSlot.javaModels.length > 0)
                ? equippedCape?.textureDataUrl ?? null
                : null
            }
            capeName={
              equippedInActiveSlot
                ? `Equipped: ${equippedInActiveSlot.name}`
                : equippedCape
                  ? `Equipped: ${equippedCape.name}`
                  : 'Your Minecraft Skin'
            }
            skinUuid={activeAccount?.id}
            skinUsername={activeAccount?.username}
            skinUrl={activeAccount?.skinUrl}
            cosmeticCategory={optedIn ? equippedInActiveSlot?.category ?? (equippedCape ? 'cape' : null) : null}
            cosmeticColor={equippedInActiveSlot?.previewColor ?? equippedCape?.previewColor ?? null}
            javaModels={optedIn ? equippedInActiveSlot?.javaModels ?? null : null}
            modelTextureDataUrl={optedIn ? equippedInActiveSlot?.textureDataUrl ?? null : null}
            modelTransform={optedIn ? equippedInActiveSlot?.modelTransform ?? null : null}
          />

          <div className="card stack" style={{ gap: 8 }}>
            <div className="row">
              <Shield size={15} color="var(--accent-hover)" />
              <strong style={{ fontSize: 13.5 }}>Equipped Loadout</strong>
            </div>
            {slots.map((slot) => {
              const eqId = inventory?.equipped[slot.id] ?? null;
              const eqItem = ownedItems.find((i) => i.id === eqId);
              return (
                <div key={slot.id} className="row-between" style={{ fontSize: 12.5 }}>
                  <span style={{ color: 'var(--text-secondary)' }}>{slot.label}</span>
                  <span className={`badge ${eqItem ? 'badge-accent' : ''}`}>
                    {eqItem ? eqItem.name : 'None'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card stack" style={{ gap: 14 }}>
          <div className="tabs" style={{ flexWrap: 'wrap' }}>
            {slots.map((slot) => {
              const count = ownedItems.filter((i) => i.category === slot.id).length;
              return (
                <button
                  key={slot.id}
                  type="button"
                  className={`tab-btn ${activeSlot === slot.id ? 'active' : ''}`}
                  onClick={() => setActiveSlot(slot.id)}
                >
                  {slot.label} ({count})
                </button>
              );
            })}
          </div>

          {slotItems.length === 0 ? (
            <div className="banner" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span>You don’t own any {activeSlot} cosmetics yet.</span>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate('store')}>
                Visit Store
              </button>
            </div>
          ) : (
            <div className="grid-2">
              {slotItems.map((item) => {
                const isEquipped = inventory?.equipped[activeSlot] === item.id;
                return (
                  <div
                    key={item.id}
                    className="card-elevated stack"
                    style={{
                      gap: 10,
                      borderColor: isEquipped ? 'var(--accent)' : 'var(--border-color)',
                    }}
                  >
                    <div className="row" style={{ gap: 10 }}>
                      <div
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: 8,
                          background: `${item.previewColor}25`,
                          border: `1px solid ${item.previewColor}88`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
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
                          <Sparkles size={20} color={item.previewColor} />
                        )}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong style={{ fontSize: 14 }}>{item.name}</strong>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          {item.description}
                        </div>
                      </div>
                    </div>

                    <div className="row-between">
                      {isEquipped ? (
                        <span className="badge badge-success">
                          <CheckCircle2 size={12} /> Equipped
                        </span>
                      ) : (
                        <span className="badge">Owned</span>
                      )}
                      <button
                        type="button"
                        disabled={!optedIn}
                        className={`btn btn-sm ${isEquipped ? '' : 'btn-primary'}`}
                        onClick={() => void handleEquip(activeSlot, isEquipped ? null : item.id)}
                      >
                        {isEquipped ? 'Unequip' : 'Equip'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
