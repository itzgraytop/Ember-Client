import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { LoaderVersionInfo } from '../../shared/types';
import type { ILoaderProvider, LoaderInstallContext, ResolvedVersionJson } from './loaderRegistry';
import { downloadFileVerified } from '../launch/downloader';
import { readJsonFile, writeJsonAtomic } from '../storage';

const execFileAsync = promisify(execFile);

const NEOFORGE_VERSIONS_URL =
  'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge';
const NEOFORGE_MAVEN_BASE = 'https://maven.neoforged.net/releases/net/neoforged/neoforge';

let cachedVersions: { fetchedAt: number; versions: string[] } | null = null;

async function fetchAllNeoForgeVersions(): Promise<string[]> {
  if (cachedVersions && Date.now() - cachedVersions.fetchedAt < 10 * 60 * 1000) {
    return cachedVersions.versions;
  }
  const res = await fetch(NEOFORGE_VERSIONS_URL, {
    headers: { 'User-Agent': 'EmberClient/0.1.0' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { versions?: string[] };
  const list = Array.isArray(data.versions) ? [...data.versions].reverse() : [];
  cachedVersions = { fetchedAt: Date.now(), versions: list };
  return list;
}

/**
 * NeoForge versioning matches MC 1.<minor>.<patch> -> <minor>.<patch>.<build>
 * (e.g. MC 1.21.1 -> NeoForge 21.1.x, MC 1.21 -> 21.0.x, MC 1.20.4 -> 20.4.x).
 */
function neoforgePrefixForMc(mcVersion: string): string | null {
  const match = mcVersion.match(/^1\.(\d+)(?:\.(\d+))?$/);
  if (!match) return null;
  const minor = parseInt(match[1], 10);
  const patch = parseInt(match[2] ?? '0', 10);
  if (minor < 20 || (minor === 20 && patch < 2)) return null;
  return `${minor}.${patch}.`;
}

export const neoforgeProvider: ILoaderProvider = {
  id: 'neoforge',
  displayName: 'NeoForge',

  async getVersionsForMinecraft(mcVersion: string): Promise<LoaderVersionInfo[]> {
    const prefix = neoforgePrefixForMc(mcVersion);
    if (!prefix) return [];

    const all = await fetchAllNeoForgeVersions();
    const matching = all.filter((v) => v.startsWith(prefix)).slice(0, 35);
    return matching.map((version) => ({
      version,
      stable: !version.includes('beta') && !version.includes('alpha'),
      minecraftVersion: mcVersion,
      loader: 'neoforge',
      installerUrl: `${NEOFORGE_MAVEN_BASE}/${version}/neoforge-${version}-installer.jar`,
    }));
  },

  async prepareVersionJson(ctx: LoaderInstallContext): Promise<ResolvedVersionJson> {
    const loaderVer = ctx.loaderVersion;
    if (!loaderVer) {
      throw new Error(`No NeoForge version selected for Minecraft ${ctx.minecraftVersion}.`);
    }

    const versionId = `neoforge-${loaderVer}`;
    const localJson = path.join(ctx.versionsDir, versionId, `${versionId}.json`);
    if (fs.existsSync(localJson)) {
      return readJsonFile<ResolvedVersionJson>(localJson, {} as ResolvedVersionJson);
    }

    // NeoForge installer expects launcher_profiles.json to exist in target .minecraft dir
    const launcherProfilesPath = path.join(ctx.minecraftRootDir, 'launcher_profiles.json');
    if (!fs.existsSync(launcherProfilesPath)) {
      writeJsonAtomic(launcherProfilesPath, { profiles: {}, version: 3 });
    }

    const installerUrl = `${NEOFORGE_MAVEN_BASE}/${loaderVer}/neoforge-${loaderVer}-installer.jar`;
    const installerPath = path.join(ctx.minecraftRootDir, 'installers', `neoforge-${loaderVer}-installer.jar`);

    ctx.onStatus?.(`Downloading official NeoForge ${loaderVer} installer...`);
    await downloadFileVerified({ url: installerUrl, destination: installerPath }, ctx.signal);

    ctx.onStatus?.(`Running NeoForge ${loaderVer} client installer (this may take 30-90 seconds)...`);
    await execFileAsync(
      ctx.javaExecutable,
      ['-jar', installerPath, '--installClient', ctx.minecraftRootDir],
      { timeout: 300000 }
    );

    if (!fs.existsSync(localJson)) {
      throw new Error(
        `NeoForge ${loaderVer} installer finished but did not produce ${versionId}.json. Check Java compatibility and try again.`
      );
    }

    return readJsonFile<ResolvedVersionJson>(localJson, {} as ResolvedVersionJson);
  },
};
