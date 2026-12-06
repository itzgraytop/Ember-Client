import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CapeAsset,
  CapeAssignment,
  CapeAuditEntry,
  CapeServiceState,
} from '../../shared/types';
import {
  appendLauncherLog,
  getAppPaths,
  getEffectiveBackendUrl,
  getStudioAuthHeaders,
  readJsonFile,
  writeJsonAtomic,
} from '../storage';
import { getEquippedStoreCapesForMirror, getStoreState } from '../cosmetics/cosmeticsService';

const MAX_CAPE_BYTES = 2 * 1024 * 1024; // 2 MB
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

interface LocalCapeDatabase {
  capes: CapeAsset[];
  assignments: CapeAssignment[];
  auditLog: CapeAuditEntry[];
}

function getDbPath(): string {
  return path.join(getAppPaths().capesDir, 'capes-db.json');
}

function loadLocalDb(): LocalCapeDatabase {
  return readJsonFile<LocalCapeDatabase>(getDbPath(), {
    capes: [],
    assignments: [],
    auditLog: [],
  });
}

function saveLocalDb(db: LocalCapeDatabase): void {
  writeJsonAtomic(getDbPath(), db);
}

export interface CapeValidationResult {
  valid: boolean;
  error?: string;
  width: number;
  height: number;
  fileSize: number;
  hasTransparency: boolean;
  sha256: string;
}

/**
 * Strictly validates an uploaded cape PNG image:
 * - Must be a valid PNG (magic bytes + IHDR chunk)
 * - Must be <= 2 MB
 * - Must have standard Minecraft 2:1 cape dimensions (64x32, 128x64, 256x128, 512x256, 1024x512)
 * - Reports alpha/transparency support accurately
 */
export function validateCapePngBuffer(buffer: Buffer): CapeValidationResult {
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  if (buffer.length > MAX_CAPE_BYTES) {
    return {
      valid: false,
      error: `Cape image is ${(buffer.length / (1024 * 1024)).toFixed(2)} MB, exceeding the 2 MB maximum.`,
      width: 0,
      height: 0,
      fileSize: buffer.length,
      hasTransparency: false,
      sha256,
    };
  }

  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return {
      valid: false,
      error: 'Invalid image format. Capes must be PNG files (.png).',
      width: 0,
      height: 0,
      fileSize: buffer.length,
      hasTransparency: false,
      sha256,
    };
  }

  const ihdrType = buffer.subarray(12, 16).toString('ascii');
  if (ihdrType !== 'IHDR') {
    return {
      valid: false,
      error: 'Corrupted PNG file (missing IHDR header).',
      width: 0,
      height: 0,
      fileSize: buffer.length,
      hasTransparency: false,
      sha256,
    };
  }

  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  const colorType = buffer.readUInt8(25);
  // Color types 4 (grayscale+alpha) and 6 (RGBA) or tRNS chunk support transparency
  const hasTransparency = colorType === 4 || colorType === 6 || buffer.includes(Buffer.from('tRNS', 'ascii'));

  const allowedPairs: Array<[number, number]> = [
    [64, 32],
    [128, 64],
    [256, 128],
    [512, 256],
    [1024, 512],
  ];

  const isAllowed = allowedPairs.some(([w, h]) => w === width && h === height);
  if (!isAllowed) {
    return {
      valid: false,
      error: `Unsupported cape dimensions ${width}×${height}. Minecraft capes must use a 2:1 texture size: 64×32 (standard), 128×64, 256×128, 512×256, or 1024×512.`,
      width,
      height,
      fileSize: buffer.length,
      hasTransparency,
      sha256,
    };
  }

  return {
    valid: true,
    width,
    height,
    fileSize: buffer.length,
    hasTransparency,
    sha256,
  };
}

/**
 * Looks up a legitimate Minecraft Java player by username or UUID using official Mojang APIs.
 */
