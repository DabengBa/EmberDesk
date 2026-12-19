# EmberDesk Project Overview

## Positioning

EmberDesk is a browser-based, self-hosted LLM frontend derived from SillyTavern. Its goal is to keep the power-user workflow (including conversation context processing, regex-to-HTML message cards, World Info, and presets), improve real-world responsiveness, guarantee multi-tab and multi-device stability, and recover seamlessly from network disconnects without refreshing the page, with a unified single-entry React SPA (`app/routes/`, `app/components/`, `app/stores/`, `app/lib/` with TanStack Router, Zustand, TanStack Query, and StyleX/Astryx; `public/` holds only static assets and `public/lib/`).

It is not a hosted SaaS service or a speculative client-side Local-First database.

## Audience

EmberDesk targets self-hosting users on local machines, NAS, VPS or Docker-based servers; power users with large character libraries, chats and world info; and users who access the same server across multiple browser tabs, desktop, and mobile browsers. It is not optimized for a managed cloud product or a minimal one-click chat toy.

## Principles

1. Simplify before extending; delete retired legacy code and CSS in the same wave as replacement.
2. Prefer observable gains in smoothness, multi-tab isolation, and disconnect recovery over speculative complexity.
3. Keep canonical user data portable and recoverable under per-user SQLite authority. The accepted storage direction and its rejected alternatives are in [canonical SQLite authority](adr/0001-canonical-sqlite-authority.md).
4. Converge the workspace into unified React SPA routes and modular domain slices in verified waves without breaking user workflows.
5. Treat documentation and measurement as part of product quality, not afterthoughts.

## Explicit exclusions

- Introducing a second parallel runtime owner for a migrated surface (replaced legacy controllers, compatibility shims, and dead legacy CSS must be deleted in the same wave).
- Replacing all user-data files in one move, or treating derived caches, client-side Local-First stores, projections and exports as authority.
- Providing a hosted SaaS control plane.
- Treating every upstream SillyTavern feature or legacy DOM selector as mandatory to preserve forever once its React + StyleX/Astryx replacement and updated test contract ship.

## Guardrails for future work

- Prefer deletion, narrowing, or derived-state acceleration before adding new core systems.
- Isolate tab-local view selection (active character/chat, panel state) from shared server settings and keep cross-tab/cross-device state synchronized via real-time events.
- Keep migrations incremental and reversible where practical; keep rollback as a previous application version or revert.
- Separate user-visible product semantics from implementation notes.
- Validate performance, disconnect-recovery, and multi-tab claims with repeatable tooling and browser evidence.
- Keep maintainer governance state out of end-user UI; users see task-relevant status, not internal cutover labels.
- One fact has one owner: update `.docs/db/`, `.docs/tech/` or `.docs/adr/` rather than restating it here.
