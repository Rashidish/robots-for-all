# ADR-0029: The open and closed parts of the code

- **Status:** Proposed (REPO-a; the owner decides, then REPO-b makes the split)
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
| `packages/db` (migrations and their tests) | **Public**, see option M below | One database, one ordered history; its row-level rules are the security, and showing them builds trust |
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
| M1. All migrations public, as today | **Proposed.** Simplest, and nothing in them is secret: back-office functions are refused to anyone without the role in the database itself. One numbered history, one runner |
| M2. Two migration folders (public and private), applied together in number order | Hides the module grants, packages and report functions, but every migration that mixes both must be split, and two histories can collide on numbers |
| M3. Re-cut all migrations into a fresh baseline before go-live, then M2 | Cleanest result, most work, and loses the tested step-by-step history |

**Deploys**

| Option | Notes |
|---|---|
| D1. **All deploys run from the private repository**, which pins the public commit | **Proposed.** The Cloudflare and Supabase tokens are never in the public repository's settings; the public repository's CI only checks (format, lint, types, unit and browser tests) |
| D2. The public repository deploys the site and its Workers; the private one deploys the rest | Deploy tokens in a public repository's settings; outside pull requests near deploy jobs |

## Proposed decision
P1 + M1 + D1, with `apps/helper` private.

- **Public repository** (new, fresh history, REPO-b): the public rows above, a new `README`, `CONTRIBUTING`, a short `CLAUDE.md`, `LICENSE` (PolyForm Noncommercial 1.0.0, REPO-c, after the lawyer), `content/LICENSE.md` (CC BY-NC-SA 4.0), and a trade-mark notice. Its CI runs `npm run check`, the browser tests and the content checks. It holds no secrets and no deploy jobs.
- **Private repository** (this one, keeping its history): `apps/admin`, `apps/helper`, the private scripts and docs, and `public/` as a submodule. Its CI runs both halves' checks plus the boundary test across them. It deploys everything: the Pages site from `public/apps/web`, every Worker, the back office and the helper.
- **Content pull requests**: the back office's GitHub App opens content pull requests on the **public** repository (content lives there). Merging one there is followed by a submodule bump in the private repository, which deploys it. A small workflow in the private repository can open that bump automatically after each public merge.
- **The boundary test** grows two rules before the split: nothing public imports `apps/helper` (today `apps/admin` does, which is fine, since both are private), and no public file names a private path.
- **A check before the first public push** (REPO-b): a secret scan of the new tree, a search for real settings, account names and email addresses, and a build of the public repository alone from a clean checkout.

## Consequences
- Anyone can run the site, the editor, the simulator and every learner-facing Worker, and check how children's data is handled; the AI helper is the one service they can't run without our private code, and the site already works without it.
- Two repositories to keep in step: every public change reaches production only through a submodule bump in the private repository.
- The planning chat and Claude Code keep working in the private repository; changes to public parts are made in the submodule and pushed to the public repository first.
- With M1, the names and checks of back-office database functions are public. That reveals nothing that lets anyone use them, but the owner may prefer M2 or M3.

## Questions for the owner
1. `apps/helper` private (proposed), or the front-office helper public (its child-safety prompt open for schools to check) with only the judge and the generation prompts private?
2. Migrations: M1 (all public, proposed), M2 or M3?
3. Specs of back-office features: private (proposed), or public for transparency?
4. The public repository's name and owner (a GitHub organisation rather than a personal account is usual for a project others contribute to).