export async function lookupMinecraftPlayer(query: string): Promise<{
  uuid: string;
  formattedUuid: string;
  username: string;
}> {
  const cleaned = query.trim();
  if (!cleaned) {
    throw new Error('Enter a Minecraft username or UUID.');
  }

  const uuidNoDash = cleaned.replace(/-/g, '').toLowerCase();
  const isUuid = /^[0-9a-f]{32}$/.test(uuidNoDash);

  if (isUuid) {
    const res = await fetch(
      `https://sessionserver.mojang.com/session/minecraft/profile/${uuidNoDash}`,
      { headers: { 'User-Agent': 'EmberClient/0.1.0' } }
    );
    if (res.status === 204 || res.status === 404) {
      throw new Error(`No Minecraft account found for UUID ${cleaned}.`);
    }
    if (!res.ok) {
      throw new Error(`Mojang profile lookup failed (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as { id: string; name: string };
    return {
      uuid: data.id.toLowerCase(),
      formattedUuid: formatUuid(data.id),
      username: data.name,
    };
  }

  if (!/^[a-zA-Z0-9_]{3,16}$/.test(cleaned)) {
    throw new Error('Invalid Minecraft username (must be 3–16 characters: letters, numbers, underscores) or 32-character UUID.');
  }

  const res = await fetch(
    `https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(cleaned)}`,
    { headers: { 'User-Agent': 'EmberClient/0.1.0' } }
  );
  if (res.status === 204 || res.status === 404) {
    throw new Error(`Minecraft username "${cleaned}" was not found.`);
  }
  if (!res.ok) {
    throw new Error(`Mojang username lookup failed (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { id: string; name: string };
  return {
    uuid: data.id.toLowerCase(),
    formattedUuid: formatUuid(data.id),
    username: data.name,
  };
}

function formatUuid(raw: string): string {
  const clean = raw.replace(/-/g, '').toLowerCase();
  if (clean.length !== 32) return clean;
  return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
}

function getRemoteBackendUrl(): string | null {
  return getEffectiveBackendUrl();
}

export async function getCapeServiceState(): Promise<CapeServiceState> {
  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    try {
      const res = await fetch(`${remoteUrl}/api/v1/state`, {
        headers: { Accept: 'application/json', 'User-Agent': 'EmberClient/0.1.0' },
      });
      if (res.ok) {
        const data = (await res.json()) as LocalCapeDatabase;
        return {
          mode: 'remote',
          backendUrl: remoteUrl,
          connected: true,
          statusMessage: `Connected to Ember Cape Service at ${remoteUrl}.`,
          capes: data.capes ?? [],
          assignments: data.assignments ?? [],
          auditLog: data.auditLog ?? [],
        };
      }
      return {
        mode: 'remote',
        backendUrl: remoteUrl,
        connected: false,
        statusMessage: `Configured cape backend (${remoteUrl}) returned HTTP ${res.status}. Falling back to local view until reachable.`,
        ...loadLocalDb(),
      };
    } catch (err) {
      return {
        mode: 'remote',
        backendUrl: remoteUrl,
        connected: false,
        statusMessage: `Could not reach configured cape backend (${err instanceof Error ? err.message : 'offline'}). Showing local cache.`,
        ...loadLocalDb(),
      };
    }
  }

  return {
    mode: 'local-dev',
    backendUrl: '',
    connected: false,
    statusMessage:
      'Local Development Mode — capes are saved on this PC only and do NOT sync to other Ember Client players until a remote HTTPS cape service is configured in Settings.',
    ...loadLocalDb(),
  };
}

export async function uploadCape(
  name: string,
  base64Png: string,
  actor: string
): Promise<CapeAsset> {
  const rawBase64 = base64Png.replace(/^data:image\/png;base64,/, '');
  const buffer = Buffer.from(rawBase64, 'base64');
  const validation = validateCapePngBuffer(buffer);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid cape image.');
  }

  const cape: CapeAsset = {
    id: crypto.randomUUID(),
    name: name.trim() || 'Untitled Cape',
    width: validation.width,
    height: validation.height,
    fileSize: validation.fileSize,
    hasTransparency: validation.hasTransparency,
    sha256: validation.sha256,
    dataUrl: `data:image/png;base64,${rawBase64}`,
    createdAt: new Date().toISOString(),
  };

  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/capes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
      body: JSON.stringify({ name: cape.name, dataUrl: cape.dataUrl, actor }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => `HTTP ${res.status}`);
      throw new Error(`Remote cape service rejected upload: ${errText}`);
    }
    return (await res.json()) as CapeAsset;
  }

  // Save PNG file & update local DB
  fs.writeFileSync(path.join(getAppPaths().capesDir, `${cape.id}.png`), buffer);
  const db = loadLocalDb();
  db.capes.unshift(cape);
  db.auditLog.unshift({
    id: crypto.randomUUID(),
    action: 'upload',
    capeId: cape.id,
    capeName: cape.name,
    actor,
    timestamp: new Date().toISOString(),
    mode: 'local-dev',
    details: `Uploaded ${cape.width}×${cape.height} PNG (${Math.round(cape.fileSize / 1024)} KB)`,
  });
  saveLocalDb(db);
  appendLauncherLog(`Uploaded cape "${cape.name}" (${cape.width}x${cape.height})`);
  return cape;
}

