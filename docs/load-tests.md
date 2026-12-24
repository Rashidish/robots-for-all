# Load tests

Resilience and security spec RS-1, RS-2, RS-6 (`docs/specs/resilience-security.md`). The targets are in §2 of the spec: 50,000 learners on the platform and 5,000 online at once.

## 1. The runner

```
LOAD_TARGET=https://staging.example.org LOAD_CONFIRM=staging.example.org npm run load-test -- <scenario> [--scale 0.1] [--max-seconds 120] [--json]
```

- It **refuses the live site** (`robotsforall.org.za` and the names that redirect to it). Load tests run on staging or a local build (`http://localhost:…` needs no confirm).
- Any other host needs `LOAD_CONFIRM` set to that host, so a typo can't load someone else's server.
- It uses no dependencies (Node's own `fetch`) and an *open model*: requests start on schedule whether or not earlier ones have answered, as classrooms do. A slow server shows up as slower answers and errors, not as a slower test.
- Errors are failed or timed-out requests (10 seconds), answers of 500 and above, and 429 (refused by a limit).
- It prints a Markdown summary to paste into §3 below, and exits 1 when the scenario's pass mark is missed.
- Start with `--scale 0.1` and raise it. One machine can send a few hundred requests a second; for the full peak, run it from two or three machines at the same time and add the results.

## 2. Scenarios (`scripts/load/scenarios.ts`)

Rates come from people online: each asks for something about every 30 seconds, so 5,000 online is about 167 requests a second.

| Scenario | Shape | Pass mark |
|---|---|---|
| `smoke` | 5 a second for a minute | p95 ≤ 1 s, errors ≤ 1% |
| `school-morning` | climbs to the 5,000-online peak, holds, falls (compressed to 13 minutes) | p95 ≤ 800 ms, errors ≤ 1% |
| `term-start` | twice the peak for five minutes, to find the breaking point | p95 ≤ 1.5 s, errors ≤ 2% |
| `competition-day` | 1.2 × the peak, with leaderboards and event pages | p95 ≤ 1 s, errors ≤ 1% |
| `parent-batch` | the weekly question opened by parents within minutes | p95 ≤ 800 ms, errors ≤ 1% |

The default mixes hold only pages and files anyone may load. Signed-in calls (progress sync through `/db/`, the helper, recording sheets) need test accounts on staging and come with RS-f2.

## 3. Results

*(Paste each run's summary here, newest first, with the Supabase plan, the module limits in force and what was changed after it. RS-1 asks for the breaking point and the fix.)*

No runs on staging yet (RS-f2).

**The live server (RS-6):** once the live sessions spike or a load run gives the learners the VPS carries at once, set it as the quota of *Learners booked into live sessions running now* (`services.live_learners`) on **Capacity**, with the run as the reason. From then on a session that would book more learners at once than that is refused when it is scheduled, with a plain message; Capacity warns at 80% as for every figure. Until it is set, nothing is refused.
