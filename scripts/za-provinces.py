import json, math, sys
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src))
W = 600; lat0 = math.radians(-29); k = math.cos(lat0)
minx, maxx, miny, maxy = 16.3, 33.0, -35.0, -22.0
s = W / ((maxx - minx) * k)
H = round((maxy - miny) * s)
def pt(lon, lat): return ((lon - minx) * k * s, (maxy - lat) * s)
def dp(pts, tol):
    if len(pts) < 3: return pts
    a, b = pts[0], pts[-1]; dx, dy = b[0]-a[0], b[1]-a[1]; L = math.hypot(dx, dy) or 1e-9
    i, dm = 0, -1
    for j in range(1, len(pts)-1):
        p = pts[j]; dd = abs(dy*(p[0]-a[0]) - dx*(p[1]-a[1])) / L
        if dd > dm: i, dm = j, dd
    if dm > tol: return dp(pts[:i+1], tol)[:-1] + dp(pts[i:], tol)
    return [a, b]
codes = {'ZA-EC':'Eastern Cape','ZA-FS':'Free State','ZA-GT':'Gauteng','ZA-NL':'KwaZulu-Natal','ZA-LP':'Limpopo','ZA-MP':'Mpumalanga','ZA-NW':'North West','ZA-NC':'Northern Cape','ZA-WC':'Western Cape'}
res = []
for f in d['features']:
    p = f['properties']
    if p.get('iso_a2') != 'ZA': continue
    g = f['geometry']; polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    parts = []
    for poly in polys:
        ring = poly[0]
        if min(c[1] for c in ring) < -40: continue  # Prince Edward Islands, off the map
        q = [pt(*c) for c in ring]
        m = len(q) // 2
        q = dp(q[:m+1], 0.8)[:-1] + dp(q[m:], 0.8)
        if len(q) < 4: continue
        parts.append('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in q[:-1]) + 'Z')
    res.append((p['iso_3166_2'], codes[p['iso_3166_2']], ''.join(parts)))
res.sort(key=lambda r: r[1])
with open(out, 'w') as o:
    o.write("// South Africa's nine provinces as SVG paths for the place map (impact reporting IR-35, IR-7b2b).\n")
    o.write("// Made by scripts/za-provinces.py from Natural Earth 1:10m admin-1 states and provinces (public domain,\n")
    o.write("// naturalearthdata.com), simplified to about a pixel; the Prince Edward Islands are left off. No words.\n")
    o.write(f"export const ZA_VIEWBOX = '0 0 {W} {H}';\n\n")
    o.write("export interface ProvinceShape {\n  code: string;\n  /** The name as Cloudflare and place_counts give the region. */\n  name: string;\n  d: string;\n}\n\n")
    o.write("export const ZA_PROVINCES: readonly ProvinceShape[] = [\n")
    for c, n, path in res: o.write(f"  {{ code: '{c}', name: '{n}', d: '{path}' }},\n")
    o.write("];\n")
print(H, sum(len(r[2]) for r in res))