export async function deleteCape(capeId: string, actor: string): Promise<void> {
  const remoteUrl = getRemoteBackendUrl();
  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/capes/${encodeURIComponent(capeId)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
      body: JSON.stringify({ actor }),
    });
    if (!res.ok) throw new Error(`Remote cape deletion failed (HTTP ${res.status}).`);
    return;
  }

  const db = loadLocalDb();
  const target = db.capes.find((c) => c.id === capeId);
  db.capes = db.capes.filter((c) => c.id !== capeId);
  db.assignments = db.assignments.map((a) =>
    a.capeId === capeId ? { ...a, capeId: null, updatedAt: new Date().toISOString(), updatedBy: actor } : a
  );
  db.auditLog.unshift({
    id: crypto.randomUUID(),
    action: 'delete_cape',
    capeId,
    capeName: target?.name,
    actor,
    timestamp: new Date().toISOString(),
    mode: 'local-dev',
    details: `Deleted cape "${target?.name ?? capeId}" and unassigned affected users.`,
  });
  saveLocalDb(db);

  const pngPath = path.join(getAppPaths().capesDir, `${capeId}.png`);
  if (fs.existsSync(pngPath)) fs.unlinkSync(pngPath);
}

export async function assignCapeToUser(params: {
  uuid: string;
  username: string;
  capeId: string | null;
  actor: string;
}): Promise<CapeAssignment> {
  const normalizedUuid = params.uuid.replace(/-/g, '').toLowerCase();
  const remoteUrl = getRemoteBackendUrl();

  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/assignments/${normalizedUuid}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getStudioAuthHeaders() },
      body: JSON.stringify({
        username: params.username,
        capeId: params.capeId,
        actor: params.actor,
      }),
    });
    if (!res.ok) throw new Error(`Remote cape assignment failed (HTTP ${res.status}).`);
    return (await res.json()) as CapeAssignment;
  }

  const db = loadLocalDb();
  const existingIdx = db.assignments.findIndex((a) => a.uuid === normalizedUuid);
  const previous = existingIdx >= 0 ? db.assignments[existingIdx] : null;
  const cape = params.capeId ? db.capes.find((c) => c.id === params.capeId) : null;

  const assignment: CapeAssignment = {
    uuid: normalizedUuid,
    username: params.username,
    capeId: params.capeId,
    optedIn: previous ? previous.optedIn : true,
    updatedAt: new Date().toISOString(),
    updatedBy: params.actor,
  };

  if (existingIdx >= 0) db.assignments[existingIdx] = assignment;
  else db.assignments.unshift(assignment);

  const action: CapeAuditEntry['action'] =
    params.capeId === null
      ? 'remove'
      : previous?.capeId
        ? 'replace'
        : 'assign';

  db.auditLog.unshift({
    id: crypto.randomUUID(),
    action,
    targetUuid: normalizedUuid,
    targetUsername: params.username,
    capeId: cape?.id,
    capeName: cape?.name,
    actor: params.actor,
    timestamp: new Date().toISOString(),
    mode: 'local-dev',
    details:
      action === 'remove'
        ? `Removed custom cape from ${params.username}`
        : `${action === 'replace' ? 'Replaced' : 'Assigned'} cape "${cape?.name ?? params.capeId}" for ${params.username}`,
  });

  saveLocalDb(db);
  return assignment;
}

