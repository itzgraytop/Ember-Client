# Ember Client — Reference Cape Sync Service

Optional standalone Node.js REST service for syncing custom Ember Client capes across opted-in Ember Client players.

## Running Locally (Development)
```bash
node server/cape-service/index.mjs
```
Then set **Settings → Remote Ember Cape Backend URL** in Ember Client to `http://127.0.0.1:8787`.

## Production Deployment Notes
1. Deploy behind an HTTPS reverse proxy (Caddy, Nginx, Cloudflare Tunnel, etc.) — Ember Client enforces `https://` for non-localhost endpoints.
2. Set `EMBER_CAPE_ADMIN_TOKEN=<strong-random-secret>` on the server for write protection; do **not** embed admin secrets in the distributed desktop launcher binary.
3. For public multi-user production deployments, pair write endpoints with Microsoft/Minecraft session verification (e.g., Mojang `hasJoined` proof) so users can manage their own opt-in/opt-out without sharing admin keys.

## REST Endpoints
- `GET /api/v1/state` — Returns cape library, assignments, and audit log.
- `GET /api/v1/cape-texture/:uuid` — Returns raw PNG cape bytes for opted-in players (used by in-game Ember Client mod).
- `POST /api/v1/capes` — Uploads and validates a 2:1 PNG cape.
- `DELETE /api/v1/capes/:id` — Deletes a cape and unassigns affected users.
- `PUT /api/v1/assignments/:uuid` — Assigns, replaces, or removes a user's cape.
- `PUT /api/v1/assignments/:uuid/opt` — Updates a user's opt-in / opt-out consent.
