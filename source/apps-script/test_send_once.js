// Test for sendCheckin_ in Code.gs: a TC check-in goes out once, whatever happens (Codex PR #12). Runs the real engine (practice/gas_sim.js)
// with a pretend Gmail (practice/mailbox.js) through the Office door (doPost, office key), the way the Office and the office Desk call it.
// Run: node source/apps-script/test_send_once.js   (also try TZ=UTC, America/Chicago, Asia/Tokyo)
'use strict';
const { loadEngine, Book } = require('../practice/gas_sim');
const { makeMailbox } = require('../practice/mailbox');
const fails = []; let n = 0;
const ok = (c, what) => { n++; console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails.push(what); };
const ME = 'chris@practice.invalid', KEY = 'practice-office-key-0123456789abcdef', LENDER = 'lender@example.invalid', MSG = '19a2b3c4d5e6f701', HOME = '100 Example Ln';
const HDR = ['Logged', 'Home', 'What', 'Due', 'Why', 'Draft', 'Who', 'Party', 'Status', 'J', 'K', 'L'];
const mark = (n, w) => 'Chris asked for this.\n\n(replaces: Change it fb:' + n + ', ' + w + ')';
const rows = [HDR,
  ['2026-12-03 15:40', HOME, 'Check-in ready: lender · appraisal (revised per Chris)', '2026-12-03', mark(3, '12/3/2026 15:33:00'), 'Subject: Appraisal\n\nHi', 'To: ' + LENDER + ' | Reply-to: ' + MSG, 'lender', '', '', '', ''],
  ['2026-12-03 15:41', HOME, 'Check-in ready: lender · appraisal (revised per Chris)', '2026-12-03', mark(5, '12/3/2026 15:36:00'), 'Subject: Appraisal\n\nHi', 'To: ' + LENDER + ' | Reply-to: ' + MSG, 'lender', '', '', '', ''],
  ['2026-12-03 15:42', HOME, 'Check-in ready: title · closing date', '2026-12-03', 'Closing soon.', 'Subject: Closing date\n\nHi', 'To: title@example.invalid', 'title', '', '', '', '']];
const key = r => [r[0], r[1], String(r[2]).slice(0, 60)].join(' · ');
const KA = key(rows[1]), KB = key(rows[2]), KC = key(rows[3]);
function world() {
  const box = makeMailbox({ me: ME, threads: [
    { id: 'tlender', messages: [{ from: 'Chris <' + ME + '>', to: LENDER, subject: 'Appraisal', body: 'Has it been ordered?', daysAgo: 1 }, { id: MSG, from: 'Lender <' + LENDER + '>', to: ME, subject: 'Re: Appraisal', body: 'Ordering it today.', daysAgo: 0.5 }] },
    { id: 'tother', messages: [{ id: 'aa00bb11cc22dd33', from: 'Other <other@example.invalid>', to: ME, subject: 'Something else', body: 'x', daysAgo: 2 }] }] });
  const book = new Book('P', { 'TC shadow': JSON.parse(JSON.stringify(rows)), 'TC feedback': [['When', 'Home', 'Key', 'Call', 'Note']] });
  const E = loadEngine({ gmail: box.GmailApp, me: ME, books: { P: book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY } });
  const send = (row, body, extra) => E.post(Object.assign({ type: 'office', key: KEY, op: 'sendCheckin', row, screen: 'Office', msg: { to: [LENDER], subject: 'Re: Appraisal', body: body || 'Hi there, has the appraisal been ordered? Thank you.\nChris' } }, extra || {}));
  const claims = () => ((book.sheets.Sends || {}).rows || []).slice(1), fb = () => ((book.sheets['TC feedback'] || {}).rows || []).slice(1);
  return { box, book, E, send, claims, fb };
}

