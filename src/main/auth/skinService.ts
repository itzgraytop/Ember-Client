import { assertTrustedHttpsUrl } from '../launch/downloader';

export interface PlayerSkinResult {
  uuid: string;
  username?: string;
  dataUrl: string;
  slim: boolean;
}

const skinCache = new Map<string, { fetchedAt: number; result: PlayerSkinResult }>();
const CACHE_TTL_MS = 15 * 60 * 1000;

async function resolveUuid(uuidOrUsername: string): Promise<{ uuid: string; username?: string }> {
  const cleaned = uuidOrUsername.trim();
  const noDash = cleaned.replace(/-/g, '').toLowerCase();
  if (/^[0-9a-f]{32}$/.test(noDash)) {
    return { uuid: noDash };
  }

  const res = await fetch(
    `https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(cleaned)}`,
    { headers: { 'User-Agent': 'EmberClient/0.1.0' } }
  );
  if (!res.ok) {
    throw new Error(`Could not resolve Minecraft player "${cleaned}" (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { id: string; name: string };
  return { uuid: data.id.toLowerCase(), username: data.name };
}

/**
 * Fetches a player's official Minecraft skin PNG directly from Mojang Session Server
 * in the main process (avoiding browser CORS issues) and returns a PNG data URL + slim model flag.
 */
export async function fetchPlayerSkinDataUrl(
  uuidOrUsername: string,
  knownSkinUrl?: string
): Promise<PlayerSkinResult | null> {
  const key = uuidOrUsername.replace(/-/g, '').trim().toLowerCase();
  if (!key || key === 'local-preview-player') return null;

  const cached = skinCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.result;
  }

  try {
    let uuid = key;
    let username: string | undefined;
    let skinUrl = knownSkinUrl;
    let slim = false;

    if (!/^[0-9a-f]{32}$/.test(uuid)) {
      const resolved = await resolveUuid(uuidOrUsername);
      uuid = resolved.uuid;
      username = resolved.username;
    }

    // Fetch official Mojang session profile to get both skin URL and classic/slim arm metadata
    const profRes = await fetch(
      `https://sessionserver.mojang.com/session/minecraft/profile/${uuid}`,
      { headers: { 'User-Agent': 'EmberClient/0.1.0' } }
    );
    if (profRes.ok) {
      const prof = (await profRes.json()) as {
        id: string;
        name: string;
        properties?: Array<{ name: string; value: string }>;
      };
      username = prof.name;
      const texProp = prof.properties?.find((p) => p.name === 'textures');
      if (texProp?.value) {
        const decoded = JSON.parse(Buffer.from(texProp.value, 'base64').toString('utf-8')) as {
          textures?: {
            SKIN?: {
              url?: string;
              metadata?: { model?: string };
            };
          };
        };
        if (decoded.textures?.SKIN?.url) {
          skinUrl = decoded.textures.SKIN.url;
        }
        slim = decoded.textures?.SKIN?.metadata?.model === 'slim';
      }
    }

    if (!skinUrl) return null;

    // Upgrade Mojang's legacy http://textures.minecraft.net URLs to HTTPS
    const httpsSkinUrl = skinUrl.replace(/^http:\/\/textures\.minecraft\.net/i, 'https://textures.minecraft.net');
    assertTrustedHttpsUrl(httpsSkinUrl);

    const imgRes = await fetch(httpsSkinUrl, {
      headers: { 'User-Agent': 'EmberClient/0.1.0' },
    });
    if (!imgRes.ok) return null;

    const arrayBuf = await imgRes.arrayBuffer();
    const b64 = Buffer.from(arrayBuf).toString('base64');
    const result: PlayerSkinResult = {
      uuid,
      username,
      dataUrl: `data:image/png;base64,${b64}`,
      slim,
    };

    skinCache.set(key, { fetchedAt: Date.now(), result });
    skinCache.set(uuid, { fetchedAt: Date.now(), result });
    return result;
  } catch {
    return null;
  }
}
