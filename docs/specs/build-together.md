# Spec: Build together (live co-editing and voice)

> **Version:** 0.19 · **Date:** 2026-12-24 · **Owner:** Rashid Ishmail · **Status:** Approved in principle (owner decisions 2026-12-02); voice for children is built now but stays switched off until the lawyer's confirmation is recorded (BT-18)
> Depends on: M3 code editor (Blockly, program files), M4 simulator, M5 accounts, classes, teams and family groups (`docs/specs/M5-teach.md`, `docs/specs/M5-family-and-personal.md`), live sessions (`docs/specs/live-sessions.md`), competitions teams (`docs/specs/competitions.md`), the submission kit (`docs/specs/submissions.md`), impact reporting, CLAUDE.md §2, §7 and §8.

---

## 1. Purpose

Learners build and code robots in teams, but a team often isn't sitting at one phone. **Build together** lets members of a class, team or family group **see the same block program live on their own phones, take turns editing it, run it together in the simulator, and talk about it**, so that teamwork, pair programming and helping each other work at a distance too.

Educational value: collaboration and communication are part of CAPS Coding and Robotics; pair programming (driver and navigator) is a proven way to learn to code; explaining a program to someone else deepens understanding.

## 2. Owner decisions (2026-12-02)

*(4, later the same day: children's voice is built now, behind an on/off switch that needs a recorded lawyer confirmation to turn on; BT-18.)*

1. **Existing circles only.** A room can only be opened inside a circle that already exists: the same class, team (class or competition team), club group or family group. No public rooms, no searching for people, no strangers.
2. *(Superseded 2026-12-22, see §2a.)* **Children's voice: the teacher switches it on.** Children talk only in class or team rooms where a teacher has turned voice on, with a parent's consent on file; the teacher (or the parent, in a family room) can listen in; one-tap report; nothing recorded.
4. **Children's voice is built now, behind a platform switch** that starts off and can only be turned on after confirming that a lawyer has approved it (BT-18).
3. **Driver and navigator for everyone.** One member edits (the driver) and everyone else watches every change live. **Any member can request control**; the driver passes it with one tap. There is no everyone-edits mode, at any age.

## 2a. Owner decisions (2026-12-22): permission first, parents accountable for voice

These replace decision 2 and every rule below that gives the teacher a part in children's voice.

1. **Build together is off until an adult switches it on** (BT-23). In a class, team or club group it stays off until the teacher or coach switches it on for that group. In a family group, only a parent can open a room or let the child start one. A parent can always switch it off for their own child (BT-5).
2. **Parents are the one accountable adult for children's voice** (BT-24). The teacher has no voice role: no voice switch, no listening in, no reports. A child taps *Ask to talk*; the request goes to **that child's own parent** (in-app inbox, or WhatsApp once a provider exists) with **Yes** and **No** buttons, for **this session only**; it expires after 30 minutes unanswered or when the room closes. Only children whose parent said yes can talk; the others carry on with picture messages in the same room.
3. **Parents listen muted** (BT-25). A parent whose child is in the room may listen but can't speak (an adult talking to other people's children is the contact §6 bans). Everyone in the room sees **"A parent is listening"** while one is. A parent listens only in rooms their own child is in.
4. **One consent covers it** (BT-26). The parent's *Voice in Build together* consent says that their child may talk with classmates whose parents also agreed, and that those parents may listen. A new wording turns the `children_voice` switch off until the lawyer signs it off again (as BT-C1).
5. **Reports go to the parents and to us** (BT-27). *Report* ends voice for the room and goes to the parents of the children in it and to Robots For All's safeguarding team (safeguarding@), never only to parents.
6. **The school keeps an off switch only** (BT-28). A school, club or foundation can switch children's voice off for its classes (for example during school hours on its premises); it has no approval or listening role.
7. Unchanged: circles only, the daily cap per child, the room time limit (now set in the back office), nothing recorded, and everything behind the `children_voice` legal switch.

## 3. User journeys

### 3.1 Two learners in the same class build together
1. Thandi opens her program and taps **Build together**. She picks people from her class or team list (nicknames), or shows a room QR code to someone next to her who is in the same class.
2. Sipho gets a notice on his phone, taps **Join**, and sees Thandi's blocks move as she works. Thandi is the driver.
3. Sipho taps a block to **point** at it: it glows on both screens. He taps 💬 "Look here", then **Ask for control**. Thandi taps **Pass the controls**; now Sipho edits.
4. Either taps ▶ **Run together**: the simulator plays the same run on both phones. Whoever has the micro:bit taps Flash.
5. They tap **Hand in as a team**: the submission credits both (submissions spec, team crediting).
6. When the last person leaves, the room closes. Each member keeps a copy of the program on their own phone.

