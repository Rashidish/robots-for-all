# Foundation page ("I am a foundation"): hand-off for Claude Code

> **Version:** 1.0 · **Date:** 2026-12-19 · **Owner:** Rashid Ishmail · **From:** RaF Marketing (Cardboard to Innovation renders chat); copied into the repo by the planning chat from the project doc `claude/foundation-page_v1.0.md`
> **Status:** approved by the owner on 2026-12-19. The owner decided this page may show live classes and a foundation's own lessons, with **no status chip** ("Piloting in 2027" removed): he explains the stages to foundations himself. Queued as FND-1 in `docs/next.md`.
> **Mock-up:** artboard "Foundations page · phone" on the canvas https://claude.ai/artifact/468xfzGgFuYAEc2wDZj5z5.
> **CI:** `docs/brand.md` (v1.22); logos and icons in `brand/`. Goes with `home-page.md`. © 2026 Rashid Ishmail.

## 1. Where it lives

- A new public page, for example **`/for-foundations/`**, reached from a fifth **"I am a…"** button on the home page: *Foundation* (icon `building-2` or `handshake`, aqua sky `#0D6477`).
- **Not** `/foundation/`: that is the foundation console (sign-in), off until the owner switches `foundations` on.
- The page itself is always on: it is a pitch, not the feature.

## 2. The page, top to bottom

1. **Header:** logo only.
2. **Banner** (aqua sky `#0D6477`, white dot grid, 18 px radius, straight edge): gold chip *For foundations and NGOs*; H1 white 32 px *One coach. Many centres. Learners across the country.*; line white 17 px *Run your robotics programme nationally, under your own name, and prove the impact to your funders.*; white button *Talk to us* (petrol-deep text).
3. **Why foundations choose Robots For All:** six cards, one per row: white, 1 px `#E1E4E6`, 12 px radius; 44 px icon square with tint and deep icon colour; title 17 px; text 14 px `#5A6368`.

| Card | Icon | Square / icon | Text |
|---|---|---|---|
| One coach, many learners | `video` | `#EFEDFB` / `#463C8F` | A coach runs one live class for several centres at once: code on screen and a camera on the robot, on very little data. |
| Bring your own lessons | `book-open` | `#E8F5EC` / `#1F5A33` | Run the lessons you already teach beside our CAPS lessons, under your own brand, for your own members. |
| Run your events | `calendar` | `#74B9BD` / `#0B2E33` | Holiday robotics camps, open days, district showcases and regional build days: registration, timers, score sheets and results in one place. |
| Hold competitions | `trophy` | `#FFE7A3` / `#3B2E05` | Simulator challenges and real-robot contests, with a judge app that works without internet at the venue. Nicknames only. |
| Ready for schools | `graduation-cap` | `#E6F0FB` / `#1C4C80` | CAPS lessons, formal assessment with SA-SAMS sheets, and four free teacher courses. SACE endorsement is being applied for. |
| Proof for your funders | `chart-column` | `#FBF4DC` / `#6E5108` | Impact and monthly reports: learners reached, centres, gender and age groups, ready to send to the people who fund you. |

4. **How it works:** three numbered steps: 1 (grey 50 `#F6F7F8`) *Talk to us*: Tell us about your centres, learners and goals. · 2 (`#E6F0FB`/`#1C4C80`) *Start with one centre*: Your space, your brand, your coaches, with our lessons ready to use. · 3 (petrol, white) *Grow and report*: Add centres across provinces and send your funders the reports.
5. **No child left out** band (sea glass `#0E6F6C`, dot grid): *Licensed per school or centre, never per learner. Every learner keeps the lessons and the simulator, even where kits are fewer than learners.*
6. **Closing card** (grey 50, 1 px line, 18 px radius): *Ready to reach more learners?* · *Tell us about your programme and we'll show you the platform.* · primary button *Talk to us* · link *Already a partner? Sign in* → `/foundation/`, **shown only when the `foundations` switch is on**.
7. **Footer and bottom menu:** as on the home page, without "In development · piloting in 2027" on this page.

## 3. "Talk to us"

A short form: organisation, contact person, work email or phone, province, number of centres, a message. Store enquiries for the back office (no trackers, POPIA notice and consent line). **Enquiries are saved to the back office only** (owner, 2026-12-20); no email is sent until the own email on robotsforall.org.za works.

Data and threat notes (planning chat):

- **What and why:** only the fields above, all about an adult acting for an organisation, used only to answer the enquiry. Ask for no details of children, and say so beside the message box.
- **Who sees it:** back-office admins only, by row-level security; the public side can add an enquiry but never read one. Reading, closing and deleting are in the audit log.
- **Abuse:** rate limits, length limits, a hidden trap field and no outside captcha. Show messages as plain text, never as HTML.
- **Keeping:** an admin can delete an enquiry at any time, and the privacy page lists this data. How long to keep enquiries is a question for the lawyer and the owner.
- **Offline:** the page reads offline; sending needs a connection and says so, keeping what was typed on the screen.

## 4. Rules

- No prices, no partner or funder names, no invented numbers, no children's faces.
- Don't promise AI drafting, release terms or uptime (brief §9).
- Say "nationally" / "across the country" / "in every province"; never "anywhere".
- CI tokens and the `Icon` component (no new colours or inline `<svg>` in the page: `brand-ci.test.ts`); every string through i18n; WCAG 2.2 AA; touch targets ≥ 44 px.
