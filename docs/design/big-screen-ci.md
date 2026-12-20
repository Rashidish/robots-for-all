# Big screen (projector mode) in our CI: hand-off for Claude Code

> **Version:** 1.1 · **Date:** 2026-12-20 · **Owner:** Rashid Ishmail · **From:** RaF Marketing (Cardboard to Innovation renders chat); copied into the repo by the planning chat from the project doc `claude/big-screen-ci_v1.1.md`
> **Status:** requested by the owner on 2026-12-20, for the events video and for real events. Restyles `BigScreen.svelte` (EV-BS, branch `claude/ev-bs`); it adds one new view: several events on one screen (§2a). Requirement: event builder EV-69.
> **Mock-up:** "Big screen mock-up: Rhino Patrol Challenge", four 1920×1080 screens: https://claude.ai/artifact/8LPmHH7sUdCPKKLceiVydS
> **CI:** `docs/brand.md` (v1.22), dark mode §2.4. © 2026 Rashid Ishmail.

## 1. Look

- **Always dark** in projector mode, whatever the device setting: page `#0F1A1C`, cards `#172427` with a 2 px `#2A3B3E` edge and 20 px corners, text `#E8F0F1`, secondary text `#A9BABD`, light teal `#7FC9D0` for small accents (the live dot, column headings, the NEXT tag).
- **Header band** (about 11% of the height): petrol `#087E8B` with the white dot grid, 20 px corners, straight edges; the **reverse logo** file, a thin divider, the event name (bold, about 4.5% of screen height), the category chip in aqua sky `#0D6477` with a white edge, and on the right the round and the clock.
- **Gold `#F7C11A` only as chips and shapes with gold-ink `#3B2E05` text:** the 1st-place rank, the Running chip, the winner's path in the bracket, the champions card, the 1st-place podium, the Awards chip.
- **Petrol** for 2nd and 3rd place, the NOW tag and winners of a match; **aqua sky** and **sea glass `#0E6F6C`** for categories, the Last run chip and special awards.
- **Type sized from the screen's height** (as EV-BS already does): timers about 18% of the height, team names about 4.5%, nothing under about 2% (22 px at 1080). Times in tabular numbers so they don't jump.
- **No orange.** Every text pair passes WCAG AA on its own background.
- If an outside organiser's branding is set (EV-26), their logo and colours replace ours in the header band, and Robots For All shows smaller as the provider (brief §8).

## 2. The three screens (what the mock-up shows)

1. **Live runs and leaderboard:** one card per table: table name, Running chip, the big timer, NOW / NEXT / ON DECK with team names, and at the bottom the run's progress (*Rhinos found* ●●○ *2 of 3*, from the run's score items). A **Last run** strip under the tables. On the right the **leaderboard** (best time; top three larger, with gold and petrol rank chips; 1st on a lighter row) and *Live · updated 2 seconds ago* at the bottom.
2. **Knockout bracket:** columns Quarter-finals → Semi-finals → Final → Champions, column headings in light teal capitals; each match a card with two rows (winner petrol, or gold on the champion's path); petrol connector lines, gold on the champion's path; a large gold Champions card with the trophy icon.
3. **Awards:** *Awards* chip and *Final results*; a podium (2 · 1 · 3), 1st in gold, 2nd and 3rd in petrol with the dot grid, team names and best times above; *Special awards* cards in aqua sky, sea glass and petrol; a line that certificates are ready.

## 2a. Several events at once (owner, 2026-12-20: "many events run in parallel")

The big screen must be able to show **more than one event at the same time**.

- **All events view** (screen 0 in the mock-up): the event day or venue in the header (*Regional Robotics Day · All events · 4 events live*), then one panel per event, side by side (2, 3 or 4 across; 5–8 as a 2×4 grid). Each panel: a header band in its own CI colour (petrol, aqua sky, sea glass, clubs blue `#1C4C80`, in that order) with the event name, category chip and where it runs (hall, tables, ring); a gold status chip (*Round 2 running*, *Semi-final*, *Judging*); the live timer, or for judged events the count (*6 of 10 teams judged*); NOW and NEXT; the top three. A **Coming up** strip at the bottom with the next items across all events (awards, finals) and the live dot.
- Works for any event type: timed runs, match play (wins), judged showcases (points).
- **Choosing what shows:** the organiser picks which events the screen shows (or *all events today*) when opening it; the address keeps the choice (for example `?events=a,b,c`). A **Rotate** option shows each event full screen in turn (every 20–60 seconds, organiser's choice) and returns to the All events view; useful when a hall has one projector.
- **One screen per event** still works: each event keeps its own big-screen address, so a hall can run one projector per event and a foyer screen with all events.
- If any event's connection drops, only that panel shows the gold *Reconnecting…* chip.

## 3. When the connection drops

The screen keeps the last results and shows a gold chip in the header: *Reconnecting… results as at 10:41* (the existing `comp_screen_stale` state, restyled). When the connection is back the chip goes and the screen catches up. This is filmed for the video.

## 4. Rules

- CI tokens and the `Icon` component (no new colours or inline `<svg>` outside the baseline: `brand-ci.test.ts`); strings through i18n; nicknames only; no prices or sponsor names (sponsors stay behind their switch).
- Keep EV-BS's behaviour: `?full=1`, Full screen and Exit buttons, wake lock, Escape.
