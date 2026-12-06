import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { LauncherSettings } from '../shared/types';
import { createDefaultLauncherSettings } from '../shared/defaults';

export interface AppPaths {
  root: string;
  profilesDir: string;
  sharedDir: string;
  versionsDir: string;
  librariesDir: string;
  assetsDir: string;
  runtimesDir: string;
  backupsDir: string;
  capesDir: string;
  logsDir: string;
  secretsDir: string;
  settingsFile: string;
  profilesIndexFile: string;
  foldersFile: string;
  accountsMetaFile: string;
}

let cachedPaths: AppPaths | null = null;

export function getAppPaths(): AppPaths {
  if (cachedPaths) return cachedPaths;
  // Always anchor Ember's shared data folder under %APPDATA%\Ember Client\ember-data
  // so Ember Client.exe and Ember Client Studio.exe keep separate Electron userData locks
  // while still sharing local profiles, accounts, capes, and store data on the owner's PC.
  const root = path.join(app.getPath('appData'), 'Ember Client', 'ember-data');
  const paths: AppPaths = {
    root,
    profilesDir: path.join(root, 'profiles'),
    sharedDir: path.join(root, 'shared'),
    versionsDir: path.join(root, 'minecraft', 'versions'),
    librariesDir: path.join(root, 'minecraft', 'libraries'),
    assetsDir: path.join(root, 'minecraft', 'assets'),
    runtimesDir: path.join(root, 'runtimes'),
    backupsDir: path.join(root, 'backups'),
    capesDir: path.join(root, 'capes'),
    logsDir: path.join(root, 'logs'),
    secretsDir: path.join(root, 'secrets'),
    settingsFile: path.join(root, 'settings.json'),
    profilesIndexFile: path.join(root, 'profiles.json'),
    foldersFile: path.join(root, 'folders.json'),
    accountsMetaFile: path.join(root, 'accounts.json'),
  };

  for (const dir of [
    paths.root,
    paths.profilesDir,
    paths.sharedDir,
    paths.versionsDir,
    paths.librariesDir,
    paths.assetsDir,
    paths.runtimesDir,
    paths.backupsDir,
    paths.capesDir,
    paths.logsDir,
    paths.secretsDir,
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  cachedPaths = paths;
  return paths;
}

export function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tempPath, filePath);
}

/**
 * Encrypts sensitive credentials using the operating system's credential store
 * via Electron safeStorage (DPAPI on Windows, Keychain on macOS, libsecret on Linux).
 */
export function writeSecret(key: string, plaintext: string): void {
  const safeName = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = path.join(getAppPaths().secretsDir, `${safeName}.bin`);
  if (!plaintext) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    return;
  }

  if (safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(plaintext);
    fs.writeFileSync(filePath, encrypted);
  } else {
    throw new Error(
      'OS secure credential storage is unavailable on this system. Refusing to store secrets in plaintext.'
    );
  }
}

export function readSecret(key: string): string | null {
  const safeName = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = path.join(getAppPaths().secretsDir, `${safeName}.bin`);
  if (!fs.existsSync(filePath)) return null;
  if (!safeStorage.isEncryptionAvailable()) return null;
  try {
    const encrypted = fs.readFileSync(filePath);
    return safeStorage.decryptString(encrypted);
  } catch {
    return null;
  }
}

export function deleteSecret(key: string): void {
  const safeName = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = path.join(getAppPaths().secretsDir, `${safeName}.bin`);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

export function hasSecret(key: string): boolean {
  const val = readSecret(key);
  return Boolean(val && val.trim().length > 0);
}

export function loadLauncherSettings(): LauncherSettings {
  const paths = getAppPaths();
  const defaults = createDefaultLauncherSettings(paths.logsDir);
  const stored = readJsonFile<Partial<LauncherSettings>>(paths.settingsFile, {});
  return {
    ...defaults,
    ...stored,
    appearance: {
      ...defaults.appearance,
      ...(stored.appearance ?? {}),
      homeCards: {
        ...defaults.appearance.homeCards,
        ...(stored.appearance?.homeCards ?? {}),
      },
    },
  };
}

export function saveLauncherSettings(settings: LauncherSettings): LauncherSettings {
  const paths = getAppPaths();
  writeJsonAtomic(paths.settingsFile, settings);
  return settings;
}

/**
 * Reads an optional baked public backend URL (dist-main/build-config.json) set when
 * packaging shareable .exe builds so friends auto-connect without manual Settings setup.
 * Never contains admin tokens or secrets.
 */
export function getBakedDefaultBackendUrl(): string {
  try {
    const cfgPath = path.resolve(__dirname, '../build-config.json');
    if (!fs.existsSync(cfgPath)) return '';
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { defaultBackendUrl?: string };
    return (parsed.defaultBackendUrl ?? '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function getEffectiveBackendUrl(): string | null {
  const raw = (loadLauncherSettings().capeBackendUrl || getBakedDefaultBackendUrl())
    .trim()
    .replace(/\/+$/, '');
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol !== 'https:' &&
      parsed.hostname !== 'localhost' &&
      parsed.hostname !== '127.0.0.1'
    ) {
      return null;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

const STUDIO_TOKEN_SECRET = 'studio-admin-token';

export function setStudioAdminToken(token: string): void {
  const trimmed = token.trim();
  if (!trimmed) {
    deleteSecret(STUDIO_TOKEN_SECRET);
    return;
  }
  writeSecret(STUDIO_TOKEN_SECRET, trimmed);
}

export function isStudioAdminTokenConfigured(): boolean {
  return hasSecret(STUDIO_TOKEN_SECRET);
}

export function getStudioAuthHeaders(): Record<string, string> {
  const token = readSecret(STUDIO_TOKEN_SECRET);
  return token && token.trim() ? { Authorization: `Bearer ${token.trim()}` } : {};
}

/**
 * Redacts potential tokens, bearer strings, and API keys from any log output.
 */
export function redactSensitiveText(text: string): string {
  return text
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]')
    .replace(/(--accessToken\s+)\S+/gi, '$1[REDACTED]')
    .replace(/(x-api-key["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1[REDACTED]')
    .replace(/(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/g, '[REDACTED_JWT]');
}

export function appendLauncherLog(message: string): void {
  try {
    const paths = getAppPaths();
    const date = new Date().toISOString().slice(0, 10);
    const logFile = path.join(paths.logsDir, `ember-launcher-${date}.log`);
    const line = `[${new Date().toISOString()}] ${redactSensitiveText(message)}\n`;
    fs.appendFileSync(logFile, line, 'utf-8');
  } catch {
    // Non-fatal logging failure
  }
}
