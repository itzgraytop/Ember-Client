import { app, shell } from 'electron';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { AppUpdateInfo, AutoUpdateStatus } from '../../shared/types';
import { downloadFileVerified } from '../launch/downloader';
import { getRunningProfileIds, onActiveLaunchesChanged } from '../launch/gameLauncher';
import { clearBedrockLaunchedByEmber, isBedrockLaunchedByEmber } from '../bedrock/bedrockManager';
import { appendLauncherLog, getAppPaths, readJsonFile, writeJsonAtomic } from '../storage';

const execFileAsync = promisify(execFile);

const GITHUB_OWNER = 'itzgraytop';
const GITHUB_REPO = 'Ember-Client';
const RELEASES_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const RELEASES_WEB = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
const CHECK_INTERVAL_MS = 15 * 60 * 1000; // Re-check every 15 minutes
const GAME_EXIT_POLL_MS = 4000; // Poll every 4s while waiting for Bedrock/Java exit

type InstallKind = 'windows-portable' | 'windows-installed' | 'linux-appimage' | 'dev-or-manual';

interface StagedUpdate {
  version: string;
  assetName: string;
  assetDownloadUrl: string;
  releaseUrl: string;
  filePath: string;
  installKind: Exclude<InstallKind, 'dev-or-manual'>;
}

let statusListener: ((status: AutoUpdateStatus) => void) | null = null;
let currentStatus: AutoUpdateStatus = {
  phase: 'idle',
  currentVersion: '0.0.0',
  latestVersion: null,
  progressPercent: 0,
  message: '',
  releaseUrl: RELEASES_WEB,
  assetName: null,
  assetDownloadUrl: null,
  minecraftRunning: false,
  checkedAt: null,
};

let stagedUpdate: StagedUpdate | null = null;
let activeCheckOrDownload: Promise<AppUpdateInfo> | null = null;
let lastKnownAssetSha256: string | null = null;
let lastKnownAssetSize = 0;
let isApplyingUpdate = false;
let gameExitWatchTimer: NodeJS.Timeout | null = null;
let periodicCheckTimer: NodeJS.Timeout | null = null;
let managerStarted = false;

