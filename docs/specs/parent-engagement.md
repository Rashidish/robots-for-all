# Spec: Parent engagement (weekly question, Try at home, parent badges)

> **Version:** 0.15 · **Date:** 2026-12-24 · **Owner:** Rashid Ishmail · **Status:** Approved (owner decisions 2026-11-30)
> Depends on: M5 accounts, parents, family groups, classes and consent (`docs/specs/M5-teach.md`, `docs/specs/M5-family-and-personal.md`; one-time codes already go by WhatsApp, SMS or email, FR-1), lesson format (ADR-0004), badges (`content/badges`, `packages/badges`), certificates (`apps/cert`), back office (`docs/specs/back-office.md`: Communications), impact reporting (`docs/specs/impact-reporting.md`).
> Inputs: the owner's WhatsApp material in the project (a guide recommending WhatsApp only for opt-in notifications with records kept in the learning platform; the Western Cape Education "Basic interaction: teaching online using WhatsApp" infographic).

## 1. Purpose

Children learn more when someone at home asks about it. Most of our parents have no technical background and little data, so engagement must be short, cheap, in their language and need no skill. This spec adds:
- a **weekly question** to parents about what their child did, with a link to a short **Try at home** activity;
- **parent badges** that parents can show and share;
- four **channels** (WhatsApp, the in-app inbox, email, SMS), each switched on or off and capped **in the back office**.

**Owner decisions (2026-11-30)**
1. **Channels: WhatsApp, in-app messages, email and SMS.** Each is configured and managed in the back office: on or off, cost caps and limits.
2. **Parent badges are for showing achievements** (owner, 2026-12-05; replaces "private to the parent"): on the parent's account, on their child's page and on a public page the parent chooses to share; counted anonymously in reports.
3. **Replies are buttons only:** *We did it*, *Not yet*, *Help*.

**Taken as recommended (owner can change):** the question is picked automatically from the class's recent lessons, with one national question a week for family groups and parents not linked to a class.

**Assumption challenged: WhatsApp for everything.** WhatsApp reaches almost every parent, but every message costs money and passes through Meta. So WhatsApp carries only the weekly nudge and a link; the activity, badges and records stay on our platform, as the owner's own WhatsApp guidance recommends. The in-app inbox and email cost nothing, and SMS is the fallback for phones without WhatsApp.

## 2. Users and journeys

- **A parent at enrolment** (M5) sees one new step: *"Would you like a short question each week about what your child is learning?"* They tick the channels they want (WhatsApp, SMS, email; the in-app inbox is always on) and the day that suits them. Nothing is sent without this opt-in.
- **On Thursday** the parent receives: *"This week Lerato's class built a crank. Ask: what does a crank do? Can you find one at home? 👉 [link]"*. The child's **nickname** may appear only if the parent allowed it at opt-in; never surnames or results. The link opens a one-minute **Try at home** page (text, pictures, a voice reading) in the parent's language. Buttons: **We did it · Not yet · Help**.
- **Tapping *We did it*** adds to the parent's progress towards *Curious parent*. **Help** opens a short "how to help without knowing coding" page and, if the parent wants, a note to the teacher's inbox (a button press, not a message).
- **A parent of two children** gets one combined message a week, not two.
- **A parent replies "STOP"** (or taps *Stop these messages*): that channel stops at once; the in-app inbox keeps the questions quietly.
- **The owner** sets the monthly WhatsApp budget in the back office; when it is reached, messages move to the next channel the parent chose (email, then the in-app inbox), and nothing more is spent that month.

## 3. Functional requirements

