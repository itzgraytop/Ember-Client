import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowDown,
  ArrowUp,
  Clock,
  Copy,
  Edit3,
  Flame,
  Folder,
  FolderOpen,
  FolderPlus,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sliders,
  Star,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import type { EmberModProfileStatus, Profile, ProfileFolder } from '../../shared/types';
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

function formatLastPlayed(iso: string | null): string {
  if (!iso) return 'Never played';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 'Never played';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ${hrs === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  return new Date(ms).toLocaleDateString();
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
  const [searchQuery, setSearchQuery] = useState('');
  const [showFolderForm, setShowFolderForm] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [editorTarget, setEditorTarget] = useState<Profile | null | undefined>(undefined);
  const [detailTab, setDetailTab] = useState<'content' | 'ingame'>('content');
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [importing, setImporting] = useState(false);
  const [emberModStatus, setEmberModStatus] = useState<EmberModProfileStatus | null>(null);
  const [repairingEmberMod, setRepairingEmberMod] = useState(false);

  const visibleProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return profiles.filter((p) => {
      if (activeFolderFilter === 'favorites' && !p.favorite) return false;
      if (
        activeFolderFilter !== 'all' &&
        activeFolderFilter !== 'favorites' &&
        p.folderId !== activeFolderFilter
      ) {
        return false;
      }
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.minecraftVersion.toLowerCase().includes(q) &&
        !p.loader.toLowerCase().includes(q) &&
        !(p.description || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [profiles, activeFolderFilter, searchQuery]);

  const inspectedProfile =
    profiles.find((p) => p.id === selectedProfileId) ?? visibleProfiles[0] ?? null;

  useEffect(() => {
    let active = true;
    if (!inspectedProfile) {
      setEmberModStatus(null);
      return;
    }
    window.ember.emberMod
      .getStatus(inspectedProfile.id)
      .then((st) => {
        if (active) setEmberModStatus(st);
      })
      .catch(() => {
        if (active) setEmberModStatus(null);
      });
    return () => {
      active = false;
    };
  }, [inspectedProfile?.id, inspectedProfile?.minecraftVersion, inspectedProfile?.loader, inspectedProfile?.emberModEnabled, inspectedProfile?.installedContent.length]);

  const handleRepairEmberFiles = async (profileId: string) => {
    setRepairingEmberMod(true);
    try {
      const res = await window.ember.emberMod.repair(profileId);
      setEmberModStatus(res.status);
      await onRefreshProfiles();
      onNotify(
        res.updatedFiles.length > 0
          ? `Repaired Ember Client files (${res.updatedFiles.join(', ')}).`
          : 'Ember Client managed files verified — already up to date.'
      );
    } catch (err) {
      onNotify(`Repair failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRepairingEmberMod(false);
    }
  };

  const pinnedCount = useMemo(() => profiles.filter((p) => p.favorite).length, [profiles]);

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    await window.ember.folders.create(trimmed);
    setNewFolderName('');
    setShowFolderForm(false);
    await onRefreshFolders();
    onNotify(`Created folder "${trimmed}".`);
  };

  const handleDeleteFolder = async (folder: ProfileFolder) => {
    if (!confirm(`Delete folder "${folder.name}"? Profiles inside will be moved to All.`)) return;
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
        `Delete profile "${profile.name}" and its isolated directory? Export a backup first if you want to keep its worlds.`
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

  const activeFolderObj = folders.find((f) => f.id === activeFolderFilter) ?? null;

  return (
    <div className="ec-page">
      {/* Header Row */}
      <div className="ec-page-header">
        <div>
          <h1 className="ec-page-title">Profiles</h1>
          <p className="ec-page-subtitle">
            Manage isolated Minecraft instances, modpacks, backups, and per-profile Ember HUD layouts.
          </p>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="ec-btn ec-btn-sm"
            onClick={() => setShowFolderForm((v) => !v)}
          >
            <FolderPlus size={14} aria-hidden="true" /> New Folder
          </button>
          <button
            type="button"
            className="ec-btn ec-btn-sm"
            disabled={importing}
            onClick={() => void handleImportArchive()}
          >
            <Upload size={14} aria-hidden="true" />
            {importing ? 'Importing...' : 'Import .mrpack / .zip'}
          </button>
          <button
            type="button"
            className="ec-btn ec-btn-sm"
            disabled={importing}
            onClick={() => void handleImportFolder()}
          >
            <FolderOpen size={14} aria-hidden="true" /> Import Folder
          </button>
          <button
            type="button"
            className="ec-btn ec-btn-play"
            onClick={() => setEditorTarget(null)}
          >
            <Plus size={15} aria-hidden="true" /> New Profile
          </button>
        </div>
      </div>

      {/* Inline New Folder Form */}
      {showFolderForm && (
        <form
          onSubmit={handleCreateFolder}
          className="ec-panel row"
          style={{ padding: '12px 14px', gap: 10, flexWrap: 'wrap' }}
        >
          <Folder size={16} color="var(--accent-hover)" aria-hidden="true" />
          <input
            className="input"
            style={{ flex: '1 1 220px', maxWidth: 320 }}
            placeholder="Folder name (e.g. PvP, SMP, Modpacks)..."
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            autoFocus
          />
          <button type="submit" className="ec-btn ec-btn-sm ec-btn-primary">
            Create Folder
          </button>
          <button
            type="button"
            className="ec-btn ec-btn-sm"
            onClick={() => {
              setShowFolderForm(false);
              setNewFolderName('');
            }}
          >
            Cancel
          </button>
        </form>
      )}

      {/* Filter Tabs + Search Row */}
      <div className="row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div className="ec-tabs" role="tablist" aria-label="Filter profiles">
          <button
            type="button"
            role="tab"
            aria-selected={activeFolderFilter === 'all'}
            className={`ec-tab ${activeFolderFilter === 'all' ? 'active' : ''}`}
            onClick={() => setActiveFolderFilter('all')}
          >
            All <span className="ec-tab-count">{profiles.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeFolderFilter === 'favorites'}
            className={`ec-tab ${activeFolderFilter === 'favorites' ? 'active' : ''}`}
            onClick={() => setActiveFolderFilter('favorites')}
          >
            Pinned <span className="ec-tab-count">{pinnedCount}</span>
          </button>
          {folders.map((folder) => {
            const count = profiles.filter((p) => p.folderId === folder.id).length;
            const active = activeFolderFilter === folder.id;
            return (
              <button
                key={folder.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`ec-tab ${active ? 'active' : ''}`}
                onClick={() => setActiveFolderFilter(folder.id)}
              >
                <Folder size={13} aria-hidden="true" />
                <span>{folder.name}</span>
                <span className="ec-tab-count">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="row" style={{ gap: 8, flex: '1 1 220px', justifyContent: 'flex-end' }}>
          {activeFolderObj && (
            <button
              type="button"
              className="ec-btn ec-btn-sm ec-btn-danger"
              onClick={() => void handleDeleteFolder(activeFolderObj)}
              title={`Delete folder ${activeFolderObj.name}`}
            >
              <Trash2 size={13} aria-hidden="true" /> Delete Folder
            </button>
          )}
          <div className="ec-search-wrap" style={{ flex: '1 1 200px', maxWidth: 320 }}>
            <Search size={14} className="ec-search-icon" aria-hidden="true" />
            <input
              className="ec-search-input"
              aria-label="Search profiles"
              placeholder="Search profiles..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Profiles Grid */}
      {visibleProfiles.length === 0 ? (
        <div className="ec-panel stack" style={{ alignItems: 'center', padding: '40px 20px', gap: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>No profiles match this view</div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {searchQuery
              ? 'Try clearing your search query or switching to All profiles.'
              : 'Create a new Minecraft profile or import an existing modpack.'}
          </div>
          <div className="row" style={{ gap: 8, marginTop: 4 }}>
            {searchQuery && (
              <button type="button" className="ec-btn ec-btn-sm" onClick={() => setSearchQuery('')}>
                Clear Search
              </button>
            )}
            <button
              type="button"
              className="ec-btn ec-btn-sm ec-btn-play"
              onClick={() => setEditorTarget(null)}
            >
              <Plus size={14} aria-hidden="true" /> Create Profile
            </button>
          </div>
        </div>
      ) : (
        <div className="ec-profiles-grid">
          {visibleProfiles.map((profile, idx) => {
            const selected = inspectedProfile?.id === profile.id;
            const activeMods = profile.installedContent.filter(
              (i) => i.contentType === 'mod' && i.enabled
            ).length;

            return (
              <article
                key={profile.id}
                className={`ec-profile-card ${selected ? 'is-selected' : ''}`}
              >
                {/* Banner Strip */}
                <div
                  onClick={() => onSelectProfile(profile.id)}
                  style={{
                    height: 82,
                    cursor: 'pointer',
                    position: 'relative',
                    padding: '10px 12px',
                    background: profile.bannerDataUrl
                      ? `linear-gradient(180deg, rgba(10,9,11,0.18) 0%, rgba(16,12,14,0.92) 100%), url(${profile.bannerDataUrl}) center/cover`
                      : 'linear-gradient(135deg, #270e13 0%, #161114 60%, #0f0d10 100%)',
                    borderBottom: '1px solid var(--ec-border-subtle)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                  }}
                >
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 9,
                      background: 'rgba(12, 10, 12, 0.85)',
                      border: '1px solid var(--ec-border-default)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                    }}
                  >
                    {profile.iconDataUrl ? (
                      <img
                        src={profile.iconDataUrl}
                        alt=""
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <Flame size={19} color="var(--accent-hover)" aria-hidden="true" />
                    )}
                  </div>

                  <button
                    type="button"
                    className="ec-btn ec-btn-icon"
                    title={profile.favorite ? 'Unpin profile' : 'Pin profile'}
                    aria-label={profile.favorite ? `Unpin ${profile.name}` : `Pin ${profile.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void window.ember.profiles
                        .update({ id: profile.id, favorite: !profile.favorite })
                        .then(onRefreshProfiles);
                    }}
                    style={{
                      background: 'rgba(12, 10, 12, 0.72)',
                      borderColor: profile.favorite
                        ? 'rgba(245, 158, 11, 0.55)'
                        : 'var(--ec-border-default)',
                    }}
                  >
                    <Star
                      size={14}
                      fill={profile.favorite ? '#f59e0b' : 'none'}
                      color={profile.favorite ? '#f59e0b' : 'currentColor'}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {/* Card Body */}
                <div
                  style={{ padding: '13px 14px 14px', flex: 1 }}
                  className="stack"
                  onClick={() => onSelectProfile(profile.id)}
                >
                  <div style={{ cursor: 'pointer' }}>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 15.5,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {profile.name}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                      <span style={{ textTransform: 'capitalize' }}>{profile.loader}</span>{' '}
                      {profile.minecraftVersion}
                      {profile.loaderVersion ? ` (${profile.loaderVersion})` : ''} • {activeMods}{' '}
                      mods
                    </div>
                  </div>

                  {profile.description && (
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--text-muted)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {profile.description}
                    </div>
                  )}

                  {/* Primary Green Play + Edit Row */}
                  <div className="row" style={{ gap: 8, marginTop: 'auto', paddingTop: 4 }}>
                    <button
                      type="button"
                      className="ec-btn ec-btn-play"
                      style={{ flex: 1 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onLaunchProfile(profile.id);
                      }}
                    >
                      <Play size={14} fill="currentColor" aria-hidden="true" />
                      Play now
                    </button>
                    <button
                      type="button"
                      className="ec-btn ec-btn-icon"
                      title="Edit profile settings"
                      aria-label={`Edit ${profile.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditorTarget(profile);
                      }}
                    >
                      <Edit3 size={14} aria-hidden="true" />
                    </button>
                  </div>

                  {/* Footer Metadata + Secondary Actions */}
                  <div
                    className="row-between"
                    style={{
                      paddingTop: 8,
                      borderTop: '1px solid var(--ec-border-subtle)',
                      gap: 6,
                    }}
                  >
                    <span
                      className="row"
                      style={{ gap: 4, fontSize: 11.5, color: 'var(--text-muted)' }}
                    >
                      <Clock size={11} aria-hidden="true" />
                      {formatLastPlayed(profile.lastPlayedAt)}
                    </span>

                    <div className="row" style={{ gap: 4 }}>
                      <button
                        type="button"
                        className="ec-btn ec-btn-sm"
                        style={{ padding: '4px 6px' }}
                        title="Duplicate profile"
                        aria-label={`Duplicate ${profile.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDuplicate(profile);
                        }}
                      >
                        <Copy size={12} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="ec-btn ec-btn-sm"
                        style={{ padding: '4px 6px' }}
                        title="Export / Backup .zip"
                        aria-label={`Backup ${profile.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleBackup(profile);
                        }}
                      >
                        <Archive size={12} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="ec-btn ec-btn-sm"
                        style={{ padding: '4px 6px' }}
                        title="Move up"
                        aria-label={`Move ${profile.name} up`}
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleMoveProfileOrder(profile.id, -1);
                        }}
                      >
                        <ArrowUp size={12} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="ec-btn ec-btn-sm"
                        style={{ padding: '4px 6px' }}
                        title="Move down"
                        aria-label={`Move ${profile.name} down`}
                        disabled={idx === visibleProfiles.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleMoveProfileOrder(profile.id, 1);
                        }}
                      >
                        <ArrowDown size={12} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="ec-btn ec-btn-sm ec-btn-danger"
                        style={{ padding: '4px 6px' }}
                        title="Delete profile"
                        aria-label={`Delete ${profile.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(profile);
                        }}
                      >
                        <Trash2 size={12} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Selected Profile Inspector */}
      {inspectedProfile && (
        <section className="ec-panel stack" style={{ gap: 14 }} aria-label="Selected Profile Details">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div className="ec-section-title" style={{ marginBottom: 3 }}>
                Selected Instance
              </div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{inspectedProfile.name}</h2>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
                <code>{inspectedProfile.gameDirectory}</code>
              </div>
            </div>

            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <div className="ec-tabs">
                <button
                  type="button"
                  className={`ec-tab ${detailTab === 'content' ? 'active' : ''}`}
                  onClick={() => setDetailTab('content')}
                >
                  Installed Content
                  <span className="ec-tab-count">{inspectedProfile.installedContent.length}</span>
                </button>
                <button
                  type="button"
                  className={`ec-tab ${detailTab === 'ingame' ? 'active' : ''}`}
                  onClick={() => setDetailTab('ingame')}
                >
                  <Sliders size={13} aria-hidden="true" />
                  Ember HUD & Modules
                </button>
              </div>

              <button
                type="button"
                className="ec-btn ec-btn-sm"
                onClick={() => void window.ember.system.openPath(inspectedProfile.gameDirectory)}
              >
                <FolderOpen size={13} aria-hidden="true" /> Open Folder
              </button>
              {emberModStatus?.compatible && inspectedProfile.emberModEnabled && (
                <button
                  type="button"
                  className="ec-btn ec-btn-sm"
                  disabled={repairingEmberMod}
                  onClick={() => void handleRepairEmberFiles(inspectedProfile.id)}
                  title="Re-verify SHA-256 and reinstall Ember-managed mod files for this profile"
                >
                  <Wrench size={13} aria-hidden="true" />
                  {repairingEmberMod ? 'Preparing Ember Client...' : 'Repair Ember Files'}
                </button>
              )}
            </div>
          </div>

          {emberModStatus && emberModStatus.state !== 'disabled' && (
            <div
              className={`banner ${
                emberModStatus.state === 'ready'
                  ? 'banner-success'
                  : emberModStatus.state === 'corrupted'
                    ? 'banner-danger'
                    : 'banner-warning'
              }`}
            >
              <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <div className="row-between" style={{ flex: 1, flexWrap: 'wrap', gap: 8 }}>
                <span>{emberModStatus.message}</span>
                {emberModStatus.compatible && emberModStatus.state !== 'ready' && (
                  <button
                    type="button"
                    className="ec-btn ec-btn-sm ec-btn-primary"
                    disabled={repairingEmberMod}
                    onClick={() => void handleRepairEmberFiles(inspectedProfile.id)}
                  >
                    <Wrench size={12} aria-hidden="true" />
                    {repairingEmberMod ? 'Preparing...' : 'Install / Repair Now'}
                  </button>
                )}
              </div>
            </div>
          )}

          {detailTab === 'content' ? (
            <div className="stack" style={{ gap: 10 }}>
              <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Toggle, update, or remove installed mods, resource packs, shaders, and datapacks.
                </span>
                <button
                  type="button"
                  className="ec-btn ec-btn-sm"
                  disabled={checkingUpdates}
                  onClick={() => void handleCheckUpdates(inspectedProfile.id)}
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  {checkingUpdates ? 'Checking...' : 'Check for Updates'}
                </button>
              </div>

              {inspectedProfile.installedContent.length === 0 ? (
                <div className="banner">
                  No mods or packs installed in this profile yet. Open <strong>Mods & Modpacks</strong>{' '}
                  to install compatible content from Modrinth or CurseForge.
                </div>
              ) : (
                <div className="stack" style={{ gap: 6 }}>
                  {inspectedProfile.installedContent.map((item) => (
                    <div
                      key={item.id}
                      className="ec-surface row-between"
                      style={{
                        padding: '10px 13px',
                        opacity: item.enabled ? 1 : 0.6,
                        flexWrap: 'wrap',
                        gap: 8,
                      }}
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
                        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                          <code>{item.fileName}</code>
                          {item.versionNumber ? ` • v${item.versionNumber}` : ''}
                        </div>
                      </div>

                      <div className="row" style={{ gap: 6 }}>
                        {item.updateAvailable && (
                          <button
                            type="button"
                            className="ec-btn ec-btn-sm ec-btn-play"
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
                          className="ec-btn ec-btn-sm"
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
                          className="ec-btn ec-btn-sm ec-btn-danger"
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
        </section>
      )}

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
