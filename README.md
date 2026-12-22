# LM-Artifacts

![LM Artifacts logo](src/web/public/logo.png)

Self-hosted Drive for AI-generated HTML artifacts. People browse, preview, share, and extend files in the browser. Agents publish over REST or MCP.

LM Artifacts is an agent-agnostic home for artifacts: any model or harness can publish a page, and people can keep, share, or download it without depending on one vendor.

The backend serves `/api/v1`, Streamable HTTP MCP at `/mcp`, SQLite, artifact storage, and sandboxed content hosting. The Drive UI is a separate frontend.

## Features

- Accounts, folders, search, and a Drive UI for browsing artifacts
- Agent-agnostic publishing over REST and Streamable HTTP MCP
- Sandboxed hosting and in-browser preview for untrusted HTML
- Artifact versions, sharing, and ownership transfer
- Share by unguessable link or invited user, with viewer and editor roles
- Inactivity retention, default 7 days, configurable per artifact
- Download artifacts as HTML or Markdown
- API tokens for Cursor, Claude, Hermes, and other agents
- Hermes plugin for Desktop gallery plus Mobile via the shared gateway MCP connection
- Docker Compose with separate frontend and backend containers
- MIT licensed

## Run with Docker Compose

```bash
cp .env.example .env
# set SESSION_SECRET to a long random string
docker compose up --build
```

Compose starts two services:

