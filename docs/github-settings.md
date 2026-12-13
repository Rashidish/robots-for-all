# GitHub settings for `main`

Resilience and security RS-14, RS-15 (`docs/specs/resilience-security.md`). The repository files are in place (RS-a1); these settings are the owner's to switch on in GitHub (RS-a2), because only a repository admin can change them.

## 1. What the repository already does

- **Actions pinned to commit SHAs**, with the version in a comment; Dependabot (`.github/dependabot.yml`) proposes updates weekly. `scripts/supply-chain.test.ts` fails the build on any action that isn't pinned, any workflow that doesn't start read-only, or any `pull_request_target`.
- **CODEOWNERS** (`.github/CODEOWNERS`) names the paths that need the owner's review: the build itself, database migrations, every Worker and the `/db/` proxy, sign-in, enrolment and consent, the back office's access checks and grants, and the module check. Nothing else is listed, so other green pull requests merge as before. The same test checks every listed path exists and every Worker is covered.
- Lockfile installs (`npm ci`), CodeQL and the Gitleaks secret scan already run on every pull request.

## 2. For the owner: a ruleset on `main`

Settings → Rules → Rulesets → New branch ruleset, target `main`:

1. **Restrict deletions** and **Block force pushes**.
2. **Require a pull request before merging**, with **Require review from Code Owners** ticked and 0 other approvals. Only pull requests touching a CODEOWNERS path then wait for you.
3. **Require status checks to pass**: *Lint, types, test, build*, *Content checks*, *Secret scan*, *Analyze (actions)*, *Analyze (javascript-typescript)*, *Analyze (python)* and *CodeQL*. Tick *Require branches to be up to date*.
4. **Require linear history** (squash merges only, as today).
5. Leave the bypass list empty, or add only yourself for emergencies.

Settings → Code security:

6. **Secret scanning** and **Push protection** on.
7. **Dependabot alerts** and **security updates** on.
8. **CodeQL**: keep the default setup.

## 3. How work changes

- Claude Code still merges its own green pull requests, except those touching a CODEOWNERS path. It says so in the pull request and waits for your approval.
- A migration, a Worker change or a sign-in change can no longer reach `main` without you.
