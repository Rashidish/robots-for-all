# Robotics for Good Youth Challenge 2026–27: notes for review

Template `rfg-2026-27` (event builder EV-g), status `in_review`. These notes are for the reviewer
who checks the template against the printed rulebook (test plan B180). They are not shown on the site.

## Source

- **Rulebook:** *Robotics for Good Youth Challenge, Rulebook 2026–2027* (Health emergencies),
  ITU with make+learn, the file named **V6** (`ENG-V6-Youth-Challenge-Rulebook-2026-2027-Health-Emergencies.pdf`,
  24 pages), supplied by the owner on 2026-12-07. The build queue named V11: check whether a later
  version changes any value below before publishing.
- **Local Chapter Organizer guidelines:** not supplied. The awards beyond placings and the post-event
  report headings are therefore placeholders (see below).

## How the rulebook maps to blocks

| Rulebook | Block and setting |
|---|---|
| Teams of up to eight members (a) | `registration` v2: `team_max` 8, guest teams only |
| Junior born 2013–2017, Senior born 2009–2012 (h.2, h.3) | `categories`: by birth year; a mixed team goes by its oldest member (our rule, EV-11; the rulebook doesn't say) |
| Robot rules: start zone, autonomous, stop mechanism, SDG 3 decoration, safety and integrity (e.1 to e.8) | `inspection` v2: one yes/no item each, all failing a robot |
| Adaptation time before scoring matches (c.1.2) | `practice`: 1 slot of 5 minutes per team on 2 boards (the organiser sets these) |
| Senior patients placed at random, mirrored on both halves; Junior fixed (h.2.2, h.3.2, d.2.8) | `field_draw` v2: 12 positions, for Senior only |
| Two teams at once on the two halves of a table; balanced order (i.2.2, i.2.3) | `boards`: 2 per board, random balanced pairing, rotation |
| 2-minute rounds; timer starts, then teams start robots; a reset keeps time and penalties; a team may stop early (g) | `round_timer` |
| Scoring tables per category (h.2.1, h.2.2, h.3.1, h.3.2) and penalties (j) | `mission_sheet`: one sheet for Junior, one for Senior |
| At least two qualifying rounds; best round ranks; tie-breakers (i.2.1, i.3) | `qualifying`: 2 rounds, best, then highest round, total, fewest absences, fewest penalties, draw by lot |
| Crossed knockout, winners to the final, a consolation final for third (i.4) | `knockout_score`: top 8 (organiser chooses 4, 8 or 16), third-place match |
| ITU and make+learn branding | `branding`: the organiser uploads the logos and colour for the event; Robots For All smaller as the service provider |

## Choices made where the rulebook is silent or unclear

Please confirm or correct each one.

1. **Senior wrong-zone penalty: −3 or −5?** The Senior scoring table (h.3.2) gives −3 for a
   triaged patient outside its correct zone, while the penalties section (j.4.4) gives −5 and says
   it is "already included" in the table. **The template uses −3** (where both give a value, the
   scoring table wins).
2. **Sample left inside the quarantine area (Senior): −5.** This appears only in the penalties
   section (j.4.2), not in the Senior table. **The template includes it** (where only one gives a
   value, that one is used). The Junior table gives 0 for a sample outside the zones and the
   penalties section lists mission penalties for Senior only, so Junior has none.
3. **"Each destination zone left with no kits" (Senior −10):** the template counts the three
   kit zones (the hospital and the two primary care centres), not the recovery zone, so at most −30.
4. **No floor at zero.** The rulebook doesn't say a round can't go below zero, so a Senior round
   can (for example −27). The ranking and knockout handle negative scores.
5. **Full kit distribution (+20) and the yellow split (+8)** are single yes/no lines the referee
   ticks, because the sheet counts kits and patients in total, not per zone. The yellow split is
   +8 only for exactly 2 and 2; all four yellows in one centre is not an error (j.4 note) and still
   earns +5 each.
6. **Closing the quarantine zone (+20)** is a yes/no line; the referee should tick it only when
   both beams also count as placed.
7. **Damage to the field (j.3.2), risk to people (j.3.3), lateness, interference and
   disrespect (i.5, k)** are decided by the refereeing team, so they are not on the sheet. The
   organiser records them as incidents or disqualifications as today.
8. **General penalties (−20 each)** have no maximum in the rulebook, so the sheet sets none.
9. **Random layouts (Senior):** the rulebook randomises the patients' positions each match,
   mirrored on both halves, while Junior stays fixed. The template's field draw (block version 2)
   draws the 12 patients (4 red, 4 yellow, 4 green) on the 12 numbered stickers for **Senior only**;
   a Junior team's referee sees no draw and uses the fixed layout. Number the stickers 1 to 12 the
   same way on every field (the rulebook's drawing doesn't number them: the organiser decides, left
   to right and top to bottom is suggested). The **samples** are also placed at random for Senior,
   but anywhere inside the quarantine zone rather than on numbered spots, so the referee places
   them by hand.
10. **Knockout ties:** the rulebook doesn't say what happens when a knockout duel is tied. The
    block replays it once, then the better qualifying rank wins.
11. **Our safety rules added to inspection:** battery power only (nothing plugs into the wall) and
    no coin or button cells (CLAUDE.md §2 and §8). The rulebook allows any materials.
12. **Team members at the table:** only three members may enter the competition area (f.1). No
    block records this; referees apply it.
13. **Awards beyond placings:** the rulebook names none, so the template lists none and the organiser
    can add them. The places are Winner, First runner-up and Second runner-up (from the final and
    the consolation final).
14. **Post-event report:** the headings are our standard counts until the organiser guidelines give
    the outside body's own headings.
15. **Guest teams only:** categories go by birth year, which platform accounts don't hold (we
    collect grades, never birth dates), so the template takes guest teams only; a school's own
    learners register as a guest team.
16. **Registration fields:** team name, member names, birth year (for the category), school and the
    coach's name and email; no province or robot name, to collect the minimum.
