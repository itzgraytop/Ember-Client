import { app, BrowserWindow, dialog, ipcMain, nativeImage, shell } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AppMode,
  ContentProviderId,
  ContentSearchParams,
  CosmeticCategory,
  EmberClientConfig,
  InstallReviewPlan,
  LauncherSettings,
  LoaderType,
  SystemInfo,
} from '../shared/types';
import {
  appendLauncherLog,
  getAppPaths,
  getEffectiveBackendUrl,
  isStudioAdminTokenConfigured,
  loadLauncherSettings,
  saveLauncherSettings,
  setStudioAdminToken,
} from './storage';
import {
  cancelDeviceCodeSignIn,
  completeMicrosoftDeviceCodeSignIn,
  listAccounts,
  removeAccount,
  setActiveAccount,
  signInWithMicrosoftBrowser,
  startMicrosoftDeviceCodeSignIn,
} from './auth/microsoftAuth';
import { fetchPlayerSkinDataUrl } from './auth/skinService';
import {
  discoverJavaRuntimes,
  inspectJavaExecutable,
  installManagedJavaRuntime,
} from './java/javaManager';
import {
  fetchMinecraftVersions,
  getLoaderSupportForMinecraft,
} from './loaders/loaderRegistry';
import {
  createFolder,
  createProfile,
  createProfileBackup,
  deleteFolder,
  deleteProfile,
  duplicateProfile,
  ensureDefaultProfilesExist,
  getProfileById,
  getProfileEmberConfig,
  importExistingInstanceFolder,
  listFolders,
  listProfiles,
  removeInstalledContent,
  renameFolder,
  reorderProfiles,
  saveProfileEmberConfig,
  toggleInstalledContent,
  updateProfile,
  type CreateProfileInput,
  type UpdateProfileInput,
} from './profiles/profileManager';
import {
  buildInstallReviewPlan,
  cancelDownloadTask,
  checkProfileContentUpdates,
  executeContentInstall,
  getAllProviderStatuses,
  getProjectVersions,
  importModpackArchive,
  searchCatalog,
  updateInstalledContentItem,
} from './catalog/catalogRegistry';
import { isCurseForgeConfigured, setCurseForgeApiKey } from './catalog/curseforgeProvider';
import {
  assignCapeToUser,
  deleteCape,
  getCapeServiceState,
  lookupMinecraftPlayer,
  setCapeOptIn,
  uploadCape,
} from './capes/capeService';
import {
  copyZipIntoImportsFolder,
  createCosmeticCategory,
  createCosmeticRarity,
  createStoreItem,
  deleteCosmeticCategory,
  deleteCosmeticRarity,
  deleteStoreItem,
  equipCosmeticItem,
  fetchRemoteSyncRevision,
  getCosmeticImportsDir,
  getStoreState,
  grantItemToPlayer,
  purchaseOrClaimStoreItem,
  resetCosmeticDefaults,
  revokeItemFromPlayer,
  scanCosmeticImportZips,
  setCosmeticsOptIn,
  updateStoreItem,
  type CreateStoreItemInput,
  type UpdateStoreItemInput,
} from './cosmetics/cosmeticsService';
import {
  deleteLibraryModel,
  getBlockbenchAppStatus,
  importBbmodelTextToLibrary,
  importManualFilesToLibrary,
  importPackageBufferToLibrary,
  importPackageFileToLibrary,
  launchBlockbenchDesktop,
  listLibraryModels,
  renameLibraryModel,
  resolveBlockbenchPluginPath,
  startBlockbenchBridge,
  stopBlockbenchBridge,
  syncReplacedModelToLinkedItems,
  updateLibraryModelMetadata,
} from './cosmetics/modelLibraryService';
import {
  getRunningProfileIds,
  launchProfile,
  stopOrCancelLaunch,
} from './launch/gameLauncher';
import {
  ensureEmberModForProfile,
  getProfileEmberModStatus,
  getSupportedEmberModMatrix,
} from './mod/emberModManager';
import {
  backupBedrockWorld,
  createBedrockProfile,
  deleteBedrockProfile,
  detectBedrockInstallation,
  launchBedrockProfile,
  listBedrockProfiles,
  openMicrosoftStoreForBedrock,
} from './bedrock/bedrockManager';
import {
  downloadAndInstallAppUpdate,
  getAutoUpdateStatus,
  startAutoUpdateManager,
  stopAutoUpdateManager,
  triggerUpdateCheck,
} from './updater/githubUpdater';
import {
  createGroupChannel,
  deleteChannelMessage,
  getChannelMessages,
  getSocialState,
  openDmChannel,
  removeFriend,
  respondFriendRequest,
  sendChannelMessage,
  sendFriendRequest,
  sendSocialHeartbeat,
  sendTypingIndicator,
  setMessagePinned,
  toggleMessageReaction,
  updateGroupMember,
} from './social/socialService';

app.setName('Ember Client');

const windowsByMode = new Map<AppMode, BrowserWindow>();
const modeByWebContentsId = new Map<number, AppMode>();
const studioUnlockedWebContents = new Set<number>();

// SHA-256 digest of the Owner Studio unlock password
const STUDIO_PASSWORD_HASH_HEX =
  'd307ffe7aa53b5f8a5454c3e7a7545f5ab7e68feaee4c8442a1c6713c2b914cf';

