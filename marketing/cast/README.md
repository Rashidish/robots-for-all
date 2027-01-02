# Robots For All cast (marketing films)

A fixed cast of people for our marketing films, built offline from MakeHuman's CC0 assets. Nothing here depends on an outside service: the body data is packed in `data/`, and the builder needs only Python with `numpy`, `scipy` and `trimesh`.

## Rebuild the characters

```sh
pip install numpy scipy trimesh
python3 cast.py                      # builds every character in characters/ (about 10 seconds)
python3 cast.py thandi:write sipho:stand
```

Each character is a GLB file (skin, eyes, clothes, shoes and hair as separate parts) and a JSON file with the posed positions of the head, wrists and fingertips, for placing props. `cast.js` loads a character into a three.js scene and gives each part its material.

## The cast

First names only. Learners are always filmed from behind or the side, never with their faces shown.

| Name | Role | Name | Role |
|---|---|---|---|
| Thandi | organiser | Lerato | parent |
| Pravesh | judge | Themba | parent |
| Kagiso | judge | Faiek | parent |
| Annelie | coach | Nomsa | parent |
| Shireen | tuck-shop volunteer | Johan | grandparent |
| Sipho | parent | k1–k12 | learners |

The mix follows Stats SA's 2026 mid-year estimates (81.7% Black African, 8.4% Coloured, 7.1% white, 2.7% Indian/Asian): 18 Black, 2 Coloured, 2 white and 1 Indian. Roles are spread across everyone.

## Files

| Path | What it is |
|---|---|
| `mhbuild.py` | The builder: body shape, skeleton and posing, clothes, hair, export |
| `cast.py` | The cast list (shape, skin, clothes, hair) and the pose library |
| `cast.js` | three.js loader and materials |
| `data/` | MakeHuman base mesh, skeleton, skin weights and shape targets (packed, float16) |
| `characters/` | Built characters, ready to use |

## Licences

- `data/` comes from the MakeHuman community repository (github.com/makehumancommunity/makehuman, commit a8bc2d5), released under CC0 1.0. No attribution is required.
- `mhbuild.py`, `cast.py` and `cast.js` are our own code. They read MakeHuman's file formats but contain none of its (AGPL) program code.
- Characters made with them are ours to use without restriction.

## Realistic cast pipeline (`pipeline/`)

The second-generation cast for funder-facing renders: MPFB2 people in Blender, cloth-simulated clothes, the Robots For All team jersey, and skin and brand colours that render true. It produced the team (Thandi, Kagiso, Annelie) and the everyday cast of 20.

### Needs

- Blender 5 as a Python module (`bpy`), with the MPFB2 extension installed as `bl_ext.user_default.mpfb`.
- The MakeHuman system assets pack (`makehuman_system_assets_cc0.zip`, CC0) unzipped into a folder. Set `MH_PACK` to it.
- Set `BLENDER_PY` to the Python that has `bpy`, and optionally `CAST_WORK` for render output.
- The logo PNGs come from `apps/web/public/icons/logo-reverse.svg` and `logo-stacked-reverse.svg` (render to `logo_rev_t.png` and `stacked_t.png` before running `badge.py`).

### Steps

1. **Wardrobe.** `compmask.py` maps which texels of an outfit belong to which garment part. `wardrobe.py` makes unbranded colour variants (old logos and trims removed, knit kept, jeans rips cleaned). The variants we use are in `variants.txt`; colours come from `palette_cal.json`.
2. **Skins.** `skinmatch.py` adjusts a skin texture so it looks under the true-colour lighting exactly as it did under the approved lighting, and stops palms going pale or pink. Coloured and Indian skins are blended from the African and Caucasian textures.
3. **Jersey (team only).** `posmap.py` bakes where each shirt texel sits on the body; `design.py` paints the jersey in body space (petrol top, gold panel, accent sweep, ink collar and cuffs, left-chest badge, "From Cardboard to Innovation" on the back). `badge.py` draws the badge; `calib.py` and `calibrated_std.json` keep the brand colours true under the shared lighting.
4. **People.** `castsheet.py` holds every person's age, build, heritage, skin, hair and outfit. `turnaround.py` builds and renders one person: four views, or `views=front` for line-ups. Team pose is hands on hips; the public uses the relaxed pose.
5. **Line-ups.** `compose.py` places everyone at true relative height on one floor line, with matched backdrops.

### Rules this pipeline keeps

- Only the three team members wear the jersey. Everyone else wears everyday clothes with no branding, no orange, and no team petrol or gold.
- One shared lighting set-up (Standard view, light 0.26, world 0.22, cyclorama 0.96). Fix clothing colour in the texture, never by changing the light, so skin tones stay as approved.
- Children are invented people, never scans.
