# Spec: Outbox (platform-drafted emails, sent only by a person)

> **Version:** 0.4 · **Date:** 2026-12-27 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-12-25, planning chat)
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

**OB-a1 (2026-12-26, migration 0490, private):** the Outbox in the back office (*Outbox*, `/outbox/`), with the kinds designer note, permission request, proposal and event follow-up; filters by kind and status, drafts first and oldest first. A person edits, discards or sends; Send asks for the recipient's address to be typed back, and `ob_send` is the only way an email is queued (no rule, schedule or switch queues one). The notify Worker sends only queued emails (`sendOutboxMail`), from the address the owner set for the kind (on robotsforall.org.za; the envelope sender stays the mailbox login), plain text, with its own `Reply-To` once the owner sets the reply domain. Tracking (HTML, images, tracking parameters, redirecting links, link shorteners) is refused in the database before Send and again in the Worker. Never to a parent's or guardian's address on the platform; a discarded email is deleted after 30 days. AI drafts pass the growth engine's claims check before Send; proposals and follow-ups are flagged if they mention open designs. The owner sets, per kind, the sending address, the sender's name, the daily limit and the send roles (owners always; fundraising or communications by choice), and switches sending on once SPF, DKIM and DMARC are set up (*Outbox → Sending addresses and roles*). An approved proposal, letter or event follow-up in *Drafts* goes to the Outbox with *Put in the Outbox*. Designer notes and permission requests come with the open designs finder (OD-b), through `ob_item_add`. **FR-31a (2026-12-26, migration 0502):** the kind *STEM Brief invitation* (marketing), drafted by the funders register once per kept card (funders register FR-31a); a "no thanks" reply filed against one sets the organisation do not contact.

**OB-a2a (2026-12-26, same migration):** replies (OB-5) and unmatched mail (OB-5b). A sent email's `Reply-To` is `outbox+<its token>@<reply domain>`; Email Routing hands it to the notify Worker's email handler, which refuses it unread when it is over 1 MB or DKIM and SPF didn't pass for its sender, and files its plain text (HTML made plain; attachments never read) against the email, shown as the email's thread with a reply count in the list. Mail to the outbox address that answers no sent email is *Unmatched* (*Outbox → Unmatched mail*): a person with a send role attaches it to a sent email or archives it; archived unmatched mail is deleted after 90 days, and at most 100 unmatched mails are kept a day.

**The reply domain (EMAIL-ROUTE, 2026-12-27, migration 0534, private):** replies come in on **`robotsforall.co.za`**, a redirect-only domain with no mailboxes on Cloudflare Email Routing (owner, 2026-12-27), so the reply domain is `robotsforall.co.za` and each Reply-To is `outbox+<token>@robotsforall.co.za`. The routing rule `outbox@robotsforall.co.za` → the notify Worker needs subaddressing on, and the catch-all drops everything else (`docs/deploy.md` §11 steps 6 and 13). The setting takes `robotsforall.co.za` or a subdomain of it, or a subdomain of `robotsforall.org.za`, never the main domain itself, whose mail stays with the mailbox host.

**Still to come (OB-a2b):** the reply and unmatched alerts in the staff inbox (OB-5a, OB-5b), waiting for the planning chat: the staff inbox (inventory IN-4a) is for organisation staff on the site, while the send roles are back-office admins.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.4 | 2026-12-27 | §6: the reply domain is `robotsforall.co.za` (EMAIL-ROUTE, Claude Code) |
| 0.3 | 2026-12-26 | §6 Built: OB-a1 and OB-a2a (Claude Code) |
| 0.2 | 2026-12-25 | Reply alerts in the staff inbox; unmatched mail filed for a person (owner) |
| 0.1 | 2026-12-25 | First draft from the planning chat (owner, 2026-12-25) |
