// The sellers' photo preview status (source/app/src/preview.js), the one function the Office and the Desk both show.
// Fast and offline; run by ship.sh before the full practice run (source/practice/preview_check.js).
// Usage: node source/checks/test_preview_status.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const PK = require('../app/src/preview.js'), REPO_ROOT = path.join(__dirname, '..', '..');
const gs = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');
const fails = [];
const check = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(name + ': got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want)); };

// 1. The page writes rows the engine reads: same headers, same street identity, same folder-link rule
const ctx = {}; vm.createContext(ctx);
vm.runInContext(/const PREVIEW_HEADERS = [^\n]+/.exec(gs)[0].replace('const ', 'var ') + ';' + /function homeKey_\(s\) \{[^\n]+/.exec(gs)[0] + /function folderId_\(s\) \{[\s\S]*?\n\}/.exec(gs)[0]
  + /function streetKey_\(s\) \{[\s\S]*?\n\}/.exec(gs)[0], ctx);
check('headers match the engine', PK.HEADERS, ctx.PREVIEW_HEADERS);
['239 S 301st St', '239 South 301st Street, Federal Way', '4242 Practice Ln E', '19917 145th St E', '  12 Main', 'no number'].forEach(a => check('home key ' + a, PK.hk(a), ctx.homeKey_(a)));
const UNITS = ['1200 Main St Unit 4', '1200 Main St #5', '1200 Main Street, Unit 4, Tacoma', '1200 Main St, Apt 6', '1200 Main St', '1200 Maple St', '239 South 301st Street, Federal Way', '239 S 301st St', 'no number'];
UNITS.forEach(a => check('street key ' + a, PK.sk(a), ctx.streetKey_(a)));
check('two units of one building share the short key but not the street key', [PK.hk(UNITS[0]) === PK.hk(UNITS[1]), PK.sk(UNITS[0]) === PK.sk(UNITS[1]), PK.sk(UNITS[0]) === PK.sk(UNITS[2]), PK.sk(UNITS[3]) === PK.sk(UNITS[4])], [true, false, true, false]);
check('same house number, another street: never the same home', PK.sk(UNITS[4]) === PK.sk(UNITS[5]), false);
check('one spelling: South/Street = S/St', PK.sk(UNITS[6]), PK.sk(UNITS[7]));
['https://drive.google.com/drive/folders/1HgcMTWlStu4pKLbhV0X3GwEua28LxZJ0?usp=sharing', 'https://drive.google.com/open?id=1HgcMTWlStu4pKLbhV0X3GwEua28LxZJ0', '1HgcMTWlStu4pKLbhV0X3GwEua28LxZJ0', 'https://example.com/x', 'short', '']
  .forEach(u => check('folder link ' + u, PK.folderId(u), ctx.folderId_(u)));
check('a folder link gives its id', PK.folderId('https://drive.google.com/drive/u/0/folders/1HgcMTWlStu4pKLbhV0X3GwEua28LxZJ0'), '1HgcMTWlStu4pKLbhV0X3GwEua28LxZJ0');

// 1b. What counts as a floor plan (by file name, or a folder named like one): a photo of a floor, or a "Main Floor" folder, is not one
const FRX = eval(/const FLOOR_RX = (\/[^\n]+?\/i);/.exec(gs)[1]);
[['Floor plan 1.pdf', true], ['floorplans', true], ['Floor plans', true], ['FLOOR-PLAN.jpg', true], ['Plans', true], ['239_FP.jpg', true], ['site plan.png', true],
 ['hardwood-floor.jpg', false], ['Main Floor', false], ['Upper floor 2.jpg', false], ['Explanation.pdf', false], ['Planter box.jpg', false], ['12-239 S 301st St 012.jpg', false]]
  .forEach(([n, want]) => check('floor plan? ' + n, FRX.test(n), want));

// 2. Each state reads honestly from the one job row
const LH = ['Address', 'City', 'Price', 'Status', 'Sellers', 'Page', 'Desk', 'Portal code', 'Listed', 'Photo', 'Photos folder', 'Floor plan required', 'Gallery', 'Listing ID'];
const LID = 'L-TEST239AAA', F = 'FIX239drive00folder', A = '239 S 301st St', K = PK.keyOf(LID, F), at = Date.UTC(2026, 11, 3, 22, 5);   // 2:05 PM Pacific
const list = (folder, req, prev) => [LH, ['239 S 301st St', 'Federal Way', '', 'Preparing', '', '', '', '', '', '', folder || '', req ? 'Yes' : 'No', prev || '', LID]];
check('the job key is the listing id and the folder', K, 'preview|L-TEST239AAA|FIX239drive00folder');
const job = o => { const r = PK.HEADERS.map(h => o[h] != null ? String(o[h]) : ''); return [PK.HEADERS, r]; };
const FH = ['Home', 'Folder', 'Name', 'Photos', 'Floor plans', 'Other', 'Newest change', 'Steady since', 'Checked', 'Delivered', 'Looks finished', 'Unchanged since (ms)', 'Listing ID', 'Signature'];
const fold = (n, yes, ms) => [FH, [A, F, '239 delivery', n, 0, 0, '', '', '', 29, yes ? 'Yes' : 'No', ms || '', LID, '']];
const st = (l, j, f) => PK.status(l, j || [PK.HEADERS], f || [FH], A, at);
check('no folder', [st(list()).state, st(list()).text], ['none', 'No Drive folder linked']);
check('linked', [st(list(F), null, fold(29)).state, st(list(F), null, fold(29)).detail], ['linked', '239 delivery · 29 photos · No floor plan for this listing']);
check('linked + looks finished', st(list(F), null, fold(29, true, at - 31 * 60000)).suggest, 'Looks finished: 29 photos, no change in 31 min. Tap Photos are in Drive');
check('looks finished never says 0 min', /no change in 15 min/.test(st(list(F), null, fold(29, true, at)).suggest), true);
const q = st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Queued', Photos: 29, 'Floor plans': 0, Manifest: '[{}]' }));
check('queued', [q.state, q.text, q.detail, q.canRetry], ['queued', 'Queued · next check ' + PK.nextCheck(at), '29 photos · No floor plan for this listing', false]);
check('queued before the engine counted (claude.ai)', st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Queued' })).detail, 'Counting the photos in the folder');
check('building', st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Building', Photos: 29 })).text, 'Building');
const pin = (sl, i) => ({ slug: sl, id: 'd239f' + i + 'xxxxxxxx', sha256: (i + 'a').repeat(64).slice(0, 64) });
const GU = 'https://homes.ranchpnw.com/preview/239-24df63c16d.html', SLUGS = Array.from({ length: 29 }, (_, i) => String(i + 1).padStart(2, '0') + '-239-s-301st-st-0' + String(i + 1).padStart(2, '0'));
const INC = JSON.stringify(SLUGS.map(pin).filter(x => !/^(03|11)-/.test(x.slug))), HELD = JSON.stringify(SLUGS.map(pin).filter(x => /^(03|11)-/.test(x.slug))), PASSED = 'Passed · 2026-12-03 14:50 · gen 3';
const RJ = o => job(Object.assign({ Key: K, Home: A, Folder: F, State: 'Ready', Photos: 29, 'Floor plans': 0, Review: 'https://claude.ai/artifact/x', Gallery: GU, Included: INC, Held: HELD, 'Listing ID': LID, Generation: 3, 'Private check': PASSED }, o));
const ready = st(list(F), RJ({ Note: '2 held back for your OK' }));
check('ready', [ready.state, ready.text, ready.review, ready.galleryUrl, ready.detail, ready.canPublish, ready.gen, ready.id], ['ready', 'Ready for review', 'https://claude.ai/artifact/x', GU, '29 photos · No floor plan for this listing · 2 held back for your OK', true, 3, LID]);
const unchecked = st(list(F), RJ({ 'Private check': '' }));
check('ready but the privacy check hasn\'t passed: nothing to publish', [unchecked.state, unchecked.canPublish, /privacy check/.test(unchecked.detail)], ['ready', false, true]);
check('what will be shared', [ready.share.photos, ready.share.plans, ready.share.names.length, ready.share.names.includes('03'), ready.share.held, ready.share.warning, ready.share.url],
  [27, 0, 27, false, '2 photos held back for your OK (not in the gallery)', 'Anyone who receives this link can open and forward it. No sign-in.', GU]);
check('ready without its future link is not ready', st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Ready', Review: 'https://claude.ai/artifact/x' })).state, 'blocked');
const pubg = st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Publishing', Photos: 29, Review: 'r', Gallery: GU, Included: INC, Approved: 'Chris · 2026-12-03 15:04' }));
check('publishing', [pubg.state, pubg.text, pubg.canPublish, /Approved by Chris · 2026-12-03 15:04/.test(pubg.detail), !!pubg.share], ['publishing', 'Approved, publishing', false, true, true]);
const liveg = st(list(F, false, GU), job({ Key: K, Home: A, Folder: F, State: 'Live', Photos: 29, Review: 'r', Gallery: GU, Included: INC, Approved: 'Chris · 2026-12-03 15:04' }));
check('live', [liveg.state, liveg.text, liveg.live], ['live', 'Live', GU]);
check('Live without the link on the listing is not live', st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Live', Gallery: GU })).state, 'blocked');
const WHY = 'Published, but the link isn’t on the listing: another folder is linked now. Fix the listing; it links within 15 minutes';
const unl = st(list(F, false, GU), job({ Key: K, Home: A, Folder: F, State: 'Unlinked', Reason: WHY, Photos: 29, Review: 'r', Gallery: GU, Included: INC, Approved: 'Chris · 2026-12-03 15:04', 'Listing ID': LID }));
check('published but not linked: its own outcome, never Live, nothing to tap (fixing the listing links it)', [unl.state, unl.unlinked, unl.text, unl.canRetry, unl.canPublish, unl.email],
  ['blocked', true, 'Published, not linked: ' + WHY, false, false, null]);
const stray = st(list('FIX239second0folder'), [PK.HEADERS, job({ Key: K, Home: A, Folder: F, State: 'Unlinked', Reason: WHY, Gallery: GU, 'Listing ID': LID })[1]]);
check('a published, unlinked gallery for another folder stays in sight on the listing', [stray.state, /published but isn’t linked/.test(stray.detail)], ['linked', true]);
check('ready without a link is not ready', st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Ready' })).state, 'blocked');
check('a live link shows from the listing\'s Gallery cell only', [st(list(F, false, GU)).live, st(list(F)).live], [GU, '']);
const bl = st(list(F, true), job({ Key: K, Home: A, Folder: F, State: 'Blocked', Reason: 'A floor plan is required for this listing, and none is in the folder', Photos: 29, 'Floor plans': 0 }));
check('blocked', [bl.state, bl.text, bl.canRetry, bl.detail], ['blocked', 'Blocked: A floor plan is required for this listing, and none is in the folder', true, '29 photos']);
check('a floor-plan block gets no "looks finished" hint', st(list(F, true), job({ Key: K, Home: A, Folder: F, State: 'Blocked', Reason: 'A floor plan is required' }), fold(29, true, at - 3600e3)).suggest, '');
check('folder changed: the hint says Retry', /Tap Retry$/.test(st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Blocked', Reason: 'The folder changed since your tap' }), fold(29, true, at - 3600e3)).suggest), true);
check('a job for another folder is not this folder\'s status', st(list(F), job({ Key: PK.keyOf(LID, 'OLDfolder0000'), Home: A, Folder: 'OLDfolder0000', State: 'Ready', Review: 'x', Gallery: 'y' })).state, 'linked');
check('next check is :19 this hour before :19', PK.nextCheck(new Date(2026, 11, 3, 14, 5).getTime()), '2:19');
check('next check is :19 next hour from :19 on', PK.nextCheck(new Date(2026, 11, 3, 14, 19).getTime()), '3:19');
check('a removed row is not the listing', PK.listing([LH, ['239 S 301st St', '', '', 'Removed']], A), null);
// 2b. Listing identity: the Listing ID, else exactly one live row with the full street address (unit included). Two matches: refused.
{ const row = (a, id) => [a, '', '', 'Preparing', '', '', '', '', '', '', '', '', '', id];
  const LU = [LH, row('1200 Main St Unit 4', 'L-UNIT4AAAAA'), row('1200 Main St Unit 5', 'L-UNIT5AAAAA'), row('1200 Maple St', 'L-MAPLEAAAAA'), row('1200 Main St', 'L-MAINAAAAAA')];
  check('unit 4 and unit 5 are two listings', [PK.listing(LU, '1200 Main St #4')['Listing ID'], PK.listing(LU, '1200 Main St, Unit 5')['Listing ID'], PK.listing(LU, '1200 Main St')['Listing ID'], PK.listing(LU, '1200 Maple Street')['Listing ID']],
    ['L-UNIT4AAAAA', 'L-UNIT5AAAAA', 'L-MAINAAAAAA', 'L-MAPLEAAAAA']);
  check('by id, whatever the address says', PK.listing(LU, 'anything', 'L-UNIT5AAAAA').Address, '1200 Main St Unit 5');
  check('an address with no row is no listing (never the nearest one)', PK.listing(LU, '1200 Main St Unit 6'), null);
  const dup = [LH, row('239 S 301st St', 'L-AAAAAAAAAA'), row('239 South 301st Street', 'L-BBBBBBBBBB')];
  check('two live rows for one address: ambiguous, never the last one', PK.listing(dup, A).ambiguous, true);
  const amb = PK.status(dup, [PK.HEADERS], [FH], A, at);
  check('ambiguous: Blocked, nothing to tap', [amb.state, amb.canTap, amb.canPublish, amb.portal.canAccess], ['blocked', false, false, false]);
  check('ambiguous: Photos are in Drive is refused where the engine can\'t be reached', PK.request(dup, [PK.HEADERS], A, 'x'), null); }

// 3. The page's own request (claude.ai) re-uses the job's row, keeps the gallery link, and starts a new generation
const r = PK.request(list(F), RJ({ Tries: 2, Approved: 'Chris · x', 'Approved gen': 3, 'Folder name': 'n', Lease: 'W-OLD', 'Lease until': at + 6e5, 'Published gen': 2 }), A, '2026-12-03 14:09');
const rv = h => r.values[PK.HEADERS.indexOf(h)];
check('request: same row, Tries + 1, gallery link kept; a new generation; review, pins, approval, privacy check and lease cleared',
  [r.row, rv('Key'), rv('State'), rv('Tries'), rv('Manifest'), rv('Review'), rv('Gallery'), rv('Included'), rv('Held'), rv('Approved'), rv('Approved gen'), rv('Private check'), rv('Lease'), rv('Generation'), rv('Published gen'), rv('Listing ID'), rv('Portal')],
  [2, K, 'Queued', 3, '', '', GU, '', '', '', '', '', '', 4, '2', LID, 'Queued']);
check('request: refused while a publication is being pushed', !!PK.request(list(F), RJ({ State: 'Pushing' }), A, 'x').error, true);
check('request: the same words as the engine, while pushing and once its outcome is being checked', [PK.request(list(F), RJ({ State: 'Pushing', 'Lease until': Date.now() + 6e5 }), A, 'x').error, PK.request(list(F), RJ({ State: 'Pushing', 'Lease until': Date.now() - 6e5 }), A, 'x').error],
  ['Publishing right now. Tap again in a minute.', 'Checking whether the last publication went through. Tap again after the next gallery run.']);
check('request: refused for a listing with no id yet', !!PK.request([LH, list(F)[1].slice(0, 13).concat([''])], [PK.HEADERS], A, 'x').error, true);

// 3b. The portal's state: one Sellers row per home (slimmed: no emails), Access from that row only
const SH = ['Code', 'Sellers', 'Home', 'Page', 'Listed', 'Status', 'Photo day', 'Closed on', 'Emails', 'Settlement statement', 'Access'];
const sel = (code, names, mails, acc) => [SH, ['XX-OTHER0000', 'Others', '77 Other Home Rd', '77', '', '', '', '', 'o@example.invalid', '', 'On'], [code, names, A, '239', '', '', '', '', mails, '', acc]];
const slim = PK.sellerSlim(sel('PL-ABCDEFGH23', 'Pat and Lee', 'p@example.invalid', 'Off'));
check('slimmed Sellers keep no names, phone or emails', [slim[0], /@|Pat and Lee/.test(JSON.stringify(slim))], [['Code', 'Home', 'Page', 'Access', 'Ready', 'Listing ID'], false]);
// Chris's Sheet: a "Phone" column after the known ones and a codeless row that already exists. Columns go by header, so nothing shifts.
const SHP = SH.slice(0, 10).concat(['Phone', 'Access']);
const slimP = PK.sellerSlim([SHP, ['', 'Pat Practice', A, '239', '', 'Preparing', '', '', 'p@example.invalid', '', '(253) 555-0142', '']]);
check('an extra Phone column: read by header, nothing shifts, and no phone kept', slimP[1], ['', A, '239', '', 'Yes', '']);
const rawP = [SHP, ['', 'Pat Practice', A, '239', '', 'Preparing', '', '', 'p@example.invalid', '', '(253) 555-0142', '']], CT = PK.contacts(rawP);
check('the names and phone come from the raw tab, for memory only', CT, [{ id: '', home: A, names: 'Pat Practice', phone: '(253) 555-0142' }]);
const pcl = PK.status(list(F), job({ Key: K, Home: A, Folder: F, State: 'Queued', Portal: 'Queued' }), [FH], A, at, rawP, { contacts: CT }).portal;
check('a codeless row is not an open portal', [pcl.state, pcl.link, pcl.canAccess], ['queued', '', false]);
check('the sellers\' names and phone show for Chris (a tel: link)', [pcl.names, pcl.phone, pcl.tel], ['Pat Practice', '(253) 555-0142', '+12535550142']);
check('without the contacts in memory, no names or phone', [PK.status(list(F), [PK.HEADERS], [FH], A, at, rawP).portal.names, PK.status(list(F), [PK.HEADERS], [FH], A, at, rawP).portal.phone], ['', '']);
{ const SHL = SHP.concat(['Listing ID']), two = [SHL, ['', 'Unit Four', '1200 Main St Unit 4', '', '', '', '', '', 'a@example.invalid', '', '(253) 555-0101', '', ''], ['', 'Unit Five', '1200 Main St Unit 5', '', '', '', '', '', 'b@example.invalid', '', '(253) 555-0102', '', 'L-UNIT5AAAAA']];
  const LU = [LH, ['1200 Main St Unit 4', '', '', 'Preparing', '', '', '', '', '', '', '', '', '', 'L-UNIT4AAAAA'], ['1200 Main St Unit 5', '', '', 'Preparing', '', '', '', '', '', '', '', '', '', 'L-UNIT5AAAAA']];
  const p4 = PK.status(LU, [PK.HEADERS], [FH], '1200 Main St Unit 4', at, two, { contacts: PK.contacts(two) }).portal, p5 = PK.status(LU, [PK.HEADERS], [FH], '1200 Main St Unit 5', at, two, { contacts: PK.contacts(two) }).portal;
  check('two units: each sees only its own sellers', [p4.names, p4.phone, p5.names, p5.phone], ['Unit Four', '(253) 555-0101', 'Unit Five', '(253) 555-0102']);
  const twin = [SHL, ['', 'Old Sellers', A, '', '', '', '', '', 'o@example.invalid', '', '1', '', ''], ['', 'New Sellers', A, '', '', '', '', '', 'n@example.invalid', '', '2', '', '']];
  check('two unlinked Sellers rows for one address: neither is used', PK.status(list(F), [PK.HEADERS], [FH], A, at, twin, { contacts: PK.contacts(twin) }).portal.names, ''); }
check('slimmed Sellers keep row positions', slim[2][0], 'PL-ABCDEFGH23');
check('no Access column yet: every portal stays open, as the engine reads it', PK.sellerSlim([SH.slice(0, 10), ['C', 'N', A, '', '', '', '', '', 'a@b.co', '']])[1][3], 'On');
const ps = (j, s_) => PK.status(list(F), j || [PK.HEADERS], [FH], A, at, s_ || [SH]).portal;
check('portal: nothing yet', ps().state, 'none');
check('portal: queued with the tap', ps(job({ Key: K, Home: A, Folder: F, State: 'Queued', Portal: 'Queued' })).state, 'queued');
const pb = ps(job({ Key: K, Home: A, Folder: F, State: 'Queued', Portal: 'Blocked', 'Portal reason': PK.PORTAL_NEEDS }));
check('portal: blocked on names and emails', [pb.state, pb.text, pb.needsPeople, pb.canRetry], ['blocked', 'Blocked: Needs the sellers’ names and emails', true, true]);
check('portal: a row without emails is still blocked', ps(job({ Key: K, Home: A, Folder: F, State: 'Ready', Portal: 'Blocked' }), sel('PL-ABCDEFGH23', 'Pat and Lee', '', 'Off')).state, 'blocked');
const pr = ps(job({ Key: K, Home: A, Folder: F, State: 'Ready', Portal: 'Ready' }), sel('PL-ABCDEFGH23', 'Pat and Lee', 'p@example.invalid', 'Off'));
check('portal: ready for review, code shown, access off', [pr.state, pr.text, pr.canAccess, pr.link], ['ready', 'Ready for review · code PL-ABCDEFGH23', true, '']);
const pon = ps(job({ Key: K, Home: A, Folder: F, State: 'Ready', Portal: 'Ready', 'Access approved': 'Chris · 2026-12-03 15:10' }), sel('PL-ABCDEFGH23', 'Pat and Lee', 'p@example.invalid', 'On'));
check('portal: access on, the link with its code', [pon.state, pon.text, pon.link, pon.canAccess], ['on', 'Access on', 'https://homes.ranchpnw.com/sellers#code=PL-ABCDEFGH23', false]);
// 3c. The two approvals where the engine can't be reached write exactly the engine's cells, and only when ready
const ap = PK.approve(list(F), RJ({ Review: 'r' }), A, 'Chris', '2026-12-03 15:04', 3);
check('approve: the job row\'s cells, for the generation Chris saw', [ap.row, ap.cells.State, ap.cells.Approved, ap.cells['Approved gen']], [2, 'Publishing', 'Chris · 2026-12-03 15:04', 3]);
check('approve: refused unless ready for review', !!PK.approve(list(F), job({ Key: K, Home: A, Folder: F, State: 'Building', 'Listing ID': LID }), A, 'Chris', 'x', 0).error, true);
check('approve: refused for an older generation than the one on the row (re-tapped since the screen loaded)', !!PK.approve(list(F), RJ({ Generation: 4 }), A, 'Chris', 'x', 3).error, true);
check('approve: refused before the privacy check passed', !!PK.approve(list(F), RJ({ 'Private check': '' }), A, 'Chris', 'x', 3).error, true);
const ac = PK.access(sel('PL-ABCDEFGH23', 'Pat and Lee', 'p@example.invalid', 'Off'), list(F), A);
check('access: the Sellers row\'s Access cell', [ac.row, ac.col, ac.value], [3, 10, 'On']);
check('access: refused without names and emails', !!PK.access(sel('PL-ABCDEFGH23', '', '', 'Off'), list(F), A).error, true);
check('request: a new key appends, generation 1', [PK.request(list(F), [PK.HEADERS], A, 'x').row, PK.request(list(F), [PK.HEADERS], A, 'x').values[PK.HEADERS.indexOf('Generation')]], [0, 1]);
check('request: values fill every column', PK.request(list(F), [PK.HEADERS], A, 'x').values.length, PK.HEADERS.length);

// 4. The Office no longer starts the preview by itself, and has no "Start it again"
const office = fs.readFileSync(path.join(__dirname, '..', 'office', 'index.html'), 'utf8');
check('no auto-start on shoot-ready', /pvstart:|runLaunchNow\(x\.address, true\)|data-act="pvgo"|>Start it again</.test(office), false);
check('the Office reads the shared status', /PreviewKit\.status\(/.test(office) && /\/\*__PREVIEW_KIT__\*\//.test(office), true);

// 5. The builder fails closed: a held-back photo that matches no file stops the build, and it never clears a folder that isn't its own
{ const os = require('os'), { spawnSync } = require('child_process'), t = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-guard-')), files = path.join(t, 'drive'); fs.mkdirSync(files);
  fs.writeFileSync(path.join(t, 'L.json'), JSON.stringify({ address: '239 S 301st St', preview: { held: [{ photo: '11-239-s-301st-st-011', why: 'privacy' }] } }));
  const man = n => { fs.writeFileSync(path.join(files, 'f1.jpg'), 'x'); fs.writeFileSync(path.join(t, 'm.json'), JSON.stringify([{ id: 'f1', name: n, kind: 'photo' }])); };
  const run = out => spawnSync('python3', [path.join(__dirname, '..', 'public-site', 'drive_preview.py'), '--listing', path.join(t, 'L.json'), '--manifest', path.join(t, 'm.json'), '--files', files, '--out', out], { encoding: 'utf8' });
  man('239 S 301st St-11.jpg'); let b = run(path.join(t, 'site'));
  check('a renamed held-back photo stops the build', [b.status, /held-back photo/.test(b.stdout)], [5, true]);
  const mine = path.join(t, 'mine'); fs.mkdirSync(mine); fs.writeFileSync(path.join(mine, 'keep.txt'), 'Chris'); fs.writeFileSync(path.join(t, 'L.json'), JSON.stringify({ address: '239 S 301st St', preview: {} }));
  b = run(mine); check('a folder with other files is never cleared', [b.status !== 0, fs.existsSync(path.join(mine, 'keep.txt'))], [true, true]);
  b = run(path.join(REPO_ROOT, 'preview-tmp')); check('the build never goes inside the repository', [b.status, fs.existsSync(path.join(REPO_ROOT, 'preview-tmp'))], [2, false]);
  fs.rmSync(t, { recursive: true, force: true }); }

// 5b. The sellers' photo-preview email (Chris, Dec 3, 2026): prepared for Chris's review, one per listing, never sent by the system
{ const G42 = 'https://homes.ranchpnw.com/preview/4242-ab12cd34ef.html', A42 = '4242 Practice Ln E', F42 = 'FIX4242folder';
  const L42 = 'L-TEST4242AA', L2 = [LH, ['239 S 301st St', 'Federal Way', '', 'Preparing', '', '', '', '', '', '', F, 'No', GU, LID], [A42, 'Tacoma', '', 'Preparing', '', '', '', '', '', '', F42, 'No', G42, L42]];
  const J2 = [PK.HEADERS].concat([[A, F, GU, LID], [A42, F42, G42, L42]].map(([h, f, g, id]) => PK.HEADERS.map(x => ({ Key: PK.keyOf(id, f), Home: h, Folder: f, State: 'Live', Review: 'r', Gallery: g, Included: INC, 'Listing ID': id })[x] || '')));
  const S2 = [SH.concat(['Listing ID']), ['PL-ABCDEFGH23', 'Pat and Lee Practice', A, '239', '', '', '', '', 'p@example.invalid', '', 'On', LID], ['SA-ABCDEFGH23', 'Sam and Alex Practice', A42, '4242', '', '', '', '', 's@example.invalid', '', 'Off', L42]];
  const C2 = { agent: 'Chris Ranch', contacts: PK.contacts(S2) };
  const m239 = PK.status(L2, J2, [FH], A, at, S2, C2).email, m42 = PK.status(L2, J2, [FH], A42, at, S2, C2).email;
  check('email: subject', m239.subject, 'Your home photos are in');
  check('email: 239 to its sellers\' first names, with its own link', [m239.first, m239.link], ['Pat and Lee', GU + '#for=Pat%20and%20Lee']);
  check('email: 4242 to its own sellers, with its own link', [m42.first, m42.link], ['Sam and Alex', G42 + '#for=Sam%20and%20Alex']);
  check('email: the standard words, signed with the agent\'s first name from the profile', m239.body, 'Hi Pat and Lee,\n\nThe photos are in, and they look great! I put together a preview so you can take a first look.\n\nView your photo preview\n' + GU + '#for=Pat%20and%20Lee\n\nI’ll send you the full listing page when it’s ready to share.\n\nChris');
  check('email: another agent\'s profile signs as that agent (rule 18)', PK.status(L2, J2, [FH], A, at, S2, { agent: 'Hannah Practice', contacts: C2.contacts }).email.body.split('\n').pop(), 'Hannah');
  check('email: no viewing instructions, feedback request or forward invitation', /tap|heart|favorite|feedback|let me know|forward|family|friends/i.test(m239.body), false);
  check('email: opens in Chris\'s own email only once the gallery is live', [m239.canOpen, PK.status(L2.slice(0, 2).concat([[A42, 'Tacoma', '', 'Preparing', '', '', '', '', '', '', F42, 'No', '', L42]]), J2.slice(0, 2).concat([PK.HEADERS.map(x => ({ Key: PK.keyOf(L42, F42), Home: A42, Folder: F42, State: 'Ready', Review: 'r', Gallery: G42, Included: INC, 'Listing ID': L42, 'Private check': PASSED })[x] || '')]), [FH], A42, at, S2, C2).email.canOpen], [true, false]);
  check('email: none without the sellers\' names, the agent, or a gallery to point at', [PK.status(L2, J2, [FH], A, at, [SH], { agent: 'Chris Ranch' }).email, PK.status(L2, J2, [FH], A, at, S2, { contacts: C2.contacts }).email, PK.status(list(F), [PK.HEADERS], [FH], A, at, S2, C2).email], [null, null, null]);
  const cc = require('child_process').spawnSync('python3', [path.join(REPO_ROOT, 'source/checks/copy_check.py'), '-'], { input: m239.subject + '\n\n' + m239.body, encoding: 'utf8' });
  check('email: copy_check.py passes it', [cc.status, cc.stdout.trim()], [0, 'clean']); }

// 6. The opening photo (Chris, Dec 3, 2026): the front exterior opens the gallery and is viewer photo 1; preview.hero overrides both
{ const py = `
import json, sys; sys.path.insert(0, sys.argv[1]); from preview_page import render
L = json.load(open(sys.argv[2])); idx = json.load(open(sys.argv[3])); have = [p['slug'] for p in idx['photos']]
out = {}
for name, hero in (('default', None), ('override', have[4])):
    M = json.loads(json.dumps(L))
    if hero: M.setdefault('preview', {})['hero'] = hero
    out[name] = [hero, render(M, '239', have, [], '/photos/239/')[0]]
print(json.dumps(out))`;
  const r = require('child_process').spawnSync('python3', ['-c', py, path.join(REPO_ROOT, 'source/public-site'), path.join(REPO_ROOT, 'source/listings/239.json'), path.join(REPO_ROOT, 'photos/239/index.json')], { encoding: 'utf8' });
  if (r.status !== 0) fails.push('opening photo: render failed: ' + r.stderr.trim().split('\n').pop());
  else { const o = JSON.parse(r.stdout), op = h => [(/<header class="hero" data-open="([^"]+)"/.exec(h) || [])[1], (/order=\['([^']+)'\]/.exec(h) || [])[1]];
    check('239 opens on the front exterior (29): the hero and viewer photo 1', op(o.default[1]), ['29-239-s-301st-st-029', '29-239-s-301st-st-029']);
    check('preview.hero overrides both the hero and viewer photo 1', op(o.override[1]), [o.override[0], o.override[0]]);
    check('the override is not 29', o.override[0] !== '29-239-s-301st-st-029', true); } }

if (fails.length) { console.log('Preview status: ' + fails.length + ' failed'); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('Preview status: all passed');
