// Photo day, checked (engine side, R7): node source/apps-script/test_photo_day.js
// Runs the real Code.gs in the practice simulator, on the fictional listing. Nothing here touches Google.
'use strict';
const { loadEngine, Book } = require('../practice/gas_sim'), F = require('../practice/fixture');
const KEY = 'practice-office-key-0123456789abcdef';
let n = 0; const fails = [];
const homeKey_x = a => String(a).toLowerCase().replace(/[^a-z0-9 ]/g, '').split(/\s+/).slice(0, 3).join(' ');
const check = (what, got, want) => { n++; const a = JSON.stringify(got), b = JSON.stringify(want); if (a !== b) fails.push(what + ': got ' + a + ', want ' + b); };
const SHOOT = ['Key', 'Address', 'Status', 'Order', 'Package', 'Total', 'Ordered', 'Ready', 'Download page', 'Photos', 'Updated', 'Appointment', 'City', 'Booking'];
const SHOOT_AT = F.HOME + ', Bonney Lake, WA 98391';   // Rainier names the city; the Listings tab says Bonney Lake (Tehaleh)
const appt = day => 'Saturday, ' + day + ', 2026 @ 10:00 am';
function fresh(opts) {
  opts = opts || {};
  const data = F.data(); data.Sellers[1][6] = opts.g === undefined ? '' : opts.g;
  data['Photo shoots'] = [SHOOT, ['4242 practice ln', opts.at === undefined ? SHOOT_AT : opts.at, 'Booked', opts.order || 'R-1', 'Signature', 400, '', '', '', '', '', opts.appt === undefined ? appt('December 12') : opts.appt, opts.city === undefined ? 'Bonney Lake' : opts.city, opts.n || '']];
  if (opts.status || opts.page || opts.photos) { const r = data['Photo shoots'][1]; r[2] = opts.status || r[2]; r[7] = opts.ready || ''; r[8] = opts.page || ''; r[9] = opts.photos || ''; }
  if (opts.pics) data['Shoot photos'] = [['Key', 'Address', 'N', 'Title', 'Original']].concat(opts.pics);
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
  check('ripple_: two homes share the street key: no countdown written, one item for Chris to settle, no claim it’s either listing’s shoot and no "tell the sellers" (round 12)', [bad.g, bad.rows.filter(r => r === 'A Rainier booking (Saturday, December 19, 2026 @ 10:00 am) is on the Photo shoots tab under “4242 practice ln”, but which listing it’s for isn’t clear: another listing or seller shares that street, or the listing’s city isn’t on the Listings tab. I haven’t set a countdown or asked you to tell anyone. Check the Listings and Sellers tabs. | Photo shoots tab' || /Two homes share a short address .*so I’m not moving either one’s status, seller portal/.test(r)).length,   // merge: R6's held-key notice is the one item
      bad.rows.some(r => /Tell the sellers|Photo shoot moved|Photos booked/.test(r))], ['', 1, false]); }
