import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import type {
  ContentType,
  EmberClientConfig,
  InstalledContentItem,
  LoaderType,
  Profile,
  ProfileFolder,
  SharedSettingsOptions,
} from '../../shared/types';
import { createDefaultEmberClientConfig } from '../../shared/defaults';
import { appendLauncherLog, getAppPaths, readJsonFile, writeJsonAtomic } from '../storage';
import { inferRequiredJavaMajor } from '../java/javaManager';
import { ensureEmberModForProfile, getProfileEmberModStatus } from '../mod/emberModManager';

export interface CreateProfileInput {
  name: string;
  description?: string;
  folderId?: string | null;
  favorite?: boolean;
  minecraftVersion: string;
  minecraftVersionType?: 'release' | 'snapshot' | 'old_beta' | 'old_alpha';
  loader: LoaderType;
  loaderVersion: string | null;
  requiredJavaMajor?: number;
  iconDataUrl?: string | null;
  bannerDataUrl?: string | null;
  isolated?: boolean;
  sharedSettings?: Partial<SharedSettingsOptions>;
  emberModEnabled?: boolean;
}

export interface UpdateProfileInput {
  id: string;
  name?: string;
  description?: string;
  folderId?: string | null;
  favorite?: boolean;
  minecraftVersion?: string;
  minecraftVersionType?: 'release' | 'snapshot' | 'old_beta' | 'old_alpha';
  loader?: LoaderType;
  loaderVersion?: string | null;
  requiredJavaMajor?: number;
  customJavaPath?: string | null;
  customMemoryMb?: number | null;
  iconDataUrl?: string | null;
  bannerDataUrl?: string | null;
  isolated?: boolean;
  sharedSettings?: SharedSettingsOptions;
  emberModEnabled?: boolean;
}

function slugify(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return s || 'profile';
}

export function ensureProfileDirectories(gameDir: string): void {
  for (const sub of ['', 'mods', 'config', 'saves', 'resourcepacks', 'shaderpacks', 'screenshots', 'datapacks', 'logs', 'crash-reports']) {
    fs.mkdirSync(path.join(gameDir, sub), { recursive: true });
  }
}

export function getContentSubdir(contentType: ContentType): string {
  switch (contentType) {
    case 'mod':
      return 'mods';
    case 'resourcepack':
      return 'resourcepacks';
    case 'shader':
      return 'shaderpacks';
    case 'datapack':
      return 'datapacks';
    case 'modpack':
      return 'mods';
  }
}

export function listFolders(): ProfileFolder[] {
  return readJsonFile<ProfileFolder[]>(getAppPaths().foldersFile, []).sort(
    (a, b) => a.order - b.order
  );
}

export function saveFolders(folders: ProfileFolder[]): ProfileFolder[] {
  writeJsonAtomic(getAppPaths().foldersFile, folders);
  return folders;
}

export function createFolder(name: string, color = '#991b1b'): ProfileFolder {
  const folders = listFolders();
  const folder: ProfileFolder = {
    id: crypto.randomUUID(),
    name: name.trim() || 'New Folder',
    color,
    order: folders.length,
  };
  folders.push(folder);
  saveFolders(folders);
  return folder;
}

export function renameFolder(id: string, name: string, color?: string): ProfileFolder[] {
  const folders = listFolders().map((f) =>
    f.id === id ? { ...f, name: name.trim() || f.name, color: color ?? f.color } : f
  );
  return saveFolders(folders);
}

export function deleteFolder(id: string): { folders: ProfileFolder[]; profiles: Profile[] } {
  const folders = saveFolders(listFolders().filter((f) => f.id !== id));
  const profiles = listProfiles().map((p) => (p.folderId === id ? { ...p, folderId: null } : p));
  saveProfiles(profiles);
  return { folders, profiles };
}

export function listProfiles(): Profile[] {
  const profiles = readJsonFile<Profile[]>(getAppPaths().profilesIndexFile, []);
  return profiles
    .map((p) => reconcileProfileContent(p))
    .sort((a, b) => a.order - b.order);
}

export function getProfileById(id: string): Profile | null {
  return listProfiles().find((p) => p.id === id) ?? null;
}

export function saveProfiles(profiles: Profile[]): Profile[] {
  writeJsonAtomic(getAppPaths().profilesIndexFile, profiles);
  return profiles;
}

