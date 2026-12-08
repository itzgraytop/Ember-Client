import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import type {
  CrashAnalysis,
  GameLogEvent,
  LaunchProgressEvent,
  Profile,
} from '../../shared/types';
import { getValidLaunchCredentials } from '../auth/microsoftAuth';
import { installManagedJavaRuntime, resolveJavaForRequirement } from '../java/javaManager';
import {
  fetchVanillaVersionDetails,
  getLoaderProvider,
  type ResolvedVersionJson,
} from '../loaders/loaderRegistry';
import {
  ensureProfileDirectories,
  getProfileById,
  markProfilePlayed,
  syncSharedSettingsAfterExit,
  syncSharedSettingsBeforeLaunch,
} from '../profiles/profileManager';
import {
  appendLauncherLog,
  getAppPaths,
  getEffectiveBackendUrl,
  loadLauncherSettings,
  redactSensitiveText,
  writeJsonAtomic,
} from '../storage';
import { downloadFileVerified, runDownloadQueue, type DownloadJob } from './downloader';
import { analyzeGameCrash } from './crashAnalyzer';
import { exportCapeMirrorForGame } from '../capes/capeService';
import { ensureEmberModForProfile } from '../mod/emberModManager';

interface ActiveLaunch {
  profileId: string;
  controller: AbortController;
  child?: ChildProcess;
  startedAtMs: number;
  recentLogs: string[];
}

const activeLaunches = new Map<string, ActiveLaunch>();
const launchStateListeners = new Set<(runningCount: number) => void>();

function notifyLaunchStateChanged(): void {
  const count = activeLaunches.size;
  for (const listener of launchStateListeners) {
    try {
      listener(count);
    } catch {
      // ignore listener errors
    }
  }
}

export function onActiveLaunchesChanged(listener: (runningCount: number) => void): () => void {
  launchStateListeners.add(listener);
  return () => launchStateListeners.delete(listener);
}

export function isProfileRunning(profileId: string): boolean {
  return activeLaunches.has(profileId);
}

export function getRunningProfileIds(): string[] {
  return Array.from(activeLaunches.keys());
}

export function stopOrCancelLaunch(profileId: string): boolean {
  const entry = activeLaunches.get(profileId);
  if (!entry) return false;
  entry.controller.abort();
  if (entry.child && !entry.child.killed) {
    entry.child.kill();
  }
  activeLaunches.delete(profileId);
  notifyLaunchStateChanged();
  return true;
}

function getMojangOsName(): 'windows' | 'osx' | 'linux' {
  if (process.platform === 'win32') return 'windows';
  if (process.platform === 'darwin') return 'osx';
  return 'linux';
}

function rulesAllow(
  rules?: Array<{
    action: 'allow' | 'disallow';
    os?: { name?: string; arch?: string };
    features?: Record<string, boolean>;
  }>,
  features: Record<string, boolean> = {}
): boolean {
  if (!rules || rules.length === 0) return true;
  const currentOs = getMojangOsName();
  const currentArch = os.arch() === 'x64' ? 'x86_64' : os.arch();
  let allowed = false;

  for (const rule of rules) {
    let matches = true;
    if (rule.os?.name && rule.os.name !== currentOs) matches = false;
    if (rule.os?.arch && !currentArch.includes(rule.os.arch) && rule.os.arch !== os.arch()) {
      matches = false;
    }
    if (rule.features) {
      for (const [k, v] of Object.entries(rule.features)) {
        if (Boolean(features[k]) !== v) matches = false;
      }
    }
    if (matches) {
      allowed = rule.action === 'allow';
    }
  }
  return allowed;
}

function mavenCoordinateToPath(coord: string): string {
  // group:artifact:version[:classifier][@ext]
  const [mainPart, extPart] = coord.split('@');
  const ext = extPart || 'jar';
  const parts = mainPart.split(':');
  const group = parts[0].replace(/\./g, '/');
  const artifact = parts[1];
  const version = parts[2];
  const classifier = parts[3];
  const fileName = classifier ? `${artifact}-${version}-${classifier}.${ext}` : `${artifact}-${version}.${ext}`;
  return `${group}/${artifact}/${version}/${fileName}`;
}

