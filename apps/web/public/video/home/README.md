# Home hero loops (landing page LP-c)

Cut from the owner's reel (720 × 440, 30 fps, 65 s) on 2026-12-27: seven silent H.264 loops (`-crf 30`, faststart, no sound track) and one poster each (JPEG). Each poster also has a WebP copy (quality 70, 2026-12-29), which the home video hero shows first so the page's first screen stays under its lite-mode budget (APR-10). All are within LP-7's budget (each loop ≤ 400 KB, each poster ≤ 40 KB).

| Step | Loop | Poster | From the reel |
|---|---|---|---|
| 1 Cut | 1-cut.mp4 | 1-cut.jpg | 0–9 s |
| 2 Build | 2-build.mp4 | 2-build.jpg | 9.5–19 s |
| 3 Wire | 3-wire.mp4 | 3-wire.jpg | 19.5–28 s |
| 4 Code | 4-code.mp4 | 4-code.jpg | 28.5–38.5 s |
| 5 Test | 5-test.mp4 | 5-test.jpg | 39–45.5 s |
| 6 Teach | 6-teach.mp4 | 6-teach.jpg | 46–55.5 s |
| 7 Compete | 7-compete.mp4 | 7-compete.jpg | 56–65 s |

The tool's gold label is already in each video (top left); the text alternatives come from i18n (LP-6).

**Owner decision (2026-12-27):** step 7 keeps the event leaderboard (made-up team names, no learners) as filmed; it is the event's big screen, not a ranking of the site's learners, so the page's "no ranking of learners" rule (`docs/design/landing-page.md` §4) does not apply to it.

**Owner decision (2026-12-27):** only the card's text label shows. The player (LP-b) hides the label filmed into the top-left of each loop and poster (crop the top 40 px of the 440 px frame with `object-fit: cover` and `object-position: bottom`, or re-encode cropped), so the gold label is never shown twice.
