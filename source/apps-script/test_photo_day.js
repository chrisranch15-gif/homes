// Photo day, checked (engine side, R7): node source/apps-script/test_photo_day.js
// Runs the real Code.gs in the practice simulator, on the fictional listing. Nothing here touches Google.
'use strict';
const { loadEngine, Book } = require('../practice/gas_sim'), F = require('../practice/fixture');
const KEY = 'practice-office-key-0123456789abcdef';
let n = 0; const fails = [];
const check = (what, got, want) => { n++; const a = JSON.stringify(got), b = JSON.stringify(want); if (a !== b) fails.push(what + ': got ' + a + ', want ' + b); };
const SHOOT = ['Key', 'Address', 'Status', 'Order', 'Package', 'Total', 'Ordered', 'Ready', 'Download page', 'Photos', 'Updated', 'Appointment'];
const appt = day => 'Saturday, ' + day + ', 2026 @ 10:00 am';
function fresh(opts) {
  opts = opts || {};
  const data = F.data(); data.Sellers[1][6] = opts.g === undefined ? '' : opts.g;
  data['Photo shoots'] = [SHOOT, ['4242 practice ln', F.HOME, 'Booked', 'R-1', 'Signature', 400, '', '', '', '', '', opts.appt === undefined ? appt('December 12') : opts.appt]];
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
if (fails.length) { console.log('Photo day engine: ' + fails.length + ' failed'); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('Photo day engine: all ' + n + ' passed');
