import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { AppearanceSettings, ThemePresetId } from '../../shared/types';
import { DEFAULT_APPEARANCE, THEME_PRESETS, sanitizeAccentColor } from '../../shared/defaults';

interface AppearancePopoverProps {
  appearance: AppearanceSettings;
  onChange: (next: AppearanceSettings) => void;
  onClose: () => void;
}

const ACCENT_SWATCHES = ['#dc2626', '#b91c1c', '#ef4444', '#ea580c', '#e11d48', '#d97706'];

export const AppearancePopover: React.FC<AppearancePopoverProps> = ({
  appearance,
  onChange,
  onClose,
}) => {
  const selectPreset = (presetId: ThemePresetId) => {
    const preset = THEME_PRESETS[presetId];
    onChange({
      ...appearance,
      preset: presetId,
      accentColor: preset.accent,
    });
  };

  const toggleCard = (key: keyof AppearanceSettings['homeCards']) => {
    onChange({
      ...appearance,
      homeCards: {
        ...appearance.homeCards,
        [key]: !appearance.homeCards[key],
      },
    });
  };

  return (
    <aside
      className="appearance-popover"
      role="dialog"
      aria-label="Launcher Appearance Controls"
    >
      <div className="row-between" style={{ marginBottom: 12 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 15 }}>Launcher Appearance</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            Saved automatically per user. Contrast is guarded for readability.
          </div>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onClose}
          aria-label="Close appearance controls"
        >
          <X size={14} />
        </button>
      </div>

      <div className="stack" style={{ gap: 13 }}>
        {/* Theme Presets */}
        <div>
          <span className="field-label">Theme Preset</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {(Object.keys(THEME_PRESETS) as ThemePresetId[]).map((id) => {
              const p = THEME_PRESETS[id];
              const active = appearance.preset === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => selectPreset(id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '8px 10px',
                    borderRadius: 7,
                    border: `1px solid ${active ? 'var(--accent)' : 'var(--border-color)'}`,
                    background: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    color: 'var(--text-primary)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>{p.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      {p.description}
                    </div>
                  </div>
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 5,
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

        {/* Accent Color */}
        <div>
          <span className="field-label">Accent Color</span>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {ACCENT_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onChange({ ...appearance, accentColor: hex })}
                title={hex}
                aria-label={`Set accent color ${hex}`}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 6,
                  background: hex,
                  border:
                    appearance.accentColor.toLowerCase() === hex
                      ? '2px solid #fff'
                      : '1px solid rgba(255,255,255,0.2)',
                  cursor: 'pointer',
                }}
              />
            ))}
            <input
              type="color"
              value={appearance.accentColor}
              onChange={(e) =>
                onChange({
                  ...appearance,
                  accentColor: sanitizeAccentColor(e.target.value),
                })
              }
              aria-label="Custom accent color"
              style={{
                width: 34,
                height: 26,
                padding: 0,
                background: 'transparent',
                border: '1px solid var(--border-color)',
                borderRadius: 5,
                cursor: 'pointer',
              }}
            />
          </div>
        </div>

        {/* Interface Scale */}
        <div>
          <div className="row-between">
            <span className="field-label" style={{ marginBottom: 0 }}>
              Interface Scale
            </span>
            <span className="badge">{Math.round(appearance.uiScale * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.85}
            max={1.2}
            step={0.05}
            value={appearance.uiScale}
            onChange={(e) =>
              onChange({
                ...appearance,
                uiScale: Math.min(1.2, Math.max(0.85, parseFloat(e.target.value))),
              })
            }
            style={{ width: '100%', accentColor: 'var(--accent)', marginTop: 6 }}
          />
        </div>

        {/* Spacing Density */}
        <div>
          <span className="field-label">Spacing Density</span>
          <div className="tabs" style={{ width: '100%' }}>
            <button
              type="button"
              className={`tab-btn ${appearance.density === 'comfortable' ? 'active' : ''}`}
              style={{ flex: 1 }}
              onClick={() => onChange({ ...appearance, density: 'comfortable' })}
            >
              Comfortable
            </button>
            <button
              type="button"
              className={`tab-btn ${appearance.density === 'compact' ? 'active' : ''}`}
              style={{ flex: 1 }}
              onClick={() => onChange({ ...appearance, density: 'compact' })}
            >
              Compact
            </button>
          </div>
        </div>

        {/* Home Screen Cards */}
        <div>
          <span className="field-label">Optional Home-Screen Cards</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {(
              [
                ['quickStats', 'Quick Profile & Java Overview'],
                ['recentProfiles', 'Recent Profiles Switcher'],
                ['clientModules', 'In-Game Ember Modules Summary'],
                ['voiceChatTip', 'Voice Chat Mod Integration Card'],
              ] as Array<[keyof AppearanceSettings['homeCards'], string]>
            ).map(([key, label]) => (
              <label
                key={key}
                className="row-between"
                style={{ fontSize: 12.5, cursor: 'pointer', padding: '3px 0' }}
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={appearance.homeCards[key]}
                  onChange={() => toggleCard(key)}
                  style={{ accentColor: 'var(--accent)' }}
                />
              </label>
            ))}
          </div>
        </div>

        {/* Reduced Effects */}
        <label className="row-between" style={{ fontSize: 12.5, cursor: 'pointer' }}>
          <span>Reduced visual effects & ambient glow</span>
          <input
            type="checkbox"
            checked={appearance.reducedEffects}
            onChange={(e) => onChange({ ...appearance, reducedEffects: e.target.checked })}
            style={{ accentColor: 'var(--accent)' }}
          />
        </label>

        {/* Restore Defaults */}
        <button
          type="button"
          className="btn"
          onClick={() =>
            onChange({
              ...DEFAULT_APPEARANCE,
              homeCards: { ...DEFAULT_APPEARANCE.homeCards },
            })
          }
        >
          <RotateCcw size={14} />
          Restore Default Appearance
        </button>
      </div>
    </aside>
  );
};
