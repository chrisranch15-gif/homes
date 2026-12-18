"""Open each built page in a real (headless) browser before it ships. Refuses the ship if a page
throws an error while starting, or comes up blank. A code check alone passed the Dec 1 blank Office;
this is the check that would have caught it. Usage: python3 open_check.py <file.html> ..."""
import os, sys, shutil
from playwright.sync_api import sync_playwright
chrome = shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chromium-browser')
bad = 0
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': chrome} if chrome else {}))
    for f in sys.argv[1:]:
        pg = b.new_page(viewport={'width': 390, 'height': 844}); errs = []
        if os.environ.get('RANCH_OFFLINE_CHECK') == '1':
            pg.route('http://**/*', lambda route: route.abort())
            pg.route('https://**/*', lambda route: route.abort())
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('file://' + f); pg.wait_for_timeout(2000)
        words = len(pg.inner_text('body').split())
        if errs or words < 20:
            bad += 1; print('PAGE BROKEN:', f, '·', 'blank' if words < 20 else '', '·'.join(errs[:3]))
        else: print('opens fine:', f.split('/')[-2] + '/' + f.split('/')[-1], f'({words} words on screen)')
        pg.close()
    b.close()
sys.exit(1 if bad else 0)
