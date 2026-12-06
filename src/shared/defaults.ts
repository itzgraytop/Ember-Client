import type {
  AppearanceSettings,
  CosmeticCategoryDef,
  CosmeticModelTransform,
  CosmeticRarityDef,
  EmberClientConfig,
  LauncherSettings,
  ThemePresetId,
} from './types';

export const DEFAULT_COSMETIC_MODEL_TRANSFORM: CosmeticModelTransform = {
  anchor: 'body',
  offsetX: 0,
  offsetY: 0,
  offsetZ: 0,
  rotX: 0,
  rotY: 0,
  rotZ: 0,
  scale: 1,
};

export const DEFAULT_COSMETIC_CATEGORIES: CosmeticCategoryDef[] = [
  { id: 'cape', label: 'Capes', builtIn: true },
  { id: 'wings', label: 'Wings', builtIn: true },
  { id: 'aura', label: 'Auras', builtIn: true },
  { id: 'hat', label: 'Hats', builtIn: true },
  { id: 'cloak', label: 'Cloaks', builtIn: true },
  { id: 'badge', label: 'Badges', builtIn: true },
];

export const DEFAULT_COSMETIC_RARITIES: CosmeticRarityDef[] = [
  { id: 'common', label: 'Common', color: '#a1a1aa', builtIn: true },
  { id: 'rare', label: 'Rare', color: '#38bdf8', builtIn: true },
  { id: 'epic', label: 'Epic', color: '#c084fc', builtIn: true },
  { id: 'legendary', label: 'Legendary', color: '#f59e0b', builtIn: true },
  { id: 'founder', label: 'Founder', color: '#ef4444', builtIn: true },
];

export function mergeCosmeticCategories(
  custom?: CosmeticCategoryDef[],
  hidden?: string[]
): CosmeticCategoryDef[] {
  const hiddenSet = new Set((hidden ?? []).map((s) => s.toLowerCase()));
  const map = new Map<string, CosmeticCategoryDef>();
  for (const c of DEFAULT_COSMETIC_CATEGORIES) {
    if (!hiddenSet.has(c.id)) map.set(c.id, c);
  }
  for (const c of custom ?? []) {
    if (c?.id && c?.label && !hiddenSet.has(c.id) && !map.has(c.id)) {
      map.set(c.id, { id: c.id, label: c.label, builtIn: false });
    }
  }
  return Array.from(map.values());
}

export function mergeCosmeticRarities(
  custom?: CosmeticRarityDef[],
  hidden?: string[]
): CosmeticRarityDef[] {
  const hiddenSet = new Set((hidden ?? []).map((s) => s.toLowerCase()));
  const map = new Map<string, CosmeticRarityDef>();
  for (const r of DEFAULT_COSMETIC_RARITIES) {
    if (!hiddenSet.has(r.id)) map.set(r.id, r);
  }
  for (const r of custom ?? []) {
    if (r?.id && r?.label && !hiddenSet.has(r.id) && !map.has(r.id)) {
      map.set(r.id, {
        id: r.id,
        label: r.label,
        color: /^#[0-9a-fA-F]{6}$/.test(r.color || '') ? r.color : '#ef4444',
        builtIn: false,
      });
    }
  }
  return Array.from(map.values());
}

export interface ThemePresetDefinition {
  id: ThemePresetId;
  name: string;
  description: string;
  accent: string;
  bgBase: string;
  bgSurface: string;
  bgElevated: string;
  borderColor: string;
  emberGlow: string;
}

export const THEME_PRESETS: Record<ThemePresetId, ThemePresetDefinition> = {
  'crimson-ember': {
    id: 'crimson-ember',
    name: 'Crimson Ember',
    description: 'Signature near-black obsidian with deep dark-red panels and crimson highlights.',
    accent: '#dc2626',
    bgBase: '#090708',
    bgSurface: '#130c0e',
    bgElevated: '#1b1114',
    borderColor: '#3a171c',
    emberGlow: 'rgba(220, 38, 38, 0.22)',
  },
  'obsidian-blood': {
    id: 'obsidian-blood',
    name: 'Obsidian Blood',
    description: 'Deeper charcoal contrast with muted burgundy borders and rich scarlet focus.',
    accent: '#b91c1c',
    bgBase: '#070607',
    bgSurface: '#100a0c',
    bgElevated: '#170e11',
    borderColor: '#301318',
    emberGlow: 'rgba(185, 28, 28, 0.18)',
  },
  'molten-hearth': {
    id: 'molten-hearth',
    name: 'Molten Hearth',
    description: 'Warm ember-orange crimson accents over dark volcanic surfaces.',
    accent: '#ea580c',
    bgBase: '#0b0807',
    bgSurface: '#150f0d',
    bgElevated: '#1e1512',
    borderColor: '#3f2017',
    emberGlow: 'rgba(234, 88, 12, 0.22)',
  },
  'ash-carbon': {
    id: 'ash-carbon',
    name: 'Ash Carbon',
    description: 'Neutral dark carbon panels with subtle ruby red accents.',
    accent: '#e11d48',
    bgBase: '#0b0b0d',
    bgSurface: '#141418',
    bgElevated: '#1c1c22',
    borderColor: '#2c2329',
    emberGlow: 'rgba(225, 29, 72, 0.18)',
  },
  'slate-noir': {
    id: 'slate-noir',
    name: 'Slate Noir',
    description: 'Minimal cool-dark slate with restrained red-amber action highlights.',
    accent: '#ef4444',
    bgBase: '#0a0c10',
    bgSurface: '#12161d',
    bgElevated: '#191f28',
    borderColor: '#27303f',
    emberGlow: 'rgba(239, 68, 68, 0.16)',
  },
};

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  preset: 'crimson-ember',
  accentColor: '#dc2626',
  uiScale: 1,
  density: 'comfortable',
  reducedEffects: false,
  homeCards: {
    quickStats: true,
    recentProfiles: true,
    clientModules: true,
    voiceChatTip: true,
  },
};

