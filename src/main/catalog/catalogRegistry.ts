import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import type {
  ContentProviderId,
  ContentSearchParams,
  ContentSearchResult,
  ContentType,
  ContentVersion,
  DownloadProgressEvent,
  InstallReviewPlan,
  LoaderType,
  Profile,
  ProviderStatus,
} from '../../shared/types';
import {
  getModrinthProject,
  getModrinthStatus,
  getModrinthVersions,
  searchModrinth,
} from './modrinthProvider';
import {
  getCurseForgeFileById,
  getCurseForgeStatus,
  getCurseForgeVersions,
  isCurseForgeConfigured,
  searchCurseForge,
} from './curseforgeProvider';
import {
  createProfile,
  createProfileBackup,
  getContentSubdir,
  getProfileById,
  reconcileProfileContent,
  upsertInstalledContentRecord,
} from '../profiles/profileManager';
import { downloadFileVerified, runDownloadQueue, type DownloadJob } from '../launch/downloader';
import { appendLauncherLog, getAppPaths, loadLauncherSettings } from '../storage';

const activeDownloads = new Map<string, AbortController>();

export function cancelDownloadTask(taskId: string): boolean {
  const controller = activeDownloads.get(taskId);
  if (!controller) return false;
  controller.abort();
  activeDownloads.delete(taskId);
  return true;
}

export async function getAllProviderStatuses(): Promise<ProviderStatus[]> {
  const [modrinth, curseforge] = await Promise.all([
    getModrinthStatus(),
    getCurseForgeStatus(),
  ]);
  return [modrinth, curseforge];
}

export async function searchCatalog(params: ContentSearchParams): Promise<{
  results: ContentSearchResult[];
  total: number;
  warnings: string[];
}> {
  const warnings: string[] = [];

  if (params.provider === 'modrinth') {
    const res = await searchModrinth(params);
    return { ...res, warnings };
  }

  if (params.provider === 'curseforge') {
    const res = await searchCurseForge(params);
    return { ...res, warnings };
  }

  // Combined search: always run Modrinth; include CurseForge only if configured & healthy
  const results: ContentSearchResult[] = [];
  let total = 0;

  const modrinthPromise = searchModrinth({ ...params, limit: Math.ceil((params.limit ?? 20) * 0.65) })
    .then((r) => {
      results.push(...r.results);
      total += r.total;
    })
    .catch((err) => {
      warnings.push(`Modrinth unavailable: ${err instanceof Error ? err.message : String(err)}`);
    });

  const curseforgePromise = isCurseForgeConfigured()
    ? searchCurseForge({ ...params, limit: Math.floor((params.limit ?? 20) * 0.5) })
        .then((r) => {
          results.push(...r.results);
          total += r.total;
        })
        .catch((err) => {
          warnings.push(`CurseForge unavailable: ${err instanceof Error ? err.message : String(err)}`);
        })
    : Promise.resolve().then(() => {
        warnings.push('CurseForge API key not configured — showing Modrinth results only.');
      });

  await Promise.all([modrinthPromise, curseforgePromise]);

  if (params.sort === 'downloads') {
    results.sort((a, b) => b.downloads - a.downloads);
  } else if (params.sort === 'updated') {
    results.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }

  return { results, total, warnings };
}

export async function getProjectVersions(
  provider: ContentProviderId,
  projectId: string,
  gameVersion?: string,
  loader?: LoaderType
): Promise<ContentVersion[]> {
  if (provider === 'modrinth') {
    return getModrinthVersions(projectId, gameVersion, loader);
  }
  return getCurseForgeVersions(projectId, gameVersion, loader);
}

/**
 * Builds a transparent pre-install review plan showing compatibility,
 * required dependencies, potential conflicts, and duplicate mods BEFORE changing files.
 */
