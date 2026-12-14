# ADR-0029: The open and closed parts of the code

- **Status:** Accepted (owner, 2026-12-14: P1 + **M3** + D1, `apps/helper` private, back-office specs private, a new GitHub organisation owns the public repository). **Paused** (owner, 2026-12-14): the repository stays public and in one piece for now; the plan for the migration baseline (§ *The baseline*) is not approved and nothing more is built until the owner restarts the split.
- **Date:** 2026-12-13
- **Decider:** Rashid Ishmail

## Context
The owner decided (2026-12-12, CLAUDE.md §2.8 and §9.12) that our own code will be **free for non-commercial use** in a **public** repository, split off before go-live, and that the **back office stays closed** in a private one. The content in `content/` is CC BY-NC-SA 4.0. Today everything lives in one private repository, `Rashidish/robots-for-all`, and `scripts/boundary.test.ts` (LIC-1) already keeps three rules:

1. Nothing outside `apps/admin` imports from `apps/admin`.
2. Shared packages import no app.
3. Back-office-only logic (the GitHub App's pull requests, granting roles, the review workflow, bulk changes) is called only from `apps/admin`.

REPO-a asks: what goes where, and how the private part builds and deploys against the public one. REPO-b does the split, REPO-c adds the public licence, and the owner checks before the public repository is made public.

What has to stay true: the platform's security never depends on the code being secret (row-level security, Workers holding the keys, legal switches checked by the server); no secret or real setting is ever in the public history; one database; deploys keep working; the lesson content stays reviewable as pull requests.

## The parts

| Part | Where | Why |
|---|---|---|
| `apps/web` (site, learner app, editor, simulator, service worker) | **Public** | The core learning, free for everyone |
| `content/` (lessons, templates, worlds, topics, courses, badges, events, CAPS reference, site settings, `status.json`) | **Public** | CC BY-NC-SA; the site settings are public on the site anyway |
| `packages/*` (`ui`, `sim`, `blocks`, `i18n`, `robots`, `templates`, `rerun`, `events`, `live`, `circuit`, `settings`, `modules`, `badges`, `assess`) | **Public** | Shared by the site and the Workers; rule 2 already keeps them free of apps |
| `packages/db` (migrations and their tests) | **Split** (M3, chosen): the public baseline with everything the site and its Workers use; the back office's and helper's tables and functions private | Its row-level rules are the security, and showing the public ones builds trust; the back office's stay closed |
| Workers `apps/cert`, `apps/signin`, `apps/notify`, `apps/shop`, `apps/rooms`, `apps/files`, `apps/compete`, `apps/lessonstore` | **Public** code; secrets stay in Cloudflare | Each holds keys only as Worker secrets; schools and funders can check what they do with children's data |
| `apps/helper` (helper, Common questions, the library's AI judge, foundation AI drafting, CAPS suggestions, newsletter drafting; all prompts, the safety and calibration sets) | **Private** | The owner listed "AI generation and prompts" as closed; the judge's prompt and calibration cases would help someone get past moderation. The site only calls `/helper/` and already works without it (RS-7) |
| `apps/admin` (back office) | **Private** | Owner decision |
| `scripts/`: `helper-safety.ts`, `library-calibrate.ts`, `library-rule.test.ts`, `check-admin-gate.sh` | **Private** | They run the private helper or check the back office |
| `scripts/`: everything else (build, simulator, sheet codes, translation hash, go-live check, boundary, brand words, backup) | **Public** | Needed to build and check the public part |
| `docs/specs`, `docs/adr`, `docs/brand.md`, `docs/kit-design-rules.md`, `docs/deploy.md` (without account names) | **Public**, except the specs and ADRs of back-office-only features (back office, review, AI generation, modules' grants and packages, impact reporting's back-office reports) | Contributors need the specs; the closed parts' specs stay with them |
| `docs/legal/`, `docs/next.md`, `docs/test-plan.md`, `docs/design/`, `CLAUDE.md` | **Private** | Legal drafts, the build queue and the owner's plans; the public repository gets its own short CLAUDE.md and CONTRIBUTING |
| `.github/workflows` | Both, different jobs (below) | |

## Options

**How the private repository uses the public one**

| Option | Notes |
|---|---|
| P1. The private repository has the public one as a **git submodule** at `public/`, pinned to a commit; the npm workspace includes `public/apps/*` and `public/packages/*` | **Proposed.** Each private commit says exactly which public commit it was built and deployed with; no package registry; the boundary test keeps working across both |
| P2. Publish the public packages to npm and depend on versions | A release step for every change, and the site itself isn't a package |
| P3. Two copies kept in step by a sync script | Drifts; two places to fix a bug |

**Where the database's back-office functions live**

| Option | Notes |
|---|---|
| M1. All migrations public, as today | Proposed, not chosen. Simplest, and nothing in them is secret: back-office functions are refused to anyone without the role in the database itself. One numbered history, one runner |
| M2. Two migration folders (public and private), applied together in number order | Hides the module grants, packages and report functions, but every migration that mixes both must be split, and two histories can collide on numbers |
| M3. Re-cut all migrations into a fresh baseline before go-live, then M2 | **Chosen** (owner, 2026-12-14). Cleanest result, most work, and loses the tested step-by-step history |

**Deploys**

| Option | Notes |
|---|---|
| D1. **All deploys run from the private repository**, which pins the public commit | **Proposed.** The Cloudflare and Supabase tokens are never in the public repository's settings; the public repository's CI only checks (format, lint, types, unit and browser tests) |
| D2. The public repository deploys the site and its Workers; the private one deploys the rest | Deploy tokens in a public repository's settings; outside pull requests near deploy jobs |

## Decision
P1 + **M3** + D1, with `apps/helper` private (owner, 2026-12-14). It was proposed as P1 + M1 + D1; the owner chose M3, so the back office's database functions stay private too. Where this section says otherwise, *The baseline* below wins.

- **Public repository** (new, fresh history, REPO-b): the public rows above, a new `README`, `CONTRIBUTING`, a short `CLAUDE.md`, `LICENSE` (PolyForm Noncommercial 1.0.0, REPO-c, after the lawyer), `content/LICENSE.md` (CC BY-NC-SA 4.0), and a trade-mark notice. Its CI runs `npm run check`, the browser tests and the content checks. It holds no secrets and no deploy jobs.
- **Private repository** (this one, keeping its history): `apps/admin`, `apps/helper`, the private scripts and docs, and `public/` as a submodule. Its CI runs both halves' checks plus the boundary test across them. It deploys everything: the Pages site from `public/apps/web`, every Worker, the back office and the helper.
- **Content pull requests**: the back office's GitHub App opens content pull requests on the **public** repository (content lives there). Merging one there is followed by a submodule bump in the private repository, which deploys it. A small workflow in the private repository can open that bump automatically after each public merge.
- **The boundary test** grows two rules before the split: nothing public imports `apps/helper` (today `apps/admin` does, which is fine, since both are private), and no public file names a private path.
- **A check before the first public push** (REPO-b): a secret scan of the new tree, a search for real settings, account names and email addresses, and a build of the public repository alone from a clean checkout.

## Consequences
- Anyone can run the site, the editor, the simulator and every learner-facing Worker, and check how children's data is handled; the AI helper is the one service they can't run without our private code, and the site already works without it.
- Two repositories to keep in step: every public change reaches production only through a submodule bump in the private repository.
- The planning chat and Claude Code keep working in the private repository; changes to public parts are made in the submodule and pushed to the public repository first.
- With M3, the back office's tables and functions are in the private repository only; the public baseline builds a database the site and its Workers can use on their own, and the private baseline adds the rest on top.
- The step-by-step migration history (0001–0199) is replaced by two baselines. The old files are kept, unchanged, in the private repository's `packages/db/archive/` for reference; the database is never built from them again.

## The baseline (M3), proposed plan
*For the owner's approval before REPO-b2 is built.*

1. **One schema, two files.** Apply 0001–0199 to a scratch database (PGlite, as the tests do) and dump the schema with `pg_dump` (`@electric-sql/pglite-tools`, Apache-2.0, a dev dependency only). Cut the dump into `packages/db/baseline/public.sql` and, in the private repository, `db/baseline/private.sql`. Seed rows that migrations insert (module register, telemetry figures, roles' checklists, settings rows) go with their tables.
2. **What is private** is listed in one checked file, `packages/db/split.json`, never guessed at run time: every table, view and function used only by the back office or the AI helper (the GitHub App's review workflow, roles and people, module grants and packages, reports and impact snapshots, telemetry and alerts, AI settings, generation and judging, the deletion officer's screens). The first list is drawn from where each function is called (`apps/admin` and `apps/helper` only means private) and read through by hand; anything a public page, Worker or row-level rule needs stays public.
3. **Proof it is the same database.** A test applies `public.sql` then `private.sql` and compares the catalogue (tables, columns, constraints, indexes, functions with their bodies and settings, policies, grants) with the database built from 0001–0199: they must match exactly. A second test applies `public.sql` alone and runs the public half's tests (the site's and the Workers' functions, the data rules for public tables).
4. **The tests move over.** `test-db.ts` builds from the baselines; tests of private functions move to the private repository with them. The data rules test runs in both repositories, each on its own tables.
5. **New migrations after the baseline** go in `packages/db/migrations/` (public) or `db/migrations/` (private), numbered from 1000 on one shared counter (a test refuses a number used on the other side); a private migration may depend on public objects, never the other way round.
6. **Live databases.** None is in use yet. Before go-live, staging is rebuilt from the baselines; if a database built from 0001–0199 must be kept, it is marked as already at the baseline (the catalogue test proves they match).

## Questions for the owner
Answered 2026-12-14:
1. `apps/helper`: **all private**.
2. Migrations: **M3**, a fresh baseline before go-live, then public and private folders (plan above).
3. Specs of back-office features: **private**.
4. Owner of the public repository: **a new GitHub organisation**; its name is the owner's to choose when it is created (REPO-b6).
