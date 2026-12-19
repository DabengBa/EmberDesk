---
description: "Vitest replaces Jest as the single non-E2E runner (Node + Vitest Browser Mode) while Playwright stays the E2E runner; test lanes still follow real dependencies."
kind: adr
topic: vitest-playwright-runner-boundary
id: "ADR-0007"
status: active
supersedes: "ADR-0002"
created_at: 2026-12-17
affects_symbols:
  - "app/lib/workspace-test-bridge.ts#getWorkspaceTestContext"
---

# Vitest And Playwright Runner Boundary

## Context

ADR-0002 kept Jest as the Node-side runner and rejected adding Vitest as a second runner. Since ADR-0002 was written, EmberDesk moved its frontend build to Vite 8, React 19, TypeScript 7, and StyleX (`@stylexjs/unplugin`). Keeping Jest forced the repository to maintain custom TypeScript stripping (`jest-strip-typescript.cjs`), fragile `--experimental-vm-modules` workarounds, and manual StyleX/Vite shims. Worse, because Jest had no native Vite + StyleX component runtime, React/StyleX component tests and pure-logic browser suites were pushed into Playwright E2E files—some of which spawned an entire Vite dev server per test file—causing test-pyramid inversion and ~10-minute full E2E runs.

## Decision

Replace Jest wholesale with **Vitest** as the single non-E2E runner and keep **Playwright** as the single E2E runner; Jest and its configuration/shims MUST be removed so the repository never carries two overlapping non-E2E runners.

- **Unit & Integration lanes (`tests/vitest.config.mjs`)**: Run in Vitest's Node environment, sharing Vite's module resolution and aliases (`@/`, `@sillytavern/`, `/react/login/*`) without custom Jest TS-stripping hacks.
- **Component lane (`tests/vitest.component.config.mjs`)**: Run real DOM-backed React + StyleX component tests in **Vitest Browser Mode** (`@vitest/browser-playwright`) with `@vitejs/plugin-react` and `@stylexjs/unplugin/vite`, eliminating per-file Vite `createServer()` harnesses inside Playwright E2E specs.
- **E2E lane (`tests/playwright.config.js`)**: Reserved strictly for full-stack server + SQLite + browser user journeys, backed by `playwright.global-setup.mjs` (pre-seeded golden SQLite snapshots and shared authenticated `storageState`) and persistent Node compile cache.
- **Dependency-based lane classification**: Preserved from ADR-0002—deterministic logic is Unit, real DOM/StyleX component rendering is Component, real filesystem/SQLite/HTTP boundaries are Integration, and full-stack browser journeys are E2E.

## Rejected

- Keeping Jest alongside Vitest: duplicates runner configuration and compatibility gates.
- Keeping React/StyleX component tests inside Playwright E2E with per-file `vite.createServer()` instances: duplicates bundling work and inflates E2E wall-clock time.
- Moving pure deterministic logic (such as macro engine evaluation) into headless browsers when Node Vitest can verify the same contract in milliseconds.

## Constraint

Focused proof MUST remain runnable against a named target file in every lane (`pnpm --dir tests run test:unit <file>`, `pnpm --dir tests run test:component <file>`, `pnpm --dir tests run test:integration <file>`, `pnpm --dir tests run test:e2e <file>`). Per-user canonical SQLite authority (ADR-0001) remains unchanged.
