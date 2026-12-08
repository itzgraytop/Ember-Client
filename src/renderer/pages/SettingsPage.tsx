import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Flame,
  FolderOpen,
  Info,
  KeyRound,
  Monitor,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
} from 'lucide-react';
import type {
  AppearanceSettings,
  AutoUpdateStatus,
  JavaRuntimeInfo,
  LauncherSettings,
  Profile,
  SystemInfo,
  ThemePresetId,
} from '../../shared/types';
import {
  DEFAULT_APPEARANCE,
  DEFAULT_JVM_ARGS,
  THEME_PRESETS,
  sanitizeAccentColor,
} from '../../shared/defaults';

interface SettingsPageProps {
  settings: LauncherSettings;
  systemInfo: SystemInfo | null;
  profiles: Profile[];
  logoDataUrl?: string | null;
  showOwnerControls?: boolean;
  onSaveSettings: (next: LauncherSettings) => Promise<void>;
  onNotify: (msg: string) => void;
}

type SettingsSectionId =
  | 'general'
  | 'appearance'
  | 'java'
  | 'window'
  | 'integrations'
  | 'about'
  | 'privacy';

interface SettingsNavDef {
  id: SettingsSectionId;
  group: 'Launcher' | 'Game' | 'Integrations' | 'Information';
  label: string;
  subtitle: string;
  icon: React.ReactNode;
  keywords: string[];
}

const ACCENT_SWATCHES = ['#dc2626', '#b91c1c', '#ef4444', '#ea580c', '#e11d48', '#d97706'];

const SETTINGS_SECTIONS: SettingsNavDef[] = [
  {
    id: 'general',
    group: 'Launcher',
    label: 'General',
    subtitle: 'Default profile behavior, startup actions, and download concurrency.',
    icon: <SettingsIcon size={15} aria-hidden="true" />,
    keywords: ['general', 'startup', 'default', 'profile', 'download', 'concurrency', 'launch'],
  },
  {
    id: 'appearance',
    group: 'Launcher',
    label: 'Appearance',
    subtitle: 'Theme presets, accent color, interface scale, density, and home cards.',
    icon: <Palette size={15} aria-hidden="true" />,
    keywords: ['appearance', 'theme', 'accent', 'color', 'scale', 'ui', 'density', 'compact', 'effects', 'animations', 'home', 'cards'],
  },
  {
    id: 'java',
    group: 'Game',
    label: 'Java & Memory',
    subtitle: 'RAM allocation, Eclipse Temurin Java runtimes, custom path, and JVM arguments.',
    icon: <Cpu size={15} aria-hidden="true" />,
    keywords: ['java', 'memory', 'ram', 'temurin', 'jre', 'jvm', 'arguments', 'flags', 'runtime'],
  },
  {
    id: 'window',
    group: 'Game',
    label: 'Game Window',
    subtitle: 'Fullscreen preference, resolution dimensions, and launcher window behavior.',
    icon: <Monitor size={15} aria-hidden="true" />,
    keywords: ['window', 'fullscreen', 'resolution', 'width', 'height', 'minimize', 'hide'],
  },
  {
    id: 'integrations',
    group: 'Integrations',
    label: 'API Keys & Sync',
    subtitle: 'CurseForge API key, Microsoft Entra Client ID, and Ember backend sync URL.',
    icon: <KeyRound size={15} aria-hidden="true" />,
    keywords: ['api', 'key', 'curseforge', 'microsoft', 'entra', 'azure', 'backend', 'sync', 'cape', 'store', 'token'],
  },
  {
    id: 'about',
    group: 'Information',
    label: 'About Ember',
    subtitle: 'Launcher version, system environment, and automatic GitHub Releases updates.',
    icon: <Info size={15} aria-hidden="true" />,
    keywords: ['about', 'version', 'update', 'updates', 'github', 'release', 'system', 'os'],
  },
  {
    id: 'privacy',
    group: 'Information',
    label: 'Privacy & Logs',
    subtitle: 'Log files location, username masking, and OS-level credential encryption.',
    icon: <ShieldCheck size={15} aria-hidden="true" />,
    keywords: ['privacy', 'logs', 'directory', 'mask', 'username', 'security', 'credentials', 'data'],
  },
];

