import React, { useEffect, useMemo, useState } from 'react';
import { Image as ImageIcon, Loader2, X } from 'lucide-react';
import type {
  LoaderSupportStatus,
  LoaderType,
  MinecraftVersionInfo,
  Profile,
  ProfileFolder,
} from '../../shared/types';

interface ProfileEditorModalProps {
  existing?: Profile | null;
  folders: ProfileFolder[];
  onSaved: (profile: Profile) => void;
  onClose: () => void;
}

const LOADER_LABELS: Record<LoaderType, string> = {
  vanilla: 'Vanilla',
  fabric: 'Fabric',
  forge: 'Forge',
  neoforge: 'NeoForge',
  quilt: 'Quilt',
};

export const ProfileEditorModal: React.FC<ProfileEditorModalProps> = ({
  existing,
  folders,
  onSaved,
  onClose,
}) => {
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [folderId, setFolderId] = useState<string>(existing?.folderId ?? '');
  const [favorite, setFavorite] = useState(existing?.favorite ?? false);
  const [mcVersion, setMcVersion] = useState(existing?.minecraftVersion ?? '1.21.1');
  const [showSnapshots, setShowSnapshots] = useState(existing?.minecraftVersionType === 'snapshot');
  const [showOlder, setShowOlder] = useState(
    existing?.minecraftVersionType === 'old_beta' || existing?.minecraftVersionType === 'old_alpha'
  );
  const [versionSearch, setVersionSearch] = useState('');

  const [loader, setLoader] = useState<LoaderType>(existing?.loader ?? 'fabric');
  const [loaderVersion, setLoaderVersion] = useState<string>(existing?.loaderVersion ?? '');
  const [isolated, setIsolated] = useState(existing?.isolated ?? true);
  const [shareOptionsTxt, setShareOptionsTxt] = useState(
    existing?.sharedSettings.shareOptionsTxt ?? false
  );
  const [shareServersDat, setShareServersDat] = useState(
    existing?.sharedSettings.shareServersDat ?? false
  );
  const [emberModEnabled, setEmberModEnabled] = useState(existing?.emberModEnabled ?? true);
  const [iconDataUrl, setIconDataUrl] = useState<string | null>(existing?.iconDataUrl ?? null);
  const [bannerDataUrl, setBannerDataUrl] = useState<string | null>(existing?.bannerDataUrl ?? null);

  const [mcVersions, setMcVersions] = useState<MinecraftVersionInfo[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(true);
  const [loaderSupport, setLoaderSupport] = useState<LoaderSupportStatus[]>([]);
  const [loadingLoaders, setLoadingLoaders] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingVersions(true);
    window.ember.versions
      .listMinecraft()
      .then((list) => {
        if (!active) return;
        setMcVersions(list);
        if (!existing && list.length > 0 && !list.some((v) => v.id === mcVersion)) {
          const latestRelease = list.find((v) => v.type === 'release');
          if (latestRelease) setMcVersion(latestRelease.id);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoadingVersions(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!mcVersion) return;
    let active = true;
    setLoadingLoaders(true);
    window.ember.versions
      .loaderSupport(mcVersion)
      .then((statuses) => {
        if (!active) return;
        setLoaderSupport(statuses);
        const currentStatus = statuses.find((s) => s.loader === loader);
        if (!currentStatus || !currentStatus.supported) {
          setLoader('vanilla');
          setLoaderVersion('');
        } else if (loader !== 'vanilla') {
          const stillValid = currentStatus.versions.some((v) => v.version === loaderVersion);
          if (!stillValid) {
            const preferred =
              currentStatus.versions.find((v) => v.stable) ?? currentStatus.versions[0];
            setLoaderVersion(preferred?.version ?? '');
          }
        }
      })
      .catch(() => {
        if (active) setLoaderSupport([]);
      })
      .finally(() => {
        if (active) setLoadingLoaders(false);
      });
    return () => {
      active = false;
    };
  }, [mcVersion]);

  const filteredVersions = useMemo(() => {
    const q = versionSearch.trim().toLowerCase();
    return mcVersions.filter((v) => {
      if (v.type === 'snapshot' && !showSnapshots) return false;
      if ((v.type === 'old_beta' || v.type === 'old_alpha') && !showOlder) return false;
      if (q && !v.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [mcVersions, showSnapshots, showOlder, versionSearch]);

  const selectedVersionObj = mcVersions.find((v) => v.id === mcVersion);
  const selectedLoaderStatus = loaderSupport.find((s) => s.loader === loader);

  const handleSelectLoader = (nextLoader: LoaderType) => {
    const st = loaderSupport.find((s) => s.loader === nextLoader);
    if (!st || !st.supported) return;
    setLoader(nextLoader);
    if (nextLoader === 'vanilla') {
      setLoaderVersion('');
    } else {
      const preferred = st.versions.find((v) => v.stable) ?? st.versions[0];
      setLoaderVersion(preferred?.version ?? '');
    }
  };

  const pickImage = async (kind: 'icon' | 'banner') => {
    try {
      const url = await window.ember.profiles.pickImageDataUrl(
        kind === 'icon' ? 'Choose Profile Icon' : 'Choose Profile Banner'
      );
      if (!url) return;
      if (kind === 'icon') setIconDataUrl(url);
      else setBannerDataUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Please enter a profile name.');
      return;
    }
    if (loader !== 'vanilla' && !loaderVersion) {
      setError(`Select a verified ${LOADER_LABELS[loader]} version for Minecraft ${mcVersion}.`);
      return;
    }

    setSaving(true);
    try {
      const sharedSettings = {
        shareOptionsTxt,
        shareServersDat,
        shareResourcePacks: false,
      };

      const saved = existing
        ? await window.ember.profiles.update({
            id: existing.id,
            name: name.trim(),
            description,
            folderId: folderId || null,
            favorite,
            minecraftVersion: mcVersion,
            minecraftVersionType: selectedVersionObj?.type ?? existing.minecraftVersionType,
            loader,
            loaderVersion: loader === 'vanilla' ? null : loaderVersion,
            iconDataUrl,
            bannerDataUrl,
            isolated,
            sharedSettings,
            emberModEnabled,
          })
        : await window.ember.profiles.create({
            name: name.trim(),
            description,
            folderId: folderId || null,
            favorite,
            minecraftVersion: mcVersion,
            minecraftVersionType: selectedVersionObj?.type ?? 'release',
            loader,
            loaderVersion: loader === 'vanilla' ? null : loaderVersion,
            iconDataUrl,
            bannerDataUrl,
            isolated,
            sharedSettings,
            emberModEnabled,
          });
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={existing ? 'Edit Profile' : 'Create Profile'}>
      <div className="modal-panel" style={{ maxWidth: 720 }}>
        <div className="row-between" style={{ marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>
            {existing ? `Edit Profile — ${existing.name}` : 'Create Isolated Profile'}
          </h2>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack">
          {error && <div className="banner banner-danger">{error}</div>}

          <div className="grid-2">
            <div>
              <label className="field-label" htmlFor="prof-name">
                Profile Name
              </label>
              <input
                id="prof-name"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Survival 1.21.1 Fabric"
                required
              />
            </div>

            <div>
              <label className="field-label" htmlFor="prof-folder">
                Folder
              </label>
              <select
                id="prof-folder"
                className="select"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
              >
                <option value="">No Folder (Root)</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor="prof-desc">
              Description (Optional)
            </label>
            <input
              id="prof-desc"
              className="input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short notes about this profile or modpack"
            />
          </div>

          {/* Minecraft Version Selector */}
          <div className="card-elevated stack" style={{ gap: 10 }}>
            <div className="row-between" style={{ flexWrap: 'wrap' }}>
              <span className="field-label" style={{ marginBottom: 0 }}>
                Minecraft Version (Official Mojang Metadata)
              </span>
              <div className="row" style={{ fontSize: 12 }}>
                <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={showSnapshots}
                    onChange={(e) => setShowSnapshots(e.target.checked)}
                    style={{ accentColor: 'var(--accent)' }}
                  />
                  Snapshots
                </label>
                <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={showOlder}
                    onChange={(e) => setShowOlder(e.target.checked)}
                    style={{ accentColor: 'var(--accent)' }}
                  />
                  Older (Beta/Alpha)
                </label>
              </div>
            </div>

            <div className="grid-2">
              <input
                className="input"
                placeholder="Filter versions (e.g. 1.21, 1.20.1, 1.8.9)..."
                value={versionSearch}
                onChange={(e) => setVersionSearch(e.target.value)}
              />
              <select
                className="select"
                value={mcVersion}
                onChange={(e) => setMcVersion(e.target.value)}
                disabled={loadingVersions}
              >
                {loadingVersions && <option>Loading Mojang versions...</option>}
                {filteredVersions.slice(0, 150).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.id} — {v.type === 'release' ? 'Stable Release' : v.type === 'snapshot' ? 'Snapshot' : v.type}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Verified Mod Loader Selector */}
          <div className="card-elevated stack" style={{ gap: 10 }}>
            <div className="row-between">
              <span className="field-label" style={{ marginBottom: 0 }}>
                Mod Loader (Verified for {mcVersion})
              </span>
              {loadingLoaders && (
                <span className="row" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  <Loader2 size={13} className="spin" /> Checking official loader metadata...
                </span>
              )}
            </div>

            <div className="row" style={{ flexWrap: 'wrap' }}>
              {(['vanilla', 'fabric', 'forge', 'neoforge', 'quilt'] as LoaderType[]).map((l) => {
                const st = loaderSupport.find((s) => s.loader === l);
                const supported = st ? st.supported : l === 'vanilla';
                const active = loader === l;
                return (
                  <button
                    key={l}
                    type="button"
                    disabled={!supported || loadingLoaders}
                    onClick={() => handleSelectLoader(l)}
                    className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                    title={st?.note ?? `${LOADER_LABELS[l]} supported for ${mcVersion}`}
                  >
                    {LOADER_LABELS[l]}
                    {!loadingLoaders && !supported && ' (Unsupported)'}
                  </button>
                );
              })}
            </div>

            {loader !== 'vanilla' && selectedLoaderStatus && selectedLoaderStatus.versions.length > 0 && (
              <div>
                <label className="field-label" htmlFor="loader-ver">
                  {LOADER_LABELS[loader]} Version
                </label>
                <select
                  id="loader-ver"
                  className="select"
                  value={loaderVersion}
                  onChange={(e) => setLoaderVersion(e.target.value)}
                >
                  {selectedLoaderStatus.versions.map((v) => (
                    <option key={v.version} value={v.version}>
                      {v.version} {v.stable ? '(Recommended / Stable)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Icon & Banner Customization */}
          <div className="grid-2">
            <div className="card-elevated row-between">
              <div className="row">
                {iconDataUrl ? (
                  <img
                    src={iconDataUrl}
                    alt="Profile icon"
                    style={{ width: 38, height: 38, borderRadius: 7, objectFit: 'cover' }}
                  />
                ) : (
                  <div className="account-avatar" style={{ width: 38, height: 38 }}>
                    <ImageIcon size={16} />
                  </div>
                )}
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>Profile Icon</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>PNG/JPG square</div>
                </div>
              </div>
              <div className="row">
                <button type="button" className="btn btn-sm" onClick={() => void pickImage('icon')}>
                  Choose
                </button>
                {iconDataUrl && (
                  <button type="button" className="btn btn-sm" onClick={() => setIconDataUrl(null)}>
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="card-elevated row-between">
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>Profile Banner</div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  {bannerDataUrl ? 'Custom banner selected' : 'Default Ember crimson header'}
                </div>
              </div>
              <div className="row">
                <button type="button" className="btn btn-sm" onClick={() => void pickImage('banner')}>
                  Choose
                </button>
                {bannerDataUrl && (
                  <button type="button" className="btn btn-sm" onClick={() => setBannerDataUrl(null)}>
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Isolation & Ember Client Mod Options */}
          <div className="card-elevated stack" style={{ gap: 8 }}>
            <label className="row-between" style={{ fontSize: 13, cursor: 'pointer' }}>
              <span>
                <strong>Isolated Game Directory</strong> (separate mods, configs, worlds, resource packs)
              </span>
              <input
                type="checkbox"
                checked={isolated}
                onChange={(e) => setIsolated(e.target.checked)}
                style={{ accentColor: 'var(--accent)' }}
              />
            </label>

            <div className="row" style={{ flexWrap: 'wrap', fontSize: 12, color: 'var(--text-secondary)' }}>
              <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={shareOptionsTxt}
                  onChange={(e) => setShareOptionsTxt(e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                Intentionally share options.txt
              </label>
              <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={shareServersDat}
                  onChange={(e) => setShareServersDat(e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                Intentionally share server list (servers.dat)
              </label>
              <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={favorite}
                  onChange={(e) => setFavorite(e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                Mark as Favorite
              </label>
            </div>

            {loader === 'fabric' && (
              <label className="row-between" style={{ fontSize: 12.5, cursor: 'pointer', paddingTop: 4, borderTop: '1px solid var(--border-color)' }}>
                <span>Enable Ember Client in-game Fabric mod (Right-Shift Menu &amp; 3D Cosmetics)</span>
                <input
                  type="checkbox"
                  checked={emberModEnabled}
                  onChange={(e) => setEmberModEnabled(e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
              </label>
            )}
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || loadingLoaders}>
              {saving ? 'Saving...' : existing ? 'Save Changes' : 'Create Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
