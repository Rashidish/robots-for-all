# Lawyer review pack: Robots For All

> **Version:** 0.28 · **Date:** 2026-12-06 · **Owner:** Rashid Ishmail · **For:** the lawyer advising on POPIA and consumer law
> How we work: we keep building; the lawyer reviews everything in this pack before go-live. **Whatever the lawyer recommends, we change** (wording, what we collect, or a feature switched off), and record the outcome in §4. Nothing marked "switch" goes on before its item here is signed off.
> **Where legal requirements live** (owner, 2026-12-05): every legal requirement for the platform is written into this pack by the planning chat (RFA Brainstorming). New questions found while building wait in `docs/next.md` (*Legal questions for the planning chat*) until they are added here.

## 1. What Robots For All is (one minute)

A free STEM and robotics learning site for South African learners from Grade R, their teachers, coaches and parents. Most of it needs no account. Accounts (built, switched **off** on the live site until go-live) let a parent or school record a child's learning, badges and certificates. Learners under 18 are children under POPIA. The site is served by Cloudflare; account data is in Supabase (Frankfurt, Germany). The AI helper sends stripped questions to an AI company abroad. Specs live in `docs/specs/`; CLAUDE.md §7 holds the privacy rules we build to.

## 2. Built: wording and choices to review before go-live

