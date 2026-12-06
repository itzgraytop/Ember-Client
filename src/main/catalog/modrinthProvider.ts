import type {
  ContentDependency,
  ContentSearchParams,
  ContentSearchResult,
  ContentType,
  ContentVersion,
  LoaderType,
  ProviderStatus,
} from '../../shared/types';

const MODRINTH_API = 'https://api.modrinth.com/v2';
const HEADERS = {
  'User-Agent': 'EmberClient/0.1.0 (https://github.com/ember-client)',
};

function mapProjectType(type: ContentType): string {
  return type; // mod, modpack, resourcepack, shader, datapack match Modrinth 1:1
}

function normalizeLoader(raw: string): LoaderType | null {
  const l = raw.toLowerCase();
  if (l === 'fabric' || l === 'forge' || l === 'neoforge' || l === 'quilt') return l;
  if (l === 'minecraft' || l === 'vanilla') return 'vanilla';
  return null;
}

export async function getModrinthStatus(): Promise<ProviderStatus> {
  try {
    const res = await fetch(`${MODRINTH_API}/tag/loader`, { headers: HEADERS });
    if (res.ok) {
      return {
        provider: 'modrinth',
        available: true,
        configured: true,
        message: 'Connected to Modrinth API v2.',
      };
    }
    return {
      provider: 'modrinth',
      available: false,
      configured: true,
      message: `Modrinth returned HTTP ${res.status}.`,
    };
  } catch (err) {
    return {
      provider: 'modrinth',
      available: false,
      configured: true,
      message: `Unable to reach Modrinth (${err instanceof Error ? err.message : 'offline'}).`,
    };
  }
}

export async function searchModrinth(params: ContentSearchParams): Promise<{
  results: ContentSearchResult[];
  total: number;
}> {
  const facets: string[][] = [[`project_type:${mapProjectType(params.contentType)}`]];

  if (params.gameVersion) {
    facets.push([`versions:${params.gameVersion}`]);
  }
  if (
    params.loader &&
    params.loader !== 'vanilla' &&
    (params.contentType === 'mod' || params.contentType === 'modpack')
  ) {
    facets.push([`categories:${params.loader}`]);
  }
  if (params.category && params.category !== 'all') {
    facets.push([`categories:${params.category}`]);
  }

  const indexMap: Record<NonNullable<ContentSearchParams['sort']>, string> = {
    relevance: 'relevance',
    downloads: 'downloads',
    updated: 'updated',
    newest: 'newest',
  };

  const url = new URL(`${MODRINTH_API}/search`);
  url.searchParams.set('query', params.query || '');
  url.searchParams.set('facets', JSON.stringify(facets));
  url.searchParams.set('index', indexMap[params.sort ?? 'relevance']);
  url.searchParams.set('limit', String(params.limit ?? 20));
  url.searchParams.set('offset', String(params.offset ?? 0));

  const res = await fetch(url.toString(), { headers: HEADERS });
  if (!res.ok) {
    throw new Error(`Modrinth search failed (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    total_hits: number;
    hits: Array<{
      project_id: string;
      slug: string;
      title: string;
      author: string;
      description: string;
      icon_url: string | null;
      downloads: number;
      categories: string[];
      project_type: string;
      versions: string[];
      date_modified: string;
    }>;
  };

  const results: ContentSearchResult[] = (data.hits ?? []).map((hit) => {
    const loaders = Array.from(
      new Set(
        (hit.categories ?? [])
          .map(normalizeLoader)
          .filter((x): x is LoaderType => x !== null)
      )
    );

    const urlSegment = hit.project_type === 'modpack'
      ? 'modpack'
      : hit.project_type === 'resourcepack'
        ? 'resourcepack'
        : hit.project_type === 'shader'
          ? 'shader'
          : hit.project_type === 'datapack'
            ? 'datapack'
            : 'mod';

    return {
      provider: 'modrinth',
      projectId: hit.project_id,
      slug: hit.slug,
      title: hit.title,
      author: hit.author,
      description: hit.description,
      iconUrl: hit.icon_url,
      downloads: hit.downloads,
      categories: hit.categories ?? [],
      contentType: params.contentType,
      supportedVersions: hit.versions ?? [],
      supportedLoaders: loaders,
      updatedAt: hit.date_modified,
      websiteUrl: `https://modrinth.com/${urlSegment}/${hit.slug}`,
    };
  });

  return { results, total: data.total_hits ?? results.length };
}

