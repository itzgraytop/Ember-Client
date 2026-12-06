import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Info,
  Search,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  UserX,
} from 'lucide-react';
import type { CapeAsset, CapeServiceState, MinecraftAccount, NavSection } from '../../shared/types';
import { CapePreview3D } from '../components/CapePreview3D';

interface CapesPageProps {
  activeAccount: MinecraftAccount | null;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string) => void;
}

export const CapesPage: React.FC<CapesPageProps> = ({
  activeAccount,
  onNavigate,
  onNotify,
}) => {
  const [state, setState] = useState<CapeServiceState | null>(null);
  const [selectedCapeId, setSelectedCapeId] = useState<string | null>(null);
  const [uploadName, setUploadName] = useState('');
  const [pendingDataUrl, setPendingDataUrl] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookedUpUser, setLookedUpUser] = useState<{
    uuid: string;
    formattedUuid: string;
    username: string;
  } | null>(null);

  const actor = activeAccount?.username ?? 'Local Admin';

  const loadState = async () => {
    const s = await window.ember.capes.getState();
    setState(s);
    if (!selectedCapeId && s.capes.length > 0) {
      setSelectedCapeId(s.capes[0].id);
    }
  };

  useEffect(() => {
    void loadState();
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.png')) {
      setUploadError('Only .png cape textures are supported.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setUploadError('Cape PNG exceeds the 2 MB maximum file size.');
      return;
    }
    if (!uploadName) {
      setUploadName(file.name.replace(/\.png$/i, ''));
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPendingDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingDataUrl) {
      setUploadError('Select a PNG file first.');
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const created = await window.ember.capes.upload(uploadName || 'Ember Cape', pendingDataUrl, actor);
      setPendingDataUrl(null);
      setUploadName('');
      await loadState();
      setSelectedCapeId(created.id);
      onNotify(`Uploaded cape "${created.name}" (${created.width}×${created.height}).`);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupLoading(true);
    try {
      const player = await window.ember.capes.lookupPlayer(lookupQuery);
      setLookedUpUser(player);
    } catch (err) {
      setLookedUpUser(null);
      setLookupError(err instanceof Error ? err.message : String(err));
    } finally {
      setLookupLoading(false);
    }
  };

  const handleAssign = async (uuid: string, username: string, capeId: string | null) => {
    try {
      await window.ember.capes.assign({ uuid, username, capeId, actor });
      await loadState();
      onNotify(
        capeId
          ? `Assigned cape to ${username}.`
          : `Removed custom Ember cape from ${username}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleOptIn = async (uuid: string, username: string, optedIn: boolean) => {
    try {
      await window.ember.capes.setOptIn({ uuid, username, optedIn, actor });
      await loadState();
      onNotify(
        optedIn
          ? `${username} opted in to Ember Client capes.`
          : `${username} opted out of Ember Client capes.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
    }
  };

  const selectedCape: CapeAsset | null =
    state?.capes.find((c) => c.id === selectedCapeId) ?? null;

  const previewUrl = pendingDataUrl ?? selectedCape?.dataUrl ?? null;
  const previewName = pendingDataUrl
    ? `${uploadName || 'Pending Upload'} (Unsaved)`
    : selectedCape?.name;

  const lookedUpAssignment = lookedUpUser
    ? state?.assignments.find((a) => a.uuid === lookedUpUser.uuid)
    : null;

  const ownAssignment = activeAccount
    ? state?.assignments.find((a) => a.uuid === activeAccount.id)
    : null;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Custom Ember Client Capes</h1>
          <p className="page-subtitle">
            Upload, validate, preview in 3D, and assign custom capes for opted-in Ember Client users.
          </p>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => onNavigate('settings')}>
          Configure Cape Backend URL
        </button>
      </div>

      {/* Honest Mode & Visibility Banners */}
      {state && (
        <div
          className={`banner ${
            state.mode === 'remote' && state.connected
              ? 'banner-success'
              : 'banner-warning'
          }`}
        >
          {state.mode === 'remote' && state.connected ? (
            <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 1 }} />
          ) : (
            <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
          )}
          <div>
            <strong>
              {state.mode === 'remote'
                ? state.connected
                  ? 'Remote Cape Service Connected'
                  : 'Remote Cape Service Offline'
                : 'Local Development Mode (Not Syncing Globally Yet)'}
            </strong>
            <div>{state.statusMessage}</div>
          </div>
        </div>
      )}

      <div className="banner">
        <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
        <div>
          <strong>Visibility & Official Cape Policy:</strong> Custom Ember Client capes are visible{' '}
          <strong>only to players running Ember Client</strong> (or a compatible Ember Client module) on
          profiles with Ember capes enabled. Standard Vanilla profiles without the Ember module cannot
          display Ember-only capes. Ember Client <strong>never</strong> impersonates or overwrites official
          Mojang/Microsoft capes.
        </div>
      </div>

      {/* Top Grid: 3D Preview + Upload Form */}
      <div className="grid-2">
        <CapePreview3D
          capeDataUrl={previewUrl}
          capeName={previewName}
          skinUuid={lookedUpUser?.uuid ?? activeAccount?.id}
          skinUsername={lookedUpUser?.username ?? activeAccount?.username}
          skinUrl={lookedUpUser ? undefined : activeAccount?.skinUrl}
          cosmeticCategory="cape"
        />

        <div className="card stack" style={{ gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Upload & Validate Cape PNG</h2>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Accepted format: <strong>PNG</strong>, 2:1 aspect ratio (<strong>64×32</strong> standard, or HD
            128×64, 256×128, 512×256, 1024×512), max <strong>2 MB</strong>. Transparency is checked automatically.
          </div>

          {uploadError && <div className="banner banner-danger">{uploadError}</div>}

          <form onSubmit={handleUpload} className="stack" style={{ gap: 10 }}>
            <div>
              <label className="field-label" htmlFor="cape-name">
                Cape Name
              </label>
              <input
                id="cape-name"
                className="input"
                value={uploadName}
                onChange={(e) => setUploadName(e.target.value)}
                placeholder="e.g. Crimson Founder Cape"
              />
            </div>

            <div>
              <label className="field-label" htmlFor="cape-file">
                Cape Texture (.png)
              </label>
              <input
                id="cape-file"
                type="file"
                accept="image/png"
                onChange={handleFileChange}
                className="input"
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={uploading || !pendingDataUrl}
            >
              <Upload size={14} /> {uploading ? 'Validating & Saving...' : 'Upload to Cape Library'}
            </button>
          </form>

          {/* Signed-in User Self Opt-Out / Remove Control */}
          {activeAccount && (
            <div
              className="card-elevated stack"
              style={{ gap: 8, marginTop: 'auto', borderColor: 'var(--border-strong)' }}
            >
              <div className="row-between">
                <div className="row">
                  <Shield size={15} color="var(--accent-hover)" />
                  <strong style={{ fontSize: 13 }}>Your Account ({activeAccount.username})</strong>
                </div>
                <span className={`badge ${ownAssignment?.optedIn === false ? 'badge-warning' : 'badge-success'}`}>
                  {ownAssignment?.optedIn === false ? 'Opted Out' : 'Opted In'}
                </span>
              </div>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                {selectedCape && ownAssignment?.optedIn !== false && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() =>
                      void handleAssign(activeAccount.id, activeAccount.username, selectedCape.id)
                    }
                  >
                    Assign Selected Cape to Me
                  </button>
                )}
                {ownAssignment?.capeId && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleAssign(activeAccount.id, activeAccount.username, null)}
                  >
                    Remove My Cape
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    void handleToggleOptIn(
                      activeAccount.id,
                      activeAccount.username,
                      ownAssignment?.optedIn === false
                    )
                  }
                >
                  {ownAssignment?.optedIn === false ? 'Opt Back In' : 'Opt Out of Ember Capes'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Cape Library */}
      <div className="card stack" style={{ gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>
          Cape Library ({state?.capes.length ?? 0})
        </h2>

        {!state || state.capes.length === 0 ? (
          <div className="banner">
            No capes uploaded yet. Upload a 64×32 (or HD 2:1) PNG texture above to preview it on the 3D player model.
          </div>
        ) : (
          <div className="grid-3">
            {state.capes.map((cape) => {
              const usageCount = state.assignments.filter(
                (a) => a.capeId === cape.id && a.optedIn
              ).length;
              const isSelected = selectedCapeId === cape.id;
              return (
                <div
                  key={cape.id}
                  className="card-elevated stack"
                  style={{
                    gap: 8,
                    borderColor: isSelected ? 'var(--accent)' : 'var(--border-color)',
                  }}
                >
                  <div className="row" style={{ gap: 10 }}>
                    <img
                      src={cape.dataUrl}
                      alt={cape.name}
                      style={{
                        width: 64,
                        height: 32,
                        imageRendering: 'pixelated',
                        borderRadius: 4,
                        border: '1px solid var(--border-color)',
                        background: '#090708',
                      }}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{cape.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                        {cape.width}×{cape.height} • {Math.max(1, Math.round(cape.fileSize / 1024))} KB •{' '}
                        {cape.hasTransparency ? 'Alpha PNG' : 'Opaque PNG'}
                      </div>
                    </div>
                  </div>
                  <div className="row-between">
                    <span className="badge">{usageCount} assigned</span>
                    <div className="row" style={{ gap: 5 }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${isSelected ? 'btn-primary' : ''}`}
                        onClick={() => {
                          setPendingDataUrl(null);
                          setSelectedCapeId(cape.id);
                        }}
                      >
                        <Eye size={12} /> Preview
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={async () => {
                          if (!confirm(`Delete cape "${cape.name}"?`)) return;
                          await window.ember.capes.delete(cape.id, actor);
                          await loadState();
                          onNotify(`Deleted cape "${cape.name}".`);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* User Lookup & Assignment + Active Assignments */}
      <div className="grid-2">
        <div className="card stack" style={{ gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Assign Cape by Minecraft Username or UUID</h2>
          <form onSubmit={handleLookup} className="row">
            <input
              className="input"
              value={lookupQuery}
              onChange={(e) => setLookupQuery(e.target.value)}
              placeholder="Minecraft username or UUID..."
            />
            <button type="submit" className="btn btn-primary" disabled={lookupLoading}>
              <Search size={14} /> {lookupLoading ? 'Looking up...' : 'Lookup'}
            </button>
          </form>

          {lookupError && <div className="banner banner-danger">{lookupError}</div>}

          {lookedUpUser && (
            <div className="card-elevated stack" style={{ gap: 10 }}>
              <div className="row-between">
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{lookedUpUser.username}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    UUID: <code>{lookedUpUser.formattedUuid}</code>
                  </div>
                </div>
                <span
                  className={`badge ${
                    lookedUpAssignment?.optedIn === false ? 'badge-warning' : 'badge-success'
                  }`}
                >
                  {lookedUpAssignment?.optedIn === false ? 'Opted Out' : 'Opted In'}
                </span>
              </div>

              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Visible to: <strong>Ember Client users</strong> (when player is opted in and running a cape-enabled profile).
              </div>

              <div className="row" style={{ flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={!selectedCape || lookedUpAssignment?.optedIn === false}
                  onClick={() =>
                    selectedCape &&
                    void handleAssign(lookedUpUser.uuid, lookedUpUser.username, selectedCape.id)
                  }
                >
                  {lookedUpAssignment?.capeId ? 'Replace with Selected Cape' : 'Assign Selected Cape'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!lookedUpAssignment?.capeId}
                  onClick={() => void handleAssign(lookedUpUser.uuid, lookedUpUser.username, null)}
                >
                  Remove Cape
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    void handleToggleOptIn(
                      lookedUpUser.uuid,
                      lookedUpUser.username,
                      lookedUpAssignment?.optedIn === false
                    )
                  }
                >
                  {lookedUpAssignment?.optedIn === false ? (
                    <>
                      <UserCheck size={13} /> Opt In
                    </>
                  ) : (
                    <>
                      <UserX size={13} /> Opt Out
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Current Assignments List */}
          <div>
            <span className="field-label">Current Assignments ({state?.assignments.length ?? 0})</span>
            {!state || state.assignments.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                No user cape assignments yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {state.assignments.map((a) => {
                  const cape = state.capes.find((c) => c.id === a.capeId);
                  return (
                    <div key={a.uuid} className="row-between" style={{ fontSize: 12.5, padding: '7px 10px', background: 'var(--bg-elevated)', borderRadius: 6, border: '1px solid var(--border-color)' }}>
                      <div>
                        <strong>{a.username}</strong>{' '}
                        <span className="badge">
                          {!a.optedIn ? 'Opted Out' : cape ? cape.name : 'No Cape'}
                        </span>
                      </div>
                      {a.capeId && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void handleAssign(a.uuid, a.username, null)}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Audit Record */}
        <div className="card stack" style={{ gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Cape Audit Log</h2>
          {!state || state.auditLog.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Cape uploads, assignments, replacements, removals, and opt-out actions are recorded here.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 340, overflowY: 'auto' }}>
              {state.auditLog.slice(0, 40).map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-color)',
                    fontSize: 12,
                  }}
                >
                  <div className="row-between">
                    <span className="badge">{entry.action}</span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {new Date(entry.timestamp).toLocaleString()} • {entry.mode}
                    </span>
                  </div>
                  <div style={{ marginTop: 4 }}>{entry.details}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                    Actor: {entry.actor}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
