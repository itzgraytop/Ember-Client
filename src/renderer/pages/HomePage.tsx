import React, { useState } from 'react';
import {
  Boxes,
  CheckCircle2,
  Cpu,
  Flame,
  FolderOpen,
  Mic,
  Play,
  Sliders,
  Square,
  Terminal,
  AlertCircle,
} from 'lucide-react';
import type {
  AppearanceSettings,
  GameLogEvent,
  LaunchProgressEvent,
  MinecraftAccount,
  NavSection,
  Profile,
} from '../../shared/types';

interface HomePageProps {
  profiles: Profile[];
  selectedProfile: Profile | null;
  onSelectProfile: (id: string) => void;
  activeAccount: MinecraftAccount | null;
  appearance: AppearanceSettings;
  launchProgress: LaunchProgressEvent | null;
  isRunning: boolean;
  logs: GameLogEvent[];
  onPlay: (profileId: string) => void;
  onStop: (profileId: string) => void;
  onNavigate: (section: NavSection) => void;
  onQuickInstallVoiceChat: (profileId: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  profiles,
  selectedProfile,
  onSelectProfile,
  activeAccount,
  appearance,
  launchProgress,
  isRunning,
  logs,
  onPlay,
  onStop,
  onNavigate,
  onQuickInstallVoiceChat,
}) => {
  const [showConsole, setShowConsole] = useState(false);

  const modCount = selectedProfile
    ? selectedProfile.installedContent.filter((i) => i.contentType === 'mod' && i.enabled).length
    : 0;

  const isLaunching =
    launchProgress &&
    launchProgress.profileId === selectedProfile?.id &&
    !['exited', 'crashed', 'error', 'running'].includes(launchProgress.stage);

  const hasSimpleVoiceChat = selectedProfile?.installedContent.some(
    (i) => i.name.toLowerCase().includes('voice chat') || i.fileName.toLowerCase().includes('voicechat')
  );

  return (
    <div className="stack" style={{ gap: 18 }}>
      {/* Hero Selected Profile Card */}
      <section
        className="card"
        style={{
          position: 'relative',
          overflow: 'hidden',
          padding: 0,
          borderColor: 'var(--border-strong)',
        }}
      >
        {/* Banner backdrop */}
        <div
          style={{
            height: 126,
            background: selectedProfile?.bannerDataUrl
              ? `linear-gradient(180deg, rgba(9,7,8,0.25), var(--bg-surface)), url(${selectedProfile.bannerDataUrl}) center/cover`
              : 'linear-gradient(135deg, #2d0b10 0%, #14090b 55%, #090708 100%)',
            padding: '18px 22px',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div className="row" style={{ gap: 14, minWidth: 0 }}>
            <div
              style={{
                width: 58,
                height: 58,
                borderRadius: 12,
                background: '#12080a',
                border: '1px solid var(--border-strong)',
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
                <Flame size={28} color="var(--accent-hover)" />
              )}
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>
                  {selectedProfile ? selectedProfile.name : 'No Profile Selected'}
                </h1>
                {selectedProfile?.favorite && <span className="badge badge-accent">Favorite</span>}
              </div>
              {selectedProfile && (
                <div className="row" style={{ marginTop: 6, flexWrap: 'wrap', gap: 6 }}>
                  <span className="badge">Minecraft {selectedProfile.minecraftVersion}</span>
                  <span className="badge badge-accent" style={{ textTransform: 'capitalize' }}>
                    {selectedProfile.loader}
                    {selectedProfile.loaderVersion ? ` ${selectedProfile.loaderVersion}` : ''}
                  </span>
                  <span className="badge">{modCount} Active Mods</span>
                  <span className="badge">Java {selectedProfile.requiredJavaMajor}+</span>
                </div>
              )}
            </div>
          </div>

          <div className="row" style={{ flexShrink: 0 }}>
            {selectedProfile && (
              <button
                type="button"
                className="btn"
                onClick={() => void window.ember.system.openPath(selectedProfile.gameDirectory)}
                title="Open isolated profile folder"
              >
                <FolderOpen size={15} />
                Folder
              </button>
            )}
            {selectedProfile && (isRunning || isLaunching) ? (
              <button
                type="button"
                className="btn btn-danger btn-play"
                onClick={() => onStop(selectedProfile.id)}
              >
                <Square size={17} />
                {isLaunching ? 'Cancel' : 'Stop Game'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-play"
                disabled={!selectedProfile}
                onClick={() => selectedProfile && onPlay(selectedProfile.id)}
              >
                <Play size={18} fill="currentColor" />
                PLAY
              </button>
            )}
          </div>
        </div>

        {/* Profile quick-select strip + launch status */}
        <div style={{ padding: '14px 22px 18px' }} className="stack">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <div className="row" style={{ flex: 1, minWidth: 240 }}>
              <label htmlFor="home-profile-select" style={{ fontSize: 12.5, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                Active Profile:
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

            <div className="row">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowConsole((v) => !v)}
              >
                <Terminal size={13} />
                {showConsole ? 'Hide Console' : `Console (${logs.length})`}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onNavigate('mods')}
              >
                <Boxes size={13} />
                Add Mods
              </button>
            </div>
          </div>

          {!activeAccount && (
            <div className="banner banner-warning">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div className="row-between" style={{ flex: 1, flexWrap: 'wrap' }}>
                <span>
                  Sign in with your legitimate Microsoft account owning Minecraft: Java Edition before launching.
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onNavigate('accounts')}
                >
                  Sign In
                </button>
              </div>
            </div>
          )}

          {launchProgress && launchProgress.profileId === selectedProfile?.id && (
            <div className="card-elevated stack" style={{ gap: 8 }}>
              <div className="row-between" style={{ fontSize: 12.5 }}>
                <span style={{ fontWeight: 600 }}>{launchProgress.message}</span>
                <span className="badge">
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
                    .map((l, idx) => `[${l.stream}] ${l.line}`)
                    .join('\n')}
            </div>
          )}
        </div>
      </section>

      {/* Customizable Home-Screen Cards */}
      <div className="grid-2">
        {appearance.homeCards.quickStats && selectedProfile && (
          <div className="card stack" style={{ gap: 10 }}>
            <div className="row-between">
              <div className="row">
                <Cpu size={16} color="var(--accent-hover)" />
                <strong style={{ fontSize: 14 }}>Profile Isolation & Runtime</strong>
              </div>
              <span className="badge badge-success">
                {selectedProfile.isolated ? 'Isolated Instance' : 'Shared Settings'}
              </span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Game directory: <code>{selectedProfile.gameDirectory}</code>
            </div>
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span className="badge">Required Java: {selectedProfile.requiredJavaMajor}+</span>
              <span className="badge">
                Ember In-Game Module:{' '}
                {selectedProfile.loader === 'fabric'
                  ? selectedProfile.emberModEnabled
                    ? 'Enabled'
                    : 'Disabled'
                  : 'Fabric Only'}
              </span>
            </div>
          </div>
        )}

        {appearance.homeCards.recentProfiles && (
          <div className="card stack" style={{ gap: 10 }}>
            <div className="row-between">
              <strong style={{ fontSize: 14 }}>Quick Switch Profiles</strong>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onNavigate('profiles')}
              >
                Manage All
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {profiles.slice(0, 4).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProfile(p.id)}
                  className="row-between"
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: `1px solid ${
                      p.id === selectedProfile?.id ? 'var(--accent)' : 'var(--border-color)'
                    }`,
                    background:
                      p.id === selectedProfile?.id ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    color: 'var(--text-primary)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: 12.5 }}>{p.name}</span>
                  <span className="badge">
                    {p.minecraftVersion} • {p.loader}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {appearance.homeCards.clientModules && selectedProfile && (
          <div className="card stack" style={{ gap: 10 }}>
            <div className="row-between">
              <div className="row">
                <Sliders size={16} color="var(--accent-hover)" />
                <strong style={{ fontSize: 14 }}>In-Game Ember Client Modules</strong>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onNavigate('profiles')}
              >
                Edit HUD & Modules
              </button>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Client-side, fair-play modules saved per profile (FPS, Keystrokes, CPS, Coordinates,
              Armor & Status, Smooth Zoom, Waypoints, Ember Capes, Safe Performance). Zero cheats or
              server-rule bypasses.
            </div>
          </div>
        )}

        {appearance.homeCards.voiceChatTip && selectedProfile && (
          <div className="card stack" style={{ gap: 10 }}>
            <div className="row-between">
              <div className="row">
                <Mic size={16} color="var(--accent-hover)" />
                <strong style={{ fontSize: 14 }}>Proximity Voice Chat Integration</strong>
              </div>
              {hasSimpleVoiceChat ? (
                <span className="badge badge-success">
                  <CheckCircle2 size={12} /> Installed
                </span>
              ) : (
                <span className="badge">Optional Mod</span>
              )}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Ember Client integrates the trusted open-source <strong>Simple Voice Chat</strong> mod
              from Modrinth rather than an insecure custom transport. Voice chat requires the server
              and other players to also run Simple Voice Chat.
            </div>
            {!hasSimpleVoiceChat && (
              <div>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={selectedProfile.loader === 'vanilla'}
                  onClick={() => onQuickInstallVoiceChat(selectedProfile.id)}
                >
                  <Mic size={13} />
                  {selectedProfile.loader === 'vanilla'
                    ? 'Switch Profile to Fabric/Forge/NeoForge to Install'
                    : 'Browse Simple Voice Chat in Mods'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
