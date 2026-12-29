# Staff identity kit and employee onboarding: Hello pages, business cards, email signatures, letterheads and the welcome package, made in the back office

> **Version:** 2.1 · **Date:** 2026-12-29 · **Owner:** Rashid Ishmail · **From:** RaF Marketing, for the planning chat and Claude Code
> **What it is:** the back office **employee onboarding** flow. One form ("Add employee") creates, for each staff member: a **Hello page** (the page their QR code opens), a **business card** (printed by the print shop or PDF only), an **email signature** and a personal **letterhead**. After approval, the person gets a **welcome package** of links (no attachments) and their **back-office role**.
> **Approved design (artifact, private to the owner):** "Robots For All letterhead" canvas, https://claude.ai/artifact/3cUMg4Y319a2RZGQgaJLuM. It has three pages: *Letterhead and Hello page*, *Business card* and *Email signature*.
> **Reference kit:** `staff-identity-kit.zip`, which the owner attaches. **Commit it to `docs/design/staff-kit/`**. It holds working reference files (`hello-page.html`, `card-front.html`, `card-back.html`, `email-signature.html`, `letterhead-personal.html`, `letterhead-continuation.html`, `letterhead-general.html`, `welcome-page.html`), the assets and screenshots.
> **Lesson from the revamp:** copy the code in the kit exactly. Don't redraw, recolour or retime it. Check each build against `shots/` at the stated size and put both side by side in the PR.
> © 2026 Rashid Ishmail. All rights reserved.

## 0. Owner decisions (2026-12-29)

- Staff Hello pages, cards and signatures show the employee's **full name**. Consent to publish work contact details is part of the **employment contract**. This is an exception to the "no surnames" rule, which protects learners: record it in the decision log.
- No photos. Each person has an **initials circle** (gold, for example "Ri").
- The page **animation plays on every visit and on refresh**, and **tapping the logo replays it**. People will show it to others.
- On the Hello page, **"Open Robots For All" is gold** (the main action) and **"Save my contact" is petrol**. The gold line and shimmer finish on "Save my contact".
- The email signature has **both a QR code** ("Scan to visit us on your phone", for desktop readers) **and a "Save my contact" link**. The QR pod is itself a link, so a tap works on phones.
- **Onboarding (2026-12-29):**
  - The welcome package is **links only, no attachments**.
  - Business cards are **configurable for each employee**: "Order printed cards (print shop)" or "PDF only".
  - The welcome link is valid for **7 days**; after that, the person signs in and opens **My welcome pack**.
  - **The Information Officer approves** each new employee's elevated access. The person who created the record can never approve it.
  - **Back-office roles are the ones already defined** in the back office (Back-office roles). This flow uses them as they are and adds no new roles.
- **Work email (2026-12-29):** mailboxes are hosted by **Domains.co.za**, not by Robots For All, so the mailbox must exist and be **verified** before anything that shows the address goes out (§1C).
- **Long names and titles (2026-12-29):** text shrinks to a set minimum, then wraps onto two lines; the step 3 preview warns the admin (§1D).
- The email signature is animated with **the gold line**: it comes in from the left, turns 90° down beside the logo, runs right along the bottom, turns 90° up to halfway up the QR pod, turns 90° right to the **left edge of the QR pod** and **rings the pod once** (never crossing the QR code, so it scans at any moment), the QR code shimmers, and the moving line fades, leaving the static line. It plays once, about 5.5 seconds. (This replaces the earlier logo trace.)

## 1. The back office: "Add employee"

**Where:** back office → Team → Add employee. Admin and HR roles only.

**The form:**

| Field | Rules |
|---|---|
| First name, surname | Required; shown in full |
| Role | Required, for example Founder; shown in capitals on the card and signature |
| Work email | Required |
| Work phone | Optional, in SA format (+27); stored as E.164; its row is left out everywhere when empty |
| Page address | Filled in automatically from the first name (`/rashid`), editable; lowercase a–z and hyphens; checked for clashes and against a reserved list (`/lessons`, `/code`, `/admin` and so on) |
| Consent | Checkbox: "Covered by the employment contract (date signed)", with the date |

**On Submit:**

1. The Hello page goes live at `robotsforall.org.za/<slug>`.
2. The admin gets four buttons: **Download QR (SVG and PNG)**, **Download business card PDF**, **Copy email signature** and **Preview Hello page**.

**Later changes:**

