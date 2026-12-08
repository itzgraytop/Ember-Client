import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import type {
  CosmeticCategory,
  CosmeticCategoryDef,
  CosmeticJavaModelFile,
  CosmeticModelAnimation,
  CosmeticModelTexture,
  CosmeticModelTransform,
  CosmeticRarity,
  CosmeticRarityDef,
  CosmeticsStoreState,
  PlayerCosmeticInventory,
  ScannedCosmeticZip,
  ScannedZipTextureEntry,
  StoreAuditEntry,
  StoreCosmeticItem,
} from '../../shared/types';
import {
  DEFAULT_COSMETIC_CATEGORIES,
  DEFAULT_COSMETIC_RARITIES,
  mergeCosmeticCategories,
  mergeCosmeticRarities,
} from '../../shared/defaults';
import { convertBbmodelToJavaModel } from '../../shared/bbmodelConverter';
import {
  appendLauncherLog,
  getAppPaths,
  getEffectiveBackendUrl,
  getStudioAuthHeaders,
  readJsonFile,
  writeJsonAtomic,
} from '../storage';
import { validateCapePngBuffer } from '../capes/capeService';

interface LocalStoreDb {
  items: StoreCosmeticItem[];
  inventories: PlayerCosmeticInventory[];
  auditLog: StoreAuditEntry[];
  customCategories?: CosmeticCategoryDef[];
  customRarities?: CosmeticRarityDef[];
  hiddenCategories?: string[];
  hiddenRarities?: string[];
}

export interface CreateStoreItemInput {
  name: string;
  category: CosmeticCategory;
  description: string;
  rarity: CosmeticRarity;
  priceCents: number;
  published: boolean;
  featured: boolean;
  checkoutUrl?: string;
  textureDataUrl?: string | null;
  modelTextures?: CosmeticModelTexture[];
  modelAnimations?: CosmeticModelAnimation[];
  catalogPhotoDataUrl?: string | null;
  previewColor?: string;
  sourceZipName?: string;
  modelId?: string | null;
  modelName?: string | null;
  javaModels?: CosmeticJavaModelFile[];
  modelTransform?: CosmeticModelTransform;
}

export interface UpdateStoreItemInput {
  id: string;
  name?: string;
  category?: CosmeticCategory;
  description?: string;
  rarity?: CosmeticRarity;
  priceCents?: number;
  published?: boolean;
  featured?: boolean;
  checkoutUrl?: string;
  textureDataUrl?: string | null;
  modelTextures?: CosmeticModelTexture[];
  modelAnimations?: CosmeticModelAnimation[];
  catalogPhotoDataUrl?: string | null;
  previewColor?: string;
  sourceZipName?: string;
  modelId?: string | null;
  modelName?: string | null;
  javaModels?: CosmeticJavaModelFile[];
  modelTransform?: CosmeticModelTransform;
}

