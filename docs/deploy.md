# Deploying Robots For All

The site is plain static files hosted on **Cloudflare Pages** (ADR-0002). GitHub Actions builds and publishes it (`.github/workflows/deploy.yml`):

| Event | Goes to | Lessons shown |
|---|---|---|
| Merge to `main` | Production (your domain) | Only `published` lessons that a person has reviewed |
| Pull request from this repo | A private preview URL | Drafts too, marked "Draft" |

Deployment stays switched off until the two secrets below exist; until then the workflow just leaves a notice.

## One-time setup (owner)

### 1. Cloudflare account
1. Sign up at dash.cloudflare.com (free plan) and turn on two-factor authentication.
2. Copy your **Account ID**: Account home → the **⋯** menu next to your account name → **Copy account ID**, or Compute → Workers & Pages, right-hand panel.

You don't need to create the Pages project: the first deploy creates `robot-for-all` automatically.

The GitHub repo is `robots-for-all` (renamed 2026-11-23). The Cloudflare Pages project, and so the address robot-for-all.pages.dev, keeps its old name until the site moves to the robotsforall domains; renaming it would create a new, empty site.

### 2. API token for GitHub
1. Profile icon (top right) → **Profile → API Tokens → Create Token → Create Custom Token → Get started**.
2. Name: `GitHub deploy`. Permissions: **Account → Cloudflare Pages → Edit**. Nothing else.
3. Account resources: **Include → your account**. Set an expiry (e.g. 12 months).
4. **Continue to summary → Create Token**, then copy it (shown once).

### 3. Add the secrets to GitHub
**github.com/Rashidish/robots-for-all → Settings → Secrets and variables → Actions → New repository secret**:
- `CLOUDFLARE_API_TOKEN`: the token from step 2
- `CLOUDFLARE_ACCOUNT_ID`: the Account ID from step 1

The next merge to `main` creates the project and publishes the site to `robot-for-all.pages.dev`.

### 4. The domains (decided 2026-11-23)
The whole site (lessons, code editor, on-screen micro:bit) lives on **one hostname: `robotsforall.org.za`**
(ADR-0002: Vodacom zero-rates by hostname). Every other address redirects to it permanently:

| Address | What it does |
|---|---|
| `robotsforall.org.za` | The site |
| `www.robotsforall.org.za` | Redirects to `robotsforall.org.za` |
| `robotsforall.co.za`, `www.robotsforall.co.za` | Redirect to `robotsforall.org.za` |
| `robotsforall.africa`, `www.robotsforall.africa` | Redirect to `robotsforall.org.za` |

