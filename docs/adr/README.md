# Architecture decision records

One file per decision, numbered in order: `0001-framework.md`, `0002-hosting.md`, …
Copy `0000-template.md`. Never edit an accepted ADR's decision; write a new ADR that supersedes it.

| # | Title | Status |
|---|---|---|
| 0001 | [Web framework](0001-web-framework.md): Astro + Svelte islands | Accepted |
| 0002 | [Hosting](0002-hosting.md): Cloudflare Pages | Accepted |
| 0003 | [Translations](0003-i18n.md): Paraglide JS 2 | Accepted |
| 0004 | [Content pipeline](0004-content-pipeline.md): Markdown + Zod | Accepted |
| 0005 | [Block editor and micro:bit](0005-block-editor-and-microbit.md): Blockly + MicroPython | Accepted |
| 0006 | [On-screen micro:bit](0006-on-screen-microbit.md): real MicroPython simulator, built from source | Accepted |
| 0007 | [Robot world](0007-robot-world-on-the-on-screen-microbit.md): reuse the on-screen micro:bit (pin link replaced by ADR-0008) | Accepted |
| 0008 | [Robot profiles](../ADR-0008-robot-profiles_v1.0.md): code the robot, not the board | Accepted |
| 0009 | [Back-office architecture](0009-back-office-architecture.md): own admin app on its own hostname, behind Cloudflare Access; content through pull requests | Accepted |
| 0010 | [Accounts and roles](0010-accounts-and-roles.md): Supabase with MFA, row-level security, super admin, audit log | Accepted |
| 0011 | [Admin app on Workers](0011-admin-on-workers.md): the back office runs as a Cloudflare Worker (replaces ADR-0009's Pages hosting) | Accepted |
| 0012 | [Back office merges reviewed content](0012-back-office-merges-reviewed-content.md): only its own status-only pull requests, after green CI and a recorded approval | Accepted |
| 0013 | [Learner sign-in](0013-learner-sign-in.md): class code, nickname and picture PIN; QR cards for events | Accepted |
| 0014 | [Offline learner records](0014-offline-learner-records.md): a per-learner outbox in IndexedDB | Accepted |
| 0015 | [Encrypted certificate names](0015-encrypted-certificate-names.md): AES-256-GCM in a certificate Worker; key never in the database | Accepted |
| 0016 | [Messages](0016-message-provider.md): WhatsApp and SMS through a South African provider, email through Supabase | Accepted (provider still to choose) |
| 0017 | [Account data through our domain](0017-account-data-through-our-domain.md): a `/db/` proxy (Pages Function) with an allow-list; a small client, no supabase-js | Accepted |
| 0018 | [The AI helper service](0018-ai-helper-service.md): a helper Worker on `/helper/`, provider adapters behind an allowed list, Claude Haiku 5.5 first | Accepted |
| 0019 | [Junior as a tap-to-add row](0019-junior-tap-to-add-row.md): picture blocks tapped into a row on their own page, "×N" repeats the next block; Blockly sideways as the fallback | Accepted |
| 0020 | [Impact statistics: aggregates only](0020-impact-statistics-aggregates-only.md): an anonymous print counter, nightly counts with no account ids, raw print events deleted on each run, reports read counts only with a minimum group size of 10 | Accepted |
| 0021 | [Parent messaging providers](0021-parent-messaging-providers.md): one notify Worker on `/notify/` holds every key; the database queues, retries and falls back; WhatsApp Cloud API directly, Meta's test number first; SMS and email providers still to choose | Proposed |
| 0022 | [Live sessions media server](0022-live-media-server.md): self-hosted LiveKit on `live.` and `turn.robotsforall.org.za`, TURN over TLS on 443; the session service the only issuer of join tokens; switches and limits in `packages/live`; spike measured tests A–D | Proposed |
| 0023 | [Evidence storage on our own domain](0023-evidence-storage.md): a private R2 bucket behind one Worker on `/files/`; the database decides who may upload or see; files checked (size, kind, no EXIF) and served by signed 10-minute links | Accepted |
| 0024 | [Build together rooms](0024-build-together-rooms.md): a Worker on `/rooms/` with a Durable Object per room, kept in memory only; the database checks the circle on every join (60-second tickets, 10-minute QR codes) and logs counts, never the program | Accepted |
| 0025 | [The competition replay service](0025-competition-replay-service.md): a Worker on `/compete/` replays each simulator entry's robot calls in `packages/sim` and is the only place a score is written; rerunning the program itself comes later | Accepted |
| 0026 | [Event blocks and templates](0026-event-blocks-and-templates.md): blocks are code with Zod settings schemas in `packages/events`; templates are reviewed JSON in `content/events/`, checked in CI; competitions keep the template version they were created from | Accepted |
| 0027 | [Kit store payments through a hosted checkout](0027-kit-store-payments.md): `apps/shop` on `/shop/` is the only holder of the provider keys; a provider-neutral interface with a test adapter; prices from the database; signed webhooks | Accepted |
| 0028 | [The foundation lesson store](0028-foundation-lesson-store.md): foundation lessons in Postgres, written only by a Worker on `/lesson-store/` that runs our own lesson checks; members read them through it; rendered on the phone by our own Markdown renderer; offline copies per member in IndexedDB | Accepted |
| 0029 | [The open and closed parts of the code](0029-open-and-closed-repositories.md): a public repository (site, content, shared packages, learner-facing Workers, migrations) and this private one (back office, AI helper and prompts), which holds the public one as a submodule and runs every deploy | Proposed |
| 0030 | [Controller profiles](0030-controller-profiles.md): `content/controllers/<id>.json` read by the lab, editor and flashing; Pico and ESP32 programs run on screen through a `machine` shim in the micro:bit simulator; files copied over the raw REPL by Web Serial (web-serial-polyfill where missing) | Proposed |
| 0031 | [Voice engines for voice-make](0031-voice-engines.md): only engines whose code and weights allow commercial use, listed by name in `scripts/voice-make/engines.ts` (Kokoro, Chatterbox); VoiceStudio, XTTS, F5-TTS, MMS and Piper refused; no listed engine speaks isiZulu, Sesotho or Afrikaans yet | Proposed |
