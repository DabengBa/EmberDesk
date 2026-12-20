---
description: "Non-inferable first-party feature boundaries, legacy user-data normalization, RubyAnalyzer permission/cycle rules, and compatibility proof requirements."
kind: technical
topic: third-party-extension-compatibility
id: INV-FIRST-PARTY-COMPATIBILITY
paths: [app/**, src/config-init.ts, src/character-card-parser.ts]
enforcement: fresh-audit
---

# First-Party Compatibility Invariant

## Extension and composer boundary

WHEN a change introduces an extension API, extension discovery, or extension installation surface, IF the capability is not a fixed first-party feature, THEN the change MUST be rejected; built-in Regex MUST remain a fixed first-party feature.

WHEN composer input starts with `/`, IF the runtime interprets it as a slash command, THEN the change MUST be rejected; leading `/` MUST be sent as ordinary chat text while `{{...}}` macro/variable substitution and native tool calling remain supported.

## Legacy data and retired surfaces

WHEN legacy user data is loaded, IF settings, presets, or character-card `data.extensions.*` are rejected or stripped because they predate a rename or retirement, THEN the change MUST be rejected; legacy provider IDs MUST normalize to `openai`, retired `power_user` keys MUST be stripped on load/save, and `extension_settings` MUST migrate lazily into `feature_settings` without auto-purging pre-existing on-disk files.

WHEN a retired API surface (`/api/groups`, `/api/extensions`, `/api/vector`, `/api/stats`, `/api/moving-ui`, or non-`openai` `/api/presets` IDs) or retired user directory is touched, IF a handler, `410` tombstone, or new-install directory creation is introduced, THEN the change MUST be rejected.

## RubyAnalyzer declarative cards

WHEN RubyAnalyzer is evaluated for a character chat, IF either the user-wide permission or the per-character permission is off (both MUST default off), THEN analysis MUST NOT run, and disabling either MUST stop pending/running work without discarding saved decisions, published lore, or task preferences, and without backfilling the disabled interval on re-enable.

WHEN RubyAnalyzer advances its shared cycle or binds a chat-specific world book, IF a non-committed reply or system message advances the cycle, OR IF the world-book binding mutates the chat header and invalidates concurrent main-generation versions, THEN the change MUST be rejected; manual runs bypass keyword/cycle checks, pausing stops only future analysis, and published entries still pass through normal World Info selection.

## Compatibility proof

WHEN changes affect legacy config or character-card `data.extensions.*` normalization, Regex, World Info, message rendering, character-list behavior, or slash-as-plain-text composer handling, IF `pnpm run test:compat` has not passed, THEN the change MUST NOT ship.