/**
 * Ensures disk files in mods/, resourcepacks/, shaderpacks/, datapacks/
 * stay accurately reflected in the profile's installedContent list.
 */
export function reconcileProfileContent(profile: Profile): Profile {
  if (!fs.existsSync(profile.gameDirectory)) return profile;

  const contentTypes: ContentType[] = ['mod', 'resourcepack', 'shader', 'datapack'];
  const existingByKey = new Map<string, InstalledContentItem>();
  for (const item of profile.installedContent ?? []) {
    const baseName = item.fileName.replace(/\.disabled$/i, '');
    existingByKey.set(`${item.contentType}:${baseName.toLowerCase()}`, item);
  }

  const reconciled: InstalledContentItem[] = [];

  for (const contentType of contentTypes) {
    const dir = path.join(profile.gameDirectory, getContentSubdir(contentType));
    if (!fs.existsSync(dir)) continue;
    let files: string[] = [];
    try {
      files = fs.readdirSync(dir);
    } catch {
      continue;
    }

    for (const fileName of files) {
      const fullPath = path.join(dir, fileName);
      try {
        if (!fs.statSync(fullPath).isFile()) continue;
      } catch {
        continue;
      }

      const isDisabled = fileName.toLowerCase().endsWith('.disabled');
      const cleanName = isDisabled ? fileName.slice(0, -'.disabled'.length) : fileName;
      if (contentType === 'mod' && !cleanName.toLowerCase().endsWith('.jar')) continue;
      if (
        (contentType === 'resourcepack' || contentType === 'shader' || contentType === 'datapack') &&
        !cleanName.toLowerCase().endsWith('.zip')
      ) {
        continue;
      }

      const key = `${contentType}:${cleanName.toLowerCase()}`;
      const existing = existingByKey.get(key);
      if (existing) {
        reconciled.push({
          ...existing,
          fileName,
          enabled: !isDisabled,
        });
      } else {
        reconciled.push({
          id: crypto.createHash('sha1').update(`${profile.id}:${contentType}:${cleanName}`).digest('hex').slice(0, 16),
          fileName,
          enabled: !isDisabled,
          contentType,
          name: cleanName.replace(/\.(jar|zip)$/i, ''),
          installedAt: new Date().toISOString(),
        });
      }
    }
  }

  return {
    ...profile,
    installedContent: reconciled,
  };
}

export function createProfile(input: CreateProfileInput): Profile {
  const paths = getAppPaths();
  const profiles = readJsonFile<Profile[]>(paths.profilesIndexFile, []);
  const id = crypto.randomUUID();
  const folderName = `${slugify(input.name)}-${id.slice(0, 6)}`;
  const gameDirectory = path.join(paths.profilesDir, folderName);

  ensureProfileDirectories(gameDirectory);

  const profile: Profile = {
    id,
    name: input.name.trim() || 'Untitled Profile',
    description: (input.description ?? '').trim(),
    folderId: input.folderId ?? null,
    favorite: Boolean(input.favorite),
    order: profiles.length,
    minecraftVersion: input.minecraftVersion,
    minecraftVersionType: input.minecraftVersionType ?? 'release',
    loader: input.loader,
    loaderVersion: input.loader === 'vanilla' ? null : input.loaderVersion,
    requiredJavaMajor: input.requiredJavaMajor ?? inferRequiredJavaMajor(input.minecraftVersion),
    customJavaPath: null,
    customMemoryMb: null,
    iconDataUrl: input.iconDataUrl ?? null,
    bannerDataUrl: input.bannerDataUrl ?? null,
    isolated: input.isolated ?? true,
    sharedSettings: {
      shareOptionsTxt: input.sharedSettings?.shareOptionsTxt ?? false,
      shareServersDat: input.sharedSettings?.shareServersDat ?? false,
      shareResourcePacks: input.sharedSettings?.shareResourcePacks ?? false,
    },
    gameDirectory,
    emberModEnabled: input.emberModEnabled ?? (input.loader === 'fabric'),
    createdAt: new Date().toISOString(),
    lastPlayedAt: null,
    playTimeMinutes: 0,
    installedContent: [],
  };

  // Initialize default per-profile Ember Client in-game config
  saveProfileEmberConfig(profile.id, createDefaultEmberClientConfig(), gameDirectory);

  profiles.push(profile);
  saveProfiles(profiles);
  appendLauncherLog(`Created profile "${profile.name}" (${profile.minecraftVersion} / ${profile.loader})`);

  // Proactively prepare Ember Client mod files in the background for supported profiles
  if (profile.emberModEnabled && getProfileEmberModStatus(profile).compatible) {
    void ensureEmberModForProfile(profile).catch((err) => {
      appendLauncherLog(
        `Background Ember mod pre-install deferred for "${profile.name}": ${err instanceof Error ? err.message : String(err)}`
      );
    });
  }

  return profile;
}

