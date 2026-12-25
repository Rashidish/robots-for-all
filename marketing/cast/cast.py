# Robots For All cast: fixed characters built with MakeHuman's CC0 assets (mhbuild.py). First names only.
# The hall mix follows Stats SA's 2026 mid-year estimates (about 82% Black African, 8% Coloured, 7% white, 3% Indian/Asian).
import sys, os, json; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); import mhbuild as m
OUT = os.path.join(HERE, "characters"); os.makedirs(OUT, exist_ok=True)
AF = dict(african=1, asian=0, caucasian=0); CO = dict(african=.45, asian=.15, caucasian=.4); WH = dict(african=0, asian=0, caucasian=1); IN = dict(african=.1, asian=.15, caucasian=.75)
def arms_down(): return {"upperarm01.L": {"dir": [.12, -1, .04]}, "upperarm01.R": {"dir": [-.12, -1, .04]}, "lowerarm01.L": {"dir": [.06, -1, .3]}, "lowerarm01.R": {"dir": [-.06, -1, .3]}}
POSES = {
    "stand": arms_down(),
    "watch": {**arms_down(), "upperarm01.L": {"dir": [.1, -1, .25]}, "upperarm01.R": {"dir": [-.1, -1, .25]}, "lowerarm01.L": {"dir": [-.75, .12, .6]}, "lowerarm01.R": {"dir": [.75, .05, .62]}},
    "lean": {"spine03": {"rx": 0}, "spine02": {"dir": [0, .8, .6]}, "upperarm01.L": {"dir": [.12, -.7, .7]}, "upperarm01.R": {"dir": [-.12, -.7, .7]}, "lowerarm01.L": {"dir": [-.05, -.75, .65]}, "lowerarm01.R": {"dir": [.05, -.75, .65]}, "head": {"dir": [0, .7, .7]}},
    "point": {**arms_down(), "upperarm01.R": {"dir": [-.2, -.25, 1]}, "lowerarm01.R": {"dir": [-.1, .05, 1]}},
    "sit": {**arms_down(), "upperleg01.L": {"dir": [.08, -.08, 1]}, "upperleg01.R": {"dir": [-.08, -.08, 1]}, "lowerleg01.L": {"dir": [.02, -1, .05]}, "lowerleg01.R": {"dir": [-.02, -1, .05]},
            "upperarm01.L": {"dir": [.1, -1, .2]}, "upperarm01.R": {"dir": [-.1, -1, .2]}, "lowerarm01.L": {"dir": [-.2, -.25, 1]}, "lowerarm01.R": {"dir": [.2, -.25, 1]}},
    "serve": {**arms_down(), "upperarm01.R": {"dir": [-.1, -.7, .7]}, "lowerarm01.R": {"dir": [0, -.1, 1]}},
    "write": {"upperarm01.R": {"dir": [-.25, .55, .8]}, "lowerarm01.R": {"dir": [.05, .85, .55]}, "upperarm01.L": {"dir": [.18, -1, .12]}, "lowerarm01.L": {"dir": [-.25, -.05, 1]}, "spine01": {"twist": 10}, "neck01": {"twist": 28}, "head": {"twist": 48}},
}
kid = lambda **k: dict(gender=k.pop("g", 1), age=k.pop("age", .28), weight=.45, muscle=.45, sleeves="short", **k)
CAST = {
    # adults
    "thandi": dict(gender=0, age=.6, weight=.62, muscle=.45, smile=.2, skin="#7f5038", top="#f1ece2", cardigan="#087E8B", rolled=.45, bottom="#33393c", hair="bun", **AF),
    "pravesh": dict(gender=1, age=.72, weight=.6, muscle=.5, skin="#8f6449", top="#6c7a80", bottom="#2b2f33", hair="short", hairCol="#2a2421", **IN),
    "annelie": dict(gender=0, age=.68, weight=.5, muscle=.45, skin="#d8b090", top="#2D3E55", bottom="#b9a27f", hair="bob", hairCol="#6e4f33", iris="#4f6a78", **WH),
    "shireen": dict(gender=0, age=.55, weight=.55, muscle=.45, skin="#a7764f", top="#F7C11A", bottom="#2b3337", hair="wrap", wrap="#1E2A2C", **CO),
    "sipho": dict(gender=1, age=.62, weight=.58, muscle=.6, skin="#6a4330", top="#ffffff", bottom="#2D3E55", hair="short", **AF),
    "lerato": dict(gender=0, age=.66, weight=.68, muscle=.4, skin="#7a4b33", top="#F7C11A", bottom="#2D3E55", skirt=None, hair="wrap", wrap="#087E8B", **AF),
    "themba": dict(gender=1, age=.7, weight=.55, muscle=.55, skin="#5e3b2a", top="#7a2f2f", bottom="#2b3337", hair="short", hairCol="#2a2a2a", **AF),
    "faiek": dict(gender=1, age=.6, weight=.5, muscle=.5, skin="#9a6a4a", top="#2b3a44", bottom="#24292c", hair="short", **CO),
    "nomsa": dict(gender=0, age=.58, weight=.58, muscle=.45, skin="#6e4530", top="#2D919C", bottom="#24292c", hair="afro", **AF),
    "johan": dict(gender=1, age=.86, weight=.55, muscle=.4, skin="#d4a888", top="#c9d6d8", bottom="#4a3f35", hair="short", hairCol="#8f8a84", iris="#5a6a70", **WH),
    "kagiso": dict(gender=1, age=.55, weight=.48, muscle=.6, skin="#694230", top="#1b8a3a", bottom="#24292c", hair="short", **AF),
    # learners (always filmed from behind or the side)
    "k1": kid(g=0, skin="#7a4b33", top="#2D919C", bottom="#1f2a33", hair="puffs", **AF), "k2": kid(g=1, skin="#5e3b2a", top="#F7C11A", bottom="#2b3337", hair="short", **AF),
    "k3": kid(g=0, skin="#8a5a3c", top="#ffffff", bottom="#2D3E55", hair="braids", **AF), "k4": kid(g=1, skin="#6a4330", top="#087E8B", bottom="#1f2326", hair="short", age=.3, **AF),
    "k5": kid(g=1, skin="#7a4b33", top="#c0392b", bottom="#2b3337", hair="afro", **AF), "k6": kid(g=0, skin="#6e4530", top="#5A6368", bottom="#1f2326", hair="bun", **AF),
    "k7": kid(g=0, skin="#5e3b2a", top="#2D919C", bottom="#2b3337", hair="puffs", age=.24, **AF), "k8": kid(g=1, skin="#7f5038", top="#F7C11A", bottom="#24292c", hair="short", age=.26, **AF),
    "k9": kid(g=1, skin="#6a4330", top="#ffffff", bottom="#2D3E55", hair="short", age=.3, **AF), "k10": kid(g=0, skin="#7a4b33", top="#c0392b", bottom="#1f2a33", hair="braids", **AF),
    "k11": kid(g=1, skin="#5e3b2a", top="#087E8B", bottom="#2b3337", hair="short", age=.25, **AF), "k12": kid(g=0, skin="#8a5a3c", top="#F7C11A", bottom="#24292c", hair="afro", **AF),
}
DEFAULT = [("thandi", "write"), ("thandi", "stand"), ("pravesh", "watch"), ("annelie", "point"), ("shireen", "serve"), ("sipho", "stand"), ("lerato", "sit"), ("themba", "sit"),
           ("faiek", "sit"), ("nomsa", "sit"), ("johan", "sit"), ("kagiso", "watch")] + [(f"k{i}", "stand" if i in (5, 8, 11) else "lean") for i in range(1, 13)]
if __name__ == "__main__":
    want = sys.argv[1:] or [f"{n}:{p}" for n, p in DEFAULT]  # pairs name:pose
    for item in want:
        n, p = item.split(":"); spec = {k: v for k, v in CAST[n].items() if v is not None}
        m.build(spec, POSES[p], f"{OUT}/{n}_{p}.glb"); print("built", n, p)
