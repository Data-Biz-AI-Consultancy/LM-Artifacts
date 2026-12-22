"""LM-Artifacts Hermes plugin.

Registers the ``lm-artifacts:publish`` skill. MCP tools live on the gateway
(``hermes mcp add lm-artifacts``); this package does not ship ``mcp.json``.

Current Hermes recommends ``hermes_sdk``. Hermes builds that still use the
native ``register(ctx)`` API load the fallback below.
"""

from __future__ import annotations

from pathlib import Path

_SKILL_MD = Path(__file__).resolve().parent / "skills" / "publish" / "SKILL.md"

try:
    from hermes_sdk import Plugin
except ImportError:  # Hermes builds that still use the native register(ctx) API
    Plugin = None  # type: ignore[misc, assignment]


if Plugin is not None:
    plugin = Plugin()
    plugin.skill("publish", "skills/publish/SKILL.md")
else:

    def register(ctx):
        ctx.register_skill("publish", _SKILL_MD)
