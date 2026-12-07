import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import AdmZip from 'adm-zip';
import { shell } from 'electron';
import type {
  BedrockChannel,
  BedrockInstallationInfo,
  BedrockPackInfo,
  BedrockProfile,
  BedrockWorldInfo,
} from '../../shared/types';
import { appendLauncherLog, getAppPaths, readJsonFile, writeJsonAtomic } from '../storage';

const execFileAsync = promisify(execFile);

let bedrockLaunchedByEmber = false;

export function isBedrockLaunchedByEmber(): boolean {
  return bedrockLaunchedByEmber;
}

export function clearBedrockLaunchedByEmber(): void {
  bedrockLaunchedByEmber = false;
}

function getBedrockProfilesFile(): string {
  return path.join(getAppPaths().root, 'bedrock-profiles.json');
}

function findComMojangDir(channel: BedrockChannel = 'release'): string | null {
  if (process.platform !== 'win32') return null;
  const localAppData = process.env.LOCALAPPDATA ?? '';
  const appData = process.env.APPDATA ?? '';

  const candidates =
    channel === 'preview'
      ? [
          path.join(
            localAppData,
            'Packages',
            'Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe',
            'LocalState',
            'games',
            'com.mojang'
          ),
          path.join(appData, 'Minecraft Bedrock Preview', 'Users', 'Shared', 'games', 'com.mojang'),
        ]
      : [
          path.join(
            localAppData,
            'Packages',
            'Microsoft.MinecraftUWP_8wekyb3d8bbwe',
            'LocalState',
            'games',
            'com.mojang'
          ),
          path.join(appData, 'Minecraft Bedrock', 'Users', 'Shared', 'games', 'com.mojang'),
        ];

  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return null;
}

function scanBedrockWorlds(comMojangDir: string | null): BedrockWorldInfo[] {
  if (!comMojangDir) return [];
  const worldsDir = path.join(comMojangDir, 'minecraftWorlds');
  if (!fs.existsSync(worldsDir)) return [];

  const worlds: BedrockWorldInfo[] = [];
  try {
    for (const folderName of fs.readdirSync(worldsDir)) {
      const full = path.join(worldsDir, folderName);
      try {
        const stat = fs.statSync(full);
        if (!stat.isDirectory()) continue;
        const levelNamePath = path.join(full, 'levelname.txt');
        const name = fs.existsSync(levelNamePath)
          ? fs.readFileSync(levelNamePath, 'utf-8').trim() || folderName
          : folderName;
        worlds.push({
          folderName,
          name,
          path: full,
          lastModified: stat.mtime.toISOString(),
        });
      } catch {
        // skip unreadable folder
      }
    }
  } catch {
    // ignore
  }

  return worlds.sort((a, b) => Date.parse(b.lastModified) - Date.parse(a.lastModified));
}

function scanBedrockPacks(comMojangDir: string | null): BedrockPackInfo[] {
  if (!comMojangDir) return [];
  const folders: Array<{ sub: string; packType: BedrockPackInfo['packType'] }> = [
    { sub: 'resource_packs', packType: 'resource' },
    { sub: 'development_resource_packs', packType: 'resource' },
    { sub: 'behavior_packs', packType: 'behavior' },
    { sub: 'development_behavior_packs', packType: 'behavior' },
    { sub: 'skin_packs', packType: 'skin' },
  ];

  const packs: BedrockPackInfo[] = [];
  for (const { sub, packType } of folders) {
    const dir = path.join(comMojangDir, sub);
    if (!fs.existsSync(dir)) continue;
    try {
      for (const folderName of fs.readdirSync(dir)) {
        const full = path.join(dir, folderName);
        try {
          if (!fs.statSync(full).isDirectory()) continue;
          const manifestPath = path.join(full, 'manifest.json');
          let name = folderName;
          let description = '';
          if (fs.existsSync(manifestPath)) {
            const raw = fs.readFileSync(manifestPath, 'utf-8');
            const parsed = JSON.parse(raw) as {
              header?: { name?: string; description?: string };
            };
            if (parsed.header?.name) name = parsed.header.name;
            if (parsed.header?.description) description = parsed.header.description;
          }
          packs.push({
            id: `${packType}:${folderName}`,
            name,
            description,
            folderName,
            path: full,
            packType,
          });
        } catch {
          // skip invalid pack
        }
      }
    } catch {
      // ignore
    }
  }
  return packs;
}

