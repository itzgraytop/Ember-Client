import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  EmberModDependencyEntry,
  EmberModInstallResult,
  EmberModManifestEntry,
  EmberModProfileStatus,
  Profile,
} from '../../shared/types';
import { appendLauncherLog, readJsonFile, writeJsonAtomic } from '../storage';

interface EmberModManifestFile {
  schemaVersion: number;
  entries: EmberModManifestEntry[];
}

interface ManagedModsRecord {
  schemaVersion: number;
  managedFiles: string[];
  lastSyncedAt: string;
  modVersion: string;
  minecraftVersion: string;
  loader: string;
}

const MANAGED_RECORD_REL = path.join('config', 'ember-managed-mods.json');
const LEGACY_EMBER_JAR_PREFIXES = ['ember-client-mod-', 'ember-client-'];

function computeFileSha256(filePath: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex').toLowerCase();
}

function compareSemver(a: string, b: string): number {
  const pa = a.split(/[^0-9]+/).filter(Boolean).map((n) => parseInt(n, 10) || 0);
  const pb = b.split(/[^0-9]+/).filter(Boolean).map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function resolveManifestPath(): string {
  const candidates = [
    path.resolve(process.cwd(), 'assets', 'mod-manifest.json'),
    path.resolve(__dirname, '../../assets/mod-manifest.json'),
    path.resolve(__dirname, '../../../assets/mod-manifest.json'),
    path.resolve(process.resourcesPath ?? '', 'assets', 'mod-manifest.json'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

export function loadEmberModManifest(): EmberModManifestFile {
  const manifestPath = resolveManifestPath();
  if (!fs.existsSync(manifestPath)) {
    return { schemaVersion: 1, entries: [] };
  }
  const parsed = readJsonFile<EmberModManifestFile>(manifestPath, {
    schemaVersion: 1,
    entries: [],
  });
  return {
    schemaVersion: parsed.schemaVersion ?? 1,
    entries: Array.isArray(parsed.entries) ? parsed.entries : [],
  };
}

export function getSupportedEmberModMatrix() {
  return loadEmberModManifest().entries.map((entry) => ({
    minecraftVersion: entry.minecraftVersion,
    loader: entry.loader,
    minLoaderVersion: entry.minLoaderVersion,
    modVersion: entry.modVersion,
    requiredJavaMajor: entry.requiredJavaMajor,
  }));
}

function findMatchingManifestEntry(profile: Profile): EmberModManifestEntry | null {
  const manifest = loadEmberModManifest();
  return (
    manifest.entries.find(
      (entry) =>
        entry.minecraftVersion === profile.minecraftVersion &&
        entry.loader === profile.loader
    ) ?? null
  );
}

function resolvePackagedJarPath(entry: EmberModManifestEntry): string | null {
  const rel = entry.packagedRelativePath.replace(/\\/g, '/');
  const candidates = [
    path.resolve(process.cwd(), rel),
    path.resolve(__dirname, '../../', rel),
    path.resolve(__dirname, '../../../', rel),
    path.resolve(process.resourcesPath ?? '', rel),
    path.resolve(process.resourcesPath ?? '', 'ember-client-mod', 'dist', entry.fileName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function resolveRemoteModUrl(entry: EmberModManifestEntry): string {
  const envOverride = (process.env.EMBER_MOD_DOWNLOAD_URL ?? '').trim();
  if (envOverride) return envOverride;
  return (entry.downloadUrl ?? '').trim();
}

function loadManagedRecord(profile: Profile): ManagedModsRecord {
  const recordPath = path.join(profile.gameDirectory, MANAGED_RECORD_REL);
  return readJsonFile<ManagedModsRecord>(recordPath, {
    schemaVersion: 1,
    managedFiles: [],
    lastSyncedAt: '',
    modVersion: '',
    minecraftVersion: '',
    loader: '',
  });
}

function saveManagedRecord(profile: Profile, record: ManagedModsRecord): void {
  const recordPath = path.join(profile.gameDirectory, MANAGED_RECORD_REL);
  writeJsonAtomic(recordPath, record);
}

function listModJars(modsDir: string): string[] {
  if (!fs.existsSync(modsDir)) return [];
  try {
    return fs
      .readdirSync(modsDir)
      .filter((name) => name.toLowerCase().endsWith('.jar'));
  } catch {
    return [];
  }
}

function hasSatisfiedDependency(modsDir: string, dep: EmberModDependencyEntry, managedSet: Set<string>): {
  present: boolean;
  verified: boolean;
  fileName: string | null;
} {
  const exactPath = path.join(modsDir, dep.fileName);
  if (fs.existsSync(exactPath)) {
    const actualHash = computeFileSha256(exactPath);
    const verified = !dep.sha256 || actualHash === dep.sha256.toLowerCase();
    return { present: true, verified, fileName: dep.fileName };
  }

  // If the player already manually installed another compatible Fabric API JAR, respect it and avoid duplicates
  if (dep.existingFilePrefix) {
    const prefixLower = dep.existingFilePrefix.toLowerCase();
    const jars = listModJars(modsDir);
    const userMatch = jars.find(
      (f) => f.toLowerCase().startsWith(prefixLower) && !managedSet.has(f)
    );
    if (userMatch) {
      return { present: true, verified: true, fileName: userMatch };
    }
  }

  return { present: false, verified: false, fileName: null };
}

export function cleanupLegacyEmberModJars(
  profile: Profile,
  onLog?: (msg: string) => void
): string[] {
  const modsDir = path.join(profile.gameDirectory, 'mods');
  const record = loadManagedRecord(profile);
  const removed: string[] = [];

  if (fs.existsSync(modsDir)) {
    const candidates = new Set<string>();
    for (const file of record.managedFiles) {
      if (LEGACY_EMBER_JAR_PREFIXES.some((p) => file.toLowerCase().startsWith(p))) {
        candidates.add(file);
      }
    }
    for (const file of listModJars(modsDir)) {
      const lower = file.toLowerCase();
      if (
        lower.startsWith('ember-client-mod-') ||
        /^ember-client-\d+\.\d+\.\d+-mc.+\.jar$/i.test(file)
      ) {
        candidates.add(file);
      }
    }
    for (const file of candidates) {
      const fullPath = path.join(modsDir, file);
      if (fs.existsSync(fullPath)) {
        try {
          fs.unlinkSync(fullPath);
          removed.push(file);
          onLog?.(`Removed old bundled Ember mod JAR: ${file}`);
        } catch {
          // ignore if locked
        }
      }
    }
  }

  if (removed.length > 0 || record.managedFiles.some((f) => LEGACY_EMBER_JAR_PREFIXES.some((p) => f.toLowerCase().startsWith(p)))) {
    const remaining = record.managedFiles.filter(
      (f) => !LEGACY_EMBER_JAR_PREFIXES.some((p) => f.toLowerCase().startsWith(p))
    );
    saveManagedRecord(profile, {
      ...record,
      managedFiles: remaining,
      lastSyncedAt: new Date().toISOString(),
    });
  }

  return removed;
}

export function getProfileEmberModStatus(profile: Profile): EmberModProfileStatus {
  const supportedTargets = getSupportedEmberModMatrix();
  const record = loadManagedRecord(profile);
  const managedSet = new Set(record.managedFiles);
  const modsDir = path.join(profile.gameDirectory, 'mods');

  if (supportedTargets.length === 0) {
    return {
      profileId: profile.id,
      state: 'disabled',
      compatible: false,
      emberModEnabled: false,
      message: 'No bundled in-game Fabric mod is configured.',
      matchedEntry: null,
      installedModFile: null,
      managedFiles: record.managedFiles,
      supportedTargets,
    };
  }

  if (!profile.emberModEnabled) {
    return {
      profileId: profile.id,
      state: 'disabled',
      compatible: Boolean(findMatchingManifestEntry(profile)),
      emberModEnabled: false,
      message: 'Ember Client in-game mod is disabled for this profile.',
      matchedEntry: findMatchingManifestEntry(profile),
      installedModFile: null,
      managedFiles: record.managedFiles,
      supportedTargets,
    };
  }

  const entry = findMatchingManifestEntry(profile);
  const supportedSummary = supportedTargets
    .map((t) => `Minecraft ${t.minecraftVersion} (${t.loader} >= ${t.minLoaderVersion})`)
    .join(', ');

  if (!entry) {
    const reason =
      profile.loader === 'vanilla'
        ? `This is a Vanilla profile (${profile.minecraftVersion}). The Ember Client in-game mod requires a supported Fabric profile (${supportedSummary || 'Minecraft 1.21.1 Fabric'}). Switch to a Fabric 1.21.1 profile or disable the Ember Client mod toggle in Edit Profile.`
        : `Ember Client mod does not have a build for Minecraft ${profile.minecraftVersion} (${profile.loader}) yet. Currently supported: ${supportedSummary || 'Minecraft 1.21.1 (Fabric >= 0.16.0)'}.`;

    return {
      profileId: profile.id,
      state: 'unsupported',
      compatible: false,
      emberModEnabled: true,
      message: reason,
      matchedEntry: null,
      installedModFile: null,
      managedFiles: record.managedFiles,
      supportedTargets,
    };
  }

  if (
    profile.loaderVersion &&
    entry.minLoaderVersion &&
    compareSemver(profile.loaderVersion, entry.minLoaderVersion) < 0
  ) {
    return {
      profileId: profile.id,
      state: 'unsupported',
      compatible: false,
      emberModEnabled: true,
      message: `Profile Fabric Loader ${profile.loaderVersion} is older than required ${entry.minLoaderVersion}. Update the profile loader version in Edit Profile.`,
      matchedEntry: entry,
      installedModFile: null,
      managedFiles: record.managedFiles,
      supportedTargets,
    };
  }

  const expectedJarPath = path.join(modsDir, entry.fileName);
  if (!fs.existsSync(expectedJarPath)) {
    const existingManagedEmber = record.managedFiles.find((f) =>
      LEGACY_EMBER_JAR_PREFIXES.some((p) => f.toLowerCase().startsWith(p))
    );
    const isOutdated = Boolean(existingManagedEmber && fs.existsSync(path.join(modsDir, existingManagedEmber)));
    return {
      profileId: profile.id,
      state: isOutdated ? 'outdated' : 'needs-install',
      compatible: true,
      emberModEnabled: true,
      message: isOutdated
        ? `Ember Client mod update available (v${entry.modVersion}). Will update automatically before launch.`
        : `Ember Client v${entry.modVersion} will be installed automatically into this profile's mods folder.`,
      matchedEntry: entry,
      installedModFile: existingManagedEmber ?? null,
      managedFiles: record.managedFiles,
      supportedTargets,
    };
  }

  // Verify SHA-256 of installed Ember mod JAR
  const actualSha = computeFileSha256(expectedJarPath);
  if (entry.sha256 && actualSha !== entry.sha256.toLowerCase()) {
    return {
      profileId: profile.id,
      state: 'corrupted',
      compatible: true,
      emberModEnabled: true,
      message: `Installed ${entry.fileName} failed SHA-256 verification. Click Repair Ember Files to reinstall cleanly.`,
      matchedEntry: entry,
      installedModFile: entry.fileName,
      managedFiles: record.managedFiles,
      supportedTargets,
    };
  }

  // Verify required dependencies (e.g. Fabric API)
  for (const dep of entry.dependencies) {
    const depState = hasSatisfiedDependency(modsDir, dep, managedSet);
    if (!depState.present) {
      return {
        profileId: profile.id,
        state: 'needs-install',
        compatible: true,
        emberModEnabled: true,
        message: `Required dependency ${dep.displayName} (${dep.version}) will be installed automatically before launch.`,
        matchedEntry: entry,
        installedModFile: entry.fileName,
        managedFiles: record.managedFiles,
        supportedTargets,
      };
    }
    if (!depState.verified) {
      return {
        profileId: profile.id,
        state: 'corrupted',
        compatible: true,
        emberModEnabled: true,
        message: `Required dependency ${dep.fileName} failed SHA-256 verification. Click Repair Ember Files to reinstall.`,
        matchedEntry: entry,
        installedModFile: entry.fileName,
        managedFiles: record.managedFiles,
        supportedTargets,
      };
    }
  }

  return {
    profileId: profile.id,
    state: 'ready',
    compatible: true,
    emberModEnabled: true,
    message: `Ember Client v${entry.modVersion} (${entry.minecraftVersion} ${entry.loader}) is installed and verified.`,
    matchedEntry: entry,
    installedModFile: entry.fileName,
    managedFiles: record.managedFiles,
    supportedTargets,
  };
}

async function downloadToTempVerified(
  url: string,
  tmpPath: string,
  expectedSha256: string,
  label: string,
  signal?: AbortSignal
): Promise<void> {
  if (!/^https:\/\//i.test(url)) {
    throw new Error(`Refusing insecure non-HTTPS artifact URL for ${label}: ${url}`);
  }

  const res = await fetch(url, {
    headers: { 'User-Agent': 'Ember-Client-Launcher/1.0' },
    redirect: 'follow',
    signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`Failed to download ${label} (HTTP ${res.status}).`);
  }

  fs.mkdirSync(path.dirname(tmpPath), { recursive: true });
  const fh = await fs.promises.open(tmpPath, 'w');
  const hash = crypto.createHash('sha256');
  const reader = res.body.getReader();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
        hash.update(chunk);
        await fh.write(chunk);
      }
    }
  } catch (err) {
    await fh.close().catch(() => {});
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
    throw err;
  } finally {
    await fh.close().catch(() => {});
  }

  const actualSha = hash.digest('hex').toLowerCase();
  if (expectedSha256 && actualSha !== expectedSha256.toLowerCase()) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
    throw new Error(
      `SHA-256 verification failed for ${label} (expected ${expectedSha256.slice(0, 12)}..., got ${actualSha.slice(0, 12)}...).`
    );
  }
}

async function stageArtifactVerified(params: {
  label: string;
  fileName: string;
  expectedSha256: string;
  packagedPath: string | null;
  downloadUrl: string;
  tmpDir: string;
  signal?: AbortSignal;
}): Promise<string> {
  fs.mkdirSync(params.tmpDir, { recursive: true });
  const stagedPath = path.join(params.tmpDir, `${params.fileName}.${Date.now()}.tmp`);

  if (params.packagedPath && fs.existsSync(params.packagedPath)) {
    fs.copyFileSync(params.packagedPath, stagedPath);
    const actualSha = computeFileSha256(stagedPath);
    if (params.expectedSha256 && actualSha !== params.expectedSha256.toLowerCase()) {
      try {
        fs.unlinkSync(stagedPath);
      } catch {
        // ignore
      }
      throw new Error(
        `Packaged artifact ${params.label} failed SHA-256 verification (expected ${params.expectedSha256.slice(0, 12)}..., got ${actualSha.slice(0, 12)}...). Rebuild ember-client-mod or repair the launcher.`
      );
    }
    return stagedPath;
  }

  if (params.downloadUrl) {
    await downloadToTempVerified(
      params.downloadUrl,
      stagedPath,
      params.expectedSha256,
      params.label,
      params.signal
    );
    return stagedPath;
  }

  throw new Error(
    `${params.label} (${params.fileName}) is missing from packaged launcher files and no downloadUrl is configured in assets/mod-manifest.json.`
  );
}

/**
 * Ensures the exact matching Ember Client mod JAR and required dependencies are
 * installed and SHA-256 verified inside the profile's own isolated mods/ folder.
 *
 * Guarantees:
 * - Never writes to global .minecraft/mods or unrelated profiles.
 * - Never overwrites or deletes unrelated user mods.
 * - Throws clearly when a profile requires the Ember mod but is incompatible or verification fails.
 */
export async function ensureEmberModForProfile(
  profile: Profile,
  options?: {
    forceRepair?: boolean;
    onStatus?: (msg: string) => void;
    onLog?: (msg: string) => void;
    signal?: AbortSignal;
  }
): Promise<EmberModInstallResult> {
  const onStatus = options?.onStatus ?? (() => {});
  const onLog = options?.onLog ?? (() => {});
  const forceRepair = Boolean(options?.forceRepair);

  const initialStatus = getProfileEmberModStatus(profile);

  if (initialStatus.supportedTargets.length === 0) {
    const removed = cleanupLegacyEmberModJars(profile, onLog);
    return {
      installed: false,
      skipped: true,
      updatedFiles: removed,
      status: initialStatus,
    };
  }

  if (!profile.emberModEnabled) {
    return {
      installed: false,
      skipped: true,
      updatedFiles: [],
      status: initialStatus,
    };
  }

  if (!initialStatus.compatible || !initialStatus.matchedEntry) {
    throw new Error(initialStatus.message);
  }

  if (initialStatus.state === 'ready' && !forceRepair) {
    onLog(initialStatus.message);
    return {
      installed: true,
      skipped: false,
      updatedFiles: [],
      status: initialStatus,
    };
  }

  const entry = initialStatus.matchedEntry;
  const modsDir = path.join(profile.gameDirectory, 'mods');
  const tmpDir = path.join(modsDir, '.ember-tmp');
  fs.mkdirSync(modsDir, { recursive: true });

  const prevRecord = loadManagedRecord(profile);
  const prevManagedSet = new Set(prevRecord.managedFiles);
  const nextManagedFiles: string[] = [];
  const updatedFiles: string[] = [];

  onStatus('Preparing Ember Client...');
  onLog(`Preparing Ember Client v${entry.modVersion} for Minecraft ${entry.minecraftVersion} (${entry.loader})...`);

  try {
    // 1. Ensure Ember Client mod JAR
    const modDest = path.join(modsDir, entry.fileName);
    const modNeedsWrite =
      forceRepair ||
      !fs.existsSync(modDest) ||
      (Boolean(entry.sha256) && computeFileSha256(modDest) !== entry.sha256.toLowerCase());

    if (modNeedsWrite) {
      const stagedMod = await stageArtifactVerified({
        label: `Ember Client v${entry.modVersion}`,
        fileName: entry.fileName,
        expectedSha256: entry.sha256,
        packagedPath: resolvePackagedJarPath(entry),
        downloadUrl: resolveRemoteModUrl(entry),
        tmpDir,
        signal: options?.signal,
      });
      fs.renameSync(stagedMod, modDest);
      updatedFiles.push(entry.fileName);
      onLog(`Verified & installed ${entry.fileName} (SHA-256 OK).`);
    }
    nextManagedFiles.push(entry.fileName);

    // 2. Ensure required dependencies (e.g. Fabric API for 1.21.1)
    for (const dep of entry.dependencies) {
      const depCheck = hasSatisfiedDependency(modsDir, dep, prevManagedSet);
      if (depCheck.present && depCheck.verified && !forceRepair) {
        if (depCheck.fileName === dep.fileName) {
          nextManagedFiles.push(dep.fileName);
        }
        continue;
      }

      // If player manually installed a different Fabric API JAR and we're not forcing repair over it, keep theirs
      if (depCheck.present && depCheck.fileName && depCheck.fileName !== dep.fileName && !prevManagedSet.has(depCheck.fileName)) {
        onLog(`Detected existing user-installed ${dep.displayName} (${depCheck.fileName}); skipping duplicate.`);
        continue;
      }

      onStatus(`Preparing Ember Client (${dep.displayName})...`);
      const depDest = path.join(modsDir, dep.fileName);
      const stagedDep = await stageArtifactVerified({
        label: `${dep.displayName} ${dep.version}`,
        fileName: dep.fileName,
        expectedSha256: dep.sha256,
        packagedPath: null,
        downloadUrl: dep.downloadUrl,
        tmpDir,
        signal: options?.signal,
      });
      fs.renameSync(stagedDep, depDest);
      nextManagedFiles.push(dep.fileName);
      updatedFiles.push(dep.fileName);
      onLog(`Verified & installed dependency ${dep.fileName} (SHA-256 OK).`);
    }

    // 3. Remove ONLY superseded Ember-managed files (and legacy ember-client-mod-0.1.0.jar) — never unrelated user mods
    const nextManagedSet = new Set(nextManagedFiles);
    for (const oldFile of prevRecord.managedFiles) {
      if (!nextManagedSet.has(oldFile)) {
        const oldPath = path.join(modsDir, oldFile);
        if (fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
          onLog(`Removed outdated Ember-managed file: ${oldFile}`);
        }
      }
    }
    const legacyFile = path.join(modsDir, 'ember-client-mod-0.1.0.jar');
    if (fs.existsSync(legacyFile) && entry.fileName !== 'ember-client-mod-0.1.0.jar') {
      fs.unlinkSync(legacyFile);
      onLog('Replaced legacy ember-client-mod-0.1.0.jar with verified production JAR.');
    }

    saveManagedRecord(profile, {
      schemaVersion: 1,
      managedFiles: nextManagedFiles,
      lastSyncedAt: new Date().toISOString(),
      modVersion: entry.modVersion,
      minecraftVersion: entry.minecraftVersion,
      loader: entry.loader,
    });

    const finalStatus = getProfileEmberModStatus(profile);
    if (finalStatus.state !== 'ready') {
      throw new Error(finalStatus.message);
    }

    appendLauncherLog(
      `Ember mod prepared for profile "${profile.name}" (${entry.fileName}, updated=${updatedFiles.length}).`
    );

    return {
      installed: true,
      skipped: false,
      updatedFiles,
      status: finalStatus,
    };
  } finally {
    // Clean up temporary staging folder
    try {
      if (fs.existsSync(tmpDir)) {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    } catch {
      // ignore temp cleanup errors
    }
  }
}
