import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Boxes,
  Check,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  Flame,
  FolderOpen,
  Layers,
  Mic,
  Play,
  Sliders,
  Square,
  Star,
  Terminal,
  UserCircle2,
  Wrench,
} from 'lucide-react';
import type {
  AppearanceSettings,
  AutoUpdateStatus,
  EmberModProfileStatus,
  GameEdition,
  GameLogEvent,
  LaunchProgressEvent,
  MinecraftAccount,
  NavSection,
  Profile,
} from '../../shared/types';
import { MinecraftAvatar } from '../components/MinecraftAvatar';

interface HomePageProps {
  profiles: Profile[];
  selectedProfile: Profile | null;
  onSelectProfile: (id: string) => void;
  activeAccount: MinecraftAccount | null;
  appearance: AppearanceSettings;
  logoDataUrl: string | null;
  appVersion?: string;
  activeEdition: GameEdition;
  onSwitchEdition: (edition: GameEdition) => void;
  updateStatus: AutoUpdateStatus | null;
  launchProgress: LaunchProgressEvent | null;
  isRunning: boolean;
  logs: GameLogEvent[];
  onPlay: (profileId: string) => void;
  onStop: (profileId: string) => void;
  onNavigate: (section: NavSection) => void;
  onQuickInstallVoiceChat: (profileId: string) => void;
}

