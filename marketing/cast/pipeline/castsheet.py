# The full cast: everyday people (not Robots For All members) in varied, unbranded clothes. Ages: MakeHuman age macro (0.1875 = 11 yrs, 0.5 = 25, 1 = 90).
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
PACK_DIR = _os.environ.get("MH_PACK", _os.path.join(HERE, "mhpack"))
BLENDER_PY = _os.environ.get("BLENDER_PY", "python")
WORK = _os.environ.get("CAST_WORK", _os.path.join(HERE, "work"))
CO = "african:.45,caucasian:.4,asian:.15"; IN = "caucasian:.62,african:.18,asian:.2"
RELAX = "hx=.21 hy=-.01 hz=-.46 px=.35 py=.5 pz=-.2 wx=0 wz=0"
def kid_age(y): return round(y / 11 * .1875 if y <= 11 else .1875 + (y - 11) / 14 * .3125, 3)
P = {
 # adults
 "pravesh": f"gender=1 age=.72 weight=.6 muscle=.5 height=.48 proportions=.5 race={IN} skin=middleage_medium_male hair=short02 eyebrows=eyebrow002 eyecol=brown clothes=male_casualsuit02_navy shoes=shoes04 smile=.3 brow=.05 slit=.05",
 "shireen": f"gender=0 age=.55 weight=.55 muscle=.45 height=.47 proportions=.55 race={CO} skin=middleage_medium_female hair=long01 eyebrows=eyebrow001 eyecol=brownlight clothes=female_casualsuit01_mauve shoes=shoes05 smile=.35",
 "sipho": "gender=1 age=.62 weight=.58 muscle=.6 height=.55 proportions=.55 race=african skin=middleage_african_male hair=short02 eyebrows=eyebrow001 eyecol=brown clothes=male_casualsuit06_white shoes=shoes04 smile=.3 brow=.05 slit=.05",
 "lerato": "gender=0 age=.66 weight=.7 muscle=.4 height=.45 proportions=.45 cupsize=.65 race=african skin=middleage_african_female hair=ponytail01_black eyebrows=eyebrow001 eyecol=brown clothes=female_casualsuit01_burgundy shoes=shoes03 smile=.35",
 "themba": "gender=1 age=.7 weight=.64 muscle=.5 height=.52 proportions=.45 race=african skin=middleage_african_male hair=short01 eyebrows=eyebrow002 eyecol=brown clothes=male_casualsuit02_forest shoes=shoes01 smile=.25 brow=.05 slit=.05",
 "faiek": f"gender=1 age=.6 weight=.5 muscle=.5 height=.5 proportions=.55 race={CO} skin=middleage_medium_male hair=short03 eyebrows=eyebrow001 eyecol=brown clothes=male_casualsuit04_olive shoes=shoes02 smile=.3 brow=.05 slit=.05",
 "nomsa": "gender=0 age=.58 weight=.58 muscle=.45 height=.5 proportions=.55 race=african skin=middleage_african_female hair=ponytail01_black eyebrows=eyebrow001 eyecol=brown clothes=female_casualsuit01_lilac shoes=shoes05 smile=.35",
 "johan": "gender=1 age=.86 weight=.55 muscle=.4 height=.5 proportions=.45 race=caucasian skin=old_caucasian_male hair=short04 eyebrows=eyebrow001 eyecol=blue clothes=male_casualsuit02_stone shoes=shoes01 smile=.3 brow=.05 slit=.05",
 # learners: invented children, ages 8-14
 "k1": f"gender=0 age={kid_age(10)} weight=.5 muscle=.5 height=.5 cupsize=.2 race=african skin=young_african_female hair=afro01 eyebrows=eyebrow001 eyecol=brown clothes=female_casualsuit02_sky shoes=shoes06 smile=.4",
 "k2": f"gender=1 age={kid_age(12)} weight=.5 muscle=.5 height=.5 race=african skin=young_african_male hair=short01 eyebrows=eyebrow001 eyecol=brown clothes=male_casualsuit04_charcoal shoes=shoes06 smile=.4 brow=.05 slit=0",
 "k3": f"gender=0 age={kid_age(13)} weight=.5 muscle=.5 height=.52 cupsize=.25 race=african skin=young_african_female hair=afro01 eyebrows=eyebrow001 eyecol=brown clothes=female_casualsuit01_white shoes=shoes05 smile=.4",
 "k4": f"gender=1 age={kid_age(9)} weight=.5 muscle=.5 height=.5 race=african skin=young_african_male hair=short02 eyebrows=eyebrow001 eyecol=brown clothes=male_casualsuit06_navy shoes=shoes06 smile=.4 brow=.05 slit=0",
 "k5": f"gender=1 age={kid_age(11)} weight=.55 muscle=.5 height=.5 race=african skin=young_african_male hair=afro01 eyebrows=eyebrow001 eyecol=brown clothes=male_casualsuit02_grey shoes=shoes02 smile=.4 brow=.05 slit=0",
 "k6": f"gender=0 age={kid_age(12)} weight=.5 muscle=.5 height=.5 cupsize=.2 race={CO} skin=young_medium_female hair=ponytail01 eyebrows=eyebrow001 eyecol=brownlight clothes=female_casualsuit01_plum shoes=shoes06 smile=.4",
 "k7": f"gender=0 age={kid_age(8)} weight=.5 muscle=.5 height=.5 race=african skin=young_african_female hair=afro01 eyebrows=eyebrow001 eyecol=brown clothes=female_casualsuit02_mauve shoes=shoes05 smile=.4",
 "k8": f"gender=1 age={kid_age(9)} weight=.5 muscle=.5 height=.5 race=caucasian skin=young_caucasian_male hair=short03 eyebrows=eyebrow001 eyecol=green clothes=male_casualsuit04_sky shoes=shoes06 smile=.4 brow=.05 slit=0",
 "k9": f"gender=1 age={kid_age(13)} weight=.48 muscle=.5 height=.52 race={IN} skin=young_medium_male hair=short02 eyebrows=eyebrow001 eyecol=brown clothes=male_casualsuit06_burgundy shoes=shoes02 smile=.4 brow=.05 slit=0",
 "k10": f"gender=0 age={kid_age(11)} weight=.52 muscle=.5 height=.5 cupsize=.2 race=african skin=young_african_female hair=afro01 eyebrows=eyebrow001 eyecol=brown clothes=female_casualsuit01_forest shoes=shoes06 smile=.4",
 "k11": f"gender=1 age={kid_age(8)} weight=.5 muscle=.5 height=.5 race=african skin=young_african_male hair=short01 eyebrows=eyebrow001 eyecol=brown clothes=male_casualsuit06_olive shoes=shoes06 smile=.4 brow=.05 slit=0",
 "k12": f"gender=0 age={kid_age(14)} weight=.5 muscle=.5 height=.52 cupsize=.3 race=african skin=young_african_female hair=afro01 eyebrows=eyebrow001 eyecol=brown clothes=female_casualsuit01_sky shoes=shoes06 smile=.4",
}
SKINFILE = {"middleage_african_male": "middleage_darkskinned_male_diffuse.png", "middleage_medium_male": "middleage_medium_male_diffuse.png",
            "middleage_medium_female": "middleage_medium_female_diffuse.png", "old_caucasian_male": "old_lightskinned_male_diffuse.png",
            "young_african_female": "young_darkskinned_female_diffuse.png", "young_caucasian_male": "young_lightskinned_male_diffuse.png",
            "young_medium_female": "young_medium_female_diffuse.png", "young_medium_male": "young_medium_male_diffuse.png"}
CALIB_BY = {"middleage_african_male": "sipho", "middleage_medium_male": "faiek", "middleage_medium_female": "shireen", "old_caucasian_male": "johan",
            "young_african_female": "k3", "young_caucasian_male": "k8", "young_medium_female": "k6", "young_medium_male": "k9"}
if __name__ == "__main__":
    import sys
    if sys.argv[1] == "args": print(P[sys.argv[2]])
    elif sys.argv[1] == "calib":
        for skin, who in CALIB_BY.items(): print(PACK_DIR + f"/skins/{skin}/{SKINFILE[skin]}|{P[who]}|{who}")
    elif sys.argv[1] == "names": print(" ".join(P))