export async function detectBedrockInstallation(): Promise<BedrockInstallationInfo> {
  if (process.platform !== 'win32') {
    return {
      platformSupported: false,
      installed: false,
      releaseInstalled: false,
      releaseVersion: null,
      releasePackageFamily: null,
      releaseExePath: null,
      previewInstalled: false,
      previewVersion: null,
      previewPackageFamily: null,
      comMojangDir: null,
      worlds: [],
      packs: [],
    };
  }

  let releaseInstalled = false;
  let releaseVersion: string | null = null;
  let releasePackageFamily: string | null = null;
  let releaseExePath: string | null = null;
  let previewInstalled = false;
  let previewVersion: string | null = null;
  let previewPackageFamily: string | null = null;

  try {
    const ps =
      'Get-AppxPackage -Name "*Minecraft*" -ErrorAction SilentlyContinue | Select-Object Name,PackageFamilyName,Version,InstallLocation | ConvertTo-Json -Compress';
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { timeout: 8000 }
    );
    const trimmed = stdout.trim();
    if (trimmed) {
      const parsed = JSON.parse(trimmed) as
        | { Name: string; PackageFamilyName: string; Version: string; InstallLocation?: string }
        | Array<{ Name: string; PackageFamilyName: string; Version: string; InstallLocation?: string }>;
      const list = Array.isArray(parsed) ? parsed : [parsed];

      for (const pkg of list) {
        if (!pkg?.Name) continue;
        if (pkg.Name === 'Microsoft.MinecraftUWP' || pkg.Name === 'Microsoft.MinecraftWindows') {
          releaseInstalled = true;
          releaseVersion = pkg.Version ?? null;
          releasePackageFamily = pkg.PackageFamilyName ?? null;
          if (pkg.InstallLocation) {
            const candidate = path.join(pkg.InstallLocation, 'Minecraft.Windows.exe');
            if (fs.existsSync(candidate)) releaseExePath = candidate;
          }
        } else if (pkg.Name === 'Microsoft.MinecraftWindowsBeta') {
          previewInstalled = true;
          previewVersion = pkg.Version ?? null;
          previewPackageFamily = pkg.PackageFamilyName ?? null;
        }
      }
    }
  } catch {
    // Non-fatal: also check GDK XboxGames path below
  }

  // Check GDK XboxGames install path fallback
  const gdkExeCandidates = [
    'C:\\XboxGames\\Minecraft for Windows\\Content\\Minecraft.Windows.exe',
    'D:\\XboxGames\\Minecraft for Windows\\Content\\Minecraft.Windows.exe',
  ];
  if (!releaseExePath) {
    for (const c of gdkExeCandidates) {
      if (fs.existsSync(c)) {
        releaseInstalled = true;
        releaseExePath = c;
        break;
      }
    }
  }

  const comMojangDir = findComMojangDir('release') ?? findComMojangDir('preview');
  const worlds = scanBedrockWorlds(comMojangDir);
  const packs = scanBedrockPacks(comMojangDir);

  return {
    platformSupported: true,
    installed: releaseInstalled || previewInstalled,
    releaseInstalled,
    releaseVersion,
    releasePackageFamily,
    releaseExePath,
    previewInstalled,
    previewVersion,
    previewPackageFamily,
    comMojangDir,
    worlds,
    packs,
  };
}

export function listBedrockProfiles(): BedrockProfile[] {
  const file = getBedrockProfilesFile();
  const existing = readJsonFile<BedrockProfile[]>(file, []);
  if (existing.length > 0) return existing;

  const now = new Date().toISOString();
  const starter: BedrockProfile[] = [
    {
      id: 'bedrock-release-default',
      name: 'Bedrock Release (Windows)',
      description: 'Launches your installed Minecraft: Bedrock Edition for Windows.',
      channel: 'release',
      favorite: true,
      createdAt: now,
      lastPlayedAt: null,
    },
    {
      id: 'bedrock-preview-default',
      name: 'Bedrock Preview',
      description: 'Launches Minecraft Preview if installed from the Microsoft Store / Xbox App.',
      channel: 'preview',
      favorite: false,
      createdAt: now,
      lastPlayedAt: null,
    },
  ];
  writeJsonAtomic(file, starter);
  return starter;
}

