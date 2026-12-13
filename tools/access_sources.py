"""Public-agency access details for the soaking spots (known or possible) in data/recreation.json.
Source: USDA Forest Service Recreation Opportunities (EDW_RecreationOpportunities_01, public domain), the same records shown on
fs.usda.gov and recreation.gov: fees, open season, reservations, restrictions, open/closed status and a link.
Writes data/access_sources.json: {index: [[name, dist_m, url, fee, season, hours, reservation, restrictions, status, description], ...]}"""
import html, json, math, re, sys, time, urllib.parse, urllib.request
sys.stdout.reconfigure(line_buffering=True)
UA = {'User-Agent': 'hotsprings-map/1.0 (https://thehotspringproject.github.io/)'}
URL = 'https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RecreationOpportunities_01/MapServer/0/query'
F = 'RECAREANAME,RECAREAURL,FEEDESCRIPTION,OPEN_SEASON_START,OPEN_SEASON_END,OPERATIONAL_HOURS,RESERVATION_INFO,RESTRICTIONS,OPENSTATUS,RECAREADESCRIPTION,LATITUDE,LONGITUDE'

def text(s, n=600):
    s = html.unescape(re.sub(r'<[^>]+>', ' ', s or ''))
    return re.sub(r'\s+', ' ', s).strip()[:n]

def km(a, b, c, d):
    t = math.pi / 180; x = (c - a) * t; y = (d - b) * t
    h = math.sin(x / 2) ** 2 + math.cos(a * t) * math.cos(c * t) * math.sin(y / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))

def get(params, tries=3):
    for t in range(tries):
        try:
            u = URL + '?' + urllib.parse.urlencode(params)
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=90) as r: return json.load(r)
        except Exception as e:
            if t == tries - 1: raise
            time.sleep(4 * (t + 1))

S = json.load(open('data/springs.json'))['springs']
REC = json.load(open('data/recreation.json'))['r']
want = [(i, r[2], r[3]) for i, r in enumerate(S) if r[2] is not None and (REC.get(f'{r[2]:.3f},{r[3]:.3f}') or [''])[0] in ('W', 'D', 'P')]
print('soaking spots to look up:', len(want))
out = {}
for n, (i, la, lo) in enumerate(want):
    try:
        j = get({'geometry': f'{lo},{la}', 'geometryType': 'esriGeometryPoint', 'inSR': 4326, 'spatialRel': 'esriSpatialRelIntersects',
                 'distance': 1500, 'units': 'esriSRUnit_Meter', 'outFields': F, 'returnGeometry': 'false', 'f': 'json'})
    except Exception as e:
        print('failed', i, e); continue
    rows = []
    for f in j.get('features', []):
        a = {k.split('.')[-1].upper(): v for k, v in (f.get('attributes') or {}).items()}   # field names can come back qualified
        if n < 3: print('fields:', sorted(a)[:30])
        try: d = round(km(la, lo, float(a['LATITUDE']), float(a['LONGITUDE'])) * 1000)
        except Exception: d = None
        season = ' to '.join(x for x in (a.get('OPEN_SEASON_START'), a.get('OPEN_SEASON_END')) if x)
        rows.append([a.get('RECAREANAME'), d, a.get('RECAREAURL'), text(a.get('FEEDESCRIPTION'), 300), season, text(a.get('OPERATIONAL_HOURS'), 200),
                     text(a.get('RESERVATION_INFO'), 300), text(a.get('RESTRICTIONS'), 400), a.get('OPENSTATUS'), text(a.get('RECAREADESCRIPTION'), 900)])
    # one record per name, nearest first
    seen, keep = set(), []
    for r in sorted(rows, key=lambda r: (r[1] is None, r[1] or 0)):
        if r[0] not in seen: seen.add(r[0]); keep.append(r)
    keep = [r for r in keep if r[0]]
    if keep: out[str(i)] = keep[:4]
    if n % 50 == 0: print(f'{n}/{len(want)} with records: {len(out)}')
    time.sleep(0.3)
json.dump(out, open('data/access_sources.json', 'w'), indent=0, ensure_ascii=False)
print('springs with Forest Service records:', len(out))
