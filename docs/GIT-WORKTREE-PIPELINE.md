# Git, Worktree & Production CI/CD Pipeline

This repository uses a strict branch + isolated worktree workflow to keep `main` always production-ready on `:4777`.

## Branch Roles
| Branch | Purpose | Gate |
|---|---|---|
| `main` | Production branch deployed locally at `http://localhost:4777` | GitHub Actions (`CI — Feature Gate`) + Dual Santa Review + squash-merge |
| `feat/<feature-slug>` | New feature upgrades (built in isolated git worktrees) | Open PR → `main` |
| `fix/<issue-slug>` | Bug fixes and polish passes | Open PR → `main` |
| `vX.Y.Z` tags | Immutable production releases | Triggers `Production Release` GitHub Release |

## Working with Isolated Worktrees
- **Inside T3 Code (multi-agent):** delegate child tasks with `isolation: "worktree"` so each agent edits on a clean checkout without colliding with `main`.
- **Manual CLI session:**
  ```bash
  git fetch origin
  git worktree add ../mdash-wt-<slug> -b feat/<slug> origin/main
  cd ../mdash-wt-<slug>
  bun install --frozen-lockfile
  ```
- **When done:**
  ```bash
  bun run typecheck && bun run lint:ui && bun test && bun run build && bunx playwright test
  git add -A && git commit -m "feat(<scope>): <summary>"
  git push -u origin feat/<slug>
  gh pr create --base main --head feat/<slug>
  ```
- **After PR merges to `main`:**
  ```bash
  git checkout main
  git pull --ff-only origin main
  bun run build
  # Clean up finished manual worktree:
  git worktree remove ../mdash-wt-<slug>
  ```

## GitHub Actions Workflows
- [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) — Runs on every PR and push to `main`:
  1. `verify-core`: `bun run typecheck`, `bun run lint:ui` (`scripts/count-finish.mjs --fail-on warning --radius 6,8,12,16`), `bun test`, `bun run build`.
  2. `e2e-playwright`: Chromium Playwright E2E suite against the isolated temp server (`tests/e2e-server.ts`).
- [`.github/workflows/release.yml`](../.github/workflows/release.yml) — Packages `nexus-os-production-dist.tar.gz` + SHA-256 checksum on every push to `main` and publishes a GitHub Release when pushing a `v*` tag.

## Privacy Guardrail
Because `lyheang3/mdash` is **public**, `.gitignore` excludes personal Obsidian notes (`myvault/00-Start-Here.md`, `myvault/02-Identity/`, `myvault/03-Work/`, `myvault/04-Knowledge/`, `myvault/01-Agent-Pipeline/02-Agent-Memory-And-Tasks.md`), `.obsidian/`, `qa/`, `.env*`, and `data/*.sqlite*`. CI tests run exclusively against synthetic `tests/fixtures/vault/`.
