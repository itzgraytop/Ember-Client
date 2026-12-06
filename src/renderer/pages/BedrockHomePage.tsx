import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ExternalLink,
  Flame,
  FolderOpen,
  Globe,
  Info,
  Package,
  Play,
  Plus,
  RefreshCw,
  Server,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BedrockChannel, BedrockInstallationInfo, BedrockProfile } from '../../shared/types';

interface BedrockHomePageProps {
  onNotify: (msg: string) => void;
  onSwitchToJava: () => void;
}

function cleanErr(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '').trim();
}

export const BedrockHomePage: React.FC<BedrockHomePageProps> = ({
  onNotify,
  onSwitchToJava,
}) => {
  const [info, setInfo] = useState<BedrockInstallationInfo | null>(null);
  const [profiles, setProfiles] = useState<BedrockProfile[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [scanning, setScanning] = useState(true);
  const [launching, setLaunching] = useState(false);

  // Add quick profile form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newChannel, setNewChannel] = useState<BedrockChannel>('release');
  const [newServerHost, setNewServerHost] = useState('');
  const [newServerPort, setNewServerPort] = useState('19132');

  const refresh = async () => {
    setScanning(true);
    try {
      const [det, profs] = await Promise.all([
        window.ember.bedrock.detect(),
        window.ember.bedrock.listProfiles(),
      ]);
      setInfo(det);
      setProfiles(profs);
      setSelectedId((prev) => (prev && profs.some((p) => p.id === prev) ? prev : profs[0]?.id ?? ''));
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const selectedProfile = profiles.find((p) => p.id === selectedId) ?? profiles[0] ?? null;
  const selectedChannelReady =
    selectedProfile?.channel === 'preview'
      ? Boolean(info?.previewInstalled)
      : Boolean(info?.releaseInstalled);

  const handleLaunch = async () => {
    if (!selectedProfile) return;
    setLaunching(true);
    try {
      const msg = await window.ember.bedrock.launch(selectedProfile.id);
      onNotify(msg);
      await refresh();
    } catch (err) {
      onNotify(cleanErr(err));
    } finally {
      setLaunching(false);
    }
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = await window.ember.bedrock.createProfile({
      name: newName.trim(),
      channel: newChannel,
      serverName: newServerHost.trim() ? newName.trim() : undefined,
      serverHost: newServerHost.trim() || undefined,
      serverPort: newServerHost.trim() ? parseInt(newServerPort, 10) || 19132 : undefined,
    });
    setNewName('');
    setNewServerHost('');
    setNewServerPort('19132');
    setShowAddForm(false);
    await refresh();
    setSelectedId(created.id);
    onNotify(`Created Bedrock profile "${created.name}".`);
  };

  const handleImportAddon = async () => {
    try {
      const file = await window.ember.bedrock.importAddon();
      if (file) {
        onNotify(`Sent ${file} to Minecraft: Bedrock Edition for import.`);
      }
    } catch (err) {
      onNotify(cleanErr(err));
    }
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      {/* Hero Bedrock Card */}
      <section
        className="card"
        style={{
          padding: 0,
          overflow: 'hidden',
          borderColor: 'var(--border-strong)',
        }}
      >
        <div
          style={{
            minHeight: 126,
            background: 'linear-gradient(135deg, #2d0b10 0%, #150b10 55%, #090708 100%)',
            padding: '18px 22px',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div className="row" style={{ gap: 14 }}>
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
                flexShrink: 0,
              }}
            >
              <Flame size={28} color="var(--accent-hover)" />
            </div>
            <div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>
                  {selectedProfile?.name ?? 'Minecraft: Bedrock Edition'}
                </h1>
                <span className="badge badge-accent">Bedrock Edition</span>
              </div>
              <div className="row" style={{ marginTop: 6, flexWrap: 'wrap', gap: 6 }}>
                <span className={`badge ${info?.releaseInstalled ? 'badge-success' : 'badge-warning'}`}>
                  {info?.releaseInstalled
                    ? `Release Installed${info.releaseVersion ? ` (v${info.releaseVersion})` : ''}`
                    : 'Release Not Installed'}
                </span>
                <span className={`badge ${info?.previewInstalled ? 'badge-success' : ''}`}>
                  {info?.previewInstalled
                    ? `Preview Installed${info.previewVersion ? ` (v${info.previewVersion})` : ''}`
                    : 'Preview Not Installed'}
                </span>
                {selectedProfile?.serverHost && (
                  <span className="badge">
                    <Server size={11} /> {selectedProfile.serverHost}:{selectedProfile.serverPort ?? 19132}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="row" style={{ flexWrap: 'wrap' }}>
            {info?.comMojangDir && (
              <button
                type="button"
                className="btn"
                onClick={() => void window.ember.system.openPath(info.comMojangDir!)}
              >
                <FolderOpen size={15} /> com.mojang
              </button>
            )}
            <button
              type="button"
              className="btn"
              disabled={!info?.installed}
              onClick={() => void handleImportAddon()}
              title="Import .mcpack, .mcaddon, .mcworld, or .mctemplate"
            >
              <Upload size={15} /> Import .mcpack / .mcworld
            </button>
            {selectedChannelReady ? (
              <button
                type="button"
                className="btn btn-primary btn-play"
                disabled={launching}
                onClick={() => void handleLaunch()}
              >
                <Play size={18} fill="currentColor" />
                {launching ? 'LAUNCHING...' : 'PLAY BEDROCK'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-play"
                onClick={() => void window.ember.bedrock.openStore()}
              >
                <ExternalLink size={17} />
                INSTALL BEDROCK
              </button>
            )}
          </div>
        </div>

        <div style={{ padding: '14px 22px 18px' }} className="stack">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <div className="row" style={{ flex: 1, minWidth: 240 }}>
              <label htmlFor="bedrock-profile-sel" style={{ fontSize: 12.5, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                Bedrock Profile:
              </label>
              <select
                id="bedrock-profile-sel"
                className="select"
                style={{ maxWidth: 340 }}
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.channel === 'preview' ? 'Preview' : 'Release'}
                    {p.serverHost ? ` • ${p.serverHost}` : ''})
                  </option>
                ))}
              </select>
            </div>

            <div className="row">
              <button
                type="button"
                className="btn btn-sm"
                disabled={scanning}
                onClick={() => void refresh()}
              >
                <RefreshCw size={13} /> {scanning ? 'Scanning...' : 'Rescan Installation'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => setShowAddForm((v) => !v)}
              >
                <Plus size={13} /> New Bedrock / Server Profile
              </button>
            </div>
          </div>

          {!scanning && info && !info.installed && (
            <div className="banner banner-warning">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div className="row-between" style={{ flex: 1, flexWrap: 'wrap' }}>
                <span>
                  <strong>Minecraft: Bedrock Edition for Windows</strong> was not detected on this PC.
                  Install your licensed copy from the Microsoft Store or Xbox App, then click{' '}
                  <strong>Rescan Installation</strong>.
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => void window.ember.bedrock.openStore()}
                >
                  <ExternalLink size={13} /> Open Microsoft Store
                </button>
              </div>
            </div>
          )}

          {showAddForm && (
            <form onSubmit={handleCreateProfile} className="card-elevated stack" style={{ gap: 10 }}>
              <strong style={{ fontSize: 13.5 }}>Create Bedrock Launch or Quick-Join Server Profile</strong>
              <div className="grid-3">
                <div>
                  <label className="field-label">Profile Name</label>
                  <input
                    className="input"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. The Hive PvP"
                    required
                  />
                </div>
                <div>
                  <label className="field-label">Channel</label>
                  <select
                    className="select"
                    value={newChannel}
                    onChange={(e) => setNewChannel(e.target.value as BedrockChannel)}
                  >
                    <option value="release">Bedrock Release</option>
                    <option value="preview">Bedrock Preview</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Quick-Join Server Host (Optional)</label>
                  <div className="row" style={{ gap: 6 }}>
                    <input
                      className="input"
                      value={newServerHost}
                      onChange={(e) => setNewServerHost(e.target.value)}
                      placeholder="geo.hivebedrock.network"
                    />
                    <input
                      className="input"
                      style={{ width: 82 }}
                      value={newServerPort}
                      onChange={(e) => setNewServerPort(e.target.value)}
                      placeholder="19132"
                    />
                  </div>
                </div>
              </div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-sm" onClick={() => setShowAddForm(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-sm btn-primary">
                  Save Bedrock Profile
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* Honest Edition Comparison Notice */}
      <div className="banner">
        <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
        <div className="row-between" style={{ flex: 1, flexWrap: 'wrap' }}>
          <span>
            <strong>Bedrock vs Java:</strong> Bedrock Edition launches your official Windows Store / Xbox
            App installation and supports <code>.mcpack</code>, <code>.mcaddon</code>, and{' '}
            <code>.mcworld</code> packages. For Fabric/Forge/NeoForge mods, Modrinth/CurseForge browsing,
            and Ember’s in-game HUD & custom cape module, switch to <strong>Java Edition</strong>.
          </span>
          <button type="button" className="btn btn-sm" onClick={onSwitchToJava}>
            Switch to Java Edition
          </button>
        </div>
      </div>

      {/* Bedrock Profiles + Worlds + Packs */}
      <div className="grid-2">
        {/* Saved Bedrock Profiles */}
        <div className="card stack" style={{ gap: 10 }}>
          <div className="row-between">
            <div className="row">
              <Server size={15} color="var(--accent-hover)" />
              <strong style={{ fontSize: 14 }}>Bedrock Launch Profiles ({profiles.length})</strong>
            </div>
          </div>
          <div className="stack" style={{ gap: 6 }}>
            {profiles.map((p) => (
              <div
                key={p.id}
                className="card-elevated row-between"
                style={{
                  padding: '8px 11px',
                  borderColor: p.id === selectedId ? 'var(--accent)' : 'var(--border-color)',
                  cursor: 'pointer',
                }}
                onClick={() => setSelectedId(p.id)}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{p.name}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    {p.channel === 'preview' ? 'Preview' : 'Release'}
                    {p.serverHost ? ` • ${p.serverHost}:${p.serverPort ?? 19132}` : ''}
                  </div>
                </div>
                {profiles.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={async (e) => {
                      e.stopPropagation();
                      await window.ember.bedrock.deleteProfile(p.id);
                      await refresh();
                    }}
                    title="Delete Bedrock profile"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Detected Bedrock Worlds */}
        <div className="card stack" style={{ gap: 10 }}>
          <div className="row">
            <Globe size={15} color="var(--accent-hover)" />
            <strong style={{ fontSize: 14 }}>
              Detected Bedrock Worlds ({info?.worlds.length ?? 0})
            </strong>
          </div>
          {!info || info.worlds.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              {info?.installed
                ? 'No local Bedrock worlds found in com.mojang/minecraftWorlds yet.'
                : 'Install Minecraft: Bedrock Edition to view and back up your local Bedrock worlds here.'}
            </div>
          ) : (
            <div className="stack" style={{ gap: 6, maxHeight: 220, overflowY: 'auto' }}>
              {info.worlds.map((w) => (
                <div key={w.folderName} className="card-elevated row-between" style={{ padding: '8px 11px' }}>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: 13 }}>{w.name}</strong>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      Updated {new Date(w.lastModified).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 5 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        const out = await window.ember.bedrock.backupWorld(w.path, w.name);
                        if (out) onNotify(`Exported Bedrock world backup to ${out}`);
                      }}
                    >
                      <Archive size={12} /> Backup
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void window.ember.system.openPath(w.path)}
                    >
                      <FolderOpen size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Installed Bedrock Resource / Behavior / Skin Packs */}
      <div className="card stack" style={{ gap: 10 }}>
        <div className="row-between">
          <div className="row">
            <Package size={15} color="var(--accent-hover)" />
            <strong style={{ fontSize: 14 }}>
              Installed Bedrock Packs ({info?.packs.length ?? 0})
            </strong>
          </div>
          {info?.installed && (
            <span className="badge badge-success">
              <CheckCircle2 size={11} /> com.mojang Connected
            </span>
          )}
        </div>
        {!info || info.packs.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            No custom resource, behavior, or skin packs found in <code>com.mojang</code>. Use{' '}
            <strong>Import .mcpack / .mcworld</strong> above to install Bedrock add-ons cleanly.
          </div>
        ) : (
          <div className="grid-3">
            {info.packs.map((pack) => (
              <div key={pack.id} className="card-elevated stack" style={{ gap: 5, padding: 11 }}>
                <div className="row-between">
                  <strong style={{ fontSize: 12.5 }}>{pack.name}</strong>
                  <span className="badge" style={{ textTransform: 'capitalize' }}>
                    {pack.packType}
                  </span>
                </div>
                {pack.description && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    {pack.description}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
