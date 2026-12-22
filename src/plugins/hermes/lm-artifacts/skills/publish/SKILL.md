---
name: publish
description: Publish hosted HTML pages to LM-Artifacts.
version: 0.1.0
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [artifacts, html, dashboard, report, hosting, mcp]
---

# Publish HTML artifacts

Use this skill when the user wants a hosted HTML page, dashboard, or report they can open, share, or keep in a Drive.

LM-Artifacts is a self-hosted Drive. The Hermes gateway talks to it over MCP. Desktop, Mobile, CLI, TUI, and the Webapp share that gateway, so the same tools work on every Hermes surface.

## MCP server

Call tools on MCP server `lm_artifacts`. Hermes prefixes them as `mcp__lm_artifacts__<tool>`.

Exact tool names on the server:

- `whoami`
- `list_artifacts`
- `get_artifact`
- `create_artifact`
- `update_artifact`
- `delete_artifact`
- `list_folders`
- `create_folder`
- `move_artifact`
- `share_artifact`
- `unshare_artifact`
- `list_shares`
- `transfer_ownership`
- `set_retention`
- `extend_artifact`

Model-facing names (use these when calling tools):

- `mcp__lm_artifacts__whoami`
- `mcp__lm_artifacts__list_artifacts`
- `mcp__lm_artifacts__get_artifact`
- `mcp__lm_artifacts__create_artifact`
- `mcp__lm_artifacts__update_artifact`
- `mcp__lm_artifacts__delete_artifact`
- `mcp__lm_artifacts__list_folders`
- `mcp__lm_artifacts__create_folder`
- `mcp__lm_artifacts__move_artifact`
- `mcp__lm_artifacts__share_artifact`
- `mcp__lm_artifacts__unshare_artifact`
- `mcp__lm_artifacts__list_shares`
- `mcp__lm_artifacts__transfer_ownership`
- `mcp__lm_artifacts__set_retention`
- `mcp__lm_artifacts__extend_artifact`

If those tools are missing, tell the user to add the server on the Hermes gateway host:

```bash
hermes mcp add lm-artifacts --url http://<host>:8787/mcp
```

Hermes then prompts for the API token. Do not ask the user to paste the token into chat if a setup card is available. Start a new session or run `/reload mcp` after the server is added.

## When to publish

Load this skill and use the MCP tools when the user asks for any of:

- a hosted page, dashboard, report, or interactive HTML artifact
- a shareable link instead of a file attachment
- an update to a page you already published
- listing, sharing, retention, or ownership of hosted artifacts

Keep using normal chat for short answers that do not need a hosted page.

## Create and update

1. If you need the current account, call `whoami`.
2. Write complete HTML for the page. Prefer a single self-contained document (inline CSS and scripts) unless the user asked for sibling assets.
3. For a new page, call `create_artifact` with a clear title and the HTML.
4. For a revision, call `get_artifact` or `list_artifacts` to find the id, then `update_artifact`.
5. Return the hosted URL from the tool result. That is the link the user should open.
6. Mention days until expiry from the tool result. Default retention is 7 days of inactivity. Opening, previewing, updating, or sharing counts as activity and resets the clock. Owners can pin an artifact or set a custom TTL with `set_retention` / `extend_artifact`.

When a hosted URL exists, do not paste huge HTML back into chat. Give the title, the URL, and the expiry. A short summary of what the page shows is enough.

Hermes Mobile does not load the Desktop gallery page. On a phone, the hosted URL in chat is the preview. The URL must be reachable from the phone (`APP_ORIGIN` on the LM-Artifacts instance).

## Other Drive actions

- Organize: `list_folders`, `create_folder`, `move_artifact`
- Share: `share_artifact`, `unshare_artifact`, `list_shares`
- Ownership: `transfer_ownership` (owner only)
- Retention: `set_retention`, `extend_artifact`
- Remove: `delete_artifact` (confirm with the user first)

If a call fails because the instance is unreachable, say so and include the hosted URL only after a successful create or update.
