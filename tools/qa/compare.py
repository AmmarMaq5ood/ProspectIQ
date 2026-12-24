"""Compare two audit sweeps: python compare.py <before report-local.json> <after report-local.json>"""
import json, sys

a = json.load(open(sys.argv[1], encoding='utf-8'))
b = json.load(open(sys.argv[2], encoding='utf-8'))


def totals(d):
    t = {'screens': 0, 'overflowing': 0, 'overflow_px_max': 0, 'anchorsNoHref': 0, 'clickableNonControls': 0, 'contrast_fail_entries': 0,
         'screens_with_contrast_fail': 0, 'unlabelled': 0, 'unnamed': 0, 'clippedText': 0}
    over = []
    for name, widths in d['pages'].items():
        for w, p in widths.items():
            if not isinstance(p, dict) or 'overflowX' not in p:
                continue
            t['screens'] += 1
            if p['overflowX'] > 0:
                t['overflowing'] += 1
                t['overflow_px_max'] = max(t['overflow_px_max'], p['overflowX'])
                over.append(f"{name}@{w}: {p['overflowX']}px")
            t['anchorsNoHref'] += p.get('anchorsNoHref', 0)
            t['clickableNonControls'] += p.get('clickableNonControlsCount', 0)
            c = p.get('contrast', [])
            t['contrast_fail_entries'] += len(c)
            t['screens_with_contrast_fail'] += 1 if c else 0
            t['unlabelled'] += p.get('unlabelledCount', 0)
            t['unnamed'] += p.get('unnamedCount', 0)
            t['clippedText'] += len(p.get('clippedText', []))
    return t, over


ta, oa = totals(a)
tb, ob = totals(b)
print(f"{'measure':32} {'before':>8} {'after':>8}")
for k in ta:
    print(f"{k:32} {ta[k]:>8} {tb[k]:>8}")
print('\noverflow before:', '; '.join(oa) or 'none')
print('overflow after: ', '; '.join(ob) or 'none')
ea = [e for e in a.get('pageErrors', []) if '401' not in e and '402' not in e]
eb = [e for e in b.get('pageErrors', []) if '401' not in e and '402' not in e]
print(f"\npage errors (other than the expected 401/402): before {len(ea)}, after {len(eb)}")
for e in eb[:12]:
    print('  ', e[:220])
# contrast: what is still failing, grouped
left = {}
for name, widths in b['pages'].items():
    for w, p in widths.items():
        if isinstance(p, dict):
            for c in p.get('contrast', []):
                key = json.dumps(c)[:150] if not isinstance(c, str) else c[:150]
                left[key] = left.get(key, 0) + 1
print('\ncontrast entries still listed (top 12):')
for k, n in sorted(left.items(), key=lambda x: -x[1])[:12]:
    print(f'  {n:>3}× {k}')
missing = sorted(set(a['pages']) - set(b['pages']))
print('\nscreens in before but not after:', missing or 'none')