- `frontend` on [http://localhost:8080](http://localhost:8080) — built Drive UI. Nginx reverse-proxies `/api`, `/mcp`, `/c`, `/s/:token/raw`, and `/health` to the backend, so browser cookies stay same-origin.
- `backend` on [http://localhost:8787](http://localhost:8787) — Hono API, MCP, SQLite, artifact files, and content hosting.

Open the frontend origin. `APP_ORIGIN` should be that URL (`http://localhost:8080` by default) so hosted `viewUrl` and share links match what browsers load. Data lives in the `lm-artifacts-data` volume (`DATA_DIR=/data` in the backend container).

The first registered user becomes admin. Later signup is controlled by the instance `allowSignup` setting.

## Local development

Requires Node 22+.

```bash
cp .env.example .env
# for Vite, set APP_ORIGIN=http://localhost:5173
npm install
npm run build
npm run dev
```

- API, MCP, and content host: [http://localhost:8787](http://localhost:8787)
- Vite UI: [http://localhost:5173](http://localhost:5173), proxying API routes to the server

Production-style local start after a build:

```bash
# APP_ORIGIN=http://localhost:8787
npm start
```

`npm start` runs only the backend. It serves `src/web/dist` when that build exists. Without a frontend build, REST, MCP, health, and content hosting still run. Docker Compose is the supported two-container production layout.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8787` | Backend HTTP port |
| `APP_ORIGIN` | `http://localhost:8787` | Public app URL users open. Docker Compose sets this to the frontend (`http://localhost:8080`) |
| `CONTENT_ORIGIN` | unset | Optional separate origin for untrusted HTML. If unset, artifacts are served at `/c/:id/` |
| `DATA_DIR` | `./data` | SQLite database and artifact files |
| `SESSION_SECRET` | ephemeral if unset | Signs short-lived content view tokens |
| `CORS_ORIGINS` | empty | Extra browser origins, comma-separated (Hermes Desktop / Webapp) |
| `DEFAULT_RETENTION_DAYS` | `7` | Initial instance default for new databases |

`APP_ORIGIN` and `CONTENT_ORIGIN` must be URLs that browsers, Hermes Desktop, and phones can reach. Localhost is fine on one machine; remote Hermes or Mobile needs a LAN, Tailscale, or HTTPS URL.

The backend accepts credentialed CORS from `APP_ORIGIN`, the local Vite origin, and the Compose frontend origin.

## Accounts and API tokens

1. Sign up in the UI or `POST /api/v1/auth/signup`.
2. The first user is admin.
3. Create an API token in Settings, or `POST /api/v1/tokens`. The raw token is shown once.
4. REST accepts the `lm_session` cookie **or** `Authorization: Bearer <api_token>`.
5. MCP requires `Authorization: Bearer <api_token>`.

Session cookies are `httpOnly`, `SameSite=Lax`, named `lm_session`.

## MCP

Streamable HTTP endpoint: `POST /mcp` (GET/DELETE are accepted by the transport as needed). On Docker Compose you can call the backend at `http://localhost:8787/mcp` or the frontend origin, which proxies `/mcp`.

Tools: `whoami`, `list_artifacts`, `get_artifact`, `create_artifact`, `update_artifact`, `delete_artifact`, `list_folders`, `create_folder`, `move_artifact`, `share_artifact`, `unshare_artifact`, `list_shares`, `transfer_ownership`, `set_retention`, `extend_artifact`.

Prompt: `publish_artifact`.

Create and update return the hosted URL, share/view URL, `expiresAt`, and `daysRemaining`.

### Cursor

`.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "lm-artifacts": {
      "url": "http://localhost:8787/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_API_TOKEN"
      }
    }
  }
}
```

### Claude Desktop / Claude Code

Use the same Streamable HTTP URL and bearer header in the client's MCP config.

### Hermes

MCP wiring stays outside the plugin package:

```bash
hermes mcp add lm-artifacts --url http://<host>:8787/mcp
```

Desktop then prompts for the API token. After `/reload mcp` or a new session, Desktop and Mobile chats can call the tools.

Hermes plugin sources live in [`src/plugins/hermes/lm-artifacts`](src/plugins/hermes/lm-artifacts). Install with `hermes plugins install` or Desktop Capabilities → Plugins. The plugin adds the publish skill and Desktop gallery; MCP setup is still the `hermes mcp add` step above.

## REST

Base path `/api/v1`. Errors are `{ "error": string }`.

Auth, folders, artifacts, versions, shares, link visibility, transfer, extend, and admin settings follow the Drive contract. Public link metadata is also available at `GET /api/v1/public/shares/:shareToken`.

## Sharing and viewing

- `POST /api/v1/artifacts/:id/link` enables unguessable link visibility and returns `{ shareToken, url }`.
- `GET /s/:shareToken` is the hosted viewer on the frontend origin. The backend still returns a small HTML fallback page that iframes sandboxed content when the UI is not in front of it.
- `GET /s/:shareToken/raw` returns the current HTML bytes.
- `GET /api/v1/artifacts/:id/markdown` downloads the current artifact as Markdown.
- `GET /api/v1/public/shares/:shareToken/markdown` downloads a shared artifact as Markdown.
- Private artifacts require the owner or an invitee.

## Retention

Default retention is 7 days of inactivity. Opening, previewing, downloading, updating, sharing, or extending an artifact updates `lastActivityAt` and recomputes `expiresAt`. `retentionDays: null` means never expire.

Owners can set never. Owners and editors can extend. A sweeper deletes expired artifacts and files at startup and every minute. v1 has no trash.

## Security

Agent HTML is untrusted.

- Bytes are served from `CONTENT_ORIGIN` when set; otherwise under `/c/:id/` with a strict CSP.
- Content responses send `Content-Security-Policy: sandbox allow-scripts allow-forms allow-modals allow-popups` and `X-Content-Type-Options: nosniff`.
- App cookies are not required for public link raw content when the share token is in the URL (`?share=` or `/s/:token/raw`).
- Private content accepts a session, bearer token, or short-lived `vt` view token query param (HMAC, about one hour). Artifact `viewUrl` values include that token for iframe previews.
- Previews should use a sandboxed iframe (`allow-scripts` and related flags, no same-origin with the app).

Storage is local disk under `DATA_DIR`. The storage interface can grow an S3 adapter later without changing the API.

## Layout

- `src/server` — Hono API, MCP, content host, sweeper
- `src/shared` — TypeScript types and retention helpers
- `src/web` — Drive UI and Compose nginx config
- `src/plugins/hermes/lm-artifacts` — Hermes plugin

## License

MIT
