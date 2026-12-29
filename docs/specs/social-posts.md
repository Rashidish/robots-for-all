# Spec: Social posts by platform (GE-SOC)

> Version 0.2 · 2026-12-30 · RaF Marketing chat, for the planning chat (RFA Brainstorming); Claude Code builds. Queued by the planning chat (owner, 2026-12-29 23:52).
> Extends the growth engine (`docs/specs/growth-engine.md`, GE-1 to GE-14). Depends on: the facts library (FR-24), the helper service (ADR-0018, prompt `drafter-v1`), impact reporting (minimum group 10), the brand rules (`docs/brand.md`), the revamp kit (`docs/design/revamp`), the Outbox pattern (OB-a), CLAUDE.md §7 and §8.
> © 2026 Rashid Ishmail. Robots For All.

## 1. Why

People build trust and warmth. The platform is about people, so our social posts show people, but **only to show facts, never fiction**. AI drafts each post in the form that works best on each platform, at a rhythm that suits that platform, from what the growth engine already knows. **Nothing posts until the owner approves it**, and approval works like our brainstorming: thoughts, fixes, then yes. Once approved, the post goes out on its own at its time.

**Facts in → AI drafts per platform → checks → the owner fixes and approves → scheduled posting → what brought sign-ups → back into the rhythm.**

## 2. Owner decisions (2026-12-29)

1. **AI generates the posts** for the most impactful platforms, from the growth engine's facts, in the media best suited to each platform, at a frequency suited to each platform.
2. **Posting is automatic after human approval.** For social posts only, this replaces GE-4's "posting is always done by a person": the owner's approval is the person's act; the scheduler does the posting.
3. **People are shown, generated, never real people's likeness, and only to show a fact.** People of all ages, genders and South Africa's population mix (Black, Coloured, Indian and white South Africans); most not in Robots For All clothing. No real children, ever.
4. **Approval includes fixes,** like our brainstorming: the owner asks for changes, AI gives its thoughts and revises, until the owner approves.
5. **The signature stays:** Mpho (the open-back cardboard rhino) and Bona (the oxpecker), brick-system compatible builds, the gold line, petrol and gold. Polished luxury EdTech look, never cluttered.

## 3. Requirements

### 3.1 Sources: facts only

| ID | Requirement |
|---|---|
| SOC-1 | **Every post has a fact behind it.** A draft starts only from a source the growth engine already holds: an approved facts-library entry, a published lesson or Nugget, an open or closed event, a published STEM Brief issue, a published impact count (minimum group 10), an approved testimonial (GE-13, adults only, with consent for social use), or the owner's voice note (SOC-3). The post shows its source; without one there is no draft. |
| SOC-2 | **Claims check as GE-5**, plus: no prices, no partner or sponsor names unless that partner approved social use in the register, no invented numbers, no ranking of learners, "brick-system compatible" (never the trademark), "micro:bit" as a word only, a planned feature never shown as available. |
| SOC-3 | **The owner's voice note.** In *Growth → Social*, the owner records up to 2 minutes (after a school visit, an event, an idea). It is transcribed, the owner checks the text, and only the checked text goes to the drafter. Names of other people, schools and children are removed before drafting unless they are facts already approved for public use. The recording is deleted after transcription; the text is kept with the drafts. Owner only in v0.1. |
| SOC-4 | **The founder's two hats.** Posts are drafted either for the Robots For All accounts or for the founder's own LinkedIn. Founder drafts never mention his employer or employer matters; a check blocks the employer's name and banking or security work topics. |

### 3.2 Platforms, media and rhythm

| ID | Requirement |
|---|---|
| SOC-5 | **Platforms in v0.1:** LinkedIn company page, the founder's LinkedIn, Instagram, TikTok, YouTube Shorts, and the WhatsApp Channel. Facebook and X are off (can be added later as settings). |
| SOC-6 | **One idea, cut per platform.** From one source the drafter proposes a set: |

| Platform | Media | Starting rhythm (per week) |
|---|---|---|
| LinkedIn (company page) | Impact story with a picture, a document carousel (PDF, up to 10 pages), or a short video | 3 |
| LinkedIn (founder) | Text from the founder's voice notes, with a picture where it helps | 2 |
| Instagram | Reels (vertical, 15–30 s) and carousels | 3–4 |
| TikTok | The same vertical videos, platform caption | 4–5 |
| YouTube Shorts | The same vertical videos | 3–4 |
| WhatsApp Channel | One or two lines, a picture and the link; posted by hand from the approved draft (SOC-22) | 2 |

| ID | Requirement |
|---|---|
| SOC-7 | **Rhythm is a setting per platform** (posts per week, preferred days and times, quiet days such as exam weeks and public holidays). The rhythms above are starting values. After 8 weeks the growth view suggests changes from SOC-23; the owner accepts or not. |
| SOC-8 | **Forward-friendly.** Videos and pictures work without sound and without reading (captions burnt in, short words), end on the link `robotsforall.org.za`, and are vertical where the platform allows, so teachers can forward them in WhatsApp groups. |

