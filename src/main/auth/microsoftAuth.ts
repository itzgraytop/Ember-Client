import { BrowserWindow, shell } from 'electron';
import type { DeviceCodePrompt, MinecraftAccount } from '../../shared/types';
import {
  appendLauncherLog,
  deleteSecret,
  getAppPaths,
  loadLauncherSettings,
  readJsonFile,
  readSecret,
  writeJsonAtomic,
  writeSecret,
} from '../storage';

const LIVE_CLIENT_ID = '00000000402b5328';
const LIVE_SCOPE = 'service::user.auth.xboxlive.com::MBI_SSL';
const LIVE_REDIRECT_URI = 'https://login.live.com/oauth20_desktop.srf';

type AuthFlowKind = 'live' | 'msal';

interface StoredTokenBundle {
  flowKind: AuthFlowKind;
  msAccessToken: string;
  msRefreshToken: string;
  mcAccessToken: string;
  mcExpiresAt: string;
}

interface ActiveDeviceFlow {
  deviceCode: string;
  interval: number;
  expiresAt: number;
  clientId: string;
  cancelled: boolean;
}

let activeFlow: ActiveDeviceFlow | null = null;
let activeAuthWindow: BrowserWindow | null = null;

function formatUuid(raw: string): string {
  const clean = raw.replace(/-/g, '').toLowerCase();
  if (clean.length !== 32) return clean;
  return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
}

function getCustomMicrosoftClientId(): string {
  const settings = loadLauncherSettings();
  return settings.microsoftClientId.trim() || (process.env.EMBER_MS_CLIENT_ID ?? '').trim();
}

export function listAccounts(): MinecraftAccount[] {
  return readJsonFile<MinecraftAccount[]>(getAppPaths().accountsMetaFile, []);
}

function saveAccounts(accounts: MinecraftAccount[]): void {
  writeJsonAtomic(getAppPaths().accountsMetaFile, accounts);
}

export function getActiveAccount(): MinecraftAccount | null {
  const accounts = listAccounts();
  return accounts.find((a) => a.isActive) ?? accounts[0] ?? null;
}

export function setActiveAccount(accountId: string): MinecraftAccount[] {
  const accounts = listAccounts().map((a) => ({
    ...a,
    isActive: a.id === accountId,
    lastUsedAt: a.id === accountId ? new Date().toISOString() : a.lastUsedAt,
  }));
  saveAccounts(accounts);
  return accounts;
}

export function removeAccount(accountId: string): MinecraftAccount[] {
  deleteSecret(`ms-tokens-${accountId}`);
  const remaining = listAccounts().filter((a) => a.id !== accountId);
  if (remaining.length > 0 && !remaining.some((a) => a.isActive)) {
    remaining[0].isActive = true;
  }
  saveAccounts(remaining);
  appendLauncherLog(`Removed Microsoft account ${accountId.slice(0, 8)}...`);
  return remaining;
}

export function cancelDeviceCodeSignIn(): void {
  if (activeFlow) {
    activeFlow.cancelled = true;
    activeFlow = null;
  }
  if (activeAuthWindow && !activeAuthWindow.isDestroyed()) {
    activeAuthWindow.close();
    activeAuthWindow = null;
  }
}

/**
 * Opens Microsoft's official login.live.com OAuth 2.0 sign-in page inside an isolated
 * Electron BrowserWindow (zero passwords entered into Ember Client; works out of the box
 * with Microsoft's official Xbox Live/Minecraft OAuth endpoint).
 */