// Review of round 5: units after a comma, Rainier booking another home under the same key, and why a countdown wasn't set
{ const E = loadEngine({ books: { P: new Book('P', F.data()) }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' }), ps = x => E.call('photoStreet_', x);
  check('photoStreet_: a unit after a comma is kept, so two condos differ', [ps('100 Main St, Unit 1, Tacoma, WA 98402') === ps('100 Main St, Unit 2, Tacoma'), ps('100 Main St, Unit 2, Tacoma'), ps('100 Main Street #2')], [false, '100 main st #2', '100 main st #2']); }
// The delivery link: Rainier's order email and its "ready" email link the same page (sp.d picks another one)
const mk = (sp, i) => { const order = sp.kind === 'order', ready = sp.kind === 'ready', day = sp.day || 'December 19';
  return { getId: () => sp.id || 'm' + i, getSubject: () => order ? 'Thank you for your order! Order #' + (sp.order || '555') : ready ? sp.addr + ' is ready!' : 'Appointment Confirmation for ' + sp.addr,
    getPlainBody: () => order ? 'PROJECT DETAILS Pat pat@x.invalid ' + sp.addr + ' Packages Signature $400.00 TOTAL $400.00' : 'Appointment Date & Time Saturday, ' + day + ', 2026 @ 10:00 am' + (sp.body ? ' ' + sp.body : ''),
    getBody: () => sp.nolink ? '' : ready || order ? 'https://x.invalid/d/' + (sp.d || 'A').repeat(32) : '', getDate: () => new Date(Date.parse('2026-11-20T10:00:00-08:00') + i * 3600e3) }; };
const PAGE = '"nMediaTypeID":1,"sMediaName":"Front","sOrigMediaKey":"k1","sExtension":"jpg"} {"nMediaTypeID":1,"sMediaName":"Kitchen","sOrigMediaKey":"k2","sExtension":"jpg"}';   // a pretend delivery page with two photos
const runs = (o, specs, between) => {   // syncPhotos on a fresh Sheet, once per batch of Rainier emails (a batch repeats what earlier runs read: each sync reads 45 days)
  const f = fresh(Object.assign({ appt: '' }, o)), props = { SHEET_ID: 'P', OFFICE_KEY: KEY }, batches = Array.isArray(specs[0]) ? specs : [specs];
  let fetches = 0; batches.forEach((b, n) => { if (n && between) between(f); const msgs = b.map(mk); const E = loadEngine({ books: { P: f.book }, props, me: 'agent@practice.invalid', gmail: { search: () => [{ getMessages: () => msgs }], getAliases: () => [] }, fetch: o && o.fetch ? () => ({ getContentText: () => PAGE }) : undefined }); E.call('syncPhotos'); fetches += E.log.fetches.length; });   // script properties last between runs
  const r = f.book.getSheetByName('Photo shoots').getDataRange().getValues()[1]; return { addr: r[1], appt: r[11], city: r[12], read: f.call({ read: true }).shoot, f, fetches }; };
const sync = (addr, o) => runs(o, [{ kind: /^order:/.test(addr) ? 'order' : /is ready/.test(addr) ? 'ready' : 'appt', addr: addr.replace(/^order:/, '').replace(/ is ready!$/, '') }]);
{
  const other = sync('4242 Practice Ln W, Bonney Lake, WA 98391'), same = sync('4242 Practice Ln East, Bonney Lake, WA 98391');
  check('syncPhotos: Rainier books another home under the same street key: the row names that home, and this one fails closed', [other.addr, other.read], ['4242 Practice Ln W, Bonney Lake, WA 98391', '']);
  check('syncPhotos: the same home written out (city, "East") keeps its address and its day', [same.addr, same.read], [SHOOT_AT, '2026-12-19']); }
{ const f = fresh(), E = loadEngine({ books: { P: f.book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' });
  E.call('ripple_'); f.book.getSheetByName('Photo shoots').getRange(2, 12).setValue('Saturday, December 19, 2026 @ 10:00 am (moved from December 12, 2026)'); E.call('ripple_');
  const rows = f.book.getSheetByName('What happened').getDataRange().getValues().slice(1).map(r => String(r[2]) + ' | ' + String(r[3]));
  check('ripple_: one home, a day that isn’t clear (round 13: not a current booking): one internal item saying so, never "tell the sellers" or "which home", no countdown', [f.g(), rows.filter(r => /doesn’t name one real calendar day, so I can’t tell which day it is\. I haven’t set a countdown or asked you to tell anyone\. Check the time on that row/.test(r)).length, rows.some(r => /Tell the sellers|which home/.test(r))], ['', 1, false]); }
// Round 6: the city tells two homes on one street apart; a city that differs or isn't known never matches
{ const { call, g, book } = fresh();
  book.getSheetByName('Listings').appendRow([F.HOME, 'Tacoma', 500000, 'Active', 'Pat Other', '', '', 'PX-OTHER01', '', '']);
  book.getSheetByName('Sellers').appendRow(['PX-OTHER01', 'Pat Other', F.HOME, '', '', 'Preparing', '', '', 'pat@example.invalid', '']);
  check('two homes, same street and number, different cities: both refused', [call({ date: '2026-12-12', expect: '' }).stale, call({ code: 'PX-OTHER01', date: '2026-12-12', expect: '' }).stale, call({ read: true }).shoot, g()], [true, true, '', '']); }
{ const { call, g } = fresh({ at: F.HOME + ', Tacoma, WA 98402', city: 'Tacoma' });
  check('one listing, a booking that names another city: refused', [call({ date: '2026-12-12', expect: '' }).stale, call({ read: true }).shoot, g()], [true, '', '']); }
{ const { call, g, book } = fresh({ city: '' }); check('a row naming Bonney Lake but with no booking city (column M): refused', call({ read: true }).shoot, ''); }
{ const { call, g } = fresh({ at: F.HOME, city: '' });
  check('a booking whose city isn’t known: refused (nothing verifies whose it is)', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
{ const { call, g, book } = fresh(); book.getSheetByName('Listings').getRange(2, 2).setValue('');
  check('a listing with no city: refused', [call({ date: '2026-12-12', expect: '' }).stale, g()], [true, '']); }
{ const { call, g, book } = fresh({ at: F.HOME + ', Tacoma, WA 98402', city: 'Tacoma' }); book.getSheetByName('Listings').getRange(2, 1).setValue(F.HOME + ', Tacoma, WA 98402');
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
  check('syncPhotos: a "ready" email for another city never takes the row over, writes its status or fetches its photos', [moved.addr, moved.appt, moved.read, moved.f.book.getSheetByName('Photo shoots').getDataRange().getValues()[1][2], moved.fetches], [SHOOT_AT, appt('December 12'), '2026-12-12', 'Booked', 0]); }
{ const ord = sync('order:4242 Practice Ln E, Bonney Lake, WA 98391', { at: F.HOME, city: '', appt: appt('December 12') });
  check('syncPhotos: an order naming a city doesn’t vouch for the time already on the row: its booking city stays unknown', [ord.addr, ord.appt, ord.city, ord.read], [F.HOME + ', Bonney Lake, WA 98391', appt('December 12'), '', '']);
  const made = runs({ at: '' }, [{ kind: 'order', addr: '4242 Practice Ln E, Bonney Lake, WA 98391' }, { kind: 'appt', addr: F.HOME, body: 'Property 4242 Practice Ln E, Bonney Lake, WA 98391' }]);
  check('syncPhotos: an ordinary booking: the order names the city, the appointment’s own text names it too, and the day reads', [made.addr, made.read], [SHOOT_AT, '2026-12-19']); }
{ const { call, book } = fresh({ at: F.HOME + ', Tacoma, WA 98402', city: 'Tacoma' });   // the shoot is the Tacoma home's; the Bonney Lake seller must never get it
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
{ const lt = F.HOME + ', Lake Tapps', ord = [{ kind: 'order', addr: '4242 Practice Ln E, Bonney Lake, WA 98391' }, { kind: 'appt', addr: '4242 Practice Ln E, Bonney Lake, WA 98391', day: 'December 12' }];
  const fix = runs({ at: '', city: '' }, [ord, ord], f => { f.book.getSheetByName('Photo shoots').getRange(2, 13).setValue('Lake Tapps'); f.book.getSheetByName('Listings').getRange(2, 2).setValue('Lake Tapps'); });
  check('syncPhotos: a city Chris types is kept by the next sync, but where Rainier’s email names another city the two disagree, so it’s refused (the Listings city is the one to fix)', [fix.city, fix.appt, fix.read], ['Lake Tapps', appt('December 12'), '']);
  const moved = runs({ at: '', city: '' }, [ord, ord.concat([{ kind: 'appt', addr: '4242 Practice Ln E', day: 'December 19' }])], f => f.book.getSheetByName('Photo shoots').getRange(2, 13).setValue('Bonney Lake'));
  check('syncPhotos: ...until the time changes: a new booking whose email names no city needs it again', [moved.appt, moved.city, moved.read], ['Saturday, December 19, 2026 @ 10:00 am', '', '']); }
{ const nc = sync(F.HOME, { appt: appt('December 12') });
  check('syncPhotos: a new time whose email names no city: the row keeps its home’s address (round 7: so its photos stay tied to it), but the booking has no city and nothing reads', [nc.addr, nc.appt, nc.city, nc.read], [SHOOT_AT, 'Saturday, December 19, 2026 @ 10:00 am', '', '']);
  const two = [{ kind: 'appt', addr: F.HOME, day: 'December 12' }, { kind: 'appt', addr: F.HOME, day: 'December 19' }];
  const kept = runs({}, [two, two], f => f.book.getSheetByName('Photo shoots').getRange(2, 13).setValue('Bonney Lake'));
  check('syncPhotos: Chris types the city after a reschedule with no city: the next sync keeps it', [kept.city, kept.read], ['Bonney Lake', '2026-12-19']);
  const tac = [{ kind: 'order', addr: '4242 Practice Ln E, Bonney Lake, WA 98391' }, { kind: 'appt', addr: F.HOME, day: 'December 19' }];
  const still = runs({ at: '', appt: '' }, [tac, tac]);
  check('syncPhotos: an order’s city never vouches for a later time that named none, on any later sync', [still.addr, still.city, still.read], [SHOOT_AT, '', '']); }
{ const E = loadEngine({ books: { P: new Book('P', F.data()) }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' }), pc = x => E.call('photoCity_', x), ps = x => E.call('photoStreet_', x);
  check('a building, lot or space is part of the street address, never the city', [pc('100 Main St, Bldg 2, Tacoma'), pc('123 Pine Rd, Lot 5, Graham, WA 98338'), pc('9 Elm St, Space 12, Puyallup'), ps('100 Main St, Bldg 2') === ps('100 Main St, Bldg 3'), ps('100 Main St, Building 2'), pc('100 Main St, 2nd Floor, Tacoma'), ps('100 Main St, Miami, FL 33101'), ps('100 Main St, 2nd Floor') === ps('100 Main St, 3rd Floor')], ['tacoma', 'graham', 'puyallup', false, '100 main st bldg 2', 'tacoma', '100 main st', false]); }
// Review of round 6, third pass: replays can't change the answer; addresses Rainier writes out in full; photos only for the row's own home
{ const seq = [{ kind: 'order', addr: '4242 Practice Ln E, Bonney Lake, WA 98391' }, { kind: 'appt', addr: F.HOME, day: 'December 12', body: 'Property: 4242 Practice Ln E, Bonney Lake, WA 98391' }, { kind: 'appt', addr: F.HOME, day: 'December 19' }];
  const a = runs({ at: '', city: '', appt: '' }, [seq]), b = runs({ at: '', city: '', appt: '' }, [seq, seq, seq]);
  check('syncPhotos: three syncs over the same emails end exactly where one does (each reads 45 days)', [b.addr, b.appt, b.city, b.read], [a.addr, a.appt, a.city, a.read]);
  check('syncPhotos: ...and a reschedule whose email names no city isn’t given the earlier booking’s city', [a.appt, a.city, a.read], ['Saturday, December 19, 2026 @ 10:00 am', '', '']); }
{ const w = runs({ at: '', city: '', appt: '' }, [[{ kind: 'appt', addr: F.HOME, day: 'December 19', body: 'Your shoot at 4242 Practice Ln East, Bonney Lake, Washington 98391 is booked' }]]);
  check('syncPhotos: the city from the email’s own text, written out ("Ln East", "Washington")', [w.city, w.read], ['Bonney Lake', '2026-12-19']); }
{ const p = runs({ appt: '' }, [[{ kind: 'ready', addr: F.HOME }, { kind: 'appt', addr: F.HOME + ', Tacoma, WA 98402', day: 'December 19' }]]);
  check('syncPhotos: a "ready" email under a street key another home has since taken: its photos aren’t fetched onto that row', [p.fetches, p.city], [0, 'Tacoma']);
  const q = runs({ appt: '', page: 'https://view.rainierrephoto.com/d/' + 'A'.repeat(32) }, [[{ kind: 'ready', addr: F.HOME }]]);
  check('syncPhotos: the row’s own "ready" email (its link is the one on the row) still fetches its photos', q.fetches, 1);
  const q2 = runs({ appt: '' }, [[{ kind: 'ready', addr: F.HOME }]]);
  check('syncPhotos: a "ready" email naming no city, with no link to this row’s booking: not taken', [q2.fetches, q2.f.book.getSheetByName('Photo shoots').getDataRange().getValues()[1][2]], [0, 'Booked']); }
{ const { call, book } = fresh(); const L = book.getSheetByName('Listings'); L.getRange(2, 1, 1, 10).setValues([Array(10).fill('')]); book.getSheetByName('Sellers').getRange(2, 3).setValue(F.HOME + ', Bonney Lake');
  check('the seller’s home isn’t on the Listings tab (its Sellers row names the city): refused, as in the Office', call({ read: true }).shoot, ''); }
// Review of round 6, fourth pass: the same home written with less isn't another home; cancellations stay; the city typed in reaches the countdown
{ const base = [{ kind: 'order', addr: '4242 Practice Ln E, Bonney Lake, WA 98391' }, { kind: 'appt', addr: '4242 Practice Ln E, Bonney Lake, WA 98391', day: 'December 12' }];
  const r1 = runs({ at: '', city: '', appt: '' }, [base.concat([{ kind: 'ready', addr: '4242 Practice Ln' }])]);
  check('syncPhotos: a "ready" email without the direction keeps the booking', [r1.appt, r1.city, r1.read, r1.fetches], [appt('December 12'), 'Bonney Lake', '2026-12-12', 1]);
  const r2 = runs({ at: '', city: '', appt: '' }, [base.concat([{ kind: 'order', addr: '4242 Practice Ln, Bonney Lake, WA 98391', order: '556' }])]);
  check('syncPhotos: an add-on order written without the direction keeps the booking', [r2.addr, r2.appt, r2.read], [SHOOT_AT, appt('December 12'), '2026-12-12']);
  const r3 = runs({ at: '', city: '', appt: '' }, [base, base], f => f.book.getSheetByName('Photo shoots').getRange(2, 3).setValue('Cancelled'));
  check('syncPhotos: a cancellation Chris marks stays when the next sync reads the same emails', [r3.f.book.getSheetByName('Photo shoots').getDataRange().getValues()[1][2], r3.read], ['Cancelled', '']);
  const r4 = runs({ at: '', city: '', appt: '' }, [{ kind: 'order', addr: '123 Main St North Bend, WA 98045' }]);
  check('syncPhotos: a city that starts with a direction ("North Bend") stays the city', [r4.f.book.getSheetByName('Photo shoots').getDataRange().getValues().slice(1).map(r => r[1]).filter(a => /Main/.test(a))[0]], ['123 Main St, North Bend, WA 98045']); }
{ const f = fresh({ city: '' }), E = loadEngine({ books: { P: f.book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' });
  E.call('ripple_'); f.shoot('December 19'); E.call('ripple_'); const before = f.g();
  f.book.getSheetByName('Photo shoots').getRange(2, 13).setValue('Bonney Lake'); E.call('ripple_');
  const rows = f.book.getSheetByName('What happened').getDataRange().getValues().slice(1).map(r => String(r[2]) + ' | ' + String(r[3]));
  check('ripple_: the booking’s city typed in (column M) sets the countdown, with no new time needed (round 13: the sellers were never told this booking, so it reads as booked)', [before, f.g(), rows.some(r => /^Photos booked for Saturday, December 19, 2026 @ 10:00 am \| Office: Tell the sellers · seller portal countdown$/.test(r))], ['', '2026-12-19', true]); }
// Review of round 6, fifth pass
{ const n = runs({ at: '', city: '', appt: '' }, [{ kind: 'ready', addr: '77 Oak Ave' }]), r = n.f.book.getSheetByName('Photo shoots').getDataRange().getValues().slice(1).find(x => x[0] === homeKey_x('77 Oak Ave'));
  check('syncPhotos: a "ready" email naming no city, for a home with no row or order: nothing made, nothing fetched (round 7)', [!!r, n.fetches], [false, 0]);
  const c = runs({ at: '', city: '', appt: '' }, [{ kind: 'ready', addr: '77 Oak Ave, Tacoma, WA 98402' }]), rc = c.f.book.getSheetByName('Photo shoots').getDataRange().getValues().slice(1).find(x => x[0] === homeKey_x('77 Oak Ave'));
  check('syncPhotos: a "ready" email naming its street and city, with no row yet: makes the row and fetches its photos', [!!rc, rc && rc[2], c.fetches], [true, 'Ready', 1]); }
{ const o = runs({ at: '', city: '', appt: '' }, [{ kind: 'order', addr: '123 Main St North, Seattle, WA 98101' }]), r = o.f.book.getSheetByName('Photo shoots').getDataRange().getValues().slice(1).find(x => /Main/.test(x[1]));
  check('syncPhotos: an order with a spelled-out direction before the comma is read', r && r[1], '123 Main St North, Seattle, WA 98101'); }
{ const seq = [{ kind: 'appt', addr: '4242 Practice Ln E, Bonney Lake, WA 98391', day: 'December 12' }, { kind: 'order', addr: '4242 Practice Ln W, Bonney Lake, WA 98391' }];
  const w = runs({ at: '4242 Practice Ln, Bonney Lake', city: '', appt: '' }, [seq]);
  check('syncPhotos: a row written short ("Ln") takes the fuller street, so "Ln W" after "Ln E" is another home', [w.addr, w.appt, w.city], ['4242 Practice Ln W, Bonney Lake, WA 98391', '', '']); }
{ const base = [{ kind: 'order', addr: '4242 Practice Ln E, Bonney Lake, WA 98391' }, { kind: 'appt', addr: '4242 Practice Ln E, Bonney Lake, WA 98391', day: 'December 12' }];
  const c = runs({ at: '', city: '', appt: '' }, [base, base.concat([{ kind: 'order', addr: '4242 Practice Ln E, Bonney Lake, WA 98391', order: '777' }])], f => f.book.getSheetByName('Photo shoots').getRange(2, 3).setValue('Cancelled'));
  check('syncPhotos: a new order after a cancellation shows as ordered', c.f.book.getSheetByName('Photo shoots').getDataRange().getValues()[1][2], 'Ordered'); }
{ const f = fresh(), E = loadEngine({ books: { P: f.book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' });
  E.call('ripple_'); f.shoot('December 19'); E.call('ripple_');
  const M = v => { f.book.getSheetByName('Photo shoots').getRange(2, 13).setValue(v); E.call('ripple_'); }, lines = () => f.book.getSheetByName('What happened').getDataRange().getValues().slice(1).map(r => String(r[2]) + ' | ' + String(r[3]));
  const n0 = lines().length; M('bonney lake');
  check('ripple_: the same city retyped (case or spacing) logs nothing', lines().length, n0);
  M('Tacoma');
  check('ripple_: the city changed to another home’s: one item for Chris (no claim it’s this listing’s shoot, no "tell the sellers") that asks for the countdown to be checked (round 12)', [lines().length, lines().slice(-1)[0]], [n0 + 1, 'A Rainier booking (Saturday, December 19, 2026 @ 10:00 am) on the Photo shoots row under “4242 practice ln” doesn’t match one listing: its street or city isn’t clearly any one home’s. I haven’t set a countdown or asked you to tell anyone. Check that row on the Photo shoots tab. A seller portal countdown under this street still shows a date: check it. | Photo shoots tab']);
  M('Bonney Lake');
  check('ripple_: ...and back to this home’s city, the same time: nothing new to tell anyone, the countdown as it was', [lines().length, f.g()], [n0 + 1, '2026-12-19']); }
{ const f = fresh({ g: '' }), E = loadEngine({ books: { P: f.book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' });
  E.call('ripple_'); const key = Object.keys(E.props).find(k => /^ripple#0$/.test(k)) || 'ripple';
  E.props[key] = E.props[key].replace(/,"ac":"[^"]*"/g, '');   // a snapshot from before this change: no city recorded
  E.call('ripple_');
  check('ripple_: the first pass after this ships catches up a blank countdown it can set, once', f.g(), '2026-12-12'); }
// Review of round 6, sixth pass
{ const base = [{ kind: 'order', addr: '4242 Practice Ln E, Bonney Lake, WA 98391', order: '111' }, { kind: 'order', addr: '4242 Practice Ln E, Bonney Lake, WA 98391', order: '777' }, { kind: 'appt', addr: '4242 Practice Ln E, Bonney Lake, WA 98391', day: 'December 12' }];
  const c = runs({ at: '', city: '', appt: '' }, [base, base], f => f.book.getSheetByName('Photo shoots').getRange(2, 3).setValue('Cancelled'));
  check('syncPhotos: a cancellation stays through a sync that reads two older orders again', [c.f.book.getSheetByName('Photo shoots').getDataRange().getValues()[1][2], c.read], ['Cancelled', '']); }
{ const seq = [{ kind: 'ready', addr: '4242 Practice Ln E, Tacoma' }, { kind: 'order', addr: '4242 Practice Ln W, Bonney Lake, WA 98391' }];
  const r = runs({ at: '4242 Practice Ln, Bonney Lake', city: 'Bonney Lake', appt: appt('December 12') }, [seq]);
  check('syncPhotos: another home’s "ready" email doesn’t change which street the row is; an order for "Ln W" on a row written "Ln" is another home (round 10: nothing proves it’s this one)', [r.appt, r.city, r.f.book.getSheetByName('Photo shoots').getDataRange().getValues()[1][1]], ['', '', '4242 Practice Ln W, Bonney Lake, WA 98391']); }
{ const E = loadEngine({ books: { P: new Book('P', F.data()) }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' }), same = (a, b) => E.call('photoSameStreet_', E.call('photoStreet_', a), E.call('photoStreet_', b));
  check('photoSameStreet_: one direction left out (leading, trailing, before a unit) is the same street; a unit or another direction never is', [same('4242 E Practice Ln', '4242 Practice Ln'), same('4242 Practice Ln E, Unit 2', '4242 Practice Ln, Unit 2'), same('4242 Practice Ln', '4242 Practice Ln E'), same('4242 Practice Ln E', '4242 Practice Ln W'), same('100 Main St', '100 Main St, Unit 3'), same('4242 Practice Ln E #2', '4242 Practice Ln #3')], [true, true, true, false, false, false]); }
// Round 7: Chris's city belongs to one booking (column N), never to the time; photos only ever next to their own home
{ const A = { kind: 'appt', addr: F.HOME, day: 'December 12' }, typed = f => f.book.getSheetByName('Photo shoots').getRange(2, 13).setValue('Bonney Lake');
  const same = runs({}, [[A], [A]], typed);
  check('syncPhotos: Chris types the city; the next sync reads the very same booking email: kept, and the day reads', [same.city, same.read], ['Bonney Lake', '2026-12-12']);
  const again = runs({}, [[A], [A, { kind: 'appt', addr: F.HOME, day: 'December 12' }]], typed);
  check('syncPhotos: a new booking email for the same street and the very same time, naming no city: Chris’s city isn’t carried to it', [again.appt, again.city, again.read], [appt('December 12'), '', '']);
  const o1 = { kind: 'order', addr: '4242 Practice Ln E, Bonney Lake, WA 98391', order: '555' };
  const ord = runs({ at: '', city: '' }, [[o1, A], [o1, A, { kind: 'order', addr: '4242 Practice Ln E, Bonney Lake, WA 98391', order: '777', d: 'B' }]], typed);
  check('syncPhotos: a new order for the same time slot: Chris’s city isn’t carried to it', [ord.appt, ord.city, ord.read], [appt('December 12'), '', '']);
  const B = { kind: 'appt', addr: F.HOME, day: 'December 19' }, A2 = { kind: 'appt', addr: F.HOME, day: 'December 12' };
  const aba = runs({}, [[A], [A, B, A2]], typed);
  check('syncPhotos: A, then B, then a new booking email back at A’s time: the time matches but the booking doesn’t, so the city is asked again', [aba.appt, aba.city, aba.read], [appt('December 12'), '', '']);
  const rep = runs({}, [[A, B, A2], [A, B, A2], [A, B, A2]], typed);
  check('syncPhotos: the same A, B, A emails replayed: Chris’s city for that exact booking is kept', [rep.appt, rep.city, rep.read], [appt('December 12'), 'Bonney Lake', '2026-12-12']);
  const n = rep.f.book.getSheetByName('Photo shoots').getDataRange().getValues();
  check('syncPhotos: column N names the booking (order and booking email), header included', [n[0][13], n[1][13]], ['Booking', 'o: a:m2']); }
{ const OLD = 'https://view.rainierrephoto.com/d/' + 'A'.repeat(32), pics = [1, 2, 3].map(i => ['4242 practice ln', SHOOT_AT, i, 'Bonney Lake photo ' + i, 'https://media.invalid/bl' + i + '.jpg']);
  const start = { at: SHOOT_AT, city: 'Bonney Lake', status: 'Ready', ready: '2026-11-18', page: OLD, photos: 3, pics, fetch: true };
  const tac = { kind: 'order', addr: F.HOME + ', Tacoma, WA 98402', order: '900', d: 'B' }, tappt = { kind: 'appt', addr: F.HOME, day: 'December 19' };
  const look = x => { const sh = x.f.book.getSheetByName('Photo shoots').getDataRange().getValues()[1], ph = x.f.book.getSheetByName('Shoot photos').getDataRange().getValues().slice(1);
    return { row: [sh[1], sh[2], sh[7], sh[8], sh[9], sh[12]], keyed: ph.filter(p => p[0] === '4242 practice ln').map(p => p[1] + ' | ' + p[3]), aside: ph.filter(p => /^set aside/.test(p[0])).length }; };
  const w = runs(start, [[tac, tappt, { kind: 'ready', addr: F.HOME }]]), lw = look(w);
  check('syncPhotos: the same street in another city takes the row: Bonney Lake’s Ready, link and photo count go, its photos are set aside, and a "ready" email with the old link isn’t taken',
    [lw.row, lw.keyed, lw.aside, w.fetches, w.read], [[F.HOME + ', Tacoma, WA 98402', 'Scheduled', '', 'https://view.rainierrephoto.com/d/' + 'B'.repeat(32), '', ''], [], 3, 0, '']);
  const t = runs(start, [[tac, tappt, { kind: 'ready', addr: F.HOME, d: 'B' }]]), lt = look(t);
  check('syncPhotos: ...a "ready" email naming no city after the new booking, linked to its own order: Tacoma’s photos, under its own address, never Bonney Lake’s',
    [lt.row.slice(0, 3), lt.row[4], lt.keyed, lt.aside, t.fetches], [[F.HOME + ', Tacoma, WA 98402', 'Ready', '2026-11-20'], 2, [F.HOME + ', Tacoma, WA 98402 | Front', F.HOME + ', Tacoma, WA 98402 | Kitchen'], 3, 1]);
  const t2 = runs(start, [[tac, tappt, { kind: 'ready', addr: F.HOME, d: 'B' }], [tac, tappt, { kind: 'ready', addr: F.HOME, d: 'B' }]]), lt2 = look(t2);
  check('syncPhotos: ...and the next sync over the same emails changes nothing (no second clear, no second fetch)', [lt2, t2.fetches], [lt, 1]);
  const keep = runs(start, [[{ kind: 'order', addr: SHOOT_AT, order: '555' }]]), lk = look(keep);
  check('syncPhotos: the same home’s own order: its photos stay', [lk.row[4], lk.keyed.length, lk.aside], [3, 3, 0]);
  const stray = runs(Object.assign({}, start, { pics: pics.concat([['4242 practice ln', '4242 Practice Ln E, Tacoma', 1, 'Tacoma photo', 'https://media.invalid/t.jpg']]) }), [[{ kind: 'order', addr: SHOOT_AT, order: '555' }]]), ls = look(stray);
  check('syncPhotos: a photo under this key whose address names another city is set aside, and the count is what’s left (no delivery here to list them again)', [ls.keyed.length, ls.aside, ls.row[4]], [3, 1, 3]);
  const re = runs(Object.assign({}, start, { pics: pics.concat([['4242 practice ln', '4242 Practice Ln E, Tacoma', 1, 'Tacoma photo', 'https://media.invalid/t.jpg']]) }), [[{ kind: 'order', addr: SHOOT_AT, order: '555' }, { kind: 'ready', addr: F.HOME }]]), lr = look(re);
  check('syncPhotos: ...with its own delivery here, the whole list is made again from it, once (no doubles)', [lr.keyed, lr.row[4], lr.aside], [[SHOOT_AT + ' | Front', SHOOT_AT + ' | Kitchen'], 2, 4]);
  const own = runs(Object.assign({}, start, { at: F.HOME, city: '' }), [[{ kind: 'order', addr: SHOOT_AT, order: '555' }]]), lo = look(own);
  check('syncPhotos: a row with no city whose own order (the same delivery link) names the city: not another home, its photos stay', [lo.row[0], lo.row[4], lo.keyed.length, lo.aside], [SHOOT_AT, 3, 3, 0]);
  const own2 = runs(Object.assign({}, start, { at: F.HOME, city: '' }), [[{ kind: 'appt', addr: SHOOT_AT, day: 'December 19' }, { kind: 'order', addr: SHOOT_AT, order: '555' }]]), lo2 = look(own2);
  check('syncPhotos: ...also when its booking email names the city first and the order with that link comes after', [lo2.row[4], lo2.keyed.length, lo2.aside], [3, 3, 0]);
  const typo = runs(Object.assign({}, start, { city: 'Tehaleh' }), [[{ kind: 'order', addr: SHOOT_AT, order: '555' }]]), ly = look(typo);
  check('syncPhotos: a City (M) that differs from the row’s own address never makes its own order look like another home’s', [ly.row[4], ly.keyed.length, ly.aside], [3, 3, 0]);
  const amb = runs(Object.assign({}, start, { at: F.HOME, city: '', pics: pics.map(p => [p[0], F.HOME].concat(p.slice(2))) }), [[tac, tappt, { kind: 'ready', addr: F.HOME, d: 'B' }]]), la = look(amb);
  check('syncPhotos: a row with photos whose city was never known, then Tacoma books the street: those photos are set aside (whose they were can’t be told), and Tacoma’s own come in',
    [la.row[0], la.row[1], la.keyed, la.aside, amb.fetches], [F.HOME + ', Tacoma, WA 98402', 'Ready', [F.HOME + ', Tacoma, WA 98402 | Front', F.HOME + ', Tacoma, WA 98402 | Kitchen'], 3, 1]);
  const two = runs(start, [[{ kind: 'order', addr: SHOOT_AT, order: '555', d: 'C' }, { kind: 'ready', addr: F.HOME, d: 'C' }, { kind: 'ready', addr: F.HOME, d: 'E' }]]), l2 = look(two);
  const both = runs(start, [[{ kind: 'order', addr: SHOOT_AT, order: '555', d: 'C' }, { kind: 'ready', addr: F.HOME, d: 'C' }, { kind: 'ready', addr: SHOOT_AT, d: 'E' }]]), wl = both.f.book.getSheetByName('What happened');
  check('syncPhotos: two verified deliveries for the row (main photos, then add-ons): neither is written down as unmatched', wl ? wl.getDataRange().getValues().slice(1).filter(r => /^Photos ready/.test(String(r[2]))).length : 0, 0);
  check('syncPhotos: the row’s own verified "ready" email isn’t lost to a later unlinked one', [l2.row[1], l2.row[2], l2.row[3]], ['Ready', '2026-11-20', 'https://view.rainierrephoto.com/d/' + 'C'.repeat(32)]);
  { const held = runs({ at: '', city: '', appt: '' }, [[{ kind: 'ready', addr: '77 Oak Ave', d: 'C' }], [{ kind: 'ready', addr: '77 Oak Ave', d: 'C' }]]), wt = held.f.book.getSheetByName('What happened');
  const lines = wt ? wt.getDataRange().getValues().slice(1).filter(r => /^Photos ready from Rainier for “77 Oak Ave”/.test(String(r[2]))) : [];
  check('syncPhotos: a "ready" email no row can take is written down once for Chris (What happened), over two syncs', [lines.length, lines[0] && lines[0][3], lines[0] && lines[0][4]], [1, 'https://view.rainierrephoto.com/d/' + 'C'.repeat(32), 'Photo sync']); }
  const legacy = runs(Object.assign({}, start, { at: F.HOME, city: '' }), [[{ kind: 'order', addr: SHOOT_AT, order: '555' }, tac]]), lg = look(legacy);
  check('syncPhotos: a row written without its city: its own order names Bonney Lake, then Tacoma books the street: Bonney Lake’s photos go with it', [lg.row[0], lg.row[4], lg.keyed, lg.aside], [F.HOME + ', Tacoma, WA 98402', '', [], 3]);
  const back = runs(start, [[tac, { kind: 'order', addr: SHOOT_AT, order: '556' }]]), lb = look(back);
  check('syncPhotos: Tacoma, then Bonney Lake again within one sync: the row’s own Bonney Lake photos stay', [lb.row[0], lb.row[4], lb.keyed.length, lb.aside], [SHOOT_AT, 3, 3, 0]);
  const hist = runs(start, [[{ kind: 'order', addr: SHOOT_AT, order: '555' }, { kind: 'appt', addr: F.HOME + ', Tacoma, WA 98402', day: 'December 19' }]]), hr = hist.f.book.getSheetByName('Photo shoots').getDataRange().getValues()[1];
  check('syncPhotos: Bonney Lake’s order, then Tacoma’s booking: none of Bonney Lake’s order facts are written on the row Tacoma now holds', [hr[1], hr[2], hr[3], hr[4], hr[5], hr[8]], [F.HOME + ', Tacoma, WA 98402', 'Scheduled', '', '', '', '']); }
{ const seen = o => { const f = fresh(o); f.book.getSheetByName('Photo shoots').getRange(2, 7).setValue('2026-11-01'); const E = loadEngine({ books: { P: f.book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' }), v = E.call('sellerView_', F.CODE); return (v.marketing || []).some(m => /photos ordered/i.test(m.what)); };
  check('seller portal: "Photos ordered" shows for this home’s own shoot, never for the same street in another city', [seen({}), seen({ at: F.HOME + ', Tacoma, WA 98402', city: 'Tacoma' }), seen({ at: '4242 Practice Ln W, Bonney Lake, WA 98391' }), seen({ at: '4242 Practice Ln, Bonney Lake, WA 98391' })], [true, false, false, false]); }
// Round 8: a row changing hands is whole at every write: a reader in the middle, or a run that stops there, never sees one home's status, link or photos under the other's address
{ const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'office', 'index.html'), 'utf8');
  const grab = name => { const i = html.indexOf('function ' + name + '('); let j = html.indexOf('{', i), d = 0; for (; j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}' && --d === 0) break; } return html.slice(i, j + 1); };
  const S = {}, office = new Function('S', ['hk', 'photoUnit', 'photoStreet', 'photoCityName', 'photoCity', 'photoPage', 'photoHomeOf', 'shoots', 'shootFor'].map(grab).join('\n') + '; return { shootFor };')(S);
  const OLD = 'https://view.rainierrephoto.com/d/' + 'A'.repeat(32), NEW = 'https://view.rainierrephoto.com/d/' + 'B'.repeat(32);
  const start = { at: SHOOT_AT, city: 'Bonney Lake', status: 'Ready', ready: '2026-11-18', page: OLD, photos: 3, pics: [1, 2, 3].map(i => ['4242 practice ln', SHOOT_AT, i, 'Bonney Lake photo ' + i, 'https://media.invalid/bl' + i + '.jpg']) };
  const emails = [{ kind: 'order', addr: F.HOME + ', Tacoma, WA 98402', order: '900', d: 'B' }, { kind: 'appt', addr: F.HOME, day: 'December 19' }, { kind: 'ready', addr: F.HOME, d: 'B' }];
  const mutex = { held: false }, Lock = { getScriptLock: () => ({ tryLock: () => (mutex.held ? false : (mutex.held = true)), waitLock: () => { mutex.held = true; }, releaseLock: () => { mutex.held = false; }, hasLock: () => mutex.held }), getDocumentLock: () => Lock.getScriptLock(), getUserLock: () => Lock.getScriptLock() };
  const engine = f => { const msgs = emails.map(mk), E = loadEngine({ books: { P: f.book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid', gmail: { search: () => [{ getMessages: () => msgs }], getAliases: () => [] }, fetch: () => ({ getContentText: () => PAGE }) }); E.ctx.LockService = Lock; return E; };
  const tab = (f, n) => (f.book.getSheetByName(n) ? f.book.getSheetByName(n).getDataRange().getValues() : []);
  const read = (f, E) => {   // everything a reader sees at this moment: the row, its photo list, the Office's listing line and the seller portal
    const row = tab(f, 'Photo shoots')[1], c = E.call('photoCity_', row[1]) || E.call('photoCityName_', row[12]), keyed = tab(f, 'Shoot photos').slice(1).filter(p => p[0] === '4242 practice ln');
    S.sheet = { shoots: tab(f, 'Photo shoots').slice(1), listings: tab(f, 'Listings').slice(1), sellers: tab(f, 'Sellers').slice(1) };
    const sh = office.shootFor(F.HOME), v = E.call('sellerView_', F.CODE);
    return { c, link: String(row[8] || ''), status: String(row[2] || ''), count: row[9], keyed: keyed.map(p => E.call('photoCity_', p[1])), office: sh ? String(sh.page || '') : null, portal: (v.marketing || []).some(m => /photos ordered/i.test(m.what)) }; };
  const whole = x => !(Number(x.count) > 0 && x.keyed.length !== Number(x.count)) && (x.c === 'bonney lake' ? [OLD, ''].includes(x.link) && x.keyed.every(k => k === 'bonney lake') && (x.office === null || [OLD, ''].includes(x.office))
    : x.c === 'tacoma' ? [NEW, ''].includes(x.link) && x.keyed.every(k => k === 'tacoma') && x.office === null && !x.portal : false);
  const clean = (() => { const f = fresh(start), E = engine(f); E.call('syncPhotos'); return read(f, E); })();
  check('round 8: a clean transfer ends as Tacoma’s, whole', [clean.c, clean.link, clean.status, clean.count, clean.keyed, clean.office, clean.portal], ['tacoma', NEW, 'Ready', 2, ['tacoma', 'tacoma'], null, false]);
  let writes = 0; { const f = fresh(start), E = engine(f), t = f.book._touch.bind(f.book); f.book._touch = (n, r) => { t(n, r); writes++; }; E.call('syncPhotos'); }
  const bad = [];
  for (let k = 1; k <= writes; k++) {   // stop the run after write k, read everything there, then let the next sync finish it
    const f = fresh(start), E = engine(f), t = f.book._touch.bind(f.book); let w = 0, seen = [];
    f.book._touch = (n, r) => { t(n, r); if (++w === k) { const x = read(f, E); seen.push(x); if (!whole(x)) bad.push('stopped after write ' + k + ': ' + JSON.stringify(x)); throw new Error('stopped'); } };
    try { E.call('syncPhotos'); } catch (e) { }
    f.book._touch = t; const E2 = engine(f); E2.call('syncPhotos'); const x = read(f, E2);
    if (JSON.stringify(x) !== JSON.stringify(clean)) bad.push('after write ' + k + ', the next sync ended at ' + JSON.stringify(x));
    if (mutex.held) bad.push('lock left held after write ' + k); }
  check('round 8: stopped after any of its ' + writes + ' writes (including after the new link and status, before any later write), every reader sees one home whole, and the next sync recovers to the clean result', bad.slice(0, 3), []);
  { const f = fresh(start), E = engine(f), t = f.book._touch.bind(f.book), mid = []; let second = null;
    f.book._touch = (n, r) => { t(n, r); mid.push(whole(read(f, E))); if (second === null) { const before = JSON.stringify(tab(f, 'Photo shoots')) + JSON.stringify(tab(f, 'Shoot photos')); f.book._touch = t; engine(f).call('syncPhotos'); second = before === JSON.stringify(tab(f, 'Photo shoots')) + JSON.stringify(tab(f, 'Shoot photos')); f.book._touch = (n2, r2) => { t(n2, r2); mid.push(whole(read(f, E))); }; } };
    E.call('syncPhotos'); f.book._touch = t;
    check('round 8: a read between every write of a sync sees one home whole; a second sync started meanwhile waits (writes nothing); the first still ends clean', [mid.every(Boolean), mid.length > 3, second, JSON.stringify(read(f, E)) === JSON.stringify(clean)], [true, true, true, true]); }
  { const f = fresh(start), E = engine(f); f.book.getSheetByName('Photo shoots').getRange(1, 1).getValue(); const g = f.book.getSheetByName('Photo shoots'), gr = g.getRange.bind(g);
    let once = true; g.getRange = (a, b, c, d) => { const R = gr(a, b, c, d); if (a === 2 && b === 2 && c === 1 && d === 13 && once) { const sv = R.setValues.bind(R); R.setValues = v => { once = false; sv(v); g.getRange(2, 2).setValue(SHOOT_AT); return R; }; } return R; };   // someone else's write lands on the row just as it changes hands
    E.call('syncPhotos'); once = true; E.call('syncPhotos'); g.getRange = gr; const x = read(f, E), notes = tab(f, 'What happened').filter(r => /^held: 4242 practice ln /.test(String(r[3])));
    check('round 8: a row that doesn’t read back as the new home after the change: nothing of the new home’s is written under it, and Chris is told once', [x.link, x.status, x.count, x.keyed.length, notes.length], ['', '', '', 0, 1]); }
  { const f = fresh(start), props = { SHEET_ID: 'P', OFFICE_KEY: KEY }, older = [{ kind: 'order', addr: SHOOT_AT, order: '555' }].map(mk);   // run A read only the older emails; run B read later (Tacoma's booking) and wrote first
    const B = loadEngine({ books: { P: f.book }, props, me: 'agent@practice.invalid', gmail: { search: () => [{ getMessages: () => emails.map(mk) }], getAliases: () => [] }, fetch: () => ({ getContentText: () => PAGE }) });
    const A = loadEngine({ books: { P: f.book }, props, me: 'agent@practice.invalid', gmail: { search: () => [{ getMessages: () => older }], getAliases: () => [] } });
    const real = Date.now, t0 = real() - 60000; B.call('syncPhotos'); Object.assign(A.props, B.props); const after = JSON.stringify(tab(f, 'Photo shoots')) + JSON.stringify(tab(f, 'Shoot photos'));
    Date.now = () => t0; try { A.call('syncPhotos'); } finally { Date.now = real; }
    check('round 8: a run whose emails were read before another run’s write never writes its older emails over it', JSON.stringify(tab(f, 'Photo shoots')) + JSON.stringify(tab(f, 'Shoot photos')) === after, true); }
  // Round 9: a row is shown only once it names its own city, and that city is written (and read back) before any status, link or photos go on it: a row that never had a city, and a new row
  const engineFor = (f, list) => { const msgs = list.map(mk), E = loadEngine({ books: { P: f.book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid', gmail: { search: () => [{ getMessages: () => msgs }], getAliases: () => [] }, fetch: () => ({ getContentText: () => PAGE }) }); E.ctx.LockService = Lock; return E; };
  const readAny = (f, E) => { const row = tab(f, 'Photo shoots')[1]; if (row && (row[8] || /ordered|ready|scheduled/i.test(String(row[2]))) && !(String(row[13] || '') && E.call('photoCity_', row[1]))) return { c: 'facts before identity', row };   // a booking's facts are never on a row before its home (with city) and booking are
    if (!row) { S.sheet = { shoots: [], listings: tab(f, 'Listings').slice(1), sellers: tab(f, 'Sellers').slice(1) }; return { c: 'none', link: '', status: '', count: '', keyed: [], office: office.shootFor(F.HOME) ? '?' : null, portal: (E.call('sellerView_', F.CODE).marketing || []).some(m => /photos ordered/i.test(m.what)) }; } return read(f, E); };
  const fine = (x, links) => !x.row && !(Number(x.count) > 0 && x.keyed.length !== Number(x.count)) && x.keyed.every(k => k === x.c)
    && (x.c === 'none' ? x.office === null && !x.portal
      : !x.c || x.c === '?' ? x.office === null && !x.portal && x.link === '' && !/ordered|ready/i.test(x.status)   // no city on the row: nothing shown, and nothing of a booking's on it
      : (links[x.c] || ['']).includes(x.link) && (x.c === 'bonney lake' ? (x.office === null || x.office === x.link) : x.office === null && !x.portal));
  const sweep = (name, setup, list, links, want) => {
    const go = () => { const f = setup(); return { f, E: engineFor(f, list) }; };
    const c0 = go(); c0.E.call('syncPhotos'); const clean = readAny(c0.f, c0.E);
    check(name + ': the clean run ends whole', [clean.c, clean.link, clean.office, clean.portal], want);
    let writes = 0; { const { f, E } = go(), t = f.book._touch.bind(f.book); f.book._touch = (n2, r) => { t(n2, r); writes++; }; E.call('syncPhotos'); }
    const bad = [];
    for (let k = 1; k <= writes; k++) { const { f, E } = go(), t = f.book._touch.bind(f.book); let w = 0;
      f.book._touch = (n2, r) => { t(n2, r); if (++w === k) { const x = readAny(f, E); if (!fine(x, links)) bad.push('stopped after write ' + k + ': ' + JSON.stringify(x)); throw new Error('stopped'); } };
      try { E.call('syncPhotos'); } catch (e) { }
      f.book._touch = t; const E2 = engineFor(f, list); E2.call('syncPhotos'); const x = readAny(f, E2);
      if (JSON.stringify(x) !== JSON.stringify(clean)) bad.push('after write ' + k + ', the next sync ended at ' + JSON.stringify(x)); }
    { const { f, E } = go(), t = f.book._touch.bind(f.book); let second = null;
      f.book._touch = (n2, r) => { t(n2, r); const x = readAny(f, E); if (!fine(x, links)) bad.push('read between writes: ' + JSON.stringify(x));
        if (second === null) { const before = JSON.stringify(tab(f, 'Photo shoots')); f.book._touch = t; engineFor(f, list).call('syncPhotos'); second = before === JSON.stringify(tab(f, 'Photo shoots')); if (!second) bad.push('a second sync wrote meanwhile'); f.book._touch = (n3, r3) => { t(n3, r3); const y = readAny(f, E); if (!fine(y, links)) bad.push('read between writes: ' + JSON.stringify(y)); }; } };
      E.call('syncPhotos'); }
    check(name + ': stopped after any of its ' + writes + ' writes, or read between them with a second sync meanwhile: never shown before the row names its city, and the next sync recovers to the clean result', bad.slice(0, 3), []); };
  const noCity = () => fresh({ at: F.HOME, city: '', appt: '', pics: [] }), noRow = () => { const f = fresh({ appt: '', pics: [] });   // the Shoot photos tab already there, as on the real Sheet
   f.book.getSheetByName('Photo shoots').rows.splice(1); return f; };
  const tacOrder = [{ kind: 'order', addr: F.HOME + ', Tacoma, WA 98402', order: '900', d: 'B' }, { kind: 'ready', addr: F.HOME, d: 'B' }], blOrder = [{ kind: 'order', addr: SHOOT_AT, order: '901', d: 'B' }, { kind: 'ready', addr: F.HOME, d: 'B' }];
  sweep('round 9: a row with no city, then Tacoma’s order and delivery (only Bonney Lake is listed)', noCity, tacOrder, { tacoma: ['', NEW] }, ['tacoma', NEW, null, false]);
  sweep('round 9: a row with no city, then this home’s own order and delivery', noCity, blOrder, { 'bonney lake': ['', NEW] }, ['bonney lake', NEW, NEW, true]);
  sweep('round 9: no row yet, then Tacoma’s order and delivery', noRow, tacOrder, { tacoma: ['', NEW] }, ['tacoma', NEW, null, false]);
  sweep('round 9: no row yet, then this home’s own order and delivery', noRow, blOrder, { 'bonney lake': ['', NEW] }, ['bonney lake', NEW, NEW, true]);
  { const f = fresh({ at: F.HOME, city: '', status: 'Ready', page: OLD, photos: 2 }), E = engineFor(f, []); f.book.getSheetByName('Photo shoots').getRange(2, 7).setValue('2026-11-01'); const x = read(f, E);
    check('round 9: a row that never named its city (status, link and photos on it): the Office and the seller portal refuse it, even with one listing under the key', [x.office, x.portal], [null, false]); }
  { const OLDL = 'https://view.rainierrephoto.com/d/' + 'C'.repeat(32), f = fresh({ at: F.HOME, city: '', appt: '', status: 'Ready', order: '555', page: OLDL, photos: 1, pics: [['4242 practice ln', F.HOME, 1, 'Unknown photo', 'https://media.invalid/u.jpg']] }), E = engineFor(f, [{ kind: 'order', addr: F.HOME + ', Tacoma, WA 98402', order: '555', d: 'B' }]); E.call('syncPhotos');
    const r = tab(f, 'Photo shoots')[1], keyed = tab(f, 'Shoot photos').slice(1).filter(p => p[0] === '4242 practice ln');
    check('round 9: a city-less row with photos, then an order with the same number but another delivery link names a city: those photos aren’t ruled its own (set aside), the link is the order’s', [r[8], r[9], keyed.length], ['https://view.rainierrephoto.com/d/' + 'B'.repeat(32), '', 0]); }
  // Round 10: a street written with or without its direction is this home only when its order proves it (the same order number, or a delivery link the row already has)
  { const SHORT = '4242 Practice Ln, Bonney Lake, WA 98391', start10 = { at: SHORT, city: 'Bonney Lake', status: 'Ready', ready: '2026-11-18', order: '555', page: OLD, photos: 3, pics: [1, 2, 3].map(i => ['4242 practice ln', SHORT, i, 'Short-street photo ' + i, 'https://media.invalid/s' + i + '.jpg']) };
    const read10 = (f, E) => { const row = tab(f, 'Photo shoots')[1], keyed = tab(f, 'Shoot photos').slice(1).filter(p => p[0] === '4242 practice ln');
      S.sheet = { shoots: tab(f, 'Photo shoots').slice(1), listings: tab(f, 'Listings').slice(1), sellers: tab(f, 'Sellers').slice(1) }; const sh = office.shootFor(F.HOME);
      return { st: E.call('photoStreet_', row[1]), link: String(row[8] || ''), status: String(row[2] || ''), count: row[9], keyed: keyed.map(p => E.call('photoStreet_', p[1])), office: sh ? String(sh.page || '') : null }; };
    const ok10 = (x, allowed, own) => !(Number(x.count) > 0 && x.keyed.length !== Number(x.count)) && x.keyed.every(k => k === x.st || (own && x.office === null && ['4242 practice ln', '4242 practice ln e'].includes(k)))   // the row's own proven photos may carry either spelling while the row is relabeled, unseen
      && (x.st === '4242 practice ln' ? x.office === null && [OLD, ''].concat(own ? allowed : []).includes(x.link) : allowed.includes(x.link) && (x.office === null || x.office === x.link));
    const sweep10 = (name, list, allowed, want, own) => {
      const c0 = fresh(start10), E0 = engineFor(c0, list); E0.call('syncPhotos'); const clean = read10(c0, E0);
      check(name + ': the clean run', [clean.st, clean.link, clean.status, clean.count, clean.keyed.length, clean.office], want);
      let writes = 0; { const f = fresh(start10), E = engineFor(f, list), t = f.book._touch.bind(f.book); f.book._touch = (a, b) => { t(a, b); writes++; }; E.call('syncPhotos'); }
      const bad = [];
      for (let k = 1; k <= writes; k++) { const f = fresh(start10), E = engineFor(f, list), t = f.book._touch.bind(f.book); let w = 0;
        f.book._touch = (a, b) => { t(a, b); const x = read10(f, E); if (!ok10(x, allowed, own)) bad.push('read after write ' + (w + 1) + ': ' + JSON.stringify(x)); if (++w === k) throw new Error('stopped'); };
        try { E.call('syncPhotos'); } catch (e) { }
        f.book._touch = t; const E2 = engineFor(f, list); E2.call('syncPhotos'); const x = read10(f, E2); if (JSON.stringify(x) !== JSON.stringify(clean)) bad.push('after write ' + k + ', the next sync ended at ' + JSON.stringify(x)); }
      check(name + ': read after every one of its ' + writes + ' writes, and stopped after each then recovered: ' + (own ? 'nothing half-moved is ever shown' : 'the short street’s link, Ready and photos never show under "Ln E"'), bad.slice(0, 3), []); };
    const E10 = F.HOME + ', Bonney Lake, WA 98391';
    sweep10('round 10: a Ready row written "Ln", then another order for "Ln E" with no delivery link', [{ kind: 'order', addr: E10, order: '900', nolink: true }], [''], ['4242 practice ln e', '', 'Ordered', '', 0, '']);
    sweep10('round 10: ...the same, with a new delivery link and its "ready" email', [{ kind: 'order', addr: E10, order: '900', d: 'B' }, { kind: 'ready', addr: F.HOME, d: 'B' }], ['', NEW], ['4242 practice ln e', NEW, 'Ready', 2, 2, NEW]);
    sweep10('round 10: the row’s own order (the same number and delivery link) written with the direction: the same home, its link, Ready and photos stay, relabeled', [{ kind: 'order', addr: E10, order: '555' }], [OLD], ['4242 practice ln e', OLD, 'Ready', 3, 3, OLD], true);
    sweep10('round 10: its own delivery link with another order number, written with the direction: the same home', [{ kind: 'order', addr: E10, order: '901' }], [OLD], ['4242 practice ln e', OLD, 'Ready', 3, 3, OLD], true);
    sweep10('round 10: the row’s own order number with a new delivery link: the old delivery’s Ready, count and photos go first', [{ kind: 'order', addr: E10, order: '555', d: 'B' }, { kind: 'ready', addr: F.HOME, d: 'B' }], ['', NEW], ['4242 practice ln e', NEW, 'Ready', 2, 2, NEW], true);
    { const f = fresh(start10), E = engineFor(f, [{ kind: 'order', addr: E10, order: '555', nolink: true }]); E.call('syncPhotos'); const x = read10(f, E);
      check('round 10: the row’s own order number (its Order column), written with the direction and no link: the same home, its photos stay', [x.st, x.link, x.status, x.count], ['4242 practice ln e', OLD, 'Ready', 3]); }
    { const f = noRow(), list = [{ kind: 'appt', addr: SHORT, day: 'December 12' }, { kind: 'order', addr: E10, order: '555' }], got = [];
      for (let i = 0; i < 2; i++) { const E = engineFor(f, list); E.call('syncPhotos'); const row = tab(f, 'Photo shoots')[1]; got.push([E.call('photoStreet_', row[1]), String(row[11] || ''), String(row[13] || '')]); }
      check('round 10: a booking email written "Ln", then the first order for "Ln E", on a row holding only that booking: the same home, its time kept on every sync', got.map(g => g.join(' | ')), [0, 1].map(() => ['4242 practice ln e', appt('December 12'), 'o:555 a:m0'].join(' | '))); }
    { const f = fresh(Object.assign({}, start10, { pics: start10.pics.map(p => ['4242 practice ln', SHOOT_AT].concat(p.slice(2))) })), E = engineFor(f, [{ kind: 'appt', addr: SHORT, day: 'December 12' }]); E.call('syncPhotos'); const row = tab(f, 'Photo shoots')[1];
      check('round 10: a Ready row written "Ln" whose photo list says "Ln E" (written by an older sync), with no delivery email left to list it again: its photos stay', [row[2], row[9], tab(f, 'Shoot photos').slice(1).filter(p => p[0] === '4242 practice ln').length], ['Ready', 3, 3]); }
    [['with its link and Ready (no photos listed yet)', [4], { pics: [], photos: '' }], ['with only its photo list', [3, 4, 8, 9, 10], {}]].forEach(([what, cols, o]) => { const f = fresh(Object.assign({}, start10, o)); cols.forEach(c => f.book.getSheetByName('Photo shoots').getRange(2, c).setValue(''));
      const E = engineFor(f, [{ kind: 'order', addr: E10, order: '900', d: 'B' }]); E.call('syncPhotos'); const x = read10(f, E);
      check('round 10: a row with no order number yet but ' + what + ', then a first order for "Ln E": not shown to be this home, so nothing of the old delivery stays', [x.st, x.link, x.status, x.count, x.keyed.length], ['4242 practice ln e', NEW, 'Ordered', '', 0]); });
    const syncs = (f, lists) => lists.map(list => { const E = engineFor(f, list); E.call('syncPhotos'); const row = tab(f, 'Photo shoots')[1], x = read10(f, E);
      return [x.st, x.status, x.link ? x.link.slice(-1) : '', x.count, x.keyed.join('/'), String(row[3]), String(row[11] || ''), String(row[13] || ''), E.log.fetches.length].join(' | '); });
    const held10 = f => tab(f, 'What happened').filter(r => /Photo sync/.test(String(r[4]))).length;
    { const f = noRow(), L = [{ kind: 'appt', id: 'X', addr: SHORT, day: 'December 12' }, { kind: 'order', addr: E10, order: '555' }, { kind: 'appt', id: 'Y', addr: SHORT, day: 'December 13' }];
      check('round 10 review: a booking, the order for "Ln E", then a new booking written "Ln" (round 11: maybe another home’s): the same home on every sync, nothing cleared, and the new time held off it, Chris told once', [syncs(f, [L, L, L]), held10(f)], [[0, 1, 2].map(() => ['4242 practice ln e', 'Ordered', 'A', '', '', '555', appt('December 12'), 'o:555 a:X', 0].join(' | ')), 1]); }
    { const f = fresh(Object.assign({}, start10, { at: SHOOT_AT, n: 'o:555 a:', pics: start10.pics.map(p => [p[0], SHOOT_AT].concat(p.slice(2))) })), L = [{ kind: 'appt', id: 'X', addr: SHORT }, { kind: 'order', addr: E10, order: '555' }, { kind: 'ready', addr: SHOOT_AT }];
      check('round 10 review: a Ready row at "Ln E" whose booking email writes "Ln" (round 11: its Booking names none, so it may be another home’s): its photos, time and city stay, the booking held, Chris told once', [syncs(f, [L, L]), held10(f)], [[0, 1].map(() => ['4242 practice ln e', 'Ready', 'A', 3, '4242 practice ln e/4242 practice ln e/4242 practice ln e', '555', appt('December 12'), 'o:555 a:', 0].join(' | ')), 1]); }
    { const f = noRow(), L1 = [{ kind: 'order', addr: E10, order: '555' }, { kind: 'ready', addr: SHOOT_AT }], L2 = L1.concat([{ kind: 'appt', id: 'X', addr: SHORT }]);
      check('round 10 review: the order and its photos first, then a booking email written "Ln" (round 11: held, Chris told once): never cleared, nothing fetched again', [syncs(f, [L1, L2, L2]).map(x => x.split(' | ').slice(0, 5).concat(x.split(' | ')[8]).join(' | ')), held10(f)], [['4242 practice ln e | Ready | A | 2 | 4242 practice ln e/4242 practice ln e | 1', '4242 practice ln e | Ready | A | 2 | 4242 practice ln e/4242 practice ln e | 0', '4242 practice ln e | Ready | A | 2 | 4242 practice ln e/4242 practice ln e | 0'], 1]); }
    { const NOC = '4242 Practice Ln', f = fresh(Object.assign({}, start10, { at: NOC, city: '', pics: start10.pics.map(p => [p[0], NOC].concat(p.slice(2))) })), L = [{ kind: 'order', addr: E10, order: '555' }, { kind: 'ready', addr: F.HOME }];
      check('round 10 review: a row with no city, written "Ln", whose own order (its number and link) names "Ln E, Bonney Lake": its photos are relabeled with it and never fetched again', syncs(f, [L, L]).map(x => x.split(' | ').slice(0, 5).concat(x.split(' | ')[8]).join(' | ')), [0, 1].map(() => '4242 practice ln e | Ready | A | 3 | 4242 practice ln e/4242 practice ln e/4242 practice ln e | 0')); }
    { const f = fresh(Object.assign({}, start10, { pics: start10.pics.map(p => [p[0], SHOOT_AT].concat(p.slice(2))) })), E = engineFor(f, [{ kind: 'ready', addr: '4242 Practice Ln W', d: 'C' }]); E.call('syncPhotos'); const x = read10(f, E);
      check('round 10 review: a "ready" email the row can’t take (another home’s) never sets aside the list it already has', [x.st, x.status, x.count, x.keyed.length], ['4242 practice ln', 'Ready', 3, 3]); }
    { const f = fresh(Object.assign({}, start10, { n: 'o:555 a:X' })), L = [{ kind: 'order', addr: SHORT, order: '555' }, { kind: 'appt', id: 'X', addr: SHORT, day: 'December 12' }, { kind: 'appt', id: 'Y', addr: E10, day: 'December 13' }];
      check('round 10 review: a Ready row written "Ln", then a booking written "Ln E" (round 11: maybe another home’s): the row, its photos and its own time stay; the booking is held, Chris told once', [syncs(f, [L, L, L]), held10(f)], [[0, 1, 2].map(() => ['4242 practice ln', 'Ready', 'A', 3, '4242 practice ln/4242 practice ln/4242 practice ln', '555', appt('December 12'), 'o:555 a:X', 0].join(' | ')), 1]); }
    [['its booking email first', [{ kind: 'appt', id: 'Y', addr: E10, day: 'December 13' }, { kind: 'order', addr: E10, order: '900', d: 'B' }], 'Ordered'], ['its order first', [{ kind: 'order', addr: E10, order: '900', d: 'B' }, { kind: 'appt', id: 'Y', addr: E10, day: 'December 13' }], 'Scheduled']].forEach(([what, L, status]) => { const f = fresh(start10);
      check('round 10 review: a Ready row written "Ln", then another home’s booking and order for "Ln E" (' + what + '): that home’s time comes with it from the first sync, nothing of the old delivery, and no note (it isn’t held)', [syncs(f, [L, L]), held10(f)], [[0, 1].map(() => ['4242 practice ln e', status, 'B', '', '', '900', appt('December 13'), 'o:900 a:Y', 0].join(' | ')), 0]); });
    { const f = noRow(), L = [{ kind: 'order', addr: SHORT, order: '555' }, { kind: 'appt', id: 'X', addr: E10 }];
      check('round 10 review: a new row’s order written "Ln", then a booking written "Ln E" (round 11): the booking held off the row on every sync, Chris told once', [syncs(f, [L, L]), held10(f)], [[0, 1].map(() => ['4242 practice ln', 'Ordered', 'A', '', '', '555', '', 'o:555 a:', 0].join(' | ')), 1]); }
    { const f = fresh(Object.assign({}, start10, { n: 'o:555 a:Y' })), L = [{ kind: 'appt', id: 'X', addr: SHORT, day: 'December 12' }, { kind: 'appt', id: 'Y', addr: E10, day: 'December 13' }];
      check('round 10 review: an older booking written "Ln", then the booking the row’s Booking names, written "Ln E": the same home, its photos stay, and a booking email alone never moves the row to its spelling', syncs(f, [L, L]).map(x => x.split(' | ').slice(0, 4).concat(x.split(' | ')[6]).join(' | ')), [0, 1].map(() => ['4242 practice ln', 'Ready', 'A', 3, appt('December 13')].join(' | '))); }
    { const f = fresh(Object.assign({}, start10, { order: 'R-9', n: 'o:555 a:' })), E = engineFor(f, [{ kind: 'order', addr: E10, order: '555', nolink: true }]); E.call('syncPhotos'); const x = read10(f, E);
      check('round 10: the order number the row’s Booking names, written with the direction and no link: the same home, its photos stay', [x.st, x.link, x.status, x.count], ['4242 practice ln e', OLD, 'Ready', 3]); }
    { const f = fresh(Object.assign({}, start10, { at: SHOOT_AT })), E = engineFor(f, [{ kind: 'order', addr: SHOOT_AT, order: '555' }, { kind: 'ready', addr: SHOOT_AT }]); E.call('syncPhotos'); const x = read10(f, E);
      check('round 10: a row at "Ln E" whose photo list says "Ln": that list may be another home’s, so it’s set aside and the delivery listed again', [x.st, x.count, x.keyed.join('|')], ['4242 practice ln e', 2, '4242 practice ln e|4242 practice ln e']); }
    { const f = fresh(start10), E = engineFor(f, [{ kind: 'ready', addr: F.HOME }, { kind: 'order', addr: E10, order: '555', d: 'B' }]); E.call('syncPhotos'); const x = read10(f, E);
      check('round 10: the old delivery’s "ready" email, then a new delivery link on the row’s own order: the old Ready doesn’t come back', [x.st, x.link, x.status, x.count, x.keyed.length], ['4242 practice ln e', NEW, 'Ordered', '', 0]); } }
  // Round 11: a booking email whose street isn't the row's ("Ln" for a row at "Ln E") is never put on the row, whatever order the syncs stop in; only the old listing ("Ln E") is on the Listings tab
  { const OTHER = '4242 Practice Ln, Bonney Lake, WA 98391', start11 = { at: SHOOT_AT, city: 'Bonney Lake', status: 'Ready', ready: '2026-11-18', order: '555', page: OLD, photos: 3, n: 'o:555 a:X', pics: [1, 2, 3].map(i => ['4242 practice ln', SHOOT_AT, i, 'Photo ' + i, 'https://media.invalid/e' + i + '.jpg']) };
    const held10 = f => tab(f, 'What happened').filter(r => /Photo sync/.test(String(r[4]))).length;
    const appt11 = { kind: 'appt', id: 'Z', addr: OTHER, day: 'December 30' }, order11 = { kind: 'order', addr: OTHER, order: '900', d: 'B' };
    const look = (f, E) => { const row = tab(f, 'Photo shoots')[1]; S.sheet = { shoots: tab(f, 'Photo shoots').slice(1), listings: tab(f, 'Listings').slice(1), sellers: tab(f, 'Sellers').slice(1) };
      return { st: E.call('photoStreet_', row[1]), L: String(row[11] || ''), N: String(row[13] || ''), office: JSON.stringify(office.shootFor(F.HOME) || null), read: JSON.stringify(f.call({ read: true })), g: String(f.g() || '') }; };
    const never30 = x => !/December 30|2026-12-30/.test(x.office + x.read + x.g) && (x.st !== '4242 practice ln e' || (x.L === appt('December 12') && x.N === 'o:555 a:X'));
    const sweep11 = (name, lists, want) => {   // lists: one per sync; every write of the last sync is stopped in turn, with a read between writes
      const run = (f, list, hook) => { const E = engineFor(f, list), t = f.book._touch.bind(f.book); if (hook) f.book._touch = (a, b) => { t(a, b); hook(E); }; try { E.call('syncPhotos'); } catch (e) { } f.book._touch = t; return E; };
      const c0 = fresh(start11); let E0; lists.forEach(l => { E0 = run(c0, l); }); E0 = run(c0, lists[lists.length - 1]); const clean = look(c0, E0);
      check(name + ': the clean run, synced again', [clean.st, clean.L, clean.N, held10(c0)], want);
      let writes = 0; { const f = fresh(start11); lists.slice(0, -1).forEach(l => run(f, l)); run(f, lists[lists.length - 1], () => { writes++; }); }
      const bad = [];
      for (let k = 1; k <= writes; k++) { const f = fresh(start11); lists.slice(0, -1).forEach(l => run(f, l)); let w = 0;
        run(f, lists[lists.length - 1], E => { const x = look(f, E); if (!never30(x)) bad.push('read after write ' + (w + 1) + ': ' + JSON.stringify(x)); if (++w === k) throw new Error('stopped'); });
        const E2 = run(f, lists[lists.length - 1]), x = look(f, E2); if (!never30(x) || JSON.stringify([x.st, x.L, x.N]) !== JSON.stringify([clean.st, clean.L, clean.N]) || held10(f) !== 1) bad.push('after write ' + k + ', the next sync ended at ' + JSON.stringify(x) + ' with ' + held10(f) + ' notes'); }
      check(name + ': read after every one of its ' + writes + ' writes, stopped after each then synced again: "Ln"’s December 30 never shows for "Ln E" (Office, photo day, countdown), and Chris is told once', bad.slice(0, 3), []); };
    sweep11('round 11: a Ready row at "Ln E", then a booking for "Ln" with no order', [[appt11]], ['4242 practice ln e', appt('December 12'), 'o:555 a:X', 1]);
    sweep11('round 11: ...then, a sync later, that home’s order for "Ln"', [[appt11], [appt11, order11]], ['4242 practice ln', appt('December 30'), 'o:900 a:Z', 1]);
    { const f = fresh(start11), L = [{ kind: 'order', addr: SHOOT_AT, order: '555' }, appt11]; engineFor(f, L).call('syncPhotos'); f.book.getSheetByName('Photo shoots').getRange(2, 2).setValue(OTHER); engineFor(f, L).call('syncPhotos'); const E = engineFor(f, L); E.call('syncPhotos'); const x = look(f, E);
      check('round 11 review: Chris makes the row’s address match the held booking while the row’s own order (written "Ln E") is still in the window: the booking goes on, and stays on', [x.st, x.L, x.N, held10(f)], ['4242 practice ln e', appt('December 30'), 'o:555 a:Z', 1]); }
    { const SH = '4242 Practice Ln, Bonney Lake, WA 98391', f = fresh(Object.assign({}, start11, { at: SH, pics: start11.pics.map(p => [p[0], SH].concat(p.slice(2))) })), L = [{ kind: 'appt', id: 'Z1', addr: SHOOT_AT, day: 'December 30' }, { kind: 'appt', id: 'Z2', addr: '4242 Practice Ln W, Bonney Lake, WA 98391', day: 'December 31' }, { kind: 'order', addr: SHOOT_AT, order: '900', d: 'B' }];
      const E = engineFor(f, L); E.call('syncPhotos'); const x = look(f, E);
      check('round 11 review: two held bookings ("Ln E", then "Ln W"), then an order for "Ln E": that home’s own booking goes with it; Chris told only about "Ln W"', [x.st, x.L, x.N, tab(f, 'What happened').filter(r => /booking held/.test(String(r[3]))).map(r => /Ln W/.test(String(r[1])))], ['4242 practice ln e', appt('December 30'), 'o:900 a:Z1', [true]]); }
    { const f = fresh(Object.assign({}, start11, { status: 'Booked', order: '', page: '', photos: '', ready: '', pics: [], n: 'o: a:X' })), L = [appt11, { kind: 'order', addr: OTHER, order: '900', d: 'B' }]; f.book.getSheetByName('Photo shoots').getRange(2, 4).setValue(''); const E = engineFor(f, L); E.call('syncPhotos'); const x = look(f, E), row = tab(f, 'Photo shoots')[1];
      check('round 11 review: a row at "Ln E" holding only its booking, then a held booking and an order for "Ln": that order is another home’s, not the row’s first order', [x.st, x.L, x.N, String(row[8]).slice(-1)], ['4242 practice ln', appt('December 30'), 'o:900 a:Z', 'B']); }
    { const SH = '4242 Practice Ln, Bonney Lake, WA 98391', f = fresh(Object.assign({}, start11, { at: SH, status: 'Booked', order: '', page: '', photos: '', ready: '', pics: [], n: 'o: a:X' })), L = [{ kind: 'appt', id: 'X', addr: SH, day: 'December 12' }, { kind: 'appt', id: 'Z', addr: SHOOT_AT, day: 'December 30' }, { kind: 'order', addr: SHOOT_AT, order: '555' }]; f.book.getSheetByName('Photo shoots').getRange(2, 4).setValue('');
      const E = engineFor(f, L); E.call('syncPhotos'); const x = look(f, E);
      check('round 11 review: a booking-only row written "Ln", a booking for "Ln E", then the row’s first order for "Ln E": the row is "Ln E" with that booking from the first sync, and no note', [x.st, x.L, x.N, held10(f)], ['4242 practice ln e', appt('December 30'), 'o:555 a:Z', 0]); }
    [['the booking for "Ln E" last', ['X', 'Z'], 'December 30', 'Z', 1], ['a booking for "Ln" after it', ['Z', 'X'], 'December 12', 'X', 0]].forEach(([what, ids, day, id, notes]) => { const SH = '4242 Practice Ln, Bonney Lake, WA 98391', f = fresh(Object.assign({}, start11, { at: SH, pics: start11.pics.map(p => [p[0], SH].concat(p.slice(2))) })), B = { X: { kind: 'appt', id: 'X', addr: SH, day: 'December 12' }, Z: { kind: 'appt', id: 'Z', addr: SHOOT_AT, day: 'December 30' } };
      const L = ids.map(i => B[i]).concat([{ kind: 'order', addr: SHOOT_AT, order: '555' }]), got = [0, 1].map(() => { const E = engineFor(f, L); E.call('syncPhotos'); const x = look(f, E); return [x.st, x.L, x.N].join(' | '); });
      check('round 11 review: a Ready row written "Ln", a booking for "Ln E", then the row’s own order (its number and link) written "Ln E" (' + what + '): the latest booking is the row’s on every sync (once the row is "Ln E", the older "Ln" booking is held and noted once)', [got, held10(f)], [[0, 1].map(() => ['4242 practice ln e', appt(day), 'o:555 a:' + id].join(' | ')), notes]); });
    { const f = fresh(Object.assign({}, start11, { n: 'o:555 a:X' })), L = [appt11, { kind: 'appt', id: 'X', addr: SHOOT_AT, day: 'December 12' }]; const E = engineFor(f, L); E.call('syncPhotos'); const x = look(f, E);
      check('round 11 review: a held booking older than the row’s own: still never on the row, and Chris is told', [x.L, x.N, held10(f)], [appt('December 12'), 'o:555 a:X', 1]); }
    { const NOC = '4242 Practice Ln', f = fresh(Object.assign({}, start11, { at: NOC, city: '', status: 'Booked', page: '', photos: '', ready: '', pics: [], n: 'o: a:X' })); f.book.getSheetByName('Photo shoots').getRange(2, 4).setValue('');
      const L = [{ kind: 'appt', id: 'X', addr: NOC, day: 'December 12' }, { kind: 'appt', id: 'T', addr: '4242 Practice Ln E, Tacoma, WA 98402', day: 'December 30' }, { kind: 'order', addr: SHOOT_AT, order: '555' }], got = [0, 1].map(() => { const E = engineFor(f, L); E.call('syncPhotos'); const x = look(f, E); return [x.st, x.L, x.N].join(' | '); });
      check('round 11 review: a held booking in another city never stops the row’s own first order: the row keeps its booking', got, [0, 1].map(() => ['4242 practice ln e', appt('December 12'), 'o:555 a:X'].join(' | '))); }
    { const SH = '4242 Practice Ln, Bonney Lake, WA 98391', f = fresh(Object.assign({}, start11, { at: SH, pics: start11.pics.map(p => [p[0], SH].concat(p.slice(2))) })), L = [{ kind: 'appt', id: 'Z', addr: '4242 Practice Ln E', day: 'December 30' }, { kind: 'order', addr: '4242 Practice Ln E, Tacoma, WA 98402', order: '900', d: 'B' }];
      const E = engineFor(f, L); E.call('syncPhotos'); const row = tab(f, 'Photo shoots')[1];
      check('round 11 review: a booking naming no city, held off a Bonney Lake "Ln" row, goes with the "Ln E" home that takes the row (a booking naming a row’s street and no city is that row’s)', [String(row[11] || ''), String(row[13] || '')], [appt('December 30'), 'o:900 a:Z']); }
    { const SH = '4242 Practice Ln, Bonney Lake, WA 98391', f = fresh(Object.assign({}, start11, { at: SH, pics: start11.pics.map(p => [p[0], SH].concat(p.slice(2))) })), L = [{ kind: 'appt', id: 'Z', addr: SHOOT_AT, day: 'December 30' }, { kind: 'order', addr: '4242 Practice Ln W, Bonney Lake, WA 98391', order: '700' }, { kind: 'order', addr: SHOOT_AT, order: '800', d: 'B' }];
      const got = [0, 1].map(() => { const E = engineFor(f, L); E.call('syncPhotos'); const x = look(f, E); return [x.st, x.L, x.N].join(' | '); });
      check('round 11 review: a held booking reaches its home even when another home took the row in between', [got, held10(f)], [[0, 1].map(() => ['4242 practice ln e', appt('December 30'), 'o:800 a:Z'].join(' | ')), 0]); }
    const rowOf = (f, L) => { const got = [0, 1, 2].map(() => { const E = engineFor(f, L); E.call('syncPhotos'); const r = tab(f, 'Photo shoots')[1]; return [E.call('photoStreet_', r[1]), E.call('photoCity_', r[1]), String(r[11] || ''), String(r[13] || '')].join(' | '); });   // three syncs of the same emails: settled by the second (the first can still be holding a booking whose street the row only now has)
      const same = (a, b) => { const x = a.split(' | '), y = b.split(' | '); return x[0] === y[0] && x[1] === y[1] && x[3].split(' ')[0] === y[3].split(' ')[0]; };
      return got[1] === got[2] && (got[0] === got[1] || (same(got[0], got[2]) && /\|  \| o:\S* a:$/.test(got[0]))) ? got[2] : 'not settled: ' + got.join(' / '); };   // only the time and booking may come in on the second sync, never another home or order
    { const SH = '4242 Practice Ln, Bonney Lake, WA 98391', f = fresh(Object.assign({}, start11, { at: SH, status: 'Booked', order: '', page: '', photos: '', ready: '', pics: [], n: 'o: a:M1' })); f.book.getSheetByName('Photo shoots').getRange(2, 4).setValue('');
      check('round 11 review: a booking put on a "Ln" row, the row’s order proving "Ln E", then an order for "Ln": "Ln E"’s booking never goes to "Ln"', rowOf(f, [{ kind: 'appt', id: 'M1', addr: SHOOT_AT, day: 'December 12' }, { kind: 'order', addr: SHOOT_AT, order: '555' }, { kind: 'order', addr: SH, order: '800', d: 'B' }]), ['4242 practice ln', 'bonney lake', '', 'o:800 a:'].join(' | ')); }
    { const NOC = '4242 Practice Ln', f = fresh(Object.assign({}, start11, { at: NOC, city: '', status: 'Booked', order: '', page: '', photos: '', ready: '', pics: [], n: '' })); f.book.getSheetByName('Photo shoots').getRange(2, 4).setValue('');
      check('round 11 review: a city-less booking for "Ln" goes with the "Ln" home that ends with the row, whichever city (it names none), the same on every sync', rowOf(f, [{ kind: 'appt', id: 'A', addr: NOC, day: 'December 12' }, { kind: 'order', addr: '4242 Practice Ln, Tacoma, WA 98402', order: '555' }, { kind: 'order', addr: '4242 Practice Ln, Bonney Lake, WA 98391', order: '800', d: 'B' }]), ['4242 practice ln', 'bonney lake', appt('December 12'), 'o:800 a:A'].join(' | '));
      const g = fresh(Object.assign({}, start11, { at: NOC, city: '', status: 'Booked', order: '', page: '', photos: '', ready: '', pics: [], n: '' })); g.book.getSheetByName('Photo shoots').getRange(2, 4).setValue('');
      check('round 11 review: ...and a city-less booking for "Ln E" held off that row goes with the "Ln E" home', rowOf(g, [{ kind: 'appt', id: 'H', addr: '4242 Practice Ln E', day: 'December 30' }, { kind: 'order', addr: '4242 Practice Ln, Tacoma, WA 98402', order: '555' }, { kind: 'order', addr: SHOOT_AT, order: '800', d: 'B' }]), ['4242 practice ln e', 'bonney lake', appt('December 30'), 'o:800 a:H'].join(' | ')); }
    { const f = fresh(start11), L = [{ kind: 'appt', id: 'X', addr: SHOOT_AT, day: 'December 12' }, { kind: 'order', addr: OTHER, order: '900', d: 'B' }, { kind: 'appt', id: 'H', addr: SHOOT_AT, day: 'December 30' }, { kind: 'order', addr: SHOOT_AT, order: '950', d: 'C' }, { kind: 'order', addr: '4242 Practice Ln W, Bonney Lake, WA 98391', order: '960', d: 'D' }, { kind: 'order', addr: SHOOT_AT, order: '970', d: 'E' }];
      check('round 11 review: "Ln E" takes the row back twice: its latest booking goes with it each time', rowOf(f, L), ['4242 practice ln e', 'bonney lake', appt('December 30'), 'o:970 a:H'].join(' | ')); }
    { const SH = '4242 Practice Ln, Bonney Lake, WA 98391', f = fresh(Object.assign({}, start11, { at: SH, pics: start11.pics.map(p => [p[0], SH].concat(p.slice(2))) }));
      const got = rowOf(f, [{ kind: 'appt', id: 'H1', addr: SHOOT_AT, day: 'December 20' }, { kind: 'appt', id: 'H2', addr: SHOOT_AT, day: 'December 30' }, { kind: 'order', addr: SHOOT_AT, order: '900', d: 'B' }]);
      check('round 11 review: two bookings held for "Ln E", then its order takes the row: the latest goes on, and no note for the older one', [got, held10(f)], [['4242 practice ln e', 'bonney lake', appt('December 30'), 'o:900 a:H2'].join(' | '), 0]); }
    { const SH = '4242 Practice Ln, Bonney Lake, WA 98391', f = fresh(Object.assign({}, start11, { at: SH, pics: start11.pics.map(p => [p[0], SH].concat(p.slice(2))) }));
      check('round 11 review: two bookings held for "Ln E" go with it when it takes the row; when "Ln" takes it back, neither comes to "Ln"', rowOf(f, [{ kind: 'appt', id: 'H1', addr: SHOOT_AT, day: 'December 20' }, { kind: 'appt', id: 'H2', addr: SHOOT_AT, day: 'December 30' }, { kind: 'order', addr: SHOOT_AT, order: '900', d: 'B' }, { kind: 'order', addr: SH, order: '800', d: 'C' }]), ['4242 practice ln', 'bonney lake', '', 'o:800 a:'].join(' | ')); }
    { const SH = '4242 Practice Ln, Bonney Lake, WA 98391', f = fresh(Object.assign({}, start11, { at: SH, status: 'Booked', order: '', page: '', photos: '', ready: '', pics: [], n: '' })); f.book.getSheetByName('Photo shoots').getRange(2, 4).setValue('');
      check('round 11 review: a booking for "Ln" put on the row, the row’s first order proving "Ln E", then an order for "Ln": the booking naming "Ln" goes with "Ln"', rowOf(f, [{ kind: 'appt', id: 'B0', addr: SH, day: 'December 12' }, { kind: 'order', addr: SHOOT_AT, order: '555' }, { kind: 'order', addr: SH, order: '800', d: 'B' }]), ['4242 practice ln', 'bonney lake', appt('December 12'), 'o:800 a:B0'].join(' | ')); }
    { const SH = '4242 Practice Ln, Bonney Lake, WA 98391', f = fresh(Object.assign({}, start11, { status: 'Booked', order: '', page: '', photos: '', ready: '', pics: [], n: 'o: a:B' }));
      check('round 11 review: a booking written "Ln" that went with "Ln E": once "Ln" holds the row, it’s read as written (settled from the second sync)', rowOf(f, [{ kind: 'appt', id: 'B', addr: SH, day: 'December 14' }, { kind: 'order', addr: '4242 Practice Ln W, Bonney Lake, WA 98391', order: '700' }, { kind: 'order', addr: SHOOT_AT, order: '710', d: 'B' }, { kind: 'order', addr: SH, order: '720', d: 'C' }]), ['4242 practice ln', 'bonney lake', appt('December 14'), 'o:720 a:B'].join(' | ')); }
    { const NOC = '4242 Practice Ln', f = fresh(Object.assign({}, start11, { at: NOC, city: '', status: 'Booked', order: '', page: '', photos: '', ready: '', pics: [], n: '' })); f.book.getSheetByName('Photo shoots').getRange(2, 4).setValue('');
      check('round 11 review: a city-less booking for "Ln", then orders for "Ln" in Bonney Lake and in Tacoma: it’s read as written, the same on every sync (the first included)', rowOf(f, [{ kind: 'appt', id: 'A', addr: NOC, day: 'December 12' }, { kind: 'order', addr: '4242 Practice Ln, Bonney Lake, WA 98391', order: '555' }, { kind: 'order', addr: '4242 Practice Ln, Tacoma, WA 98402', order: '900', d: 'B' }]), ['4242 practice ln', 'tacoma', appt('December 12'), 'o:900 a:A'].join(' | '));
      const f1 = fresh(Object.assign({}, start11, { at: NOC, city: '', status: 'Booked', order: '', page: '', photos: '', ready: '', pics: [], n: '' })); f1.book.getSheetByName('Photo shoots').getRange(2, 4).setValue(''); engineFor(f1, [{ kind: 'appt', id: 'A', addr: NOC, day: 'December 12' }, { kind: 'order', addr: '4242 Practice Ln, Bonney Lake, WA 98391', order: '555' }, { kind: 'order', addr: '4242 Practice Ln, Tacoma, WA 98402', order: '900', d: 'B' }]).call('syncPhotos');
      check('round 11 review: ...already on the first sync', String(tab(f1, 'Photo shoots')[1][11] || ''), appt('December 12'));
      const g = fresh(Object.assign({}, start11, { at: F.HOME, city: '', status: 'Booked', order: '', page: '', photos: '', ready: '', pics: [], n: 'o: a:X' })); g.book.getSheetByName('Photo shoots').getRange(2, 4).setValue('');
      check('round 11 review: a city-less "Ln E" row’s booking (by its Booking id) names "Ln, Bonney Lake"; the row’s order then says Tacoma: the booking comes off from the first sync, Chris told', [rowOf(g, [{ kind: 'appt', id: 'X', addr: '4242 Practice Ln, Bonney Lake, WA 98391', day: 'December 12' }, { kind: 'order', addr: '4242 Practice Ln E, Tacoma, WA 98402', order: '900', d: 'B' }]), held10(g)], [['4242 practice ln e', 'tacoma', '', 'o:900 a:'].join(' | '), 1]); }
    { const g = fresh(Object.assign({}, start11, { at: F.HOME, city: '', status: 'Booked', order: '', page: '', photos: '', ready: '', pics: [], n: 'o: a:B' })); g.book.getSheetByName('Photo shoots').getRange(2, 4).setValue('');
      check('round 11 review: a city-less "Ln E" row’s own booking (Booking id) for "Ln, Bonney Lake", a Tacoma order, then a Bonney Lake one: the booking is held off Tacoma and comes back with Bonney Lake', rowOf(g, [{ kind: 'appt', id: 'B', addr: '4242 Practice Ln, Bonney Lake, WA 98391', day: 'December 12' }, { kind: 'order', addr: '4242 Practice Ln E, Tacoma, WA 98402', order: '900', d: 'B' }, { kind: 'order', addr: SHOOT_AT, order: '901', d: 'C' }]), ['4242 practice ln e', 'bonney lake', appt('December 12'), 'o:901 a:B'].join(' | ')); }
    { const f = fresh(start11);
      check('round 11 review: the row’s own booking written "Ln" with no city never goes to a Tacoma "Ln E" home that takes the row', rowOf(f, [{ kind: 'appt', id: 'X', addr: '4242 Practice Ln', day: 'December 12' }, { kind: 'order', addr: '4242 Practice Ln E, Tacoma, WA 98402', order: '900', d: 'B' }]), ['4242 practice ln e', 'tacoma', '', 'o:900 a:'].join(' | ')); }
    // Round 12: what ripple_ tells Chris, and the sellers, from these rows
    const rip = f => tab(f, 'What happened').filter(r => String(r[4]) === 'Ripple').map(r => String(r[2]) + ' | ' + String(r[3]));
    const acts30 = lines => lines.filter(l => /December 30/.test(l) && (/Tell the sellers|^Photos booked|^Photo shoot moved|^Photo shoot city now|countdown$/.test(l)));
    const UNM30 = 'A Rainier booking (Saturday, December 30, 2026 @ 10:00 am) on the Photo shoots row under “4242 practice ln” doesn’t match one listing: its street or city isn’t clearly any one home’s. I haven’t set a countdown or asked you to tell anyone. Check that row on the Photo shoots tab. | Photo shoots tab';
    { const f = fresh(start11), R = engineFor(f, []); R.call('ripple_'); [[appt11], [appt11, order11]].forEach(l => engineFor(f, l).call('syncPhotos')); for (let i = 0; i < 3; i++) R.call('ripple_');
      check('round 12: after "Ln"’s order takes the row, ripple_ (three times) writes one item for Chris about its booking, never "tell the sellers" or a countdown for "Ln E"', [rip(f), f.g()], [[UNM30], '']); }
    { const f = fresh(start11), R = engineFor(f, []); R.call('ripple_'); for (let i = 0; i < 3; i++) { engineFor(f, [appt11]).call('syncPhotos'); R.call('ripple_'); }
      check('round 12: a held booking, synced and rippled three times: ripple_ says nothing about it (the row’s own booking hasn’t changed)', [rip(f), f.g()], [[], '']); }
    { let writes = 0; { const f = fresh(start11), t = f.book._touch.bind(f.book); engineFor(f, [appt11]).call('syncPhotos'); f.book._touch = (a, b) => { t(a, b); writes++; }; engineFor(f, [appt11, order11]).call('syncPhotos'); }
      const bad = [];
      for (let k = 1; k <= writes; k++) { const f = fresh(start11), t = f.book._touch.bind(f.book), R = engineFor(f, []); R.call('ripple_'); engineFor(f, [appt11]).call('syncPhotos'); let w = 0;
        f.book._touch = (a, b) => { t(a, b); if (++w === k) throw new Error('stopped'); }; try { engineFor(f, [appt11, order11]).call('syncPhotos'); } catch (e) { } f.book._touch = t;
        R.call('ripple_'); engineFor(f, [appt11, order11]).call('syncPhotos'); R.call('ripple_'); R.call('ripple_');
        const l = rip(f); if (acts30(l).length || f.g() || l.filter(x => /Tell the sellers/.test(x)).length || l.filter(x => x === UNM30).length !== 1) bad.push('stopped after write ' + k + ': ' + JSON.stringify(l)); }
      check('round 12: "Ln"’s order stopped after each of its ' + writes + ' writes, rippled mid-way, then synced and rippled twice: one item for Chris, never "tell the sellers" or a countdown with "Ln"’s date', bad.slice(0, 2), []); }
    { const SH = '4242 Practice Ln, Bonney Lake, WA 98391', f = fresh(Object.assign({}, start11, { at: SH, status: 'Booked', order: '', page: '', photos: '', ready: '', pics: [], n: '' })); f.book.getSheetByName('Photo shoots').getRange(2, 4).setValue(''); const R = engineFor(f, []); R.call('ripple_');
      const L = [{ kind: 'appt', id: 'H', addr: '4242 Practice Ln E', day: 'December 30' }, { kind: 'order', addr: SH, order: '555' }, { kind: 'order', addr: SHOOT_AT, order: '800', d: 'B' }]; for (let i = 0; i < 2; i++) { engineFor(f, L).call('syncPhotos'); R.call('ripple_'); }
      const row = tab(f, 'Photo shoots')[1];
      check('round 12: a booking naming no city carried to "Ln E" (its own street and city) is never actionable: one item asking for its city, no "tell the sellers", no countdown', [String(row[11]), String(row[12] || ''), rip(f), f.g()], [appt('December 30'), '', ['A Rainier booking (Saturday, December 30, 2026 @ 10:00 am) names no city, so I can’t tell which home it’s for. I haven’t set a countdown or asked you to tell anyone. If you know the home, type its city in that row’s City column (M). | Photo shoots tab'], '']); }
    { const f = fresh(start11), R = engineFor(f, []); R.call('ripple_'); f.book.getSheetByName('Photo shoots').appendRow(['4242 practice ln', '4242 Practice Ln W, Bonney Lake, WA 98391', 'Scheduled', '', '', '', '', '', '', '', '', appt('December 30'), 'Bonney Lake', 'o: a:W']); R.call('ripple_'); R.call('ripple_'); f.shoot('December 19'); R.call('ripple_');
      check('round 12: another home’s booking on a second row under the key, then this row’s time moves: one item when the key becomes unclear (its bookings), then one for each new time, no "tell the sellers", the countdown untouched', [rip(f).map(l => l.slice(0, 70)), rip(f).filter(l => /Tell the sellers/.test(l)).length, f.g()], [['A Rainier booking (Saturday, December 12, 2026 @ 10:00 am; Saturday, D', 'A Rainier booking (Saturday, December 19, 2026 @ 10:00 am) on the Phot'], 0, '']); }
    { const f = fresh(start11), R = engineFor(f, []); R.call('ripple_'); f.book.getSheetByName('Photo shoots').appendRow(['4242 practice ln', '4242 Practice Ln W, Tacoma, WA 98402', 'Ordered', '900', '', '', '', '', '', '', '', '', '', 'o:900 a:']); f.shoot('December 19'); R.call('ripple_'); f.shoot('December 20'); R.call('ripple_'); f.book.getSheetByName('Photo shoots').getRange(3, 13).setValue('Tacoma'); R.call('ripple_');
      const l = rip(f); check('round 12 review: another home’s row (no booking yet) under the key: each move of this row’s time is one item for Chris, never "tell the sellers"; edits to the other row add nothing', [l.length, l.filter(x => /Tell the sellers/.test(x)).length, l.every(x => /^A Rainier booking \(Saturday, December (19|20), 2026 @ 10:00 am\) on the Photo shoots row under/.test(x)), f.g()], [2, 0, true, '']); }
    { const f = fresh(start11), R = engineFor(f, []); R.call('ripple_'); f.book.getSheetByName('Photo shoots').appendRow(['4242 practice ln', '4242 Practice Ln W', 'Scheduled', '', '', '', '', '', '', '', '', appt('December 30'), '', 'o: a:W']); R.call('ripple_');
      f.book.getSheetByName('Photo shoots').getRange(3, 13).setValue('Tacoma'); R.call('ripple_'); f.book.getSheetByName('Photo shoots').getRange(3, 2).setValue('4242 Practice Ln W, Tacoma, WA 98402'); R.call('ripple_');
      check('round 12 review: Chris fixing the other home’s row (its city, its address) doesn’t repeat the item', rip(f).length, 1); }
    { const f = fresh(start11), R = engineFor(f, []); R.call('ripple_'); const sh = f.book.getSheetByName('Photo shoots'); sh.appendRow(['4242 practice ln', '4242 Practice Ln W, Tacoma, WA 98402', 'Ordered', '900', '', '', '', '', '', '', '', '', '', 'o:900 a:']); R.call('ripple_');
      sh.getRange(2, 14).setValue('o:556 a:X'); R.call('ripple_'); sh.deleteRow ? sh.deleteRow(3) : sh.getRange(3, 1, 1, 14).setValues([Array(14).fill('')]); R.call('ripple_');
      check('round 12 review: another home’s row comes and goes, and only the Booking column changes meanwhile: one item, and the unchanged booking isn’t announced again', [rip(f).length, rip(f).filter(l => /Tell the sellers|Photos booked/.test(l)).length], [1, 0]); }
    { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); f.shoot('December 19'); R.call('ripple_');
      const keep = sh.getRange(2, 1, 1, 14).getValues()[0]; sh.getRange(2, 2).setValue('4242 Practice Ln E, Tacoma, WA 98402'); sh.getRange(2, 12, 1, 2).setValues([['', '']]); R.call('ripple_'); sh.getRange(2, 1, 1, 14).setValues([keep]); R.call('ripple_');
      check('round 12 review: another home takes the row (no booking of its own yet), then the row reads as this home’s again with the same time: told once, never re-announced', rip(f).filter(l => /Tell the sellers/.test(l)).length, 1); }
    { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.appendRow(['4242 practice ln', '4242 Practice Ln W, Tacoma, WA 98402', 'Scheduled', '', '', '', '', '', '', '', '', appt('December 30'), 'Tacoma', 'o: a:W']); R.call('ripple_');
      const a = sh.getRange(2, 1, 1, 14).getValues()[0], b = sh.getRange(3, 1, 1, 14).getValues()[0]; sh.getRange(2, 1, 1, 14).setValues([b]); sh.getRange(3, 1, 1, 14).setValues([a]); R.call('ripple_'); sh.getRange(2, 12).setValue(''); R.call('ripple_');
      check('round 12 review: the tab sorted, then the other home’s booking cleared: no new item (no booking time is new)', rip(f).length, 1); }
    { const f = fresh(Object.assign({}, start11, { status: 'Delivered' })), R = engineFor(f, []); R.call('ripple_'); const ls = f.book.getSheetByName('Listings'); ls.appendRow(['4242 Practice Ln W', 'Tacoma', 500000, 'Active', 'Pat Other', '', '', 'PX-OTHER01', '', '']); R.call('ripple_');
      ls.getRange(ls.getLastRow(), 1).setValue('77 Oak Ave'); R.call('ripple_');
      check('round 12 review: photos already in, the key unclear for a while, then clear again: "Photos are in" isn’t logged again', tab(f, 'What happened').filter(r => /^Photos are in/.test(String(r[2]))).length, 0); }
    { const f = fresh(Object.assign({}, start11, { status: 'Delivered' })), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); const keep = sh.getRange(2, 1, 1, 14).getValues()[0];
      sh.getRange(2, 1, 1, 14).setValues([['4242 practice ln', '4242 Practice Ln W, Bonney Lake, WA 98391', 'Ordered', '900', '', '', '', '', '', '', '', '', '', 'o:900 a:']]); R.call('ripple_'); sh.getRange(2, 1, 1, 14).setValues([keep]); R.call('ripple_');
      check('round 12 review: the only row is briefly another home’s (no booking, not delivered), then this home’s again: "Photos are in" isn’t logged again', tab(f, 'What happened').filter(r => /^Photos are in/.test(String(r[2]))).length, 0); }
    { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.appendRow(['4242 practice ln', '4242 Practice Ln W, Tacoma, WA 98402', 'Scheduled', '', '', '', '', '', '', '', '', appt('December 30'), 'Tacoma', 'o: a:W']); R.call('ripple_');
      sh.getRange(3, 12).setValue(''); R.call('ripple_'); sh.getRange(3, 12).setValue(appt('December 30')); R.call('ripple_'); sh.getRange(2, 12).setValue(''); R.call('ripple_'); sh.getRange(2, 12).setValue(appt('December 12')); R.call('ripple_');
      check('round 12 review: while the key stays unclear, a booking cleared for a pass and put back isn’t reported again', rip(f).length, 1); }
    { const f = fresh(Object.assign({}, start11, { status: 'Scheduled' })), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.appendRow(['4242 practice ln', '4242 Practice Ln W, Tacoma, WA 98402', 'Scheduled', '', '', '', '', '', '', '', '', appt('December 30'), 'Tacoma', 'o: a:W']); R.call('ripple_');
      sh.getRange(2, 12).setValue(''); sh.getRange(3, 12).setValue(''); R.call('ripple_'); sh.getRange(2, 12).setValue(appt('December 12')); sh.getRange(3, 12).setValue(appt('December 30')); R.call('ripple_');
      check('round 12 review: ...nor when every booking under the key is blank for a pass', rip(f).length, 1); }
    { const f = fresh(Object.assign({}, start11, { status: 'Delivered' })), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 12).setValue(''); R.call('ripple_'); sh.getRange(2, 12).setValue(appt('December 12')); R.call('ripple_');
      check('round 12 review: the listing’s own delivered row, its time blank for a pass and put back: the unchanged booking isn’t announced again (no "tell the sellers", no item, the countdown untouched)', [rip(f), f.g()], [[], '']); }
    { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); for (let i = 0; i < 22; i++) sh.appendRow(['4242 practice ln', '4242 Practice Ln W, Tacoma, WA 98402', 'Scheduled', '', '', '', '', '', '', '', '', 'Saturday, January ' + (i + 2) + ', 2027 @ 10:00 am', 'Tacoma', 'o: a:W' + i]); R.call('ripple_'); R.call('ripple_'); R.call('ripple_');
      check('round 12 review: more than 20 booking times under an unclear key at once: one item, never repeated on later passes', rip(f).length, 1); }
    { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.appendRow(['4242 practice ln', '4242 Practice Ln W, Tacoma, WA 98402', 'Scheduled', '', '', '', '', '', '', '', '', appt('December 12'), 'Tacoma', 'o: a:W']); R.call('ripple_');
      check('round 12 review: two rows under an unclear key booked at the same time: the item names it once', rip(f), ['A Rainier booking (Saturday, December 12, 2026 @ 10:00 am) on the Photo shoots row under “4242 practice ln” doesn’t match one listing: its street or city isn’t clearly any one home’s. I haven’t set a countdown or asked you to tell anyone. Check that row on the Photo shoots tab. | Photo shoots tab']); }
    { const row = (st, t, n) => ['4242 practice ln', SHOOT_AT, st, '', '', '', '', '', '', '', '', t ? appt(t) : '', t ? 'Bonney Lake' : '', n], tell = l => l.filter(x => /Tell the sellers|Photos booked|Photo shoot moved|countdown$/.test(x)), shootDay = f => f.call({ read: true }).shoot;
      const CD = ' A seller portal countdown under this street still shows a date: check it.', tail = ' I haven’t changed the countdown or asked you to tell anyone.';
      const CX = (t, had, cd) => 'Rainier’s shoot under “4242 practice ln”' + (t ? ' (' + appt(t) + ')' : '') + ' is marked cancelled, so ' + (had === t ? 'it' : 'the booking I had (' + appt(had) + ')') + ' isn’t current.' + tail + (cd ? CD : '') + ' | Photo shoots tab';
      const OLD = (had, cd) => 'The booking I had under “4242 practice ln” (' + appt(had) + ') isn’t current: the newest row on the Photo shoots tab there has no time.' + tail + (cd ? CD : '') + ' Check the Photo shoots tab. | Photo shoots tab';
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 3).setValue('Cancelled'); sh.getRange(2, 12).setValue(appt('December 19')); R.call('ripple_'); R.call('ripple_');
        check('round 13: the home’s own booking cancelled, with a new time on it: one cancellation item for Chris, never "tell the sellers" or "moved", no countdown, photo day reads none', [rip(f), tell(rip(f)), f.g(), shootDay(f)], [[CX('December 19', 'December 12')], [], '', '']); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.appendRow(row('Cancelled', 'December 19', 'o:900 a:Y')); R.call('ripple_'); R.call('ripple_');
        check('round 13: a newer cancelled row of the same home with a different time: one cancellation item naming the booking that isn’t current, nothing actionable, no countdown, photo day reads none', [rip(f), tell(rip(f)), f.g(), shootDay(f)], [[CX('December 19', 'December 12')], [], '', '']); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.appendRow(row('Ordered', '', 'o:900 a:')); R.call('ripple_'); sh.getRange(2, 12).setValue(appt('December 19')); R.call('ripple_'); R.call('ripple_');
        check('round 13: an older booking followed by a newer row with no time (superseded), then the older row’s time moves: one item saying the booking isn’t current, never "moved" or "tell the sellers", no countdown, photo day reads none', [rip(f), tell(rip(f)), f.g(), shootDay(f)], [[OLD('December 12')], [], '', '']); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 12).setValue('Saturday, December 19, 2026 @ 10:00 am or Sunday, December 20, 2026 @ 10:00 am'); R.call('ripple_'); R.call('ripple_');
        check('round 13: a booking naming two dates (ambiguous): one internal item, nothing actionable, no countdown', [rip(f).length, /doesn’t name one real calendar day/.test(rip(f)[0]), tell(rip(f)), f.g(), shootDay(f)], [1, true, [], '', '']); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 3).setValue('Cancelled'); R.call('ripple_'); sh.appendRow(row('Scheduled', 'December 20', 'o:901 a:Z')); R.call('ripple_'); R.call('ripple_');
        check('round 13: cancelled, then rebooked on a newer row: the cancellation item, then "tell the sellers" once for the new day, and the countdown follows it', [rip(f).filter(l => /is marked cancelled/.test(l)).length, tell(rip(f)).length, /^Photos booked for Saturday, December 20, 2026 @ 10:00 am \| Office: Tell the sellers · seller portal countdown$/.test(tell(rip(f))[0] || ''), f.g(), shootDay(f)], [1, 1, true, '2026-12-20', '2026-12-20']); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); f.shoot('December 19'); R.call('ripple_'); sh.appendRow(row('Cancelled', 'December 26', 'o:900 a:Y')); R.call('ripple_'); R.call('ripple_');
        check('round 13: a countdown already set, then a newer cancelled row: the cancellation item asks for the countdown to be checked, which stays as it was; nothing new is actionable', [rip(f).slice(1), tell(rip(f)).length, f.g()], [[CX('December 26', 'December 19', true)], 1, '2026-12-19']); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.appendRow(row('Ordered', '', 'o:900 a:')); R.call('ripple_'); sh.getRange(3, 12, 1, 2).setValues([[appt('December 19'), 'Bonney Lake']]); R.call('ripple_'); sh.appendRow(row('Ordered', '', 'o:901 a:')); R.call('ripple_'); R.call('ripple_');
        check('round 13 review: superseded, then the newest row booked ("tell the sellers" once), then superseded again: one item each time, never repeated', [rip(f).filter(l => /isn’t current/.test(l)), tell(rip(f)).length], [[OLD('December 12'), OLD('December 19', true)], 1]); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 3).setValue('Cancelled'); R.call('ripple_'); sh.appendRow(['4242 practice ln', '4242 Practice Ln W, Tacoma, WA 98402', 'Ordered', '900', '', '', '', '', '', '', '', '', '', 'o:900 a:']); R.call('ripple_'); sh.deleteRow(3); R.call('ripple_'); R.call('ripple_');
        check('round 13 review: a cancellation is reported once, even after a pass where the key was unclear', [rip(f).filter(l => /is marked cancelled/.test(l)).length, tell(rip(f)).length], [1, 0]); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 3).setValue('Cancelled'); sh.getRange(2, 12, 1, 2).setValues([['', '']]); R.call('ripple_'); R.call('ripple_'); sh.getRange(2, 3).setValue('Scheduled'); sh.getRange(2, 12, 1, 2).setValues([[appt('December 12'), 'Bonney Lake']]); R.call('ripple_');
        check('round 13 review: the only row cancelled with its time cleared: the cancellation item, and the same time booked again afterwards is announced as new', [rip(f), f.g()], [[CX('', 'December 12'), 'Photos booked for Saturday, December 12, 2026 @ 10:00 am | Office: Tell the sellers · seller portal countdown'], '2026-12-12']); }
      { const f = fresh(Object.assign({}, start11, { status: 'Ordered', appt: '', city: '' })), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); R.call('ripple_'); sh.getRange(2, 3).setValue('Cancelled'); R.call('ripple_'); R.call('ripple_');
        check('round 13 review: an order cancelled before any booking was known: no item (nothing was announced to take back)', rip(f), []); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 3).setValue('Cancelled'); R.call('ripple_'); sh.appendRow(row('Ordered', '', 'o:900 a:')); R.call('ripple_'); sh.getRange(3, 3).setValue('Cancelled'); R.call('ripple_'); R.call('ripple_');
        check('round 13 review: a cancelled booking, then a newer row with no time, then that order cancelled too: still one item', rip(f), [CX('December 12', 'December 12')]); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 3).setValue('Cancelled'); sh.appendRow(row('Ordered', '', 'o:900 a:')); R.call('ripple_'); R.call('ripple_'); sh.getRange(3, 12, 1, 2).setValues([[appt('December 12'), 'Bonney Lake']]); R.call('ripple_'); R.call('ripple_');
        check('round 13 review: the booking cancelled and a newer order with no time in the same pass: one item; the newer order then booked for the same time is announced, with "tell the sellers"', [rip(f), f.g(), shootDay(f)], [[OLD('December 12'), 'Photos booked for Saturday, December 12, 2026 @ 10:00 am | Office: Tell the sellers · seller portal countdown'], '2026-12-12', '2026-12-12']); } }
    { const CX = (t, had) => 'Rainier’s shoot under “4242 practice ln”' + (t ? ' (' + appt(t) + ')' : '') + ' is marked cancelled, so ' + (had === t ? 'it' : 'the booking I had (' + appt(had) + ')') + ' isn’t current. I haven’t changed the countdown or asked you to tell anyone. | Photo shoots tab', TELL = (v, t) => v + ' Saturday, ' + t + ', 2026 @ 10:00 am | Office: Tell the sellers · seller portal countdown';
      const old = R => { const sv = JSON.parse(R.call('bigGet_', R.ctx.PropertiesService.getScriptProperties(), 'ripple')); Object.values(sv).forEach(o => { delete o.told; delete o.why; if (o.appt) o.appt += '  '; }); R.call('bigPut_', R.ctx.PropertiesService.getScriptProperties(), 'ripple', JSON.stringify(sv)); };
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); old(R); sh.getRange(2, 12).setValue(appt('December 12') + '  '); R.call('ripple_'); R.call('ripple_');
        check('round 13 review: a time saved before round 13 as typed (extra spaces): no "moved" or "tell the sellers" for the same booking', rip(f), []); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); old(R); sh.getRange(2, 3).setValue('Cancelled'); R.call('ripple_'); R.call('ripple_');
        check('round 14: a booking announced before round 13 ships, cancelled on the first pass after, with no seller countdown showing it: listed once in one item (never assumed untold), not repeated', rip(f), ['Before this update I had shoot bookings for these homes that are now cancelled or no longer current: ' + F.HOME + ' (Saturday, December 12, 2026 @ 10:00 am). No seller portal countdown shows them, so I can’t tell whether their sellers were given the day. I haven’t asked you to tell anyone. If you told any of them yourself, check the Photo shoots tab. | Photo shoots tab']); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); f.shoot('December 19'); R.call('ripple_'); old(R); sh.getRange(2, 3).setValue('Cancelled'); R.call('ripple_'); R.call('ripple_');
        check('round 13 review: ...and where a seller countdown shows its date, the item asks for it to be checked', rip(f).slice(1), [CX('December 19', 'December 19').replace(' | Photo shoots tab', ' A seller portal countdown under this street still shows a date: check it. | Photo shoots tab')]); }
      { const f = fresh(Object.assign({}, start11, { status: 'Cancelled' })), R = engineFor(f, []); R.call('ripple_'); old(R); R.call('ripple_'); R.call('ripple_');
        check('round 13 review: a cancellation already on the tab before round 13 ships (no seller countdown showing it): no item on the first pass after', rip(f), []); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 12).setValue('Saturday, December 12, 2026 @ 10:00 am or Sunday, December 13, 2026 @ 10:00 am'); R.call('ripple_'); sh.getRange(2, 12).setValue(appt('December 12')); R.call('ripple_'); sh.getRange(2, 12).setValue('Sunday, December 13, 2026 @ 10:00 am or Saturday, December 12, 2026 @ 10:00 am'); R.call('ripple_'); sh.getRange(2, 12).setValue(appt('December 19')); R.call('ripple_');
        check('round 13 review: a told booking made ambiguous, then put back: one "date" item each time, the same booking isn’t announced again; then a real move says "moved to" once', [rip(f).filter(l => /doesn’t name one real calendar day/.test(l)).length, rip(f).filter(l => /Tell the sellers/.test(l))], [2, ['Photo shoot moved to Saturday, December 19, 2026 @ 10:00 am | Office: Tell the sellers · seller portal countdown']]); }
      { const f = fresh(Object.assign({}, start11, { appt: 'Saturday, December 12, 2026 @ 10:00 am or Sunday, December 13, 2026 @ 10:00 am' })), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 12).setValue(appt('December 12')); R.call('ripple_');
        check('round 13 review: a booking first ambiguous, then clear: "Photos booked for" (the sellers were never told a first day)', rip(f).filter(l => /Tell the sellers/.test(l)), ['Photos booked for Saturday, December 12, 2026 @ 10:00 am | Office: Tell the sellers · seller portal countdown']); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 12).setValue('Saturday, December 12, 2026 @ 10:00 am or Sunday, December 13, 2026 @ 10:00 am'); R.call('ripple_'); sh.getRange(2, 13).setValue(''); R.call('ripple_'); sh.getRange(2, 13).setValue('Bonney Lake'); R.call('ripple_');
        check('round 13 review: an ambiguous booking whose city is cleared and typed back: the "date" item isn’t repeated', rip(f).filter(l => /doesn’t name one real calendar day/.test(l)).length, 1); }
      { const f = fresh(Object.assign({}, start11, { status: 'Ready' })), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 3).setValue('Ready'); R.call('ripple_'); sh.getRange(2, 3).setValue('Cancelled'); sh.getRange(2, 12).setValue(''); R.call('ripple_'); sh.getRange(2, 3).setValue('Ready'); R.call('ripple_');
        check('round 13 review: photos in, the row then cancelled with its time cleared, then Ready again: "Photos are in" isn’t logged again', rip(f).filter(l => /^Photos are in/.test(l)).length, 0); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); old(R); f.shoot('December 19'); R.call('ripple_');
        check('round 13 review: a booking announced before round 13 ships, moved on the first pass after: "moved to"', rip(f), [TELL('Photo shoot moved to', 'December 19')]); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 12, 1, 2).setValues([['Saturday, December 19, 2026 @ 10:00 am or Sunday, December 20, 2026 @ 10:00 am', '']]); R.call('ripple_'); sh.getRange(2, 13).setValue('Bonney Lake'); R.call('ripple_'); R.call('ripple_');
        check('round 13 review: a booking naming two dates and no city, then its city typed in: the "no city" item, then the "date" item, nothing actionable', [rip(f).map(l => /names no city/.test(l) ? 'city' : /doesn’t name one real calendar day/.test(l) ? 'date' : l), f.g()], [['city', 'date'], '']); }
      { const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); sh.getRange(2, 12, 1, 2).setValues([[appt('December 19'), '']]); R.call('ripple_'); sh.getRange(2, 13).setValue('Bonney Lake'); R.call('ripple_');
        check('round 13 review: the shoot moved with no city, then its city typed in: the "no city" item, then "moved to" (not "city now")', [rip(f).map(l => /names no city/.test(l) ? 'city' : l), f.g()], [['city', TELL('Photo shoot moved to', 'December 19')], '2026-12-19']); } }
    { const told = R => (sn => sn['4242 practice ln'] || Object.keys(sn).filter(k => k.indexOf('4242 practice ln') === 0).map(k => sn[k])[0])(JSON.parse(R.call('bigGet_', R.ctx.PropertiesService.getScriptProperties(), 'ripple'))).told;   // merge: R6 keeps the memory by the home's whole address
      [['an unparseable month', 'Saturday, Bogusmonth 12, 2026 @ 10:00 am'], ['a day February doesn’t have', 'Monday, February 30, 2026 @ 10:00 am'], ['a day April doesn’t have', 'Friday, April 31, 2026 @ 10:00 am']].forEach(([what, bad]) => {
        const f = fresh(start11), R = engineFor(f, []), sh = f.book.getSheetByName('Photo shoots'); R.call('ripple_'); f.shoot('December 19'); R.call('ripple_'); const n0 = rip(f).length;
        sh.getRange(2, 12).setValue(bad); R.call('ripple_'); R.call('ripple_'); const mid = [rip(f).slice(n0), f.g(), told(R), f.call({ read: true }).shoot];
        f.shoot('December 26'); R.call('ripple_'); R.call('ripple_');
        check('round 14: the booking’s time changed to ' + what + ': one internal "date" item, no "tell the sellers" or "moved", the countdown and told stay on the real day, photo day reads none; corrected, it says "moved to" once and the countdown follows', [mid, rip(f).slice(n0 + 1), f.g(), told(R)],
          [[['A Rainier booking (' + bad + ') under “4242 practice ln” doesn’t name one real calendar day, so I can’t tell which day it is. I haven’t set a countdown or asked you to tell anyone. Check the time on that row of the Photo shoots tab. A seller portal countdown under this street still shows a date: check it. | Photo shoots tab'], '2026-12-19', appt('December 19'), ''],
           ['Photo shoot moved to Saturday, December 26, 2026 @ 10:00 am | Office: Tell the sellers · seller portal countdown'], '2026-12-26', appt('December 26')]); });
      const E = engineFor(fresh(), []);
      check('round 14: photoDayReal_ reads a written day only when it is a real calendar day', ['December 12, 2026', 'February 28, 2026', 'February 29, 2028', 'December 31, 2026', 'february 3, 2027', 'February 29, 2026', 'February 30, 2026', 'April 31, 2026', 'Bogusmonth 12, 2026', 'December 0, 2026', 'Ju 4, 2026', 'Dec 12, 2026', 'Feb 29, 2026'].map(w => E.call('photoDayReal_', w)), ['2026-12-12', '2026-02-28', '2028-02-29', '2026-12-31', '2027-02-03', '', '', '', '', '', '', '2026-12-12', '']); }
    { const f = fresh(start11); for (let i = 0; i < 3; i++) engineFor(f, [appt11]).call('syncPhotos'); const E = engineFor(f, [appt11]); E.call('ripple_'); E.call('ripple_'); const x = look(f, E);
      check('round 11: three syncs and the ripple later: the row keeps its own time and booking, the countdown never gets "Ln"’s date, one note', [x.st, x.L, x.N, never30(x), held10(f)], ['4242 practice ln e', appt('December 12'), 'o:555 a:X', true, 1]); }
    { const f = fresh(start11), list = [Object.assign({}, appt11, { addr: SHOOT_AT })]; engineFor(f, [appt11]).call('syncPhotos'); f.book.getSheetByName('Photo shoots').getRange(2, 2).setValue(OTHER); engineFor(f, [appt11]).call('syncPhotos'); const x = look(f, engineFor(f, list));
      check('round 11: Chris makes the row’s address match the booking (his call that it’s this row’s): the next sync puts its time on', [x.st, x.L, x.N], ['4242 practice ln', appt('December 30'), 'o:555 a:Z']); } }
  { const inn = o => { const f = fresh(o), E = engineFor(f, []); E.call('ripple_'); f.book.getSheetByName('Photo shoots').getRange(2, 3).setValue('Ready'); E.call('ripple_'); return tab(f, 'What happened').some(r => /^Photos are in/.test(String(r[2]))); };
    check('round 9: ripple_ says "Photos are in" for the listing only from its own shoot, never another city’s or an unbound row under the key', [inn({}), inn({ at: F.HOME + ', Tacoma, WA 98402', city: 'Tacoma' }), inn({ at: F.HOME, city: '' })], [true, false, false]); }
  { const f = fresh({ at: F.HOME, city: '', appt: '', status: 'Cancelled', order: '555', pics: [] }), E = engineFor(f, [{ kind: 'order', addr: SHOOT_AT, order: '555' }]); E.call('syncPhotos'); const r = tab(f, 'Photo shoots')[1];
    check('round 9: a row that never named its city, then its own order names it: the city goes on and Chris’s facts (a cancellation) stay', [r[1], r[2], r[13]], [SHOOT_AT, 'Cancelled', 'o:555 a:']); }
  { const f = fresh({ at: F.HOME, city: '', appt: '', status: 'Cancelled', order: '555', pics: [] }), E = engineFor(f, [{ kind: 'order', addr: F.HOME + ', Tacoma, WA 98402', order: '900' }]); E.call('syncPhotos'); const r = tab(f, 'Photo shoots')[1];
    check('round 9: ...but a city-less row bound by another order: its old facts (nothing ties them to this home) go, and only the new order’s show', [r[1], r[2], r[3]], [F.HOME + ', Tacoma, WA 98402', 'Ordered', 900]);
    const g = fresh({ at: F.HOME, city: '', appt: '', status: 'Cancelled', order: '555', pics: [] }), E2 = engineFor(g, [{ kind: 'order', addr: F.HOME + ', Tacoma, WA 98402', order: '900' }]), t = g.book._touch.bind(g.book); let at = null;
    g.book._touch = (n2, rr) => { t(n2, rr); const x = tab(g, 'Photo shoots')[1]; if (at === null && /Tacoma/.test(String(x[1]))) { at = [x[2], x[3]]; throw new Error('stopped'); } };
    try { E2.call('syncPhotos'); } catch (e) { }
    check('round 9: ...stopped the moment the row first names Tacoma: none of the old facts are on it', at, ['', '']); }
  { const E = engineFor(fresh(), []), d = new Date('2026-12-12T10:00:00-08:00');
    check('round 9: a time the Sheet stored as a date is checked by its value', [E.call('photoApptSame_', d, appt('December 12')), E.call('photoApptSame_', d, appt('December 19')), E.call('photoApptSame_', d, 'Rainier will confirm'), E.call('photoApptSame_', 'x', appt('December 12')), E.call('photoApptSame_', new Date('2026-12-12T09:05:00-08:00'), 'Saturday, December 12, 2026 @ 09:05 AM')], [true, false, false, false, true]);
    const asDate = (same) => { const f = fresh(start), E2 = engineFor(f, [{ kind: 'order', addr: F.HOME + ', Tacoma, WA 98402', order: '900', d: 'B' }, { kind: 'appt', addr: F.HOME, day: 'December 19' }, { kind: 'ready', addr: F.HOME, d: 'B' }]), g = f.book.getSheetByName('Photo shoots'), gr = g.getRange.bind(g);
      g.getRange = (a, b, c, dd) => { const R = gr(a, b, c, dd); if (a === 2 && b === 2 && c === 1 && dd === 13) { const gv = R.getValues.bind(R); R.getValues = () => { const v = gv(); v[0][10] = new Date(same ? '2026-12-19T10:00:00-08:00' : '2026-12-19T11:00:00-08:00'); return v; }; } return R; };
      E2.call('syncPhotos'); g.getRange = gr; const x = readAny(f, E2); return [x.c, x.link, x.status]; };
    check('round 9: the read-back after the change gets the time back as a date: the same time goes on; another time holds the row', [asDate(true), asDate(false)], [['tacoma', NEW, 'Ready'], ['tacoma', '', '']]); }
}
if (fails.length) { console.log('Photo day engine: ' + fails.length + ' failed'); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('Photo day engine: all ' + n + ' passed');
