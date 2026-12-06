import fs from 'node:fs';
import path from 'node:path';
import type { LoaderVersionInfo } from '../../shared/types';
import type { ILoaderProvider, LoaderInstallContext, ResolvedVersionJson } from './loaderRegistry';
import { readJsonFile, writeJsonAtomic } from '../storage';

const FABRIC_META_BASE = 'https://meta.fabricmc.net/v2';

export const fabricProvider: ILoaderProvider = {
  id: 'fabric',
  displayName: 'Fabric',

  async getVersionsForMinecraft(mcVersion: string): Promise<LoaderVersionInfo[]> {
    const res = await fetch(
      `${FABRIC_META_BASE}/versions/loader/${encodeURIComponent(mcVersion)}`,
      { headers: { 'User-Agent': 'EmberClient/0.1.0' } }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      loader: { version: string; stable: boolean };
    }>;
    if (!Array.isArray(data)) return [];
    return data.slice(0, 35).map((item) => ({
      version: item.loader.version,
      stable: Boolean(item.loader.stable),
      minecraftVersion: mcVersion,
      loader: 'fabric',
    }));
  },

  async prepareVersionJson(ctx: LoaderInstallContext): Promise<ResolvedVersionJson> {
    const loaderVer = ctx.loaderVersion;
    if (!loaderVer) {
      throw new Error(`No Fabric loader version selected for Minecraft ${ctx.minecraftVersion}.`);
    }

    const versionId = `fabric-loader-${loaderVer}-${ctx.minecraftVersion}`;
    const localJson = path.join(ctx.versionsDir, versionId, `${versionId}.json`);
    if (fs.existsSync(localJson)) {
      return readJsonFile<ResolvedVersionJson>(localJson, {} as ResolvedVersionJson);
    }

    ctx.onStatus?.(`Fetching Fabric ${loaderVer} profile metadata for Minecraft ${ctx.minecraftVersion}...`);
    const url = `${FABRIC_META_BASE}/versions/loader/${encodeURIComponent(ctx.minecraftVersion)}/${encodeURIComponent(loaderVer)}/profile/json`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'EmberClient/0.1.0' },
      signal: ctx.signal,
    });
    if (!res.ok) {
      throw new Error(
        `Fabric does not support Minecraft ${ctx.minecraftVersion} with loader ${loaderVer} (HTTP ${res.status}).`
      );
    }

    const json = (await res.json()) as ResolvedVersionJson;
    writeJsonAtomic(localJson, json);
    return json;
  },
};