export async function signInWithMicrosoftBrowser(
  parentWindow: BrowserWindow | null
): Promise<MinecraftAccount> {
  cancelDeviceCodeSignIn();

  const authUrl = new URL('https://login.live.com/oauth20_authorize.srf');
  authUrl.searchParams.set('client_id', LIVE_CLIENT_ID);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('redirect_uri', LIVE_REDIRECT_URI);
  authUrl.searchParams.set('scope', LIVE_SCOPE);
  authUrl.searchParams.set('prompt', 'select_account');

  const authCode = await new Promise<string>((resolve, reject) => {
    let settled = false;

    const authWin = new BrowserWindow({
      width: 520,
      height: 680,
      title: 'Sign in with Microsoft — Ember Client',
      parent: parentWindow ?? undefined,
      modal: false,
      autoHideMenuBar: true,
      backgroundColor: '#090708',
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        // Ephemeral partition so users can sign into multiple Microsoft accounts cleanly
        partition: `ms-auth-${Date.now()}`,
      },
    });

    activeAuthWindow = authWin;

    const finish = (err: Error | null, code?: string) => {
      if (settled) return;
      settled = true;
      activeAuthWindow = null;
      if (!authWin.isDestroyed()) authWin.close();
      if (err) reject(err);
      else resolve(code!);
    };

    const inspectUrl = (rawUrl: string): boolean => {
      if (!rawUrl.startsWith(LIVE_REDIRECT_URI)) return false;
      try {
        const parsed = new URL(rawUrl);
        const code = parsed.searchParams.get('code');
        const error = parsed.searchParams.get('error');
        const errorDesc = parsed.searchParams.get('error_description');
        if (code) {
          finish(null, code);
          return true;
        }
        if (error) {
          finish(new Error(errorDesc || `Microsoft sign-in failed (${error}).`));
          return true;
        }
      } catch {
        // ignore malformed URL
      }
      return false;
    };

    authWin.webContents.on('will-redirect', (event, url) => {
      if (inspectUrl(url)) event.preventDefault();
    });

    authWin.webContents.on('will-navigate', (event, url) => {
      if (inspectUrl(url)) event.preventDefault();
    });

    authWin.webContents.on('did-navigate', (_event, url) => {
      inspectUrl(url);
    });

    authWin.on('closed', () => {
      finish(new Error('Microsoft sign-in window was closed before completing login.'));
    });

    void authWin.loadURL(authUrl.toString());
  });

  // Exchange authorization code for Microsoft Live access + refresh tokens
  const tokenBody = new URLSearchParams({
    client_id: LIVE_CLIENT_ID,
    code: authCode,
    grant_type: 'authorization_code',
    redirect_uri: LIVE_REDIRECT_URI,
    scope: LIVE_SCOPE,
  });

  const tokenRes = await fetch('https://login.live.com/oauth20_token.srf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenBody.toString(),
  });

  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenRes.ok || !tokenData.access_token || !tokenData.refresh_token) {
    throw new Error(
      tokenData.error_description ||
        `Could not exchange Microsoft sign-in code for tokens (${tokenData.error ?? `HTTP ${tokenRes.status}`}).`
    );
  }

  return finalizeMinecraftAuth(tokenData.access_token, tokenData.refresh_token, 'live');
}

/**
 * Optional Custom Microsoft Entra / Azure App Device Code flow (for users who
 * configure their own Entra App Client ID in Settings).
 */
export async function startMicrosoftDeviceCodeSignIn(): Promise<DeviceCodePrompt> {
  const clientId = getCustomMicrosoftClientId();
  if (!clientId) {
    throw new Error(
      'Custom Microsoft Entra Client ID is not configured in Settings. Use "Sign In with Microsoft" to sign in directly without an Azure App ID.'
    );
  }
  cancelDeviceCodeSignIn();

  const body = new URLSearchParams({
    client_id: clientId,
    scope: 'XboxLive.signin offline_access',
  });

  const res = await fetch('https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = (await res.json()) as {
    device_code?: string;
    user_code?: string;
    verification_uri?: string;
    expires_in?: number;
    interval?: number;
    message?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !data.device_code || !data.user_code || !data.verification_uri) {
    throw new Error(
      data.error_description ||
        `Microsoft sign-in initialization failed (${data.error ?? `HTTP ${res.status}`}). Verify your Microsoft Entra Client ID has "Allow public client flows" enabled.`
    );
  }

  activeFlow = {
    deviceCode: data.device_code,
    interval: Math.max(3, data.interval ?? 5),
    expiresAt: Date.now() + (data.expires_in ?? 900) * 1000,
    clientId,
    cancelled: false,
  };

  void shell.openExternal(data.verification_uri);

  return {
    userCode: data.user_code,
    verificationUri: data.verification_uri,
    message:
      data.message ??
      `Go to ${data.verification_uri} and enter code ${data.user_code} to sign in with your Microsoft account.`,
    expiresIn: data.expires_in ?? 900,
    interval: activeFlow.interval,
  };
}