function formatRelativeTime(iso: string | null): string {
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

export const HomePage: React.FC<HomePageProps> = ({
  profiles,
  selectedProfile,
  onSelectProfile,
  activeAccount,
  appearance,
  logoDataUrl,
  appVersion,
  activeEdition,
  onSwitchEdition,
  updateStatus,
  launchProgress,
  isRunning,
  logs,
  onPlay,
  onStop,
  onNavigate,
  onQuickInstallVoiceChat,
}) => {
  const [showConsole, setShowConsole] = useState(false);
  const [modStatus, setModStatus] = useState<EmberModProfileStatus | null>(null);
  const [preparingMod, setPreparingMod] = useState(false);
  const [modError, setModError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setModError(null);
    if (!selectedProfile) {
      setModStatus(null);
      return;
    }

    const syncSelectedProfileMod = async () => {
      try {
        const st = await window.ember.emberMod.getStatus(selectedProfile.id);
        if (!active) return;
        setModStatus(st);
        if (st.compatible && st.emberModEnabled && (st.state === 'needs-install' || st.state === 'outdated')) {
          setPreparingMod(true);
          try {
            const res = await window.ember.emberMod.ensure(selectedProfile.id);
            if (active) setModStatus(res.status);
          } catch (err) {
            if (active) setModError(err instanceof Error ? err.message : String(err));
          } finally {
            if (active) setPreparingMod(false);
          }
        }
      } catch (err) {
        if (active) setModError(err instanceof Error ? err.message : String(err));
      }
    };

    void syncSelectedProfileMod();
    return () => {
      active = false;
    };
  }, [selectedProfile?.id, selectedProfile?.minecraftVersion, selectedProfile?.loader, selectedProfile?.emberModEnabled]);

  const handleRepairEmberMod = async () => {
    if (!selectedProfile || preparingMod) return;
    setPreparingMod(true);
    setModError(null);
    try {
      const res = await window.ember.emberMod.repair(selectedProfile.id);
      setModStatus(res.status);
    } catch (err) {
      setModError(err instanceof Error ? err.message : String(err));
    } finally {
      setPreparingMod(false);
    }
  };

  const modCount = selectedProfile
    ? selectedProfile.installedContent.filter((i) => i.contentType === 'mod' && i.enabled).length
    : 0;

  const isLaunching = Boolean(
    launchProgress &&
      launchProgress.profileId === selectedProfile?.id &&
      !['exited', 'crashed', 'error', 'running'].includes(launchProgress.stage)
  );

  const hasSimpleVoiceChat = selectedProfile?.installedContent.some(
    (i) =>
      i.name.toLowerCase().includes('voice chat') || i.fileName.toLowerCase().includes('voicechat')
  );

  const recentProfiles = useMemo(() => {
    return [...profiles].sort((a, b) => {
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
      return Date.parse(b.lastPlayedAt ?? '0') - Date.parse(a.lastPlayedAt ?? '0');
    });
  }, [profiles]);

  return (
    <div className="ec-page">
      {/* Top Ember Client Brand Bar */}
      <div className="ec-page-header" style={{ alignItems: 'center' }}>
        <div className="row" style={{ gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: '#110a0c',
              border: '1px solid var(--ec-border-default)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              flexShrink: 0,
            }}
          >
            {logoDataUrl ? (
              <img
                src={logoDataUrl}
                alt="Ember Client"
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            ) : (
              <Flame size={20} color="var(--accent-hover)" aria-hidden="true" />
            )}
          </div>
          <div>
            <div className="row" style={{ gap: 8 }}>
              <h1 className="ec-page-title" style={{ fontSize: 21 }}>
                Ember Client
              </h1>
              {appVersion && <span className="badge">v{appVersion}</span>}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Minecraft: Java Edition launcher & modular client
            </div>
          </div>
        </div>

        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div className="ec-edition-switch" role="group" aria-label="Switch Minecraft Edition">
            <button
              type="button"
              className={`ec-edition-btn ${activeEdition === 'java' ? 'active' : ''}`}
              onClick={() => onSwitchEdition('java')}
              aria-pressed={activeEdition === 'java'}
            >
              Java {activeEdition === 'java' && <Check size={12} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className={`ec-edition-btn ${activeEdition === 'bedrock' ? 'active' : ''}`}
              onClick={() => onSwitchEdition('bedrock')}
              aria-pressed={activeEdition === 'bedrock'}
            >
              Bedrock {activeEdition === 'bedrock' && <Check size={12} aria-hidden="true" />}
            </button>
          </div>

          <button
            type="button"
            className="ec-btn ec-btn-sm"
            onClick={() => onNavigate('accounts')}
            title={
              activeAccount
                ? `Signed in as ${activeAccount.username}`
                : 'Sign in with Microsoft Account'
            }
          >
            {activeAccount ? (
              <>
                <MinecraftAvatar
                  uuid={activeAccount.id}
                  username={activeAccount.username}
                  skinUrl={activeAccount.skinUrl}
                  size={20}
                  borderRadius={4}
                />
                <span>{activeAccount.username}</span>
              </>
            ) : (
              <>
                <UserCircle2 size={15} aria-hidden="true" />
                <span>Sign In</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Hero Selected Profile Launch Card */}
      <section className="ec-home-hero" aria-label="Selected Profile Launch Panel">
        <div
          style={{
            padding: '22px 24px 18px',
            background: selectedProfile?.bannerDataUrl
              ? `linear-gradient(180deg, rgba(11,10,12,0.52) 0%, rgba(16,12,14,0.92) 100%), url(${selectedProfile.bannerDataUrl}) center/cover`
              : undefined,
            borderBottom: '1px solid var(--ec-border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 18,
            flexWrap: 'wrap',
          }}
        >
          <div className="row" style={{ gap: 16, minWidth: 0, flex: '1 1 320px' }}>
            <div
              style={{
                width: 60,
                height: 60,
                borderRadius: 13,
                background: '#0f0a0c',
                border: '1px solid var(--ec-border-default)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                flexShrink: 0,
              }}
            >
              {selectedProfile?.iconDataUrl ? (
                <img
                  src={selectedProfile.iconDataUrl}
                  alt=""
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <Flame size={28} color="var(--accent-hover)" aria-hidden="true" />
              )}
            </div>

            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.09em',
                  color: 'var(--text-muted)',
                  marginBottom: 3,
                }}
              >
                Active Java Profile
              </div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>
                  {selectedProfile ? selectedProfile.name : 'No Profile Selected'}
                </h2>
                {selectedProfile?.favorite && (
                  <span className="badge badge-accent">
                    <Star size={10} fill="currentColor" aria-hidden="true" /> Pinned
                  </span>
                )}
                {isRunning && <span className="badge badge-success">Running</span>}
              </div>

              {selectedProfile && (
                <div className="row" style={{ marginTop: 8, flexWrap: 'wrap', gap: 6 }}>
                  <span className="badge">Minecraft {selectedProfile.minecraftVersion}</span>
                  <span className="badge badge-accent" style={{ textTransform: 'capitalize' }}>
                    {selectedProfile.loader}
                    {selectedProfile.loaderVersion ? ` ${selectedProfile.loaderVersion}` : ''}
                  </span>
                  <span className="badge">{modCount} Active Mods</span>
                  <span className="badge">Java {selectedProfile.requiredJavaMajor}+</span>
                  <span className="badge">
                    <Clock size={10} aria-hidden="true" />{' '}
                    {formatRelativeTime(selectedProfile.lastPlayedAt)}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="row" style={{ gap: 10, flexWrap: 'wrap', flexShrink: 0 }}>
            {selectedProfile && (
              <button
                type="button"
                className="ec-btn"
                onClick={() => void window.ember.system.openPath(selectedProfile.gameDirectory)}
                title="Open isolated profile folder"
              >
                <FolderOpen size={15} aria-hidden="true" />
                Folder
              </button>
            )}

            {selectedProfile && (isRunning || isLaunching) ? (
              <button
                type="button"
                className="ec-btn ec-btn-danger ec-btn-play-lg"
                onClick={() => onStop(selectedProfile.id)}
              >
                <Square size={16} fill="currentColor" aria-hidden="true" />
                {isLaunching ? 'Cancel Launch' : 'Stop Game'}
              </button>
            ) : (
              <button
                type="button"
                className="ec-btn ec-btn-play ec-btn-play-lg"
                disabled={!selectedProfile}
                onClick={() => selectedProfile && onPlay(selectedProfile.id)}
              >
                <Play size={18} fill="currentColor" aria-hidden="true" />
                Play Now
              </button>
            )}
          </div>
        </div>

        {/* Quick Profile Selector & Launch Telemetry Strip */}
        <div style={{ padding: '14px 24px 18px' }} className="stack">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div className="row" style={{ flex: '1 1 260px', gap: 10 }}>
              <label
                htmlFor="home-profile-select"
                style={{
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  whiteSpace: 'nowrap',
                }}
              >
                Profile:
              </label>
              <select
                id="home-profile-select"
                className="select"
                style={{ maxWidth: 340 }}
                value={selectedProfile?.id ?? ''}
                onChange={(e) => onSelectProfile(e.target.value)}
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.minecraftVersion} • {p.loader})
                  </option>
                ))}
              </select>
            </div>

            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="ec-btn ec-btn-sm"
                onClick={() => setShowConsole((v) => !v)}
              >
                <Terminal size={13} aria-hidden="true" />
                {showConsole ? 'Hide Console' : `Console (${logs.length})`}
              </button>
              <button
                type="button"
                className="ec-btn ec-btn-sm"
                onClick={() => onNavigate('mods')}
              >
                <Boxes size={13} aria-hidden="true" />
                Add Mods
              </button>
            </div>
          </div>

          {preparingMod && (
            <div className="banner">
              <Wrench size={15} color="var(--accent-hover)" style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <span>
                <strong>Preparing Ember Client...</strong> Installing and verifying Ember mod files for{' '}
                {selectedProfile?.name}.
              </span>
            </div>
          )}

          {!preparingMod && modError && (
            <div className="banner banner-danger">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <div className="row-between" style={{ flex: 1, flexWrap: 'wrap', gap: 8 }}>
                <span>
                  <strong>Ember Client mod verification failed:</strong> {modError}
                </span>
                <button
                  type="button"
                  className="ec-btn ec-btn-sm ec-btn-primary"
                  onClick={() => void handleRepairEmberMod()}
                >
                  <Wrench size={13} aria-hidden="true" /> Retry / Repair
                </button>
              </div>
            </div>
          )}

          {!preparingMod && !modError && modStatus && (modStatus.state === 'unsupported' || modStatus.state === 'corrupted') && (
            <div className={`banner ${modStatus.state === 'corrupted' ? 'banner-danger' : 'banner-warning'}`}>
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <div className="row-between" style={{ flex: 1, flexWrap: 'wrap', gap: 8 }}>
                <span>{modStatus.message}</span>
                {modStatus.state === 'corrupted' ? (
                  <button
                    type="button"
                    className="ec-btn ec-btn-sm ec-btn-primary"
                    onClick={() => void handleRepairEmberMod()}
                  >
                    <Wrench size={13} aria-hidden="true" /> Repair Ember Files
                  </button>
                ) : (
                  <button
                    type="button"
                    className="ec-btn ec-btn-sm"
                    onClick={() => onNavigate('profiles')}
                  >
                    Manage Profiles
                  </button>
                )}
              </div>
            </div>
          )}

          {!activeAccount && (
            <div className="banner banner-warning">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <div className="row-between" style={{ flex: 1, flexWrap: 'wrap', gap: 8 }}>
                <span>
                  Sign in with your Microsoft account owning Minecraft: Java Edition before
                  launching.
                </span>
                <button
                  type="button"
                  className="ec-btn ec-btn-sm ec-btn-primary"
                  onClick={() => onNavigate('accounts')}
                >
                  Sign In
                </button>
              </div>
            </div>
          )}

          {launchProgress && launchProgress.profileId === selectedProfile?.id && (
            <div className="ec-surface stack" style={{ gap: 8 }}>
              <div className="row-between" style={{ fontSize: 12.5 }}>
                <span style={{ fontWeight: 600 }}>{launchProgress.message}</span>
                <span
                  className={`badge ${
                    launchProgress.stage === 'error' || launchProgress.stage === 'crashed'
                      ? 'badge-danger'
                      : launchProgress.stage === 'running'
                        ? 'badge-success'
                        : 'badge-accent'
                  }`}
                >
                  {launchProgress.stage === 'error' || launchProgress.stage === 'crashed'
                    ? launchProgress.stage.toUpperCase()
                    : `${launchProgress.percent}%`}
                </span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${Math.max(4, Math.min(100, launchProgress.percent))}%` }}
                />
              </div>
            </div>
          )}

          {showConsole && (
            <div className="console-box">
              {logs.length === 0
                ? 'Launch a profile to inspect live Minecraft & loader output here.'
                : logs
                    .slice(-120)
                    .map((l) => `[${l.stream}] ${l.line}`)
                    .join('\n')}
            </div>
          )}
        </div>
      </section>

      {/* Main 2-Column Home Grid */}
      <div className="ec-home-grid">
        {/* Left Column: Last Played & Pinned Profiles */}
        <div className="stack" style={{ gap: 14 }}>
          {appearance.homeCards.recentProfiles && (
            <section className="ec-panel stack" style={{ gap: 12 }} aria-label="Recent Profiles">
              <div className="row-between">
                <div>
                  <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>
                    Last Played & Pinned Profiles
                  </h2>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Select a profile or launch directly
                  </div>
                </div>
                <span className="badge">{profiles.length} Total</span>
              </div>

              {recentProfiles.length === 0 ? (
                <div className="ec-surface" style={{ textAlign: 'center', padding: 22 }}>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 10 }}>
                    No Java profiles created yet.
                  </div>
                  <button
                    type="button"
                    className="ec-btn ec-btn-sm ec-btn-primary"
                    onClick={() => onNavigate('profiles')}
                  >
                    Create Profile
                  </button>
                </div>
              ) : (
                <div className="stack" style={{ gap: 8 }}>
                  {recentProfiles.slice(0, 5).map((p) => {
                    const isSel = p.id === selectedProfile?.id;
                    const pMods = p.installedContent.filter(
                      (i) => i.contentType === 'mod' && i.enabled
                    ).length;
                    return (
                      <div
                        key={p.id}
                        className={`ec-profile-row ${isSel ? 'is-selected' : ''}`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectProfile(p.id)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                            flex: 1,
                            minWidth: 0,
                            background: 'transparent',
                            border: 'none',
                            padding: 0,
                            color: 'inherit',
                            textAlign: 'left',
                            cursor: 'pointer',
                          }}
                        >
                          <div
                            style={{
                              width: 40,
                              height: 40,
                              borderRadius: 9,
                              background: '#110a0c',
                              border: '1px solid var(--ec-border-default)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              overflow: 'hidden',
                              flexShrink: 0,
                            }}
                          >
                            {p.iconDataUrl ? (
                              <img
                                src={p.iconDataUrl}
                                alt=""
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              />
                            ) : (
                              <Flame size={18} color="var(--accent-hover)" aria-hidden="true" />
                            )}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div className="row" style={{ gap: 6 }}>
                              <span
                                style={{
                                  fontWeight: 700,
                                  fontSize: 14,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {p.name}
                              </span>
                              {p.favorite && (
                                <Star
                                  size={12}
                                  fill="#f59e0b"
                                  color="#f59e0b"
                                  aria-label="Pinned"
                                />
                              )}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                              <span style={{ textTransform: 'capitalize' }}>{p.loader}</span>{' '}
                              {p.minecraftVersion} • {pMods} mods •{' '}
                              {formatRelativeTime(p.lastPlayedAt)}
                            </div>
                          </div>
                        </button>

                        <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="ec-btn ec-btn-sm ec-btn-play"
                            onClick={() => onPlay(p.id)}
                            title={`Play ${p.name}`}
                          >
                            <Play size={12} fill="currentColor" aria-hidden="true" />
                            Play
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Bottom Quick Action Bar */}
              <div className="ec-setting-grid-2" style={{ paddingTop: 4 }}>
                <button
                  type="button"
                  className="ec-btn"
                  style={{ width: '100%' }}
                  onClick={() => onNavigate('profiles')}
                >
                  <Layers size={14} aria-hidden="true" />
                  Manage All Profiles
                </button>
                <button
                  type="button"
                  className="ec-btn"
                  style={{ width: '100%' }}
                  onClick={() => onNavigate('mods')}
                >
                  <Boxes size={14} aria-hidden="true" />
                  Add Mods
                </button>
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Real Launcher Status, Runtime, Modules & Voice Chat */}
        <div className="stack" style={{ gap: 14 }}>
          {/* Real Auto-Updater / Launcher Version Card */}
          <section className="ec-panel stack" style={{ gap: 10 }} aria-label="Launcher Status">
            <div className="row-between">
              <div className="row" style={{ gap: 8 }}>
                <Download size={15} color="var(--accent-hover)" aria-hidden="true" />
                <strong style={{ fontSize: 14 }}>Launcher Updates</strong>
              </div>
              <span
                className={`badge ${
                  updateStatus?.phase === 'error'
                    ? 'badge-danger'
                    : updateStatus &&
                        (updateStatus.phase === 'downloading' ||
                          updateStatus.phase === 'waiting-for-game-exit' ||
                          updateStatus.phase === 'installing' ||
                          updateStatus.phase === 'available-manual')
                      ? 'badge-accent'
                      : 'badge-success'
                }`}
              >
                {updateStatus &&
                (updateStatus.phase === 'downloading' ||
                  updateStatus.phase === 'waiting-for-game-exit' ||
                  updateStatus.phase === 'installing' ||
                  updateStatus.phase === 'available-manual')
                  ? `v${updateStatus.latestVersion ?? 'latest'} Ready`
                  : `v${appVersion ?? '0.1.0'} Current`}
              </span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              {updateStatus && updateStatus.phase !== 'idle'
                ? updateStatus.message
                : 'Ember Client checks GitHub Releases automatically and updates cleanly when no Ember instance is running.'}
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button
                type="button"
                className="ec-btn ec-btn-sm"
                onClick={() => onNavigate('settings')}
              >
                Update Settings
              </button>
            </div>
          </section>

          {appearance.homeCards.quickStats && selectedProfile && (
            <section className="ec-panel stack" style={{ gap: 10 }}>
              <div className="row-between">
                <div className="row" style={{ gap: 8 }}>
                  <Cpu size={15} color="var(--accent-hover)" aria-hidden="true" />
                  <strong style={{ fontSize: 14 }}>Profile Isolation & Runtime</strong>
                </div>
                <span className="badge badge-success">
                  {selectedProfile.isolated ? 'Isolated' : 'Shared'}
                </span>
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  wordBreak: 'break-all',
                }}
              >
                <code>{selectedProfile.gameDirectory}</code>
              </div>
              <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                <span className="badge">Java {selectedProfile.requiredJavaMajor}+</span>
                <span
                  className={`badge ${
                    modStatus?.state === 'ready'
                      ? 'badge-success'
                      : modStatus?.state === 'unsupported' || modStatus?.state === 'corrupted'
                        ? 'badge-warning'
                        : ''
                  }`}
                >
                  Ember Mod:{' '}
                  {preparingMod
                    ? 'Preparing...'
                    : modStatus?.state === 'ready'
                      ? `v${modStatus.matchedEntry?.modVersion ?? '1.0.0'} Verified`
                      : modStatus?.state === 'disabled'
                        ? 'Disabled'
                        : modStatus?.state === 'unsupported'
                          ? 'Unsupported'
                          : modStatus?.state === 'corrupted'
                            ? 'Needs Repair'
                            : 'Pending'}
                </span>
                {modStatus?.compatible && selectedProfile.emberModEnabled && (
                  <button
                    type="button"
                    className="ec-btn ec-btn-sm"
                    disabled={preparingMod}
                    onClick={() => void handleRepairEmberMod()}
                    title="Re-verify and reinstall Ember-managed mod files for this profile"
                  >
                    <Wrench size={12} aria-hidden="true" />
                    {preparingMod ? 'Preparing...' : 'Repair Ember Files'}
                  </button>
                )}
              </div>
            </section>
          )}

          {appearance.homeCards.clientModules && selectedProfile && (
            <section className="ec-panel stack" style={{ gap: 10 }}>
              <div className="row-between">
                <div className="row" style={{ gap: 8 }}>
                  <Sliders size={15} color="var(--accent-hover)" aria-hidden="true" />
                  <strong style={{ fontSize: 14 }}>In-Game Ember Modules</strong>
                </div>
                <button
                  type="button"
                  className="ec-btn ec-btn-sm"
                  onClick={() => onNavigate('profiles')}
                >
                  Configure
                </button>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                Fair-play client modules saved per profile (FPS, Keystrokes, CPS, Coordinates, Armor
                & Status, Smooth Zoom, Waypoints, Ember Capes).
              </div>
            </section>
          )}

          {appearance.homeCards.voiceChatTip && selectedProfile && (
            <section className="ec-panel stack" style={{ gap: 10 }}>
              <div className="row-between">
                <div className="row" style={{ gap: 8 }}>
                  <Mic size={15} color="var(--accent-hover)" aria-hidden="true" />
                  <strong style={{ fontSize: 14 }}>Proximity Voice Chat</strong>
                </div>
                {hasSimpleVoiceChat ? (
                  <span className="badge badge-success">
                    <CheckCircle2 size={12} aria-hidden="true" /> Installed
                  </span>
                ) : (
                  <span className="badge">Optional Mod</span>
                )}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                Uses the open-source <strong>Simple Voice Chat</strong> mod from Modrinth (requires
                servers to run Simple Voice Chat as well).
              </div>
              {!hasSimpleVoiceChat && (
                <div>
                  <button
                    type="button"
                    className="ec-btn ec-btn-sm"
                    disabled={selectedProfile.loader === 'vanilla'}
                    onClick={() => onQuickInstallVoiceChat(selectedProfile.id)}
                  >
                    <Mic size={13} aria-hidden="true" />
                    {selectedProfile.loader === 'vanilla'
                      ? 'Requires Fabric / Forge / NeoForge'
                      : 'Browse Simple Voice Chat'}
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