export async function getModrinthProject(projectId: string): Promise<{
  id: string;
  title: string;
  slug: string;
  description: string;
  body: string;
  iconUrl: string | null;
  downloads: number;
  projectType: ContentType;
  categories: string[];
  websiteUrl: string;
}> {
  const res = await fetch(`${MODRINTH_API}/project/${encodeURIComponent(projectId)}`, {
    headers: HEADERS,
  });
  if (!res.ok) throw new Error(`Modrinth project lookup failed (HTTP ${res.status}).`);
  const data = (await res.json()) as {
    id: string;
    title: string;
    slug: string;
    description: string;
    body: string;
    icon_url: string | null;
    downloads: number;
    project_type: ContentType;
    categories: string[];
  };
  return {
    id: data.id,
    title: data.title,
    slug: data.slug,
    description: data.description,
    body: data.body,
    iconUrl: data.icon_url,
    downloads: data.downloads,
    projectType: data.project_type,
    categories: data.categories ?? [],
    websiteUrl: `https://modrinth.com/${data.project_type}/${data.slug}`,
  };
}

export async function getModrinthVersions(
  projectId: string,
  gameVersion?: string,
  loader?: LoaderType
): Promise<ContentVersion[]> {
  const url = new URL(`${MODRINTH_API}/project/${encodeURIComponent(projectId)}/version`);
  if (gameVersion) {
    url.searchParams.set('game_versions', JSON.stringify([gameVersion]));
  }
  if (loader && loader !== 'vanilla') {
    url.searchParams.set('loaders', JSON.stringify([loader]));
  }

  const res = await fetch(url.toString(), { headers: HEADERS });
  if (!res.ok) {
    throw new Error(`Modrinth version lookup failed (HTTP ${res.status}).`);
  }

  const rawVersions = (await res.json()) as Array<{
    id: string;
    project_id: string;
    version_number: string;
    name: string;
    game_versions: string[];
    loaders: string[];
    date_published: string;
    files: Array<{
      url: string;
      filename: string;
      primary: boolean;
      size: number;
      hashes?: { sha512?: string; sha1?: string };
    }>;
    dependencies?: Array<{
      project_id?: string;
      version_id?: string;
      dependency_type: 'required' | 'optional' | 'incompatible' | 'embedded';
    }>;
  }>;

  return rawVersions
    .map((v): ContentVersion | null => {
      const file = v.files.find((f) => f.primary) ?? v.files[0];
      if (!file) return null;

      const deps: ContentDependency[] = (v.dependencies ?? [])
        .filter((d) => Boolean(d.project_id))
        .map((d) => ({
          projectId: d.project_id!,
          versionId: d.version_id,
          dependencyType: d.dependency_type,
        }));

      return {
        provider: 'modrinth',
        projectId: v.project_id,
        versionId: v.id,
        versionNumber: v.version_number,
        name: v.name,
        gameVersions: v.game_versions ?? [],
        loaders: (v.loaders ?? [])
          .map(normalizeLoader)
          .filter((x): x is LoaderType => x !== null),
        fileName: file.filename,
        fileSize: file.size,
        downloadUrl: file.url,
        sha512: file.hashes?.sha512,
        sha1: file.hashes?.sha1,
        dependencies: deps,
        publishedAt: v.date_published,
      };
    })
    .filter((v): v is ContentVersion => v !== null);
}