export const DEFAULT_JVM_ARGS =
  '-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20';

export function createDefaultLauncherSettings(logsDirectory: string): LauncherSettings {
  return {
    activeEdition: 'java',
    ownerStudioEnabled: false,
    appearance: { ...DEFAULT_APPEARANCE, homeCards: { ...DEFAULT_APPEARANCE.homeCards } },
    memoryMb: 4096,
    minMemoryMb: 1024,
    javaPath: '',
    resolutionWidth: 1280,
    resolutionHeight: 720,
    fullscreen: false,
    customJvmArgs: DEFAULT_JVM_ARGS,
    downloadConcurrency: 6,
    defaultProfileBehavior: 'last-played',
    defaultProfileId: null,
    startupBehavior: 'keep-open',
    logsDirectory,
    microsoftClientId: '',
    capeBackendUrl: '',
    telemetryOptIn: false,
    privacyMaskUsernamesInLogs: false,
  };
}

export function createDefaultEmberClientConfig(): EmberClientConfig {
  return {
    schemaVersion: 1,
    menuKeybind: 'RSHIFT',
    themeAccent: '#dc2626',
    modules: {
      fps: {
        enabled: true,
        hud: { x: 0.02, y: 0.03, scale: 1.0 },
        showBackground: true,
        label: 'FPS',
      },
      keystrokes: {
        enabled: true,
        hud: { x: 0.02, y: 0.14, scale: 1.0 },
        showSpace: true,
        showMouseButtons: true,
        showCpsInMouse: true,
        chromaDisabledAlways: true,
      },
      cps: {
        enabled: true,
        hud: { x: 0.02, y: 0.36, scale: 1.0 },
        showRightClick: true,
        showBackground: true,
      },
      coordinates: {
        enabled: true,
        hud: { x: 0.02, y: 0.44, scale: 1.0 },
        showDirection: true,
        showBiome: true,
        showBackground: true,
      },
      armorStatus: {
        enabled: true,
        hud: { x: 0.84, y: 0.72, scale: 1.0 },
        showDurabilityPercent: true,
        showStatusEffects: true,
      },
      zoom: {
        enabled: true,
        keybind: 'C',
        zoomFactor: 4.0,
        smoothCamera: true,
        scrollAdjust: true,
      },
      waypoints: {
        enabled: true,
        toggleKeybind: 'B',
        showDistance: true,
        maxRenderDistance: 2000,
        items: [],
      },
      capes: {
        enabled: true,
        renderOwnCape: true,
        renderOtherEmberCapes: true,
        respectMojangCapes: true,
      },
      performance: {
        enabled: true,
        unfocusedFpsLimit: 30,
        reduceParticlesWhenLowFps: false,
        fastCloudToggle: true,
      },
    },
  };
}

/**
 * Ensures user-chosen accent hex stays readable on dark backgrounds by
 * enforcing minimum luminance and valid hex format.
 */
export function sanitizeAccentColor(hex: string, fallback = '#dc2626'): string {
  const cleaned = hex.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(cleaned)) return fallback;
  const r = parseInt(cleaned.slice(1, 3), 16);
  const g = parseInt(cleaned.slice(3, 5), 16);
  const b = parseInt(cleaned.slice(5, 7), 16);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (luminance < 0.14) {
    // Lift overly dark colors so buttons and focus indicators stay accessible
    const lift = (c: number) => Math.min(255, Math.round(c + 95));
    return `#${lift(r).toString(16).padStart(2, '0')}${lift(g)
      .toString(16)
      .padStart(2, '0')}${lift(b).toString(16).padStart(2, '0')}`;
  }
  return cleaned;
}

export interface KeybindConflict {
  keybind: string;
  actions: string[];
}

export function detectKeybindConflicts(config: EmberClientConfig): KeybindConflict[] {
  const bindings: Array<{ action: string; key: string }> = [
    { action: 'Open Ember Menu', key: config.menuKeybind.toUpperCase() },
    { action: 'Zoom', key: config.modules.zoom.keybind.toUpperCase() },
    { action: 'Toggle Waypoints', key: config.modules.waypoints.toggleKeybind.toUpperCase() },
  ];

  // Common Minecraft defaults to warn about
  const vanillaDefaults: Record<string, string> = {
    W: 'Minecraft Move Forward',
    A: 'Minecraft Strafe Left',
    S: 'Minecraft Move Back',
    D: 'Minecraft Strafe Right',
    E: 'Minecraft Inventory',
    Q: 'Minecraft Drop Item',
    T: 'Minecraft Chat',
    F3: 'Minecraft Debug Screen',
    ESCAPE: 'Minecraft Pause Menu',
  };

  const map = new Map<string, string[]>();
  for (const b of bindings) {
    if (!b.key) continue;
    const list = map.get(b.key) ?? [];
    list.push(b.action);
    if (vanillaDefaults[b.key] && !list.includes(vanillaDefaults[b.key])) {
      list.push(vanillaDefaults[b.key]);
    }
    map.set(b.key, list);
  }

  const conflicts: KeybindConflict[] = [];
  for (const [keybind, actions] of map.entries()) {
    if (actions.length > 1) {
      conflicts.push({ keybind, actions });
    }
  }
  return conflicts;
}