### 3.3 Media: people shown only to show facts

| ID | Requirement |
|---|---|
| SOC-9 | **What media is made from,** in this order: (1) real screen recordings and screenshots of the built platform (built features only); (2) Mpho and Bona art and animation from the brand kit; (3) brand templates (petrol stage, gold line, the build ticket, rounded corners, no angles, no orange); (4) generated people and scenes (SOC-10). Never real photos of children. |
| SOC-10 | **Generated people.** Allowed only to show the post's fact (for example teachers building at a workshop that happened, a parent and child doing the weekly question that exists). Never a real person's likeness, never a named real person, never children in uniform or with school logos, never a real school building. The mix over each month reflects South Africa's population (all ages, genders, Black, Coloured, Indian and white South Africans); most people are not in Robots For All clothing. The growth view shows the month's mix. |
| SOC-11 | **Honest labels.** Every post with generated people or scenes carries a small "Illustrated with AI" mark on the image and uses each platform's own AI-content label where it has one. A generated picture is never captioned as if it were a photo of the real event. |
| SOC-12 | **The picture library rule stays** (GE-b): media used in a post is stored with its source, who approved it and when; anything withdrawn is removed from unposted drafts. |
| SOC-13 | **Generation provider:** image and video generation goes through the helper service only (no direct calls from the browser), with its own monthly cap and per-post cap, under a new switch `social_media_ai` (off). The provider is an open question (§6). |

### 3.4 Checks before the owner sees a draft

| ID | Requirement |
|---|---|
| SOC-14 | **Pre-checks, all automatic:** fact linked (SOC-1), claims check (SOC-2), employer check for founder drafts (SOC-4), brand voice profile (SOC-15), people rules and AI label (SOC-10, SOC-11), platform format (size, length, aspect, caption length, hashtags at most 3). A draft that fails is revised by AI once; if it still fails it is shown with the failed check named and cannot be approved until fixed. |
| SOC-15 | **Brand voice profile** in *Growth → Social → Voice*: the owner's example posts, tone rules (warm, plain, confident, never hype), a ban list (AI clichés such as "game-changer", "in today's fast-paced world", "delve", "unlock", "revolutionise"; robotic transitions; emoji walls), and the owner's rules from SOC-17. Versioned; drafts record the version used. |

### 3.5 Fix and approve, like our brainstorming

| ID | Requirement |
|---|---|
| SOC-16 | **The weekly batch.** Drafts for the coming week land in one queue (default: Sunday 16:00, a setting), grouped by idea, each showing the post as it will look on its platform, its source, its checks and its "post at" time. A push or email tells the owner the batch is ready. Phone first (360 px). |
| SOC-17 | **Three choices per post:** **Approve** (it posts at its time); **Fix** (the owner writes or speaks what to change; AI answers with its thoughts if the change raises a question, then revises; repeat until right); **Reject** (with a reason from a short list or free text). A fix note the owner repeats three times is offered as a new rule for the voice profile (the owner accepts or not). |
| SOC-18 | **Approve once fixed:** for wording-only fixes the owner may approve in the same step ("approve once fixed"); the fixed text is checked again (SOC-14) and posts without another look. **Any change to a picture or video comes back** for a final look. |
| SOC-19 | **Control after approval:** an approved post can be pulled or moved until it posts. **Stop all:** one switch pauses every scheduled post at once (a crisis, a school incident, exam season); nothing is lost, and posts resume only when the owner turns it back on and confirms the new times. |
| SOC-20 | **Roles:** v0.1 the owner approves. Later a *Social approver* back-office role may approve company-page posts; founder posts are only ever approved by the founder. Every draft, fix, approval, pull and stop is in the audit log. |

### 3.6 Posting and learning

| ID | Requirement |
|---|---|
| SOC-21 | **Scheduled posting through one scheduler.** Approved posts are handed to a scheduling service (Buffer is the first candidate) through its API, with the post, media, platform and time. The platforms' own posting APIs need app reviews and business accounts; the scheduler already has them. Tokens are secrets, never shown; one place holds them. If the scheduler is down, posts wait and the owner is told; nothing posts late without a new confirmation. |
| SOC-22 | **WhatsApp Channel by hand:** there is no posting API for Channels as far as we know (to confirm, §6). The approved draft shows *Copy and open WhatsApp* at its time, and the owner ticks it as posted. |
| SOC-23 | **What we measure:** posts sent per platform and format; the "How did you hear about us?" choice (GE-9) with the platforms added; anonymous counts of visits from each platform's link (no tracking pixels, no per-person tracking, no URL tags beyond one plain platform word if the planning chat agrees). Likes and followers shown but never used to rank formats; sign-ups and pilot interest are. |
| SOC-24 | **Replies and messages:** auto-posting brings comments and DMs. **Who answers is a setting** (owner, 2026-12-30): **Me** (the owner writes every reply) or **AI with my approval** (AI drafts each reply from the post's facts, the voice profile and the claims check; the owner approves, fixes or rejects it, as SOC-17; an approved reply is then sent by the scheduler or the platform's API). The AI choice sits behind its own switch, `social_replies_ai` (off; owner only); with it off, the setting falls back to **Me**. **Notifications** of new comments and messages: in the app and/or by email, each on or off, with one switch to pause all reply notifications. Replies are answered within one working day. **No conversations with children:** a message that looks like it is from a child never gets an AI draft; it gets the standard safe reply only (approved once by the owner as a fixed text) and is not continued. Every reply drafted, approved, fixed, rejected or sent is in the audit log. |

