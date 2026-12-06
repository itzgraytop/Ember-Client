import fs from 'node:fs';
import path from 'node:path';
import type { CrashAnalysis, Profile } from '../../shared/types';
import { redactSensitiveText } from '../storage';

function findLatestCrashReport(gameDirectory: string, sinceMs: number): { path: string; content: string } | null {
  const crashDir = path.join(gameDirectory, 'crash-reports');
  if (!fs.existsSync(crashDir)) return null;
  try {
    const files = fs
      .readdirSync(crashDir)
      .filter((f) => f.endsWith('.txt'))
      .map((f) => {
        const full = path.join(crashDir, f);
        const stat = fs.statSync(full);
        return { full, mtimeMs: stat.mtimeMs };
      })
      .filter((f) => f.mtimeMs >= sinceMs - 5000)
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    if (files.length === 0) return null;
    const latest = files[0];
    return {
      path: latest.full,
      content: fs.readFileSync(latest.full, 'utf-8').slice(0, 24000),
    };
  } catch {
    return null;
  }
}

function extractSuspectedMods(text: string): string[] {
  const found = new Set<string>();
  const patterns = [
    /Mod '([^']+)' \(([^)]+)\)/gi,
    /Missing or unsupported mandatory dependencies:[\s\S]{0,400}?Mod ID:\s*'([^']+)'/gi,
    /Mixin apply for mod ([a-zA-Z0-9_-]+) failed/gi,
    /Failed to load mod ([a-zA-Z0-9_-]+)/gi,
    /Duplicate mod ID[s]?:\s*([a-zA-Z0-9_,-]+)/gi,
    /from mod ([a-zA-Z0-9_-]+)/gi,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const name = (m[1] || m[2] || '').trim();
      if (name && name.length < 48 && !['minecraft', 'java', 'fabricloader'].includes(name.toLowerCase())) {
        found.add(name);
      }
    }
  }
  return Array.from(found).slice(0, 8);
}

