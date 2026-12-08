import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import AdmZip from 'adm-zip';
import type { JavaRuntimeInfo } from '../../shared/types';
import { appendLauncherLog, getAppPaths } from '../storage';
import { downloadFileVerified } from '../launch/downloader';

const execFileAsync = promisify(execFile);

export function parseJavaMajorVersion(versionOutput: string): { version: string; major: number; vendor: string } | null {
  const versionMatch = versionOutput.match(/version\s+"([^"]+)"/i);
  if (!versionMatch) return null;
  const version = versionMatch[1];
  let major = 0;
  if (version.startsWith('1.')) {
    major = parseInt(version.split('.')[1] ?? '8', 10);
  } else {
    major = parseInt(version.split(/[.+-]/)[0] ?? '0', 10);
  }
  if (!Number.isFinite(major) || major <= 0) return null;

  let vendor = 'Unknown';
  if (/Temurin|Adoptium|Eclipse/i.test(versionOutput)) vendor = 'Eclipse Temurin';
  else if (/Oracle|Java\(TM\)/i.test(versionOutput)) vendor = 'Oracle JDK';
  else if (/Microsoft/i.test(versionOutput)) vendor = 'Microsoft OpenJDK';
  else if (/Zulu|Azul/i.test(versionOutput)) vendor = 'Azul Zulu';
  else if (/Corretto|Amazon/i.test(versionOutput)) vendor = 'Amazon Corretto';
  else if (/OpenJDK/i.test(versionOutput)) vendor = 'OpenJDK';

  return { version, major, vendor };
}

export async function inspectJavaExecutable(javaPath: string, isManaged = false): Promise<JavaRuntimeInfo | null> {
  try {
    if (!fs.existsSync(javaPath)) return null;
    const { stderr, stdout } = await execFileAsync(javaPath, ['-version'], { timeout: 6000 });
    const combined = `${stderr}\n${stdout}`;
    const parsed = parseJavaMajorVersion(combined);
    if (!parsed) return null;
    return {
      id: `${parsed.major}-${Buffer.from(javaPath).toString('base64url').slice(0, 12)}`,
      path: javaPath,
      version: parsed.version,
      majorVersion: parsed.major,
      vendor: parsed.vendor,
      isManaged,
    };
  } catch {
    return null;
  }
}

function collectCandidateJavaPaths(): Array<{ path: string; isManaged: boolean }> {
  const exe = process.platform === 'win32' ? 'java.exe' : 'java';
  const candidates = new Map<string, boolean>();
  const add = (p: string, isManaged: boolean) => {
    const normalized = path.normalize(p);
    if (fs.existsSync(normalized) && !candidates.has(normalized.toLowerCase())) {
      candidates.set(normalized.toLowerCase(), isManaged);
    }
  };

  // 1. Ember managed runtimes
  const managedRoot = getAppPaths().runtimesDir;
  if (fs.existsSync(managedRoot)) {
    for (const entry of fs.readdirSync(managedRoot)) {
      const base = path.join(managedRoot, entry);
      if (!fs.statSync(base).isDirectory()) continue;
      add(path.join(base, 'bin', exe), true);
      for (const sub of fs.readdirSync(base)) {
        add(path.join(base, sub, 'bin', exe), true);
      }
    }
  }

  // 2. JAVA_HOME & PATH
  if (process.env.JAVA_HOME) {
    add(path.join(process.env.JAVA_HOME, 'bin', exe), false);
  }
  const pathEnv = (process.env.PATH ?? '').split(path.delimiter);
  for (const dir of pathEnv) {
    if (dir) add(path.join(dir, exe), false);
  }

  // 3. Common Windows installation locations
  if (process.platform === 'win32') {
    const roots = [
      process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Java') : '',
      process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Eclipse Adoptium') : '',
      process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'AdoptOpenJDK') : '',
      process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Microsoft') : '',
      process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Zulu') : '',
      process.env.LOCALAPPDATA
        ? path.join(process.env.LOCALAPPDATA, 'Packages', 'Microsoft.4297127D64EC6_8wekyb3d8bbwe', 'LocalCache', 'Local', 'runtime')
        : '',
    ].filter(Boolean);

    for (const root of roots) {
      if (!fs.existsSync(root)) continue;
      for (const entry of fs.readdirSync(root)) {
        const sub = path.join(root, entry);
        try {
          if (!fs.statSync(sub).isDirectory()) continue;
          add(path.join(sub, 'bin', exe), false);
          for (const nested of fs.readdirSync(sub)) {
            add(path.join(sub, nested, 'bin', exe), false);
            add(path.join(sub, nested, entry, 'bin', exe), false);
          }
        } catch {
          // ignore permission errors
        }
      }
    }
  }

  // Preserve original casing by reconstructing paths where needed
  const results: Array<{ path: string; isManaged: boolean }> = [];
  for (const [lower, isManaged] of candidates.entries()) {
    results.push({ path: lower, isManaged });
  }
  return results;
}

export async function discoverJavaRuntimes(): Promise<JavaRuntimeInfo[]> {
  const candidates = collectCandidateJavaPaths();
  const inspected = await Promise.all(
    candidates.map((c) => inspectJavaExecutable(c.path, c.isManaged))
  );

  const unique = new Map<string, JavaRuntimeInfo>();
  for (const info of inspected) {
    if (!info) continue;
    const key = `${info.version}|${info.vendor}|${info.isManaged}`;
    if (!unique.has(key)) {
      unique.set(key, info);
    }
  }

  return Array.from(unique.values()).sort((a, b) => b.majorVersion - a.majorVersion);
}

/**
 * Selects the best compatible Java runtime for a Minecraft version's required major version.
 * Minecraft 1.20.5+ requires Java 21+, 1.17-1.20.4 requires Java 17+, older versions need Java 8.
 */
