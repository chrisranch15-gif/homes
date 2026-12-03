"""Printed pieces carry the brokerage disclosure (CLAUDE.md rule 7). Builds each letter-size sheet from test data
and runs the copy checker's print rules on its text. Run by ship.sh. Usage: python3 source/checks/test_print_pieces.py"""
import os, re, sys, html
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'marketing')); sys.path.insert(0, HERE)
import pieces, copy_check

d = {'address': '100 Test Ave', 'key': 'test', 'upgrades': [['New roof', '2024'], ['Quartz counters', '']],
     'costs': [['Taxes', '$1'], ['HOA', '$2']]}
bad = 0
for look, L in pieces.LOOKS.items():
    # the shared sheet (upgrades, costs and every other information sheet use it), then the upgrades sheet as built
    pages = [('sheet', pieces.sheet(L, d, 'Eyebrow', 'Title', [('a', 'b')]))] + [('upgrades', p) for p in (pieces.upgrades_sheet(L, d) or [])]
    for name, page in pages:
        text = html.unescape(re.sub(r'<[^>]+>', ' ', page))
        miss = [i for i in copy_check.check(text, 'print') if i[1] == 'kw-disclosure']
        if miss: bad += 1; print(f'FAIL {look} {name}: no brokerage disclosure on the printed sheet')
print(('FAILED: %d' % bad) if bad else 'PASS: printed sheets carry the brokerage disclosure')
sys.exit(1 if bad else 0)
