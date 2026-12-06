import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Gift,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  CosmeticCategory,
  CosmeticRarity,
  CosmeticsStoreState,
  MinecraftAccount,
  StoreCosmeticItem,
} from '../../shared/types';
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
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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

  useEffect(() => {
    void loadState();
    const unsub = window.ember.store.onUpdated(() => {
      void loadState();
    });
    return unsub;
  }, []);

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
    setFormError(null);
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

      {/* Create / Edit Item Form + Live 3D Preview */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 16, alignItems: 'start' }}>
        <form onSubmit={handleSaveItem} className="card stack" style={{ gap: 12 }}>
          <div className="row-between">
            <h2 style={{ margin: 0, fontSize: 16 }}>
              {editingId ? `Editing Cosmetic: ${name}` : 'Add New Cape or Cosmetic to Store'}
            </h2>
            {editingId && (
              <button type="button" className="btn btn-sm" onClick={resetForm}>
                Cancel Edit
              </button>
            )}
          </div>

          {formError && <div className="banner banner-danger">{formError}</div>}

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
                <option value="cape">Cape (2:1 PNG + 3D)</option>
                <option value="wings">Wings</option>
                <option value="aura">Aura</option>
                <option value="hat">Hat / Crown</option>
                <option value="cloak">Cloak</option>
                <option value="badge">Badge</option>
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
                <option value="common">Common</option>
                <option value="rare">Rare</option>
                <option value="epic">Epic</option>
                <option value="legendary">Legendary</option>
                <option value="founder">Founder</option>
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
                      <span className="badge" style={{ textTransform: 'capitalize' }}>
                        {item.category}
                      </span>
                      <span className="badge badge-accent">
                        {item.priceCents === 0 ? 'FREE' : `$${(item.priceCents / 100).toFixed(2)}`}
                      </span>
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
