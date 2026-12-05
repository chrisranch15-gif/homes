// Desk notes on every signed-in device (engine side): node source/apps-script/test_desk_notes.js
// Runs the real Code.gs in the practice simulator, on a fictional listing. Nothing here touches Google.
'use strict';
const { loadEngine, Book } = require('../practice/gas_sim'), F = require('../practice/fixture');
const KEY = 'practice-office-key-0123456789abcdef', HOME = '4242 Practice Ln E', DESK = 'L-4242', LINK = 'PracticeDeskLink0001';
const deskUrl = id => 'https://claude.ai/artifact/' + id + '#desk';
let n = 0; const fails = [];
const check = (what, got, want) => { n++; const a = JSON.stringify(got), b = JSON.stringify(want); if (a !== b) fails.push(what + ': got ' + a + ', want ' + b); };
function fresh(extra) {
  const data = F.data(); data.Listings[1][6] = deskUrl(LINK);   // the practice home names its Desk by the Desk's saved link
  if (extra) extra(data);
  const book = new Book('P', data);
  const E = loadEngine({ books: { P: book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' });
  const call = b => E.post(Object.assign({ type: 'office', key: KEY, op: 'deskNote', desk: DESK, link: LINK, address: HOME }, b));
  return { E, book, call, tab: name => (book.sheets && book.sheets[name]) ? book.sheets[name].rows : (book.getSheetByName(name) ? book.getSheetByName(name).getDataRange().getValues() : null) };
}
let op = 0; const id = () => 'op-practice-' + String(++op).padStart(4, '0');

{ // the basics: empty, save, read back, next save, a retry lands once, an old base never overwrites
  const { call, tab } = fresh();
  check('nothing saved yet', call({ action: 'get' }).notes, {});
  const s1 = call({ action: 'save', note: 'homeBookNote', text: 'First practice note', base: 0, opId: 'op-a-00000001' });
  check('first save', [s1.ok, s1.rev, s1.notes.homeBookNote.text], [true, 1, 'First practice note']);
  check('second device reads it', call({ action: 'get' }).notes.homeBookNote.text, 'First practice note');
  check('retry of the same save lands once', [call({ action: 'save', note: 'homeBookNote', text: 'First practice note', base: 0, opId: 'op-a-00000001' }).same, tab('Desk notes').length], [true, 2]);
  const s2 = call({ action: 'save', note: 'homeBookNote', text: 'Second, line one\nline two', base: 1, opId: 'op-a-00000002' });
  check('next save keeps its line breaks', [s2.ok, s2.rev, s2.notes.homeBookNote.text], [true, 2, 'Second, line one\nline two']);
  const stale = call({ action: 'save', note: 'homeBookNote', text: 'Edited from version 1 elsewhere', base: 1, opId: 'op-b-00000001' });
  check('a save from an older version is a conflict, nothing written', [stale.ok, stale.conflict, stale.current.text, stale.current.rev, call({ action: 'get' }).notes.homeBookNote.text], [false, true, 'Second, line one\nline two', 2, 'Second, line one\nline two']);
  check('every change keeps the version it replaced', tab('Desk notes history').slice(1).map(r => [r[4], r[5]]), [['First practice note', 1]]);
  check('the two notes are separate', call({ action: 'save', note: 'closingNote', text: 'Closing', base: 0, opId: id() }).notes.closingNote.rev, 1);
  check('a formula-looking note is stored as text and read back as typed', call({ action: 'save', note: 'closingNote', text: '=HYPERLINK("x")', base: 1, opId: id() }).notes.closingNote.text, '=HYPERLINK("x")');
  check('the note row records the account the engine runs as', tab('Desk notes')[1][6], 'agent@practice.invalid');
}
{ // what is actually written to the Sheet (before Sheets drops the leading apostrophe): every note and history cell is plain text
  const { book, call, tab } = fresh(), raw = [];
  const sp = book.getSheetByName('Listings').constructor.prototype, rp = book.getSheetByName('Listings').getRange(1, 1).constructor.prototype;
  const ap = sp.appendRow, sv = rp.setValues;
  sp.appendRow = function (v) { raw.push([this.name].concat(v)); return ap.call(this, v); };
  rp.setValues = function (v) { v.forEach(r => raw.push([this.sheet.name].concat(r))); return sv.call(this, v); };
  try {
    call({ action: 'save', note: 'closingNote', text: '=IMPORTXML("http://x.invalid","//a")', base: 0, opId: id() });
    call({ action: 'save', note: 'closingNote', text: 'Later edit', base: 1, opId: id() });
    call({ action: 'save', note: 'homeBookNote', text: '12/5', base: 0, opId: id() });
  } finally { sp.appendRow = ap; rp.setValues = sv; }
  const texts = raw.filter(r => /^Desk notes/.test(r[0]) && r.length > 5).map(r => [r[0], r[0] === 'Desk notes' ? r[4] : r[5]]).filter(t => t[1] !== 'Text');   // not the header rows
  check('a formula-looking note is never written as a formula, in the note tab or its history', texts.every(t => String(t[1]).startsWith("'")), true);
  check('the history copy of a formula-looking note is that note, as text', texts.filter(t => t[0] === 'Desk notes history').map(t => t[1]), ["'=IMPORTXML(\"http://x.invalid\",\"//a\")"]);
  check('a date-looking note reads back as typed', call({ action: 'get' }).notes.homeBookNote.text, '12/5');
}
{ // a save id reused with different words is a new edit, not a retry (an older Desk changed the note while a save was unanswered)
  const { call } = fresh();
  call({ action: 'save', note: 'homeBookNote', text: 'Sent, reply lost', base: 0, opId: 'op-lost-0001' });
  const r = call({ action: 'save', note: 'homeBookNote', text: 'Changed in the older Desk', base: 0, opId: 'op-lost-0001' });
  check('same save id, different words: a conflict, never reported as saved', [r.ok, !!r.same, !!r.conflict, r.current && r.current.text], [false, false, true, 'Sent, reply lost']);
  check('same save id, same words: still a retry', call({ action: 'save', note: 'homeBookNote', text: 'Sent, reply lost', base: 0, opId: 'op-lost-0001' }).same, true);
}
{ // every save is bound server-side: password, Desk, home, note, version and save id are all required
  const { E, call, tab } = fresh();
  check('wrong office password', E.post({ type: 'office', key: 'nope', op: 'deskNote', action: 'get', desk: DESK, address: HOME }).reason, 'locked');
  const held = b => { const r = call(b); return [r.ok, !!r.hold]; };
  check('no Desk named (a legacy or hand-made request)', held({ action: 'save', desk: undefined, note: 'homeBookNote', text: 'x', base: 0, opId: id() }), [false, true]);
  check('no home named', held({ action: 'save', address: '', note: 'homeBookNote', text: 'x', base: 0, opId: id() }), [false, true]);
  check('a home not on Listings', held({ action: 'save', address: '1 Nowhere Rd', note: 'homeBookNote', text: 'x', base: 0, opId: id() }), [false, true]);
  check('no version (base) given', held({ action: 'save', note: 'homeBookNote', text: 'x', opId: id() }), [false, true]);
  check('a version written as text', held({ action: 'save', note: 'homeBookNote', text: 'x', base: '0', opId: id() }), [false, true]);
  check('no save id', held({ action: 'save', note: 'homeBookNote', text: 'x', base: 0 }), [false, true]);
  { const r = call({ action: 'save', note: 'price', text: '1', base: 0, opId: id() });
    check('a field that isn’t a Desk note is refused for good (not a hold the Desk keeps retrying)', [r.ok, !!r.hold, r.refused, r.code], [false, false, true, 'kind']); }
  check('nothing was written by any refused save', tab('Desk notes') ? tab('Desk notes').length : 1, 1);
  call({ action: 'save', note: 'homeBookNote', text: 'Bound to 4242', base: 0, opId: id() });
}
{ // a Desk stays bound to the home it first saved for
  const { call, tab } = fresh(d => d.Listings.push(['5151 Other Practice Way', 'Practice', 1, 'Active', '', '', '', '', '']));
  call({ action: 'save', note: 'homeBookNote', text: 'Bound to 4242', base: 0, opId: id() });
  const r = call({ action: 'save', address: '5151 Other Practice Way', note: 'homeBookNote', text: 'Wrong home', base: 1, opId: id() });
  check('the same Desk can’t write to another home', [r.ok, !!r.hold, tab('Desk notes')[1][3]], [false, true, 'Bound to 4242']);
  check('a hold comes before any write, and says so (nowrite), so the Desk may treat it as not written', [r.nowrite, !!r.unsure], [true, false]);
  check('or read another home’s notes under its id', [call({ action: 'get', address: '5151 Other Practice Way' }).ok], [false]);
}
{ // the very first write: the Desk-to-home tie comes from Listings, never from the request (empty notes tab every time)
  const other = '5151 Other Practice Way';
  { const { call, tab } = fresh(d => d.Listings.push([other, 'Practice', 1, 'Active', '', '', deskUrl('OtherDeskLink0002'), '', '', '']));
    const r = call({ action: 'save', address: other, note: 'homeBookNote', text: 'First write aimed at the other home', base: 0, opId: id() });
    check('first write: this Desk can’t claim another listing', [r.ok, !!r.hold, tab('Desk notes')], [false, true, null]);
    check('first read under another listing: refused too', call({ action: 'get', address: other }).ok, false);
    check('the other listing’s own Desk can save', call({ action: 'save', desk: 'L-5151', link: 'OtherDeskLink0002', address: other, note: 'homeBookNote', text: 'Other home', base: 0, opId: id() }).ok, true); }
  { // two different listings with the same street number, link-only Desk cells, before any note exists
    const twin = '4242 Twin Practice Ave';
    const { call, tab } = fresh(d => d.Listings.push([twin, 'Practice', 1, 'Active', '', '', deskUrl('TwinDeskLink0003'), '', '', '']));
    const r = call({ action: 'save', address: twin, note: 'homeBookNote', text: 'Same number, other street', base: 0, opId: id() });
    check('same street number, other listing: this Desk can’t claim it on the first save', [r.ok, !!r.hold, tab('Desk notes')], [false, true, null]);
    check('and the twin’s Desk can’t claim this one', call({ action: 'save', link: 'TwinDeskLink0003', note: 'homeBookNote', text: 'x', base: 0, opId: id() }).hold, true);
    check('each Desk saves under its own row', [call({ action: 'save', note: 'homeBookNote', text: 'Mine', base: 0, opId: id() }).ok,
      call({ action: 'save', desk: 'L-4242-T', link: 'TwinDeskLink0003', address: twin, note: 'homeBookNote', text: 'Twin', base: 0, opId: id() }).ok], [true, true]); }
  { const { call, tab } = fresh(d => { d.Listings.push(['5252 Shared Link Rd', 'Practice', 1, 'Active', '', '', deskUrl(LINK), '', '', '']); });
    check('two rows naming the same Desk link: held (ambiguous)', [call({ action: 'get' }).hold, tab('Desk notes')], [true, null]); }
  { const { call } = fresh(d => { d.Listings[1][6] = 'https://homes.ranchpnw.com/4242'; });
    check('a Desk cell holding some other link takes no notes', [call({ action: 'get' }).hold, call({ action: 'save', note: 'homeBookNote', text: 'x', base: 0, opId: id() }).hold], [true, true]); }
  { const { call, tab } = fresh(d => { d.Listings[1][6] = ''; });
    check('a listing with no Desk on its row takes no notes', [call({ action: 'save', note: 'homeBookNote', text: 'x', base: 0, opId: id() }).hold, tab('Desk notes')], [true, null]); }
  { const { call } = fresh();
    check('a request without the Desk’s link is held', [call({ action: 'get', link: '' }).hold, call({ action: 'get', link: undefined }).hold], [true, true]); }
  { const { call } = fresh(d => { d.Listings[1][6] = 'L-PRACTICE-7'; });
    check('a Desk named by id in the cell is accepted', call({ action: 'save', desk: 'L-PRACTICE-7', note: 'homeBookNote', text: 'Named Desk', base: 0, opId: id() }).ok, true);
    check('and no other Desk id is', call({ action: 'get' }).ok, false); }
  { const { call, tab } = fresh();
    check('opening a Desk (a read) never creates the notes tab', [call({ action: 'get' }).ok, tab('Desk notes')], [true, null]); }
  { const { call, book, tab } = fresh(); delete book.sheets.Listings;
    check('no Listings tab: held, and a read or save never creates it', [call({ action: 'get' }).hold, call({ action: 'save', note: 'homeBookNote', text: 'x', base: 0, opId: id() }).hold, tab('Listings'), tab('Desk notes')], [true, true, null, null]); }
}
{ // the storage key comes from the Listings binding, never from the Desk id a request sends (link-bound row)
  const other = '5151 Other Practice Way';
  const { call, tab } = fresh(d => d.Listings.push([other, 'Practice', 1, 'Active', '', '', 'L-5151', '', '', '']));
  const a = call({ action: 'save', note: 'homeBookNote', text: 'From Desk id A', base: 0, opId: id() });
  const b = call({ action: 'save', desk: 'L-SOMETHING-ELSE', note: 'homeBookNote', text: 'From Desk id B', base: 0, opId: id() });
  check('same link and home, two request Desk ids: one record, the second is a conflict with the first', [a.ok, b.ok, !!b.conflict, b.current && b.current.text], [true, false, true, 'From Desk id A']);
  check('one record, filed under the link from Listings', tab('Desk notes').slice(1).map(r => [r[0], r[2], r[3]]), [['artifact-' + LINK, 'homeBookNote', 'From Desk id A']]);
  check('a read under another request id sees that same record', call({ action: 'get', desk: 'L-ANY-ID' }).notes.homeBookNote.text, 'From Desk id A');
  const own = call({ action: 'save', desk: 'L-5151', link: 'OtherDeskLink0002', address: other, note: 'homeBookNote', text: 'Other Desk', base: 0, opId: id() });
  const reserve = call({ action: 'save', desk: 'L-5151', note: 'closingNote', text: 'Trying the other Desk’s key', base: 0, opId: id() });
  check('a link-bound request using another Desk’s id is held (two rows would match) and writes nothing under that Desk’s key', [own.ok, reserve.ok, !!reserve.hold, tab('Desk notes').slice(1).filter(r => r[0] === 'L-5151').map(r => r[3])], [true, false, true, ['Other Desk']]);
  check('and that Desk’s own saves still work', call({ action: 'save', desk: 'L-5151', link: 'OtherDeskLink0002', address: other, note: 'closingNote', text: 'Other closing', base: 0, opId: id() }).ok, true);
}
{ // two Listings rows for one home, a removed row, and the off switch
  check('two Listings rows for the home: held', (() => { const { call } = fresh(d => d.Listings.push([HOME, 'Practice', 1, 'Active', '', '', '', '', ''])); return call({ action: 'get' }).hold; })(), true);
  const { E, call } = fresh(); E.props.DESK_NOTES_OFF = '1';
  check('DESK_NOTES_OFF: held, the Desk keeps notes on the device', [call({ action: 'get' }).ok, call({ action: 'get' }).hold], [false, true]);
}
{ // everyday sync: Chris's deal notes and deal checklist items, through the same binding, versions, save ids, conflicts and history
  const { E, book, call, tab } = fresh();
  const d1 = call({ action: 'save', note: 'dealNote', text: 'Practice: lender wants the HOA cert by Friday.', base: 0, opId: id() });
  check('deal notes save like the other notes', [d1.ok, d1.rev, d1.notes.dealNote.text], [true, 1, 'Practice: lender wants the HOA cert by Friday.']);
  const t1 = call({ action: 'save', note: 'task-abc123', text: '[ ] Order the practice appraisal', base: 0, opId: id() });
  check('a new checklist item is its own record, version 1', [t1.ok, t1.rev, t1.notes['task-abc123'].text], [true, 1, '[ ] Order the practice appraisal']);
  const t2 = call({ action: 'save', note: 'task-abc123', text: '[x] Order the practice appraisal', base: 1, opId: 'op-tick-00000001' });
  check('checking it off is the next version', [t2.ok, t2.rev, call({ action: 'get' }).notes['task-abc123'].text], [true, 2, '[x] Order the practice appraisal']);
  check('a retried check-off lands once', [call({ action: 'save', note: 'task-abc123', text: '[x] Order the practice appraisal', base: 1, opId: 'op-tick-00000001' }).same, tab('Desk notes').filter(r => r[2] === 'task-abc123').length], [true, 1]);
  const stale = call({ action: 'save', note: 'task-abc123', text: '[ ] Order the practice appraisal', base: 1, opId: id() });
  check('unchecking from an older version is a conflict and overwrites nothing', [stale.ok, stale.conflict, stale.current.text, stale.current.rev, call({ action: 'get' }).notes['task-abc123'].text], [false, true, '[x] Order the practice appraisal', 2, '[x] Order the practice appraisal']);
  check('the open version of the item is kept in history', tab('Desk notes history').slice(1).filter(r => r[3] === 'task-abc123').map(r => [r[4], r[5]]), [['[ ] Order the practice appraisal', 1]]);
  const rm = call({ action: 'save', note: 'task-abc123', text: '[-] Order the practice appraisal', base: 2, opId: id() });
  check('removing an item is a marked version, never a deleted row', [rm.ok, rm.rev, tab('Desk notes').filter(r => r[2] === 'task-abc123').length, tab('Desk notes history').slice(1).filter(r => r[3] === 'task-abc123').length], [true, 3, 1, 2]);
  check('items are filed under the Desk key from Listings', tab('Desk notes').filter(r => r[2] === 'task-abc123').map(r => r[0]), ['artifact-' + LINK]);
  const held = b => { const r = call(Object.assign({ action: 'save', base: 0, opId: id() }, b)); return [r.ok, !!r.refused && r.code === 'kind' && !r.hold]; };   // a malformed item is refused with its reason, never retried
  check('an item text without its [ ] mark is refused', held({ note: 'task-def456', text: 'Order the appraisal' }), [false, true]);
  check('an item over one line is refused', held({ note: 'task-def456', text: '[ ] Line one\nline two' }), [false, true]);
  check('an empty item is refused', held({ note: 'task-def456', text: '[x] ' }), [false, true]);
  check('an item over 200 characters is refused', held({ note: 'task-def456', text: '[ ] ' + 'x'.repeat(201) }), [false, true]);
  check('a made-up item key is refused', held({ note: 'task-AB', text: '[ ] x' }), [false, true]);
  check('an outward field name is still refused', held({ note: 'price', text: '[ ] 1' }), [false, true]);
  check('a formula-looking item is plain text', call({ action: 'save', note: 'task-fff999', text: '[ ] =HYPERLINK("x")', base: 0, opId: id() }).notes['task-fff999'].text, '[ ] =HYPERLINK("x")');
  check('nothing was written by a refused item', tab('Desk notes').filter(r => r[2] === 'task-def456').length, 0);
  for (let i = 0; i < 79; i++) call({ action: 'save', note: 'task-cap' + String(i).padStart(4, '0'), text: '[ ] Practice item ' + i, base: 0, opId: id() });
  const over = call({ action: 'save', note: 'task-overcap1', text: '[ ] One too many', base: 0, opId: id() });
  check('a full checklist refuses with a reason, not a hold that promises a retry', [over.ok, !!over.hold, over.refused, over.code, /80 items/.test(over.reason)], [false, false, true, 'full', true]);
  { const back = call({ action: 'save', note: 'task-abc123', text: '[ ] Order the practice appraisal', base: 3, opId: id() });
    check('bringing back a removed item past 80 is refused too, and nothing changes', [back.ok, back.code, call({ action: 'get' }).notes['task-abc123'].text], [false, 'full', '[-] Order the practice appraisal']); }
  check('a checklist holds at most 80 open or done items; the removed one doesn’t count', [[over.ok, !!over.refused], call({ action: 'save', note: 'task-cap0001', text: '[x] Practice item 1', base: 1, opId: id() }).ok], [[false, true], true]);
  call({ action: 'save', note: 'task-cap0002', text: '[-] Practice item 2', base: 1, opId: id() });
  { const s = fresh(); for (let i = 0; i < 80; i++) s.call({ action: 'save', note: 'task-sw' + String(i).padStart(4, '0'), text: '[ ] Item ' + i, base: 0, opId: id() });
    s.call({ action: 'save', note: 'task-sw0000', text: '[-] Item 0', base: 1, opId: id() });
    const a = s.call({ action: 'save', note: 'task-racea1', text: '[ ] Device A adds', base: 0, opId: id() }), b = s.call({ action: 'save', note: 'task-raceb1', text: '[ ] Device B adds', base: 0, opId: id() });
    check('two devices race for the last place: one lands, the other is refused as full', [a.ok, b.ok, b.code], [true, false, 'full']);
    const r = s.call({ action: 'save', note: 'task-sw0000', text: '[ ] Item 0', base: 2, opId: id() });
    check('restoring a removed item when the list is full is refused', [r.ok, r.code], [false, 'full']);
    const st = s.call({ action: 'save', note: 'task-sw0000', text: '[ ] Item 0', base: 1, opId: id() });
    check('a restore from an older version is a conflict (two versions), not “full”', [st.ok, !!st.conflict, st.code], [false, true, undefined]);
    s.call({ action: 'save', note: 'task-sw0001', text: '[-] Item 1', base: 1, opId: id() });
    check('once there is room, the removed item comes back', s.call({ action: 'save', note: 'task-sw0000', text: '[ ] Item 0', base: 2, opId: id() }).ok, true);
    check('ticking an item on a full list is still fine (it isn’t a new place)', s.call({ action: 'save', note: 'task-sw0002', text: '[x] Item 2', base: 1, opId: id() }).ok, true); }
  check('removing one makes room for a new one', call({ action: 'save', note: 'task-overcap2', text: '[ ] Room again', base: 0, opId: id() }).ok, true);
  { const c = fresh(); for (let i = 0; i < 400; i++) c.call({ action: 'save', note: 'task-row' + String(i).padStart(4, '0'), text: '[-] Removed practice item ' + i, base: 0, opId: id() });
    const r = c.call({ action: 'save', note: 'task-row9999', text: '[ ] Past the ceiling', base: 0, opId: id() });
    check('at most 400 item records in all, removed ones included: refused with its reason', [r.ok, !!r.hold, r.code, c.tab('Desk notes').length - 1], [false, false, 'rows', 400]); }
  { const s = fresh(); s.call({ action: 'save', note: 'dealNote', text: 'Mine', base: 0, opId: id() });
    s.book.getSheetByName('Desk notes').getRange(2, 7).setValues([['someone.else@practice.invalid']]);
    const g = s.call({ action: 'save', note: 'dealNote', text: 'Next', base: 1, opId: id() });
    check('notes saved under another account: refused with its reason, not retried', [g.ok, !!g.hold, g.code], [false, false, 'account']); }
  { const s = fresh(), w = s.call({ action: 'save', note: 'dealNote', text: 'Read back', base: 0, opId: 'op-readback-01' });
    check('a save returns the record as the Sheet holds it', w.record, { note: 'dealNote', text: 'Read back', rev: 1, op: 'op-readback-01' });
    check('a retry returns the stored record too', s.call({ action: 'save', note: 'dealNote', text: 'Read back', base: 0, opId: 'op-readback-01' }).record, { note: 'dealNote', text: 'Read back', rev: 1, op: 'op-readback-01' });
    const sh = s.book.getSheetByName('Desk notes'), ap = sh.appendRow; sh.appendRow = function () { };   // the Sheet takes the write but doesn't keep it
    const lost = s.call({ action: 'save', note: 'closingNote', text: 'Never kept', base: 0, opId: 'op-readback-02' }); sh.appendRow = ap;
    check('a save the Sheet doesn’t show back is held, never reported saved', [lost.ok, !!lost.hold, !!lost.record], [false, true, false]); }
  const other = '5151 Other Practice Way';
  const o = fresh(d => d.Listings.push([other, 'Practice', 1, 'Active', '', '', deskUrl('OtherDeskLink0002'), '', '', '']));
  const wrong = o.call({ action: 'save', address: other, note: 'task-abc123', text: '[x] Wrong listing', base: 0, opId: id() });
  check('a checklist item for another listing is refused, no tab created', [wrong.ok, !!wrong.hold, o.tab('Desk notes')], [false, true, null]);
  const ow = o.call({ action: 'save', link: 'OtherDeskLink0002', note: 'dealNote', text: 'x', base: 0, opId: id() });
  check('another Desk’s link for this home is refused (mismatched binding)', [ow.ok, !!ow.hold, o.tab('Desk notes')], [false, true, null]);
  E.props.DESK_NOTES_OFF = '1';
  check('DESK_NOTES_OFF holds checklist items too', [call({ action: 'save', note: 'task-zzz111', text: '[ ] Off', base: 0, opId: id() }).hold, tab('Desk notes').filter(r => r[2] === 'task-zzz111').length], [true, 0]);
  delete E.props.DESK_NOTES_OFF;
  check('no mail, drafts or outside calls from any note or checklist save', [E.log.mail.length, E.log.drafts.length, E.log.fetches.length], [0, 0, 0]);
  check('only the two Desk notes tabs were added', Object.keys(book.sheets).filter(n => !(n in F.data())).sort(), ['Desk notes', 'Desk notes history']);
}
{ // status: did one save land? read-only, bounded like get (Codex, Dec 5, 2026)
  const { call, tab, book } = fresh();
  const before = JSON.stringify(Object.keys(book.sheets || {}).sort());
  const none = call({ action: 'status', note: 'dealNote', opId: 'op-status-0001' });
  check('status before anything is saved: not committed, empty record, no tab created', [none.ok, none.committed, none.current, tab('Desk notes')], [true, false, { text: '', rev: 0, saved: 0 }, null]);
  call({ action: 'save', note: 'dealNote', text: 'Landed', base: 0, opId: 'op-status-0001' });
  const st = call({ action: 'status', note: 'dealNote', opId: 'op-status-0001' });
  check('status of the save now on the record: committed at its version', [st.ok, st.committed, st.rev, st.current.text, st.current.rev], [true, true, 1, 'Landed', 1]);
  check('every record carries the save id that made it (get, status, conflict)', [call({ action: 'get' }).notes.dealNote.op, st.current.op, call({ action: 'save', note: 'dealNote', text: 'Older', base: 0, opId: 'op-status-0009' }).current.op], ['op-status-0001', 'op-status-0001', 'op-status-0001']);
  call({ action: 'save', note: 'dealNote', text: 'From the laptop', base: 1, opId: 'op-status-0002' });
  const old = call({ action: 'status', note: 'dealNote', opId: 'op-status-0001' });
  check('status of a save a later one replaced: committed at its version, with the record as it is now', [old.committed, old.rev, old.current.text, old.current.rev], [true, 1, 'From the laptop', 2]);
  const lost = call({ action: 'status', note: 'dealNote', opId: 'op-status-9999' });
  check('status of a save that never landed: not committed', [lost.ok, lost.committed, lost.current.rev], [true, false, 2]);
  check('status of a save for another field doesn’t match by save id alone', call({ action: 'status', note: 'closingNote', opId: 'op-status-0001' }).committed, false);
  const rows = JSON.stringify(tab('Desk notes')), hist = JSON.stringify(tab('Desk notes history'));
  call({ action: 'status', note: 'dealNote', opId: 'op-status-0002' });
  check('status writes nothing', [JSON.stringify(tab('Desk notes')), JSON.stringify(tab('Desk notes history'))], [rows, hist]);
  check('status needs a save id', [call({ action: 'status', note: 'dealNote', opId: 'x' }).hold, call({ action: 'status', note: 'dealNote' }).hold], [true, true]);
  const bad = call({ action: 'status', note: 'notANote', opId: 'op-status-0003' });
  check('status of something that isn’t a Desk note is refused', [bad.ok, bad.code], [false, 'kind']);
  book.getSheetByName('Desk notes').getRange(2, 7).setValues([['someone.else@practice.invalid']]);
  const acct = call({ action: 'status', note: 'dealNote', opId: 'op-status-0002' });
  check('status of notes saved under another account: refused, nothing about them returned', [acct.ok, acct.code, acct.current], [false, 'account', undefined]);
  const o = fresh(d => d.Listings.push(['5151 Other Practice Way', 'Practice', 1, 'Active', '', '', deskUrl('OtherDeskLink0002'), '', '', '']));
  const wrongHome = o.call({ action: 'status', address: '5151 Other Practice Way', note: 'dealNote', opId: 'op-status-0001' });
  check('status for another home is held, like get', [wrongHome.ok, !!wrongHome.hold], [false, true]);
  const E2 = fresh().E;
  check('status needs the office password', E2.post({ type: 'office', key: 'nope', op: 'deskNote', action: 'status', desk: DESK, link: LINK, address: HOME, note: 'dealNote', opId: 'op-status-0001' }).reason, 'locked');
  void before;
}
if (fails.length) { console.log('Desk notes (engine): ' + fails.length + ' failed'); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('Desk notes (engine): all ' + n + ' passed');
