#!/bin/bash
# Ship The Office and The Desk everywhere at once, so every copy always matches.
#   1. homes.ranchpnw.com/office          (this repo, office/index.html)
#   2. office.ranchpnw.com + /desk         (repo chrisranch15-gif/office: the licensable copy)
#   3. Chris's private claude.ai copies    (Office artifact ba66a063…, Desk artifact 6a12fcfd…)
# Usage: bash source/office/ship.sh [path to office repo clone]
# Then: commit + push both repos, and publish /home/claude/hub/index.html and
# /home/claude/app/index.html to the two claude.ai artifacts (the script prints the reminder).
set -e
HOMES=$(cd "$(dirname "$0")/../.." && pwd)
OFFICE=${1:-/home/claude/office}
DESK_URL=https://claude.ai/artifact/E6iKnuAbJ77ML5sArMqhEq
[ -d "$OFFICE/.git" ] || { echo "Clone chrisranch15-gif/office to $OFFICE first"; exit 1; }
# Fresh cloud computers start empty: install what the builders need first (source/requirements.txt)
pip install -q --break-system-packages -r "$HOMES/source/requirements.txt" 2>/dev/null || pip install -q -r "$HOMES/source/requirements.txt"

# Marketing assets + Sites gallery data (thumbnails, ASSETS for the Desk, sites.json for the Office)
# Link preview image (photos/og-<key>.jpg) for every listing page that doesn't have one yet
for J in "$HOMES"/source/listings/*.json; do K=$(basename "$J" .json); [ -f "$HOMES/photos/og-$K.jpg" ] || python3 "$HOMES/source/marketing/pieces.py" "$K" og; done
# Launch pieces in all three looks: rebuilt when a listing's piece facts or the templates change
for J in "$HOMES"/source/marketing/pieces/*.json; do K=$(basename "$J" .json); M="$HOMES/marketing/$K/pieces.json"
  if [ ! -f "$M" ] || [ "$J" -nt "$M" ] || [ "$HOMES/source/marketing/pieces.py" -nt "$M" ]; then python3 "$HOMES/source/marketing/pieces.py" "$K"; fi; done
# Social posts (designer: social.py; copy: source/marketing/social/<key>-<event>.json), rebuilt when the copy or the design changes
for J in "$HOMES"/source/marketing/social/*-*.json; do B=$(basename "$J" .json); K=${B%%-*}; EV=${B#*-}; M="$HOMES/marketing/$K/social-$EV.json"
  if [ ! -f "$M" ] || [ "$J" -nt "$M" ] || [ "$HOMES/source/marketing/social.py" -nt "$M" ]; then python3 "$HOMES/source/marketing/social.py" "$K" "$EV" all; fi; done
# Every caption and slide passes the copy checker (source/checks/copy_rules.json) before it can ship
(cd "$HOMES" && python3 source/checks/private_paths.py) || { echo "NOT SHIPPING: a private page is in the public repo"; exit 1; }
python3 "$HOMES/source/checks/test_private_paths.py" || { echo "NOT SHIPPING: the private-pages rule's own tests failed"; exit 1; }
python3 "$HOMES/source/checks/copy_check.py" --social
python3 "$HOMES/source/checks/test_copy_rules.py" >/dev/null || { echo "NOT SHIPPING: copy rule fixtures failed"; exit 1; }
# Answer pages: every page file (and the builder's test) must pass its checks
for J in "$HOMES"/source/answers/*.json "$HOMES"/source/answers/tests/fixture.json; do if [ -f "$J" ]; then python3 "$HOMES/source/answers/build_answers.py" --check "$J" >/dev/null; fi; done
node "$HOMES/source/apps-script/test_party_mail.js" >/dev/null || { echo "NOT SHIPPING: engine mail test failed"; exit 1; }
node "$HOMES/source/checks/test_office_logic.js" || { echo "NOT SHIPPING: Office logic test failed"; exit 1; }
# Photos are in Drive (Dec 3, 2026): the states and the opening photo, then the whole flow on practice data: two listings, the gallery and
# the seller portal, tap -> ready for review -> Chris's approvals -> live / access on, one job, token and Sellers row per home, Blocked and
# Retry, signed-out gallery, closed portal, the standard gallery template, both links in the Office and Desk after a reload at phone size
node "$HOMES/source/checks/test_preview_status.js" || { echo "NOT SHIPPING: photo preview status test failed"; exit 1; }
node "$HOMES/source/practice/preview_race_check.js" || { echo "NOT SHIPPING: the Photos-are-in-Drive race check failed (node source/practice/preview_race_check.js)"; exit 1; }
node "$HOMES/source/practice/privacy_gate_check.js" || { echo "NOT SHIPPING: the privacy gate check failed (node source/practice/privacy_gate_check.js)"; exit 1; }
node "$HOMES/source/practice/preview_check.js" || { echo "NOT SHIPPING: the Photos-are-in-Drive release check failed (node source/practice/preview_check.js)"; exit 1; }
python3 "$HOMES/source/checks/test_print_pieces.py" || { echo "NOT SHIPPING: a printed sheet has no brokerage disclosure"; exit 1; }
python3 "$HOMES/source/checks/test_ship_order.py" || { echo "NOT SHIPPING: ship.sh would change the repos before its checks"; exit 1; }
python3 "$HOMES/source/checks/test_social_made.py" >/dev/null || { echo "NOT SHIPPING: social set times test failed"; exit 1; }
python3 "$HOMES/source/checks/golden_listing.py" >/dev/null 2>&1 || { echo "NOT SHIPPING: Golden Listing Test failed (python3 source/checks/golden_listing.py)"; exit 1; }
python3 "$HOMES/source/marketing/build_assets.py"
SRC=$(mktemp); python3 "$HOMES/source/office/inject_sites.py" "$HOMES/source/office/index.html" "$HOMES/source/office/sites.json" "$SRC"
# Every page is built into a staging folder first; nothing shipped is touched until every check below passes
STAGE=$(mktemp -d); trap 'rm -rf "$STAGE"' EXIT; mkdir -p "$STAGE/homes-office" "$STAGE/office/desk" "$STAGE/hub"

# Office: public copies never hold Chris's addresses
sed 's/__MY_EMAILS__/[]/' "$SRC" > "$STAGE/homes-office/index.html"
# Private claude.ai copy keeps the CALENDARS line it already has (never committed)
if [ -f /home/claude/hub/index.html ]; then
  LINE=$(grep -m1 -E '^(const|let) CALENDARS = ' /home/claude/hub/index.html | sed 's/^const /let /' || true)
  if [ -n "$LINE" ] && [ "$LINE" != 'let CALENDARS = [];' ]; then
    python3 - "$LINE" "$SRC" "$STAGE/hub/index.html" <<'EOF'
import sys
import re
s = open(sys.argv[2]).read()
line = re.match(r"let CALENDARS = .*?;", sys.argv[1]).group(0)
s = s.replace("let CALENDARS = __MY_EMAILS__;", line, 1)
assert '__MY_EMAILS__' not in s
open(sys.argv[3], 'w').write(s)
EOF
  else echo "Note: private Office copy needs Chris's CALENDARS line; left unchanged."; fi
fi

# Desk copy on office.ranchpnw.com gets the gallery thumbnails
mkdir -p "$OFFICE/desk/marketing" && mkdir -p "$OFFICE/desk/marketing/thumbs" && cp -r "$HOMES/marketing/thumbs/." "$OFFICE/desk/marketing/thumbs/"

# Desk: tests must pass, then build for claude.ai and for office.ranchpnw.com/desk
rm -rf /home/claude/app && mkdir -p /home/claude/app && cp -r "$HOMES/source/app/." /home/claude/app/
cd /home/claude/app
node -e "const LC=require('./src/engine.js');const T=require('./src/tests.js');const r=T.run(LC);const f=r.filter(x=>!x.pass);console.log((r.length-f.length)+'/'+r.length+' tests');if(f.length){console.log(f);process.exit(1)}"
python3 build.py "$DESK_URL" >/dev/null
ln -sfn "$OFFICE/desk/photos" photos; ln -sfn "$OFFICE/desk/thumbs" thumbs
mkdir -p "$OFFICE/desk/photos" "$OFFICE/desk/thumbs"; ln -sfn "$OFFICE/desk/photos" "$STAGE/office/desk/photos"; ln -sfn "$OFFICE/desk/thumbs" "$STAGE/office/desk/thumbs"
python3 build_office.py "$STAGE/office"   # the Desk's index.html lands in staging; new photos and thumbnails go straight to the office repo (only ever added)

# Every built page must parse: a broken script means a blank Office or Desk (caught Nov 30, 2026)
for f in "$STAGE/hub/index.html" /home/claude/app/index.html "$STAGE/homes-office/index.html" "$STAGE/office/desk/index.html"; do
  [ -f "$f" ] || continue
  python3 -c "import re,sys;h=open(sys.argv[1]).read();open('/tmp/_ship.js','w').write(chr(10).join(re.findall(r'<script(?: type=.module.)?>([\s\S]*?)</script>',h)))" "$f"
  node --check /tmp/_ship.js || { echo "SCRIPT ERROR in $f: not shipping"; exit 1; }
done
node -e "new Function(require('fs').readFileSync('$HOMES/source/apps-script/Code.gs','utf8'))" || { echo "SCRIPT ERROR in Code.gs"; exit 1; }
# Open the built Office and Desk in a real browser: a page that errors or comes up blank never ships
OPEN=(/home/claude/app/index.html "$STAGE/homes-office/index.html"); [ -f "$STAGE/hub/index.html" ] && OPEN+=("$STAGE/hub/index.html")
python3 "$HOMES/source/checks/open_check.py" "${OPEN[@]}" || { echo "NOT SHIPPING: a page did not open (the Office and Desk pages were not changed)"; exit 1; }

# Every check passed: now, and only now, put the built pages in place
cp "$STAGE/homes-office/index.html" "$HOMES/office/index.html"
cp "$STAGE/homes-office/index.html" "$OFFICE/index.html"
cp "$STAGE/office/desk/index.html" "$OFFICE/desk/index.html"
[ -f "$STAGE/hub/index.html" ] && cp "$STAGE/hub/index.html" /home/claude/hub/index.html
cp "$HOMES/source/office/thumb.jpg" "$HOMES/office/thumb.jpg"; cp "$HOMES/source/office/thumb.jpg" "$OFFICE/thumb.jpg"; cp "$HOMES/source/office/thumb.jpg" /home/claude/hub/thumb.jpg 2>/dev/null || true
rm -rf "$STAGE"
echo "Built. Publish both artifacts WITH thumbnails (Office: marketing/thumbs/site-*.jpg and guide-*.jpg; Desk: marketing/thumbs/<listing>*). Now: commit + push homes and office; publish /home/claude/hub/index.html → Office artifact ba66a063-8ba8-459c-8002-fc0ce149443d and /home/claude/app/index.html → Desk artifact 6a12fcfd-7e65-4e8d-8acd-573532aab862."
