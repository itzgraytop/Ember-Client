import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'capes-db.json');
const STORE_DB_FILE = path.join(DATA_DIR, 'store-db.json');
const META_FILE = path.join(DATA_DIR, 'sync-meta.json');
const ADMIN_TOKEN = process.env.EMBER_CAPE_ADMIN_TOKEN || '';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ALLOWED_DIMS = [
  [64, 32],
  [128, 64],
  [256, 128],
  [512, 256],
  [1024, 512],
];

fs.mkdirSync(DATA_DIR, { recursive: true });

function loadMeta() {
  if (!fs.existsSync(META_FILE)) return { revision: 1, updatedAt: new Date().toISOString() };
  try {
    return JSON.parse(fs.readFileSync(META_FILE, 'utf-8'));
  } catch {
    return { revision: 1, updatedAt: new Date().toISOString() };
  }
}

function bumpRevision() {
  const meta = loadMeta();
  const next = { revision: (Number(meta.revision) || 0) + 1, updatedAt: new Date().toISOString() };
  fs.writeFileSync(META_FILE, JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

function loadDb() {
  if (!fs.existsSync(DB_FILE)) return { capes: [], assignments: [], auditLog: [] };
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
  } catch {
    return { capes: [], assignments: [], auditLog: [] };
  }
}

function saveDb(db) {
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmp, DB_FILE);
  bumpRevision();
}

function loadStoreDb() {
  if (!fs.existsSync(STORE_DB_FILE)) return { items: [], inventories: [], auditLog: [] };
  try {
    return JSON.parse(fs.readFileSync(STORE_DB_FILE, 'utf-8'));
  } catch {
    return { items: [], inventories: [], auditLog: [] };
  }
}