export async function buildInstallReviewPlan(
  profileId: string,
  target: ContentSearchResult,
  selectedVersion?: ContentVersion
): Promise<InstallReviewPlan> {
  const profile = getProfileById(profileId);
  if (!profile) throw new Error('Target profile not found.');

  const isMod = target.contentType === 'mod';
  const versions = selectedVersion
    ? [selectedVersion]
    : await getProjectVersions(
        target.provider,
        target.projectId,
        profile.minecraftVersion,
        isMod ? profile.loader : undefined
      );

  let chosen = versions[0];
  const compatibilityReasons: string[] = [];
  let compatible = true;

  if (!chosen) {
    // Try fetching unfiltered versions so we can show why it's incompatible
    const fallbackVersions = await getProjectVersions(target.provider, target.projectId);
    chosen = fallbackVersions[0];
    compatible = false;
    compatibilityReasons.push(
      `No compatible release found for Minecraft ${profile.minecraftVersion}${isMod ? ` (${profile.loader})` : ''}.`
    );
  } else {
    if (
      chosen.gameVersions.length > 0 &&
      !chosen.gameVersions.includes(profile.minecraftVersion)
    ) {
      compatible = false;
      compatibilityReasons.push(
        `Version ${chosen.versionNumber} targets Minecraft ${chosen.gameVersions.join(', ')}, not ${profile.minecraftVersion}.`
      );
    }
    if (
      isMod &&
      profile.loader === 'vanilla'
    ) {
      compatible = false;
      compatibilityReasons.push(
        'Cannot install mods into a Vanilla profile. Switch to Fabric, Forge, NeoForge, or Quilt.'
      );
    }
    if (
      isMod &&
      chosen.loaders.length > 0 &&
      !chosen.loaders.includes(profile.loader) &&
      !(profile.loader === 'quilt' && chosen.loaders.includes('fabric'))
    ) {
      compatible = false;
      compatibilityReasons.push(
        `This file supports ${chosen.loaders.join(', ')} but "${profile.name}" uses ${profile.loader}.`
      );
    }
    if (chosen.thirdPartyBlocked) {
      compatible = false;
      compatibilityReasons.push(
        'The author has disabled third-party API downloads on CurseForge. Open the official CurseForge page to download manually.'
      );
    }
  }

  if (!chosen) {
    throw new Error(`No downloadable files exist for "${target.title}".`);
  }

  const installedIds = new Set(
    profile.installedContent
      .filter((i) => i.projectId)
      .map((i) => `${i.provider}:${i.projectId}`)
  );
  const installedFiles = new Set(
    profile.installedContent.map((i) => i.fileName.replace(/\.disabled$/i, '').toLowerCase())
  );

  const duplicates: string[] = [];
  if (
    installedIds.has(`${target.provider}:${target.projectId}`) ||
    installedFiles.has(chosen.fileName.toLowerCase())
  ) {
    duplicates.push(`"${target.title}" (${chosen.fileName}) is already present in "${profile.name}".`);
  }

  // Known mod conflict pairs & dependency incompatible flags
  const conflicts: string[] = [];
  const installedSlugsOrNames = profile.installedContent.map((i) => i.name.toLowerCase());
  const lowerTitle = target.title.toLowerCase();
  if (lowerTitle.includes('optifine') && installedSlugsOrNames.some((n) => n.includes('sodium'))) {
    conflicts.push('OptiFine conflicts with Sodium. Disable or remove Sodium first.');
  }
  if (lowerTitle.includes('sodium') && installedSlugsOrNames.some((n) => n.includes('optifine'))) {
    conflicts.push('Sodium conflicts with OptiFine.');
  }

  const requiredDependencies: InstallReviewPlan['requiredDependencies'] = [];

  for (const dep of chosen.dependencies) {
    const depKey = `${target.provider}:${dep.projectId}`;
    if (dep.dependencyType === 'incompatible') {
      if (installedIds.has(depKey)) {
        conflicts.push(`Marked incompatible with installed project ID ${dep.projectId}.`);
      }
      continue;
    }

    if (dep.dependencyType === 'required') {
      const alreadyInstalled = installedIds.has(depKey);
      let depTitle = dep.title ?? `Project ${dep.projectId}`;
      let depVersion: ContentVersion | undefined;

      if (target.provider === 'modrinth') {
        try {
          const info = await getModrinthProject(dep.projectId);
          depTitle = info.title;
          if (!alreadyInstalled) {
            const depVersions = await getModrinthVersions(
              dep.projectId,
              profile.minecraftVersion,
              isMod ? profile.loader : undefined
            );
            depVersion = depVersions[0];
          }
        } catch {
          // keep fallback title
        }
      } else if (!alreadyInstalled) {
        try {
          const depVersions = await getCurseForgeVersions(
            dep.projectId,
            profile.minecraftVersion,
            isMod ? profile.loader : undefined
          );
          depVersion = depVersions[0];
        } catch {
          // ignore
        }
      }

      requiredDependencies.push({
        projectId: dep.projectId,
        title: depTitle,
        alreadyInstalled,
        version: depVersion,
      });
    }
  }

  return {
    profileId,
    target,
    version: chosen,
    compatible,
    compatibilityReasons,
    requiredDependencies,
    conflicts,
    duplicates,
    willCreateBackup: profile.installedContent.length > 0,
  };
}