Each item: what to confirm, then the exact wording on the site when this pack was made (copied from `content/i18n/en.json` on 2026-12-03; the site's words are the source if they differ). isiZulu drafts follow the English once it is settled. Keys are how we find and change the words.

### 2.1 Privacy page (`/privacy/`, test plan B94)
Rewritten 2026-12-03 for accounts, the AI helper, voices and counting. Please confirm it is accurate and complete for POPIA s18 (notification), and tell us what is missing.
- **Open points:** (a) the **Information Officer** is not yet named or registered (POPIA s55–56; owner action); the page shows "will be added before accounts open", and the build refuses to switch accounts on until an email is set; (b) whether "Supabase is bound by the European Union's data protection law" is the right basis for sending data to Germany (POPIA s72), and whether an agreement with Supabase is needed; (c) whether a separate **PAIA manual** is needed and where it should be linked.

- `privacy_intro`: Robots For All is used by children, so we collect as little as possible. Here is exactly what happens when you use this site.
- `privacy_collect_none`: Without an account, nothing about you. You can use every lesson, the code editor and the simulator without signing up. There are no cookies.
- `privacy_collect_no_tracking`: No ads, no tracking and no analytics. We don't load anything from other websites.
- `privacy_collect_hosting`: Our hosting provider (Cloudflare) delivers the pages and may keep basic technical records, such as IP addresses, for a short time to keep the site safe. We don't use these records to identify anyone.
- `privacy_children_body`: Children can use every lesson without an account. POPIA treats everyone under 18 as a child, so a child's account always needs the consent of a parent or guardian, and the school's too where it runs the class.
- `privacy_accounts_adults`: Teachers, coaches and parents: your email address, the name you want us to show, whether you teach, coach or are a parent, your gender, and, if you choose, your age band and province. If you teach or coach a class, we also keep your answers to the two confidence questions we ask at the start and end of a term, and count them only in groups of at least 10. If you take a teacher course while signed in, we keep the modules you passed, your check scores, your feedback and your practice reflections. If you choose to give your SACE registration number for PD points, we keep it locked and use it only for our report to SACE; the name on a course certificate is not kept. We record each consent you give, with the date.
- `privacy_accounts_children`: Children: a nickname, the grade, a picture they choose, a picture PIN (stored scrambled, so nobody can read it), their language, gender and age band, their lesson records (answer sheets, quick check scores and Junior observations) and their badges. A child's real name is kept only if the parent gives it for certificates: it is locked (encrypted) and used only to print certificates and badge cards.
- `privacy_accounts_not`: We never keep a child's photo, ID number, birth date, address, phone number or location, and nobody can message a child.
- `privacy_accounts_who`: A parent sees their own children. The teachers and coaches of a class see its learners' nicknames and progress. Our team looks at an account only to help with it, and every look is recorded.
- `privacy_accounts_school`: When a school or club adds a child, it types the child's name, grade and a parent's email. We use these only to ask the parent to confirm, and delete them after 14 days if the parent doesn't.
- `privacy_counts_body`: When an account is made, we ask the gender (female or male) of every learner and adult, and an age band where the school grade doesn’t give it. For schools and clubs we keep the province, the school’s quintile and the kind of area. We ask so we can show funders who Robots For All reaches, so it can be funded and kept free. These answers are only ever counted, in groups of at least 10 people; they are never shown with a name, never put on certificates or badges, and never sent to the AI helper. The legal basis is the consent given when the account is made (a parent or guardian for a child), and statistics in the public interest for the counts. A parent can change their child’s answers on the account page; adults can change their own.
- `privacy_prints_body`: When a handbook, slides, answer sheet, template or picture sheet is printed or downloaded, we add one to a count for that lesson, kind and language. The count carries no account, no cookie, no address and no time of day, only the date, and is sent without signing in. Teachers can also tell us how many learners they taught a lesson to; signed out, that count has no name on it.
- `privacy_ai_body`: Adults can ask the AI helper; a child can ask only when a parent has switched it on. Before a question is sent to the AI company, we take out names and other personal details, and we don't keep the question or the answer. The AI company's computers are outside South Africa. To keep costs down we count how many questions each account asks a day, and delete those counts after 31 days.
- `privacy_where_body`: Account information is kept by our database provider, Supabase, in Frankfurt, Germany, outside South Africa. Supabase is bound by the European Union's data protection law. Our pages are delivered by Cloudflare.
- `privacy_keep_body`: Until you delete it, or until a parent withdraws consent for a child, which deletes the child's records. If nobody signs in to an account for 10 months, we email at 10 and 11 months, then delete it at 12 months, with any of its children who are in no class. Print and download counts are added to the totals and the single events deleted within 2 days.
- `privacy_device_body`: To work without internet, this site saves its pages, and any lessons you download, in your browser's storage on your own phone. If you sign in, your session is kept there too, and a learner's answer sheets and check scores wait there until the phone is online, then are sent to their account.
- `privacy_device_remove`: To remove it, clear this site's data in your browser settings.
- `privacy_rights_body`: You can see, correct and delete your own information, and your children's, on your account page. You can also ask us what we hold about you, object to how we use it, or complain to us, and you can complain to the Information Regulator (inforegulator.org.za).
- `privacy_contact_soon`: Our Information Officer's contact details will be added here before accounts open.
- `privacy_changes_body`: If anything here changes, we will update this page before the change happens.

### 2.2 Enrolment notice and consents (notice version 1.1)
Shown to the parent on every enrolment form (class link, school list confirmation, family child, personal learner). Please confirm the consent is specific, informed and voluntary enough for a competent person under POPIA s35(1)(a), and that "withdrawing deletes your child's records" is right.

- `enrol_notice_title`: What we keep about your child, and why
- `enrol_notice_kept`: We keep only a nickname, the grade, a picture they choose, their language, their lesson records and their badges.
- `enrol_notice_not_kept`: We never keep your child’s photo, ID number, birth date, address or phone number, and nothing about them is sent to any AI.
- `enrol_notice_who`: Only you, and the teachers or coaches of the classes you choose, can see your child’s records. Nobody can message your child.
- `enrol_notice_why`: So your child can record their learning, earn badges and certificates, and their teacher can see their progress.
- `enrol_notice_withdraw`: You can change or withdraw your consent at any time in your account. Withdrawing deletes your child’s records.
- `enrol_notice_counts`: We ask your child’s gender (female or male), and an age band where the grade doesn’t show it, only to count who we reach. It is never shown with a name, on certificates or to the AI helper.
- `enrol_name_later`: Certificates can carry your child’s name. You can add it later in your account; it is stored encrypted and printed only on certificates.
- `enrol_consent_guardian`: I am this child’s parent or legal guardian.
- `enrol_consent_record`: Keep my child’s lesson records and badges, as described above.
- `enrol_consent_class`: Let the teachers or coaches of this class see my child’s nickname and progress.

### 2.3 The gender question (test plan B90; owner decision: required, female or male only, no opt-out)
Asked of every learner and adult once, only to count who the platform reaches (reports show groups of 10 or more, never names). Please confirm: (a) whether a **required** question with only two options and **no way to decline** meets POPIA's minimality rule (s10) for children and adults; (b) the wording that explains why we ask; (c) whether the age band and the school's province, quintile and area need anything more. If you advise an opt-out or a third option, we add it.

- `who_gender_why`: We ask everyone, only to count who Robots For All reaches, so it can be funded and kept free. It is never shown with a name.
- `who_prompt_intro`: We now ask everyone’s gender, female or male, so we can count who Robots For All reaches. Answer once for yourself and for each learner below.
- `who_place_why`: Only used to count how many schools and clubs we reach in each province and kind of area.
- `enrol_notice_counts`: We ask your child’s gender (female or male), and an age band where the grade doesn’t show it, only to count who we reach. It is never shown with a name, on certificates or to the AI helper.
- `privacy_counts_body`: When an account is made, we ask the gender (female or male) of every learner and adult, and an age band where the school grade doesn’t give it. For schools and clubs we keep the province, the school’s quintile and the kind of area. We ask so we can show funders who Robots For All reaches, so it can be funded and kept free. These answers are only ever counted, in groups of at least 10 people; they are never shown with a name, never put on certificates or badges, and never sent to the AI helper. The legal basis is the consent given when the account is made (a parent or guardian for a child), and statistics in the public interest for the counts. A parent can change their child’s answers on the account page; adults can change their own.

### 2.4 Junior stories voices (test plan B71)
A child records up to 5 seconds; the phone turns it into a cartoon voice at once; only the cartoon voice is kept, on that device; nothing is uploaded. Optional tick at enrolment, changeable by the parent. Please confirm the consent wording, and whether a cartoon-filtered voice kept only on the device is personal information.

- `enrol_notice_voices`: In Junior stories, your child can record a short line, up to 5 seconds, for a cartoon character. The phone or tablet turns it into a cartoon voice straight away, and only the cartoon voice is saved, on that device only. We never receive it, never send it to any AI and never use it to recognise your child. It is deleted with the story, or when your child signs out of a shared device.
- `enrol_consent_voices`: Let my child record cartoon-voice lines for Junior stories, kept on the device only.
- `children_voices_consent`: Let my child record cartoon-voice lines for Junior stories, kept on the device only.
- `stories_voices_off`: Ask your grown-up to switch this on. You can use the ready-made sounds.

### 2.5 AI helper for children (parent switch per child, off by default)
Names and contact details typed into a question are stripped before sending; questions and answers are not stored; only daily counts for 31 days. The AI company is abroad (POPIA s72). Please confirm the notice and consent, and the cross-border basis.

- `children_helper_about`: your child can type a question about the lesson they're on, like "why won't my rhino's jaw close?", and get a short answer. It only helps with science, technology, engineering and maths, and safety always comes first. Your child can ask up to 5 questions a day, only on lesson pages. Their teacher can also switch it off for the class.
- `children_helper_wrong`: every answer says so, and tells your child to ask an adult before using tools, cutting or heat.
- `children_helper_sent`: no personal information is shared. We never send your child's name, nickname, school or account. If you or your child type a name, phone number, email address or home address into a question, the helper takes it out before the question is sent. It can miss some, so please don't type them. What goes is the question, the lesson and your child's grade band (for example Grade 3–4). The answer comes from an AI company's computers outside South Africa.
- `children_helper_kept`: only how many questions your child asked each day, for 31 days. We don't store the questions or answers, so nobody can read them later.
- `children_helper_safety`: if your child writes something that sounds like they're hurt, scared or unsafe, the helper tells them to speak to a trusted adult and that Childline is free on 116. Because nothing is stored, nobody else is told, so please keep talking with your child about who they can go to.
- `children_helper_charge`: you can turn the helper off here at any time, and it stops straight away.
- `children_helper_consent`: I'm this child's parent or guardian, I've read this, and I allow my child to ask the AI helper.

### 2.6 Certificate names and full names on school documents
A child's real name is optional, encrypted, decrypted only to print certificates and badge cards. Teachers can show "first name + surname initial" on their own console; the printed formal record sheet and the SA-SAMS capture sheet carry full names for the school (assessment spec §4.6). Please confirm the separate consent for names (M5 control (b)) and the school's role as responsible party in formal assessment.

**Learner IDs and Staff IDs (ASM-1, built):** every child's profile now has a Learner ID such as `RFA-7K3M-9Q2X-H`, and every adult account a Staff ID (`RFS-…`). It is random, encodes nothing about the person, never changes and never signs anyone in. The class's own teachers can print a list of their learners' IDs with QR codes, showing nicknames only, to put on answer sheets and scripts. Please confirm that the enrolment notice should mention it (assessment spec §8 plans this for the informal-mode consent) and whether it needs its own line in the privacy page's list of what we keep.

### 2.7 Schools and clubs adding children (operator role)
A teacher types a child's name, grade and a parent's email; we only ask the parent to confirm and delete it after 14 days if they don't. M5 spec §7.1 treats this as processing **on the school's behalf as an operator** (POPIA s20–21) under "an operator agreement in the organisation's terms". **Those terms do not exist yet** (see §3.1).

### 2.8 Anonymous counting (test plan B91)
Prints and downloads, Try at home pages opened (parent engagement PE-20) and competition page views are counted with no account, cookie, address or time of day; "I taught this" counts can be anonymous, with optional girls and boys. Before-and-after check scores travel on the learner's own record; reports show only how many did better, the same or worse. Please confirm these counts are not personal information, or what we must say about them.

The public impact page (`/impact/`, test plan B95) shows totals and one-split charts (province, quintile, area, girls and boys, age, grade, language) from a snapshot a person reviews before it goes up; every group under 10 shows as "fewer than 10". Teachers' term confidence answers (two 1–5 questions) are kept with their account and counted the same way; the privacy page says so (`privacy_accounts_adults`). Please confirm the public page and the confidence answers need nothing more.

- `privacy_prints_body`: When a handbook, slides, answer sheet, template or picture sheet is printed or downloaded, we add one to a count for that lesson, kind and language. The count carries no account, no cookie, no address and no time of day, only the date, and is sent without signing in. Teachers can also tell us how many learners they taught a lesson to; signed out, that count has no name on it.
- `taught_intro`: Tell us how many learners you taught it to, so we can show who Robots For All reaches. Only the number is counted, never names.

### 2.9 Keeping and deleting
Accounts unused for 10 months are emailed at 10 and 11 months and deleted at 12 (after a person confirms in the back office), with their children who are in no class. Withdrawing consent deletes a child's records. Please confirm these periods (POPIA s14).

### 2.10 Teacher courses: SACE number, reflections and certificates (TPD-2)
Adults only; the courses are free.
- **SACE registration number** (optional, only for teachers who want PD points). Consent wording, a box the teacher ticks: "I agree that Robots For All sends my SACE number, the course and the date I finished it to SACE." The page says: "If you want PD points, give your SACE registration number. Once a course is endorsed, we send your number, the course and the date you finished to SACE in our monthly report. Nothing else is sent, and you can remove it at any time." The number is locked with the name key in the certificate service and bound to the teacher's account (ADR-0015); the browser and the database never see it in the clear, the teacher sees only that one is saved and can remove it, and saving and removing go in the audit log. The monthly SACE export is the only place it is opened (TPD-5b): the PD manager downloads a file of SACE number, course, SACE's reference, PD points and completion date, for completions of endorsed courses only; the certificate service opens the numbers, the database checks the role and records every export (with the number of rows, never the numbers), and the page tells the PD manager to delete the file once it is uploaded on SACE's portal. A read-only SACE reviewer account (SACE's own staff, PD-10) sees the courses and counts only, never a teacher's details.
- **Practice task reflection**, up to 300 words, with the warning: "Don't write learners' names or anything that identifies a learner, and don't add photos." A simple check flags reflections that may hold contact details, ID numbers or links; only flagged ones are read by a person: the PD manager (a back-office role), who sees the reflection's words, course and date but never who wrote it, and either keeps it or removes its words (the practice task still counts as done); both are audited (TPD-5a). Course reports in the back office are counts only, hidden below 10 people; feedback comments are shown without who wrote them, only from 10 or more, leaving out any that may hold contact details.
- **Certificate name**: typed each time the teacher prints a certificate, drawn into the PDF and forgotten, never stored ("We don't keep your name: type it each time you print."). The certificate's code checks on `/verify/` with the course and date, never a name.
- Questions: is consent the right basis for sending SACE numbers to SACE (or is it the teacher's own request, so contract)? What should the SACE export carry: SACE asks providers for the teacher's details, which may include the name or ID number we don't keep (people check: confirm SACE's format)? How long should reflections be kept once the course is done?

