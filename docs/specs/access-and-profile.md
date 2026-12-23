# Spec: Access tiers and the learner profile for life

> **Version:** 0.11 · **Date:** 2026-12-23 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-16, planning chat)
> Builds on: M5 (`docs/specs/M5-teach.md`: enrolment, consent, learner sign-in, one profile for life), family groups (`docs/specs/M5-family-and-personal.md`), foundations, the Junior tab (`docs/specs/junior-tab.md`), modules, impact reporting. Applies to everyone, every age.

## 1. Purpose

Learners must be able to learn on their own, on any device, at school, at home or after moving school, without carrying a card. Their badges and bragging rights must count in one place. Visitors should be able to try the platform before they register.

## 2. Owner decisions (2026-12-16)

- **Try first, register for the rest:** without registering, anyone gets **5 of everything** to try; registering (free) opens everything. Competitions, events, leaderboards, certificates and the like need registration.
- **One profile for life** that follows the learner between schools and devices; badges and progress live on the profile, never only on a device.
- **No card in daily use:** older learners sign in with a robot name and picture PIN; **Junior** with **two pictures and four number tiles**, then the picture PIN. QR cards stay only as a backup.
- **A general adult tier** for any adult (18+), kept for all, behind a **neutral age screen**: the full birth date is asked to check 18+, and only the **year and month** are kept, for age groups in impact reports (owner, 2026-12-16).
- **Evaluation passes** for funders and evaluators.
- **Learners' birth year and month** are collected too (by the parent, no day), because some competitions and events run by age group (owner, 2026-12-16).

## 3. Requirements

### 3.1 Access tiers

| ID | Requirement |
|---|---|
| AP-1 | **Signed out (try):** the first **5** of everything in each tab or library: lessons, Junior missions, stories, Machines, Electronics and Cyber topics, recipes, simulator worlds, lab circuits, teacher-course modules (by the order they are listed). The code editor, simulator and lab work in try mode. **Nothing is saved:** no progress, badges, hand-ins or uploads. |
| AP-2 | **Always open, signed out:** Cyber *Stay safe* content in full (child protection), the privacy and terms pages, `/impact/`, `/security/`, help pages and the enrolment pages. |
| AP-3 | **Registration only:** competitions and events (taking part, leaderboards), badges, certificates, the badge wall, progress, hand-ins, the AI helper, Build together, the community project library, live help sessions, the newsletter sign-up, the kit store (adults only, as before). |
| AP-4 | **The 6th item** shows a friendly *Register free to keep going* screen (picture-first and spoken in the Junior tab), with the way to register for a learner (through a parent, school or club) and for an adult. |
| AP-5 | **Free at the core:** registering is free and fast; core learning is never behind a paywall (CLAUDE.md §2.6, reworded). The server enforces the tiers, not only the page. The limit (5) is a back-office setting, per platform and per kind of organisation (modules). |

### 3.2 Who people are (identified at registration)

| ID | Who | How they are identified | What they get |
|---|---|---|---|
| AP-6 | **Any adult (18+)** | Free registration with an email or WhatsApp one-time code and a **neutral age screen** (AP-6a), the adult terms | Everything for themselves as an adult learner, and read-only access to every lesson, teacher note and printable; never children's data, no contact with learners, no public profile |
| AP-7 | **Teacher or coach** | Joins a verified school or club (staff invite, or registering the organisation); SACE number optional later | Classes, progress and assessment for their learners |
| AP-8 | **Parent** | Gives consent for a child (enrolment link or family group); the consent is the proof | The child's progress, badges and the weekly question |
| AP-9 | **Foundation staff** | Invited by the foundation's verified admin; authenticator app | Their workspace and reports |
| AP-10 | **Funders and evaluators** | An **evaluation pass** issued in the back office: a private link for a named person or organisation, 30 days by default, revocable, no account | Read-only everything, marked *Evaluation*; a guided tour and sample impact reports with no real children's data; each pass logged |

