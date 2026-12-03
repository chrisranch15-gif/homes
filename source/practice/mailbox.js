// Practice mailbox: a pretend Gmail for the practice engine (gas_sim.js). Threads and messages live in memory; replies,
// drafts and sends are recorded here and never leave this computer. It answers the GmailApp calls the engine's Office
// bridge makes (search, getThreadById, getMessageById, reply, replyAll, createDraftReply, getDraft, send, deleteDraft).
// Search understands the parts of Gmail's query language the Office and the engine use: in:inbox, in:sent, newer_than:Nd,
// from:, -from:me, to:, cc:, subject:, -category:x (ignored: practice mail has no categories), words, "phrases" and (a OR b).
'use strict';

const WRITES = {   // Gmail's changing calls: the practice mailbox records each one (as "write:<name>") and changes nothing
  msg: ['forward', 'markRead', 'markUnread', 'moveToTrash', 'star', 'unstar'],
  thread: ['addLabel', 'removeLabel', 'moveToArchive', 'moveToInbox', 'moveToTrash', 'moveToSpam', 'markRead', 'markUnread', 'markImportant', 'markUnimportant'],
  app: ['moveThreadToArchive', 'moveThreadsToArchive', 'moveThreadToTrash', 'moveMessageToTrash', 'markThreadRead', 'markThreadsRead', 'createLabel', 'deleteLabel'] };
