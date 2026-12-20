---
description: "Vitest/Vite module resolution differs from Node native TypeScript execution for server modules."
kind: technical
topic: server-typescript
id: QUIRK-VITEST-NODE-NATIVE-TS-RESOLUTION
external_service: vitest-node-native-typescript
verified_date: 2026-12-20
---

# Vitest vs Node Native TypeScript Resolution Quirk

## Symptom

Vitest's Vite-backed resolver permits extensionless specifiers, aliases, and transform behaviors that Node's native TypeScript execution (`node server.js` / `node src/...`) rejects at runtime, so a passing `pnpm run test:unit` run does not prove native Node resolution succeeds.

## Invariant Action

Prove server TypeScript changes with native Node execution and `pnpm run typecheck`; a Vitest unit pass alone MUST NOT count as runtime module-resolution proof.
