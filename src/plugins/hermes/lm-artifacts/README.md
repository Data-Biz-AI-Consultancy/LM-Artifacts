# LM-Artifacts Hermes plugin

Hermes Agent plugin for the self-hosted LM-Artifacts Drive. It registers the `lm-artifacts:publish` skill and a Hermes Desktop sidebar page. Agent tools come from the shared gateway MCP connection, so Desktop, Mobile, CLI, TUI, and the Webapp can publish the same way.

This package does **not** ship `mcp.json`. The instance URL is per deploy, and the API token must not live in plugin files.

## Install the plugin

From a local checkout (Git clone of this folder):

```bash
hermes plugins install file:///absolute/path/to/LM-Artifacts/src/plugins/hermes/lm-artifacts
```

From Git, once the repo is hosted (subdirectory of the monorepo):

```bash
hermes plugins install https://github.com/<owner>/LM-Artifacts.git#src/plugins/hermes/lm-artifacts
```

You can also use Desktop **Capabilities → Plugins → Install from Git** with that Git URL.

Enable the plugin if it installed disabled:

```bash
hermes plugins enable lm-artifacts
```

On Desktop, enable the package in **Capabilities → Plugins** (the desktop half stays off until you turn it on). Then open **Artifacts** in the sidebar.

The Desktop page stores the instance URL (default `http://localhost:8787`) and a Drive API token in plugin UI state. Create the token in the Drive **Settings** page. Do not put the token in `mcp.json` or in this repository.

## Add the MCP server

On the Hermes **gateway host**:

```bash
hermes mcp add lm-artifacts --url http://<host>:8787/mcp
```

Hermes lists the server tools and prompts for a bearer API token. The token is stored as `MCP_LM_ARTIFACTS_API_KEY` in the Hermes environment, not in this plugin. Start a new session or run `/reload mcp` after adding the server.

Hermes exposes the tools as `mcp__lm_artifacts__<tool>`:

`whoami`, `list_artifacts`, `get_artifact`, `create_artifact`, `update_artifact`, `delete_artifact`, `list_folders`, `create_folder`, `move_artifact`, `share_artifact`, `unshare_artifact`, `list_shares`, `transfer_ownership`, `set_retention`, `extend_artifact`.

## Desktop and Mobile

Desktop and Mobile both use the **gateway MCP connection**. Configure MCP once on that host.

- **Desktop:** the Artifacts page lists files, previews the hosted URL in a sandboxed frame, copies the share/view link, and opens the Drive UI.
- **Mobile:** Hermes Mobile does not load the Desktop page. The agent returns a hosted link in chat; the phone opens that URL. Mobile users who want the gallery can open the Hermes Webapp, which can load the Desktop plugin page.

## Reachability

`APP_ORIGIN` (and `CONTENT_ORIGIN` if set) must be reachable from:

- the Hermes gateway host (MCP and tool calls)
- Hermes Desktop (the gallery `fetch` and sandboxed preview)
- the phone, when a Mobile chat returns a hosted link

`http://localhost:8787` is fine for Desktop on the same machine as the server. Mobile and a remote Hermes host need a LAN, Tailscale, or HTTPS URL. Set `CORS_ORIGINS` on the LM-Artifacts server to the Hermes Desktop / Webapp origins if the gallery cannot list artifacts.

Default retention is 7 days of inactivity. Opening, previewing, updating, or sharing resets the clock.
