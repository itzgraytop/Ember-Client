import type {
  ContentDependency,
  ContentSearchParams,
  ContentSearchResult,
  ContentType,
  ContentVersion,
  LoaderType,
  ProviderStatus,
} from '../../shared/types';
import { deleteSecret, hasSecret, readSecret, writeSecret } from '../storage';

const CURSEFORGE_API = 'https://api.curseforge.com/v1';
const MINECRAFT_GAME_ID = 432;
const CF_KEY_SECRET_NAME = 'curseforge-api-key';

const CLASS_ID_BY_TYPE: Record<ContentType, number> = {
  mod: 6,
  modpack: 4471,
  resourcepack: 12,
  shader: 6552,
  datapack: 6945,
};

const LOADER_ID_MAP: Partial<Record<LoaderType, number>> = {
  forge: 1,
  fabric: 4,
  quilt: 5,
  neoforge: 6,
};

export function setCurseForgeApiKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    deleteSecret(CF_KEY_SECRET_NAME);
    return;
  }
  writeSecret(CF_KEY_SECRET_NAME, trimmed);
}

export function isCurseForgeConfigured(): boolean {
  return hasSecret(CF_KEY_SECRET_NAME);
}

function getApiKeyOrThrow(): string {
  const key = readSecret(CF_KEY_SECRET_NAME);
  if (!key || !key.trim()) {
    throw new Error(
      'CurseForge API key is not configured. Open Settings → Accounts & API Keys to enter your personal CurseForge API key.'
    );
  }
  return key.trim();
}

function buildHeaders(apiKey: string): Record<string, string> {
  return {
    Accept: 'application/json',
    'x-api-key': apiKey,
    'User-Agent': 'EmberClient/0.1.0',
  };
}

export async function getCurseForgeStatus(): Promise<ProviderStatus> {
  if (!isCurseForgeConfigured()) {
    return {
      provider: 'curseforge',
      available: false,
      configured: false,
      message: 'CurseForge API key not configured. Add your own key in Settings to enable CurseForge browsing.',
    };
  }

  try {
    const apiKey = getApiKeyOrThrow();
    const res = await fetch(`${CURSEFORGE_API}/games/${MINECRAFT_GAME_ID}`, {
      headers: buildHeaders(apiKey),
    });
    if (res.ok) {
      return {
        provider: 'curseforge',
        available: true,
        configured: true,
        message: 'Connected to CurseForge Core API v1.',
      };
    }
    if (res.status === 403 || res.status === 401) {
      return {
        provider: 'curseforge',
        available: false,
        configured: true,
        message: 'CurseForge rejected your API key (HTTP 403). Double-check the key in Settings.',
      };
    }
    return {
      provider: 'curseforge',
      available: false,
      configured: true,
      message: `CurseForge returned HTTP ${res.status}.`,
    };
  } catch (err) {
    return {
      provider: 'curseforge',
      available: false,
      configured: true,
      message: `Unable to reach CurseForge (${err instanceof Error ? err.message : 'offline'}).`,
    };
  }
}

export async function searchCurseForge(params: ContentSearchParams): Promise<{
  results: ContentSearchResult[];
  total: number;
}> {
  const apiKey = getApiKeyOrThrow();
  const url = new URL(`${CURSEFORGE_API}/mods/search`);
  url.searchParams.set('gameId', String(MINECRAFT_GAME_ID));
  url.searchParams.set('classId', String(CLASS_ID_BY_TYPE[params.contentType]));
  if (params.query) url.searchParams.set('searchFilter', params.query);
  if (params.gameVersion) url.searchParams.set('gameVersion', params.gameVersion);
  if (
    params.loader &&
    params.loader !== 'vanilla' &&
    (params.contentType === 'mod' || params.contentType === 'modpack') &&
    LOADER_ID_MAP[params.loader]
  ) {
    url.searchParams.set('modLoaderType', String(LOADER_ID_MAP[params.loader]));
  }

  const sortFieldMap: Record<NonNullable<ContentSearchParams['sort']>, number> = {
    relevance: 1, // Featured / Relevance
    downloads: 6, // TotalDownloads
    updated: 3,   // LastUpdated
    newest: 11,   // ReleasedDate
  };
  url.searchParams.set('sortField', String(sortFieldMap[params.sort ?? 'relevance']));
  url.searchParams.set('sortOrder', 'desc');
  url.searchParams.set('index', String(params.offset ?? 0));
  url.searchParams.set('pageSize', String(Math.min(50, params.limit ?? 20)));

  const res = await fetch(url.toString(), { headers: buildHeaders(apiKey) });
  if (!res.ok) {
    throw new Error(`CurseForge search failed (HTTP ${res.status}).`);
  }

  const payload = (await res.json()) as {
    pagination?: { totalCount?: number };
    data: Array<{
      id: number;
      slug: string;
      name: string;
      summary: string;
      downloadCount: number;
      dateModified: string;
      logo?: { thumbnailUrl?: string; url?: string };
      authors?: Array<{ name: string }>;
      categories?: Array<{ name: string }>;
      links?: { websiteUrl?: string };
      latestFilesIndexes?: Array<{ gameVersion: string; modLoader?: number }>;
    }>;
  };

  const results: ContentSearchResult[] = (payload.data ?? []).map((mod) => {
    const versions = Array.from(new Set((mod.latestFilesIndexes ?? []).map((f) => f.gameVersion)));
    const loaderIds = new Set((mod.latestFilesIndexes ?? []).map((f) => f.modLoader));
    const loaders: LoaderType[] = [];
    if (loaderIds.has(1)) loaders.push('forge');
    if (loaderIds.has(4)) loaders.push('fabric');
    if (loaderIds.has(5)) loaders.push('quilt');
    if (loaderIds.has(6)) loaders.push('neoforge');

    return {
      provider: 'curseforge',
      projectId: String(mod.id),
      slug: mod.slug,
      title: mod.name,
      author: mod.authors?.[0]?.name ?? 'Unknown',
      description: mod.summary,
      iconUrl: mod.logo?.thumbnailUrl ?? mod.logo?.url ?? null,
      downloads: mod.downloadCount ?? 0,
      categories: (mod.categories ?? []).map((c) => c.name),
      contentType: params.contentType,
      supportedVersions: versions,
      supportedLoaders: loaders,
      updatedAt: mod.dateModified,
      websiteUrl: mod.links?.websiteUrl ?? `https://www.curseforge.com/minecraft/mc-mods/${mod.slug}`,
    };
  });

  return {
    results,
    total: payload.pagination?.totalCount ?? results.length,
  };
}

