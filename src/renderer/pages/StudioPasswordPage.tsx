import React, { useState } from 'react';
import { Box, Crown, Eye, EyeOff, KeyRound, Lock, Shield, Unlock } from 'lucide-react';
import type { NavSection } from '../../shared/types';

interface StudioPasswordPageProps {
  unlocked: boolean;
  onUnlockSuccess: () => void;
  onLock: () => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

export const StudioPasswordPage: React.FC<StudioPasswordPageProps> = ({
  unlocked,
  onUnlockSuccess,
  onLock,
  onNavigate,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!password) {
      setError('Enter the Owner Studio password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await window.ember.studio.unlock(password);
      if (res.unlocked) {
        setPassword('');
        onUnlockSuccess();
      } else {
        setError(res.error || 'Incorrect Studio password.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 16, maxWidth: 620 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Studio Password</h1>
          <p className="page-subtitle">
            Enter the Owner Studio password to unlock Cosmetic Shop, Blockbench Models, and Direct Capes.
          </p>
        </div>
      </div>

      {unlocked ? (
        <div className="card stack" style={{ gap: 14, borderColor: 'var(--accent)' }}>
          <div className="row-between">
            <div className="row" style={{ gap: 10 }}>
              <Unlock size={20} color="#22c55e" />
              <div>
                <strong style={{ fontSize: 15 }}>Owner Studio Unlocked</strong>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  <strong>Cosmetic Shop</strong>, <strong>Blockbench Models</strong>, and <strong>Direct Capes</strong> are now active in the sidebar.
                </div>
              </div>
            </div>
            <span className="badge badge-success">Unlocked</span>
          </div>

          <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate('studio')}
            >
              <Crown size={15} /> Open Cosmetic Shop
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => onNavigate('models')}
            >
              <Box size={15} /> Open Blockbench Models
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => onNavigate('capes')}
            >
              <Shield size={15} /> Open Direct Capes
            </button>
            <button
              type="button"
              className="btn btn-danger"
              style={{ marginLeft: 'auto' }}
              onClick={() => void onLock()}
            >
              <Lock size={14} /> Lock Owner Studio
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="card stack" style={{ gap: 14 }}>
          <div className="row" style={{ gap: 10 }}>
            <KeyRound size={20} color="var(--accent-hover)" />
            <div>
              <strong style={{ fontSize: 15 }}>Owner Access Required</strong>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Owner Studio stays locked every time Ember Client starts until you enter the password below.
              </div>
            </div>
          </div>

          {error && <div className="banner banner-danger">{error}</div>}

          <div>
            <label className="field-label" htmlFor="studio-password-input">
              Owner Studio Password
            </label>
            <div className="row">
              <input
                id="studio-password-input"
                type={showPassword ? 'text' : 'password'}
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter Studio password..."
                autoFocus
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Unlock size={14} />
              {submitting ? 'Checking...' : 'Unlock Owner Studio'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
