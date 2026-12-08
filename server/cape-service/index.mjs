import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'capes-db.json');
const STORE_DB_FILE = path.join(DATA_DIR, 'store-db.json');
const SOCIAL_DB_FILE = path.join(DATA_DIR, 'social-db.json');
const META_FILE = path.join(DATA_DIR, 'sync-meta.json');
const SESSION_SECRET_FILE = path.join(DATA_DIR, '.player-session-secret');
const ADMIN_TOKEN = (process.env.EMBER_CAPE_ADMIN_TOKEN || '').trim();
const REQUIRE_PLAYER_SESSION_TOKEN = (process.env.EMBER_REQUIRE_SESSION_TOKEN ?? '0') === '1';
const PLAYER_SESSION_TTL_MS = Math.max(
  60_000,
  Number(process.env.EMBER_PLAYER_SESSION_TTL_MS || 24 * 60 * 60 * 1000)
);

const ENABLE_STORE = (process.env.ENABLE_STORE ?? '1') !== '0';
const ENABLE_CAPES = (process.env.ENABLE_CAPES ?? '1') !== '0';
const ENABLE_SOCIAL = (process.env.ENABLE_SOCIAL ?? '1') !== '0';
const ENABLE_GLOBAL_CHAT = (process.env.ENABLE_GLOBAL_CHAT ?? '1') !== '0';
const MAX_GROUP_MEMBERS = Math.max(2, Math.min(64, Number(process.env.MAX_GROUP_MEMBERS || 24)));
const MAX_UPLOAD_MB = Math.max(2, Math.min(20, Number(process.env.MAX_UPLOAD_MB || 6)));
const MAX_BODY_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const CORS_ORIGIN = (process.env.CORS_ORIGIN || '*').trim();
const PRESENCE_TIMEOUT_MS = 90_000;
const TYPING_TTL_MS = 5_000;
const MAX_MESSAGES_PER_CHANNEL = 200;

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ALLOWED_DIMS = [
  [64, 32],
  [128, 64],
  [256, 128],
  [512, 256],
  [1024, 512],
];

fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- Signed Player Session Tokens (HMAC-SHA256) ----------
function loadOrCreatePlayerSessionSecret() {
  const fromEnv = (process.env.EMBER_PLAYER_SESSION_SECRET || '').trim();
  if (fromEnv.length >= 16) return fromEnv;
  if (fs.existsSync(SESSION_SECRET_FILE)) {
    const existing = fs.readFileSync(SESSION_SECRET_FILE, 'utf-8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(SESSION_SECRET_FILE, generated, { encoding: 'utf-8', mode: 0o600 });
  } catch {
    fs.writeFileSync(SESSION_SECRET_FILE, generated, 'utf-8');
  }
  return generated;
}

const PLAYER_SESSION_SECRET = loadOrCreatePlayerSessionSecret();

function signPlayerSessionToken(uuid, username) {
  const now = Date.now();
  const exp = now + PLAYER_SESSION_TTL_MS;
  const payload = {
    v: 1,
    uuid: normalizeUuid(uuid),
    username: String(username || '').slice(0, 32),
    iat: now,
    exp,
    jti: crypto.randomBytes(10).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', PLAYER_SESSION_SECRET)
    .update(`ember.v1.${payloadB64}`)
    .digest('base64url');
  return {
    token: `ember.v1.${payloadB64}.${sig}`,
    expiresAt: new Date(exp).toISOString(),
    payload,
  };
}

function parseAndVerifyPlayerSessionToken(token) {
  if (!token || typeof token !== 'string') return { ok: false, reason: 'Missing session token.' };
  const parts = token.trim().split('.');
  if (parts.length !== 4 || parts[0] !== 'ember' || parts[1] !== 'v1') {
    return { ok: false, reason: 'Malformed player session token.' };
  }
  const payloadB64 = parts[2];
  const sigB64 = parts[3];
  const expectedSig = crypto
    .createHmac('sha256', PLAYER_SESSION_SECRET)
    .update(`ember.v1.${payloadB64}`)
    .digest('base64url');
  const a = Buffer.from(sigB64, 'utf-8');
  const b = Buffer.from(expectedSig, 'utf-8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'Invalid player session token signature.' };
  }
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
    if (!payload || typeof payload.uuid !== 'string' || typeof payload.exp !== 'number') {
      return { ok: false, reason: 'Invalid session token payload.' };
    }
    if (payload.exp <= Date.now()) {
      return { ok: false, reason: 'Player session token has expired. Relaunch or refresh session.' };
    }
    return { ok: true, payload };
  } catch {
    return { ok: false, reason: 'Corrupted session token payload.' };
  }
}

function verifyPlayerSessionAuth(req, expectedUuid, res) {
  const auth = String(req.headers['authorization'] || '').trim();
  const cleanExpected = normalizeUuid(expectedUuid);
  if (!auth) {
    if (REQUIRE_PLAYER_SESSION_TOKEN) {
      sendJson(res, 401, { error: 'Signed player session token required.' });
      return false;
    }
    return true;
  }
  if (!auth.toLowerCase().startsWith('bearer ')) {
    sendJson(res, 401, { error: 'Invalid Authorization header format.' });
    return false;
  }
  const token = auth.slice(7).trim();
  // Allow owner admin token to pass through if configured
  if (ADMIN_TOKEN && token === ADMIN_TOKEN) {
    return true;
  }
  const verified = parseAndVerifyPlayerSessionToken(token);
  if (!verified.ok) {
    sendJson(res, 401, { error: verified.reason });
    return false;
  }
  if (cleanExpected && verified.payload.uuid !== cleanExpected) {
    sendJson(res, 403, { error: 'Player session token does not match requested player UUID.' });
    return false;
  }
  return true;
}

function decodePngDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const idx = dataUrl.indexOf(',');
  if (idx < 0) return null;
  const header = dataUrl.slice(0, idx).toLowerCase();
  if (!header.includes('image/png') || !header.includes('base64')) return null;
  try {
    const buf = Buffer.from(dataUrl.slice(idx + 1).trim(), 'base64');
    if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;
    return buf;
  } catch {
    return null;
  }
}

