export type AppMode = 'client' | 'studio';

export type GameEdition = 'java' | 'bedrock';

export type LoaderType = 'vanilla' | 'fabric' | 'forge' | 'neoforge' | 'quilt';

export type NavSection =
  | 'home'
  | 'profiles'
  | 'mods'
  | 'store'
  | 'locker'
  | 'social'
  | 'studio-password'
  | 'studio'
  | 'models'
  | 'capes'
  | 'settings'
  | 'accounts';

export type ThemePresetId =
  | 'crimson-ember'
  | 'obsidian-blood'
  | 'ash-carbon'
  | 'molten-hearth'
  | 'slate-noir';

export type DensityMode = 'comfortable' | 'compact';

export interface HomeCardVisibility {
  quickStats: boolean;
  recentProfiles: boolean;
  clientModules: boolean;
  voiceChatTip: boolean;
}

export interface AppearanceSettings {
  preset: ThemePresetId;
  accentColor: string;
  uiScale: number; // 0.85 to 1.2
  density: DensityMode;
  reducedEffects: boolean;
  homeCards: HomeCardVisibility;
}

export interface JavaRuntimeInfo {
  id: string;
  path: string;
  version: string;
  majorVersion: number;
  vendor: string;
  isManaged: boolean;
}

export interface LauncherSettings {
  activeEdition: GameEdition;
  ownerStudioEnabled: boolean;
  appearance: AppearanceSettings;
  memoryMb: number;
  minMemoryMb: number;
  javaPath: string; // empty = auto-select per Minecraft version
  resolutionWidth: number;
  resolutionHeight: number;
  fullscreen: boolean;
  customJvmArgs: string;
  downloadConcurrency: number;
  defaultProfileBehavior: 'last-played' | 'specific';
  defaultProfileId: string | null;
  startupBehavior: 'keep-open' | 'minimize-on-launch' | 'hide-on-launch';
  logsDirectory: string;
  microsoftClientId: string; // Official Azure/Entra App Client ID (no secret needed for public client)
  capeBackendUrl: string; // Empty = Local Development Mode
  telemetryOptIn: boolean;
  privacyMaskUsernamesInLogs: boolean;
}

export interface MinecraftAccount {
  id: string; // UUID without dashes
  uuid: string; // Formatted UUID
  username: string;
  skinUrl?: string;
  capeUrl?: string;
  ownsJavaEdition: boolean;
  addedAt: string;
  lastUsedAt: string;
  expiresAt: string;
  isActive: boolean;
}

export interface DeviceCodePrompt {
  userCode: string;
  verificationUri: string;
  message: string;
  expiresIn: number;
  interval: number;
}

export interface ProfileFolder {
  id: string;
  name: string;
  color: string;
  order: number;
}

export interface SharedSettingsOptions {
  shareOptionsTxt: boolean;
  shareServersDat: boolean;
  shareResourcePacks: boolean;
}

export interface InstalledContentItem {
  id: string;
  fileName: string;
  enabled: boolean;
  contentType: ContentType;
  provider?: ContentProviderId;
  projectId?: string;
  versionId?: string;
  versionNumber?: string;
  name: string;
  author?: string;
  iconUrl?: string;
  sha512?: string;
  installedAt: string;
  latestVersionId?: string;
  latestVersionNumber?: string;
  updateAvailable?: boolean;
}

export interface Profile {
  id: string;
  name: string;
  description: string;
  folderId: string | null;
  favorite: boolean;
  order: number;
  minecraftVersion: string;
  minecraftVersionType: 'release' | 'snapshot' | 'old_beta' | 'old_alpha';
  loader: LoaderType;
  loaderVersion: string | null;
  requiredJavaMajor: number;
  customJavaPath: string | null;
  customMemoryMb: number | null;
  iconDataUrl: string | null;
  bannerDataUrl: string | null;
  isolated: boolean;
  sharedSettings: SharedSettingsOptions;
  gameDirectory: string;
  emberModEnabled: boolean;
  createdAt: string;
  lastPlayedAt: string | null;
  playTimeMinutes: number;
  installedContent: InstalledContentItem[];
}

