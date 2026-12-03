// Office logic tests: pure helpers pulled straight out of source/office/index.html and run in node.
// Run by ship.sh; every bug fixed in the Office's logic adds a case here (engineer.md "Must do" 3).
// Usage: node source/checks/test_office_logic.js
'use strict';
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'office', 'index.html'), 'utf8');

// pull one top-level `function name(...) { ... }` out of the page by brace matching
function grab(name) {
  const i = html.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('missing function ' + name + ' in the Office');
  let j = html.indexOf('{', i), depth = 0;
  for (; j < html.length; j++) { if (html[j] === '{') depth++; else if (html[j] === '}' && --depth === 0) break; }
  return html.slice(i, j + 1);
}

const fails = [];
function check(name, got, want) { if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(name + ': got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want)); }

// 1. Publishing the sellers' dates queues a social job only when that moment's posts don't exist yet (papercut 2026-12-01 11:30:
//    it queued "pending" for 19917 though 19917-pending.json was built days earlier, waking a run for nothing).
{
  const made = { '19917:pending': true };
  const hasSocial = (n, ev) => !!made[n + ':' + ev];
  const socialAfterDates = new Function('hasSocial', grab('socialAfterDates') + '; return socialAfterDates;')(hasSocial);
  check('dates: pending set already made', socialAfterDates('19917', true, false), '');
  check('dates: pending set not made yet', socialAfterDates('13157', true, false), 'pending');
  check('dates: closed and no sold set', socialAfterDates('19917', true, true), 'sold');
  check('dates: neither ticked', socialAfterDates('13157', false, false), '');
}

// 2. The seller-dates form still calls it (a helper nobody calls fixes nothing)
if (!/socialAfterDates\(n, f\.get\('pend'\), closed\)/.test(html)) fails.push('seller-dates submit no longer calls socialAfterDates');
// 3. ...and records the ask (Hub done socnow:<n>:<ev>, as the button does), so publishing again before the set ships doesn't queue it twice
if (!/socialAfterDates\(n, f\.get\('pend'\), closed\);[^\n]*'socnow:' \+ n \+ ':' \+ ev/.test(html)) fails.push('seller-dates submit does not record the socnow ask');

// 4. Change it (Chris, Dec 3, 2026): the toast said "Your TC is rewriting it" while nothing had started and the wake never ran on
//    office.ranchpnw.com. Now the card shows the real state, read from the To do row the engine queues (source/app/src/changeit.js).
const ChangeIt = require(path.join(__dirname, '..', 'app', 'src', 'changeit.js'));
const extras = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'extras.js'), 'utf8');
if (/rewriting it; the new version comes back here/.test(html + extras)) fails.push('a Change it toast still promises a rewrite');
if (html.indexOf('/*__CHANGE_IT__*/') < 0) fails.push('the Office lost its ChangeIt placeholder');
if (!/__CHANGE_IT__/.test(fs.readFileSync(path.join(__dirname, '..', 'office', 'inject_sites.py'), 'utf8'))) fails.push('inject_sites.py no longer fills ChangeIt');
if (!/changeit\.js/.test(fs.readFileSync(path.join(__dirname, '..', 'app', 'build.py'), 'utf8'))) fails.push('the Desk build no longer bundles changeit.js');
if (!/todo: "'To do'!A1:H"/.test(html) || !/tcfb: "'TC feedback'!A1:F"/.test(html)) fails.push('loadSheet must read To do and the Wake column of TC feedback');
if (!/'To do'!A2:H/.test(extras) || !/'TC feedback'!A2:F/.test(extras)) fails.push('the Desk must read To do and the Wake column of TC feedback');
const K = '2026-12-03 09:10 · 100 Example Ln · Check-in ready: inspection reminder';
const office = (sheet, officeMode, io) => {   // the Office's own Change it functions, run against a fake Sheet
  const S = { officeMode, sheet, tcFixLocal: null }, caps = { mcp: officeMode ? {} : { callTool: 1 } }, calls = [];
  const append = io.append || (async (tab, rows) => { calls.push(['append', tab, rows[0]]); sheet.tcfb.push(rows[0].slice()); });
  const tool = io.tool || (async (srv, name, x) => { calls.push([srv, name, x]); if (name === 'update_values') { const n = +/F(\d+)$/.exec(x.range)[1]; sheet.tcfb[n - 2][5] = x.values[0][0]; } if (srv === 'Claude Code Remote' && io.wakeFails) throw new Error('not connected'); return {}; });
  const sheetRows = async () => JSON.parse(JSON.stringify(sheet.tcfb));
  const fn = new Function('S', 'caps', 'append', 'tool', 'sheetRows', 'ChangeIt', 'DISPATCH_TASK', 'SHEET', 'nowStamp', 'noFx', 'esc', 'tcShort', 'shadowKey', 'tcCalls', 'tcSheetAgain', '$', 'tcSheet',
    [grab('fireNow'), 'async ' + grab('tcChangeSave'), grab('tcFix'), grab('tcFixShown'), grab('tcFixHtml')].join('\n') + '; return { fireNow, tcChangeSave, tcFix, tcFixShown, tcFixHtml };');
  const nowStamp = () => ChangeIt.stamp(Date.now()), noFx = v => String(v || '').replace(/^[=+\-@]/, "'$&"), esc = v => String(v), tcShort = v => String(v), shadowKey = r => r[0];
  const tcCalls = new Function('S', grab('tcCalls') + '; return tcCalls;')(S);
  const drawn = [], api = fn(S, caps, append, tool, sheetRows, ChangeIt, 'trig_x', 'sheet', nowStamp, noFx, esc, tcShort, shadowKey, tcCalls, () => { },
    () => ({ dataset: { tc: '100 Example Ln' } }), () => drawn.push((api.tcFix(K) || {}).key));   // an open deal sheet: what its card showed at each redraw
  return Object.assign(api, { S, calls, drawn });
};
const shadow = ['2026-12-03 09:10', '100 Example Ln', 'Check-in ready: inspection reminder'];
const tests4 = (async () => {
  // office.ranchpnw.com: saved, no wake possible, and the card says so (the Wake cell records it on the Sheet)
  { const sheet = { tcfb: [['2026-12-01 10:00', 'a', 'x', 'Sent', '']], todo: [] }, o = office(sheet, true, {});
    check('fireNow on office.ranchpnw.com', await o.fireNow('x'), { ok: false, why: 'office' });
    const l = await o.tcChangeSave(K, shadow, 'Use the new date');
    const st = o.tcFix(K);
    check('saved (office): key', st && st.key, 'saved');
    check('the open card showed Saving… while the note went in', o.drawn[0], 'saving'); check('saved (office): row', l.row, 3);
    check('saved (office): Wake cell on the Sheet', /^No wake from the Office outside Claude/.test(sheet.tcfb[1][5]), true);
    check('saved (office): no promise of a rewrite', /rewrit/i.test(st.title + st.text), false);
    check('saved (office): says the next check picks it up', /15-minute check puts it in line/.test(st.text), true);
    check('saved (office): no fire_trigger call from office.ranchpnw.com', o.calls.some(c => c[0] === 'Claude Code Remote'), false);
    // a reload: a fresh page with only the Sheet shows the same card
    const o2 = office(JSON.parse(JSON.stringify(sheet)), true, {}), st2 = o2.tcFix(K);
    check('reload: same state from the Sheet alone', [st2.key, st2.title, st2.text], [st.key, st.title, st.text]);
    // the engine queues it, the hourly run takes it, then finishes it
    sheet.todo.push(['2026-12-03 15:41', 'tc', '100 Example Ln', 'Your note: Change it', 'tc|fb:3:' + sheet.tcfb[1][0], '', '', '']);
    check('queued', o.tcFix(K).key, 'queued');
    sheet.todo[0][5] = 'Doing'; check('doing', o.tcFix(K).key, 'doing');
    sheet.todo[0][5] = 'Done'; sheet.todo[0][6] = ChangeIt.stamp(Date.now()); sheet.todo[0][7] = 'Moved the date to Dec 9';
    const r = o.tcFix(K); check('ready: what changed', [r.key, r.text], ['ready', 'Moved the date to Dec 9']);
    check('ready: card markup carries the state', /data-fixstate="ready"/.test(o.tcFixHtml(r)), true);
    sheet.todo[0][5] = 'Failed: Gmail said no'; check('failed', [o.tcFix(K).key, o.tcFix(K).title], ['failed', 'Stopped']);
    check('the state shows on the tapped item only', [o.tcFixShown([K]), o.tcFixShown(['another item'])], [true, false]);   // shadowKey here is r[0]
    sheet.tcfb.push([ChangeIt.stamp(Date.now()), '100 Example Ln', K, 'Handled', '']);
    check('Handled clears the card', o.tcFixShown([K]), false);
  }
  // claude.ai: the wake runs, and its result is written down
  { const sheet = { tcfb: [], todo: [] }, o = office(sheet, false, {});
    await o.tcChangeSave(K, shadow, 'Shorter, please');
    check('claude.ai: wake recorded', /^Woke your TC/.test(sheet.tcfb[0][5]), true);
    check('claude.ai: card says it was asked to start', /asked to start/.test(o.tcFix(K).text), true); }
  // claude.ai, the wake fails: recorded honestly, the card falls back to the schedule
  { const sheet = { tcfb: [], todo: [] }, o = office(sheet, false, { wakeFails: true });
    await o.tcChangeSave(K, shadow, 'Shorter, please');
    check('wake failed: recorded', /^Wake failed .*: not connected/.test(sheet.tcfb[0][5]), true);
    check('wake failed: card', /^Couldn’t reach your TC right away/.test(o.tcFix(K).text), true); }
  // the append fails: "Not saved. Try again." and no wake
  { const sheet = { tcfb: [], todo: [] }, o = office(sheet, false, { append: async () => { throw new Error('quota'); } });
    const l = await o.tcChangeSave(K, shadow, 'x');
    check('failed save: local', l.failed, 'quota'); check('failed save: card', [o.tcFix(K).key, o.tcFix(K).title], ['notsaved', 'Not saved. Try again.']);
    check('failed save: no wake', o.calls.length, 0); }
  // the append answers but the row doesn't read back: not claimed as saved
  { const sheet = { tcfb: [], todo: [] }, o = office(sheet, false, { append: async () => { } });
    const l = await o.tcChangeSave(K, shadow, 'x');
    check('unconfirmed', [l.unconfirmed, o.tcFix(K).key], [true, 'unconfirmed']); }
})();
tests4.then(() => {
if (fails.length) { console.log('Office logic: ' + fails.length + ' failed'); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('Office logic: all passed');
}, e => { console.log('Office logic: crashed: ' + (e && e.stack || e)); process.exit(1); });
