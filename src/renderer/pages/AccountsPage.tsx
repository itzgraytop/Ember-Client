import React, { useState } from 'react';
import { Check, Copy, ExternalLink, KeyRound, Plus, XCircle } from 'lucide-react';
import type {
  DeviceCodePrompt,
  LauncherSettings,
  MinecraftAccount,
  NavSection,
} from '../../shared/types';
import { MinecraftAvatar } from '../components/MinecraftAvatar';

interface AccountsPageProps {
  accounts: MinecraftAccount[];
  settings: LauncherSettings;
  onRefreshAccounts: () => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string) => void;
}

function cleanIpcError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '').trim();
}

export const AccountsPage: React.FC<AccountsPageProps> = ({
  accounts,
  settings,
  onRefreshAccounts,
  onNotify,
}) => {
  const [devicePrompt, setDevicePrompt] = useState<DeviceCodePrompt | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const hasCustomClientId = Boolean(settings.microsoftClientId.trim());

  const startBrowserSignIn = async () => {
    setError(null);
    setSigningIn(true);
    try {
      const account = await window.ember.accounts.signInBrowser();
      await onRefreshAccounts();
      onNotify(`Signed in as ${account.username}.`);
    } catch (err) {
      setError(cleanIpcError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const startDeviceCodeSignIn = async () => {
    setError(null);
    setSigningIn(true);
    try {
      const prompt = await window.ember.accounts.startDeviceCode();
      setDevicePrompt(prompt);
      const account = await window.ember.accounts.completeDeviceCode();
      setDevicePrompt(null);
      await onRefreshAccounts();
      onNotify(`Signed in as ${account.username}.`);
    } catch (err) {
      setDevicePrompt(null);
      setError(cleanIpcError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const cancelSignIn = async () => {
    await window.ember.accounts.cancelDeviceCode();
    setDevicePrompt(null);
    setSigningIn(false);
  };

  const handleSelectAccount = async (acc: MinecraftAccount) => {
    if (acc.isActive || busyId) return;
    setBusyId(acc.id);
    try {
      await window.ember.accounts.setActive(acc.id);
      await onRefreshAccounts();
      onNotify(`Selected ${acc.username}.`);
    } catch (err) {
      setError(cleanIpcError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveAccount = async (acc: MinecraftAccount) => {
    if (busyId) return;
    if (!confirm(`Remove ${acc.username} and clear its stored sign-in tokens?`)) return;
    setBusyId(acc.id);
    try {
      await window.ember.accounts.remove(acc.id);
      await onRefreshAccounts();
      onNotify(`Removed ${acc.username}.`);
    } catch (err) {
      setError(cleanIpcError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="stack" style={{ gap: 22, paddingTop: 4 }}>
      {/* Clean Minimal Header */}
      <div
        className="row-between"
        style={{ alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}
      >
        <div>
          <div
            style={{
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: '0.13em',
              textTransform: 'uppercase',
              color: 'var(--accent)',
              marginBottom: 4,
            }}
          >
            Microsoft Identity
          </div>
          <h1
            style={{
              margin: 0,
              fontSize: 28,
              fontWeight: 800,
              letterSpacing: '-0.02em',
              lineHeight: 1.15,
            }}
          >
            Accounts
          </h1>
          <p
            style={{
              margin: '8px 0 0',
              fontSize: 13.5,
              color: 'var(--text-secondary)',
            }}
          >
            Sign-in happens in Microsoft&apos;s browser/device-code flow. Ember Client never asks
            for your Microsoft password.
          </p>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
          {hasCustomClientId && (
            <button
              type="button"
              className="btn"
              disabled={signingIn}
              style={{ borderRadius: 10, padding: '10px 15px' }}
              onClick={() => void startDeviceCodeSignIn()}
            >
              <KeyRound size={14} /> Device Code
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={signingIn}
            style={{
              borderRadius: 10,
              padding: '10px 18px',
              fontSize: 13.5,
              fontWeight: 700,
            }}
            onClick={() => void startBrowserSignIn()}
          >
            <Plus size={15} />
            {signingIn ? 'Signing in...' : 'Add Microsoft account'}
          </button>
        </div>
      </div>

      {error && (
        <div className="banner banner-danger" role="alert">
          {error}
        </div>
      )}

      {/* Active Device Code Sign-In Card (only visible during device-code flow) */}
      {devicePrompt && (
        <div
          className="card stack"
          style={{
            borderColor: 'var(--accent)',
            borderRadius: 14,
            gap: 12,
            maxWidth: 640,
          }}
        >
          <div className="row-between">
            <h2 style={{ margin: 0, fontSize: 16 }}>Complete Sign-In in Your Browser</h2>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => void cancelSignIn()}
            >
              <XCircle size={13} /> Cancel
            </button>
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            Enter this one-time code at Microsoft&apos;s sign-in page:
          </div>
          <div
            className="card-elevated row-between"
            style={{ padding: '14px 18px', borderColor: 'var(--border-strong)' }}
          >
            <code
              style={{
                fontSize: 24,
                fontWeight: 800,
                letterSpacing: '0.16em',
                color: '#fff',
              }}
            >
              {devicePrompt.userCode}
            </code>
            <div className="row" style={{ gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(devicePrompt.userCode);
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 2000);
                }}
              >
                {copiedCode ? <Check size={13} /> : <Copy size={13} />}
                {copiedCode ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() =>
                  void window.ember.system.openExternal(devicePrompt.verificationUri)
                }
              >
                <ExternalLink size={13} /> Open Browser
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Accounts Card Grid */}
      {accounts.length === 0 ? (
        <div
          style={{
            maxWidth: 440,
            padding: '24px 22px',
            borderRadius: 14,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>No accounts connected</div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
              Add your Microsoft account to play Minecraft: Java Edition and sync cosmetics.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={signingIn}
            style={{ borderRadius: 10, padding: '10px 16px', alignSelf: 'flex-start' }}
            onClick={() => void startBrowserSignIn()}
          >
            <Plus size={15} /> Add Microsoft account
          </button>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 430px))',
            gap: 16,
          }}
        >
          {accounts.map((acc) => {
            const isSelected = acc.isActive;
            const isBusy = busyId === acc.id;
            return (
              <div
                key={acc.id}
                style={{
                  padding: '20px 20px 18px',
                  borderRadius: 14,
                  background: 'var(--bg-surface)',
                  border: isSelected
                    ? '1.5px solid rgba(255, 255, 255, 0.48)'
                    : '1px solid var(--border-color)',
                  boxShadow: isSelected ? '0 8px 28px rgba(0, 0, 0, 0.35)' : 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 16,
                  transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                }}
              >
                {/* Avatar + Username + UUID */}
                <div className="row" style={{ gap: 14 }}>
                  <div
                    style={{
                      padding: 2,
                      borderRadius: 12,
                      background: 'var(--bg-base)',
                      border: '1px solid var(--border-color)',
                      flexShrink: 0,
                    }}
                  >
                    <MinecraftAvatar
                      uuid={acc.id}
                      username={acc.username}
                      skinUrl={acc.skinUrl}
                      size={44}
                      borderRadius={9}
                    />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 16,
                        color: 'var(--text-primary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {acc.username}
                    </div>
                    <div
                      style={{
                        fontSize: 11.5,
                        fontFamily: 'Consolas, monospace',
                        color: 'var(--text-muted)',
                        marginTop: 2,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                      title={acc.uuid}
                    >
                      {acc.id}
                    </div>
                  </div>
                </div>

                {/* Equal-Width Selected & Remove Buttons */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 10,
                  }}
                >
                  <button
                    type="button"
                    disabled={isSelected || isBusy}
                    aria-pressed={isSelected}
                    onClick={() => void handleSelectAccount(acc)}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 9,
                      border: isSelected
                        ? '1px solid rgba(255, 255, 255, 0.12)'
                        : '1px solid var(--border-strong)',
                      background: isSelected ? 'var(--bg-elevated)' : 'var(--bg-hover)',
                      color: 'var(--text-primary)',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: isSelected ? 'default' : 'pointer',
                      opacity: isBusy ? 0.6 : 1,
                      transition: 'background 0.15s ease, border-color 0.15s ease',
                    }}
                  >
                    {isSelected ? 'Selected' : 'Select'}
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleRemoveAccount(acc)}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 9,
                      border: '1px solid rgba(220, 38, 38, 0.36)',
                      background: 'rgba(185, 28, 28, 0.1)',
                      color: '#f87171',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                      opacity: isBusy ? 0.6 : 1,
                      transition: 'background 0.15s ease, border-color 0.15s ease, color 0.15s ease',
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