function getCosmeticsDir(): string {
  const dir = path.join(getAppPaths().root, 'cosmetics');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getCosmeticImportsDir(): string {
  const dir = path.join(getCosmeticsDir(), 'imports');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function slugifyId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function humanizeFileName(raw: string): string {
  return raw
    .replace(/\.zip$/i, '')
    .replace(/\.java$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function parseJavaModelMetadata(fileName: string, content: string): CosmeticJavaModelFile {
  const classMatch = content.match(/\bclass\s+([A-Za-z0-9_]+)/);
  const className = classMatch?.[1];

  let textureWidth: number | undefined;
  let textureHeight: number | undefined;
  const texFnMatch =
    content.match(/TexturedModelData\.of\([^,]+,\s*(\d+)\s*,\s*(\d+)\s*\)/) ??
    content.match(/LayerDefinition\.create\([^,]+,\s*(\d+)\s*,\s*(\d+)\s*\)/);
  if (texFnMatch) {
    textureWidth = parseInt(texFnMatch[1], 10);
    textureHeight = parseInt(texFnMatch[2], 10);
  } else {
    const wMatch = content.match(/\b(?:textureWidth|texWidth)\s*=\s*(\d+)/);
    const hMatch = content.match(/\b(?:textureHeight|texHeight)\s*=\s*(\d+)/);
    if (wMatch) textureWidth = parseInt(wMatch[1], 10);
    if (hMatch) textureHeight = parseInt(hMatch[1], 10);
  }

  const partSet = new Set<string>();
  const childRegex = /(?:addChild|addOrReplaceChild)\(\s*"([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = childRegex.exec(content)) !== null && partSet.size < 24) {
    partSet.add(m[1]);
  }
  if (partSet.size === 0) {
    const fieldRegex = /\b(?:ModelPart|ModelRenderer)\s+([A-Za-z0-9_]+)/g;
    while ((m = fieldRegex.exec(content)) !== null && partSet.size < 24) {
      partSet.add(m[1]);
    }
  }

  return {
    fileName,
    className,
    textureWidth,
    textureHeight,
    partNames: Array.from(partSet),
    content,
  };
}

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function parseCosmeticZipFile(zipFilePath: string): ScannedCosmeticZip {
  const stat = fs.statSync(zipFilePath);
  const zipFileName = path.basename(zipFilePath);
  const javaModels: CosmeticJavaModelFile[] = [];
  const textures: ScannedZipTextureEntry[] = [];
  const warnings: string[] = [];
  const bbmodelEntries: Array<{ fileName: string; content: string }> = [];

  try {
    const zip = new AdmZip(zipFilePath);
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      const entryPath = entry.entryName.replace(/\\/g, '/');
      if (entryPath.startsWith('__MACOSX/') || path.basename(entryPath).startsWith('._')) continue;

      const lower = entryPath.toLowerCase();
      if (lower.endsWith('.java')) {
        const buf = entry.getData();
        if (buf.length > 512 * 1024) {
          warnings.push(`Skipped ${path.basename(entryPath)} (>512 KB).`);
          continue;
        }
        const text = buf.toString('utf-8');
        javaModels.push(parseJavaModelMetadata(path.basename(entryPath), text));
      } else if (lower.endsWith('.bbmodel')) {
        const buf = entry.getData();
        if (buf.length <= 5 * 1024 * 1024) {
          bbmodelEntries.push({
            fileName: path.basename(entryPath),
            content: buf.toString('utf-8'),
          });
        }
      } else if (lower.endsWith('.png')) {
        const buf = entry.getData();
        if (buf.length > 2 * 1024 * 1024) {
          warnings.push(`Skipped ${path.basename(entryPath)} (>2 MB PNG limit).`);
          continue;
        }
        if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
          warnings.push(`Skipped ${path.basename(entryPath)} (not a valid PNG).`);
          continue;
        }
        const width = buf.readUInt32BE(16);
        const height = buf.readUInt32BE(20);
        textures.push({
          entryPath,
          fileName: path.basename(entryPath),
          width,
          height,
          byteSize: buf.length,
          dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
        });
      }
    }

    if (javaModels.length === 0 && bbmodelEntries.length > 0) {
      for (const bb of bbmodelEntries) {
        try {
          const converted = convertBbmodelToJavaModel(bb.content, bb.fileName);
          if (converted.cubeCount > 0) {
            javaModels.push(parseJavaModelMetadata(converted.javaFileName, converted.javaSource));
          }
          if (textures.length === 0 && converted.textureDataUrl) {
            const b64Idx = converted.textureDataUrl.indexOf(',');
            const buf =
              b64Idx >= 0 ? Buffer.from(converted.textureDataUrl.slice(b64Idx + 1), 'base64') : null;
            if (buf && buf.length >= 24 && buf.subarray(0, 8).equals(PNG_MAGIC)) {
              textures.push({
                entryPath: converted.textureFileName || 'texture.png',
                fileName: converted.textureFileName || 'texture.png',
                width: buf.readUInt32BE(16),
                height: buf.readUInt32BE(20),
                byteSize: buf.length,
                dataUrl: converted.textureDataUrl,
              });
            }
          }
        } catch (err) {
          warnings.push(
            `Could not convert ${bb.fileName}: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    }
  } catch (err) {
    warnings.push(`Could not read zip archive: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (javaModels.length === 0 && textures.length === 0 && warnings.length === 0) {
    warnings.push('No .java / .bbmodel model files or .png textures found inside this .zip.');
  }

  const suggestedName =
    humanizeFileName(zipFileName) ||
    (javaModels[0]?.className ? humanizeFileName(javaModels[0].className) : 'Custom Cosmetic');

  return {
    zipFileName,
    zipFilePath,
    fileSize: stat.size,
    modifiedAt: stat.mtime.toISOString(),
    suggestedName,
    javaModels,
    textures,
    warnings,
  };
}

export function scanCosmeticImportZips(): { folderPath: string; zips: ScannedCosmeticZip[] } {
  const folderPath = getCosmeticImportsDir();
  const entries = fs
    .readdirSync(folderPath, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.toLowerCase().endsWith('.zip'))
    .map((d) => {
      const full = path.join(folderPath, d.name);
      return { full, mtimeMs: fs.statSync(full).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  const zips = entries.map((e) => parseCosmeticZipFile(e.full));
  return { folderPath, zips };
}

export function copyZipIntoImportsFolder(sourceZipPath: string): ScannedCosmeticZip {
  const importsDir = getCosmeticImportsDir();
  const base = path.basename(sourceZipPath);
  const destPath = path.join(importsDir, base);
  if (path.resolve(sourceZipPath).toLowerCase() !== path.resolve(destPath).toLowerCase()) {
    fs.copyFileSync(sourceZipPath, destPath);
  }
  return parseCosmeticZipFile(destPath);
}

function getDbPath(): string {
  return path.join(getCosmeticsDir(), 'store-db.json');
}

function getRemoteBackendUrl(): string | null {
  return getEffectiveBackendUrl();
}

export async function fetchRemoteSyncRevision(): Promise<string | null> {
  const remoteUrl = getRemoteBackendUrl();
  if (!remoteUrl) return null;
  try {
    const res = await fetch(`${remoteUrl}/api/v1/version`, {
      headers: { Accept: 'application/json', 'User-Agent': 'EmberClient/0.1.0' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { revision?: string | number };
    return data.revision !== undefined ? String(data.revision) : null;
  } catch {
    return null;
  }
}

function validateCheckoutUrl(urlStr?: string): string {
  const trimmed = (urlStr ?? '').trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Checkout URL must be a valid https:// web address.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Checkout URL must use https:// for payment security.');
  }
  return parsed.toString();
}

function loadLocalStoreDb(): LocalStoreDb {
  const dbPath = getDbPath();
  if (!fs.existsSync(dbPath)) {
    const now = new Date().toISOString();
    const starter: LocalStoreDb = {
      items: [
        {
          id: 'starter-ember-badge',
          name: 'Ember Pioneer Badge',
          category: 'badge',
          description: 'Complimentary Ember Client nameplate emblem for early players.',
          rarity: 'rare',
          priceCents: 0,
          currency: 'USD',
          published: true,
          featured: true,
          checkoutUrl: '',
          textureDataUrl: null,
          previewColor: '#dc2626',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'starter-crimson-wings',
          name: 'Ashen Flame Wings',
          category: 'wings',
          description: 'Dark obsidian wings tipped with restrained crimson ember accents.',
          rarity: 'legendary',
          priceCents: 699,
          currency: 'USD',
          published: true,
          featured: true,
          checkoutUrl: '',
          textureDataUrl: null,
          previewColor: '#b91c1c',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'starter-ember-aura',
          name: 'Cinder Trail Aura',
          category: 'aura',
          description: 'Subtle floating ember sparks around your player in Ember-enabled profiles.',
          rarity: 'epic',
          priceCents: 499,
          currency: 'USD',
          published: true,
          featured: false,
          checkoutUrl: '',
          textureDataUrl: null,
          previewColor: '#ea580c',
          createdAt: now,
          updatedAt: now,
        },
      ],
      inventories: [],
      auditLog: [],
    };
    writeJsonAtomic(dbPath, starter);
    return starter;
  }

  return readJsonFile<LocalStoreDb>(dbPath, {
    items: [],
    inventories: [],
    auditLog: [],
  });
}

function saveLocalStoreDb(db: LocalStoreDb): void {
  writeJsonAtomic(getDbPath(), db);
}

function getOrCreateInventory(
  db: LocalStoreDb,
  uuid: string,
  username: string
): PlayerCosmeticInventory {
  const normalized = uuid.replace(/-/g, '').toLowerCase();
  let inv = db.inventories.find((i) => i.uuid === normalized);
  if (!inv) {
    inv = {
      uuid: normalized,
      username,
      ownedItemIds: [],
      equipped: {},
      optedIn: true,
      updatedAt: new Date().toISOString(),
    };
    db.inventories.unshift(inv);
  } else if (username) {
    inv.username = username;
  }
  return inv;
}

export async function getStoreState(): Promise<CosmeticsStoreState> {
  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    try {
      const res = await fetch(`${remoteUrl}/api/v1/store/state`, {
        headers: { Accept: 'application/json', 'User-Agent': 'EmberClient/0.1.0' },
      });
      if (res.ok) {
        const data = (await res.json()) as LocalStoreDb;
        return {
          mode: 'remote',
          backendUrl: remoteUrl,
          connected: true,
          statusMessage: `Connected to Ember Store Backend at ${remoteUrl}.`,
          items: data.items ?? [],
          inventories: data.inventories ?? [],
          auditLog: data.auditLog ?? [],
          categories: mergeCosmeticCategories(data.customCategories, data.hiddenCategories),
          rarities: mergeCosmeticRarities(data.customRarities, data.hiddenRarities),
        };
      }
      const localFallback = loadLocalStoreDb();
      return {
        mode: 'remote',
        backendUrl: remoteUrl,
        connected: false,
        statusMessage: `Configured store backend returned HTTP ${res.status}. Showing local catalog.`,
        items: localFallback.items ?? [],
        inventories: localFallback.inventories ?? [],
        auditLog: localFallback.auditLog ?? [],
        categories: mergeCosmeticCategories(localFallback.customCategories, localFallback.hiddenCategories),
        rarities: mergeCosmeticRarities(localFallback.customRarities, localFallback.hiddenRarities),
      };
    } catch (err) {
      const localFallback = loadLocalStoreDb();
      return {
        mode: 'remote',
        backendUrl: remoteUrl,
        connected: false,
        statusMessage: `Store backend unreachable (${err instanceof Error ? err.message : 'offline'}). Showing local catalog.`,
        items: localFallback.items ?? [],
        inventories: localFallback.inventories ?? [],
        auditLog: localFallback.auditLog ?? [],
        categories: mergeCosmeticCategories(localFallback.customCategories, localFallback.hiddenCategories),
        rarities: mergeCosmeticRarities(localFallback.customRarities, localFallback.hiddenRarities),
      };
    }
  }

  const localDb = loadLocalStoreDb();
  return {
    mode: 'local-dev',
    backendUrl: '',
    connected: false,
    statusMessage:
      'Local Store Mode — items published in Ember Client Studio appear immediately in Ember Client on this PC. Configure an HTTPS backend URL in Settings and real checkout links (Stripe/Tebex/Ko-fi) to sell to other players online.',
    items: localDb.items ?? [],
    inventories: localDb.inventories ?? [],
    auditLog: localDb.auditLog ?? [],
    categories: mergeCosmeticCategories(localDb.customCategories, localDb.hiddenCategories),
    rarities: mergeCosmeticRarities(localDb.customRarities, localDb.hiddenRarities),
  };
}

export async function createCosmeticCategory(
  label: string,
  _actor: string
): Promise<CosmeticCategoryDef> {
  const cleanLabel = label.trim().slice(0, 32);
  const id = slugifyId(cleanLabel);
  if (!cleanLabel || !id) throw new Error('Enter a valid category name.');

  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/store/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
      body: JSON.stringify({ id, label: cleanLabel }),
    });
    if (!res.ok) {
      throw new Error(`Could not create category (HTTP ${res.status}). Check your Studio Admin Token in Settings.`);
    }
    return (await res.json()) as CosmeticCategoryDef;
  }

  const db = loadLocalStoreDb();
  db.hiddenCategories = (db.hiddenCategories ?? []).filter((h) => h !== id);
  db.customCategories = db.customCategories ?? [];
  const isBuiltIn = DEFAULT_COSMETIC_CATEGORIES.some((c) => c.id === id);
  const def: CosmeticCategoryDef = { id, label: cleanLabel, builtIn: isBuiltIn };
  if (!isBuiltIn) {
    const idx = db.customCategories.findIndex((c) => c.id === id);
    if (idx >= 0) db.customCategories[idx] = def;
    else db.customCategories.push(def);
  }
  saveLocalStoreDb(db);
  return def;
}

export async function deleteCosmeticCategory(id: string): Promise<void> {
  const cleanId = slugifyId(id);
  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/store/categories/${encodeURIComponent(cleanId)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
    });
    if (!res.ok) throw new Error(`Could not delete category (HTTP ${res.status}).`);
    return;
  }
  const db = loadLocalStoreDb();
  db.customCategories = (db.customCategories ?? []).filter((c) => c.id !== cleanId);
  db.hiddenCategories = db.hiddenCategories ?? [];
  if (!db.hiddenCategories.includes(cleanId)) db.hiddenCategories.push(cleanId);
  saveLocalStoreDb(db);
}

export async function createCosmeticRarity(
  label: string,
  color: string,
  _actor: string
): Promise<CosmeticRarityDef> {
  const cleanLabel = label.trim().slice(0, 32);
  const id = slugifyId(cleanLabel);
  const cleanColor = /^#[0-9a-fA-F]{6}$/.test(color.trim()) ? color.trim() : '#ef4444';
  if (!cleanLabel || !id) throw new Error('Enter a valid rarity name.');

  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/store/rarities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
      body: JSON.stringify({ id, label: cleanLabel, color: cleanColor }),
    });
    if (!res.ok) {
      throw new Error(`Could not create rarity (HTTP ${res.status}). Check your Studio Admin Token in Settings.`);
    }
    return (await res.json()) as CosmeticRarityDef;
  }

  const db = loadLocalStoreDb();
  db.hiddenRarities = (db.hiddenRarities ?? []).filter((h) => h !== id);
  db.customRarities = db.customRarities ?? [];
  const isBuiltIn = DEFAULT_COSMETIC_RARITIES.some((r) => r.id === id);
  const def: CosmeticRarityDef = { id, label: cleanLabel, color: cleanColor, builtIn: isBuiltIn };
  if (!isBuiltIn) {
    const idx = db.customRarities.findIndex((r) => r.id === id);
    if (idx >= 0) db.customRarities[idx] = def;
    else db.customRarities.push(def);
  }
  saveLocalStoreDb(db);
  return def;
}

export async function deleteCosmeticRarity(id: string): Promise<void> {
  const cleanId = slugifyId(id);
  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/store/rarities/${encodeURIComponent(cleanId)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
    });
    if (!res.ok) throw new Error(`Could not delete rarity (HTTP ${res.status}).`);
    return;
  }
  const db = loadLocalStoreDb();
  db.customRarities = (db.customRarities ?? []).filter((r) => r.id !== cleanId);
  db.hiddenRarities = db.hiddenRarities ?? [];
  if (!db.hiddenRarities.includes(cleanId)) db.hiddenRarities.push(cleanId);
  saveLocalStoreDb(db);
}

export async function resetCosmeticDefaults(): Promise<void> {
  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/store/reset-defaults`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
    });
    if (!res.ok) throw new Error(`Could not reset defaults (HTTP ${res.status}).`);
    return;
  }
  const db = loadLocalStoreDb();
  db.hiddenCategories = [];
  db.hiddenRarities = [];
  saveLocalStoreDb(db);
}

function validateCatalogPhoto(photoDataUrl?: string | null): string | null {
  if (!photoDataUrl) return null;
  const match = photoDataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/);
  if (!match) {
    throw new Error('Store catalog photo must be a PNG, JPG, WebP, or GIF image.');
  }
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > 2 * 1024 * 1024) {
    throw new Error('Store catalog photo exceeds 2 MB limit.');
  }
  return photoDataUrl;
}

function validateAndPersistTexture(
  itemId: string,
  category: CosmeticCategory,
  textureDataUrl?: string | null
): {
  textureDataUrl: string | null;
  width?: number;
  height?: number;
  hasTransparency?: boolean;
} {
  if (!textureDataUrl) {
    return { textureDataUrl: null };
  }

  if (category === 'cape') {
    const rawB64 = textureDataUrl.replace(/^data:image\/png;base64,/, '');
    const buffer = Buffer.from(rawB64, 'base64');
    const validation = validateCapePngBuffer(buffer);
    if (!validation.valid) {
      throw new Error(validation.error || 'Invalid cape PNG texture.');
    }
    fs.writeFileSync(path.join(getCosmeticsDir(), `${itemId}.png`), buffer);
    return {
      textureDataUrl: `data:image/png;base64,${rawB64}`,
      width: validation.width,
      height: validation.height,
      hasTransparency: validation.hasTransparency,
    };
  }

  // Non-cape cosmetic preview image (PNG/JPEG/WebP up to 2 MB)
  const match = textureDataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
  if (!match) {
    throw new Error('Cosmetic preview artwork must be a PNG, JPG, or WebP image.');
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 2 * 1024 * 1024) {
    throw new Error('Cosmetic image exceeds 2 MB limit.');
  }
  return { textureDataUrl };
}

export async function createStoreItem(
  input: CreateStoreItemInput,
  actor: string
): Promise<StoreCosmeticItem> {
  const name = input.name.trim();
  if (!name) throw new Error('Item name is required.');
  if (input.category === 'cape' && !input.textureDataUrl) {
    throw new Error('Capes require a validated 2:1 PNG texture (e.g. 64×32 or 128×64).');
  }

  const priceCents = Math.max(0, Math.round(Number(input.priceCents) || 0));
  const checkoutUrl = validateCheckoutUrl(input.checkoutUrl);
  const id = crypto.randomUUID();
  const tex = validateAndPersistTexture(id, input.category, input.textureDataUrl);
  const catalogPhotoDataUrl = validateCatalogPhoto(input.catalogPhotoDataUrl);

  const now = new Date().toISOString();
  const item: StoreCosmeticItem = {
    id,
    name,
    category: input.category,
    description: (input.description ?? '').trim() || 'Original Ember Client cosmetic.',
    rarity: input.rarity,
    priceCents,
    currency: 'USD',
    published: Boolean(input.published),
    featured: Boolean(input.featured),
    checkoutUrl,
    textureDataUrl: tex.textureDataUrl,
    modelTextures: input.modelTextures && input.modelTextures.length > 0 ? input.modelTextures : undefined,
    modelAnimations:
      input.modelAnimations && input.modelAnimations.length > 0 ? input.modelAnimations : undefined,
    catalogPhotoDataUrl,
    previewColor: input.previewColor || '#dc2626',
    width: tex.width,
    height: tex.height,
    hasTransparency: tex.hasTransparency,
    sourceZipName: input.sourceZipName,
    modelId: input.modelId ?? null,
    modelName: input.modelName ?? null,
    javaModels: input.javaModels && input.javaModels.length > 0 ? input.javaModels : undefined,
    modelTransform: input.modelTransform,
    createdAt: now,
    updatedAt: now,
  };

  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/store/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
      body: JSON.stringify({ item, actor }),
    });
    if (!res.ok) throw new Error(`Remote store rejected item creation (HTTP ${res.status}). Check your Studio Admin Token in Settings.`);
    return (await res.json()) as StoreCosmeticItem;
  }

  const db = loadLocalStoreDb();
  db.items.unshift(item);
  db.auditLog.unshift({
    id: crypto.randomUUID(),
    action: 'create_item',
    itemId: item.id,
    itemName: item.name,
    actor,
    mode: 'local-dev',
    details: `Created ${item.category} "${item.name}" (${priceCents === 0 ? 'Free' : `$${(priceCents / 100).toFixed(2)}`}) • ${item.published ? 'Published' : 'Draft'}`,
    timestamp: now,
  });
  saveLocalStoreDb(db);
  appendLauncherLog(`Studio created ${item.category} "${item.name}"`);
  return item;
}

export async function updateStoreItem(
  input: UpdateStoreItemInput,
  actor: string
): Promise<StoreCosmeticItem> {
  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/store/items/${encodeURIComponent(input.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
      body: JSON.stringify({ patch: input, actor }),
    });
    if (!res.ok) throw new Error(`Remote store update failed (HTTP ${res.status}). Check your Studio Admin Token in Settings.`);
    return (await res.json()) as StoreCosmeticItem;
  }

  const db = loadLocalStoreDb();
  const idx = db.items.findIndex((i) => i.id === input.id);
  if (idx < 0) throw new Error('Cosmetic item not found.');

  const current = db.items[idx];
  const nextCategory = input.category ?? current.category;
  const nextCheckout =
    input.checkoutUrl !== undefined ? validateCheckoutUrl(input.checkoutUrl) : current.checkoutUrl;

  let texInfo = {
    textureDataUrl: current.textureDataUrl,
    width: current.width,
    height: current.height,
    hasTransparency: current.hasTransparency,
  };
  if (input.textureDataUrl !== undefined && input.textureDataUrl !== current.textureDataUrl) {
    const validated = validateAndPersistTexture(current.id, nextCategory, input.textureDataUrl);
    texInfo = {
      textureDataUrl: validated.textureDataUrl,
      width: validated.width,
      height: validated.height,
      hasTransparency: validated.hasTransparency,
    };
  }

  const updated: StoreCosmeticItem = {
    ...current,
    name: input.name !== undefined ? input.name.trim() || current.name : current.name,
    category: nextCategory,
    description: input.description !== undefined ? input.description.trim() : current.description,
    rarity: input.rarity ?? current.rarity,
    priceCents:
      input.priceCents !== undefined
        ? Math.max(0, Math.round(Number(input.priceCents) || 0))
        : current.priceCents,
    published: input.published !== undefined ? input.published : current.published,
    featured: input.featured !== undefined ? input.featured : current.featured,
    checkoutUrl: nextCheckout,
    previewColor: input.previewColor ?? current.previewColor,
    catalogPhotoDataUrl:
      input.catalogPhotoDataUrl !== undefined
        ? validateCatalogPhoto(input.catalogPhotoDataUrl)
        : current.catalogPhotoDataUrl,
    sourceZipName: input.sourceZipName !== undefined ? input.sourceZipName : current.sourceZipName,
    modelId: input.modelId !== undefined ? input.modelId : current.modelId,
    modelName: input.modelName !== undefined ? input.modelName : current.modelName,
    javaModels: input.javaModels !== undefined ? input.javaModels : current.javaModels,
    modelTextures:
      input.modelTextures !== undefined ? input.modelTextures : current.modelTextures,
    modelAnimations:
      input.modelAnimations !== undefined ? input.modelAnimations : current.modelAnimations,
    modelTransform:
      input.modelTransform !== undefined ? input.modelTransform : current.modelTransform,
    ...texInfo,
    updatedAt: new Date().toISOString(),
  };

  db.items[idx] = updated;
  db.auditLog.unshift({
    id: crypto.randomUUID(),
    action: 'update_item',
    itemId: updated.id,
    itemName: updated.name,
    actor,
    mode: 'local-dev',
    details: `Updated "${updated.name}" (${updated.published ? 'Published' : 'Hidden'}, ${updated.priceCents === 0 ? 'Free' : `$${(updated.priceCents / 100).toFixed(2)}`})`,
    timestamp: updated.updatedAt,
  });
  saveLocalStoreDb(db);
  return updated;
}

export async function deleteStoreItem(itemId: string, actor: string): Promise<void> {
  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/store/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
      body: JSON.stringify({ actor }),
    });
    if (!res.ok) throw new Error(`Remote delete failed (HTTP ${res.status}). Check your Studio Admin Token in Settings.`);
    return;
  }

  const db = loadLocalStoreDb();
  const target = db.items.find((i) => i.id === itemId);
  db.items = db.items.filter((i) => i.id !== itemId);
  for (const inv of db.inventories) {
    inv.ownedItemIds = inv.ownedItemIds.filter((id) => id !== itemId);
    for (const key of Object.keys(inv.equipped) as CosmeticCategory[]) {
      if (inv.equipped[key] === itemId) inv.equipped[key] = null;
    }
  }
  db.auditLog.unshift({
    id: crypto.randomUUID(),
    action: 'delete_item',
    itemId,
    itemName: target?.name,
    actor,
    mode: 'local-dev',
    details: `Deleted store item "${target?.name ?? itemId}".`,
    timestamp: new Date().toISOString(),
  });
  saveLocalStoreDb(db);

  const pngPath = path.join(getCosmeticsDir(), `${itemId}.png`);
  if (fs.existsSync(pngPath)) fs.unlinkSync(pngPath);
}

export async function grantItemToPlayer(params: {
  uuid: string;
  username: string;
  itemId: string;
  actor: string;
}): Promise<PlayerCosmeticInventory> {
  const normalizedUuid = params.uuid.replace(/-/g, '').toLowerCase();
  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/store/grant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
      body: JSON.stringify({ ...params, uuid: normalizedUuid }),
    });
    if (!res.ok) throw new Error(`Remote grant failed (HTTP ${res.status}).`);
    return (await res.json()) as PlayerCosmeticInventory;
  }

  const db = loadLocalStoreDb();
  const item = db.items.find((i) => i.id === params.itemId);
  if (!item) throw new Error('Selected cosmetic does not exist.');

  const inv = getOrCreateInventory(db, normalizedUuid, params.username);
  if (!inv.ownedItemIds.includes(item.id)) {
    inv.ownedItemIds.push(item.id);
  }
  inv.updatedAt = new Date().toISOString();

  db.auditLog.unshift({
    id: crypto.randomUUID(),
    action: 'grant_item',
    itemId: item.id,
    itemName: item.name,
    targetUuid: normalizedUuid,
    targetUsername: params.username,
    actor: params.actor,
    mode: 'local-dev',
    details: `Granted "${item.name}" (${item.category}) to ${params.username}.`,
    timestamp: inv.updatedAt,
  });
  saveLocalStoreDb(db);
  return inv;
}

export async function revokeItemFromPlayer(params: {
  uuid: string;
  username: string;
  itemId: string;
  actor: string;
}): Promise<PlayerCosmeticInventory> {
  const normalizedUuid = params.uuid.replace(/-/g, '').toLowerCase();
  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/store/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
      body: JSON.stringify({ ...params, uuid: normalizedUuid }),
    });
    if (!res.ok) throw new Error(`Remote revoke failed (HTTP ${res.status}).`);
    return (await res.json()) as PlayerCosmeticInventory;
  }

  const db = loadLocalStoreDb();
  const item = db.items.find((i) => i.id === params.itemId);
  const inv = getOrCreateInventory(db, normalizedUuid, params.username);

  inv.ownedItemIds = inv.ownedItemIds.filter((id) => id !== params.itemId);
  for (const key of Object.keys(inv.equipped) as CosmeticCategory[]) {
    if (inv.equipped[key] === params.itemId) inv.equipped[key] = null;
  }
  inv.updatedAt = new Date().toISOString();

  db.auditLog.unshift({
    id: crypto.randomUUID(),
    action: 'revoke_item',
    itemId: params.itemId,
    itemName: item?.name,
    targetUuid: normalizedUuid,
    targetUsername: params.username,
    actor: params.actor,
    mode: 'local-dev',
    details: `Revoked "${item?.name ?? params.itemId}" from ${params.username}.`,
    timestamp: inv.updatedAt,
  });
  saveLocalStoreDb(db);
  return inv;
}

export async function purchaseOrClaimStoreItem(params: {
  uuid: string;
  username: string;
  itemId: string;
  allowLocalDevUnlock?: boolean;
}): Promise<{
  status: 'unlocked' | 'checkout-required';
  checkoutUrl?: string;
  inventory?: PlayerCosmeticInventory;
  message: string;
}> {
  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/store/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uuid: params.uuid.replace(/-/g, '').toLowerCase(),
        username: params.username,
        itemId: params.itemId,
      }),
    });
    const data = (await res.json()) as {
      status?: 'unlocked' | 'checkout-required';
      checkoutUrl?: string;
      inventory?: PlayerCosmeticInventory;
      message?: string;
      error?: string;
    };
    if (!res.ok || !data.status) {
      throw new Error(data.error || `Store request failed (HTTP ${res.status}).`);
    }
    return {
      status: data.status,
      checkoutUrl: data.checkoutUrl,
      inventory: data.inventory,
      message: data.message || 'Done.',
    };
  }

  const db = loadLocalStoreDb();
  const item = db.items.find((i) => i.id === params.itemId && i.published);
  if (!item) throw new Error('This cosmetic is no longer available in the store.');

  // Free item -> unlock immediately
  if (item.priceCents === 0) {
    const inv = getOrCreateInventory(db, params.uuid, params.username);
    if (!inv.ownedItemIds.includes(item.id)) {
      inv.ownedItemIds.push(item.id);
    }
    inv.updatedAt = new Date().toISOString();
    db.auditLog.unshift({
      id: crypto.randomUUID(),
      action: 'claim_free',
      itemId: item.id,
      itemName: item.name,
      targetUuid: inv.uuid,
      targetUsername: params.username,
      actor: params.username,
      mode: 'local-dev',
      details: `${params.username} claimed free cosmetic "${item.name}".`,
      timestamp: inv.updatedAt,
    });
    saveLocalStoreDb(db);
    return {
      status: 'unlocked',
      inventory: inv,
      message: `Claimed "${item.name}"! You can now equip it in My Locker.`,
    };
  }

  // Paid item with real configured checkout URL -> direct user to external checkout
  if (item.checkoutUrl) {
    return {
      status: 'checkout-required',
      checkoutUrl: item.checkoutUrl,
      message: `Opening official checkout for "${item.name}". Once purchase completes, the store owner/backend grants it to your account.`,
    };
  }

  // Paid item in Local Development Mode with no payment processor yet
  if (params.allowLocalDevUnlock && !getRemoteBackendUrl()) {
    const inv = getOrCreateInventory(db, params.uuid, params.username);
    if (!inv.ownedItemIds.includes(item.id)) {
      inv.ownedItemIds.push(item.id);
    }
    inv.updatedAt = new Date().toISOString();
    db.auditLog.unshift({
      id: crypto.randomUUID(),
      action: 'dev_test_purchase',
      itemId: item.id,
      itemName: item.name,
      targetUuid: inv.uuid,
      targetUsername: params.username,
      actor: params.username,
      mode: 'local-dev',
      details: `Local Dev Preview unlock of "${item.name}" ($${(item.priceCents / 100).toFixed(2)} — no real charge).`,
      timestamp: inv.updatedAt,
    });
    saveLocalStoreDb(db);
    return {
      status: 'unlocked',
      inventory: inv,
      message: `Unlocked "${item.name}" in Local Dev Preview mode (no real payment processed).`,
    };
  }

  throw new Error(
    `No payment checkout URL is configured for "${item.name}" yet. Add a Stripe, Tebex, or Ko-fi checkout link in Ember Client Studio.`
  );
}

export async function equipCosmeticItem(params: {
  uuid: string;
  username: string;
  category: CosmeticCategory;
  itemId: string | null;
}): Promise<PlayerCosmeticInventory> {
  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/store/equip`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uuid: params.uuid.replace(/-/g, '').toLowerCase(),
        username: params.username,
        category: params.category,
        itemId: params.itemId,
      }),
    });
    if (!res.ok) throw new Error(`Remote equip failed (HTTP ${res.status}).`);
    return (await res.json()) as PlayerCosmeticInventory;
  }

  const db = loadLocalStoreDb();
  const inv = getOrCreateInventory(db, params.uuid, params.username);

  if (params.itemId !== null) {
    if (!inv.ownedItemIds.includes(params.itemId)) {
      throw new Error('You must own this cosmetic before equipping it.');
    }
    const item = db.items.find((i) => i.id === params.itemId);
    if (!item || item.category !== params.category) {
      throw new Error('Cosmetic item does not match this slot.');
    }
  }

  inv.equipped[params.category] = params.itemId;
  inv.updatedAt = new Date().toISOString();
  saveLocalStoreDb(db);
  return inv;
}

