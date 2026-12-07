import React, { useEffect, useState } from 'react';
import {
  Box,
  Boxes,
  Check,
  Download,
  ExternalLink,
  Home,
  KeyRound,
  Layers,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Settings as SettingsIcon,
  Shield,
  ShoppingBag,
  Sparkles,
  Square,
  Tag,
  UserCircle2,
  X,
} from 'lucide-react';
import type {
  AppearanceSettings,
  AppMode,
  AutoUpdateStatus,
  CrashAnalysis,
  DownloadProgressEvent,
  GameEdition,
  GameLogEvent,
  LauncherSettings,
  LaunchProgressEvent,
  MinecraftAccount,
  NavSection,
  Profile,
  ProfileFolder,
  SystemInfo,
} from '../shared/types';
import { THEME_PRESETS, sanitizeAccentColor } from '../shared/defaults';
import { TitleBar } from './components/TitleBar';
import { AppearancePopover } from './components/AppearancePopover';
import { CrashModal } from './components/CrashModal';
import { MinecraftAvatar } from './components/MinecraftAvatar';
import { HomePage } from './pages/HomePage';
import { BedrockHomePage } from './pages/BedrockHomePage';
import { ProfilesPage } from './pages/ProfilesPage';
import { ModsPage } from './pages/ModsPage';
import { StorePage } from './pages/StorePage';
import { LockerPage } from './pages/LockerPage';
import { SocialPage } from './pages/SocialPage';
import { StudioPasswordPage } from './pages/StudioPasswordPage';
import { OwnerStudioPage } from './pages/OwnerStudioPage';
import { BlockbenchModelsPage } from './pages/BlockbenchModelsPage';
import { CapesPage } from './pages/CapesPage';
import { SettingsPage } from './pages/SettingsPage';
import { AccountsPage } from './pages/AccountsPage';

function applyAppearanceToDom(appearance: AppearanceSettings): void {
  const preset = THEME_PRESETS[appearance.preset] ?? THEME_PRESETS['crimson-ember'];
  const accent = sanitizeAccentColor(appearance.accentColor, preset.accent);
  const root = document.documentElement;

  root.style.setProperty('--bg-base', preset.bgBase);
  root.style.setProperty('--bg-surface', preset.bgSurface);
  root.style.setProperty('--bg-elevated', preset.bgElevated);
  root.style.setProperty('--border-color', preset.borderColor);
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-hover', accent);
  root.style.setProperty('--accent-soft', `${accent}29`);
  root.style.setProperty('--ember-glow', preset.emberGlow);
  root.style.setProperty('--ui-scale', String(Math.min(1.2, Math.max(0.85, appearance.uiScale))));
  root.dataset.density = appearance.density;
  root.dataset.reducedEffects = String(appearance.reducedEffects);
}

interface NavGroup {
  label: string;
  items: Array<{ id: NavSection; label: string; icon: React.ReactNode }>;
}

const CLIENT_JAVA_NAV_GROUPS: NavGroup[] = [
  {
    label: 'Play',
    items: [
      { id: 'home', label: 'Home / Play', icon: <Home size={16} aria-hidden="true" /> },
      { id: 'profiles', label: 'Profiles', icon: <Layers size={16} aria-hidden="true" /> },
      { id: 'mods', label: 'Mods & Modpacks', icon: <Boxes size={16} aria-hidden="true" /> },
    ],
  },
  {
    label: 'Cosmetics',
    items: [
      { id: 'store', label: 'Store', icon: <ShoppingBag size={16} aria-hidden="true" /> },
      { id: 'locker', label: 'My Locker', icon: <Sparkles size={16} aria-hidden="true" /> },
    ],
  },
  {
    label: 'Community & App',
    items: [
      { id: 'social', label: 'Social', icon: <MessageSquare size={16} aria-hidden="true" /> },
      { id: 'accounts', label: 'Accounts', icon: <UserCircle2 size={16} aria-hidden="true" /> },
      { id: 'settings', label: 'Settings', icon: <SettingsIcon size={16} aria-hidden="true" /> },
    ],
  },
];

