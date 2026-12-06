import React from 'react';
import { Minus, Palette, Square, Copy, X } from 'lucide-react';
import type { AppMode, GameEdition } from '../../shared/types';

interface TitleBarProps {
  appMode: AppMode;
  activeEdition?: GameEdition;
  logoDataUrl: string | null;
  isMaximized: boolean;
  appearanceOpen: boolean;
  onToggleAppearance: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  appMode,
  activeEdition = 'java',
  logoDataUrl,
  isMaximized,
  appearanceOpen,
  onToggleAppearance,
  onMinimize,
  onToggleMaximize,
  onClose,
}) => {
  const isStudio = appMode === 'studio';

  return (
    <header className="titlebar" role="banner">
      <div className="titlebar-brand">
        {logoDataUrl && (
          <img
            src={logoDataUrl}
            alt="Ember Client logo"
            className="titlebar-logo"
          />
        )}
        <span className="titlebar-title">
          {isStudio ? 'Ember Client Studio' : 'Ember Client'}
        </span>
        <span
          className="titlebar-badge"
          style={
            isStudio
              ? {
                  borderColor: 'var(--accent)',
                  background: 'var(--accent-soft)',
                  color: '#fecaca',
                  fontWeight: 700,
                }
              : undefined
          }
        >
          {isStudio
            ? 'Owner / Dev'
            : activeEdition === 'bedrock'
              ? 'Bedrock Edition'
              : 'Java Edition'}
        </span>
      </div>

      <div className="titlebar-actions">
        {/* Placed immediately to the left of the Minimize button as required */}
        <button
          type="button"
          className={`titlebar-btn appearance-btn ${appearanceOpen ? 'active' : ''}`}
          onClick={onToggleAppearance}
          title="Customize Ember Client Appearance"
          aria-label="Customize launcher appearance"
          aria-expanded={appearanceOpen}
        >
          <Palette size={14} />
          <span>Appearance</span>
        </button>

        <button
          type="button"
          className="titlebar-btn"
          onClick={onMinimize}
          title="Minimize"
          aria-label="Minimize window"
        >
          <Minus size={15} />
        </button>

        <button
          type="button"
          className="titlebar-btn"
          onClick={onToggleMaximize}
          title={isMaximized ? 'Restore' : 'Maximize'}
          aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
        >
          {isMaximized ? <Copy size={13} /> : <Square size={13} />}
        </button>

        <button
          type="button"
          className="titlebar-btn close-btn"
          onClick={onClose}
          title="Close"
          aria-label="Close Ember Client"
        >
          <X size={15} />
        </button>
      </div>
    </header>
  );
};
