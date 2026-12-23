# Spec: Inventory (boards, kits, parts, consumables and tools)

> **Version:** 0.17 · **Date:** 2026-12-23 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-15, planning chat)
> Depends on: the electronics lab board IDs and lost boards (`docs/specs/electronics-lab.md` EL-37 to EL-47), the parts catalogue (`docs/specs/robot-parts-next.md`), the kit store (`docs/specs/kit-store.md`), modules (`docs/specs/modules.md`), impact reporting.

## 1. Purpose

Everyone except children gets an inventory page, so schools, clubs, foundations, families and adult makers always know what they have, what is running low and what is out on loan, and can reorder in one tap.

## 2. Owner decisions (2026-12-15)

- **Every adult, never children:** teachers, coaches, organisation admins, foundation staff, event organisers, parents and individual adults (18+). Learners never see inventory.
- **Tracks:** boards (controllers), kits and parts, consumables, and tools.
- **Boards stay unlinked from people (EL-38):** organisations and family groups keep their inventory on our servers. An **individual adult chooses** where their own inventory lives: on their phone only, or stored by us on their account (owner, 2026-12-15).
- **On/off in the back office:** the whole function, and each part of it, can be switched off from the back office (owner, 2026-12-15).

## 3. Requirements

| ID | Requirement |
|---|---|
| IN-1 | **Who sees what:** an organisation's inventory belongs to the organisation. Its admin manages it; teachers and coaches see and update the items for their own classes or groups; a foundation's admins see each centre's inventory and totals; a family group's parents manage the family's. No learner or child account can open an inventory page, and the server checks it, not only the page. |
| IN-2 | **Boards:** each board by its code (EL-41), model, first and last seen, class or group last used in (never a learner), and status (in use, spare, broken, lost or stolen). Boards appear when they first connect inside the organisation; *Mark lost or stolen* follows EL-43 to EL-47. |
| IN-3 | **Kits and parts:** Sakha kits, class kits and loose parts named by parts catalogue id (so prices and pictures come from the catalogue), with quantity, where kept (a short label such as *Lab cupboard*), condition, and source (bought, sponsored, donated, made). A kit is a list of parts: marking a kit incomplete shows which parts are missing. |
| IN-4 | **Consumables:** batteries, cardboard, straws, skewers, glue sticks and similar, with quantity and a **reorder level**; a running-low alert goes to the admin's **staff inbox** (IN-4a) and, if they opt in, by email. A lesson can *use up* what its parts list says when a teacher marks it taught (optional, off by default). |
| IN-4a | **Staff inbox (planning chat, 2026-12-22):** one in-app inbox for adults who aren't acting as parents (teachers, coaches, organisation and centre admins, foundation staff, event organisers), separate from the parents' inbox and its consents. It carries running-low alerts first, then event notices to coaches and teachers (event builder EV-82) and back-office alerts (RS-g3). Email through `apps/notify` only for adults who opt in per kind of notice; capped like other messages; no WhatsApp or SMS until the priced channels exist. Inventory items get an optional **centre** so a foundation sees each centre's stock and totals, and alerts go to that centre's admin. |
| IN-5 | **Tools:** craft knives, glue guns, screwdrivers, cutting mats and similar, each flagged **adult-only** where the lesson safety notes say so. *Sign out* and *sign back in* record the **adult** who took it (staff name or "class Grade 5B"), never a learner; overdue tools appear on the page. |
| IN-6 | **Reorder:** a *Reorder* button builds a kit store basket from low items (behind the kit store switch); a *Shopping list* prints or shares the same list with catalogue rand ranges when the store is off. |
| IN-7 | **Sponsored kits arrive loaded:** a kit store order or sponsor-a-kit delivery adds its kits and board codes to the receiving organisation's inventory when the delivery is confirmed. |
| IN-8 | **Individual adults choose:** *My inventory* asks once where to keep it. **On this phone** (the default): kept in IndexedDB, with export and import as a file so it survives a new phone; nothing is sent to our servers. **Stored by Robots For All**: kept on their account, synced across devices, opt-in with a plain explanation, changeable at any time (moving it either way copies the list and deletes it from the old place), and deleted with the account. Either way, boards are listed by the code the person types in, and a stored list is **never joined to the board register, the lost-board flow or any report**: the register still holds no link to a person (EL-38). |
| IN-9 | **Lesson readiness:** on a lesson page, a teacher or parent sees *You have enough for N learners* or what is short, worked out from the lesson's parts list and their inventory. |
| IN-10 | **Count and check:** a *Stock take* mode walks through every item; tapping through a cupboard on a phone takes minutes. Each stock take is dated. |
| IN-11 | **Offline first:** the page works offline and syncs when a connection returns (organisations and family groups); conflicts keep the lower quantity and flag it. |
| IN-12 | **Reports, counts only:** kits sponsored against kits in use and boards in use come from here and the board register (EL-40); impact and foundation reports see counts only, groups under 10 hidden. No inventory item is ever linked to a learner. |
| IN-13 | **On/off switches in the back office:** Inventory is a module (modules spec) with a platform switch that turns the whole function off for everyone (pages hidden, the server refuses its calls, stored data kept untouched until switched back on), plus per-organisation switches. Sub-switches: tools sign-out, consumable alerts, lesson use-up, reorder, and **individual adults' stored inventory** (when off, individual adults can only keep it on the phone; lists already stored stay readable for export and deletion). Every switch change is in the back-office audit log. |
| IN-14 | **Audit:** changes to boards, tools and sponsored kits are in the organisation's audit log (who, when, what). |

