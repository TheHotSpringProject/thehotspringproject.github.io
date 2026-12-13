"""Build data/access.json (what the app loads) from data/access_raw.json (OpenStreetMap) and data/access_sources.json
(Forest Service records), plus data/recreation.json and the land field in data/springs.json.
  a  {index: [reach, road_m, flags]}
       reach  R = roadside (within 150 m of a road a car can use), W = short walk (150 m - 1 km), H = hike (1 - 5 km),
              B = backcountry (no road within 5 km)
       flags  p = nearest road is private or closed to vehicles, u = unpaved, 4 = rough / 4WD, t = mapped trail within 300 m,
              x = OpenStreetMap marks the spring or grounds within 300 m as private / no access, $ = fee marked in OpenStreetMap
  n  {index: [note, [[source name, url], ...]]}  short access note for soaking spots, written from the public records
Distances are straight lines from the spring to the nearest mapped road, not the walking distance."""
import json, re

S = json.load(open('data/springs.json'))['springs']
RAW = json.load(open('data/access_raw.json'))
try: SRC = json.load(open('data/access_sources.json'))
except FileNotFoundError: SRC = {}
REC = json.load(open('data/recreation.json'))['r']

def reach(d):
    if d is None: return 'B'
    return 'R' if d <= 150 else 'W' if d <= 1000 else 'H' if d <= 5000 else 'B'

A = {}
for k, v in RAW.items():
    if v.get('pending'): continue
    r = v.get('r'); fl = ''
    if r: fl += ''.join(c for c in 'pu4' if c in r[2])
    if v.get('t') and v['t'][0] <= 300: fl += 't'
    for kind, dm, tg in v.get('near') or []:
        if tg.get('access') in ('private', 'no') and kind not in ('gate', 'lift_gate', 'bollard') and 'x' not in fl: fl += 'x'
        if tg.get('fee') == 'yes' and '$' not in fl: fl += '$'
    A[k] = [reach(r[0] if r else None), r[0] if r else None, fl]

def sentence(s, n=170):
    """first sentence or two of a public-agency field, trimmed"""
    s = re.sub(r'\s+', ' ', s or '').strip()
    if not s or s.lower() in ('none', 'n/a', 'na', 'no', '-'): return ''
    out = ''
    for part in re.split(r'(?<=[.!?])\s+', s):
        if len(out) + len(part) > n and out: break
        out = (out + ' ' + part).strip()
    return out[:n].rstrip(' ,;') + ('' if out[-1:] in '.!?' else '.')

FEE_FREE = re.compile(r'\b(no fee|free|no charge|there is no fee|none)\b', re.I)
N = {}
for i, r in enumerate(S):
    if r[2] is None: continue
    rec = REC.get(f'{r[2]:.3f},{r[3]:.3f}')
    if not rec or rec[0] not in ('W', 'D', 'P'): continue
    k = str(i); bits = []; src = []
    fs = SRC.get(k) or []
    # prefer a record whose name looks like the spring itself, else the nearest within 800 m
    hot = [x for x in fs if re.search(r'hot|warm|spring|thermal|bath|plunge', x[0] or '', re.I)]
    rec_fs = (hot or [x for x in fs if (x[1] or 9999) <= 800])[:1]
    for name, dm, url, fee, season, hours, resv, restr, status, desc in rec_fs:
        if status and status.lower() not in ('open', ''): bits.append(f'Forest Service lists {name} as {status.lower()}.')
        if fee: bits.append('No fee.' if FEE_FREE.search(fee) and len(fee) < 60 else 'Fee: ' + sentence(fee, 120))
        if season and season.lower() not in ('to', ''): bits.append('Open season: ' + season + '.')
        if resv and not re.search(r'^(none|no|n/a)', resv, re.I): bits.append('Reservations: ' + sentence(resv, 120))
        if restr: bits.append('Rules: ' + sentence(restr, 160))
        src.append([name + ' (Forest Service)', url])
    a = A.get(k)
    if a and '$' in a[2] and not any(b.startswith(('Fee', 'No fee')) for b in bits): bits.append('OpenStreetMap marks a fee here.')
    if a and 'x' in a[2]: bits.append('OpenStreetMap marks the grounds as private or no access.')
    if bits: N[k] = [' '.join(bits), src]

json.dump({'note': 'Access estimate per spring from OpenStreetMap roads, trails and access tags (ODbL, (c) OpenStreetMap contributors), '
                   'USDA Forest Service recreation records, and land ownership from PAD-US. Distances are straight lines to the nearest mapped road.',
           'a': A, 'n': N}, open('data/access.json', 'w'), separators=(',', ':'), ensure_ascii=False)
from collections import Counter
print('springs with access estimate:', len(A), Counter(v[0] for v in A.values()), '| notes:', len(N))