function makeMailbox(opts) {
  opts = opts || {};
  const me = String(opts.me || 'agent@practice.invalid').toLowerCase(), aliases = (opts.aliases || []).map(x => x.toLowerCase());
  const mine = a => { const e = (String(a || '').match(/[\w.+'-]+@[\w.-]+\.[a-z]{2,}/i) || [''])[0].toLowerCase(); return e === me || aliases.indexOf(e) >= 0; };
  const log = { sent: [], drafts: [], deletedDrafts: [], calls: [] };
  const threads = [], byMsg = {}, drafts = {}, handles = {};
  let seq = 0;
  const now = () => (opts.now ? opts.now() : Date.now());

  function Msg(t, m) {
    const o = {
      _m: m, _t: t,
      getId: () => m.id, getFrom: () => m.from, getTo: () => m.to || '', getCc: () => m.cc || '', getBcc: () => m.bcc || '', getReplyTo: () => m.replyTo || '',
      getSubject: () => m.subject, getDate: () => new Date(m.date), getPlainBody: () => m.body || '', getBody: () => (m.html || m.body || ''),
      getAttachments: () => (m.files || []).map(n => ({ getName: () => n })), isDraft: () => false, isInTrash: () => false, getHeader: h => ((m.headers || {})[h] || ''), getThread: () => Thread(t), getRawContent: () => 'Subject: ' + m.subject + '\r\n\r\n' + (m.body || ''),
      reply: (body, o2) => { log.calls.push('reply'); return add(t, { from: me, to: m.replyTo || m.from, subject: 'Re: ' + m.subject.replace(/^re:\s*/i, ''), body, opts: o2 || {}, kind: 'reply' }); },
      replyAll: (body, o2) => { log.calls.push('replyAll'); return add(t, { from: me, to: [m.replyTo || m.from, m.to].filter(Boolean).join(','), cc: m.cc || '', subject: 'Re: ' + m.subject.replace(/^re:\s*/i, ''), body, opts: o2 || {}, kind: 'replyAll' }); },
      createDraftReply: (body, o2) => { log.calls.push('createDraftReply'); return draft({ thread: t.id, to: m.replyTo || m.from, cc: (o2 && o2.cc) || '', subject: 'Re: ' + m.subject.replace(/^re:\s*/i, ''), body, opts: o2 || {} }); }
    };
    WRITES.msg.forEach(n => { o[n] = () => { log.calls.push('write:' + n); return o; }; });   // recorded, never done: a check can see any label, archive, trash or forward
    return o;
  }
  function Thread(t) {
    const o = { getId: () => t.id, getMessages: () => t.messages.map(m => Msg(t, m)), getMessageCount: () => t.messages.length, getFirstMessageSubject: () => t.messages[0].subject,
      getLastMessageDate: () => new Date(t.messages[t.messages.length - 1].date), getPermalink: () => 'https://mail.google.com/mail/u/0/#all/' + t.id };
    WRITES.thread.forEach(n => { o[n] = () => { log.calls.push('write:' + n); return o; }; });
    return o;
  }
  function add(t, m) {   // a message that "went out" (a reply or send): it joins its thread, as in Gmail, and is logged
    m.id = 'm' + (++seq); m.date = new Date(now()).toISOString(); t.messages.push(m); byMsg[m.id] = t; log.sent.push(Object.assign({ thread: t.id }, m)); return Msg(t, m);
  }
  function draft(d) {
    const id = 'r' + (++seq); d.id = id; drafts[id] = d; log.drafts.push(Object.assign({}, d));
    const msg = { id: 'dm' + id, from: me, to: d.to, cc: d.cc || '', bcc: d.bcc || '', subject: d.subject, body: d.body, date: new Date(now()).toISOString() };
    const t = d.thread ? threads.find(x => x.id === d.thread) : null;
    return handles[id] = { getId: () => id, getMessage: () => Object.assign(Msg(t || { id: 'draft-thread-' + id, messages: [msg] }, msg), { getThread: () => Thread(t || { id: 'draft-thread-' + id, messages: [msg] }) }),
      send: () => { if (!drafts[id]) throw new Error('Draft not found'); delete drafts[id]; log.calls.push('draft.send');
        const tt = t || (threads.push({ id: 't' + (++seq), labels: [], messages: [] }), threads[threads.length - 1]); return add(tt, { from: me, to: d.to, cc: d.cc, subject: d.subject, body: d.body, opts: d.opts, kind: 'draft' }); },
      update: (to, subject, body, o2) => { Object.assign(d, { to, subject, body, opts: o2 || {} }); msg.to = to; msg.subject = subject; msg.body = body; },
      deleteDraft: () => { delete drafts[id]; log.deletedDrafts.push(id); } };
  }

  // Seed: [{ id, labels, messages: [{ from, to, cc, subject, body, daysAgo | date }] }]
  (opts.threads || []).forEach(s => {
    const t = { id: s.id || 't' + (++seq), labels: s.labels || ['inbox'], messages: [] };
    s.messages.forEach(m => { const mm = Object.assign({}, m); mm.id = m.id || 'm' + (++seq); mm.date = m.date || new Date(now() - (m.daysAgo || 0) * 864e5).toISOString(); t.messages.push(mm); byMsg[mm.id] = t; });
    threads.push(t);
  });

  // ---- search ----
  function tokens(q) { const out = []; const rx = /(-?)(\w+):("[^"]*"|\([^)]*\)|\S+)|(-?)"([^"]*)"|\(([^)]*)\)|(\S+)/g; let m;
    while ((m = rx.exec(q))) {
      if (m[2]) out.push({ neg: !!m[1], op: m[2].toLowerCase(), v: m[3].replace(/^["(]|[")]$/g, '') });
      else if (m[5] !== undefined) out.push({ neg: !!m[4], words: [m[5]] });
      else if (m[6] !== undefined) out.push({ any: m[6].split(/\s+OR\s+/i).map(x => x.trim()).filter(Boolean) });
      else if (m[7] && m[7].toUpperCase() !== 'OR') out.push({ neg: m[7][0] === '-', words: [m[7].replace(/^-/, '')] });
    } return out; }
  const has = (t, w) => t.messages.some(m => (m.subject + ' ' + (m.body || '') + ' ' + m.from + ' ' + (m.to || '')).toLowerCase().indexOf(String(w).toLowerCase()) >= 0);
  function match(t, tk) {
    const last = t.messages[t.messages.length - 1];
    if (tk.any) return tk.any.some(w => tokens(/^"/.test(w) || !/\w+:/.test(w) ? '"' + w.replace(/"/g, '') + '"' : w).every(x => match(t, x)));   // each alternative is its own query (from:x OR to:x)
    if (tk.words) { const ok = tk.words.every(w => has(t, w)); return tk.neg ? !ok : ok; }
    let ok;
    switch (tk.op) {
      case 'in': ok = tk.v === 'inbox' ? t.labels.indexOf('inbox') >= 0 && t.messages.some(m => !mine(m.from)) : tk.v === 'sent' ? t.messages.some(m => mine(m.from)) : true; break;
      case 'newer_than': { const n = parseInt(tk.v, 10), u = /h$/.test(tk.v) ? 36e5 : 864e5; ok = Date.parse(last.date) >= now() - n * u; break; }
      case 'from': ok = tk.v === 'me' ? t.messages.some(m => mine(m.from)) : t.messages.some(m => m.from.toLowerCase().indexOf(tk.v.toLowerCase()) >= 0);
        if (tk.neg) return tk.v === 'me' ? t.messages.some(m => !mine(m.from)) : !ok; return ok;
      case 'to': ok = t.messages.some(m => String(m.to || '').toLowerCase().indexOf(tk.v.toLowerCase()) >= 0); break;
      case 'cc': ok = t.messages.some(m => String(m.cc || '').toLowerCase().indexOf(tk.v.toLowerCase()) >= 0); break;
      case 'subject': ok = t.messages.some(m => m.subject.toLowerCase().indexOf(tk.v.toLowerCase()) >= 0); break;
      case 'category': return true;   // no categories in practice
      default: ok = has(t, tk.v);
    }
    return tk.neg ? !ok : ok;
  }
  const GmailApp = {
    search: (q, start, max) => { log.calls.push('search'); const tk = tokens(String(q || ''));
      return threads.filter(t => tk.every(x => match(t, x))).sort((a, b) => Date.parse(b.messages[b.messages.length - 1].date) - Date.parse(a.messages[a.messages.length - 1].date))
        .slice(start || 0, (start || 0) + (max || 20)).map(Thread); },
    getThreadById: id => { log.calls.push('getThreadById'); const t = threads.find(x => x.id === id); return t ? Thread(t) : null; },
    getMessageById: id => { const t = byMsg[id]; if (!t) return null; return Msg(t, t.messages.find(m => m.id === id)); },
    getDraft: id => (drafts[id] ? handles[id] : null),
    getDrafts: () => Object.keys(drafts).map(id => handles[id]),
    createDraft: (to, subject, body, o2) => { log.calls.push('createDraft'); return draft({ to, subject, body, cc: (o2 && o2.cc) || '', opts: o2 || {} }); },
    sendEmail: (to, subject, body, o2) => { log.calls.push('sendEmail'); const t = { id: 't' + (++seq), labels: [], messages: [] }; threads.push(t); add(t, { from: me, to, cc: (o2 && o2.cc) || '', subject, body, opts: o2 || {}, kind: 'new' }); },
    getAliases: () => aliases.slice()
  };
  WRITES.app.forEach(n => { GmailApp[n] = () => { log.calls.push('write:' + n); }; });
  return { GmailApp, log, threads, drafts, mine };
}

module.exports = { makeMailbox };