function buildPlayerMultiplayerCosmeticsPayload(storeDb, capeDb, rawUuid, revision) {
  const clean = normalizeUuid(rawUuid);
  const inv = storeDb.inventories.find((i) => normalizeUuid(i.uuid) === clean) || null;
  const optedIn = inv ? Boolean(inv.optedIn) : true;
  const equippedList = [];

  if (inv && optedIn && inv.equipped && typeof inv.equipped === 'object') {
    const seen = new Set();
    for (const [slot, itemId] of Object.entries(inv.equipped)) {
      if (!itemId || seen.has(itemId)) continue;
      if (!Array.isArray(inv.ownedItemIds) || !inv.ownedItemIds.includes(itemId)) continue;
      const item = storeDb.items.find((it) => it.id === itemId);
      if (!item) continue;
      seen.add(itemId);
      const rawTextures =
        Array.isArray(item.modelTextures) && item.modelTextures.length > 0
          ? item.modelTextures
          : item.textureDataUrl
            ? [{ index: 0, name: 'texture.png', dataUrl: item.textureDataUrl }]
            : [];
      equippedList.push({
        id: item.id,
        slot,
        name: item.name,
        category: item.category,
        rarity: item.rarity,
        previewColor: item.previewColor || '#dc2626',
        hasTexture: Boolean(item.textureDataUrl || rawTextures.length > 0),
        textureUrl: item.textureDataUrl
          ? `/api/v1/cosmetics/texture/${encodeURIComponent(item.id)}`
          : rawTextures.length > 0
            ? `/api/v1/cosmetics/texture/${encodeURIComponent(item.id)}/0`
            : null,
        textures: rawTextures.map((t, idx) => ({
          index: typeof t.index === 'number' ? t.index : idx,
          name: t.name || `texture_${idx}.png`,
          url: `/api/v1/cosmetics/texture/${encodeURIComponent(item.id)}/${idx}`,
          width: t.width || null,
          height: t.height || null,
          uvWidth: t.uvWidth || null,
          uvHeight: t.uvHeight || null,
        })),
        animations: Array.isArray(item.modelAnimations) ? item.modelAnimations : [],
        modelTransform: item.modelTransform || null,
        javaModels: Array.isArray(item.javaModels)
          ? item.javaModels.map((jm) => ({
              fileName: jm.fileName,
              className: jm.className || null,
              textureWidth: jm.textureWidth || 64,
              textureHeight: jm.textureHeight || 64,
              content: jm.content || '',
            }))
          : [],
      });
    }
  }

  // Also report direct cape assignment URL if present and no store cape is equipped
  let directCapeUrl = null;
  if (optedIn && capeDb && Array.isArray(capeDb.assignments)) {
    const assign = capeDb.assignments.find((a) => normalizeUuid(a.uuid) === clean && a.optedIn && a.capeId);
    if (assign) {
      directCapeUrl = `/api/v1/cape-texture/${clean}`;
    }
  }

  return {
    uuid: clean,
    username: inv?.username || '',
    optedIn,
    revision,
    directCapeUrl,
    equipped: equippedList,
  };
}

// ---------- Real-time SSE clients & typing state ----------
const sseClients = new Set();
const typingByChannel = new Map(); // channelId -> Map<uuid, { uuid, username, expiresAt }>

function broadcastEvent(eventName, payload) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.res.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

setInterval(() => {
  for (const client of sseClients) {
    try {
      client.res.write(': keepalive\n\n');
    } catch {
      sseClients.delete(client);
    }
  }
}, 25_000).unref();

// ---------- Persistence Helpers ----------
function writeJsonAtomic(filePath, obj) {
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf-8');
  fs.renameSync(tmp, filePath);
}

function loadMeta() {
  if (!fs.existsSync(META_FILE)) {
    return { revision: 1, socialRevision: 1, updatedAt: new Date().toISOString() };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(META_FILE, 'utf-8'));
    return {
      revision: Number(parsed.revision) || 1,
      socialRevision: Number(parsed.socialRevision) || 1,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return { revision: 1, socialRevision: 1, updatedAt: new Date().toISOString() };
  }
}

function bumpRevision(kind = 'store') {
  const meta = loadMeta();
  const next = {
    revision: kind === 'social' ? meta.revision : meta.revision + 1,
    socialRevision: kind === 'social' ? meta.socialRevision + 1 : meta.socialRevision,
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(META_FILE, next);
  if (kind === 'store') {
    broadcastEvent('store:updated', { revision: next.revision });
  } else if (kind === 'capes') {
    broadcastEvent('capes:updated', { revision: next.revision });
    broadcastEvent('store:updated', { revision: next.revision });
  }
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
  writeJsonAtomic(DB_FILE, db);
  bumpRevision('capes');
}

function loadStoreDb() {
  if (!fs.existsSync(STORE_DB_FILE)) {
    return {
      items: [],
      inventories: [],
      auditLog: [],
      customCategories: [],
      customRarities: [],
      hiddenCategories: [],
      hiddenRarities: [],
    };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(STORE_DB_FILE, 'utf-8'));
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      inventories: Array.isArray(parsed.inventories) ? parsed.inventories : [],
      auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
      customCategories: Array.isArray(parsed.customCategories) ? parsed.customCategories : [],
      customRarities: Array.isArray(parsed.customRarities) ? parsed.customRarities : [],
      hiddenCategories: Array.isArray(parsed.hiddenCategories) ? parsed.hiddenCategories : [],
      hiddenRarities: Array.isArray(parsed.hiddenRarities) ? parsed.hiddenRarities : [],
    };
  } catch {
    return {
      items: [],
      inventories: [],
      auditLog: [],
      customCategories: [],
      customRarities: [],
      hiddenCategories: [],
      hiddenRarities: [],
    };
  }
}

function saveStoreDb(db) {
  writeJsonAtomic(STORE_DB_FILE, db);
  bumpRevision('store');
}

function createInitialSocialDb() {
  const now = new Date().toISOString();
  return {
    users: {},
    friendships: [],
    channels: [
      {
        id: 'ember-lounge',
        type: 'global',
        name: 'Ember Lounge',
        memberUuids: [],
        createdAt: now,
        updatedAt: now,
        pinnedMessageIds: [],
      },
    ],
    messages: {
      'ember-lounge': [
        {
          id: 'welcome-lounge',
          channelId: 'ember-lounge',
          authorUuid: '00000000000000000000000000000000',
          authorUsername: 'Ember System',
          content:
            'Welcome to Ember Social! Add friends, create group chats (up to 24 players), share screenshots/GIFs, and pin important coordinates or server IPs.',
          attachmentDataUrl: null,
          attachmentName: null,
          reactions: {},
          pinned: true,
          createdAt: now,
        },
      ],
    },
  };
}

function loadSocialDb() {
  if (!fs.existsSync(SOCIAL_DB_FILE)) {
    const initial = createInitialSocialDb();
    writeJsonAtomic(SOCIAL_DB_FILE, initial);
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(SOCIAL_DB_FILE, 'utf-8'));
    if (!parsed.users) parsed.users = {};
    if (!Array.isArray(parsed.friendships)) parsed.friendships = [];
    if (!Array.isArray(parsed.channels)) parsed.channels = [];
    if (!parsed.messages) parsed.messages = {};
    if (!parsed.channels.some((c) => c.id === 'ember-lounge')) {
      const now = new Date().toISOString();
      parsed.channels.unshift({
        id: 'ember-lounge',
        type: 'global',
        name: 'Ember Lounge',
        memberUuids: [],
        createdAt: now,
        updatedAt: now,
        pinnedMessageIds: [],
      });
    }
    return parsed;
  } catch {
    return createInitialSocialDb();
  }
}

