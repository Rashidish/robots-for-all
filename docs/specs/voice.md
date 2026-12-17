# Voice: read-aloud across the platform

> **Version:** 0.15 · **Date:** 2026-12-16 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-14, planning chat)

## 1. Purpose

Many of our learners can't read yet (Grades R–2), read English as a second language, or have parents who don't read English. One voice pipeline makes fixed text speakable everywhere: made once, reviewed, saved for offline, served from our own domain. Junior comes first.

## 2. Owner decisions (2026-12-14)

- **Made once, never live.** Audio is generated from final, reviewed text in the back office, then served as files. No text-to-speech call at the moment a learner listens.
- **Our own open-source voice for English:** Kokoro (Apache 2.0), run by us. A paid South African provider for home languages until open voices are good enough (Qfrency/CSIR first; ElevenLabs, ReadSpeaker or Narakeet to test).
- **Never a child's voice**, real or cloned. The owner may clone his own voice, with consent recorded.
- **Every file listened to by a person** before it is published, and labelled "voice made with AI".
- **The device's own text-to-speech** stays the free, offline fallback where no file exists yet.

## 3. Requirements

| ID | Requirement |
|---|---|
| VO-1 | **One pipeline** in the back office (`apps/admin`): pick text (a lesson step, mission, story page, topic, question), choose voice and language, generate, listen, approve or redo. Every library uses it; no library builds its own. |
| VO-2 | **Voice register**: each voice has a provider, licence (recorded, with a link), languages, whether it is AI or recorded, and whether commercial redistribution is allowed. A voice without a recorded licence can't be used. Not Piper, XTTS or F5-TTS until their model and voice licences allow commercial use. |
| VO-3 | **Kokoro runs on our own machine** (the live server off-peak, or a laptop), never in the browser. Text goes to no outside service for English. |
| VO-4 | **Outside providers** get only the published text, never learner data. Their commercial and redistribution terms are checked and recorded before first use (lawyer-review row). |
| VO-5 | **Review**: a person listens to the whole file and ticks it; native speakers review each home language. A file is tied to a hash of its text: when the text changes, the file goes back to review and the player falls back to device voice until it is approved. |
| VO-6 | **Pronunciation list** in the back office: names, "micro:bit", rand amounts, part names, per language. Applied before generating. |
| VO-7 | **Files**: Opus in Ogg (MP3 fallback for old phones), mono, about 24 kbit/s (about 1 MB per 5 minutes); served from our domain; saved for offline with the lesson or topic; counted in the lesson's data budget only when the learner taps play or chooses "Save audio". |
| VO-8 | **Player**: one shared, accessible "Read to me" button (play, pause, back 5 seconds, speed 0.75–1.25×), keyboard and screen-reader friendly, the current sentence highlighted where the text is on screen. Label "Voice made with AI" when the file is AI. |
| VO-9 | **Fallback**: no approved file → the device's text-to-speech reads the text (label "Phone's voice"). Offline with no file and no device voice → the button is hidden. |
| VO-10 | **Never children's voices**: no recording of learners, no cloning anyone but the owner (consent recorded). |
| VO-11 | **Module switch** (modules spec): Voice on or off for the platform and per organisation, and per library (Junior, lessons, Cyber, parent messages, courses, events). |
| VO-12 | **Counts only**: plays per file for impact reporting (anonymous, minimum group 10); nothing per learner. |

## 4. Where voice is used (in order)

1. **Junior (Grades R–2):** missions, story pages, part cards and every instruction. First.
2. **Lessons:** "Read to me" on each PRIMM step and on safety notes (spoken warnings on craft knife, glue gun and battery steps).
3. **Cyber library:** the books read aloud (CY-7), plus the parent discussion prompt.
4. **Parent engagement:** the weekly question and its Try at home as a short voice note on WhatsApp and in the inbox, made once per question.
5. **Home languages:** the same lesson heard in a home language once its spoken version is reviewed.
6. **Machines and Electronics topics:** how it works, read aloud.
7. **Simulator and blocks:** blocks say their name when tapped (Junior and Grade 3); pre-made robot phrases ("Too close!") a program can play.
8. **Teacher courses:** narrated modules to listen to offline.
9. **Competitions and events:** pre-made countdowns and announcements for the big screen.
10. **Accessibility:** voice adds to proper screen-reader support; it never replaces it.