function mergeVersionJsons(
  parent: ResolvedVersionJson,
  child: ResolvedVersionJson
): ResolvedVersionJson {
  // Child libraries take precedence over parent libraries with same group:artifact
  const libMap = new Map<string, ResolvedVersionJson['libraries'][number]>();
  const keyOf = (name: string) => {
    const parts = name.split(':');
    return parts.length >= 4 ? `${parts[0]}:${parts[1]}:${parts[3]}` : `${parts[0]}:${parts[1]}`;
  };

  for (const lib of parent.libraries ?? []) {
    libMap.set(keyOf(lib.name), lib);
  }
  for (const lib of child.libraries ?? []) {
    libMap.set(keyOf(lib.name), lib);
  }

  return {
    ...parent,
    ...child,
    mainClass: child.mainClass || parent.mainClass,
    assets: child.assets || parent.assets,
    assetIndex: child.assetIndex || parent.assetIndex,
    downloads: child.downloads?.client ? child.downloads : parent.downloads,
    javaVersion: child.javaVersion || parent.javaVersion,
    libraries: Array.from(libMap.values()),
    arguments: {
      game: [...(parent.arguments?.game ?? []), ...(child.arguments?.game ?? [])],
      jvm: [...(parent.arguments?.jvm ?? []), ...(child.arguments?.jvm ?? [])],
    },
    minecraftArguments: child.minecraftArguments || parent.minecraftArguments,
  };
}

function expandArgs(
  rawArgs: ResolvedVersionJson['arguments'] extends infer A
    ? A extends { game?: infer G }
      ? G
      : never
    : never,
  vars: Record<string, string>,
  features: Record<string, boolean>
): string[] {
  const out: string[] = [];
  if (!rawArgs) return out;
  for (const entry of rawArgs) {
    if (typeof entry === 'string') {
      out.push(substituteVars(entry, vars));
    } else if (rulesAllow(entry.rules, features)) {
      const vals = Array.isArray(entry.value) ? entry.value : [entry.value];
      for (const v of vals) {
        out.push(substituteVars(v, vars));
      }
    }
  }
  return out;
}

function substituteVars(str: string, vars: Record<string, string>): string {
  return str.replace(/\$\{([^}]+)\}/g, (_, key: string) => vars[key] ?? `\${${key}}`);
}

// Legacy helper removed in favor of manifest-driven SHA-256 verified emberModManager.ts

export interface LaunchCallbacks {
  onProgress: (event: LaunchProgressEvent) => void;
  onLog: (event: GameLogEvent) => void;
  onCrash: (analysis: CrashAnalysis) => void;
  onGameWindowLaunched?: () => void;
}