## 4. Threat notes

- **Fiction passing as fact:** SOC-1 (no source, no draft), SOC-2 claims check, SOC-11 labels, the owner's approval.
- **Real children or real people's likeness:** SOC-9 and SOC-10 rules, a check for school logos and uniforms, the owner's final look at every picture (SOC-18).
- **Employer exposure:** SOC-4 check on founder drafts.
- **Account takeover:** one scheduler holds the tokens as secrets; MFA on every social account and the scheduler; Stop all (SOC-19).
- **Personal data to AI:** GE-3 allow-list; voice-note text checked by the owner and stripped of names (SOC-3); recordings deleted.
- **Runaway cost:** caps on drafting and on media generation (SOC-13), shown in the growth view.
- **Sameness and "AI slop":** voice profile and ban list (SOC-15), fix rules learned (SOC-17), voice notes as raw input.

## 5. Acceptance criteria

1. A draft can't be made without a source; the source shows on the draft (test).
2. With `social_ai` or `social_media_ai` off, no AI call is made (test).
3. A draft naming a price, an unapproved partner, a planned feature as available, or the employer (founder drafts) fails its check and can't be approved (tests).
4. A post with generated people carries the "Illustrated with AI" mark (test on the render).
5. Nothing reaches the scheduler without an approval in the audit log (test).
6. A picture or video changed by a fix comes back for a look; a wording-only "approve once fixed" posts after the re-check (tests).
7. Stop all pauses every scheduled post within one minute; resuming asks for new times (test).
8. The voice recording is deleted after transcription (test).
9. Person check: the owner approves one week's batch on a phone in under 20 minutes.

## 6. Open questions (planning chat, owner)

1. **Scheduler:** confirm Buffer (or another) supports the LinkedIn company page and personal profile, Instagram Reels and carousels, TikTok and YouTube Shorts through its API on a plan we can afford; owner to approve the cost.
2. **Image and video generation provider** for SOC-13: which one, its terms on commercial use and on generating people, and where data is processed.
3. **Platform AI labels:** each platform's current rule on declaring AI-generated content (Meta, TikTok, LinkedIn, YouTube).
4. **WhatsApp Channel:** confirm there is no posting API.
5. **Transcription:** which service, and is the founder's voice note allowed to leave the country.
6. **Lawyer review:** generated people in marketing, AI labels and the Consumer Protection Act on advertising claims (`docs/legal/lawyer-review.md` §3.25).
7. **Who answers replies** (SOC-24): **answered** (owner, 2026-12-30): a setting, *Me* or *AI with my approval* (behind `social_replies_ai`), with notifications in the app and/or by email, each switchable. Whether the scheduler can read and send comment and message replies is part of question 1.

The planning chat answers or researches these before SOC-d and SOC-e start (owner, 2026-12-29).

## 7. Slices

1. **SOC-a: sources, voice profile and drafts per platform** (SOC-1 to SOC-8, SOC-14, SOC-15): text drafts only, in the weekly batch, no media generation, no posting.
2. **SOC-b: fix and approve** (SOC-16 to SOC-20): the queue on a phone, Fix with AI thoughts, approve once fixed, Stop all, audit.
3. **SOC-c: media from the kit and the platform** (SOC-9, SOC-12, SOC-8): templates, screen recordings, Mpho and Bona; no generated people yet.
4. **SOC-d: generated people** (SOC-10, SOC-11, SOC-13): after §6 questions 2, 3 and 6 are answered.
5. **SOC-e: scheduled posting and measures** (SOC-21 to SOC-24): after §6 question 1.

Start with LinkedIn (company and founder) and short video; add the other platforms once the weekly batch takes under 20 minutes.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.2 | 2026-12-30 | SOC-24 replies: a setting, *Me* or *AI with my approval* (`social_replies_ai`, off), notifications in the app and/or by email with switches; no AI drafts for children's messages (owner); §6 question 7 answered |
| 0.1 | 2026-12-29 | First version from the owner's brainstorm in RaF Marketing: AI posts per platform from the growth engine, people shown only to show facts, fix-and-approve, automatic posting after approval |
