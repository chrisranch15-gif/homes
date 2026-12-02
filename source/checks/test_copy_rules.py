"""Fixtures for the copy rules (review round 1 of homes#6): each line must or must not trip its rule. Run: python3 source/checks/test_copy_rules.py"""
import subprocess, sys, os
CHECK = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'copy_check.py')
cases = [  # (text, kind, rule id, should it trip?)
    ('No automated texts, never shared or sold.', 'print', 'ai-credit', False),
    ('Never automated, always personal.', 'print', 'ai-credit', False),
    ('Our automated system sends you updates.', 'print', 'ai-credit', True),
    ('No automated texts, but our automated system follows up.', 'print', 'ai-credit', True),
    ('This was written with AI.', 'client', 'ai-credit', True),
    ('Built by our system overnight.', 'client', 'ai-credit', True),
    ('Tehaleh has great schools.', 'print', 'fair-housing', True),
    ('It is a safe neighborhood.', 'print', 'fair-housing', True),
    ('Perfect for families.', 'print', 'fair-housing', True),
    ('Testville suits people who want quiet.', 'print', 'fair-housing', True),
    ('Trails connect across the community.', 'print', 'fair-housing', False),
    ('Hi Christian, thanks for the update.', 'client', 'fair-housing', False),
    # page words kept in a JSON file whose built page carries the disclosure (papercut 2026-11-25, seen again 4 times)
    ('A quiet street with trails out back.', 'print', 'kw-disclosure', True),
    ('A quiet street with trails out back.', 'page', 'kw-disclosure', False),
    ('Tehaleh has great schools.', 'page', 'fair-housing', True),
    ('Our automated system sends you updates.', 'page', 'ai-credit', True),
    ('Chris Ranch · Keller Williams Realty Puget Sound', 'print', 'kw-disclosure', False),
    # a misspelled kind must never pass silently
    ('Tehaleh has great schools.', 'prnt', 'unknown-kind', True),
]
bad = 0
for text, kind, rule, trips in cases:
    out = subprocess.run([sys.executable, CHECK, '--kind', kind, '-'], input=text, capture_output=True, text=True).stdout
    hit = (rule + ':') in out
    if hit != trips: bad += 1; print('FAIL', repr(text), rule, 'should' + ('' if trips else ' not'), 'trip')
print(('FAILED: %d' % bad) if bad else 'PASS: copy rule fixtures (%d cases)' % len(cases))
sys.exit(1 if bad else 0)
