---
description: "Single-owner mutable state, composition-root wiring, and rollback invariants for the React SPA workspace."
kind: technical
topic: workspace-composition-root
id: INV-WORKSPACE-COMPOSITION-ROOT
paths: [app/client.tsx, app/lib/**, app/components/workspace/**]
enforcement: fresh-audit
---

# Workspace Composition Root Invariant

WHEN the workspace runtime mutates state, IF any module other than that state's designated owner writes it, THEN the change MUST be rejected; each mutable state MUST have exactly one owner, and no parallel second runtime owner MAY be introduced.

WHEN a composition root (`app/client.tsx` or `app/components/workspace/workspace-entry.ts`) is modified, IF it becomes a second store, universal service locator, or broad shell context rather than wiring owners together, THEN the change MUST be rejected; first-party consumers MUST import directly from typed stores/queries/owners rather than widening `getContext()`.

WHEN first-party code or stylesheets are added, IF the retired `public/script.js`, `public/scripts/`, `app/compat/`, or `public/style.css` surfaces are restored as runtime owners or compatibility wrappers, THEN the change MUST be rejected.

WHEN a deployment is rolled back, IF rollback relies on keeping an in-process second runtime owner as a fallback, THEN the design MUST be rejected; rollback MUST use a previous application version or git revert.
