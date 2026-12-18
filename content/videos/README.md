# Orientation videos

One folder per video (board-care spec OV-1 to OV-7), checked when the site is built:

```
content/videos/<id>/
  video.json          { id, status, reviewed_by, place, file, bytes, seconds, languages? }
  video.webm          or video.mp4: 480p, at most 6 MB, 30 to 120 seconds
  captions.en.vtt     English captions (required); captions.<lang>.vtt for other languages
  transcript.en.md    what the video says, as paragraphs (required); transcript.<lang>.md
```

- `place` is where the video is offered: `lab` (electronics lab), `editor` (code editor and its
  on-screen micro:bit) or `board-care` (the *Board care* lesson). One video per place.
- `bytes` is the video file's size; a test checks it against the file.
- `languages` holds each other language's review: `{ "zu": { "status": "draft", "reviewed_by": null } }`.
  Every language other than English needs both its files and an entry. The live site offers a
  language once it is `published`; add or replace one from the video's back-office page (OV-a2b),
  and a reviewer who reads it approves it on the language's page.
- Hands and screens only: no children's faces, real names or school logos (OV-6).
- The script follows the first-time tour and cheat sheet (OV-4).
- The live site shows a video only once it is `published` with `reviewed_by` set and not
  withdrawn; the drafts preview shows them all. Reviews happen in the back office, *Content →
  Videos* (OV-a2a). Nothing plays or downloads until the viewer presses Play.
