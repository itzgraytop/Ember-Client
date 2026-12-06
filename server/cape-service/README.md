# Ember Client — All-in-One Backend (Store, Capes & Social)

Standalone zero-dependency Node.js backend that powers every online feature of Ember Client from a single Calagopus (or Pterodactyl) container:

- **Cosmetics Store & Owner Studio Live Sync** — Add, edit, hide, feature, remove, and grant cosmetics; pushes instantly to all connected clients via SSE (with 15s polling fallback).
- **Custom Capes & In-Game Cape Sync** — Direct cape uploads, Mojang UUID assignments, opt-in/opt-out consent, and `/api/v1/cape-texture/:uuid` mirrored into launched profiles.
- **Ember Social Hub (Satellite-Style)** — Friends list & requests, live game presence (Online / Playing version & profile), Direct Messages, Group Chats (up to 24 members), `#Ember-Lounge` global channel, image/GIF attachments, pinned messages, emoji reactions, and live typing indicators.

## Hosting on Calagopus (or Pterodactyl)

Use the included `PTDL_v2` egg file: **`server/cape-service/egg-ember-store-service.json`**.

1. In your **Calagopus Admin Portal**, go to **Nests → [Your Nest] → Eggs → Import** and upload `egg-ember-store-service.json`.
2. Create a new server with **Ember Client All-in-One Backend (Store, Capes & Social)** (256 MB RAM is plenty).
3. Under **Startup / Variables**, set **`EMBER_CAPE_ADMIN_TOKEN`** to a strong random secret (and toggle `ENABLE_STORE`, `ENABLE_CAPES`, `ENABLE_SOCIAL`, `ENABLE_GLOBAL_CHAT`, `MAX_GROUP_MEMBERS` as desired).
4. Start the server and confirm `/health` returns `{"ok":true,"service":"ember-all-in-one-backend",...}`.
5. *(Recommended)* Put an HTTPS domain / reverse proxy (Cloudflare, Nginx Proxy Manager, or Caddy) in front of the container port so your Owner Studio Admin Token and chat traffic are encrypted in transit.
6. **Connect your Owner PC:**
   - Open Ember Client → unlock **Owner Studio** → go to **Settings**.
   - Paste your server URL into **Remote Ember Store & Cape Auto-Sync Backend URL** → **Save Settings**.
   - Paste the same secret into **Owner Studio Admin Token** → **Save Token**.
7. **Auto-connect everyone who downloads from GitHub Releases:**
   - On GitHub (`itzgraytop/Ember-Client`), go to **Settings → Secrets and variables → Actions → Variables** and add **`EMBER_BACKEND_URL`** with your public server URL.
   - Publish a new GitHub Release (`v*` tag or workflow dispatch). Every player who downloads or auto-updates automatically connects to your Store, Capes, and Social Hub with zero setup.

## Persistent Storage
All server data lives in `/home/container/data`:
- `store-db.json` — Cosmetic shop items, player inventories, audit log
- `capes-db.json` + `<id>.png` — Direct capes and assignments
- `social-db.json` — Users/presence, friendships, channels, messages, pins
- `sync-meta.json` — Live revision counters

`AUTO_UPDATE=1` only updates `index.mjs` and `package.json`; it never touches `/home/container/data`.
