# ADR-0028: The foundation lesson store

- **Status:** Accepted (follows the foundations spec §10: "Claude Code decides the service")
- **Date:** 2026-12-11
- **Decider:** Rashid Ishmail (spec); Claude Code (how)

## Context
Foundations write their own lessons in our format (`docs/specs/foundations.md` FO-10 to FO-15). Until
we review one for the public library, it lives **outside the repo** (FO-11). It is **locked**: only
signed-in members of that foundation may open it, checked by the server on every request (FO-12). It
can be read offline after the first opening, and is removed from the phone when the member leaves or
the lesson is withdrawn (FO-13). Every save runs the same checks as our lessons (FO-16, `apps/lessonstore/src/safety.ts`), and Robots For All can take any lesson down at once from the back office (FO-18, migration 0168).

Our lessons are Markdown files checked at build time by the Zod schema in
`apps/web/src/lessons/schema.ts` (ADR-0004) and built into static pages. None of that runs for a lesson
that is saved at 10:00 and read at 10:05. CLAUDE.md: secrets only in Workers, least privilege,
row-level security, low data, everything from our own domain, no heavy dependencies.

## Options considered
| Option | Notes |
|---|---|
| A. Lessons as files in a private GitHub repo, built per foundation | Rejected: a build per save, a repo per foundation, and the built pages would still need a locked host |
| B. Text in Postgres, written straight through `/db/` with database functions doing the checks | Rejected: the lesson checks are TypeScript (the Zod schema, the PRIMM and Try at home checks); a second copy in SQL would drift from ours |
| C. **Text in Postgres, written only by a small Worker on `/lesson-store/`** that runs our own TypeScript checks; pictures in a private R2 bucket behind the same Worker | Chosen |
| D. Reuse the files service (`/files/`) and its evidence bucket | Rejected: each Worker holds one kind of thing; learners' evidence and foundation lessons have different owners, retention and deletion rules |

## Decision
- **`apps/lessonstore`** on `robotsforall.org.za/lesson-store/*` is the only writer of foundation
  lesson text, and (from FO-c4) the only holder of the bucket `robots-for-all-foundation-lessons`.
- **Text in Postgres** (migration 0164): `foundation_lessons` (the English source: front matter as
  JSON, the Markdown body, status, who last edited it, who signed it off) and, from FO-c4, its
  translations. Staff of the foundation read their own lessons through row-level security; nobody
  writes the tables directly.
- **Saving:** the console sends the lesson to the Worker with the editor's own session. The Worker asks
  the database **as the editor** whether they may save (`foundation_lesson_may_edit`: the `foundations`
  switch on, a verified foundation, an admin or content editor with MFA). It then runs our checks: the
  lesson schema (with a stand-in id, since a foundation lesson's id is the database's), the PRIMM and
  Try at home checks, and the foundation limits (no templates, starter programs, worlds or labs yet:
  those are files in our repo). It stores the lesson **as the service role**
  (`store_foundation_lesson`, which only the service role may call) together with a hash of what it
  checked. A lesson is published only by a content checker who is not its last editor, and only if the
  stored hash matches the text (nothing changed after the check).
- **Reading:** a member asks the Worker for a lesson with their own session (a learner's sign-in token
  or a staff session). The Worker asks the database **as the member** (`foundation_lesson_for_me`: the
  switch, a verified foundation, the lesson published and not taken down, and the reader a learner in
  one of its classes or one of its staff). Anything else is *not found*, the same answer for a lesson
  that doesn't exist. Answers are `cache-control: private, no-store`.
- **Rendering** happens on the phone, from the Markdown, by a small renderer of our own that allows only
  the Markdown our lessons use (headings, paragraphs, lists, bold, italics, links to our own pages,
  pictures from the lesson) and escapes everything else. No HTML from a lesson ever reaches a page.
- **Pictures** (FO-c4a, migration 0166): kept in the private bucket `robots-for-all-foundation-pictures`
  (the bucket named above was renamed before it was made), under `<foundation>/<lesson>/<name>`. The
  phone makes a picture safe before it is sent, as for submissions: shrunk, faces blurred, saved again so
  the camera's details are gone. The Worker checks the file is the WebP or JPEG it says, refuses a JPEG
  that still has camera (Exif) details, and stores it with an editor's save ticket; a changed picture
  makes the lesson a draft again. Readers get links signed with `LINK_KEY` that last an hour, only for
  the pictures of a lesson the database lets them see (members of a published lesson; staff, drafts too).
  An `<img>` sends no session, which is why links are signed. Removed pictures are queued by the database
  and deleted from the bucket by the Worker every hour.
- **Translations** (FO-c4b, migration 0167): `foundation_lesson_translations`, words and text only, saved
  through `/lesson-store/translate` with a save ticket after the Worker checks them against the English
  lesson the editor reads (our translation format, the same list lengths, sections and pictures).
  `translated_from` is the English lesson's checked hash, so a translation made before the English
  changed shows as out of date. A checker who is not the last editor signs each one off.
- **Offline:** an opened lesson is kept in IndexedDB on that phone, per member, never in the service
  worker's shared cache, with its pictures (shown as data, which the site's content policy allows). At each connection the page asks the Worker which lessons the member may still
  open (`/lesson-store/mine`) and deletes the rest.

## Consequences
- Easier: one set of lesson checks for our lessons and theirs; a foundation's lessons never reach the
  public build, sitemap, search or shared cache; release to the public library (FO-23) is a normal pull
  request of the same Markdown.
- Harder: foundation lessons can't use templates, starter programs, worlds or labs until a later step
  stores those too; the first opening needs a connection.
- One more Worker to deploy (docs/deploy.md §15) holding the Supabase service key, an R2 bucket and the
  picture link key.
