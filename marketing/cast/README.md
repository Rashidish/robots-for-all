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