export async function launchProfile(
  profileId: string,
  callbacks: LaunchCallbacks
): Promise<void> {
  if (activeLaunches.has(profileId)) {
    throw new Error('This profile is already launching or running.');
  }

  const profile = getProfileById(profileId);
  if (!profile) throw new Error('Selected profile no longer exists.');

  const settings = loadLauncherSettings();
  const paths = getAppPaths();
  const controller = new AbortController();
  const launchState: ActiveLaunch = {
    profileId,
    controller,
    startedAtMs: Date.now(),
    recentLogs: [],
  };
  activeLaunches.set(profileId, launchState);
  notifyLaunchStateChanged();

  const emitProgress = (stage: LaunchProgressEvent['stage'], message: string, percent: number) => {
    callbacks.onProgress({ profileId, stage, message, percent });
  };
  const emitLog = (stream: GameLogEvent['stream'], rawLine: string) => {
    let line = redactSensitiveText(rawLine);
    if (settings.privacyMaskUsernamesInLogs) {
      line = line.replace(/Setting user:\s*\S+/gi, 'Setting user: [HIDDEN]');
    }
    launchState.recentLogs.push(line);
    if (launchState.recentLogs.length > 400) {
      launchState.recentLogs.shift();
    }
    callbacks.onLog({
      profileId,
      stream,
      line,
      timestamp: new Date().toISOString(),
    });
  };

  try {
    ensureProfileDirectories(profile.gameDirectory);

    // 0. Ensure Ember Client mod & dependencies are verified before launching (never launch silently if required mod is missing or incompatible)
    if (profile.emberModEnabled) {
      emitProgress('metadata', 'Preparing Ember Client...', 3);
      await ensureEmberModForProfile(profile, {
        onStatus: (msg) => emitProgress('metadata', msg, 4),
        onLog: (msg) => emitLog('launcher', msg),
        signal: controller.signal,
      });
    }

    emitProgress('auth', 'Verifying Microsoft account and Minecraft: Java Edition ownership...', 6);

    const { account, mcAccessToken } = await getValidLaunchCredentials();
    emitLog('launcher', `Authenticated as ${account.username} (${account.uuid})`);

    // 1. Resolve Vanilla metadata first to get exact Java requirement
    emitProgress('metadata', `Loading official Mojang metadata for Minecraft ${profile.minecraftVersion}...`, 12);
    const vanillaJson = await fetchVanillaVersionDetails(profile.minecraftVersion);
    const requiredJava = vanillaJson.javaVersion?.majorVersion ?? profile.requiredJavaMajor;

    // 2. Resolve or auto-install Java runtime
    emitProgress('java', `Checking Java ${requiredJava} runtime...`, 18);
    let javaInfo = await resolveJavaForRequirement(
      requiredJava,
      profile.customJavaPath || settings.javaPath || null
    );

    if (!javaInfo) {
      emitLog('launcher', `No local Java ${requiredJava} found. Downloading managed Eclipse Temurin Java ${requiredJava}...`);
      javaInfo = await installManagedJavaRuntime(
        requiredJava,
        (msg, pct) => emitProgress('java', msg, 18 + Math.round(pct * 0.14)),
        controller.signal
      );
    }
    emitLog('launcher', `Using Java ${javaInfo.version} (${javaInfo.vendor}) at ${javaInfo.path}`);

    // 3. Prepare Loader Version JSON
    emitProgress('metadata', `Preparing ${profile.loader} loader metadata...`, 34);
    const loaderProvider = getLoaderProvider(profile.loader);
    const minecraftRootDir = path.dirname(paths.versionsDir);
    const loaderJson = await loaderProvider.prepareVersionJson({
      minecraftVersion: profile.minecraftVersion,
      loaderVersion: profile.loaderVersion,
      javaExecutable: javaInfo.path,
      minecraftRootDir,
      versionsDir: paths.versionsDir,
      librariesDir: paths.librariesDir,
      onStatus: (msg) => {
        emitProgress('metadata', msg, 38);
        emitLog('launcher', msg);
      },
      signal: controller.signal,
    });

    const versionJson =
      loaderJson.inheritsFrom && loaderJson.id !== vanillaJson.id
        ? mergeVersionJsons(vanillaJson, loaderJson)
        : loaderJson;

    // 4. Download client JAR + libraries + asset index + assets
    const downloadJobs: DownloadJob[] = [];
    const classpathEntries: string[] = [];
    const nativeJars: string[] = [];

    const clientJarPath = path.join(paths.versionsDir, profile.minecraftVersion, `${profile.minecraftVersion}.jar`);
    if (versionJson.downloads?.client?.url) {
      downloadJobs.push({
        url: versionJson.downloads.client.url,
        destination: clientJarPath,
        sha1: versionJson.downloads.client.sha1,
        size: versionJson.downloads.client.size,
      });
    }

    const mojangOs = getMojangOsName();
    for (const lib of versionJson.libraries ?? []) {
      if (!rulesAllow(lib.rules)) continue;

      if (lib.downloads?.artifact) {
        const artifact = lib.downloads.artifact;
        const dest = path.join(paths.librariesDir, artifact.path);
        if (artifact.url) {
          downloadJobs.push({
            url: artifact.url,
            destination: dest,
            sha1: artifact.sha1,
            size: artifact.size,
          });
        }
        classpathEntries.push(dest);
      } else if (lib.name) {
        const relPath = mavenCoordinateToPath(lib.name);
        const dest = path.join(paths.librariesDir, relPath);
        if (!fs.existsSync(dest)) {
          const baseUrl = (lib.url || 'https://libraries.minecraft.net/').replace(/\/?$/, '/');
          downloadJobs.push({
            url: `${baseUrl}${relPath}`,
            destination: dest,
          });
        }
        classpathEntries.push(dest);
      }

      // Natives
      const nativeKey = lib.natives?.[mojangOs]?.replace('${arch}', os.arch() === 'x64' ? '64' : '32');
      if (nativeKey && lib.downloads?.classifiers?.[nativeKey]) {
        const nativeArtifact = lib.downloads.classifiers[nativeKey];
        const dest = path.join(paths.librariesDir, nativeArtifact.path);
        if (nativeArtifact.url) {
          downloadJobs.push({
            url: nativeArtifact.url,
            destination: dest,
            sha1: nativeArtifact.sha1,
            size: nativeArtifact.size,
          });
        }
        nativeJars.push(dest);
      }
    }

    // Add client jar to classpath
    classpathEntries.push(clientJarPath);

    // Fetch asset index & queue missing assets
    let assetsIndexId = versionJson.assets || versionJson.assetIndex?.id || 'legacy';
    if (versionJson.assetIndex?.url) {
      const indexDest = path.join(paths.assetsDir, 'indexes', `${versionJson.assetIndex.id}.json`);
      await downloadFileVerified(
        {
          url: versionJson.assetIndex.url,
          destination: indexDest,
          sha1: versionJson.assetIndex.sha1,
          size: versionJson.assetIndex.size,
        },
        controller.signal
      );

      assetsIndexId = versionJson.assetIndex.id;
      const indexData = JSON.parse(fs.readFileSync(indexDest, 'utf-8')) as {
        objects: Record<string, { hash: string; size: number }>;
      };
      for (const obj of Object.values(indexData.objects ?? {})) {
        const prefix = obj.hash.slice(0, 2);
        const dest = path.join(paths.assetsDir, 'objects', prefix, obj.hash);
        if (!fs.existsSync(dest)) {
          downloadJobs.push({
            url: `https://resources.download.minecraft.net/${prefix}/${obj.hash}`,
            destination: dest,
            sha1: obj.hash,
            size: obj.size,
          });
        }
      }
    }

    emitProgress('downloading', `Verifying & downloading ${downloadJobs.length} game files...`, 42);
    await runDownloadQueue(
      downloadJobs,
      settings.downloadConcurrency,
      (completed, total) => {
        const pct = total > 0 ? 42 + Math.round((completed / total) * 43) : 85;
        emitProgress('downloading', `Downloading game files (${completed}/${total})...`, pct);
      },
      controller.signal
    );

    // 5. Extract native libraries
    emitProgress('extracting', 'Extracting OS native libraries...', 88);
    const nativesDir = path.join(paths.versionsDir, versionJson.id, 'natives');
    fs.mkdirSync(nativesDir, { recursive: true });
    for (const jar of nativeJars) {
      if (!fs.existsSync(jar)) continue;
      try {
        const zip = new AdmZip(jar);
        for (const entry of zip.getEntries()) {
          if (entry.isDirectory || entry.entryName.startsWith('META-INF/')) continue;
          const outPath = path.resolve(nativesDir, entry.entryName);
          if (!outPath.startsWith(path.resolve(nativesDir))) continue;
          fs.mkdirSync(path.dirname(outPath), { recursive: true });
          fs.writeFileSync(outPath, entry.getData());
        }
      } catch (err) {
        emitLog('launcher', `Warning extracting native ${path.basename(jar)}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // 6. Sync shared settings and cape mirror (remote or local)
    syncSharedSettingsBeforeLaunch(profile);
    await exportCapeMirrorForGame(profile.gameDirectory);

    // Request a short-lived signed player-session token from the Ember backend (never includes Microsoft passwords/tokens)
    const effectiveBackend = getEffectiveBackendUrl();
    let sessionToken = '';
    let sessionExpiresAt = '';
    if (effectiveBackend) {
      try {
        const res = await fetch(`${effectiveBackend}/api/v1/auth/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ uuid: account.id, username: account.username }),
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          const data = (await res.json()) as { token?: string; expiresAt?: string };
          if (typeof data.token === 'string') sessionToken = data.token;
          if (typeof data.expiresAt === 'string') sessionExpiresAt = data.expiresAt;
          emitLog('launcher', 'Issued signed Ember player session token for in-game cosmetics sync.');
        }
      } catch {
        emitLog('launcher', 'Ember cosmetics backend unreachable for session token; continuing in offline-safe mode.');
      }
    }

    // Write launch metadata for the in-game mod
    writeJsonAtomic(path.join(profile.gameDirectory, 'config', 'ember-session.json'), {
      profileId: profile.id,
      profileName: profile.name,
      capeBackendUrl: effectiveBackend,
      playerUuid: account.id,
      playerName: account.username,
      sessionToken,
      sessionExpiresAt,
    });

    // 7. Assemble JVM & Game arguments
    emitProgress('launching', `Starting Minecraft ${profile.minecraftVersion} (${profile.loader})...`, 94);
    const maxRam = profile.customMemoryMb ?? settings.memoryMb;
    const minRam = Math.min(settings.minMemoryMb, maxRam);
    const uniqueClasspath = Array.from(new Set(classpathEntries)).filter((p) => fs.existsSync(p));
    const cpSeparator = path.delimiter;

    const vars: Record<string, string> = {
      auth_player_name: account.username,
      version_name: versionJson.id,
      game_directory: profile.gameDirectory,
      assets_root: paths.assetsDir,
      assets_index_name: assetsIndexId,
      auth_uuid: account.id,
      auth_access_token: mcAccessToken,
      clientid: 'EmberClient',
      auth_xuid: '',
      user_type: 'msa',
      version_type: `Ember Client (${profile.loader})`,
      natives_directory: nativesDir,
      launcher_name: 'Ember Client',
      launcher_version: '0.1.0',
      classpath: uniqueClasspath.join(cpSeparator),
      library_directory: paths.librariesDir,
      classpath_separator: cpSeparator,
      resolution_width: String(settings.resolutionWidth),
      resolution_height: String(settings.resolutionHeight),
    };

    const features: Record<string, boolean> = {
      is_demo_user: false,
      has_custom_resolution: !settings.fullscreen,
      has_quick_plays_support: false,
    };

    const jvmArgs: string[] = [
      `-Xms${minRam}M`,
      `-Xmx${maxRam}M`,
    ];

    if (settings.customJvmArgs.trim()) {
      jvmArgs.push(...settings.customJvmArgs.trim().split(/\s+/));
    }

    if (versionJson.arguments?.jvm && versionJson.arguments.jvm.length > 0) {
      jvmArgs.push(...expandArgs(versionJson.arguments.jvm, vars, features));
    } else {
      jvmArgs.push(`-Djava.library.path=${nativesDir}`, '-cp', vars.classpath);
    }

    // Ensure classpath is present if loader jvm args omitted it
    if (!jvmArgs.includes('-cp') && !jvmArgs.includes('-classpath')) {
      jvmArgs.push('-cp', vars.classpath);
    }

    const gameArgs: string[] = versionJson.arguments?.game
      ? expandArgs(versionJson.arguments.game, vars, features)
      : versionJson.minecraftArguments
        ? versionJson.minecraftArguments.split(/\s+/).map((s) => substituteVars(s, vars))
        : [];

    if (settings.fullscreen && !gameArgs.includes('--fullscreen')) {
      gameArgs.push('--fullscreen');
    }

    const fullArgs = [...jvmArgs, versionJson.mainClass, ...gameArgs];
    appendLauncherLog(`Launching profile "${profile.name}" with mainClass=${versionJson.mainClass}`);

    const child = spawn(javaInfo.path, fullArgs, {
      cwd: profile.gameDirectory,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: false,
    });

    launchState.child = child;
    markProfilePlayed(profile.id, 0);
    emitProgress('running', `Minecraft ${profile.minecraftVersion} is running.`, 100);
    callbacks.onGameWindowLaunched?.();

    const attachLineStream = (stream: NodeJS.ReadableStream | null, kind: 'stdout' | 'stderr') => {
      if (!stream) return;
      let buffer = '';
      stream.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf-8');
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const l of lines) {
          if (l.trim()) emitLog(kind, l);
        }
      });
      stream.on('end', () => {
        if (buffer.trim()) emitLog(kind, buffer);
      });
    };

    attachLineStream(child.stdout, 'stdout');
    attachLineStream(child.stderr, 'stderr');

    child.on('error', (err) => {
      activeLaunches.delete(profileId);
      notifyLaunchStateChanged();
      emitLog('launcher', `Process spawn error: ${err.message}`);
      emitProgress('error', `Failed to start Java process: ${err.message}`, 0);
    });

    child.on('close', (code) => {
      const elapsedMinutes = Math.max(0, Math.round((Date.now() - launchState.startedAtMs) / 60000));
      markProfilePlayed(profile.id, elapsedMinutes);
      syncSharedSettingsAfterExit(profile);
      activeLaunches.delete(profileId);
      notifyLaunchStateChanged();

      if (code === 0 || controller.signal.aborted) {
        emitLog('launcher', `Minecraft exited cleanly (code ${code ?? 0}).`);
        emitProgress('exited', 'Minecraft closed cleanly.', 100);
      } else {
        emitLog('launcher', `Minecraft crashed or exited abnormally (exit code ${code}).`);
        const analysis = analyzeGameCrash(
          profile,
          code,
          launchState.recentLogs,
          launchState.startedAtMs
        );
        emitProgress('crashed', analysis.summary, 0);
        callbacks.onCrash(analysis);
      }
    });
  } catch (err) {
    activeLaunches.delete(profileId);
    notifyLaunchStateChanged();
    const msg = err instanceof Error ? err.message : String(err);
    emitLog('launcher', `Launch failed: ${msg}`);
    emitProgress('error', msg, 0);
    throw err;
  }
}