export function updateProfile(input: UpdateProfileInput): Profile {
  const paths = getAppPaths();
  const profiles = readJsonFile<Profile[]>(paths.profilesIndexFile, []);
  const idx = profiles.findIndex((p) => p.id === input.id);
  if (idx < 0) throw new Error(`Profile not found: ${input.id}`);

  const current = profiles[idx];
  const nextMc = input.minecraftVersion ?? current.minecraftVersion;
  const nextLoader = input.loader ?? current.loader;

  const updated: Profile = {
    ...current,
    name: input.name !== undefined ? input.name.trim() || current.name : current.name,
    description: input.description !== undefined ? input.description : current.description,
    folderId: input.folderId !== undefined ? input.folderId : current.folderId,
    favorite: input.favorite !== undefined ? input.favorite : current.favorite,
    minecraftVersion: nextMc,
    minecraftVersionType: input.minecraftVersionType ?? current.minecraftVersionType,
    loader: nextLoader,
    loaderVersion:
      nextLoader === 'vanilla'
        ? null
        : input.loaderVersion !== undefined
          ? input.loaderVersion
          : current.loaderVersion,
    requiredJavaMajor:
      input.requiredJavaMajor ??
      (input.minecraftVersion ? inferRequiredJavaMajor(nextMc) : current.requiredJavaMajor),
    customJavaPath: input.customJavaPath !== undefined ? input.customJavaPath : current.customJavaPath,
    customMemoryMb: input.customMemoryMb !== undefined ? input.customMemoryMb : current.customMemoryMb,
    iconDataUrl: input.iconDataUrl !== undefined ? input.iconDataUrl : current.iconDataUrl,
    bannerDataUrl: input.bannerDataUrl !== undefined ? input.bannerDataUrl : current.bannerDataUrl,
    isolated: input.isolated !== undefined ? input.isolated : current.isolated,
    sharedSettings: input.sharedSettings ?? current.sharedSettings,
    emberModEnabled: input.emberModEnabled !== undefined ? input.emberModEnabled : current.emberModEnabled,
  };

  profiles[idx] = updated;
  saveProfiles(profiles);
  return reconcileProfileContent(updated);
}

export function duplicateProfile(id: string): Profile {
  const source = getProfileById(id);
  if (!source) throw new Error('Source profile not found.');

  const clone = createProfile({
    name: `${source.name} (Copy)`,
    description: source.description,
    folderId: source.folderId,
    favorite: false,
    minecraftVersion: source.minecraftVersion,
    minecraftVersionType: source.minecraftVersionType,
    loader: source.loader,
    loaderVersion: source.loaderVersion,
    requiredJavaMajor: source.requiredJavaMajor,
    iconDataUrl: source.iconDataUrl,
    bannerDataUrl: source.bannerDataUrl,
    isolated: source.isolated,
    sharedSettings: { ...source.sharedSettings },
    emberModEnabled: source.emberModEnabled,
  });

  // Copy isolated content (mods, config, resourcepacks, shaderpacks, options.txt) without huge saves by default?
  // Wait: duplicating an instance should copy everything inside gameDirectory safely.
  if (fs.existsSync(source.gameDirectory)) {
    fs.cpSync(source.gameDirectory, clone.gameDirectory, { recursive: true, force: true });
  }

  const profiles = readJsonFile<Profile[]>(getAppPaths().profilesIndexFile, []);
  const idx = profiles.findIndex((p) => p.id === clone.id);
  if (idx >= 0) {
    profiles[idx] = {
      ...profiles[idx],
      installedContent: source.installedContent.map((i) => ({ ...i })),
    };
    saveProfiles(profiles);
  }

  return reconcileProfileContent(profiles[idx] ?? clone);
}

