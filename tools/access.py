"""Map-based access facts for every spring in data/springs.json, from OpenStreetMap (via Overpass).
Writes data/access_raw.json: {index: {"r": [dist_m, highway, flags], "t": [dist_m, highway] | None, "near": [[kind, dist_m, tags], ...]}}
  r     nearest road a car can use (motorway .. service, plus track) within 5 km; flags: p = private/no access,
        u = unpaved, 4 = 4WD / rough track. dist_m is straight-line distance from the spring to the road.
  t     nearest trail (path, footway, bridleway, steps) within 1 km
  near  OpenStreetMap features within 300 m that carry access or fee tags (gates, private grounds, pay pools)
The script resumes: springs already in the file are skipped, and it stops after a time budget so it can be run again.
OpenStreetMap data (c) OpenStreetMap contributors, ODbL."""
import json, math, os, sys, time, urllib.parse, urllib.request
sys.stdout.reconfigure(line_buffering=True)
UA = {'User-Agent': 'hotsprings-map/1.0 (https://thehotspringproject.github.io/)'}
EPS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
       'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
OUT = 'data/access_raw.json'
BUDGET = float(os.environ.get('BUDGET_MIN', '320')) * 60
DRIVE = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|track|living_street|road|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link'
TRAIL = 'path|footway|bridleway|steps|pedestrian|cycleway'
KEEP = ('highway', 'access', 'motor_vehicle', 'vehicle', 'foot', 'surface', 'tracktype', '4wd_only', 'smoothness', 'fee',
        'barrier', 'natural', 'leisure', 'amenity', 'tourism', 'landuse', 'name', 'opening_hours', 'operator', 'seasonal')

def m_to_seg(lat, lon, a, b):
    """metres from point to segment a-b (equirectangular, fine at these distances)"""
    k = math.cos(math.radians(lat)) * 111320
    ax, ay = (a['lon'] - lon) * k, (a['lat'] - lat) * 110540
    bx, by = (b['lon'] - lon) * k, (b['lat'] - lat) * 110540
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, -(ax * dx + ay * dy) / L))
    return math.hypot(ax + t * dx, ay + t * dy)

def dist(lat, lon, e):
    if 'geometry' in e and e['geometry']:
        g = [p for p in e['geometry'] if p]
        if len(g) == 1: return m_to_seg(lat, lon, g[0], g[0])
        return min(m_to_seg(lat, lon, g[i], g[i + 1]) for i in range(len(g) - 1))
    p = e if 'lat' in e else e.get('center')
    return m_to_seg(lat, lon, p, p) if p else 1e9

def overpass(q):
    last = None
    for ep in EPS:
        for t in range(2):
            try:
                req = urllib.request.Request(ep, data=urllib.parse.urlencode({'data': q}).encode(), headers=UA)
                with urllib.request.urlopen(req, timeout=200) as r: return json.load(r)['elements']
            except Exception as e:
                last = e; time.sleep(4 * (t + 1))
    raise last

def query(batch, radius, kinds, extra=True):
    parts = []
    for i, la, lo in batch:
        parts.append(f'way(around:{radius},{la},{lo})["highway"~"^({kinds})$"];')
        if extra: parts.append(f'nwr(around:300,{la},{lo})[~"^(access|fee)$"~"."];')
    return '[out:json][timeout:180];(' + ''.join(parts) + ');out tags geom qt;'

def slim(e): return {k: v for k, v in (e.get('tags') or {}).items() if k in KEEP}

def assess(la, lo, els, near_too=True):
    road = trail = None; near = []
    for e in els:
        tg = e.get('tags') or {}; d = dist(la, lo, e); hw = tg.get('highway', '')
        if hw and any(hw == k for k in DRIVE.split('|')):
            fl = ''
            if tg.get('access') in ('private', 'no') or tg.get('motor_vehicle') in ('private', 'no') or tg.get('vehicle') in ('private', 'no'): fl += 'p'
            if tg.get('surface') in ('unpaved', 'gravel', 'dirt', 'ground', 'compacted', 'fine_gravel', 'grass', 'sand', 'earth', 'mud') or hw == 'track': fl += 'u'
            if tg.get('4wd_only') == 'yes' or tg.get('tracktype') in ('grade4', 'grade5') or tg.get('smoothness') in ('very_bad', 'horrible', 'very_horrible', 'impassable'): fl += '4'
            if road is None or d < road[0]: road = [round(d), hw, fl]
        elif hw and any(hw == k for k in TRAIL.split('|')):
            if tg.get('access') in ('private', 'no') or tg.get('foot') in ('private', 'no'): continue
            if trail is None or d < trail[0]: trail = [round(d), hw]
        if near_too and d <= 300 and (tg.get('access') or tg.get('fee')) and not hw:
            near.append([tg.get('barrier') or tg.get('leisure') or tg.get('amenity') or tg.get('tourism') or tg.get('natural') or tg.get('landuse') or hw or e['type'], round(d), slim(e)])
    near.sort(key=lambda x: x[1])
    return road, trail, near[:6]

S = json.load(open('data/springs.json'))['springs']
done = json.load(open(OUT)) if os.path.exists(OUT) else {}
todo = [(i, r[2], r[3]) for i, r in enumerate(S) if str(i) not in done and r[2] is not None]
print('springs:', len(S), '| already done:', len(done), '| to do:', len(todo))
T0 = time.time()

def save():
    json.dump(done, open(OUT, 'w'), separators=(',', ':'), ensure_ascii=False)

# Pass 1: everything within 1 km (roads + trails + access tags), in small batches of nearby springs
todo.sort(key=lambda x: (round(x[1]), round(x[2])))
far = []
B = 12
for n in range(0, len(todo), B):
    if time.time() - T0 > BUDGET: print('time budget reached in pass 1'); break
    batch = todo[n:n + B]
    try: els = overpass(query(batch, 1000, DRIVE + '|' + TRAIL))
    except Exception as e:
        print('batch failed', batch[0], e); continue
    for i, la, lo in batch:
        road, trail, near = assess(la, lo, els)
        rec = {'r': road, 't': trail, 'near': near}
        if road is None: far.append((i, la, lo)); rec['pending'] = 1
        done[str(i)] = rec
    if n // B % 20 == 0: print(f'pass 1: {n + len(batch)}/{len(todo)}  {int(time.time() - T0)}s'); save()
save()

# Pass 2: no road within 1 km -> look out to 5 km for drivable roads only
far += [(int(k), S[int(k)][2], S[int(k)][3]) for k, v in done.items() if v.get('pending') and (int(k), S[int(k)][2], S[int(k)][3]) not in far]
print('pass 2 (no road within 1 km):', len(far))
B = 6
for n in range(0, len(far), B):
    if time.time() - T0 > BUDGET: print('time budget reached in pass 2'); break
    batch = far[n:n + B]
    try: els = overpass(query(batch, 5000, DRIVE, extra=False))
    except Exception as e:
        print('batch failed', batch[0], e); continue
    for i, la, lo in batch:
        road, _, _ = assess(la, lo, els, near_too=False)
        rec = done[str(i)]; rec['r'] = road; rec.pop('pending', None)
    if n // B % 20 == 0: print(f'pass 2: {n + len(batch)}/{len(far)}'); save()
save()
left = sum(1 for v in done.values() if v.get('pending')) + (len(S) - len(done))
print('done:', len(done), '| still to do:', left)