**AP-6a The neutral age screen (owner, 2026-12-16).** It asks for the **full birth date** (day, month, year) with no default, no pre-filled year and no hint that 18 is the answer. Only the **birth year and month** are stored, with the same safeguards as the phone number and email (encrypted at rest, row-level security, never shown to others); the day is discarded at once. They give the adult's **age group** in impact reports (counts only, groups of 10+) and stay correct as people get older. A date under 18 shows *Ask a parent or your school to register you* and leads to the learner route; that device cannot try again for 24 hours. Signs that an adult account is a child (a teacher or parent reports it, or it tries to join a class as a learner) pause the account and move it to the learner route; without a parent's consent within 14 days its data is deleted. Higher-risk roles never rely on the age screen: teachers through a verified school, event organisers verified, foundation staff by invite, kit store buyers through the payment itself.

### 3.3 The learner's profile for life

| ID | Requirement |
|---|---|
| AP-11 | **One profile per learner for life,** owned by the family (M5): badges, certificates, projects, progress and lesson history wherever earned (school, club, home, competitions). Class, school and national leaderboards are views over the same profiles, nicknames only. |
| AP-12 | **Sign-in on any device, no card:** **Grade 3 and up:** a **robot name** (a word and four digits, e.g. *Rhino-4721*, given at registration, never shown publicly) and the picture PIN. **Junior (Grades R–2):** a name of **two pictures and four number tiles**, chosen once with a parent or teacher, then the picture PIN; no reading needed. The class code, nickname list and QR card stay as backups (events, a visiting teacher). |
| AP-13 | **Guessing protection:** the existing per-learner lockout (5 tries, 5 minutes, adult told), plus limits per device and per network address, and a back-office alert when failed tries spike (resilience RS-18). A new device signing in sends the parent a notice (a notice, not an approval, so the child is never blocked). |
| AP-14 | **Lost or broken device:** nothing is lost, because it is all on the profile; the learner signs in on the new device; a parent or teacher can sign the old device out in one tap. |
| AP-15 | **Moving school or club:** the new school asks to add the learner; the parent approves with a one-time code by WhatsApp or SMS (the consent names the new organisation). **Moves:** badges, certificates, projects, informal progress, lesson history. **Stays with the old school:** its formal assessment marks and records (the school's and SA-SAMS's); the old school loses access to the learner's new activity. |
| AP-16 | **Forgotten sign-in:** the learner taps *I forgot*; the parent and teacher get a one-tap reset notice, so the child need not find them. |
| AP-17 | **Minimal data:** for learners, nickname, robot name or picture name, **birth year and month** (AP-17a), the consents; no surname, photo or full birthdate (CLAUDE.md §7). For adults, the email or phone for the one-time code and the birth year and month (AP-6a). The family can export or delete the profile at any time. |
| AP-17a | **Learners' birth year and month (owner, 2026-12-16):** entered by the parent (or by the school from its records) at enrolment, never by the child; no day. Same safeguards as other personal data (encrypted at rest, row-level security). Used only to work out: the **age group** for impact reports (counts only, groups of 10+); **eligibility for age categories** in competitions and events (organisers see the category, such as *Under 12 on 1 March*, never the year or month); and the grade band check. It replaces the age band entered at enrolment today; existing learners get it at their next parent confirmation. |

## 4. Threat notes

Guessing names and PINs across many learners (AP-13 limits and alerts); a child giving a false birth date (the tier is low-risk: read-only lessons, never children's data, no contact with anyone; no quick retry; underage accounts paused and moved, AP-6a); evaluation passes shared onwards (named, expiring, revocable, logged); a school keeping access after a learner moves (AP-15); a robot name shared with a friend (little to take; the parent sees new devices); WhatsApp codes asked for in bulk to run up message costs (AP-b4a: a signed hook, at most 5 codes an hour and 10 a day to a number, Supabase's own limits, and only a hash of the number kept).

## 5. Acceptance criteria

1. Signed out, the 6th lesson in a tab shows *Register free to keep going*; the server refuses its content too.
2. Signed out, *Stay safe* opens in full and competitions ask to register.
3. A Grade 5 learner signs in on a new phone with *Rhino-4721* and the picture PIN; the parent gets a new-device notice.
4. A Grade 1 learner signs in with two pictures, four number tiles and the picture PIN, with no text needed.
5. Moving school: after the parent's code, the new school sees the learner's badges and history; the old school keeps its formal marks and sees nothing new.
6. An evaluation pass opens everything read-only for 30 days and stops at once when revoked.
7. 200 failed sign-ins from one address in a minute are stopped and alert an admin.
8. An adult registers with a full birth date; the database holds only the year and month; a date under 18 leads to the learner route and the device cannot retry for 24 hours.
9. A parent enrols a child with a birth year and month; an event with an *Under 12* category accepts or refuses the child, and the organiser sees only the category.