- **Edits** (role, phone, email) update the page, the signature and any future card PDF. **The QR code never changes**, so printed cards keep working.
- **Leaver switch:** one switch also **removes every back-office role**, blocks welcome-pack downloads and stops the signature images. The page then shows "{First name} is no longer with Robots For All. Contact info@robotsforall.org.za", the save-contact file is removed, and the QR code and signature links go to that message. Nothing is deleted for a year (the audit trail), then the record is removed.
- **Audit log:** who created, edited or switched off each page, and when.

## 1A. Employee onboarding (the flow)

**Where:** back office → Team → Add employee. The screens are on the canvas's *Onboarding* page; the reference is `shots/onboarding-backoffice-and-welcome.png`.

**Five steps, shown as a stepper:**

1. **Details:** the fields in §1, plus **start date**, **manager** and, for contractors, an **end date**.
2. **Role:** pick one or more roles from **Back-office roles** (the existing list). The basic role for the job is given straight away; any role above it is marked **"needs approval"**.
3. **Outputs:** previews of the Hello page, business card, email signature, letterhead and the PowerPoint template. Choose **Business cards: Order printed cards (print shop) | PDF only**.
4. **Approval:** the record goes to the **Information Officer**, who approves or declines it with a reason. **Whoever created the record can't approve it**, even if they are the Information Officer: then an owner or super admin approves. Approvals and declines go in the audit log.
5. **Welcome sent:** on the **start date** (or straight away, if it's today or past), the system:
   - turns on the back-office access, which still needs two-step sign-in (MFA) before anything works;
   - puts the Hello page live;
   - sends the card order to the print shop, when chosen;
   - emails the welcome link to the work email.

**Rules:**

- **Least privilege:** nothing above the basic role works until it is approved.
- **Time-bound access:** a contractor's access ends automatically on their end date (the leaver switch runs that day).
- **Quarterly access review:** a short list for each manager ("still needed?") through the existing back-office roles tools.
- The existing role rules stay. For example, an owner can't give Owner; a super admin can; the last super admin can't be removed.

## 1B. The welcome package (welcome page)

**What it is:** a private page, `/welcome/<token>`, linked from the welcome email. **There are no attachments.** The reference is `welcome-page.html` and `shots/welcome-page.png`.

**From top to bottom:**

| Row | What it offers |
|---|---|
| Set up your sign-in | Two-step sign-in (MFA) first; shows their roles and start date, and which roles are still waiting for approval |
| Your Hello page | Opens `/<slug>` |
| Business cards | The print order's status, or the PDF |
| Email signature | Copy, with steps for each email program |
| Letterhead | Their personal Word template and PDF, plus the general company version |
| PowerPoint template | The current Robots For All deck template (`deck-template_v1.0.md`), always the latest version |
| Set up your work email | The Domains.co.za mail settings for the phone and computer |
| First-week checklist | Sign-in, signature, a tour of the platform, meet the manager |
| Brand rules | The one-page summary |

**Rules:**

- **The link works for 7 days.** After that the page asks the person to sign in, and **My welcome pack** stays in their back-office menu.
- **Every download needs a signed-in session.** The link only opens the page; it never hands out files on its own.
- The templates are served from **Brand templates**, so everyone always gets the current version.
- The welcome email is short, with one button, the gold line and the logo.

## 1C. Work email: mailbox first, then verify

Mailboxes live at **Domains.co.za**. Robots For All can't create them today (see phase 2 below).

**In step 1 (Details):**

1. The admin creates the mailbox in the Domains.co.za control panel, then types the address into the form. The form shows **"Mailbox: not verified"**.
2. **Verify:** the back office sends a one-time 6-digit code to that address, valid for 30 minutes, with a maximum of 5 tries and the usual rate limits. Whoever has the mailbox (the admin, or the new person in front of them) types the code in, and the badge changes to **"Mailbox verified"**. This proves the mailbox exists and the address is typed correctly.
3. **The gate:** until the mailbox is verified, the admin can preview the outputs, but **no card print order, email signature, letterhead or welcome email can go out**, and the Information Officer can't approve the record.

**The mailbox password never enters our system.**

- The admin hands it over in person, or the employee sets it at Domains.co.za on first login.
- The welcome page gets a **"Set up your work email on your phone"** row, with the Domains.co.za mail settings. Keep the settings as text, so they can be updated.

**If the address changes later:** the new address must be verified again before the outputs regenerate, and the old one is noted in the audit log.

**Phase 2 options (not now):**

- **Automatic mailbox creation through the Domains.co.za hosting API,** if the plan is cPanel-based. This needs Domains.co.za to confirm the plan allows it, plus a scoped access key stored as a Workers secret, with every call logged.
- **Moving email to Microsoft 365 or Google Workspace,** which brings mailbox creation, single sign-on and signatures pushed centrally.

## 1D. Long names and titles

**The rule** for every pill (Hello page, card, signature and letterhead):

1. Try the design size.
2. Shrink in 0.5 px steps down to the minimum.
3. If it still doesn't fit, wrap onto **two lines**, breaking at a space or hyphen, and grow the pill's height to fit.
4. **Never three lines, never cut off, never shrunk below the minimum.**

| Where | Name: design → minimum | Role: design → minimum |
|---|---|---|
| Card back (name pill) | 10 → 8.5 px, then wrap | 7 → 6.5 px |
| Letterhead (gold pill) | 14 → 13 px, then wrap | 8.5 → 8 px |
| Email signature (name pill) | 12 → 11 px, then wrap | 8 → 7.5 px |
| Hello page | Wraps naturally (24 px) | Wraps naturally |

**In step 3, the preview flags any output that had to wrap,** and the admin can enter a **short display name** (for example, a name without a middle name) for the card and signature only. The legal full name stays on the Hello page and letterhead.

**References:** on the canvas, *Back · long-name example* (Business card page) and *Side band · long-name example* (letterhead page); `shots/card-back-long-name.png` and `shots/letterhead-long-name.png` (not yet in the kit: ask RaF Marketing before Slice 3).

## 2. The Hello page (`/<slug>`)

**What's on it:** the copy in `hello-page.html` (the phone layout, 390 px). From top to bottom:

- the petrol header with the logo;
- the white card with the initials circle, full name, and role with ", Robots For All";
- **Save my contact** (petrol) and **Open Robots For All** (gold);
- "Free. Works on the phone you already have.";
- Call, Email and Website tiles;
- the "What is Robots For All?" block;
- the footer.

**Copy the CSS and SVG from `hello-page.html` exactly.**

**Save my contact:** `GET /<slug>.vcf` returns a vCard 3.0 (`text/vcard`, attachment):

- `FN` and `N`;
- `ORG:Robots For All`;
- `TITLE`;
- `TEL;TYPE=WORK` (only when given);
- `EMAIL;TYPE=WORK`;
- `URL:https://robotsforall.org.za/<slug>`;
- **no photo**.

The phone number appears **only in the vCard and in the `tel:` link**, never as plain text in the page, so scrapers can't harvest it.

**Open Robots For All:** goes to the platform home. If the app is installed, it opens there.

**The animation** (copy the timing exactly, about 10 seconds, pure CSS):

| Time | What happens |
|---|---|
| 0.15–0.85 s | A level gold line comes in from the left and meets the logo ring |
| 0.85–2.7 s | The logo is traced in gold: the ring, then the robot, then the lettering |
| 2.8–3.7 s | The real logo fills in; the tagline appears at 3.8 s |
| 3.8–4.8 s | The card rises 12 px |
| 3.8–9.0 s | The line goes right, **turns 90° down** beside the card, **turns 90° left** and rings **Save my contact**. It slows into each rounded corner (10 px radius) |
| 9.1 s | One shimmer across Save my contact; then everything is still |

**Animation rules:**

- The buttons work from the first moment.
- Tapping the logo replays the animation.
- Reduce motion shows the finished page.
- No animation in lite mode.

**As built (SK-1, 2026-12-29):**

- The reference's inline styles are classes with the same values (the CSP allows no style attributes), its colours are in `styles/tokens-staff.css`, its SVGs in `apps/web/src/hello/svg/`.
- On phones narrower than 390 px the whole design is drawn smaller (`zoom`, 92% at 360 px), so the line still meets the logo ring and rings Save my contact exactly.
- Save my contact is a link to `/<slug>.vcf`, so it works before any script loads.
- Tapping the logo switches the page's animations off for one frame and on again: the reference's `getAnimations()` restart misses the parts that have already finished.
- No work phone: the Call tile is left out and Email and Website share the row.
- Pages come from `content/site/staff.json` (checked at build); the back office writes it from the staff profiles (migration 0570) in SK-2. Visits are counted as totals per page and day, signed out (`count_staff_page_view`).

**Page rules:**

- Hidden from search engines (`noindex`).
- Total under 60 KB.
- Works offline once visited.
- Scan counts are **totals only**: no cookies, no IP addresses, no tracking of who scanned.

## 3. Business card PDF

**Layout:** the copy in `card-front.html` and `card-back.html`.

- **Front** (petrol):
  - logo, tagline and "Engineers start with cardboard.";
  - the cream QR pod, **centred top to bottom** on the right edge, with a gold rule beside the QR code;
  - a gold tab on the left edge.
- **Back** (cream):
  - the colour logo and tagline;
  - pills for phone, **FULL NAME · ROLE** (petrol) and email;
  - the Hello page address (`robotsforall.org.za/<slug>`);
  - a petrol tab on the left edge.

**Print file:**

| Item | Setting |
|---|---|
| Size | **90 × 50 mm**, with 3 mm bleed (96 × 56 mm) |
| Corners | Rounded, 3 mm radius, die-cut |
| Pages | Two (front, back) |
| Colour and type | CMYK-ready, fonts outlined |
| QR code | At least 20 mm, dark on cream |
| Empty fields | No phone → the back shows three pills, evenly spaced |

The QR code points to `https://robotsforall.org.za/<slug>` and never changes for that person.

## 4. Email signature

**Template:** `email-signature.html`. It uses tables and inline styles only, because Outlook, Gmail and phone apps strip modern code. It has fields such as `{{full_name}}` and `{{work_email}}`.

**Size:** 480 × 120 px, plus a small legal line.

**Images and animation:**

- Hosted on our own domain under `/brand/email/`, as absolute addresses. **No tracking pixels.**
- The gold line is carried by **five animated GIF pieces**, so the text stays live (tappable, and not flagged as spam). They are in `assets/email/`:

| Piece | Size | Shared or per person | What it carries |
|---|---|---|---|
| `sig-logo.gif` | 120 × 120 | Shared | The logo block; the line enters along its top edge |
| `sig-gap.gif` | 14 × 120 | Shared | The 90° turn down |
| `sig-bottom.gif` | 202 × 6 | Shared | The run along the bottom |
| `sig-corner.gif` | 20 × 120 | Shared | The 90° turn up, and the static bracket |
| `sig-qr.gif` | 124 × 120 | **Per person** (their QR code) | The run to the pod, the ring around it and the shimmer; the pod is inset (116 × 112) so the ring fits, with a transparent margin for dark inboxes |

- About **76 KB** in total, drawn at double size. Each piece **plays once**.
- **Frame 1 and the last frame of every piece are the finished signature**, because Outlook for Windows shows only the first frame.
- The pieces start together when the email opens. Each holds briefly at its corner, so a small loading drift doesn't show.
- The QR piece clears its frames only during the final fade (GIF disposal 2 from 5.7 s), so the ring disappears at the end and the file stays small (about 51 KB, 15 colours).
- A still PNG of each piece (`*-still.png`) is the fallback.
- **Building `sig-qr.gif` for each person:** render the reference animation (`shots/signature-line-frames.jpg` shows the timing) with that person's QR code, at 12 frames a second, in the same palette. The other four pieces never change.
- The text column must be exactly **114 px** tall (pill heights 30, 22, 22 and 22, with 5 px gaps), so the bottom piece meets the corner piece. `email-signature.html` already does this.

**In the back office:**

- The link pill reads **"Save my contact · tap or scan →"** (10.5 px, one line).
- A **Signature** tab with light, dark and phone previews.
- **Copy signature**, which copies the rich HTML to the clipboard.
- Short steps for Outlook (web and desktop), Gmail, Apple Mail and the phone apps.
- An optional **campaign row**, set once by marketing for every signature (for example the pilot call to action, once that page is live).

**Phase 2:** push signatures to everyone automatically through Microsoft 365 or Google Workspace admin.

**Legal line:** slots for the registered company name and registration number. **Wording to be confirmed by the lawyer** under the Companies Act once the company is registered.

## 4A. Letterhead

**Approved design:** the side band with the card's pills (canvas, third row). The reference files are `letterhead-personal.html`, `letterhead-continuation.html` and `letterhead-general.html`.

**Page 1:**

- A petrol band down the left (196 px at A4, 52 mm), holding the logo, "From Cardboard to Innovation" and "Engineers start with cardboard".
- **At the bottom of the band, the card's pills, running off the left edge:**
  - **full name · role** in gold;
  - phone (left out when empty);
  - email;
  - `robotsforall.org.za/<slug>`.
- **A cream QR pod in the bottom-right corner, running off the right edge.**
- **The gold line** runs from the band along the bottom and turns 90° up into the QR pod, with the legal line under it.

**The other pages:**

- **Continuation sheet:** a thin petrol strip, a small logo, "PAGE n", and the gold line into a small QR pod.
- **General company version:** the same band, with `robotsforall.org.za · Visit us` (gold) and email, and the website QR code.

**Printing and outputs:**

- **Pre-printed stock** (print shop, A4 with 3 mm bleed) for paper letters. Staff print only the text onto it.
- **Word template** (text area only, margins matching the design) for that.
- **Full-bleed PDF** for emailed letters.
- The back office makes the personal PDF and Word template for each person; the general company version is shared.

## 5. Order of work

1. **Slice 1:** the data model (staff profile, slug, consent, status) and the Hello page with the vCard. First, Rashid's page at `/rashid`.
2. **Slice 2:** the Add employee form, QR export, the leaver switch and the audit log.
3. **Slice 3:** the business card PDF.
4. **Slice 4:** the email signature (template, hosted assets, Copy button, previews).
5. **Slice 5:** the letterhead (personal PDF and Word template; the general version; pre-printed stock artwork with bleed).
6. **Slice 6:** onboarding, including mailbox verification (§1C) and the long-name rule (§1D): the stepper, role selection from Back-office roles, Information Officer approval, start-date activation, the print-shop order setting, the welcome email and welcome page (7 days), My welcome pack, and the extended leaver switch.

## 6. Checks

- **Visual:** each output against `shots/`: `hello-final.png`, `hello-animation-frames.jpg` (frames at 0.6, 1.5, 2.6, 3.6, 4.8, 6.2, 7.8 and 9.3 s), `card-front.png`, `card-back.png`, `email-signature.png` and `signature-line-frames.jpg` (frames at 0.2, 3.3 and 4.3 s on white; 4.3, 5.0 and 7.0 s on a dark inbox).
- **QR codes:** scan from print at 20 mm, and from a laptop screen, with a low-cost Android phone.
- **vCard:** test on Android and iPhone.
- **Leaver switch:** verify the page, the QR code and the signature links.
- **Signature:** send test emails to Outlook (Windows, web), Gmail (web, Android) and Apple Mail, in light and dark mode. In Outlook, every piece must show the finished signature; in Gmail and Apple Mail, the line must run once without breaks at the corners.
- **Hello page:** 360 px with TalkBack; reduce motion; Lighthouse 90+; under 60 KB.

## 6A. Onboarding checks

- Nothing that shows the email address goes out before the mailbox is verified; a wrong code, an expired code or too many tries are all handled.
- A long name shrinks, then wraps onto at most two lines on every output; the short display name works.
- Elevated roles don't work before approval.
- The creator can't approve their own record.
- Access starts on the start date and ends on a contractor's end date.
- The welcome link stops after 7 days, and downloads need sign-in.
- No attachments in the welcome email.
- The print-shop order goes only when chosen.
- The leaver switch removes roles, the Hello page details, the signature and downloads at once.
- Every step is in the audit log.

## 7. Open items

- **The domain must be live before cards are printed.** Every QR code depends on it.
- The legal line wording (lawyer).
- **The print shop:** who it is, how the order is sent (email with the PDF, or their system) and who pays. Until it is chosen, "Order printed cards" stays hidden and only "PDF only" shows.
- **The Information Officer** must be named in the back office (the existing privacy page setting) before onboarding goes live.
- Record the full-name exception for adult staff in the decision log.

## Version history

| Version | Date | Change |
|---|---|---|
| 2.1 | 2026-12-29 | Mailbox verification gate for Domains.co.za-hosted email; the long-name and long-title rule with a short display name option |
| 2.0 | 2026-12-29 | Employee onboarding: the five-step flow, existing Back-office roles, Information Officer approval (never self-approved), start and end dates, the welcome package as links only (7 days, then My welcome pack), print-shop or PDF cards for each person, the extended leaver switch; the approved side-band letterhead with the pills and QR pod at the bottom |
| 1.3 | 2026-12-29 | Signature link reads "Save my contact · tap or scan →"; the QR piece now clears the ring at the end (it stayed on before) and is smaller |
| 1.2 | 2026-12-29 | Email signature: the line now stops at the QR pod and rings it, instead of running through the QR code; the QR piece has a transparent margin |
| 1.1 | 2026-12-29 | Email signature: 480 × 120; the gold line route across five play-once GIF pieces in place of the logo trace; an exact 114 px text column so the pieces meet |
| 1.0 | 2026-12-29 | First version: back office Add employee, the Hello page with its animation, the business card PDF and the email signature, approved by the owner |
