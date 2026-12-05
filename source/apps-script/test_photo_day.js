// Photo day, checked (engine side, R7): node source/apps-script/test_photo_day.js
// Runs the real Code.gs in the practice simulator, on the fictional listing. Nothing here touches Google.
'use strict';
const { loadEngine, Book } = require('../practice/gas_sim'), F = require('../practice/fixture');
const KEY = 'practice-office-key-0123456789abcdef';
let n = 0; const fails = [];
const check = (what, got, want) => { n++; const a = JSON.stringify(got), b = JSON.stringify(want); if (a !== b) fails.push(what + ': got ' + a + ', want ' + b); };
const SHOOT = ['Key', 'Address', 'Status', 'Order', 'Package', 'Total', 'Ordered', 'Ready', 'Download page', 'Photos', 'Updated', 'Appointment'];
const SHOOT_AT = F.HOME + ', Bonney Lake, WA 98391';   // Rainier names the city; the Listings tab says Bonney Lake (Tehaleh)
const appt = day => 'Saturday, ' + day + ', 2026 @ 10:00 am';
function fresh(opts) {
  opts = opts || {};
  const data = F.data(); data.Sellers[1][6] = opts.g === undefined ? '' : opts.g;
  data['Photo shoots'] = [SHOOT, ['4242 practice ln', opts.at === undefined ? SHOOT_AT : opts.at, 'Booked', opts.order || 'R-1', 'Signature', 400, '', '', '', '', '', opts.appt === undefined ? appt('December 12') : opts.appt]];
  const book = new Book('P', data);
  const E = loadEngine({ books: { P: book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' });
  const call = b => E.post(Object.assign({ type: 'office', key: KEY, op: 'photoDay', code: F.CODE }, b));
  const g = () => { const v = book.getSheetByName('Sellers').getDataRange().getValues()[1][6]; return v instanceof Date ? v.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }) : v; };
  const shoot = day => { book.getSheetByName('Photo shoots').getRange(2, 12).setValue(appt(day)); };
  return { call, g, shoot, book };
}
{ const { call, g } = fresh();
  check('blank countdown, matching shoot: written and read back', [call({ date: '2026-12-12', expect: '' }), g()], [{ ok: true, date: '2026-12-12' }, '2026-12-12']);
  check('the same date again writes nothing and says so', call({ date: '2026-12-12', expect: '' }), { ok: true, date: '2026-12-12', same: true });
  check('asking "is it set?" (date = expect) when it is', call({ date: '2026-12-12', expect: '2026-12-12' }).ok, true); }
{ const { call, g } = fresh();
  check('asking "is it set?" when it is not: no write', [call({ date: '2026-12-12', expect: '2026-12-12' }).conflict, g()], [true, '']); }
{ const { call, g } = fresh({ g: new Date('2026-12-01T12:00:00-08:00') });
  const r = call({ date: '2026-12-12', expect: '' });
  check('the countdown changed since the screen read it: refused, nothing written', [r.ok, r.conflict, r.date, g()], [false, true, '2026-12-01', '2026-12-01']);
  check('with the date it shows now as expect, it writes', [call({ date: '2026-12-12', expect: '2026-12-01' }).ok, g()], [true, '2026-12-12']); }
{ const { call, g, shoot } = fresh();
  shoot('December 19');
  const r = call({ date: '2026-12-12', expect: '' });
  check('the shoot moved: a request for the old day is refused, nothing written', [r.ok, r.stale, r.shoot, g()], [false, true, '2026-12-19', '']);
  check('the new day goes through', [call({ date: '2026-12-19', expect: '' }).ok, g()], [true, '2026-12-19']); }
{ const { call, g, shoot } = fresh();   // delayed old request lands after the newer one
  shoot('December 19'); call({ date: '2026-12-19', expect: '' });
  const late = call({ date: '2026-12-12', expect: '' });
  check('a late request for the old day never overwrites the newer date', [late.ok, g()], [false, '2026-12-19']); }
{ const { call, g } = fresh({ appt: '' });
  const r = call({ date: '2026-12-12', expect: '' });
  check('a blank appointment: fails closed, nothing written', [r.ok, r.stale, r.reason, g()], [false, true, 'There’s no booked shoot to hold the date to', '']); }
{ const { call, g, book } = fresh();
  book.getSheetByName('Photo shoots').getRange(2, 3).setValue('Cancelled');
  check('a cancelled shoot: fails closed, nothing written', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
{ const { call, g, book } = fresh();
  book.getSheetByName('Photo shoots').deleteRow ? book.getSheetByName('Photo shoots').deleteRow(2) : book.getSheetByName('Photo shoots').getRange(2, 1).setValue('someone else');
  check('no shoot row for the home: fails closed, nothing written', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
{ const { call, g } = fresh({ appt: 'Rainier will confirm' });
  check('an appointment with no date in it: fails closed', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
{ const { call, g } = fresh({ appt: 'Saturday, December 12, 2026 or Saturday, December 19, 2026' });
  check('an appointment naming two dates: fails closed', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
{ const { call, g } = fresh();
  check('read: true reports, never writes (even with a date and expect)', [call({ read: true, date: '2026-12-12', expect: '' }), g()], [{ ok: true, read: true, date: '', shoot: '2026-12-12' }, '']);
  call({ date: '2026-12-12', expect: '' });
  check('read: true after a write reports the date', call({ read: true }).date, '2026-12-12');
  check('read: true with no expect never falls through to the unchecked write', [call({ read: true }).read, g()], [true, '2026-12-12']); }
{ const { call, g } = fresh({ g: new Date('2026-12-01T12:00:00-08:00') });
  check('without expect the op is unchanged (Seller checklist Save date): unconditional', [call({ date: '2026-12-20' }), g()], [{ ok: true }, '2026-12-20']); }
{ const { call } = fresh();
  check('unknown code', call({ code: 'NOPE', date: '2026-12-12', expect: '' }).reason, 'No seller with that code');
  check('a malformed date is refused', call({ date: '12/12/2026', expect: '' }).reason, 'Bad request');
  check('a wrong office password is locked', call({ key: 'nope', date: '2026-12-12', expect: '' }).reason, 'locked'); }
{ const { call, g, book } = fresh();   // found by Key like ripple_ and the Office; the last row for the home wins, even without an appointment yet
  book.getSheetByName('Photo shoots').appendRow(['4242 practice ln', '4242 Practice Lane East', 'Ordered', '', '', '', '', '', '', '', '', '']);
  check('a newer row for the home with no appointment yet: fails closed, nothing written', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
{ const { call, g, book } = fresh({ appt: '' });
  book.getSheetByName('Photo shoots').appendRow(['4242 practice ln', 'different address text', 'Booked', '', '', '', '', '', '', '', '', 'Saturday, December 19, 2026 @ 9:00 am']);
  check('matched by Key, not the Address text', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
// Round 5: a street key two homes share never lends one home another's shoot (both directions, an older row, Sellers and Listings)
{ const { call, g, book } = fresh({ appt: '' });   // this home's row has no appointment; a newer row under the same key is another home's booking
  book.getSheetByName('Photo shoots').appendRow(['4242 practice ln', '4242 Practice Ln W', 'Booked', 'R-7', '', '', '', '', '', '', '', appt('December 12')]);
  check('another home’s booking under the shared key: refused, nothing written', [call({ date: '2026-12-12', expect: '' }).stale, call({ read: true }).shoot, g()], [true, '', '']); }
{ const { call, g, book } = fresh();   // this home is booked; an older row under the key is another home's
  const sh = book.getSheetByName('Photo shoots'), mine = sh.getDataRange().getValues()[1]; sh.getRange(2, 2).setValue('4242 Practice Ln W'); sh.appendRow(mine);
  check('an older row for another address under the key: fails closed', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
{ const { call, g, book } = fresh();
  book.getSheetByName('Listings').appendRow(['4242 Practice Ln W', 'Tacoma', 500000, 'Removed', 'Pat Other', '', '', 'PX-OTHER01', '', '']);
  check('another listing (even a removed one) shares the street key: fails closed', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
{ const { call, g, book } = fresh();
  book.getSheetByName('Sellers').appendRow(['PX-OTHER01', 'Pat Other', '4242 Practice Ln W', '', '', 'Preparing', '', '', 'pat@example.invalid', '']);
  check('another seller shares the street key: fails closed for both', [call({ date: '2026-12-12', expect: '' }).stale, call({ code: 'PX-OTHER01', date: '2026-12-12', expect: '' }).stale, g()], [true, true, '']); }
{ const { call, g, book } = fresh();
  book.getSheetByName('Photo shoots').getRange(2, 2).setValue('4242 Practice Lane East, Bonney Lake, WA 98391');
  check('the same address written out longer still matches', [call({ date: '2026-12-12', expect: '' }).ok, g()], [true, '2026-12-12']); }
{ const rip = (collide) => { const f = fresh(), E = loadEngine({ books: { P: f.book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' });
    if (collide) f.book.getSheetByName('Listings').appendRow(['4242 Practice Ln W', 'Tacoma', 500000, 'Active', 'Pat Other', '', '', 'PX-OTHER01', '', '']);
    E.call('ripple_'); f.shoot('December 19'); E.call('ripple_');
    const log = f.book.getSheetByName('What happened'), rows = log ? log.getDataRange().getValues().slice(1).map(r => String(r[2]) + ' | ' + String(r[3])) : [];
    return { g: f.g(), rows }; };
  const ok = rip(false), bad = rip(true);
  check('ripple_: Rainier moves this home’s shoot: its countdown follows', [ok.g, ok.rows.some(r => /Photo shoot moved to .*December 19.*seller portal countdown$/.test(r))], ['2026-12-19', true]);
  check('ripple_: two homes share the street key: no countdown written, and it says why', [bad.g, bad.rows.some(r => /seller portal countdown not set: check which home this shoot is for/.test(r))], ['', true]); }
// Review of round 5: units after a comma, Rainier booking another home under the same key, and why a countdown wasn't set
{ const E = loadEngine({ books: { P: new Book('P', F.data()) }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' }), ps = x => E.call('photoStreet_', x);
  check('photoStreet_: a unit after a comma is kept, so two condos differ', [ps('100 Main St, Unit 1, Tacoma, WA 98402') === ps('100 Main St, Unit 2, Tacoma'), ps('100 Main St, Unit 2, Tacoma'), ps('100 Main Street #2')], [false, '100 main st #2', '100 main st #2']); }
const sync = (addr, o) => { const f = fresh(Object.assign({ appt: '' }, o)), order = /^order:/.test(addr), msg = { getSubject: () => order ? 'Thank you for your order! Order #555' : /is ready/.test(addr) ? addr : 'Appointment Confirmation for ' + addr, getPlainBody: () => order ? 'PROJECT DETAILS Pat pat@x.invalid ' + addr.slice(6) + ' Packages Signature $400.00 TOTAL $400.00' : 'Appointment Date & Time Saturday, December 19, 2026 @ 10:00 am', getBody: () => /is ready/.test(addr) ? 'https://x.invalid/d/' + 'A'.repeat(32) : '', getDate: () => new Date('2026-12-01T10:00:00-08:00') };
    const E = loadEngine({ books: { P: f.book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid', gmail: { search: () => [{ getMessages: () => [msg] }], getAliases: () => [] } });
    E.call('syncPhotos'); const r = f.book.getSheetByName('Photo shoots').getDataRange().getValues()[1]; return { addr: r[1], appt: r[11], read: f.call({ read: true }).shoot, rows: f.book.getSheetByName('Photo shoots').getDataRange().getValues().length - 1 }; };
{
  const other = sync('4242 Practice Ln W, Bonney Lake, WA 98391'), same = sync('4242 Practice Ln East, Bonney Lake, WA 98391');
  check('syncPhotos: Rainier books another home under the same street key: the row names that home, and this one fails closed', [other.addr, other.read], ['4242 Practice Ln W, Bonney Lake, WA 98391', '']);
  check('syncPhotos: the same home written out (city, "East") keeps its address and its day', [same.addr, same.read], [SHOOT_AT, '2026-12-19']); }
{ const f = fresh(), E = loadEngine({ books: { P: f.book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' });
  E.call('ripple_'); f.book.getSheetByName('Photo shoots').getRange(2, 12).setValue('Saturday, December 19, 2026 @ 10:00 am (moved from December 12, 2026)'); E.call('ripple_');
  const rows = f.book.getSheetByName('What happened').getDataRange().getValues().slice(1).map(r => String(r[3]));
  check('ripple_: one home, a day that isn’t clear: says so, not "which home"', [f.g(), rows.some(r => /the shoot day isn’t clear/.test(r)), rows.some(r => /which home/.test(r))], ['', true, false]); }
// Round 6: the city tells two homes on one street apart; a city that differs or isn't known never matches
{ const { call, g, book } = fresh();
  book.getSheetByName('Listings').appendRow([F.HOME, 'Tacoma', 500000, 'Active', 'Pat Other', '', '', 'PX-OTHER01', '', '']);
  book.getSheetByName('Sellers').appendRow(['PX-OTHER01', 'Pat Other', F.HOME, '', '', 'Preparing', '', '', 'pat@example.invalid', '']);
  check('two homes, same street and number, different cities: both refused', [call({ date: '2026-12-12', expect: '' }).stale, call({ code: 'PX-OTHER01', date: '2026-12-12', expect: '' }).stale, call({ read: true }).shoot, g()], [true, true, '', '']); }
{ const { call, g } = fresh({ at: F.HOME + ', Tacoma, WA 98402' });
  check('one listing, a booking that names another city: refused', [call({ date: '2026-12-12', expect: '' }).stale, call({ read: true }).shoot, g()], [true, '', '']); }
{ const { call, g } = fresh({ at: F.HOME });
  check('a booking that names no city: refused (nothing verifies whose it is)', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
{ const { call, g, book } = fresh(); book.getSheetByName('Listings').getRange(2, 2).setValue('');
  check('a listing with no city: refused', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
{ const { call, g, book } = fresh({ at: F.HOME + ', Tacoma, WA 98402' }); book.getSheetByName('Listings').getRange(2, 1).setValue(F.HOME + ', Tacoma, WA 98402');
  check('a listing whose address and city column disagree: refused, never the friendlier one', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
{ const { call, g, book } = fresh(); book.getSheetByName('Sellers').getRange(2, 3).setValue(F.HOME + ', Tacoma');
  check('a seller row naming another city than its listing: refused', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
{ const other = sync(F.HOME + ', Tacoma, WA 98402', { appt: appt('December 12') });
  check('syncPhotos: Rainier books the same street in another city: the row takes that city, so this home is refused', [other.addr, other.appt, other.read], [F.HOME + ', Tacoma, WA 98402', 'Saturday, December 19, 2026 @ 10:00 am', '']);
  const add = sync(F.HOME + ', Bonney Lake, WA 98391', { at: F.HOME });
  check('syncPhotos: a row with no city gains the one Rainier names, and the day reads', [add.addr, add.read], [SHOOT_AT, '2026-12-19']);
  const ready = sync(F.HOME + ' is ready!', { appt: appt('December 12') });
  check('syncPhotos: a "ready" email naming no city keeps the row’s city and day', [ready.addr, ready.appt, ready.read], [SHOOT_AT, appt('December 12'), '2026-12-12']);
  const moved = sync(F.HOME + ', Tacoma is ready!', { appt: appt('December 12') });
  check('syncPhotos: a "ready" email for the other city: the row moves to it and its old time is cleared', [moved.addr, moved.appt, moved.read], [F.HOME + ', Tacoma', '', '']); }
{ const ord = sync('order:4242 Practice Ln E, Bonney Lake, WA 98391', { at: F.HOME, appt: appt('December 12'), order: '555' });
  check('syncPhotos: the row’s own order names the city: the row keeps it, and its time', [ord.addr, ord.read], [F.HOME + ', Bonney Lake, WA 98391', '2026-12-12']);
  const other = sync('order:4242 Practice Ln E, Bonney Lake, WA 98391', { at: F.HOME, appt: appt('December 12') });
  check('syncPhotos: another order gives a row with no city its first city: the old time isn’t shown to be that city’s, so it is cleared', [other.addr, other.appt, other.read], [F.HOME + ', Bonney Lake, WA 98391', '', '']); }
{ const { call, book } = fresh({ at: F.HOME + ', Tacoma, WA 98402' });   // the shoot is the Tacoma home's; the Bonney Lake seller must never get it
  book.getSheetByName('Listings').appendRow([F.HOME, 'Tacoma', 500000, 'Active', 'Pat Other', '', '', 'PX-OTHER01', '', '']);
  book.getSheetByName('Sellers').appendRow(['PX-OTHER01', 'Pat Other', F.HOME, '', '', 'Preparing', '', '', 'pat@example.invalid', '']);
  check('two homes, same street, the shoot names one city: neither gets it (the street key can’t say whose seller is whose)', [call({ read: true }).shoot, call({ code: 'PX-OTHER01', read: true }).shoot], ['', '']); }
// Review of round 6: ordinary homes still match; Chris's city fix survives the 45-day replay; a new time with no city is unknown
{ const { call, book } = fresh(); book.getSheetByName('Listings').getRange(2, 8).setValue('');
  check('a listing with no portal code: its seller is bound by the listing page, and the day reads', call({ read: true }).shoot, '2026-12-12'); }
{ const { call, book } = fresh(); book.getSheetByName('Sellers').appendRow(['OLD-CODE1', 'Old Owners', F.HOME, '', '', 'Closed', '', '2025-03-01', '', '']);
  check('an old closed seller row with no city: not another home', call({ read: true }).shoot, '2026-12-12');
  book.getSheetByName('Sellers').appendRow(['OLD-CODE2', 'Someone', F.HOME, '', '', 'Preparing', '', '', '', '']);
  check('an open seller row at this street with no city and no listing: can’t be told, refused', call({ read: true }).shoot, ''); }
{ const { call, book } = fresh(); book.getSheetByName('Listings').appendRow([F.HOME, '', 600000, 'Removed', '', '', '', '', '', '']);
  check('a removed listing row with no city: not another home', call({ read: true }).shoot, '2026-12-12'); }
{ const lt = F.HOME + ', Lake Tapps', fix = (msg, o) => { const r = sync(msg, Object.assign({ at: lt, appt: appt('December 12'), order: '555' }, o)); return r; };
  const ord = fix('order:4242 Practice Ln E, Bonney Lake, WA 98391');
  check('syncPhotos: Chris’s own city on the row survives a replay of its order', [ord.addr, ord.appt], [lt, appt('December 12')]);
  const ap = sync(F.HOME + ', Bonney Lake, WA 98391', { at: lt, appt: 'Saturday, December 19, 2026 @ 10:00 am' });
  check('syncPhotos: ...and a replay of its appointment', [ap.addr, ap.appt], [lt, 'Saturday, December 19, 2026 @ 10:00 am']); }
{ const nc = sync(F.HOME, { appt: appt('December 12') });
  check('syncPhotos: a new time whose email names no city: the row stops naming one, and nothing reads', [nc.addr, nc.appt, nc.read], [F.HOME, 'Saturday, December 19, 2026 @ 10:00 am', '']);
  const rp = sync(F.HOME, { appt: 'Saturday, December 19, 2026 @ 10:00 am' });
  check('syncPhotos: the same time replayed with no city keeps the city on the row', [rp.addr, rp.read], [SHOOT_AT, '2026-12-19']); }
{ const E = loadEngine({ books: { P: new Book('P', F.data()) }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' }), pc = x => E.call('photoCity_', x), ps = x => E.call('photoStreet_', x);
  check('a building, lot or space is part of the street address, never the city', [pc('100 Main St, Bldg 2, Tacoma'), pc('123 Pine Rd, Lot 5, Graham, WA 98338'), pc('9 Elm St, Space 12, Puyallup'), ps('100 Main St, Bldg 2') === ps('100 Main St, Bldg 3'), ps('100 Main St, Building 2'), pc('100 Main St, 2nd Floor, Tacoma')], ['tacoma', 'graham', 'puyallup', false, '100 main st bldg 2', 'tacoma']); }
if (fails.length) { console.log('Photo day engine: ' + fails.length + ' failed'); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('Photo day engine: all ' + n + ' passed');
