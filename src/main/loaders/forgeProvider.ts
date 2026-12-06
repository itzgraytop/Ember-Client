import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { LoaderVersionInfo } from '../../shared/types';
import type { ILoaderProvider, LoaderInstallContext, ResolvedVersionJson } from './loaderRegistry';
import { downloadFileVerified } from '../launch/downloader';
import { readJsonFile, writeJsonAtomic } from '../storage';

const execFileAsync = promisify(execFile);

const FORGE_PROMOTIONS_URL =
  'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const FORGE_MAVEN_META_URL =
  'https://maven.minecraftforge.net/net/minecraftforge/forge/maven-metadata.xml';
const FORGE_MAVEN_BASE = 'https://maven.minecraftforge.net/net/minecraftforge/forge';

let cachedForgeData: {
  fetchedAt: number;
  promos: Record<string, string>;
  allVersions: string[];
} | null = null;

async function fetchForgeCatalog(): Promise<{
  promos: Record<string, string>;
  allVersions: string[];
}> {
  if (cachedForgeData && Date.now() - cachedForgeData.fetchedAt < 10 * 60 * 1000) {
    return { promos: cachedForgeData.promos, allVersions: cachedForgeData.allVersions };
  }

  const [promoRes, metaRes] = await Promise.all([
    fetch(FORGE_PROMOTIONS_URL, { headers: { 'User-Agent': 'EmberClient/0.1.0' } }),
    fetch(FORGE_MAVEN_META_URL, { headers: { 'User-Agent': 'EmberClient/0.1.0' } }),
  ]);

  const promos: Record<string, string> = {};
  if (promoRes.ok) {
    const json = (await promoRes.json()) as { promos?: Record<string, string> };
    Object.assign(promos, json.promos ?? {});
  }

  const allVersions: string[] = [];
  if (metaRes.ok) {
    const xml = await metaRes.text();
    const matches = xml.matchAll(/<version>([^<]+)<\/version>/g);
    for (const m of matches) {
      allVersions.push(m[1]);
    }
    allVersions.reverse();
  }

  cachedForgeData = { fetchedAt: Date.now(), promos, allVersions };
  return { promos, allVersions };
}

export const forgeProvider: ILoaderProvider = {
  id: 'forge',
  displayName: 'Forge',

  async getVersionsForMinecraft(mcVersion: string): Promise<LoaderVersionInfo[]> {
    const { promos, allVersions } = await fetchForgeCatalog();
    const recommended = promos[`${mcVersion}-recommended`];
    const latest = promos[`${mcVersion}-latest`];

    const prefix = `${mcVersion}-`;
    const matching = allVersions
      .filter((v) => v.startsWith(prefix))
      .map((full) => full.slice(prefix.length));

    const unique = new Set<string>();
    if (recommended) unique.add(recommended);
    if (latest) unique.add(latest);
    for (const ver of matching.slice(0, 30)) {
      unique.add(ver);
    }

    return Array.from(unique).map((ver) => {
      const fullVer = `${mcVersion}-${ver}`;
      return {
        version: ver,
        stable: ver === recommended,
        minecraftVersion: mcVersion,
        loader: 'forge',
        installerUrl: `${FORGE_MAVEN_BASE}/${fullVer}/forge-${fullVer}-installer.jar`,
      };
    });
  },

  async prepareVersionJson(ctx: LoaderInstallContext): Promise<ResolvedVersionJson> {
    const loaderVer = ctx.loaderVersion;
    if (!loaderVer) {
      throw new Error(`No Forge version selected for Minecraft ${ctx.minecraftVersion}.`);
    }

    const versionId = `${ctx.minecraftVersion}-forge-${loaderVer}`;
    const localJson = path.join(ctx.versionsDir, versionId, `${versionId}.json`);
    if (fs.existsSync(localJson)) {
      return readJsonFile<ResolvedVersionJson>(localJson, {} as ResolvedVersionJson);
    }

    const launcherProfilesPath = path.join(ctx.minecraftRootDir, 'launcher_profiles.json');
    if (!fs.existsSync(launcherProfilesPath)) {
      writeJsonAtomic(launcherProfilesPath, { profiles: {}, version: 3 });
    }

    const fullVer = `${ctx.minecraftVersion}-${loaderVer}`;
    const installerUrl = `${FORGE_MAVEN_BASE}/${fullVer}/forge-${fullVer}-installer.jar`;
    const installerPath = path.join(ctx.minecraftRootDir, 'installers', `forge-${fullVer}-installer.jar`);

    ctx.onStatus?.(`Downloading official Forge ${fullVer} installer...`);
    await downloadFileVerified({ url: installerUrl, destination: installerPath }, ctx.signal);

    ctx.onStatus?.(`Running Forge ${fullVer} client installer (this may take 30-90 seconds)...`);
    await execFileAsync(
      ctx.javaExecutable,
      ['-jar', installerPath, '--installClient', ctx.minecraftRootDir],
      { timeout: 300000 }
    );

    if (!fs.existsSync(localJson)) {
      throw new Error(
        `Forge ${fullVer} installer completed but ${versionId}.json was not found. For very old Forge versions (e.g., 1.12.2 or older), ensure Java 8 is selected in Settings.`
      );
    }

    return readJsonFile<ResolvedVersionJson>(localJson, {} as ResolvedVersionJson);
  },
};
