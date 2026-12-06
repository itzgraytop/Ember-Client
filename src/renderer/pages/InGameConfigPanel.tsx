import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import type { EmberClientConfig, Profile, Waypoint } from '../../shared/types';
import { createDefaultEmberClientConfig, detectKeybindConflicts } from '../../shared/defaults';

interface InGameConfigPanelProps {
  profile: Profile;
  onNotify: (msg: string) => void;
}

type HudWidgetKey = 'fps' | 'keystrokes' | 'cps' | 'coordinates' | 'armorStatus';

const HUD_WIDGET_META: Record<HudWidgetKey, { label: string; sample: string }> = {
  fps: { label: 'FPS Display', sample: '240 FPS' },
  keystrokes: { label: 'Keystrokes', sample: 'W / A S D • SPACE' },
  cps: { label: 'CPS Counter', sample: 'LMB 9 | RMB 4 CPS' },
  coordinates: { label: 'Coordinates & Dir', sample: 'XYZ 128, 64, -42 • N' },
  armorStatus: { label: 'Armor & Effects', sample: 'Helm 98% • Speed II' },
};

export const InGameConfigPanel: React.FC<InGameConfigPanelProps> = ({ profile, onNotify }) => {
  const [config, setConfig] = useState<EmberClientConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedWidget, setSelectedWidget] = useState<HudWidgetKey>('fps');
  const [newWpName, setNewWpName] = useState('');
  const [newWpX, setNewWpX] = useState('0');
  const [newWpY, setNewWpY] = useState('64');
  const [newWpZ, setNewWpZ] = useState('0');
  const [newWpDim, setNewWpDim] = useState<Waypoint['dimension']>('minecraft:overworld');
  const [newWpColor, setNewWpColor] = useState('#ef4444');

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragKeyRef = useRef<HudWidgetKey | null>(null);

  useEffect(() => {
    window.ember.emberConfig
      .get(profile.id)
      .then(setConfig)
      .catch(() => setConfig(createDefaultEmberClientConfig()));
  }, [profile.id]);

  if (!config) return <div className="card">Loading per-profile Ember Client configuration...</div>;

  const conflicts = detectKeybindConflicts(config);

  const persist = async (next: EmberClientConfig) => {
    setConfig(next);
    setSaving(true);
    try {
      await window.ember.emberConfig.save(profile.id, next);
      onNotify(`Saved in-game Ember Client settings for "${profile.name}".`);
    } finally {
      setSaving(false);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const key = dragKeyRef.current;
    const box = canvasRef.current;
    if (!key || !box) return;
    const rect = box.getBoundingClientRect();
    const nx = Math.max(0.01, Math.min(0.84, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.02, Math.min(0.86, (e.clientY - rect.top) / rect.height));
    setConfig((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        modules: {
          ...prev.modules,
          [key]: {
            ...prev.modules[key],
            hud: {
              ...prev.modules[key].hud,
              x: Number(nx.toFixed(3)),
              y: Number(ny.toFixed(3)),
            },
          },
        },
      };
    });
  };

  const addWaypoint = () => {
    if (!newWpName.trim()) return;
    const wp: Waypoint = {
      id: `${Date.now()}`,
      name: newWpName.trim(),
      x: Number(newWpX) || 0,
      y: Number(newWpY) || 64,
      z: Number(newWpZ) || 0,
      dimension: newWpDim,
      color: newWpColor,
      enabled: true,
    };
    const next: EmberClientConfig = {
      ...config,
      modules: {
        ...config.modules,
        waypoints: {
          ...config.modules.waypoints,
          items: [...config.modules.waypoints.items, wp],
        },
      },
    };
    setNewWpName('');
    setConfig(next);
  };

  const removeWaypoint = (id: string) => {
    setConfig({
      ...config,
      modules: {
        ...config.modules,
        waypoints: {
          ...config.modules.waypoints,
          items: config.modules.waypoints.items.filter((w) => w.id !== id),
        },
      },
    });
  };

  const activeWidget = config.modules[selectedWidget];

  return (
    <div className="stack">
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <strong style={{ fontSize: 15 }}>In-Game Ember Client Modules & HUD Layout</strong>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Synced directly to <code>config/ember-client.json</code> inside this profile. 100% fair, client-side utility modules only.
          </div>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setConfig(createDefaultEmberClientConfig())}
          >
            <RotateCcw size={13} /> Reset Defaults
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={saving}
            onClick={() => void persist(config)}
          >
            <Save size={13} /> {saving ? 'Saving...' : 'Save Profile Config'}
          </button>
        </div>
      </div>

      {profile.loader !== 'fabric' && (
        <div className="banner banner-warning">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            This profile uses <strong>{profile.loader}</strong>. The bundled Ember Client in-game mod source currently targets <strong>Fabric</strong>; your config is still saved here for future loader ports.
          </div>
        </div>
      )}

      {conflicts.length > 0 && (
        <div className="banner banner-danger">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Keybind Conflict Detected:</strong>{' '}
            {conflicts.map((c) => `${c.keybind} (${c.actions.join(' vs ')})`).join(' • ')}
          </div>
        </div>
      )}

      {/* Interactive Drag-and-Drop HUD Canvas */}
      <div className="card-elevated stack" style={{ gap: 10 }}>
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <span className="field-label" style={{ marginBottom: 0 }}>
            Interactive HUD Editor (Drag widgets to position • Click a widget to scale)
          </span>
          <div className="row" style={{ fontSize: 12 }}>
            <span>Selected: <strong>{HUD_WIDGET_META[selectedWidget].label}</strong></span>
            <label className="row" style={{ gap: 6 }}>
              Scale
              <input
                type="range"
                min={0.6}
                max={1.8}
                step={0.1}
                value={activeWidget.hud.scale}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    modules: {
                      ...config.modules,
                      [selectedWidget]: {
                        ...activeWidget,
                        hud: { ...activeWidget.hud, scale: parseFloat(e.target.value) },
                      },
                    },
                  })
                }
                style={{ width: 90, accentColor: 'var(--accent)' }}
              />
              <span>{activeWidget.hud.scale.toFixed(1)}x</span>
            </label>
          </div>
        </div>

        <div
          ref={canvasRef}
          onPointerMove={handlePointerMove}
          onPointerUp={() => {
            dragKeyRef.current = null;
          }}
          onPointerLeave={() => {
            dragKeyRef.current = null;
          }}
          style={{
            position: 'relative',
            width: '100%',
            height: 240,
            borderRadius: 8,
            border: '1px solid var(--border-strong)',
            background:
              'linear-gradient(180deg, rgba(24,12,14,0.9) 0%, rgba(11,8,9,0.95) 60%, rgba(28,16,12,0.8) 100%)',
            overflow: 'hidden',
            userSelect: 'none',
          }}
        >
          {/* Crosshair guide */}
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              transform: 'translate(-50%, -50%)',
              color: 'rgba(255,255,255,0.28)',
              fontSize: 18,
              pointerEvents: 'none',
            }}
          >
            +
          </div>

          {(Object.keys(HUD_WIDGET_META) as HudWidgetKey[]).map((key) => {
            const mod = config.modules[key];
            if (!mod.enabled) return null;
            const isSel = selectedWidget === key;
            return (
              <div
                key={key}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  dragKeyRef.current = key;
                  setSelectedWidget(key);
                }}
                style={{
                  position: 'absolute',
                  left: `${mod.hud.x * 100}%`,
                  top: `${mod.hud.y * 100}%`,
                  transform: `scale(${mod.hud.scale})`,
                  transformOrigin: 'top left',
                  padding: '5px 9px',
                  borderRadius: 5,
                  background: 'rgba(12, 7, 8, 0.85)',
                  border: `1px solid ${isSel ? 'var(--accent-hover)' : 'var(--border-strong)'}`,
                  color: '#f5eeee',
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'grab',
                  boxShadow: isSel ? '0 0 12px var(--ember-glow)' : 'none',
                }}
              >
                {HUD_WIDGET_META[key].sample}
              </div>
            );
          })}
        </div>
      </div>

      {/* Keybinds & Core Module Toggles */}
      <div className="grid-2">
        <div className="card-elevated stack" style={{ gap: 10 }}>
          <strong style={{ fontSize: 13.5 }}>HUD Modules</strong>
          {(Object.keys(HUD_WIDGET_META) as HudWidgetKey[]).map((key) => (
            <label key={key} className="row-between" style={{ fontSize: 12.5, cursor: 'pointer' }}>
              <span>{HUD_WIDGET_META[key].label}</span>
              <input
                type="checkbox"
                checked={config.modules[key].enabled}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    modules: {
                      ...config.modules,
                      [key]: { ...config.modules[key], enabled: e.target.checked },
                    },
                  })
                }
                style={{ accentColor: 'var(--accent)' }}
              />
            </label>
          ))}
        </div>

        <div className="card-elevated stack" style={{ gap: 10 }}>
          <strong style={{ fontSize: 13.5 }}>Keybinds, Zoom, Capes & Safe Performance</strong>

          <div className="grid-2">
            <div>
              <label className="field-label">In-Game Menu Key</label>
              <input
                className="input"
                value={config.menuKeybind}
                onChange={(e) => setConfig({ ...config, menuKeybind: e.target.value.toUpperCase() })}
                placeholder="RSHIFT"
              />
            </div>
            <div>
              <label className="field-label">Zoom Keybind</label>
              <input
                className="input"
                value={config.modules.zoom.keybind}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    modules: {
                      ...config.modules,
                      zoom: { ...config.modules.zoom, keybind: e.target.value.toUpperCase() },
                    },
                  })
                }
                placeholder="C"
              />
            </div>
          </div>

          <div>
            <div className="row-between">
              <span className="field-label" style={{ marginBottom: 0 }}>
                Zoom Magnification
              </span>
              <span className="badge">{config.modules.zoom.zoomFactor.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={2}
              max={8}
              step={0.5}
              value={config.modules.zoom.zoomFactor}
              onChange={(e) =>
                setConfig({
                  ...config,
                  modules: {
                    ...config.modules,
                    zoom: { ...config.modules.zoom, zoomFactor: parseFloat(e.target.value) },
                  },
                })
              }
              style={{ width: '100%', accentColor: 'var(--accent)' }}
            />
          </div>

          <label className="row-between" style={{ fontSize: 12.5, cursor: 'pointer' }}>
            <span>Render Ember Client Capes (respects Mojang capes)</span>
            <input
              type="checkbox"
              checked={config.modules.capes.enabled}
              onChange={(e) =>
                setConfig({
                  ...config,
                  modules: {
                    ...config.modules,
                    capes: { ...config.modules.capes, enabled: e.target.checked },
                  },
                })
              }
              style={{ accentColor: 'var(--accent)' }}
            />
          </label>

          <div className="row-between" style={{ fontSize: 12.5 }}>
            <span>Unfocused Window FPS Limit (Safe Perf)</span>
            <select
              className="select"
              style={{ width: 130 }}
              value={config.modules.performance.unfocusedFpsLimit}
              onChange={(e) =>
                setConfig({
                  ...config,
                  modules: {
                    ...config.modules,
                    performance: {
                      ...config.modules.performance,
                      unfocusedFpsLimit: parseInt(e.target.value, 10),
                    },
                  },
                })
              }
            >
              <option value={0}>Disabled</option>
              <option value={15}>15 FPS</option>
              <option value={30}>30 FPS</option>
              <option value={60}>60 FPS</option>
            </select>
          </div>
        </div>
      </div>

      {/* Waypoints Editor */}
      <div className="card-elevated stack" style={{ gap: 10 }}>
        <div className="row-between">
          <strong style={{ fontSize: 13.5 }}>
            Waypoints ({config.modules.waypoints.items.length})
          </strong>
          <label className="row" style={{ gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={config.modules.waypoints.enabled}
              onChange={(e) =>
                setConfig({
                  ...config,
                  modules: {
                    ...config.modules,
                    waypoints: { ...config.modules.waypoints, enabled: e.target.checked },
                  },
                })
              }
              style={{ accentColor: 'var(--accent)' }}
            />
            Enable Waypoints
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1.5fr auto auto', gap: 8 }}>
          <input
            className="input"
            placeholder="Waypoint Name (e.g. Base)"
            value={newWpName}
            onChange={(e) => setNewWpName(e.target.value)}
          />
          <input className="input" type="number" value={newWpX} onChange={(e) => setNewWpX(e.target.value)} placeholder="X" />
          <input className="input" type="number" value={newWpY} onChange={(e) => setNewWpY(e.target.value)} placeholder="Y" />
          <input className="input" type="number" value={newWpZ} onChange={(e) => setNewWpZ(e.target.value)} placeholder="Z" />
          <select
            className="select"
            value={newWpDim}
            onChange={(e) => setNewWpDim(e.target.value as Waypoint['dimension'])}
          >
            <option value="minecraft:overworld">Overworld</option>
            <option value="minecraft:the_nether">Nether</option>
            <option value="minecraft:the_end">The End</option>
          </select>
          <input
            type="color"
            value={newWpColor}
            onChange={(e) => setNewWpColor(e.target.value)}
            style={{ width: 34, height: 34, padding: 0, border: '1px solid var(--border-color)', borderRadius: 6, background: 'transparent' }}
          />
          <button type="button" className="btn btn-sm btn-primary" onClick={addWaypoint}>
            <Plus size={14} /> Add
          </button>
        </div>

        {config.modules.waypoints.items.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {config.modules.waypoints.items.map((wp) => (
              <div key={wp.id} className="row-between" style={{ fontSize: 12.5, padding: '6px 10px', background: 'var(--bg-surface)', borderRadius: 6, border: '1px solid var(--border-color)' }}>
                <div className="row">
                  <span style={{ width: 10, height: 10, borderRadius: 99, background: wp.color, display: 'inline-block' }} />
                  <strong>{wp.name}</strong>
                  <span className="badge">
                    {wp.x}, {wp.y}, {wp.z}
                  </span>
                  <span className="badge">{wp.dimension.replace('minecraft:', '')}</span>
                </div>
                <button type="button" className="btn btn-sm btn-danger" onClick={() => removeWaypoint(wp.id)}>
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
