import type {
  LoaderSupportStatus,
  LoaderType,
  LoaderVersionInfo,
  MinecraftVersionInfo,
} from '../../shared/types';
import { getVanillaManifest, getVanillaVersionJson, vanillaProvider } from './vanillaProvider';
import { fabricProvider } from './fabricProvider';
import { quiltProvider } from './quiltProvider';
import { forgeProvider } from './forgeProvider';
import { neoforgeProvider } from './neoforgeProvider';

export interface LoaderInstallContext {
  minecraftVersion: string;
  loaderVersion: string | null;
  javaExecutable: string;
  minecraftRootDir: string; // parent of versions/ and libraries/
  versionsDir: string;
  librariesDir: string;
  onStatus?: (message: string) => void;
  signal?: AbortSignal;
}

export interface ResolvedVersionJson {
  id: string;
  inheritsFrom?: string;
  mainClass: string;
  assets?: string;
  assetIndex?: {
    id: string;
    sha1: string;
    size: number;
    url: string;
  };
  downloads?: {
    client?: {
      sha1: string;
      size: number;
      url: string;
    };
  };
  javaVersion?: {
    component?: string;
    majorVersion: number;
  };
  libraries: Array<{
    name: string;
    url?: string;
    downloads?: {
      artifact?: {
        path: string;
        sha1?: string;
        size?: number;
        url: string;
      };
      classifiers?: Record<
        string,
        {
          path: string;
          sha1?: string;
          size?: number;
          url: string;
        }
      >;
    };
    natives?: Record<string, string>;
    rules?: Array<{
      action: 'allow' | 'disallow';
      os?: { name?: string; arch?: string; version?: string };
      features?: Record<string, boolean>;
    }>;
  }>;
  arguments?: {
    game?: Array<string | { rules?: Array<{ action: 'allow' | 'disallow'; features?: Record<string, boolean>; os?: { name?: string; arch?: string } }>; value: string | string[] }>;
    jvm?: Array<string | { rules?: Array<{ action: 'allow' | 'disallow'; features?: Record<string, boolean>; os?: { name?: string; arch?: string } }>; value: string | string[] }>;
  };
  minecraftArguments?: string;
  type?: string;
}

export interface ILoaderProvider {
  readonly id: LoaderType;
  readonly displayName: string;
  getVersionsForMinecraft(mcVersion: string): Promise<LoaderVersionInfo[]>;
  /**
   * Returns a ResolvedVersionJson (which may inheritFrom vanilla) after ensuring
   * any required loader profile JSON / installer artifacts are prepared on disk.
   */
  prepareVersionJson(ctx: LoaderInstallContext): Promise<ResolvedVersionJson>;
}

const providers = new Map<LoaderType, ILoaderProvider>();

export function registerLoaderProvider(provider: ILoaderProvider): void {
  providers.set(provider.id, provider);
}

registerLoaderProvider(vanillaProvider);
registerLoaderProvider(fabricProvider);
registerLoaderProvider(forgeProvider);
registerLoaderProvider(neoforgeProvider);
registerLoaderProvider(quiltProvider);

export function getLoaderProvider(loader: LoaderType): ILoaderProvider {
  const p = providers.get(loader);
  if (!p) {
    throw new Error(`Unsupported mod loader: ${loader}`);
  }
  return p;
}

export function listRegisteredLoaders(): LoaderType[] {
  return Array.from(providers.keys());
}

export async function fetchMinecraftVersions(): Promise<MinecraftVersionInfo[]> {
  return getVanillaManifest();
}

export async function fetchVanillaVersionDetails(mcVersion: string): Promise<ResolvedVersionJson> {
  return getVanillaVersionJson(mcVersion);
}

/**
 * Checks official metadata across all registered loaders for a given Minecraft version.
 * Never reports a loader as supported unless official metadata confirms compatible versions exist.
 */
export async function getLoaderSupportForMinecraft(
  mcVersion: string
): Promise<LoaderSupportStatus[]> {
  const loaders = listRegisteredLoaders();
  const results = await Promise.all(
    loaders.map(async (loader): Promise<LoaderSupportStatus> => {
      const provider = getLoaderProvider(loader);
      try {
        const versions = await provider.getVersionsForMinecraft(mcVersion);
        return {
          loader,
          supported: versions.length > 0,
          versions,
          note:
            versions.length === 0
              ? `${provider.displayName} does not publish a compatible build for Minecraft ${mcVersion}.`
              : undefined,
        };
      } catch (err) {
        return {
          loader,
          supported: false,
          versions: [],
          note: `Could not reach ${provider.displayName} metadata (${err instanceof Error ? err.message : 'network error'}).`,
        };
      }
    })
  );

  return results;
}
