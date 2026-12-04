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

// 4. The inbox sorts with plain rules and no AI (Chris, Dec 2, 2026): opening or refreshing it makes zero model calls
{
  const DEAL_WORDS = (/const DEAL_WORDS = '([^']+)'/.exec(html) || [])[1];
  const homeOf = new Function(grab('homeOf') + '; return homeOf;')();
  const plainSort = new Function('DEAL_WORDS', 'homeOf', grab('plainSort') + '; return plainSort;')(DEAL_WORDS, homeOf);
  const AUTO = /no-?reply|do-?not-?reply|mailer-daemon|notifications?@|postmaster|bounce/i;
  const ls = [{ address: '19917 145th St E' }, { address: '13157 175th Ave SE' }, { address: '500 S 300th St' }, { address: '77 Other Home Rd' }];
  const s = (subject, snippet, from, extra) => plainSort(Object.assign({ subject, snippet, from: from || 'Pat <pat@x.com>' }, extra || {}), ls, AUTO);
  check('inbox: address names the listing', s('Inspection response - 19917 145th St E', '').deal, '19917 145th St E');
  check('inbox: directional street', s('Escrow for 500 S 300th', '').deal, '500 S 300th St');
  check('inbox: a bare number (a price) is not a listing', s('Offer at 19917 dollars over', '').deal, '');
  check('inbox: deal words make it a deal', [s('Earnest money receipt', '').kind, s('Earnest money receipt', '').urgency], ['deal', 'now']);
  check('inbox: two listings are flagged, not guessed', [s('Files for 19917 145th and 13157 175th', '').deal, s('Files for 19917 145th and 13157 175th', '').why], ['', 'Mentions more than one of your homes']);
  check('inbox: automated sender', [s('Weekly rates', '', 'noreply@news.com').kind, s('Weekly rates', '', 'noreply@news.com').urgency], ['auto', 'fyi']);
  check('inbox: website lead', [s('New lead: tour request', '', 'Ranch Leads <leads@x.com>').kind, s('New lead: tour request', '', 'Ranch Leads <leads@x.com>').urgency], ['lead', 'now']);
  check('inbox: a person waiting', [s('Monday meeting', 'Still on?').kind, s('Monday meeting', 'Still on?').urgency], ['person', 'today']);
  check('inbox: answered already', s('Inspection 19917 145th', '', '', { replied: true }).urgency, 'fyi');
  check('inbox: never pre-writes a reply', s('Inspection 19917 145th', '').reply, '');
}
if (/caps\.sample\.json\(`You sort email/.test(html)) fails.push('the inbox still calls AI to sort on load');
if (!/plainSort\(t, listings\(\), AUTO\)/.test(html)) fails.push('loadInbox no longer uses the plain sort');
// 5. Summaries first (Chris, Dec 3, 2026): the list shows after one wait (the searches), before any whole thread is read;
//    rows still being checked are never folded away (python3 source/practice/bench_inbox.py measures and verifies it end to end)
{ const li = grab('loadInbox'), shown = li.indexOf('S.busy.inbox = false; render();'), read = li.indexOf("'get_thread'");
  if (shown < 0 || read < 0 || shown > read) fails.push('the inbox waits on whole-thread reads before showing the list');
  if ((li.slice(0, shown).match(/await /g) || []).length !== 1) fails.push('the first inbox screen waits on more than one round of Gmail requests');
  if (!/up = m => m\.urgency === 'now' \|\| m\.urgency === 'today' \|\| m\.checking === 'recheck' \|\| m\.unsure,/.test(html)) fails.push('rows still being checked can be folded under FYI'); }

// 6. Codex, Dec 4: never "replied" from the sent search alone; failed searches and reads are said out loud; the reply goes to the
//    person the row shows. loadInbox runs here against a pretend Gmail.
const inboxTests = (async () => {
  const me = 'chris@practice.invalid', ME = { test: a => String(a || '').toLowerCase().indexOf(me) >= 0 };
  const mk = (id, from, at, n) => ({ id, messageCount: n, viewUrl: '', messages: [{ id: id + '-m' + n, sender: from, subject: 'Subject ' + id, snippet: 'hi', date: new Date(Date.UTC(2026, 11, 4, 12) - at * 36e5).toISOString() }] });
  const run = async (gm) => {
    const S = { busy: {}, err: {}, inbox: null };
    const tool = async (srv, name, a) => { if (name === 'search_threads') { const k = /in:sent/.test(a.query) ? 'sent' : /DEAL|offer/.test(a.query) ? 'deal' : 'inbox'; if (gm.fail && gm.fail[k]) throw new Error('down'); return { threads: gm[k] || [] }; }
      if (name === 'get_thread') { if (gm.readFail && gm.readFail[a.threadId]) throw new Error('down'); return gm.threads[a.threadId] || { messages: [] }; } };
    const src = [grab('homeOf'), grab('plainSort'), grab('sortInbox'), 'async ' + grab('loadInbox')].join('\n');
    const f = new Function('S', 'tool', 'ME', 'listings', 'render', 'store', 'DEAL_WORDS', 'INBOX_AUTO', 'let INBOX_LOAD = 0;\n' + src + '; return loadInbox;')(
      S, tool, ME, () => [], () => {}, () => {}, html.match(/const DEAL_WORDS = ('[^\n]*');/)[1].slice(1, -1), /no-?reply|do-?not-?reply|mailer-daemon|notifications?@|postmaster|bounce/i);
    await f(); return S;
  };
  const sent = id => ({ id, messageCount: 2, messages: [{ id: id + '-s', sender: 'Chris <' + me + '>', date: '2026-12-04T13:00:00Z' }] });
  // 16 threads Chris wrote in after the newest message (sent search): over the 15 cap, one isn't read
  const many = Array.from({ length: 16 }, (_, i) => mk('t' + i, 'Pat <pat@example.invalid>', 1 + i * 0.01, 2));
  const thr = {}; many.forEach(t => { thr[t.id] = { messages: [{ id: t.id + '-a', sender: 'Pat <pat@example.invalid>', date: '2026-12-04T10:00:00Z' }, { id: t.id + '-b', sender: 'Chris <' + me + '>', date: '2026-12-04T13:00:00Z' }] }; });
  let S1 = await run({ inbox: many, deal: [], sent: many.map(t => sent(t.id)), threads: thr });
  check('inbox: a thread over the read cap is never marked replied from the sent search', S1.inbox.filter(t => t.replied).length, 15);
  check('inbox: …it stays open, saying it couldn’t be checked', S1.inbox.filter(t => !t.replied).map(t => !!t.unsure), [true]);
  // a read that fails, and a read that only finds automated messages
  S1 = await run({ inbox: [mk('ta', 'Pat <pat@example.invalid>', 1, 2), mk('tb', 'Lou <lou@example.invalid>', 1, 2)], deal: [], sent: [sent('ta'), sent('tb')], readFail: { ta: 1 }, threads: { tb: { messages: [{ id: 'x', sender: 'noreply@esign.invalid' }] } } });
  check('inbox: a failed read or a thread with only notices is not "replied"', S1.inbox.map(t => [t.id, !!t.replied, !!t.unsure]).sort(), [['ta', false, true], ['tb', false, true]]);
  // the newest message is a notice after a person: the row and the reply point at the person's message
  S1 = await run({ inbox: [mk('tn', 'eSign <notifications@esign.invalid>', 0.5, 3)], deal: [], sent: [], threads: { tn: { messages: [{ id: 'p1', sender: 'Chris <' + me + '>' }, { id: 'p2', sender: 'Pat <pat@example.invalid>', snippet: 'Can you confirm?' }, { id: 'p3', sender: 'eSign <notifications@esign.invalid>' }] } } });
  check('inbox: after a notice, the row shows the person and the reply targets their message', [S1.inbox[0].from, S1.inbox[0].msgId, !!S1.inbox[0].target], ['Pat <pat@example.invalid>', 'p2', true]);
  // one search down: what loaded shows, and it says part didn't load
  S1 = await run({ inbox: [mk('tq', 'Pat <pat@example.invalid>', 1, 1)], deal: [], sent: [], fail: { deal: 1, sent: 1 }, threads: {} });
  check('inbox: a failed deal or sent search is reported', [S1.partial, S1.noSent], [['the deal search'], true]);
  S1 = await run({ inbox: [], deal: [], sent: [], fail: { deal: 1 }, threads: {} });
  check('inbox: empty results with a failed search never say "caught up" alone', [S1.inbox.length, S1.partial.length > 0], [0, true]);
  S1 = await run({ inbox: [], deal: [], sent: [], fail: { deal: 1, inbox: 1 }, threads: {} });
  check('inbox: both inbox searches down is an error, not an empty inbox', [S1.inbox, !!S1.err.inbox], [null, true]);
  check('inbox: a fresh open still loads the inbox when nothing is cached', /\} else loadInbox\(\);/.test(html), true);
  check('inbox: a partial load is never cached', /if \(!\(S\.partial \|\| \[\]\)\.length && !S\.noSent\) store\('inbox'/.test(grab('loadInbox')), true);
  S1 = await run({ inbox: [mk('tz', 'Bank <notifications@bank.invalid>', 1, 3)], deal: [], sent: [], readFail: { tz: 1 }, threads: {} });
  check('inbox: a notice whose read failed isn’t flagged as maybe-unanswered', !!S1.inbox[0].unsure, false);
  check('inbox: the error shows even over an older list', /const warn = S\.err\.inbox \?/.test(grab('inboxHtml')), true);
  // the reply composer, driven for real against a pretend Gmail (Codex P1 @ 0b86616): what it shows is what it drafts and sends
  {
    const RS = new Function('sheet', '$', 'tool', 'mail', 'markDone', 'render', 'close', 'toast', 'esc', 'INBOX_AUTO', 'ME', 'draftBody', grab('replySheet') + '; return replySheet;');
    const open = (m, gm) => {
      const log = { drafts: [], sent: [], toasts: [], deleted: [] }, btn = () => ({ disabled: false, textContent: '' });
      const send = btn(), save = btn(), ta = { value: 'Thanks, Pat. Tuesday works.', defaultValue: '' }, el = { '#rsend': send, '#rb': ta, '#rto': { textContent: '' }, '#rfrom': { textContent: '' } };
      const form = { body: ta, querySelectorAll: () => [send, save], querySelector: () => save }; el['#replyf'] = form;
      const tool = async (srv, name, a) => { if (name === 'get_thread') return { messages: gm.thread.slice() }; if (name === 'get_draft') return gm.drafts[a.draftId] || null;
        if (name === 'send_message') { log.sent.push(a.draftId); return {}; } if (name === 'delete_draft') { log.deleted.push(a.draftId); return {}; } };
      const mail = async (how, x) => { const id = 'd' + (log.drafts.length + 1); log.drafts.push(x.replyToMessageId); gm.drafts[id] = { toRecipients: [gm.to[x.replyToMessageId]], plaintextBody: x.body + '\n\nChris Ranch' }; return { id }; };
      RS(() => { }, q => el[q], tool, mail, () => { }, () => { }, () => { }, t => log.toasts.push(t), x => String(x), /noreply|notifications@/i, /chris@example\.invalid/i, d => d.plaintextBody)(m);
      return { log, el, save: () => form.onsubmit({ preventDefault() { } }), send: () => send.onclick(), tick: () => new Promise(r => setTimeout(r, 0)) };
    };
    const A = { id: 'a1', sender: 'Pat <pat@example.invalid>' }, B = { id: 'b1', sender: 'Lou <lou@example.invalid>' };
    const gm = () => ({ thread: [A], drafts: {}, to: { a1: 'pat@example.invalid', b1: 'lou@example.invalid', a2: 'pat@example.invalid' } });
    // opened showing Pat; the background read then moves the row to Lou
    let g = gm(), m = { id: 't1', subject: 'Re: 9 Oak', msgId: 'a1', from: A.sender }, c = open(m, g);
    Object.assign(m, { msgId: 'b1', from: B.sender, target: 1 }); g.thread.push(B);
    await c.save(); await c.tick();
    check('reply: a recipient change after opening blocks Save to drafts', [c.log.drafts, /Lou/.test(c.log.toasts.pop()), c.el['#rfrom'].textContent], [[], true, B.sender]);
    await c.save(); await c.tick();
    check('reply: after he sees the new person, Save drafts to that message', c.log.drafts, ['b1']);
    g = gm(); m = { id: 't1', subject: 'Re: 9 Oak', msgId: 'a1', from: A.sender }; c = open(m, g);
    Object.assign(m, { msgId: 'b1', from: B.sender, target: 1 }); g.thread.push(B);
    await c.send(); await c.tick();
    check('reply: a recipient change after opening blocks Send too', [c.log.drafts, c.log.sent], [[], []]);
    await c.send(); await c.tick();
    check('reply: Send then shows who it goes to before anything goes', [c.log.drafts, c.log.sent, c.el['#rto'].textContent], [['b1'], [], 'To lou@example.invalid']);
    await c.send(); await c.tick();
    check('reply: the second tap sends that checked draft', c.log.sent, ['d1']);
    // a new message from the same person after the target was confirmed
    g = gm(); m = { id: 't1', subject: 'Re: 9 Oak', msgId: 'a1', from: A.sender, target: 1 }; c = open(m, g); g.thread.push({ id: 'a2', sender: A.sender });
    await c.save(); await c.tick();
    check('reply: a newer message, even from the same person, is read before drafting', [c.log.drafts, /newer message/.test(c.log.toasts.pop())], [[], true]);
    // the draft was changed in Gmail between the two taps
    g = gm(); m = { id: 't1', subject: 'Re: 9 Oak', msgId: 'a1', from: A.sender }; c = open(m, g);
    await c.send(); await c.tick(); g.drafts.d1.toRecipients.push('someone@example.invalid');
    await c.send(); await c.tick();
    check('reply: a recipient added in Gmail between taps stops the send', [c.log.sent, /changed in Gmail/.test(c.log.toasts.pop())], [[], true]);
    g = gm(); c = open({ id: 't1', subject: 'Re', msgId: 'a1', from: A.sender }, g);
    await c.send(); await c.tick(); g.drafts.d1.plaintextBody = 'Something else\n\nChris Ranch';
    await c.send(); await c.tick();
    check('reply: text changed in Gmail between taps stops the send', c.log.sent, []);
    // no message id from Gmail: nothing is drafted
    g = gm(); g.thread = [{ sender: A.sender }]; c = open({ id: 't1', subject: 'Re', msgId: 'a1', from: A.sender, target: 1 }, g);
    await c.save(); await c.tick();
    check('reply: a message with no id is never treated as confirmed', c.log.drafts, []);
  }
})();
inboxTests.then(() => {
if (fails.length) { console.log('Office logic: ' + fails.length + ' failed'); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('Office logic: all passed');
});
