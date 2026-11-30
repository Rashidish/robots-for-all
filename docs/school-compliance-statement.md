# How Robots For All supports DBE assessment requirements

### Information for principals and School Management Teams, shown at enrolment for formal assessment

> **Version:** 0.3 (draft; becomes v1.0 after the pilot district has reviewed it, step P1) · **Date:** 2026-11-30 · Shown in the formal enrolment flow (`docs/specs/assessment.md` §5.11). Plain language, about 2 minutes to read. Translated into the school's Language of Learning and Teaching (LoLT) when available. Lawyer review: `docs/test-plan.md`.

---

**Robots For All is a free platform that helps your Coding and Robotics teachers plan, mark, record and moderate assessment.** It is not a DBE system and is not endorsed by the DBE. Your school's official records stay in **SA-SAMS**. We produce the Coding and Robotics marks and records that your teachers capture there.

#### 1. What the platform follows
- The **National Protocol for Assessment Grades R–12** (2011, amended 2012).
- The **CAPS for Coding and Robotics** (Foundation, Intermediate and Senior Phases).
- **DBE circulars**, such as Circular S33 of 2022 on SBA and exam weightings.

These rules are stored as a versioned **policy pack**. Each rule shows where it comes from. Where official sources differ, the rule is shown as *pending confirmation*. **Currently pending:** the SBA and exam weighting (Grades 4–6: CAPS 60:40 or Circular S33 80:20; Grades 7–9: the Senior Phase CAPS or Circular S33).

#### 2. What the platform helps your teachers do
- Submit the **annual programme of assessment** to the SMT before the year starts. Publish the **school assessment plan** to learners and parents in the first week of Term 1.
- Give learners the **assessment criteria before** each task and **feedback after** it.
- Accept work **on paper or on a phone**: written tests and scripts, or a learner's program and photos of their build. A teacher with one phone can collect a whole class's work.
- Mark, **authenticate** learners' evidence, and keep a **record sheet** and a complete **teacher file**, which can be printed at any time.
- Apply the Protocol's rules for **missed tasks and valid reasons**, and flag exam eligibility for the SMT.
- Report using **national codes, descriptions and percentages**, in your LoLT.
- Use **alternate assessments** for learners who experience barriers to learning.

#### 3. What stays with your school
- Report cards, schedules (including RP/NRP), and learner profiles.
- Learners' dates of birth, ID and LURITS numbers, medical information and support records. **We do not store these.**

#### 4. Moderation: who decides
- **Teachers mark. People moderate. People sign off.** Your Departmental Head is the final moderator at school level. District and provincial moderators remain the final moderators at their levels.
- **Optional, with your district's agreement:** AI acts as the **first moderator**. It checks tasks and memos before your DH sees them, checks every learner's marking for errors and inconsistencies, and suggests which scripts your DH should look at.
  - **AI never gives, changes or approves a formal mark.** Only a person can change a mark, and must record a reason.
  - Your DH sees the AI's findings and the original work, and records whether they agree with each finding.
  - If you don't opt in, or the AI is unavailable, everything still works with people only.
- **Optional:** your teachers can **scan paper scripts** so the AI can also check handwritten work.

#### 5. Learners' identity and privacy (POPIA)
- Your school is the responsible party for formal assessment. Robots For All processes data on your behalf under a **data-processing agreement**.
- **Each learner has a Learner ID** (for example `RFA-7K3M-9Q2X-H`). It is random and reveals nothing about the child. It is printed on answer sheets, scripts and moderation packs. It never signs anyone in: learners sign in with their class code, nickname and picture PIN.
- **Staff have Staff IDs.** Every mark and sign-off is recorded against one.
- **Learners' names** are entered or confirmed by their parents and are **encrypted**. Only one locked service can read them, with a key that nobody can read back, kept in two sealed offline copies and changed every year. Names appear only on certificates, on the teacher's class list as first name and surname initial, and **on the record sheet and SA-SAMS capture sheet, which are printed for your class's teachers, DH and principal only**. They are never sent to district or provincial moderators, who see Learner IDs.
- **Admission numbers**, if you choose to store them, are protected the same way and appear only on the SA-SAMS capture sheet.
- **AI never receives learners' names, Learner IDs or other identifiers.** Work is anonymised and photos are checked for faces before any AI check. The AI provider does not keep the data or train on it.
- Every mark, change, sign-off, AI check and print of a named sheet is recorded in an **audit trail**.

#### 6. Informal activities (clubs, challenges, badges)
- These **never count towards formal marks**.
- AI checks them, and learners or parents can appeal to a person.
- In competitions, a person confirms the **top 3 places in each category** and any result close to a prize cut-off **before results are published**, normally within 3 working days.

#### 7. Your choices at enrolment
| Option | Default | Needs |
|---|---|---|
| Use the platform for formal assessment | Off until you accept | Principal |
| AI first moderation for formal assessment | **Off** | Principal **and** district agreement (the district has 30 days to respond to our email) |
| Scanned paper scripts for AI checks | **Off** | Principal (only with AI first moderation) |
| Store admission numbers for the SA-SAMS sheet | **Off** | Principal |

You can change these choices at any time. Changes apply from the next task, never to marks already signed off.

*Questions: [contact address]. Policy pack version and sources: Settings → Assessment → Policy pack.*

---

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-23 | First draft |
| 0.2 | 2026-11-23 | Learner IDs, Staff IDs, school key, competition confirmation |
| 0.3 | 2026-11-30 | Brought into the repo. Names: one locked service and vaulted key instead of a school key; full names only on the printed record sheet and SA-SAMS sheet; Learner ID never signs in; paper or phone; all three phases; admission-number choice in the table |
