# Spec: Outbox (platform-drafted emails, sent only by a person)

> **Version:** 0.3 · **Date:** 2026-12-26 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-12-25, planning chat)
> **Class:** private (back office only).
> Depends on: the messaging service `apps/notify` (ADR-0021), the audit log, open designs (`open-designs.md` OD-19), growth engine (`growth-engine.md` GE-4, GE-6, GE-8), CLAUDE.md §7 and §8.

## 1. Why

The platform drafts emails to adults: notes to designers whose work we adapted, proposals to funders, thank-yous after events. One place to review them keeps a person in charge of every email that leaves Robots For All.

## 2. Owner decisions (2026-12-25)

1. The platform drafts automatically; **only a person sends**.
2. **One Outbox** in the back office for every platform-drafted email; designer notes are the first use.
3. Emails are sent **from the platform**.

## 3. Requirements

| ID | Requirement |
|---|---|
| OB-1 | **Outbox** in the back office: every draft with its kind (designer note, permission request, proposal, event follow-up, and kinds added later), recipient, subject, body, what it is about (a register entry, a funding call, an event), who or what drafted it ("AI draft" where AI wrote it), and its status: draft, sent, discarded. Filters by kind and status; the oldest drafts first. |
| OB-2 | **A person decides:** review, edit, send or discard. **Nothing is ever sent automatically**, and no rule, schedule or switch can send for them (test). Sending asks once to confirm. |
| OB-3 | **Sent from the platform** through `apps/notify`, from the address the owner chooses per kind (for example designs@robotsforall.org.za); the sender's name and the time are in the audit log. Plain text or simple HTML, **no tracking pixels or tracked links**. |
| OB-4 | **Adults only:** recipients are adults' business or public contact addresses; never a learner or a child's parent for these kinds. Addresses are kept only with the item they belong to and deleted with it. |
| OB-5 | **Replies:** the reply-to address files replies against the same item (the register entry, call or event), shown in the Outbox thread. |
| OB-5a | **Reply alerts:** each reply adds a line to the staff inbox (inventory IN-4a), such as "Reply from [organisation] about [item]", linking to its Outbox thread, for those with the send role for that kind. |
| OB-5b | **Unmatched mail:** an email to a sending address that answers no Outbox email is filed as *Unmatched*, with an alert in the staff inbox; a person attaches it to an item or archives it. Archived unmatched mail is deleted after 90 days. |
| OB-6 | **Claims check** (growth engine GE-5) on every AI-drafted email before it can be sent; open designs are never mentioned in proposals or marketing emails. |
| OB-7 | **Roles:** who may send each kind is set in the back office (owners by default). |

## 4. Threat notes

Mis-sent or harmful email: a person sends each one, with a confirmation; the audit log names them. Spam and reputation: sending limits per day, the domain's sender checks (SPF, DKIM, DMARC) set up by the owner before sending is switched on. Personal data: adults' business contacts only, deleted with their item.

## 5. Acceptance criteria

1. A draft is never sent without a person pressing Send and confirming (test).
2. Every send is in the audit log with the sender (test).
3. No sent email contains a tracking pixel or a redirecting link (test).
4. A reply is filed against its item and alerts the staff inbox (test).
5. An email that answers nothing is filed as Unmatched and alerts the staff inbox (test).

## 6. Built

**OB-a1 (2026-12-26; migration 0482, private):** back office *Outbox* (`/outbox/`): every email with its kind, recipient, subject, what it is about, who drafted it ("AI draft" where AI wrote it) and its status (draft, sent and waiting to go, sent, discarded), filtered by kind and status, the oldest first. One email's page edits the draft (the checks run again), sends it after one confirmation, takes a queued one back, or discards it (the address is deleted). `ob_send` is the only way an email leaves: a signed-in person with the kind's send role and `p_confirmed`; the service role and signed-out callers can't call it, and platform drafts (`ob_platform_draft`, internal, for designer notes from OD-19) always land as drafts. The notify service sends only queued emails (`ob_mail_due`), from the kind's address on our own domain (any other domain falls back to the login's address), plain text as written, with Reply-To the same address. Sending is off (`ob_settings.sending_on`) until the owner turns it on once the domain's SPF, DKIM and DMARC are set up; a daily limit (20 by default). `ob_tracking` refuses HTML images and links, links with tracking parameters and redirecting or shortened links, and the notify service checks again. Recipients that are a learner's guardian's account are refused (OB-4); deleting the register entry, call or event deletes its emails. AI drafts pass the claims check (GE-5) at save and send; proposals and event follow-ups that mention open designs are flagged (OB-6). *Outbox settings* (owner): sending on or off, the daily limit, and per kind the sending address, the sender's name and the roles that send it (owners by default, OB-7). Approved proposals, letters and event follow-ups go into the Outbox from their draft (`ob_from_draft`).

**Still to build (OB-a2):** replies filed against their item (OB-5), reply alerts in the staff inbox (OB-5a) and unmatched mail (OB-5b), acceptance 4 and 5.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.3 | 2026-12-26 | §6 Built: OB-a1 (migration 0482) |
| 0.2 | 2026-12-25 | Reply alerts in the staff inbox; unmatched mail filed for a person (owner) |
| 0.1 | 2026-12-25 | First draft from the planning chat (owner, 2026-12-25) |
