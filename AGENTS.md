# AGENTS.md

## Setup / toolchain
- Node 26 and pnpm 12 (`packageManager` in `package.json`); versions are pinned in `mise.toml`. `make install` = `pnpm install --frozen-lockfile`; `make setup` = install + build; `mise run setup` installs deps and `hk` git hooks.
- `pnpm-workspace.yaml` is intentionally empty (`packages: []`) — it only anchors this repo as the workspace root so pnpm does not use a parent kit's lockfile. Do not delete it.
- Dev server: `make dev` (`fastify start -w -o -l info -P app.js`). `-o` is mandatory because `app.js` exports `options` (`rewriteUrl`, logger); tests likewise build with `helper.build(["--options", ...])`.

## Verification
- Node CI order: `make install` → `make build` → `make lint` → `make test`. `make lint` = oxlint + `oxfmt --check`; `make lint-fix` = oxfmt + oxlint --fix.
- Single test: `pnpm exec vitest run test/routes.test.js -t "<test name>"`. All tests currently live in that one file.
- `make build` is required before tests: `dist/` is gitignored, but `/assets/main.css` is served from it and asserted in `test/routes.test.js`. Re-run it after adding Tailwind classes used in `views/` (`@source "../views"` in `src/styles.css`).
- Full guardrails: `mise run check` / `mise run fix` (`hk check --all`: format, lint, typos, rumdl, actionlint, link check, secrets, lockfile advisories). Commit messages and PR titles must be Conventional Commits.

## Architecture / gotchas
- `app.js` is loaded by `fastify-cli`; application code never creates Fastify or calls `listen()`. `plugins/` and `routes/` are autoloaded — one route file per resource, no manual registration.
- DB is in-process PGlite: no DB server, migrations, ORM, or models. DDL and seeds live in `plugins/database.js`; raw SQL uses `$1` placeholders, reads return `rows`, and schema/data are recreated on every app build.
- Plugins that decorate the app or install compilers (`app.db`, `app.reverse`, yup validator, Eta, flash) must stay wrapped in `fastify-plugin`, or routes cannot see them.
- Vite builds CSS only: `src/styles.css` → `dist/main.css`. The unhashed filename is intentional; Eta uses `assetPath('main.css')`.
- `_method` override reads a query-string parameter on POST (`?_method=PATCH`), not a hidden field; forms use `method="post"`. `app.inject` tests use real HTTP verbs.
- Internal links and redirects use named GET routes (`app.reverse`, `it.route` in Eta); mutating routes are unnamed and end with `req.flash(...)` + `res.redirect(...)`. Every `res.view` using the layout must pass `flash: res.flash()`.
- Validation is yup `schema` plus `attachValidation: true`; the handler reads `req.validationError` and re-renders the form (200) instead of letting Fastify return 400.

## Repo-local instructions
- Read `.opencode/skills/fastify-school-app-conventions/SKILL.md` before changing `routes/`, `views/`, or `plugins/`, and `.opencode/skills/create-crud-resource/SKILL.md` when adding a resource. They hold the naming/flash/CRUD checklist and the known-mistake list.
- `opencode.json` enables `opencode-skill-creator`; GitHub and Playwright MCP servers are configured but disabled by default.