/**
 * Installs a reviewed mod/resourcepack/shader/datapack (+ required dependencies) into a profile.
 */
export async function executeContentInstall(
  plan: InstallReviewPlan,
  onProgress: (evt: DownloadProgressEvent) => void
): Promise<{ taskId: string; profile: Profile; backupPath?: string }> {
  const profile = getProfileById(plan.profileId);
  if (!profile) throw new Error('Target profile not found.');

  if (plan.target.contentType === 'modpack') {
    const created = await installRemoteModpack(plan.target, plan.version, onProgress);
    return { taskId: created.taskId, profile: created.profile };
  }

  if (!plan.version.downloadUrl) {
    throw new Error(
      'This file cannot be downloaded via API (third-party distribution disabled). Download it manually from the provider page.'
    );
  }

  const taskId = crypto.randomUUID();
  const controller = new AbortController();
  activeDownloads.set(taskId, controller);

  try {
    let backupPath: string | undefined;
    if (plan.willCreateBackup) {
      onProgress({
        taskId,
        label: plan.target.title,
        stage: 'Creating safety backup before modifying profile...',
        completed: 0,
        total: 1,
        percent: 5,
        status: 'running',
      });
      backupPath = createProfileBackup(profile.id);
    }

    const subdir = getContentSubdir(plan.target.contentType);
    const destDir = path.join(profile.gameDirectory, subdir);
    fs.mkdirSync(destDir, { recursive: true });

    const itemsToDownload: Array<{
      title: string;
      projectId: string;
      author?: string;
      iconUrl?: string | null;
      version: ContentVersion;
    }> = [
      {
        title: plan.target.title,
        projectId: plan.target.projectId,
        author: plan.target.author,
        iconUrl: plan.target.iconUrl,
        version: plan.version,
      },
    ];

    for (const dep of plan.requiredDependencies) {
      if (!dep.alreadyInstalled && dep.version && dep.version.downloadUrl) {
        itemsToDownload.push({
          title: dep.title,
          projectId: dep.projectId,
          version: dep.version,
        });
      }
    }

    const total = itemsToDownload.length;
    let completed = 0;

    for (const item of itemsToDownload) {
      if (controller.signal.aborted) throw new Error('Download cancelled.');
      onProgress({
        taskId,
        label: item.title,
        stage: `Downloading ${item.version.fileName} (${completed + 1}/${total})...`,
        completed,
        total,
        percent: Math.round(15 + (completed / total) * 80),
        status: 'running',
      });

      const destPath = path.join(destDir, item.version.fileName);
      await downloadFileVerified(
        {
          url: item.version.downloadUrl!,
          destination: destPath,
          sha512: item.version.sha512,
          sha1: item.version.sha1,
          size: item.version.fileSize,
        },
        controller.signal
      );

      upsertInstalledContentRecord(profile.id, {
        id: crypto.randomUUID(),
        fileName: item.version.fileName,
        enabled: true,
        contentType: plan.target.contentType,
        provider: item.version.provider,
        projectId: item.projectId,
        versionId: item.version.versionId,
        versionNumber: item.version.versionNumber,
        name: item.title,
        author: item.author,
        iconUrl: item.iconUrl ?? undefined,
        sha512: item.version.sha512,
        installedAt: new Date().toISOString(),
        updateAvailable: false,
      });

      completed++;
    }

    onProgress({
      taskId,
      label: plan.target.title,
      stage: `Installed ${plan.target.title}`,
      completed: total,
      total,
      percent: 100,
      status: 'completed',
    });

    appendLauncherLog(`Installed ${plan.target.title} (${plan.version.fileName}) into "${profile.name}"`);
    return { taskId, profile: getProfileById(profile.id)!, backupPath };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    onProgress({
      taskId,
      label: plan.target.title,
      stage: msg,
      completed: 0,
      total: 1,
      percent: 0,
      status: controller.signal.aborted ? 'cancelled' : 'error',
      error: msg,
    });
    throw err;
  } finally {
    activeDownloads.delete(taskId);
  }
}

