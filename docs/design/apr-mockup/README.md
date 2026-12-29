# All pages revamp: the owner's mock-up boards and review (2026-12-29 13:48)

Phone photos of the owner's mock-up (design canvas, private to the owner) and of the Slice B preview, for Claude Code. The mock-up is the target. Owner's words: "the video is not centered, the color of the page is not correct. See mockup online expectations."

| File | What it is |
|---|---|
| `current-home-slice-b.jpg` | Today's Slice B preview (apr-slice-b.robot-for-all.pages.dev), the owner's phone |
| `mockup-home-visitor.jpg` | Target: Home (visitor) |
| `mockup-home-signed-in.jpg` | Target: Home (signed in) |
| `mockup-machines-list.jpg` | Target: Machines list (Slice D) |
| `mockup-machines-topic.jpg` | Target: a Machines topic (Slice D) |
| `mockup-junior-home.jpg` | Target: Junior home (Slice E) |

## Fix now (Slices A–C, before the film tonight)

1. **Video hero centred and framed as in the mock-up.** The robot sits in the middle of a dark stage (about `#0B2E33`), fully in frame, not cropped to one side (centre the video; `object-position: center`, letterbox on the dark stage where needed). A small gold-outlined label chip top left (the step's area, e.g. "PRINTABLE TEMPLATES"). The step caption bottom left as a **gold-outlined** pill with the number in gold ("1  Cut it from cardboard"), not a solid gold block. A **small pause icon** bottom right, not a large grey "Play" button. The header sits above the video as a solid petrol bar with the logo and an **outlined "Sign in" button** (not an underlined link).
2. **Page colour.** The hero block is the brighter petrol of the mock-up (deep `#0D6477`, with the header gradient from the spec), not today's darker grey-teal. Pages below the header sit on the very light petrol-grey of the mock-up (about `#EEF4F5`), with white cards on it, not plain white everywhere.
3. **Type scale.** The mock-up's hero headline is about 30 px and body about 15 px; today's text is much larger, which makes the hero long. Match the mock-up. "Start free" carries an arrow (→).
4. **Explainers.** Each has its icon in a small rounded tile on the left with the title and a two-line text on the right, inside the hairline cross (mock-up), at the mock-up's smaller size.
5. **Signed-in Home** as `mockup-home-signed-in.jpg`: "WELCOME BACK" label, "Hi, {nickname}" (the test learner must be a nickname such as "Rhino Ranger", never a name and initial like "Thandi R"); the Continue build ticket (`BUILD TICKET · BUILDER`, `BOX → CAR`, the subtitle, line art, "Step 2 of 5" with the step name, gold progress bar, gold **Continue →**); the Nugget card (`NUGGET · 2–5 MIN`, title, Mpho line art, gold play button); badges in gold rings with their names under them and the next one dashed ("Next: AI Trainer"), **See all**; the four tools as a 2×2 grid of white cards with a petrol icon tile.
6. **Lessons and the lesson ticket** follow the same colours, background and type scale.

## Later slices (keep for D and E)

- **Machines list** (`mockup-machines-list.jpg`): header label MACHINES, title "How every part works", a search button; a two-column grid of cards, petrol top half with gold line art, white bottom with the title and a one-line description.
- **Machines topic** (`mockup-machines-topic.jpg`): slim header with back, title and the save-for-offline button; the hero card; Read to me with "Voice made with AI"; How it works; Cheap stand-in beside Real part; the TRY IT ON SCREEN ticket `PREDICT → SPIN` with the question.
- **Junior home** (`mockup-junior-home.jpg`): Grown-ups button top right; Mpho line art with a speech bubble and a gold speaker button; six picture tiles (Code, Stories, Build, Parts, Stay safe, My badges) with petrol icon tiles; the big round gold Home button. (Use the new whole-rhino Mpho from `docs/design/junior-door-art.md`.)

## Owner review 2 (2026-12-29 13:59): the lesson tickets (`current-lessons-slice-c.jpg`)

Owner's words: "The Rhino and car didn't match the mockup; in addition the Rhino and car should have been animated; the green banner they sit on is too broad: it needs to be reduced by 50%."

1. **Line art must match the mock-up.** The rhino is **Mpho, drawn whole as the open-back cardboard kit rhino** (box body with the micro:bit in the open back, short legs, boxy head, big horn on the snout and a small one behind, round ear), in gold line art: take its shapes from `docs/design/junior-door-art.md` §3 (or the line-art Mpho on `mockup-home-signed-in.jpg` and `mockup-junior-home.jpg`), not today's slug-like outline. The car is the **starter car base** as on `mockup-home-signed-in.jpg` (flat oval base with wheels and the micro:bit tower on top), not a generic car with a cabin.
2. **The ticket art animates:** the line art draws itself in (lines draw, then settle) when the ticket scrolls into view, once per session, with the finished picture under reduce motion and lite mode (owner extends draw-in to the lesson tickets).
3. **The petrol header block on each ticket is about half today's height.** Smaller title (about 24 px light, not today's ~40 px), smaller label and subtitle, less padding, the art scaled to fit; the tear line, details and gold button stay as they are.