const NAV_GROUPS: Array<SettingsNavDef['group']> = [
  'Launcher',
  'Game',
  'Integrations',
  'Information',
];

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  systemInfo,
  profiles,
  logoDataUrl = null,
  showOwnerControls = false,
  onSaveSettings,
  onNotify,
}) => {
  const [draft, setDraft] = useState<LauncherSettings>(settings);
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('general');
  const [searchQuery, setSearchQuery] = useState('');
  const [javaRuntimes, setJavaRuntimes] = useState<JavaRuntimeInfo[]>([]);
  const [installingJava, setInstallingJava] = useState<number | null>(null);
  const [cfConfigured, setCfConfigured] = useState(false);
  const [cfKeyInput, setCfKeyInput] = useState('');
  const [studioTokenConfigured, setStudioTokenConfigured] = useState(false);
  const [studioTokenInput, setStudioTokenInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<AutoUpdateStatus | null>(null);

  const isStudio = showOwnerControls;

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const refreshJava = async () => {
    const list = await window.ember.java.discover();
    setJavaRuntimes(list);
  };

  useEffect(() => {
    void refreshJava();
    window.ember.settings.curseforgeStatus().then((s) => setCfConfigured(s.configured));
    window.ember.updater
      .status()
      .then((s) => setUpdateStatus(s))
      .catch(() => {});
    const unsubUpdate = window.ember.updater.onStatus((s) => setUpdateStatus(s));
    if (showOwnerControls) {
      window.ember.settings
        .studioTokenStatus()
        .then((s) => setStudioTokenConfigured(s.configured))
        .catch(() => setStudioTokenConfigured(false));
    }
    return () => {
      unsubUpdate();
    };
  }, [showOwnerControls]);

  const totalRam = systemInfo?.totalMemoryMb ?? 16384;
  const maxSafeRam = Math.max(2048, Math.min(16384, Math.floor((totalRam * 0.75) / 256) * 256));

  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(settings),
    [draft, settings]
  );

  const matchingSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SETTINGS_SECTIONS;
    return SETTINGS_SECTIONS.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.subtitle.toLowerCase().includes(q) ||
        s.group.toLowerCase().includes(q) ||
        s.keywords.some((k) => k.includes(q))
    );
  }, [searchQuery]);

  useEffect(() => {
    if (
      searchQuery.trim() &&
      matchingSections.length > 0 &&
      !matchingSections.some((s) => s.id === activeSection)
    ) {
      setActiveSection(matchingSections[0].id);
    }
  }, [searchQuery, matchingSections, activeSection]);

  const currentSectionDef =
    SETTINGS_SECTIONS.find((s) => s.id === activeSection) ?? SETTINGS_SECTIONS[0];

  const saveAll = async () => {
    setSaving(true);
    try {
      const clamped: LauncherSettings = {
        ...draft,
        memoryMb: Math.max(1024, Math.min(maxSafeRam, draft.memoryMb)),
        minMemoryMb: Math.max(512, Math.min(draft.memoryMb, draft.minMemoryMb)),
        downloadConcurrency: Math.max(1, Math.min(12, draft.downloadConcurrency)),
        resolutionWidth: Math.max(640, Math.min(7680, draft.resolutionWidth)),
        resolutionHeight: Math.max(480, Math.min(4320, draft.resolutionHeight)),
      };
      await onSaveSettings(clamped);
      onNotify('Settings saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleInstallJava = async (major: number) => {
    setInstallingJava(major);
    try {
      const installed = await window.ember.java.installManaged(major);
      await refreshJava();
      onNotify(`Installed Eclipse Temurin Java ${installed.version}.`);
    } catch (err) {
      onNotify(`Java ${major} install failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setInstallingJava(null);
    }
  };

  const handleSaveCurseForgeKey = async () => {
    try {
      const res = await window.ember.settings.setCurseForgeKey(cfKeyInput);
      setCfConfigured(res.configured);
      setCfKeyInput('');
      onNotify(
        res.configured
          ? 'CurseForge API key stored securely in OS credential storage.'
          : 'CurseForge API key cleared.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    try {
      const info = await window.ember.updater.check();
      if (info.error) onNotify(`Update check failed: ${info.error}`);
      else if (info.updateAvailable)
        onNotify(`Update v${info.latestVersion} detected — handling automatically.`);
      else onNotify('Ember Client is up to date.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const updateAppearance = (patch: Partial<AppearanceSettings>) => {
    setDraft((prev) => ({
      ...prev,
      appearance: { ...prev.appearance, ...patch },
    }));
  };

  const toggleHomeCard = (key: keyof AppearanceSettings['homeCards']) => {
    setDraft((prev) => ({
      ...prev,
      appearance: {
        ...prev.appearance,
        homeCards: {
          ...prev.appearance.homeCards,
          [key]: !prev.appearance.homeCards[key],
        },
      },
    }));
  };

  return (
    <div className="ec-page">
      {/* Dedicated Ember Settings Header */}
      <div
        className="ec-page-header"
        style={{
          alignItems: 'center',
          paddingBottom: 12,
          borderBottom: '1px solid var(--ec-border-subtle)',
        }}
      >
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
              <h1 className="ec-page-title" style={{ fontSize: 22 }}>
                Ember Settings
              </h1>
              {systemInfo?.appVersion && <span className="badge">v{systemInfo.appVersion}</span>}
              {hasUnsavedChanges && <span className="badge badge-warning">Unsaved changes</span>}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Configure launcher preferences, appearance, Java runtimes, game window, and sync
            </div>
          </div>
        </div>

        <div className="row" style={{ gap: 8 }}>
          {hasUnsavedChanges && (
            <button
              type="button"
              className="ec-btn ec-btn-sm"
              onClick={() => setDraft(settings)}
            >
              Discard
            </button>
          )}
          <button
            type="button"
            className={`ec-btn ${hasUnsavedChanges ? 'ec-btn-play' : 'ec-btn-primary'}`}
            disabled={saving}
            onClick={() => void saveAll()}
          >
            <Save size={15} aria-hidden="true" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>

      {/* 2-Column Settings Workspace */}
      <div className="ec-settings-shell">
        {/* Left Settings Navigation Rail */}
        <aside className="ec-settings-rail" aria-label="Settings Categories">
          <div className="ec-search-wrap" style={{ marginBottom: 6 }}>
            <Search size={14} className="ec-search-icon" aria-hidden="true" />
            <input
              className="ec-search-input"
              aria-label="Search settings"
              placeholder="Search settings..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {matchingSections.length === 0 ? (
            <div style={{ padding: '12px 8px', fontSize: 12.5, color: 'var(--text-muted)' }}>
              No settings match &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            NAV_GROUPS.map((group) => {
              const items = matchingSections.filter((s) => s.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.09em',
                      color: 'var(--text-muted)',
                      padding: '8px 10px 3px',
                    }}
                  >
                    {group}
                  </div>
                  {items.map((sec) => (
                    <button
                      key={sec.id}
                      type="button"
                      className={`ec-settings-nav-item ${activeSection === sec.id ? 'active' : ''}`}
                      onClick={() => setActiveSection(sec.id)}
                      aria-current={activeSection === sec.id ? 'true' : undefined}
                    >
                      {sec.icon}
                      <span>{sec.label}</span>
                    </button>
                  ))}
                </div>
              );
            })
          )}

          {/* Rail Footer: Version + Quick Logs & Updates */}
          <div
            style={{
              marginTop: 14,
              paddingTop: 12,
              borderTop: '1px solid var(--ec-border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 7,
            }}
          >
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', paddingLeft: 4 }}>
              Ember Client v{systemInfo?.appVersion ?? '0.1.0'}
            </div>
            <button
              type="button"
              className="ec-btn ec-btn-sm"
              style={{ width: '100%' }}
              onClick={() => void window.ember.system.openPath(draft.logsDirectory)}
            >
              <FolderOpen size={13} aria-hidden="true" /> Open Logs Folder
            </button>
            <button
              type="button"
              className="ec-btn ec-btn-sm ec-btn-play"
              style={{ width: '100%' }}
              disabled={
                checkingUpdate ||
                updateStatus?.phase === 'downloading' ||
                updateStatus?.phase === 'installing'
              }
              onClick={() => void handleCheckUpdates()}
            >
              <RefreshCw size={13} aria-hidden="true" />
              {checkingUpdate ? 'Checking...' : 'Check for Updates'}
            </button>
          </div>
        </aside>

        {/* Right Focused Content Panel */}
        <section className="stack" style={{ gap: 16, minWidth: 0 }} aria-label={currentSectionDef.label}>
          <div>
            <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800, letterSpacing: '-0.02em' }}>
              {currentSectionDef.label}
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
              {currentSectionDef.subtitle}
            </p>
          </div>

          {/* 1. GENERAL */}
          {activeSection === 'general' && (
            <div className="stack" style={{ gap: 14 }}>
              <div className="ec-section-title">Startup & Profiles</div>
              <div className="ec-setting-grid-2">
                <div className="ec-setting-card">
                  <label className="field-label" htmlFor="set-default-prof-behavior" style={{ marginBottom: 0 }}>
                    Default Profile on Startup
                  </label>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Choose which profile is selected when Ember Client opens.
                  </div>
                  <select
                    id="set-default-prof-behavior"
                    className="select"
                    value={draft.defaultProfileBehavior}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        defaultProfileBehavior: e.target
                          .value as LauncherSettings['defaultProfileBehavior'],
                      })
                    }
                  >
                    <option value="last-played">Last selected / played profile</option>
                    <option value="specific">Specific profile</option>
                  </select>
                </div>

                <div className="ec-setting-card">
                  <label className="field-label" htmlFor="set-startup-behavior" style={{ marginBottom: 0 }}>
                    On Game Launch
                  </label>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Control what Ember Client does while Minecraft is running.
                  </div>
                  <select
                    id="set-startup-behavior"
                    className="select"
                    value={draft.startupBehavior}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        startupBehavior: e.target.value as LauncherSettings['startupBehavior'],
                      })
                    }
                  >
                    <option value="keep-open">Keep launcher open</option>
                    <option value="minimize-on-launch">Minimize on game launch</option>
                    <option value="hide-on-launch">Hide window on launch</option>
                  </select>
                </div>
              </div>

              {draft.defaultProfileBehavior === 'specific' && (
                <div className="ec-setting-card">
                  <label className="field-label" htmlFor="set-specific-prof" style={{ marginBottom: 0 }}>
                    Specific Startup Profile
                  </label>
                  <select
                    id="set-specific-prof"
                    className="select"
                    value={draft.defaultProfileId ?? ''}
                    onChange={(e) => setDraft({ ...draft, defaultProfileId: e.target.value || null })}
                  >
                    <option value="">Select profile...</option>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.minecraftVersion} • {p.loader})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="ec-section-title" style={{ marginTop: 4 }}>
                Downloads
              </div>
              <div className="ec-setting-card">
                <div className="row-between">
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>Download Concurrency</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Maximum parallel asset and mod downloads (1–12).
                    </div>
                  </div>
                  <span className="badge badge-accent">{draft.downloadConcurrency} parallel</span>
                </div>
                <input
                  type="range"
                  aria-label="Download concurrency"
                  min={1}
                  max={12}
                  value={draft.downloadConcurrency}
                  onChange={(e) =>
                    setDraft({ ...draft, downloadConcurrency: parseInt(e.target.value, 10) })
                  }
                  style={{ width: '100%', accentColor: 'var(--accent)' }}
                />
              </div>
            </div>
          )}

          {/* 2. APPEARANCE */}
          {activeSection === 'appearance' && (
            <div className="stack" style={{ gap: 14 }}>
              <div className="ec-section-title">Interface</div>
              <div className="ec-setting-card">
                <div className="row-between">
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>UI Scale</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Adjust interface text and spacing scale across the launcher.
                    </div>
                  </div>
                  <span className="badge badge-accent">
                    {Math.round(draft.appearance.uiScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="UI Scale"
                  min={0.85}
                  max={1.2}
                  step={0.05}
                  value={draft.appearance.uiScale}
                  onChange={(e) =>
                    updateAppearance({
                      uiScale: Math.min(1.2, Math.max(0.85, parseFloat(e.target.value))),
                    })
                  }
                  style={{ width: '100%', accentColor: 'var(--accent)' }}
                />
              </div>

              <div className="ec-setting-grid-2">
                <div className="ec-setting-card">
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>Spacing Density</div>
                  <div className="ec-tabs" style={{ width: '100%' }}>
                    <button
                      type="button"
                      className={`ec-tab ${draft.appearance.density === 'comfortable' ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center' }}
                      onClick={() => updateAppearance({ density: 'comfortable' })}
                    >
                      Comfortable
                    </button>
                    <button
                      type="button"
                      className={`ec-tab ${draft.appearance.density === 'compact' ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center' }}
                      onClick={() => updateAppearance({ density: 'compact' })}
                    >
                      Compact
                    </button>
                  </div>
                </div>

                <div className="ec-setting-card row-between" style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>Reduced Visual Effects</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Disables glow gradients and motion transitions.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.appearance.reducedEffects}
                    aria-label="Toggle reduced visual effects"
                    className="ec-switch"
                    onClick={() =>
                      updateAppearance({ reducedEffects: !draft.appearance.reducedEffects })
                    }
                  >
                    <span className="ec-switch-knob" />
                  </button>
                </div>
              </div>

              <div className="ec-section-title" style={{ marginTop: 4 }}>
                Theme & Personalization
              </div>
              <div className="ec-setting-card">
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>Theme Preset</div>
                <div className="ec-setting-grid-2">
                  {(Object.keys(THEME_PRESETS) as ThemePresetId[]).map((id) => {
                    const p = THEME_PRESETS[id];
                    const active = draft.appearance.preset === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => updateAppearance({ preset: id, accentColor: p.accent })}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '10px 12px',
                          borderRadius: 9,
                          border: `1px solid ${active ? 'var(--accent)' : 'var(--ec-border-subtle)'}`,
                          background: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                          color: 'var(--text-primary)',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{p.name}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                            {p.description}
                          </div>
                        </div>
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 6,
                            background: `linear-gradient(135deg, ${p.bgSurface} 45%, ${p.accent} 45%)`,
                            border: `1px solid ${p.borderColor}`,
                            flexShrink: 0,
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ec-setting-card">
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>Accent Color</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Click Save Settings above to persist appearance changes.
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {ACCENT_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => updateAppearance({ accentColor: hex })}
                        title={hex}
                        aria-label={`Set accent color ${hex}`}
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 6,
                          background: hex,
                          border:
                            draft.appearance.accentColor.toLowerCase() === hex
                              ? '2px solid #fff'
                              : '1px solid rgba(255,255,255,0.2)',
                          cursor: 'pointer',
                        }}
                      />
                    ))}
                    <input
                      type="color"
                      value={draft.appearance.accentColor}
                      onChange={(e) =>
                        updateAppearance({ accentColor: sanitizeAccentColor(e.target.value) })
                      }
                      aria-label="Custom accent color"
                      style={{
                        width: 34,
                        height: 26,
                        padding: 0,
                        background: 'transparent',
                        border: '1px solid var(--ec-border-default)',
                        borderRadius: 6,
                        cursor: 'pointer',
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="ec-setting-card">
                <div className="row-between">
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>Home Screen Cards</div>
                  <button
                    type="button"
                    className="ec-btn ec-btn-sm"
                    onClick={() =>
                      updateAppearance({
                        ...DEFAULT_APPEARANCE,
                        homeCards: { ...DEFAULT_APPEARANCE.homeCards },
                      })
                    }
                  >
                    <RotateCcw size={13} aria-hidden="true" /> Restore Defaults
                  </button>
                </div>
                <div className="ec-setting-grid-2">
                  {(
                    [
                      ['recentProfiles', 'Last Played & Pinned Profiles'],
                      ['quickStats', 'Profile Isolation & Runtime'],
                      ['clientModules', 'In-Game Ember Modules Summary'],
                      ['voiceChatTip', 'Proximity Voice Chat Card'],
                    ] as Array<[keyof AppearanceSettings['homeCards'], string]>
                  ).map(([key, label]) => (
                    <div
                      key={key}
                      className="ec-surface row-between"
                      style={{ padding: '10px 12px' }}
                    >
                      <span style={{ fontSize: 12.5 }}>{label}</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={draft.appearance.homeCards[key]}
                        aria-label={`Toggle ${label}`}
                        className="ec-switch"
                        onClick={() => toggleHomeCard(key)}
                      >
                        <span className="ec-switch-knob" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 3. JAVA & MEMORY */}
          {activeSection === 'java' && (
            <div className="stack" style={{ gap: 14 }}>
              <div className="ec-section-title">Memory</div>
              <div className="ec-setting-card">
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>Memory Allocation (RAM)</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      System RAM: {(totalRam / 1024).toFixed(1)} GB • Safe upper limit:{' '}
                      {(maxSafeRam / 1024).toFixed(1)} GB (75% cap)
                    </div>
                  </div>
                  <span className="badge badge-accent" style={{ fontSize: 12.5, padding: '4px 10px' }}>
                    {draft.memoryMb} MB ({(draft.memoryMb / 1024).toFixed(1)} GB)
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Maximum game memory in MB"
                  min={1024}
                  max={maxSafeRam}
                  step={256}
                  value={Math.min(maxSafeRam, draft.memoryMb)}
                  onChange={(e) => setDraft({ ...draft, memoryMb: parseInt(e.target.value, 10) })}
                  style={{ width: '100%', accentColor: 'var(--accent)' }}
                />
              </div>

              <div className="ec-section-title" style={{ marginTop: 4 }}>
                Java Runtimes
              </div>
              <div className="ec-setting-card">
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Ember Client automatically chooses or installs the required Eclipse Temurin JRE
                  per Minecraft version (Java 25 for 26.x+, Java 21 for 1.20.5–1.21.x, Java 17 for
                  1.18–1.20.4, Java 8 for legacy versions).
                </div>

                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  {[25, 21, 17, 8].map((major) => (
                    <button
                      key={major}
                      type="button"
                      className="ec-btn ec-btn-sm"
                      disabled={installingJava !== null}
                      onClick={() => void handleInstallJava(major)}
                    >
                      <Download size={13} aria-hidden="true" />
                      {installingJava === major
                        ? `Installing Java ${major}...`
                        : `Install Temurin Java ${major}`}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="field-label" htmlFor="set-java-override">
                    Custom Global Java Override (Blank = Automatic)
                  </label>
                  <div className="row" style={{ gap: 8 }}>
                    <input
                      id="set-java-override"
                      className="input"
                      value={draft.javaPath}
                      onChange={(e) => setDraft({ ...draft, javaPath: e.target.value })}
                      placeholder="Automatic (recommended)"
                    />
                    <button
                      type="button"
                      className="ec-btn ec-btn-sm"
                      onClick={async () => {
                        try {
                          const picked = await window.ember.java.pickExecutable();
                          if (picked) setDraft({ ...draft, javaPath: picked.path });
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : String(err));
                        }
                      }}
                    >
                      Browse
                    </button>
                    {draft.javaPath && (
                      <button
                        type="button"
                        className="ec-btn ec-btn-sm"
                        onClick={() => setDraft({ ...draft, javaPath: '' })}
                      >
                        Auto
                      </button>
                    )}
                  </div>
                </div>

                <div className="stack" style={{ gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                  {javaRuntimes.map((rt) => (
                    <div
                      key={rt.id}
                      className="ec-surface row-between"
                      style={{ padding: '8px 11px', gap: 10 }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12.5 }}>
                          <strong>Java {rt.majorVersion}</strong> ({rt.version}) • {rt.vendor}{' '}
                          {rt.isManaged && <span className="badge badge-accent">Managed</span>}
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            color: 'var(--text-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {rt.path}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="ec-btn ec-btn-sm"
                        onClick={() => setDraft({ ...draft, javaPath: rt.path })}
                      >
                        Use
                      </button>
                    </div>
                  ))}
                  {javaRuntimes.length === 0 && (
                    <div className="banner banner-warning">
                      No local Java runtimes detected yet. Use one of the Install Temurin buttons
                      above.
                    </div>
                  )}
                </div>
              </div>

              <div className="ec-section-title" style={{ marginTop: 4 }}>
                Launch Commands
              </div>
              <div className="ec-setting-card">
                <div className="row-between">
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>Custom JVM Launch Arguments</div>
                  <button
                    type="button"
                    className="ec-btn ec-btn-sm"
                    onClick={() => setDraft({ ...draft, customJvmArgs: DEFAULT_JVM_ARGS })}
                  >
                    <RotateCcw size={13} aria-hidden="true" /> Reset Defaults
                  </button>
                </div>
                <div className="banner banner-warning">
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
                  <div>
                    Invalid JVM flags can prevent Minecraft from starting. Use Reset Defaults if the
                    JVM fails to initialize.
                  </div>
                </div>
                <textarea
                  className="textarea"
                  aria-label="Custom JVM Launch Arguments"
                  rows={3}
                  value={draft.customJvmArgs}
                  onChange={(e) => setDraft({ ...draft, customJvmArgs: e.target.value })}
                />
              </div>
            </div>
          )}

          {/* 4. GAME WINDOW */}
          {activeSection === 'window' && (
            <div className="stack" style={{ gap: 14 }}>
              <div className="ec-section-title">Game Window</div>
              <div className="ec-setting-grid-2">
                <div
                  className="ec-setting-card row-between"
                  style={{ flexDirection: 'row', alignItems: 'center' }}
                >
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>Fullscreen</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Launch Minecraft directly into fullscreen mode.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.fullscreen}
                    aria-label="Launch Minecraft in Fullscreen"
                    className="ec-switch"
                    onClick={() => setDraft({ ...draft, fullscreen: !draft.fullscreen })}
                  >
                    <span className="ec-switch-knob" />
                  </button>
                </div>

                <div className="ec-setting-card">
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>Resolution</div>
                  <div className="row" style={{ gap: 8 }}>
                    <input
                      id="res-w"
                      aria-label="Window Width"
                      type="number"
                      className="input"
                      value={draft.resolutionWidth}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          resolutionWidth: parseInt(e.target.value, 10) || 1280,
                        })
                      }
                    />
                    <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>×</span>
                    <input
                      id="res-h"
                      aria-label="Window Height"
                      type="number"
                      className="input"
                      value={draft.resolutionHeight}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          resolutionHeight: parseInt(e.target.value, 10) || 720,
                        })
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="ec-section-title" style={{ marginTop: 4 }}>
                While You Play
              </div>
              <div className="ec-setting-card">
                <label className="field-label" htmlFor="set-window-on-launch" style={{ marginBottom: 0 }}>
                  When a Game Starts
                </label>
                <select
                  id="set-window-on-launch"
                  className="select"
                  value={draft.startupBehavior}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      startupBehavior: e.target.value as LauncherSettings['startupBehavior'],
                    })
                  }
                >
                  <option value="keep-open">Keep launcher open</option>
                  <option value="minimize-on-launch">Minimize on game launch</option>
                  <option value="hide-on-launch">Hide window on launch</option>
                </select>
              </div>
            </div>
          )}

          {/* 5. INTEGRATIONS & API KEYS */}
          {activeSection === 'integrations' && (
            <div className="stack" style={{ gap: 14 }}>
              <div className="ec-section-title">Provider & Auth Credentials</div>
              <div className="ec-setting-card">
                <div className="row-between">
                  <strong style={{ fontSize: 13.5 }}>CurseForge Core API Key</strong>
                  <span className={`badge ${cfConfigured ? 'badge-success' : 'badge-warning'}`}>
                    {cfConfigured ? (
                      <>
                        <CheckCircle2 size={12} aria-hidden="true" /> Stored Securely
                      </>
                    ) : (
                      'Not Configured'
                    )}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Required by CurseForge’s developer terms. Obtain a personal key from{' '}
                  <code>console.curseforge.com</code>. Stored encrypted via OS credential storage
                  and never logged.
                </div>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <input
                    type="password"
                    className="input"
                    style={{ flex: '1 1 240px' }}
                    placeholder={
                      cfConfigured
                        ? 'Enter new key to replace stored key...'
                        : 'Paste your CurseForge API key...'
                    }
                    value={cfKeyInput}
                    onChange={(e) => setCfKeyInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="ec-btn ec-btn-sm ec-btn-primary"
                    disabled={!cfKeyInput.trim()}
                    onClick={() => void handleSaveCurseForgeKey()}
                  >
                    Save Key
                  </button>
                  {cfConfigured && (
                    <button
                      type="button"
                      className="ec-btn ec-btn-sm ec-btn-danger"
                      onClick={async () => {
                        await window.ember.settings.setCurseForgeKey('');
                        setCfConfigured(false);
                        onNotify('Cleared CurseForge API key.');
                      }}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="ec-setting-card">
                <strong style={{ fontSize: 13.5 }}>
                  Custom Microsoft Entra / Azure App Client ID (Optional)
                </strong>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Standard Microsoft browser sign-in works out of the box. Enter your own public
                  Entra Client ID only if you want Device Code sign-in with your own Azure App
                  Registration.
                </div>
                <input
                  className="input"
                  placeholder="Optional — leave blank to use standard Microsoft sign-in"
                  value={draft.microsoftClientId}
                  onChange={(e) => setDraft({ ...draft, microsoftClientId: e.target.value })}
                />
              </div>

              <div className="ec-section-title" style={{ marginTop: 4 }}>
                Ember Store & Cape Sync
              </div>
              <div className="ec-setting-card">
                <strong style={{ fontSize: 13.5 }}>
                  Remote Ember Store & Cape Auto-Sync Backend URL
                </strong>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Points Ember Client to your hosted <code>server/cape-service</code> backend for
                  automatic 15-second cosmetics, capes, and social sync.
                </div>
                <input
                  className="input"
                  placeholder="https://store.yourdomain.com or http://your-node-ip:port (blank = local-only)"
                  value={draft.capeBackendUrl}
                  onChange={(e) => setDraft({ ...draft, capeBackendUrl: e.target.value })}
                />
                {draft.capeBackendUrl.trim().toLowerCase().startsWith('http://') &&
                  !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(
                    draft.capeBackendUrl.trim()
                  ) && (
                    <div className="banner banner-warning">
                      <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
                      <div>
                        Plain <code>http://</code> works for direct panel testing, but an HTTPS
                        reverse proxy is recommended for public sharing so admin tokens are
                        encrypted in transit.
                      </div>
                    </div>
                  )}

                {isStudio && (
                  <div
                    style={{
                      paddingTop: 10,
                      marginTop: 4,
                      borderTop: '1px solid var(--ec-border-subtle)',
                    }}
                    className="stack"
                  >
                    <div className="row-between">
                      <strong style={{ fontSize: 13 }}>
                        Owner Studio Admin Token (Private — Stored Only on Your PC)
                      </strong>
                      <span
                        className={`badge ${studioTokenConfigured ? 'badge-success' : 'badge-warning'}`}
                      >
                        {studioTokenConfigured ? 'Stored Securely' : 'Not Set'}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                      Matches <code>EMBER_CAPE_ADMIN_TOKEN</code> on your hosted backend so only
                      your PC can publish/edit/grant capes & cosmetics online.
                    </div>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <input
                        type="password"
                        className="input"
                        style={{ flex: '1 1 220px' }}
                        placeholder={
                          studioTokenConfigured
                            ? 'Enter new token to replace...'
                            : 'Paste EMBER_CAPE_ADMIN_TOKEN...'
                        }
                        value={studioTokenInput}
                        onChange={(e) => setStudioTokenInput(e.target.value)}
                      />
                      <button
                        type="button"
                        className="ec-btn ec-btn-sm ec-btn-primary"
                        disabled={!studioTokenInput.trim()}
                        onClick={async () => {
                          const res =
                            await window.ember.settings.setStudioAdminToken(studioTokenInput);
                          setStudioTokenConfigured(res.configured);
                          setStudioTokenInput('');
                          onNotify('Saved Owner Studio Admin Token securely.');
                        }}
                      >
                        Save Token
                      </button>
                      {studioTokenConfigured && (
                        <button
                          type="button"
                          className="ec-btn ec-btn-sm ec-btn-danger"
                          onClick={async () => {
                            await window.ember.settings.setStudioAdminToken('');
                            setStudioTokenConfigured(false);
                            onNotify('Cleared Owner Studio Admin Token.');
                          }}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. ABOUT EMBER */}
          {activeSection === 'about' && (
            <div className="stack" style={{ gap: 14 }}>
              <div className="ec-section-title">Version & Environment</div>
              <div className="ec-setting-grid-2">
                <div className="ec-setting-card row-between" style={{ flexDirection: 'row' }}>
                  <span style={{ fontWeight: 600 }}>Ember Client</span>
                  <code style={{ color: 'var(--text-secondary)' }}>
                    v{systemInfo?.appVersion ?? '0.1.0'}
                  </code>
                </div>
                <div className="ec-setting-card row-between" style={{ flexDirection: 'row' }}>
                  <span style={{ fontWeight: 600 }}>Operating System</span>
                  <code style={{ color: 'var(--text-secondary)' }}>
                    {systemInfo ? `${systemInfo.platform} (${systemInfo.arch})` : 'Unknown'}
                  </code>
                </div>
              </div>

              <div className="ec-setting-card row-between" style={{ flexDirection: 'row' }}>
                <span style={{ fontWeight: 600 }}>System Memory</span>
                <code style={{ color: 'var(--text-secondary)' }}>
                  {(totalRam / 1024).toFixed(1)} GB RAM
                </code>
              </div>

              <div className="ec-section-title" style={{ marginTop: 4 }}>
                Automatic Updates
              </div>
              <div className="ec-setting-card">
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                      Ember Client Automatic Updates (GitHub Releases)
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Updates automatically whenever no Ember Client Minecraft instance is running,
                      or installs right after you exit.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ec-btn ec-btn-sm ec-btn-play"
                    disabled={
                      checkingUpdate ||
                      updateStatus?.phase === 'downloading' ||
                      updateStatus?.phase === 'installing'
                    }
                    onClick={() => void handleCheckUpdates()}
                  >
                    <RefreshCw size={13} aria-hidden="true" />
                    {checkingUpdate ? 'Checking...' : 'Check for Updates'}
                  </button>
                </div>

                {updateStatus && updateStatus.phase !== 'idle' && (
                  <div
                    className={`banner ${
                      updateStatus.phase === 'error'
                        ? 'banner-danger'
                        : updateStatus.phase === 'downloading' ||
                            updateStatus.phase === 'waiting-for-game-exit' ||
                            updateStatus.phase === 'installing' ||
                            updateStatus.phase === 'available-manual'
                          ? 'banner-success'
                          : ''
                    }`}
                  >
                    <div className="row-between" style={{ flex: 1, flexWrap: 'wrap', gap: 8 }}>
                      <span>{updateStatus.message}</span>
                      {updateStatus.phase === 'available-manual' &&
                        updateStatus.assetDownloadUrl &&
                        updateStatus.assetName && (
                          <button
                            type="button"
                            className="ec-btn ec-btn-sm ec-btn-primary"
                            disabled={downloadingUpdate}
                            onClick={async () => {
                              setDownloadingUpdate(true);
                              try {
                                const res = await window.ember.updater.downloadAndInstall(
                                  updateStatus.assetDownloadUrl!,
                                  updateStatus.assetName!
                                );
                                onNotify(res.message);
                              } catch (err) {
                                onNotify(err instanceof Error ? err.message : String(err));
                              } finally {
                                setDownloadingUpdate(false);
                              }
                            }}
                          >
                            <Download size={13} aria-hidden="true" />
                            {downloadingUpdate ? 'Downloading...' : 'Download Release'}
                          </button>
                        )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 7. PRIVACY & LOGS */}
          {activeSection === 'privacy' && (
            <div className="stack" style={{ gap: 14 }}>
              <div className="ec-section-title">Logs & Data</div>
              <div className="ec-setting-card">
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                      Launcher Logs & Data Directory
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                        wordBreak: 'break-all',
                        marginTop: 2,
                      }}
                    >
                      <code>{draft.logsDirectory}</code>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ec-btn ec-btn-sm"
                    onClick={() => void window.ember.system.openPath(draft.logsDirectory)}
                  >
                    <FolderOpen size={13} aria-hidden="true" /> Open Folder
                  </button>
                </div>
              </div>

              <div
                className="ec-setting-card row-between"
                style={{ flexDirection: 'row', alignItems: 'center' }}
              >
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                    Mask Minecraft Username in Console Logs
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Redacts your username in live launcher console output for screenshots and
                    streams.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.privacyMaskUsernamesInLogs}
                  aria-label="Mask Minecraft username in live launcher console logs"
                  className="ec-switch"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      privacyMaskUsernamesInLogs: !draft.privacyMaskUsernamesInLogs,
                    })
                  }
                >
                  <span className="ec-switch-knob" />
                </button>
              </div>

              <div className="ec-section-title" style={{ marginTop: 4 }}>
                Security Disclosure
              </div>
              <div className="banner">
                <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
                <div>
                  Access tokens, authorization codes, and API keys are always redacted from logs and
                  stored exclusively via OS-level credential encryption (Windows DPAPI / OS
                  Keychain).
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