### 2.11 Competitions set-up (CPT-1)
Only adults set up competitions: a school's lead teacher (or colleagues they choose), a club's staff, or a class's teacher. The list anyone can see (`/competitions/`) shows the competition, the school or club running it and its province; no learner details. A public or all-users leaderboard needs a school or club Robots For All has verified. Names and descriptions with a blocked word wait for a moderator; moderators can hide a competition with a reason, and every set-up, opening, invitation, hiding and organiser change is in the audit log. Leaderboards with learners' nicknames come with entries (CPT-2, CPT-3), never full names.
- **Simulator entries (CPT-2):** a learner enters a run from the editor; the entry keeps the learner's id (no name), the program they entered and how it ran, so the competition service can score it and an appeal can look at it. Entries are deleted with the learner or the competition.
- **Leaderboards and teams (CPT-3):** a leaderboard shows place, a learner's nickname or a team's name, the school or club, the province, the bracket (a grade band, never an age) and the run; never a full name, surname, photo or age, never the name of a family group (it can be a surname), and adults only as "an adult from <school>". Who sees a board follows the competition (entrants only, the school or club, invited groups, all signed-in users, or public); official competitions are always public. A parent can hide their child's nickname on boards everyone signed in or the public can see: the row then says "Learner from <school>". Teachers make teams from their own class; a team name with a blocked word shows as "Team from <school>" until a moderator keeps or renames it (audited). The last few boards a phone has seen are kept on it for looking at offline.
- **Real-robot events (CPT-4):** judges are the organiser's own staff (or Robots For All's competition managers for official events). The judge app shows a team's name, class and its members' nicknames, and keeps them on the judge's phone for the event; a score holds the team, the run, the time or points and which judge gave it. No photos or video are taken. The printed event pack carries the safety rules: battery robots of 3 to 6 V only, no mains, no coin cells, an adult in charge of the venue.
- **Results, certificates and appeals (CPT-5):** confirming the results gives each learner who entered a certificate (took part, or 1st to 3rd in their grade group), printed by their teacher or parent through the certificate service exactly like badge certificates: only with the record and class consents, the full name only with the name consent, never stored in the PDF service. The certificate's code shows the competition, the place, the date and the school, never a name. An appeal is written by a teacher or coach (never a learner) about a team or a nickname, seen by the organiser, decided with a sentence the teacher sees, and kept with the competition; every step is audited.
- **Event day (CPT-4b):** check-in records that a team arrived (here, late or absent) and when; inspection records which safety items a robot passed and, for a robot that must be fixed or fails, the judge's reason (about the robot, never the child). A team card's QR holds only a random team id. The phone's camera reads the card and keeps nothing; no photos or video are taken. Walk-in teams are a name only, with no learner records. The big screen shows team names and nicknames as the leaderboard does, to the same people.
- **Match play (CPT-4c):** sumo and soccer matches between two robots. A match result holds the two teams, the score, penalties, the winner, which referee entered it and, for a disqualification, the referee's reason (about the robot or play, never the child), kept with the match for an appeal; the bracket shows only that a team was disqualified. Brackets and group tables show team names only, to the people who may see the leaderboard, and print on paper. The rules pack allows pushing robots only (no hitting, cutting, spikes, springs or spills), robots small enough to fit a 15 cm square, and no hands in the ring while a robot runs. Question: do contact games like robot sumo need anything more in the competition rules or entry terms (for example, damage to a robot is the team's own risk)?
- **Judging and awards (CPT-4d):** judges' interview scores hold the team, the judge and the rubric; a judge may write **private notes** (up to 1,000 characters), seen only by the head judges, and **feedback** for the team (what it did well, one next step) that the team's teachers see after the results, without the judges' names; feedback with a blocked word is refused. Notes are about the robot and the team's work, and the help text says so, but a judge could still write something about a child. Award certificates work like place certificates (consents, no name stored in the PDF service). Questions: how long should private notes be kept after results (we suggest deleting them with the competition, or after a year)? Should a learner (not only their teacher) see the feedback, and should parents? May the private notes be disclosed under a data subject access request by a parent (PAIA/POPIA section 23), and should judges be told that?
- **Volunteer roles and training (CPT-4d part 2):** organisers give each volunteer roles (judge, referee, inspector, scorekeeper); a role's screens open only after a short training on the phone, which includes child-safety rules: never alone with a learner out of sight of others, no photos or video of children, nicknames only and nothing personal in notes. We keep a record that a volunteer passed a role's training (the adult's account, the role, the training version and when), valid for two years; not their answers. Volunteers are adults with accounts; organisers are not asked to train. Questions: is a short training plus these rules enough for volunteers who work with children at an event, or should volunteers also be checked against the National Child Protection Register and the National Register for Sex Offenders before judging in person? Who is responsible for that check: the school or club running the event (operator agreement) or Robots For All for official events? How long should training records be kept?
- **Sponsors and prizes (CPT-7, behind switches, off):** a sponsor of an official competition shows its name, logo, one line and a link on the competition and results pages only (never in lessons or the editor); sponsors get no personal data, only (later) a report of counts with groups of at least 10. Sponsors are checked against a rule list (no alcohol, gambling, tobacco or vaping, weapons, political parties, or products that collect or sell children's data). Prizes are listed with a value band and who provides them, and go to winners **through their school or club**, never to a home address; a teacher confirms the hand-over, and we record who confirmed and when. Entry is always free. Questions: are sponsored competitions with prizes **promotional competitions** under the Consumer Protection Act (section 36 and regulation 11: rules available, no charge to enter, winners' details, records kept for three years), even though entry is free and the platform is non-profit? Does the sponsor link need wording (e.g. "Sponsor") under the advertising code for children? May a sponsor's line appear on a page children see, and is our rule list enough? Should prize hand-over records be kept for three years?
- Questions: how long should entered programs and appeals be kept after a competition closes (a program can hold words a child typed; an appeal, words a teacher wrote)? May a school or club's name and province be shown with a public competition once its lead teacher has chosen public (or should the operator agreement say so)? Do competition rules or entry terms need their own wording (prizes come later, CPT-7, behind a switch)? Should hiding a nickname be the default on public boards (opt in to show) rather than a parent's choice to hide? Is a school's name next to a nickname, on a public board, acceptable for a child (§3 of the competitions spec says yes)?

### 2.12 Parent messages: the in-app inbox and the choice of channel (PE-b)
Parents only (never children). Every parent account gets **Messages**: one short question a week about the child's class, with three buttons, *We did it*, *Not yet* and *Help* (nothing typed is kept). *Help* opens a guide and offers to tell the child's teacher with one tap. A parent may also choose **WhatsApp, SMS or email**, in order of preference, a day, and whether the child's nickname may appear. Each channel chosen or dropped is kept as a record (channel, agreed or stopped, time, notice version). The phone number is kept only while WhatsApp or SMS is chosen, readable only by the parent and the sending service.
- **The choice of channel is behind the switch `parent_channels`, off on the live site** until you sign off (the inbox works without it). Nothing is sent by WhatsApp, SMS or email yet; that comes with the notify service (PE-c) and its providers (ADR-0021).
- **Opt-in wording** (`parent_notice`): "By ticking a way, you agree that we send you one message a week there about your child's learning. Untick it here, or reply STOP, at any time. We keep a record of when you agreed."
- **Number wording** (`parent_phone_hint`): "Your own number, for this weekly question only. Only the company that delivers the message sees it, and you can remove it at any time."
- **Privacy page** gains *Weekly question for parents* (`privacy_parents_body`).
- **Teachers see** (PE-d): counts of the answers for their class only once three or more parents have had the question, and, when a parent taps *Help* and then *Tell the teacher*, the child's nickname and the lesson (for four weeks). Nothing a parent types is ever kept.
- Questions: is consent the right basis for these messages (or legitimate interest, since the parent enrolled the child)? Does the opt-in wording satisfy POPIA §69 on direct marketing, given the messages are about the child's learning rather than marketing? Is the record (time and notice version) enough proof of consent? How long should the consent history be kept after a parent stops?
- **Parent badges** (PE-f, owner 2026-12-05): badges are for showing. They appear on the parent's account, on the child's page as "Your grown-up earned …" (no name), and on a public page only when the parent shares it, with the name the parent types (or none) and never the child's nickname, school or class; stop sharing removes it at once. Question: is the parent's own choice to share enough, or should the share step carry a short notice?

### 2.13 Sending parent messages by WhatsApp (PE-c)
Built but **off** (no channel switched on, and the choice of channel stays behind `parent_channels`). Once on, the sending service (`apps/notify`) sends the weekly question to the parent's chosen channel through **Meta's WhatsApp Cloud API** (official channels only). Meta receives the parent's number, the question and a link to the lesson's family page; never the child's name, surname, results or photos, and the nickname is not sent. Delivery records keep only the channel, status and Meta's message id. Replying **STOP** (or *yima*, *misa*) stops WhatsApp at once and is recorded; other words typed are read only to spot STOP and never stored. Before the entity is registered, testing uses Meta's test number with at most five people who agreed to it. SMS and email providers are not chosen yet (ADR-0021).
- **Notices to parents** (PE-e part 2): Robots For All may send a short notice (for example a competition result day) to all parents, the parents in a province, or one school's parents once the school's admin agrees. Two people from Robots For All approve each one; it goes to the inbox and to the channels the parent chose, within the weekly limit. Question: does a notice about events (not the child's learning) count as direct marketing under POPIA §69, and does the parent's opt-in wording (§2.12) cover it?
- Questions: does sending through Meta (outside South Africa) need more than the privacy page's notice under POPIA s72, given the operator agreement is Meta's standard WhatsApp Business terms? Do the pilot testers on the test number need anything signed? Is the record of a STOP enough, and how long should it be kept?

## 3. Missing documents and planned features that need the lawyer first

### 3.1 Missing documents (owner, with the lawyer)
- **Terms of use**, including the **operator agreement** schools and clubs accept (§2.7), and the adult's acceptance (M5 §7.1 "terms of use").
- **Information Officer** named and registered with the Information Regulator before accounts open (M5 spec, owner action 4).
- **PAIA manual**, if the lawyer says one is needed.

### 3.2 Planned features with a switch that stays off until the lawyer signs off
| Feature | What to check | Spec |
|---|---|---|
| Community project library: children's projects published automatically by the AI judge | Whether automated publishing (strict rules, calibration gate, kill switch) is acceptable for under-18s, and the parent approval wording | `docs/specs/project-library.md` §4b |
| Parent messages by WhatsApp, SMS and email | The opt-in wording, and the providers (cross-border) | `docs/specs/parent-engagement.md` |
| Submission photos | The photo wording (EXIF removed, faces blurred on the phone, uniforms and school badges allowed) and public sharing by under-18s with a parent's approval. Also: may an admin switch the face blur off (with a recorded justification), so children's faces are kept in class photos, and on what legal basis? Built (SUB-1c1): the check runs on the phone and nothing leaves it unchecked, but **very small faces far in the background can be missed** (the detector finds faces down to about 1/30 of the photo's width). Is a reminder plus an automatic check enough, or must a person look at photos before anyone outside the class sees them? | `docs/specs/submissions.md` §3.2 |
| Formal assessment for schools | The school compliance statement the principal accepts. Built (ASM-3a; the district's agreement ASM-3b) behind the `formal_assessment` switch, off until signed off; requirements from the planning chat (`docs/next.md`, *Legal questions for the planning chat*) | `docs/school-compliance-statement.md`, `docs/specs/assessment.md` §5.11, `/school-statement/` |
| Children's live voice in Build together | Live voice through a relay (not recorded) and the parent consent; the switch needs the lawyer's name and firm recorded to turn on | `docs/specs/build-together.md` §6, BT-18 |
| Kit store checkout | Consumer Protection Act and ECTA wording (cooling-off, returns, refunds) on the checkout page | `docs/specs/kit-store.md` KS-7 |
| Live help sessions with volunteer coaches | Which checks apply to volunteers working with children (Children's Act, National Register for Sex Offenders, police clearance) | `docs/specs/live-sessions.md` §10 |
| Formal assessment: enrolment documents (ASM-3) | The school compliance statement the principal accepts; the **data-processing agreement** (school as responsible party, Robots For All as operator; not written yet); the **district agreement** by signed email link (who at a district may agree, how long the record is kept); **admission numbers** (lawful basis, encrypted like names, only on the SA-SAMS capture sheet); the opt-in record and withdrawal; the **parent notice** in the school assessment plan; the email provider's data-processing terms (ADR-0021) and keeping the district official's work email while the link is in use and with the agreement. Built (ASM-3a, ASM-3b) behind `formal_assessment` | `docs/specs/assessment.md` §5.11, `docs/school-compliance-statement.md` |
| Full names and admission numbers on formal records (ASM-6b) | Printing learners' full names on the record sheet and the SA-SAMS capture sheet, and keeping admission numbers encrypted like names. Built behind the **`named_records`** switch | `docs/specs/assessment.md` §4.6, FR-F1, FR-R3 |
| Event builder: guest teams and external organisers | Guest teams register children without accounts (full names and birth years, school, province, coach name and email) for an outside competition; the **external organiser as responsible party** and Robots For All as operator (an operator agreement); **media consent** per participant for an outside body (for example ITU) to publish images, with a parent's consent; keeping names 12 months after the event, then deleting; exports of names to the organiser. Behind the **`guest_teams`** switch | `docs/specs/event-builder.md` §7 |

## 4. Outcomes (filled in after the review)

| Item | Lawyer's advice | Change we made (PR) | Signed off |
|---|---|---|---|
| 2.1 Privacy page | | | |
| 2.2 Enrolment notice | | | |
| 2.3 Gender question | | | |
| 2.4 Voices | | | |
| 2.5 AI helper | | | |
| 2.6 Names | | | |
| 2.7 Operator role | | | |
| 2.8 Counting | | | |
| 2.9 Keeping and deleting | | | |
| 2.10 Teacher courses | | | |
| 2.12 Parent messages | | | |
| 2.13 Parent messages by WhatsApp | | | |
| 3.1 Terms, Information Officer, PAIA | | | |
| 3.2 Each planned feature | | | |

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-03 | First pack: built wording (privacy page, enrolment, gender, voices, AI helper, names, operator role, counting, retention), missing documents and planned features; outcomes table |
| 0.2 | 2026-12-03 | §2.8: the public impact page and teacher confidence answers |
| 0.3 | 2026-12-03 | §2.1: teacher course progress in `privacy_accounts_adults` (TPD-1) |
| 0.4 | 2026-12-03 | §2.10: SACE number, practice reflections and course certificates (TPD-2); §2.1 wording updated |
| 0.5 | 2026-12-03 | §2.10: who reads flagged reflections and feedback comments (TPD-5a) |
| 0.6 | 2026-12-03 | §2.10: the SACE export and the SACE reviewer account (TPD-5b) |
| 0.7 | 2026-12-03 | §2.11: competitions set-up (CPT-1) |
| 0.8 | 2026-12-03 | §2.11: simulator entries keep the program entered (CPT-2) |
| 0.9 | 2026-12-04 | §2.11: leaderboards, parents hiding a nickname, team names (CPT-3) |
| 0.12 | 2026-12-04 | §2.11: event day (CPT-4b): check-in, inspection, team cards, big screen |
| 0.13 | 2026-12-04 | §2.11: match play (CPT-4c): results, disqualification reasons, sumo rules question |
| 0.16 | 2026-12-04 | §2.11: sponsors and prizes (CPT-7): Consumer Protection Act promotional competitions question |
| 0.15 | 2026-12-04 | §2.11: volunteer roles and training (CPT-4d part 2): training records; volunteer screening question |
| 0.14 | 2026-12-04 | §2.11: judging and awards (CPT-4d): private notes, feedback, award certificates; retention and access questions |
| 0.11 | 2026-12-04 | §2.11: results, certificates and appeals (CPT-5); the questions now also ask how long appeals are kept |
| 0.10 | 2026-12-04 | §2.11: real-robot events, judges and the safety rules (CPT-4) |
| 0.17 | 2026-12-04 | §2.12: parent messages, the in-app inbox and the choice of channel (PE-b), behind the switch `parent_channels` |
| 0.18 | 2026-12-04 | §2.13: sending parent messages by WhatsApp (PE-c): Meta as operator, cross-border, STOP records, pilot testers |
| 0.19 | 2026-12-04 | §2.12: what teachers see of parents' answers (PE-d) |
| 0.20 | 2026-12-04 | §2.13: notices to parents (PE-e part 2): direct marketing question |
| 0.21 | 2026-12-05 | §3.2 submission photos: uniforms allowed, the face blur switch (off only with a justification); §2.12 parent badges shown and shared (owner decisions) |
| 0.22 | 2026-12-05 | §2.8 Try at home pages opened and competition page views are anonymous counts too |
| 0.23 | 2026-12-05 | §2.6 Learner IDs and Staff IDs (ASM-1) |
| 0.24 | 2026-12-05 | §3.2 submission photos: the face check as built and its limit (very small faces can be missed) |
| 0.25 | 2026-12-05 | Owner: this pack holds every legal requirement, written by the planning chat; new questions wait in `docs/next.md` |
| 0.26 | 2026-12-05 | §3.2 Formal assessment: built behind its switch (ASM-3a) |
| 0.27 | 2026-12-05 | §3.2 Formal assessment: the district's agreement built behind the same switch (ASM-3b) |
| 0.28 | 2026-12-06 | §3.2: formal assessment enrolment documents (ASM-3) and full names on formal records (ASM-6b), moved from `docs/next.md`; event builder guest teams and external organisers (`guest_teams`) |
