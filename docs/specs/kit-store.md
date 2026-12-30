# Spec: Kit store (kits and supplies ordering)

> **Version:** 0.14 · **Date:** 2026-12-30 · **Owner:** Rashid Ishmail · **Status:** Draft: approved to build except the stock model, which the owner hasn't chosen (fulfilment partner or own stock); KS-c waits for that choice
> Depends on: the parts catalogue, class kits and Where to buy (`docs/specs/robot-parts-next.md`), M5 accounts and verified organisations, back office (Shop → Price list), impact reporting, CLAUDE.md §2 (free at the core), §7 (POPIA, payments threat model).
> The funding model (margins, who subsidises what) is **not** a blocker: every money setting here is a back-office value the owner sets later.

---

## 1. Purpose

Schools, clubs and families need the parts to build the robots in our lessons. Today the platform shows "You will need" lists, class kits and links to other shops. The kit store lets adults **order a Robots For All kit** (a robot's parts in one box, or a class kit), lets **sponsors buy kits for schools**, and lets schools pay by **quote and purchase order**, without the platform holding card details.

## 2. Recommended defaults (owner can change)

1. **We don't hold stock at first.** Orders go to a **fulfilment partner** (a supplier who packs and ships kits); the platform takes the order, payment and tracking. Partner and margin are back-office settings.
2. **Payment through a hosted checkout** (a South African payment provider's hosted page, e.g. PayFast, Yoco or Ozow). **The owner chooses the provider later** (2026-12-03): `apps/shop` is built against a small provider-neutral interface (create checkout, verify webhook, check payment status, refund) with a test provider, so plugging in the chosen provider is one adapter; ADR-0025 records the interface. Card details never touch our servers. Also **EFT against a quote** and **school purchase orders**.
3. **Adults only.** Children never see prices to pay, carts or checkout; learner screens show "Ask an adult" and the class kit list.
4. **Sponsor a kit:** anyone (a company, a parent, an alumnus) can buy kits for a no-fee school from a list of schools that asked for kits; the school confirms delivery; the sponsor gets a thank-you and the school's impact numbers later (counts only).
5. **Prices from the catalogue** (dated rand ranges stay for "You will need"; the store shows the store price, VAT and delivery).
6. **Free at the core stays true:** every lesson still shows free substitutes and the open parts list; buying a kit is never required.
7. **Switch:** the whole store is behind a back-office switch, off until the owner sets the partner, payment provider and prices.

## 3. User journeys

- **Teacher buys a class kit:** opens a lesson's class kit list → **Get this as a kit** → chooses the number of groups → sees price, VAT, delivery and delivery time → pays by card (hosted page) or asks for a **quote** (PDF for the school's finance office) → tracks the order in **My orders**.
- **School pays by purchase order:** the school's lead teacher uploads or types the PO number on a quote; the order is released when the owner marks payment received (or on PO for trusted schools, a setting).
- **Sponsor:** `/sponsor/` → choose "Kits for a school" → pick a province or a named school from the request list → pay → the school is told and confirms delivery → the sponsor gets an email with the delivery confirmation.
- **Family:** buys a single robot kit for home from a lesson or recipe page.
- **Back office:** Shop → Kits (kit contents from catalogue parts, price, partner SKU, stock status from the partner), Orders (status, partner hand-off, refunds), Sponsorships (requests, matches, confirmations), Settings (switch, partner, provider, margin, delivery fees, VAT number).

## 4. Requirements

| ID | Requirement |
|---|---|
| KS-1 | Kits defined from catalogue parts (robot kits from recipes, class kits from lessons, refill packs); each with price, VAT, weight band, partner SKU, status (available, sold out, coming soon). |
| KS-2 | Cart and checkout for signed-in adults; delivery address collected only for the order and kept only as long as the law requires (tax and returns), then deleted; no address on child accounts ever. |
| KS-3 | Payment through a hosted checkout behind a provider-neutral interface with a test adapter until the owner names a provider (no card data on our servers); payment confirmations by signed webhook to a small Worker `apps/shop` (the only holder of the provider keys). |
| KS-4 | Quotes as PDFs with a reference; EFT and purchase-order payment; owner marks paid; tax invoices issued as PDFs (company details from settings). |
| KS-5 | Order hand-off to the fulfilment partner (email with a CSV first; an API later if the partner has one); tracking number and status shown in My orders. |
| KS-6 | Sponsor a kit: schools (verified organisations, no-fee quintile shown) request kits with a short reason; sponsors choose and pay; the school confirms delivery; sponsors can stay anonymous on the site. |
| KS-7 | Refunds and returns flow (owner approves); consumer rights text (Consumer Protection Act and ECTA cooling-off for online sales) on the checkout page, checked by the lawyer. |
| KS-8 | No tracking, no ads, no remarketing; anonymous counts of store page views; sales and sponsorship counts into impact reporting (kits delivered by province and school type, learners reached by sponsored kits). |
| KS-9 | Store switch, partner, provider, margin and fees are back-office settings with an audit log; the store is hidden when the switch is off. |
| KS-10 | Learner screens never show checkout; lessons always show free substitutes. |

## 5. Technical notes

- Tables: `kit`, `kit_part`, `order`, `order_line`, `payment` (provider reference and status only), `quote`, `sponsorship_request`, `sponsorship`, `shop_settings`.
- `apps/shop` Worker on `/shop/`: creates hosted-checkout sessions, receives signed webhooks, writes payment status; ADR-0025 records the provider choice and its PCI scope (hosted page: lowest scope).
- Invoices and quotes as PDFs drawn by a Worker (no names of children anywhere).

## 6. Privacy, security and threats (POPIA)

- Personal data: buyer's name, email, phone, delivery address and VAT number (if a business), kept for the legal minimum; sponsor's details; never children's data.
- Threats: fake payment confirmations (signed webhooks, verify with the provider's API before release); card fraud (hosted checkout and the provider's fraud checks); price tampering (prices from the server only); leaked addresses (row-level security, owners only, audit log, deletion schedule).

## 7. Cost, scale, revenue

- Payment provider fees per transaction; partner fees per kit; set in settings and shown in the back office's margin view.
- Revenue: margin on kits, sponsor-a-kit, refill packs; all optional to the learner.
- Scale: the partner model means no warehouse; a second partner per region can be added later.

## 8. Risks

| Risk | Mitigation |
|---|---|
| Kits look like the platform isn't free | Free substitutes everywhere, "Ask an adult" for children, store hidden from learner screens |
| Partner fails to deliver | Tracking, delivery time shown, owner alerts after X days, refunds |
| Price changes | Prices dated and set in the back office; quotes valid for 30 days |

## 9. Work plan

1. **KS-a:** kits from catalogue parts, store pages for adults, cart, quotes (PDF), store switch and settings (off).
2. **KS-b:** `apps/shop` with the hosted checkout and signed webhooks (ADR-0025), My orders, invoices, EFT and PO flow.
3. **KS-c:** partner hand-off (CSV by email), tracking, refunds and returns.
4. **KS-d:** sponsor a kit (requests, matching, confirmations), statistics into impact reporting.
5. ⏸ **Owner review and lawyer check** of the checkout wording before the switch goes on.

**As built (KS-a1, 2026-12-08):** kits live in the database (migration 0127: `kits`, `kit_parts`, one `shop_settings` row), edited in Shop → Kits and Shop → Store settings by shop managers and owners, every save in the audit log. A kit's parts are catalogue ids, checked against the catalogue, and the page shows their catalogue cost range next to the store price (before VAT). `store_kits()` gives the store its prices (before VAT, VAT and delivery by weight band) and returns nothing while the `kit_store` legal switch is off or to a learner's session; the `store` site feature hides the pages as well. Both start off.

**As built (KS-a2, 2026-12-08):** `/store/` is built only while the `store` feature is on (or on the drafts preview): with it off there is no store page and no kit link. The page reads `store_kits` signed out through `/db/` and shows each kit with its price including VAT, what's in the box and its status; the cart lives on the phone (kit ids and numbers only) and adds up at the server's prices, with one delivery per order (the largest box's fee). "Get the parts as a kit" on lesson and recipe pages opens the store at that lesson's or recipe's kits. A learner signed in on the phone sees no kits, prices, cart or kit links, and the page asks them to talk to an adult; the server returns no kits to a learner's session either.

**As built (KS-a3, 2026-12-08):** a signed-in adult (never a learner's session) taps **Get a quote** in the cart. The browser sends only kit ids and numbers; `create_quote` (migration 0128) prices them from the kits and the store settings, gives a reference (`Q-2026-7KQ4MZ`), sets the last valid day from the quote days, and keeps a copy of the seller's details, so the quote reads the same later. A quote holds no name, address or phone: who it is for is typed on the quote page for the printout and never stored; quotes go with the adult's account. The quote page (`/store/quote/#<reference>`) prints on A4 or saves as a PDF from the browser's print dialog, instead of a PDF drawn by a Worker (the same result for no server cost); it shows the EFT details and the reference to pay with. At most 20 quotes a day per adult. Shop → Quotes lists the latest quotes to match a payment or purchase order to its reference; marking paid comes with KS-b.

**As built (KS-b1, 2026-12-08):** an order (migration 0129) is made by `create_order` for a signed-in adult, from their own quote while it is valid (its prices stand) or from the cart at today's prices; it is paid by card, EFT or purchase order (a PO number required). It keeps a delivery address (checked: South African province, four-digit postal code, phone), which `shop_clear_old_addresses` clears once the keep time in Store settings (default 60 months) runs out; nothing else personal. At most 10 orders a day per adult; an order waiting for payment can be cancelled. Card payments go through `apps/shop` on `/shop/` (ADR-0027), the only holder of the provider's keys: it checks the order as the adult, starts the provider's hosted checkout for the database's amount, records the payment as pending, and marks the order paid only from a webhook whose signature checks out and whose amount matches. Until a provider is chosen, the test adapter (`PAY_PROVIDER=test`) shows a page with Pay and Fail buttons and moves no money; the deploy fails if the live site has that page.

**As built (KS-b2, 2026-12-08):** a signed-in adult taps **Check out** in the cart, or **Order this quote** next to one of their quotes. `/store/checkout/` shows the kits and totals, asks for the delivery address (checked on the phone as the database checks it) and how to pay: card, EFT or purchase order with its number. The browser sends only kit ids and numbers (or the quote's reference); `create_order` prices the order again and the cart is emptied. For a card, the shop service gives the provider's page and the adult pays there; otherwise, and if that page can't open, the adult lands on `/store/order/#<reference>`, which shows the status, the EFT details and the reference to pay with, **Pay by card** for a card order still waiting, and **Cancel this order** while it waits. Once paid, the page is the **invoice** (printed on A4 or saved as a PDF from the browser, like quotes). **Your orders** on the store page lists the adult's orders. A learner on the phone sees no checkout.

**As built (KS-b3, 2026-12-08):** Shop → Orders (migration 0130) lists the latest orders, filtered by status or found by reference, with the town and province only; the full delivery address shows only for one order found by its reference. A shop manager or owner marks an EFT or purchase-order payment received once the money is in the bank: the amount must be the order's total and the bank's reference is kept with the payment. Card orders are never marked by hand; only the shop service marks them, from the provider's signed webhook. An order waiting for payment can be cancelled with a reason. Every change is in the audit log with who made it. Hand-off and tracking came with KS-c1; refunds and returns come with KS-c2.

**As built (KS-c1, 2026-12-25):** Shop → Orders (migration 0463) shows how many paid orders wait to be sent and **Hand off N paid orders**: every paid order not yet sent (oldest first, up to 200 a batch) joins one batch for the fulfilment partner named in Store settings; an order whose address was cleared is never sent. Each batch downloads as a CSV (`/shop/handoff/csv/`): one row per kit line with the order reference, the partner's SKU, the kit, the number, the purchase order number and the delivery address (name, street, town, province, postal code, phone for the courier), never an email or an account; formula-like cells are escaped. Every hand-off and every download is in the audit log. Once the partner sends an order off, the shop manager adds the carrier and tracking number on the order (changeable until delivered) and marks it **Delivered** when the partner confirms. The adult's order page and Your orders show the step: being prepared, with our delivery partner, on the way (with the tracking number), delivered. Emailing the CSV to the partner (KS-c1b) waits for the partner to be chosen; refunds and returns are KS-c2.

**As built (KS-d1, 2026-12-09):** an admin of a verified school in quintile 1 to 3 sees **Ask sponsors for kits for your school** on the store page: one kit, 1 to 20 of them, a reason of 10 to 300 characters (shown to sponsors, so it names no learner or staff member) and the school's delivery address (migration 0131). A school has at most 3 requests open at a time and can withdraw one nobody has paid for. Shop → Kit requests shows each request (school, province, quintile, EMIS, kit, reason) for a shop manager to **show to sponsors** or **decline** with a note the school sees; the address is deleted when a request is declined or withdrawn, and every review is in the audit log. `open_kit_requests()` gives anyone the open requests with the school's name, province and quintile, the kit, the number, the price each including VAT and the reason: never the address or who asked. Nothing while the `kit_store` switch is off, and nothing to a learner's session.

**As built (KS-d2, 2026-12-09):** `/sponsor/kits/` (built with the store page; linked from it) lists the open requests, filtered by province, with the school's name, province and quintile, the kits, their price including VAT and the reason. A signed-in adult taps **Sponsor these kits**, chooses card, EFT or purchase order and whether to be named when sponsors are thanked, and pays like any order: `create_sponsor_order` (migration 0132) prices it from the kit and delivers it to the school's address, which the sponsor's order page never shows (it says which school the kits are for). While a sponsor's order waits for payment the request is held for them for 3 days and leaves the public list; when the order is paid (by the provider's webhook or marked in Shop → Orders) the request is **sponsored** and the audit log records it; if the order is cancelled the request opens again. Sponsors are signed-in adults so that no extra personal data is kept for them; paying without an account would need a guest checkout (not built).

**As built (KS-d3, 2026-12-09):** on the store page the school's admin sees each sponsored request with **The kits arrived** and the number of learners who will use them (1 to 5000); `confirm_kit_delivery` (migration 0133) marks the request **delivered**, deletes the school's address from it and writes two counts into impact reporting for the school's province, quintile and area (school type): `kits_delivered` (the number of kits) and `sponsored_learners` (the school's own number), both in back office → Reports. The notify service (`apps/notify`, on its existing schedule) emails the sponsor once, in plain text with no tracking: the school, the kits, the learners and the order's reference, plus a link to the other open requests. It reads the sponsor's address from their account through `sponsor_mail_due` and keeps nothing; an email that fails stays queued. Not yet: thanking sponsors by name on the site (the `sponsor_anonymous` choice is kept for it) and the school's impact numbers later (KS-6), which need the school's classes to use the kits.

## 10. Acceptance criteria

- With the switch off, no store page, button or link is visible anywhere.
- A learner account never sees checkout; an adult can buy a class kit and see it in My orders.
- No card number ever reaches our servers (the payment page is the provider's); a forged webhook is rejected.
- A sponsored kit for a no-fee school is confirmed by the school and counted in impact reporting.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-02 | First draft with recommended defaults; the funding model is not a blocker (money values are settings) |
| 0.1 | 2026-12-02 | Owner skipped the stock-model choice: KS-c waits for it; the rest approved to build (status line updated; no other change) |
| 0.2 | 2026-12-03 | Owner: payment provider decided later; build against a provider-neutral interface with a test adapter |
| 0.3 | 2026-12-08 | As built: KS-a1 (kits, store settings, the `kit_store` legal switch and the `store` feature) |
| 0.4 | 2026-12-08 | As built: KS-a2 (store page, cart on the phone, kit links; nothing for learners) |
| 0.5 | 2026-12-08 | As built: KS-a3 (quotes priced by the server, printable quote page, Shop → Quotes) |
| 0.6 | 2026-12-08 | As built: KS-b1 (orders, payments, `apps/shop` with the test adapter; ADR-0027) |
| 0.7 | 2026-12-08 | As built: KS-b2 (checkout, order page and invoice, Your orders) |
| 0.8 | 2026-12-08 | As built: KS-b3 (Shop → Orders: mark EFT and purchase-order payments, cancel) |
| 0.9 | 2026-12-09 | As built: KS-d1 (no-fee schools ask for kits; reviewed before sponsors see them) |
| 0.10 | 2026-12-09 | As built: KS-d2 (sponsors pay for a school's request; address hidden from the sponsor) |
| 0.11 | 2026-12-09 | As built: KS-d3 (school confirms delivery, sponsor emailed, counts into impact reporting) |
| 0.12 | 2026-12-24 | Modules MOD-g4z: sponsor a kit (KS-6) is a sub-switch of the kit store module (`kit_store.sponsor`, site switch `sponsor_kits`, on; migration 0437), read for the platform, a kind and the school; off, the store hides its sponsor link and the school's request form, `/sponsor/kits/` says so, and the database takes no new request or sponsor's order; requests already made stay, orders already placed are delivered and the school still confirms a delivery |
| 0.13 | 2026-12-28 | Modules MOD-g4br: checkout (KS-2) is a sub-switch of the kit store module (`kit_store.checkout`, site switch `store_checkout`, on; migration 0551), read for the platform. Off, no new order (cart, quote or sponsor) is made and the pages say ordering is paused; quotes and orders already placed carry on |
| 0.14 | 2026-12-30 | Modules MOD-g4bv (owner, 2026-12-30): deliveries are a sub-switch (`kit_store.deliveries`, site switch `store_deliveries`, on; migration 0573). Off stops new delivery orders only; every order is delivered today, so the store says ordering is paused and the database makes no new order, while orders already paid are handed off and delivered as promised |
