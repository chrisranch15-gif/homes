// Inbox "answered" test: the real engine (Code.gs, in the practice simulator) with a pretend Gmail, and the Office's own
// markAnswered helper pulled out of source/office/index.html. Synthetic mail only: every address is .invalid.
// The bug (Dec 3, 2026): in office mode, any thread the agent had ever written in was marked "You replied last", even
// when a new message arrived after his reply. A thread is answered only when his last message is at or after theirs.
// Usage: node source/checks/test_inbox_answered.js   (run by ship.sh)
'use strict';
const fs = require('fs'), path = require('path');
const { loadEngine } = require('../practice/gas_sim.js');
const { makeMailbox } = require('../practice/mailbox.js');
const html = fs.readFileSync(path.join(__dirname, '..', 'office', 'index.html'), 'utf8');
function grab(name) {
  const i = html.indexOf('function ' + name + '('); if (i < 0) throw new Error('missing function ' + name + ' in the Office');
  let j = html.indexOf('{', i), depth = 0;
  for (; j < html.length; j++) { if (html[j] === '{') depth++; else if (html[j] === '}' && --depth === 0) break; }
  return html.slice(i, j + 1);
}
const markAnswered = new Function(grab('markAnswered') + '; return markAnswered;')();
const fails = []; let n = 0;
function check(name, got, want) { n++; if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(name + ': got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want)); }

const ME = 'agent@practice.invalid', ALIAS = 'team@practice.invalid';
const isMe = a => /agent(\+\w+)?@practice\.invalid|team@practice\.invalid/i.test(String(a || ''));
const them = (who, subject, body, daysAgo) => ({ from: who + ' <' + who.toLowerCase() + '@example.invalid>', to: ME, subject, body, daysAgo });
const mine = (subject, body, daysAgo, from) => ({ from: 'Agent <' + (from || ME) + '>', to: 'someone@example.invalid', subject: 'Re: ' + subject, body, daysAgo });
const box = makeMailbox({ me: ME, aliases: [ALIAS], threads: [
  { id: 'tnew', messages: [them('Pat', 'Inspection', 'Here is the response.', 3), mine('Inspection', 'Thanks, reviewing.', 2), them('Pat', 'Inspection', 'Any update? Deadline Friday.', 0.2)] },
  { id: 'tdone', messages: [them('Sam', 'Lunch', 'Lunch Tuesday?', 1), mine('Lunch', 'Yes, noon works.', 0.5)] },
  { id: 'tquiet', messages: [them('Lee', 'Question', 'Quick question about closing.', 0.4)] },
  { id: 'talias', messages: [them('Robin', 'Keys', 'Where are the keys?', 1), mine('Keys', 'In the lockbox.', 0.6, ALIAS)] },
  { id: 'tdraft', messages: [them('Kim', 'Offer', 'Can you send the counter?', 1), Object.assign(mine('Offer', 'Draft counter, not sent yet.', 0.1), { draft: true })] },
  { id: 'tauto', messages: [them('Ash', 'Signing', 'Please sign the addendum.', 2), mine('Signing', 'Signed, thanks.', 1), { from: 'DocuSign <notifications@docs.invalid>', to: ME, subject: 'Completed: addendum', body: 'All parties have signed.', daysAgo: 0.1 }] },
  { id: 'taliasnew', messages: [them('Jo', 'Walkthrough', 'Walkthrough time?', 2), mine('Walkthrough', 'Friday at 3.', 1.5, 'agent+team@practice.invalid'), them('Jo', 'Walkthrough', 'Can we do 4 instead?', 0.1)] },
] });
const E = loadEngine({ gmail: box.GmailApp, me: ME });
const search = q => E.call('officeCall_', 'Gmail', 'search_threads', { query: q, pageSize: 50 }).threads;

// 1. what the engine reports per thread
const sent = search('in:sent newer_than:14d'), byId = {}; sent.forEach(t => { byId[t.id] = t; });
check('engine: in:sent finds every thread the agent wrote in', sent.map(t => t.id).sort(), ['talias', 'taliasnew', 'tauto', 'tdone', 'tnew']);
check('engine: new message after the reply -> theirsAt is after mineAt', Date.parse(byId.tnew.theirsAt) > Date.parse(byId.tnew.mineAt), true);
check('engine: reply last -> mineAt is after theirsAt', Date.parse(byId.tdone.mineAt) > Date.parse(byId.tdone.theirsAt), true);
check('engine: a reply from a Gmail alias counts as the agent', !!byId.talias.mineAt && Date.parse(byId.talias.mineAt) > Date.parse(byId.talias.theirsAt), true);
check('engine: a +tag address counts as the agent', !!byId.taliasnew.mineAt, true);
check('engine: a saved draft is not sent mail', 'tdraft' in byId, false);
check('engine: an automated notice after the reply is not someone waiting', Date.parse(byId.tauto.mineAt) > Date.parse(byId.tauto.theirsAt), true);
const dIn = search('in:inbox -from:me').find(t => t.id === 'tdraft');
check('engine: a saved draft never stands in as the last message', [dIn.messages[0].sender.indexOf('kim@') >= 0, dIn.messageCount], [true, 1]);
const dGet = E.call('officeCall_', 'Gmail', 'get_thread', { threadId: 'tdraft' }).messages;
check('engine: get_thread flags the draft so the Office skips it', dGet.map(m => !!m.draft), [false, true]);

// 2. the Office's inbox path, as loadInbox runs it in office mode
const inbox = search('in:inbox newer_than:6d -from:me').map(t => { const m = t.messages[0]; return { id: t.id, date: m.date, theirsAt: t.theirsAt || '', replied: isMe(m.sender) }; });
const out = {}; markAnswered(inbox, sent, isMe).forEach(t => { out[t.id] = t.replied; });
check('office: replied, then a new incoming message -> NOT answered', out.tnew, false);
check('office: replied, then a new message, reply from a +tag address -> NOT answered', out.taliasnew, false);
check('office: agent replied last -> answered', out.tdone, true);
check('office: agent replied last from an alias -> answered', out.talias, true);
check('office: never replied -> not answered', out.tquiet, false);
check('office: only a saved draft reply -> NOT answered', out.tdraft, false);
check('office: replied, then an automated notice -> answered', out.tauto, true);

// 2b. the Office's ME: exact addresses, name+tag@ is the same mailbox, a longer address that contains his is not him
{ const line = (/const ME = \{[\s\S]*?\} \};/.exec(html) || [''])[0]; if (!line) fails.push('ME is missing from the Office');
  const OME = new Function('CALENDARS', line + '; return ME;')([ME, ALIAS]);
  check('office ME: own address', OME.test('Agent <' + ME + '>'), true);
  check('office ME: +tag', OME.test('agent+deals@practice.invalid'), true);
  check('office ME: alias', OME.test(ALIAS), true);
  check('office ME: someone whose address contains his is not him', OME.test('xagent@practice.invalid.example.invalid'), false);
  check('office ME: someone else', OME.test('Pat <pat@example.invalid>'), false); }

// 3. the same helper on claude.ai, where search results carry messages but no mineAt/theirsAt
const iso = d => new Date(Date.now() - d * 864e5).toISOString();
const mcpSent = [{ id: 'x1', messages: [{ sender: 'Agent <' + ME + '>', date: iso(2) }, { sender: 'Pat <pat@example.invalid>', date: iso(0.2) }] },
                 { id: 'x2', messages: [{ sender: 'Sam <sam@example.invalid>', date: iso(1) }, { sender: 'Agent <' + ME + '>', date: iso(0.5) }] },
                 { id: 'x3', messages: [{ sender: 'Agent <' + ME + '>', date: '' }] }];
const mcp = markAnswered([{ id: 'x1', date: iso(0.2) }, { id: 'x2', date: iso(1) }, { id: 'x3', date: iso(0.3) }], mcpSent, isMe);
check('claude.ai: incoming messages in a sent thread are not his reply', mcp[0].replied || false, false);
check('claude.ai: his later reply counts', mcp[1].replied, true);
check('claude.ai: no readable date for his message -> stays visible', mcp[2].replied || false, false);

// 3b. one list of "me" in the engine (ownAddrs_: account, aliases, OWN_EMAILS), and a failed alias lookup never breaks the search
{ const OTHER = 'desk@otherdomain.invalid';
  const box2 = makeMailbox({ me: ME, aliases: [OTHER], threads: [
    { id: 'town', messages: [them('Kai', 'Docs', 'Docs ready?', 1), mine('Docs', 'Sent them.', 0.5, OTHER)] }] });
  box2.GmailApp.getAliases = () => [];   // Gmail doesn't list it as an alias: only the OWN_EMAILS setting says it's his
  const E2 = loadEngine({ gmail: box2.GmailApp, me: ME, props: { OWN_EMAILS: OTHER } });
  const t2 = E2.call('officeCall_', 'Gmail', 'search_threads', { query: 'in:inbox' }).threads[0];
  check('engine: an address in OWN_EMAILS counts as the agent', !!t2.mineAt && Date.parse(t2.mineAt) > Date.parse(t2.theirsAt), true);
  const box3 = makeMailbox({ me: ME, threads: [{ id: 'tx', messages: [them('Kai', 'Docs', 'Docs ready?', 1), mine('Docs', 'Sent them.', 0.5)] }] });
  box3.GmailApp.getAliases = () => { throw new Error('Service invoked too many times'); };
  const E3 = loadEngine({ gmail: box3.GmailApp, me: ME });
  let t3 = null; try { t3 = E3.call('officeCall_', 'Gmail', 'search_threads', { query: 'in:inbox' }).threads[0]; } catch (e) { }
  check('engine: alias lookup failing -> search still answers, account address still counts', !!(t3 && t3.mineAt), true); }

// 4. loadInbox still uses the helper (a helper nobody calls fixes nothing)
if (!/markAnswered\([^;\n]*\(sp && sp\.threads\) \|\| \[\], ME\.test\)/.test(html)) fails.push('loadInbox no longer calls markAnswered');
if (/sent\[t\.id\] >= got/.test(html)) fails.push('the old any-sent-message check is back in loadInbox');

if (fails.length) { console.log('Inbox answered: ' + fails.length + ' of ' + n + ' failed'); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('Inbox answered: all ' + n + ' passed');