## 6. Work plan (queued in `docs/next.md`)

- AP-a: the access tiers on the server and the pages (AP-1 to AP-5). AP-a1 *(built)*: the gate on lessons, Machines and Electronics topics behind the `access_tiers` switch; AP-a2: the other libraries, Junior's picture gate and nothing saved signed out (AP-a2a *(built)*: recipes, teacher-course modules and a lesson's slides, answer sheet and Try at home pages; AP-a2b: Junior, simulator worlds and lab circuits (AP-a2b1 *(built)*: Junior lessons past the first 5 of the Junior Build list show a picture-first, spoken *Ask a grown-up* gate, with sign in and register in the held *For grown-ups* corner; their slides and Try at home pages, for grown-ups, use the grown-ups' panel; AP-a2b2 *(built)*: Junior missions and stories, past the first 5 of each list, show the same picture gate in place of the mission or story (*Say no, tell a grown-up* stays open, child protection; Make your own stays open as a tool); AP-a2b3 *(built)*: simulator worlds past the first 5 of the editor's World list (season courses first) show *Register free to keep going* in place of the world, however the world is opened; lab circuits have no list of their own (a starting circuit opens only on its lesson's or Electronics topic's page), so they follow that page's tries); AP-a2c: nothing saved signed out and the registration-only areas); AP-a3: the server's part and the limit as a setting.
- AP-b: the adult tier and evaluation passes (AP-6, AP-10). AP-b1 *(built)*: the neutral age screen behind the `adult_age_screen` legal switch (migration 0394): after the one-time code, an adult with no answer gives the full birth date once (no default); the database checks 18 or older and keeps only the year and month, in a table no app role reads; a date under 18 pauses the account (every adult action refuses it) and the page leads to the learner route, and that phone waits 24 hours before the question is answered there again; while the switch is on, an account without an answer can only sign in and answer. AP-b2: signs that an adult account is a child (reports, joining a class as a learner), moving a paused account to the learner route and deleting it after 14 days without a parent's consent; AP-b3: the adult age groups in impact reports; AP-b4: the WhatsApp one-time code (AP-b4a *(built)*: an adult may ask for the code on WhatsApp instead of email; Supabase Auth makes and checks it and its Send SMS hook asks the parent messaging service, which sends Meta's approved authentication template only after the database agrees (at most 5 codes an hour and 10 a day to a number, only a hash of the number kept for a day; migration 0398), behind the site switch `whatsapp_code`, off; AP-b4b: an adult with only a phone number gets by WhatsApp the messages others get by email (AP-b4b1 *(built)*: the dormancy warnings at 10 and 11 months, as Meta's approved utility template, once a day from the parent messaging service, counted like the email ones; migration 0400; AP-b4b2: the other messages, such as invitations and a foundation leaver's keep-or-delete notice)); AP-b5: read-only every lesson, teacher note and printable for adults, and the adult terms; AP-b6: evaluation passes (AP-10).
- AP-c: robot names and Junior picture names, guessing protection, new-device notices, forgotten sign-in (AP-12, AP-13, AP-16).
- AP-d: moving school and lost-device sign-out (AP-14, AP-15).
- ⏸ Lawyer (lawyer review §3.6) before AP-d's transfer goes live and before the adult tier's age wording is final.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.11 | 2026-12-23 | AP-b4b split: **AP-b4b1** *(built)*: an adult with no email but a phone number gets the dormancy warnings at 10 and 11 months on WhatsApp (Meta's approved utility template `WHATSAPP_ACCOUNT_DORMANT_TEMPLATE`, once a day from the parent messaging service, each counted only once sent; migration 0400); the email warnings skip an empty email; AP-b4b2: the other messages adults get by email |
| 0.10 | 2026-12-23 | **AP-c2** *(built)*: every Junior learner (Grades R to 2) has a picture name, two of 12 animal pictures (none of them a PIN picture) and four number tiles, given when added (existing Junior learners got one) and kept when they move up. Their parent or the staff who see them read it (*Your children*, the class's sign-in list) and can choose the two pictures with the child; the numbers stay unless that name is taken; audit action `learner.picture_name` (migration 0399). The class page's *Sign in with my pictures* is taps only: two pictures, four numbers, then the picture PIN, through `/signin/pictures`, with the same limits, lockout and answers as the robot name. |
| 0.9 | 2026-12-23 | AP-b4 split: **AP-b4a** *(built)*: the WhatsApp one-time code for adults (migration 0398, site switch `whatsapp_code`, off; the Send SMS hook at `/notify/auth/code`); AP-b4b: WhatsApp messages for adults with only a phone number |
| 0.8 | 2026-12-23 | AP-c split: **AP-c1** *(built)*: every learner from Grade 3 gets a robot name (a word from a list of 40 animals, a dash and four digits, e.g. *Rhino-4721*) when added or moved up into Grade 3; existing learners got one; it never changes. Only the learner (their page), their parents (*Your children*) and the staff who see them (*Show robot name* in the class's sign-in list) can read it; app roles have no column grant (migration 0397). The class page's *Sign in with my robot name* takes the robot name (any case) and the picture PIN; the sign-in service (`/signin/robot`) rate-limits by address and by name, keeps the 5-try lockout, answers an unknown name like a wrong PIN, and never sets a first PIN: a learner with no pictures yet is sent to the class code. Still to build: AP-c2 Junior picture names, AP-c3 limits per device and address with the back-office alert and new-device notices, AP-c4 *I forgot*. |
| 0.7 | 2026-12-23 | AP-b3 *(built)*: adult age groups in impact reports from the kept year and month (migration 0395): the adult's age band (18–24, 25–34, 35–49, 50+) is worked out when they answer and again before every nightly stats run, counted from the first of the birth month on South Africa's date; it replaces the band the adult chose (the account page shows it, with nothing to choose); reports keep reading the band, counts only, groups of 10 and more |
| 0.6 | 2026-12-23 | AP-b split: AP-b1 *(built)*: the neutral age screen (AP-6a) behind the `adult_age_screen` legal switch, migration 0394; AP-b2 to AP-b6 queued (signs of a child and the 14-day deletion, adult age groups in reports, the WhatsApp code, read-only lessons and adult terms, evaluation passes) |
| 0.5 | 2026-12-23 | AP-a2c2 split: AP-a2c2a *(built)*: signed out, the newsletter (News), The Build (My magazines and an issue's flipbook, text and print views), Build together in the code editor and live help sessions ask to register in the same words (`RegisterWays`); AP-a2c2b *(built)*: signed out (no adult and no learner on the phone), Competitions asks to register to take part below the public list, and *My projects* asks in place of sharing to the community project library; badges, the badge wall and certificates already live on the learner's and adult's own pages (*Me*, *Your account*), and the kit store stays adults only, asking adults to sign in, as before; AP-a2c2c: leaderboards for registered people only, which waits for the planning chat (CLAUDE.md §3 gives official competitions public leaderboards) |
| 0.4 | 2026-12-23 | AP-a2c split: AP-a2c1 *(built)*: signed out, the AI helper and the hand-in screens (lesson, school task, remote build) ask to register in the same words as *Register free to keep going* (the area's own reason, then *I'm a learner* with sign in and *I'm an adult* with register free; `RegisterWays`); AP-a2c2: the other registration-only areas (AP-3); AP-a2c3: nothing saved signed out in the editor, simulator and lab |
| 0.3 | 2026-12-16 | AP-17a (owner): learners' birth year and month, entered by the parent, for impact age groups and age categories in competitions and events; organisers see only the category |
| 0.2 | 2026-12-16 | AP-6a (owner): the neutral age screen; full birth date asked, only year and month kept for impact age groups; no quick retry; underage adult accounts paused and moved; higher-risk roles never rely on it |
| 0.1 | 2026-12-16 | First draft from the planning chat (owner, 2026-12-16) |
