import fs from 'node:fs';
import path from 'node:path';
import type { LoaderVersionInfo } from '../../shared/types';
import type { ILoaderProvider, LoaderInstallContext, ResolvedVersionJson } from './loaderRegistry';
import { readJsonFile, writeJsonAtomic } from '../storage';

const QUILT_META_BASE = 'https://meta.quiltmc.org/v3';

export const quiltProvider: ILoaderProvider = {
  id: 'quilt',
  displayName: 'Quilt',

  async getVersionsForMinecraft(mcVersion: string): Promise<LoaderVersionInfo[]> {
    const res = await fetch(
      `${QUILT_META_BASE}/versions/loader/${encodeURIComponent(mcVersion)}`,
      { headers: { 'User-Agent': 'EmberClient/0.1.0' } }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      loader: { version: string };
    }>;
    if (!Array.isArray(data)) return [];
    return data.slice(0, 30).map((item) => ({
      version: item.loader.version,
      stable: !item.loader.version.includes('beta') && !item.loader.version.includes('alpha'),
      minecraftVersion: mcVersion,
      loader: 'quilt',
    }));
  },

  async prepareVersionJson(ctx: LoaderInstallContext): Promise<ResolvedVersionJson> {
    const loaderVer = ctx.loaderVersion;
    if (!loaderVer) {
      throw new Error(`No Quilt loader version selected for Minecraft ${ctx.minecraftVersion}.`);
    }

    const versionId = `quilt-loader-${loaderVer}-${ctx.minecraftVersion}`;
    const localJson = path.join(ctx.versionsDir, versionId, `${versionId}.json`);
    if (fs.existsSync(localJson)) {
      return readJsonFile<ResolvedVersionJson>(localJson, {} as ResolvedVersionJson);
    }

    ctx.onStatus?.(`Fetching Quilt ${loaderVer} profile metadata for Minecraft ${ctx.minecraftVersion}...`);
    const url = `${QUILT_META_BASE}/versions/loader/${encodeURIComponent(ctx.minecraftVersion)}/${encodeURIComponent(loaderVer)}/profile/json`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'EmberClient/0.1.0' },
      signal: ctx.signal,
    });
    if (!res.ok) {
      throw new Error(
        `Quilt does not support Minecraft ${ctx.minecraftVersion} with loader ${loaderVer} (HTTP ${res.status}).`
      );
    }

    const json = (await res.json()) as ResolvedVersionJson;
    writeJsonAtomic(localJson, json);
    return json;
  },
};
