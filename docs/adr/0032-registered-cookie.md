# ADR-0032: The server refuses library pages past the tries (a signed "registered" cookie)

- **Status:** Accepted (owner's choice (a), 2026-12-30; built now on the free plan, owner 2026-12-31)
- **Date:** 2026-12-30
- **Decider:** Rashid Ishmail (owner); drafted by Claude Code (AP-a3)
- **Builds on:** ADR-0002 (Cloudflare Pages), ADR-0013 (learner sessions kept on the phone),
  ADR-0017 (`/db/` as a Pages Function), access and profile AP-4, AP-5

## Context
AP-5 asks the server, not only the page, to refuse what is past the first 5 tries for someone not
registered. Lessons, Machines and Electronics topics, recipes, teacher-course modules and their
slides, answer sheets, Try at home and template pages are static files. Sign-in sessions live on
the phone, not in cookies (ADR-0013: learners on a shared phone never share one), so today the
server can't tell a registered phone from any other. AP-a1 and AP-a2 gate the pages in the browser
(`TryGate`, behind the `access_tiers` switch). The owner chose (a) on 2026-12-30: a Pages Function
in front of the library pages lets the first 5 through and checks a short-lived signed cookie set
after sign-in, which says only "registered", never who, and is cleared at sign-out.

## Decision (proposed)
1. **The cookie.** `rfa_reg=<expiry>.<signature>`: the expiry (Unix seconds) and an HMAC-SHA256 of
   `registered.<expiry>` with a secret only the server holds (`REGISTERED_COOKIE_KEY`). Nothing about
   the person: no user id, learner id, organisation or role. `HttpOnly; Secure; SameSite=Lax;
   Path=/`, lasting 14 days and renewed whenever a signed-in phone talks to `/db/` or `/signin/`.
2. **Who sets it.** Only after a sign-in the server has checked:
   - adults: the `/db/` Pages Function, which already has every adult request's Supabase token. A
     new route `POST /db/registered` checks the token with Supabase Auth (`auth/v1/user`) and
     answers with the cookie;
   - learners: the sign-in service (`apps/signin`), which already checks a learner's pictures and
     makes their session (ADR-0013). Its sign-in answer also sets the cookie.

   The key is a secret of both, set with `wrangler secret put` (deploy notes). The phone never sees
   it or the cookie's value.
3. **Cleared at sign-out.** `POST /db/registered/clear` answers with the cookie expired. The page
   calls it when the last session on the phone ends: an adult signs out, or the last learner session
   is ended or runs out. While another session is still kept on the phone, the cookie stays, the
   same rule as `registeredHere` on the page.
4. **The check.** A Pages Function middleware on the library paths only (a generated
   `_routes.json`, so the rest of the site stays plain static files). From the built tries list
   (`functions/_tries.json`, written at build from the same `tryIds` the page gate uses), it
   passes a page that is one of its library's first 5, or carries a valid unexpired cookie. Anything
   else gets the page's *Register free to keep going* version (status 200, `Cache-Control:
   private, no-store`), built with the site so that it is translated like the rest. It stays behind
   the `access_tiers` switch: switched off, the function passes everything.
5. **Offline.** The service worker sends the cookie with same-origin requests, so a registered phone
   keeps whole pages offline as today. A phone that isn't registered keeps the *Register free*
   version until it signs in, then the next visit with a connection fetches the page again.
   Precaching is unchanged: library pages are kept when visited, not at install.

## Consequences
- Easier: the server refuses what is past the tries, as AP-5 asks; nothing personal is in the
  cookie, so a stolen cookie only opens pages that are free to anyone who registers.
- Harder: every library page request becomes a Function call. On the free plan that counts towards
  Cloudflare's 100,000 requests a day shared with `/db/` (ADR-0017); a busy week of class use could
  pass it, after which Cloudflare answers errors until the next day. Workers Paid (US$5 a month,
  10 million a month included, deploy notes §11) removes that worry. Pages served by the Function
  are no longer the free, unlimited static traffic that ADR-0002 chose Pages for.
- A shared phone is registered while anyone is signed in on it, which is already how the page gate
  behaves.

## Answers (owner, 2026-12-31; built in AP-a3b)
1. **Built now on the free plan**, with the day's Function calls in the back office and an alert at
   80% of the 100,000 (AP-a3b3).
2. and 3. were left to the defaults: an evaluation pass sets the cookie for the pass's length (it
   already opens the page's gate), and the check covers every library the page's gate covers.

**How it was built (AP-a3b1).** Rather than a separate sign-in step, `/db/` renews the cookie (at most
once a day) on any call the database answered with a signed-in person's token, adult or learner, so
the sign-in service needed no change; `auth/` calls (sign-in, sign-out) never set it. `open_evaluation_pass`
sets it until the pass ends and takes it away when the database refuses the pass. The phone asks
`POST /db/registered/clear` when an adult signs out or a learner leaves and nobody else is signed in
here (and no pass is kept). A pass ended early on the phone leaves its cookie to run out when the pass
would have ended: the page’s own gate closes at once, and the evaluation strip, on every page, stays
within its size budget.

**The check (AP-a3b2).** The build lists the pages past the tries whose gate is on in
`/access/locked.json` and writes `_routes.json`, so only `/db/*` and the libraries with a locked page
(per language) reach a Function; on the free plan each request to those libraries counts, the rest of
the site never does. `functions/[[path]].ts` answers a listed page without a valid cookie with the
built `/keep-going/` page, status 403 (a lesson's `.json` with a 403 too). If someone is registered on
the phone after all, that page makes one signed-in call through `/db/` and reloads. Without
`REGISTERED_COOKIE_KEY` nothing is refused.

**The budget (AP-a3b3).** Capacity shows `cloudflare.function_calls`: the account's Workers and Pages
Function calls since midnight UTC, read every five minutes by the telemetry job, against the free
plan's 100,000 a day (migration 0576). Owners get the warning at 80% and the critical alert at 100%;
moving to Workers Paid is then the owner's choice, and its quota is changed on Capacity.

## Questions for the owner (asked 2026-12-30)
1. **The request budget:** build it now on the free plan, with a back-office figure of Function
   calls a day and an alert at 80% (RS-g), or only once the platform is on Workers Paid?
2. **Evaluation passes (AP-10):** a pass opens everything read-only and is kept on the phone. Should
   redeeming a pass also set the cookie (for the pass's length), so the server lets its holder through?
3. **Which pages:** lessons, Machines and Electronics topics with their slides, answer sheets, Try at
   home and template pages, and `/lessons/<id>.json`; recipes and teacher-course modules too? The
   template sheets' SVG files and the lesson pictures stay static (they are no use without the
   lesson).