### 3.2 A family builds together
A parent and child in the same family group open a room at home or across two homes. Voice between a parent and their own child is allowed (§6.2).

### 3.3 Teachers plan together
Two teachers (or coaches) in the same organisation open a room on a lesson's starter program, talk by voice, and save the result to their own copies.

### 3.4 A class team talks (after step BT-C)
The teacher turns **voice** on for a team room. The children see a 🎙 button (push to talk) and a 🔴 "Your teacher can listen" sign. The teacher can drop in to listen or talk. Anyone can tap **Report**, which ends the voice for everyone and tells the teacher.

## 4. Requirements

### 4.1 Rooms
- **BT-1** A room belongs to one circle: a class, a team, a club group or a family group. Only members of that circle can be invited or join; the server checks membership on every join. Mixed circles are not possible.
- **BT-2** Invitations: pick from the circle's list (nicknames, or first name + initial for staff with Show names), or scan a room QR code that works only for members of the same circle and expires after 10 minutes.
- **BT-3** Up to **4 members** in a room (5 with a teacher or coach); a teacher or coach in the circle can join any of its rooms.
- **BT-4** A room lasts while anyone is in it, and at most 2 hours; the program is never stored in the room after it closes. Every member keeps their own copy on the phone (offline, like any program).
- **BT-5** The teacher can see a class's open rooms (who, how long), join any of them, and switch Build together off for the class. A parent can switch it off for their child. *Built (BT-A3a):* a school's admin can switch it off for the whole school too; rooms already open end within 20 seconds (only the child leaves when a parent switches theirs off).

### 4.2 Editing: driver and navigator
- **BT-6** One driver at a time. The driver's block changes appear on every member's screen within about a second (Blockly change events relayed by the room).
- **BT-7** **Ask for control:** any member can ask; the driver sees the request with **Pass the controls** and **Not now**. If the driver doesn't answer within 30 seconds or leaves, control passes to the asker. A teacher can take control at any time.
- **BT-8** **Point:** any member can tap a block to make it glow on every screen for 3 seconds, with their colour and picture.
- **BT-9** **Picture messages** (no typing, no free text): 👍, "Your turn", "Look here", "Help", "Try it", "Well done". Shown as a picture and spoken by the screen reader; words through i18n.
- **BT-10** **Run together:** ▶ in the simulator plays the same run on every phone (same world, same seed). Flashing a micro:bit stays on the phone that has it. *Built (BT-A2):* every phone starts the same program in the same world at the same moment; the simulator still picks its own seed, so worlds with random parts can differ until the simulator takes a seed from the room (a later step).
- **BT-11** **Undo** belongs to the driver; every change is kept in the program's version history (submissions §3.1), so the team can step back.
- **BT-12** If the connection drops, the member sees "Reconnecting…"; the driver can keep working offline and the room catches up when they return. A member who rejoins gets the current program.

### 4.3 Voice
- **BT-13** **Push to talk** only, low bit rate (about 16 kbps), Wi-Fi by default with a data estimate and "use mobile data" per session.
- **BT-14** Who may talk:

| Who | Voice | Conditions |
|---|---|---|
| Adults with adults (teachers, coaches, staff in one organisation) | ✅ from step BT-B | — |
| Parent with their own child (family group) | ✅ from step BT-B | Parent starts or joins the room |
| Children in a class or team room | ✅ from step BT-C | Each talking child's parent said yes for this session (BT-24) with consent on file; parents may listen muted, "A parent is listening" shown (BT-25); no teacher role (§2a) |
| Children with children from another class, school or club | ❌ never | — |
| An adult alone with a child who isn't their own | ❌ never | Same rule as live sessions: no private one-to-one between adults and learners |