## 5. Threat notes

A provider keeping or training on our text (published text only; terms recorded, VO-4); a voice licence that forbids commercial use (register, VO-2); stale audio after a text edit (hash, VO-5); a cloned voice used without consent (owner only, VO-10); data costs (play or save only, VO-7); a fake "official" voice note (parent messages come only from our verified channel).

## 6. Acceptance criteria

- A Junior mission plays an approved AI file offline after first load, labelled "Voice made with AI".
- Editing the mission text sends its file back to review and the player uses the phone's voice until approval.
- A voice with no recorded licence can't be selected in the pipeline.
- No request to an outside voice service happens when a learner presses play.
- Switching Voice off for an organisation hides the button for its members.

## 7. Work plan (queued in `docs/next.md`)

- VO-a: voice register, pronunciation list and pipeline in the back office, with Kokoro (VO-1 to VO-6).
- VO-b: the shared player, file format, offline saving and fallback (VO-7 to VO-9).
- VO-c: Junior voiced (missions, stories, part cards).
- VO-d: lessons and safety notes; then Cyber, parent voice notes, topics, simulator, courses and events in that order.
- ⏸ **Owner:** choose the home-language provider after the terms check and native-speaker listening tests; decide whether to clone your own voice.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.4 | 2026-12-16 | VO-c1 built: **phrase lists** for short fixed words (Junior directions, praise): `content/voice/phrases/<lang>.json` with `voice`, `credit`, `reviewed_by` and `clips` (`text`, the exact words; `audio`; optional `mp3`), each clip at most 120 KB, checked at build (`voice/phrases.ts`; unreviewed lists stay off the site). On Junior's missions page the one-voice desk speaks through `voice/clip-speaker.ts`: when the words to say match a clip (whitespace aside) the recording plays, else the phone's voice says them; a clip that can't play is said by the phone. Matching on the words means an edited phrase never plays its old recording (VO-5). *Voice made with AI* shows under the tools while speaking is on and AI clips exist. The speak button is hidden when the voice switch is off, or the learner's school switched voice off (kept module list). |
| 0.5 | 2026-12-16 | VO-c2 built: Junior stories and part cards speak through the same clip speaker (`voice/page-voice.ts` gives each Junior page the voice switch and the phrase list). On stories only the helper's spoken directions use it; characters keep their own filtered voices. With voice off on the site or for the learner's school, the helper and part cards say nothing; sounds still play. |
| 0.6 | 2026-12-16 | VO-d1 built: **Read to me on lesson pages**, behind the voice module's lessons sub-switch (site switch `voice_lessons`, on; `voice.lessons` in the register, migration 0248). The player reads the lesson's safety notes first, as a page of their own (adult help and each note), then one page per `##` step. A lesson's recording lives in `content/lessons/<id>/narration/<lang>.json` and is tied to the hash of its safety notes and body together (`voice/lesson.ts`), so editing a note or a step sends it back to review. Plays count as `lesson.<id>` (VO-12). |
| 0.7 | 2026-12-16 | VO-a1 built: Configuration → **Voices** (`apps/admin/src/pages/voices.astro`, migration 0249). The voice register keeps each voice's provider, kind (AI or a person's recording), languages, licence name and link, and whether the licence allows commercial redistribution; `voice_usable()` is true only with all three (VO-2), and Piper, XTTS and F5-TTS can't be marked usable. A person's recording or a clone needs the reader confirmed as an adult, and a clone is the owner's own with the date their consent was recorded (VO-10). The pronunciation list keeps one way to say each word per language, applied to whole words, longest first, before a file is made (VO-6, `lib/voice.ts`). Owners change the register with a reason; owners and content editors the pronunciations; admins read; every change is audited. |
| 0.8 | 2026-12-16 | VO-a2a built: `npm run voice-make -- --kind cyber --id <topic> --lang en --voice <voice> --credit "…" --pronunciations <list.json>` makes a topic's Read to me files on our own machine (`scripts/voice-make/`). It cuts the text into the player's pages, gives the voice the pronunciation list's spelling of whole words (the page keeps its own words), matches the voice's word timings back to each page word (never going back), writes `page-N.opus` (24 kbit/s) and `page-N.mp3` with ffmpeg (each at most 600 KB) and `narration/<lang>.json` with `voice: ai`, the credit, `text_hash` and `reviewed_by: null`, so nothing reaches the site until a person listens to it all. The voice is any command; the default is the Kokoro helper (`kokoro_say.py`). Lessons, the export from the back office and approval come in VO-a2b. |
| 0.9 | 2026-12-16 | VO-a2b1 built: `voice-make --kind lessons` reads a lesson's safety notes first, then its steps, exactly the text the lesson page hashes (`voice/lesson.ts`); a translation's notes come from `safety_notes`. Configuration → Voices has **Download** for one language's pronunciation list (`/voices/pronunciations?language=en`), the JSON `--pronunciations` reads, longest words first. |
| 0.10 | 2026-12-16 | VO-a2b2 built: Configuration → Voices → **Read to me files** (`/voices/narrations`). Upload: the narration file with `reviewed_by: null` and exactly the recordings it names (each at most 600 KB, 20 MB in all) go into one pull request through the GitHub App. Listen (`/voices/listen`): every page's recording, streamed from the repository through the back office, beside a link to the page on the drafts preview; each *I heard all of page n* tick opens only once that page has played to the end; approving needs the reviewer role, a reviewer name, and for a home language a reviewer who reads it, and opens a pull request that changes only `reviewed_by` (VO-5). Uploads and approvals are in the audit log (`voice.narration_uploaded`, `voice.narration_approved`). |
| 0.11 | 2026-12-16 | VO-d2a built: **Read to me on Try at home pages** (`/home/<lesson>/`, where Cyber's parent discussion prompts and every lesson's Try at home live), behind the voice module's home sub-switch (site switch `voice_home`, on; `voice.home` in the register, migration 0250). The shared player replaces the page's old phone-only button: the question for the parent is read first, as a page of its own, then the Try at home steps. A recording lives in `content/home/<lesson>/narration/<lang>.json`, tied to the hash of the question and the section's Markdown (`voice/home.ts`); `voice-make --kind home` reads the lesson's `home_question` and its `## Try at home` section (found by position, so translations work), and the back office's Read to me files take the `home` kind. Plays count as `home.<lesson>` (VO-12). Parent voice notes in the inbox and on WhatsApp come in VO-d2b. |
| 0.12 | 2026-12-16 | VO-d2b built: **parent voice notes in the inbox**. The weekly question in the parent's inbox has *Listen* (and *Stop*), behind the same home sub-switch (`voice_home`, now *Read to me for parents*) and hidden when the parent's organisation switched voice off. It plays a reviewed recording of exactly the question's words when there is one, else the phone's own voice reads it in the message's language; *Voice made with AI* shows beside an AI recording. Recordings are one phrase list per language, `content/home/voice/<lang>.json` with the audio beside it (the VO-c1 format and checks, `voice/weekly.ts`), made with `npm run voice-make -- --kind weekly --lang en …` (one clip per reviewed question, named by week and band, at most 120 KB) and kept off the site until `reviewed_by` is set; an edited question no longer matches, so its old recording is never heard (VO-5). Its Try at home is one tap away with its own Read to me (VO-d2a). The same note on WhatsApp waits for a provider (VO-d2c). Listening in the inbox is not counted yet. |
| 0.15 | 2026-12-16 | VO-d5 built: **spoken countdowns on the competition big screen** (use case 9), behind the voice module's new events sub-switch (site switch `voice_events`, on; `voice.events` in the register, migration 0261). The screen shows *🔊 Sound on* (browsers let a page speak only after a tap); once on, it says *One minute left*, *Ten seconds*, *Three*, *Two*, *One* and *Time's up!* as a table's clock crosses each, once however many tables cross it in the same second, and nothing for a table it has only just seen or whose clock started again (`competitions/callouts.ts`). The words are translation keys (`comp_voice_*`); a reviewed phrase recording of exactly those words (`content/voice/phrases/<lang>.json`) plays before the phone's voice. The screen is often signed out, so only the site switches apply there. |
| 0.14 | 2026-12-16 | VO-d4 built: **Read to me on teacher course modules** (use case 8), behind the voice module's new courses sub-switch (`voice_courses`, on; migration 0254): each section of the module (Example, Try together, Your turn) is a page; a reviewed recording in `content/courses/modules/<id>/narration/en.json` (`voice-make --kind courses`, uploaded and heard in the back office like the others) plays before the phone's voice, and *Save audio* keeps it for listening offline; plays counted as `courses.<module>`. Done before the simulator phrases, which wait for the simulator's fixed words to be listed. |
| 0.13 | 2026-12-16 | VO-d3 built: **Read to me on Machines and Electronics topics** (how it works, read aloud; §4.6), the same player as Cyber, behind the voice module's topics sub-switch (site switch `voice_topics`, on; `voice.topics` in the register, migration 0251). Recordings are the existing narration files, `content/machines/<id>/narration/<lang>.json` and `content/electronics/<id>/narration/<lang>.json`, made with `voice-make --kind machines` or `--kind electronics` and tied to the hash of the topic's body in the language shown. Plays count as `machines.<id>` and `electronics.<id>`. The Machines topic page's CI size line moves from 70 KB to 80 KB for the player. |
| 0.3 | 2026-12-16 | VO-b2 built: **Save audio** (shown when a page has a recording) fetches every page's recording, the MP3 on phones without Opus, so the service worker keeps them for offline; it says when it's done or that it couldn't save. **Play counts** (VO-12): the first time each page starts reading while the page is open, one play is queued on the phone (`voice/plays.ts`) and sent signed out to `count_voice_plays` (migration 0247, at most 20 at a time, counter limit, a queued play keeps its day up to 2 days back). It adds 1 to `voice_plays` in the impact stats by item (`<kind>.<id>`), voice (recording or phone), language and learner or adult; no event table, nothing about the person or phone. The back office's report builder lists *Read to me plays* (minimum group 10). |
| 0.2 | 2026-12-16 | VO-b1 built: the **voice module** (core learning, register and migration 0246; site switch `voice`, on), hidden for members of an organisation that switched it off (`apps/web/src/voice/module.ts`: the phone's kept module list, an adult's refreshed when online). The shared player is Cyber's Read to me (`components/ReadAloud.astro`, `read/player.ts`), now with Back 5 seconds (a recording goes back 5 s; the phone's voice starts its paragraph again), Slower and Faster (0.75 and 1.25×, one at a time) and a label for the voice reading the page: the recording's credit and *Voice made with AI*, or *Phone's voice*. The narration file (`content/<kind>/<id>/narration/<lang>.json`) is the voice file format: it now needs `text_hash`, the SHA-256 of the text it reads, whitespace-normalised (`voice/hash.ts`, VO-5); a recording of other words is left off the page and the phone's voice reads it. A page may carry an `mp3` beside its Opus, played where the phone can't play Opus (VO-7). Per-library sub-switches come with each library's voice (VO-c, VO-d). |
| 0.1 | 2026-12-14 | First draft from the planning chat (owner, 2026-12-14) |
