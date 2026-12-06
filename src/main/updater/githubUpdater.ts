import { app, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AppUpdateInfo } from '../../shared/types';
import { downloadFileVerified } from '../launch/downloader';
import { appendLauncherLog } from '../storage';

const GITHUB_OWNER = 'itzgraytop';
const GITHUB_REPO = 'Ember-Client';
const RELEASES_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const RELEASES_WEB = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;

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
      }>;
    };

    const latestVersion = (release.tag_name ?? '').replace(/^v/i, '') || null;
    const assets = release.assets ?? [];

    let matchedAsset: { name: string; browser_download_url: string; size: number } | undefined;
    if (process.platform === 'win32') {
      const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
      const isInstalledExe = app.isPackaged && !isPortable;
      if (isInstalledExe) {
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

/**
 * Downloads the latest Windows .exe or Linux .AppImage from GitHub Releases and either
 * swaps & relaunches in-place (when running as a portable .exe or AppImage) or saves
 * cleanly to Downloads and reveals it to the user.
 */
export async function downloadAndInstallAppUpdate(
  downloadUrl: string,
  assetName: string
): Promise<{ mode: 'restarting' | 'downloaded'; filePath: string; message: string }> {
  appendLauncherLog(`Downloading Ember Client update: ${assetName}`);

  // Case 1: Windows portable .exe in-place swap & relaunch
  const portableExe = process.env.PORTABLE_EXECUTABLE_FILE;
  if (process.platform === 'win32' && portableExe && fs.existsSync(portableExe)) {
    const stagedPath = `${portableExe}.update`;
    await downloadFileVerified({ url: downloadUrl, destination: stagedPath });

    const helperBat = path.join(os.tmpdir(), `ember-self-update-${Date.now()}.bat`);
    const batContent = [
      '@echo off',
      'timeout /t 2 /nobreak >nul',
      `move /y "${stagedPath}" "${portableExe}" >nul`,
      `start "" "${portableExe}"`,
      'del "%~f0"',
    ].join('\r\n');
    fs.writeFileSync(helperBat, batContent, 'utf-8');

    spawn('cmd.exe', ['/c', helperBat], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();

    setTimeout(() => app.quit(), 400);
    return {
      mode: 'restarting',
      filePath: portableExe,
      message: 'Update downloaded! Restarting into the new version of Ember Client...',
    };
  }

  // Case 1b: Windows Setup Installer (.exe) upgrade
  if (
    process.platform === 'win32' &&
    app.isPackaged &&
    !portableExe &&
    assetName.toLowerCase().includes('setup')
  ) {
    const installerPath = path.join(os.tmpdir(), assetName);
    await downloadFileVerified({ url: downloadUrl, destination: installerPath });
    spawn(installerPath, [], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.quit(), 400);
    return {
      mode: 'restarting',
      filePath: installerPath,
      message: 'Setup installer downloaded! Launching Ember Client Setup to complete the update...',
    };
  }

  // Case 2: Linux AppImage in-place swap & relaunch
  const appImagePath = process.env.APPIMAGE;
  if (process.platform === 'linux' && appImagePath && fs.existsSync(appImagePath)) {
    const stagedPath = `${appImagePath}.update`;
    await downloadFileVerified({ url: downloadUrl, destination: stagedPath });
    fs.chmodSync(stagedPath, 0o755);
    fs.renameSync(stagedPath, appImagePath);

    spawn(appImagePath, [], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.quit(), 400);
    return {
      mode: 'restarting',
      filePath: appImagePath,
      message: 'Update downloaded! Restarting into the new Ember Client AppImage...',
    };
  }

  // Case 3: Dev mode or non-portable run -> download cleanly into Downloads folder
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
