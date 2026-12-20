# ADR-0015: Encrypting the certificate name

- **Status:** Accepted (owner, 2026-11-25)
- **Date:** 2026-11-24
- **Decider:** Rashid Ishmail

## Context
Owner decision (M5 spec §4.5): a learner's real name is stored so certificates and badge cards can be printed in bulk, but **encrypted**, never shown on any screen, and seen only on the produced certificate. POPIA s19 requires appropriate safeguards; the name is the only real name in the system.

## Options considered
| Option | Who can read names | Key location | Notes |
|---|---|---|---|
| A. **Field-level AES-256-GCM in a certificate Worker**; key only in that Worker's secrets | Only the certificate service, in memory | Cloudflare secret (+ offline copy in the owner's vault) | Database, backups and back office hold ciphertext |
| B. Postgres column encryption (pgsodium / Supabase Vault) | Anyone with database access and the right role | Inside the database platform | A database admin or leaked service key can decrypt |
| C. Plain text with row-level security | Database admins, backups, any leak | — | Rejected (owner: encrypted) |
| D. Not stored; typed at print time | Nobody | — | Owner rejected: admin-heavy for large events |

## Decision
**A:** encrypt in the certificate Worker with AES-256-GCM; the key never enters the database or a browser.

## How
- **Encrypt on arrival:** the enrolment page and class-list upload send names only to the certificate Worker, which encrypts and stores `{key_version, nonce, ciphertext}`. Plain names never reach Supabase, its logs or its backups.
- **Associated data:** the learner id is bound into each encryption, so a ciphertext copied onto another learner fails to decrypt.
- **Decrypt only to print:** the Worker checks the caller may print for each learner (class staff, guardian, event organiser), decrypts in memory, draws the PDF, streams it with `Cache-Control: no-store`, and logs only counts.
- **Keys:** a 256-bit key per version in Cloudflare secrets; rotation re-encrypts in the background; the owner keeps an offline copy in the password-manager vault (losing the key loses the names).
- **Tests:** after enrolment and after printing, an automated test searches the database, Worker logs and browser storage for the test name and fails if it finds it anywhere but the PDF.

## Consequences
- Easier: a database or backup leak reveals no names; back-office staff never see them.
- Harder: search by name is impossible (by design); a second Worker to run; key management is an owner responsibility.
- Watch: never add the name to error messages, analytics or AI prompts; code review checks every new use of the certificate Worker.

## Amendment 1 (accepted by the owner, 2026-11-25)
- **Where the name appears:** on certificates, on badge cards or images where the design needs it, and on the **teacher's console** when a class's teacher or coach taps **Show names** (M5 spec FR-22a). The console view comes from the certificate service, is never stored in the browser, hides after 2 minutes, needs a recent sign-in and a verified organisation, and every reveal is logged without the names.
- **One key for all names** (not one per name): AES-256-GCM with a random 96-bit nonce per value and the learner id as associated data already makes every ciphertext unique and bound to its child. Keys per name would only add protection if stored apart from the database, at the cost of a second store to secure and back up.
- **Vault:** the key is a Cloudflare secret (write-only); two offline copies (the owner's password-manager vault and a sealed copy with a second trusted person); a new key version yearly or on suspicion of a leak.

## Built: drawing the PDF (M5 step 8b, owner approved 2026-11-25)
- **pdf-lib** 1.17.1 and **@pdf-lib/fontkit** 1.1.1 (both MIT) run only in the certificate Worker (761 KB compressed in all, under the 3 MB Worker limit); nothing is added to any page a phone downloads.
- **Noto Sans** Regular and Bold (SIL OFL 1.1, `apps/cert/fonts/`), cut with `pyftsubset` to the Latin letters South Africa's languages use (Tshivenda's ḓ, ḽ, ṅ, ṋ, ṱ included). pdf-lib's own subsetting dropped letters from the full font; from the cut fonts it works, and a certificate is about 11 KB.
- **Badge pictures** are drawn as PDF shapes from their SVG (`apps/cert/src/svg.ts`); the site's build refuses a badge picture using anything but svg, g, path, circle and rect.

## Built: rotation and the leak test (M5 step 8c, 2026-11-25)
- **Rotation:** `apps/cert/src/rekey.ts`, run by the daily job. Values still on an older key version (certificate names, parents' emails and the link secrets of waiting school enrolments) are opened in memory with their old key and locked again with `NAME_KEY_CURRENT`, 500 per database call, at most 5,000 a night. The database (migration 0027) only hands out and takes back locked bytes, and saves a value only while it is still on the old version, so a name a parent replaced meanwhile is never overwritten. Values that can't be opened are counted and left. Back office Privacy → Name key shows how many values each version holds; a key is removed only at 0 (`docs/deploy.md` §7).
- **Leak test:** `apps/cert/src/leak.test.ts` runs the whole journey through the Worker and searches the database requests and stored rows, the Worker's console, emails and replies for the name and the parent's email (as typed, upper case, hex and base64); `tests/e2e/names.spec.ts` searches localStorage, sessionStorage, IndexedDB and caches. Worker logs stay off in production (`observability` false).

## Built: teachers' SACE numbers (teacher PD TPD-2, 2026-12-03)
- The optional **SACE registration number** a teacher gives for PD points is locked with the same name key, bound to `sace:<account id>` (`apps/cert/src/courses.ts`, `POST /cert/sace`), and kept in `teacher_sace_numbers` (migration 0044), which no browser role can read. Rotation and `name_key_counts()` cover it. Only the monthly SACE export opens it (TPD-5b, `POST /cert/sace-export`, migration 0046): asked as the PD manager, so the database checks the role and audits the export; the numbers go only into the downloaded file.
- **Children's names at events** (`POST /cert/event-names`, migration 0320): for an event whose request our data protection officer approved, and only for children whose parent said Yes, the service asks the database as the signed-in adult whether they may see that event's results, then asks as the service for the locked names, opens them in memory, cuts them to the approved level (first name, or first name and initial) and returns them unkept; the page holds them in memory only. Each page asks for its own place (results, big screen, printed sheets), and the database serves only places the approval lists; CSV downloads keep nicknames. The one file that carries names is the names file for another body the approval names (place `other_body`, migration 0323): only for the event's organiser, asked as them through `send_event_names`, which checks the approval and (outside South Africa) the lawyer's transfer check and logs each download.
- **Course certificates** (`POST /cert/course`) print the name the teacher types for that printing and never store it; the database gives the code only once every step is recorded.

## Built: first names in The Build (TB-f, 2026-12-20)
- **Where:** a learner's first name under a *Learners who did it* story in the learners' edition of The Build (spec `docs/specs/the-build.md` §6), only when every parent or guardian linked to the child said yes and the `child_names_in_newsletter` legal switch is on (migration 0335).
- **How:** the issue keeps learner ids only. `POST /cert/build-names` asks the database as the reader (`may_read_build_names`), takes the locked names from `build_display_names` (service only), opens them in memory and sends back first names only, `no-store`. The page shows them for that reading and never keeps them: the copy kept for offline reading names the team and school only, so a parent's no reaches every issue at once.

