import { app } from 'electron';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import AdmZip from 'adm-zip';
import type {
  BlockbenchAppStatus,
  BlockbenchModelAsset,
  CosmeticCategory,
  CosmeticEditionSupport,
  CosmeticJavaModelFile,
  CosmeticModelAnimation,
  CosmeticModelTexture,
  CosmeticModelTransform,
  CosmeticRigAnchor,
  ManualModelImportInput,
  ModelCompatibilityStatus,
  ModelDeleteResult,
  ModelFormatKind,
  ModelValidationIssue,
  StoreCosmeticItem,
} from '../../shared/types';
import { DEFAULT_COSMETIC_MODEL_TRANSFORM } from '../../shared/defaults';
import { convertBbmodelToJavaModel, getBlockbenchFormatLabel } from '../../shared/bbmodelConverter';
import { parseJavaModelGeometry } from '../../shared/javaModelParser';
import { appendLauncherLog, getAppPaths, readJsonFile, writeJsonAtomic } from '../storage';
import { validateCapePngBuffer } from '../capes/capeService';
import { getStoreState, updateStoreItem } from './cosmeticsService';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const WEBP_RIFF = Buffer.from('RIFF', 'ascii');
const WEBP_TAG = Buffer.from('WEBP', 'ascii');

const MAX_PACKAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_ZIP_UNCOMPRESSED_BYTES = 16 * 1024 * 1024; // 16 MB zip-bomb cap
const MAX_ZIP_ENTRIES = 50;
const MAX_JAVA_BYTES = 512 * 1024; // 512 KB
const MAX_PNG_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_BBMODEL_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_TEXTURE_DIM = 2048;

const BLOCKED_SCRIPT_EXTS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.ps1',
  '.vbs',
  '.sh',
  '.jar',
  '.msi',
  '.com',
  '.scr',
]);

const VALID_ANCHORS = new Set<CosmeticRigAnchor>([
  'body',
  'head',
  'back',
  'right_arm',
  'left_arm',
  'right_leg',
  'left_leg',
  'feet',
]);

export const BLOCKBENCH_BRIDGE_PORT = 47821;

interface ModelLibraryDb {
  version: 1;
  models: BlockbenchModelAsset[];
}

interface EmberPackageManifest {
  schemaVersion?: number;
  name?: string;
  cosmeticType?: string;
  supportedEdition?: string;
  formatVersion?: string;
  sourceFormat?: string;
  sourceFormatLabel?: string;
  modelFile?: string;
  textureFile?: string;
  textures?: Array<{
    index?: number;
    name?: string;
    file?: string;
    width?: number;
    height?: number;
    uvWidth?: number;
    uvHeight?: number;
  }>;
  animations?: CosmeticModelAnimation[];
  thumbnailFile?: string;
  bbmodelFile?: string;
  defaultTransform?: Partial<CosmeticModelTransform>;
  exportedBy?: string;
}