function saveStoreDb(db) {
  const tmp = `${STORE_DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmp, STORE_DB_FILE);
  bumpRevision();
}

function getOrCreateInv(db, uuid, username) {
  const clean = String(uuid || '').replace(/-/g, '').toLowerCase();
  let inv = db.inventories.find((i) => i.uuid === clean);
  if (!inv) {
    inv = {
      uuid: clean,
      username: String(username || clean),
      ownedItemIds: [],
      equipped: {},
      optedIn: true,
      updatedAt: new Date().toISOString(),
    };
    db.inventories.unshift(inv);
  } else if (username) {
    inv.username = String(username);
  }
  return inv;
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 4 * 1024 * 1024) throw new Error('Payload too large');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf-8');
  return text ? JSON.parse(text) : {};
}

function requireAdminIfConfigured(req, res) {
  if (!ADMIN_TOKEN) return true;
  const auth = req.headers.authorization || '';
  if (auth === `Bearer ${ADMIN_TOKEN}`) return true;
  sendJson(res, 401, { error: 'Owner Studio admin bearer token required.' });
  return false;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);
    const pathname = url.pathname;
    const method = req.method || 'GET';

    // Health check & lightweight live auto-sync version endpoint
    if (method === 'GET' && pathname === '/health') {
      return sendJson(res, 200, { ok: true, service: 'ember-store-and-capes' });
    }
    if (method === 'GET' && pathname === '/api/v1/version') {
      return sendJson(res, 200, loadMeta());
    }

    // ---------- Direct Capes API ----------
    if (method === 'GET' && pathname === '/api/v1/state') {
      return sendJson(res, 200, loadDb());
    }

    const texMatch = pathname.match(/^\/api\/v1\/cape-texture\/([0-9a-f]{32})$/i);
    if (method === 'GET' && texMatch) {
      const uuid = texMatch[1].toLowerCase();
      const db = loadDb();
      const assignment = db.assignments.find((a) => a.uuid === uuid && a.optedIn && a.capeId);
      if (assignment) {
        const pngPath = path.join(DATA_DIR, `${assignment.capeId}.png`);
        if (fs.existsSync(pngPath)) {
          res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=120' });
          fs.createReadStream(pngPath).pipe(res);
          return;
        }
      }
      // Fallback: check Store equipped cape
      const storeDb = loadStoreDb();
      const inv = storeDb.inventories.find((i) => i.uuid === uuid && i.optedIn);
      if (inv?.equipped?.cape && inv.ownedItemIds.includes(inv.equipped.cape)) {
        const item = storeDb.items.find((x) => x.id === inv.equipped.cape && x.category === 'cape');
        if (item?.textureDataUrl) {
          const buf = Buffer.from(item.textureDataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
          res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=120' });
          res.end(buf);
          return;
        }
      }
      return sendJson(res, 404, { error: 'No active cape for this UUID' });
    }

    if (method === 'POST' && pathname === '/api/v1/capes') {
      if (!requireAdminIfConfigured(req, res)) return;
      const body = await readJsonBody(req);
      const rawB64 = String(body.dataUrl || '').replace(/^data:image\/png;base64,/, '');
      const buf = Buffer.from(rawB64, 'base64');
      if (buf.length > 2 * 1024 * 1024 || buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) {
        return sendJson(res, 400, { error: 'Invalid PNG file or exceeds 2 MB.' });
      }
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      if (!ALLOWED_DIMS.some(([w, h]) => w === width && h === height)) {
        return sendJson(res, 400, { error: `Unsupported cape dimensions ${width}x${height}.` });
      }
      const colorType = buf.readUInt8(25);
      const hasTransparency = colorType === 4 || colorType === 6 || buf.includes(Buffer.from('tRNS', 'ascii'));
      const cape = {
        id: crypto.randomUUID(),
        name: String(body.name || 'Untitled Cape').trim(),
        width,
        height,
        fileSize: buf.length,
        hasTransparency,
        sha256: crypto.createHash('sha256').update(buf).digest('hex'),
        dataUrl: `data:image/png;base64,${rawB64}`,
        createdAt: new Date().toISOString(),
      };
      fs.writeFileSync(path.join(DATA_DIR, `${cape.id}.png`), buf);
      const db = loadDb();
      db.capes.unshift(cape);
      db.auditLog.unshift({
        id: crypto.randomUUID(),
        action: 'upload',
        capeId: cape.id,
        capeName: cape.name,
        actor: String(body.actor || 'Owner'),
        timestamp: new Date().toISOString(),
        mode: 'remote',
        details: `Uploaded ${width}x${height} cape`,
      });
      saveDb(db);
      return sendJson(res, 201, cape);
    }

    const delMatch = pathname.match(/^\/api\/v1\/capes\/([0-9a-f-]+)$/i);
    if (method === 'DELETE' && delMatch) {
      if (!requireAdminIfConfigured(req, res)) return;
      const capeId = delMatch[1];
      const body = await readJsonBody(req);
      const db = loadDb();
      const target = db.capes.find((c) => c.id === capeId);
      db.capes = db.capes.filter((c) => c.id !== capeId);
      db.assignments = db.assignments.map((a) => (a.capeId === capeId ? { ...a, capeId: null } : a));
      db.auditLog.unshift({
        id: crypto.randomUUID(),
        action: 'delete_cape',
        capeId,
        capeName: target?.name,
        actor: String(body.actor || 'Owner'),
        timestamp: new Date().toISOString(),
        mode: 'remote',
        details: `Deleted cape ${target?.name || capeId}`,
      });
      saveDb(db);
      const pngPath = path.join(DATA_DIR, `${capeId}.png`);
      if (fs.existsSync(pngPath)) fs.unlinkSync(pngPath);
      return sendJson(res, 200, { ok: true });
    }

    const assignMatch = pathname.match(/^\/api\/v1\/assignments\/([0-9a-f]{32})$/i);
    if (method === 'PUT' && assignMatch) {
      if (!requireAdminIfConfigured(req, res)) return;
      const uuid = assignMatch[1].toLowerCase();
      const body = await readJsonBody(req);
      const db = loadDb();
      const idx = db.assignments.findIndex((a) => a.uuid === uuid);
      const prev = idx >= 0 ? db.assignments[idx] : null;
      const assignment = {
        uuid,
        username: String(body.username || uuid),
        capeId: body.capeId ?? null,
        optedIn: prev ? prev.optedIn : true,
        updatedAt: new Date().toISOString(),
        updatedBy: String(body.actor || 'Owner'),
      };
      if (idx >= 0) db.assignments[idx] = assignment;
      else db.assignments.unshift(assignment);
      db.auditLog.unshift({
        id: crypto.randomUUID(),
        action: assignment.capeId ? (prev?.capeId ? 'replace' : 'assign') : 'remove',
        targetUuid: uuid,
        targetUsername: assignment.username,
        capeId: assignment.capeId || undefined,
        actor: assignment.updatedBy,
        timestamp: new Date().toISOString(),
        mode: 'remote',
        details: assignment.capeId
          ? `Assigned cape ${assignment.capeId} to ${assignment.username}`
          : `Removed cape from ${assignment.username}`,
      });
      saveDb(db);
      return sendJson(res, 200, assignment);
    }

    const optMatch = pathname.match(/^\/api\/v1\/assignments\/([0-9a-f]{32})\/opt$/i);
    if (method === 'PUT' && optMatch) {
      const uuid = optMatch[1].toLowerCase();
      const body = await readJsonBody(req);
      const db = loadDb();
      const idx = db.assignments.findIndex((a) => a.uuid === uuid);
      const prev = idx >= 0 ? db.assignments[idx] : null;
      const optedIn = Boolean(body.optedIn);
      const updated = {
        uuid,
        username: String(body.username || prev?.username || uuid),
        capeId: optedIn ? prev?.capeId ?? null : null,
        optedIn,
        updatedAt: new Date().toISOString(),
        updatedBy: String(body.actor || 'User'),
      };
      if (idx >= 0) db.assignments[idx] = updated;
      else db.assignments.unshift(updated);
      saveDb(db);
      return sendJson(res, 200, updated);
    }

    // ---------- Cosmetics Store API ----------
    if (method === 'GET' && pathname === '/api/v1/store/state') {
      return sendJson(res, 200, loadStoreDb());
    }

    if (method === 'POST' && pathname === '/api/v1/store/items') {
      if (!requireAdminIfConfigured(req, res)) return;
      const body = await readJsonBody(req);
      const db = loadStoreDb();
      db.items.unshift(body.item);
      db.auditLog.unshift({
        id: crypto.randomUUID(),
        action: 'create_item',
        itemId: body.item?.id,
        itemName: body.item?.name,
        actor: String(body.actor || 'Owner'),
        mode: 'remote',
        details: `Created store item "${body.item?.name}"`,
        timestamp: new Date().toISOString(),
      });
      saveStoreDb(db);
      return sendJson(res, 201, body.item);
    }

    const storeItemMatch = pathname.match(/^\/api\/v1\/store\/items\/([0-9a-zA-Z_-]+)$/);
    if (method === 'PUT' && storeItemMatch) {
      if (!requireAdminIfConfigured(req, res)) return;
      const itemId = storeItemMatch[1];
      const body = await readJsonBody(req);
      const db = loadStoreDb();
      const idx = db.items.findIndex((i) => i.id === itemId);
      if (idx < 0) return sendJson(res, 404, { error: 'Store item not found' });
      db.items[idx] = { ...db.items[idx], ...(body.patch || {}), updatedAt: new Date().toISOString() };
      saveStoreDb(db);
      return sendJson(res, 200, db.items[idx]);
    }

    if (method === 'DELETE' && storeItemMatch) {
      if (!requireAdminIfConfigured(req, res)) return;
      const itemId = storeItemMatch[1];
      const db = loadStoreDb();
      db.items = db.items.filter((i) => i.id !== itemId);
      for (const inv of db.inventories) {
        inv.ownedItemIds = inv.ownedItemIds.filter((id) => id !== itemId);
        for (const k of Object.keys(inv.equipped || {})) {
          if (inv.equipped[k] === itemId) inv.equipped[k] = null;
        }
      }
      saveStoreDb(db);
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST' && pathname === '/api/v1/store/grant') {
      if (!requireAdminIfConfigured(req, res)) return;
      const body = await readJsonBody(req);
      const db = loadStoreDb();
      const inv = getOrCreateInv(db, body.uuid, body.username);
      if (body.itemId && !inv.ownedItemIds.includes(body.itemId)) inv.ownedItemIds.push(body.itemId);
      inv.updatedAt = new Date().toISOString();
      db.auditLog.unshift({
        id: crypto.randomUUID(),
        action: 'grant_item',
        itemId: body.itemId,
        targetUuid: inv.uuid,
        targetUsername: inv.username,
        actor: String(body.actor || 'Owner'),
        mode: 'remote',
        details: `Granted ${body.itemId} to ${inv.username}`,
        timestamp: inv.updatedAt,
      });
      saveStoreDb(db);
      return sendJson(res, 200, inv);
    }

    if (method === 'POST' && pathname === '/api/v1/store/revoke') {
      if (!requireAdminIfConfigured(req, res)) return;
      const body = await readJsonBody(req);
      const db = loadStoreDb();
      const inv = getOrCreateInv(db, body.uuid, body.username);
      inv.ownedItemIds = inv.ownedItemIds.filter((id) => id !== body.itemId);
      for (const k of Object.keys(inv.equipped || {})) {
        if (inv.equipped[k] === body.itemId) inv.equipped[k] = null;
      }
      inv.updatedAt = new Date().toISOString();
      saveStoreDb(db);
      return sendJson(res, 200, inv);
    }

    if (method === 'POST' && pathname === '/api/v1/store/claim') {
      const body = await readJsonBody(req);
      const db = loadStoreDb();
      const item = db.items.find((i) => i.id === body.itemId && i.published);
      if (!item) return sendJson(res, 404, { error: 'Cosmetic is not available in the store.' });

      if (item.priceCents === 0) {
        const inv = getOrCreateInv(db, body.uuid, body.username);
        if (!inv.ownedItemIds.includes(item.id)) inv.ownedItemIds.push(item.id);
        inv.updatedAt = new Date().toISOString();
        saveStoreDb(db);
        return sendJson(res, 200, {
          status: 'unlocked',
          inventory: inv,
          message: `Claimed "${item.name}"! Equip it in My Locker.`,
        });
      }

      if (item.checkoutUrl) {
        return sendJson(res, 200, {
          status: 'checkout-required',
          checkoutUrl: item.checkoutUrl,
          message: `Opening checkout for "${item.name}".`,
        });
      }

      return sendJson(res, 400, {
        error: `No checkout link is configured for "${item.name}" yet.`,
      });
    }

    if (method === 'PUT' && pathname === '/api/v1/store/equip') {
      const body = await readJsonBody(req);
      const db = loadStoreDb();
      const inv = getOrCreateInv(db, body.uuid, body.username);
      if (body.itemId !== null && !inv.ownedItemIds.includes(body.itemId)) {
        return sendJson(res, 403, { error: 'You do not own this cosmetic.' });
      }
      inv.equipped = inv.equipped || {};
      inv.equipped[body.category] = body.itemId ?? null;
      inv.updatedAt = new Date().toISOString();
      saveStoreDb(db);
      return sendJson(res, 200, inv);
    }

    if (method === 'PUT' && pathname === '/api/v1/store/opt') {
      const body = await readJsonBody(req);
      const db = loadStoreDb();
      const inv = getOrCreateInv(db, body.uuid, body.username);
      inv.optedIn = Boolean(body.optedIn);
      if (!inv.optedIn) inv.equipped = {};
      inv.updatedAt = new Date().toISOString();
      saveStoreDb(db);
      return sendJson(res, 200, inv);
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Ember Store & Cape Service listening on http://${HOST}:${PORT}`);
  if (!ADMIN_TOKEN) {
    console.log('Notice: EMBER_CAPE_ADMIN_TOKEN is not set (dev mode). Set it for production write protection.');
  }
});
