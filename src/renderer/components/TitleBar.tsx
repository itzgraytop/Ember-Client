import React from 'react';
import { Minus, Palette, Square, Copy, X } from 'lucide-react';
import type { AppMode, GameEdition } from '../../shared/types';

interface TitleBarProps {
  appMode: AppMode;
  activeEdition?: GameEdition;
  appVersion?: string;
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
  appVersion,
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
    <header className="ec-titlebar" role="banner">
      <div className="ec-titlebar-brand">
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
        {appVersion && (
          <span className="ec-titlebar-version" title={`Ember Client version ${appVersion}`}>
            v{appVersion}
          </span>
        )}
        <span className={`ec-titlebar-pill ${isStudio ? 'is-studio' : ''}`}>
          {isStudio
            ? 'Owner / Dev'
            : activeEdition === 'bedrock'
              ? 'Bedrock Edition'
              : 'Java Edition'}
        </span>
      </div>

      <div className="titlebar-actions">
        <button
          type="button"
          className={`titlebar-btn appearance-btn ${appearanceOpen ? 'active' : ''}`}
          onClick={onToggleAppearance}
          title="Customize Ember Client Appearance"
          aria-label="Customize launcher appearance"
          aria-expanded={appearanceOpen}
        >
          <Palette size={14} aria-hidden="true" />
          <span>Appearance</span>
        </button>

        <button
          type="button"
          className="titlebar-btn"
          onClick={onMinimize}
          title="Minimize"
          aria-label="Minimize window"
        >
          <Minus size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="titlebar-btn"
          onClick={onToggleMaximize}
          title={isMaximized ? 'Restore' : 'Maximize'}
          aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
        >
          {isMaximized ? <Copy size={13} aria-hidden="true" /> : <Square size={13} aria-hidden="true" />}
        </button>

        <button
          type="button"
          className="titlebar-btn close-btn"
          onClick={onClose}
          title="Close"
          aria-label="Close Ember Client"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};
