# Spec: Radio between two on-screen micro:bits

> **Version:** 0.4 · **Date:** 2026-11-29 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-11-29: "make this to be addressed")
> Depends on: M3 code editor (`docs/specs/M3-code.md`, radio blocks in §"MakeCode categories"), the on-screen micro:bit (ADR-0006: the micro:bit Foundation's MicroPython simulator, self-hosted in a same-origin iframe), program files (`packages/blocks/src/program.ts`), Electronics maps (`docs/specs/electronics.md` §5, the rhino tracker collar), CAPS Senior Phase (`docs/caps-senior-codes.md`).

## 1. Purpose

The radio blocks (set group, send number, string or value, on received) already exist and work on a **real** micro:bit. On screen, a program can send, but there is **no second micro:bit to receive**, so a learner without two real boards can't try radio at all.

The gazetted Senior Phase CAPS puts **radio between two micro:bits in Grade 7** (Table 2-8, Table 2-9: "TWO microcontrollers for basic radio communication"). Most schools we serve have no micro:bits, or one. Two micro:bits **on one screen** make the topic free.

**Assumption challenged: why not radio between two learners' phones?** That needs a server relaying messages between children, which is messaging between users (CLAUDE.md §7: moderation, threat model, no adult–child channels) and costs data. Two micro:bits on one screen, or in two tabs on the same device, teach exactly the same ideas offline, with nothing leaving the device.

## 2. Scope

**In scope**
- A **second on-screen micro:bit** in the code editor, each with its own program.
- **Radio relay** between the two: packets go from one to the other when their groups match.
- **Saving and opening** a two-micro:bit project; **flashing** each program to its own real micro:bit.
- **Two tabs on the same device** can also talk (step 2), offline.
- One **radio lesson** for Grade 7 (step 3).

**Out of scope**
- Radio between different devices or learners over the internet (§1).
- More than two micro:bits; radio in the 2D robot world (a robot that obeys a remote micro:bit comes later, if lessons need it).
- Signal strength that changes with distance: the on-screen value is fixed and explained in the lesson.

## 3. User journeys

- **Grade 7 learner, no micro:bits:** opens the editor, drags *radio set group 1* and *on button A pressed → radio send number 5*. Taps **Add a second micro:bit**. A tab row appears, **micro:bit 1 · micro:bit 2**. On micro:bit 2 they build *on radio received number → show number*. They press A on micro:bit 1 and see 5 on micro:bit 2.
- **Group mismatch:** micro:bit 2 is set to group 2; nothing arrives. The learner finds the bug (CAPS C.4).
- **Phone at 360 px:** the two micro:bits sit one above the other (scrolling), or as tabs on the smallest screens, with a small "📶 received" flash on the one that receives so the learner sees the packet arrive even when it's off screen.
- **Teacher with two real micro:bits:** saves the project, then flashes micro:bit 1's program to one board and micro:bit 2's to the other.
- **Rhino collar lesson:** micro:bit 1 is the collar (sends temperature every 2 s); micro:bit 2 is the ranger's receiver (shows it, beeps above a limit). It matches the rhino collar map in Electronics.

## 4. Functional requirements

| ID | Requirement |
|---|---|
| SR-1 | **Add a second micro:bit** (button in the simulator panel) shows a second on-screen micro:bit and a **micro:bit 1 / micro:bit 2** switch for the blocks workspace. Each micro:bit has its own program. **Remove** returns to one. |
| SR-2 | The second simulator loads **only when added** (same self-hosted files, already cached), so a one-micro:bit editor costs nothing extra. |
| SR-3 | **Relay:** the editor listens to each simulator's radio output (its postMessage API) and passes each packet to the other simulator's radio input when the radio is on and the **groups match**. Number, string and name-value packets all work. Signal strength reads a fixed value. |
| SR-4 | **Run and Stop** run both micro:bits together; each has its own A, B, logo and shake controls. |
| SR-5 | **Seeing the packet:** a short "📶" mark and screen-reader announcement on the receiving micro:bit, so the learner sees a packet arrive (WCAG 2.2 AA). |
| SR-6 | **Saving:** a project with two micro:bits saves both programs in one file. The program file format gains an optional second program; older files (one program) open unchanged; a one-micro:bit editor opening a two-program file asks which to open or shows both. |
| SR-7 | **Flashing:** "Send to micro:bit" asks which program (1 or 2) when there are two. |
| SR-8 | **Lesson starter programs** can be a pair (`starter_program` may name a two-program file), so a lesson opens with both micro:bits ready. |
| SR-9 | **Two tabs, same device** (step 2): with the setting "Talk to my other tab" on, radio packets also pass between two editor tabs on the same device through `BroadcastChannel`. Nothing goes over the network. |
| SR-10 | Works **offline** like the rest of the editor; all words through i18n. |

## 5. Non-functional requirements

- **Size:** the relay and the switch add under 5 KB of JavaScript to the editor; no new dependency.
- **Low-end phones:** two simulators running together stay usable on a low-end Android phone (people check in the test plan). If the phone is too slow, the editor offers tabs (one micro:bit running visibly at a time, both still running).
- **CSP:** messages only to and from our own origin (as today, `postMessage(message, window.location.origin)`).

## 6. Technical notes

- The vendored MicroPython simulator already reports radio packets it sends and accepts packets in. If the vendored version lacks either message, Claude Code checks the simulator's documented API first; if the version must change, `scripts/vendor-simulator.mjs` pins the new one and the PR records it (ADR-0006).
- The relay is a small pure function (packet + both groups + radio on/off → deliver or not), unit-tested.
- The blocks' MicroPython output doesn't change: the same program runs on a real micro:bit.

## 7. Security, privacy and child safety

- **No network:** packets stay inside the page (step 1) or the device (step 2). No new personal data, nothing stored except the learner's own project file.
- **Threat notes:** no messaging between users, so no moderation is needed; `BroadcastChannel` only reaches the same browser on the same device and origin.

## 8. Acceptance criteria

- [ ] Adding a second micro:bit shows it and the switch; removing it returns to one (e2e at 360 px).
- [ ] Button A on micro:bit 1 sends a number that micro:bit 2 shows; with different groups nothing arrives (e2e).
- [ ] String and name-value packets arrive (unit test on the relay, e2e for one).
- [ ] A two-program project saves, reopens and flashes either program (unit and e2e; flashing with the existing WebUSB fake).
- [ ] Works offline (e2e offline).
- [ ] Two tabs on the same device exchange packets when the setting is on (e2e with two pages).
- [ ] People checks (test plan): two simulators on a low-end Android phone; the radio lesson run with a Grade 7 class; the same programs on two real micro:bits.

## 9. Work plan

1. *(built 2026-11-29)* **SR-a: two on-screen micro:bits and the relay** (SR-1 to SR-8, SR-10).
   - No simulator change was needed: the pinned upstream (v0.2.3) already sends `radio_output` (each packet's bytes), reports `radio: { enabled, group }` in `ready` and `state_change`, and takes `radio_input`. Upstream's receiver doesn't check groups, so the editor's relay does (`apps/web/src/code/radio.ts`).
   - **Add a second micro:bit** under the on-screen micro:bit; a **micro:bit 1 · micro:bit 2** switch swaps which program the workspace shows (the other is kept as its blocks or typed Python); micro:bit 2 has no Robot view; **Remove micro:bit 2** asks first. Run, Restart and Stop on either run both. "📶" and a screen-reader announcement on the micro:bit that receives.
   - Saving: My programs and program files keep micro:bit 2's program as `second` (optional; one-program files open unchanged, and a two-program file opens with both). A lesson's starter program can be such a file (SR-8). **Download .hex** and **Send to micro:bit** use the micro:bit chosen under *Which micro:bit's program?* (SR-7); the file is named `…-microbit-2.hex`.
   - Size: +1.5 KB on the editor (293.4 KB of 450 KB).
2. *(built 2026-11-29)* **SR-b: two tabs on the same device** (SR-9).
   - A **Talk to my other tab** tick box under the micro:bits, off by default and remembered on this phone only. When it's on, each packet a micro:bit sends also goes through `BroadcastChannel` (`rfa-radio`) with the sender's radio state, and reaches every micro:bit in the other tab whose radio is on in the same group (`apps/web/src/code/radio-tabs.ts`). Only pages of this site in the same browser on the same device receive it; nothing goes over the network.
3. *(built 2026-11-29)* **SR-c: radio lesson** `p2-radio-01` *Rhino collar: send a reading by radio* (Grades 7–9; CAPS C.1–C.4, R.6, R.7, D.4, D.7; electronics `microcontroller` and `radio-bluetooth` once those topics exist), with a two-program starter, answer sheet and build test; `in_review`.
   - `content/lessons/p2-radio-01`, `in_review`, Grades 7–9, 60 minutes: the collar sends the temperature every 2 s on group 7; the ranger's micro:bit shows it and beeps above 30. Investigate includes the group-8 bug and signal strength; Make is the learner's own two-micro:bit tracker. Starter `programs/rhino-collar.rfa.json` holds both programs. `electronics` topics are left out until those topics exist (Electronics E-2); the lesson's Teacher notes point to the collar map. Build test and phone check: test plan B74.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-29 | First version: two on-screen micro:bits with a radio relay, two tabs on one device, a Grade 7 radio lesson; approved |
| 0.2 | 2026-11-29 | SR-a built: two on-screen micro:bits, the relay, saving both programs, choosing which to download or send |
| 0.3 | 2026-11-29 | SR-b built: two editor tabs on the same device talk by radio when "Talk to my other tab" is on |
| 0.4 | 2026-11-29 | SR-c built: the Rhino collar radio lesson `p2-radio-01` (in review) |
