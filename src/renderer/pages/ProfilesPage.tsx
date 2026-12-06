import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Copy,
  Edit3,
  Folder,
  FolderOpen,
  FolderPlus,
  Play,
  Plus,
  RefreshCw,
  Sliders,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Profile, ProfileFolder } from '../../shared/types';
import { ProfileEditorModal } from '../components/ProfileEditorModal';
import { InGameConfigPanel } from './InGameConfigPanel';

interface ProfilesPageProps {
  profiles: Profile[];
  folders: ProfileFolder[];
  selectedProfileId: string | null;
  onSelectProfile: (id: string) => void;
  onRefreshProfiles: () => Promise<void>;
  onRefreshFolders: () => Promise<void>;
  onLaunchProfile: (id: string) => void;
  onNotify: (msg: string) => void;
}

export const ProfilesPage: React.FC<ProfilesPageProps> = ({
  profiles,
  folders,
  selectedProfileId,
  onSelectProfile,
  onRefreshProfiles,
  onRefreshFolders,
  onLaunchProfile,
  onNotify,
}) => {
  const [activeFolderFilter, setActiveFolderFilter] = useState<'all' | 'favorites' | string>('all');
  const [editorTarget, setEditorTarget] = useState<Profile | null | undefined>(undefined);
  const [detailTab, setDetailTab] = useState<'content' | 'ingame'>('content');
  const [newFolderName, setNewFolderName] = useState('');
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [importing, setImporting] = useState(false);

  const visibleProfiles = useMemo(() => {
    return profiles.filter((p) => {
      if (activeFolderFilter === 'all') return true;
      if (activeFolderFilter === 'favorites') return p.favorite;
      return p.folderId === activeFolderFilter;
    });
  }, [profiles, activeFolderFilter]);

  const inspectedProfile =
    profiles.find((p) => p.id === selectedProfileId) ?? visibleProfiles[0] ?? null;

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    await window.ember.folders.create(newFolderName.trim());
    setNewFolderName('');
    await onRefreshFolders();
    onNotify(`Created folder "${newFolderName.trim()}".`);
  };

  const handleDeleteFolder = async (folder: ProfileFolder) => {
    if (!confirm(`Delete folder "${folder.name}"? Profiles inside will be moved to Root.`)) return;
    await window.ember.folders.delete(folder.id);
    if (activeFolderFilter === folder.id) setActiveFolderFilter('all');
    await Promise.all([onRefreshFolders(), onRefreshProfiles()]);
  };

  const handleMoveProfileOrder = async (profileId: string, dir: -1 | 1) => {
    const ids = profiles.map((p) => p.id);
    const idx = ids.indexOf(profileId);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= ids.length) return;
    [ids[idx], ids[nextIdx]] = [ids[nextIdx], ids[idx]];
    await window.ember.profiles.reorder(ids);
    await onRefreshProfiles();
  };

  const handleDuplicate = async (profile: Profile) => {
    const copy = await window.ember.profiles.duplicate(profile.id);
    await onRefreshProfiles();
    onSelectProfile(copy.id);
    onNotify(`Duplicated "${profile.name}" to "${copy.name}".`);
  };

  const handleDelete = async (profile: Profile) => {
    if (
      !confirm(
        `Delete profile "${profile.name}" and its isolated directory? Make a backup first if you want to keep its worlds.`
      )
    ) {
      return;
    }
    await window.ember.profiles.delete(profile.id, true);
    await onRefreshProfiles();
    onNotify(`Deleted profile "${profile.name}".`);
  };

  const handleBackup = async (profile: Profile) => {
    const outPath = await window.ember.profiles.backup(profile.id, true);
    if (outPath) {
      onNotify(`Exported backup to ${outPath}`);
    }
  };

  const handleImportArchive = async () => {
    setImporting(true);
    try {
      const created = await window.ember.profiles.pickImportArchive();
      if (created) {
        await onRefreshProfiles();
        onSelectProfile(created.id);
        onNotify(`Imported "${created.name}" (${created.minecraftVersion} • ${created.loader}).`);
      }
    } catch (err) {
      onNotify(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setImporting(false);
    }
  };

  const handleImportFolder = async () => {
    setImporting(true);
    try {
      const created = await window.ember.profiles.importInstanceFolder(
        'Imported Instance',
        '1.21.1',
        'vanilla',
        null
      );
      if (created) {
        await onRefreshProfiles();
        onSelectProfile(created.id);
        setEditorTarget(created);
        onNotify('Imported instance folder. Confirm its Minecraft version and loader in Edit Profile.');
      }
    } catch (err) {
      onNotify(`Folder import failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setImporting(false);
    }
  };

  const handleCheckUpdates = async (profileId: string) => {
    setCheckingUpdates(true);
    try {
      const updated = await window.ember.profiles.checkUpdates(profileId);
      await onRefreshProfiles();
      const avail = updated.installedContent.filter((i) => i.updateAvailable).length;
      onNotify(
        avail > 0
          ? `${avail} mod/pack update(s) available for "${updated.name}".`
          : `All tracked content in "${updated.name}" is up to date.`
      );
    } finally {
      setCheckingUpdates(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Profiles & Modpacks</h1>
          <p className="page-subtitle">
            Each profile keeps its own isolated game directory, mods, configs, worlds, and Ember Client HUD layout.
          </p>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" disabled={importing} onClick={() => void handleImportArchive()}>
            <Upload size={14} /> {importing ? 'Importing...' : 'Import .mrpack / .zip'}
          </button>
          <button type="button" className="btn btn-sm" disabled={importing} onClick={() => void handleImportFolder()}>
            <FolderOpen size={14} /> Import Folder
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setEditorTarget(null)}>
            <Plus size={15} /> New Profile
          </button>
        </div>
      </div>

      {/* Main Split: Folder + List on Left, Selected Profile Details on Right */}
      <div style={{ display: 'grid', gridTemplateColumns: '210px 1fr', gap: 16, alignItems: 'start' }}>
        {/* Folders Column */}
        <aside className="card stack" style={{ gap: 8, padding: 12 }}>
          <span className="field-label" style={{ marginBottom: 2 }}>
            Organization
          </span>
          <button
            type="button"
            className={`nav-item ${activeFolderFilter === 'all' ? 'active' : ''}`}
            onClick={() => setActiveFolderFilter('all')}
          >
            <Folder size={15} /> All Profiles ({profiles.length})
          </button>
          <button
            type="button"
            className={`nav-item ${activeFolderFilter === 'favorites' ? 'active' : ''}`}
            onClick={() => setActiveFolderFilter('favorites')}
          >
            <Star size={15} /> Favorites ({profiles.filter((p) => p.favorite).length})
          </button>

          {folders.map((folder) => (
            <div key={folder.id} className="row" style={{ gap: 4 }}>
              <button
                type="button"
                className={`nav-item ${activeFolderFilter === folder.id ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setActiveFolderFilter(folder.id)}
              >
                <Folder size={15} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {folder.name}
                </span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                title={`Delete folder ${folder.name}`}
                onClick={() => void handleDeleteFolder(folder)}
                style={{ padding: '6px 7px' }}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}

          <form onSubmit={handleCreateFolder} className="row" style={{ gap: 5, marginTop: 6 }}>
            <input
              className="input"
              placeholder="New folder..."
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              style={{ padding: '6px 8px', fontSize: 12 }}
            />
            <button type="submit" className="btn btn-sm" title="Create folder" aria-label="Create folder">
              <FolderPlus size={14} />
            </button>
          </form>
        </aside>

        {/* Profiles Grid + Inspector */}
        <div className="stack">
          <div className="grid-2">
            {visibleProfiles.map((profile, idx) => {
              const selected = inspectedProfile?.id === profile.id;
              const activeMods = profile.installedContent.filter(
                (i) => i.contentType === 'mod' && i.enabled
              ).length;

              return (
                <div
                  key={profile.id}
                  className="card"
                  style={{
                    padding: 0,
                    overflow: 'hidden',
                    borderColor: selected ? 'var(--accent)' : 'var(--border-color)',
                    boxShadow: selected ? '0 0 0 1px var(--accent)' : 'none',
                  }}
                >
                  <div
                    onClick={() => onSelectProfile(profile.id)}
                    style={{
                      cursor: 'pointer',
                      padding: '12px 14px',
                      background: profile.bannerDataUrl
                        ? `linear-gradient(90deg, rgba(12,7,8,0.88), rgba(12,7,8,0.55)), url(${profile.bannerDataUrl}) center/cover`
                        : 'linear-gradient(135deg, #210d10 0%, var(--bg-surface) 100%)',
                      borderBottom: '1px solid var(--border-color)',
                    }}
                  >
                    <div className="row-between">
                      <div className="row" style={{ minWidth: 0 }}>
                        {profile.iconDataUrl && (
                          <img
                            src={profile.iconDataUrl}
                            alt=""
                            style={{ width: 34, height: 34, borderRadius: 6, objectFit: 'cover' }}
                          />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 14.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {profile.name}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                            MC {profile.minecraftVersion} •{' '}
                            <span style={{ textTransform: 'capitalize' }}>{profile.loader}</span>
                            {profile.loaderVersion ? ` ${profile.loaderVersion}` : ''} • Java {profile.requiredJavaMajor}+
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Toggle favorite"
                        onClick={(e) => {
                          e.stopPropagation();
                          void window.ember.profiles
                            .update({ id: profile.id, favorite: !profile.favorite })
                            .then(onRefreshProfiles);
                        }}
                      >
                        <Star
                          size={13}
                          fill={profile.favorite ? '#f59e0b' : 'none'}
                          color={profile.favorite ? '#f59e0b' : 'currentColor'}
                        />
                      </button>
                    </div>
                  </div>

                  <div style={{ padding: '10px 14px' }} className="stack">
                    {profile.description && (
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {profile.description}
                      </div>
                    )}

                    <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
                      <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
                        <span className="badge">{activeMods} mods</span>
                        <span className="badge">{profile.isolated ? 'Isolated' : 'Shared'}</span>
                      </div>

                      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => onLaunchProfile(profile.id)}
                        >
                          <Play size={12} fill="currentColor" /> Play
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="Edit profile"
                          onClick={() => setEditorTarget(profile)}
                        >
                          <Edit3 size={12} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="Duplicate profile"
                          onClick={() => void handleDuplicate(profile)}
                        >
                          <Copy size={12} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="Export / Backup .zip"
                          onClick={() => void handleBackup(profile)}
                        >
                          <Archive size={12} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="Move up"
                          disabled={idx === 0}
                          onClick={() => void handleMoveProfileOrder(profile.id, -1)}
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="Move down"
                          disabled={idx === visibleProfiles.length - 1}
                          onClick={() => void handleMoveProfileOrder(profile.id, 1)}
                        >
                          <ArrowDown size={12} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          title="Delete profile"
                          onClick={() => void handleDelete(profile)}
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

          {visibleProfiles.length === 0 && (
            <div className="card" style={{ textAlign: 'center', padding: 32 }}>
              <div style={{ color: 'var(--text-secondary)', marginBottom: 10 }}>
                No profiles in this view yet.
              </div>
              <button type="button" className="btn btn-primary" onClick={() => setEditorTarget(null)}>
                <Plus size={15} /> Create Your First Profile
              </button>
            </div>
          )}

          {/* Selected Profile Inspector: Installed Mods & In-Game Client Editor */}
          {inspectedProfile && (
            <div className="card stack" style={{ gap: 14 }}>
              <div className="row-between" style={{ flexWrap: 'wrap' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 17 }}>Inspecting: {inspectedProfile.name}</h2>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Directory: <code>{inspectedProfile.gameDirectory}</code>
                  </div>
                </div>
                <div className="row">
                  <div className="tabs">
                    <button
                      type="button"
                      className={`tab-btn ${detailTab === 'content' ? 'active' : ''}`}
                      onClick={() => setDetailTab('content')}
                    >
                      Installed Mods & Packs ({inspectedProfile.installedContent.length})
                    </button>
                    <button
                      type="button"
                      className={`tab-btn ${detailTab === 'ingame' ? 'active' : ''}`}
                      onClick={() => setDetailTab('ingame')}
                    >
                      <Sliders size={12} style={{ marginRight: 5, verticalAlign: -1 }} />
                      In-Game Ember HUD & Modules
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void window.ember.system.openPath(inspectedProfile.gameDirectory)}
                  >
                    <FolderOpen size={13} /> Open Folder
                  </button>
                </div>
              </div>

              {detailTab === 'content' ? (
                <div className="stack" style={{ gap: 10 }}>
                  <div className="row-between">
                    <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                      Toggle, update, or remove installed mods, resource packs, shaders, and datapacks.
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={checkingUpdates}
                      onClick={() => void handleCheckUpdates(inspectedProfile.id)}
                    >
                      <RefreshCw size={13} /> {checkingUpdates ? 'Checking...' : 'Check for Updates'}
                    </button>
                  </div>

                  {inspectedProfile.installedContent.length === 0 ? (
                    <div className="banner">
                      No mods or packs installed in this profile yet. Open the Mods & Modpacks tab to install compatible content from Modrinth or CurseForge.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {inspectedProfile.installedContent.map((item) => (
                        <div
                          key={item.id}
                          className="card-elevated row-between"
                          style={{ padding: '9px 12px', opacity: item.enabled ? 1 : 0.62 }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: 13 }}>{item.name}</strong>
                              <span className="badge">{item.contentType}</span>
                              {item.provider && <span className="badge">{item.provider}</span>}
                              {!item.enabled && <span className="badge badge-warning">Disabled</span>}
                              {item.updateAvailable && (
                                <span className="badge badge-accent">
                                  Update: {item.latestVersionNumber}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                              <code>{item.fileName}</code>
                              {item.versionNumber ? ` • v${item.versionNumber}` : ''}
                            </div>
                          </div>

                          <div className="row" style={{ gap: 6 }}>
                            {item.updateAvailable && (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                onClick={async () => {
                                  await window.ember.profiles.updateContentItem(
                                    inspectedProfile.id,
                                    item.id
                                  );
                                  await onRefreshProfiles();
                                  onNotify(`Updated ${item.name}.`);
                                }}
                              >
                                Update
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={async () => {
                                await window.ember.profiles.toggleContent(
                                  inspectedProfile.id,
                                  item.id
                                );
                                await onRefreshProfiles();
                              }}
                            >
                              {item.enabled ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={async () => {
                                await window.ember.profiles.removeContent(
                                  inspectedProfile.id,
                                  item.id
                                );
                                await onRefreshProfiles();
                                onNotify(`Removed ${item.name}.`);
                              }}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <InGameConfigPanel profile={inspectedProfile} onNotify={onNotify} />
              )}
            </div>
          )}
        </div>
      </div>

      {editorTarget !== undefined && (
        <ProfileEditorModal
          existing={editorTarget}
          folders={folders}
          onSaved={async (saved) => {
            setEditorTarget(undefined);
            await onRefreshProfiles();
            onSelectProfile(saved.id);
            onNotify(editorTarget ? `Updated "${saved.name}".` : `Created profile "${saved.name}".`);
          }}
          onClose={() => setEditorTarget(undefined)}
        />
      )}
    </div>
  );
};