export function createBedrockProfile(input: {
  name: string;
  description?: string;
  channel: BedrockChannel;
  favorite?: boolean;
  serverName?: string;
  serverHost?: string;
  serverPort?: number;
}): BedrockProfile {
  const profiles = listBedrockProfiles();
  const profile: BedrockProfile = {
    id: crypto.randomUUID(),
    name: input.name.trim() || 'Bedrock Profile',
    description: (input.description ?? '').trim(),
    channel: input.channel,
    favorite: Boolean(input.favorite),
    serverName: input.serverName?.trim() || undefined,
    serverHost: input.serverHost?.trim() || undefined,
    serverPort: input.serverPort ? Number(input.serverPort) : undefined,
    createdAt: new Date().toISOString(),
    lastPlayedAt: null,
  };
  profiles.push(profile);
  writeJsonAtomic(getBedrockProfilesFile(), profiles);
  return profile;
}

export function deleteBedrockProfile(id: string): BedrockProfile[] {
  const remaining = listBedrockProfiles().filter((p) => p.id !== id);
  writeJsonAtomic(getBedrockProfilesFile(), remaining);
  return remaining;
}

export async function launchBedrockProfile(profileId: string): Promise<string> {
  if (process.platform !== 'win32') {
    throw new Error('Minecraft: Bedrock Edition launching in Ember Client is supported on Windows 10/11.');
  }

  const profiles = listBedrockProfiles();
  const profile = profiles.find((p) => p.id === profileId) ?? profiles[0];
  const info = await detectBedrockInstallation();

  if (profile.channel === 'preview') {
    if (!info.previewInstalled || !info.previewPackageFamily) {
      throw new Error(
        'Minecraft Preview (Bedrock) is not installed on this PC. Install it from the Xbox App or Microsoft Store, or switch to Bedrock Release.'
      );
    }
    spawn('explorer.exe', [`shell:AppsFolder\\${info.previewPackageFamily}!App`], {
      detached: true,
      stdio: 'ignore',
    }).unref();
  } else {
    if (!info.releaseInstalled) {
      throw new Error(
        'Minecraft: Bedrock Edition for Windows is not installed on this PC. Click "Install from Microsoft Store" to install your licensed copy.'
      );
    }

    if (profile.serverHost) {
      const port = profile.serverPort || 19132;
      const srvName = encodeURIComponent(profile.serverName || profile.name);
      const uri = `minecraft://?addExternalServer=${srvName}|${profile.serverHost}:${port}`;
      await shell.openExternal(uri);
    } else if (info.releasePackageFamily) {
      spawn('explorer.exe', [`shell:AppsFolder\\${info.releasePackageFamily}!App`], {
        detached: true,
        stdio: 'ignore',
      }).unref();
    } else if (info.releaseExePath) {
      spawn(info.releaseExePath, [], { detached: true, stdio: 'ignore' }).unref();
    } else {
      await shell.openExternal('minecraft://');
    }
  }

  bedrockLaunchedByEmber = true;
  const updated = profiles.map((p) =>
    p.id === profile.id ? { ...p, lastPlayedAt: new Date().toISOString() } : p
  );
  writeJsonAtomic(getBedrockProfilesFile(), updated);
  appendLauncherLog(`Launched Bedrock profile "${profile.name}" (${profile.channel})`);
  return `Launched Minecraft: Bedrock Edition (${profile.name}).`;
}

export async function openMicrosoftStoreForBedrock(): Promise<void> {
  if (process.platform === 'win32') {
    try {
      await shell.openExternal('ms-windows-store://pdp/?ProductId=9NBLGGH2JHXJ');
      return;
    } catch {
      // fall through to web page
    }
  }
  await shell.openExternal('https://www.minecraft.net/en-us/store/minecraft-java-bedrock-edition-pc');
}

export function backupBedrockWorld(worldPath: string, destinationZip: string): string {
  if (!fs.existsSync(worldPath) || !fs.statSync(worldPath).isDirectory()) {
    throw new Error('Bedrock world folder not found.');
  }
  const zip = new AdmZip();
  zip.addLocalFolder(worldPath);
  zip.writeZip(destinationZip);
  appendLauncherLog(`Backed up Bedrock world to ${path.basename(destinationZip)}`);
  return destinationZip;
}