export async function getCurseForgeVersions(
  projectId: string,
  gameVersion?: string,
  loader?: LoaderType
): Promise<ContentVersion[]> {
  const apiKey = getApiKeyOrThrow();
  const url = new URL(`${CURSEFORGE_API}/mods/${encodeURIComponent(projectId)}/files`);
  if (gameVersion) url.searchParams.set('gameVersion', gameVersion);
  if (loader && loader !== 'vanilla' && LOADER_ID_MAP[loader]) {
    url.searchParams.set('modLoaderType', String(LOADER_ID_MAP[loader]));
  }
  url.searchParams.set('pageSize', '25');

  const res = await fetch(url.toString(), { headers: buildHeaders(apiKey) });
  if (!res.ok) {
    throw new Error(`CurseForge file lookup failed (HTTP ${res.status}).`);
  }

  const payload = (await res.json()) as {
    data: Array<{
      id: number;
      modId: number;
      displayName: string;
      fileName: string;
      fileLength: number;
      downloadUrl: string | null;
      fileDate: string;
      gameVersions: string[];
      hashes?: Array<{ value: string; algo: number }>; // 1=sha1, 2=md5
      dependencies?: Array<{ modId: number; relationType: number }>; // 3=Required, 2=Optional, 5=Incompatible, 1=Embedded
    }>;
  };

  return (payload.data ?? []).map((f): ContentVersion => {
    const loaders: LoaderType[] = [];
    const mcVersions: string[] = [];
    for (const gv of f.gameVersions ?? []) {
      const lower = gv.toLowerCase();
      if (lower === 'fabric') loaders.push('fabric');
      else if (lower === 'forge') loaders.push('forge');
      else if (lower === 'neoforge') loaders.push('neoforge');
      else if (lower === 'quilt') loaders.push('quilt');
      else if (/^\d+\.\d+/.test(gv)) mcVersions.push(gv);
    }

    const sha1 = f.hashes?.find((h) => h.algo === 1)?.value;
    const deps: ContentDependency[] = (f.dependencies ?? []).map((d) => ({
      projectId: String(d.modId),
      dependencyType:
        d.relationType === 3
          ? 'required'
          : d.relationType === 5
            ? 'incompatible'
            : d.relationType === 1
              ? 'embedded'
              : 'optional',
    }));

    const blocked = !f.downloadUrl;
    return {
      provider: 'curseforge',
      projectId: String(f.modId),
      versionId: String(f.id),
      versionNumber: f.displayName || f.fileName,
      name: f.displayName,
      gameVersions: mcVersions,
      loaders,
      fileName: f.fileName,
      fileSize: f.fileLength,
      downloadUrl: f.downloadUrl,
      sha1,
      dependencies: deps,
      publishedAt: f.fileDate,
      thirdPartyBlocked: blocked,
      manualDownloadUrl: blocked
        ? `https://www.curseforge.com/minecraft/mc-mods/${projectId}/files/${f.id}`
        : undefined,
    };
  });
}

export async function getCurseForgeFileById(
  modId: number,
  fileId: number
): Promise<ContentVersion> {
  const apiKey = getApiKeyOrThrow();
  const res = await fetch(`${CURSEFORGE_API}/mods/${modId}/files/${fileId}`, {
    headers: buildHeaders(apiKey),
  });
  if (!res.ok) {
    throw new Error(`CurseForge file ${modId}/${fileId} lookup failed (HTTP ${res.status}).`);
  }
  const { data: f } = (await res.json()) as {
    data: {
      id: number;
      modId: number;
      displayName: string;
      fileName: string;
      fileLength: number;
      downloadUrl: string | null;
      fileDate: string;
      gameVersions: string[];
      hashes?: Array<{ value: string; algo: number }>;
    };
  };

  return {
    provider: 'curseforge',
    projectId: String(f.modId),
    versionId: String(f.id),
    versionNumber: f.displayName,
    name: f.displayName,
    gameVersions: f.gameVersions ?? [],
    loaders: [],
    fileName: f.fileName,
    fileSize: f.fileLength,
    downloadUrl: f.downloadUrl,
    sha1: f.hashes?.find((h) => h.algo === 1)?.value,
    dependencies: [],
    publishedAt: f.fileDate,
    thirdPartyBlocked: !f.downloadUrl,
    manualDownloadUrl: !f.downloadUrl
      ? `https://www.curseforge.com/minecraft/mc-mods/${modId}/files/${f.id}`
      : undefined,
  };
}
