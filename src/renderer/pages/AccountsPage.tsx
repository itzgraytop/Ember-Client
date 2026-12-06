import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  LogIn,
  LogOut,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { DeviceCodePrompt, LauncherSettings, MinecraftAccount, NavSection } from '../../shared/types';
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
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const hasCustomClientId = Boolean(settings.microsoftClientId.trim());

  const startBrowserSignIn = async () => {
    setError(null);
    setSigningIn(true);
    try {
      const account = await window.ember.accounts.signInBrowser();
      await onRefreshAccounts();
      onNotify(`Signed in as ${account.username} (Minecraft: Java Edition verified).`);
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
      onNotify(`Signed in as ${account.username} (Minecraft: Java Edition verified).`);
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

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Microsoft Accounts</h1>
          <p className="page-subtitle">
            Sign in through Microsoft’s official OAuth 2.0 flow. Ember Client never asks for or stores your password.
          </p>
        </div>

        <div className="row" style={{ flexWrap: 'wrap' }}>
          {hasCustomClientId && (
            <button
              type="button"
              className="btn"
              disabled={signingIn}
              onClick={() => void startDeviceCodeSignIn()}
            >
              <KeyRound size={14} /> Device Code (Custom Entra ID)
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={signingIn}
            onClick={() => void startBrowserSignIn()}
          >
            <LogIn size={15} />
            {signingIn ? 'Waiting for Microsoft Sign-In...' : 'Sign In with Microsoft'}
          </button>
        </div>
      </div>

      <div className="banner">
        <ShieldCheck size={17} style={{ flexShrink: 0, marginTop: 1 }} />
        <div>
          <strong>Official Authentication & Ownership Check:</strong> Clicking <strong>Sign In with Microsoft</strong> opens
          Microsoft’s official login page directly, verifies Minecraft: Java Edition ownership through Xbox Live → XSTS →
          Minecraft Services, and encrypts your refresh token using Windows DPAPI / OS Keychain. Cracked or offline
          bypasses are not supported.
        </div>
      </div>

      {error && <div className="banner banner-danger">{error}</div>}

      {/* Active Device Code Sign-In Card (when using optional custom Entra Client ID) */}
      {devicePrompt && (
        <div className="card stack" style={{ borderColor: 'var(--accent)', gap: 12 }}>
          <div className="row-between">
            <h2 style={{ margin: 0, fontSize: 17 }}>Complete Sign-In in Your Browser</h2>
            <button type="button" className="btn btn-sm btn-danger" onClick={() => void cancelSignIn()}>
              <XCircle size={13} /> Cancel
            </button>
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            1. Open Microsoft’s official sign-in link below (already opened in your browser).
            <br />
            2. Enter the one-time verification code shown below and sign in with your Microsoft account that owns Minecraft: Java Edition.
          </div>
          <div
            className="card-elevated row-between"
            style={{ padding: '14px 18px', borderColor: 'var(--border-strong)' }}
          >
            <code
              style={{
                fontSize: 26,
                fontWeight: 800,
                letterSpacing: '0.18em',
                color: '#fff',
              }}
            >
              {devicePrompt.userCode}
            </code>
            <div className="row">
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
                {copiedCode ? 'Copied' : 'Copy Code'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => void window.ember.system.openExternal(devicePrompt.verificationUri)}
              >
                <ExternalLink size={13} /> Open {devicePrompt.verificationUri}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Signed-In Accounts List */}
      <div className="card stack" style={{ gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>Signed-In Accounts ({accounts.length})</h2>
        {accounts.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', padding: '12px 0' }}>
            No accounts signed in yet. Click <strong>Sign In with Microsoft</strong> above to connect your Minecraft: Java Edition account.
          </div>
        ) : (
          <div className="stack" style={{ gap: 8 }}>
            {accounts.map((acc) => (
              <div
                key={acc.id}
                className="card-elevated row-between"
                style={{
                  borderColor: acc.isActive ? 'var(--accent)' : 'var(--border-color)',
                }}
              >
                <div className="row" style={{ gap: 12 }}>
                  <MinecraftAvatar
                    uuid={acc.id}
                    username={acc.username}
                    skinUrl={acc.skinUrl}
                    size={42}
                    borderRadius={7}
                  />
                  <div>
                    <div className="row" style={{ gap: 7 }}>
                      <strong style={{ fontSize: 15 }}>{acc.username}</strong>
                      {acc.isActive && <span className="badge badge-accent">Active</span>}
                      {acc.ownsJavaEdition && (
                        <span className="badge badge-success">
                          <CheckCircle2 size={11} /> Java Edition Verified
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                      UUID: <code>{acc.uuid}</code>
                    </div>
                  </div>
                </div>

                <div className="row">
                  {!acc.isActive && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={async () => {
                        await window.ember.accounts.setActive(acc.id);
                        await onRefreshAccounts();
                        onNotify(`Switched active account to ${acc.username}.`);
                      }}
                    >
                      Set Active
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={async () => {
                      if (!confirm(`Sign out and remove stored tokens for ${acc.username}?`)) return;
                      await window.ember.accounts.remove(acc.id);
                      await onRefreshAccounts();
                      onNotify(`Signed out ${acc.username}.`);
                    }}
                  >
                    <LogOut size={13} /> Sign Out
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