export async function completeMicrosoftDeviceCodeSignIn(): Promise<MinecraftAccount> {
  const flow = activeFlow;
  if (!flow) {
    throw new Error('No active Microsoft sign-in session.');
  }

  while (!flow.cancelled && Date.now() < flow.expiresAt) {
    await new Promise((r) => setTimeout(r, flow.interval * 1000));
    if (flow.cancelled) {
      throw new Error('Microsoft sign-in was cancelled.');
    }

    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      client_id: flow.clientId,
      device_code: flow.deviceCode,
    });

    const tokenRes = await fetch('https://login.microsoftonline.com/consumers/oauth2/v2.0/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      error?: string;
      error_description?: string;
    };

    if (tokenJson.error === 'authorization_pending') continue;
    if (tokenJson.error === 'slow_down') {
      flow.interval += 2;
      continue;
    }
    if (tokenJson.error) {
      activeFlow = null;
      throw new Error(tokenJson.error_description || `Microsoft authentication error: ${tokenJson.error}`);
    }

    if (tokenJson.access_token && tokenJson.refresh_token) {
      activeFlow = null;
      return finalizeMinecraftAuth(tokenJson.access_token, tokenJson.refresh_token, 'msal');
    }
  }

  activeFlow = null;
  throw new Error('Microsoft sign-in code expired before completion. Please try again.');
}