## 4. Threat notes

A lost report used to find a person (EL-43 misuse check); a learner's name in a tool sign-out (adults only, IN-5); an individual's boards linked to them (phone only, IN-8); a sponsor seeing a school's cupboard (counts only, IN-12); stolen tools (sign-out record, adult-only flag).

## 5. Acceptance criteria

1. A learner account gets "not found" for every inventory page and API.
2. A school admin receives 20 sponsored Sakha kits; they appear with their board codes when the delivery is confirmed.
3. Glue sticks fall below the reorder level; the admin is alerted once and *Reorder* fills a basket.
4. A teacher signs out a craft knife to "Grade 5B, Ms N."; it shows as overdue the next day.
5. An individual adult who keeps it on the phone: it survives export and import, and our servers receive nothing. One who chooses *Stored by Robots For All*: it syncs to a second device, and moving it back to the phone deletes the stored copy.
6. A lesson page tells a teacher they have enough for 24 learners, or lists what is short.
7. Switching Inventory off in the back office hides every inventory page and the server refuses its calls; switching it on again shows the same data.

## 6. Work plan (queued in `docs/next.md`)

- IN-a (IN-a1 database, IN-a2 page, IN-a3 alerts to the admin, split into IN-a3a the staff inbox with running-low alerts *(built)*, IN-a3b email by opt-in per kind of notice *(built)*, IN-a3c centres: IN-a3c1 centres on items and the foundation's view *(built)*, IN-a3c2 alerts to a centre's own admin, waiting for the planning chat because there is no centre admin role yet): the page, who sees what, kits and parts, consumables with reorder levels, offline sync, module switch (IN-1, IN-3, IN-4, IN-10, IN-11, IN-13, IN-14).
- IN-b: boards (with EL-k and EL-l), tools sign-out, sponsored kits loaded on delivery, reorder (IN-2, IN-5, IN-6, IN-7).
- IN-c: individual adults' choice (phone or stored), lesson readiness, reports (IN-8, IN-9, IN-12).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.10 | 2026-12-20 | IN-b1 (migration 0339): boards on the inventory page by code, model, class last used in, last seen and status (in use, spare, lost, stolen, broken); the admin marks spare or in use, logged; reports stay on Your account → Boards |
| 0.11 | 2026-12-20 | IN-b2 (migration 0340): tools as a kind of item with an adult-only flag; signed out to a staff member or a class picked from a list (no free text, so never a learner), due date, overdue list, signed back in, logged; sub-switch `inventory.tools` (on) |
| 0.12 | 2026-12-20 | IN-b3 (migration 0341): shopping list with catalogue rand ranges (fill back up to twice the reorder level), print or share; *Reorder from the kit store* puts the cheapest refill kit with each low part in the basket on the phone; sub-switch `inventory.reorder` (on) |
| 0.13 | 2026-12-20 | IN-b4 (migration 0342): a confirmed sponsored delivery adds a shared kit item (source sponsored, the kit's parts list) once per request, logged, while the school's inventory is on; board codes come when boards first connect; adult store orders are added by hand (no organisation or delivery confirmation) |
| 0.9 | 2026-12-18 | Board care BC-7 (migration 0273): kits and boards carry a care check (anti-static bag, case, battery holder: there and fine, missing, damaged or not part of the kit) and a broken item says why (short, power, static, dropped, water, cable, unknown); the stock take asks both on each step when online (`inventory_care`, logged with the stock take). Why boards break is counted monthly as `care_broken` |
| 0.8 | 2026-12-16 | IN-c2 built (migration 0245): My inventory asks once where to keep it when storing is open; stored lists live on the account behind the `inventory.individual_stored` sub-switch (site switch `inventory_stored`), which starts off. Moving either way copies first, then deletes from the old place. While off, a stored list stays readable for export, moving to the phone and deletion. Deleted with the account; never counted or joined to the board register. Lesson readiness (IN-c3) still reads only what is on the phone |
| 0.7 | 2026-12-16 | IN-c4 built (migration 0244): `inventory_kits` (kits held that aren't broken, by source: bought, sponsored, donated, made) and `inventory_organisations` counted once a month into impact reports, kits held into foundation reports; the minimum group size of 10 applies. My inventory (on the phone or, later, stored) is never counted. Boards in use already come from the board register (EL-40) |
| 0.6 | 2026-12-16 | IN-c3 built: lesson readiness on lesson pages, worked out on the phone from My inventory or an organisation's inventory as last seen there (no request). A kit counts its parts times the number of kits, less the missing ones; broken things don't count; a line with a stand-in never limits the number of learners but is listed as short with its stand-in |
| 0.5 | 2026-12-16 | IN-c split into c1 (My inventory on the phone, built), c2 (stored by us), c3 (lesson readiness) and c4 (reports) |
| 0.4 | 2026-12-16 | IN-a2 built: the `/inventory/` page (offline list, offline counts, stock take) |
| 0.3 | 2026-12-16 | IN-a split into IN-a1 (database), IN-a2 (page) and IN-a3 (alerts to the admin's inbox, foundation view); IN-a1 built (migration 0243). Lesson use-up (IN-4) gets its sub-switch when it is built |
| 0.2 | 2026-12-15 | Owner: individual adults choose phone only or stored by us (IN-8); platform and per-part on/off switches in the back office (IN-13) |
| 0.1 | 2026-12-15 | First draft from the planning chat (owner, 2026-12-15) |
| 0.14 | 2026-12-22 | IN-4a: the staff inbox (answers IN-a3), email by opt-in, items tagged by centre |
| 0.15 | 2026-12-23 | IN-a3a built (migration 0389): the staff inbox on Your account for adults who are staff of an organisation, separate from the parents' inbox; each admin gets one running-low message per alert (at most 20 a day), read from the item as it is now (no copy of its words kept), shown as done once filled or marked seen, hidden while the inventory module is off or the adult is no longer an admin; mark read, mark all read, the last inbox kept on the phone. IN-a3b (email by opt-in) and IN-a3c (centres) to come |
| 0.16 | 2026-12-23 | IN-a3b built (migration 0391): *Email me too* in the staff inbox, a tick per kind of notice (running low first), off until ticked and stopped at once when unticked; the notify service emails each new running-low message to admins who ticked it, at the address they sign in with, while the alert is open and the message would still show in the inbox (at most 5 emails an adult a day, none for a message over two days old); no WhatsApp or SMS |
| 0.17 | 2026-12-23 | IN-a3c split; IN-a3c1 built (migration 0393): a foundation's shared item may name one of its centres, an item of a class is at its class's centre (worked out when read, so it follows the class), and only the foundation's own centres can be named; the list carries the centres, and the page has a centre filter, the centre on each item and, for admins, *Each centre* (items and running low per centre, with a total). Who sees and changes what is unchanged. IN-a3c2 (alerts to a centre's own admin) waits for the planning chat: foundations have admins and facilitators but no centre admin role |
