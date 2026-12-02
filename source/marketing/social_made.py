"""When a social set was made: the time its copy last changed. build_assets.py reads it from git, but a fresh or rewritten
history can give a newer time for copy that never changed (Dec 2, 2026: a ship moved five listed sets from Nov 29 to Nov 30
with no change to their words), and the Office keys its cards on it. So an unchanged set keeps the time it already had."""

def stable_made(prev_sets, key, event, posts, made):
    """prev_sets: the SOCIAL list from the last build. Keep its 'made' when this set's posts are exactly the same."""
    for s in prev_sets or []:
        if s.get('key') == key and s.get('event') == event and s.get('made') and s.get('posts') == posts:
            return s['made']
    return made
