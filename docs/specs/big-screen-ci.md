# Big screen CI

> **Version:** 1.1 · **Date:** 2026-12-20 · **Owner:** Rashid Ishmail · **Status:** Approved (RaF Marketing, 2026-12-20; replaces v1.0)
> Restyles the big screen (`/competitions/screen/`, `apps/web/src/components/BigScreen.svelte`, event builder EV-51 / EV-BS) to the corporate identity (`docs/brand.md`) and adds several events on one screen (§2a). The mock-up is *Big_screen_mock-up.html* (marketing chat).

## 1. Look

- **Always dark in projector mode** (and on the page): page `#0F1A1C`, cards `#172427` with a 2 px `#2A3B3E` edge and 20 px corners, text `#E8F0F1`, secondary text `#A9BABD`, light teal `#7FC9D0` accents (the live dot, column headings, the NEXT tag). Tokens `--color-screen-*` in `apps/web/src/styles/tokens.css`; every pair is checked for AA in `tokens.test.ts`.
- **Header band** (about 11% of the height): petrol `#087E8B` with the white dot grid, 20 px corners; the reverse logo, a thin divider, the event name (bold, about 4.5% of the height), a category chip in aqua sky `#0D6477` with a white edge; the view and the clock on the right.
- **Gold** `#F7C11A` only as chips and shapes, with gold-ink `#3B2E05` text: the 1st-place rank, the Running chip, the champion's path, the Champions card, the 1st-place podium, the Awards chip, the Reconnecting chip.
- **Petrol** for 2nd and 3rd, the NOW tag and match winners. **Aqua sky** and **sea glass `#0E6F6C`** for categories and special awards.
- **Type sized from the screen height:** timers about 18% (never wider than their card), team names about 4.5%, nothing under about 2% (22 px at 1080). Tabular numbers for times.
- No orange; every text pair passes AA.
- An outside organiser's branding (EV-26) replaces ours in the header band (its colour and logos), with Robots For All smaller.

## 2. Screens

1. **Live runs and leaderboard:** one card per table: table name, Running chip, big timer, NOW / NEXT / ON DECK. The leaderboard on the right: best time (0:12.47) or points, the top three larger with gold and petrol rank chips, 1st on a lighter row; "Live · updated 2 seconds ago".
2. **Knockout bracket:** columns with light teal capital headings; each match a card with two rows, the winner in petrol, or gold on the champion's path; petrol edges, gold on the champion's path; a large gold Champions card with the trophy icon.
3. **Awards:** the Awards chip and "Final results"; a podium (2 · 1 · 3): 1st gold, 2nd and 3rd petrol with dots, names and best times above; a line that the certificates are ready.

## 2a. Several events

- **All events view** (`?events=a,b,c`, 2 to 8 events): the header reads "All events · 4 events live".
- One panel per event, side by side: 2, 3 or 4 across; 5–8 as two rows of four (one column on a phone).
- Each panel's header band in its own CI colour, in this order: petrol, aqua sky, sea glass, clubs blue `#1C4C80`, with the name and category chip.
- Each panel has a gold status chip, the live timer (or for judged events "6 of 10 teams judged"), NOW and NEXT, the top three, and a link to the event's own screen.
- A Coming up strip at the bottom with the next runs across all events, and the live dot.
- Works for timed runs, match play (wins) and judged events (points).
- **The organiser picks** which events show (or all of today's events) when the screen opens without an event; the address keeps the choice.
- **Rotate** (`&rotate=20..60`): each event full screen in turn, then back to All events.
- Each event keeps its own big-screen address (`?c=<id>`).
- Each event keeps its own news on the device: only the affected panel shows the gold "Reconnecting…" chip.

## 3. Connection drop

A gold header chip "Reconnecting… results as at 10:41" (the time the news on screen was seen) replaces the old *No connection* line; the screen catches up when the connection is back. This is filmed for the events video.

## 4. Rules

- CI tokens and the Icon component only (no new colours beyond the always-dark screen tokens above, which brand.md v1.25 records; no inline `<svg>`).
- i18n for every string; nicknames only; no prices or sponsor names.
- Keep EV-BS's behaviour: `?full=1`, the Full screen and Exit buttons, the wake lock, Escape, Sound, `&table=n`.

## 5. Not built yet (BS-3)

The mock-up also shows things event day doesn't hold yet: the run's progress from the score items ("Rhinos found ●●○ 2 of 3"), a Last run strip, special awards cards, where each event runs (the hall), the round, and the name of the day across events ("Regional Robotics Day"). They wait for BS-3 (`docs/next.md`).

## Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-19 | First version (marketing chat) |
| 1.1 | 2026-12-20 | Several events at once (§2a); built as BS-1 and BS-2 |