/**
 * Checks for newer compatible versions of all provider-tracked content in a profile.
 */
export async function checkProfileContentUpdates(profileId: string): Promise<Profile> {
  const profile = getProfileById(profileId);
  if (!profile) throw new Error('Profile not found.');

  for (const item of profile.installedContent) {
    if (!item.provider || !item.projectId) continue;
    try {
      const versions = await getProjectVersions(
        item.provider,
        item.projectId,
        profile.minecraftVersion,
        item.contentType === 'mod' ? profile.loader : undefined
      );
      const latest = versions[0];
      if (latest && latest.versionId !== item.versionId) {
        upsertInstalledContentRecord(profile.id, {
          ...item,
          latestVersionId: latest.versionId,
          latestVersionNumber: latest.versionNumber,
          updateAvailable: true,
        });
      }
    } catch {
      // Ignore single-item lookup failure so rest of profile still checks cleanly
    }
  }

  return getProfileById(profileId)!;
}

export async function updateInstalledContentItem(
  profileId: string,
  itemId: string,
  onProgress: (evt: DownloadProgressEvent) => void
): Promise<Profile> {
  const profile = getProfileById(profileId);
  if (!profile) throw new Error('Profile not found.');
  const item = profile.installedContent.find((i) => i.id === itemId);
  if (!item || !item.provider || !item.projectId) {
    throw new Error('This file was added manually and has no linked provider update source.');
  }

  const versions = await getProjectVersions(
    item.provider,
    item.projectId,
    profile.minecraftVersion,
    item.contentType === 'mod' ? profile.loader : undefined
  );
  const latest = versions[0];
  if (!latest || !latest.downloadUrl) {
    throw new Error('No downloadable compatible update was found.');
  }

  // Backup first, remove old file, download new file
  createProfileBackup(profile.id);
  const dir = path.join(profile.gameDirectory, getContentSubdir(item.contentType));
  const oldPath = path.join(dir, item.fileName);
  const newPath = path.join(dir, latest.fileName);

  const taskId = crypto.randomUUID();
  onProgress({
    taskId,
    label: item.name,
    stage: `Updating ${item.name} to ${latest.versionNumber}...`,
    completed: 0,
    total: 1,
    percent: 40,
    status: 'running',
  });

  await downloadFileVerified({
    url: latest.downloadUrl,
    destination: newPath,
    sha512: latest.sha512,
    sha1: latest.sha1,
    size: latest.fileSize,
  });

  if (oldPath !== newPath && fs.existsSync(oldPath)) {
    fs.unlinkSync(oldPath);
  }

  upsertInstalledContentRecord(profile.id, {
    ...item,
    fileName: latest.fileName,
    enabled: true,
    versionId: latest.versionId,
    versionNumber: latest.versionNumber,
    sha512: latest.sha512,
    latestVersionId: latest.versionId,
    latestVersionNumber: latest.versionNumber,
    updateAvailable: false,
    installedAt: new Date().toISOString(),
  });

  onProgress({
    taskId,
    label: item.name,
    stage: `Updated ${item.name} to ${latest.versionNumber}`,
    completed: 1,
    total: 1,
    percent: 100,
    status: 'completed',
  });

  return getProfileById(profileId)!;
}

