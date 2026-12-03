// Test for sendCheckin_ in Code.gs: a TC check-in goes out once, whatever happens (Codex PR #12). Runs the real engine (practice/gas_sim.js)
// with a pretend Gmail (practice/mailbox.js) through the Office door (doPost, office key), the way the Office and the office Desk call it.
// Run: node source/apps-script/test_send_once.js   (also try TZ=UTC, America/Chicago, Asia/Tokyo)
'use strict';
const { loadEngine, Book } = require('../practice/gas_sim');
const { makeMailbox } = require('../practice/mailbox');
const ChangeIt = require('../app/src/changeit');   // the screens' row version: the engine must compute the same one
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
  const seen = k => book.sheets['TC shadow'].rows.slice(1).find(x => key(x) === k) || [];   // the row as the page shows it now: its revision line and version
  const send = (row, body, extra) => E.post(Object.assign({ type: 'office', key: KEY, op: 'sendCheckin', row, mark: ChangeIt.markOf(seen(row)[4]), ver: ChangeIt.rowVer(seen(row)), screen: 'Office', msg: { to: [LENDER], subject: 'Re: Appraisal', body: body || 'Hi there, has the appraisal been ordered? Thank you.\nChris' } }, extra || {}));
  const claims = () => ((book.sheets.Sends || {}).rows || []).slice(1), fb = () => ((book.sheets['TC feedback'] || {}).rows || []).slice(1);
  return { box, book, E, send, claims, fb, seen };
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
{ const w = world(), get = w.box.GmailApp.getMessageById; let seen = null, atDraft = null;   // what the Sheet held when Gmail made the draft, and when it sent it
  w.box.GmailApp.getMessageById = id => { const m = get(id); if (!m) return m; const mk = m.createDraftReply;
    m.createDraftReply = (b, o) => { atDraft = JSON.parse(JSON.stringify(w.claims())); const dr = mk(b, o), go = dr.send; dr.send = () => { seen = JSON.parse(JSON.stringify(w.claims())); return go(); }; return dr; }; return m; };
  w.send(KA);
  ok(atDraft && atDraft.length === 1 && atDraft[0][4] === 'Preparing' && /^[0-9a-f-]{36}$/.test(atDraft[0][13]) && seen && seen.length === 1 && seen[0][4] === 'Sending' && seen[0][2] === KA + ' | (replaces: Change it fb:3, 12/3/2026 15:33:00)' && /^r\d+$/.test(seen[0][15]) && seen[0][14] === ChangeIt.rowVer(rows[1]),
    'the claim is on the Sheet (a claim id, its identity and the row version) before Gmail makes the draft, and holds the draft before Gmail sends it');
  const c = w.claims()[0], env = JSON.parse(c[17]);
  ok(c[4] === 'Sent' && /^m\d+$/.test(c[16]) && c[16] === w.box.log.sent[0].id && env.to === LENDER && env.subject === 'Re: Appraisal' && /^[0-9a-f]{64}$/.test(env.body), 'Gmail names the message it sent: its id is kept on the claim as the proof, with what went (people, subject, a digest of the words)');
  ok(w.fb().length === 0 || w.fb().every(x => x[6] === c[13]), '(the receipt carries the claim id)'); }
{ const w = world(); w.box.arm('after'); const r = w.send(KA);
  ok(r.result === 'sent' && w.box.log.sent.length === 1 && /found in your Sent mail/.test(w.claims()[0][4]), 'Gmail took it and the answer was lost: the claim is matched to his Sent mail and marked sent (' + w.claims()[0][4] + ')');
  ok(w.send(KA).result === 'already' && w.box.log.sent.length === 1, '... a retry sends nothing');
}
{ const w = world(); w.box.arm('before'); const r = w.send(KA);
  ok(r.result === 'unsure' && r.claim === 2 && /^Unknown/.test(w.claims()[0][4]) && w.box.log.sent.length === 0, 'Gmail failed and we can\'t tell if it went: "unsure", the claim stays Unknown, nothing sent');
  const again = w.send(KA), wrong = w.send(KA, null, { decision: 'send', claim: 99 });
  ok(again.result === 'unsure' && wrong.result === 'unsure' && w.box.log.sent.length === 0, 'tapping Send again, or "Send it now" for another claim, never sends on its own');
  ok(/still in your Drafts/.test(w.claims()[0][4]), '(the claim says its draft is still in Drafts: it didn\'t go)');
  const now = w.send(KA, null, { decision: 'send', claim: 2 });
  ok(now.result === 'sent' && w.box.log.sent.length === 1 && w.claims().length === 1 && w.claims()[0][4] === 'Sent' && w.box.log.drafts.length === 1, 'he looked in his Sent mail and chose "Send it now": its own draft goes (a draft goes once), one send, the claim reads Sent');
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
  ok(fb.length === 2 && fb[0][4] === log && fb[0][2] === KC && fb[1][4] === 'Found in the Sent mail. A' && fb[0][6] === w.claims()[0][13] && fb[1][6] === w.claims()[1][13], 'a normal send, and one found in his Sent mail after a lost answer: each has its one TC feedback "Sent" row, with its claim id');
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
  const go = () => E.post({ type: 'office', key: KEY, op: 'sendCheckin', row: k, mark: '', ver: ChangeIt.rowVer(t[3]), screen: 'Desk', msg: { to: ['title@example.invalid'], subject: 'Closing', body: 'Hi there' } });
  const a1 = go(), a2 = go(); ok(a1.result === 'sent' && a2.result === 'already' && box.log.sent.length === 1, 'the claim is found again whatever spaces the key ends with: one send');
}
{ const t = JSON.parse(JSON.stringify(rows)); t[2][0] = t[1][0]; const k = key(t[1]);   // two revisions written in the same minute share a key
  const box = makeMailbox({ me: ME, threads: [{ id: 'tlender', messages: [{ id: MSG, from: 'Lender <' + LENDER + '>', to: ME, subject: 'Re: Appraisal', body: 'x', daysAgo: 0.5 }] }] }), book = new Book('P', { 'TC shadow': t }), E = loadEngine({ gmail: box.GmailApp, me: ME, books: { P: book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY } });
  const go = mark => E.post({ type: 'office', key: KEY, op: 'sendCheckin', row: k, mark, ver: ChangeIt.rowVer(t.find(x => ChangeIt.markOf(x[4]) === mark) || t[2]), screen: 'Office', msg: { to: [LENDER], subject: 'Re: Appraisal', body: 'Hi there ' + mark } });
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
{ const w = world(); w.box.arm('before'); w.send(KA); const g = w.box.GmailApp; g.getDrafts = () => { throw new Error('Practice: quota'); }; g.getThreadById = () => { throw new Error('Practice: quota'); };
  const r = w.send(KA, null, { decision: 'went', claim: 2 });
  ok(r.result === 'already' && /you checked/.test(w.claims()[0][4]), 'Gmail failing while checking the earlier claim: his "It went" still counts');
}
{ const w = world(); w.box.arm('before'); w.send(KA); w.box.GmailApp.getDrafts = () => { throw new Error('Practice: quota'); };
  const r = w.send(KA, null, { decision: 'send', claim: 2 });
  ok(r.result === 'unsure' && w.box.log.sent.length === 0, '... but "Send it now" waits while Gmail can\'t say whether its draft is still there');
}
{ const w = world(); w.box.arm('before'); w.send(KA); w.box.threads[0].messages.pop(); Object.keys(w.box.drafts).forEach(id => delete w.box.drafts[id]);   // the lender's email is gone, and so is the draft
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
// ---- Round 6 (Codex 7370750915): proof of a send, the row he approved, and a receipt that survives lost answers ----
const BODY = 'Hi there, has the appraisal been ordered? Thank you.\nChris';
const later = (w, m) => { const t = w.box.threads.find(x => x.id === 'tlender'); t.messages.push(Object.assign({ id: 'x' + t.messages.length + Math.random().toString(16).slice(2, 8), from: 'Chris <' + ME + '>', to: LENDER, cc: '', subject: 'Re: Appraisal', body: BODY, date: new Date(Date.now() + 1000).toISOString() }, m)); };
const unknown = (w, k, body) => { w.box.arm('before'); w.send(k, body); Object.keys(w.box.drafts).forEach(id => delete w.box.drafts[id]); };   // Gmail's answer lost and its draft gone: did it go?
{ const cases = [['his words inside a longer message', { body: BODY + '\nP.S. one more thing' }], ['a message quoting his words', { body: 'Thanks!\n\n> ' + BODY.replace(/\n/g, '\n> ') }],
    ['another person', { to: 'someone@example.invalid' }], ['an added CC', { cc: 'buyers-agent@example.invalid' }], ['another subject', { subject: 'Appraisal update' }],
    ['the same message from before the claim', { date: new Date(Date.now() - 3600e3).toISOString() }], ['a draft, not a sent message', { isDraft: true }], ['someone else\'s message', { from: 'Lender <' + LENDER + '>' }]];
  cases.forEach(([what, m]) => { const w = world(); unknown(w, KA); later(w, m); const r = w.send(KA);
    ok(r.result === 'unsure' && /^Unknown/.test(w.claims()[0][4]) && !w.claims()[0][16], 'not proof that it went: ' + what + ' (stays Unknown)'); });
  const w = world(); unknown(w, KA); later(w, {}); later(w, {}); const two = w.send(KA);
  ok(two.result === 'unsure' && /^Unknown/.test(w.claims()[0][4]), 'two matching messages: can\'t tell which is his, stays Unknown');
  const v = world(); unknown(v, KA); later(v, {}); const one = v.send(KA), id = v.box.threads[0].messages.slice(-1)[0].id;
  ok(one.result === 'already' && /found in your Sent mail/.test(v.claims()[0][4]) && v.claims()[0][16] === id && v.box.log.sent.length === 0, 'exactly one message, his, sent after the claim, same people, subject and words: found, and its id is kept on the claim');
}
{ const w = world(); unknown(w, KB, BODY); w.box.arm('after'); const r = w.send(KA, BODY);   // two claims, the same words to the same people, one message
  ok(r.result === 'unsure' && /^Unknown/.test(w.claims()[1][4]) && w.box.log.sent.length === 1, 'two claims of identical messages and one message in the thread: neither takes it (stays Unknown)');
  ok(w.send(KB).result === 'unsure' && /^Unknown/.test(w.claims()[0][4]), '... from either side');
  const v = world(); v.box.arm('after'); v.send(KB, BODY); unknown(v, KA, BODY); const t = v.send(KA);
  ok(/^Sent/.test(v.claims()[0][4]) && t.result === 'unsure' && /^Unknown/.test(v.claims()[1][4]), 'a message another claim already holds is never taken as this claim\'s proof');
}
{ const w = world(), seenKC = w.seen(KC).slice(); w.book.sheets['TC shadow'].rows[3][5] = 'Subject: Closing date\n\nA different message the TC wrote';   // same key, blank marker, new words
  const r = w.send(KC, 'Hi', { ver: ChangeIt.rowVer(seenKC), msg: { to: ['title@example.invalid'], subject: 'Closing date', body: 'Hi' } });
  ok(r.result === 'refused' && /changed on the Sheet/.test(r.reason) && !w.claims().length && !w.box.log.calls.some(c => /draft|send|reply/i.test(c)), 'a row replaced under the same key (no Change it line): his approval of the old one is refused, nothing claimed or sent');
  const v = world(), seenKA = v.seen(KA).slice(); v.book.sheets['TC shadow'].rows[1][6] = 'To: ' + LENDER + ' | Reply-to: aa00bb11cc22dd33';
  ok(v.send(KA, null, { ver: ChangeIt.rowVer(seenKA) }).result === 'refused' && !v.box.log.sent.length, 'the same row now answering another email: refused');
  const u = world(), seenB = u.seen(KA).slice(); u.book.sheets['TC shadow'].rows[1][5] = 'Subject: Appraisal\n\nNew words';
  ok(u.send(KA, null, { ver: ChangeIt.rowVer(seenB) }).result === 'refused' && !u.box.log.sent.length, 'the same row with a changed draft: refused');
  const x = world(); ok(x.send(KA, null, { mark: '' }).result === 'refused' && x.send(KA, null, { mark: '(replaces: Change it fb:9, 12/3/2026 15:33:00)' }).result === 'refused' && !x.box.log.sent.length, 'the only row with that key, but not the revision the page names (blank, or another): refused');
  const y = world(); y.E.log.onLock = () => { y.book.sheets['TC shadow'].rows[1][5] = 'Subject: Appraisal\n\nThe TC changed it just now'; };
  const z = y.send(KA); ok(z.result === 'refused' && /changed on the Sheet/.test(z.reason) && !y.claims().length && !y.box.log.calls.some(c => /draft|send|reply/i.test(c)), 'the row changes while the lock is being taken: checked again under the lock, refused, nothing claimed or sent');
  const q = world(); q.box.arm('before'); q.send(KA); const old = q.seen(KA).slice(); q.book.sheets['TC shadow'].rows[1][5] = 'Subject: Appraisal\n\nRevised';
  const a1 = q.send(KA, null, { decision: 'send', claim: 2, ver: ChangeIt.rowVer(old) }), a2 = q.send(KA, null, { decision: 'send', claim: 2 });
  ok(a1.result === 'refused' && a2.result === 'refused' && !q.box.log.sent.length, '"Send it now" for a claim whose row has changed since: refused either way, its old words don\'t go');
}
const tabMade = w => { w.book.insertSheet('Sends').appendRow(w.E.ctx.__engine.fn('SEND_HEADERS')); return w; };   // the Sends tab already there, so a fault lands on the claim itself
{ const w = tabMade(world()); w.book.lostAck = 'Sends'; const r = w.send(KA);
  ok(r.result === 'sent' && w.claims().length === 1 && w.claims()[0][4] === 'Sent' && w.box.log.sent.length === 1, 'the claim landed but the Sheet\'s answer was lost: read back by its claim id, sent once');
  const v = tabMade(world()); v.book.dropAppend = 'Sends'; const s = v.send(KA);
  ok(s.result === 'refused' && /didn’t save/.test(s.reason) && !v.box.log.calls.some(c => /draft|send|reply/i.test(c)), 'the claim doesn\'t read back: nothing goes to Gmail, not even a draft');
  const u = world(), get = u.box.GmailApp.getMessageById;   // someone else's write lands on the claim while Gmail makes the draft
  u.box.GmailApp.getMessageById = id => { const m = get(id); if (!m) return m; const mk = m.createDraftReply; m.createDraftReply = (b, o) => { u.book.sheets.Sends.rows[1][11] = '{"to":["x@example.invalid"]}'; return mk(b, o); }; return m; };
  const t = u.send(KA);
  ok(t.result === 'refused' && !u.box.log.sent.length && !Object.keys(u.box.drafts).length && /^Not sent/.test(u.claims()[0][4]), 'the claim no longer reads back as written when Gmail is about to send: not sent, its draft removed');
}
{ const w = world(); w.book.lostAck = 'TC feedback'; const r = w.send(KA, null, { log: 'Note' });
  ok(r.result === 'sent' && r.logged === true && w.fb().length === 1 && w.claims()[0][4] === 'Sent', 'the receipt landed but its answer was lost (after the Sent status): read back by claim id, one receipt, Sent');
  w.send(KA); w.E.call('sendOwed_'); ok(w.fb().length === 1, '... and never a second one');
  const v = world(); v.book.lostAck = 'TC feedback'; v.book.failSet = 'Sends'; v.book.failSetSkip = 5; v.send(KA, null, { log: 'Note' });   // writes on the claim: thread, draft, Sending | message id, Sent (owed), Sent
  ok(v.fb().length === 1 && v.claims()[0][4] === 'Sent (not logged yet)', 'the receipt landed, then the last status write failed: one receipt, the claim still says owed');
  v.E.call('sendOwed_'); ok(v.fb().length === 1 && v.claims()[0][4] === 'Sent', '... the next pass finds the receipt by its claim id: no second row, Sent');
  const u = world(); u.book.failSet = 'Sends'; u.book.failSetSkip = 4; const s = u.send(KA, null, { log: 'Note' });
  ok(s.result === 'sent' && u.claims()[0][4] === 'Sent' && u.fb().length === 1 && u.box.log.sent.length === 1, 'the status write right after Gmail sent it fails: it never stays at Sending (the message id settles it), one receipt');
  const t = world(); t.send(KA, null, { log: 'Note' }); t.book.sheets.Sends.rows[1][4] = 'Sending'; t.book.sheets['TC feedback'].rows.splice(1);
  t.E.call('sendOwed_'); ok(t.claims()[0][4] === 'Sent' && t.fb().length === 1, 'a claim left at Sending that Gmail named a message for: the next pass marks it Sent and writes its one receipt');
  const q = world(); q.book.failAppend = 'TC feedback'; q.send(KA, null, { log: 'Note' }); q.book.lostAck = 'TC feedback'; q.book.failSet = 'Sends';
  q.E.call('sendOwed_'); const mid = [q.fb().length, q.claims()[0][4]]; q.E.call('sendOwed_');
  ok(mid[0] === 1 && /not logged yet/.test(mid[1]) && q.fb().length === 1 && q.claims()[0][4] === 'Sent', 'an owed receipt whose repair lands but fails to answer, then its status write fails: the next pass writes no second receipt');
}
{ const odd = [['a', 'b', 'c', 'd', 'Café \u{1F3E1} line\r\nnext (replaces: Change it fb:3, 12/3/2026 15:33:00)', ' Subject: x\r\n\r\nHi ', 'To: a@example.invalid | Reply-to: 19a2b3c4d5e6f701'], ['', '', '', '', '', '', ''], ['x', 'y', 'z', 'w', 123, null, undefined]];
  const w = world(); ok(odd.every(r => w.E.call('sendVer_', r) === ChangeIt.rowVer(r)) && ChangeIt.rowVer(odd[0]) !== ChangeIt.rowVer(odd[1]), 'the engine and the screens compute the same row version (accents, emoji, Windows line ends, blanks)');
}
{ const w = world(); w.box.arm('before'); w.send(KA); const r = w.send(KA, null, { decision: 'went', claim: 2 });
  ok(r.result === 'already' && !Object.keys(w.box.drafts).length && !w.box.log.sent.length, '"It went" while its draft is still in Drafts: the draft is removed, so it can\'t go a second time later');
  const v = world(), r2 = v.send(KA, null, { ver: undefined });
  ok(r2.result === 'refused' && /out of date/.test(r2.reason) && !v.claims().length, 'a page from before the row version: told to reload, nothing claimed');
  const u = world(); u.book.failSet = 'Sends'; const r3 = u.send(KA);
  ok(r3.result === 'refused' && /Sheet didn’t save/.test(r3.reason) && !Object.keys(u.box.drafts).length && !u.box.log.sent.length, 'the Sheet refuses the draft\'s record: said as a Sheet problem, the draft removed, nothing sent');
  const t = world(); t.book.sheets['TC shadow'].rows[3][1] = 'Unit 4 · 100 Example Ln'; const kc = key(t.book.sheets['TC shadow'].rows[3]);
  t.send(kc, 'Hi', { log: 'L', msg: { to: ['title@example.invalid'], subject: 'Closing date', body: 'Hi' } });
  ok(t.fb().length === 1 && t.fb()[0][1] === 'Unit 4 · 100 Example Ln', 'the receipt files under the home as the row has it, even an address with a · in it');
  const q = world(), get = q.box.GmailApp.getMessageById;   // the run stopped after its draft was recorded (the claim still Preparing)
  q.send(KC, 'Hi', { msg: { to: ['title@example.invalid'], subject: 'Closing date', body: 'Hi' } }); const c = q.book.sheets.Sends.rows[1]; c[4] = 'Preparing'; c[16] = ''; q.box.drafts[c[15]] = { id: c[15] };
  const handles = q.box.GmailApp.getDrafts; q.box.GmailApp.getDrafts = () => Object.keys(q.box.drafts).map(id => ({ getId: () => id, deleteDraft: () => { delete q.box.drafts[id]; } }));
  q.send(KC, 'Hi', { msg: { to: ['title@example.invalid'], subject: 'Closing date', body: 'Hi' } }); q.box.GmailApp.getDrafts = handles;
  ok(!q.box.drafts[c[15]] && q.claims().length === 2, 'a claim stopped at Preparing with a draft: that draft is removed before the new one is made');
}
console.log((fails.length ? 'FAIL' : 'PASS') + ': ' + n + ' checks · one send per correction, a claim before Gmail, proof by the message Gmail names (or one exact match), the row he approved, one receipt per claim');
process.exit(fails.length ? 1 : 0);