const CLIENT_BEDROCK_NAV_GROUPS: NavGroup[] = [
  {
    label: 'Play',
    items: [{ id: 'home', label: 'Bedrock / Play', icon: <Home size={16} aria-hidden="true" /> }],
  },
  {
    label: 'Cosmetics',
    items: [
      { id: 'store', label: 'Store', icon: <ShoppingBag size={16} aria-hidden="true" /> },
      { id: 'locker', label: 'My Locker', icon: <Sparkles size={16} aria-hidden="true" /> },
    ],
  },
  {
    label: 'Community & App',
    items: [
      { id: 'social', label: 'Social', icon: <MessageSquare size={16} aria-hidden="true" /> },
      { id: 'accounts', label: 'Accounts', icon: <UserCircle2 size={16} aria-hidden="true" /> },
      { id: 'settings', label: 'Settings', icon: <SettingsIcon size={16} aria-hidden="true" /> },
    ],
  },
];

const OWNER_STUDIO_NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
  { id: 'studio', label: 'Cosmetic Shop', icon: <Tag size={16} aria-hidden="true" /> },
  { id: 'models', label: 'Blockbench Models', icon: <Box size={16} aria-hidden="true" /> },
  { id: 'capes', label: 'Direct Capes', icon: <Shield size={16} aria-hidden="true" /> },
];

function detectInitialMode(): AppMode {
  return 'client';
}

