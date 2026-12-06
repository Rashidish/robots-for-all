# ADR-0026: Event blocks and templates

- **Status:** Accepted (follows the event builder spec §6, approved in principle 2026-12-06)
- **Date:** 2026-12-06
- **Decider:** Rashid Ishmail (spec); Claude Code (how)

## Context
The event builder (`docs/specs/event-builder.md` EV-1, EV-2, EV-5, EV-6) asks for any event to be
built from a library of event blocks, with templates reviewed like other content and today's six
competition formats carried as templates so organisers lose nothing. Outside rulebooks (the first is
the ITU Robotics for Good challenge) need their points and rules locked, and an event must never
change under its teams when a template changes.

## Options considered
| Option | Notes |
|---|---|
| A. A free-form rules engine (rules written as expressions in the back office) | Rejected: hard to test, hard to review, easy to make an unfair or broken event; a second language to secure |
| B. Templates as database rows edited in the back office | Rejected: no pull-request history or reviewer, unlike every other piece of content |
| C. **Blocks as code with Zod settings schemas; templates as reviewed JSON in `content/events/`** | Chosen |

## Decision
- **Blocks** live in `packages/events/src/blocks.ts`. Each has an id, a version, a role (entry,
  scoring, event day, results), what it does, the screens it adds, what it records, the blocks it
  needs and the blocks it can't sit beside, and a **settings schema** (Zod). Blocks are code, with
  unit tests; their settings are data.
- **Templates** are `content/events/<id>/template.json`: an id, a version, a title, what it is, the
  format it carries (or none), review status and reviewer, and the blocks with their settings. Each
  block lists its **organiser settings**; every other setting is **locked**.
- `checkTemplate` (`packages/events/src/template.ts`) checks each template at test time (CI): the
  shape, each block against the library and its version, settings against the schema, organiser
  keys, and the blocks against each other (no block twice, everything required present, no excluded
  pair, exactly one scoring block). A published template needs a reviewer.
- **Versions** (EV-5): a changed block gets a new version beside the old one in the library; a changed
  template gets a higher `version`. Each competition stores `template_id` and `template_version`
  (migration 0101), set when it's created and kept, so a newer version never changes an open event.
- **Today's formats** (EV-6) are six built-in templates whose settings equal today's behaviour; a
  test in `apps/web/src/competitions/templates.test.ts` compares them with the competitions code and
  the database defaults, so the two can't drift. Today's competition tables and screens stay; later
  items (EV-b to EV-f) read settings from the template as each block gains its own screens.

## Consequences
- New event types come from composing blocks and reviewing a template, not from new code, once the
  blocks exist; a genuinely new kind of scoring is a new block, with tests.
- Two places describe today's formats (the competitions code and the templates) until the screens
  read from templates; the comparison test keeps them equal.
- `build_remote` (in the format list, not built) has no template yet.