function parseSemver(raw: string): [number, number, number] {
  const cleaned = raw.trim().replace(/^v/i, '').split('-')[0];
  const parts = cleaned.split('.').map((n) => parseInt(n, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function isVersionNewer(latest: string, current: string): boolean {
  const [lMaj, lMin, lPat] = parseSemver(latest);
  const [cMaj, cMin, cPat] = parseSemver(current);
  if (lMaj !== cMaj) return lMaj > cMaj;
  if (lMin !== cMin) return lMin > cMin;
  return lPat > cPat;
}

function detectInstallKind(): InstallKind {
  if (process.platform === 'win32') {
    const portableExe = process.env.PORTABLE_EXECUTABLE_FILE;
    if (portableExe && fs.existsSync(portableExe)) {
      return 'windows-portable';
    }
    if (app.isPackaged) {
      return 'windows-installed';
    }
    return 'dev-or-manual';
  }
  if (process.platform === 'linux') {
    const appImagePath = process.env.APPIMAGE;
    if (appImagePath && fs.existsSync(appImagePath)) {
      return 'linux-appimage';
    }
    return 'dev-or-manual';
  }
  return 'dev-or-manual';
}

function setStatus(patch: Partial<AutoUpdateStatus>): void {
  currentStatus = {
    ...currentStatus,
    currentVersion: app.getVersion(),
    ...patch,
  };
  statusListener?.(currentStatus);
}

export function getAutoUpdateStatus(): AutoUpdateStatus {
  return {
    ...currentStatus,
    currentVersion: app.getVersion(),
  };
}

/**
 * Returns true ONLY if a Minecraft instance launched by Ember Client is currently running:
 * - An active Java profile tracked by Ember Client's game launcher, OR
 * - A Java process whose command line runs out of Ember Client's own `ember-data` directory
 *   (covers an Ember Java instance that stayed open across a launcher restart), OR
 * - Minecraft: Bedrock Edition (`Minecraft.Windows.exe`) that was launched from Ember Client.
 *
 * External Minecraft instances (Official Launcher, Lunar, Badlion, Modrinth, Prism, etc.)
 * will NOT block Ember Client from updating.
 */
export async function isAnyMinecraftRunning(): Promise<boolean> {
  if (getRunningProfileIds().length > 0) {
    return true;
  }

  if (process.platform === 'win32') {
    const emberDataMarker = getAppPaths().root.replace(/'/g, "''");
    const checkBedrock = isBedrockLaunchedByEmber();
    try {
      const filter = checkBedrock
        ? "Name='Minecraft.Windows.exe' OR Name='javaw.exe' OR Name='java.exe'"
        : "Name='javaw.exe' OR Name='java.exe'";
      const { stdout } = await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `$p = Get-CimInstance Win32_Process -Filter "${filter}" -ErrorAction SilentlyContinue; ` +
            `$hasJava = [bool]($p | Where-Object { $_.Name -ne 'Minecraft.Windows.exe' -and $_.CommandLine -and $_.CommandLine.IndexOf('${emberDataMarker}', [System.StringComparison]::OrdinalIgnoreCase) -ge 0 }); ` +
            `$hasBedrock = [bool]($p | Where-Object { $_.Name -ieq 'Minecraft.Windows.exe' }); ` +
            `Write-Output "JAVA=$hasJava;BEDROCK=$hasBedrock"`,
        ],
        { timeout: 3500, windowsHide: true }
      );
      const hasEmberJava = /JAVA=True/i.test(stdout);
      const hasBedrock = /BEDROCK=True/i.test(stdout);
      if (checkBedrock && !hasBedrock) {
        clearBedrockLaunchedByEmber();
      }
      if (hasEmberJava || (checkBedrock && hasBedrock)) {
        return true;
      }
    } catch {
      if (checkBedrock) {
        try {
          const { stdout } = await execFileAsync(
            'tasklist',
            ['/FI', 'IMAGENAME eq Minecraft.Windows.exe', '/NH'],
            { timeout: 3000, windowsHide: true }
          );
          if (stdout.toLowerCase().includes('minecraft.windows.exe')) {
            return true;
          }
          clearBedrockLaunchedByEmber();
        } catch {
          // Non-fatal
        }
      }
    }
  }

  return false;
}

export async function checkForAppUpdates(): Promise<AppUpdateInfo> {
  const currentVersion = app.getVersion();
  const checkedAt = new Date().toISOString();

  try {
    const res = await fetch(RELEASES_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `EmberClient/${currentVersion}`,
      },
    });

    if (res.status === 404) {
      return {
        currentVersion,
        latestVersion: null,
        updateAvailable: false,
        releaseName: 'No releases published yet',
        releaseNotes: '',
        releaseUrl: RELEASES_WEB,
        assetName: null,
        assetDownloadUrl: null,
        assetSize: 0,
        checkedAt,
      };
    }

    if (!res.ok) {
      throw new Error(`GitHub Releases API returned HTTP ${res.status}`);
    }

    const release = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      html_url?: string;
      assets?: Array<{
        name: string;
        browser_download_url: string;
        size: number;
        digest?: string | null;
      }>;
    };

    const latestVersion = (release.tag_name ?? '').replace(/^v/i, '') || null;
    const assets = release.assets ?? [];

    let matchedAsset:
      | { name: string; browser_download_url: string; size: number; digest?: string | null }
      | undefined;
    if (process.platform === 'win32') {
      const installKind = detectInstallKind();
      if (installKind === 'windows-installed') {
        matchedAsset =
          assets.find((a) => a.name.toLowerCase().includes('setup') && a.name.toLowerCase().endsWith('.exe')) ??
          assets.find((a) => a.name.toLowerCase().endsWith('.exe'));
      } else {
        matchedAsset =
          assets.find(
            (a) =>
              a.name.toLowerCase().endsWith('.exe') &&
              !a.name.toLowerCase().includes('setup') &&
              !a.name.toLowerCase().includes('studio')
          ) ?? assets.find((a) => a.name.toLowerCase().endsWith('.exe'));
      }
    } else if (process.platform === 'linux') {
      matchedAsset = assets.find((a) => a.name.toLowerCase().endsWith('.appimage'));
    }

    const updateAvailable = Boolean(latestVersion && isVersionNewer(latestVersion, currentVersion));
    const rawDigest = typeof matchedAsset?.digest === 'string' ? matchedAsset.digest.trim() : '';
    const assetSha256 = rawDigest.toLowerCase().startsWith('sha256:')
      ? rawDigest.slice('sha256:'.length).trim().toLowerCase()
      : null;

    lastKnownAssetSha256 = assetSha256;
    lastKnownAssetSize = matchedAsset?.size ?? 0;

    return {
      currentVersion,
      latestVersion,
      updateAvailable,
      releaseName: release.name || release.tag_name || 'Latest Release',
      releaseNotes: (release.body ?? '').slice(0, 1200),
      releaseUrl: release.html_url || RELEASES_WEB,
      assetName: matchedAsset?.name ?? null,
      assetDownloadUrl: matchedAsset?.browser_download_url ?? null,
      assetSize: matchedAsset?.size ?? 0,
      assetSha256,
      checkedAt,
    };
  } catch (err) {
    return {
      currentVersion,
      latestVersion: null,
      updateAvailable: false,
      releaseName: '',
      releaseNotes: '',
      releaseUrl: RELEASES_WEB,
      assetName: null,
      assetDownloadUrl: null,
      assetSize: 0,
      checkedAt,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function resolveStageDestination(
  installKind: Exclude<InstallKind, 'dev-or-manual'>,
  version: string,
  assetName: string
): string {
  if (installKind === 'windows-portable') {
    const portableExe = process.env.PORTABLE_EXECUTABLE_FILE!;
    return `${portableExe}.update`;
  }
  if (installKind === 'linux-appimage') {
    const appImagePath = process.env.APPIMAGE!;
    return `${appImagePath}.update`;
  }
  // Windows NSIS installed build -> stage into temp directory
  const safeAsset = path.basename(assetName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const safeVer = version.replace(/[^a-zA-Z0-9._-]/g, '_');
  return path.join(os.tmpdir(), `ember-update-v${safeVer}-${safeAsset}`);
}

interface UpdateAttemptRecord {
  version: string;
  attempts: number;
  lastAttemptAt: number;
}

const ANTI_LOOP_WINDOW_MS = 15 * 60 * 1000;
const MAX_AUTO_ATTEMPTS_PER_VERSION = 1;

function getAttemptRecordPath(): string {
  return path.join(getAppPaths().root, 'last-update-attempt.json');
}

function readUpdateAttemptRecord(): UpdateAttemptRecord | null {
  try {
    const rec = readJsonFile<UpdateAttemptRecord | null>(getAttemptRecordPath(), null);
    if (!rec || typeof rec.version !== 'string') return null;
    return rec;
  } catch {
    return null;
  }
}

function recordUpdateAttempt(version: string): void {
  try {
    const prev = readUpdateAttemptRecord();
    const now = Date.now();
    const sameRecent =
      prev && prev.version === version && now - prev.lastAttemptAt < ANTI_LOOP_WINDOW_MS;
    writeJsonAtomic(getAttemptRecordPath(), {
      version,
      attempts: sameRecent ? prev.attempts + 1 : 1,
      lastAttemptAt: now,
    });
  } catch {
    // non-fatal
  }
}

function clearUpdateAttemptRecord(): void {
  try {
    const p = getAttemptRecordPath();
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch {
    // non-fatal
  }
}

function hasExceededAutoAttempts(version: string): boolean {
  const rec = readUpdateAttemptRecord();
  if (!rec) return false;
  if (rec.version !== version) return false;
  if (Date.now() - rec.lastAttemptAt >= ANTI_LOOP_WINDOW_MS) return false;
  return rec.attempts >= MAX_AUTO_ATTEMPTS_PER_VERSION;
}

function escapeVbsString(value: string): string {
  return value.replace(/"/g, '""');
}

function quitPromptlyForUpdate(): void {
  setTimeout(() => app.quit(), 350);
  setTimeout(() => app.exit(0), 2500).unref();
}

/**
 * Applies an already-downloaded staged update silently with ZERO manual input,
 * ZERO visible command-prompt / Windows Terminal windows, waits for ALL Electron
 * child processes to fully exit before swapping/installing, and automatically
 * restarts Ember Client into the new version.
 */
function executeSilentInstallAndRestart(staged: StagedUpdate): void {
  appendLauncherLog(
    `Applying silent Ember Client v${staged.version} update (${staged.installKind}) and restarting...`
  );
  recordUpdateAttempt(staged.version);

  if (staged.installKind === 'windows-portable') {
    const portableExe = process.env.PORTABLE_EXECUTABLE_FILE!;
    const exeName = path.basename(process.execPath);
    const helperVbs = path.join(os.tmpdir(), `ember-self-update-${Date.now()}.vbs`);
    const vbsContent = [
      'Option Explicit',
      'On Error Resume Next',
      'Dim fso, sh, wmi, staged, target, exeName, i, procs, p',
      'Set fso = CreateObject("Scripting.FileSystemObject")',
      'Set sh = CreateObject("WScript.Shell")',
      'sh.CurrentDirectory = fso.GetSpecialFolder(2)',
      'Set wmi = GetObject("winmgmts:\\\\.\\root\\cimv2")',
      `staged = "${escapeVbsString(staged.filePath)}"`,
      `target = "${escapeVbsString(portableExe)}"`,
      `exeName = "${escapeVbsString(exeName)}"`,
      'For i = 1 To 30',
      '  Err.Clear',
      '  Set procs = wmi.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE Name = \'" & Replace(exeName, "\'", "\'\'") & "\'")',
      '  If Err.Number <> 0 Or procs.Count = 0 Then Exit For',
      '  If i >= 12 Then',
      '    For Each p In procs',
      '      p.Terminate()',
      '    Next',
      '  End If',
      '  WScript.Sleep 500',
      'Next',
      'WScript.Sleep 1200',
      'For i = 1 To 30',
      '  Err.Clear',
      '  If fso.FileExists(target) Then fso.DeleteFile target, True',
      '  If Err.Number = 0 Then',
      '    fso.MoveFile staged, target',
      '    If Err.Number = 0 Then Exit For',
      '  End If',
      '  WScript.Sleep 500',
      'Next',
      'sh.Environment("Process").Remove "ELECTRON_RUN_AS_NODE"',
      'If fso.FileExists(target) Then sh.Run Chr(34) & target & Chr(34), 1, False',
      'fso.DeleteFile WScript.ScriptFullName, True',
    ].join('\r\n');
    fs.writeFileSync(helperVbs, vbsContent, 'utf-8');

    spawn('wscript.exe', ['//B', '//Nologo', helperVbs], {
      cwd: os.tmpdir(),
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();

    quitPromptlyForUpdate();
    return;
  }

  if (staged.installKind === 'windows-installed') {
    const exePath = process.execPath;
    const exeName = path.basename(exePath);
    const isPerMachine = exePath.toLowerCase().includes('\\program files');
    const modeFlag = isPerMachine ? '/allusers' : '/currentuser';
    const logPath = path.join(getAppPaths().logsDir, 'ember-updater-helper.log');
    const helperVbs = path.join(os.tmpdir(), `ember-self-update-${Date.now()}.vbs`);
    const vbsContent = [
      'Option Explicit',
      'On Error Resume Next',
      'Dim fso, sh, wmi, installer, exePath, exeName, logPath, i, procs, p, rc, cmd',
      'Set fso = CreateObject("Scripting.FileSystemObject")',
      'Set sh = CreateObject("WScript.Shell")',
      'sh.CurrentDirectory = fso.GetSpecialFolder(2)',
      'Set wmi = GetObject("winmgmts:\\\\.\\root\\cimv2")',
      `installer = "${escapeVbsString(staged.filePath)}"`,
      `exePath = "${escapeVbsString(exePath)}"`,
      `exeName = "${escapeVbsString(exeName)}"`,
      `logPath = "${escapeVbsString(logPath)}"`,
      'Sub WriteLog(msg)',
      '  Dim ts',
      '  Set ts = fso.OpenTextFile(logPath, 8, True)',
      '  If Err.Number = 0 Then',
      '    ts.WriteLine "[" & Now & "] " & msg',
      '    ts.Close',
      '  End If',
      '  Err.Clear',
      'End Sub',
      `WriteLog "Starting silent update to v${escapeVbsString(staged.version)} (cwd=" & sh.CurrentDirectory & ")"`,
      'For i = 1 To 30',
      '  Err.Clear',
      '  Set procs = wmi.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE Name = \'" & Replace(exeName, "\'", "\'\'") & "\'")',
      '  If Err.Number <> 0 Or procs.Count = 0 Then Exit For',
      '  If i >= 12 Then',
      '    For Each p In procs',
      '      p.Terminate()',
      '    Next',
      '  End If',
      '  WScript.Sleep 500',
      'Next',
      'WScript.Sleep 1500',
      'sh.Environment("Process").Remove "ELECTRON_RUN_AS_NODE"',
      'If fso.FileExists(installer) Then',
      `  cmd = Chr(34) & installer & Chr(34) & " ${modeFlag} /S --updated --force-run"`,
      '  WriteLog "Running: " & cmd',
      '  rc = sh.Run(cmd, 0, True)',
      '  WriteLog "Installer exit code: " & rc',
      '  If rc <> 0 Then',
      '    WScript.Sleep 2500',
      '    Set procs = wmi.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE Name = \'" & Replace(exeName, "\'", "\'\'") & "\'")',
      '    For Each p In procs',
      '      p.Terminate()',
      '    Next',
      '    WScript.Sleep 1500',
      '    rc = sh.Run(cmd, 0, True)',
      '    WriteLog "Retry installer exit code: " & rc',
      '  End If',
      '  If rc = 0 Then fso.DeleteFile installer, True',
      'Else',
      '  WriteLog "Installer file missing: " & installer',
      'End If',
      'WScript.Sleep 2000',
      'Err.Clear',
      'Set procs = wmi.ExecQuery("SELECT Name FROM Win32_Process WHERE Name = \'" & Replace(exeName, "\'", "\'\'") & "\'")',
      'If Err.Number <> 0 Or procs.Count = 0 Then',
      '  WriteLog "Relaunching Ember Client: " & exePath',
      '  If fso.FileExists(exePath) Then sh.Run Chr(34) & exePath & Chr(34), 1, False',
      'End If',
      'fso.DeleteFile WScript.ScriptFullName, True',
    ].join('\r\n');
    fs.writeFileSync(helperVbs, vbsContent, 'utf-8');

    spawn('wscript.exe', ['//B', '//Nologo', helperVbs], {
      cwd: os.tmpdir(),
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();

    quitPromptlyForUpdate();
    return;
  }

  if (staged.installKind === 'linux-appimage') {
    const appImagePath = process.env.APPIMAGE!;
    fs.chmodSync(staged.filePath, 0o755);
    fs.renameSync(staged.filePath, appImagePath);

    spawn(appImagePath, [], { detached: true, stdio: 'ignore' }).unref();
    quitPromptlyForUpdate();
  }
}

function stopGameExitWatcher(): void {
  if (gameExitWatchTimer) {
    clearInterval(gameExitWatchTimer);
    gameExitWatchTimer = null;
  }
}

function startGameExitWatcher(): void {
  if (gameExitWatchTimer) return;
  gameExitWatchTimer = setInterval(() => {
    void tryApplyStagedUpdate(true);
  }, GAME_EXIT_POLL_MS);
}

/**
 * Attempts to apply the staged update if Minecraft is not running.
 * If Minecraft IS running, waits silently and retries automatically when the game exits.
 */
async function tryApplyStagedUpdate(fromGameExit = false): Promise<void> {
  if (!stagedUpdate || isApplyingUpdate) return;
  if (!fs.existsSync(stagedUpdate.filePath)) {
    stagedUpdate = null;
    stopGameExitWatcher();
    return;
  }

  const mcRunning = await isAnyMinecraftRunning();
  if (mcRunning) {
    startGameExitWatcher();
    setStatus({
      phase: 'waiting-for-game-exit',
      latestVersion: stagedUpdate.version,
      progressPercent: 100,
      minecraftRunning: true,
      releaseUrl: stagedUpdate.releaseUrl,
      assetName: stagedUpdate.assetName,
      assetDownloadUrl: stagedUpdate.assetDownloadUrl,
      message: `Ember Client v${stagedUpdate.version} is downloaded and ready — will update and restart automatically when you close Minecraft.`,
      error: undefined,
    });
    return;
  }

  isApplyingUpdate = true;
  stopGameExitWatcher();
  const target = stagedUpdate;

  setStatus({
    phase: 'installing',
    latestVersion: target.version,
    progressPercent: 100,
    minecraftRunning: false,
    releaseUrl: target.releaseUrl,
    assetName: target.assetName,
    assetDownloadUrl: target.assetDownloadUrl,
    message: `Updating Ember Client to v${target.version} and restarting...`,
    error: undefined,
  });

  // Brief grace period so the user sees the update status (and if Minecraft just closed,
  // gives it a moment to finish saving worlds/configs) before we re-verify and restart.
  const delayMs = fromGameExit ? 1600 : 1200;
  await new Promise((r) => setTimeout(r, delayMs));

  // Re-check right before restarting in case the user clicked Play during the grace delay
  const startedPlayingAgain = await isAnyMinecraftRunning();
  if (startedPlayingAgain) {
    isApplyingUpdate = false;
    startGameExitWatcher();
    setStatus({
      phase: 'waiting-for-game-exit',
      latestVersion: target.version,
      progressPercent: 100,
      minecraftRunning: true,
      releaseUrl: target.releaseUrl,
      assetName: target.assetName,
      assetDownloadUrl: target.assetDownloadUrl,
      message: `Ember Client v${target.version} is ready — will update and restart automatically when you close Minecraft.`,
      error: undefined,
    });
    return;
  }

  try {
    executeSilentInstallAndRestart(target);
  } catch (err) {
    isApplyingUpdate = false;
    const msg = err instanceof Error ? err.message : String(err);
    appendLauncherLog(`Silent auto-update apply failed: ${msg}`);
    setStatus({
      phase: 'error',
      latestVersion: target.version,
      message: `Failed to apply Ember Client v${target.version}: ${msg}`,
      error: msg,
    });
  }
}

async function runAutomaticCheckAndStage(silent: boolean): Promise<AppUpdateInfo> {
  // If we already downloaded a staged update and are waiting for Minecraft to close,
  // just check if Minecraft exited instead of re-downloading.
  if (stagedUpdate && fs.existsSync(stagedUpdate.filePath)) {
    const info = await checkForAppUpdates();
    if (!info.error && info.latestVersion === stagedUpdate.version) {
      await tryApplyStagedUpdate(false);
      return info;
    }
    if (!info.error && info.latestVersion && info.latestVersion !== stagedUpdate.version) {
      // A newer version came out while waiting; replace staged update
      try {
        fs.unlinkSync(stagedUpdate.filePath);
      } catch {
        // ignore cleanup error
      }
      stagedUpdate = null;
    }
  }

  if (!silent) {
    setStatus({
      phase: 'checking',
      progressPercent: 0,
      message: 'Checking GitHub Releases for Ember Client updates...',
      error: undefined,
    });
  }

  const info = await checkForAppUpdates();
  const mcRunning = await isAnyMinecraftRunning();

  if (info.error) {
    if (!silent) {
      setStatus({
        phase: 'error',
        latestVersion: null,
        progressPercent: 0,
        minecraftRunning: mcRunning,
        checkedAt: info.checkedAt,
        releaseUrl: info.releaseUrl,
        assetName: null,
        assetDownloadUrl: null,
        message: `Could not check for updates: ${info.error}`,
        error: info.error,
      });
    }
    return info;
  }

  if (!info.updateAvailable || !info.latestVersion) {
    clearUpdateAttemptRecord();
    setStatus({
      phase: 'up-to-date',
      latestVersion: info.latestVersion,
      progressPercent: 0,
      minecraftRunning: mcRunning,
      checkedAt: info.checkedAt,
      releaseUrl: info.releaseUrl,
      assetName: info.assetName,
      assetDownloadUrl: info.assetDownloadUrl,
      message: info.latestVersion
        ? `Ember Client is up to date (v${info.latestVersion}).`
        : 'No GitHub Releases published yet.',
      error: undefined,
    });
    return info;
  }

  const installKind = detectInstallKind();
  if (
    installKind === 'dev-or-manual' ||
    !info.assetDownloadUrl ||
    !info.assetName ||
    (silent && hasExceededAutoAttempts(info.latestVersion))
  ) {
    const loopPaused = silent && hasExceededAutoAttempts(info.latestVersion);
    if (loopPaused) {
      appendLauncherLog(
        `Paused automatic retry for v${info.latestVersion} after ${MAX_AUTO_ATTEMPTS_PER_VERSION} attempts to prevent an update loop.`
      );
    }
    setStatus({
      phase: 'available-manual',
      latestVersion: info.latestVersion,
      progressPercent: 0,
      minecraftRunning: mcRunning,
      checkedAt: info.checkedAt,
      releaseUrl: info.releaseUrl,
      assetName: info.assetName,
      assetDownloadUrl: info.assetDownloadUrl,
      message: loopPaused
        ? `Auto-update to v${info.latestVersion} paused after retrying — click Download Release to install manually.`
        : `Ember Client v${info.latestVersion} is available on GitHub Releases.`,
      error: undefined,
    });
    return info;
  }

  // Packaged app (Windows Setup install, Windows Portable, or Linux AppImage):
  // Download silently in the background with ZERO manual input!
  const destPath = resolveStageDestination(installKind, info.latestVersion, info.assetName);
  appendLauncherLog(
    `Auto-updater found Ember Client v${info.latestVersion}. Downloading ${info.assetName} silently...`
  );

  setStatus({
    phase: 'downloading',
    latestVersion: info.latestVersion,
    progressPercent: 0,
    minecraftRunning: mcRunning,
    checkedAt: info.checkedAt,
    releaseUrl: info.releaseUrl,
    assetName: info.assetName,
    assetDownloadUrl: info.assetDownloadUrl,
    message: `Downloading Ember Client v${info.latestVersion} update in the background...`,
    error: undefined,
  });

  try {
    // If GitHub didn't supply a SHA-256 digest, remove any existing temp file so we never
    // reuse a potentially corrupt cached installer by file size alone.
    if (!info.assetSha256 && fs.existsSync(destPath)) {
      try {
        fs.unlinkSync(destPath);
      } catch {
        // ignore
      }
    }

    await downloadFileVerified({
      url: info.assetDownloadUrl,
      destination: destPath,
      size: info.assetSize > 0 ? info.assetSize : undefined,
      sha256: info.assetSha256 ?? undefined,
      onProgress: (downloaded, total) => {
        const pct = total > 0 ? Math.min(99, Math.round((downloaded / total) * 100)) : 0;
        setStatus({
          phase: 'downloading',
          latestVersion: info.latestVersion,
          progressPercent: pct,
          releaseUrl: info.releaseUrl,
          assetName: info.assetName,
          assetDownloadUrl: info.assetDownloadUrl,
          message:
            pct > 0
              ? `Downloading Ember Client v${info.latestVersion} update (${pct}%)...`
              : `Downloading Ember Client v${info.latestVersion} update...`,
          error: undefined,
        });
      },
    });

    stagedUpdate = {
      version: info.latestVersion,
      assetName: info.assetName,
      assetDownloadUrl: info.assetDownloadUrl,
      releaseUrl: info.releaseUrl,
      filePath: destPath,
      installKind,
    };

    appendLauncherLog(`Downloaded Ember Client v${info.latestVersion} update to ${destPath}.`);
    await tryApplyStagedUpdate(false);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    appendLauncherLog(`Auto-update download failed: ${msg}`);
    setStatus({
      phase: 'error',
      latestVersion: info.latestVersion,
      progressPercent: 0,
      checkedAt: info.checkedAt,
      releaseUrl: info.releaseUrl,
      assetName: info.assetName,
      assetDownloadUrl: info.assetDownloadUrl,
      message: `Update v${info.latestVersion} download failed: ${msg}`,
      error: msg,
    });
  }

  return info;
}

export function triggerUpdateCheck(silent = false): Promise<AppUpdateInfo> {
  if (activeCheckOrDownload) {
    return activeCheckOrDownload;
  }
  activeCheckOrDownload = runAutomaticCheckAndStage(silent).finally(() => {
    activeCheckOrDownload = null;
  });
  return activeCheckOrDownload;
}

function cleanupOldTempUpdaters(): void {
  try {
    const tmp = os.tmpdir();
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const name of fs.readdirSync(tmp)) {
      if (name.startsWith('ember-self-update-') || name.startsWith('ember-update-v')) {
        const full = path.join(tmp, name);
        try {
          if (fs.statSync(full).mtimeMs < cutoff) {
            fs.unlinkSync(full);
          }
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore
  }
}

/**
 * Starts the automatic background update manager in the Electron main process.
 * - Checks for updates on startup (after 3s) and every 15 minutes.
 * - Silently downloads & installs with zero user input when Minecraft is not running.
 * - If Minecraft (Java or Bedrock) is running, waits and automatically updates + restarts
 *   as soon as the user closes Minecraft.
 */
export function startAutoUpdateManager(onStatus: (status: AutoUpdateStatus) => void): void {
  statusListener = onStatus;
  if (managerStarted) return;
  managerStarted = true;

  currentStatus = {
    ...currentStatus,
    currentVersion: app.getVersion(),
  };

  cleanupOldTempUpdaters();

  // Immediately react when any Ember Client Java Minecraft process closes
  onActiveLaunchesChanged((runningCount) => {
    if (runningCount === 0 && stagedUpdate) {
      void tryApplyStagedUpdate(true);
    }
  });

  // Initial silent check shortly after launch
  setTimeout(() => {
    void triggerUpdateCheck(true);
  }, 3000);

  // Periodic background check while launcher stays open
  periodicCheckTimer = setInterval(() => {
    void triggerUpdateCheck(true);
  }, CHECK_INTERVAL_MS);
}

export function stopAutoUpdateManager(): void {
  stopGameExitWatcher();
  if (periodicCheckTimer) {
    clearInterval(periodicCheckTimer);
    periodicCheckTimer = null;
  }
}

/**
 * Direct update trigger (used for manual fallback in dev mode or retry from UI).
 * Respects Minecraft running state and installs silently with no setup wizard in packaged builds.
 */
export async function downloadAndInstallAppUpdate(
  downloadUrl: string,
  assetName: string
): Promise<{ mode: 'restarting' | 'waiting' | 'downloaded'; filePath: string; message: string }> {
  appendLauncherLog(`Downloading Ember Client update: ${assetName}`);
  const installKind = detectInstallKind();

  if (installKind !== 'dev-or-manual') {
    const targetVersion = currentStatus.latestVersion ?? 'latest';
    const previouslyFailedAuto = hasExceededAutoAttempts(targetVersion);
    clearUpdateAttemptRecord();
    const destPath = resolveStageDestination(installKind, targetVersion, assetName);
    setStatus({
      phase: 'downloading',
      latestVersion: currentStatus.latestVersion,
      progressPercent: 0,
      assetName,
      assetDownloadUrl: downloadUrl,
      message: `Downloading Ember Client update (${assetName})...`,
      error: undefined,
    });

    // Remove any stale staged file before manual download so we always fetch fresh/verified bytes
    if (!lastKnownAssetSha256 && fs.existsSync(destPath)) {
      try {
        fs.unlinkSync(destPath);
      } catch {
        // ignore
      }
    }

    await downloadFileVerified({
      url: downloadUrl,
      destination: destPath,
      size: lastKnownAssetSize > 0 ? lastKnownAssetSize : undefined,
      sha256: lastKnownAssetSha256 ?? undefined,
      onProgress: (downloaded, total) => {
        const pct = total > 0 ? Math.min(99, Math.round((downloaded / total) * 100)) : 0;
        setStatus({
          phase: 'downloading',
          progressPercent: pct,
          message:
            pct > 0
              ? `Downloading Ember Client update (${pct}%)...`
              : `Downloading Ember Client update...`,
        });
      },
    });

    const mcRunning = await isAnyMinecraftRunning();

    // If silent auto-update previously failed on Windows Setup and Minecraft is NOT running,
    // launch the installer UI interactively (with cwd=%TEMP% so no install folder lock is held).
    if (previouslyFailedAuto && installKind === 'windows-installed' && !mcRunning) {
      spawn(destPath, [], {
        cwd: os.tmpdir(),
        detached: true,
        stdio: 'ignore',
      }).unref();
      quitPromptlyForUpdate();
      return {
        mode: 'restarting',
        filePath: destPath,
        message: 'Launching Ember Client installer...',
      };
    }

    stagedUpdate = {
      version: targetVersion,
      assetName,
      assetDownloadUrl: downloadUrl,
      releaseUrl: currentStatus.releaseUrl || RELEASES_WEB,
      filePath: destPath,
      installKind,
    };

    void tryApplyStagedUpdate(false);

    if (mcRunning) {
      return {
        mode: 'waiting',
        filePath: destPath,
        message:
          'Update downloaded! Ember Client will automatically update and restart as soon as you close Minecraft.',
      };
    }

    return {
      mode: 'restarting',
      filePath: destPath,
      message: 'Update downloaded! Silently updating and restarting Ember Client...',
    };
  }

  // Dev mode fallback -> download cleanly into Downloads folder
  const downloadsDir = app.getPath('downloads');
  const destPath = path.join(downloadsDir, assetName);
  await downloadFileVerified({ url: downloadUrl, destination: destPath });
  if (process.platform === 'linux' && destPath.toLowerCase().endsWith('.appimage')) {
    fs.chmodSync(destPath, 0o755);
  }
  shell.showItemInFolder(destPath);
  return {
    mode: 'downloaded',
    filePath: destPath,
    message: `Downloaded ${assetName} to your Downloads folder.`,
  };
}