export default function App() {
  const [appMode, setAppMode] = useState<AppMode>(detectInitialMode);
  const [nav, setNav] = useState<NavSection>(() =>
    detectInitialMode() === 'studio' ? 'studio' : 'home'
  );
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);

  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [settings, setSettings] = useState<LauncherSettings | null>(null);
  const [accounts, setAccounts] = useState<MinecraftAccount[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [folders, setFolders] = useState<ProfileFolder[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);

  const [runningIds, setRunningIds] = useState<string[]>([]);
  const [launchProgress, setLaunchProgress] = useState<LaunchProgressEvent | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgressEvent | null>(null);
  const [logs, setLogs] = useState<GameLogEvent[]>([]);
  const [activeCrash, setActiveCrash] = useState<CrashAnalysis | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [modsInitialQuery, setModsInitialQuery] = useState<string | undefined>(undefined);
  const [studioUnlocked, setStudioUnlocked] = useState(false);
  const [pendingShopModelId, setPendingShopModelId] = useState<string | null>(null);
  const [updateStatus, setUpdateStatus] = useState<AutoUpdateStatus | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [updatingApp, setUpdatingApp] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(id);
  }, [toast]);

  const refreshProfiles = async () => {
    const list = await window.ember.profiles.list();
    setProfiles(list);
    setSelectedProfileId((prev) =>
      prev && list.some((p) => p.id === prev) ? prev : list[0]?.id ?? null
    );
  };

  const refreshFolders = async () => {
    setFolders(await window.ember.folders.list());
  };

  const refreshAccounts = async () => {
    setAccounts(await window.ember.accounts.list());
  };

  useEffect(() => {
    let mounted = true;
    Promise.all([
      window.ember.system.info(),
      window.ember.system.logoDataUrl(),
      window.ember.window.isMaximized(),
      window.ember.settings.get(),
      window.ember.accounts.list(),
      window.ember.profiles.list(),
      window.ember.folders.list(),
      window.ember.launch.running(),
    ]).then(([sys, logo, max, set, accs, profs, flds, running]) => {
      if (!mounted) return;
      setSystemInfo(sys);
      setAppMode(sys.appMode);
      if (sys.appMode === 'studio') {
        setNav((cur) => (cur === 'home' ? 'studio' : cur));
      }
      setLogoDataUrl(logo);
      setIsMaximized(max);
      setSettings(set);
      applyAppearanceToDom(set.appearance);
      setAccounts(accs);
      setProfiles(profs);
      setFolders(flds);
      setRunningIds(running);

      if (
        set.defaultProfileBehavior === 'specific' &&
        set.defaultProfileId &&
        profs.some((p) => p.id === set.defaultProfileId)
      ) {
        setSelectedProfileId(set.defaultProfileId);
      } else {
        const lastPlayed = [...profs].sort(
          (a, b) => Date.parse(b.lastPlayedAt ?? '0') - Date.parse(a.lastPlayedAt ?? '0')
        )[0];
        setSelectedProfileId(lastPlayed?.id ?? profs[0]?.id ?? null);
      }
    });

    const unsubs = [
      window.ember.window.onMaximizedChange(setIsMaximized),
      window.ember.catalog.onDownloadProgress((evt) => {
        setDownloadProgress(evt);
        if (evt.status === 'completed' || evt.status === 'cancelled') {
          setTimeout(
            () => setDownloadProgress((cur) => (cur?.taskId === evt.taskId ? null : cur)),
            2000
          );
        }
      }),
      window.ember.launch.onProgress((evt) => {
        setLaunchProgress(evt);
        if (evt.stage === 'running') {
          setRunningIds((prev) => (prev.includes(evt.profileId) ? prev : [...prev, evt.profileId]));
        } else if (evt.stage === 'exited' || evt.stage === 'crashed' || evt.stage === 'error') {
          setRunningIds((prev) => prev.filter((id) => id !== evt.profileId));
        }
      }),
      window.ember.launch.onLog((evt) => {
        setLogs((prev) => {
          const next = [...prev, evt];
          return next.length > 350 ? next.slice(-350) : next;
        });
      }),
      window.ember.launch.onCrash((analysis) => {
        setActiveCrash(analysis);
      }),
      window.ember.updater.onStatus((status) => {
        setUpdateStatus(status);
        if (
          status.phase === 'downloading' ||
          status.phase === 'waiting-for-game-exit' ||
          status.phase === 'installing'
        ) {
          setUpdateDismissed(false);
        }
      }),
    ];

    window.ember.updater
      .status()
      .then((status) => {
        if (mounted) setUpdateStatus(status);
      })
      .catch(() => {
        // ignore initial status fetch errors
      });

    return () => {
      mounted = false;
      for (const u of unsubs) u();
    };
  }, []);

  const handleSaveSettings = async (next: LauncherSettings) => {
    const saved = await window.ember.settings.save(next);
    setSettings(saved);
    applyAppearanceToDom(saved.appearance);
  };

  const handleAppearanceChange = (nextAppearance: AppearanceSettings) => {
    if (!settings) return;
    const nextSettings: LauncherSettings = { ...settings, appearance: nextAppearance };
    setSettings(nextSettings);
    applyAppearanceToDom(nextAppearance);
    void window.ember.settings.save(nextSettings);
  };

  const handleLaunchProfile = async (profileId: string) => {
    setSelectedProfileId(profileId);
    setNav('home');
    setLogs([]);
    try {
      await window.ember.launch.start(profileId);
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err));
    }
  };

  const handleStopProfile = async (profileId: string) => {
    await window.ember.launch.stop(profileId);
    setRunningIds((prev) => prev.filter((id) => id !== profileId));
    setLaunchProgress(null);
    notify('Stopped Minecraft process.');
  };

  const activeAccount = accounts.find((a) => a.isActive) ?? accounts[0] ?? null;
  const selectedProfile = profiles.find((p) => p.id === selectedProfileId) ?? profiles[0] ?? null;
  const activeEdition: GameEdition = settings?.activeEdition ?? 'java';
  const showOwnerStudio = studioUnlocked;

  const handleSwitchEdition = (nextEdition: GameEdition) => {
    if (!settings) return;
    const nextSettings: LauncherSettings = { ...settings, activeEdition: nextEdition };
    setSettings(nextSettings);
    void window.ember.settings.save(nextSettings);
    if (nextEdition === 'bedrock' && (nav === 'profiles' || nav === 'mods')) {
      setNav('home');
    }
  };

  const navGroups =
    activeEdition === 'bedrock' ? CLIENT_BEDROCK_NAV_GROUPS : CLIENT_JAVA_NAV_GROUPS;

  const isSelectedProfileRunning = Boolean(
    selectedProfile && runningIds.includes(selectedProfile.id)
  );
  const isSelectedProfileLaunching = Boolean(
    selectedProfile &&
      launchProgress &&
      launchProgress.profileId === selectedProfile.id &&
      !['exited', 'crashed', 'error', 'running'].includes(launchProgress.stage)
  );

  return (
    <div className="app-shell">
      <div className="ember-ambient" aria-hidden="true" />

      <TitleBar
        appMode={appMode}
        activeEdition={activeEdition}
        appVersion={systemInfo?.appVersion}
        logoDataUrl={logoDataUrl}
        isMaximized={isMaximized}
        appearanceOpen={appearanceOpen}
        onToggleAppearance={() => setAppearanceOpen((v) => !v)}
        onMinimize={() => void window.ember.window.minimize()}
        onToggleMaximize={() => void window.ember.window.toggleMaximize()}
        onClose={() => void window.ember.window.close()}
      />

      {appearanceOpen && settings && (
        <AppearancePopover
          appearance={settings.appearance}
          onChange={handleAppearanceChange}
          onClose={() => setAppearanceOpen(false)}
        />
      )}

      <div className="app-body">
        <nav
          className={`ec-sidebar ${sidebarCollapsed ? 'is-collapsed' : ''}`}
          aria-label="Main Navigation"
        >
          <div className="ec-sidebar-top">
            {!sidebarCollapsed && (
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: 'var(--text-muted)',
                  paddingLeft: 6,
                }}
              >
                Edition
              </span>
            )}
            <button
              type="button"
              className="ec-collapse-btn"
              onClick={() => setSidebarCollapsed((v) => !v)}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={sidebarCollapsed ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
              aria-expanded={!sidebarCollapsed}
              style={sidebarCollapsed ? { margin: '0 auto' } : undefined}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
            </button>
          </div>

          {appMode === 'client' && (
            <div style={{ marginBottom: 4 }}>
              {sidebarCollapsed ? (
                <button
                  type="button"
                  className="ec-edition-compact-btn"
                  onClick={() =>
                    handleSwitchEdition(activeEdition === 'java' ? 'bedrock' : 'java')
                  }
                  title={`Active: ${activeEdition === 'java' ? 'Java' : 'Bedrock'} Edition — Click to switch`}
                  aria-label={`Switch Minecraft edition (currently ${activeEdition})`}
                >
                  {activeEdition === 'java' ? 'JAVA' : 'BEDR'}
                </button>
              ) : (
                <div className="ec-edition-switch" role="group" aria-label="Minecraft Edition">
                  <button
                    type="button"
                    className={`ec-edition-btn ${activeEdition === 'java' ? 'active' : ''}`}
                    onClick={() => handleSwitchEdition('java')}
                    aria-pressed={activeEdition === 'java'}
                  >
                    <span>Java</span>
                    {activeEdition === 'java' && <Check size={12} aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    className={`ec-edition-btn ${activeEdition === 'bedrock' ? 'active' : ''}`}
                    onClick={() => handleSwitchEdition('bedrock')}
                    aria-pressed={activeEdition === 'bedrock'}
                  >
                    <span>Bedrock</span>
                    {activeEdition === 'bedrock' && <Check size={12} aria-hidden="true" />}
                  </button>
                </div>
              )}
            </div>
          )}

          {navGroups.map((group, gIdx) => (
            <div key={group.label} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {gIdx > 0 && sidebarCollapsed && <div className="ec-sidebar-divider" />}
              <div className="ec-sidebar-group-label">{group.label}</div>
              {group.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ec-nav-btn ${nav === item.id ? 'active' : ''}`}
                  onClick={() => setNav(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={nav === item.id ? 'page' : undefined}
                >
                  {item.icon}
                  <span className="ec-hide-collapsed">{item.label}</span>
                </button>
              ))}
            </div>
          ))}

          {/* Owner Studio section — preserved untouched in behavior and navigation */}
          <div className="ec-sidebar-divider" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div
              className="ec-sidebar-group-label"
              style={{ color: 'var(--accent-hover)' }}
            >
              Owner Studio
            </div>
            <button
              type="button"
              className={`ec-nav-btn ${nav === 'studio-password' ? 'active' : ''}`}
              onClick={() => setNav('studio-password')}
              title="Studio Password"
              aria-label="Studio Password"
              aria-current={nav === 'studio-password' ? 'page' : undefined}
            >
              <KeyRound size={16} aria-hidden="true" />
              <span className="ec-hide-collapsed">Studio Password</span>
            </button>
            {showOwnerStudio &&
              OWNER_STUDIO_NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ec-nav-btn ${nav === item.id ? 'active' : ''}`}
                  onClick={() => setNav(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={nav === item.id ? 'page' : undefined}
                >
                  {item.icon}
                  <span className="ec-hide-collapsed">{item.label}</span>
                </button>
              ))}
          </div>

          <div className="ec-sidebar-footer">
            <button
              type="button"
              className="account-pill"
              onClick={() => setNav('accounts')}
              title={
                activeAccount
                  ? `${activeAccount.username} — Manage Microsoft Accounts`
                  : 'Sign in with Microsoft Account'
              }
              aria-label={
                activeAccount
                  ? `Signed in as ${activeAccount.username}. Manage accounts`
                  : 'Not signed in. Open Accounts'
              }
              style={sidebarCollapsed ? { justifyContent: 'center', padding: 6 } : undefined}
            >
              <MinecraftAvatar
                uuid={activeAccount?.id}
                username={activeAccount?.username}
                skinUrl={activeAccount?.skinUrl}
                size={30}
                borderRadius={6}
              />
              <div className="ec-hide-collapsed" style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: 12.5,
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {activeAccount ? activeAccount.username : 'Not Signed In'}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  {activeAccount ? 'Microsoft Account' : 'Click to sign in'}
                </div>
              </div>
            </button>

            {appMode === 'client' && activeEdition === 'java' && (
              <button
                type="button"
                className={`ec-btn ${
                  isSelectedProfileRunning || isSelectedProfileLaunching
                    ? 'ec-btn-danger'
                    : 'ec-btn-play'
                }`}
                disabled={!selectedProfile}
                onClick={() => {
                  if (!selectedProfile) return;
                  if (isSelectedProfileRunning || isSelectedProfileLaunching) {
                    void handleStopProfile(selectedProfile.id);
                  } else {
                    void handleLaunchProfile(selectedProfile.id);
                  }
                }}
                title={
                  !selectedProfile
                    ? 'Create a profile to play'
                    : isSelectedProfileRunning || isSelectedProfileLaunching
                      ? `Stop ${selectedProfile.name}`
                      : `Play ${selectedProfile.name} (${selectedProfile.minecraftVersion})`
                }
                aria-label={
                  isSelectedProfileRunning || isSelectedProfileLaunching
                    ? 'Stop Minecraft'
                    : selectedProfile
                      ? `Play ${selectedProfile.name}`
                      : 'Play Minecraft'
                }
                style={{ width: '100%', padding: sidebarCollapsed ? '10px 0' : '10px 14px' }}
              >
                {isSelectedProfileRunning || isSelectedProfileLaunching ? (
                  <Square size={15} fill="currentColor" aria-hidden="true" />
                ) : (
                  <Play size={15} fill="currentColor" aria-hidden="true" />
                )}
                <span className="ec-hide-collapsed">
                  {isSelectedProfileLaunching
                    ? 'Cancel'
                    : isSelectedProfileRunning
                      ? 'Stop Game'
                      : 'Play'}
                </span>
              </button>
            )}
          </div>
        </nav>

        <main className="main-content">
          {updateStatus &&
            !updateDismissed &&
            (updateStatus.phase === 'downloading' ||
              updateStatus.phase === 'waiting-for-game-exit' ||
              updateStatus.phase === 'installing' ||
              updateStatus.phase === 'available-manual') && (
              <div
                className="banner"
                style={{
                  marginBottom: 14,
                  borderColor: 'var(--accent)',
                  background: 'var(--accent-soft)',
                  color: 'var(--text-primary)',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div className="row" style={{ gap: 10, flex: 1, minWidth: 260 }}>
                  <Download size={16} color="var(--accent-hover)" style={{ flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <div>
                      <strong>
                        {updateStatus.phase === 'downloading'
                          ? `Auto-updating Ember Client to v${updateStatus.latestVersion ?? 'latest'}...`
                          : updateStatus.phase === 'waiting-for-game-exit'
                            ? `Ember Client v${updateStatus.latestVersion ?? 'latest'} ready to install`
                            : updateStatus.phase === 'installing'
                              ? `Updating Ember Client to v${updateStatus.latestVersion ?? 'latest'}...`
                              : `Ember Client v${updateStatus.latestVersion ?? 'latest'} is available`}
                      </strong>{' '}
                      <span style={{ color: 'var(--text-secondary)' }}>
                        {updateStatus.message}
                      </span>
                    </div>
                    {updateStatus.phase === 'downloading' && (
                      <div className="progress-track" style={{ marginTop: 6, maxWidth: 340 }}>
                        <div
                          className="progress-fill"
                          style={{ width: `${Math.max(4, updateStatus.progressPercent)}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  {updateStatus.phase === 'available-manual' &&
                    updateStatus.assetDownloadUrl &&
                    updateStatus.assetName && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={updatingApp}
                        onClick={async () => {
                          setUpdatingApp(true);
                          try {
                            const res = await window.ember.updater.downloadAndInstall(
                              updateStatus.assetDownloadUrl!,
                              updateStatus.assetName!
                            );
                            notify(res.message);
                          } catch (err) {
                            notify(
                              `Update download failed: ${err instanceof Error ? err.message : String(err)}`
                            );
                          } finally {
                            setUpdatingApp(false);
                          }
                        }}
                      >
                        <Download size={13} />
                        {updatingApp ? 'Downloading...' : 'Download Release'}
                      </button>
                    )}
                  {updateStatus.phase === 'available-manual' && (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          void window.ember.system.openExternal(updateStatus.releaseUrl)
                        }
                      >
                        <ExternalLink size={13} /> GitHub Release
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setUpdateDismissed(true)}
                        aria-label="Dismiss update banner"
                      >
                        <X size={13} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

          {settings && nav === 'home' && appMode === 'client' && activeEdition === 'java' && (
            <HomePage
              profiles={profiles}
              selectedProfile={selectedProfile}
              onSelectProfile={setSelectedProfileId}
              activeAccount={activeAccount}
              appearance={settings.appearance}
              logoDataUrl={logoDataUrl}
              appVersion={systemInfo?.appVersion}
              activeEdition={activeEdition}
              onSwitchEdition={handleSwitchEdition}
              updateStatus={updateStatus}
              launchProgress={launchProgress}
              isRunning={Boolean(selectedProfile && runningIds.includes(selectedProfile.id))}
              logs={logs}
              onPlay={(id) => void handleLaunchProfile(id)}
              onStop={(id) => void handleStopProfile(id)}
              onNavigate={setNav}
              onQuickInstallVoiceChat={(id) => {
                setSelectedProfileId(id);
                setModsInitialQuery('Simple Voice Chat');
                setNav('mods');
              }}
            />
          )}

          {settings && nav === 'home' && appMode === 'client' && activeEdition === 'bedrock' && (
            <BedrockHomePage
              logoDataUrl={logoDataUrl}
              appVersion={systemInfo?.appVersion}
              onNotify={notify}
              onSwitchToJava={() => handleSwitchEdition('java')}
            />
          )}

          {nav === 'profiles' && appMode === 'client' && (
            <ProfilesPage
              profiles={profiles}
              folders={folders}
              selectedProfileId={selectedProfileId}
              onSelectProfile={setSelectedProfileId}
              onRefreshProfiles={refreshProfiles}
              onRefreshFolders={refreshFolders}
              onLaunchProfile={(id) => void handleLaunchProfile(id)}
              onNotify={notify}
            />
          )}

          {nav === 'mods' && appMode === 'client' && (
            <ModsPage
              profiles={profiles}
              selectedProfileId={selectedProfileId}
              onSelectProfile={setSelectedProfileId}
              initialSearchQuery={modsInitialQuery}
              onClearInitialQuery={() => setModsInitialQuery(undefined)}
              downloadProgress={downloadProgress}
              onRefreshProfiles={refreshProfiles}
              onNavigate={setNav}
              onNotify={notify}
            />
          )}

          {nav === 'store' && (
            <StorePage
              activeAccount={activeAccount}
              onNavigate={setNav}
              onNotify={notify}
              isStudioPreview={appMode === 'studio'}
            />
          )}

          {nav === 'locker' && appMode === 'client' && (
            <LockerPage
              activeAccount={activeAccount}
              onNavigate={setNav}
              onNotify={notify}
            />
          )}

          {nav === 'social' && appMode === 'client' && (
            <SocialPage
              activeAccount={activeAccount}
              onNavigate={setNav}
              onNotify={notify}
            />
          )}

          {nav === 'studio-password' && (
            <StudioPasswordPage
              unlocked={studioUnlocked}
              onUnlockSuccess={() => {
                setStudioUnlocked(true);
                notify('Owner Studio unlocked — Cosmetic Shop, Blockbench Models, and Direct Capes are now available in the sidebar.');
              }}
              onLock={async () => {
                await window.ember.studio.lock();
                setStudioUnlocked(false);
                setPendingShopModelId(null);
                notify('Owner Studio locked.');
              }}
              onNavigate={setNav}
            />
          )}

          {nav === 'studio' && showOwnerStudio && (
            <OwnerStudioPage
              activeAccount={activeAccount}
              onNotify={notify}
              onNavigate={setNav}
              initialModelId={pendingShopModelId}
              onConsumeInitialModel={() => setPendingShopModelId(null)}
            />
          )}

          {nav === 'models' && showOwnerStudio && (
            <BlockbenchModelsPage
              activeAccount={activeAccount}
              onNotify={notify}
              onNavigate={setNav}
              onUseModelInShop={(modelId) => {
                setPendingShopModelId(modelId);
                setNav('studio');
              }}
            />
          )}

          {nav === 'capes' && showOwnerStudio && (
            <CapesPage
              activeAccount={activeAccount}
              onNavigate={setNav}
              onNotify={notify}
            />
          )}

          {settings && nav === 'settings' && (
            <SettingsPage
              settings={settings}
              systemInfo={systemInfo}
              profiles={profiles}
              logoDataUrl={logoDataUrl}
              showOwnerControls={showOwnerStudio}
              onSaveSettings={handleSaveSettings}
              onNotify={notify}
            />
          )}

          {settings && nav === 'accounts' && (
            <AccountsPage
              accounts={accounts}
              settings={settings}
              onRefreshAccounts={refreshAccounts}
              onNavigate={setNav}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {activeCrash && <CrashModal crash={activeCrash} onClose={() => setActiveCrash(null)} />}

      {toast && (
        <div className="toast-bar" role="status" aria-live="polite">
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
