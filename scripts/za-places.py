"""South Africa's towns and suburbs for the map points (impact reporting IR-35, IR-7b2b2).

Run once by hand with GeoNames' ZA extract (https://download.geonames.org/export/dump/ZA.zip,
CC BY 4.0, geonames.org):

    python3 scripts/za-places.py ZA.txt apps/admin/src/lib/za-places.ts

Keeps every populated place (feature class P) with its province and its centre, projected onto the
province map's own viewBox (the same projection as scripts/za-provinces.py) and rounded to a whole
map pixel (about 3 km: the map is 600 pixels across), so a point is a suburb's centre, never a site. Nothing is called at
run time: the back office reads the table it writes.
"""

import math
import sys
import unicodedata

src, out = sys.argv[1], sys.argv[2]

# The projection of scripts/za-provinces.py (W 600, centred on latitude -29).
W = 600
lat0 = math.radians(-29)
k = math.cos(lat0)
minx, maxx, miny, maxy = 16.3, 33.0, -35.0, -22.0
s = W / ((maxx - minx) * k)


def pt(lon, lat):
    return ((lon - minx) * k * s, (maxy - lat) * s)


# GeoNames' first-level codes for South Africa, as the map and place_counts name the provinces.
PROVINCES = {
    '02': 'KwaZulu-Natal',
    '03': 'Free State',
    '05': 'Eastern Cape',
    '06': 'Gauteng',
    '07': 'Mpumalanga',
    '08': 'Northern Cape',
    '09': 'Limpopo',
    '10': 'North West',
    '11': 'Western Cape',
}
ORDER = sorted(PROVINCES.values())

# Which of two places with the same name in one province is meant when there's no city to go by:
# the capital, then district and local seats, then towns, then suburbs and other places.
RANK = {'PPLC': 0, 'PPLA': 0, 'PPLA2': 1, 'PPLA3': 1, 'PPL': 2, 'PPLX': 3}


def norm(name):
    t = unicodedata.normalize('NFKD', name)
    t = ''.join(c for c in t if not unicodedata.combining(c)).lower()
    t = t.replace("'", '').replace('\u2019', '')
    return ' '.join(''.join(c if c.isalnum() else ' ' for c in t).split())


rows = []
for line in open(src, encoding='utf-8'):
    f = line.rstrip('\n').split('\t')
    if len(f) < 15 or f[6] != 'P' or f[10] not in PROVINCES:
        continue
    name = norm(f[1])
    if not name or '\t' in name or '|' in name:
        continue
    x, y = pt(float(f[5]), float(f[4]))
    if not (0 <= x <= W and 0 <= y <= (maxy - miny) * s):
        continue
    rank = RANK.get(f[7], 4)
    pop = int(f[14] or 0)
    rows.append((ORDER.index(PROVINCES[f[10]]), name, rank, -pop, round(x), round(y)))
    ascii_name = norm(f[2])
    if ascii_name and ascii_name != name:
        rows.append((ORDER.index(PROVINCES[f[10]]), ascii_name, rank, -pop, round(x), round(y)))

rows.sort()
seen = set()
lines = []
for p, name, _r, _pop, x, y in rows:
    key = (p, name, x, y)
    if key in seen:
        continue
    seen.add(key)
    lines.append(f'{p}|{name}|{x}|{y}')

with open(out, 'w', encoding='utf-8') as o:
    o.write("// South Africa's towns and suburbs for the map points (impact reporting IR-35, IR-7b2b2).\n")
    o.write('// Made by scripts/za-places.py from the GeoNames ZA extract (CC BY 4.0, geonames.org):\n')
    o.write("// every populated place with its province and centre on the province map's own viewBox,\n")
    o.write('// rounded to a whole map pixel (about 3 km). Names are lower case without accents or\n')
    o.write('// punctuation. A line is province|name|x|y, the province an index into ZA_PLACE_PROVINCES;\n')
    o.write('// places with one name in one province come in the order to choose them without a city.\n')
    o.write('export const ZA_PLACES_CREDIT = \'Places: GeoNames (geonames.org), CC BY 4.0\';\n\n')
    o.write('export const ZA_PLACE_PROVINCES: readonly string[] = [\n')
    o.write(',\n'.join(f"  '{n}'" for n in ORDER))
    o.write('\n];\n\n')
    o.write('export const ZA_PLACES = `\n')
    o.write('\n'.join(lines))
    o.write('\n`;\n')
print(len(lines), 'places')
