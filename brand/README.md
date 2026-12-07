# Robots For All: brand assets (CI v1.1)

Unzip this file at the repo root. It adds `docs/brand.md` (which replaces v1.0) and the `brand/` folder. Every file here is approved by the owner; don't redraw, retype or recolour any of them.

© 2026 Rashid Ishmail. All rights reserved.

## Which file to use where

| Use | File |
|---|---|
| App header on white (learner, public, back office) | `brand/logo/RFA_logo_horizontal_color_no-tagline.svg` |
| Header on a petrol or ink background | `brand/logo/RFA_logo_horizontal_reverse_no-tagline.svg` |
| Login, splash, about pages | `brand/logo/RFA_logo_stacked_color.svg` (with tagline) |
| Small spaces, avatar, loading spinner | `brand/logo/RFA_mark_color.svg` |
| Mark on petrol | `brand/logo/RFA_mark_reverse.svg` |
| One-colour print or embossing | `*_mono_dark.svg` / `*_mono_white.svg` |
| PWA / app icons | `brand/logo/RFA_app_icon_{512,192,180}.png` |
| Favicons | `brand/logo/RFA_app_icon_{64,32}.png` |
| Print / PDF | `brand/logo/RFA_logo_horizontal_color.pdf`, `RFA_logo_stacked_color.pdf` |
| UI icons | `brand/icons/icon_*.svg`; the label → Lucide name map is in `brand/icons/icons.json` |
| Layout reference | `brand/layouts/RFA_app_layouts_v1.1.html` (open in a browser) and `.png` |
| Rules | `docs/brand.md`; brand sheet in `brand/RFA_brand_sheet_v1.1.pdf` |

## Notes for implementation

**Logo**
- Prefer the SVG files. The PNGs have transparent backgrounds and true cut-outs: the eyes, the gaps around the hands and the ring holes show whatever is behind them.
- Minimum widths: horizontal 120 px, stacked 80 px, mark alone 24 px.
- Keep clear space of 2× the antenna-ball diameter on every side. The SVGs already include this padding.

**Icons**
- Use the `lucide-react` (or `lucide`) package with the names in `icons.json`, at `size={24}`, `strokeWidth={2}`, colour `#087E8B`.
- The local SVGs are the same icons, for places that can't use the package.
- Don't add icons from any other set. To add a new icon, pick it from Lucide and record it in `icons.json` and in `docs/brand.md`.

**Banner**
- CSS background: `#2D919C` plus `radial-gradient(rgba(255,255,255,.16) 1.2px, transparent 1.3px)` at `background-size: 12px 12px`.
- Shape: `border-radius: 20px` with a straight bottom edge; never curved.
- Text: white, 24 px or larger only.

**Colours**
- Brand tokens are in `docs/brand.md`. Gold `#F7C11A` is for chips only, with text `#3B2E05`, and is never used for text.