async function exchangeMsTokenForMinecraft(
  msAccessToken: string,
  flowKind: AuthFlowKind
): Promise<{
  mcAccessToken: string;
  mcExpiresAt: string;
  uuid: string;
  id: string;
  username: string;
  skinUrl?: string;
  capeUrl?: string;
  ownsJavaEdition: boolean;
}> {
  // 1. Xbox Live User Authenticate
  // Note: MSAL/Azure tokens require "d=" prefix; login.live.com MBI_SSL tokens do NOT use "d="
  const rpsTicket = flowKind === 'msal' ? `d=${msAccessToken}` : msAccessToken;

  const xblRes = await fetch('https://user.auth.xboxlive.com/user/authenticate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      Properties: {
        AuthMethod: 'RPS',
        SiteName: 'user.auth.xboxlive.com',
        RpsTicket: rpsTicket,
      },
      RelyingParty: 'http://auth.xboxlive.com',
      TokenType: 'JWT',
    }),
  });

  if (!xblRes.ok) {
    throw new Error(`Xbox Live authentication failed (HTTP ${xblRes.status}).`);
  }
  const xblData = (await xblRes.json()) as {
    Token: string;
    DisplayClaims: { xui: Array<{ uhs: string }> };
  };
  const userHash = xblData.DisplayClaims?.xui?.[0]?.uhs;
  if (!xblData.Token || !userHash) {
    throw new Error('Xbox Live response did not include a valid user token.');
  }

  // 2. XSTS Authorize
  const xstsRes = await fetch('https://xsts.auth.xboxlive.com/xsts/authorize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      Properties: {
        SandboxId: 'RETAIL',
        UserTokens: [xblData.Token],
      },
      RelyingParty: 'rp://api.minecraftservices.com/',
      TokenType: 'JWT',
    }),
  });

  const xstsData = (await xstsRes.json()) as {
    Token?: string;
    XErr?: number;
    Message?: string;
  };

  if (!xstsRes.ok || !xstsData.Token) {
    const code = xstsData.XErr;
    if (code === 2148916233) {
      throw new Error(
        'This Microsoft account does not have an Xbox profile yet. Sign in once at xbox.com to create one, then retry.'
      );
    }
    if (code === 2148916235) {
      throw new Error('Xbox Live is not available in your account region.');
    }
    if (code === 2148916238) {
      throw new Error(
        'This Microsoft account is a child account and must be added to a Microsoft Family by an adult before signing in.'
      );
    }
    throw new Error(`Xbox XSTS authorization failed${code ? ` (code ${code})` : ''}.`);
  }

  // 3. Minecraft Services Login
  const mcRes = await fetch('https://api.minecraftservices.com/authentication/login_with_xbox', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      identityToken: `XBL3.0 x=${userHash};${xstsData.Token}`,
    }),
  });

  if (!mcRes.ok) {
    throw new Error(`Minecraft Services authentication failed (HTTP ${mcRes.status}).`);
  }
  const mcAuth = (await mcRes.json()) as { access_token: string; expires_in: number };
  const mcAccessToken = mcAuth.access_token;
  const mcExpiresAt = new Date(Date.now() + (mcAuth.expires_in ?? 86400) * 1000).toISOString();

  // 4. Verify Minecraft: Java Edition ownership
  const entRes = await fetch('https://api.minecraftservices.com/entitlements/mcstore', {
    headers: { Authorization: `Bearer ${mcAccessToken}` },
  });
  let hasEntitlement = false;
  if (entRes.ok) {
    const entData = (await entRes.json()) as { items?: Array<{ name: string }> };
    hasEntitlement = Boolean(entData.items && entData.items.length > 0);
  }

  // 5. Fetch Minecraft Java Profile
  const profRes = await fetch('https://api.minecraftservices.com/minecraft/profile', {
    headers: { Authorization: `Bearer ${mcAccessToken}` },
  });

  if (profRes.status === 404) {
    throw new Error(
      'This Microsoft account does not own Minecraft: Java Edition (no Java profile found). Please sign in with a Microsoft account that owns Minecraft: Java Edition.'
    );
  }
  if (!profRes.ok) {
    throw new Error(`Could not fetch Minecraft profile (HTTP ${profRes.status}).`);
  }

  const profile = (await profRes.json()) as {
    id: string;
    name: string;
    skins?: Array<{ state: string; url: string }>;
    capes?: Array<{ state: string; url: string }>;
  };

  if (!hasEntitlement && !profile.id) {
    throw new Error('Unable to verify Minecraft: Java Edition ownership on this account.');
  }

  const activeSkin = profile.skins?.find((s) => s.state === 'ACTIVE')?.url ?? profile.skins?.[0]?.url;
  const activeCape = profile.capes?.find((c) => c.state === 'ACTIVE')?.url;

  return {
    mcAccessToken,
    mcExpiresAt,
    id: profile.id.toLowerCase(),
    uuid: formatUuid(profile.id),
    username: profile.name,
    skinUrl: activeSkin,
    capeUrl: activeCape,
    ownsJavaEdition: true,
  };
}

async function finalizeMinecraftAuth(
  msAccessToken: string,
  msRefreshToken: string,
  flowKind: AuthFlowKind
): Promise<MinecraftAccount> {
  const result = await exchangeMsTokenForMinecraft(msAccessToken, flowKind);

  const bundle: StoredTokenBundle = {
    flowKind,
    msAccessToken,
    msRefreshToken,
    mcAccessToken: result.mcAccessToken,
    mcExpiresAt: result.mcExpiresAt,
  };
  writeSecret(`ms-tokens-${result.id}`, JSON.stringify(bundle));

  const now = new Date().toISOString();
  const existing = listAccounts().map((a) => ({ ...a, isActive: false }));
  const idx = existing.findIndex((a) => a.id === result.id);

  const account: MinecraftAccount = {
    id: result.id,
    uuid: result.uuid,
    username: result.username,
    skinUrl: result.skinUrl,
    capeUrl: result.capeUrl,
    ownsJavaEdition: result.ownsJavaEdition,
    addedAt: idx >= 0 ? existing[idx].addedAt : now,
    lastUsedAt: now,
    expiresAt: result.mcExpiresAt,
    isActive: true,
  };

  if (idx >= 0) existing[idx] = account;
  else existing.push(account);
  saveAccounts(existing);

  appendLauncherLog(`Signed in Microsoft account (${result.uuid}) via ${flowKind} OAuth`);
  return account;
}