export function analyzeGameCrash(
  profile: Profile,
  exitCode: number | null,
  recentLogs: string[],
  launchStartedAtMs: number
): CrashAnalysis {
  const crashReport = findLatestCrashReport(profile.gameDirectory, launchStartedAtMs);
  const combinedText = `${recentLogs.join('\n')}\n${crashReport?.content ?? ''}`;
  const suspectedMods = extractSuspectedMods(combinedText);
  const logExcerpt = recentLogs.slice(-40).map(redactSensitiveText);

  // 1. Java version mismatch
  if (/UnsupportedClassVersionError|class file version (65|61|52)|requires Java \d+/i.test(combinedText)) {
    const classVerMatch = combinedText.match(/class file version (\d+)/i);
    const needed =
      classVerMatch?.[1] === '65'
        ? 'Java 21'
        : classVerMatch?.[1] === '61'
          ? 'Java 17'
          : `Java ${profile.requiredJavaMajor}`;

    return {
      profileId: profile.id,
      exitCode,
      category: 'java-version',
      summary: `Incompatible Java runtime (${needed} required).`,
      likelyCause: `Minecraft ${profile.minecraftVersion} or one of your mods was compiled for ${needed}, but a different Java version was used.`,
      suspectedMods,
      suggestions: [
        `Open Settings → Java Runtimes and install or select ${needed} (Eclipse Temurin ${profile.requiredJavaMajor}).`,
        'Leave the per-profile Java override blank so Ember Client selects the matching Java runtime automatically.',
      ],
      crashReportPath: crashReport?.path,
      logExcerpt,
      timestamp: new Date().toISOString(),
    };
  }

  // 2. Out of Memory
  if (/OutOfMemoryError|Java heap space|GC overhead limit exceeded/i.test(combinedText)) {
    return {
      profileId: profile.id,
      exitCode,
      category: 'out-of-memory',
      summary: 'Minecraft ran out of allocated RAM.',
      likelyCause: 'The Java heap limit was exceeded while loading worlds, resource packs, or mods.',
      suspectedMods,
      suggestions: [
        'Increase memory allocation in Settings → Memory (4096 MB to 6144 MB is recommended for modded profiles).',
        'Avoid allocating more than 75% of your total system RAM.',
        'Close memory-heavy background apps before launching large modpacks.',
      ],
      crashReportPath: crashReport?.path,
      logExcerpt,
      timestamp: new Date().toISOString(),
    };
  }

  // 3. Duplicate mods
  if (/DuplicateModsFoundException|Duplicate mod|found duplicate/i.test(combinedText)) {
    return {
      profileId: profile.id,
      exitCode,
      category: 'duplicate-mod',
      summary: 'Duplicate mod files detected.',
      likelyCause: 'Two copies (often different versions) of the same mod exist in this profile’s mods folder.',
      suspectedMods,
      suggestions: [
        'Open Profiles → Manage Mods for this profile and disable or remove the older duplicate JAR.',
        'Check whether a modpack already bundles a library mod you added separately.',
      ],
      crashReportPath: crashReport?.path,
      logExcerpt,
      timestamp: new Date().toISOString(),
    };
  }

  // 4. Missing dependency / incompatible mod set
  if (
    /ModResolutionException|Incompatible mod set|Missing or unsupported mandatory dependencies|requires version .* of mod|Depends on mod/i.test(
      combinedText
    )
  ) {
    return {
      profileId: profile.id,
      exitCode,
      category: 'missing-dependency',
      summary: 'Missing or incompatible mod dependency.',
      likelyCause:
        suspectedMods.length > 0
          ? `One or more mods (${suspectedMods.join(', ')}) require another mod (such as Fabric API, Cloth Config, or Architectury) or a different Minecraft version.`
          : 'A mod in this profile is missing a required dependency or targets a different Minecraft/loader version.',
      suspectedMods,
      suggestions: [
        'Check the Mods & Modpacks tab and install any required library mods (e.g. Fabric API for Fabric profiles).',
        'Verify every installed mod matches Minecraft ' + profile.minecraftVersion + ' and ' + profile.loader + '.',
        'Temporarily disable recently added mods in Profiles → Manage Mods to isolate the conflict.',
      ],
      crashReportPath: crashReport?.path,
      logExcerpt,
      timestamp: new Date().toISOString(),
    };
  }

  // 5. Graphics / OpenGL / GLFW
  if (/GLFW error 65542|WGL: The driver does not appear to support OpenGL|Pixel format not accelerated|EXCEPTION_ACCESS_VIOLATION.*(nvoglv|atio6axx|ig\d+icd)/i.test(combinedText)) {
    return {
      profileId: profile.id,
      exitCode,
      category: 'graphics-driver',
      summary: 'Graphics driver or OpenGL initialization failed.',
      likelyCause: 'Your GPU driver failed to create an OpenGL context for Minecraft.',
      suspectedMods,
      suggestions: [
        'Update your GPU drivers (NVIDIA, AMD, or Intel Graphics).',
        'Disable shader packs or incompatible rendering mods to test if vanilla rendering starts cleanly.',
      ],
      crashReportPath: crashReport?.path,
      logExcerpt,
      timestamp: new Date().toISOString(),
    };
  }

  // 6. Mixin / Loader mismatch
  if (/MixinApplyError|MixinTransformerError|InvalidMixinException|Mixin apply for mod/i.test(combinedText)) {
    return {
      profileId: profile.id,
      exitCode,
      category: 'loader-mismatch',
      summary: 'Mod Mixin conflict or version mismatch.',
      likelyCause:
        suspectedMods.length > 0
          ? `Mixin injection failed for ${suspectedMods.join(', ')}. This usually happens when a mod targets a slightly different Minecraft patch version or conflicts with another mod.`
          : 'A mod mixin failed to apply during startup due to a mod conflict or wrong Minecraft patch version.',
      suspectedMods,
      suggestions: [
        'Update your mods in Profiles → Check for Updates.',
        suspectedMods.length > 0
          ? `Try disabling ${suspectedMods[0]} to verify whether the profile launches cleanly.`
          : 'Disable recently added mods one at a time to locate the conflicting mod.',
      ],
      crashReportPath: crashReport?.path,
      logExcerpt,
      timestamp: new Date().toISOString(),
    };
  }

  // 7. Generic crash
  return {
    profileId: profile.id,
    exitCode,
    category: suspectedMods.length > 0 ? 'mod-crash' : 'unknown',
    summary: `Minecraft exited unexpectedly (exit code ${exitCode ?? 'unknown'}).`,
    likelyCause:
      suspectedMods.length > 0
        ? `Crash logs mention: ${suspectedMods.join(', ')}.`
        : 'Review the crash report or recent game output below for the first ERROR/Exception line.',
    suspectedMods,
    suggestions: [
      crashReport ? 'Open the generated crash report file to inspect the full stack trace.' : 'Inspect the console log excerpt below for the first exception.',
      'Try disabling recently added mods or restoring a profile backup from the backups folder.',
    ],
    crashReportPath: crashReport?.path,
    logExcerpt,
    timestamp: new Date().toISOString(),
  };
}
