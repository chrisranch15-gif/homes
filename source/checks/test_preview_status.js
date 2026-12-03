// The sellers' photo preview status (source/app/src/preview.js), the one function the Office and the Desk both show.
// Fast and offline; run by ship.sh before the full practice run (source/practice/preview_check.js).
// Usage: node source/checks/test_preview_status.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const PK = require('../app/src/preview.js');
const gs = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');
const fails = [];
const check = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(name + ': got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want)); };

// 1. The page writes rows the engine reads: same headers, same home key, same folder-link rule
const ctx = {}; vm.createContext(ctx);
vm.runInContext(/const PREVIEW_HEADERS = [^\n]+/.exec(gs)[0].replace('const ', 'var ') + ';' + /function homeKey_\(s\) \{[^\n]+/.exec(gs)[0] + /function folderId_\(s\) \{[\s\S]*?\n\}/.exec(gs)[0], ctx);
check('headers match the engine', PK.HEADERS, ctx.PREVIEW_HEADERS);
['239 S 301st St', '239 South 301st Street, Federal Way', '4242 Practice Ln E', '19917 145th St E', '  12 Main', 'no number'].forEach(a => check('home key ' + a, PK.hk(a), ctx.homeKey_(a)));
['https://drive.google.com/drive/folders/1HgcMTWlStu4pKLbhV0X3GwEua28LxZJ0?usp=sharing', 'https://drive.google.com/open?id=1HgcMTWlStu4pKLbhV0X3GwEua28LxZJ0', '1HgcMTWlStu4pKLbhV0X3GwEua28LxZJ0', 'https://example.com/x', 'short', '']
  .forEach(u => check('folder link ' + u, PK.folderId(u), ctx.folderId_(u)));
check('a folder link gives its id', PK.folderId('https://drive.google.com/drive/u/0/folders/1HgcMTWlStu4pKLbhV0X3GwEua28LxZJ0'), '1HgcMTWlStu4pKLbhV0X3GwEua28LxZJ0');

// 1b. What counts as a floor plan (by file name, or a folder named like one): a photo of a floor, or a "Main Floor" folder, is not one
const FRX = eval(/const FLOOR_RX = (\/[^\n]+?\/i);/.exec(gs)[1]);
[['Floor plan 1.pdf', true], ['floorplans', true], ['Floor plans', true], ['FLOOR-PLAN.jpg', true], ['Plans', true], ['239_FP.jpg', true], ['site plan.png', true],
 ['hardwood-floor.jpg', false], ['Main Floor', false], ['Upper floor 2.jpg', false], ['Explanation.pdf', false], ['Planter box.jpg', false], ['12-239 S 301st St 012.jpg', false]]
  .forEach(([n, want]) => check('floor plan? ' + n, FRX.test(n), want));

// 2. Each state reads honestly from the one job row
const LH = ['Address', 'City', 'Price', 'Status', 'Sellers', 'Page', 'Desk', 'Portal code', 'Listed', 'Photo', 'Photos folder', 'Floor plan required', 'Preview'];
const F = 'FIX239drive00folder', A = '239 S 301st St', K = 'preview|239 s 301st|' + F, at = Date.UTC(2026, 11, 3, 22, 5);   // 2:05 PM Pacific
const list = (folder, req, prev) => [LH, ['239 S 301st St', 'Federal Way', '', 'Preparing', '', '', '', '', '', '', folder || '', req ? 'Yes' : 'No', prev || '']];
const job = o => { const r = PK.HEADERS.map(h => o[h] != null ? String(o[h]) : ''); return [PK.HEADERS, r]; };
const FH = ['Home', 'Folder', 'Name', 'Photos', 'Floor plans', 'Other', 'Newest change', 'Steady since', 'Checked', 'Delivered', 'Looks finished', 'Unchanged since (ms)'];
const fold = (n, yes, ms) => [FH, [A, F, '239 delivery', n, 0, 0, '', '', '', 29, yes ? 'Yes' : 'No', ms || '']];
const st = (l, j, f) => PK.status(l, j || [PK.HEADERS], f || [FH], A, at);
check('no folder', [st(list()).state, st(list()).text], ['none', 'No Drive folder linked']);
check('linked', [st(list(F), null, fold(29)).state, st(list(F), null, fold(29)).detail], ['linked', '239 delivery · 29 photos · No floor plan for this listing']);
check('linked + looks finished', st(list(F), null, fold(29, true, at - 31 * 60000)).suggest, 'Looks finished: 29 photos, no change in 31 min. Tap Photos are in Drive');
check('looks finished never says 0 min', /no change in 15 min/.test(st(list(F), null, fold(29, true, at)).suggest), true);
const q = st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Queued', Photos: 29, 'Floor plans': 0, Manifest: '[{}]' }));
check('queued', [q.state, q.text, q.detail, q.canRetry], ['queued', 'Queued · next check ' + PK.nextCheck(at), '29 photos · No floor plan for this listing', false]);
check('queued before the engine counted (claude.ai)', st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Queued' })).detail, 'Counting the photos in the folder');
check('building', st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Building', Photos: 29 })).text, 'Building');
const ready = st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Ready', Photos: 29, 'Floor plans': 0, Preview: 'https://claude.ai/artifact/x', Note: '2 held back for your OK' }));
check('ready', [ready.state, ready.text, ready.url, ready.detail], ['ready', 'Ready for review', 'https://claude.ai/artifact/x', '29 photos · No floor plan for this listing · 2 held back for your OK']);
check('ready without a link is not ready', st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Ready' })).state, 'blocked');
const bl = st(list(F, true), job({ Key: K, Home: A, Folder: F, State: 'Blocked', Reason: 'A floor plan is required for this listing, and none is in the folder', Photos: 29, 'Floor plans': 0 }));
check('blocked', [bl.state, bl.text, bl.canRetry, bl.detail], ['blocked', 'Blocked: A floor plan is required for this listing, and none is in the folder', true, '29 photos']);
check('a floor-plan block gets no "looks finished" hint', st(list(F, true), job({ Key: K, Home: A, Folder: F, State: 'Blocked', Reason: 'A floor plan is required' }), fold(29, true, at - 3600e3)).suggest, '');
check('folder changed: the hint says Retry', /Tap Retry$/.test(st(list(F), job({ Key: K, Home: A, Folder: F, State: 'Blocked', Reason: 'The folder changed since your tap' }), fold(29, true, at - 3600e3)).suggest), true);
check('a job for another folder is not this folder\'s status', st(list(F), job({ Key: 'preview|239 s 301st|OLDfolder0000', Home: A, Folder: 'OLDfolder0000', State: 'Ready', Preview: 'x' })).state, 'linked');
check('the listing\'s Preview link shows before the job row loads', st(list(F, false, 'https://claude.ai/artifact/y')).url, 'https://claude.ai/artifact/y');
check('next check is :19 this hour before :19', PK.nextCheck(new Date(2026, 11, 3, 14, 5).getTime()), '2:19');
check('next check is :19 next hour from :19 on', PK.nextCheck(new Date(2026, 11, 3, 14, 19).getTime()), '3:19');
check('a removed row is not the listing', PK.listing([LH, ['239 S 301st St', '', '', 'Removed']], A), null);

// 3. The page's own request (claude.ai) re-uses the job's row and keeps its preview link
const r = PK.request(list(F), job({ Key: K, Home: A, Folder: F, State: 'Ready', Tries: 2, Preview: 'https://claude.ai/artifact/x', 'Folder name': 'n' }), A, '2026-12-03 14:09');
check('request: same row, Tries + 1, link kept, manifest cleared', [r.row, r.values[0], r.values[3], r.values[7], r.values[12], r.values[13]], [2, K, 'Queued', 3, '', 'https://claude.ai/artifact/x']);
check('request: a new key appends', PK.request(list(F), [PK.HEADERS], A, 'x').row, 0);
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
  fs.rmSync(t, { recursive: true, force: true }); }

if (fails.length) { console.log('Preview status: ' + fails.length + ' failed'); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('Preview status: all passed');
