# ADR-0027: Kit store payments through a hosted checkout

- **Status:** Accepted (follows the kit store spec KS-3, approved 2026-12-03; the owner chooses the provider later)
- **Date:** 2026-12-08
- **Decider:** Rashid Ishmail (spec); Claude Code (how)

## Context
The kit store (`docs/specs/kit-store.md`) sells kits to adults. The owner has not chosen a payment
provider (spec v0.2: "build against a provider-neutral interface with a test adapter"). CLAUDE.md §7:
secrets only in Workers, least privilege, threat model for payments. The spec names the threats: fake
payment confirmations, card fraud, price tampering. (The spec's technical notes said "ADR-0025" for this
record; that number went to the competition replay service, so this is ADR-0027.)

## Options considered
| Option | PCI scope | Notes |
|---|---|---|
| A. **Hosted checkout page** (the provider's own page; we redirect and get a signed webhook) | Lowest (SAQ A): no card data touches our pages or servers | Every South African provider offers one (for example PayFast, Yoco, Paystack, Peach) |
| B. Card fields embedded in our page (provider's script) | Higher (SAQ A-EP) | Third-party script on our domain breaks our CSP and zero-rating rules |
| C. Our own card form | Full PCI DSS | Out of the question |

## Decision
**A**, behind a small interface so the provider can change without touching the store.

## How
- **One Worker, `apps/shop` on `robotsforall.org.za/shop/*`, is the only holder of the provider keys**
  (Worker secrets, never in the repository or the browser) and of the database's service key for payments.
- **The provider interface** (`apps/shop/src/providers.ts`): `createCheckout(order)` returns the hosted
  page's address and the provider's session id; `readWebhook(request)` checks the provider's signature
  and returns the session id, whether it succeeded and the amount; `confirm(sessionId)` asks the
  provider's API for the status before an order is released. A real provider is one more adapter.
- **The test adapter** (`PAY_PROVIDER=test`, never on the live store until the owner sets a real one):
  a page on the Worker stands in for the provider's page; its Pay and Fail buttons post a webhook signed
  with HMAC-SHA256 and a Worker secret, exactly as a provider would.
- **Prices never come from the browser.** The order is priced by the database (`create_order`,
  migration 0129); the Worker asks the database what to charge (`shop_payment_start`, service role,
  only for the adult's own card order waiting for payment) and records a payment only from a verified
  webhook whose amount matches (`shop_payment_result`). A repeated webhook changes nothing.
- **Payments hold the provider's reference and status only**: no card numbers, no card holder names.
- Delivery addresses live on the order only and are cleared after the store's keep time (60 months by
  default, a setting; the lawyer confirms the period). The Worker clears them daily.
- Everything waits behind the `kit_store` legal switch, which the database checks on every call.

## Consequences
- Choosing a provider is: write its adapter and tests, set its secrets, set `PAY_PROVIDER`, and run
  the test-plan checks; no change to the database or the pages.
- The provider's own page is outside our domain, so paying by card is not zero-rated; EFT and purchase
  orders (KS-b3) don't need it.
- **Adapters built (event builder EV-PAY-f1, 2026-12-27):** PayFast (`apps/shop/src/payfast.ts`; MD5 signatures with a small MD5 in `md5.ts`, since Web Crypto has none; notifications confirmed with PayFast's validate call) and Paystack (`paystack.ts`; HMAC-SHA512 webhooks confirmed with its verify call), each for one host's own account. Their webhook results may carry the provider's own payment id (`paymentRef`) and mark a genuine notification with nothing to record (`ignore`).