- **BT-15** Nothing is recorded, stored, transcribed or sent to AI. Live audio passes through the media relay only.
- **BT-16** **Report:** one tap ends voice for the room, tells the teacher (or parent), and logs who, when and which room, never audio. *Built (BT-B1):* a report ends voice for the rest of that room's life; who reported (learner or adult) and when are kept a year, listed for owners and support in the back office.
- **BT-17** Voice time limit per room (default 30 minutes, set by the teacher) and a daily cap per child (back office). *Built (BT-B1):* the limit `build_together_voice.minutes_per_room` (5 to 120, 30 by default; set for the platform, a kind of organisation, an organisation or a class); the daily cap per child comes with BT-C.
- **BT-18** **Children's voice switch** (owner, 2026-12-02): voice for children is built with everything else, behind a back-office on/off switch that starts **off**.
  - Turning it **on** opens a confirmation that cannot be skipped: a tick box *"A lawyer has confirmed that children's live voice in Build together, and the parent consent wording, meet POPIA"*, plus the lawyer's name and firm, the date of their confirmation and an optional reference. The switch stays off until all are filled in.
  - Only a platform admin (with MFA) can turn it on; the confirmation, who switched it and when go to the audit log and show next to the switch.
  - Turning it **off** needs no confirmation and works at once: every children's voice session ends at the next sync (within seconds for open rooms).
  - The server enforces it: while the switch is off, the rooms service refuses voice for any room with a child in it, whatever the teacher's room setting.
  - If the consent wording changes later, the switch turns itself off and asks for a new confirmation.