function getLibraryDir(): string {
  const dir = path.join(getAppPaths().root, 'cosmetics', 'model-library');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getSourcesDir(): string {
  const dir = path.join(getLibraryDir(), 'sources');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getLibraryDbPath(): string {
  return path.join(getLibraryDir(), 'models-db.json');
}

function loadLibraryDb(): ModelLibraryDb {
  return readJsonFile<ModelLibraryDb>(getLibraryDbPath(), { version: 1, models: [] });
}

function saveLibraryDb(db: ModelLibraryDb): void {
  writeJsonAtomic(getLibraryDbPath(), db);
}

function sanitizeDisplayName(raw: string | undefined | null, fallback: string): string {
  const cleaned = (raw ?? '')
    .replace(/[\r\n\t\0]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
  return cleaned || fallback;
}

function humanizeFileName(fileName: string): string {
  return fileName
    .replace(/\.embercosmetic\.zip$/i, '')
    .replace(/\.(zip|java|png|bbmodel)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function sanitizeZipEntryPath(rawEntryName: string): string | null {
  if (!rawEntryName || rawEntryName.includes('\0')) return null;
  const normalized = rawEntryName.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return null;
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  for (const seg of segments) {
    if (seg === '.' || seg === '..') return null;
  }
  return segments.join('/');
}

function sanitizeTransform(
  raw?: Partial<CosmeticModelTransform> | null,
  cosmeticType?: CosmeticCategory
): CosmeticModelTransform {
  const base: CosmeticModelTransform = { ...DEFAULT_COSMETIC_MODEL_TRANSFORM };
  if (cosmeticType === 'hat') base.anchor = 'head';
  else if (cosmeticType === 'wings' || cosmeticType === 'cloak' || cosmeticType === 'cape') {
    base.anchor = 'back';
  } else if (cosmeticType === 'aura') {
    base.anchor = 'feet';
  }

  if (!raw || typeof raw !== 'object') return base;
  const clamp = (v: unknown, min: number, max: number, def: number): number => {
    const n = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(n)) return def;
    return Math.max(min, Math.min(max, n));
  };

  return {
    anchor:
      typeof raw.anchor === 'string' && VALID_ANCHORS.has(raw.anchor as CosmeticRigAnchor)
        ? (raw.anchor as CosmeticRigAnchor)
        : base.anchor,
    offsetX: clamp(raw.offsetX, -32, 32, base.offsetX),
    offsetY: clamp(raw.offsetY, -32, 32, base.offsetY),
    offsetZ: clamp(raw.offsetZ, -32, 32, base.offsetZ),
    rotX: clamp(raw.rotX, -180, 180, base.rotX),
    rotY: clamp(raw.rotY, -180, 180, base.rotY),
    rotZ: clamp(raw.rotZ, -180, 180, base.rotZ),
    scale: clamp(raw.scale, 0.15, 3.5, base.scale),
  };
}

function inspectImageBuffer(
  buf: Buffer,
  allowNonPng = false
): { valid: boolean; mime?: string; width?: number; height?: number; error?: string } {
  if (buf.length === 0) return { valid: false, error: 'Image file is empty.' };
  if (buf.length > MAX_PNG_BYTES) {
    return { valid: false, error: 'Image exceeds the 2 MB size limit.' };
  }

  if (buf.length >= 24 && buf.subarray(0, 8).equals(PNG_MAGIC)) {
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    if (width < 1 || height < 1 || width > MAX_TEXTURE_DIM || height > MAX_TEXTURE_DIM) {
      return {
        valid: false,
        error: `PNG dimensions (${width}×${height}) must be between 1×1 and ${MAX_TEXTURE_DIM}×${MAX_TEXTURE_DIM}.`,
      };
    }
    return { valid: true, mime: 'image/png', width, height };
  }

  if (allowNonPng) {
    if (buf.length >= 3 && buf.subarray(0, 3).equals(JPEG_MAGIC)) {
      return { valid: true, mime: 'image/jpeg' };
    }
    if (
      buf.length >= 12 &&
      buf.subarray(0, 4).equals(WEBP_RIFF) &&
      buf.subarray(8, 12).equals(WEBP_TAG)
    ) {
      return { valid: true, mime: 'image/webp' };
    }
  }

  return {
    valid: false,
    error: allowNonPng
      ? 'Unsupported image format (expected PNG, JPG, or WebP).'
      : 'Texture is not a valid PNG file (invalid PNG signature).',
  };
}

function decodeDataUrl(dataUrl: string): { mime: string; buffer: Buffer } | null {
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\r\n]+)$/);
  if (!m) return null;
  const buffer = Buffer.from(m[2], 'base64');
  return { mime: m[1] === 'image/jpg' ? 'image/jpeg' : m[1], buffer };
}

function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

function evaluateCompatibility(params: {
  cosmeticType: CosmeticCategory;
  manifest?: EmberPackageManifest | null;
  javaModel: CosmeticJavaModelFile | null;
  boneCount: number;
  cubeCount: number;
  textureBuffer: Buffer | null;
  textureWidth?: number;
  textureHeight?: number;
  hasGeoJson?: boolean;
  hasBbmodelOnly?: boolean;
  bbmodelFormatId?: string | null;
  bbmodelFormatLabel?: string | null;
  extraIssues?: ModelValidationIssue[];
}): {
  supportedEdition: CosmeticEditionSupport;
  formatKind: ModelFormatKind;
  formatVersion: string;
  compatibility: ModelCompatibilityStatus;
  issues: ModelValidationIssue[];
} {
  const issues: ModelValidationIssue[] = [...(params.extraIssues ?? [])];
  const manifest = params.manifest;

  if (manifest && manifest.schemaVersion !== undefined && manifest.schemaVersion !== 1) {
    issues.push({
      severity: 'error',
      code: 'UNSUPPORTED_SCHEMA',
      message: `Unsupported Ember package schemaVersion (${manifest.schemaVersion}). Expected schemaVersion 1.`,
    });
  }

  if (manifest?.supportedEdition && manifest.supportedEdition.toLowerCase() !== 'java') {
    issues.push({
      severity: 'error',
      code: 'UNSUPPORTED_EDITION',
      message: `Declared edition "${manifest.supportedEdition}" is not supported by Ember Client's 3D cosmetic renderer (Java Edition EntityModel / 2:1 cape PNG only).`,
    });
  }

  if (params.hasGeoJson && !params.javaModel) {
    issues.push({
      severity: 'error',
      code: 'BEDROCK_GEO_UNSUPPORTED',
      message:
        'Bedrock .geo.json models are not supported directly. Import the Blockbench .bbmodel project or export using the Ember Blockbench plugin.',
    });
  }

  if (params.hasBbmodelOnly && !params.javaModel && !params.textureBuffer) {
    issues.push({
      severity: 'error',
      code: 'BBMODEL_EMPTY',
      message:
        'The imported .bbmodel project did not contain any exportable cubes or meshes. Add geometry in Blockbench and re-import.',
    });
  }

  let formatKind: ModelFormatKind = 'unsupported';
  let formatVersion = manifest?.formatVersion || 'Unknown';
  let supportedEdition: CosmeticEditionSupport = 'unsupported';

  if (params.javaModel) {
    const srcFormatId = (params.bbmodelFormatId || manifest?.sourceFormat || '').toLowerCase();
    const srcFormatLabel =
      params.bbmodelFormatLabel ||
      manifest?.sourceFormatLabel ||
      (srcFormatId ? getBlockbenchFormatLabel(srcFormatId) : '');

    if (manifest) {
      formatKind = 'ember-package';
      formatVersion = srcFormatLabel
        ? `Ember Package v${manifest.schemaVersion ?? 1} (${srcFormatLabel})`
        : `Ember Package v${manifest.schemaVersion ?? 1} (.java)`;
    } else if (params.bbmodelFormatId) {
      formatKind = srcFormatId === 'free' ? 'bbmodel-generic' : 'bbmodel-project';
      formatVersion = `Blockbench ${srcFormatLabel || 'Generic Model'} (.bbmodel)`;
    } else {
      formatKind = 'java-entity-model';
      formatVersion = 'Java EntityModel (.java)';
    }
    supportedEdition = 'java';

    if (params.cubeCount === 0) {
      issues.push({
        severity: 'error',
        code: 'NO_CUBOIDS',
        message:
          'No 3D cuboids or meshes were found in the model. Add at least one cube or mesh in Blockbench (Generic Model, Modded Entity, or Java Block/Item).',
      });
    } else if (params.cubeCount > 300) {
      issues.push({
        severity: 'warning',
        code: 'HIGH_CUBE_COUNT',
        message: `Model contains ${params.cubeCount} cuboids. Keeping cosmetics under 300 cuboids ensures smooth 3D preview and game performance.`,
      });
    }

    if (!params.textureBuffer) {
      issues.push({
        severity: 'warning',
        code: 'MISSING_TEXTURE',
        message: 'No .png texture is attached yet. The 3D model will render untextured until you attach a PNG texture.',
      });
    } else if (
      params.javaModel.textureWidth &&
      params.javaModel.textureHeight &&
      params.textureWidth &&
      params.textureHeight
    ) {
      const ratioA = params.textureWidth / params.javaModel.textureWidth;
      const ratioB = params.textureHeight / params.javaModel.textureHeight;
      if (Math.abs(ratioA - ratioB) > 0.01) {
        issues.push({
          severity: 'warning',
          code: 'UV_ASPECT_MISMATCH',
          message: `PNG aspect (${params.textureWidth}×${params.textureHeight}) does not match the .java model's declared UV layout (${params.javaModel.textureWidth}×${params.javaModel.textureHeight}).`,
        });
      }
      if (!isPowerOfTwo(params.textureWidth) || !isPowerOfTwo(params.textureHeight)) {
        issues.push({
          severity: 'warning',
          code: 'NON_POT_TEXTURE',
          message: `Texture (${params.textureWidth}×${params.textureHeight}) is not a standard power-of-two size (e.g. 64×64, 128×128).`,
        });
      }
    }
  } else if (params.textureBuffer && params.cosmeticType === 'cape') {
    formatKind = 'cape-png';
    formatVersion = 'Cape PNG (2:1)';
    supportedEdition = 'java';
    const capeCheck = validateCapePngBuffer(params.textureBuffer);
    if (!capeCheck.valid) {
      issues.push({
        severity: 'error',
        code: 'INVALID_CAPE_PNG',
        message: capeCheck.error || 'Cape texture must be a valid 2:1 ratio PNG (e.g. 64×32 or 128×64).',
      });
    }
  } else if (params.textureBuffer && !params.javaModel) {
    formatKind = 'unsupported';
    formatVersion = 'Texture Only (.png)';
    supportedEdition = 'unsupported';
    issues.push({
      severity: 'error',
      code: 'MISSING_JAVA_MODEL',
      message:
        'Non-cape 3D cosmetics require a Blockbench .java EntityModel alongside the .png texture (or set Cosmetic Type to Cape for a 2:1 cape texture).',
    });
  } else if (issues.length === 0) {
    issues.push({
      severity: 'error',
      code: 'EMPTY_IMPORT',
      message: 'No supported .java model or .png texture was found in the imported file.',
    });
  }

  const hasError = issues.some((i) => i.severity === 'error');
  const hasWarning = issues.some((i) => i.severity === 'warning');
  const compatibility: ModelCompatibilityStatus = hasError
    ? 'incompatible'
    : hasWarning
      ? 'warning'
      : 'compatible';

  if (hasError && formatKind === 'unsupported') {
    supportedEdition = 'unsupported';
  }

  return { supportedEdition, formatKind, formatVersion, compatibility, issues };
}

function saveBbmodelSourceFile(modelId: string, content: string): void {
  const safeId = modelId.replace(/[^a-zA-Z0-9_-]/g, '');
  const dest = path.join(getSourcesDir(), `${safeId}.bbmodel`);
  const resolved = path.resolve(dest);
  if (!resolved.startsWith(path.resolve(getSourcesDir()))) {
    throw new Error('Invalid model source path.');
  }
  fs.writeFileSync(resolved, content, 'utf-8');
}

function deleteBbmodelSourceFile(modelId: string): void {
  const safeId = modelId.replace(/[^a-zA-Z0-9_-]/g, '');
  const dest = path.join(getSourcesDir(), `${safeId}.bbmodel`);
  try {
    if (fs.existsSync(dest)) fs.unlinkSync(dest);
  } catch {
    // ignore cleanup error
  }
}

export function getBbmodelSourcePath(modelId: string): string | null {
  const safeId = modelId.replace(/[^a-zA-Z0-9_-]/g, '');
  const dest = path.join(getSourcesDir(), `${safeId}.bbmodel`);
  return fs.existsSync(dest) ? dest : null;
}

export function listLibraryModels(): BlockbenchModelAsset[] {
  const db = loadLibraryDb();
  let migrated = false;

  // Automatically upgrade previously imported .bbmodel assets AND legacy plugin v1.0/v1.1
  // .embercosmetic.zip packages (which have a saved .bbmodel source) so they pick up
  // multi-texture maps, per-face UV orientation/texture indices, and Blockbench animations.
  for (let i = 0; i < db.models.length; i++) {
    const m = db.models[i];
    const isLegacyPluginJava = Boolean(
      m.javaModel?.content && /Blockbench Plugin v1\.[01]\./.test(m.javaModel.content)
    );
    const needsBbUpgrade =
      m.hasBbmodelSource &&
      (((m.formatKind === 'bbmodel-generic' || m.formatKind === 'bbmodel-project') &&
        (m.textures === undefined || m.animations === undefined)) ||
        (m.formatKind === 'ember-package' && isLegacyPluginJava));

    if (needsBbUpgrade) {
      const bbPath = getBbmodelSourcePath(m.id);
      if (bbPath && fs.existsSync(bbPath)) {
        try {
          const rawText = fs.readFileSync(bbPath, 'utf-8');
          const converted = convertBbmodelToJavaModel(rawText, m.bbmodelFileName || 'model.bbmodel');
          const parsedJava = parseJavaModelGeometry(converted.javaSource);
          const validatedTextures: CosmeticModelTexture[] = [];
          for (const t of converted.textures) {
            const dec = decodeDataUrl(t.dataUrl);
            if (!dec) continue;
            const check = inspectImageBuffer(dec.buffer, false);
            if (!check.valid) continue;
            validatedTextures.push({
              index: validatedTextures.length,
              name: t.name,
              dataUrl: `data:image/png;base64,${dec.buffer.toString('base64')}`,
              width: check.width ?? t.width,
              height: check.height ?? t.height,
              uvWidth: t.uvWidth,
              uvHeight: t.uvHeight,
            });
          }
          const primaryTex = validatedTextures[0] ?? null;
          db.models[i] = {
            ...m,
            javaModel: {
              fileName: converted.javaFileName,
              className: parsedJava.className,
              textureWidth: parsedJava.textureWidth,
              textureHeight: parsedJava.textureHeight,
              partNames: parsedJava.bones.map((b) => b.id),
              content: converted.javaSource,
            },
            textureDataUrl: primaryTex?.dataUrl ?? m.textureDataUrl,
            textureFileName: primaryTex?.name ?? m.textureFileName,
            textureWidth: primaryTex?.width ?? m.textureWidth,
            textureHeight: primaryTex?.height ?? m.textureHeight,
            textures: validatedTextures.length > 0 ? validatedTextures : m.textures,
            animations:
              converted.animations.length > 0 ? converted.animations : m.animations ?? [],
            boneCount: parsedJava.bones.length,
            cubeCount: parsedJava.totalCubes,
            updatedAt: new Date().toISOString(),
          };
          migrated = true;
        } catch {
          // Non-fatal: keep existing stored model if re-parse fails
        }
      }
    }
  }

  if (migrated) {
    saveLibraryDb(db);
  }
  return db.models;
}

export function getLibraryModelById(id: string): BlockbenchModelAsset | null {
  return loadLibraryDb().models.find((m) => m.id === id) ?? null;
}

/**
 * Validates and parses an untrusted `.embercosmetic.zip` or `.zip` package buffer
 * into a BlockbenchModelAsset. Never executes scripts and blocks path traversal & zip bombs.
 */
function parsePackageBufferToAsset(
  zipBuffer: Buffer,
  sourceFileName: string,
  source: 'blockbench-plugin' | 'package-import',
  existingId?: string
): { asset: BlockbenchModelAsset; bbmodelContent: string | null } {
  if (zipBuffer.length === 0) {
    throw new Error('Imported package file is empty.');
  }
  if (zipBuffer.length > MAX_PACKAGE_BYTES) {
    throw new Error('Package exceeds the 10 MB size limit.');
  }

  let zip: AdmZip;
  try {
    zip = new AdmZip(zipBuffer);
  } catch (err) {
    throw new Error(
      `File is not a valid .zip / .embercosmetic.zip archive (${err instanceof Error ? err.message : 'corrupt archive'}).`
    );
  }

  const entries = zip.getEntries();
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new Error(`Archive contains too many files (${entries.length}; max ${MAX_ZIP_ENTRIES}).`);
  }

  const extraIssues: ModelValidationIssue[] = [];
  let totalUncompressed = 0;

  let manifest: EmberPackageManifest | null = null;
  let javaEntry: { fileName: string; content: string } | null = null;
  let textureEntry: { fileName: string; buffer: Buffer; width?: number; height?: number } | null = null;
  let thumbnailEntry: { mime: string; buffer: Buffer } | null = null;
  let bbmodelEntry: { fileName: string; content: string } | null = null;
  let hasGeoJson = false;

  const entriesByNormPath = new Map<string, AdmZip.IZipEntry>();

  for (const entry of entries) {
    if (entry.isDirectory) continue;
    const rawName = entry.rawEntryName ? entry.rawEntryName.toString('utf8') : entry.entryName;
    const norm = sanitizeZipEntryPath(rawName) && sanitizeZipEntryPath(entry.entryName);
    if (!norm) {
      throw new Error(`Archive rejected: unsafe file path "${rawName}" (path traversal blocked).`);
    }
    if (norm.startsWith('__MACOSX/') || path.posix.basename(norm).startsWith('._')) continue;

    const ext = path.posix.extname(norm).toLowerCase();
    if (BLOCKED_SCRIPT_EXTS.has(ext)) {
      extraIssues.push({
        severity: 'warning',
        code: 'IGNORED_EXECUTABLE_ENTRY',
        message: `Ignored non-asset file "${path.posix.basename(norm)}" for security.`,
      });
      continue;
    }

    const declaredSize = entry.header.size;
    if (declaredSize > MAX_PACKAGE_BYTES) {
      throw new Error(`Archive entry "${norm}" exceeds allowed file size.`);
    }
    totalUncompressed += declaredSize;
    if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error('Archive rejected: uncompressed size exceeds 16 MB safety limit.');
    }

    entriesByNormPath.set(norm.toLowerCase(), entry);
  }

  // 1. Parse manifest if present
  const manifestEntry =
    entriesByNormPath.get('ember-cosmetic.json') ?? entriesByNormPath.get('manifest.json');
  if (manifestEntry) {
    const buf = manifestEntry.getData();
    if (buf.length > 256 * 1024) {
      throw new Error('Package manifest JSON exceeds 256 KB limit.');
    }
    try {
      const parsed = JSON.parse(buf.toString('utf-8')) as EmberPackageManifest;
      if (parsed && typeof parsed === 'object') {
        manifest = parsed;
      }
    } catch {
      extraIssues.push({
        severity: 'error',
        code: 'INVALID_MANIFEST_JSON',
        message: 'ember-cosmetic.json is not valid JSON.',
      });
    }
  }

  // Helper to resolve an entry by manifest-declared path or fallback extension scan
  const pickEntry = (declared: string | undefined, matcher: (norm: string) => boolean) => {
    if (declared) {
      const safe = sanitizeZipEntryPath(declared);
      if (safe && entriesByNormPath.has(safe.toLowerCase())) {
        return entriesByNormPath.get(safe.toLowerCase())!;
      }
    }
    for (const [norm, entry] of entriesByNormPath.entries()) {
      if (matcher(norm)) return entry;
    }
    return undefined;
  };

  for (const norm of entriesByNormPath.keys()) {
    if (norm.endsWith('.geo.json')) hasGeoJson = true;
  }

  // 2. Java model (.java)
  const rawJavaEntry = pickEntry(manifest?.modelFile, (n) => n.endsWith('.java'));
  if (rawJavaEntry) {
    const buf = rawJavaEntry.getData();
    if (buf.length > MAX_JAVA_BYTES) {
      extraIssues.push({
        severity: 'error',
        code: 'JAVA_TOO_LARGE',
        message: `${path.posix.basename(rawJavaEntry.entryName)} exceeds the 512 KB limit.`,
      });
    } else {
      javaEntry = {
        fileName: path.posix.basename(rawJavaEntry.entryName),
        content: buf.toString('utf-8'),
      };
    }
  }

  // 3. Thumbnail (optional explicit thumbnail.png/jpg/webp)
  const rawThumbEntry = pickEntry(
    manifest?.thumbnailFile,
    (n) =>
      (path.posix.basename(n).startsWith('thumbnail.') || path.posix.basename(n).startsWith('preview.')) &&
      /\.(png|jpe?g|webp)$/.test(n)
  );
  if (rawThumbEntry) {
    const buf = rawThumbEntry.getData();
    const imgCheck = inspectImageBuffer(buf, true);
    if (imgCheck.valid && imgCheck.mime) {
      thumbnailEntry = { mime: imgCheck.mime, buffer: buf };
    } else {
      extraIssues.push({
        severity: 'warning',
        code: 'INVALID_THUMBNAIL',
        message: `Ignored thumbnail: ${imgCheck.error}`,
      });
    }
  }

  // 4. Primary + additional PNG textures (exclude thumbnail file)
  const thumbNorm = rawThumbEntry
    ? sanitizeZipEntryPath(rawThumbEntry.entryName)?.toLowerCase()
    : null;
  const collectedTextures: CosmeticModelTexture[] = [];

  if (Array.isArray(manifest?.textures) && manifest.textures.length > 0) {
    for (let i = 0; i < manifest.textures.length; i++) {
      const mt = manifest.textures[i];
      const safeFile = mt?.file ? sanitizeZipEntryPath(mt.file)?.toLowerCase() : null;
      const entry = safeFile ? entriesByNormPath.get(safeFile) : undefined;
      if (!entry) continue;
      const buf = entry.getData();
      const imgCheck = inspectImageBuffer(buf, false);
      if (imgCheck.valid) {
        const texObj: CosmeticModelTexture = {
          index: collectedTextures.length,
          name: mt.name || path.posix.basename(entry.entryName),
          dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
          width: imgCheck.width ?? mt.width,
          height: imgCheck.height ?? mt.height,
          uvWidth: mt.uvWidth,
          uvHeight: mt.uvHeight,
        };
        collectedTextures.push(texObj);
        if (!textureEntry) {
          textureEntry = {
            fileName: texObj.name,
            buffer: buf,
            width: imgCheck.width,
            height: imgCheck.height,
          };
        }
      }
    }
  }

  if (!textureEntry) {
    const rawTexEntry = pickEntry(
      manifest?.textureFile,
      (n) => n.endsWith('.png') && n !== thumbNorm
    );
    if (rawTexEntry) {
      const buf = rawTexEntry.getData();
      const imgCheck = inspectImageBuffer(buf, false);
      if (imgCheck.valid) {
        textureEntry = {
          fileName: path.posix.basename(rawTexEntry.entryName),
          buffer: buf,
          width: imgCheck.width,
          height: imgCheck.height,
        };
        collectedTextures.push({
          index: 0,
          name: textureEntry.fileName,
          dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
          width: imgCheck.width,
          height: imgCheck.height,
        });
      } else {
        extraIssues.push({
          severity: 'error',
          code: 'INVALID_TEXTURE_PNG',
          message: `${path.posix.basename(rawTexEntry.entryName)}: ${imgCheck.error}`,
        });
      }
    }
    // Also attach any extra PNGs inside the zip archive (alphabetical) for multi-texture zips
    const primaryNorm = rawTexEntry ? sanitizeZipEntryPath(rawTexEntry.entryName)?.toLowerCase() : null;
    for (const [norm, entry] of entriesByNormPath.entries()) {
      if (!norm.endsWith('.png') || norm === thumbNorm || norm === primaryNorm) continue;
      const buf = entry.getData();
      const imgCheck = inspectImageBuffer(buf, false);
      if (imgCheck.valid) {
        collectedTextures.push({
          index: collectedTextures.length,
          name: path.posix.basename(entry.entryName),
          dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
          width: imgCheck.width,
          height: imgCheck.height,
        });
      }
    }
  }

  let collectedAnimations: CosmeticModelAnimation[] = Array.isArray(manifest?.animations)
    ? manifest.animations
    : [];

  // 5. Optional editable .bbmodel source (also auto-converted if no .java is present in the zip!)
  const rawBbmodelEntry = pickEntry(manifest?.bbmodelFile, (n) => n.endsWith('.bbmodel'));
  if (rawBbmodelEntry) {
    const buf = rawBbmodelEntry.getData();
    if (buf.length > MAX_BBMODEL_BYTES) {
      extraIssues.push({
        severity: 'warning',
        code: 'BBMODEL_TOO_LARGE',
        message: 'Editable .bbmodel source exceeded 5 MB and was not stored locally.',
      });
    } else {
      const text = buf.toString('utf-8');
      try {
        JSON.parse(text);
        bbmodelEntry = {
          fileName: path.posix.basename(rawBbmodelEntry.entryName),
          content: text,
        };
      } catch {
        extraIssues.push({
          severity: 'warning',
          code: 'INVALID_BBMODEL_JSON',
          message: 'Included .bbmodel source was not valid JSON and was skipped.',
        });
      }
    }
  }

  // Auto-convert .bbmodel when archive has no .java, OR auto-upgrade packages exported
  // by older Blockbench plugin versions (< 1.2.0) that lacked per-face UV, multi-texture, or animations
  let convertedBbFormatId: string | null = null;
  let convertedBbFormatLabel: string | null = null;
  let convertedBbName: string | null = null;

  const isLegacyPluginExport = Boolean(
    (manifest?.exportedBy && /^ember_cosmetics@1\.[01]\./.test(manifest.exportedBy)) ||
      (javaEntry && /Blockbench Plugin v1\.[01]\./.test(javaEntry.content))
  );

  if (bbmodelEntry && (!javaEntry || isLegacyPluginExport)) {
    try {
      const converted = convertBbmodelToJavaModel(bbmodelEntry.content, bbmodelEntry.fileName);
      const shouldUpgradeLegacy =
        !javaEntry ||
        !converted.boxUv ||
        converted.textures.length > collectedTextures.length ||
        converted.animations.length > collectedAnimations.length;

      if (shouldUpgradeLegacy) {
        convertedBbFormatId = converted.sourceFormatId;
        convertedBbFormatLabel = converted.sourceFormatLabel;
        convertedBbName = converted.name;
        for (const w of converted.warnings) {
          extraIssues.push({ severity: 'warning', code: 'BBMODEL_CONVERSION_NOTE', message: w });
        }
        javaEntry = {
          fileName: converted.javaFileName,
          content: converted.javaSource,
        };
        if (collectedAnimations.length === 0 && converted.animations.length > 0) {
          collectedAnimations = converted.animations;
        }
        if (
          converted.textures.length > 0 &&
          (collectedTextures.length === 0 || converted.textures.length >= collectedTextures.length)
        ) {
          collectedTextures.length = 0;
          textureEntry = null;
          for (const t of converted.textures) {
            const decoded = decodeDataUrl(t.dataUrl);
            if (!decoded) continue;
            const imgCheck = inspectImageBuffer(decoded.buffer, false);
            if (!imgCheck.valid) continue;
            collectedTextures.push({
              index: collectedTextures.length,
              name: t.name,
              dataUrl: `data:image/png;base64,${decoded.buffer.toString('base64')}`,
              width: imgCheck.width ?? t.width,
              height: imgCheck.height ?? t.height,
              uvWidth: t.uvWidth,
              uvHeight: t.uvHeight,
            });
            if (!textureEntry) {
              textureEntry = {
                fileName: t.name,
                buffer: decoded.buffer,
                width: imgCheck.width,
                height: imgCheck.height,
              };
            }
          }
        }
      }
    } catch (err) {
      if (!javaEntry) {
        extraIssues.push({
          severity: 'error',
          code: 'BBMODEL_CONVERSION_FAILED',
          message: `Could not convert ${bbmodelEntry.fileName}: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }
  }

  let parsedJava: ReturnType<typeof parseJavaModelGeometry> | null = null;
  let javaModel: CosmeticJavaModelFile | null = null;
  if (javaEntry) {
    parsedJava = parseJavaModelGeometry(javaEntry.content);
    javaModel = {
      fileName: javaEntry.fileName,
      className: parsedJava.className,
      textureWidth: parsedJava.textureWidth,
      textureHeight: parsedJava.textureHeight,
      partNames: parsedJava.bones.map((b) => b.id),
      content: javaEntry.content,
    };
  }

  const cosmeticType: CosmeticCategory =
    (manifest?.cosmeticType?.trim().toLowerCase() as CosmeticCategory) ||
    (javaModel ? 'wings' : 'cape');

  const evaluation = evaluateCompatibility({
    cosmeticType,
    manifest,
    javaModel,
    boneCount: parsedJava?.bones.length ?? 0,
    cubeCount: parsedJava?.totalCubes ?? 0,
    textureBuffer: textureEntry?.buffer ?? null,
    textureWidth: textureEntry?.width,
    textureHeight: textureEntry?.height,
    hasGeoJson,
    hasBbmodelOnly: Boolean(bbmodelEntry && !javaModel && !textureEntry),
    bbmodelFormatId: convertedBbFormatId,
    bbmodelFormatLabel: convertedBbFormatLabel,
    extraIssues,
  });

  const now = new Date().toISOString();
  const id = existingId || crypto.randomUUID();
  const fallbackName =
    convertedBbName ||
    humanizeFileName(sourceFileName) ||
    (javaModel?.className ? humanizeFileName(javaModel.className) : 'Untitled Model');

  const asset: BlockbenchModelAsset = {
    id,
    name: sanitizeDisplayName(manifest?.name, fallbackName),
    cosmeticType,
    supportedEdition: evaluation.supportedEdition,
    formatKind: evaluation.formatKind,
    formatVersion: evaluation.formatVersion,
    compatibility: evaluation.compatibility,
    issues: evaluation.issues,
    javaModel,
    textureDataUrl: textureEntry
      ? `data:image/png;base64,${textureEntry.buffer.toString('base64')}`
      : null,
    textureFileName: textureEntry?.fileName ?? null,
    textureWidth: textureEntry?.width,
    textureHeight: textureEntry?.height,
    textures: collectedTextures.length > 0 ? collectedTextures : [],
    animations: collectedAnimations,
    thumbnailDataUrl: thumbnailEntry
      ? `data:${thumbnailEntry.mime};base64,${thumbnailEntry.buffer.toString('base64')}`
      : null,
    hasBbmodelSource: Boolean(bbmodelEntry),
    bbmodelFileName: bbmodelEntry?.fileName ?? null,
    defaultTransform: sanitizeTransform(manifest?.defaultTransform, cosmeticType),
    boneCount: parsedJava?.bones.length ?? 0,
    cubeCount: parsedJava?.totalCubes ?? 0,
    source,
    sourceFileName: path.basename(sourceFileName),
    createdAt: now,
    updatedAt: now,
  };

  return { asset, bbmodelContent: bbmodelEntry?.content ?? null };
}

export function importBbmodelTextToLibrary(
  rawJsonText: string,
  sourceFileName: string,
  options?: {
    name?: string;
    cosmeticType?: CosmeticCategory;
    textureDataUrl?: string | null;
    textureFileName?: string | null;
    replaceModelId?: string;
  }
): BlockbenchModelAsset {
  const byteLen = Buffer.byteLength(rawJsonText, 'utf-8');
  if (byteLen === 0) throw new Error('Blockbench model file is empty.');
  if (byteLen > MAX_BBMODEL_BYTES) {
    throw new Error('Blockbench model file exceeds the 5 MB size limit.');
  }
  const cleanFileName = path.basename(sourceFileName || 'model.bbmodel');
  return importManualFilesToLibrary(
    {
      name: options?.name,
      cosmeticType: options?.cosmeticType ?? 'wings',
      textureDataUrl: options?.textureDataUrl ?? null,
      textureFileName: options?.textureFileName ?? null,
      bbmodelFileName: cleanFileName,
      bbmodelContent: rawJsonText,
    },
    options?.replaceModelId
  );
}

export function importPackageFileToLibrary(
  filePath: string,
  source: 'blockbench-plugin' | 'package-import' = 'package-import',
  replaceModelId?: string
): BlockbenchModelAsset {
  const lower = filePath.toLowerCase();
  const baseName = path.basename(filePath);

  if (lower.endsWith('.geo.json')) {
    throw new Error(
      'Bedrock .geo.json models are not supported directly. Import your Blockbench .bbmodel project or export using the Ember Blockbench plugin.'
    );
  }
  if (lower.endsWith('.bbmodel') || lower.endsWith('.json')) {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) throw new Error('Selected path is not a file.');
    if (stat.size > MAX_BBMODEL_BYTES) {
      throw new Error('Blockbench model file exceeds the 5 MB size limit.');
    }
    const rawText = fs.readFileSync(filePath, 'utf-8');
    return importBbmodelTextToLibrary(rawText, baseName, { replaceModelId });
  }
  if (!lower.endsWith('.zip')) {
    throw new Error(
      'Select a Blockbench .bbmodel (Generic Model or Modded Entity), .embercosmetic.zip, .zip, or .json model file.'
    );
  }

  const stat = fs.statSync(filePath);
  if (!stat.isFile()) throw new Error('Selected path is not a file.');
  if (stat.size > MAX_PACKAGE_BYTES) {
    throw new Error('Package exceeds the 10 MB size limit.');
  }
  const buf = fs.readFileSync(filePath);
  return importPackageBufferToLibrary(buf, baseName, source, replaceModelId);
}

export function importPackageBufferToLibrary(
  zipBuffer: Buffer,
  fileName: string,
  source: 'blockbench-plugin' | 'package-import',
  replaceModelId?: string
): BlockbenchModelAsset {
  const db = loadLibraryDb();
  const existingIdx = replaceModelId ? db.models.findIndex((m) => m.id === replaceModelId) : -1;
  if (replaceModelId && existingIdx < 0) {
    throw new Error('Model to replace was not found in the library.');
  }

  const { asset, bbmodelContent } = parsePackageBufferToAsset(
    zipBuffer,
    fileName,
    source,
    replaceModelId
  );

  if (existingIdx >= 0) {
    asset.createdAt = db.models[existingIdx].createdAt;
    if (!asset.name || asset.name === 'Untitled Model') {
      asset.name = db.models[existingIdx].name;
    }
    db.models[existingIdx] = asset;
    if (bbmodelContent) {
      saveBbmodelSourceFile(asset.id, bbmodelContent);
    } else {
      deleteBbmodelSourceFile(asset.id);
    }
  } else {
    db.models.unshift(asset);
    if (bbmodelContent) {
      saveBbmodelSourceFile(asset.id, bbmodelContent);
    }
  }

  saveLibraryDb(db);
  appendLauncherLog(
    `Model Library: ${existingIdx >= 0 ? 'replaced' : 'imported'} "${asset.name}" (${asset.compatibility}, ${asset.boneCount} bones, ${asset.cubeCount} cubes)`
  );
  return asset;
}

export function importManualFilesToLibrary(
  input: ManualModelImportInput,
  replaceModelId?: string
): BlockbenchModelAsset {
  const db = loadLibraryDb();
  const existingIdx = replaceModelId ? db.models.findIndex((m) => m.id === replaceModelId) : -1;
  if (replaceModelId && existingIdx < 0) {
    throw new Error('Model to replace was not found in the library.');
  }

  const extraIssues: ModelValidationIssue[] = [];
  let javaModel: CosmeticJavaModelFile | null = null;
  let parsedJava: ReturnType<typeof parseJavaModelGeometry> | null = null;

  if (input.javaContent) {
    const byteLen = Buffer.byteLength(input.javaContent, 'utf-8');
    if (byteLen > MAX_JAVA_BYTES) {
      throw new Error('Java model file exceeds the 512 KB size limit.');
    }
    const cleanFile = path.basename(input.javaFileName || 'CustomModel.java');
    if (!cleanFile.toLowerCase().endsWith('.java')) {
      throw new Error('Model file must have a .java extension.');
    }
    parsedJava = parseJavaModelGeometry(input.javaContent);
    javaModel = {
      fileName: cleanFile,
      className: parsedJava.className,
      textureWidth: parsedJava.textureWidth,
      textureHeight: parsedJava.textureHeight,
      partNames: parsedJava.bones.map((b) => b.id),
      content: input.javaContent,
    };
  }

  let textureBuffer: Buffer | null = null;
  let textureWidth: number | undefined;
  let textureHeight: number | undefined;
  let textureDataUrl: string | null = null;
  const collectedTextures: CosmeticModelTexture[] = [];

  if (input.textureDataUrl) {
    const decoded = decodeDataUrl(input.textureDataUrl);
    if (!decoded) {
      throw new Error('Texture must be a valid base64 PNG data URL.');
    }
    const imgCheck = inspectImageBuffer(decoded.buffer, false);
    if (!imgCheck.valid) {
      throw new Error(imgCheck.error || 'Invalid PNG texture.');
    }
    textureBuffer = decoded.buffer;
    textureWidth = imgCheck.width;
    textureHeight = imgCheck.height;
    textureDataUrl = `data:image/png;base64,${decoded.buffer.toString('base64')}`;
    collectedTextures.push({
      index: 0,
      name: input.textureFileName ? path.basename(input.textureFileName) : 'texture.png',
      dataUrl: textureDataUrl,
      width: imgCheck.width,
      height: imgCheck.height,
    });
  }

  if (Array.isArray(input.extraTextures)) {
    for (const extra of input.extraTextures) {
      if (!extra?.dataUrl) continue;
      const decoded = decodeDataUrl(extra.dataUrl);
      if (!decoded) continue;
      const imgCheck = inspectImageBuffer(decoded.buffer, false);
      if (!imgCheck.valid) continue;
      collectedTextures.push({
        index: collectedTextures.length,
        name: path.basename(extra.name || `texture_${collectedTextures.length}.png`),
        dataUrl: `data:image/png;base64,${decoded.buffer.toString('base64')}`,
        width: imgCheck.width,
        height: imgCheck.height,
      });
    }
  }

  let thumbnailDataUrl: string | null = null;
  if (input.thumbnailDataUrl) {
    const decoded = decodeDataUrl(input.thumbnailDataUrl);
    if (!decoded) {
      throw new Error('Thumbnail must be a valid PNG, JPG, or WebP image.');
    }
    const imgCheck = inspectImageBuffer(decoded.buffer, true);
    if (!imgCheck.valid || !imgCheck.mime) {
      throw new Error(imgCheck.error || 'Invalid thumbnail image.');
    }
    thumbnailDataUrl = `data:${imgCheck.mime};base64,${decoded.buffer.toString('base64')}`;
  }

  let bbmodelContent: string | null = null;
  let bbmodelFileName: string | null = null;
  let bbmodelFormatId: string | null = null;
  let bbmodelFormatLabel: string | null = null;
  let bbmodelDerivedName: string | null = null;
  let bbmodelDerivedTexName: string | null = null;
  let collectedAnimations: CosmeticModelAnimation[] = [];

  if (input.bbmodelContent) {
    if (Buffer.byteLength(input.bbmodelContent, 'utf-8') > MAX_BBMODEL_BYTES) {
      throw new Error('Blockbench .bbmodel file exceeds the 5 MB limit.');
    }
    try {
      JSON.parse(input.bbmodelContent);
      bbmodelContent = input.bbmodelContent;
      bbmodelFileName = path.basename(input.bbmodelFileName || 'source.bbmodel');
    } catch {
      extraIssues.push({
        severity: 'error',
        code: 'INVALID_BBMODEL_JSON',
        message: 'Provided Blockbench .bbmodel / .json file is not valid JSON.',
      });
    }
  }

  // If no .java was supplied but a .bbmodel / Blockbench JSON was supplied, auto-convert it
  // (registers Generic Models, Modded Entity, Java Block/Item, Bedrock projects directly!)
  if (!javaModel && bbmodelContent) {
    try {
      const converted = convertBbmodelToJavaModel(bbmodelContent, bbmodelFileName || 'model.bbmodel');
      bbmodelFormatId = converted.sourceFormatId;
      bbmodelFormatLabel = converted.sourceFormatLabel;
      bbmodelDerivedName = converted.name;
      collectedAnimations = converted.animations;
      for (const w of converted.warnings) {
        extraIssues.push({ severity: 'warning', code: 'BBMODEL_CONVERSION_NOTE', message: w });
      }
      parsedJava = parseJavaModelGeometry(converted.javaSource);
      javaModel = {
        fileName: converted.javaFileName,
        className: parsedJava.className,
        textureWidth: parsedJava.textureWidth,
        textureHeight: parsedJava.textureHeight,
        partNames: parsedJava.bones.map((b) => b.id),
        content: converted.javaSource,
      };
      // Extract ALL embedded PNG textures from .bbmodel if user didn't supply external PNG overrides
      if (collectedTextures.length === 0 && converted.textures.length > 0) {
        for (const t of converted.textures) {
          const decoded = decodeDataUrl(t.dataUrl);
          if (!decoded) continue;
          const imgCheck = inspectImageBuffer(decoded.buffer, false);
          if (!imgCheck.valid) continue;
          const pngUrl = `data:image/png;base64,${decoded.buffer.toString('base64')}`;
          collectedTextures.push({
            index: collectedTextures.length,
            name: t.name,
            dataUrl: pngUrl,
            width: imgCheck.width ?? t.width,
            height: imgCheck.height ?? t.height,
            uvWidth: t.uvWidth,
            uvHeight: t.uvHeight,
          });
          if (!textureBuffer) {
            textureBuffer = decoded.buffer;
            textureWidth = imgCheck.width;
            textureHeight = imgCheck.height;
            textureDataUrl = pngUrl;
            bbmodelDerivedTexName = t.name;
          }
        }
      }
    } catch (err) {
      extraIssues.push({
        severity: 'error',
        code: 'BBMODEL_CONVERSION_FAILED',
        message: `Could not convert Blockbench model: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  const cosmeticType = input.cosmeticType || (javaModel ? 'wings' : 'cape');
  const evaluation = evaluateCompatibility({
    cosmeticType,
    javaModel,
    boneCount: parsedJava?.bones.length ?? 0,
    cubeCount: parsedJava?.totalCubes ?? 0,
    textureBuffer,
    textureWidth,
    textureHeight,
    hasBbmodelOnly: Boolean(bbmodelContent && !javaModel && !textureBuffer),
    bbmodelFormatId,
    bbmodelFormatLabel,
    extraIssues,
  });

  const now = new Date().toISOString();
  const id = replaceModelId || crypto.randomUUID();
  const fallbackName =
    bbmodelDerivedName ||
    (input.javaFileName ? humanizeFileName(input.javaFileName) : '') ||
    (bbmodelFileName ? humanizeFileName(bbmodelFileName) : '') ||
    (input.textureFileName ? humanizeFileName(input.textureFileName) : '') ||
    'Untitled Model';

  const isActualBbmodelFile = Boolean(bbmodelContent && bbmodelFileName?.toLowerCase().endsWith('.bbmodel'));

  const asset: BlockbenchModelAsset = {
    id,
    name: sanitizeDisplayName(input.name, fallbackName),
    cosmeticType,
    supportedEdition: evaluation.supportedEdition,
    formatKind: evaluation.formatKind,
    formatVersion: evaluation.formatVersion,
    compatibility: evaluation.compatibility,
    issues: evaluation.issues,
    javaModel,
    textureDataUrl,
    textureFileName: input.textureFileName
      ? path.basename(input.textureFileName)
      : bbmodelDerivedTexName,
    textureWidth,
    textureHeight,
    textures: collectedTextures,
    animations: collectedAnimations,
    thumbnailDataUrl,
    hasBbmodelSource: isActualBbmodelFile,
    bbmodelFileName: isActualBbmodelFile ? bbmodelFileName : null,
    defaultTransform: sanitizeTransform(input.defaultTransform, cosmeticType),
    boneCount: parsedJava?.bones.length ?? 0,
    cubeCount: parsedJava?.totalCubes ?? 0,
    source: 'manual-files',
    sourceFileName: input.javaFileName
      ? path.basename(input.javaFileName)
      : bbmodelFileName
        ? path.basename(bbmodelFileName)
        : input.textureFileName
          ? path.basename(input.textureFileName)
          : null,
    createdAt: existingIdx >= 0 ? db.models[existingIdx].createdAt : now,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    db.models[existingIdx] = asset;
    if (isActualBbmodelFile && bbmodelContent) saveBbmodelSourceFile(asset.id, bbmodelContent);
  } else {
    db.models.unshift(asset);
    if (isActualBbmodelFile && bbmodelContent) saveBbmodelSourceFile(asset.id, bbmodelContent);
  }

  saveLibraryDb(db);
  appendLauncherLog(
    `Model Library: ${existingIdx >= 0 ? 'replaced' : 'imported'} manual files "${asset.name}" (${asset.compatibility})`
  );
  return asset;
}

export function renameLibraryModel(id: string, nextName: string): BlockbenchModelAsset {
  const clean = sanitizeDisplayName(nextName, '');
  if (!clean) throw new Error('Model name cannot be blank.');
  const db = loadLibraryDb();
  const idx = db.models.findIndex((m) => m.id === id);
  if (idx < 0) throw new Error('Model not found.');
  db.models[idx] = {
    ...db.models[idx],
    name: clean,
    updatedAt: new Date().toISOString(),
  };
  saveLibraryDb(db);
  return db.models[idx];
}

export function updateLibraryModelMetadata(
  id: string,
  patch: {
    name?: string;
    cosmeticType?: CosmeticCategory;
    defaultTransform?: CosmeticModelTransform;
    thumbnailDataUrl?: string | null;
  }
): BlockbenchModelAsset {
  const db = loadLibraryDb();
  const idx = db.models.findIndex((m) => m.id === id);
  if (idx < 0) throw new Error('Model not found.');
  const cur = db.models[idx];

  const nextName = patch.name !== undefined ? sanitizeDisplayName(patch.name, cur.name) : cur.name;
  const nextType = patch.cosmeticType ?? cur.cosmeticType;
  const nextTransform = patch.defaultTransform
    ? sanitizeTransform(patch.defaultTransform, nextType)
    : cur.defaultTransform;

  let nextThumb = cur.thumbnailDataUrl;
  if (patch.thumbnailDataUrl !== undefined) {
    if (patch.thumbnailDataUrl === null) {
      nextThumb = null;
    } else {
      const decoded = decodeDataUrl(patch.thumbnailDataUrl);
      if (!decoded) throw new Error('Thumbnail must be PNG, JPG, or WebP.');
      const check = inspectImageBuffer(decoded.buffer, true);
      if (!check.valid || !check.mime) throw new Error(check.error || 'Invalid thumbnail.');
      nextThumb = `data:${check.mime};base64,${decoded.buffer.toString('base64')}`;
    }
  }

  // Re-evaluate compatibility if cosmetic type changed (e.g. cape <-> wings)
  const texBuf = cur.textureDataUrl ? decodeDataUrl(cur.textureDataUrl)?.buffer ?? null : null;
  const evalRes = evaluateCompatibility({
    cosmeticType: nextType,
    javaModel: cur.javaModel,
    boneCount: cur.boneCount,
    cubeCount: cur.cubeCount,
    textureBuffer: texBuf,
    textureWidth: cur.textureWidth,
    textureHeight: cur.textureHeight,
  });

  const updated: BlockbenchModelAsset = {
    ...cur,
    name: nextName,
    cosmeticType: nextType,
    defaultTransform: nextTransform,
    thumbnailDataUrl: nextThumb,
    supportedEdition: evalRes.supportedEdition,
    formatKind:
      cur.formatKind === 'ember-package' ||
      cur.formatKind === 'bbmodel-generic' ||
      cur.formatKind === 'bbmodel-project'
        ? cur.formatKind
        : evalRes.formatKind,
    compatibility: evalRes.compatibility,
    issues: evalRes.issues,
    updatedAt: new Date().toISOString(),
  };

  db.models[idx] = updated;
  saveLibraryDb(db);
  return updated;
}

export async function findStoreItemsUsingModel(modelId: string): Promise<StoreCosmeticItem[]> {
  const storeState = await getStoreState();
  return storeState.items.filter((item) => item.modelId === modelId);
}

export async function deleteLibraryModel(
  id: string,
  options: { forceUnlink?: boolean; actor?: string } = {}
): Promise<ModelDeleteResult> {
  const db = loadLibraryDb();
  const target = db.models.find((m) => m.id === id);
  if (!target) {
    throw new Error('Model not found in library.');
  }

  const linked = await findStoreItemsUsingModel(id);
  if (linked.length > 0 && !options.forceUnlink) {
    return {
      deleted: false,
      blockedByItems: linked.map((i) => ({ id: i.id, name: i.name, published: i.published })),
    };
  }

  // Detach modelId references from store items while keeping their embedded model/texture snapshots intact
  if (linked.length > 0 && options.forceUnlink) {
    const actor = options.actor || 'Owner (Ember Studio)';
    for (const item of linked) {
      try {
        await updateStoreItem({ id: item.id, modelId: null }, actor);
      } catch {
        // Non-fatal if remote store is temporarily unreachable; item keeps its own embedded snapshot
      }
    }
  }

  db.models = db.models.filter((m) => m.id !== id);
  saveLibraryDb(db);
  deleteBbmodelSourceFile(id);
  appendLauncherLog(`Model Library: removed "${target.name}"`);
  return { deleted: true };
}

export async function syncReplacedModelToLinkedItems(
  modelId: string,
  actor: string
): Promise<number> {
  const model = getLibraryModelById(modelId);
  if (!model) throw new Error('Model not found.');
  const linked = await findStoreItemsUsingModel(modelId);
  let updatedCount = 0;
  for (const item of linked) {
    await updateStoreItem(
      {
        id: item.id,
        modelId: model.id,
        modelName: model.name,
        javaModels: model.javaModel ? [model.javaModel] : [],
        textureDataUrl: model.textureDataUrl,
        modelTextures: model.textures,
        modelAnimations: model.animations,
        modelTransform: model.javaModel ? model.defaultTransform : undefined,
      },
      actor
    );
    updatedCount++;
  }
  return updatedCount;
}

// ---------- Blockbench Desktop Detection, Plugin Location & Local Bridge ----------

export function resolveBlockbenchPluginPath(): string {
  const candidates = [
    path.resolve(process.cwd(), 'plugins', 'blockbench-ember-cosmetics', 'ember_cosmetics.js'),
    path.resolve(__dirname, '../../../plugins/blockbench-ember-cosmetics/ember_cosmetics.js'),
    path.resolve(
      process.resourcesPath ?? '',
      'plugins',
      'blockbench-ember-cosmetics',
      'ember_cosmetics.js'
    ),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

export function detectBlockbenchDesktopPath(): string | null {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA ?? '';
    const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files';
    const programFilesX86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
    const candidates = [
      path.join(localAppData, 'Programs', 'Blockbench', 'Blockbench.exe'),
      path.join(programFiles, 'Blockbench', 'Blockbench.exe'),
      path.join(programFilesX86, 'Blockbench', 'Blockbench.exe'),
    ];
    for (const p of candidates) {
      if (p && fs.existsSync(p)) return p;
    }
    return null;
  }

  if (process.platform === 'darwin') {
    const appPath = '/Applications/Blockbench.app';
    return fs.existsSync(appPath) ? appPath : null;
  }

  const linuxCandidates = [
    '/usr/bin/blockbench',
    '/usr/local/bin/blockbench',
    '/opt/Blockbench/blockbench',
  ];
  for (const p of linuxCandidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function launchBlockbenchDesktop(modelId?: string): {
  launched: boolean;
  openedFile?: string | null;
  message: string;
} {
  const desktopPath = detectBlockbenchDesktopPath();
  if (!desktopPath) {
    return {
      launched: false,
      message: 'Blockbench Desktop was not found in standard install locations.',
    };
  }

  const args: string[] = [];
  let openedFile: string | null = null;
  if (modelId) {
    const bbPath = getBbmodelSourcePath(modelId);
    if (bbPath) {
      args.push(bbPath);
      openedFile = bbPath;
    }
  }

  if (process.platform === 'darwin') {
    spawn('open', ['-a', desktopPath, ...args], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn(desktopPath, args, { detached: true, stdio: 'ignore', windowsHide: false }).unref();
  }

  return {
    launched: true,
    openedFile,
    message: openedFile
      ? 'Opened editable .bbmodel project in Blockbench Desktop.'
      : 'Launched Blockbench Desktop.',
  };
}

let bridgeServer: http.Server | null = null;
let bridgeRunning = false;
let bridgeToken = generateBridgeToken();
let bridgeImportCallback: ((asset: BlockbenchModelAsset) => void) | null = null;

function generateBridgeToken(): string {
  const hex = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `EMBER-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

export function getBlockbenchAppStatus(): BlockbenchAppStatus {
  const desktopPath = detectBlockbenchDesktopPath();
  const pluginFilePath = resolveBlockbenchPluginPath();
  return {
    desktopInstalled: Boolean(desktopPath),
    desktopPath,
    pluginFilePath,
    pluginExists: fs.existsSync(pluginFilePath),
    bridgeRunning,
    bridgePort: BLOCKBENCH_BRIDGE_PORT,
    bridgeToken,
  };
}

function setBridgeCorsHeaders(req: http.IncomingMessage, res: http.ServerResponse): void {
  const origin = req.headers.origin ?? '';
  const allowed =
    !origin ||
    origin === 'null' ||
    origin.startsWith('app://') ||
    origin.startsWith('file://') ||
    origin.startsWith('http://localhost') ||
    origin.startsWith('http://127.0.0.1') ||
    origin === 'https://web.blockbench.net';

  if (allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Ember-Bridge-Token, X-Ember-Filename');
  }
}

export function startBlockbenchBridge(
  onImported: (asset: BlockbenchModelAsset) => void
): BlockbenchAppStatus {
  bridgeImportCallback = onImported;
  if (bridgeServer && bridgeRunning) {
    return getBlockbenchAppStatus();
  }

  bridgeToken = generateBridgeToken();

  const server = http.createServer((req, res) => {
    setBridgeCorsHeaders(req, res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://127.0.0.1:${BLOCKBENCH_BRIDGE_PORT}`);

    if (req.method === 'GET' && url.pathname === '/api/blockbench/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(
        JSON.stringify({
          ok: true,
          app: 'Ember Client',
          version: app.getVersion(),
          studioUnlocked: true,
          schemaVersion: 1,
        })
      );
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/blockbench/import') {
      const providedToken = String(req.headers['x-ember-bridge-token'] ?? '').trim();
      const a = Buffer.from(providedToken);
      const b = Buffer.from(bridgeToken);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error:
              'Invalid or missing Ember Bridge Token. Copy the current session token from Ember Client → Owner Studio → Blockbench Models.',
          })
        );
        return;
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      let aborted = false;

      req.on('data', (chunk: Buffer) => {
        if (aborted) return;
        totalBytes += chunk.length;
        if (totalBytes > MAX_PACKAGE_BYTES + 2 * 1024 * 1024) {
          aborted = true;
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Package exceeds the 10 MB size limit.' }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });

      req.on('end', () => {
        if (aborted) return;
        try {
          const rawBody = Buffer.concat(chunks);
          const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
          let zipBuffer: Buffer;
          let fileName =
            String(req.headers['x-ember-filename'] ?? '').trim() || 'blockbench-export.embercosmetic.zip';

          if (contentType.includes('application/json')) {
            const parsed = JSON.parse(rawBody.toString('utf-8')) as {
              zipBase64?: string;
              fileName?: string;
            };
            if (!parsed.zipBase64 || typeof parsed.zipBase64 !== 'string') {
              throw new Error('Missing zipBase64 payload.');
            }
            zipBuffer = Buffer.from(parsed.zipBase64, 'base64');
            if (parsed.fileName) fileName = path.basename(parsed.fileName);
          } else {
            zipBuffer = rawBody;
            fileName = path.basename(fileName);
          }

          const imported = importPackageBufferToLibrary(zipBuffer, fileName, 'blockbench-plugin');
          bridgeImportCallback?.(imported);

          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: true,
              model: {
                id: imported.id,
                name: imported.name,
                cosmeticType: imported.cosmeticType,
                compatibility: imported.compatibility,
                boneCount: imported.boneCount,
                cubeCount: imported.cubeCount,
                issues: imported.issues,
              },
              message: `Imported "${imported.name}" into Ember Client Model Library (unpublished).`,
            })
          );
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            })
          );
        }
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Endpoint not found.' }));
  });

  server.on('error', (err) => {
    bridgeRunning = false;
    appendLauncherLog(`Blockbench local bridge error: ${err.message}`);
  });

  server.listen(BLOCKBENCH_BRIDGE_PORT, '127.0.0.1', () => {
    bridgeRunning = true;
    appendLauncherLog(`Blockbench local import bridge listening on 127.0.0.1:${BLOCKBENCH_BRIDGE_PORT}`);
  });

  bridgeServer = server;
  return getBlockbenchAppStatus();
}

export function stopBlockbenchBridge(): void {
  bridgeRunning = false;
  if (bridgeServer) {
    try {
      bridgeServer.close();
    } catch {
      // ignore
    }
    bridgeServer = null;
  }
}
