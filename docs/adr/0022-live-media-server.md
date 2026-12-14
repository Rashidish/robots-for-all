# ADR-0022: Live sessions media server: self-hosted LiveKit on our own domain

- **Status:** Accepted (owner, 2026-12-14): self-hosted LiveKit on a Domains.co.za Linux EPYC VPS 2 (R419 a month; VPS 3 at R829 for the pilot), `live.robotsforall.org.za` and `turn.robotsforall.org.za`, Teraco Isando; data saver ceiling 200 kbps; TURN over TLS on 443 turned on from the start because the host's DDoS filtering of UDP has no exclusions. The spike (LS-1) is built and measured.
- **Date:** 2026-12-10
- **Decider:** Rashid Ishmail (server and cost); Claude Code (how)

## Context
Live help sessions (`docs/specs/live-sessions.md`) need one coach sending 2–3 cameras and a voice to up to 50 learners on low-end phones. The constraints:
- **Learners' data** must stay low (§5 targets: Audio + code only ≤ 10 MB, data saver ≤ 60 MB, one view ≤ 120 MB per 30 minutes).
- **Zero-rating** needs every byte on our own domain and IP ranges, so no third-party meeting service.
- **Server-side permissions:** learners never publish video (FR-4).
- **The two switches of §4a:** learner view choice, and adaptive streaming with 3 levels per camera.

The same server will later carry Build together voice (BT-B).

## Options considered
| Option | Fits the switches | Own domain | Work for us | Licence |
|---|---|---|---|---|
| **A. LiveKit, self-hosted** (SFU in Go) | Yes: simulcast layers, per-learner layer choice, dynacast (pauses layers nobody watches), track subscriptions, data channels, token permissions | Yes, with its built-in TURN over TLS on 443 | Least: a token signer and our pages | Apache-2.0 (server and `livekit-client`) |
| B. Jitsi Meet / Videobridge | Partly: built as a meeting app; our layout and switches mean fighting it | Yes | More: heavier stack (Prosody, Jicofo, JVB), Java | Apache-2.0 |
| C. mediasoup | Yes, but every piece is ours to write (signalling, rooms, subscriptions) | Yes | Most | ISC |
| D. A hosted service (LiveKit Cloud, Daily, Agora…) | Yes | **No**: media on their domains breaks zero-rating (§5) and sends children's sessions abroad | Least | Paid per participant-minute |

## Decision (proposed)
**A: LiveKit, self-hosted** on a VPS in a South African data centre:
- media at `live.robotsforall.org.za`;
- the relay at `turn.robotsforall.org.za`, with TURN over TLS on port 443.

Template: `scripts/live-spike/livekit.yaml`. The session service (LS-2) is the only holder of the API secret and the only issuer of join tokens (`packages/live/src/token.ts`), as with our other Workers.

## The spike (LS-1)
What was built:
- **`packages/live`**: the switches and limits (`sessionSettings`: a coach can turn options off or lower them, never above the admin). It also holds what each camera sends (`publishLayers`), what each learner receives (`learnerPlan`: view choice, one extra view, data saver at 360p or lower with stills for the extra view, the smallest level that fills the screen, Audio + code only always allowed) and join tokens per role (learners and observers never publish; a phone camera sends video only). Unit-tested.
- **`npm run live-spike`** (`scripts/live-spike/`): starts a real LiveKit server (v1.8.4) and one coach with two moving 720p test cameras and a voice. It connects six learners in headless Chromium, runs tests A–D with the switches above, and counts the bytes each peer connection really sent and received.

**Results** (120 s per test, scaled to 30 minutes; one machine, so no real network loss or radio):

| Learner (MB per 30 min) | A: both off | B: view choice on | C: adaptive on | D: both on |
|---|---:|---:|---:|---:|
| Phone, coach's view | 72 | 72 | 72 | 72 |
| Phone, swapped main view | 72 | 72 | 72 | 71 |
| Phone, two views | 72 | 131 | 72 | 99 |
| Phone, data saver, two views (extra as stills) | 72 | 86 | 72 | 78 |
| Laptop, coach's view | 72 | 72 | 291 | 291 |
| Audio + code only | 13 | 13 | 13 | 13 |
| **Coach upload (Mbps)** | 0.59 | 0.59 | 1.69 | 2.08 |
| **Server traffic out, 50 such learners (GB per 30 min)** | 3.1 | 3.7 | 4.9 | 5.2 |