/**
 * Ensures the active account has a valid Minecraft access token (refreshing silently via
 * Microsoft OAuth2 refresh_token if expired) and returns launch credentials.
 */
export async function getValidLaunchCredentials(accountId?: string): Promise<{
  account: MinecraftAccount;
  mcAccessToken: string;
}> {
  const accounts = listAccounts();
  const account = accountId ? accounts.find((a) => a.id === accountId) : getActiveAccount();

  if (!account) {
    throw new Error('No Microsoft account is signed in. Open the Accounts tab to sign in with your Minecraft account.');
  }

  const rawBundle = readSecret(`ms-tokens-${account.id}`);
  if (!rawBundle) {
    throw new Error(`Stored credentials for ${account.username} are missing or locked. Please sign in again in Accounts.`);
  }

  const bundle = JSON.parse(rawBundle) as StoredTokenBundle;
  const expiresMs = Date.parse(bundle.mcExpiresAt);

  if (Number.isFinite(expiresMs) && expiresMs - Date.now() > 5 * 60 * 1000 && bundle.mcAccessToken) {
    return { account, mcAccessToken: bundle.mcAccessToken };
  }

  const flowKind: AuthFlowKind = bundle.flowKind ?? 'live';

  if (flowKind === 'live') {
    const body = new URLSearchParams({
      client_id: LIVE_CLIENT_ID,
      grant_type: 'refresh_token',
      refresh_token: bundle.msRefreshToken,
      redirect_uri: LIVE_REDIRECT_URI,
      scope: LIVE_SCOPE,
    });

    const refreshRes = await fetch('https://login.live.com/oauth20_token.srf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!refreshRes.ok) {
      throw new Error(
        `Your Microsoft session for ${account.username} expired and could not be refreshed. Please sign in again in the Accounts tab.`
      );
    }

    const refreshed = (await refreshRes.json()) as {
      access_token?: string;
      refresh_token?: string;
    };
    if (!refreshed.access_token) {
      throw new Error('Microsoft token refresh did not return an access token. Please sign in again.');
    }

    const updated = await finalizeMinecraftAuth(
      refreshed.access_token,
      refreshed.refresh_token ?? bundle.msRefreshToken,
      'live'
    );
    const newBundle = JSON.parse(readSecret(`ms-tokens-${updated.id}`) ?? '{}') as StoredTokenBundle;
    return { account: updated, mcAccessToken: newBundle.mcAccessToken };
  }

  // MSAL custom client ID refresh
  const clientId = getCustomMicrosoftClientId();
  if (!clientId) {
    throw new Error('Custom Microsoft Entra Client ID was removed. Please sign in again in Accounts.');
  }

  const body = new URLSearchParams({
    client_id: clientId,
    grant_type: 'refresh_token',
    refresh_token: bundle.msRefreshToken,
    scope: 'XboxLive.signin offline_access',
  });

  const refreshRes = await fetch('https://login.microsoftonline.com/consumers/oauth2/v2.0/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!refreshRes.ok) {
    throw new Error(
      `Your Microsoft session for ${account.username} expired and could not be refreshed. Please sign in again in the Accounts tab.`
    );
  }

  const refreshed = (await refreshRes.json()) as {
    access_token?: string;
    refresh_token?: string;
  };
  if (!refreshed.access_token) {
    throw new Error('Microsoft token refresh did not return an access token. Please sign in again.');
  }

  const updated = await finalizeMinecraftAuth(
    refreshed.access_token,
    refreshed.refresh_token ?? bundle.msRefreshToken,
    'msal'
  );
  const newBundle = JSON.parse(readSecret(`ms-tokens-${updated.id}`) ?? '{}') as StoredTokenBundle;
  return { account: updated, mcAccessToken: newBundle.mcAccessToken };
}