function saveSocialDb(db, eventPayload = null) {
  writeJsonAtomic(SOCIAL_DB_FILE, db);
  const meta = bumpRevision('social');
  if (eventPayload) {
    broadcastEvent('social:updated', { ...eventPayload, socialRevision: meta.socialRevision });
  }
}

function normalizeUuid(raw) {
  return String(raw || '').replace(/-/g, '').toLowerCase().trim();
}

function isValidUuid(clean) {
  return /^[0-9a-f]{32}$/.test(clean) || /^local-[a-z0-9_-]{3,40}$/.test(clean);
}

function getEffectivePresence(user) {
  if (!user) return { status: 'offline', activity: '', online: false };
  const age = Date.now() - Date.parse(user.lastSeenAt || '0');
  if (age > PRESENCE_TIMEOUT_MS || user.status === 'offline') {
    return { status: 'offline', activity: '', online: false };
  }
  return {
    status: user.status || 'online',
    activity: user.activity || '',
    online: true,
  };
}

function getOnlineUserCount(socialDb) {
  let count = 0;
  for (const user of Object.values(socialDb.users || {})) {
    if (getEffectivePresence(user).online) count++;
  }
  return count;
}

function getActiveTypers(channelId) {
  const map = typingByChannel.get(channelId);
  if (!map) return [];
  const now = Date.now();
  const active = [];
  for (const [uuid, entry] of map.entries()) {
    if (entry.expiresAt <= now) {
      map.delete(uuid);
    } else {
      active.push({ uuid: entry.uuid, username: entry.username, expiresAt: entry.expiresAt });
    }
  }
  return active;
}

function getOrCreateInv(db, uuid, username) {
  const clean = normalizeUuid(uuid);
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

function baseHeaders(extra = {}) {
  const headers = { ...extra };
  if (CORS_ORIGIN) {
    headers['Access-Control-Allow-Origin'] = CORS_ORIGIN;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, Accept';
  }
  return headers;
}

function sendJson(res, status, body) {
  res.writeHead(
    status,
    baseHeaders({
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    })
  );
  res.end(JSON.stringify(body));
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) throw new Error(`Payload too large (max ${MAX_UPLOAD_MB} MB)`);
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf-8');
  return text ? JSON.parse(text) : {};
}

function isAdminRequest(req) {
  if (!ADMIN_TOKEN) return true;
  const auth = req.headers.authorization || '';
  return auth === `Bearer ${ADMIN_TOKEN}`;
}

function requireAdminIfConfigured(req, res) {
  if (isAdminRequest(req)) return true;
  sendJson(res, 401, { error: 'Owner Studio admin bearer token required.' });
  return false;
}

function canAccessChannel(channel, uuid) {
  if (!channel) return false;
  if (channel.type === 'global') return ENABLE_GLOBAL_CHAT;
  return Array.isArray(channel.memberUuids) && channel.memberUuids.includes(uuid);
}

