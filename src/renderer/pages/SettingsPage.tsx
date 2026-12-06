import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FolderOpen,
  KeyRound,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import type {
  AutoUpdateStatus,
  JavaRuntimeInfo,
  LauncherSettings,
  Profile,
  SystemInfo,
} from '../../shared/types';
import { DEFAULT_JVM_ARGS } from '../../shared/defaults';

interface SettingsPageProps {
  settings: LauncherSettings;
  systemInfo: SystemInfo | null;
  profiles: Profile[];
  showOwnerControls?: boolean;
  onSaveSettings: (next: LauncherSettings) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  systemInfo,
  profiles,
  showOwnerControls = false,
  onSaveSettings,
  onNotify,
}) => {
  const [draft, setDraft] = useState<LauncherSettings>(settings);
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
    window.ember.updater.status().then((s) => setUpdateStatus(s)).catch(() => {});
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

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">
            Configure Java runtimes, memory limits, API credentials, logs, and accessibility.
          </p>
        </div>
        <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void saveAll()}>
          <Save size={15} /> {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {/* Memory & Display */}
      <div className="grid-2">
        <div className="card stack" style={{ gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Memory & Launch Behavior</h2>

          <div>
            <div className="row-between">
              <label className="field-label" style={{ marginBottom: 0 }}>
                Maximum Game Memory (RAM)
              </label>
              <span className="badge badge-accent">
                {draft.memoryMb} MB ({(draft.memoryMb / 1024).toFixed(1)} GB)
              </span>
            </div>
            <input
              type="range"
              min={1024}
              max={maxSafeRam}
              step={256}
              value={Math.min(maxSafeRam, draft.memoryMb)}
              onChange={(e) => setDraft({ ...draft, memoryMb: parseInt(e.target.value, 10) })}
              style={{ width: '100%', accentColor: 'var(--accent)', marginTop: 6 }}
            />
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              System RAM: {(totalRam / 1024).toFixed(1)} GB • Safe upper limit: {(maxSafeRam / 1024).toFixed(1)} GB (75% cap)
            </div>
          </div>

          <div className="grid-2">
            <div>
              <label className="field-label" htmlFor="res-w">
                Window Width
              </label>
              <input
                id="res-w"
                type="number"
                className="input"
                value={draft.resolutionWidth}
                onChange={(e) => setDraft({ ...draft, resolutionWidth: parseInt(e.target.value, 10) || 1280 })}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="res-h">
                Window Height
              </label>
              <input
                id="res-h"
                type="number"
                className="input"
                value={draft.resolutionHeight}
                onChange={(e) => setDraft({ ...draft, resolutionHeight: parseInt(e.target.value, 10) || 720 })}
              />
            </div>
          </div>

          <label className="row-between" style={{ fontSize: 13, cursor: 'pointer' }}>
            <span>Launch Minecraft in Fullscreen</span>
            <input
              type="checkbox"
              checked={draft.fullscreen}
              onChange={(e) => setDraft({ ...draft, fullscreen: e.target.checked })}
              style={{ accentColor: 'var(--accent)' }}
            />
          </label>

          <div className="grid-2">
            <div>
              <label className="field-label">Startup / On-Launch Behavior</label>
              <select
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
            <div>
              <label className="field-label">Download Concurrency ({draft.downloadConcurrency})</label>
              <input
                type="range"
                min={1}
                max={12}
                value={draft.downloadConcurrency}
                onChange={(e) =>
                  setDraft({ ...draft, downloadConcurrency: parseInt(e.target.value, 10) })
                }
                style={{ width: '100%', accentColor: 'var(--accent)', marginTop: 8 }}
              />
            </div>
          </div>

          <div className="grid-2">
            <div>
              <label className="field-label">Default Profile on Startup</label>
              <select
                className="select"
                value={draft.defaultProfileBehavior}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultProfileBehavior: e.target.value as LauncherSettings['defaultProfileBehavior'],
                  })
                }
              >
                <option value="last-played">Last selected / played profile</option>
                <option value="specific">Specific profile</option>
              </select>
            </div>
            {draft.defaultProfileBehavior === 'specific' && (
              <div>
                <label className="field-label">Specific Profile</label>
                <select
                  className="select"
                  value={draft.defaultProfileId ?? ''}
                  onChange={(e) => setDraft({ ...draft, defaultProfileId: e.target.value || null })}
                >
                  <option value="">Select profile...</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Java Runtime Management */}
        <div className="card stack" style={{ gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Java Runtimes</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Ember Client automatically selects or downloads the required Eclipse Temurin JRE for each Minecraft version (Java 21 for 1.20.5+, Java 17 for 1.18–1.20.4, Java 8 for older versions).
          </div>

          <div className="row" style={{ flexWrap: 'wrap' }}>
            {[21, 17, 8].map((major) => (
              <button
                key={major}
                type="button"
                className="btn btn-sm"
                disabled={installingJava !== null}
                onClick={() => void handleInstallJava(major)}
              >
                <Download size={13} />
                {installingJava === major ? `Installing Java ${major}...` : `Install Temurin Java ${major}`}
              </button>
            ))}
          </div>

          <div>
            <label className="field-label">Custom Global Java Override (Leave blank for Automatic)</label>
            <div className="row">
              <input
                className="input"
                value={draft.javaPath}
                onChange={(e) => setDraft({ ...draft, javaPath: e.target.value })}
                placeholder="Automatic (recommended)"
              />
              <button
                type="button"
                className="btn btn-sm"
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
                  className="btn btn-sm"
                  onClick={() => setDraft({ ...draft, javaPath: '' })}
                >
                  Auto
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 165, overflowY: 'auto' }}>
            {javaRuntimes.map((rt) => (
              <div
                key={rt.id}
                className="row-between"
                style={{
                  fontSize: 12,
                  padding: '6px 9px',
                  borderRadius: 6,
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <strong>Java {rt.majorVersion}</strong> ({rt.version}) • {rt.vendor}{' '}
                  {rt.isManaged && <span className="badge badge-accent">Managed</span>}
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {rt.path}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setDraft({ ...draft, javaPath: rt.path })}
                >
                  Use
                </button>
              </div>
            ))}
            {javaRuntimes.length === 0 && (
              <div className="banner banner-warning">
                No local Java runtimes detected yet. Use one of the Install Temurin buttons above.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Accounts, API Keys & Cape Service */}
      <div className="card stack" style={{ gap: 14 }}>
        <div className="row">
          <KeyRound size={17} color="var(--accent-hover)" />
          <h2 style={{ margin: 0, fontSize: 16 }}>Accounts, Provider API Keys & Cape Backend</h2>
        </div>

        <div className="grid-2">
          <div className="card-elevated stack" style={{ gap: 8 }}>
            <div className="row-between">
              <strong style={{ fontSize: 13.5 }}>CurseForge Core API Key</strong>
              <span className={`badge ${cfConfigured ? 'badge-success' : 'badge-warning'}`}>
                {cfConfigured ? (
                  <>
                    <CheckCircle2 size={12} /> Stored Securely
                  </>
                ) : (
                  'Not Configured'
                )}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              Required by CurseForge’s developer terms. Obtain a personal key from{' '}
              <code>console.curseforge.com</code>. Stored encrypted via Windows DPAPI / OS Keychain and never logged.
            </div>
            <div className="row">
              <input
                type="password"
                className="input"
                placeholder={cfConfigured ? 'Enter new key to replace stored key...' : 'Paste your CurseForge API key...'}
                value={cfKeyInput}
                onChange={(e) => setCfKeyInput(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={!cfKeyInput.trim()}
                onClick={() => void handleSaveCurseForgeKey()}
              >
                Save Key
              </button>
              {cfConfigured && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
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

          <div className="card-elevated stack" style={{ gap: 8 }}>
            <strong style={{ fontSize: 13.5 }}>Custom Microsoft Entra / Azure App Client ID (Optional)</strong>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              Optional: Standard Microsoft browser sign-in works out of the box. Enter your own public Entra Client ID only if you want Device Code sign-in with your own Azure App Registration.
            </div>
            <input
              className="input"
              placeholder="Optional — leave blank to use standard Microsoft sign-in"
              value={draft.microsoftClientId}
              onChange={(e) => setDraft({ ...draft, microsoftClientId: e.target.value })}
            />
          </div>
        </div>

        <div className="card-elevated stack" style={{ gap: 10 }}>
          <strong style={{ fontSize: 13.5 }}>Remote Ember Store & Cape Auto-Sync Backend URL</strong>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Point <strong>Ember Client</strong> to your hosted instance of <code>server/cape-service</code> (e.g. your Calagopus egg or reverse-proxied HTTPS URL). Set the same URL as the <code>EMBER_BACKEND_URL</code> GitHub repository variable so GitHub Releases bake it in and friends auto-receive new capes & cosmetics every 15 seconds with zero setup.
          </div>
          <input
            className="input"
            placeholder="https://store.yourdomain.com or http://your-node-ip:port (blank = local-only)"
            value={draft.capeBackendUrl}
            onChange={(e) => setDraft({ ...draft, capeBackendUrl: e.target.value })}
          />
          {draft.capeBackendUrl.trim().toLowerCase().startsWith('http://') &&
            !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(draft.capeBackendUrl.trim()) && (
              <div className="banner banner-warning">
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  Plain <code>http://</code> works for testing direct panel IP:port allocations, but putting an HTTPS reverse proxy (Cloudflare / Nginx / Caddy) in front of your server is strongly recommended before sharing publicly so your Owner Studio Admin Token is encrypted in transit.
                </div>
              </div>
            )}

          {isStudio && (
            <div style={{ paddingTop: 8, borderTop: '1px solid var(--border-color)' }} className="stack">
              <div className="row-between">
                <strong style={{ fontSize: 13 }}>Owner Studio Admin Token (Private — Stored Only on Your PC)</strong>
                <span className={`badge ${studioTokenConfigured ? 'badge-success' : 'badge-warning'}`}>
                  {studioTokenConfigured ? 'Stored Securely' : 'Not Set'}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                Matches <code>EMBER_CAPE_ADMIN_TOKEN</code> on your hosted backend so only your PC can publish/edit/grant capes & cosmetics online. Encrypted locally via Windows DPAPI and never included in exported <code>.exe</code> files.
              </div>
              <div className="row">
                <input
                  type="password"
                  className="input"
                  placeholder={studioTokenConfigured ? 'Enter new token to replace...' : 'Paste EMBER_CAPE_ADMIN_TOKEN...'}
                  value={studioTokenInput}
                  onChange={(e) => setStudioTokenInput(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={!studioTokenInput.trim()}
                  onClick={async () => {
                    const res = await window.ember.settings.setStudioAdminToken(studioTokenInput);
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
                    className="btn btn-sm btn-danger"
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

      {/* JVM Args, Logs & Privacy */}
      <div className="grid-2">
        <div className="card stack" style={{ gap: 10 }}>
          <div className="row-between">
            <h2 style={{ margin: 0, fontSize: 16 }}>Custom JVM Launch Arguments</h2>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setDraft({ ...draft, customJvmArgs: DEFAULT_JVM_ARGS })}
            >
              <RotateCcw size={13} /> Reset Defaults
            </button>
          </div>
          <div className="banner banner-warning">
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              Invalid JVM flags can prevent Minecraft from starting. Use Reset Defaults if a game fails to initialize the JVM.
            </div>
          </div>
          <textarea
            className="textarea"
            rows={3}
            value={draft.customJvmArgs}
            onChange={(e) => setDraft({ ...draft, customJvmArgs: e.target.value })}
          />
        </div>

        <div className="card stack" style={{ gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Logs, Accessibility & Privacy</h2>
          <div className="row-between">
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>Launcher Logs & Data Directory</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
                <code>{draft.logsDirectory}</code>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void window.ember.system.openPath(draft.logsDirectory)}
            >
              <FolderOpen size={13} /> Open
            </button>
          </div>

          <label className="row-between" style={{ fontSize: 12.5, cursor: 'pointer' }}>
            <span>Reduced visual effects & glow animations</span>
            <input
              type="checkbox"
              checked={draft.appearance.reducedEffects}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  appearance: { ...draft.appearance, reducedEffects: e.target.checked },
                })
              }
              style={{ accentColor: 'var(--accent)' }}
            />
          </label>

          <label className="row-between" style={{ fontSize: 12.5, cursor: 'pointer' }}>
            <span>Mask Minecraft username in live launcher console logs</span>
            <input
              type="checkbox"
              checked={draft.privacyMaskUsernamesInLogs}
              onChange={(e) =>
                setDraft({ ...draft, privacyMaskUsernamesInLogs: e.target.checked })
              }
              style={{ accentColor: 'var(--accent)' }}
            />
          </label>

          <div className="banner">
            <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              Access tokens, authorization codes, and API keys are always redacted from logs and stored exclusively via OS-level credential encryption.
            </div>
          </div>

          <div style={{ paddingTop: 8, borderTop: '1px solid var(--border-color)' }} className="stack">
            <div className="row-between">
              <div>
                <div style={{ fontSize: 13, fontWeight: 700 }}>
                  Ember Client Automatic Updates (GitHub Releases)
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  Installed version: <code>v{systemInfo?.appVersion ?? '0.1.0'}</code> • Updates
                  silently with no setup prompts whenever Minecraft is closed, or automatically
                  after you exit Minecraft.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={
                  checkingUpdate ||
                  updateStatus?.phase === 'downloading' ||
                  updateStatus?.phase === 'installing'
                }
                onClick={async () => {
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
                }}
              >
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
                        className="btn btn-sm btn-primary"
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
                        <Download size={13} />
                        {downloadingUpdate ? 'Downloading...' : 'Download Release'}
                      </button>
                    )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