export function deleteProfile(id: string, deleteFiles = true): Profile[] {
  const paths = getAppPaths();
  const profiles = readJsonFile<Profile[]>(paths.profilesIndexFile, []);
  const target = profiles.find((p) => p.id === id);
  if (!target) return listProfiles();

  if (deleteFiles && target.gameDirectory && target.gameDirectory.startsWith(paths.profilesDir)) {
    fs.rmSync(target.gameDirectory, { recursive: true, force: true });
  }

  const remaining = profiles
    .filter((p) => p.id !== id)
    .map((p, index) => ({ ...p, order: index }));
  saveProfiles(remaining);
  appendLauncherLog(`Deleted profile "${target.name}"`);
  return listProfiles();
}

export function reorderProfiles(orderedIds: string[]): Profile[] {
  const profiles = readJsonFile<Profile[]>(getAppPaths().profilesIndexFile, []);
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const reordered: Profile[] = [];

  for (const id of orderedIds) {
    const p = byId.get(id);
    if (p) {
      reordered.push({ ...p, order: reordered.length });
      byId.delete(id);
    }
  }
  for (const leftover of byId.values()) {
    reordered.push({ ...leftover, order: reordered.length });
  }

  saveProfiles(reordered);
  return listProfiles();
}

export function markProfilePlayed(id: string, addedMinutes = 0): void {
  const profiles = readJsonFile<Profile[]>(getAppPaths().profilesIndexFile, []);
  const idx = profiles.findIndex((p) => p.id === id);
  if (idx < 0) return;
  profiles[idx] = {
    ...profiles[idx],
    lastPlayedAt: new Date().toISOString(),
    playTimeMinutes: (profiles[idx].playTimeMinutes ?? 0) + addedMinutes,
  };
  saveProfiles(profiles);
}

export function toggleInstalledContent(
  profileId: string,
  itemId: string
): Profile {
  const profile = getProfileById(profileId);
  if (!profile) throw new Error('Profile not found.');

  const item = profile.installedContent.find((i) => i.id === itemId);
  if (!item) throw new Error('Content item not found in profile.');

  const dir = path.join(profile.gameDirectory, getContentSubdir(item.contentType));
  const currentPath = path.join(dir, item.fileName);
  if (!fs.existsSync(currentPath)) {
    throw new Error(`File not found on disk: ${item.fileName}`);
  }

  const nextFileName = item.enabled
    ? `${item.fileName}.disabled`
    : item.fileName.replace(/\.disabled$/i, '');
  const nextPath = path.join(dir, nextFileName);

  fs.renameSync(currentPath, nextPath);

  const profiles = readJsonFile<Profile[]>(getAppPaths().profilesIndexFile, []);
  const pIdx = profiles.findIndex((p) => p.id === profileId);
  if (pIdx >= 0) {
    profiles[pIdx].installedContent = profile.installedContent.map((i) =>
      i.id === itemId ? { ...i, fileName: nextFileName, enabled: !item.enabled } : i
    );
    saveProfiles(profiles);
  }

  return reconcileProfileContent(getProfileById(profileId)!);
}

export function removeInstalledContent(profileId: string, itemId: string): Profile {
  const profile = getProfileById(profileId);
  if (!profile) throw new Error('Profile not found.');

  const item = profile.installedContent.find((i) => i.id === itemId);
  if (!item) throw new Error('Content item not found in profile.');

  const dir = path.join(profile.gameDirectory, getContentSubdir(item.contentType));
  const targetPath = path.join(dir, item.fileName);
  if (fs.existsSync(targetPath)) {
    fs.unlinkSync(targetPath);
  }

  const profiles = readJsonFile<Profile[]>(getAppPaths().profilesIndexFile, []);
  const pIdx = profiles.findIndex((p) => p.id === profileId);
  if (pIdx >= 0) {
    profiles[pIdx].installedContent = profile.installedContent.filter((i) => i.id !== itemId);
    saveProfiles(profiles);
  }

  return reconcileProfileContent(getProfileById(profileId)!);
}