export interface MinecraftVersionInfo {
  id: string;
  type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha';
  url: string;
  releaseTime: string;
  sha1?: string;
}

export interface LoaderVersionInfo {
  version: string;
  stable: boolean;
  minecraftVersion: string;
  loader: LoaderType;
  installerUrl?: string;
}

export interface LoaderSupportStatus {
  loader: LoaderType;
  supported: boolean;
  versions: LoaderVersionInfo[];
  note?: string;
}

export type ContentProviderId = 'modrinth' | 'curseforge';

export type ContentType = 'mod' | 'modpack' | 'resourcepack' | 'shader' | 'datapack';

export interface ProviderStatus {
  provider: ContentProviderId;
  available: boolean;
  configured: boolean;
  message: string;
}

export interface ContentSearchParams {
  provider: ContentProviderId | 'all';
  query: string;
  contentType: ContentType;
  gameVersion?: string;
  loader?: LoaderType;
  category?: string;
  sort?: 'relevance' | 'downloads' | 'updated' | 'newest';
  offset?: number;
  limit?: number;
}

export interface ContentSearchResult {
  provider: ContentProviderId;
  projectId: string;
  slug: string;
  title: string;
  author: string;
  description: string;
  iconUrl: string | null;
  downloads: number;
  categories: string[];
  contentType: ContentType;
  supportedVersions: string[];
  supportedLoaders: LoaderType[];
  updatedAt: string;
  websiteUrl: string;
}

export interface ContentDependency {
  projectId: string;
  versionId?: string;
  title?: string;
  dependencyType: 'required' | 'optional' | 'incompatible' | 'embedded';
}

export interface ContentVersion {
  provider: ContentProviderId;
  projectId: string;
  versionId: string;
  versionNumber: string;
  name: string;
  gameVersions: string[];
  loaders: LoaderType[];
  fileName: string;
  fileSize: number;
  downloadUrl: string | null;
  sha512?: string;
  sha1?: string;
  dependencies: ContentDependency[];
  publishedAt: string;
  thirdPartyBlocked?: boolean;
  manualDownloadUrl?: string;
}

export interface InstallReviewPlan {
  profileId: string;
  target: ContentSearchResult;
  version: ContentVersion;
  compatible: boolean;
  compatibilityReasons: string[];
  requiredDependencies: Array<{
    projectId: string;
    title: string;
    alreadyInstalled: boolean;
    version?: ContentVersion;
  }>;
  conflicts: string[];
  duplicates: string[];
  willCreateBackup: boolean;
}

export interface DownloadProgressEvent {
  taskId: string;
  label: string;
  stage: string;
  completed: number;
  total: number;
  percent: number;
  status: 'running' | 'completed' | 'cancelled' | 'error';
  error?: string;
}

export interface LaunchProgressEvent {
  profileId: string;
  stage:
    | 'preparing'
    | 'auth'
    | 'java'
    | 'metadata'
    | 'downloading'
    | 'extracting'
    | 'launching'
    | 'running'
    | 'exited'
    | 'crashed'
    | 'error';
  message: string;
  percent: number;
}

export interface GameLogEvent {
  profileId: string;
  stream: 'stdout' | 'stderr' | 'launcher';
  line: string;
  timestamp: string;
}

export interface CrashAnalysis {
  profileId: string;
  exitCode: number | null;
  summary: string;
  likelyCause: string;
  category:
    | 'java-version'
    | 'out-of-memory'
    | 'missing-dependency'
    | 'duplicate-mod'
    | 'loader-mismatch'
    | 'graphics-driver'
    | 'mod-crash'
    | 'unknown';
  suspectedMods: string[];
  suggestions: string[];
  crashReportPath?: string;
  logExcerpt: string[];
  timestamp: string;
}

// ---------- Capes ----------