function verifyStudioPassword(candidate: string): boolean {
  const actual = crypto.createHash('sha256').update(candidate).digest();
  const expected = Buffer.from(STUDIO_PASSWORD_HASH_HEX, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function parseModeFromArgv(_argv: string[], _execPathOverride?: string): AppMode {
  // Unified single Ember Client desktop application
  return 'client';
}

function resolveBrandingPath(fileName: string): string {
  const candidates = [
    path.resolve(__dirname, '../../assets/branding', fileName),
    path.resolve(process.cwd(), 'assets/branding', fileName),
    path.resolve(process.resourcesPath ?? '', 'assets/branding', fileName),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

function getAppIconPath(): string {
  return process.platform === 'win32'
    ? resolveBrandingPath('icon.ico')
    : resolveBrandingPath('icon-256.png');
}

function getOrCreateAppWindow(mode: AppMode): BrowserWindow {
  const existing = windowsByMode.get(mode);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    return existing;
  }

  const iconPath = getAppIconPath();
  const icon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined;

  const win = new BrowserWindow({
    width: mode === 'studio' ? 1320 : 1280,
    height: mode === 'studio' ? 850 : 820,
    minWidth: 980,
    minHeight: 660,
    title: mode === 'studio' ? 'Ember Client Studio — Owner Console' : 'Ember Client',
    backgroundColor: '#090708',
    frame: false,
    icon,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const webContentsId = win.webContents.id;
  windowsByMode.set(mode, win);
  modeByWebContentsId.set(webContentsId, mode);

  win.once('ready-to-show', () => {
    win.show();
  });

  win.on('maximize', () => {
    if (!win.isDestroyed()) win.webContents.send('window:maximized', true);
  });
  win.on('unmaximize', () => {
    if (!win.isDestroyed()) win.webContents.send('window:maximized', false);
  });
  win.on('closed', () => {
    windowsByMode.delete(mode);
    modeByWebContentsId.delete(webContentsId);
    studioUnlockedWebContents.delete(webContentsId);
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const isDev = Boolean(process.env.VITE_DEV_SERVER_URL) || !app.isPackaged;
  const distIndex = path.resolve(__dirname, '../../dist-renderer/index.html');

  if (process.env.VITE_DEV_SERVER_URL) {
    void win.loadURL(`${process.env.VITE_DEV_SERVER_URL}?mode=${mode}`);
  } else if (isDev && !fs.existsSync(distIndex)) {
    void win.loadURL(`http://localhost:5173?mode=${mode}`);
  } else {
    void win.loadFile(distIndex, { query: { mode } });
  }

  return win;
}

function broadcastToAll(channel: string, payload: unknown): void {
  for (const win of windowsByMode.values()) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}

function assertStudioCaller(sender: Electron.WebContents): void {
  if (!studioUnlockedWebContents.has(sender.id)) {
    throw new Error('Owner Studio is locked. Enter the password in the Studio Password tab first.');
  }
}

function registerIpcHandlers(): void {
  // ---------- Window Controls (per-window) ----------
  ipcMain.handle('window:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
  ipcMain.handle('window:toggleMaximize', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return false;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return win.isMaximized();
  });
  ipcMain.handle('window:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close());
  ipcMain.handle('window:isMaximized', (e) => BrowserWindow.fromWebContents(e.sender)?.isMaximized() ?? false);

  // ---------- System & Branding ----------
  ipcMain.handle('system:info', (e): SystemInfo => {
    const appMode = modeByWebContentsId.get(e.sender.id) ?? 'client';
    const emberJarExists =
      fs.existsSync(path.resolve(process.cwd(), 'ember-mod/build/libs/ember-client-mod-0.1.0.jar')) ||
      fs.existsSync(path.resolve(process.resourcesPath ?? '', 'ember-mod/ember-client-mod-0.1.0.jar'));
    return {
      appMode,
      platform: process.platform,
      arch: os.arch(),
      totalMemoryMb: Math.round(os.totalmem() / (1024 * 1024)),
      freeMemoryMb: Math.round(os.freemem() / (1024 * 1024)),
      appVersion: app.getVersion(),
      dataDir: getAppPaths().root,
      emberModJarBuilt: emberJarExists,
    };
  });

  ipcMain.handle('branding:logoDataUrl', (): string | null => {
    const pngPath = resolveBrandingPath('icon-256.png');
    if (!fs.existsSync(pngPath)) return null;
    const b64 = fs.readFileSync(pngPath).toString('base64');
    return `data:image/png;base64,${b64}`;
  });

  ipcMain.handle('shell:openExternal', async (_e, url: string) => {
    if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('shell:openPath', async (_e, targetPath: string) => {
    if (typeof targetPath === 'string' && fs.existsSync(targetPath)) {
      await shell.openPath(targetPath);
    }
  });

  // ---------- Settings & Secrets ----------
  ipcMain.handle('settings:get', () => loadLauncherSettings());
  ipcMain.handle('settings:save', (_e, next: LauncherSettings) => {
    const saved = saveLauncherSettings(next);
    broadcastToAll('store:updated', true);
    broadcastToAll('social:event', { event: 'social:updated', type: 'settings_changed' });
    restartLiveEventStream();
    return saved;
  });
  ipcMain.handle('secrets:curseforgeStatus', () => ({ configured: isCurseForgeConfigured() }));
  ipcMain.handle('secrets:setCurseForgeKey', (_e, apiKey: string) => {
    setCurseForgeApiKey(apiKey);
    return { configured: isCurseForgeConfigured() };
  });
  ipcMain.handle('secrets:studioTokenStatus', (e) => {
    assertStudioCaller(e.sender);
    return { configured: isStudioAdminTokenConfigured() };
  });
  ipcMain.handle('secrets:setStudioAdminToken', (e, token: string) => {
    assertStudioCaller(e.sender);
    setStudioAdminToken(token);
    return { configured: isStudioAdminTokenConfigured() };
  });

  // ---------- Owner Studio Password Gate ----------
  ipcMain.handle('studio:status', (e) => ({
    unlocked: studioUnlockedWebContents.has(e.sender.id),
  }));
  ipcMain.handle('studio:unlock', (e, password: string) => {
    if (typeof password === 'string' && verifyStudioPassword(password)) {
      studioUnlockedWebContents.add(e.sender.id);
      startBlockbenchBridge((imported) => {
        broadcastToAll('models:updated', { importedId: imported.id, importedName: imported.name });
      });
      return { unlocked: true };
    }
    return { unlocked: false, error: 'Incorrect Studio password.' };
  });
  ipcMain.handle('studio:lock', (e) => {
    studioUnlockedWebContents.delete(e.sender.id);
    if (studioUnlockedWebContents.size === 0) {
      stopBlockbenchBridge();
    }
    return { unlocked: false };
  });

  // ---------- Accounts (Official Microsoft OAuth) ----------
  ipcMain.handle('accounts:list', () => listAccounts());
  ipcMain.handle('accounts:signInBrowser', (e) =>
    signInWithMicrosoftBrowser(BrowserWindow.fromWebContents(e.sender))
  );
  ipcMain.handle('accounts:startDeviceCode', () => startMicrosoftDeviceCodeSignIn());
  ipcMain.handle('accounts:completeDeviceCode', () => completeMicrosoftDeviceCodeSignIn());
  ipcMain.handle('accounts:cancelDeviceCode', () => {
    cancelDeviceCodeSignIn();
    return true;
  });
  ipcMain.handle('accounts:setActive', (_e, id: string) => setActiveAccount(id));
  ipcMain.handle('accounts:remove', (_e, id: string) => removeAccount(id));
  ipcMain.handle('accounts:getSkin', (_e, uuidOrUsername: string, knownSkinUrl?: string) =>
    fetchPlayerSkinDataUrl(uuidOrUsername, knownSkinUrl)
  );

  // ---------- Java Runtimes ----------
  ipcMain.handle('java:discover', () => discoverJavaRuntimes());
  ipcMain.handle('java:installManaged', async (_e, major: number) =>
    installManagedJavaRuntime(major, (message, percent) => {
      broadcastToAll('download:progress', {
        taskId: `java-${major}`,
        label: `Eclipse Temurin Java ${major}`,
        stage: message,
        completed: percent,
        total: 100,
        percent,
        status: percent >= 100 ? 'completed' : 'running',
      });
    })
  );
  ipcMain.handle('java:pickExecutable', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const res = await dialog.showOpenDialog(win!, {
      title: 'Select Java Executable',
      filters: process.platform === 'win32' ? [{ name: 'Java Executable', extensions: ['exe'] }] : [],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const inspected = await inspectJavaExecutable(res.filePaths[0], false);
    if (!inspected) {
      throw new Error('The selected file is not a valid Java runtime executable.');
    }
    return inspected;
  });

  // ---------- Versions & Loaders ----------
  ipcMain.handle('versions:listMinecraft', () => fetchMinecraftVersions());
  ipcMain.handle('versions:loaderSupport', (_e, mcVersion: string) =>
    getLoaderSupportForMinecraft(mcVersion)
  );

  // ---------- Profiles & Folders ----------
  ipcMain.handle('folders:list', () => listFolders());
  ipcMain.handle('folders:create', (_e, name: string, color?: string) => createFolder(name, color));
  ipcMain.handle('folders:rename', (_e, id: string, name: string, color?: string) =>
    renameFolder(id, name, color)
  );
  ipcMain.handle('folders:delete', (_e, id: string) => deleteFolder(id));

  ipcMain.handle('profiles:list', () => {
    ensureDefaultProfilesExist();
    return listProfiles();
  });
  ipcMain.handle('profiles:create', (_e, input: CreateProfileInput) => createProfile(input));
  ipcMain.handle('profiles:update', (_e, input: UpdateProfileInput) => updateProfile(input));
  ipcMain.handle('profiles:duplicate', (_e, id: string) => duplicateProfile(id));
  ipcMain.handle('profiles:delete', (_e, id: string, deleteFiles = true) =>
    deleteProfile(id, deleteFiles)
  );
  ipcMain.handle('profiles:reorder', (_e, orderedIds: string[]) => reorderProfiles(orderedIds));
  ipcMain.handle('profiles:toggleContent', (_e, profileId: string, itemId: string) =>
    toggleInstalledContent(profileId, itemId)
  );
  ipcMain.handle('profiles:removeContent', (_e, profileId: string, itemId: string) =>
    removeInstalledContent(profileId, itemId)
  );
  ipcMain.handle('profiles:checkUpdates', (_e, profileId: string) =>
    checkProfileContentUpdates(profileId)
  );
  ipcMain.handle('profiles:updateContentItem', (_e, profileId: string, itemId: string) =>
    updateInstalledContentItem(profileId, itemId, (evt) =>
      broadcastToAll('download:progress', evt)
    )
  );
  ipcMain.handle('profiles:backup', async (e, profileId: string, askLocation = false) => {
    if (askLocation) {
      const win = BrowserWindow.fromWebContents(e.sender);
      const profile = getProfileById(profileId);
      const res = await dialog.showSaveDialog(win!, {
        title: 'Export Ember Client Profile Backup',
        defaultPath: `${profile?.name ?? 'profile'}-backup.zip`,
        filters: [{ name: 'Ember Profile Backup', extensions: ['zip'] }],
      });
      if (res.canceled || !res.filePath) return null;
      return createProfileBackup(profileId, res.filePath);
    }
    return createProfileBackup(profileId);
  });

  ipcMain.handle('profiles:pickImportArchive', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const res = await dialog.showOpenDialog(win!, {
      title: 'Import Modpack or Ember Backup Archive',
      filters: [{ name: 'Modpack / Backup Archives', extensions: ['mrpack', 'zip'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return importModpackArchive(res.filePaths[0], undefined, (evt) =>
      broadcastToAll('download:progress', evt)
    );
  });

  ipcMain.handle(
    'profiles:importInstanceFolder',
    async (e, name: string, mcVersion: string, loader: LoaderType, loaderVersion: string | null) => {
      const win = BrowserWindow.fromWebContents(e.sender);
      const res = await dialog.showOpenDialog(win!, {
        title: 'Select Existing Minecraft Instance Folder',
        properties: ['openDirectory'],
      });
      if (res.canceled || !res.filePaths[0]) return null;
      return importExistingInstanceFolder(res.filePaths[0], name, mcVersion, loader, loaderVersion);
    }
  );

  ipcMain.handle('profiles:pickImageDataUrl', async (e, title: string) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const res = await dialog.showOpenDialog(win!, {
      title,
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const filePath = res.filePaths[0];
    const stat = fs.statSync(filePath);
    if (stat.size > 4 * 1024 * 1024) {
      throw new Error('Selected image is larger than 4 MB. Please choose a smaller image.');
    }
    const ext = path.extname(filePath).slice(1).toLowerCase();
    const mime = ext === 'jpg' ? 'jpeg' : ext;
    const b64 = fs.readFileSync(filePath).toString('base64');
    return `data:image/${mime};base64,${b64}`;
  });

  // ---------- Per-Profile Ember Client In-Game Config & Managed Mod ----------
  ipcMain.handle('emberConfig:get', (_e, profileId: string) => getProfileEmberConfig(profileId));
  ipcMain.handle('emberConfig:save', (_e, profileId: string, config: EmberClientConfig) =>
    saveProfileEmberConfig(profileId, config)
  );
  ipcMain.handle('emberMod:matrix', () => getSupportedEmberModMatrix());
  ipcMain.handle('emberMod:status', (_e, profileId: string) => {
    const profile = getProfileById(profileId);
    if (!profile) throw new Error('Profile not found.');
    return getProfileEmberModStatus(profile);
  });
  ipcMain.handle('emberMod:ensure', async (_e, profileId: string) => {
    const profile = getProfileById(profileId);
    if (!profile) throw new Error('Profile not found.');
    return ensureEmberModForProfile(profile);
  });
  ipcMain.handle('emberMod:repair', async (_e, profileId: string) => {
    const profile = getProfileById(profileId);
    if (!profile) throw new Error('Profile not found.');
    return ensureEmberModForProfile(profile, { forceRepair: true });
  });

  // ---------- Mods & Modpacks Catalog ----------
  ipcMain.handle('catalog:providerStatuses', () => getAllProviderStatuses());
  ipcMain.handle('catalog:search', (_e, params: ContentSearchParams) => searchCatalog(params));
  ipcMain.handle(
    'catalog:versions',
    (_e, provider: ContentProviderId, projectId: string, gameVersion?: string, loader?: LoaderType) =>
      getProjectVersions(provider, projectId, gameVersion, loader)
  );
  ipcMain.handle(
    'catalog:reviewInstall',
    (_e, profileId: string, target: InstallReviewPlan['target'], selectedVersion?: InstallReviewPlan['version']) =>
      buildInstallReviewPlan(profileId, target, selectedVersion)
  );
  ipcMain.handle('catalog:install', (_e, plan: InstallReviewPlan) =>
    executeContentInstall(plan, (evt) => broadcastToAll('download:progress', evt))
  );
  ipcMain.handle('catalog:cancelDownload', (_e, taskId: string) => cancelDownloadTask(taskId));

  // ---------- Custom Capes (Direct Assignment) ----------
  ipcMain.handle('capes:getState', () => getCapeServiceState());
  ipcMain.handle('capes:upload', async (e, name: string, base64Png: string, actor: string) => {
    assertStudioCaller(e.sender);
    const res = await uploadCape(name, base64Png, actor);
    broadcastToAll('store:updated', true);
    return res;
  });
  ipcMain.handle('capes:delete', async (e, capeId: string, actor: string) => {
    assertStudioCaller(e.sender);
    await deleteCape(capeId, actor);
    broadcastToAll('store:updated', true);
  });
  ipcMain.handle('capes:lookupPlayer', (_e, query: string) => lookupMinecraftPlayer(query));
  ipcMain.handle(
    'capes:assign',
    async (e, params: { uuid: string; username: string; capeId: string | null; actor: string }) => {
      if (params.capeId !== null) {
        assertStudioCaller(e.sender);
      }
      const res = await assignCapeToUser(params);
      broadcastToAll('store:updated', true);
      return res;
    }
  );
  ipcMain.handle(
    'capes:setOptIn',
    async (_e, params: { uuid: string; username: string; optedIn: boolean; actor: string }) => {
      const res = await setCapeOptIn(params);
      broadcastToAll('store:updated', true);
      return res;
    }
  );

  // ---------- Cosmetics Store (Client) & Owner Studio ----------
  ipcMain.handle('store:getState', async () => {
    const st = await getStoreState();
    const effectiveSync =
      st.mode === 'local-dev'
        ? 'local-dev'
        : !st.connected
          ? 'disconnected'
          : sseConnectionState === 'reconnecting'
            ? 'reconnecting'
            : 'connected';
    return { ...st, liveSyncState: effectiveSync };
  });
  ipcMain.handle('store:syncNow', async () => {
    const st = await getStoreState();
    const effectiveSync =
      st.mode === 'local-dev'
        ? 'local-dev'
        : !st.connected
          ? 'disconnected'
          : sseConnectionState === 'reconnecting'
            ? 'reconnecting'
            : 'connected';
    broadcastToAll('store:updated', true);
    return { ...st, liveSyncState: effectiveSync };
  });
  ipcMain.handle('store:createItem', async (e, input: CreateStoreItemInput, actor: string) => {
    assertStudioCaller(e.sender);
    const item = await createStoreItem(input, actor);
    broadcastToAll('store:updated', true);
    return item;
  });
  ipcMain.handle('store:updateItem', async (e, input: UpdateStoreItemInput, actor: string) => {
    assertStudioCaller(e.sender);
    const item = await updateStoreItem(input, actor);
    broadcastToAll('store:updated', true);
    return item;
  });
  ipcMain.handle('store:deleteItem', async (e, itemId: string, actor: string) => {
    assertStudioCaller(e.sender);
    await deleteStoreItem(itemId, actor);
    broadcastToAll('store:updated', true);
  });
  ipcMain.handle(
    'store:grantItem',
    async (e, params: { uuid: string; username: string; itemId: string; actor: string }) => {
      assertStudioCaller(e.sender);
      const inv = await grantItemToPlayer(params);
      broadcastToAll('store:updated', true);
      return inv;
    }
  );
  ipcMain.handle(
    'store:revokeItem',
    async (e, params: { uuid: string; username: string; itemId: string; actor: string }) => {
      assertStudioCaller(e.sender);
      const inv = await revokeItemFromPlayer(params);
      broadcastToAll('store:updated', true);
      return inv;
    }
  );
  ipcMain.handle(
    'store:purchaseOrClaim',
    async (
      _e,
      params: { uuid: string; username: string; itemId: string; allowLocalDevUnlock?: boolean }
    ) => {
      const res = await purchaseOrClaimStoreItem(params);
      if (res.status === 'unlocked') broadcastToAll('store:updated', true);
      return res;
    }
  );
  ipcMain.handle(
    'store:equip',
    async (
      _e,
      params: { uuid: string; username: string; category: CosmeticCategory; itemId: string | null }
    ) => {
      const inv = await equipCosmeticItem(params);
      broadcastToAll('store:updated', true);
      return inv;
    }
  );
  ipcMain.handle(
    'store:setOptIn',
    async (_e, params: { uuid: string; username: string; optedIn: boolean }) => {
      const inv = await setCosmeticsOptIn(params);
      broadcastToAll('store:updated', true);
      return inv;
    }
  );
  ipcMain.handle('store:createCategory', async (e, label: string, actor: string) => {
    assertStudioCaller(e.sender);
    const def = await createCosmeticCategory(label, actor);
    broadcastToAll('store:updated', true);
    return def;
  });
  ipcMain.handle('store:deleteCategory', async (e, id: string) => {
    assertStudioCaller(e.sender);
    await deleteCosmeticCategory(id);
    broadcastToAll('store:updated', true);
  });
  ipcMain.handle('store:createRarity', async (e, label: string, color: string, actor: string) => {
    assertStudioCaller(e.sender);
    const def = await createCosmeticRarity(label, color, actor);
    broadcastToAll('store:updated', true);
    return def;
  });
  ipcMain.handle('store:deleteRarity', async (e, id: string) => {
    assertStudioCaller(e.sender);
    await deleteCosmeticRarity(id);
    broadcastToAll('store:updated', true);
  });
  ipcMain.handle('store:resetDefaults', async (e) => {
    assertStudioCaller(e.sender);
    await resetCosmeticDefaults();
    broadcastToAll('store:updated', true);
  });
  ipcMain.handle('store:openImportFolder', async (e) => {
    assertStudioCaller(e.sender);
    const dir = getCosmeticImportsDir();
    await shell.openPath(dir);
    return dir;
  });
  ipcMain.handle('store:scanImportZips', (e) => {
    assertStudioCaller(e.sender);
    return scanCosmeticImportZips();
  });
  ipcMain.handle('store:pickImportZip', async (e) => {
    assertStudioCaller(e.sender);
    const win = BrowserWindow.fromWebContents(e.sender);
    const res = await dialog.showOpenDialog(win!, {
      title: 'Select Cosmetic .zip Package (.java + .png)',
      filters: [{ name: 'Cosmetic ZIP Archive', extensions: ['zip'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const scanned = copyZipIntoImportsFolder(res.filePaths[0]);
    broadcastToAll('store:importsUpdated', true);
    return scanned;
  });

  // ---------- Blockbench Model Library (Owner Studio) ----------
  ipcMain.handle('models:list', (e) => {
    assertStudioCaller(e.sender);
    return listLibraryModels();
  });
  ipcMain.handle('models:appStatus', (e) => {
    assertStudioCaller(e.sender);
    return getBlockbenchAppStatus();
  });
  ipcMain.handle('models:launchBlockbench', (e, modelId?: string) => {
    assertStudioCaller(e.sender);
    return launchBlockbenchDesktop(modelId);
  });
  ipcMain.handle('models:revealPlugin', async (e) => {
    assertStudioCaller(e.sender);
    const pluginPath = resolveBlockbenchPluginPath();
    if (fs.existsSync(pluginPath)) {
      shell.showItemInFolder(pluginPath);
      return pluginPath;
    }
    const dir = path.dirname(pluginPath);
    if (fs.existsSync(dir)) {
      await shell.openPath(dir);
    }
    return pluginPath;
  });
  ipcMain.handle('models:toggleBridge', (e, enabled: boolean) => {
    assertStudioCaller(e.sender);
    if (enabled) {
      return startBlockbenchBridge((imported) => {
        broadcastToAll('models:updated', { importedId: imported.id, importedName: imported.name });
      });
    }
    stopBlockbenchBridge();
    return getBlockbenchAppStatus();
  });
  ipcMain.handle('models:pickAndImportPackage', async (e, replaceModelId?: string) => {
    assertStudioCaller(e.sender);
    const win = BrowserWindow.fromWebContents(e.sender);
    const res = await dialog.showOpenDialog(win!, {
      title: replaceModelId
        ? 'Select Replacement Blockbench Model (.bbmodel / .embercosmetic.zip / .zip / .json)'
        : 'Import Blockbench Model (.bbmodel / .embercosmetic.zip / .zip / .json)',
      filters: [
        { name: 'Blockbench Models & Packages', extensions: ['bbmodel', 'zip', 'json'] },
        { name: 'Blockbench Project (.bbmodel)', extensions: ['bbmodel'] },
        { name: 'Ember Cosmetic Package (.zip)', extensions: ['zip'] },
        { name: 'Blockbench / Minecraft JSON (.json)', extensions: ['json'] },
        { name: 'All Files', extensions: ['*'] },
      ],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const imported = importPackageFileToLibrary(res.filePaths[0], 'package-import', replaceModelId);
    broadcastToAll('models:updated', { importedId: imported.id, importedName: imported.name });
    return imported;
  });
  ipcMain.handle(
    'models:importPackageBase64',
    (e, fileName: string, base64: string, replaceModelId?: string) => {
      assertStudioCaller(e.sender);
      if (typeof base64 !== 'string' || !base64) {
        throw new Error('Empty package data.');
      }
      const lower = (fileName || '').toLowerCase();
      if (lower.endsWith('.geo.json')) {
        throw new Error(
          'Bedrock .geo.json models are not supported directly. Import your Blockbench .bbmodel project or export using the Ember Client Blockbench plugin.'
        );
      }
      const buf = Buffer.from(base64, 'base64');
      if (lower.endsWith('.bbmodel') || lower.endsWith('.json')) {
        const imported = importBbmodelTextToLibrary(
          buf.toString('utf-8'),
          path.basename(fileName || 'model.bbmodel'),
          { replaceModelId }
        );
        broadcastToAll('models:updated', { importedId: imported.id, importedName: imported.name });
        return imported;
      }
      const imported = importPackageBufferToLibrary(
        buf,
        path.basename(fileName || 'package.embercosmetic.zip'),
        'package-import',
        replaceModelId
      );
      broadcastToAll('models:updated', { importedId: imported.id, importedName: imported.name });
      return imported;
    }
  );
  ipcMain.handle(
    'models:importManualFiles',
    (
      e,
      input: import('../shared/types').ManualModelImportInput,
      replaceModelId?: string
    ) => {
      assertStudioCaller(e.sender);
      const imported = importManualFilesToLibrary(input, replaceModelId);
      broadcastToAll('models:updated', { importedId: imported.id, importedName: imported.name });
      return imported;
    }
  );
  ipcMain.handle('models:rename', (e, id: string, nextName: string) => {
    assertStudioCaller(e.sender);
    const updated = renameLibraryModel(id, nextName);
    broadcastToAll('models:updated', { importedId: updated.id });
    return updated;
  });
  ipcMain.handle(
    'models:updateMetadata',
    (
      e,
      id: string,
      patch: {
        name?: string;
        cosmeticType?: CosmeticCategory;
        defaultTransform?: import('../shared/types').CosmeticModelTransform;
        thumbnailDataUrl?: string | null;
      }
    ) => {
      assertStudioCaller(e.sender);
      const updated = updateLibraryModelMetadata(id, patch);
      broadcastToAll('models:updated', { importedId: updated.id });
      return updated;
    }
  );
  ipcMain.handle(
    'models:delete',
    async (e, id: string, options?: { forceUnlink?: boolean; actor?: string }) => {
      assertStudioCaller(e.sender);
      const res = await deleteLibraryModel(id, options);
      if (res.deleted) {
        broadcastToAll('models:updated', { deletedId: id });
        broadcastToAll('store:updated', true);
      }
      return res;
    }
  );
  ipcMain.handle('models:syncToLinkedItems', async (e, id: string, actor: string) => {
    assertStudioCaller(e.sender);
    const count = await syncReplacedModelToLinkedItems(id, actor);
    broadcastToAll('store:updated', true);
    return count;
  });

  // ---------- Game Launching ----------
  ipcMain.handle('launch:start', async (e, profileId: string) => {
    const callerWin = BrowserWindow.fromWebContents(e.sender);
    const settings = loadLauncherSettings();
    await launchProfile(profileId, {
      onProgress: (event) => broadcastToAll('launch:progress', event),
      onLog: (event) => broadcastToAll('launch:log', event),
      onCrash: (analysis) => broadcastToAll('launch:crash', analysis),
      onGameWindowLaunched: () => {
        if (settings.startupBehavior === 'minimize-on-launch') {
          callerWin?.minimize();
        } else if (settings.startupBehavior === 'hide-on-launch') {
          callerWin?.hide();
        }
      },
    });
    return true;
  });
  ipcMain.handle('launch:stop', (_e, profileId: string) => stopOrCancelLaunch(profileId));
  ipcMain.handle('launch:running', () => getRunningProfileIds());

  // ---------- Minecraft: Bedrock Edition ----------
  ipcMain.handle('bedrock:detect', () => detectBedrockInstallation());
  ipcMain.handle('bedrock:listProfiles', () => listBedrockProfiles());
  ipcMain.handle(
    'bedrock:createProfile',
    (
      _e,
      input: {
        name: string;
        description?: string;
        channel: 'release' | 'preview';
        favorite?: boolean;
        serverName?: string;
        serverHost?: string;
        serverPort?: number;
      }
    ) => createBedrockProfile(input)
  );
  ipcMain.handle('bedrock:deleteProfile', (_e, id: string) => deleteBedrockProfile(id));
  ipcMain.handle('bedrock:launch', (_e, profileId: string) => launchBedrockProfile(profileId));
  ipcMain.handle('bedrock:openStore', () => openMicrosoftStoreForBedrock());
  ipcMain.handle('bedrock:importAddon', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const res = await dialog.showOpenDialog(win!, {
      title: 'Import Bedrock Add-On, Resource Pack, or World',
      filters: [
        {
          name: 'Minecraft Bedrock Packages',
          extensions: ['mcpack', 'mcaddon', 'mcworld', 'mctemplate'],
        },
      ],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    await shell.openPath(res.filePaths[0]);
    return path.basename(res.filePaths[0]);
  });
  ipcMain.handle('bedrock:backupWorld', async (e, worldPath: string, worldName: string) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const safeName = worldName.replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'bedrock-world';
    const res = await dialog.showSaveDialog(win!, {
      title: 'Export Bedrock World Backup',
      defaultPath: `${safeName}.mcworld`,
      filters: [
        { name: 'Minecraft Bedrock World (.mcworld)', extensions: ['mcworld'] },
        { name: 'ZIP Archive (.zip)', extensions: ['zip'] },
      ],
    });
    if (res.canceled || !res.filePath) return null;
    return backupBedrockWorld(worldPath, res.filePath);
  });

  // ---------- GitHub Releases App Auto-Updater ----------
  ipcMain.handle('updater:status', () => getAutoUpdateStatus());
  ipcMain.handle('updater:check', () => triggerUpdateCheck(false));
  ipcMain.handle('updater:downloadAndInstall', (_e, downloadUrl: string, assetName: string) =>
    downloadAndInstallAppUpdate(downloadUrl, assetName)
  );

  // ---------- Ember Social Hub (Satellite-Style) ----------
  ipcMain.handle('social:getState', (_e, uuid: string) => getSocialState(uuid));
  ipcMain.handle(
    'social:heartbeat',
    (
      _e,
      params: {
        uuid: string;
        username: string;
        status: 'online' | 'in-game' | 'away' | 'offline';
        activity: string;
        edition?: 'java' | 'bedrock';
        mcVersion?: string;
      }
    ) => sendSocialHeartbeat(params)
  );
  ipcMain.handle(
    'social:sendFriendRequest',
    (_e, params: { fromUuid: string; fromUsername: string; targetQuery: string }) =>
      sendFriendRequest(params)
  );
  ipcMain.handle(
    'social:respondFriendRequest',
    (_e, params: { uuid: string; username: string; requestId: string; accept: boolean }) =>
      respondFriendRequest(params)
  );
  ipcMain.handle('social:removeFriend', (_e, myUuid: string, friendUuid: string) =>
    removeFriend(myUuid, friendUuid)
  );
  ipcMain.handle(
    'social:openDm',
    (_e, params: { uuid: string; username: string; targetUuid: string; targetUsername: string }) =>
      openDmChannel(params)
  );
  ipcMain.handle(
    'social:createGroup',
    (_e, params: { uuid: string; username: string; name: string; memberUuids: string[] }) =>
      createGroupChannel(params)
  );
  ipcMain.handle(
    'social:updateGroupMember',
    (
      _e,
      params: { channelId: string; uuid: string; targetUuid?: string; action: 'add' | 'remove' | 'leave' }
    ) => updateGroupMember(params)
  );
  ipcMain.handle('social:getMessages', (_e, channelId: string, uuid: string) =>
    getChannelMessages(channelId, uuid)
  );
  ipcMain.handle(
    'social:sendMessage',
    (
      _e,
      params: {
        channelId: string;
        uuid: string;
        username: string;
        content: string;
        attachmentDataUrl?: string | null;
        attachmentName?: string | null;
      }
    ) => sendChannelMessage(params)
  );
  ipcMain.handle(
    'social:typing',
    (_e, params: { channelId: string; uuid: string; username: string }) =>
      sendTypingIndicator(params)
  );
  ipcMain.handle(
    'social:pinMessage',
    (_e, params: { channelId: string; messageId: string; uuid: string; pinned: boolean }) =>
      setMessagePinned(params)
  );
  ipcMain.handle(
    'social:reactMessage',
    (_e, params: { channelId: string; messageId: string; uuid: string; emoji: string }) =>
      toggleMessageReaction(params)
  );
  ipcMain.handle(
    'social:deleteMessage',
    (_e, params: { channelId: string; messageId: string; uuid: string }) =>
      deleteChannelMessage(params)
  );
}

// ---------- Real-time SSE Stream & Presence Heartbeat ----------
let sseAbortController: AbortController | null = null;
let sseReconnectTimer: NodeJS.Timeout | null = null;
let sseStopped = false;
let sseConnectionState: 'connected' | 'reconnecting' | 'disconnected' | 'local-dev' = 'local-dev';

function setSseState(next: 'connected' | 'reconnecting' | 'disconnected' | 'local-dev'): void {
  if (sseConnectionState !== next) {
    sseConnectionState = next;
    broadcastToAll('store:updated', true);
  }
}

function stopLiveEventStream(): void {
  sseStopped = true;
  if (sseReconnectTimer) {
    clearTimeout(sseReconnectTimer);
    sseReconnectTimer = null;
  }
  if (sseAbortController) {
    sseAbortController.abort();
    sseAbortController = null;
  }
}

function restartLiveEventStream(): void {
  if (sseReconnectTimer) {
    clearTimeout(sseReconnectTimer);
    sseReconnectTimer = null;
  }
  if (sseAbortController) {
    sseAbortController.abort();
    sseAbortController = null;
  }
  sseStopped = false;
  void connectLiveEventStream();
}

async function connectLiveEventStream(): Promise<void> {
  if (sseStopped) return;
  const backendUrl = getEffectiveBackendUrl();
  if (!backendUrl) {
    setSseState('local-dev');
    sseReconnectTimer = setTimeout(() => void connectLiveEventStream(), 10000);
    return;
  }

  const controller = new AbortController();
  sseAbortController = controller;

  try {
    const accounts = listAccounts();
    const activeAcc = accounts.find((a) => a.isActive) ?? accounts[0];
    const query = activeAcc ? `?uuid=${encodeURIComponent(activeAcc.id)}` : '';
    const res = await fetch(`${backendUrl}/api/v1/events${query}`, {
      headers: { Accept: 'text/event-stream', 'User-Agent': 'EmberClient/0.1.0' },
      signal: controller.signal,
    });
    if (!res.ok || !res.body) {
      throw new Error(`SSE HTTP ${res.status}`);
    }
    setSseState('connected');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let currentEvent = 'message';

    while (!sseStopped) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let sepIdx = buffer.indexOf('\n\n');
      while (sepIdx >= 0) {
        const block = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx + 2);
        currentEvent = 'message';
        let dataLine = '';
        for (const rawLine of block.split(/\r?\n/)) {
          if (rawLine.startsWith('event:')) {
            currentEvent = rawLine.slice(6).trim();
          } else if (rawLine.startsWith('data:')) {
            dataLine += rawLine.slice(5).trim();
          }
        }
        if (currentEvent === 'store:updated' || currentEvent === 'capes:updated') {
          broadcastToAll('store:updated', true);
        } else if (
          currentEvent === 'social:updated' ||
          currentEvent === 'social:typing' ||
          currentEvent === 'social:presence'
        ) {
          let payload: Record<string, unknown> = {};
          try {
            if (dataLine) payload = JSON.parse(dataLine) as Record<string, unknown>;
          } catch {
            // ignore
          }
          broadcastToAll('social:event', { event: currentEvent, ...payload });
        }
        sepIdx = buffer.indexOf('\n\n');
      }
    }
  } catch {
    // Reconnect automatically after brief backoff
    if (!sseStopped && getEffectiveBackendUrl()) {
      setSseState('reconnecting');
    }
  } finally {
    if (sseAbortController === controller) {
      sseAbortController = null;
    }
    if (!sseStopped) {
      if (getEffectiveBackendUrl() && sseConnectionState === 'connected') {
        setSseState('reconnecting');
      }
      sseReconnectTimer = setTimeout(() => void connectLiveEventStream(), 5000);
    }
  }
}

async function publishPresenceHeartbeat(): Promise<void> {
  const backendUrl = getEffectiveBackendUrl();
  if (!backendUrl) return;
  const accounts = listAccounts();
  const activeAcc = accounts.find((a) => a.isActive) ?? accounts[0];
  if (!activeAcc) return;

  const settings = loadLauncherSettings();
  const runningIds = getRunningProfileIds();
  let status: 'online' | 'in-game' = 'online';
  let activity = 'In Ember Launcher';
  let mcVersion: string | undefined;

  if (runningIds.length > 0) {
    const runningProf = getProfileById(runningIds[0]);
    status = 'in-game';
    mcVersion = runningProf?.minecraftVersion;
    activity = runningProf
      ? `Playing ${runningProf.name} (${runningProf.minecraftVersion} ${runningProf.loader})`
      : 'Playing Minecraft';
  }

  await sendSocialHeartbeat({
    uuid: activeAcc.id,
    username: activeAcc.username,
    status,
    activity,
    edition: settings.activeEdition,
    mcVersion,
  });
}

const initialMode = parseModeFromArgv(process.argv, process.execPath);
const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    // Allow launching Ember Client.exe and Ember Client Studio.exe side-by-side simultaneously!
    const requestedMode = parseModeFromArgv(commandLine, commandLine[0]);
    getOrCreateAppWindow(requestedMode);
  });

  app.whenReady().then(() => {
    appendLauncherLog(`Ember Client starting up (mode=${initialMode}).`);
    ensureDefaultProfilesExist();
    registerIpcHandlers();
    getOrCreateAppWindow(initialMode);

    // Start automatic background updater (updates silently when Minecraft is not running,
    // or waits until Minecraft closes and then updates + restarts automatically)
    startAutoUpdateManager((status) => {
      broadcastToAll('updater:status', status);
    });

    // Watch shared local cosmetics & capes directories so changes made in standalone
    // Ember Client Studio.exe appear immediately in an already-open Ember Client.exe
    const watchDirs = [
      path.join(getAppPaths().root, 'cosmetics'),
      getAppPaths().capesDir,
    ];
    let debounceTimer: NodeJS.Timeout | null = null;
    for (const dir of watchDirs) {
      try {
        fs.mkdirSync(dir, { recursive: true });
        fs.watch(dir, () => {
          if (debounceTimer) clearTimeout(debounceTimer);
          debounceTimer = setTimeout(() => {
            broadcastToAll('store:updated', true);
          }, 250);
        });
      } catch {
        // Non-fatal if OS watcher unavailable
      }
    }

    // Watch the Owner Studio cosmetic .zip drop folder so newly dropped .zip files appear live
    let importsDebounceTimer: NodeJS.Timeout | null = null;
    try {
      const importsDir = getCosmeticImportsDir();
      fs.watch(importsDir, () => {
        if (importsDebounceTimer) clearTimeout(importsDebounceTimer);
        importsDebounceTimer = setTimeout(() => {
          broadcastToAll('store:importsUpdated', true);
        }, 300);
      });
    } catch {
      // Non-fatal
    }

    // Real-time SSE stream for instant Store, Capes & Social updates + 15s fallback poller
    void connectLiveEventStream();
    void publishPresenceHeartbeat();
    setInterval(() => {
      void publishPresenceHeartbeat();
    }, 30000);

    let lastRemoteRev: string | null = null;
    const pollRemoteSync = async () => {
      const rev = await fetchRemoteSyncRevision();
      if (rev && rev !== lastRemoteRev) {
        lastRemoteRev = rev;
        broadcastToAll('store:updated', true);
      }
    };
    void pollRemoteSync();
    setInterval(() => {
      void pollRemoteSync();
    }, 15000);

    app.on('browser-window-focus', () => {
      void pollRemoteSync();
      void publishPresenceHeartbeat();
    });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        getOrCreateAppWindow(initialMode);
      }
    });
  });

  app.on('before-quit', () => {
    stopLiveEventStream();
    stopAutoUpdateManager();
    stopBlockbenchBridge();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