export async function resolveJavaForRequirement(
  requiredMajor: number,
  overridePath?: string | null
): Promise<JavaRuntimeInfo | null> {
  if (overridePath && overridePath.trim()) {
    const custom = await inspectJavaExecutable(overridePath.trim(), false);
    if (custom) return custom;
  }

  const runtimes = await discoverJavaRuntimes();
  // Exact match preferred
  const exact = runtimes.find((r) => r.majorVersion === requiredMajor);
  if (exact) return exact;

  // For modern MC (17+ or 21+), newer LTS Java can work if exact isn't installed,
  // though exact match is safer (we also offer managed Adoptium download).
  if (requiredMajor >= 17) {
    const higher = runtimes
      .filter((r) => r.majorVersion >= requiredMajor)
      .sort((a, b) => a.majorVersion - b.majorVersion);
    if (higher.length > 0) return higher[0];
  }

  return null;
}

export function inferRequiredJavaMajor(mcVersion: string): number {
  const yearMatch = mcVersion.match(/^(\d{2,})\.(\d+)/);
  if (yearMatch) {
    const yearMajor = parseInt(yearMatch[1], 10);
    if (yearMajor >= 26) return 25;
  }
  const match = mcVersion.match(/^1\.(\d+)(?:\.(\d+))?/);
  if (!match) return 21; // Modern snapshots default to Java 21
  const minor = parseInt(match[1], 10);
  const patch = parseInt(match[2] ?? '0', 10);
  if (minor > 20 || (minor === 20 && patch >= 5)) return 21;
  if (minor >= 18) return 17;
  if (minor === 17) return 16;
  return 8;
}

/**
 * Downloads and extracts an official Eclipse Temurin JRE from Adoptium API
 * into Ember Client's managed runtimes folder.
 */
export async function installManagedJavaRuntime(
  majorVersion: number,
  onProgress?: (message: string, percent: number) => void,
  signal?: AbortSignal
): Promise<JavaRuntimeInfo> {
  const supportedMajors = [8, 17, 21, 25];
  const targetMajor = supportedMajors.includes(majorVersion)
    ? majorVersion
    : majorVersion >= 25
      ? 25
      : majorVersion >= 21
        ? 21
        : majorVersion >= 16
          ? 17
          : 8;

  const platformMap: Partial<Record<NodeJS.Platform, string>> = {
    win32: 'windows',
    darwin: 'mac',
    linux: 'linux',
  };
  const osName = platformMap[process.platform];
  if (!osName) {
    throw new Error(`Managed Java download is not supported on platform ${process.platform}. Please select a local Java executable in Settings.`);
  }

  const arch = os.arch() === 'arm64' ? 'aarch64' : 'x64';
  const apiUrl = `https://api.adoptium.net/v3/assets/latest/${targetMajor}/hotspot?architecture=${arch}&image_type=jre&os=${osName}&vendor=eclipse`;

  onProgress?.(`Checking Adoptium Temurin Java ${targetMajor} metadata...`, 10);
  const metaRes = await fetch(apiUrl, {
    headers: { 'User-Agent': 'EmberClient/0.1.0' },
    signal,
  });
  if (!metaRes.ok) {
    throw new Error(`Could not reach Adoptium API for Java ${targetMajor} (HTTP ${metaRes.status}).`);
  }

  const assets = (await metaRes.json()) as Array<{
    binary?: {
      package?: {
        link: string;
        name: string;
        size: number;
      };
    };
  }>;
  const pkg = assets[0]?.binary?.package;
  if (!pkg?.link) {
    throw new Error(`No Adoptium Temurin JRE ${targetMajor} binary found for ${osName}/${arch}.`);
  }

  const runtimesDir = getAppPaths().runtimesDir;
  const archivePath = path.join(runtimesDir, pkg.name);
  const extractDir = path.join(runtimesDir, `temurin-${targetMajor}`);

  onProgress?.(`Downloading Eclipse Temurin Java ${targetMajor}...`, 35);
  appendLauncherLog(`Downloading managed Java ${targetMajor} from Adoptium`);
  await downloadFileVerified({ url: pkg.link, destination: archivePath, size: pkg.size }, signal);

  onProgress?.(`Extracting Eclipse Temurin Java ${targetMajor}...`, 75);
  fs.rmSync(extractDir, { recursive: true, force: true });
  fs.mkdirSync(extractDir, { recursive: true });

  if (archivePath.endsWith('.zip')) {
    const zip = new AdmZip(archivePath);
    zip.extractAllTo(extractDir, true);
  } else {
    throw new Error(`Archive format ${path.extname(archivePath)} requires manual extraction on this OS.`);
  }

  try {
    fs.unlinkSync(archivePath);
  } catch {
    // ignore cleanup failure
  }

  const exe = process.platform === 'win32' ? 'java.exe' : 'java';
  let foundJava: string | null = null;
  if (fs.existsSync(path.join(extractDir, 'bin', exe))) {
    foundJava = path.join(extractDir, 'bin', exe);
  } else {
    for (const sub of fs.readdirSync(extractDir)) {
      const candidate = path.join(extractDir, sub, 'bin', exe);
      if (fs.existsSync(candidate)) {
        foundJava = candidate;
        break;
      }
    }
  }

  if (!foundJava) {
    throw new Error(`Extracted Temurin Java ${targetMajor} but could not locate ${exe}.`);
  }

  const info = await inspectJavaExecutable(foundJava, true);
  if (!info) {
    throw new Error(`Downloaded Java ${targetMajor} failed verification.`);
  }

  onProgress?.(`Installed Eclipse Temurin Java ${info.version}`, 100);
  return info;
}
