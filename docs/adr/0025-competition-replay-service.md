# ADR-0025: The competition replay service

- **Status:** Accepted (follows the competitions spec §6, approved in principle 2026-11-30)
- **Date:** 2026-12-03
- **Decider:** Rashid Ishmail (spec); Claude Code (how)

## Context
Competitions CPT-2 (`docs/specs/competitions.md` CP-4, CP-5) needs simulator entries scored so that a
score can't be faked on the phone, entries made offline to count when they were saved inside the
window, and a limit on attempts. The spec (§6) asks for the server to replay each entry in a Worker
with `packages/sim`, the engine the editor uses. CLAUDE.md: secrets only in Workers, least privilege,
no new dependencies, low data.

## Options considered
| Option | Notes |
|---|---|
| A. The phone sends its score | Rejected: anyone can type a score |
| B. A database function scores the run | Rejected: the engine is TypeScript; a second engine in SQL would drift |
| C. Add replay to an existing Worker (certificate service, helper) | Rejected: each Worker holds one kind of secret; mixing widens what a bug can reach |
| D. **A small Worker on `/compete/`** that replays the recorded robot calls and writes the score | Chosen |
| E. Run the learner's MicroPython in the Worker | Later (CPT-2b): needs a headless MicroPython build in a Worker |

## Decision
- `apps/compete` (route `robotsforall.org.za/compete/*`) is the only place a competition score is written.
- The phone sends the program, the robot calls it made (with the 20 ms step each arrived at), when the
  learner pressed Stop, and when the entry was saved. The service asks the database **as the entrant**
  (`start_competition_entry`): may they enter, inside the window on the server's clock (an offline entry
  counts if saved inside it and sent within 7 days), with attempts left. It gets a five-minute ticket.
- The service rebuilds the course (with the competition's maze number), replays the calls in the
  engine (`packages/sim` `replay`), and records that run with the ticket **as the service role**
  (`record_competition_entry`, which only the service role may call; it checks the attempts again
  under a lock). The phone's own report is never read.
- Worlds and seasons are bundled into the Worker at deploy; a test checks none is missing.

## Consequences
- A score always comes from the engine. What the replay can't prove yet: that the calls came from the
  learner's own program. Someone able to write the calls by hand could enter a run their program never
  made. Kept in check by limited attempts, the program kept with each entry (organisers and appeals can
  look at it), two-judge checks of top places (CPT-5), and CPT-2b, which reruns the program itself.
- **Amended 2026-12-05 (CPT-2b; spec CP-5a, CP-5b):** each entry's own program is now rerun headless
  (`packages/rerun`: the simulator firmware on a virtual clock, with the recorded random seed and the
  learner's button presses) and its robot calls compared with the recorded ones. The score still
  comes from the replay; the rerun checks it. A mismatch, a rerun still waiting, or a run near the top
  that couldn't be rerun holds the results until the organiser decides (the run stands, or it is
  removed and kept aside for appeals). Where reruns run is a back-office switch: on this Worker after
  it answers (`ctx.waitUntil`, needs Workers Paid), or on the organiser's phone in a Web Worker. Both
  run the same check, so a result means the same wherever it was made; who ran it is kept. Trusting
  the organiser's phone is no new trust: the organiser already confirms the results. The Worker now
  bundles the firmware (about 240 KB compressed).
- One more Worker to deploy (docs/deploy.md §10) holding the Supabase service key.
