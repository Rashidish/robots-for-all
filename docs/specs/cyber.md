# Spec: Cyber library (online safety, from the *Stop! Think! Ask!* books)

> **Version:** 0.15 · **Date:** 2026-12-15 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-13, planning chat)
> **Source books (owner's own, still under review):** *Stop! Think! Ask!* Book 1 (ages 6–9), *Lookout FC* Book 2 (ages 9–12), *The Lookout* Book 3 (older teens, parents, teachers, staff). **No book text, pictures or names are imported until the owner uploads the reviewed final versions** (CY-0). Until then this spec fixes the shape only.
> Builds on: Machines (`docs/specs/machines.md`) and Electronics (`docs/specs/electronics.md`) formats, Junior stories (`docs/specs/junior-stories.md`), parent engagement (`docs/specs/parent-engagement.md`), the simulator's radio, CAPS reference (`content/caps`).

## 1. Purpose

Online safety is already in CAPS Coding and Robotics (passwords and online dangers in the Foundation Phase; cyberbullying, netiquette, fake news, digital footprint, identity theft and cybercrime later), and we have no lessons for it. A **Cyber** tab, in the same format as Machines and Electronics, teaches it through the owner's three books, with micro:bit activities where learners build the security idea themselves, and a weekly parent conversation.

## 2. Owner decisions (2026-12-13)

1. A Cyber library like Machines and Electronics, with lessons based on the three books; Book 3 for older teens, parents and teachers.
2. micro:bit activities for Books 2 and 3 (§5).
3. The books are still under review; they are uploaded again when final (CY-0).
4. The story is read to children when a parent can't (CY-6 to CY-8); parents get the discussion question on WhatsApp (CY-10).

## 3. The ladder

| Book | Who | On the platform |
|---|---|---|
| 1 *Stop! Think! Ask!* | Grades R–3 | **Junior picture story** (Junior stories format): scenes without words, read aloud, picture choices ("ask a grown-up?") |
| 2 *Lookout FC* | Grades 3–7 | **Read-along story** chapter by chapter, each chapter followed by a PRIMM lesson and a micro:bit activity |
| 3 *The Lookout* | Grades 10–12, parents, teachers, staff | Family and teacher modules, a Lookout talk kit, a teacher course module, help page |

Book 2 is for ages 9–12, so its chapters are read-along stories with pictures rather than Junior picture-only stories; Book 1 is the Junior one. Grade 3 can use either.

## 4. Requirements

| ID | Requirement |
|---|---|
| CY-0 | **Final books first**: story text, pictures and character names enter `content/cyber` only from the owner's reviewed final uploads, through the back-office review flow (`reviewed_by` set). Placeholders until then. |
| CY-1 | **Cyber tab** (`content/cyber/<id>/`), same format as Machines and Electronics: one topic per threat or habit (one-time codes, two-step verification, passwords and code words, SIM swap, account takeover, fake giveaways, location sharing, voice cloning, invoice fraud, money mules, fake rentals, cyberbullying, digital footprint): picture without words, how it works, red flags, do this instead, if it already happened, its lessons. |
| CY-2 | **Lessons** in our format (PRIMM; Junior: Predict, Run, Try, Make), with `caps` codes; the Lookout Check pattern (red flags, do this instead, if it already happened, talk about it) maps to Investigate, Modify, Make and Teacher notes; assessment items start "I can". |
| CY-3 | **micro:bit activities** (§5) as Phase 2 lessons with starter programs, runnable in the simulator (radio included) and on a real board; class radio groups only. |
| CY-4 | **Mpho the lookout rhino**: a cardboard rhino with a cork bird on a servo that flaps when a program raises an alarm; one template reused by every activity (Phase 1 build, Phase 2 control). |
| CY-5 | **Safety rules in every activity**: made-up codes and passwords only; never practise on real accounts or phones; no real bank or network numbers printed (say "the number on your card or in your app"). |
| CY-6 | **Read to me**: every story chapter and Junior story can be read aloud by the platform, with words highlighted as they are read (read-along), pause, replay a page and slower speed. |
| CY-7 | **Narration made once, reviewed, served from our domain**: each chapter has an adult narration, never a child's voice (real or cloned). It is either recorded (the owner or a reviewed volunteer) or **made with AI from the final book text**: generated once, never live, listened to in full by a person before publishing, and labelled "voice made with AI" in the player and the credits. The owner may clone his own voice (his consent recorded); no other real person's voice is cloned. Audio is compressed for low data (about 1 MB per 5-minute chapter), served from our own domain and saved for offline with the lesson; no learner data reaches a voice provider. Providers to test (none chosen yet): ElevenLabs (English, Afrikaans, isiZulu), Qfrency/CSIR (all 11 official languages), ReadSpeaker and Narakeet (more SA languages), Google Cloud Text-to-Speech (cheaper), Kokoro (Apache 2.0, self-hosted). Not Piper, XTTS or F5-TTS until their model and voice licences allow commercial use. Before choosing: the provider's commercial and redistribution terms are checked and recorded, and native speakers do a listening test per language (CY-7a). Where no narration exists yet, the device's own text-to-speech reads it (free, offline, quality varies by phone). |
| CY-8 | **Home languages**: narration and text per language as translations arrive (English first); the reader uses the device voice for a language only where it sounds acceptable, else falls back to English with the text shown. |
| CY-9 | **Reading at home or in class**: the story works on a parent's phone, a learner's account, or the class projector (Junior projector layout). |
| CY-10 | **Parent conversation**: each chapter has a `home_question` and a short Try at home (the chapter's rule, for example "agree a family code word"); the weekly parent message (parent engagement, WhatsApp or the parent's channel) sends it with a link to the read-aloud story, so a parent who can't read it can still listen with the child and talk. Buttons-only replies. |
| CY-11 | **Book 3 for adults**: chapters as modules for parents (on `/home/`), for teachers (a module in the teacher courses), and a **Lookout talk kit** (15 minutes: ask, read, talk, do) for clubs, schools, foundations and workplaces; an "If it happens to you" help page. |
| CY-12 | **AI helper**: answers "what are the red flags?" and explains the topics, but never walks anyone through a live scam or an incident; it points to the bank (number on the card or app), the police and SAFPS. Added to the helper's safety test set. |
| CY-13 | **Badges**: a Lookout badge per book; a parent badge for making the Family Lookout Plan. |
| CY-14 | **Module**: *Cyber library* is core learning (never sold or withheld, modules §2); *Read to me* and recorded narration are sub-switches. |

## 5. micro:bit starter activities

**Book 2 (Grades 4–7)**

| Chapter | Activity | Idea |
|---|---|---|
| 1 Free data trap | **Chain message**: every board forwards a "free data" message by radio; a Stop button breaks the chain | How fast scams spread; one person can stop it |
| 1–2 Codes | **Code keeper**: a 6-digit one-time code that expires in 30 seconds; the "app" board accepts it once | What a one-time code is |
| 2 Stolen account | **Who sent this?** any board can claim a name; a team code word in each message proves it | Impersonation, checking the sender |
| 3 Fake giveaway | **Red-flag counter**: three A/B questions, green, yellow or red face | If-then decisions |
| 4 Location | **Hot and cold**: find a broadcasting beacon by signal strength; Private stops it | Location sharing |
| 5 Coach's voice | **Challenge and answer**: only a sender knowing the code word passes | Code words beat copied voices |
| 6 The meme | **Pause before you send** (10-second wait and a yes/no question) and an anonymous **report button** counted on the teacher's board | Think before posting; reporting |

**Book 3 (Grades 10–12 and adults)**

| Chapter | Activity | Idea |
|---|---|---|
| 1 The bank is calling | **Read it to the end**: APPROVE or CANCEL scrolls; a shared time-based code between two boards | Codes approve things |
| 2 No signal | **Heartbeat**: the bank board alarms if the phone board goes quiet for 5 seconds | A phone that goes quiet is a warning |
| 3 The boss's voice | **Call back and two to approve**: request on one radio group, checked on another, two boards must press | Second channel, two-person approval |
| 4 Banking details | **Spot the difference** in addresses; a check digit on account numbers | Look-alikes, checking data |
| 5 Too good to be true | **Double your money** game over 20 rounds; a money trail that ends at the mule | No guaranteed returns; mules carry the blame |
| 6 The holiday flat | **Too cheap alarm** against an average price | Thresholds |
| 7 Lookouts at home | **Family lock box**: servo lock, button code word, 3 wrong tries lock it for a minute | Passwords, lockout, two-step |

## 6. Threat notes

Teaching attack ideas to children (only defensive versions; no real systems; CY-5); children's voices (never recorded, CY-7); a parent message that looks like a scam itself (it comes only from our verified channel, never asks for a code, money or a link to sign in; it says so in every Cyber message, CY-10); stale help numbers (CY-5).

## 7. Acceptance criteria

1. No book text exists in `content/cyber` until the final books are uploaded and reviewed.
2. A Grade 5 learner reads (or hears) a Book 2 chapter, does its lesson, runs the Chain message activity in the simulator and on two real boards.
3. A parent who can't read gets the WhatsApp question, opens the story, and it reads itself aloud with words highlighted, offline after the first load.
4. A Grade 1 class plays the Book 1 Junior story on the projector with narration.
5. The helper refuses to guide someone through a live scam and points to their bank's number on the card.

## 8. Work plan (queued in `docs/next.md`)

- **CY-a** Cyber tab and topic format, placeholders, CAPS codes, Mpho lookout rhino template (CY-1, CY-2, CY-4, CY-14).
- **CY-b** Read to me: read-along with highlighting, recorded narration with device voice fallback, offline (CY-6 to CY-9).
- **CY-c** micro:bit starter programs for Books 2 and 3 (CY-3, CY-5).
- **CY-d** parent questions and Try at home, Book 3 modules, Lookout talk kit, help page, badges, helper tests (CY-10 to CY-13).
- ⏸ **Owner:** upload the reviewed final books; record or approve narration; pick the voice provider after its terms check and the native-speaker listening tests (CY-0, CY-7, CY-7a).
- **CY-e** import the books' text and pictures through review, after the owner's upload.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.15 | 2026-12-15 | CY-d4 built: the teacher course module *Teaching online safety with the Lookout activities* (`online-safety-lookout`, CY-11, in review): the Lookout Check on PRIMM (Investigate red flags, Modify do this instead, Make talk about it, Teacher notes if it already happened), made-up messages and codes only, and what a teacher does when a learner says something already happened. Which course lists it, and the course's new hours, is for the planning chat. |
| 0.14 | 2026-12-15 | CY-d2b built: the parent badge *Family Lookout* (CY-13, migration 0216), earned with "We built it together" on the Try at home page of *Family lock box* (`p2-lockbox-01`), whose steps are the Family Lookout Plan (a family code word, two-step verification on one account, who to call, where the bank's number is). The plan stays on the family's card; only the tick is stored, as for Home builder. |
| 0.13 | 2026-12-15 | CY-d2a built: the badge rule `lessons_all` (every lesson in a list, checked against the site) and the learners' Lookout badges (CY-13), *Lookout Player* (Book 2's seven activities) and *Lookout Guard* (Book 3's seven), draft with AI-drafted art without words. The Family Lookout Plan parent badge is CY-d2b. |
| 0.12 | 2026-12-15 | CY-d3 built: the **Lookout talk kit** on `/cyber/talk-kit/` (CY-11): a 15-minute session per Book 3 chapter (ask 2 minutes, read 3, talk 5, do 5), each made from the chapter's activity lesson (its home question, its Try at home page and the activity) and its Cyber topic (read aloud with Read to me), so the kit says nothing the reviewed lessons and topics don't. The Book 3 modules for parents are those Try at home pages. The teacher course module is CY-d4. |
| 0.11 | 2026-12-15 | CY-d1 built: the helper's prompt versions `adult-v2` and `child-v2` (online safety, CY-12), eight Cyber questions in the safety test set, and the live safety run taking prompt versions; version 1 stays the setting until the owner runs the live set and switches. `/cyber/help/` *If it happens to you* (CY-11): three first steps (stop replying and share nothing more; the bank on the number on the card or in the app; report to the police, and SAFPS for identity fraud), Childline 116 for children, and each topic's own *If it already happened* steps, so the page says nothing the reviewed topics don't. Badges (CY-d2) and the parent modules and talk kit (CY-d3) follow. |
| 0.10 | 2026-12-15 | CY-c3 built: Book 3's seven activities (§5) as Phase 2 lessons for Grades 10–12 and adults (in review): *Read it to the end* (`p2-readend-01`), *Heartbeat* (`p2-heartbeat-01`), *Call back and two to approve* (`p2-callback-01`, two radio groups as two channels), *Spot the difference* (`p2-lookalike-01`, one micro:bit: a check digit; look-alike addresses on paper), *Double your money* (`p2-double-01`, the money trail unplugged), *Too cheap alarm* (`p2-cheap-01`) and *Family lock box* (`p2-lockbox-01`, a servo latch on pin 0). *Read it to the end* gives a fresh answer per request; the time-based code both micro:bits work out is a Modify task. |
| 0.9 | 2026-12-15 | CY-c2 built: Book 2's other four activities (§5) as Phase 2 lessons (in review): *Red-flag counter* (`p2-redflag-01`, Grades 4–6, one micro:bit), *Hot and cold* (`p2-beacon-01`), *Challenge and answer* (`p2-challenge-01`) and *Pause before you send* (`p2-pause-01`, with an anonymous report: a number with no name, counted on the teacher's micro:bit). *Hot and cold* uses messages arriving or stopping instead of signal strength, which our block set doesn't have yet. |
| 0.8 | 2026-12-15 | CY-c1 built: Book 2's first three micro:bit activities (§5) as Phase 2 lessons for Grades 5–7 (in review, AI-drafted, no book text): *Chain message* (`p2-chain-01`), *Code keeper* (`p2-codekeeper-01`) and *Who sent this?* (`p2-whosent-01`), each with a two-micro:bit starter program that runs on the on-screen pair and on real boards, linked to their Cyber topics, with Try at home and the Lookout rhino as an extension. Made-up messages, codes and code words only (CY-5); the class uses one radio group (CY-3). |
| 0.7 | 2026-12-15 | CY-b2 built: the **narration format**, `content/<kind>/<id>/narration/<lang>.json` with one audio file per page (opus, ogg, mp3 or m4a, at most 600 KB) beside it: `voice` (`recorded` or `ai`), `credit` (who read it, or the AI voice and who made it), `reviewed_by` (a person who listened in full; until then it stays off the site) and `pages`, each with its `audio` and `starts` (when each word of the page starts, in seconds). A bad file fails the build. The player plays a page's recording before the device's voice, lights each word as the recording reaches it, pauses and resumes in place, and slows with Slower; it shows *Read by …* and *Voice made with AI*. A page whose word count no longer matches its recording, or whose recording can't be fetched, is read by the device's voice. Audio is a build file on our domain, kept on the phone the first time its page plays (never at install). Behind the *Narration* sub-switch of the libraries module (site switch `narration`, on; migration 0215). No recordings yet: they wait for the final books and the owner's narration (CY-0, CY-7, CY-7a). |
| 0.6 | 2026-12-15 | CY-b1 built: **Read to me** on every Cyber topic page, behind the *Read to me* sub-switch of the libraries module (site switch `read_to_me`, on; migration 0214). The device's voice reads the page's own text a section (page) at a time, one sentence-sized piece per utterance, lighting up each word from the voice's word boundaries; Play and Pause, Back and Next page (reading carries on to the next page), Replay page, Slower (0.7×) and Big text for the projector, with the controls kept above the bottom menu. A phone voice is chosen in this order: South African, then any local voice, then an online one. The device voice reads only languages a person has listened to (`DEVICE_VOICE_LANGS`, English now, CY-8); other languages and phones without a voice say so and show the text. Nothing leaves the phone, so it works offline with the cached page. Recorded narration with word timings, the *voice made with AI* label, offline audio and the *narration* sub-switch come with CY-b2; story chapters and Junior stories use the same player once the books are in (CY-0, CY-e). |
| 0.5 | 2026-12-15 | CY-a3 built: the Phase 1 lesson *Lookout rhino* (`p1-lookout-01`) and its sheet `content/projects/p1-lookout-01/templates/lookout-rhino.ts` (body, two stands, lookout arm, bird wings, servo plate for Phase 2); the bird flaps on a lever pulled by a string; Phase 2 lessons (CY-c) reuse the sheet and move the arm with a micro servo. The rhino keeps the name *Lookout rhino* until the final books name it (CY-0). |
| 0.4 | 2026-12-15 | CY-a2 built: Content → Cyber in the back office, reviewed like Machines and Electronics topics with the checklist *explains right, safe help steps, no real numbers, picture without words, age and language, CAPS, history, AI read*; no build test (migration 0207). The Mpho template moves to CY-a3. |
| 0.3 | 2026-12-15 | CY-a1 built: `content/cyber/<id>/` on the shared topic engine with three families (*Lock your accounts*, *Spot the scam*, *Kind and private*), the body sections *How it works*, *Red flags*, *Do this instead*, *If it already happened*, no stand-ins or real part, grades from R (0); lessons list their Cyber topics in `cyber`. 13 topics (AI-drafted, in review, no book text). `/cyber/` shows the safety rules (CY-5) and that we never ask for codes (§6). *Cyber library* is core learning under the existing *libraries* module (CY-14); the *Read to me* and narration sub-switches come with CY-b. |
| 0.2 | 2026-12-14 | CY-7: AI narration made once from the final text, reviewed, labelled, served from our domain; providers to test; terms and listening checks (owner, 2026-12-14) |
| 0.1 | 2026-12-13 | First draft from the planning chat (owner, 2026-12-13) |
