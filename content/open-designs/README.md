# Open designs library

Outside cardboard designs under open licences, rebuilt as full lessons to our rules
(`docs/specs/open-designs.md`). One folder per design, `content/open-designs/<id>/index.md`, in the
lesson format (CLAUDE.md §6) plus a `source` block:

```yaml
source:
  title: Cardboard bird            # the original's title
  maker: A Maker
  url: https://example.org/bird    # where the original is published (https)
  licence: CC BY-NC-SA 4.0         # CC BY, CC BY-SA, CC BY-NC, CC BY-NC-SA (a version is optional), or permission
  licence_evidence: Licence stated at the foot of the design page, archived 2026-12-25.
  checked_on: 2026-12-25
  permission: null                 # a reference to the maker's written permission when licence is permission
  changes: Our micro:bit instead of an Arduino, a 3 V battery box, CAPS links added.
```

The build fails on a missing source block or a licence we can't use (OD-3). The lesson keeps the
original's licence, never ours, and every page shows the credit line (OD-2). Library lessons are
never sold: no kits, store items or "where to buy" bundles (OD-6). Take one down from the back
office's withdrawn list (OD-7); it then shows as withdrawn on `/open-designs/register/`.