### 4.4 Everything else
- **BT-19** Works at 360 px; keyboard and screen reader friendly (changes announced politely, e.g. "Sipho added Move forward"); WCAG 2.2 AA.
- **BT-20** All words through i18n.
- **BT-21** Impact reporting counts rooms, members, minutes and voice minutes by circle type, counts only, minimum group size 10. *Built (BT-A3b):* measures `together_rooms`, `together_members` (each room's most at once), `together_minutes` and `together_voice_minutes`, by circle type (Kind) and the school or club's splits, counted on the day a room closes.
- **BT-22** Back office: Build together switch per platform and per organisation; voice switches (adults, family, children) and caps; a monitoring panel (rooms open, minutes, reports, costs). *Built (BT-A3b):* Configuration → Build together, owners switch (audited), support sees the monitoring; voice switches and caps come with BT-B and BT-C.

## 5. Technical architecture

- **Rooms service:** a new Worker **`apps/rooms`** on `/rooms/` with a **Durable Object per room** (WebSocket, hibernation), the only holder of the rooms binding and the key that signs media-server tokens (ADR-0024). It checks the learner or staff session and circle membership (through Supabase with a least-privilege role) on every join.
- **Edits:** Blockly change events (JSON) relayed in order through the room; the driver's phone is the source of truth; a joining member gets a full snapshot. No CRDT library is needed with one driver.
- **Voice:** WebRTC through the **same self-hosted media server as live sessions** (ADR-0022, `docs/specs/live-sessions.md` step LS-1), on our own domain so it can be zero-rated; the rooms service issues short-lived tokens with permissions (talk, listen). No peer-to-peer IP sharing between children's phones. One media server, one set of safeguards and costs for both features.
- **Data:** no new tables for programs. New tables: `room_log` (room id, circle, members, start, end, voice minutes, reports; no content), `voice_consent` (parent's consent per child), switches in site settings.
- **Size:** the Build together code loads only when a room opens; under 30 KB compressed before voice; the voice code loads only when voice is used.
- **Offline:** the editor works offline as today; rooms need a connection.

## 6. Privacy, child safety and threat notes (POPIA)

- **Who can reach a child:** only members of the child's own circle; the server checks every join; room QR codes expire and only work within the circle.
- **Grooming and bullying:** no strangers, no free text, no private adult-child voice, teacher listen-in with a visible sign, one-tap report, time limits, teacher and parent off switches.
- **Voices:** CLAUDE.md §4 says children's *recorded* voices are filtered on the phone and never uploaded. Live voice is not recorded, but a child's voice does leave the phone through the relay. This is a new kind of processing: it needs parent consent (BT-14), and the children's voice switch can't be turned on until a lawyer's confirmation is recorded (BT-18).
- **No content kept:** no audio, no messages, no program copies in the room after it closes; logs hold counts and times only.
- **IP addresses:** voice goes through the relay, so children's phones never see each other's addresses.
- **AI:** none in rooms. The helper is not in the room.
- **Threats:** someone joining a room they shouldn't (membership check on every join, expiring QR); a member recording another's voice with another app (can't be prevented; covered by class rules and the consent wording); data cost (push to talk, Wi-Fi default); a teacher misusing listen-in (the 🔴 sign and the audit log).

### 6a. Owner exception: the mock-up video (2026-12-21)

The Build together mock-up video may **show** children's voice as it will work once switched on (the parent's *Yes* for the session, *A parent is listening*, push to talk, *Report*; owner 2026-12-22, §2a), although `children_voice` stays off until the lawyer signs off. Conditions:
- every frame carries the label **"Mock-up · voice not yet available"**;
- **captions only**: no child's voice, real or synthetic, in the audio;
- **internal only** until the owner records the lawyer's sign-off on `children_voice`; then it may be shown outside with the label kept until voice is live.

This changes nothing in the product: the switch, consent and parent rules in §2a, §4 and §6 stand.

## 7. Cost, accessibility and scale

- Editing costs almost nothing (small WebSocket messages; Durable Objects bill by use).
- Voice is the cost: relay traffic per minute. Caps (BT-17) and the monitoring panel keep it bounded; who pays above a free cap is for the funding model (on hold).
- Free at the core: co-editing, pointing and picture messages are free for everyone. Voice above a cap may become a funding-model candidate.
- Accessibility: picture messages and pointing work for children who can't read yet and for deaf learners; screen readers announce changes.

## 8. AI opportunities

None in rooms for now. Later, with the owner's approval: the helper could explain "what changed since you joined" from the program diff (no names, no audio).

## 9. Risks

| Risk | Mitigation |
|---|---|
| A child meets an unsafe adult | Circles only; no private adult-child voice; teacher listen-in; report; audit log |
| Bullying between children | Picture messages only; push to talk; report ends voice; teacher sees rooms |
| Data cost | Push to talk, low bit rate, Wi-Fi default, data estimate |
| Relay cost | Caps, monitoring, voice switches |
| Clashing edits | One driver at a time |
| Legal exposure for live children's voice | Parent consent; switch off until a lawyer's confirmation is recorded; switch turns off if the consent wording changes |

## 10. Roadmap

| Step | Scope |
|---|---|
| **BT-A** | Rooms service and ADR; rooms inside circles; driver and navigator with Ask for control; pointing; picture messages; Run together; reconnecting; teacher and parent views and off switches; back-office switch and monitoring; impact counts |
| **BT-B** | Voice for adults and for a parent with their own child: push to talk through the live sessions media server (needs LS-1 and LS-2), data warnings, caps, report |
| **BT-C** | Voice for children in class and team rooms: teacher switch per room, parent consent, listen-in with 🔴 sign, report, time limits, **behind the children's voice switch (BT-18), off until a lawyer's confirmation is recorded** |
| | BT-A is built in three parts: **A1** the rooms service and database (circles, switches, tickets, room rules, counts); **A2** the editor's Build together panel; **A3** the teacher, parent and back-office screens, and switching off rooms already open |
| Owner action | The lawyer reviews children's live voice and the consent wording; the owner records the confirmation and turns the switch on |

## 11. Acceptance criteria

- A learner can only invite or be joined by members of the same class, team, club group or family group; the server rejects anyone else, including with a copied QR code.
- With two phones in a room, the driver's block change shows on the other within about a second; only the driver can edit; Ask for control passes control when accepted or after 30 seconds without an answer.
- Pointing makes the block glow on both phones; picture messages show and are read by a screen reader.
- Run together shows the same run on both phones.
- After the room closes, no program, message or audio is kept by the server; `room_log` holds counts and times only.
- Children's voice switch: it can't be turned on without the lawyer confirmation fields; turning it on is audited; turning it off ends children's voice at once; with it off the server refuses children's voice even if a teacher turned voice on for the room; changing the consent wording turns it off.
- Voice (after BT-B and BT-C): no child can talk unless the teacher turned voice on for that room and a parent's consent is on file; the 🔴 sign shows when the teacher can listen; Report ends voice and alerts the teacher; no audio is stored or sent to AI.
- Teacher and parent off switches work at once.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-02 | First version. Owner: circles only; children's voice switched on by the teacher, after the lawyer review; driver and navigator for everyone, any member can ask for control |
| 0.2 | 2026-12-02 | Owner: children's voice (BT-C) built now, behind a back-office switch that starts off and needs a recorded lawyer confirmation to turn on (BT-18); the lawyer stop in the roadmap becomes an owner action |
| 0.3 | 2026-12-02 | Queue audit: voice uses the live sessions media server (ADR-0022) instead of a separate relay, so BT-B follows LS-1 and LS-2; rooms service ADR numbered ADR-0024 |
| 0.4 | 2026-12-08 | BT-A split into A1 (rooms service), A2 (editor) and A3 (teacher, parent and back-office screens) |
| 0.5 | 2026-12-08 | BT-A2 built: rooms from the code editor; the program follows as changes (the whole program again if one doesn't apply); Run together has no shared seed yet (BT-10) |
| 0.6 | 2026-12-08 | BT-A3 split into A3a (teacher, school and parent switches; the rooms service checks them every 20 seconds, so "off works at once" means within 20 seconds for rooms already open) and A3b (back office and impact counts) |
| 0.7 | 2026-12-08 | BT-A3b built: back-office switches and monitoring; impact measures (BT-21, BT-22). BT-A done |
| 0.8 | 2026-12-16 | BT-B split into B1 (database: voice switches for adults and families, who may talk given who is in the room, the room's talking time, Report; migration 0258), B2 (rooms service voice tokens) and B3 (push to talk in the editor). Adults may talk in any room of their circle while no child is present; a child present needs a family group and every adult present to be that child's guardian, else no voice until BT-C |
| 0.9 | 2026-12-16 | BT-B2 built: the phone asks over the room's connection; the rooms service checks the database and gives a 10-minute microphone-only token for the media server room `together-<room>` (identity a keyed hash, no name); a minute is added each minute while voice is on; voice ends for everyone (media room deleted) on Report, a switch turned off, a join or leave that changes the answer, the time cap, or the room closing. Without the media server's key voice says "not available" |
| 0.10 | 2026-12-16 | BT-B3 built: *Talk by voice* in the Build together panel; on mobile data (or data saver) an estimate (about 0.12 MB a minute per voice) and *Use mobile data* first; *Hold to talk* (pointer or Space/Enter) turns the microphone on only while held; who is talking; *Leave voice*; the minutes left; each reason voice is off in plain words. The media client loads only when someone joins voice. BT-B done; people checks in `docs/test-plan.md` B395 |
| 0.11 | 2026-12-16 | BT-C1 built: the `children_voice` legal switch with the lawyer's sign-off tied to the consent wording version (a new wording turns it off), parent consent per child, the teacher's voice switch per class or team room, children's reasons (teacher, consent, daily time) and each child's daily minutes (30 by default, platform setting); migration 0259 |
| 0.12 | 2026-12-16 | BT-C2 built: the rooms service counts children's minutes per child while they talk, passes the children's reasons on, and tells every phone when children are talking (for the 🔴 sign) |
| 0.13 | 2026-12-16 | BT-C3a built: the parent's *Voice in Build together* consent (only while the switch is on, for the current wording version); the 🔴 *Your teacher can listen in* sign while children talk; the children's reasons in plain words |
| 0.14 | 2026-12-16 | BT-C3b built: the teacher's *Voice for children in this room* switch per open class or team room, in the class's Build together rooms, only while the switch is on |
| 0.15 | 2026-12-16 | BT-C3c built: the back office's *Children's voice* section (state, the lawyer's confirmation with the BT-18 fields, the consent wording version). BT-C done; people checks in `docs/test-plan.md` B396 |
| 0.16 | 2026-12-21 | Planning: §6a owner exception for the mock-up video (voice shown with a "Mock-up · voice not yet available" label on every frame, captions only, internal only until the lawyer signs off) |
| 0.17 | 2026-12-22 | Planning, owner 2026-12-22: §2a permission first and parents accountable for children's voice (BT-23 to BT-28): Build together off until the teacher, coach or parent switches it on; each session's voice approved by the child's own parent; parents listen muted with "A parent is listening"; one consent; reports to parents and our safeguarding team; the school keeps an off switch only; the teacher's voice role removed (replaces decision 2); §6a video wording updated |
| 0.18 | 2026-12-22 | Built BT-D (#742): BT-23 permission first (0375); BT-24 parents' Yes or No per child and room, consent wording 2.0, the school's off switch (0376); BT-25 *Ask to talk*, muted listening through `/rooms/listen` and *A parent is listening*; BT-27 reports to the room's parents and the safeguarding address set in the back office (0377) |
| 0.19 | 2026-12-24 | Modules MOD-g4u to MOD-g4w (migration 0432): picture messages (BT-9), passing the driving (Ask for control and Pass, BT-7) and rooms in family groups are sub-switches of the module, all on, read per organisation and class. Off, the room drops picture messages, or keeps the driver until they leave (an adult can still take control), or families have no rooms and open ones end at the next check; nothing is deleted |