console.log('Send a check-in once · TZ ' + (process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone));
{ const w = world(), r = w.send(KA);
  const s = w.box.log.sent;
  ok(r.ok && r.result === 'sent' && s.length === 1 && s[0].kind === 'reply' && s[0].thread === 'tlender' && s[0].inReplyTo === MSG, 'his tap: one reply, in the thread of the "Reply-to" message (' + (s[0] || {}).kind + ', ' + (s[0] || {}).thread + ')');
  const c = w.claims();
  ok(c.length === 1 && c[0][4] === 'Sent' && c[0][2] === KA + ' | (replaces: Change it fb:3, 12/3/2026 15:33:00)' && c[0][3] === 'Office key · Office' && c[0][5] === LENDER && /appraisal been ordered/.test(c[0][8]) && c[0][9] === 'tlender' && /^reply · answers /.test(c[0][10]),
    'the Sends tab holds the claim: the correction\'s identity (row key + its replaces line), who sent it (the office key, which screen), to whom, the exact words, the thread');
  const again = w.send(KA), edited = w.send(KA, 'Different words now'), desk = w.send(KA, null, { screen: 'Desk' });
  ok(again.result === 'already' && edited.result === 'already' && desk.result === 'already' && w.box.log.sent.length === 1 && w.claims().length === 1, 'tapped again, with changed words, or from the other screen: "already sent", nothing more goes out');
  const other = w.send(KB);
  ok(other.result === 'sent' && w.box.log.sent.length === 2 && w.box.log.sent[1].thread === 'tlender' && w.claims().length === 2, 'a second, distinct approved correction answering the same email: it goes too, once, in the same thread');
  ok(w.send(KB).result === 'already' && w.box.log.sent.length === 2, '... and only once');
  const redirect = w.send(KC, 'Hi there, confirming we close on the 15th.', { msg: { to: ['title@example.invalid'], subject: 'Closing date', body: 'Hi there, confirming we close on the 15th.', replyToMessageId: 'aa00bb11cc22dd33' } });
  const t = w.box.log.sent[2] || {};
  ok(redirect.result === 'sent' && t.kind === 'new' && t.thread !== 'tother' && !t.inReplyTo, 'a row with no "Reply-to" goes as a new message; a Reply-to sent by the page is ignored (the Sheet\'s row decides the thread)');
}
{ const w = world(), r = w.send(KA, null, { msg: { to: ['someone@example.invalid'], subject: 'Re: Appraisal', body: 'Hi there' } });
  ok(r.result === 'outside' && /new email outside the thread/.test(r.reason) && r.thread.join() === LENDER && w.box.log.sent.length === 0 && w.claims().length === 0, 'recipients edited away from the thread: refused, nothing sent, no claim; it says who a reply would go to');
  const stale = w.send(KA, null, { outsideThread: r.confirm, msg: { to: ['someone-else@example.invalid'], subject: 'Re: Appraisal', body: 'Hi there' } }), blanket = w.send(KA, null, { outsideThread: true, msg: { to: ['someone@example.invalid'], subject: 'Re: Appraisal', body: 'Hi there' } });
  ok(stale.result === 'outside' && blanket.result === 'outside' && w.box.log.sent.length === 0, 'a confirmation counts only for the people it named: changed recipients, or a blanket "yes", are asked again');
  const y = w.send(KA, null, { outsideThread: r.confirm, msg: { to: ['someone@example.invalid'], subject: 'Re: Appraisal', body: 'Hi there' } }), s = w.box.log.sent[0] || {};
  ok(y.result === 'sent' && w.box.log.sent.length === 1 && s.kind === 'new' && s.to === 'someone@example.invalid' && !s.inReplyTo && w.claims()[0][10] === 'new', 'after he confirms "Send as a new email": one new email, to exactly who he named, outside the thread');
  const missing = world(); missing.book.sheets['TC shadow'].rows[1][6] = 'To: ' + LENDER + ' | Reply-to: ffff0000ffff0000';
  const mr = missing.send(KA);
  ok(mr.result === 'outside' && /isn’t in your Gmail/.test(mr.reason) && missing.box.log.sent.length === 0, 'the email it answers isn\'t in his Gmail: refused until he confirms a new email');
}
{ const w = world(), get = w.box.GmailApp.getMessageById; let seen = null;   // what the Sheet held at the moment Gmail was called
  w.box.GmailApp.getMessageById = id => { const m = get(id); if (!m) return m; const reply = m.reply; m.reply = (b, o) => { seen = JSON.parse(JSON.stringify(w.claims())); return reply(b, o); }; return m; };
  w.send(KA); ok(seen && seen.length === 1 && seen[0][4] === 'Sending' && seen[0][2] === KA + ' | (replaces: Change it fb:3, 12/3/2026 15:33:00)', 'the claim is on the Sheet ("Sending", with its identity) before Gmail is called; a crash mid-send leaves it to be checked, not resent'); }
{ const w = world(); w.box.arm('after'); const r = w.send(KA);
  ok(r.result === 'sent' && w.box.log.sent.length === 1 && /found in your Sent mail/.test(w.claims()[0][4]), 'Gmail took it and the answer was lost: the claim is matched to his Sent mail and marked sent (' + w.claims()[0][4] + ')');
  ok(w.send(KA).result === 'already' && w.box.log.sent.length === 1, '... a retry sends nothing');
}
{ const w = world(); w.box.arm('before'); const r = w.send(KA);
  ok(r.result === 'unsure' && r.claim === 2 && /^Unknown/.test(w.claims()[0][4]) && w.box.log.sent.length === 0, 'Gmail failed and we can\'t tell if it went: "unsure", the claim stays Unknown, nothing sent');
  const again = w.send(KA), wrong = w.send(KA, null, { decision: 'send', claim: 99 });
  ok(again.result === 'unsure' && wrong.result === 'unsure' && w.box.log.sent.length === 0, 'tapping Send again, or "Send it now" for another claim, never sends on its own');
  const now = w.send(KA, null, { decision: 'send', claim: 2 });
  ok(now.result === 'sent' && w.box.log.sent.length === 1 && /^Not sent/.test(w.claims()[0][4]) && w.claims()[1][4] === 'Sent', 'he looked in his Sent mail and chose "Send it now": one send; the old claim reads Not sent, the new one Sent');
  ok(w.send(KA, null, { decision: 'send', claim: 2 }).result === 'already' && w.box.log.sent.length === 1, 'a repeat of that decision sends nothing more');
}
{ const w = world(); w.box.arm('before'); w.send(KA, null, { log: 'Chris approved and sent this.\n\nChange it: (replaces: Change it fb:3, 12/3/2026 15:33:00)' });
  const wrong = w.send(KA, null, { decision: 'went', claim: 7 }), r = w.send(KA, null, { decision: 'went', claim: 2 });
  ok(wrong.result === 'unsure' && r.result === 'already' && w.box.log.sent.length === 0 && /you checked/.test(w.claims()[0][4]), '"It went" counts only for the claim he looked at; then: marked sent, nothing sent');
  const fb = w.fb().filter(x => x[3] === 'Sent');
  ok(fb.length === 1 && /^Checked in the Sent mail: it went/.test(fb[0][4]) && /\(replaces: Change it fb:3, .*\)$/.test(fb[0][4]) && fb[0][2] === KA, 'and the TC feedback "Sent" row is written once by the engine (the TC and the auditor see it went)');
}
{ const w = world(), log = 'Chris approved and sent this check-in from the Office as written.';
  w.send(KC, 'Hi there, confirming we close on the 15th.', { log, msg: { to: ['title@example.invalid'], subject: 'Closing date', body: 'Hi there, confirming we close on the 15th.' } });
  w.box.arm('after'); w.send(KA, null, { log: 'A' });
  const fb = w.fb().filter(x => x[3] === 'Sent');
  ok(fb.length === 2 && fb[0][4] === log && fb[0][2] === KC && fb[1][4] === 'A', 'a normal send, and one found in his Sent mail after a lost answer: each has its one TC feedback "Sent" row');
  w.send(KA, null, { log: 'A' }); w.send(KC, 'x', { log, msg: { to: ['title@example.invalid'], subject: 'x', body: 'x' } });
  ok(w.fb().filter(x => x[3] === 'Sent').length === 2, 'tapped again: no second "Sent" row');
}
{ const w = world(), r = w.send(KA, null, { msg: { to: [LENDER], cc: ['buyers-agent@example.invalid'], subject: 'Re: Appraisal', body: 'Hi there' } });
  ok(r.result === 'outside' && /buyers-agent@example.invalid/.test(r.reason) && w.box.log.sent.length === 0, 'a reply with a CC who isn\'t on the thread: refused until he confirms a new email (no one added to a thread quietly)');
}
{ const w = world(); w.box.arm('before');
  const r1 = w.send(KA, null, { msg: { to: ['someone@example.invalid'], subject: 'Re: Appraisal', body: 'Hi there' } }), r2 = w.send(KA, null, { outsideThread: r1.confirm, msg: { to: ['someone@example.invalid'], subject: 'Re: Appraisal', body: 'Hi there, the words he approved' } });
  const now = w.send(KA, 'Some other words the page holds now', { decision: 'send', claim: 2, msg: { to: [LENDER], subject: 'x', body: 'Some other words' } }), s = w.box.log.sent;
  ok(r2.result === 'unsure' && now.result === 'sent' && s.length === 1 && s[0].to === 'someone@example.invalid' && s[0].kind === 'new' && s[0].body === 'Hi there, the words he approved', '"Send it now" after an unsure new email outside the thread: it sends the claim\'s own snapshot (same people, same words), no loop back to the question');
}
{ const t = JSON.parse(JSON.stringify(rows)); t[3][2] = 'Check-in ready: title · closing date confirmed for the 15th and a'; const k = key(t[3]);
  ok(/ $/.test(k), '(a key whose 60th character is a space)');
  const box = makeMailbox({ me: ME, threads: [] }), book = new Book('P', { 'TC shadow': t }), E = loadEngine({ gmail: box.GmailApp, me: ME, books: { P: book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY } });
  const go = () => E.post({ type: 'office', key: KEY, op: 'sendCheckin', row: k, screen: 'Desk', msg: { to: ['title@example.invalid'], subject: 'Closing', body: 'Hi there' } });
  const a1 = go(), a2 = go(); ok(a1.result === 'sent' && a2.result === 'already' && box.log.sent.length === 1, 'the claim is found again whatever spaces the key ends with: one send');
}
{ const t = JSON.parse(JSON.stringify(rows)); t[2][0] = t[1][0]; const k = key(t[1]);   // two revisions written in the same minute share a key
  const box = makeMailbox({ me: ME, threads: [{ id: 'tlender', messages: [{ id: MSG, from: 'Lender <' + LENDER + '>', to: ME, subject: 'Re: Appraisal', body: 'x', daysAgo: 0.5 }] }] }), book = new Book('P', { 'TC shadow': t }), E = loadEngine({ gmail: box.GmailApp, me: ME, books: { P: book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY } });
  const go = mark => E.post({ type: 'office', key: KEY, op: 'sendCheckin', row: k, mark, screen: 'Office', msg: { to: [LENDER], subject: 'Re: Appraisal', body: 'Hi there ' + mark } });
  const none = go(''), five = go('(replaces: Change it fb:5, 12/3/2026 15:36:00)'), claim = ((book.sheets.Sends || {}).rows || [])[1] || [];
  ok(none.result === 'refused' && five.result === 'sent' && /fb:5/.test(claim[2]) && box.log.sent.length === 1, 'two rows share a key: the page names its revision (fb:5) and that one is claimed; without it, refused');
}
{ const w = world(); const t = w.book.sheets['TC shadow'].rows; t[1][2] = 'Check-in ready: changed';
  const r = w.send(KA); ok(r.result === 'refused' && w.box.log.sent.length === 0, 'the row is no longer on the Sheet as he saw it: refused');
  const bad = w.E.post({ type: 'office', key: 'wrong', op: 'sendCheckin', row: KC, msg: { to: ['title@example.invalid'], body: 'x' } });
  ok(!bad.ok && bad.reason === 'locked' && w.box.log.sent.length === 0, 'without the office key: locked, nothing sent');
}
{ const w = world(); w.box.arm('before');   // two revisions answering one email, with the same opening
  w.send(KA, 'Hi there, has the appraisal been ordered? Please also send the visit date.', { log: 'L3' });
  w.send(KB, 'Hi there, has the appraisal been ordered? Please also send the appraiser name.', { log: 'L5' });
  const r = w.send(KA, null, { decision: 'send', claim: 2 }), s = w.box.log.sent;
  ok(r.result === 'sent' && s.length === 2 && /visit date/.test(s[1].body), 'another revision\'s email with the same opening is not taken as proof: "Send it now" sends this one (its own words)');
}
{ const w = world(), long = 'Hi there, ' + 'the long version of the message. '.repeat(380); w.box.arm('before'); w.send(KA, long, { log: 'x'.repeat(30000) });
  const r = w.send(KA, null, { decision: 'send', claim: 2 }), s = w.box.log.sent;
  ok(long.length > 12000 && r.result === 'sent' && s.length === 1 && s[0].body === long, 'a long message (' + long.length + ' characters, a long log too) still resends from its snapshot');
}
{ const w = world(); w.box.arm('before'); w.send(KA); const search = w.box.GmailApp.search; w.box.GmailApp.search = () => { throw new Error('Practice: quota'); };
  const r = w.send(KA, null, { decision: 'went', claim: 2 }); w.box.GmailApp.search = search;
  ok(r.result === 'already' && /you checked/.test(w.claims()[0][4]), 'Gmail search failing while checking the earlier claim: his "It went" still counts');
}
{ const w = world(); w.box.arm('before'); w.send(KA); w.box.threads[0].messages.pop();   // the lender's email is gone
  const r = w.send(KA, null, { decision: 'send', claim: 2 });
  ok(r.result === 'refused' && /^Unknown/.test(w.claims()[0][4]) && w.claims().length === 1 && w.box.log.sent.length === 0, '"Send it now" when the email it answers is gone: refused, nothing sent, and the claim still reads Unknown (not "sent again")');
}
{ const w = world(); w.book.failAppend = 'TC feedback'; const r = w.send(KA, null, { log: 'Owed note' });
  ok(r.result === 'sent' && r.logged === false && w.claims()[0][4] === 'Sent (not logged yet)' && !w.fb().length, 'the TC feedback write fails: the email went, the claim says the Sent row is still owed');
  const again = w.send(KA); const fb = w.fb();
  ok(again.result === 'already' && w.claims()[0][4] === 'Sent' && fb.length === 1 && fb[0][4] === 'Owed note' && w.box.log.sent.length === 1, 'the next call writes the owed Sent row, once; nothing sent again');
}
{ const w = world(); w.book.failAppend = 'TC feedback'; w.send(KA, null, { log: 'Owed note' });
  const before = w.claims()[0][4]; w.E.cache.clear(); w.E.call('freshen_'); const fb = w.fb();   // the 60-second freshen_ memo from the send itself, cleared
  ok(before === 'Sent (not logged yet)' && w.claims()[0][4] === 'Sent' && fb.length === 1 && fb[0][4] === 'Owed note' && fb[0][1] === HOME && w.box.log.sent.length === 1, 'nobody taps again: the next pass (a screen opening, or the 15-minute check) writes the owed Sent row, once');
  w.E.call('sendOwed_'); ok(w.fb().length === 1, '... and never twice');
}
console.log((fails.length ? 'FAIL' : 'PASS') + ': ' + n + ' checks · one send per correction, a claim before Gmail, no silent out-of-thread sends, an uncertain send never retried on its own');
process.exit(fails.length ? 1 : 0);
