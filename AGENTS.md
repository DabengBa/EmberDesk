# AGENTS.md

> Boot contract for AI agents working on EmberDesk. Map, not manual.

## Commands

```bash
pnpm run <build:react|start|start:no-csrf|test:unit|test:component|test:integration|test:compat|test:e2e|test:all|test:inventory|perf:startup|perf:interaction|typecheck|lint|check>
pnpm run <docs:check|docs:build|docs:tree|docs:index|docs:search|docs:show>
(cd tests && pnpm install --frozen-lockfile)
```

Use the Node.js version declared by `package.json` for server release proof. pnpm is the package manager and script runner. Frontend code lives in the single-entry React SPA under `app/`; `public/` holds only static assets and `public/lib/`.

For focused E2E runs, pass arguments directly: `pnpm --dir tests run test:e2e world-info-workbench.e2e.js --grep "UI hardening"`. An extra `--` reaches Playwright and stops option parsing, potentially running the whole suite. Keep the default isolated data root/server; do not reuse a user's running server for mutating tests.

## Owner routing

| Question | Read |
| --- | --- |
| User-visible pages, features, terms & stable Doc IDs | `.docs/db/{pages,features,terms}/` |
| Cross-boundary invariants & external quirks | `.docs/tech/` |
| Accepted trade-offs & rejected approaches | `.docs/adr/` |
| Deterministic procedures & Astryx UI rules | `.agents/skills/*/SKILL.md` |
| Implementation truth | source, types, tests, linter, lockfile, git history |

Read matching owners before changing user-visible behavior or accepted architecture. One fact has one owner: update the existing owner instead of duplicating summaries. Run `pnpm run docs:check` after `.docs/` changes and `pnpm run check` after UI changes.

## Governance

- **Read-code-first**: never write docs for facts derivable from source, types, tests, or git history.
- **Process isolation**: temporary plans, drafts, and troubleshooting traces MUST live only in untracked `.tmp/` (`.tmp/` and `**/.tmp/` ignored) and MUST NOT enter git.
- Keep credentials, cookies, session tokens, and exported browser storage out of the repository.
- Run the narrowest focused tests first: `express5-route-compatibility.test.js` for Express middleware/route order, `user-*`/login/setup tests for auth/storage, `pnpm run test:compat` for compatibility surfaces, and `frontend-shared-library-boundary.test.js` for shared browser libraries.
- Inspect `git diff` before finishing; never revert unrelated user changes, clean untracked files, or proactively `git add` untracked files.
- Never modify the `release` branch directly; never change the license; never add dependencies without a project-specific reason and validation plan.
- Never turn derived caches, projections, or browser storage into canonical user-data storage.