export async function setCapeOptIn(params: {
  uuid: string;
  username: string;
  optedIn: boolean;
  actor: string;
}): Promise<CapeAssignment> {
  const normalizedUuid = params.uuid.replace(/-/g, '').toLowerCase();
  const remoteUrl = getRemoteBackendUrl();

  if (remoteUrl) {
    const res = await fetch(`${remoteUrl}/api/v1/assignments/${normalizedUuid}/opt`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ optedIn: params.optedIn, username: params.username, actor: params.actor }),
    });
    if (!res.ok) throw new Error(`Remote opt-in update failed (HTTP ${res.status}).`);
    return (await res.json()) as CapeAssignment;
  }

  const db = loadLocalDb();
  const idx = db.assignments.findIndex((a) => a.uuid === normalizedUuid);
  const existing = idx >= 0 ? db.assignments[idx] : null;
  const updated: CapeAssignment = {
    uuid: normalizedUuid,
    username: params.username,
    capeId: params.optedIn ? existing?.capeId ?? null : null,
    optedIn: params.optedIn,
    updatedAt: new Date().toISOString(),
    updatedBy: params.actor,
  };

  if (idx >= 0) db.assignments[idx] = updated;
  else db.assignments.unshift(updated);

  db.auditLog.unshift({
    id: crypto.randomUUID(),
    action: params.optedIn ? 'opt_in' : 'opt_out',
    targetUuid: normalizedUuid,
    targetUsername: params.username,
    actor: params.actor,
    timestamp: new Date().toISOString(),
    mode: 'local-dev',
    details: params.optedIn
      ? `${params.username} opted in to Ember Client capes.`
      : `${params.username} opted out of Ember Client capes (active assignment cleared).`,
  });

  saveLocalDb(db);
  return updated;
}

/**
 * Exports active cape assignments & equipped Store Capes (from the remote backend if connected,
 * otherwise from local storage) into the launched profile's config directory so the in-game
 * Ember Client mod can render capes without overwriting official Mojang capes.
 */
export async function exportCapeMirrorForGame(gameDirectory: string): Promise<void> {
  const capesOutDir = path.join(gameDirectory, 'config', 'ember-capes');
  fs.mkdirSync(capesOutDir, { recursive: true });

  const mapping: Record<string, { capeFile: string; capeName: string }> = {};
  const remoteUrl = getRemoteBackendUrl();

  if (remoteUrl) {
    try {
      const [capeState, storeState] = await Promise.all([getCapeServiceState(), getStoreState()]);

      for (const assignment of capeState.assignments) {
        if (!assignment.optedIn || !assignment.capeId) continue;
        const cape = capeState.capes.find((c) => c.id === assignment.capeId);
        if (!cape?.dataUrl) continue;
        const b64 = cape.dataUrl.replace(/^data:image\/png;base64,/, '');
        const fileName = `${cape.id}.png`;
        fs.writeFileSync(path.join(capesOutDir, fileName), Buffer.from(b64, 'base64'));
        mapping[assignment.uuid] = { capeFile: fileName, capeName: cape.name };
      }

      for (const inv of storeState.inventories) {
        if (!inv.optedIn) continue;
        const equippedCapeId = inv.equipped?.cape;
        if (!equippedCapeId || !inv.ownedItemIds.includes(equippedCapeId)) continue;
        const item = storeState.items.find((i) => i.id === equippedCapeId && i.category === 'cape');
        if (!item?.textureDataUrl) continue;
        const b64 = item.textureDataUrl.replace(/^data:image\/png;base64,/, '');
        const fileName = `store-${item.id}.png`;
        fs.writeFileSync(path.join(capesOutDir, fileName), Buffer.from(b64, 'base64'));
        mapping[inv.uuid] = { capeFile: fileName, capeName: item.name };
      }

      writeJsonAtomic(path.join(gameDirectory, 'config', 'ember-capes.json'), {
        generatedAt: new Date().toISOString(),
        respectMojangCapes: true,
        backendUrl: remoteUrl,
        assignments: mapping,
      });
      return;
    } catch {
      // Fall back to local mirror below if remote server is temporarily unreachable
    }
  }

  const db = loadLocalDb();
  for (const assignment of db.assignments) {
    if (!assignment.optedIn || !assignment.capeId) continue;
    const cape = db.capes.find((c) => c.id === assignment.capeId);
    if (!cape) continue;
    const srcPng = path.join(getAppPaths().capesDir, `${cape.id}.png`);
    const fileName = `${cape.id}.png`;
    if (fs.existsSync(srcPng)) {
      fs.copyFileSync(srcPng, path.join(capesOutDir, fileName));
      mapping[assignment.uuid] = { capeFile: fileName, capeName: cape.name };
    }
  }

  // Also mirror any Store Capes equipped in the player's Locker
  for (const storeCape of getEquippedStoreCapesForMirror()) {
    fs.copyFileSync(storeCape.srcPngPath, path.join(capesOutDir, storeCape.capeFile));
    mapping[storeCape.uuid] = { capeFile: storeCape.capeFile, capeName: storeCape.capeName };
  }

  writeJsonAtomic(path.join(gameDirectory, 'config', 'ember-capes.json'), {
    generatedAt: new Date().toISOString(),
    respectMojangCapes: true,
    assignments: mapping,
  });
}