export async function setCosmeticsOptIn(params: {
  uuid: string;
  username: string;
  optedIn: boolean;
}): Promise<PlayerCosmeticInventory> {
  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/store/opt`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uuid: params.uuid.replace(/-/g, '').toLowerCase(),
        username: params.username,
        optedIn: params.optedIn,
      }),
    });
    if (!res.ok) throw new Error(`Remote opt-in update failed (HTTP ${res.status}).`);
    return (await res.json()) as PlayerCosmeticInventory;
  }

  const db = loadLocalStoreDb();
  const inv = getOrCreateInventory(db, params.uuid, params.username);
  inv.optedIn = params.optedIn;
  if (!params.optedIn) {
    inv.equipped = {};
  }
  inv.updatedAt = new Date().toISOString();
  saveLocalStoreDb(db);
  return inv;
}

/**
 * Returns equipped Store Cape files so gameLauncher can mirror them alongside direct cape assignments.
 */
export function getEquippedStoreCapesForMirror(): Array<{
  uuid: string;
  capeFile: string;
  capeName: string;
  srcPngPath: string;
}> {
  const db = loadLocalStoreDb();
  const results: Array<{ uuid: string; capeFile: string; capeName: string; srcPngPath: string }> = [];
  for (const inv of db.inventories) {
    if (!inv.optedIn) continue;
    const equippedCapeId = inv.equipped.cape;
    if (!equippedCapeId || !inv.ownedItemIds.includes(equippedCapeId)) continue;
    const item = db.items.find((i) => i.id === equippedCapeId && i.category === 'cape');
    if (!item) continue;
    const srcPngPath = path.join(getCosmeticsDir(), `${item.id}.png`);
    if (fs.existsSync(srcPngPath)) {
      results.push({
        uuid: inv.uuid,
        capeFile: `store-${item.id}.png`,
        capeName: item.name,
        srcPngPath,
      });
    }
  }
  return results;
}
