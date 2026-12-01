---
description: "Canonical per-user SQLite is the authority for structured state (allowing domain-scoped settings slices and unified Express 5 real-time sync); files, caches, and browser storage remain non-authoritative."
kind: adr
topic: canonical-sqlite-authority
id: "ADR-0001"
status: active
supersedes: null
created_at: 2026-11-26
affects_symbols:
  - "src/canonical-sqlite.ts#DEFAULT_CANONICAL_SQLITE_FILENAME"
  - "src/endpoints/character-store.ts#normalizeCanonicalCharacterPayload"
  - "src/endpoints/world-info-store.ts#getCanonicalWorldInfoBook"
---

# Canonical SQLite Authority

## Context

EmberDesk historically treated user-root files and a derived sidecar index as storage truth. That made drift, partial writes, and crash recovery ambiguous: a file rewrite could silently override a newer database state, and deleting a cache could look like recovery. The project accepted comprehensive per-user SQLite authority to establish one write boundary for structured state while keeping file formats for compatibility and explicit operator workflows.

## Decision

The canonical per-user SQLite database is the authority for structured state. PNG cards, World Info JSON, chat JSONL, `settings.json` remnants, `_cache`/DiskCache entries, and browser storage are projections, export formats, tab-local view state, or rebuildable derived caches. Cache deletion or file overwrite cannot substitute for authority recovery: recovery rechecks the current canonical state. Revisioned conditional writes (`expectedRevision`/`expected_card_json` with 409 conflicts) coordinate participating writers only; they do not arbitrate legacy processes or out-of-band file edits. Projection repair is recorded with the canonical mutation, and replay rechecks the current authority under the SQLite writer lock; unknown repairs are rollback blockers. Legacy `public/worlds` is not migrated automatically—stop the server and handle those files offline.

To eliminate false conflicts across concurrent tabs and devices, high-contention `settings` domains MAY be split into domain-scoped canonical slices or tables with independent revision boundaries, while tab-local view selection (active character, active chat, drawer/panel state) stays outside shared server settings. A unified real-time server event channel (WebSocket or multiplexed SSE hosted on Express 5) MAY broadcast chat, generation, character, and settings-slice updates across tabs and devices. SQLite owns stable identity, lifecycle, relationships, audit state, and content references where enforcement matters; large blobs may remain managed files. Express 5 remains the backend host; Rust/Axum, PostgreSQL, and client-side Local-First IndexedDB write authority remain out of scope.

## Rejected

- Client-side Local-First IndexedDB write authority: double-authority offline merge complexity is out of scope; disconnect resilience relies on server authority plus seamless reconnect and replay without refreshing the page.
- Treating `_cache/character-index.sqlite`, DiskCache, or file projections as canonical or as a fallback authority; derived caches must be disposable without data loss.
- Deleting or rewriting a corrupt projection/cache file as recovery, or letting a projected file silently roll back committed canonical rows.
- Extending revision/409 conflict semantics to older processes or arbitrary external file edits; those writers do not participate in the protocol.
- Normalizing low-contention nested leaf fields into tables without a concurrency-boundary or query benefit.
- Replacing the Express 5 host with Rust/Axum, adding PostgreSQL, or introducing another server runtime for canonical storage.
- Automatically migrating legacy `public/worlds`; offline handling is required to avoid races with a live server.

## Constraint

Canonical data MUST NOT live under `_cache`, in rebuildable caches, or in client-side Local-First stores; every durable write boundary MUST remain anchored in per-user canonical SQLite. Domain-scoped settings slices MUST preserve unknown-field compatibility and atomic per-domain revision checks. A projection repair MUST recheck current authority under the SQLite writer lock before modifying a projection, and unresolved repairs MUST block rollback. Projections and exports MUST NOT become a second runtime authority; only explicit operator import/export surfaces may materialize files. Legacy file formats remain compatibility/export surfaces, not writable truth, and unrelated legacy directories keep their existing migration behavior.
