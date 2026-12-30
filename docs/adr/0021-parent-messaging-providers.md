# ADR-0021: Parent messaging providers

- **Status:** Proposed (2026-12-04). WhatsApp Cloud API decided by the owner (spec PE-8a, PE-8b); the SMS provider is still the owner's choice. Email: the owner's mailbox host by SMTP (owner's choice, built 2026-12-24, EMAIL-a)
- **Date:** 2026-12-04
- **Decider:** Rashid Ishmail
- **Builds on:** ADR-0016 (messages by WhatsApp, SMS and email; the `send()` interface)

## Context
Parent engagement (spec `docs/specs/parent-engagement.md`) sends one short question a week to parents who choose WhatsApp, SMS or email (PE-8 to PE-12), with three reply buttons and STOP. The owner decided on official channels only (PE-8a): WhatsApp only through Meta's WhatsApp Business Platform (Cloud API, directly or through a business solution provider), SMS and email only through licensed providers. Before the entity is registered, WhatsApp is tested on the free test business number Meta gives every Cloud API app (PE-8b).

## Decision
1. **One service holds every provider key:** `apps/notify`, a Cloudflare Worker on `robotsforall.org.za/notify/*` (like `apps/helper` for AI keys). Pages never hold a key.
2. **The database decides, the service sends.** A parent message queues one delivery on the parent's first chosen channel (migration 0063). Every five minutes the service takes what is due (`notify_due`), sends it and reports (`notify_result`). A failure is tried once more; a second failure, a failure that can't succeed (a refused number, no template, a channel switched off or not set up) or a later "failed" status moves the message to the parent's next channel, then only the in-app inbox keeps it (PE-12). A delivery record keeps the channel, status, attempts and the provider's message id, never the number or the words. A retried job never sends twice.
3. **WhatsApp: Meta's Cloud API directly** (Graph API `/<phone id>/messages`), the weekly question as an approved template with the question and the link as its two values and three quick-reply buttons whose payloads name the message and the answer. The webhook (`/notify/whatsapp`) is checked with Meta's app-secret signature; statuses update the delivery, a button counts only from the parent's own number on their latest question, STOP (also *yima*, *misa*, *unsubscribe*) drops the channel at once and records it. Other words get a short "please use the buttons" and are not stored.
   - **Test number first (PE-8b):** `WHATSAPP_PHONE_ID` is the test number's id and `WHATSAPP_TEST_RECIPIENTS` lists the (at most five) verified numbers; nobody else is sent to. Moving to the real number changes those two settings, not code. The access token is a permanent system-user token held as a Worker secret.
4. **SMS: BulkSMS** (owner, 2026-12-30). First used for owners' critical alerts (RS-g3b2, `apps/notify/src/sms.ts`: the BulkSMS JSON API with an API token kept as Worker secrets). Parents' weekly questions by SMS (PE-9) stay *not set up*, which falls back at once, until two-way replies are built on the same account.
   - **Email (amended 2026-12-24, EMAIL-a):** the owner chose the mailbox host of our own domain, sending through its SMTP login (`apps/notify/src/email.ts`). The Worker opens a TCP socket (`cloudflare:sockets`) on 465 with TLS or 587 with STARTTLS (refusing 587 without it, so the password never goes in the clear), logs in with PLAIN or LOGIN, and sends plain-text UTF-8 messages as base64 over one session per run, with no tracking and no rewritten links. The server, port, sender address and hourly limit are Worker variables; the password is a Worker secret. Each run sends at most a twelfth of the hourly limit; the rest wait. A hand-written client (about 300 lines, tested against a fake server) instead of a library: no dependency, nothing it can't explain. The host is our operator for the mail it relays (an operator agreement, as for any provider). A parent's email channel (PE-10, the three buttons as links) is the next step (EMAIL-b); until then it falls back at once. A bulk sending service can replace the host if its limit is too low.
5. **Channels are switched on in the back office** (Communications, migration 0065), each with a monthly message cap, a budget in rand and the estimated cost of one message; the service reads them on every run, so a channel over its cap falls back like a channel that is off.
6. **Templates are content** (migration 0066): written in the back office, approved by a second person, and for WhatsApp sent only once Meta has approved the named template. The Worker holds no wording or template names.
7. **One-time sign-in codes stay with Supabase's mailer for now.** They move to this service once an email provider is chosen (the owner is setting up Supabase SMTP first).

## Options for the owner (SMS and email)
Checklist for each (spec §8): data kept only as needed for sending; a POPIA operator agreement; cross-border transfer terms (s72); cost; no tracking pixels or link rewriting in emails; South African routes for SMS; replies (1, 2, 3, STOP) for SMS.

| Need | Candidates to compare (prices to confirm) | Notes |
|---|---|---|
| SMS (PE-9) | A South African bulk SMS provider with two-way replies (e.g. BulkSMS, Clickatell, SMSPortal) | Local routes and a local operator agreement; two-way numbers cost extra |
| Email (PE-10) | Chosen: the owner's mailbox host by SMTP (decision 4). Later, if its hourly limit is too low: a transactional provider that can turn tracking off (e.g. Amazon SES, Postmark, Brevo) | The same SMTP login can serve Supabase's one-time codes |
| WhatsApp through a BSP instead of direct | A Meta business solution provider in South Africa | Only if local billing or support matters more than one fewer party seeing the messages |

## Consequences
- Easier: providers change in one place; the fallback and STOP rules are in the database and tested there; the test number lets people checks run before the entity is registered.
- Harder: Meta classes the weekly question as marketing (spec §9), so it costs more than utility messages; templates must be approved by Meta in each language before they are sent; the WhatsApp auto-replies are in English because the webhook doesn't know the parent's language.
- Owner actions: create the Meta app and test number, add the test recipients, submit the `weekly_question` template (English first), set the Worker secrets (docs/deploy.md §11); choose the SMS provider; the mailbox host's settings and password for email (docs/deploy.md §11); the operator agreements.