**What the results tell us:**
- **A phone needs nothing above 360p.** With adaptive on, the server sends each phone the 360p level (250 kbps) and a laptop the 720p one. One view on a phone is **72 MB**: within the 120 MB "standard" target, but above the 60 MB data saver target.
  - To reach 60 MB, data saver can lower the 360p ceiling to about 200 kbps, or send 180p.
  - **Proposal:** a 200 kbps ceiling while data saver is on, a setting, confirmed in the pilot.
- **Audio + code only is 13 MB** against a 10 MB target. The test voice is a continuous tone, which defeats silence suppression (DTX). A real voice with pauses uses less. To confirm on the test server.
- **Two views on a phone:**
  - with view choice on and adaptive streaming off (B), the extra view costs the full 360p: **131 MB**;
  - adaptive streaming sends it at 180p: **99 MB**;
  - data saver's stills bring it to **78 MB**.
- **Adaptive streaming costs the coach upload** (3 levels per camera): 2.1 Mbps for two cameras, inside the spec's 2–4 Mbps. Dynacast pauses the levels nobody watches: in C nobody watches the second camera, so the upload is 1.7 Mbps.
- **The switches work as designed:**
  - A is the cheapest and simplest;
  - D gives laptops a sharp picture and phones the same data as A;
  - B's two views cost the most per phone.

**Proposed defaults:** both switches on (test D), data saver on for mobile networks (FR-10) with the 200 kbps ceiling, and at most 2 views.

## Cost
- **Server traffic per 30-minute session of 50 learners:** about **3–5 GB**. That is **0.3–0.5 TB a month** at 100 sessions, before Build together voice, which is small (speech only).
- **Hosting choices**, prices from listings on 2026-12-10, to confirm with a quote:
  - **A South African VPS with unmetered traffic:** listed from about R300 to R1,300 a month (IVE Cloud, domains.co.za, in Johannesburg or Cape Town data centres), often with fair-use limits around 20 TB. 4 vCPU and 8 GB of memory should carry several sessions at once (an SFU forwards without re-encoding). This fits the cost and the zero-rating need (South African IP ranges).
  - **AWS Cape Town (af-south-1):** traffic out is charged per GB (a third-party listing gives about $0.154 per GB, to confirm). That is about **R15–R25 a session** at the volumes above, plus the instance.
  - **A hosted service:** ruled out by zero-rating (option D).
- **Recommendation:** one South African VPS with unmetered traffic for the test server and the pilot, then move or add a second server once usage justifies it.

## Not yet measured (needs the test server and people; `docs/test-plan.md` B248)
- **Real devices and networks:** a coach on a laptop and on an Android tablet with two real cameras (tablet browsers may refuse two cameras at once, §13); iPad Safari; learners on phones over 3G/4G and school Wi-Fi.
- **The relay:** TURN over TLS on 443 from behind a school firewall.
- **Latency under 1 second** (§5).
- **Data in real use:** a real voice for Audio + code only, and phones in the background (video paused, FR-10).

## Consequences
- We run one more server (updates, TLS certificates, monitoring). It is the only part of the platform outside Cloudflare, because media can't run in a Worker.
- **Size:** `livekit-client` is about **163 KB** gzipped. It loads only on the `/live/` pages (spec §6), never on lessons. Until LS-3 it is a development dependency used by the spike.
- **CSP:** the media and relay hosts go in `connect-src` on the live pages only (§5).
- **Trust:**
  - the API secret lives only on the server and in the session service's secrets;
  - tokens are short-lived (10 minutes to join) and carry a random identity, never a name;
  - learners' tokens can't publish (FR-4, checked by the server, not the page).

## Owner decisions needed
1. **Approve LiveKit, self-hosted.**
2. **Choose a host:** a South African VPS with unmetered traffic is recommended, at about R300–R1,300 a month, to confirm with a quote.
3. **Approve the data saver ceiling:** 200 kbps, or 180p.
