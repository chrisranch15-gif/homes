"""An unchanged social set keeps its 'made' time across ships; a changed one gets the new time. Run by ship.sh."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'marketing'))
from social_made import stable_made
posts = [{'id': 'ig', 'caption': 'A'}]
prev = [{'key': '10459', 'event': 'listed', 'made': '2026-11-29T20:57:56-08:00', 'posts': posts}]
bad = 0
for name, got, want in [
    ('unchanged keeps its time', stable_made(prev, '10459', 'listed', [{'id': 'ig', 'caption': 'A'}], '2026-11-30T22:14:53-08:00'), '2026-11-29T20:57:56-08:00'),
    ('changed copy gets the new time', stable_made(prev, '10459', 'listed', [{'id': 'ig', 'caption': 'B'}], '2026-12-02T10:00:00-08:00'), '2026-12-02T10:00:00-08:00'),
    ('a new set gets its time', stable_made(prev, '13157', 'listed', posts, '2026-12-02T10:00:00-08:00'), '2026-12-02T10:00:00-08:00'),
    ('no earlier build', stable_made([], '10459', 'listed', posts, 'x'), 'x')]:
    if got != want: bad += 1; print('FAIL', name, got)
print(('FAILED: %d' % bad) if bad else 'PASS: social sets keep their made time')
sys.exit(1 if bad else 0)