async function resolvePlayerTarget(socialDb, rawQuery) {
  const query = String(rawQuery || '').trim();
  if (!query) throw new Error('Enter a Minecraft username or UUID.');

  const cleanUuid = normalizeUuid(query);
  if (/^[0-9a-f]{32}$/.test(cleanUuid)) {
    const known = socialDb.users[cleanUuid];
    if (known) return { uuid: known.uuid, username: known.username };
    const res = await fetch(`https://sessionserver.mojang.com/session/minecraft/profile/${cleanUuid}`, {
      headers: { 'User-Agent': 'EmberBackend/2.0' },
    });
    if (!res.ok) throw new Error(`No Minecraft player found for UUID ${query}.`);
    const data = await res.json();
    return { uuid: normalizeUuid(data.id), username: data.name };
  }

  // First check known Ember Social users (case-insensitive username match)
  const localMatch = Object.values(socialDb.users).find(
    (u) => u.username && u.username.toLowerCase() === query.toLowerCase()
  );
  if (localMatch) {
    return { uuid: localMatch.uuid, username: localMatch.username };
  }

  // Fallback: Mojang username lookup
  if (!/^[a-zA-Z0-9_]{3,16}$/.test(query)) {
    throw new Error('Enter a valid Minecraft username (3-16 chars) or 32-char UUID.');
  }
  const res = await fetch(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(query)}`, {
    headers: { 'User-Agent': 'EmberBackend/2.0' },
  });
  if (res.status === 204 || res.status === 404) {
    throw new Error(`Minecraft player "${query}" was not found.`);
  }
  if (!res.ok) {
    throw new Error(`Mojang lookup failed (HTTP ${res.status}).`);
  }
  const data = await res.json();
  return { uuid: normalizeUuid(data.id), username: data.name };
}

function ensureDmChannel(socialDb, uuidA, nameA, uuidB, nameB) {
  const pair = [uuidA, uuidB].sort();
  let ch = socialDb.channels.find(
    (c) =>
      c.type === 'dm' &&
      Array.isArray(c.memberUuids) &&
      c.memberUuids.length === 2 &&
      c.memberUuids[0] === pair[0] &&
      c.memberUuids[1] === pair[1]
  );
  if (!ch) {
    const now = new Date().toISOString();
    ch = {
      id: `dm-${pair[0].slice(0, 8)}-${pair[1].slice(0, 8)}`,
      type: 'dm',
      name: `${nameA} & ${nameB}`,
      memberUuids: pair,
      createdAt: now,
      updatedAt: now,
      pinnedMessageIds: [],
    };
    socialDb.channels.push(ch);
    if (!socialDb.messages[ch.id]) socialDb.messages[ch.id] = [];
  }
  return ch;
}

function buildSocialStateForUser(socialDb, uuid) {
  const clean = normalizeUuid(uuid);
  const friends = [];
  const incomingRequests = [];
  const outgoingRequests = [];

  for (const f of socialDb.friendships) {
    if (f.status === 'accepted') {
      if (f.fromUuid === clean || f.toUuid === clean) {
        const friendUuid = f.fromUuid === clean ? f.toUuid : f.fromUuid;
        const fallbackName = f.fromUuid === clean ? f.toUsername : f.fromUsername;
        const user = socialDb.users[friendUuid];
        const pres = getEffectivePresence(user);
        friends.push({
          uuid: friendUuid,
          username: user?.username || fallbackName || friendUuid,
          status: pres.status,
          activity: pres.activity,
          edition: user?.edition || null,
          mcVersion: user?.mcVersion || null,
          serverAddress: user?.serverAddress || null,
          lastSeenAt: user?.lastSeenAt || null,
          since: f.updatedAt || f.createdAt,
        });
      }
    } else if (f.status === 'pending') {
      if (f.toUuid === clean) {
        incomingRequests.push({
          id: f.id,
          fromUuid: f.fromUuid,
          fromUsername: socialDb.users[f.fromUuid]?.username || f.fromUsername,
          createdAt: f.createdAt,
        });
      } else if (f.fromUuid === clean) {
        outgoingRequests.push({
          id: f.id,
          toUuid: f.toUuid,
          toUsername: socialDb.users[f.toUuid]?.username || f.toUsername,
          createdAt: f.createdAt,
        });
      }
    }
  }

  friends.sort((a, b) => {
    const rank = (s) => (s === 'in-game' ? 0 : s === 'online' ? 1 : s === 'away' ? 2 : 3);
    const diff = rank(a.status) - rank(b.status);
    return diff !== 0 ? diff : a.username.localeCompare(b.username);
  });

  const visibleChannels = socialDb.channels
    .filter((c) => canAccessChannel(c, clean))
    .map((c) => {
      const msgs = socialDb.messages[c.id] || [];
      const last = msgs.length > 0 ? msgs[msgs.length - 1] : null;
      let displayName = c.name;
      let peerUuid = null;
      let peerStatus = null;
      if (c.type === 'dm') {
        peerUuid = c.memberUuids.find((u) => u !== clean) || clean;
        const peerUser = socialDb.users[peerUuid];
        const friendMatch = friends.find((f) => f.uuid === peerUuid);
        displayName = peerUser?.username || friendMatch?.username || c.name;
        peerStatus = getEffectivePresence(peerUser).status;
      }
      const members = (c.memberUuids || []).map((mu) => ({
        uuid: mu,
        username: socialDb.users[mu]?.username || mu.slice(0, 8),
        status: getEffectivePresence(socialDb.users[mu]).status,
      }));
      return {
        id: c.id,
        type: c.type,
        name: displayName,
        ownerUuid: c.ownerUuid || null,
        peerUuid,
        peerStatus,
        members,
        memberCount: c.type === 'global' ? getOnlineUserCount(socialDb) : c.memberUuids.length,
        pinnedCount: msgs.filter((m) => m.pinned).length,
        lastMessageAt: last?.createdAt || c.updatedAt,
        lastMessagePreview: last
          ? `${last.authorUsername}: ${last.content || (last.attachmentDataUrl ? '[Image]' : '')}`.slice(0, 80)
          : '',
        activeTypers: getActiveTypers(c.id).filter((t) => t.uuid !== clean),
      };
    })
    .sort((a, b) => {
      if (a.type === 'global' && b.type !== 'global') return -1;
      if (b.type === 'global' && a.type !== 'global') return 1;
      return Date.parse(b.lastMessageAt || '0') - Date.parse(a.lastMessageAt || '0');
    });

  const meUser = socialDb.users[clean] || null;
  const mePres = getEffectivePresence(meUser);

  return {
    enabled: ENABLE_SOCIAL,
    globalChatEnabled: ENABLE_GLOBAL_CHAT,
    maxGroupMembers: MAX_GROUP_MEMBERS,
    onlineCount: getOnlineUserCount(socialDb),
    me: meUser
      ? {
          uuid: meUser.uuid,
          username: meUser.username,
          status: mePres.status,
          activity: mePres.activity,
        }
      : null,
    friends,
    incomingRequests,
    outgoingRequests,
    channels: visibleChannels,
  };
}

// ---------- HTTP Server ----------
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);
    const pathname = url.pathname;
    const method = req.method || 'GET';

    if (method === 'OPTIONS') {
      res.writeHead(204, baseHeaders());
      res.end();
      return;
    }

    // ---------- Health, Version & Live SSE Events ----------
    if (method === 'GET' && pathname === '/health') {
      const meta = loadMeta();
      const socialDb = ENABLE_SOCIAL ? loadSocialDb() : { users: {} };
      return sendJson(res, 200, {
        ok: true,
        service: 'ember-all-in-one-backend',
        version: '2.0.0',
        features: {
          store: ENABLE_STORE,
          capes: ENABLE_CAPES,
          social: ENABLE_SOCIAL,
          globalChat: ENABLE_GLOBAL_CHAT,
        },
        onlineCount: ENABLE_SOCIAL ? getOnlineUserCount(socialDb) : 0,
        revision: meta.revision,
        socialRevision: meta.socialRevision,
      });
    }

    if (method === 'GET' && pathname === '/api/v1/version') {
      const meta = loadMeta();
      return sendJson(res, 200, {
        ...meta,
        features: {
          store: ENABLE_STORE,
          capes: ENABLE_CAPES,
          social: ENABLE_SOCIAL,
          globalChat: ENABLE_GLOBAL_CHAT,
        },
      });
    }

    if (method === 'GET' && pathname === '/api/v1/events') {
      res.writeHead(
        200,
        baseHeaders({
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        })
      );
      const client = {
        res,
        uuid: normalizeUuid(url.searchParams.get('uuid') || ''),
      };
      sseClients.add(client);
      const meta = loadMeta();
      res.write(`event: connected\ndata: ${JSON.stringify(meta)}\n\n`);
      req.on('close', () => {
        sseClients.delete(client);
      });
      return;
    }

    // ---------- Signed Player Session Auth & Multiplayer 3D Cosmetics Sync ----------
    if (method === 'POST' && pathname === '/api/v1/auth/session') {
      const body = await readJsonBody(req);
      const cleanUuid = normalizeUuid(body.uuid);
      if (!isValidUuid(cleanUuid)) {
        return sendJson(res, 400, { error: 'Valid Minecraft UUID is required to issue a player session token.' });
      }
      const username = String(body.username || cleanUuid).trim().slice(0, 32);
      const issued = signPlayerSessionToken(cleanUuid, username);
      return sendJson(res, 200, {
        token: issued.token,
        uuid: cleanUuid,
        username,
        expiresAt: issued.expiresAt,
      });
    }

    const mpPlayerMatch = pathname.match(/^\/api\/v1\/cosmetics\/player\/([0-9a-zA-Z_-]+)$/);
    if (method === 'GET' && mpPlayerMatch) {
      const cleanUuid = normalizeUuid(mpPlayerMatch[1]);
      if (!isValidUuid(cleanUuid)) {
        return sendJson(res, 400, { error: 'Invalid player UUID.' });
      }
      const storeDb = loadStoreDb();
      const capeDb = loadDb();
      const meta = loadMeta();
      return sendJson(
        res,
        200,
        buildPlayerMultiplayerCosmeticsPayload(storeDb, capeDb, cleanUuid, meta.revision)
      );
    }

    if (method === 'GET' && pathname === '/api/v1/cosmetics/players') {
      const rawList = String(url.searchParams.get('uuids') || '')
        .split(',')
        .map((s) => normalizeUuid(s))
        .filter((u) => isValidUuid(u))
        .slice(0, 32);
      const storeDb = loadStoreDb();
      const capeDb = loadDb();
      const meta = loadMeta();
      const players = {};
      for (const u of rawList) {
        players[u] = buildPlayerMultiplayerCosmeticsPayload(storeDb, capeDb, u, meta.revision);
      }
      return sendJson(res, 200, { revision: meta.revision, players });
    }

    const mpTexMatch = pathname.match(/^\/api\/v1\/cosmetics\/texture\/([0-9a-zA-Z_-]+)(?:\/(\d+))?$/);
    if (method === 'GET' && mpTexMatch) {
      const itemId = mpTexMatch[1];
      const texIndex = mpTexMatch[2] !== undefined ? parseInt(mpTexMatch[2], 10) : 0;
      const storeDb = loadStoreDb();
      const item = storeDb.items.find((i) => i.id === itemId);
      let rawDataUrl = null;
      if (item) {
        if (Array.isArray(item.modelTextures) && item.modelTextures[texIndex]?.dataUrl) {
          rawDataUrl = item.modelTextures[texIndex].dataUrl;
        } else if (texIndex === 0) {
          rawDataUrl = item.textureDataUrl;
        }
      }
      const pngBuf = decodePngDataUrl(rawDataUrl);
      if (!pngBuf) {
        return sendJson(res, 404, { error: 'Cosmetic PNG texture not found.' });
      }
      const etag = `"${crypto.createHash('sha256').update(pngBuf).digest('hex').slice(0, 16)}"`;
      res.writeHead(
        200,
        baseHeaders({
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=300',
          ETag: etag,
        })
      );
      res.end(pngBuf);
      return;
    }

    // ---------- Direct Capes API ----------
    if (pathname.startsWith('/api/v1/capes') || pathname.startsWith('/api/v1/assignments') || pathname === '/api/v1/state' || pathname.startsWith('/api/v1/cape-texture/')) {
      if (!ENABLE_CAPES) {
        return sendJson(res, 503, { error: 'Capes service is disabled on this server.' });
      }
    }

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
          res.writeHead(200, baseHeaders({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=120' }));
          fs.createReadStream(pngPath).pipe(res);
          return;
        }
      }
      // Fallback: check Store equipped cape
      if (ENABLE_STORE) {
        const storeDb = loadStoreDb();
        const inv = storeDb.inventories.find((i) => i.uuid === uuid && i.optedIn);
        if (inv?.equipped?.cape && inv.ownedItemIds.includes(inv.equipped.cape)) {
          const item = storeDb.items.find((x) => x.id === inv.equipped.cape && x.category === 'cape');
          if (item?.textureDataUrl) {
            const buf = Buffer.from(item.textureDataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
            res.writeHead(200, baseHeaders({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=120' }));
            res.end(buf);
            return;
          }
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
      const body = await readJsonBody(req).catch(() => ({}));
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
    if (pathname.startsWith('/api/v1/store/')) {
      if (!ENABLE_STORE) {
        return sendJson(res, 503, { error: 'Cosmetics Store service is disabled on this server.' });
      }
    }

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
      db.auditLog.unshift({
        id: crypto.randomUUID(),
        action: 'update_item',
        itemId: db.items[idx].id,
        itemName: db.items[idx].name,
        actor: String(body.actor || 'Owner'),
        mode: 'remote',
        details: `Updated store item "${db.items[idx].name}"`,
        timestamp: db.items[idx].updatedAt,
      });
      saveStoreDb(db);
      return sendJson(res, 200, db.items[idx]);
    }

    if (method === 'DELETE' && storeItemMatch) {
      if (!requireAdminIfConfigured(req, res)) return;
      const itemId = storeItemMatch[1];
      const body = await readJsonBody(req).catch(() => ({}));
      const db = loadStoreDb();
      const target = db.items.find((i) => i.id === itemId);
      db.items = db.items.filter((i) => i.id !== itemId);
      for (const inv of db.inventories) {
        inv.ownedItemIds = inv.ownedItemIds.filter((id) => id !== itemId);
        for (const k of Object.keys(inv.equipped || {})) {
          if (inv.equipped[k] === itemId) inv.equipped[k] = null;
        }
      }
      db.auditLog.unshift({
        id: crypto.randomUUID(),
        action: 'delete_item',
        itemId,
        itemName: target?.name,
        actor: String(body.actor || 'Owner'),
        mode: 'remote',
        details: `Deleted store item "${target?.name || itemId}"`,
        timestamp: new Date().toISOString(),
      });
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
      if (!verifyPlayerSessionAuth(req, body.uuid, res)) return;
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
      if (!verifyPlayerSessionAuth(req, body.uuid, res)) return;
      const db = loadStoreDb();
      const inv = getOrCreateInv(db, body.uuid, body.username);
      inv.optedIn = Boolean(body.optedIn);
      if (!inv.optedIn) inv.equipped = {};
      inv.updatedAt = new Date().toISOString();
      saveStoreDb(db);
      return sendJson(res, 200, inv);
    }

    if (method === 'POST' && pathname === '/api/v1/store/categories') {
      if (!requireAdminIfConfigured(req, res)) return;
      const body = await readJsonBody(req);
      const label = String(body.label || '').trim().slice(0, 32);
      const rawId = String(body.id || label)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32);
      if (!label || !rawId) return sendJson(res, 400, { error: 'Category name is required.' });
      const db = loadStoreDb();
      db.hiddenCategories = db.hiddenCategories.filter((id) => id !== rawId);
      const idx = db.customCategories.findIndex((c) => c.id === rawId);
      const def = { id: rawId, label, builtIn: false };
      if (idx >= 0) db.customCategories[idx] = def;
      else db.customCategories.push(def);
      saveStoreDb(db);
      return sendJson(res, 201, def);
    }

    const storeCatDelMatch = pathname.match(/^\/api\/v1\/store\/categories\/([0-9a-zA-Z_-]+)$/);
    if (method === 'DELETE' && storeCatDelMatch) {
      if (!requireAdminIfConfigured(req, res)) return;
      const catId = storeCatDelMatch[1].toLowerCase();
      const db = loadStoreDb();
      db.customCategories = db.customCategories.filter((c) => c.id !== catId);
      if (!db.hiddenCategories.includes(catId)) db.hiddenCategories.push(catId);
      saveStoreDb(db);
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST' && pathname === '/api/v1/store/rarities') {
      if (!requireAdminIfConfigured(req, res)) return;
      const body = await readJsonBody(req);
      const label = String(body.label || '').trim().slice(0, 32);
      const rawId = String(body.id || label)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32);
      const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : '#ef4444';
      if (!label || !rawId) return sendJson(res, 400, { error: 'Rarity name is required.' });
      const db = loadStoreDb();
      db.hiddenRarities = db.hiddenRarities.filter((id) => id !== rawId);
      const idx = db.customRarities.findIndex((r) => r.id === rawId);
      const def = { id: rawId, label, color, builtIn: false };
      if (idx >= 0) db.customRarities[idx] = def;
      else db.customRarities.push(def);
      saveStoreDb(db);
      return sendJson(res, 201, def);
    }

    const storeRarityDelMatch = pathname.match(/^\/api\/v1\/store\/rarities\/([0-9a-zA-Z_-]+)$/);
    if (method === 'DELETE' && storeRarityDelMatch) {
      if (!requireAdminIfConfigured(req, res)) return;
      const rarityId = storeRarityDelMatch[1].toLowerCase();
      const db = loadStoreDb();
      db.customRarities = db.customRarities.filter((r) => r.id !== rarityId);
      if (!db.hiddenRarities.includes(rarityId)) db.hiddenRarities.push(rarityId);
      saveStoreDb(db);
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST' && pathname === '/api/v1/store/reset-defaults') {
      if (!requireAdminIfConfigured(req, res)) return;
      const db = loadStoreDb();
      db.hiddenCategories = [];
      db.hiddenRarities = [];
      saveStoreDb(db);
      return sendJson(res, 200, { ok: true });
    }

    // ---------- Ember Social / Satellite-Style Hub API ----------
    if (pathname.startsWith('/api/v1/social/')) {
      if (!ENABLE_SOCIAL) {
        return sendJson(res, 503, { error: 'Social hub is disabled on this server.' });
      }
    }

    if (method === 'POST' && pathname === '/api/v1/social/heartbeat') {
      const body = await readJsonBody(req);
      const uuid = normalizeUuid(body.uuid);
      if (!isValidUuid(uuid)) return sendJson(res, 400, { error: 'Valid player UUID required.' });
      const db = loadSocialDb();
      const prev = db.users[uuid];
      const nextStatus = ['online', 'in-game', 'away', 'offline'].includes(body.status)
        ? body.status
        : 'online';
      const nextActivity = String(body.activity || '').slice(0, 100);
      const changed =
        !prev ||
        prev.status !== nextStatus ||
        prev.activity !== nextActivity ||
        Date.now() - Date.parse(prev.lastSeenAt || '0') > PRESENCE_TIMEOUT_MS;

      db.users[uuid] = {
        uuid,
        username: String(body.username || prev?.username || uuid).slice(0, 32),
        status: nextStatus,
        activity: nextActivity,
        edition: body.edition || prev?.edition || null,
        mcVersion: body.mcVersion ? String(body.mcVersion).slice(0, 32) : null,
        serverAddress: body.serverAddress ? String(body.serverAddress).slice(0, 120) : null,
        lastSeenAt: new Date().toISOString(),
      };
      saveSocialDb(
        db,
        changed
          ? { type: 'presence', uuid, status: nextStatus, activity: nextActivity }
          : null
      );
      if (changed) {
        broadcastEvent('social:presence', {
          uuid,
          username: db.users[uuid].username,
          status: nextStatus,
          activity: nextActivity,
        });
      }
      return sendJson(res, 200, { ok: true, onlineCount: getOnlineUserCount(db) });
    }

    if (method === 'GET' && pathname === '/api/v1/social/state') {
      const uuid = normalizeUuid(url.searchParams.get('uuid') || '');
      const db = loadSocialDb();
      return sendJson(res, 200, buildSocialStateForUser(db, uuid));
    }

    if (method === 'POST' && pathname === '/api/v1/social/friends/request') {
      const body = await readJsonBody(req);
      const fromUuid = normalizeUuid(body.fromUuid);
      const fromUsername = String(body.fromUsername || fromUuid).slice(0, 32);
      if (!isValidUuid(fromUuid)) return sendJson(res, 400, { error: 'Sign in with Microsoft first.' });

      const db = loadSocialDb();
      const target = await resolvePlayerTarget(db, body.targetQuery);
      if (target.uuid === fromUuid) {
        return sendJson(res, 400, { error: 'You cannot add yourself as a friend.' });
      }

      const existing = db.friendships.find(
        (f) =>
          (f.fromUuid === fromUuid && f.toUuid === target.uuid) ||
          (f.fromUuid === target.uuid && f.toUuid === fromUuid)
      );
      if (existing) {
        if (existing.status === 'accepted') {
          return sendJson(res, 409, { error: `You are already friends with ${target.username}.` });
        }
        // If they already sent us a request, accept it automatically!
        if (existing.fromUuid === target.uuid && existing.toUuid === fromUuid) {
          existing.status = 'accepted';
          existing.updatedAt = new Date().toISOString();
          ensureDmChannel(db, fromUuid, fromUsername, target.uuid, target.username);
          saveSocialDb(db, { type: 'friend_accepted', uuids: [fromUuid, target.uuid] });
          return sendJson(res, 200, { status: 'accepted', target, message: `You are now friends with ${target.username}!` });
        }
        return sendJson(res, 409, { error: `Friend request already sent to ${target.username}.` });
      }

      const now = new Date().toISOString();
      const reqEntry = {
        id: crypto.randomUUID(),
        fromUuid,
        fromUsername,
        toUuid: target.uuid,
        toUsername: target.username,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      };
      db.friendships.unshift(reqEntry);
      saveSocialDb(db, { type: 'friend_request', uuids: [fromUuid, target.uuid] });
      return sendJson(res, 201, {
        status: 'pending',
        request: reqEntry,
        target,
        message: `Friend request sent to ${target.username}.`,
      });
    }

    if (method === 'POST' && pathname === '/api/v1/social/friends/respond') {
      const body = await readJsonBody(req);
      const uuid = normalizeUuid(body.uuid);
      const username = String(body.username || uuid).slice(0, 32);
      const db = loadSocialDb();
      const idx = db.friendships.findIndex((f) => f.id === body.requestId && f.toUuid === uuid && f.status === 'pending');
      if (idx < 0) return sendJson(res, 404, { error: 'Friend request not found.' });

      const reqEntry = db.friendships[idx];
      if (body.accept) {
        reqEntry.status = 'accepted';
        reqEntry.toUsername = username;
        reqEntry.updatedAt = new Date().toISOString();
        ensureDmChannel(db, reqEntry.fromUuid, reqEntry.fromUsername, uuid, username);
        saveSocialDb(db, { type: 'friend_accepted', uuids: [reqEntry.fromUuid, uuid] });
        return sendJson(res, 200, { status: 'accepted', message: `Accepted friend request from ${reqEntry.fromUsername}.` });
      }

      db.friendships.splice(idx, 1);
      saveSocialDb(db, { type: 'friend_declined', uuids: [reqEntry.fromUuid, uuid] });
      return sendJson(res, 200, { status: 'declined', message: 'Friend request declined.' });
    }

    const delFriendMatch = pathname.match(/^\/api\/v1\/social\/friends\/([0-9a-zA-Z_-]+)$/);
    if (method === 'DELETE' && delFriendMatch) {
      const friendUuid = normalizeUuid(delFriendMatch[1]);
      const myUuid = normalizeUuid(url.searchParams.get('uuid') || '');
      if (!isValidUuid(myUuid)) return sendJson(res, 400, { error: 'Valid player UUID required.' });
      const db = loadSocialDb();
      db.friendships = db.friendships.filter(
        (f) =>
          !(
            (f.fromUuid === myUuid && f.toUuid === friendUuid) ||
            (f.fromUuid === friendUuid && f.toUuid === myUuid)
          )
      );
      saveSocialDb(db, { type: 'friend_removed', uuids: [myUuid, friendUuid] });
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST' && pathname === '/api/v1/social/channels/dm') {
      const body = await readJsonBody(req);
      const uuid = normalizeUuid(body.uuid);
      const targetUuid = normalizeUuid(body.targetUuid);
      if (!isValidUuid(uuid) || !isValidUuid(targetUuid)) {
        return sendJson(res, 400, { error: 'Valid player UUIDs required.' });
      }
      const db = loadSocialDb();
      const ch = ensureDmChannel(
        db,
        uuid,
        String(body.username || uuid),
        targetUuid,
        String(body.targetUsername || db.users[targetUuid]?.username || targetUuid)
      );
      saveSocialDb(db, { type: 'channel_created', channelId: ch.id });
      return sendJson(res, 200, ch);
    }

    if (method === 'POST' && pathname === '/api/v1/social/channels/group') {
      const body = await readJsonBody(req);
      const ownerUuid = normalizeUuid(body.uuid);
      if (!isValidUuid(ownerUuid)) return sendJson(res, 400, { error: 'Valid player UUID required.' });
      const name = String(body.name || '').trim().slice(0, 48);
      if (!name) return sendJson(res, 400, { error: 'Group chat name is required.' });

      const rawMembers = Array.isArray(body.memberUuids) ? body.memberUuids : [];
      const uniqueMembers = Array.from(
        new Set([ownerUuid, ...rawMembers.map((u) => normalizeUuid(u)).filter((u) => isValidUuid(u))])
      );
      if (uniqueMembers.length > MAX_GROUP_MEMBERS) {
        return sendJson(res, 400, { error: `Group chats support up to ${MAX_GROUP_MEMBERS} members.` });
      }

      const db = loadSocialDb();
      const now = new Date().toISOString();
      const ch = {
        id: `grp-${crypto.randomUUID().slice(0, 12)}`,
        type: 'group',
        name,
        ownerUuid,
        memberUuids: uniqueMembers,
        createdAt: now,
        updatedAt: now,
        pinnedMessageIds: [],
      };
      db.channels.unshift(ch);
      db.messages[ch.id] = [
        {
          id: crypto.randomUUID(),
          channelId: ch.id,
          authorUuid: '00000000000000000000000000000000',
          authorUsername: 'Ember System',
          content: `${String(body.username || 'Player')} created group "${name}" (${uniqueMembers.length} members).`,
          attachmentDataUrl: null,
          attachmentName: null,
          reactions: {},
          pinned: false,
          createdAt: now,
        },
      ];
      saveSocialDb(db, { type: 'channel_created', channelId: ch.id });
      return sendJson(res, 201, ch);
    }

    const groupMembersMatch = pathname.match(/^\/api\/v1\/social\/channels\/([0-9a-zA-Z_-]+)\/members$/);
    if (method === 'POST' && groupMembersMatch) {
      const channelId = groupMembersMatch[1];
      const body = await readJsonBody(req);
      const actorUuid = normalizeUuid(body.uuid);
      const targetUuid = normalizeUuid(body.targetUuid || body.uuid);
      const db = loadSocialDb();
      const ch = db.channels.find((c) => c.id === channelId && c.type === 'group');
      if (!ch) return sendJson(res, 404, { error: 'Group chat not found.' });
      if (!ch.memberUuids.includes(actorUuid) && !isAdminRequest(req)) {
        return sendJson(res, 403, { error: 'You are not a member of this group.' });
      }

      if (body.action === 'add') {
        if (!isValidUuid(targetUuid)) return sendJson(res, 400, { error: 'Invalid player UUID.' });
        if (!ch.memberUuids.includes(targetUuid)) {
          if (ch.memberUuids.length >= MAX_GROUP_MEMBERS) {
            return sendJson(res, 400, { error: `Group is full (max ${MAX_GROUP_MEMBERS} members).` });
          }
          ch.memberUuids.push(targetUuid);
          ch.updatedAt = new Date().toISOString();
          saveSocialDb(db, { type: 'channel_updated', channelId });
        }
        return sendJson(res, 200, ch);
      }

      if (body.action === 'leave' || body.action === 'remove') {
        const removeUuid = body.action === 'leave' ? actorUuid : targetUuid;
        if (removeUuid !== actorUuid && ch.ownerUuid !== actorUuid && !isAdminRequest(req)) {
          return sendJson(res, 403, { error: 'Only the group owner can remove other members.' });
        }
        ch.memberUuids = ch.memberUuids.filter((u) => u !== removeUuid);
        ch.updatedAt = new Date().toISOString();
        if (ch.memberUuids.length === 0) {
          db.channels = db.channels.filter((c) => c.id !== channelId);
          delete db.messages[channelId];
        }
        saveSocialDb(db, { type: 'channel_updated', channelId });
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 400, { error: 'Invalid member action.' });
    }

    const chMsgMatch = pathname.match(/^\/api\/v1\/social\/channels\/([0-9a-zA-Z_-]+)\/messages$/);
    if (method === 'GET' && chMsgMatch) {
      const channelId = chMsgMatch[1];
      const uuid = normalizeUuid(url.searchParams.get('uuid') || '');
      const db = loadSocialDb();
      const ch = db.channels.find((c) => c.id === channelId);
      if (!canAccessChannel(ch, uuid)) {
        return sendJson(res, 403, { error: 'Channel not found or access denied.' });
      }
      const messages = db.messages[channelId] || [];
      return sendJson(res, 200, {
        channelId,
        messages,
        pinnedMessages: messages.filter((m) => m.pinned),
        activeTypers: getActiveTypers(channelId).filter((t) => t.uuid !== uuid),
      });
    }

    if (method === 'POST' && chMsgMatch) {
      const channelId = chMsgMatch[1];
      const body = await readJsonBody(req);
      const uuid = normalizeUuid(body.uuid);
      const username = String(body.username || uuid).slice(0, 32);
      if (!isValidUuid(uuid)) return sendJson(res, 400, { error: 'Sign in with Microsoft first.' });

      const db = loadSocialDb();
      const ch = db.channels.find((c) => c.id === channelId);
      if (!canAccessChannel(ch, uuid)) {
        return sendJson(res, 403, { error: 'Channel not found or access denied.' });
      }

      const content = String(body.content || '').trim().slice(0, 2000);
      let attachmentDataUrl = null;
      let attachmentName = null;
      if (body.attachmentDataUrl) {
        const raw = String(body.attachmentDataUrl);
        if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(raw)) {
          return sendJson(res, 400, { error: 'Attachments must be PNG, JPG, WebP, or GIF images.' });
        }
        if (raw.length > 3 * 1024 * 1024) {
          return sendJson(res, 400, { error: 'Image attachment exceeds 2 MB limit.' });
        }
        attachmentDataUrl = raw;
        attachmentName = body.attachmentName ? String(body.attachmentName).slice(0, 80) : 'image';
      }

      if (!content && !attachmentDataUrl) {
        return sendJson(res, 400, { error: 'Message cannot be empty.' });
      }

      const msg = {
        id: crypto.randomUUID(),
        channelId,
        authorUuid: uuid,
        authorUsername: username,
        content,
        attachmentDataUrl,
        attachmentName,
        reactions: {},
        pinned: false,
        createdAt: new Date().toISOString(),
      };
      if (!Array.isArray(db.messages[channelId])) db.messages[channelId] = [];
      db.messages[channelId].push(msg);
      if (db.messages[channelId].length > MAX_MESSAGES_PER_CHANNEL) {
        // Keep pinned messages + newest messages
        const pinned = db.messages[channelId].filter((m) => m.pinned);
        const recent = db.messages[channelId].slice(-MAX_MESSAGES_PER_CHANNEL);
        const seen = new Set(recent.map((m) => m.id));
        db.messages[channelId] = [...pinned.filter((m) => !seen.has(m.id)), ...recent];
      }
      ch.updatedAt = msg.createdAt;

      // Clear typing indicator for sender
      typingByChannel.get(channelId)?.delete(uuid);

      saveSocialDb(db, { type: 'message', channelId, messageId: msg.id });
      return sendJson(res, 201, msg);
    }

    const typingMatch = pathname.match(/^\/api\/v1\/social\/channels\/([0-9a-zA-Z_-]+)\/typing$/);
    if (method === 'POST' && typingMatch) {
      const channelId = typingMatch[1];
      const body = await readJsonBody(req);
      const uuid = normalizeUuid(body.uuid);
      const username = String(body.username || uuid).slice(0, 32);
      if (!isValidUuid(uuid)) return sendJson(res, 400, { error: 'Valid UUID required.' });

      let chMap = typingByChannel.get(channelId);
      if (!chMap) {
        chMap = new Map();
        typingByChannel.set(channelId, chMap);
      }
      const entry = { uuid, username, expiresAt: Date.now() + TYPING_TTL_MS };
      chMap.set(uuid, entry);
      broadcastEvent('social:typing', { channelId, ...entry });
      return sendJson(res, 200, { ok: true });
    }

    const pinMatch = pathname.match(/^\/api\/v1\/social\/channels\/([0-9a-zA-Z_-]+)\/messages\/([0-9a-zA-Z_-]+)\/pin$/);
    if (method === 'PUT' && pinMatch) {
      const [, channelId, messageId] = pinMatch;
      const body = await readJsonBody(req);
      const uuid = normalizeUuid(body.uuid);
      const db = loadSocialDb();
      const ch = db.channels.find((c) => c.id === channelId);
      if (!canAccessChannel(ch, uuid) && !isAdminRequest(req)) {
        return sendJson(res, 403, { error: 'Access denied.' });
      }
      const msg = (db.messages[channelId] || []).find((m) => m.id === messageId);
      if (!msg) return sendJson(res, 404, { error: 'Message not found.' });
      msg.pinned = Boolean(body.pinned);
      saveSocialDb(db, { type: 'message_pinned', channelId, messageId });
      return sendJson(res, 200, msg);
    }

    const reactMatch = pathname.match(/^\/api\/v1\/social\/channels\/([0-9a-zA-Z_-]+)\/messages\/([0-9a-zA-Z_-]+)\/react$/);
    if (method === 'POST' && reactMatch) {
      const [, channelId, messageId] = reactMatch;
      const body = await readJsonBody(req);
      const uuid = normalizeUuid(body.uuid);
      const emoji = String(body.emoji || '').trim().slice(0, 8);
      if (!isValidUuid(uuid) || !emoji) return sendJson(res, 400, { error: 'Valid UUID and emoji required.' });

      const db = loadSocialDb();
      const ch = db.channels.find((c) => c.id === channelId);
      if (!canAccessChannel(ch, uuid)) return sendJson(res, 403, { error: 'Access denied.' });
      const msg = (db.messages[channelId] || []).find((m) => m.id === messageId);
      if (!msg) return sendJson(res, 404, { error: 'Message not found.' });
      if (!msg.reactions) msg.reactions = {};
      const list = Array.isArray(msg.reactions[emoji]) ? msg.reactions[emoji] : [];
      if (list.includes(uuid)) {
        msg.reactions[emoji] = list.filter((u) => u !== uuid);
        if (msg.reactions[emoji].length === 0) delete msg.reactions[emoji];
      } else {
        msg.reactions[emoji] = [...list, uuid];
      }
      saveSocialDb(db, { type: 'message_reacted', channelId, messageId });
      return sendJson(res, 200, msg);
    }

    const delMsgMatch = pathname.match(/^\/api\/v1\/social\/channels\/([0-9a-zA-Z_-]+)\/messages\/([0-9a-zA-Z_-]+)$/);
    if (method === 'DELETE' && delMsgMatch) {
      const [, channelId, messageId] = delMsgMatch;
      const body = await readJsonBody(req).catch(() => ({}));
      const uuid = normalizeUuid(body.uuid || url.searchParams.get('uuid') || '');
      const db = loadSocialDb();
      const msgs = db.messages[channelId] || [];
      const target = msgs.find((m) => m.id === messageId);
      if (!target) return sendJson(res, 404, { error: 'Message not found.' });
      if (target.authorUuid !== uuid && !isAdminRequest(req)) {
        return sendJson(res, 403, { error: 'You can only delete your own messages.' });
      }
      db.messages[channelId] = msgs.filter((m) => m.id !== messageId);
      saveSocialDb(db, { type: 'message_deleted', channelId, messageId });
      return sendJson(res, 200, { ok: true });
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Ember Store & Cape Service listening on http://${HOST}:${PORT}`);
  console.log(
    `Active modules: Store=${ENABLE_STORE ? 'ON' : 'OFF'} | Capes=${ENABLE_CAPES ? 'ON' : 'OFF'} | Social/Satellite=${ENABLE_SOCIAL ? 'ON' : 'OFF'} (GlobalChat=${ENABLE_GLOBAL_CHAT ? 'ON' : 'OFF'}, MaxGroup=${MAX_GROUP_MEMBERS})`
  );
  console.log(`Data directory: ${DATA_DIR}`);
  if (!ADMIN_TOKEN) {
    console.log('Notice: EMBER_CAPE_ADMIN_TOKEN is not set (open mode). Set it for production write protection.');
  } else {
    console.log('Owner Studio admin token protection is ENABLED.');
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`Received ${signal}, shutting down Ember All-in-One Service...`);
    for (const client of sseClients) {
      try {
        client.res.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