export interface CapeAsset {
  id: string;
  name: string;
  width: number;
  height: number;
  fileSize: number;
  hasTransparency: boolean;
  sha256: string;
  dataUrl: string; // PNG data URL for preview/render
  createdAt: string;
}

export interface CapeAssignment {
  uuid: string; // normalized 32-char lowercase UUID
  username: string;
  capeId: string | null;
  optedIn: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface CapeAuditEntry {
  id: string;
  action: 'upload' | 'delete_cape' | 'assign' | 'replace' | 'remove' | 'opt_in' | 'opt_out';
  targetUuid?: string;
  targetUsername?: string;
  capeId?: string;
  capeName?: string;
  actor: string;
  timestamp: string;
  mode: 'local-dev' | 'remote';
  details: string;
}

export interface CapeServiceState {
  mode: 'local-dev' | 'remote';
  backendUrl: string;
  connected: boolean;
  statusMessage: string;
  capes: CapeAsset[];
  assignments: CapeAssignment[];
  auditLog: CapeAuditEntry[];
}

// ---------- Cosmetics Store & Owner Studio ----------

export type CosmeticCategory = string;

export type CosmeticRarity = string;

export interface CosmeticCategoryDef {
  id: string;
  label: string;
  builtIn?: boolean;
}

export interface CosmeticRarityDef {
  id: string;
  label: string;
  color: string;
  builtIn?: boolean;
}

export interface CosmeticJavaModelFile {
  fileName: string;
  className?: string;
  textureWidth?: number;
  textureHeight?: number;
  partNames: string[];
  content: string;
}

export type CosmeticRigAnchor =
  | 'body'
  | 'head'
  | 'back'
  | 'right_arm'
  | 'left_arm'
  | 'right_leg'
  | 'left_leg'
  | 'feet';

export interface CosmeticModelTransform {
  anchor: CosmeticRigAnchor;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  rotX: number; // degrees
  rotY: number; // degrees
  rotZ: number; // degrees
  scale: number;
}

export interface ScannedZipTextureEntry {
  entryPath: string;
  fileName: string;
  width?: number;
  height?: number;
  byteSize: number;
  dataUrl: string;
}

export interface ScannedCosmeticZip {
  zipFileName: string;
  zipFilePath: string;
  fileSize: number;
  modifiedAt: string;
  suggestedName: string;
  javaModels: CosmeticJavaModelFile[];
  textures: ScannedZipTextureEntry[];
  warnings: string[];
}

export interface CosmeticModelTexture {
  index: number;
  name: string;
  dataUrl: string;
  width?: number;
  height?: number;
  uvWidth?: number;
  uvHeight?: number;
}

export interface CosmeticAnimationKeyframe {
  time: number; // seconds
  value: [number, number, number];
  interpolation?: 'linear' | 'catmullrom' | 'bezier' | 'step';
}

export interface CosmeticBoneAnimation {
  boneName: string;
  rotation?: CosmeticAnimationKeyframe[];
  position?: CosmeticAnimationKeyframe[];
  scale?: CosmeticAnimationKeyframe[];
}

export interface CosmeticModelAnimation {
  name: string;
  length: number; // seconds
  loop: 'loop' | 'once' | 'hold';
  bones: CosmeticBoneAnimation[];
}

export interface StoreCosmeticItem {
  id: string;
  name: string;
  category: CosmeticCategory;
  description: string;
  rarity: CosmeticRarity;
  priceCents: number; // 0 = Free
  currency: 'USD';
  published: boolean;
  featured: boolean;
  checkoutUrl: string; // Optional real payment link (Stripe / Tebex / Ko-fi / etc.)
  textureDataUrl: string | null; // Validated PNG for capes or primary 3D model UV texture
  modelTextures?: CosmeticModelTexture[]; // All textures for multi-texture Blockbench models
  modelAnimations?: CosmeticModelAnimation[]; // Keyframe animations imported from Blockbench
  catalogPhotoDataUrl?: string | null; // Optional custom Store Catalog display photo
  previewColor: string;
  width?: number;
  height?: number;
  hasTransparency?: boolean;
  sourceZipName?: string;
  modelId?: string | null;
  modelName?: string | null;
  javaModels?: CosmeticJavaModelFile[];
  modelTransform?: CosmeticModelTransform;
  createdAt: string;
  updatedAt: string;
}

export interface PlayerCosmeticInventory {
  uuid: string; // 32-char lowercase UUID
  username: string;
  ownedItemIds: string[];
  equipped: Partial<Record<CosmeticCategory, string | null>>;
  optedIn: boolean;
  updatedAt: string;
}

export interface StoreAuditEntry {
  id: string;
  action:
    | 'create_item'
    | 'update_item'
    | 'delete_item'
    | 'grant_item'
    | 'revoke_item'
    | 'claim_free'
    | 'dev_test_purchase'
    | 'equip_item';
  itemId?: string;
  itemName?: string;
  targetUuid?: string;
  targetUsername?: string;
  actor: string;
  mode: 'local-dev' | 'remote';
  details: string;
  timestamp: string;
}

export interface CosmeticsStoreState {
  mode: 'local-dev' | 'remote';
  backendUrl: string;
  connected: boolean;
  liveSyncState?: 'connected' | 'reconnecting' | 'disconnected' | 'local-dev';
  statusMessage: string;
  items: StoreCosmeticItem[];
  inventories: PlayerCosmeticInventory[];
  auditLog: StoreAuditEntry[];
  categories: CosmeticCategoryDef[];
  rarities: CosmeticRarityDef[];
}

// ---------- Blockbench Model Library (Owner Studio) ----------

export type CosmeticEditionSupport = 'java' | 'unsupported';

export type ModelFormatKind =
  | 'ember-package'
  | 'bbmodel-generic'
  | 'bbmodel-project'
  | 'java-entity-model'
  | 'cape-png'
  | 'unsupported';

export type ModelCompatibilityStatus = 'compatible' | 'warning' | 'incompatible';

export interface ModelValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

export interface BlockbenchModelAsset {
  id: string;
  name: string;
  cosmeticType: CosmeticCategory;
  supportedEdition: CosmeticEditionSupport;
  formatKind: ModelFormatKind;
  formatVersion: string;
  compatibility: ModelCompatibilityStatus;
  issues: ModelValidationIssue[];
  javaModel: CosmeticJavaModelFile | null;
  textureDataUrl: string | null;
  textureFileName: string | null;
  textureWidth?: number;
  textureHeight?: number;
  textures?: CosmeticModelTexture[];
  animations?: CosmeticModelAnimation[];
  thumbnailDataUrl: string | null;
  hasBbmodelSource: boolean;
  bbmodelFileName?: string | null;
  defaultTransform: CosmeticModelTransform;
  boneCount: number;
  cubeCount: number;
  source: 'blockbench-plugin' | 'package-import' | 'manual-files';
  sourceFileName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BlockbenchAppStatus {
  desktopInstalled: boolean;
  desktopPath: string | null;
  pluginFilePath: string;
  pluginExists: boolean;
  bridgeRunning: boolean;
  bridgePort: number;
  bridgeToken: string;
}

export interface ManualModelImportInput {
  name?: string;
  cosmeticType: CosmeticCategory;
  javaFileName?: string | null;
  javaContent?: string | null;
  textureFileName?: string | null;
  textureDataUrl?: string | null;
  extraTextures?: Array<{ name: string; dataUrl: string }>;
  thumbnailDataUrl?: string | null;
  bbmodelFileName?: string | null;
  bbmodelContent?: string | null;
  defaultTransform?: CosmeticModelTransform;
}

export interface ModelDeleteResult {
  deleted: boolean;
  blockedByItems?: Array<{ id: string; name: string; published: boolean }>;
}

// ---------- In-Game Ember Client Config (shared with ember-mod) ----------

export interface HudPosition {
  x: number; // 0..1 normalized screen coordinate
  y: number; // 0..1 normalized screen coordinate
  scale: number; // 0.5..2.0
}

export interface Waypoint {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  dimension: 'minecraft:overworld' | 'minecraft:the_nether' | 'minecraft:the_end';
  color: string;
  enabled: boolean;
}

export interface EmberClientConfig {
  schemaVersion: number;
  menuKeybind: string; // e.g. 'RSHIFT'
  themeAccent: string;
  modules: {
    fps: {
      enabled: boolean;
      hud: HudPosition;
      showBackground: boolean;
      label: string;
    };
    keystrokes: {
      enabled: boolean;
      hud: HudPosition;
      showSpace: boolean;
      showMouseButtons: boolean;
      showCpsInMouse: boolean;
      chromaDisabledAlways: true;
    };
    cps: {
      enabled: boolean;
      hud: HudPosition;
      showRightClick: boolean;
      showBackground: boolean;
    };
    coordinates: {
      enabled: boolean;
      hud: HudPosition;
      showDirection: boolean;
      showBiome: boolean;
      showBackground: boolean;
    };
    armorStatus: {
      enabled: boolean;
      hud: HudPosition;
      showDurabilityPercent: boolean;
      showStatusEffects: boolean;
    };
    zoom: {
      enabled: boolean;
      keybind: string; // e.g. 'C'
      zoomFactor: number; // 2.0 to 8.0
      smoothCamera: boolean;
      scrollAdjust: boolean;
    };
    waypoints: {
      enabled: boolean;
      toggleKeybind: string; // e.g. 'B'
      showDistance: boolean;
      maxRenderDistance: number;
      items: Waypoint[];
    };
    capes: {
      enabled: boolean;
      renderOwnCape: boolean;
      renderOtherEmberCapes: boolean;
      respectMojangCapes: true;
    };
    performance: {
      enabled: boolean;
      unfocusedFpsLimit: number; // 0 = disabled, or 15..60
      reduceParticlesWhenLowFps: boolean;
      fastCloudToggle: boolean;
    };
  };
}

export interface SystemInfo {
  appMode: AppMode;
  platform: NodeJS.Platform;
  arch: string;
  totalMemoryMb: number;
  freeMemoryMb: number;
  appVersion: string;
  dataDir: string;
  emberModJarBuilt: boolean;
}

// ---------- Minecraft: Bedrock Edition (Windows) ----------

export type BedrockChannel = 'release' | 'preview';

export interface BedrockWorldInfo {
  folderName: string;
  name: string;
  path: string;
  lastModified: string;
}

export interface BedrockPackInfo {
  id: string;
  name: string;
  description: string;
  folderName: string;
  path: string;
  packType: 'resource' | 'behavior' | 'skin';
}

export interface BedrockInstallationInfo {
  platformSupported: boolean;
  installed: boolean;
  releaseInstalled: boolean;
  releaseVersion: string | null;
  releasePackageFamily: string | null;
  releaseExePath: string | null;
  previewInstalled: boolean;
  previewVersion: string | null;
  previewPackageFamily: string | null;
  comMojangDir: string | null;
  worlds: BedrockWorldInfo[];
  packs: BedrockPackInfo[];
}

export interface BedrockProfile {
  id: string;
  name: string;
  description: string;
  channel: BedrockChannel;
  favorite: boolean;
  serverName?: string;
  serverHost?: string;
  serverPort?: number;
  createdAt: string;
  lastPlayedAt: string | null;
}

// ---------- In-App GitHub Releases Updater ----------

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseName: string;
  releaseNotes: string;
  releaseUrl: string;
  assetName: string | null;
  assetDownloadUrl: string | null;
  assetSize: number;
  assetSha256?: string | null;
  checkedAt: string;
  error?: string;
}

export type AutoUpdatePhase =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'waiting-for-game-exit'
  | 'installing'
  | 'available-manual'
  | 'up-to-date'
  | 'error';

export interface AutoUpdateStatus {
  phase: AutoUpdatePhase;
  currentVersion: string;
  latestVersion: string | null;
  progressPercent: number;
  message: string;
  releaseUrl: string;
  assetName: string | null;
  assetDownloadUrl: string | null;
  minecraftRunning: boolean;
  checkedAt: string | null;
  error?: string;
}

// ---------- Ember Social Hub (Satellite-Style Friends, Presence, DMs & Group Chats) ----------

export type SocialPresenceStatus = 'online' | 'in-game' | 'away' | 'offline';

export interface SocialFriend {
  uuid: string;
  username: string;
  status: SocialPresenceStatus;
  activity: string;
  edition?: GameEdition | null;
  mcVersion?: string | null;
  serverAddress?: string | null;
  lastSeenAt: string | null;
  since: string;
}

export interface SocialIncomingRequest {
  id: string;
  fromUuid: string;
  fromUsername: string;
  createdAt: string;
}

export interface SocialOutgoingRequest {
  id: string;
  toUuid: string;
  toUsername: string;
  createdAt: string;
}

export interface SocialTypingUser {
  uuid: string;
  username: string;
  expiresAt: number;
}

export interface SocialChannelMember {
  uuid: string;
  username: string;
  status: SocialPresenceStatus;
}

export interface SocialChannel {
  id: string;
  type: 'global' | 'dm' | 'group';
  name: string;
  ownerUuid: string | null;
  peerUuid: string | null;
  peerStatus: SocialPresenceStatus | null;
  members: SocialChannelMember[];
  memberCount: number;
  pinnedCount: number;
  lastMessageAt: string;
  lastMessagePreview: string;
  activeTypers: SocialTypingUser[];
}

export interface SocialMessage {
  id: string;
  channelId: string;
  authorUuid: string;
  authorUsername: string;
  content: string;
  attachmentDataUrl: string | null;
  attachmentName: string | null;
  reactions: Record<string, string[]>;
  pinned: boolean;
  createdAt: string;
}

export interface SocialHubState {
  mode: 'local-dev' | 'remote';
  backendUrl: string;
  connected: boolean;
  enabled: boolean;
  globalChatEnabled: boolean;
  maxGroupMembers: number;
  statusMessage: string;
  onlineCount: number;
  friends: SocialFriend[];
  incomingRequests: SocialIncomingRequest[];
  outgoingRequests: SocialOutgoingRequest[];
  channels: SocialChannel[];
}

export interface SocialChannelMessagesResponse {
  channelId: string;
  messages: SocialMessage[];
  pinnedMessages: SocialMessage[];
  activeTypers: SocialTypingUser[];
}

export interface SocialLiveEvent {
  event: 'social:updated' | 'social:typing' | 'social:presence';
  channelId?: string;
  type?: string;
  uuid?: string;
  username?: string;
  expiresAt?: number;
}

export interface EmberModDependencyEntry {
  modId: string;
  displayName: string;
  version: string;
  fileName: string;
  downloadUrl: string;
  sha256: string;
  existingFilePrefix?: string;
}

export interface EmberModManifestEntry {
  minecraftVersion: string;
  loader: LoaderType;
  minLoaderVersion: string;
  requiredJavaMajor: number;
  modId: string;
  modVersion: string;
  fileName: string;
  packagedRelativePath: string;
  downloadUrl: string;
  sha256: string;
  dependencies: EmberModDependencyEntry[];
}

export type EmberModProfileState =
  | 'ready'
  | 'needs-install'
  | 'outdated'
  | 'corrupted'
  | 'unsupported'
  | 'disabled';

export interface EmberModProfileStatus {
  profileId: string;
  state: EmberModProfileState;
  compatible: boolean;
  emberModEnabled: boolean;
  message: string;
  matchedEntry: EmberModManifestEntry | null;
  installedModFile: string | null;
  managedFiles: string[];
  supportedTargets: Array<{
    minecraftVersion: string;
    loader: LoaderType;
    minLoaderVersion: string;
    modVersion: string;
    requiredJavaMajor: number;
  }>;
}

export interface EmberModInstallResult {
  installed: boolean;
  skipped: boolean;
  updatedFiles: string[];
  status: EmberModProfileStatus;
}