// ---------- Modpack Installation & Archive Import (.mrpack, CurseForge .zip, Ember backup .zip) ----------

async function installRemoteModpack(
  target: ContentSearchResult,
  version: ContentVersion,
  onProgress: (evt: DownloadProgressEvent) => void
): Promise<{ taskId: string; profile: Profile }> {
  if (!version.downloadUrl) {
    throw new Error('This modpack cannot be downloaded via API (third-party distribution restricted).');
  }

  const taskId = crypto.randomUUID();
  const controller = new AbortController();
  activeDownloads.set(taskId, controller);

  const tempArchive = path.join(getAppPaths().backupsDir, `tmp-pack-${taskId}-${version.fileName}`);
  try {
    onProgress({
      taskId,
      label: target.title,
      stage: `Downloading modpack archive ${version.fileName}...`,
      completed: 0,
      total: 1,
      percent: 10,
      status: 'running',
    });

    await downloadFileVerified(
      {
        url: version.downloadUrl,
        destination: tempArchive,
        sha512: version.sha512,
        sha1: version.sha1,
        size: version.fileSize,
      },
      controller.signal
    );

    const profile = await importModpackArchive(tempArchive, target.title, onProgress, taskId, controller.signal);
    return { taskId, profile };
  } finally {
    activeDownloads.delete(taskId);
    try {
      if (fs.existsSync(tempArchive)) fs.unlinkSync(tempArchive);
    } catch {
      // ignore
    }
  }
}