Steps (Cloudflare dashboard; the GitHub token can't do these, by design):
1. At each registrar: registrar lock and two-factor on.
2. **Add the three domains to Cloudflare** (Websites → Add a domain → Free plan) and change each
   domain's nameservers at its registrar to the two Cloudflare gives you. Wait until Cloudflare shows
   the domain as **Active** (minutes to a day). For `.org.za` and `.co.za`, the registrar submits the
   change to ZADNA's registry; `.africa` the same through its registry.
3. **Connect the site:** Workers & Pages → `robot-for-all` → **Custom domains → Set up a custom domain** →
   `robotsforall.org.za`. Cloudflare adds the DNS record and HTTPS certificate itself. The project keeps
   its old name (renaming it would create a new, empty site); nobody sees it once the domain is on.
4. **Redirects:** for `www.robotsforall.org.za` and each of the other two domains (and their `www.`):
   add a proxied DNS record (`A` record, name `@` or `www`, IPv4 `192.0.2.1`, orange cloud on), then
   Rules → **Redirect Rules** → *Redirect from one domain to another* (or a custom rule: all incoming
   requests → dynamic `concat("https://robotsforall.org.za", http.request.uri.path)`, **301**, keep the
   query string). `192.0.2.1` is a placeholder address; the redirect answers before it is ever used.
5. **Tell the deploy checks:** github.com/Rashidish/robots-for-all → Settings → Secrets and variables →
   Actions → **Variables** → New repository variable `SITE_URL` = `https://robotsforall.org.za`. Until it
   is set, the checks after each merge use `robot-for-all.pages.dev`.
6. **Keep Cloudflare Web Analytics off** for `robotsforall.org.za` (Analytics & Logs → Web Analytics, and
   Workers & Pages → `robot-for-all` → Metrics). Cloudflare may switch it on when a domain is added; it
   injects a third-party script that CLAUDE.md forbids and our security policy blocks, which fails the
   checks after each merge (seen 2026-11-27).
7. Check: `https://robotsforall.org.za/` loads, installs as an app and works offline;
   `https://robotsforall.africa/code/` lands on `https://robotsforall.org.za/code/`.
8. Once live, apply for zero-rating of `robotsforall.org.za` via **Vodacom ConnectU** (then MTN, Telkom,
   Cell C). Everything the site loads already comes from this one hostname.

Learners who installed the app from `robot-for-all.pages.dev` keep that copy working; the new address is a
new install (browsers keep apps per address). Before the public launch, tell pilot users to open the new
address once.

### 5. The back office (ADR-0009, ADR-0010, ADR-0011)

The back office is a separate **Cloudflare Worker** (`robots-for-all-admin`) on
`admin.robotsforall.org.za`, behind **Cloudflare Access**. It is never part of the public site.
Do these once, in this order:

1. **Supabase:** create a project (free plan, the region nearest South Africa). *Done 2026-11-27: project `aiicpeiucosjywmumfgf`, region **Central EU (Frankfurt), eu-central-1**: data is stored outside South Africa, so the privacy page and the Information Officer record it (POPIA s72).* Turn on
   **Authentication → Multi-factor → TOTP**. Apply `packages/db/migrations/*.sql` in order and set
   up the first super admin and the vaulted break-glass account (`packages/db/README.md`).
2. **Cloudflare Access:** Zero Trust (free plan) → **Access → Applications → Add → Self-hosted**:
   domain `admin.robotsforall.org.za`, a policy that **allows only the admin email addresses**,
   login method **One-time PIN**. Copy the application's **AUD tag** and your **team name**
   (the `<team>` in `<team>.cloudflareaccess.com`).
3. **A deploy token for the Worker:** My Profile → API Tokens → Create Token → *Edit Cloudflare
   Workers* template; keep only this account and the `robotsforall.org.za` zone. Add it to GitHub
   as the secret **`CLOUDFLARE_ADMIN_API_TOKEN`** (separate from the Pages token, so each can do
   only its own job). If the first deploy says it can't attach the custom domain, add
   **Zone → DNS → Edit** for `robotsforall.org.za` to this token only.
4. **Worker secrets** (on your computer, once, from `apps/admin`; values never go into the repo):
   ```
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_ANON_KEY
   npx wrangler secret put ACCESS_TEAM
   npx wrangler secret put ACCESS_AUD
   ```
5. **Switch the deploy on:** GitHub → Settings → Secrets and variables → Actions → **Variables** →
   `ADMIN_DEPLOY` = `true`. The next push to `main` deploys the Worker, attaches the custom domain,
   creates its small KV store (`SESSION`) and checks that the live site refuses requests without
   Access.
6. **The GitHub App** (lets the back office open pull requests, e.g. new season dates):
   github.com → Settings → Developer settings → **GitHub Apps → New GitHub App**: name
   "Robots For All back office", no webhook, permissions **Contents: Read and write**,
   **Pull requests: Read and write** (Metadata: Read is automatic), "Only on this account".
   Create it, note the **App ID**, **Generate a private key**, then **Install App** on
   `Rashidish/robots-for-all` **only** and note the installation id (the number at the end of the
   installation's settings URL). GitHub gives the key as PKCS#1; convert it once on your computer
   and store it as a Worker secret, then delete the downloaded file:
   ```
   openssl pkcs8 -topk8 -nocrypt -in downloaded-key.pem -out app-key.pem
   npx wrangler secret put GITHUB_APP_ID
   npx wrangler secret put GITHUB_INSTALLATION_ID
   npx wrangler secret put GITHUB_APP_PRIVATE_KEY < app-key.pem
   ```
7. **Protect `main`** with **two** rulesets (repository → Settings → Rules → New branch ruleset,
   target `main`), because a bypass applies to a whole ruleset:
   - **"CI for everyone"**: require status checks to pass (the CI jobs), block force pushes and
     deletion; **bypass list empty**, so nobody, the App included, merges red.
   - **"A person approves"**: require a pull request with 1 approval; bypass list: **only the
     back-office App**. The back office still merges only its own status-only pull requests after
     a recorded decision and green CI (ADR-0012); everything else needs a person on GitHub.
   Give the App these permissions: Contents and Pull requests **Read and write**, Checks **Read**.
   Set its login as a Worker secret (it is the App's name in lower case with `[bot]`, e.g.
   `robots-for-all-back-office[bot]`): `npx wrangler secret put GITHUB_APP_LOGIN`.
8. **Drafts preview** (content review spec §6.2): pushes to `main` also deploy a copy with drafts
   to the Pages branch `drafts`. In Workers & Pages → `robot-for-all` → **Settings → General →
   Access policy: Enable for preview deployments** (this also covers pull request previews,
   which show drafts). Then add the custom domain `drafts.robotsforall.org.za` as a CNAME to
   `drafts.robot-for-all.pages.dev`, and add it to the same Cloudflare Access application as the
   back office.
8a. **The drafts wipe** (owner, 2026-12-17, after a drafts link reached people outside the
   team): the drafts preview is built with `WIPE_DEVICES=true` (`.github/workflows/deploy.yml`).
   Its `sw.js` is then a wipe worker (`apps/web/src/sw/wipe-template.js`): a device that opens
   the drafts preview again, online, takes it on its usual update check, deletes every page and
   file the site kept on it, and drops the service worker, so the next page comes fresh from the
   network (and a page that is no longer built, such as `/caps/` while `caps_page` is off, is
   gone). `/sw.js` also sends `Clear-Site-Data: "cache"`. Learners' own saved work is not
   touched, and the live site is never wiped (the build refuses `WIPE_DEVICES` with
   `SHOW_DRAFTS=false`). **Order:** leave the wipe running for a few days, *then* switch on the
   Access policy in step 8; once Access is on, an old device can no longer fetch the wipe, so it
   only keeps what it already had. With Access on, remove the `WIPE_DEVICES` line so reviewers
   get offline pages again. Nothing can remove copies, prints or screenshots already taken, or
   reach a device that stays offline.
8b. **The security scan of the drafts site** (resilience and security RS-h1, RS-30):
   `.github/workflows/zap.yml` runs an OWASP ZAP baseline scan (passive only) of
   `drafts.robot-for-all.pages.dev` after each deploy of `main` and on Mondays. Its summary is on
   the run's page and the report is kept 90 days. Once Access protects the drafts site (step 8),
   the scan can't get in: in Zero Trust, **Access → Service Auth → Create Service Token**
   (`zap-scan`, 1 year), add a **Service Auth** policy for it to the drafts application, and
   save the token as the repository secrets `ZAP_ACCESS_CLIENT_ID` and
   `ZAP_ACCESS_CLIENT_SECRET`. Until then the run skips with a notice. A new high-risk finding
   fails the run: tell the builder, or accept it in `.zap/rules.tsv` with a reason and a date.
8c. **The drafts key** (sample events, event builder EVENTS-VIDEO, migration 0292): sample events
   such as the *Rhino Patrol Challenge* are seen only on the drafts preview. The drafts site's
   `/db/` function adds a secret marker to every request and the database shows sample events
   only when the marker matches; the live site never sends it, and a browser can't add it.
   1. Make a random key of at least 32 characters, e.g. `openssl rand -base64 36`.
   2. In Workers & Pages → `robot-for-all` → **Settings → Variables and Secrets**, choose the
      **Preview** environment (never Production) and add the secret `DRAFTS_SITE_KEY` with the key.
      The Preview environment covers every non-production branch, so any other preview
      deployment also gets the key; keep those behind Access as well.
   3. Redeploy the drafts branch (re-run the latest Deploy run) so the function picks it up.
   4. In the back office, **Competitions → Sample event**, paste the same key and save. Only its
      fingerprint is kept. Then *Make the sample event*, and *Remove* it after filming.
   To change the key, repeat steps 1 to 4. Until both are set, nobody sees sample events.
9. **Sign in:** open `admin.robotsforall.org.za`, pass Access with the emailed PIN, sign in with
   your Supabase account and set up your authenticator app.
10. **SACE reviewer and report** (teacher PD TPD-5b): to give SACE's reviewer an account, add
   their email to the Access policy, invite them in Supabase and give them only the **SACE
   reviewer** role. The SACE report asks the certificate service at `CERT_URL` (default
   `https://robotsforall.org.za`) with the PD manager's own session; if the back office can't reach
   it on the live site, add a service binding from `robots-for-all-admin` to
   `robots-for-all-cert` (people check B103).

11. **The funders register's weekly read** (funders register FR-b2c1, §12a; migration 0528): every
   Monday at 03:00 SAST the back office's cron reads the funder feeds, pages and the funding inbox
   as the database role `fr_collector`, which can only run the `fr_run_` wrappers (it adds cards to
   check, nothing else). Until its key is set the cron does nothing and *Capacity* shows the run as
   never ran.
   1. In Supabase, **Project Settings → JWT Keys**, copy the legacy JWT secret (the one the sign-in
      service holds, ADR-0013). On your own machine only, make a token for the role, for example
      with Node: `node -e "const c=require('node:crypto');const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');const h=b({alg:'HS256',typ:'JWT'}),p=b({role:'fr_collector',iss:'supabase',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+5*365*24*3600});console.log(h+'.'+p+'.'+c.createHmac('sha256',process.env.JWT_SECRET).update(h+'.'+p).digest('base64url'))"`
      with `JWT_SECRET` set in that shell. Never paste the secret or the token anywhere else.
   2. From `apps/admin`: `npx wrangler secret put FUNDERS_RUN_KEY` and paste the token.
   3. The next Monday, *Capacity → Scheduled jobs* shows when the weekly read last ran (a warning
      after eight days without one), and the audit log has a `funders.weekly_read` row with its
      counts.
   If the JWT secret is ever changed (or Supabase moves the project to its newer signing keys),
   make the token again. To stop the run, delete the secret (`npx wrangler secret delete
   FUNDERS_RUN_KEY`).

12. **The open designs finder on its own** (open designs OD-b3, OD-15; migration 0533): every day
   at 04:00 SAST the back office's cron asks the database whether a finder run is due (the legal
   switch `open_designs_finder` on, and no run, a person's or its own, in the last 30 days) and, if
   so, runs it as the database role `od_finder`, which can only run the `od_run_` wrappers (it adds
   candidate cards and recheck results, nothing else). Until its key is set the cron does nothing
   and *Capacity* shows the check as never checked.
   1. Make a token as in step 11.1, with `role:'od_finder'` in place of `role:'fr_collector'`.
      Never paste the secret or the token anywhere else.
   2. From `apps/admin`: `npx wrangler secret put OPEN_DESIGNS_RUN_KEY` and paste the token. The
      run reads the library's designs through the GitHub App secrets the back office already has.
   3. The next morning, *Capacity → Scheduled jobs* shows when the finder last checked (a warning
      after two days without one). After a run, the audit log has an
      `opendesigns.finder_scheduled` row with its counts, and *Open designs: finder* shows the run.
   If a run stops halfway (a site or GitHub not answering), the next is 30 days later; an owner can
   run it sooner from *Open designs: finder*. To stop the run, delete the secret (`npx wrangler
   secret delete OPEN_DESIGNS_RUN_KEY`) or switch `open_designs_finder` off.

Without `ACCESS_TEAM` and `ACCESS_AUD` the app refuses every request, and without the Supabase
secrets it shows an error: it never opens by accident.

### 6. Accounts (M5, ADR-0017)
Accounts stay off until the site switch **accounts** is on (back office → Site). Before switching it on:
1. In Cloudflare → **Workers & Pages → robot-for-all → Settings → Variables and secrets**, add for Production and Preview:
   - `SUPABASE_URL`: the project URL from Supabase → Settings → API (the same project as the back office);
   - `SUPABASE_ANON_KEY` (as a **secret**): the project's public "anon" key from the same page. The service key is never used here.
2. In Supabase → **Authentication → Providers → Email**: email sign-in on, "Confirm email" on; **Email templates → Magic Link**: show the `{{ .Token }}` code (our sign-in page asks for the code, not a link).
3. Apply the M5 migrations, `0010_teach.sql` onwards, in order (packages/db/README.md).
4. Update the privacy page for M5 (M5 spec §7.1) before switching **accounts** on.
5. Give the **Data protection officer** role (back office → People) to whoever confirms deletions (the Information Officer, or someone they name). Only that role sees Privacy → Due for deletion.
6. **Sign-in emails through our own mailbox** (EMAIL-AUTH, owner 2026-12-27): Supabase's built-in email is
   for testing and sends only a few emails an hour, too few for sign-in codes. Once the Supabase dashboard is
   back:
   - In the mailbox host's cPanel, create the mailbox `noreply@robotsforall.org.za` (or an alias that can
     send) and note its password.
   - In Supabase → **Authentication → Emails → SMTP settings**, switch **Enable custom SMTP** on: host
     `cp58.domains.co.za` (the host's own name, with a valid certificate, as in §11), port `465`, username
     and sender address `noreply@robotsforall.org.za`, sender name `Robots For All`, and its password.
     The password lives in Supabase only: never in the repo, a Worker or a message.
   - In **Authentication → Rate limits**, raise *emails sent per hour* to fit the mailbox's hourly limit
     (§11 step 2), less what the messaging service sends (`EMAIL_HOURLY_LIMIT`), so the two together stay
     under the host's limit.
   - SPF must cover `cp58.domains.co.za` (§11 step 1), or sign-in emails land in spam.
   - **Test:** sign in on the site with an address of your own; the code should arrive within a minute
     from *Robots For All <noreply@robotsforall.org.za>*, not in spam (people check B654 in
     `docs/test-plan.md`).

7. **The registered cookie** (access tiers AP-a3b, ADR-0032): in the same **Variables and secrets**, add
   for Production and Preview the **secret** `REGISTERED_COOKIE_KEY`, at least 32 random characters
   (`openssl rand -base64 48`), a different one for each. `/db/` then gives a signed-in phone the cookie
   `rfa_reg`, which says only "registered" (no name, no account) and lets the library pages past the
   tries through once the server's check is on (AP-a3b2). Without it no cookie is made. Changing the key
   signs everyone's phone out of the cookie, never out of their account: the next signed-in call gives it
   back. With the key set and the site switch **access_tiers** on, the server refuses library pages past
   the tries to phones without the cookie (AP-a3b2): set the key first, then the switch. Each request to
   a library with a locked page is then a Function call (free plan: 100,000 a day).

`/db/` answers 503 until step 1 is done, so nothing breaks before then.

### 7. The certificate service and the name key (M5, ADR-0015)
A small **Cloudflare Worker** (`robots-for-all-cert`, `apps/cert`) answers `robotsforall.org.za/cert/*`.
It is the only thing that holds the **name key**: it locks (encrypts) the names parents give for
certificates and unlocks them only for a certificate, a badge, or a class's teacher who taps
**Show names**. Until it is set up, `/cert/` does not answer and the name form says it could not save.
Do these once, in this order:

1. **Make the key** on your own computer (never on a shared one), and keep the output only in the vault:
   ```
   node -e "console.log(JSON.stringify({ 1: require('crypto').randomBytes(32).toString('base64') }))"
   ```
   It prints something like `{"1":"q3…="}`. That whole line is the key.
2. **Vault it, twice:** save the line in your password-manager vault (item "Robots For All name key v1"),
   and give a sealed printed copy to a second trusted person. **If every copy is lost, the names can't be
   recovered** and parents would have to add them again.
3. **Worker secrets** (from `apps/cert`; you paste each value when asked):
   ```
   npx wrangler secret put NAME_KEYS
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_ANON_KEY
   npx wrangler secret put SUPABASE_SERVICE_KEY
   ```
   `SUPABASE_SERVICE_KEY` is the project's **service_role** key (Supabase → Settings → API). It lives only
   here, never in the Pages project, the back office or the repository. Then clear the key from your
   clipboard and your terminal history.
4. **Deploy token:** reuse `CLOUDFLARE_ADMIN_API_TOKEN` (it can edit Workers on this zone).
5. **Switch the deploy on:** GitHub → Settings → Secrets and variables → Actions → **Variables** →
   `CERT_DEPLOY` = `true`. The next push to `main` deploys the Worker on its route and checks that
   `/cert/` refuses a request without a sign-in.

**A new key each year** (or at once if a leak is suspected):
1. Make key 2 the same way and vault it (item "Robots For All name key v2", and a sealed copy).
2. Set `NAME_KEYS` to both, `{"1":"…old…","2":"…new…"}` (`npx wrangler secret put NAME_KEYS`), and
   `NAME_KEY_CURRENT` to `2` in `apps/cert/wrangler.jsonc` (a pull request; it deploys on merge).
   New names use key 2 at once; old ones still unlock with key 1.
3. The **daily job** locks every older value again with key 2: names, parents' emails and the secrets
   of waiting enrolment links, up to 5,000 a night (migration 0027). Watch back office
   **Privacy → Name key**: it shows how many values each key version still holds.
4. When key 1 shows 0 (or is gone from the table), set `NAME_KEYS` to `{"2":"…new…"}` only, then
   destroy key 1's vault copies. If a value can't be opened, it stays on key 1; never remove a key
   that still holds values, or those names are lost.

Logs are switched off for this Worker (`observability` false), so no request, error or name is kept.

**Email to parents** (school and club enrolment, M5 FR-5a; EMAIL-CERT, owner 2026-12-27): enrolment
confirmations and reminders, dormancy and deletion warnings, badge notices and the weekly privacy notice go
out through the messaging service's mailbox (`cp58.domains.co.za:465` from `info@robotsforall.org.za`,
§11), so the SMTP password and the hourly limit stay in one place and no new provider is needed. This
service seals each email with a key only it and the messaging service hold and adds it to the database's
service mail queue (migration 0535); the messaging service sends it on its next run (within five minutes,
inside the hourly limit) and deletes it. The database never holds an address or a link it can read; an
email not sent in 14 days is deleted. Until the key is set, the service refuses school enrolments and keeps
nothing; parents can still enrol with the class link.
1. Make the key once: `openssl rand -base64 32`.
2. Set the **same value** on both Workers (vault it with the name key):
   ```
   cd apps/cert   && npx wrangler secret put MAIL_QUEUE_KEY
   cd apps/notify && npx wrangler secret put MAIL_QUEUE_KEY
   ```
3. Emails wait in the queue until the messaging service is deployed and its mailbox password is set (§11).
   A new key makes the waiting emails unreadable: they are skipped and deleted after 14 days, so change it
   only when the queue is empty (or a leak is suspected).

**The daily job** runs on this Worker every day at 03:17 South African time (Cron Trigger in `apps/cert/wrangler.jsonc`): it expires and reminds waiting school enrolments, sends dormancy warnings, runs the deletion steps (due, lock, delete; M5 spec §7.5) and emails the back office every 7 days while accounts wait. Set where that notice goes: `npx wrangler secret put PRIVACY_NOTICE_EMAIL` (the Information Officer's address). The deletion steps run even before email is set up.

### 8. The learner sign-in service (M5, ADR-0013)
A small **Cloudflare Worker** (`robots-for-all-signin`, `apps/signin`) answers `robotsforall.org.za/signin/*`.
Learners sign in with the class code, their nickname and four secret pictures; it gives each a 30-day
session on that phone. It is the only thing that holds Supabase's **JWT secret**, which can create any
session, so treat it like the name key. Do these once:

1. **Worker secrets** (from `apps/signin`):
   ```
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_SERVICE_KEY
   npx wrangler secret put SUPABASE_JWT_SECRET
   npx wrangler secret put SUPABASE_ANON_KEY
   ```
   `SUPABASE_ANON_KEY` (the public key) lets "Learn as <child>" ask the database as the parent.
   `SUPABASE_JWT_SECRET` is in Supabase → Settings → API → JWT Settings ("JWT Secret", the HS256 secret
   that also signs the anon and service keys). Vault a copy with the name key.
2. **Switch the deploy on:** GitHub → Settings → Secrets and variables → Actions → **Variables** →
   `SIGNIN_DEPLOY` = `true`. It uses the same `CLOUDFLARE_ADMIN_API_TOKEN`. The deploy checks that the
   live service refuses a bad request.

Rate limits (30 tries a minute per address, 100 per class) come from Workers rate limiting; 5 wrong
PINs lock a learner for 5 minutes in the database. Logs are off.

**If the JWT secret leaks:** roll it in Supabase (this also changes the anon and service keys), then
update the secrets here, in the certificate service and in the Pages project. Every learner then signs
in again.

### 9. The AI helper (M6, ADR-0018)
A small **Cloudflare Worker** (`robots-for-all-helper`, `apps/helper`) answers `robotsforall.org.za/helper/*`.
It is the only thing that holds AI provider keys. It answers signed-in adults, and children on lesson pages
when their parent allows it; it stores no question or answer text. It starts **off**: nothing is asked until
the owner switches it on in the back office (**AI helper**, `/helper/`), where the limits, budget,
models and instruction versions are set too; the Site switch "AI helper panel" shows the panel. Do these once:

1. **An Anthropic API key** (console.anthropic.com → API keys), in a workspace with a monthly spend limit
   a little above the helper's budget. Vault a copy with the other keys.
2. **Check the provider** against `apps/helper/providers/README.md` with the Information Officer (what the
   provider keeps, where, for how long).
3. **Run the safety test set** against the model, from your own computer (a few cents):
   ```
   ANTHROPIC_API_KEY=... npm run helper-safety -- claude-haiku-5-5
   ```
   Every question must pass. Paste the summary into the checklist entry.
4. **Worker secrets** (from `apps/helper`):
   ```
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_ANON_KEY
   npx wrangler secret put SUPABASE_SERVICE_KEY
   npx wrangler secret put ANTHROPIC_API_KEY
   ```
5. **Switch the deploy on:** GitHub → Settings → Secrets and variables → Actions → **Variables** →
   `HELPER_DEPLOY` = `true`. The deploy checks that the live service refuses a request without a sign-in.
6. **Budget notices:** `npx wrangler secret put HELPER_NOTICE_EMAIL` (your address) and, once an email
   provider is chosen, `EMAIL_PROVIDER` and its key (the certificate service now sends through the
   messaging service's mailbox, §7; the helper's notices are not moved yet).
7. **The project library's AI judge** (project library PL-a2): make one long random secret
   (`openssl rand -hex 32`) and put it on both the helper and the files service as `JUDGE_KEY`
   (`npx wrangler secret put JUDGE_KEY` from `apps/helper` and from `apps/files`). Every five minutes
   the helper takes shares waiting to be judged and asks the files service for that run's photos and
   program; without the key on both, shares simply wait. Nothing is published until an owner switches
   auto-publishing on in the back office, which needs a passed calibration first.

**The daily job** runs at 04:43 South African time: it deletes per-person usage older than 31 days,
emails you at 80% and 100% of the month's questions or budget, and drafts the Common questions for
up to 10 lessons and languages that need them (new, changed, or with an answer hidden by three 👎).
While the helper is switched off or the budget is spent it drafts nothing.

`ZAR_PER_USD` in `apps/helper/wrangler.jsonc` turns token prices into rand for the budget; change it by
pull request when the rand moves a lot. The per-address limit (10 a minute) comes from Workers rate
limiting; the daily, class and monthly caps live in the database. Logs are off.

**If the key leaks:** revoke it in the Anthropic console, make a new one and put it here
(`npx wrangler secret put ANTHROPIC_API_KEY`); nothing else holds it.

### 10. The competition service (competitions CPT-2, ADR-0025)
A small **Cloudflare Worker** (`robots-for-all-compete`, `apps/compete`) answers `robotsforall.org.za/compete/*`.
It replays every simulator entry in the simulator engine and is the only place a competition score is
written; it holds Supabase's service key and no other secret. Do these once:

1. **Worker secrets** (from `apps/compete`):
   ```
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_ANON_KEY
   npx wrangler secret put SUPABASE_SERVICE_KEY
   ```
2. **Switch the deploy on:** GitHub → Settings → Secrets and variables → Actions → **Variables** →
   `COMPETE_DEPLOY` = `true`. It uses the same `CLOUDFLARE_ADMIN_API_TOKEN`. The deploy checks that the
   live service refuses an entry without a sign-in.

The per-address limit (20 entries a minute, a class on one connection) comes from Workers rate limiting;
the window, attempts and who may enter are checked by the database. Logs are off. Worlds and seasons
are bundled into the Worker when it is deployed, so a new or changed world needs a deploy from main
(any merge does it).

**Reruns (competitions CP-5a, CP-5b; CPT-2b).** The deploy also bundles the on-screen micro:bit's
firmware (`scripts/compete-firmware.mjs`, about 240 KB compressed with the Worker) so the service can
rerun each entry's program after answering. A rerun needs far more than the free plan's 10 ms of
processing, so it waits for an owner's choice:

3. **Owner action (US$5 a month):** Cloudflare dashboard → Workers & Pages → **Plans** → Workers Paid.
4. Then, in the back office, **Competition reruns** → *On the competition service* → Save (audited).

Until then the switch stays on *the organiser's device*: the organiser's phone reruns what waits when
they open the competition (a Web Worker; its script is allowed WebAssembly in `_headers`). With the
service on, an entry it can't finish within its limits (a paid Worker has 30 s of processing per
request) is offered to the organiser's device too. Nothing else changes in this section.

### 11. The parent messaging service (parent engagement PE-c, ADR-0021)
A **Cloudflare Worker** (`robots-for-all-notify`, `apps/notify`) answers `robotsforall.org.za/notify/*`
and sends the parents' queued messages every five minutes. It is the only holder of the message
providers' keys. WhatsApp goes through Meta's Cloud API only (never an unofficial client). Do these once:

1. **Meta app and test number (PE-8b):** in Meta for Developers, create a Business app with WhatsApp.
   Meta gives a free test business number. Add up to five verified recipients (the owner, a teacher,
   three pilot parents). Create a **system user** with a permanent token (never the 24-hour token from
   the setup screen). Submit the template `weekly_question` (category marketing, English first): body
   with two values, the question and the link; three quick-reply buttons *We did it*, *Not yet*, *Help*.
   In the back office, **Message templates**: enter the wording and the name `weekly_question`, have
   someone else approve it, and enter Meta's answer once it is approved.
2. **Settings** in `apps/notify/wrangler.jsonc`: `WHATSAPP_PHONE_ID` (the test number's id),
   `WHATSAPP_TEST_RECIPIENTS` (the verified numbers, `+27…`, comma-separated). Then switch WhatsApp on, with a
   message cap and budget, in the back office: **Communications** (every channel starts off).
   Moving to the real number later changes `WHATSAPP_PHONE_ID` and empties `WHATSAPP_TEST_RECIPIENTS`.
3. **Worker secrets** (from `apps/notify`):
   ```
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_SERVICE_KEY
   npx wrangler secret put WHATSAPP_TOKEN
   npx wrangler secret put WHATSAPP_APP_SECRET
   npx wrangler secret put WHATSAPP_VERIFY_TOKEN
   ```
4. **Webhook:** in the Meta app, set the callback URL `https://robotsforall.org.za/notify/whatsapp`, the
   same verify token, and subscribe to `messages`.
4b. **Critical alerts on WhatsApp (resilience and security RS-g3b1, RS-23):** submit two templates
   in English. `admin_alert` (category utility), body with one value, the alert line, for example
   *Robots For All critical alert: {{1}}. Acknowledge it in the back office.* (no link; the line
   names the figure and how much, never a person); and `admin_code` (category authentication, with
   a copy-code button), which sends the six-digit code that verifies an owner's phone. Once Meta
   approves them, set `WHATSAPP_ADMIN_ALERT_TEMPLATE` and `WHATSAPP_ADMIN_CODE_TEMPLATE` in
   `apps/notify/wrangler.jsonc` to their names; until then nothing is sent. Each owner then enters
   their own number under **Capacity → Your phone for critical alerts** and types the code. These
   messages are owners' alerts, not parent messages: they don't count against the WhatsApp cap.
   While on the test number, an owner's phone must be one of `WHATSAPP_TEST_RECIPIENTS`.
4c. **Critical alerts by SMS (RS-g3b2; BulkSMS, owner 2026-12-30):** for owners without WhatsApp.
   Open a BulkSMS account (bulksms.com) in the organisation's name, sign the operator agreement,
   buy credits, and under **Settings → API Tokens** make a token *Robots For All alerts*. Set it as
   two Worker secrets, `wrangler secret put BULKSMS_TOKEN_ID` and `wrangler secret put
   BULKSMS_TOKEN_SECRET`, then set `SMS_PROVIDER` to `bulksms` in `apps/notify/wrangler.jsonc`.
   Until all three are set nothing goes by SMS. An owner chooses **By SMS** under **Capacity → Your
   phone for critical alerts**; the six-digit code and the alerts then come by SMS (the same one
   line, no link, nothing personal). Parents' weekly questions don't use SMS yet (PE-9).
5. **Switch the deploy on:** GitHub Actions variable `NOTIFY_DEPLOY` = `true`. The deploy checks that the
   live webhook refuses an unsigned delivery.
6. **Alert intake (resilience and security RS-g4a, RS-27):** Cloudflare's own notifications reach the
   owners through this Worker, with no mailbox in between.
   - Email comes in on **`robotsforall.co.za`** (EMAIL-ROUTE, owner 2026-12-27): a redirect-only domain
     with no mailboxes, already onboarded to Cloudflare **Email → Email Routing** (Cloudflare added its
     MX and SPF records; the web redirect to `robotsforall.org.za` is unchanged). Email Routing is never
     switched on for `robotsforall.org.za` itself: its mail stays with Domains.co.za. Add a
     **destination address** for the owners' mailbox and verify it.
   - **Routing rules, once `robots-for-all-notify` is deployed** (step 5), each *Send to a Worker* →
     `robots-for-all-notify`:

     | Address | For |
     |---|---|
     | `alerts@robotsforall.co.za` | Cloudflare's alert emails (this step) |
     | `security@robotsforall.co.za` | the copy of each security report (step 8) |
     | `funding@robotsforall.co.za` | funder newsletters (step 9) |
     | `outbox@robotsforall.co.za` | replies to Outbox emails, which go to `outbox+<token>@robotsforall.co.za` (step 13) |

     In Email Routing's **Settings**, switch **subaddressing** on, so `outbox+<token>@` and
     `funding+<tag>@` reach their rule. Set the **catch-all** to *Drop*: everything else is thrown away.
   - In `apps/notify/wrangler.jsonc` `vars`, set `ALERTS_FORWARD_TO` to that verified address (every
     email is copied there, so a failure still leaves a trace). `ALERT_SENDERS` defaults to
     `notify.cloudflare.com`; add another domain only for a provider whose alerts you also want.
   - In **Notifications**, send every alert you want (Workers errors and limits, DDoS, Pages builds,
     Access, billing, health checks) to `alerts@robotsforall.co.za`. Send a test notification:
     it should appear on the back office's **Capacity** under *Alert emails from Cloudflare* within a minute.
   - The Worker accepts only mail whose DKIM and SPF passed for a listed sender domain (from the
     `Authentication-Results` header Cloudflare's mail servers add). If the test is refused, check that
     header in the forwarded copy's source and tell the builder: the check is in `apps/notify/src/intake.ts`.
   - **Webhooks (RS-g4b1), where a notification offers them:** make a long random secret and set it with
     `npx wrangler secret put ALERT_WEBHOOK_SECRET` (from `apps/notify`). In **Notifications →
     Destinations → Webhooks**, add `https://robotsforall.org.za/notify/alerts/webhook` with that secret,
     then add the webhook to the notifications that offer it, keeping the email too (it is the backup).
     Cloudflare's test message shows on **Capacity** as an alert we could not read: that is expected.
     Until the secret is set the address answers *not found*.
7. **Telemetry from Cloudflare (resilience and security RS-g2b, RS-5):** every five minutes the
   Worker reads the site's and Workers' figures (requests, bandwidth, firewall events, Worker errors and
   CPU time, and the day's Workers and Pages Function calls against the free plan's 100,000, with a
   warning at 80%: migration 0576, ADR-0032) for the back office's **Capacity**. Until these are set the job is skipped and Capacity
   shows *telemetry* as never run.
   - In Cloudflare, **My Profile → API Tokens → Create Token → Custom token** with only **Account →
     Account Analytics → Read** and **Zone → Analytics → Read** for `robotsforall.org.za`. Nothing else.
   - Then, in `apps/notify`:
     ```
     npx wrangler secret put CLOUDFLARE_API_TOKEN
     npx wrangler secret put CLOUDFLARE_ACCOUNT_ID
     npx wrangler secret put CLOUDFLARE_ZONE_ID
     ```
     (the account id and zone id are on the domain's **Overview** page, under *API*).
   - Within ten minutes, Capacity's *telemetry* heartbeat should show a time and the Cloudflare figures a
     value. If not, tell the builder: the query is in `apps/notify/src/cloudflare.ts`.
8. **Security reports (resilience and security RS-h2, RS-31):** `/.well-known/security.txt` and the
   `/security/` page tell people to write to `security@robotsforall.org.za`.
   - Create that mailbox with Domains.co.za (the main domain's mail stays there) and read it, or make it
     an alias of the owners' mailbox. Reply to each report within 5 working days.
   - Optional, so the back office shows that a report is waiting: in the mailbox, forward a copy of
     every message to `security@robotsforall.co.za`, and in Email Routing add the rule
     `security@robotsforall.co.za` → *Send to a Worker* → `robots-for-all-notify`. The Worker
     keeps nothing of the report (no sender, no subject) and records a critical alert, *A security
     problem was reported*, on **Capacity**. It does not forward it again: the report is already in the
     mailbox.
   - `security.txt` expires on 1 December 2027; a test fails 30 days before. Move the date on by a year
     then (at most 366 days ahead).
9. **The funding inbox (funders register FR-b2b, FR-13):** funder newsletters for the partners and
   funders register.
   - In Email Routing add the rule `funding@robotsforall.co.za` → *Send to a Worker* →
     `robots-for-all-notify`.
   - Subscribe to funders' newsletters with that address directly, not through a mailbox that forwards:
     a forwarded mail fails SPF and is refused.
   - In the back office, **Funder feeds and pages → The funding inbox**, list each newsletter's sender
     domain. Mail from anyone else is refused unread. *Read now* reads the waiting mail with the feeds.
   - If a listed newsletter is refused, check its `Authentication-Results` header (DKIM must pass for the
     sender's domain or a parent of it, and SPF must pass) and tell the builder: the check is in
     `apps/notify/src/inbox.ts`.
10. **Adults' sign-in codes on WhatsApp (access and profile AP-b4a):** Supabase makes and checks the
    code; this Worker only delivers it.
    - In the Meta app, submit an **Authentication** template (category *Authentication*, with the
      *Copy code* button and Meta's own wording) and wait for approval. Set its name in
      `WHATSAPP_AUTH_TEMPLATE` (and `WHATSAPP_AUTH_LANGUAGES`) in `apps/notify/wrangler.jsonc`.
    - In Supabase, **Authentication → Providers → Phone**: switch phone sign-in on, any SMS provider
      left unset, the code's length 6 and expiry 10 minutes.
    - In Supabase, **Authentication → Hooks → Send SMS hook**: type HTTPS, URL
      `https://robotsforall.org.za/notify/auth/code`, then *Generate secret* and set it with
      `npx wrangler secret put AUTH_HOOK_SECRET` (from `apps/notify`), the whole `v1,whsec_…` value.
    - Last, in the back office: **Site settings** → *whatsapp_code* on, so the account page offers it.
      Until phone sign-in, the hook and the template are all set nothing can be sent; the Worker also
      asks the database before every code (off with the accounts module or its `accounts.whatsapp_code`
      sub-switch), and at most 5 codes an hour and 10 a day go to one number.
11. **Dormancy warnings for adults with only a phone number (access and profile AP-b4b1):** an adult who
    registered with a WhatsApp code and no email gets the 10- and 11-month warnings on WhatsApp (others
    get them by email from the certificate service). Without this step their accounts are deleted at
    12 months with no warning, so do it before switching *whatsapp_code* on.
    - In the Meta app, submit a **Utility** template in English with two parameters and wait for
      approval. Suggested wording: "Nobody has signed in to your Robots For All account for {{1}}
      months. The account will be deleted after 12 months without a sign-in, with any child's profile
      that is not in a class. To keep it, just sign in: {{2}}"
    - Set its name in `WHATSAPP_ACCOUNT_DORMANT_TEMPLATE` in `apps/notify/wrangler.jsonc` and deploy.
      The service checks once a day; each warning is counted only once Meta accepted it.
12. **Keep-or-delete for parents with only a phone number (access and profile AP-b4b2a):** when a
    foundation's agreement ends, a parent who registered with a WhatsApp code and no email is asked on
    WhatsApp to keep or delete the child's profile (others get the email with a one-time link from the
    certificate service). Without this step they see the question only in the app.
    - In the Meta app, submit a **Utility** template in English with two parameters and wait for
      approval. Suggested wording: "Our agreement with {{1}} has ended. Please choose whether to keep
      your child's profile with Robots For All (lessons, badges and certificates) or delete it. Sign in
      and open Children on your account page: {{2}}"
    - Set its name in `WHATSAPP_FOUNDATION_EXIT_TEMPLATE` in `apps/notify/wrangler.jsonc` and deploy.
      The service checks once a day: the first message at once, reminders at 30, 40 and 50 days while
      nobody has answered, each counted only once Meta accepted it.
13. **Replies to Outbox emails (outbox OB-5, OB-5b; EMAIL-ROUTE):** once the `outbox@` rule in step 6 is
    in and subaddressing is on, open the back office's **Outbox → Settings** and set the reply domain to
    `robotsforall.co.za`. Each email sent from then on has `Reply-To: outbox+<its token>@robotsforall.co.za`,
    and the reply is filed against it; mail to the bare `outbox@` is *Unmatched*. The setting takes
    `robotsforall.co.za` or a subdomain of it (or of `robotsforall.org.za`), never `robotsforall.org.za`
    itself. Left empty, replies go to the sender address (`info@robotsforall.org.za`).

Every day at 17:00 (South African time) the service also writes the weekly questions (parent engagement
PE-d) from the site's `/home-questions.json`, so it needs the site deployed first. Nothing is sent between
19:00 and 07:00.

**Email through the owner's mailbox host** (ADR-0021, `apps/notify/src/email.ts`): the service's own
emails (the district's agreement, alerts to owners, newsletters, sponsors, enquiries, staff, Build together
reports and the rest) go by SMTP from a mailbox on our domain. Until the password below is set, nothing is
sent and every email stays queued for the next run.

The settings are already in `apps/notify/wrangler.jsonc` (owner, 2026-12-27): the owner's existing mailbox
`info@robotsforall.org.za` at Domains.co.za, where replies to Outbox emails also come back.

| Setting | Value | Why |
|---|---|---|
| `EMAIL_SMTP_HOST` | `cp58.domains.co.za` | The host's own name from cPanel's *Connect Devices*; it has a valid certificate. `mail.robotsforall.org.za` has only a self-signed one, which the Worker's TLS check refuses. |
| `EMAIL_SMTP_PORT` | `465` | TLS from the start (port 25 is closed on Workers; 587 with STARTTLS also works) |
| `EMAIL_FROM` | `info@robotsforall.org.za` | The sender, and the login name (`EMAIL_SMTP_USER` stays empty) |
| `EMAIL_FROM_NAME` | `Robots For All` | |
| `EMAIL_HOURLY_LIMIT` | `60` | Until the owner reads the host's real limit in cPanel; then change it here |

DNS is already on Cloudflare: MX `mx1.tld-mx.com`, SPF, DKIM `default._domainkey`, and DMARC `p=none`
reporting to `dmarc@`.

The owner's steps, in this order:
1. **Check the SPF record covers the sending server.** Today it is
   `v=spf1 +a:mail.robotsforall.org.za +mx include:…`, which names `mail.robotsforall.org.za` and the MX,
   not `cp58.domains.co.za` itself. Check it now, and again after step 4: if the first test email's
   `Authentication-Results` header shows SPF failed, add the host's include (as Domains.co.za gives it)
   or `a:cp58.domains.co.za` to the record in Cloudflare DNS, before the `include:` parts.
2. **Read the host's hourly limit** in cPanel and, if it isn't 60, change `EMAIL_HOURLY_LIMIT` in
   `apps/notify/wrangler.jsonc`.
3. **When the messaging service is switched on** (`NOTIFY_DEPLOY`, which also waits for the Supabase
   service key, step 3 above), set the password as a secret (from `apps/notify`):
   `npx wrangler secret put EMAIL_SMTP_PASSWORD` (the mailbox's password, never written in the repo).
   For parents' emails (EMAIL-b), also a random secret that signs their answer and unsubscribe links:
   `openssl rand -base64 32 | npx wrangler secret put EMAIL_LINK_SECRET` (changing it breaks the links in
   emails already sent; without it parents' emails fall back to their next channel).
4. **Test it.** On staging, send a test issue of the newsletter to yourself, then ask a district agreement for a test
   school with your own address (people checks B612, B613 and B616 in `docs/test-plan.md`).

Each run sends at most a twelfth of the hourly limit (the rest wait five minutes), over one session; the
daily 17:00 run sends none itself, as a five-minute run starts in the same minute. An address the server
refuses for good is skipped; a login refused or a server not answering stops email for that run only.
Nothing about the emails is logged. A bulk sending service can replace this later if the limit is too low.

A parent's email over the run's share of the limit stays queued for the next run; with many parents on email
the weekly questions may take a few runs to go out. SMS is not set up until the owner chooses a provider
(ADR-0021); its messages fall back to the parent's next channel, then the in-app inbox. Logs are off: they
would hold numbers.

### 12. The files service (submissions S1, ADR-0023)
A small **Cloudflare Worker** (`robots-for-all-files`, `apps/files`) answers `robotsforall.org.za/files/*`.
It is the only holder of the **R2 bucket** where learners' code and photos are kept. The database decides who
may upload or see each file; the Worker checks each file (size, kind, no EXIF on photos) and serves it only
through a signed link that works for 10 minutes. Do these once:

1. **The bucket:** Cloudflare dashboard → R2 → Create bucket `robots-for-all-evidence` (location: Africa, or
   automatic). Leave **public access off** and add no custom domain: files are served only by the Worker.
2. **Worker secrets** (from `apps/files`):
   ```
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_ANON_KEY
   npx wrangler secret put SUPABASE_SERVICE_KEY
   npx wrangler secret put LINK_KEY
   ```
   `LINK_KEY` is a long random secret (for example `openssl rand -hex 32`) that signs download links;
   changing it ends every link at once.
   `JUDGE_KEY` (the same secret as the helper's, see the AI helper's step 7) lets the helper service
   read the photos and program of a community project while the AI judge looks at it; leave it unset
   and that route stays closed.
3. **Switch the deploy on:** GitHub → Settings → Secrets and variables → Actions → **Variables** →
   `FILES_DEPLOY` = `true`. The deploy checks that the live service refuses an upload without a sign-in.

Every hour the Worker removes the files of deleted work from the bucket. Costs (ADR-0023): R2's free tier
covers 10 GB and a million uploads a month; after that about US$0.015 per GB a month, with no charge for
downloads. Logs are off.

### 13. The rooms service (Build together BT-A, ADR-0024)
A small **Cloudflare Worker** (`robots-for-all-rooms`, `apps/rooms`) answers `robotsforall.org.za/rooms/*`,
with one **Durable Object** per Build together room. The database decides who may join each room; the room
keeps the people in it and the program in memory only, and when it empties it records counts and times.
Do these once:

1. **Durable Objects** come with the Workers paid plan (already needed for the other services). The first
   deploy creates the `RoomObject` class; nothing else to set up.
2. **Worker secrets** (from `apps/rooms`):
   ```
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_ANON_KEY
   npx wrangler secret put SUPABASE_SERVICE_KEY
   npx wrangler secret put ROOM_KEY
   ```
   `ROOM_KEY` is a long random secret (for example `openssl rand -hex 32`) that signs join tickets and room
   QR codes; changing it ends every ticket and QR code at once (people in rooms stay connected).
3. **Switch the deploy on:** GitHub → Settings → Secrets and variables → Actions → **Variables** →
   `ROOMS_DEPLOY` = `true`. The deploy checks that the live service refuses a ticket without a sign-in.
4. **Switch Build together on** in the back office when the editor side is ready (BT-A2 and BT-A3). It
   starts off.
5. **Voice (BT-B, optional):** the rooms service hands out push-to-talk tokens for the same media server
   as live sessions (§ live sessions above). Give it the same three values, from `apps/rooms`:
   ```
   npx wrangler secret put LIVEKIT_URL
   npx wrangler secret put LIVEKIT_API_KEY
   npx wrangler secret put LIVEKIT_API_SECRET
   ```
   Without them voice says "not available" and everything else works. Then switch voice on for adults
   and/or families in the back office (Configuration → Build together → Voice); both start off.

Costs (ADR-0024): each room is a Durable Object that is awake only while people are connected; edits are
small WebSocket messages. Logs are off.

### 14. The shop service (kit store KS-b1, ADR-0027)
A small **Cloudflare Worker** (`robots-for-all-shop`, `apps/shop`) answers `robotsforall.org.za/shop/*`. It is
the only holder of the payment provider's keys: it starts the provider's hosted checkout for an order the
database says the adult may pay, and records the result from the provider's signed webhook. Card numbers
never reach Robots For All. Every day it clears delivery addresses whose keep time is up, and every hour it
sends event ticket card refunds waiting in the database to the provider that took the payment (event
builder EV-45; a refund waits while that provider isn't the one set up). Organisers also pay for an event's
services by card through it (`/shop/services/checkout`, event builder EV-47); nothing more to set up. Do these once,
after the owner has chosen a payment provider (until then, only on a test copy):

1. **Worker secrets** (from `apps/shop`):
   ```
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_ANON_KEY
   npx wrangler secret put SUPABASE_SERVICE_KEY
   npx wrangler secret put PAY_PROVIDER
   ```
   plus the chosen provider's keys. `PAY_PROVIDER=test` (with `TEST_WEBHOOK_SECRET`, a long random secret,
   for example `openssl rand -hex 32`) is for test copies only: its page marks orders paid without money.
   For hosts to link their own payment accounts (event builder EV-PAY-b), also
   `npx wrangler secret put HOST_KEYS_KEY`: 32 random bytes in base64 (`openssl rand -base64 32`). It
   encrypts hosts' provider keys; keep a copy in the password manager, because losing it means every
   host links its account again. Without it, linking is refused. The same key opens a host's keys
   for its own checkouts, notifications and refunds (EV-PAY-f2): PayFast notifies
   `/shop/webhook/payfast/<organisation id>` by itself, and a Paystack host sets
   `https://robotsforall.org.za/shop/webhook/paystack/<organisation id>` as the webhook URL in its
   own Paystack dashboard (its payment account section shows it). `PAYFAST_SANDBOX=true` (a plain
   variable) sends hosts' PayFast accounts to PayFast's sandbox: on the drafts copy or a staging copy
   only, never the live one. The drafts copy refuses live accounts (PayFast without the sandbox,
   Paystack keys that are not `sk_test_`).
2. **Switch the deploy on:** GitHub → Settings → Secrets and variables → Actions → **Variables** →
   `SHOP_DEPLOY` = `true`. The deploy fails if the live site shows the test payment page.
3. **Switch the store on** only after the lawyer's sign-off is recorded for the `kit_store` legal switch,
   then the `store` site feature. Both start off.

Logs are off.

### 14a. The drafts copy of the shop (sample events' test payments)
For filming the sample events (Competitions → Sample event in the back office, §8c), the drafts
preview has its own copy of the shop service, `robots-for-all-shop-drafts`
(`apps/shop/wrangler.drafts.jsonc`), on `drafts.robotsforall.org.za/shop/*`. It takes **only the
test provider** (its page marks an order paid without money) and sends the drafts marker, so the
database lets it sell sample events' tickets and nothing else: a real event's card payment never
starts through it, and the live shop can't sell a sample's tickets. Real events' paid tickets stay
off until the lawyer signs off `event_payments`.

1. Set the drafts key first (§8c). Then, from `apps/shop`:
   ```
   npx wrangler secret put SUPABASE_URL -c wrangler.drafts.jsonc
   npx wrangler secret put SUPABASE_ANON_KEY -c wrangler.drafts.jsonc
   npx wrangler secret put SUPABASE_SERVICE_KEY -c wrangler.drafts.jsonc
   npx wrangler secret put TEST_WEBHOOK_SECRET -c wrangler.drafts.jsonc
   npx wrangler secret put DRAFTS_SITE_KEY -c wrangler.drafts.jsonc
   ```
   `TEST_WEBHOOK_SECRET` is a long random secret (`openssl rand -hex 32`); `DRAFTS_SITE_KEY` is the
   same key as the drafts site's (§8c). Don't set `PAY_PROVIDER`: it is fixed to `test` here.
2. **Switch the deploy on:** GitHub → Settings → Secrets and variables → Actions → **Variables** →
   `SHOP_DRAFTS_DEPLOY` = `true` (with `SHOP_DEPLOY`; the drafts copy is published in the same job).
3. Film on `drafts.robotsforall.org.za` (the `pages.dev` address has no `/shop/`). Pay for a
   *Supporter* ticket and choose *Pay* on the test page.

### 15. The lesson store (foundations FO-c, ADR-0028)
A small **Cloudflare Worker** (`robots-for-all-lessonstore`, `apps/lessonstore`) answers
`robotsforall.org.za/lesson-store/*`. It is the only writer of foundations' own lessons: it runs our lesson
checks on every save and stores the lesson once the database says the editor may write it. Members of a
foundation read its lessons through it; nobody else gets them. Do these once, before the `foundations`
switches go on:

1. **The pictures bucket** (FO-c4a): Cloudflare dashboard → **R2** → **Create bucket** →
   `robots-for-all-foundation-pictures`, location Africa if offered, **no public access** and no custom
   domain. Only this Worker reads it, through signed links that last an hour.
2. **Worker secrets** (from `apps/lessonstore`):
   ```
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_ANON_KEY
   npx wrangler secret put SUPABASE_SERVICE_KEY
   npx wrangler secret put LINK_KEY
   ```
   `LINK_KEY` signs picture links: a long random secret of its own (`openssl rand -hex 32`), not the
   files service's.
3. **Switch the deploy on:** GitHub → Settings → Secrets and variables → Actions → **Variables** →
   `LESSONSTORE_DEPLOY` = `true`. The deploy checks the live service refuses a request without a sign-in.

Every hour (Cron Trigger in `apps/lessonstore/wrangler.jsonc`) the Worker deletes from the bucket the
pictures the database no longer has: removed pictures and lessons, and those of a foundation that is
gone. Logs are off.

### 16. The live sessions service (live sessions LS-2b, ADR-0022)
A small **Cloudflare Worker** (`robots-for-all-live`, `apps/live`) answers `robotsforall.org.za/live/api/*`. It is
the only holder of the media server's key: it turns the database's answer (who may join, who waits, who was
removed) into a 10-minute join token, and takes people off the media server when they are removed or the
session ends. Do these once, after the media server is set up (ADR-0022, `scripts/live-spike/livekit.yaml`):

1. **Worker secrets** (from `apps/live`):
   ```
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_ANON_KEY
   npx wrangler secret put LIVEKIT_URL
   npx wrangler secret put LIVEKIT_API_KEY
   npx wrangler secret put LIVEKIT_API_SECRET
   ```
   `LIVEKIT_URL` is the media server's address for browsers (`wss://…` on our own domain); the key and
   secret are the ones in the media server's `keys:` setting, used nowhere else.
2. **Switch the deploy on:** GitHub → Settings → Secrets and variables → Actions → **Variables** →
   `LIVE_DEPLOY` = `true`. The deploy checks the live service refuses a join without a sign-in.
3. Live sessions stay off until the lawyer signs off and the `live_sessions` legal switch is turned on in
   the back office (LS-7). Logs are off.
4. **Recording** (live sessions §4b, LS-REC2a), only once the `live_recording` legal switch may go on:
   - set `npx wrangler secret put SUPABASE_SERVICE_KEY` on the live service (it reads and writes the
     recording's files only, through `live_recording_plan`, `live_recording_file_add`,
     `live_recording_files_stop` and `live_recording_file_ended`);
   - run the media server's **egress** next to it with its file storage set to our own bucket (an R2
     bucket for recordings, private, never public), so the session service sends only a path under
     `live-recordings/<recording id>/` and never a storage key;
   - in the media server's settings, send **webhooks** to `https://robotsforall.org.za/live/api/media-events`
     with the same API key (they are signed with it; unsigned ones are refused).
   - make that bucket in Cloudflare (R2 → **Create bucket** `robots-for-all-live-recordings`, no public
     access, no custom domain): the live service is bound to it (`RECORDINGS` in
     `apps/live/wrangler.jsonc`) only to **delete** files; every hour (Cron Trigger, LS-REC2b) it deletes
     recordings past their time (`live_recordings_purge`) and removes their files from the bucket. A
     delete the bucket refuses is tried again the next hour.
   Without the service key the record button still records in the database, but nothing reaches the media
   server. The shared code and learner questions ("A learner asked…") are kept in the database with the
   recording (migration 0494), not in the bucket.

## Security notes
- The Pages token can only deploy Pages; the back-office token (`CLOUDFLARE_ADMIN_API_TOKEN`) is limited to Workers (and, if needed, DNS for the admin custom domain) on this account and zone.
- Secrets are never exposed to pull requests from forks.
- Security headers come from `apps/web/public/_headers` and are tested in CI.
- To roll back: Cloudflare dashboard → the project → **Deployments** → pick an earlier one → **Rollback**.