export function upsertInstalledContentRecord(
  profileId: string,
  record: InstalledContentItem
): Profile {
  const profiles = readJsonFile<Profile[]>(getAppPaths().profilesIndexFile, []);
  const pIdx = profiles.findIndex((p) => p.id === profileId);
  if (pIdx < 0) throw new Error('Profile not found.');

  const list = [...(profiles[pIdx].installedContent ?? [])];
  const existingIdx = list.findIndex(
    (i) =>
      (record.projectId && i.projectId === record.projectId && i.provider === record.provider) ||
      i.fileName.replace(/\.disabled$/i, '').toLowerCase() ===
        record.fileName.replace(/\.disabled$/i, '').toLowerCase()
  );

  if (existingIdx >= 0) list[existingIdx] = record;
  else list.push(record);

  profiles[pIdx].installedContent = list;
  saveProfiles(profiles);
  return reconcileProfileContent(profiles[pIdx]);
}

/**
 * Creates a timestamped backup zip of the profile's mods, config, and metadata
 * before major changes or when requested by the user.
 */
export function createProfileBackup(profileId: string, customDestination?: string): string {
  const profile = getProfileById(profileId);
  if (!profile) throw new Error('Profile not found.');

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest =
    customDestination ??
    path.join(getAppPaths().backupsDir, `${slugify(profile.name)}-backup-${stamp}.zip`);

  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const zip = new AdmZip();

  zip.addFile(
    'ember-profile.json',
    Buffer.from(
      JSON.stringify(
        {
          emberBackupSchema: 1,
          exportedAt: new Date().toISOString(),
          profile: {
            name: profile.name,
            description: profile.description,
            minecraftVersion: profile.minecraftVersion,
            minecraftVersionType: profile.minecraftVersionType,
            loader: profile.loader,
            loaderVersion: profile.loaderVersion,
            requiredJavaMajor: profile.requiredJavaMajor,
            isolated: profile.isolated,
            sharedSettings: profile.sharedSettings,
            emberModEnabled: profile.emberModEnabled,
          },
        },
        null,
        2
      ),
      'utf-8'
    )
  );

  for (const folder of ['mods', 'config', 'resourcepacks', 'shaderpacks', 'datapacks']) {
    const full = path.join(profile.gameDirectory, folder);
    if (fs.existsSync(full)) {
      zip.addLocalFolder(full, `overrides/${folder}`);
    }
  }

  for (const singleFile of ['options.txt', 'servers.dat']) {
    const full = path.join(profile.gameDirectory, singleFile);
    if (fs.existsSync(full)) {
      zip.addLocalFile(full, 'overrides');
    }
  }

  zip.writeZip(dest);
  appendLauncherLog(`Backed up profile "${profile.name}" to ${path.basename(dest)}`);
  return dest;
}

/**
 * Imports an existing Minecraft instance folder (e.g. Prism/MultiMC/official .minecraft)
 * or an Ember backup archive into a new isolated profile.
 */
export function importExistingInstanceFolder(
  sourceFolder: string,
  name: string,
  minecraftVersion: string,
  loader: LoaderType,
  loaderVersion: string | null
): Profile {
  if (!fs.existsSync(sourceFolder) || !fs.statSync(sourceFolder).isDirectory()) {
    throw new Error('Selected instance path is not a valid directory.');
  }

  const profile = createProfile({
    name: name.trim() || path.basename(sourceFolder),
    description: `Imported from ${path.basename(sourceFolder)}`,
    minecraftVersion,
    loader,
    loaderVersion,
  });

  // Check if MultiMC/Prism nested `.minecraft` directory exists
  const nestedMc = path.join(sourceFolder, '.minecraft');
  const effectiveSource = fs.existsSync(nestedMc) ? nestedMc : sourceFolder;

  for (const folder of ['mods', 'config', 'saves', 'resourcepacks', 'shaderpacks', 'datapacks', 'screenshots']) {
    const src = path.join(effectiveSource, folder);
    if (fs.existsSync(src)) {
      fs.cpSync(src, path.join(profile.gameDirectory, folder), { recursive: true, force: true });
    }
  }
  for (const file of ['options.txt', 'servers.dat']) {
    const src = path.join(effectiveSource, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(profile.gameDirectory, file));
    }
  }

  return reconcileProfileContent(getProfileById(profile.id)!);
}

/**
 * Syncs intentionally shared settings (options.txt / servers.dat) when a profile opts into sharing.
 */
