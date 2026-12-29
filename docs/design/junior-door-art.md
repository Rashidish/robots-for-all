# Junior door art: Mpho and Bona, with the line-art entrance

> **Version:** 1.3 · **Date:** 2026-12-29 · **Owner:** Rashid Ishmail · **From:** RaF Marketing (project doc `claude/junior-door-art_v1.2.md`), queued by the planning chat
> **What it is:** the art for Mpho on the Junior picture door (junior-tab JT-13) and the gold Junior menu chip (JT-14), and the entrance that plays when the door appears. It replaces the placeholder `apps/web/public/junior/mpho.svg`. Preview (artifact, private to the owner): https://claude.ai/artifact/JiSVHHaE1hrjkXmLYjCw31. The owner said the earlier head-only Mpho looked like "a donkey with 3 horns", so Mpho is drawn whole, as the open-back cardboard kit rhino.

## What to do (JR-ART)

1. **The menu chip, and anywhere Mpho is shown as a picture:** replace `apps/web/public/junior/mpho.svg` with the static SVG in §3. Keep the file name.
2. **The door:** in `apps/web/src/components/JuniorDoor.astro`, swap the `<img>` for the **animated inline SVG** in §4 and add the CSS in §5 to the component's `<style>`. The link keeps its label, "Junior, for Grades R to 2". (The brand check against inline `<svg>` allows this one, or the line-art allow-list from APR-a if it has landed.)
3. **In `junior/door-start.ts`:** add `.play` to `.junior-door` when it is at least 40% in view; store `rfa-jdoor-seen` in `sessionStorage` after it plays; on later loads in the same session, add `.seen`. Put `.seen` in the markup by default, so the door shows the finished Mpho without JavaScript; the script removes it on a first visit.
4. **Check on the drafts site at 360 px:** the door on Home and Lessons; the menu chip; reduce motion (finished picture, no animation); a second visit in the same session (no replay).

## 1. The art

Mpho is the kit rhino from the renders, flat and side-on, **facing right, towards the play arrow**: a low, heavy cardboard box body with the open back, so the micro:bit shows with a red LED heart; "this way up" arrows on the side; four short, thick legs; a big boxy head; **a big horn on the snout and a small one behind it**; a round cup ear; a small eye and a smile; the brown collar with its lights. Bona, mid-brown with a gold beak and eye ring, **rides on his back**. He sits in a cream circle with an ink outline (`#3B2E05`) so he stands out on the gold door, on a short ground line. The big horn breaks the frame slightly. No words. About 3.6 KB; scales from the 32 px chip to the 96 px door.

## 2. The entrance (about 2.5 s, once)

| Time | What happens |
|---|---|
| 0–1.2 s | Ink lines draw in: the circle and ground, legs, body, head, horns and ear, then the collar |
| 0.6–1.8 s | Colours fill in: cardboard, corrugation, the micro:bit, the collar lights and the eye |
| 1.6 s | Bona draws in and hops onto Mpho's back |
| 2.2 s | The play arrow pulses once |
| After | Optional idle: Bona blinks every 4.5 s |

Rules: once per session, only in view; reduce motion and `.seen` show the finished picture; pure CSS, no extra download; the menu chip doesn't animate.

**The pattern for every Mpho and Bona entrance** (scheduled by the planning chat as CHAR-ENT): lines draw, colour fills, one small action; a shared `CharacterEntrance` component, used on Junior home, the Nugget chapter map, Bona's tips in the code editor and a badge earned.

