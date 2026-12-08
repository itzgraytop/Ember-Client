import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppUpdateInfo,
  AutoUpdateStatus,
  BedrockChannel,
  BedrockInstallationInfo,
  BedrockProfile,
  BlockbenchAppStatus,
  BlockbenchModelAsset,
  CapeAsset,
  CapeAssignment,
  CapeServiceState,
  ContentProviderId,
  ContentSearchParams,
  ContentSearchResult,
  ContentVersion,
  CosmeticCategory,
  CosmeticCategoryDef,
  CosmeticModelTransform,
  CosmeticRarityDef,
  CosmeticsStoreState,
  CrashAnalysis,
  DeviceCodePrompt,
  DownloadProgressEvent,
  EmberClientConfig,
  EmberModInstallResult,
  EmberModProfileStatus,
  GameLogEvent,
  InstallReviewPlan,
  JavaRuntimeInfo,
  LauncherSettings,
  LaunchProgressEvent,
  LoaderSupportStatus,
  LoaderType,
  ManualModelImportInput,
  MinecraftAccount,
  MinecraftVersionInfo,
  ModelDeleteResult,
  PlayerCosmeticInventory,
  Profile,
  ProfileFolder,
  ProviderStatus,
  ScannedCosmeticZip,
  SocialChannel,
  SocialChannelMessagesResponse,
  SocialHubState,
  SocialLiveEvent,
  SocialMessage,
  SocialPresenceStatus,
  StoreCosmeticItem,
  SystemInfo,
} from '../shared/types';
import type { CreateProfileInput, UpdateProfileInput } from '../main/profiles/profileManager';
import type {
  CreateStoreItemInput,
  UpdateStoreItemInput,
} from '../main/cosmetics/cosmeticsService';