export function syncSharedSettingsBeforeLaunch(profile: Profile): void {
  if (profile.isolated && !profile.sharedSettings.shareOptionsTxt && !profile.sharedSettings.shareServersDat) {
    return;
  }
  const sharedDir = getAppPaths().sharedDir;
  fs.mkdirSync(sharedDir, { recursive: true });

  const files: Array<{ enabled: boolean; name: string }> = [
    { enabled: !profile.isolated || profile.sharedSettings.shareOptionsTxt, name: 'options.txt' },
    { enabled: !profile.isolated || profile.sharedSettings.shareServersDat, name: 'servers.dat' },
  ];

  for (const f of files) {
    if (!f.enabled) continue;
    const sharedPath = path.join(sharedDir, f.name);
    const profilePath = path.join(profile.gameDirectory, f.name);
    if (fs.existsSync(sharedPath)) {
      fs.copyFileSync(sharedPath, profilePath);
    } else if (fs.existsSync(profilePath)) {
      fs.copyFileSync(profilePath, sharedPath);
    }
  }
}

export function syncSharedSettingsAfterExit(profile: Profile): void {
  if (profile.isolated && !profile.sharedSettings.shareOptionsTxt && !profile.sharedSettings.shareServersDat) {
    return;
  }
  const sharedDir = getAppPaths().sharedDir;
  fs.mkdirSync(sharedDir, { recursive: true });

  const files: Array<{ enabled: boolean; name: string }> = [
    { enabled: !profile.isolated || profile.sharedSettings.shareOptionsTxt, name: 'options.txt' },
    { enabled: !profile.isolated || profile.sharedSettings.shareServersDat, name: 'servers.dat' },
  ];

  for (const f of files) {
    if (!f.enabled) continue;
    const sharedPath = path.join(sharedDir, f.name);
    const profilePath = path.join(profile.gameDirectory, f.name);
    if (fs.existsSync(profilePath)) {
      fs.copyFileSync(profilePath, sharedPath);
    }
  }
}

// ---------- Per-Profile Ember Client In-Game Config ----------

export function getProfileEmberConfig(profileId: string): EmberClientConfig {
  const profile = getProfileById(profileId);
  if (!profile) throw new Error('Profile not found.');
  const configPath = path.join(profile.gameDirectory, 'config', 'ember-client.json');
  const defaults = createDefaultEmberClientConfig();
  const stored = readJsonFile<Partial<EmberClientConfig>>(configPath, {});
  return {
    ...defaults,
    ...stored,
    modules: {
      fps: { ...defaults.modules.fps, ...(stored.modules?.fps ?? {}) },
      keystrokes: { ...defaults.modules.keystrokes, ...(stored.modules?.keystrokes ?? {}) },
      cps: { ...defaults.modules.cps, ...(stored.modules?.cps ?? {}) },
      coordinates: { ...defaults.modules.coordinates, ...(stored.modules?.coordinates ?? {}) },
      armorStatus: { ...defaults.modules.armorStatus, ...(stored.modules?.armorStatus ?? {}) },
      zoom: { ...defaults.modules.zoom, ...(stored.modules?.zoom ?? {}) },
      waypoints: { ...defaults.modules.waypoints, ...(stored.modules?.waypoints ?? {}) },
      capes: { ...defaults.modules.capes, ...(stored.modules?.capes ?? {}) },
      performance: { ...defaults.modules.performance, ...(stored.modules?.performance ?? {}) },
    },
  };
}

export function saveProfileEmberConfig(
  profileId: string,
  config: EmberClientConfig,
  explicitGameDir?: string
): EmberClientConfig {
  const gameDir = explicitGameDir ?? getProfileById(profileId)?.gameDirectory;
  if (!gameDir) throw new Error('Profile not found.');
  const configPath = path.join(gameDir, 'config', 'ember-client.json');
  writeJsonAtomic(configPath, config);
  return config;
}

export function ensureDefaultProfilesExist(): Profile[] {
  const existing = listProfiles();
  if (existing.length > 0) return existing;

  // Seed one clean starter profile so Home screen is immediately informative and usable
  const starter = createProfile({
    name: 'Ember Survival (1.21.1 Fabric)',
    description: 'Isolated Fabric 1.21.1 profile ready for Ember Client modules and Modrinth mods.',
    minecraftVersion: '1.21.1',
    minecraftVersionType: 'release',
    loader: 'fabric',
    loaderVersion: '0.16.10',
    requiredJavaMajor: 21,
    favorite: true,
    emberModEnabled: true,
  });

  return [starter];
}