*Built (CHAR-ENT):* `CharacterEntrance.astro` draws Mpho and Bona inline (the door passes its play arrow in as the action, `.char-ent-action`); `character/entrance.ts` plays it once per session **for each place** (`rfa-<place>-seen`: `jdoor`, `junior-home`, `chapter`, `bona-tip`, `badge-new`), so the door having played leaves the others to play; the CSS below lives in `styles/character-entrance.css`. In Svelte islands (Bona's tips, a badge just earned on the badge wall) Bona appears on her own (`junior/bona.svg`) through the `entrance` action in `character/bona.ts`: her lines draw, colour fills, then she blinks.

## 3. Static SVG (`apps/web/public/junior/mpho.svg`)

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">
  <!-- Mpho, the open-back cardboard rhino, with Bona the oxpecker on his back. Junior door art (nuggets NG-20). Faces the play arrow. No words. -->
  <circle cx="48" cy="48" r="46" fill="#FBF4DC"/>
  <circle cx="48" cy="48" r="46" fill="none" stroke="#3B2E05" stroke-width="2.5"/>
  <ellipse cx="47" cy="77" rx="34" ry="2.6" fill="#3B2E05" opacity=".14"/>
  <path d="M12 77h72" fill="none" stroke="#3B2E05" stroke-width="2" stroke-linecap="round"/>
  <path d="M20 62h11v10a5 5 0 0 1-11 0z" fill="#C48D58" stroke="#3B2E05" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M47 62h11v10a5 5 0 0 1-11 0z" fill="#C48D58" stroke="#3B2E05" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M14 62h13v10.5a6.5 6.5 0 0 1-13 0z" fill="#D9A46F" stroke="#3B2E05" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M40 62h13v10.5a6.5 6.5 0 0 1-13 0z" fill="#D9A46F" stroke="#3B2E05" stroke-width="2.2" stroke-linejoin="round"/>
  <g><rect x="17" y="33" width="14" height="13" rx="2" fill="#1E2A2C"/><circle cx="21.5" cy="37.5" r="1.1" fill="#E0553B"/><circle cx="26.5" cy="37.5" r="1.1" fill="#E0553B"/><circle cx="24" cy="41.5" r="1.1" fill="#E0553B"/><circle cx="22" cy="40" r="1" fill="#E0553B"/><circle cx="26" cy="40" r="1" fill="#E0553B"/></g>
  <path d="M9 43h50v19a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4z" fill="#D9A46F" stroke="#3B2E05" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M12 43h44v4H12z" fill="#A9774A"/>
  <path d="M9 43h50" fill="none" stroke="#3B2E05" stroke-width="2.4" stroke-linecap="round"/>
  <g stroke="#C48D58" stroke-width="1.2"><path d="M13 51h41M13 55h41M13 59h41"/></g>
  <g fill="none" stroke="#3B2E05" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17 62v-7m-2.5 2.5L17 55l2.5 2.5M23 62v-7m-2.5 2.5L23 55l2.5 2.5"/></g>
  <path d="M54 39h21c8 0 13 5 13 12v5c0 7-4 11-11 11H61c-5 0-7-3-7-7z" fill="#D9A46F" stroke="#3B2E05" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M82 41.5c3 2 4.5 5 4.5 9.5v5c0 4.5-1.5 7.5-4.5 9.5z" fill="#C48D58"/>
  <path d="M72 40c1-10 3-19 9-27 3 7 5 17 5 27z" fill="#E7BE8A" stroke="#3B2E05" stroke-width="2.3" stroke-linejoin="round"/>
  <path d="M63 40c1-5 2.5-9 5.5-12 2 3 3.5 7 3.5 12z" fill="#E7BE8A" stroke="#3B2E05" stroke-width="2" stroke-linejoin="round"/>
  <path d="M54.5 39c-1.5-4.5 0-8 3.5-8s5 3.5 3.5 8z" fill="#C98D5A" stroke="#3B2E05" stroke-width="2" stroke-linejoin="round"/>
  <circle cx="70" cy="51" r="2.6" fill="#1E2A2C"/>
  <circle cx="70.9" cy="50.1" r=".9" fill="#FFFFFF"/>
  <path d="M74 60q5 3 10 0" fill="none" stroke="#3B2E05" stroke-width="1.9" stroke-linecap="round"/>
  <path d="M51 36h6v33h-6z" fill="#8A5A3B" stroke="#3B2E05" stroke-width="2" stroke-linejoin="round"/>
  <g fill="#F06A5A"><circle cx="54" cy="44" r="1.4"/><circle cx="54" cy="52" r="1.4"/><circle cx="54" cy="60" r="1.4"/></g>
  <g transform="translate(31 19)">
    <path d="M2 13c0-6 4-9 9-9 6 0 9 4 9 8 0 5-5 7-10 7-5 0-8-2-8-6z" fill="#8A5A3B" stroke="#3B2E05" stroke-width="2" stroke-linejoin="round"/>
    <path d="M3 13c-4 0-7 2-8 4 4 1 7 0 9-2" fill="#6E4630" stroke="#3B2E05" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M19 8.5l6 1.5-6 2z" fill="#F7C11A" stroke="#3B2E05" stroke-width="1.4" stroke-linejoin="round"/>
    <circle cx="15" cy="8.5" r="2.6" fill="#F7C11A" stroke="#3B2E05" stroke-width="1"/>
    <circle cx="15.4" cy="8.5" r="1.1" fill="#1E2A2C"/>
    <path d="M9 19v4M13 19v4" stroke="#3B2E05" stroke-width="1.6" stroke-linecap="round"/>
  </g>
</svg>
```

## 4. Animated inline SVG (inside the door link)

```html
<svg viewBox="0 0 96 96" width="96" height="96" aria-hidden="true" style="overflow:visible">
  <circle class="fo" style="--d:0s" cx="48" cy="48" r="46" fill="#FBF4DC"/>
  <circle class="dr" style="--d:0s" pathLength="1" cx="48" cy="48" r="46" fill="none" stroke="#3B2E05" stroke-width="2.5"/>
  <ellipse class="fo" style="--d:1.2s" cx="47" cy="77" rx="34" ry="2.6" fill="#3B2E05" opacity=".14"/>
  <path class="dr" style="--d:.1s" pathLength="1" d="M12 77h72" fill="none" stroke="#3B2E05" stroke-width="2" stroke-linecap="round"/>
  <path class="dr" style="--d:.15s" pathLength="1" d="M20 62h11v10a5 5 0 0 1-11 0z" fill="#C48D58" stroke="#3B2E05" stroke-width="2.2" stroke-linejoin="round"/>
  <path class="dr" style="--d:.15s" pathLength="1" d="M47 62h11v10a5 5 0 0 1-11 0z" fill="#C48D58" stroke="#3B2E05" stroke-width="2.2" stroke-linejoin="round"/>
  <path class="dr" style="--d:.2s" pathLength="1" d="M14 62h13v10.5a6.5 6.5 0 0 1-13 0z" fill="#D9A46F" stroke="#3B2E05" stroke-width="2.2" stroke-linejoin="round"/>
  <path class="dr" style="--d:.2s" pathLength="1" d="M40 62h13v10.5a6.5 6.5 0 0 1-13 0z" fill="#D9A46F" stroke="#3B2E05" stroke-width="2.2" stroke-linejoin="round"/>
  <g class="fo" style="--d:.8s"><rect x="17" y="33" width="14" height="13" rx="2" fill="#1E2A2C"/><circle cx="21.5" cy="37.5" r="1.1" fill="#E0553B"/><circle cx="26.5" cy="37.5" r="1.1" fill="#E0553B"/><circle cx="24" cy="41.5" r="1.1" fill="#E0553B"/><circle cx="22" cy="40" r="1" fill="#E0553B"/><circle cx="26" cy="40" r="1" fill="#E0553B"/></g>
  <path class="dr" style="--d:.3s" pathLength="1" d="M9 43h50v19a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4z" fill="#D9A46F" stroke="#3B2E05" stroke-width="2.4" stroke-linejoin="round"/>
  <path class="fo" style="--d:.9s" d="M12 43h44v4H12z" fill="#A9774A"/>
  <path class="dr" style="--d:.45s" pathLength="1" d="M9 43h50" fill="none" stroke="#3B2E05" stroke-width="2.4" stroke-linecap="round"/>
  <g class="fo" style="--d:1s" stroke="#C48D58" stroke-width="1.2"><path d="M13 51h41M13 55h41M13 59h41"/></g>
  <g class="fo" style="--d:1.1s" fill="none" stroke="#3B2E05" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17 62v-7m-2.5 2.5L17 55l2.5 2.5M23 62v-7m-2.5 2.5L23 55l2.5 2.5"/></g>
  <path class="dr" style="--d:.5s" pathLength="1" d="M54 39h21c8 0 13 5 13 12v5c0 7-4 11-11 11H61c-5 0-7-3-7-7z" fill="#D9A46F" stroke="#3B2E05" stroke-width="2.4" stroke-linejoin="round"/>
  <path class="fo" style="--d:1s" d="M82 41.5c3 2 4.5 5 4.5 9.5v5c0 4.5-1.5 7.5-4.5 9.5z" fill="#C48D58"/>
  <path class="dr" style="--d:.65s" pathLength="1" d="M72 40c1-10 3-19 9-27 3 7 5 17 5 27z" fill="#E7BE8A" stroke="#3B2E05" stroke-width="2.3" stroke-linejoin="round"/>
  <path class="dr" style="--d:.7s" pathLength="1" d="M63 40c1-5 2.5-9 5.5-12 2 3 3.5 7 3.5 12z" fill="#E7BE8A" stroke="#3B2E05" stroke-width="2" stroke-linejoin="round"/>
  <path class="dr" style="--d:.75s" pathLength="1" d="M54.5 39c-1.5-4.5 0-8 3.5-8s5 3.5 3.5 8z" fill="#C98D5A" stroke="#3B2E05" stroke-width="2" stroke-linejoin="round"/>
  <circle class="fo" style="--d:1s" cx="70" cy="51" r="2.6" fill="#1E2A2C"/>
  <circle class="fo" style="--d:1.1s" cx="70.9" cy="50.1" r=".9" fill="#FFFFFF"/>
  <path class="dr" style="--d:.85s" pathLength="1" d="M74 60q5 3 10 0" fill="none" stroke="#3B2E05" stroke-width="1.9" stroke-linecap="round"/>
  <path class="dr" style="--d:.6s" pathLength="1" d="M51 36h6v33h-6z" fill="#8A5A3B" stroke="#3B2E05" stroke-width="2" stroke-linejoin="round"/>
  <g class="fo" style="--d:1.2s" fill="#F06A5A"><circle cx="54" cy="44" r="1.4"/><circle cx="54" cy="52" r="1.4"/><circle cx="54" cy="60" r="1.4"/></g>
  <g transform="translate(31 19)"><g class="bona" style="--d:.6s">
    <path class="dr" style="--d:.8s" pathLength="1" d="M2 13c0-6 4-9 9-9 6 0 9 4 9 8 0 5-5 7-10 7-5 0-8-2-8-6z" fill="#8A5A3B" stroke="#3B2E05" stroke-width="2" stroke-linejoin="round"/>
    <path class="dr" style="--d:.9s" pathLength="1" d="M3 13c-4 0-7 2-8 4 4 1 7 0 9-2" fill="#6E4630" stroke="#3B2E05" stroke-width="1.6" stroke-linejoin="round"/>
    <path class="dr" style="--d:1s" pathLength="1" d="M19 8.5l6 1.5-6 2z" fill="#F7C11A" stroke="#3B2E05" stroke-width="1.4" stroke-linejoin="round"/>
    <g class="bona-eye"><circle class="dr" style="--d:1s" pathLength="1" cx="15" cy="8.5" r="2.6" fill="#F7C11A" stroke="#3B2E05" stroke-width="1"/><circle class="fo" style="--d:1.3s" cx="15.4" cy="8.5" r="1.1" fill="#1E2A2C"/></g>
    <path class="dr" style="--d:1.1s" pathLength="1" d="M9 19v4M13 19v4" stroke="#3B2E05" stroke-width="1.6" stroke-linecap="round"/>
  </g></g>
</svg>
```

## 5. CSS (now `apps/web/src/styles/character-entrance.css`, shared by every entrance)

```css
.junior-door svg .dr{stroke-dasharray:1;stroke-dashoffset:1;fill-opacity:0;animation:jd-draw .8s ease-out forwards,jd-fill .5s ease-out forwards;animation-delay:var(--d,0s),calc(var(--d,0s) + .6s);animation-play-state:paused}
.junior-door svg .fo{opacity:0;animation:jd-fade .5s ease-out forwards;animation-delay:var(--d,0s);animation-play-state:paused}
.junior-door svg .bona{transform-box:fill-box;transform-origin:50% 100%;animation:jd-hop .45s ease-out calc(var(--d,0s) + 1s) both;animation-play-state:paused}
.junior-door .junior-door-play{animation:jd-pulse .7s ease-in-out 2.2s both;animation-play-state:paused}
.junior-door.play svg *, .junior-door.play .junior-door-play{animation-play-state:running}
.junior-door.play svg .bona-eye{transform-box:fill-box;transform-origin:center;animation:jd-blink 4.5s ease-in-out 3.5s infinite}
@keyframes jd-draw{to{stroke-dashoffset:0}}
@keyframes jd-fill{to{fill-opacity:1}}
@keyframes jd-fade{to{opacity:1}}
@keyframes jd-hop{0%{transform:translateY(-10px);opacity:0}60%{transform:translateY(2px);opacity:1}100%{transform:none;opacity:1}}
@keyframes jd-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.18)}}
@keyframes jd-blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.1)}}
.junior-door.seen svg *, .junior-door.seen .junior-door-play{animation:none!important;opacity:1!important;stroke-dashoffset:0!important;fill-opacity:1!important}
@media (prefers-reduced-motion:reduce){.junior-door svg *, .junior-door .junior-door-play{animation:none!important;opacity:1!important;stroke-dashoffset:0!important;fill-opacity:1!important;transform:none!important}}
```

## Version history

| Version | Date | Change |
|---|---|---|
| 1.3 | 2026-12-29 | Built the shared entrance (CHAR-ENT): one component and one stylesheet, each place remembered on its own; Bona on her own in the code editor's tips and the badge wall |
| 1.2 | 2026-12-29 | Mpho redrawn whole as the open-back cardboard kit rhino, with Bona on his back (the owner said the head-only version looked like a donkey); the entrance rules unchanged |
| 1.1 | 2026-12-29 | The line-art entrance and the pattern for every entrance |
| 1.0 | 2026-12-29 | First version (head only) |