export async function importModpackArchive(
  archivePath: string,
  overrideName?: string,
  onProgress?: (evt: DownloadProgressEvent) => void,
  existingTaskId?: string,
  signal?: AbortSignal
): Promise<Profile> {
  if (!fs.existsSync(archivePath)) {
    throw new Error(`Archive not found: ${archivePath}`);
  }

  const taskId = existingTaskId ?? crypto.randomUUID();
  const zip = new AdmZip(archivePath);
  const concurrency = loadLauncherSettings().downloadConcurrency;

  // Case 1: Modrinth .mrpack (modrinth.index.json)
  const mrIndexEntry = zip.getEntry('modrinth.index.json');
  if (mrIndexEntry) {
    const index = JSON.parse(mrIndexEntry.getData().toString('utf-8')) as {
      name: string;
      summary?: string;
      dependencies: Record<string, string>;
      files: Array<{
        path: string;
        hashes?: { sha512?: string; sha1?: string };
        env?: { client?: string; server?: string };
        downloads: string[];
        fileSize?: number;
      }>;
    };

    const deps = index.dependencies ?? {};
    const mcVersion = deps.minecraft;
    if (!mcVersion) throw new Error('Invalid .mrpack: missing Minecraft version in modrinth.index.json.');

    let loader: LoaderType = 'vanilla';
    let loaderVersion: string | null = null;
    if (deps['fabric-loader']) {
      loader = 'fabric';
      loaderVersion = deps['fabric-loader'];
    } else if (deps['quilt-loader']) {
      loader = 'quilt';
      loaderVersion = deps['quilt-loader'];
    } else if (deps.neoforge) {
      loader = 'neoforge';
      loaderVersion = deps.neoforge;
    } else if (deps.forge) {
      loader = 'forge';
      loaderVersion = deps.forge;
    }

    const profile = createProfile({
      name: overrideName || index.name || path.basename(archivePath, path.extname(archivePath)),
      description: index.summary || 'Imported Modrinth modpack (.mrpack)',
      minecraftVersion: mcVersion,
      loader,
      loaderVersion,
    });

    const clientFiles = (index.files ?? []).filter((f) => f.env?.client !== 'unsupported');
    const jobs: DownloadJob[] = [];
    for (const f of clientFiles) {
      const url = f.downloads?.[0];
      if (!url) continue;
      // Guard against zip-slip path traversal
      const resolved = path.resolve(profile.gameDirectory, f.path);
      if (!resolved.startsWith(path.resolve(profile.gameDirectory))) continue;
      jobs.push({
        url,
        destination: resolved,
        sha512: f.hashes?.sha512,
        sha1: f.hashes?.sha1,
        size: f.fileSize,
      });
    }

    await runDownloadQueue(
      jobs,
      concurrency,
      (completed, total) => {
        onProgress?.({
          taskId,
          label: profile.name,
          stage: `Downloading modpack files (${completed}/${total})...`,
          completed,
          total,
          percent: total > 0 ? Math.round(20 + (completed / total) * 65) : 85,
          status: 'running',
        });
      },
      signal
    );

    // Extract overrides/ and client-overrides/
    extractZipPrefix(zip, 'overrides/', profile.gameDirectory);
    extractZipPrefix(zip, 'client-overrides/', profile.gameDirectory);

    onProgress?.({
      taskId,
      label: profile.name,
      stage: `Imported modpack "${profile.name}"`,
      completed: jobs.length,
      total: jobs.length,
      percent: 100,
      status: 'completed',
    });

    return reconcileProfileContent(getProfileById(profile.id)!);
  }

  // Case 2: CurseForge modpack zip (manifest.json)
  const cfManifestEntry = zip.getEntry('manifest.json');
  if (cfManifestEntry) {
    const manifest = JSON.parse(cfManifestEntry.getData().toString('utf-8')) as {
      name: string;
      author?: string;
      overrides?: string;
      minecraft: {
        version: string;
        modLoaders: Array<{ id: string; primary: boolean }>;
      };
      files: Array<{ projectID: number; fileID: number; required?: boolean }>;
    };

    const mcVersion = manifest.minecraft?.version;
    if (!mcVersion) throw new Error('Invalid CurseForge manifest.json: missing Minecraft version.');

    const primaryLoader =
      manifest.minecraft.modLoaders?.find((l) => l.primary)?.id ??
      manifest.minecraft.modLoaders?.[0]?.id ??
      '';

    let loader: LoaderType = 'vanilla';
    let loaderVersion: string | null = null;
    if (primaryLoader.startsWith('fabric-')) {
      loader = 'fabric';
      loaderVersion = primaryLoader.slice('fabric-'.length);
    } else if (primaryLoader.startsWith('neoforge-')) {
      loader = 'neoforge';
      loaderVersion = primaryLoader.slice('neoforge-'.length);
    } else if (primaryLoader.startsWith('forge-')) {
      loader = 'forge';
      loaderVersion = primaryLoader.slice('forge-'.length);
    } else if (primaryLoader.startsWith('quilt-')) {
      loader = 'quilt';
      loaderVersion = primaryLoader.slice('quilt-'.length);
    }

    const profile = createProfile({
      name: overrideName || manifest.name || path.basename(archivePath, '.zip'),
      description: `Imported CurseForge modpack${manifest.author ? ` by ${manifest.author}` : ''}`,
      minecraftVersion: mcVersion,
      loader,
      loaderVersion,
    });

    const overridesPrefix = `${(manifest.overrides || 'overrides').replace(/\/+$/, '')}/`;
    extractZipPrefix(zip, overridesPrefix, profile.gameDirectory);

    const files = manifest.files ?? [];
    if (files.length > 0 && !isCurseForgeConfigured()) {
      throw new Error(
        `Profile "${profile.name}" was created with overrides, but downloading ${files.length} CurseForge modpack files requires a CurseForge API key in Settings.`
      );
    }

    const blockedFiles: string[] = [];
    const jobs: DownloadJob[] = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      onProgress?.({
        taskId,
        label: profile.name,
        stage: `Resolving CurseForge modpack file metadata (${i + 1}/${files.length})...`,
        completed: i,
        total: files.length,
        percent: Math.round(15 + (i / Math.max(1, files.length)) * 35),
        status: 'running',
      });
      const ver = await getCurseForgeFileById(f.projectID, f.fileID);
      if (ver.downloadUrl) {
        jobs.push({
          url: ver.downloadUrl,
          destination: path.join(profile.gameDirectory, 'mods', ver.fileName),
          sha1: ver.sha1,
          size: ver.fileSize,
        });
      } else {
        blockedFiles.push(`${ver.fileName} (${ver.manualDownloadUrl ?? `mod ${f.projectID}`})`);
      }
    }

    await runDownloadQueue(
      jobs,
      concurrency,
      (completed, total) => {
        onProgress?.({
          taskId,
          label: profile.name,
          stage: `Downloading CurseForge mods (${completed}/${total})...`,
          completed,
          total,
          percent: Math.round(50 + (completed / Math.max(1, total)) * 48),
          status: 'running',
        });
      },
      signal
    );

    if (blockedFiles.length > 0) {
      appendLauncherLog(
        `CurseForge modpack "${profile.name}" had ${blockedFiles.length} author-restricted files requiring manual download.`
      );
    }

    onProgress?.({
      taskId,
      label: profile.name,
      stage:
        blockedFiles.length > 0
          ? `Imported "${profile.name}" (${blockedFiles.length} file(s) restricted by CurseForge authors — see logs)`
          : `Imported CurseForge modpack "${profile.name}"`,
      completed: jobs.length,
      total: jobs.length,
      percent: 100,
      status: 'completed',
    });

    return reconcileProfileContent(getProfileById(profile.id)!);
  }

  // Case 3: Ember Client profile backup zip (ember-profile.json)
  const emberEntry = zip.getEntry('ember-profile.json');
  if (emberEntry) {
    const meta = JSON.parse(emberEntry.getData().toString('utf-8')) as {
      profile: {
        name: string;
        description?: string;
        minecraftVersion: string;
        minecraftVersionType?: 'release' | 'snapshot' | 'old_beta' | 'old_alpha';
        loader: LoaderType;
        loaderVersion: string | null;
        requiredJavaMajor?: number;
        isolated?: boolean;
        emberModEnabled?: boolean;
      };
    };

    const profile = createProfile({
      name: overrideName || `${meta.profile.name} (Restored)`,
      description: meta.profile.description ?? 'Restored from Ember Client backup',
      minecraftVersion: meta.profile.minecraftVersion,
      minecraftVersionType: meta.profile.minecraftVersionType,
      loader: meta.profile.loader,
      loaderVersion: meta.profile.loaderVersion,
      requiredJavaMajor: meta.profile.requiredJavaMajor,
      isolated: meta.profile.isolated,
      emberModEnabled: meta.profile.emberModEnabled,
    });

    extractZipPrefix(zip, 'overrides/', profile.gameDirectory);
    return reconcileProfileContent(getProfileById(profile.id)!);
  }

  throw new Error(
    'Unrecognized archive format. Supported formats are Modrinth (.mrpack), CurseForge modpack (.zip with manifest.json), and Ember Client backups (.zip with ember-profile.json).'
  );
}

function extractZipPrefix(zip: AdmZip, prefix: string, targetRoot: string): void {
  const normalizedTarget = path.resolve(targetRoot);
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    const entryName = entry.entryName.replace(/\\/g, '/');
    if (!entryName.startsWith(prefix)) continue;
    const relPath = entryName.slice(prefix.length);
    if (!relPath) continue;
    const dest = path.resolve(normalizedTarget, relPath);
    if (!dest.startsWith(normalizedTarget)) continue; // Zip-slip protection
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, entry.getData());
  }
}