### 3.1 Weekly question and Try at home
| ID | Requirement |
|---|---|
| PE-1 | **Try at home:** lessons gain an optional `## Try at home` section (10 minutes, household items, safe, no reading needed with the picture version) and a `home_question` line (one sentence). Both translatable like the rest of the lesson. The back office can AI-draft them for review. |
| PE-2 | **Choosing the question:** each week, per class, the question comes from the lesson the class most recently recorded (M5 records); if none that week, from the class's next lesson; family groups and unlinked parents get the **national question** for their child's grade band from `content/home/questions.json` (one per week, reviewed). |
| PE-3 | **Try at home page** `/home/<lesson>/`: picture steps, a short voice reading (recorded by an adult volunteer or text-to-speech made at build time, never a child's voice), in the parent's language; under 60 KB; offline once opened. |
| PE-4 | **Buttons only, on every channel including the in-app inbox (owner, 2026-11-30):** *We did it*, *Not yet*, *Help*. No free-text replies are stored; any typed WhatsApp or SMS reply gets an automatic "please use the buttons" answer and is not kept. |
| PE-5 | **One message per parent per week** across all their children and channels (a parent with WhatsApp and email gets it on their first-choice channel only). Quiet hours (default 19:00–07:00) and the parent's chosen day. |
| PE-6 | **Teachers** see the week's question for their class before it goes, can swap it for another lesson's or switch the week off (exam week), and see anonymous counts of *We did it* for their class. Schools can switch the whole programme off. |

### 3.2 Channels (owner decision 1)
| ID | Requirement |
|---|---|
| PE-7 | **In-app inbox** for every parent account: the weekly question, badge news and notices from Robots For All. Each weekly question in the inbox shows the same three reply buttons as the other channels, **We did it**, **Not yet** and **Help**, and they count exactly as WhatsApp, SMS or email replies do (one reply per question; it can be changed until the next question). **Help** opens the guide *How to help your child without knowing coding* (offline once opened) and offers to tell the teacher with one tap. One-way from the platform to the parent; no typing. Not a chat: no messages between parents, teachers and children (CLAUDE.md §7). |
| PE-8 | **WhatsApp** through the WhatsApp Business Platform (Cloud API), with message templates approved by Meta; the weekly question is sent as a template with the three buttons. |
| PE-8a | **Owner decision (2026-12-27): Cloud API direct from Meta, no reseller and no shared WhatsApp inbox.** WhatsApp carries only automated template messages with the buttons; nobody chats with parents on WhatsApp. If a chat with parents is ever needed, it is built **in the app** under its own spec and threat model, never on WhatsApp. Templates are worded as factual updates about the child's class so Meta classes them as utility, not marketing. Meta business verification needs the registered company (owner actions). |
| PE-8a | **Official channels only (owner, 2026-12-04).** WhatsApp only through Meta's WhatsApp Business Platform (Cloud API, directly or through a Meta business solution provider); SMS and email only through licensed providers. Never an unofficial WhatsApp client (WhatsApp Web automation such as GOWA, WAHA, whatsmeow, Baileys or whatsapp-web.js), not even for tests or internal alerts: they break WhatsApp's terms and risk the number being banned. |
| PE-8b | **Testing on Meta's test number.** Before the entity is registered, `apps/notify` is tested on the free test business number Meta creates with a Cloud API app (up to 5 verified recipients, pre-approved templates). Fakes stay for automated tests; the test number is for people checks (owner, a teacher, three pilot parents). The access token is a permanent system-user token held only as a Cloudflare secret, never the 24-hour token from the setup screen. Switching to the real number is a setting, not a code change. |
| PE-9 | **SMS** through a South African SMS provider: the question and a short link; replies 1, 2 or 3 for the buttons, STOP to stop. |
| PE-10 | **Email:** the question, the link and the three buttons as links. |
| PE-11 | **Parent's choice:** at opt-in and any time later, the parent picks channels in order of preference, the day, and whether the child's nickname may appear. Each channel has its own consent record (time, notice version), changeable in the parent's account. |
| PE-12 | **Fallback:** if a channel is switched off, over its cap, or fails, the message goes to the parent's next chosen channel, then the in-app inbox. |

### 3.3 Back office: Communications → Channels (owner decision 1)
| ID | Requirement |
|---|---|
| PE-13 | Per channel: **on or off**; provider settings (keys only as secrets, never shown); **monthly budget cap** in rand and **message cap**; per-parent limit (default 1 a week, at most 2); quiet hours; the warning level (default 80% of the cap) that notifies the owner. |
| PE-14 | **Cost and delivery dashboard:** messages sent, delivered, failed, by channel and day; spend against the cap; cost per parent reached; opt-outs. |
| PE-15 | **Templates:** the wording of each message kind (weekly question, badge earned, notice), per language, reviewed like content; WhatsApp templates show their Meta approval status. |
| PE-16 | **Notices to parents:** an owner or communications role can send a reviewed notice (for example a competition result day) to a chosen group (all parents, a province, a school's parents with the school's agreement), within the caps. |
| PE-17 | Every change to channels, caps and templates, and every notice sent, is in the audit log. |

### 3.4 Parent badges (owner decision 2)
| ID | Requirement |
|---|---|
| PE-18 | **Badges for parents**, earned on trust (owner, 2026-12-05): *Curious parent* (4 weekly questions answered with *We did it*), *Home builder* (built a robot together: the parent ticks it on the lesson's Try at home page), *Showcase supporter* (went to a school showcase or competition: **the parent ticks it** and answers two Yes/No questions, *Did you go?* and *Did you enjoy it?*; the badge needs Yes to the first, the second is counted anonymously), *Steady supporter* (answered **all but two** of the weekly questions sent to them in one **school term**, at least five of them, once the term has ended; term dates set each year in the back office, Communications → School terms). *Family Lookout* (cyber spec CY-13, 2026-12-15): "We built it together" on the *Family lock box* Try at home page, where the family writes its Family Lookout Plan. Badge files in `content/badges` with `audience: parent`. |
| PE-18a | **Where badges show** (owner, 2026-12-05): on the parent's account with Share and Print; on their child's page (*"Your grown-up earned Home builder"*, never the parent's name); and on a public page `/badge/<code>/` only when the parent shares it, showing the badge, the date and the name the parent typed (or no name). The parent can stop sharing at any time. Never on leaderboards. |
| PE-19 | A **printable certificate** for each badge, through the certificate service, with the parent's name as they type it when the certificate is created. |

### 3.5 Statistics
| ID | Requirement |
|---|---|
| PE-20 | Into impact reporting (anonymous counts, minimum group size 10): parents opted in per channel, messages sent and delivered, *We did it* / *Not yet* / *Help* taps, Try at home pages opened (anonymous counter), parent badges earned, opt-outs, cost per parent reached; with the usual splits (province, quintile, grade band, gender of the parent, language, user type). |
| PE-21 | **Where my child's name may show** (owner, 2026-12-20): in the parent's account, one page listing every name opt-in for each child (events and the newsletter's *Learners who did it*, from the shared record, event names EN-11): what, where, the name level and until when, with **Withdraw** on each; new requests arrive here and on the parent's chosen channel with Yes and No. |

## 4. Non-functional requirements

- **Low data:** messages under 300 characters; Try at home pages under 60 KB and zero-rated on our domain.
- **Languages:** every template and page through i18n; English first; isiZulu first among the home languages when translation starts.
- **Accessibility:** voice reading and pictures on every Try at home page; buttons large on a 360 px screen.
- **Reliability:** sending is idempotent (a retried job never sends twice); failed sends retry once, then fall back (PE-12).

## 5. Technical notes

- **A new Worker, `apps/notify`** on `/notify/`: the **only holder** of WhatsApp, SMS and email provider keys (like `apps/helper` for AI keys). It sends, receives button replies (webhooks), applies caps and quiet hours, and writes delivery counts. One-time sign-in codes (M5 FR-1) move to it once built, so all providers sit in one place.
- **Weekly job:** a scheduled Worker builds each parent's one message from M5 records and `content/home/questions.json`, then queues it per channel.
- **In-app inbox:** a Supabase table of messages per parent account, with row-level security; read on the parent's pages, cached offline.
- **Providers:** chosen in an ADR (ADR-0020 is impact statistics; this is **ADR-0021, Parent messaging providers**): WhatsApp Cloud API directly or a South African business solution provider; an SMS provider with South African routes; an email provider. Checklist: data stays as needed for sending only, POPIA operator agreement, cross-border transfer terms, cost, no tracking pixels in emails.
- **Email:** plain, no open-tracking pixels or click tracking.
- **No new client dependencies.**

## 6. Security, privacy and child safety (threat notes)

| Risk | Mitigation |
|---|---|
| Messaging between adults and children | One-way to parents only; children never receive messages; buttons only, no chat |
| Personal data to Meta and SMS providers | Only the parent's number, the question and a link; no surname, results or photos; the nickname only if the parent allows it; operator agreements (ADR-0021) |
| Runaway cost | Monthly caps per channel, per-parent limits, warnings at 80%, automatic fallback to free channels |
| Spam or unwanted messages | Opt-in per channel with a consent record; STOP honoured at once; one message a week |
| Fake button replies inflating badges | Replies tied to the parent's own message; one *We did it* per question. Home builder and Showcase supporter work on trust (owner decision): low stakes, no prizes attached |
| A shared badge page revealing a family | Shared only by the parent's choice; shows only the badge, date and the name the parent typed; never the child's nickname, school or class; stop sharing removes it at once |
| Teacher misuse of notices | Notices only by owner or communications roles, reviewed and audited |
| Phishing look-alikes | Messages always come from the verified Robots For All WhatsApp number and our domain; the privacy page says we never ask for passwords or payment by message |

## 7. Acceptance criteria

- [ ] A parent opts in to WhatsApp and email at enrolment; consent is recorded per channel; STOP on WhatsApp stops it and the in-app inbox keeps the question (unit, e2e with a fake provider).
- [ ] One message per parent per week across two children and two channels; quiet hours respected (unit).
- [ ] The question comes from the class's latest recorded lesson; family groups get the national question (unit).
- [ ] The in-app inbox shows *We did it*, *Not yet* and *Help* on the weekly question; *Help* opens the guide; an in-app reply counts the same as a WhatsApp reply (e2e).
- [ ] *We did it* counts towards *Curious parent*; the badge shows on the parent's page and the child's page, prints a certificate and can be shared and unshared (e2e).
- [ ] Switching WhatsApp off in the back office, or reaching its cap, moves messages to the next channel (unit, e2e).
- [ ] The cost dashboard matches sent messages; every change is audited (database test).
- [ ] Try at home pages are under 60 KB and work offline once opened (e2e).
- [ ] People checks: parents in a pilot school try the weekly question on WhatsApp, SMS and email; the Try at home pages tested with parents who read little; lawyer reviews the opt-in wording.

## 8. Work plan

One PR per step; ⏸ marks a stop for review.

1. **PE-a: Try at home** (PE-1, PE-3): lesson section and `home_question`, the `/home/<lesson>/` page, `content/home/questions.json`, back-office AI drafts; Try at home added to existing lessons, `in_review`.
2. **PE-b: in-app inbox and parent settings** (PE-7, PE-11): inbox, opt-in step at enrolment and in the parent's account, consent records.
3. **PE-c: `apps/notify` and channels** (PE-8 to PE-10, PE-12), ADR-0021: WhatsApp, SMS, email providers with fakes for tests; one-time codes move to it.
4. **PE-d: weekly job and teacher controls** (PE-2, PE-4 to PE-6).
5. **PE-e: back office Communications → Channels** (PE-13 to PE-17).
6. **PE-f: parent badges and statistics** (PE-18 to PE-20).
7. ⏸ **Owner review**, then a pilot with one school's parents.

## 9. AI · Revenue · Risks · Owner actions

**AI**
- Drafts Try at home activities and weekly questions from lessons (reviewed).
- Later, the helper answers a parent's *Help* tap in the app (parents are adults, so the M6 rules allow it).

**Revenue**
- A sponsor can fund a school's or province's WhatsApp messages ("parent engagement sponsored by …" on the Try at home page, never in the message).
- The cost per parent reached is a strong funder number.

**Risks**
- **Meta classes the weekly question as marketing** (about four times the utility price). Mitigation: caps, the free channels, and wording the template as an update on the child's class.
- **Parents ignore messages.** Mitigation: one message a week, useful and short, picked from what the child actually did.
- **Provider lock-in.** Mitigation: `apps/notify` hides providers behind one interface.

**Owner actions**
- Now: create the Meta developer account and Cloud API app, and choose the 5 test recipients carefully (they cannot easily be changed); give Claude Code nothing but the secret names, the token goes in with `wrangler secret put`.
- Register a WhatsApp Business account and a verified number for Robots For All (needs the registered entity).
- Choose providers with the ADR, and set the first monthly caps.
- Lawyer review of the opt-in wording (with the other consent wording).

## 10. As built: PE-a Try at home (2026-12-04)

- **Lesson format.** `## Try at home` comes after the lesson's steps (before or after `## Teacher notes`), at most once, with `home_question` in the front matter (one question, 10–160 characters, ending "?"); one without the other fails the build. A translation carries `home_question` when, and only when, the English lesson has one, and the section like every other. Answer sheets and slides leave the section out; the handbook keeps it, so a teacher can print it and send it home.
- **The page** `/home/<lesson>/` (and `/zu/home/<lesson>/`): the question under *Ask your child*, a picture without words of the lesson's first Machines (else Electronics) topic, the steps as big numbered cards, and a safety line. About 7 KB compressed (CI budget 60 KB); cached for offline once opened, like every visited page. The lesson page links to it.
- **Voice (PE-3).** *Read it to me* reads the question and steps with the phone's own speech engine, in the page's language; nothing leaves the phone, and no child's voice is involved. The button shows only where the phone has a speech engine. Recordings by adult volunteers, or speech made at build time, can replace it later without changing the page's words.
- **Pictures.** A step can show a picture from the lesson's `images/` (no words, as in every lesson picture); the first drafts use the topic picture only.
- **National questions (PE-2)** in `content/home/questions.json`: one per grade band (R-2, 3-4, 5-6, 7-9, 10-12) and ISO week (`2027-W03`), English required, other site languages optional, an optional `lesson` that must have Try at home and fit the band, `ai_generated` and `reviewed_by`. Only reviewed questions are ever sent (`nationalQuestion`, `packages/settings/src/home-questions.ts`, for the PE-d weekly job). The first 40 (2027 Term 1, weeks 3–12, four bands) are AI-drafted and wait for review.
- **Review.** The lesson checklist gains *Try at home checked* (migration 0061): safe without an adult's tools, about 10 minutes, things every home has, a question a parent understands; ticked when a lesson has none.
- **AI drafts.** All 34 lessons have an AI-drafted Try at home (and the three isiZulu lesson drafts theirs). The back office's own "draft with AI" button comes with the back-office generation pipeline (CLAUDE.md §4, Later); until then drafts arrive as pull requests, reviewed like any lesson change.

## 11. As built: PE-b inbox and parent settings (2026-12-04)

- **Database** (migration 0062): `parent_settings` (channels in order, the inbox always among them; day 1–7, default Saturday; nickname yes or no; the phone number in `+27…` form, kept only while WhatsApp or SMS is chosen); `parent_channel_consents` (every opt-in and opt-out with time and notice version, kept as history); `parent_messages` (the inbox: kind, the child, lesson, week, the words, the reply, *Help*'s "tell the teacher"). No table is readable directly; the parent uses `my_parent_settings`, `save_parent_settings`, `my_parent_messages`, `reply_parent_message` and `tell_teacher_help`. A reply can change until the next question arrives; only a parent or guardian can save choices. The weekly job (PE-d) writes messages with the service role.
- **Your account → Messages** (parents only): each question with *We did it*, *Not yet* and *Help* (pressed buttons show as pressed); a link to the lesson's Try at home page; *Help* opens `/help-at-home/` (six tips, words only, offline once opened) and offers **Tell the teacher we'd like help** when the child is in a class. The last inbox is kept on the phone and shown with no signal (buttons wait for a connection).
- **Weekly question choices** (PE-11), in Your account and as the last step of enrolment: WhatsApp, SMS and email as tick boxes with ↑/↓ for the order, the phone number (082… is read as +2782…), the day, the nickname, and the opt-in wording. **Behind the site switch `parent_channels`, off on the live site** until the lawyer signs off the wording (`docs/legal/lawyer-review.md` §2.12); the drafts preview shows it. The inbox works without it.
- **Notice version** `1.0` (`PARENT_NOTICE_VERSION`); a change of wording raises it.
- **Not yet:** sending by WhatsApp, SMS or email and STOP (PE-c); writing the weekly question (PE-d); teachers seeing *Help* (PE-d).

## 12. What PE-c built (2026-12-04)
- **`apps/notify`** on `/notify/` (ADR-0021), the only holder of the providers' keys, runs every five minutes.
- **Deliveries** (migration 0063): a parent message queues one delivery on the parent's first chosen channel. A failure is tried once more; a second failure, a failure that can't succeed, a channel the parent dropped, or a later "failed" status from the provider moves it to the next channel, then only the inbox keeps it (PE-12). Records keep channel, status, attempts and the provider's id, never the number or the words. A retried job never sends twice.
- **WhatsApp** (PE-8, PE-8a): Meta's Cloud API directly, the approved template `weekly_question` with the question, the link to `/home/<lesson>/` in the parent's language and the three reply buttons. Badge and notice messages need their own templates (PE-15) and fall back until they exist.
- **Test number** (PE-8b): `WHATSAPP_PHONE_ID` and `WHATSAPP_TEST_RECIPIENTS` in the Worker's settings; nobody outside the list is sent to.
- **Webhook:** signed by Meta (app secret). Statuses (delivered, read, failed) update the record; a button counts only from the parent's own number and only on their latest question; **STOP** (also *yima*, *misa*, *unsubscribe*) drops WhatsApp at once, records the stop, skips what is queued on it and moves it to the next channel, then says so. Other words get "please use the buttons" (English: the webhook doesn't know the parent's language) and are never stored.
- **SMS** (PE-9): provider not chosen (ADR-0021, owner); it counts as *not set up* and falls back at once.
- **Email** (PE-10; EMAIL-a and EMAIL-b, 2026-12-24, migration 0450): through the owner's mailbox host by SMTP (ADR-0021 decision 4). The email holds the message and its link; a weekly question adds the three buttons as links (*We did it*, *Not yet*, *Help*), and every email ends with why it came and *Stop these emails* (also the one-click `List-Unsubscribe` header). Each link is signed by the notify service (`EMAIL_LINK_SECRET`) over the message and the action. Opening a link shows a page with one button and records nothing, as mail apps and scanners open links on their own; the tap records the same answer as the WhatsApp buttons (`notify_reply_email`, latest question only, only once that question went by email) or drops email, records the stop and moves anything queued to the next channel (`notify_stop_email`). The page names nothing about the parent or child. Without the mailbox settings or the link secret, email falls back at once as before; over a run's share of the hourly limit it stays queued for the next run, not counted as a try.
- **Channels on or off:** the Worker's `CHANNELS` setting until PE-e's back office screen, with caps and quiet hours (replaced by the back office in PE-e, §14).
- **Not yet:** SMS and email adapters (provider choice); one-time sign-in codes stay with Supabase's mailer until an email provider is chosen; caps, quiet hours and templates in the back office (PE-e); the weekly job that writes the questions (PE-d).

## 13. What PE-d built (2026-12-04)
- **The daily job** (`apps/notify`, 15:00 UTC = 17:00 South African time; migration 0064): parents whose chosen day it is (default Saturday) and who have no question this week get **one** (PE-5), written to the inbox and queued on their first channel. Per child the question comes from the teacher's choice for the week, the lesson the class recorded in the last seven days (answer sheets), the lesson after the last one it recorded, else the national question for the child's grade band; a week or school switched off asks nothing for that child. With two children: a class question from this week's lesson wins, then any class question, then the national one. In the child's language when the lesson has it live, else English.
- **Words come from the site** (`/home-questions.json`, built with the pages), so a withdrawn lesson is never asked about and the database holds no lesson words until a question is written.
- **Quiet hours** (PE-5): nothing is sent from 19:00 to 07:00; it waits for the morning. Changing them comes with the back office (PE-e).
- **Teachers** (PE-6): in each class's panel, *Weekly question for parents* shows this week's question before it goes, a choice of another lesson or *switch this week off*, counts of the answers (only once three or more parents have had it, so one parent's answer can't be picked out), and the parents who tapped *Help* and asked to tell the teacher, as the child's nickname and the lesson, for four weeks.
- **Schools** (PE-6): an admin switches the weekly question off for every class.
- **Not yet:** Junior observations as a source of the class's recent lesson (answer sheets only for now); quiet hours and per-parent limits in the back office (PE-e).

## 14. What PE-e part 1 built (2026-12-04)
- **Communications** in the back office (owner; migration 0065), PE-13: per channel on or off (every channel starts off), a monthly message cap, a monthly budget in rand with the estimated cost of one message (from the provider's price list; 0 means no budget check), and the warning level (default 80%). For every channel: messages per parent a week (1 or 2) and quiet hours (default 19:00–07:00). Provider keys stay Worker secrets and are never shown.
- **The notify service reads these on every run** (`notify_config`) instead of its own setting: a channel off, or with no room left in its cap or budget this month, falls back to the parent's next channel, then the inbox (PE-12). A parent who has already been sent their messages for the last seven days gets more only in the inbox; failed sends don't count.
- **Warning:** passing the warning level is recorded once a month in the audit log and shown on the page. Telling the owner by email or WhatsApp waits for an email provider (ADR-0021).
- **Dashboard** (PE-14): sent, delivered or read, and failed per channel and day; estimated spend against the budget; opt-outs; parents reached this month and the cost per parent reached. Counts only.
- **Audit** (PE-17): every change to channels, caps and the general settings, and each warning.
- **Part 2 (PE-e2):** templates per kind and language with their Meta approval status (PE-15), and notices to groups of parents (PE-16).

## 15. What PE-e part 2 built (2026-12-04)
- **Templates** (PE-15; migration 0066; back office *Message templates*): the wording of each kind (weekly question, badge earned, notice) per language, with `{question}` and `{link}` for email and SMS. Written by the owner or the communications role and **approved by someone else** (owner, communications or a reviewer) before it is used; a change goes back to review. For WhatsApp the template holds its name in WhatsApp Manager and Meta's answer (not submitted, pending, approved, rejected); the notify service sends only a reviewed template Meta approved, in the parent's language or else English, and the Worker no longer has template names in its settings.
- **Notices** (PE-16; *Notices to parents*): drafted by the owner or communications, to all parents, the parents in a province, or one school's parents once **the school's admin agrees** in Your account (off until then, checked again when it is sent). **Someone else approves and sends** it: one inbox message per parent, queued on their channels within the caps and the per-parent limit. Drafts show how many parents they would reach.
- **Audit** (PE-17): template saves, reviews and Meta answers; notice drafts, sends (with the number reached) and cancellations.
- **Not yet:** email and SMS use their templates once their providers are set up (ADR-0021).

## 16. What PE-f part 1 built (2026-12-05)
- **Database** (migration 0067): the four badges are awarded by the database, never from a learner's records: *Curious Parent* at the fourth *We did it* (at once, when the reply is saved), *Home Builder* when the parent ticks a Try at home page, *Showcase Supporter* when the parent answers Yes to *Did you go…?* (*Did you enjoy it?* is kept for anonymous counts), *Steady Supporter* checked each time Your account opens, for any ended term with at least five questions sent and all but two answered (any button counts). Each new badge puts a note in the inbox (kind `badge`), which the notify service sends in the parent's language like any other message.
- **School terms** (back office, Communications → School terms): the four terms per year, no overlaps, owner or communications, audited.
- **Your account → Your badges:** all four, faded until earned, with what each still needs; the Showcase questions; *Share this badge* with an optional name, the link, *Copy the link* and *Stop sharing*.
- **`/badge/?c=<code>`:** the shared badge, its date and the name the parent typed, or nothing once sharing stops. The code is random (16 hex characters) and kept until the parent stops sharing.
- **The child's page** (`/me/`): *Badges your grown-up earned for helping you*, never a name.
- **Badge files** `content/badges/<id>.json` with `audience: parent` and `rule: { kind: parent }`, one of the four ids; listed after the learners' badges on `/badges/` and never awarded from answer sheets.
- **Not yet:** printable certificates (PE-f2, §17) and the statistics (PE-f3, PE-20).

## 17. What PE-f part 2 built (2026-12-05)
- **Certificates** (PE-19; migration 0068, certificate service `POST /cert/parent-badge`): *Print a certificate* on each earned badge in Your account. The parent types their name; the certificate service draws it into a one-page PDF in the parent's language and forgets it (never stored, logged or sent to the database). The code on it is made once per badge and checked on `/verify/` like any other (the badge, the date and Robots For All; never a name).
- **Not yet (PE-f3):** the statistics (PE-20).

## 18. What PE-f part 3 built (2026-12-05)
- **Statistics** (PE-20; migration 0069): ten measures in the back office's Reports, built each night into the same counts as every other measure and hidden below the minimum group size. Parents on each channel (a snapshot; every parent has the inbox), messages to parents by kind, messages sent by WhatsApp, SMS or email by channel and status, *We did it* / *Not yet* / *Help* taps, Try at home pages opened, parent badges earned, Showcase answers, opt-outs by channel, parents reached in a month (a message delivered or read, or a reply) and what messages cost in a month (each channel's estimated price), so the cost per parent reached is the one divided by the other.
- **Splits:** the parent's own province, gender and age band; a weekly question and its replies also by the child's grade, quintile and area and the message's language; user type is always *parent*. Counts carry the child's school, so a report scoped to schools can show them.
- **Try at home pages opened** are counted anonymously: once per browser tab, the lesson and the page's language only (no account, cookie or time of day), like print counts.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-30 | First version from the owner's decisions: WhatsApp, in-app, email and SMS, each switched and capped in the back office; private parent badges; buttons-only replies; question from the class's recent lessons with a national fallback |
| 0.2 | 2026-11-30 | Owner: the in-app inbox has the same three reply buttons; Help opens the how-to-help guide (PE-4, PE-7) |
| 0.3 | 2026-12-04 | Owner: official channels only, no unofficial WhatsApp clients (PE-8a); testing on Meta's test number before the entity is registered (PE-8b) |
| 0.4 | 2026-12-04 | Built PE-a (§10): the section and question format, `/home/<lesson>/`, `content/home/questions.json`, the review tick; the voice reading uses the phone's own speech engine until recordings exist; the back office's "draft with AI" button waits for the generation pipeline |
| 0.5 | 2026-12-04 | Built PE-b (§11): inbox, reply buttons, the how-to-help guide, the parent's channel choices and consent history; the choice of channel behind the switch `parent_channels` until the lawyer signs off |
| 0.6 | 2026-12-04 | Built PE-c (§12): `apps/notify`, deliveries with retry and fallback, WhatsApp Cloud API with the test number, webhook with reply buttons and STOP; SMS and email wait for the owner's providers (ADR-0021) |
| 0.7 | 2026-12-04 | Built PE-d (§13): the daily job, one question per parent per week, quiet hours, the teacher's week panel with counts from three and Help notes, the school switch |
| 0.8 | 2026-12-04 | Built PE-e part 1 (§14): Communications in the back office (channels, caps, budget, per-parent limit, quiet hours), the dashboard and audit; templates and notices as PE-e2 |
| 0.9 | 2026-12-04 | Built PE-e part 2 (§15): templates reviewed by a second person with Meta's approval status; notices to all parents, a province or an agreeing school, approved by a second person |
| 0.10 | 2026-12-05 | Owner: parent badges are for showing (parent's account, child's page, public page when shared); Home builder and Showcase supporter ticked by the parent on trust (Did you go? Did you enjoy it?); Steady supporter is all but two of a school term's questions; certificates take the name typed when created |
| 0.11 | 2026-12-05 | Built PE-f part 1 (§16): parent badges, School terms in the back office, sharing, the child's page; certificates and statistics as part 2 |
| 0.12 | 2026-12-05 | Built PE-f part 2 (§17): parent badge certificates with the name typed when made; statistics as PE-f3 |
| 0.13 | 2026-12-05 | Built PE-f part 3 (§18): parent statistics into impact reporting |
| 0.14 | 2026-12-20 | PE-21: one page for a parent's name opt-ins (events and the newsletter) |
| 0.15 | 2026-12-24 | §13: email built (EMAIL-a, EMAIL-b): the mailbox host by SMTP, the buttons and unsubscribe as signed links with a confirm tap |
| 0.16 | 2026-12-27 | PE-8a (owner): WhatsApp by Cloud API direct, automated templates with buttons only, no shared inbox; any chat with parents in the app, under its own spec |