export interface EmberBridgeApi {
  window: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<boolean>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
    onMaximizedChange: (cb: (maximized: boolean) => void) => () => void;
  };
  system: {
    info: () => Promise<SystemInfo>;
    logoDataUrl: () => Promise<string | null>;
    openExternal: (url: string) => Promise<void>;
    openPath: (targetPath: string) => Promise<void>;
  };
  settings: {
    get: () => Promise<LauncherSettings>;
    save: (settings: LauncherSettings) => Promise<LauncherSettings>;
    curseforgeStatus: () => Promise<{ configured: boolean }>;
    setCurseForgeKey: (apiKey: string) => Promise<{ configured: boolean }>;
    studioTokenStatus: () => Promise<{ configured: boolean }>;
    setStudioAdminToken: (token: string) => Promise<{ configured: boolean }>;
  };
  accounts: {
    list: () => Promise<MinecraftAccount[]>;
    signInBrowser: () => Promise<MinecraftAccount>;
    startDeviceCode: () => Promise<DeviceCodePrompt>;
    completeDeviceCode: () => Promise<MinecraftAccount>;
    cancelDeviceCode: () => Promise<boolean>;
    setActive: (id: string) => Promise<MinecraftAccount[]>;
    remove: (id: string) => Promise<MinecraftAccount[]>;
    getSkin: (
      uuidOrUsername: string,
      knownSkinUrl?: string
    ) => Promise<{ uuid: string; username?: string; dataUrl: string; slim: boolean } | null>;
  };
  java: {
    discover: () => Promise<JavaRuntimeInfo[]>;
    installManaged: (major: number) => Promise<JavaRuntimeInfo>;
    pickExecutable: () => Promise<JavaRuntimeInfo | null>;
  };
  versions: {
    listMinecraft: () => Promise<MinecraftVersionInfo[]>;
    loaderSupport: (mcVersion: string) => Promise<LoaderSupportStatus[]>;
  };
  folders: {
    list: () => Promise<ProfileFolder[]>;
    create: (name: string, color?: string) => Promise<ProfileFolder>;
    rename: (id: string, name: string, color?: string) => Promise<ProfileFolder[]>;
    delete: (id: string) => Promise<{ folders: ProfileFolder[]; profiles: Profile[] }>;
  };
  profiles: {
    list: () => Promise<Profile[]>;
    create: (input: CreateProfileInput) => Promise<Profile>;
    update: (input: UpdateProfileInput) => Promise<Profile>;
    duplicate: (id: string) => Promise<Profile>;
    delete: (id: string, deleteFiles?: boolean) => Promise<Profile[]>;
    reorder: (orderedIds: string[]) => Promise<Profile[]>;
    toggleContent: (profileId: string, itemId: string) => Promise<Profile>;
    removeContent: (profileId: string, itemId: string) => Promise<Profile>;
    checkUpdates: (profileId: string) => Promise<Profile>;
    updateContentItem: (profileId: string, itemId: string) => Promise<Profile>;
    backup: (profileId: string, askLocation?: boolean) => Promise<string | null>;
    pickImportArchive: () => Promise<Profile | null>;
    importInstanceFolder: (
      name: string,
      mcVersion: string,
      loader: LoaderType,
      loaderVersion: string | null
    ) => Promise<Profile | null>;
    pickImageDataUrl: (title: string) => Promise<string | null>;
  };
  emberConfig: {
    get: (profileId: string) => Promise<EmberClientConfig>;
    save: (profileId: string, config: EmberClientConfig) => Promise<EmberClientConfig>;
  };
  emberMod: {
    supportedMatrix: () => Promise<EmberModProfileStatus['supportedTargets']>;
    getStatus: (profileId: string) => Promise<EmberModProfileStatus>;
    ensure: (profileId: string) => Promise<EmberModInstallResult>;
    repair: (profileId: string) => Promise<EmberModInstallResult>;
  };
  catalog: {
    providerStatuses: () => Promise<ProviderStatus[]>;
    search: (params: ContentSearchParams) => Promise<{
      results: ContentSearchResult[];
      total: number;
      warnings: string[];
    }>;
    versions: (
      provider: ContentProviderId,
      projectId: string,
      gameVersion?: string,
      loader?: LoaderType
    ) => Promise<ContentVersion[]>;
    reviewInstall: (
      profileId: string,
      target: ContentSearchResult,
      selectedVersion?: ContentVersion
    ) => Promise<InstallReviewPlan>;
    install: (
      plan: InstallReviewPlan
    ) => Promise<{ taskId: string; profile: Profile; backupPath?: string }>;
    cancelDownload: (taskId: string) => Promise<boolean>;
    onDownloadProgress: (cb: (event: DownloadProgressEvent) => void) => () => void;
  };
  capes: {
    getState: () => Promise<CapeServiceState>;
    upload: (name: string, base64Png: string, actor: string) => Promise<CapeAsset>;
    delete: (capeId: string, actor: string) => Promise<void>;
    lookupPlayer: (query: string) => Promise<{ uuid: string; formattedUuid: string; username: string }>;
    assign: (params: {
      uuid: string;
      username: string;
      capeId: string | null;
      actor: string;
    }) => Promise<CapeAssignment>;
    setOptIn: (params: {
      uuid: string;
      username: string;
      optedIn: boolean;
      actor: string;
    }) => Promise<CapeAssignment>;
  };
  store: {
    getState: () => Promise<CosmeticsStoreState>;
    syncNow: () => Promise<CosmeticsStoreState>;
    createItem: (input: CreateStoreItemInput, actor: string) => Promise<StoreCosmeticItem>;
    updateItem: (input: UpdateStoreItemInput, actor: string) => Promise<StoreCosmeticItem>;
    deleteItem: (itemId: string, actor: string) => Promise<void>;
    grantItem: (params: {
      uuid: string;
      username: string;
      itemId: string;
      actor: string;
    }) => Promise<PlayerCosmeticInventory>;
    revokeItem: (params: {
      uuid: string;
      username: string;
      itemId: string;
      actor: string;
    }) => Promise<PlayerCosmeticInventory>;
    purchaseOrClaim: (params: {
      uuid: string;
      username: string;
      itemId: string;
      allowLocalDevUnlock?: boolean;
    }) => Promise<{
      status: 'unlocked' | 'checkout-required';
      checkoutUrl?: string;
      inventory?: PlayerCosmeticInventory;
      message: string;
    }>;
    equip: (params: {
      uuid: string;
      username: string;
      category: CosmeticCategory;
      itemId: string | null;
    }) => Promise<PlayerCosmeticInventory>;
    setOptIn: (params: {
      uuid: string;
      username: string;
      optedIn: boolean;
    }) => Promise<PlayerCosmeticInventory>;
    createCategory: (label: string, actor: string) => Promise<CosmeticCategoryDef>;
    deleteCategory: (id: string) => Promise<void>;
    createRarity: (label: string, color: string, actor: string) => Promise<CosmeticRarityDef>;
    deleteRarity: (id: string) => Promise<void>;
    resetDefaults: () => Promise<void>;
    openImportFolder: () => Promise<string>;
    scanImportZips: () => Promise<{ folderPath: string; zips: ScannedCosmeticZip[] }>;
    pickImportZip: () => Promise<ScannedCosmeticZip | null>;
    onUpdated: (cb: () => void) => () => void;
    onImportsUpdated: (cb: () => void) => () => void;
  };
  models: {
    list: () => Promise<BlockbenchModelAsset[]>;
    appStatus: () => Promise<BlockbenchAppStatus>;
    launchBlockbench: (modelId?: string) => Promise<{
      launched: boolean;
      openedFile?: string | null;
      message: string;
    }>;
    revealPlugin: () => Promise<string>;
    toggleBridge: (enabled: boolean) => Promise<BlockbenchAppStatus>;
    pickAndImportPackage: (replaceModelId?: string) => Promise<BlockbenchModelAsset | null>;
    importPackageBase64: (
      fileName: string,
      base64: string,
      replaceModelId?: string
    ) => Promise<BlockbenchModelAsset>;
    importManualFiles: (
      input: ManualModelImportInput,
      replaceModelId?: string
    ) => Promise<BlockbenchModelAsset>;
    rename: (id: string, name: string) => Promise<BlockbenchModelAsset>;
    updateMetadata: (
      id: string,
      patch: {
        name?: string;
        cosmeticType?: CosmeticCategory;
        defaultTransform?: CosmeticModelTransform;
        thumbnailDataUrl?: string | null;
      }
    ) => Promise<BlockbenchModelAsset>;
    delete: (
      id: string,
      options?: { forceUnlink?: boolean; actor?: string }
    ) => Promise<ModelDeleteResult>;
    syncToLinkedItems: (id: string, actor: string) => Promise<number>;
    onUpdated: (
      cb: (evt?: { importedId?: string; importedName?: string; deletedId?: string }) => void
    ) => () => void;
  };
  launch: {
    start: (profileId: string) => Promise<boolean>;
    stop: (profileId: string) => Promise<boolean>;
    running: () => Promise<string[]>;
    onProgress: (cb: (event: LaunchProgressEvent) => void) => () => void;
    onLog: (cb: (event: GameLogEvent) => void) => () => void;
    onCrash: (cb: (analysis: CrashAnalysis) => void) => () => void;
  };
  studio: {
    status: () => Promise<{ unlocked: boolean }>;
    unlock: (password: string) => Promise<{ unlocked: boolean; error?: string }>;
    lock: () => Promise<{ unlocked: boolean }>;
  };
  updater: {
    status: () => Promise<AutoUpdateStatus>;
    check: () => Promise<AppUpdateInfo>;
    downloadAndInstall: (
      downloadUrl: string,
      assetName: string
    ) => Promise<{ mode: 'restarting' | 'waiting' | 'downloaded'; filePath: string; message: string }>;
    onStatus: (cb: (status: AutoUpdateStatus) => void) => () => void;
  };
  bedrock: {
    detect: () => Promise<BedrockInstallationInfo>;
    listProfiles: () => Promise<BedrockProfile[]>;
    createProfile: (input: {
      name: string;
      description?: string;
      channel: BedrockChannel;
      favorite?: boolean;
      serverName?: string;
      serverHost?: string;
      serverPort?: number;
    }) => Promise<BedrockProfile>;
    deleteProfile: (id: string) => Promise<BedrockProfile[]>;
    launch: (profileId: string) => Promise<string>;
    openStore: () => Promise<void>;
    importAddon: () => Promise<string | null>;
    backupWorld: (worldPath: string, worldName: string) => Promise<string | null>;
  };
  social: {
    getState: (uuid: string) => Promise<SocialHubState>;
    heartbeat: (params: {
      uuid: string;
      username: string;
      status: SocialPresenceStatus;
      activity: string;
      edition?: 'java' | 'bedrock';
      mcVersion?: string;
    }) => Promise<boolean>;
    sendFriendRequest: (params: {
      fromUuid: string;
      fromUsername: string;
      targetQuery: string;
    }) => Promise<{ status: string; message: string }>;
    respondFriendRequest: (params: {
      uuid: string;
      username: string;
      requestId: string;
      accept: boolean;
    }) => Promise<{ status: string; message: string }>;
    removeFriend: (myUuid: string, friendUuid: string) => Promise<void>;
    openDm: (params: {
      uuid: string;
      username: string;
      targetUuid: string;
      targetUsername: string;
    }) => Promise<SocialChannel>;
    createGroup: (params: {
      uuid: string;
      username: string;
      name: string;
      memberUuids: string[];
    }) => Promise<SocialChannel>;
    updateGroupMember: (params: {
      channelId: string;
      uuid: string;
      targetUuid?: string;
      action: 'add' | 'remove' | 'leave';
    }) => Promise<void>;
    getMessages: (channelId: string, uuid: string) => Promise<SocialChannelMessagesResponse>;
    sendMessage: (params: {
      channelId: string;
      uuid: string;
      username: string;
      content: string;
      attachmentDataUrl?: string | null;
      attachmentName?: string | null;
    }) => Promise<SocialMessage>;
    typing: (params: { channelId: string; uuid: string; username: string }) => Promise<void>;
    pinMessage: (params: {
      channelId: string;
      messageId: string;
      uuid: string;
      pinned: boolean;
    }) => Promise<SocialMessage>;
    reactMessage: (params: {
      channelId: string;
      messageId: string;
      uuid: string;
      emoji: string;
    }) => Promise<SocialMessage>;
    deleteMessage: (params: {
      channelId: string;
      messageId: string;
      uuid: string;
    }) => Promise<void>;
    onEvent: (cb: (event: SocialLiveEvent) => void) => () => void;
  };
}

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: EmberBridgeApi = {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    onMaximizedChange: (cb) => subscribe('window:maximized', cb),
  },
  system: {
    info: () => ipcRenderer.invoke('system:info'),
    logoDataUrl: () => ipcRenderer.invoke('branding:logoDataUrl'),
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
    openPath: (targetPath) => ipcRenderer.invoke('shell:openPath', targetPath),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    save: (settings) => ipcRenderer.invoke('settings:save', settings),
    curseforgeStatus: () => ipcRenderer.invoke('secrets:curseforgeStatus'),
    setCurseForgeKey: (apiKey) => ipcRenderer.invoke('secrets:setCurseForgeKey', apiKey),
    studioTokenStatus: () => ipcRenderer.invoke('secrets:studioTokenStatus'),
    setStudioAdminToken: (token) => ipcRenderer.invoke('secrets:setStudioAdminToken', token),
  },
  accounts: {
    list: () => ipcRenderer.invoke('accounts:list'),
    signInBrowser: () => ipcRenderer.invoke('accounts:signInBrowser'),
    startDeviceCode: () => ipcRenderer.invoke('accounts:startDeviceCode'),
    completeDeviceCode: () => ipcRenderer.invoke('accounts:completeDeviceCode'),
    cancelDeviceCode: () => ipcRenderer.invoke('accounts:cancelDeviceCode'),
    setActive: (id) => ipcRenderer.invoke('accounts:setActive', id),
    remove: (id) => ipcRenderer.invoke('accounts:remove', id),
    getSkin: (uuidOrUsername, knownSkinUrl) =>
      ipcRenderer.invoke('accounts:getSkin', uuidOrUsername, knownSkinUrl),
  },
  java: {
    discover: () => ipcRenderer.invoke('java:discover'),
    installManaged: (major) => ipcRenderer.invoke('java:installManaged', major),
    pickExecutable: () => ipcRenderer.invoke('java:pickExecutable'),
  },
  versions: {
    listMinecraft: () => ipcRenderer.invoke('versions:listMinecraft'),
    loaderSupport: (mcVersion) => ipcRenderer.invoke('versions:loaderSupport', mcVersion),
  },
  folders: {
    list: () => ipcRenderer.invoke('folders:list'),
    create: (name, color) => ipcRenderer.invoke('folders:create', name, color),
    rename: (id, name, color) => ipcRenderer.invoke('folders:rename', id, name, color),
    delete: (id) => ipcRenderer.invoke('folders:delete', id),
  },
  profiles: {
    list: () => ipcRenderer.invoke('profiles:list'),
    create: (input) => ipcRenderer.invoke('profiles:create', input),
    update: (input) => ipcRenderer.invoke('profiles:update', input),
    duplicate: (id) => ipcRenderer.invoke('profiles:duplicate', id),
    delete: (id, deleteFiles) => ipcRenderer.invoke('profiles:delete', id, deleteFiles),
    reorder: (orderedIds) => ipcRenderer.invoke('profiles:reorder', orderedIds),
    toggleContent: (profileId, itemId) =>
      ipcRenderer.invoke('profiles:toggleContent', profileId, itemId),
    removeContent: (profileId, itemId) =>
      ipcRenderer.invoke('profiles:removeContent', profileId, itemId),
    checkUpdates: (profileId) => ipcRenderer.invoke('profiles:checkUpdates', profileId),
    updateContentItem: (profileId, itemId) =>
      ipcRenderer.invoke('profiles:updateContentItem', profileId, itemId),
    backup: (profileId, askLocation) =>
      ipcRenderer.invoke('profiles:backup', profileId, askLocation),
    pickImportArchive: () => ipcRenderer.invoke('profiles:pickImportArchive'),
    importInstanceFolder: (name, mcVersion, loader, loaderVersion) =>
      ipcRenderer.invoke('profiles:importInstanceFolder', name, mcVersion, loader, loaderVersion),
    pickImageDataUrl: (title) => ipcRenderer.invoke('profiles:pickImageDataUrl', title),
  },
  emberConfig: {
    get: (profileId) => ipcRenderer.invoke('emberConfig:get', profileId),
    save: (profileId, config) => ipcRenderer.invoke('emberConfig:save', profileId, config),
  },
  emberMod: {
    supportedMatrix: () => ipcRenderer.invoke('emberMod:matrix'),
    getStatus: (profileId) => ipcRenderer.invoke('emberMod:status', profileId),
    ensure: (profileId) => ipcRenderer.invoke('emberMod:ensure', profileId),
    repair: (profileId) => ipcRenderer.invoke('emberMod:repair', profileId),
  },
  catalog: {
    providerStatuses: () => ipcRenderer.invoke('catalog:providerStatuses'),
    search: (params) => ipcRenderer.invoke('catalog:search', params),
    versions: (provider, projectId, gameVersion, loader) =>
      ipcRenderer.invoke('catalog:versions', provider, projectId, gameVersion, loader),
    reviewInstall: (profileId, target, selectedVersion) =>
      ipcRenderer.invoke('catalog:reviewInstall', profileId, target, selectedVersion),
    install: (plan) => ipcRenderer.invoke('catalog:install', plan),
    cancelDownload: (taskId) => ipcRenderer.invoke('catalog:cancelDownload', taskId),
    onDownloadProgress: (cb) => subscribe('download:progress', cb),
  },
  capes: {
    getState: () => ipcRenderer.invoke('capes:getState'),
    upload: (name, base64Png, actor) => ipcRenderer.invoke('capes:upload', name, base64Png, actor),
    delete: (capeId, actor) => ipcRenderer.invoke('capes:delete', capeId, actor),
    lookupPlayer: (query) => ipcRenderer.invoke('capes:lookupPlayer', query),
    assign: (params) => ipcRenderer.invoke('capes:assign', params),
    setOptIn: (params) => ipcRenderer.invoke('capes:setOptIn', params),
  },
  store: {
    getState: () => ipcRenderer.invoke('store:getState'),
    syncNow: () => ipcRenderer.invoke('store:syncNow'),
    createItem: (input, actor) => ipcRenderer.invoke('store:createItem', input, actor),
    updateItem: (input, actor) => ipcRenderer.invoke('store:updateItem', input, actor),
    deleteItem: (itemId, actor) => ipcRenderer.invoke('store:deleteItem', itemId, actor),
    grantItem: (params) => ipcRenderer.invoke('store:grantItem', params),
    revokeItem: (params) => ipcRenderer.invoke('store:revokeItem', params),
    purchaseOrClaim: (params) => ipcRenderer.invoke('store:purchaseOrClaim', params),
    equip: (params) => ipcRenderer.invoke('store:equip', params),
    setOptIn: (params) => ipcRenderer.invoke('store:setOptIn', params),
    createCategory: (label, actor) => ipcRenderer.invoke('store:createCategory', label, actor),
    deleteCategory: (id) => ipcRenderer.invoke('store:deleteCategory', id),
    createRarity: (label, color, actor) => ipcRenderer.invoke('store:createRarity', label, color, actor),
    deleteRarity: (id) => ipcRenderer.invoke('store:deleteRarity', id),
    resetDefaults: () => ipcRenderer.invoke('store:resetDefaults'),
    openImportFolder: () => ipcRenderer.invoke('store:openImportFolder'),
    scanImportZips: () => ipcRenderer.invoke('store:scanImportZips'),
    pickImportZip: () => ipcRenderer.invoke('store:pickImportZip'),
    onUpdated: (cb) => subscribe('store:updated', () => cb()),
    onImportsUpdated: (cb) => subscribe('store:importsUpdated', () => cb()),
  },
  models: {
    list: () => ipcRenderer.invoke('models:list'),
    appStatus: () => ipcRenderer.invoke('models:appStatus'),
    launchBlockbench: (modelId) => ipcRenderer.invoke('models:launchBlockbench', modelId),
    revealPlugin: () => ipcRenderer.invoke('models:revealPlugin'),
    toggleBridge: (enabled) => ipcRenderer.invoke('models:toggleBridge', enabled),
    pickAndImportPackage: (replaceModelId) =>
      ipcRenderer.invoke('models:pickAndImportPackage', replaceModelId),
    importPackageBase64: (fileName, base64, replaceModelId) =>
      ipcRenderer.invoke('models:importPackageBase64', fileName, base64, replaceModelId),
    importManualFiles: (input, replaceModelId) =>
      ipcRenderer.invoke('models:importManualFiles', input, replaceModelId),
    rename: (id, name) => ipcRenderer.invoke('models:rename', id, name),
    updateMetadata: (id, patch) => ipcRenderer.invoke('models:updateMetadata', id, patch),
    delete: (id, options) => ipcRenderer.invoke('models:delete', id, options),
    syncToLinkedItems: (id, actor) => ipcRenderer.invoke('models:syncToLinkedItems', id, actor),
    onUpdated: (cb) => subscribe('models:updated', cb),
  },
  launch: {
    start: (profileId) => ipcRenderer.invoke('launch:start', profileId),
    stop: (profileId) => ipcRenderer.invoke('launch:stop', profileId),
    running: () => ipcRenderer.invoke('launch:running'),
    onProgress: (cb) => subscribe('launch:progress', cb),
    onLog: (cb) => subscribe('launch:log', cb),
    onCrash: (cb) => subscribe('launch:crash', cb),
  },
  studio: {
    status: () => ipcRenderer.invoke('studio:status'),
    unlock: (password) => ipcRenderer.invoke('studio:unlock', password),
    lock: () => ipcRenderer.invoke('studio:lock'),
  },
  updater: {
    status: () => ipcRenderer.invoke('updater:status'),
    check: () => ipcRenderer.invoke('updater:check'),
    downloadAndInstall: (downloadUrl, assetName) =>
      ipcRenderer.invoke('updater:downloadAndInstall', downloadUrl, assetName),
    onStatus: (cb) => subscribe('updater:status', cb),
  },
  bedrock: {
    detect: () => ipcRenderer.invoke('bedrock:detect'),
    listProfiles: () => ipcRenderer.invoke('bedrock:listProfiles'),
    createProfile: (input) => ipcRenderer.invoke('bedrock:createProfile', input),
    deleteProfile: (id) => ipcRenderer.invoke('bedrock:deleteProfile', id),
    launch: (profileId) => ipcRenderer.invoke('bedrock:launch', profileId),
    openStore: () => ipcRenderer.invoke('bedrock:openStore'),
    importAddon: () => ipcRenderer.invoke('bedrock:importAddon'),
    backupWorld: (worldPath, worldName) =>
      ipcRenderer.invoke('bedrock:backupWorld', worldPath, worldName),
  },
  social: {
    getState: (uuid) => ipcRenderer.invoke('social:getState', uuid),
    heartbeat: (params) => ipcRenderer.invoke('social:heartbeat', params),
    sendFriendRequest: (params) => ipcRenderer.invoke('social:sendFriendRequest', params),
    respondFriendRequest: (params) => ipcRenderer.invoke('social:respondFriendRequest', params),
    removeFriend: (myUuid, friendUuid) => ipcRenderer.invoke('social:removeFriend', myUuid, friendUuid),
    openDm: (params) => ipcRenderer.invoke('social:openDm', params),
    createGroup: (params) => ipcRenderer.invoke('social:createGroup', params),
    updateGroupMember: (params) => ipcRenderer.invoke('social:updateGroupMember', params),
    getMessages: (channelId, uuid) => ipcRenderer.invoke('social:getMessages', channelId, uuid),
    sendMessage: (params) => ipcRenderer.invoke('social:sendMessage', params),
    typing: (params) => ipcRenderer.invoke('social:typing', params),
    pinMessage: (params) => ipcRenderer.invoke('social:pinMessage', params),
    reactMessage: (params) => ipcRenderer.invoke('social:reactMessage', params),
    deleteMessage: (params) => ipcRenderer.invoke('social:deleteMessage', params),
    onEvent: (cb) => subscribe('social:event', cb),
  },
};

contextBridge.exposeInMainWorld('ember', api);
