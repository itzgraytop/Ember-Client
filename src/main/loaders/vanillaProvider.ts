import fs from 'node:fs';
import path from 'node:path';
import type { LoaderVersionInfo, MinecraftVersionInfo } from '../../shared/types';
import type { ILoaderProvider, LoaderInstallContext, ResolvedVersionJson } from './loaderRegistry';
import { getAppPaths, readJsonFile, writeJsonAtomic } from '../storage';

const PISTON_MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';

let cachedManifest: { fetchedAt: number; versions: MinecraftVersionInfo[] } | null = null;

export async function getVanillaManifest(): Promise<MinecraftVersionInfo[]> {
  if (cachedManifest && Date.now() - cachedManifest.fetchedAt < 10 * 60 * 1000) {
    return cachedManifest.versions;
  }

  const cacheFile = path.join(getAppPaths().versionsDir, 'version_manifest_v2.json');
  try {
    const res = await fetch(PISTON_MANIFEST_URL, {
      headers: { 'User-Agent': 'EmberClient/0.1.0' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { versions: MinecraftVersionInfo[] };
    writeJsonAtomic(cacheFile, data);
    cachedManifest = { fetchedAt: Date.now(), versions: data.versions };
    return data.versions;
  } catch (err) {
    // Fallback to cached manifest if offline
    if (fs.existsSync(cacheFile)) {
      const cached = readJsonFile<{ versions?: MinecraftVersionInfo[] }>(cacheFile, {});
      if (cached.versions && cached.versions.length > 0) {
        return cached.versions;
      }
    }
    throw new Error(
      `Failed to load official Mojang version manifest: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

export async function getVanillaVersionJson(mcVersion: string): Promise<ResolvedVersionJson> {
  const versionDir = path.join(getAppPaths().versionsDir, mcVersion);
  const localJsonPath = path.join(versionDir, `${mcVersion}.json`);
  if (fs.existsSync(localJsonPath)) {
    return readJsonFile<ResolvedVersionJson>(localJsonPath, {} as ResolvedVersionJson);
  }

  const manifest = await getVanillaManifest();
  const entry = manifest.find((v) => v.id === mcVersion);
  if (!entry) {
    throw new Error(`Minecraft version ${mcVersion} was not found in Mojang's official version manifest.`);
  }

  const res = await fetch(entry.url, {
    headers: { 'User-Agent': 'EmberClient/0.1.0' },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Minecraft ${mcVersion} metadata (HTTP ${res.status}).`);
  }

  const versionJson = (await res.json()) as ResolvedVersionJson;
  writeJsonAtomic(localJsonPath, versionJson);
  return versionJson;
}

export const vanillaProvider: ILoaderProvider = {
  id: 'vanilla',
  displayName: 'Vanilla',

  async getVersionsForMinecraft(mcVersion: string): Promise<LoaderVersionInfo[]> {
    return [
      {
        version: mcVersion,
        stable: true,
        minecraftVersion: mcVersion,
        loader: 'vanilla',
      },
    ];
  },

  async prepareVersionJson(ctx: LoaderInstallContext): Promise<ResolvedVersionJson> {
    ctx.onStatus?.(`Fetching official Mojang metadata for Minecraft ${ctx.minecraftVersion}...`);
    return getVanillaVersionJson(ctx.minecraftVersion);
  },
};
