// Outside claude.ai (office.ranchpnw.com/desk) the Desk has no shared store yet, so these notes stay in this browser (Dec 4, 2026).
const NOTE_HERE_ONLY = 'Saved on this phone or computer only. To see it on your other devices, edit it in the Desk on claude.ai.';
const DESK_HERE_ONLY = 'This copy of the Desk saves changes on this phone or computer only. To see them on your other devices, make them in the Desk on claude.ai.';
// Desk notes on every signed-in device (Dec 4, 2026, practice first): on office.ranchpnw.com/desk the closing note, the home book
// note, Chris's deal notes and his deal checklist items are also saved through the engine (op deskNote), which checks the office
// password, the Desk and its home, the version each edit started from and a save id. The note on this device is never thrown away: a save that can't land stays here, marked, and is
// tried again when the Desk opens or comes back to the front; a save from an older version comes back for Chris to choose.
const NOTE_SYNC = typeof window !== 'undefined' && typeof window.RANCH_NOTES === 'function' ? window.RANCH_NOTES : null;
const NOTE_FIELDS = ['closingNote', 'homeBookNote', 'dealNote'];   // plus one record per deal checklist item (task-<id>, LC.syncKey)
/* ---------- Dictate (Chris, Dec 4, 2026) ----------
   An optional Dictate button beside the fields where Chris writes in his own words (any field marked data-dictate). Same as the Office.
   Privacy (Codex, Dec 4): the button shows only when the browser confirms speech is processed on this device
   (SpeechRecognition.available with processLocally, answer 'available'; every recognizer runs with processLocally = true).
   Everywhere else, including iPhone Safari today, a short tip points to the keyboard's microphone instead.
   It only types into the field, at the cursor, never over what he typed. It never submits a form, runs the writer,
   saves a note or sends anything. */
const dictateInsert = LC.dictateInsert, dictateHeard = LC.dictateHeard, dictateMode = LC.dictateMode;
const DICT_HERE = () => !!NOTE_SYNC;   // office.ranchpnw.com/desk listens (its adapter defines RANCH_NOTES); the claude.ai copy shows the keyboard tip
const DICT = { rec: null, field: null, wrap: null, st: null, pending: '', lost: [], msg: '', off: false, timer: 0, avail: '', next: null, seq: 0 };
const DICT_LANG = 'en-US';
const DICT_REMOTE_SPEECH_ALLOWED = false;   // Chris's decision alone, not in any screen: true would let browsers that send audio to their own servers show the button
const DICT_IOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const DICT_TOUCH = DICT_IOS || (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)) || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
const DICT_TIP = 'Tip: tap the microphone on your keyboard to dictate (on a Mac, press Fn twice or your dictation shortcut).';
const dictateRec = () => typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
async function dictateProbe() {   // asks once whether speech can stay on this device; never starts a download
  const SR = dictateRec(); let st = 'none';
  if (SR && typeof SR.available === 'function' && 'processLocally' in SR.prototype) { try { st = String(await SR.available({ langs: [DICT_LANG], processLocally: true })); } catch (e) { st = 'unavailable'; } }
  DICT.avail = st; dictateRedraw();
}
function dictateSR() {   // the recognizer, only where dictateMode says the button may show
  const SR = dictateRec(); let mic = true;
  try { const fp = document.featurePolicy || document.permissionsPolicy; if (fp && fp.allowsFeature && !fp.allowsFeature('microphone')) mic = false; } catch (e) { }
  return dictateMode({ here: DICT_HERE() && mic, off: DICT.off, api: !!SR, hasAvailable: !!SR && typeof SR.available === 'function', hasLocal: !!SR && 'processLocally' in SR.prototype, status: DICT.avail, remoteAllowed: DICT_REMOTE_SPEECH_ALLOWED }) === 'button' ? SR : null;
}
function dictateTip(w, text) { w.textContent = ''; const h = document.createElement('span'); h.className = 'dict-h'; h.textContent = text || DICT_TIP; w.appendChild(h); }
function dictateFill(f, w) {   // the button, or the keyboard tip, beside one field
  w.textContent = '';
  if (dictateSR()) {
    w.innerHTML = '<button type="button" class="dict-b">Dictate</button><span class="dict-s" role="status" aria-live="polite"></span><span class="dict-i" aria-hidden="true"></span>';
    w.querySelector('.dict-b').addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); if (DICT.field === f && DICT.rec) dictateStop(); else dictateStart(f, w); });
  } else dictateTip(w);
}
function dictateWire(root) {   // adds the button (or the tip) once beside each data-dictate field; stops listening if its field was re-drawn away
  (root || document).querySelectorAll('[data-dictate]:not([data-dictated])').forEach(f => {
    f.setAttribute('data-dictated', '');
    const keep = ev => { if (ev && ev.isTrusted === false) return; try { f._dictPos = [f.selectionStart, f.selectionEnd]; } catch (e) { } };   // where his cursor was last
    ['keyup', 'pointerup', 'mouseup', 'select', 'input'].forEach(t => f.addEventListener(t, keep));
    const w = document.createElement('div'); w.className = 'dict'; f._dictWrap = w;
    dictateFill(f, w); f.insertAdjacentElement('afterend', w);
  });
  if (DICT.field && !DICT.field.isConnected) dictateEnd();
  if (DICT.next && !DICT.next.f.isConnected) DICT.next = null;   // a field switch waiting on a field that was re-drawn away
}
function dictateRedraw() {   // the on-device answer arrived: every field not listening shows the button or the tip to match
  document.querySelectorAll('[data-dictated]').forEach(f => { const w = f._dictWrap; if (w && w.isConnected && DICT.wrap !== w) dictateFill(f, w); });
}
function dictateShow() {   // the live region says only Listening; the words in progress show beside it, hidden from VoiceOver
  const w = DICT.wrap; if (!w) return; const b = w.querySelector('.dict-b'), s = w.querySelector('.dict-s'), i = w.querySelector('.dict-i'); if (!b || !s) return;
  b.textContent = 'Stop'; b.classList.add('on');
  if (!s.querySelector('.dict-dot')) { s.textContent = ''; const d = document.createElement('span'); d.className = 'dict-dot'; d.setAttribute('aria-hidden', 'true'); s.appendChild(d); s.appendChild(document.createTextNode('Listening…')); }
  if (i) i.textContent = DICT.pending ? '“' + DICT.pending + '”' : '';
}
function dictatePut(t) {   // one finished phrase into the field, at his cursor, never over his words. false: it couldn't go in
  const f = DICT.field; t = String(t || '').trim(); if (!t) return true;
  if (!f || !f.isConnected || f.readOnly || f.disabled) return false;
  const live = document.activeElement === f, p = live ? [f.selectionStart, f.selectionEnd] : (f._dictPos || [f.value.length, f.value.length]);
  const out = dictateInsert(f.value, p[0], p[1], t);
  if (f.maxLength > 0 && out.text.length > f.maxLength) return false;
  let done = false;
  if (live) try { f.setSelectionRange(out.at, out.at); done = document.execCommand('insertText', false, out.piece) && f.value === out.text; } catch (e) { done = false; }   // keeps his undo
  if (!done) { f.value = out.text; f.dispatchEvent(new Event('input', { bubbles: true })); }   // the page's own autosave and checks run; nothing is submitted, written, saved or sent
  f._dictPos = [out.caret, out.caret]; if (live) try { f.setSelectionRange(out.caret, out.caret); } catch (e) { }
  return true;
}
function dictateAdd(t) { if (t && !dictatePut(t)) DICT.lost.push(t); }
function dictateStart(f, w) {
  DICT.next = null;
  if (DICT.rec) {   // another field is listening: let it close first, then start here if this is still what he wants
    const old = dictateEnd(), want = DICT.next = { f, w, seq: ++DICT.seq };
    const go = () => { if (DICT.next !== want) return; DICT.next = null;
      if (!f.isConnected || !w.isConnected || f.readOnly || f.disabled || document.visibilityState !== 'visible') return;
      dictateStart(f, w); };
    if (old) old.onend = go; setTimeout(go, 150); return;
  }
  dictateEnd();
  const say = m => { const s = w.querySelector('.dict-s'); if (s) s.textContent = m; };
  const SR = dictateSR(); if (!SR) return say(DICT_TIP);
  if (f.readOnly || f.disabled) return say('Wait for it to finish, then dictate.');
  let r; try { r = new SR(); } catch (e) { return say('Dictation isn’t available here. ' + DICT_TIP); }
  r.lang = DICT_LANG; r.interimResults = true; r.continuous = !DICT_TOUCH; r.maxAlternatives = 1;   // phones: one phrase per tap; it stops after a pause
  if ('processLocally' in r) r.processLocally = DICT.avail === 'available';   // speech stays on this device (true on every start unless remote speech was allowed)
  if (r.processLocally !== true && !DICT_REMOTE_SPEECH_ALLOWED) return say(DICT_TIP);
  Object.assign(DICT, { rec: r, field: f, wrap: w, st: null, pending: '', lost: [], msg: '' });
  r.onresult = ev => { if (DICT.rec !== r) return;
    const list = []; for (let i = 0; i < ev.results.length; i++) { const x = ev.results[i]; list.push({ t: x && x[0] ? x[0].transcript : '', final: !!(x && x.isFinal) }); }
    const h = dictateHeard(DICT.st, list); DICT.st = h.st; h.add.forEach(dictateAdd); DICT.pending = h.interim; dictateShow(); };
  r.onerror = ev => { if (DICT.rec !== r) return; const c = ev && ev.error;
    if (c === 'not-allowed') { DICT.off = true; DICT.msg = 'Microphone is off for this site. Allow it in your browser’s site settings, or tap the microphone on your keyboard.'; }
    else if (c === 'service-not-allowed') { DICT.off = true; DICT.msg = 'Dictation isn’t available here. ' + DICT_TIP; }
    else if (c === 'no-speech') DICT.msg = 'Didn’t catch anything. Tap Dictate and try again.';
    else if (c === 'audio-capture') DICT.msg = 'No microphone found. ' + DICT_TIP;
    else if (c && c !== 'aborted') DICT.msg = 'Dictation stopped (' + c + '). ' + DICT_TIP;
    dictateEnd(); };
  r.onend = () => { if (DICT.rec === r) dictateEnd(); };
  try { r.start(); } catch (e) { DICT.msg = 'Couldn’t start dictation. ' + DICT_TIP; return dictateEnd(); }
  dictateShow();
}
function dictateStop() {   // his Stop: let the last words land, then end
  const r = DICT.rec; if (!r) return dictateEnd();
  const b = DICT.wrap && DICT.wrap.querySelector('.dict-b'); if (b) b.textContent = 'Stopping…';
  try { r.stop(); } catch (e) { return dictateEnd(); }
  clearTimeout(DICT.timer); DICT.timer = setTimeout(() => { if (DICT.rec === r) dictateEnd(); }, 1500);
}
function dictateEnd() {   // tear down: keep what was heard, put the button back, say why if it stopped on its own. Returns the closed recognizer
  const r = DICT.rec, w = DICT.wrap, f = DICT.field; clearTimeout(DICT.timer);
  if (DICT.pending) DICT.lost.push(DICT.pending);   // words still in progress never go in on their own; they show so he can retype them
  const lost = DICT.lost.join(' '), msg = (lost ? 'Not added: “' + lost + '”. ' : '') + (DICT.msg || '');
  Object.assign(DICT, { rec: null, field: null, wrap: null, st: null, pending: '', lost: [], msg: '' });
  if (r) { r.onresult = r.onerror = r.onend = null; try { r.abort(); } catch (e) { } }
  if (!w) return r;
  if (!w.isConnected) { if (lost) toast('Not added: “' + lost + '”'); return r; }   // its field was re-drawn: show the words so he can retype them
  const b = w.querySelector('.dict-b'), s = w.querySelector('.dict-s'), i = w.querySelector('.dict-i');
  if (b) { b.textContent = 'Dictate'; b.classList.remove('on'); }
  if (i) i.textContent = '';
  if (s) s.textContent = r ? msg || 'Stopped.' : msg;
  if (DICT.off) { const hadFocus = w.contains(document.activeElement); dictateTip(w, msg || DICT_TIP); if (hadFocus && f && f.isConnected) f.focus({ preventScroll: true }); }   // focus back to his field, never lost
  return r;
}
if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  new MutationObserver(() => dictateWire()).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { DICT.next = null; if (DICT.rec) dictateStop(); } });
  window.addEventListener('pagehide', () => { DICT.next = null; if (DICT.rec) dictateEnd(); });
  dictateProbe();
}
const DESK_NOTES_SYNC = 'This copy of the Desk saves changes on this phone or computer only, except your deal notes, deal checklist, closing note and home book note, which reach your other signed-in devices.';
const DESK_NOTES_WAIT = 'This copy of the Desk saves changes on this phone or computer only. Your deal notes, deal checklist, closing note and home book note are kept here and sync when your other devices can be reached.';
const noteMeta = () => (DB.noteSync = DB.noteSync || {});
const noteOp = () => 'n-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
const SYNC_DEV = DICT_TOUCH ? 'phone' : 'computer';
const isTask = k => /^task-/.test(k);
const syncGet = k => isTask(k) ? ((L().dealTasks || {})[k] || '') : (L()[k] || '');   // a note's text, or a checklist item's marked line
const syncSet = (k, v) => { if (isTask(k)) (L().dealTasks = L().dealTasks || {})[k] = v; else L()[k] = v; };
const DESK_LINK_ID = (String(ARTIFACT_URL).match(/^https:\/\/claude\.ai\/artifact\/([A-Za-z0-9]{10,40})$/) || [])[1] || '';   // this Desk's saved link, set at build (ship.sh)
const NOTE_WAIT = 30000;   // a save that hasn't answered in 30 s is treated as not answered: it stays here, "will sync", and is sent again later with the same save id
const noteReq = b => { let timer = null;
  if (!bindCheck()) return Promise.resolve({ ok: false, hold: true, reason: 'signin', notSent: true });   // only ever under the sign-in this page's notes belong to
  const who = NOTE_BIND.who;   // the adapter sends only if the password it reads now is this one
  return Promise.race([NOTE_SYNC(Object.assign({ desk: LID, link: DESK_LINK_ID, address: V('address'), who: who }, b)),
    new Promise(res => { timer = setTimeout(() => res({ ok: false, hold: true, reason: 'timeout' }), NOTE_WAIT + 2000); })])
    .catch(e => ({ ok: false, hold: true, reason: (e && e.message) || 'offline' })).finally(() => clearTimeout(timer))
    .then(r => r && r.notSent || bindCheck() && who === NOTE_BIND.who ? r : { ok: false, hold: true, reason: 'signin' }); };   // (a save that did go out stays open: its receipt is checked under its own sign-in)   // an answer that arrives after a sign-in change is ignored
const notePushQ = {};
// Fields whose save is out right now (this page only, never saved): Discard waits until the answer is in, so nothing is
// "discarded" here and then lands on your other devices anyway (review, Dec 5, 2026).
const INFLIGHT = new Set();
const canDiscard = k => !INFLIGHT.has(k);
/* ---------- Saves sent without a definite answer (Codex, Dec 5, 2026) ----------
   Before a save goes out, its id, field, words and the version it was edited from are written to their own key,
   lc.unc.<listing>.<sign-in>.<Desk link>.<save id>, outside any snapshot, so another tab, a reload or Start over can't lose it.
   It goes only on the engine's own definite answer: written, or not written (a conflict, a refusal, or a hold the engine marks
   nowrite). Anything else (no answer in time, a lost connection, an answer that can't be read, a hold after writing) leaves it: the
   save may have landed, so its status is read from the engine before it is sent again or called discarded. A Discard while one is
   open is written on it too (discard). It resolves only on facts from the engine: it landed (then, if discarded here and still the
   shared version, a choice: never an automatic undo), or the shared record moved past the version it was sent from (then it can
   never land). If the record hasn't moved, the Desk writes the shared words back from that same version (a "fence"): once that
   lands, the old save can never land, so the discard holds everywhere. No timer decides anything. */
const UNC = () => 'lc.unc.' + LID + '.' + NOTE_BIND.who + '.' + DESK_LINK_ID + '.';
// A discard is its own key next to the receipt (lc.und.<same>.<save id>), written once and never written "false": no tab, reload or
// late answer can write an older copy of the receipt over it. It outlives its receipt (see uncDrop); it goes only when the same Discard
// tap that wrote it couldn't record the rest, or when Chris picks that very save's landed version (Codex, Dec 5, 2026).
const UND = () => 'lc.und.' + LID + '.' + NOTE_BIND.who + '.' + DESK_LINK_ID + '.';
const uncMarked = op => { try { return localStorage.getItem(UND() + op) === '1'; } catch (e) { return false; } };
function uncMark(op) { try { localStorage.setItem(UND() + op, '1'); return localStorage.getItem(UND() + op) === '1'; } catch (e) { return false; } }
function uncUnmark(op) { try { localStorage.removeItem(UND() + op); return localStorage.getItem(UND() + op) === null; } catch (e) { return false; } }
// A save sent again under a new id (Try again, Keep mine everywhere, a stale draft taken, the N1/N2 resends) is still the same save. Before
// the new id is used, its ancestry (every earlier id of that save) is written to lc.anc.<same>.<new id> and read back; if this browser
// won't keep it, the new id isn't used. So any tab, reload or journal recovery holding any id of the save finds a discard of any other,
// and a Discard marks the whole line. Ids only, never words, so an edit Chris types with the same words is a save of its own (Codex,
// Dec 5, 2026).
const ANC = () => 'lc.anc.' + LID + '.' + NOTE_BIND.who + '.' + DESK_LINK_ID + '.';
function ancOf(op) { if (!op) return []; try { const a = JSON.parse(localStorage.getItem(ANC() + op) || '[]'); return Array.isArray(a) ? a.filter(o => typeof o === 'string' && o) : []; } catch (e) { return []; } }
function ancPut(op, from) { if (!from) return true; const a = [from].concat(ancOf(from)).filter((o, i, l) => o !== op && l.indexOf(o) === i), body = JSON.stringify(a);
  try { localStorage.setItem(ANC() + op, body); return localStorage.getItem(ANC() + op) === body; } catch (e) { return false; } }
const lineOf = op => op ? [op].concat(ancOf(op)) : [];
const lineMarked = op => lineOf(op).some(uncMarked);   // Chris discarded this save, under this id or an earlier one
function reId(x) { const op = noteOp(); if (!ancPut(op, x.op)) return ''; return op; }   // a new id for the same save, its line recorded first ('' if it couldn't be)
function uncGet(op) { let u = null; try { u = JSON.parse(localStorage.getItem(UNC() + op)); } catch (e) { }   // the receipt as stored now (null once it's gone)
  return u && typeof u.k === 'string' && typeof u.op === 'string' && typeof u.text === 'string' && Number.isInteger(u.base) ? Object.assign(u, { discard: !!u.discard || lineMarked(u.op) }) : null; }
// a change to a receipt that exists now, read fresh and written back with only that change; never brings back one that's gone
function uncUpdate(op, patch) { const u = uncGet(op); if (!u) return false; if (u.discard && !uncMarked(op) && !uncMark(op)) return false;   // an older receipt's own discard flag moves to its marker first
  return uncPut(Object.assign(u, patch)); }
function uncAll() { const out = []; if (!NOTE_SYNC || !NOTE_BIND.who) return out;
  try { const pre = UNC(); for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (!key || key.indexOf(pre) !== 0) continue;
    let u = null; try { u = JSON.parse(localStorage.getItem(key)); } catch (e) { }
    if (u && typeof u.k === 'string' && typeof u.op === 'string' && typeof u.text === 'string' && Number.isInteger(u.base)) out.push(Object.assign(u, { discard: !!u.discard || lineMarked(u.op) })); } } catch (e) { }
  return out.sort((a, b) => (a.at || 0) - (b.at || 0)); }
const uncFor = k => uncAll().filter(u => u.k === k);
function uncPut(u) { const key = UNC() + u.op, body = JSON.stringify({ v: 1, k: u.k, op: u.op, text: u.text, base: u.base, was: String(u.was || ''), at: u.at || Date.now(), discard: false, fence: !!u.fence, stuck: String(u.stuck || '') });
  try { localStorage.setItem(key, body); return localStorage.getItem(key) === body; } catch (e) { return false; } }
// A receipt ends on its answer; its discard mark doesn't. The mark is Chris's discard of exactly that save (that save id): another open
// tab may still hold it and send it again, as it is or rebased under a new id, so the mark stays after its receipt is gone and every
// tab that would send that save discards it instead (notePushNow). It shows and hides nothing (labels, Start over and the checks read
// receipts only), and it is a few bytes; only the Discard tap that wrote it takes it back, if that tap couldn't record the rest
// (Codex, Dec 5, 2026).
function uncDrop(op) { try { localStorage.removeItem(UNC() + op); } catch (e) { } }
/* ---------- A discarded save that had landed: its choice, kept on its own key (Codex, Dec 5, 2026) ----------
   When a save discarded here turns out to have landed and is still the shared version, Chris gets a choice. That choice is written to
   lc.res.<listing>.<sign-in>.<Desk link>.<save id> (the field, both versions, their versions and save id), read back, and only then is
   the save's receipt removed (its discard mark stays); if this phone won't keep it, the receipt stays and the next check offers it again. It is
   outside any snapshot, so a closed tab, a failed snapshot write or another tab writing an older snapshot can't lose it: it is put back
   on screen when the Desk opens and on every check, until Chris picks on that choice itself, or a read taken after it was kept shows
   the shared record already past it. Each one is retired only by its own identity (save id and version, under this sign-in and Desk
   link): a pick on another choice for the same field, in this tab or an older one, never removes it, and neither does a read that was
   started before it existed or that isn't newer (Codex, Dec 5, 2026). */
const RES = () => 'lc.res.' + LID + '.' + NOTE_BIND.who + '.' + DESK_LINK_ID + '.';
const resOk = o => !!(o && typeof o.k === 'string' && LC.syncKey(o.k) && typeof o.op === 'string' && o.op && typeof o.mine === 'string' && Number.isInteger(o.base) && o.theirs && typeof o.theirs.text === 'string' && Number.isInteger(o.theirs.rev) && o.theirs.rev > 0);
function resPut(o) { const key = RES() + o.op, body = JSON.stringify({ v: 1, k: o.k, op: o.op, mine: o.mine, was: String(o.was || ''), base: o.base, theirs: { text: o.theirs.text, rev: o.theirs.rev, saved: o.theirs.saved || 0, op: String(o.theirs.op || '') }, at: Date.now() });
  try { localStorage.setItem(key, body); return localStorage.getItem(key) === body; } catch (e) { return false; } }
function resAll() { const out = []; if (!NOTE_SYNC || !NOTE_BIND.who) return out;
  try { const pre = RES(); for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (!key || key.indexOf(pre) !== 0) continue;
    let o = null; try { o = JSON.parse(localStorage.getItem(key)); } catch (e) { } if (resOk(o)) out.push(o); } } catch (e) { }
  return out.sort((a, b) => (a.at || 0) - (b.at || 0)); }
function resDel(op) { try { localStorage.removeItem(RES() + op); } catch (e) { } }
// the kept choice that is exactly this one on screen (same field, save id and version), or null
function resOf(k, c) { if (!c || c.draft || !c.op) return null; let o = null; try { o = JSON.parse(localStorage.getItem(RES() + c.op)); } catch (e) { }
  return resOk(o) && o.k === k && o.op === c.op && o.theirs.op === c.op && o.theirs.rev === c.rev ? o : null; }
// the kept choice this field's choice on screen came from: exactly it, or the one whose replay sent the words that got this choice back
// (x.resOp, set when it was put on screen: say the shared record was recreated and the engine answered with its own version)
function resPicked(k, c, x) { const o = resOf(k, c); if (o) return o; if (!c || c.draft || !x || !x.resOp) return null; let r = null;
  try { r = JSON.parse(localStorage.getItem(RES() + x.resOp)); } catch (e) { } return resOk(r) && r.k === k && r.op === x.resOp ? r : null; }
// Chris decided the choice on screen: only the kept choice it came from goes (never another one for the same field), and the receipt
// of the discarded save it showed (it landed; he chose)
function resDone(k, c, x) { if (!c || c.draft || !c.op) return; const o = resPicked(k, c, x); if (o) resDel(o.op); if (x) delete x.resOp;
  uncAll().filter(u => u.k === k && u.discard && u.op === c.op).forEach(u => uncDrop(u.op)); }
// words only this device has (not the shared version, not an earlier one, not on screen or already kept) go into the journal as an unsent
// edit of their own, written directly so no other entry for the field is replaced; true when kept (or nothing to keep)
// a journal entry written by this kept choice's own replay: its provenance is part of the entry, written and read back with it
const resCopy = (e, o) => !!(e && e.res && typeof e.res === 'object' && e.res.op === o.op && e.res.lid === LID && e.res.who === NOTE_BIND.who && e.res.link === DESK_LINK_ID && e.k === o.k && e.base <= o.theirs.rev);
function resSave(o, shared) { const k = o.k, x = noteMeta()[k], own = jAll().filter(e => e.k === k && !resCopy(e, o));   // its own copies don't count: they go with it
  if (o.mine === shared || o.mine === String(o.was || '') || syncGet(k) === o.mine || own.some(e => e.text === o.mine)) return true;   // the server had it, or it is kept here already
  if (x && x.pending && syncGet(k) !== o.mine && own.some(e => e.text === syncGet(k))) return true;   // already replaced here by a newer edit that is itself kept: nothing to bring back
  const op = noteOp(), key = JOURNAL + op, body = JSON.stringify({ v: 1, k: k, text: o.mine, base: o.base, op: op, at: Date.now(), tab: JTAB, who: jWho(), link: DESK_LINK_ID });
  try { localStorage.setItem(key, body); return localStorage.getItem(key) === body; } catch (e) { return false; } }
function resApply(o, sure) {   // the kept choice on screen: what this device went back to, against the shared version it discarded
  const m = noteMeta(); let x = m[o.k];   // sure: the engine just said that version is still the shared one, so it replaces an older choice
  // already up, or another tab's draft goes first; an older choice from a snapshot gives way to this newer one (it comes after a pick)
  if (x && x.conflict && x.conflict.op === o.theirs.op) { x.resOp = o.op; return; }
  if (x && x.conflict && (x.conflict.draft || (!sure && (x.conflict.rev || 0) >= o.theirs.rev))) return;
  if (!x) { x = m[o.k] = { rev: 0 }; syncSet(o.k, o.mine); }   // this device's record is gone (another tab's older snapshot, Start over)
  else if (syncGet(o.k) === o.theirs.text || (isTask(o.k) && !LC.taskOf(syncGet(o.k)))) syncSet(o.k, o.mine);   // a snapshot still showing the discarded words follows the discard (a newer edit here is left alone)
  if (syncGet(o.k) === o.theirs.text) return;
  Object.assign(x, { conflict: { text: o.theirs.text, rev: o.theirs.rev, saved: o.theirs.saved, op: o.theirs.op }, pending: true, op: null, sent: null, rev: Math.min(x.rev || 0, o.base), resOp: o.op });
}
function resReplay(notes, asked) {   // on open (no read yet) and after each read (asked: when that read was sent)
  if (!bindOk()) return;
  resAll().forEach(o => { const s = notes && notes[o.k];
    if (s && s.rev === o.theirs.rev && (!o.theirs.op || s.op === o.theirs.op)) return resApply(o, true);   // still the shared version
    // a read sent after it was kept shows that version is no longer the shared one: past it, gone (a row deleted), or recreated at
    // that version by another save; it can't come back
    if (asked > (o.at || 0) && (!s || s.rev > o.theirs.rev || (s.rev === o.theirs.rev && o.theirs.op && s.op !== o.theirs.op))) {
      const k = o.k, x = noteMeta()[k], c = x && x.conflict;
      if (!resSave(o, s ? s.text : '')) return resApply(o, false);   // what only this device had stays first, as an unsent edit offered on the next open
      // then the copies its own replay sent go, found by the provenance written in each entry (another tab's edit, even with the same
      // words or a deliberate revert, carries none and is never touched); each removal is checked, and only then is the kept choice
      // retired: if one can't be removed, the kept choice stays and this is tried again on the next read (nothing is sent again)
      // (a copy still waiting on screen with words newer than the earlier shared version stays: it is sent from here as any edit is)
      // taken: the choice on screen is this one, or the one its replay's own copy got back, over only an earlier shared version here
      // (the earlier version is taken even when this device's last confirmed text differs from it, say its record was lost and the
      // choice put back: then no untagged entry holds those words; never when this tab's own edit does, which is Chris's and is sent)
      // (an unsent edit this browser couldn't keep is never taken that way: it stays "Not saved on this phone" with Copy)
      const was = String(o.was || ''), es0 = jAll().filter(e => e.k === k && !e.res && e.text === syncGet(k));   // untagged: an edit, never any kept choice's copy
      const ours = !!(c && !c.draft && (c.op === o.theirs.op || x.resOp === o.op)), taken = ours && syncGet(k) === was && !es0.some(e => e.tab === JTAB) && (x.text === syncGet(k) || (!es0.length && !x.unsaved)), waits = e => x && x.pending && !taken && e.text === syncGet(k) && e.text !== was;
      let clean = true; jAll().forEach(e => { if (!resCopy(e, o) || isOffered(k, e.key) || waits(e)) return; jDel(e.key); try { if (localStorage.getItem(e.key) !== null) clean = false; } catch (err) { clean = false; } });
      if (!clean) return resApply(o, false);
      resDel(o.op); if (x && x.resOp === o.op) delete x.resOp; if (!(c && !c.draft && c.op === o.theirs.op) && !taken) return;
      x.conflict = null; if (taken) Object.assign(x, { pending: false, op: null, sent: null }, x.text === syncGet(k) ? {} : { text: syncGet(k), rev: Math.min(x.rev || 0, o.base) });   // only an earlier shared version here: the newer one is taken (the next read brings it)
      x.unsaved = !!(x.pending || x.refused) && !jHas(k, syncGet(k)) && !taken;   // nothing waiting here any more: never 'Not saved on this phone'
      return;
    }
    resApply(o, false); });   // no read yet, or a read that isn't newer (started before it existed): kept, never collected
}
// the engine's own word: written (a reply that gives back exactly this field, words and save id), or not written. A success-shaped
// reply that doesn't check out is not an answer
const definite = (r, k, text, op) => !!(r && (r.ok ? LC.syncConfirmed(r, k, text, op) : r.conflict || r.refused || (r.hold && r.nowrite)));
// checked again in a minute, then less often while nothing settles (2, 4, 8 … up to 30 minutes); receipts the office keeps saying no
// to (notes turned off, the Listings row changed, a sign-in it won't take, a write-back it refuses) are marked stuck after three such
// answers and aren't polled at all: they wait for "Check again", opening the Desk or the connection coming back (review N4, Dec 5, 2026)
const UNC_NO = {}; let uncRounds = 0, uncWas = 0;
const engineNo = r => !!(r && !r.ok && !r.notSent && !r.retry && (r.refused || r.hold) && r.reason && ['timeout', 'unknown', 'signin', 'offline'].indexOf(r.reason) < 0);
function uncLater() { const open = uncAll(), n = open.length; uncRounds = n && n >= uncWas ? uncRounds + 1 : 0; uncWas = n;
  clearTimeout(notesPull.again); if (!n || open.every(u => u.stuck)) return;
  notesPull.again = setTimeout(() => notesPull(), Math.min(30 * 60000, 60000 * Math.pow(2, Math.max(0, uncRounds - 1)))); }
function uncStuck(u, why) { const now = uncGet(u.op); if (now && !now.stuck) uncUpdate(u.op, { stuck: String(why || 'no') }); }
// for the labels and the open/take rules: a discarded save still being checked ("checking"), never "synced" or surely discarded
const withUnc = (k, x) => uncFor(k).some(u => u.discard || u.fence) ? Object.assign({}, x || {}, { uncertain: true }) : x;
async function uncSettle() {
  for (const u0 of uncAll()) {
    if (!LC.syncKey(u0.k) || !bindOk()) continue;
    const st = await noteReq({ action: 'status', note: u0.k, opId: u0.op });
    // read again after the wait: a Discard (here or in another tab) or another check may have changed it, or settled it
    let u = uncGet(u0.op); if (!u) continue;
    if (!st || !st.ok || !bindOk()) { if (engineNo(st) && (UNC_NO[u.op] = (UNC_NO[u.op] || 0) + 1) >= 3) uncStuck(u, st.code || st.reason); continue; }
    delete UNC_NO[u.op];
    if (u.stuck && u.stuck.indexOf('fence:') !== 0) { uncUpdate(u.op, { stuck: '' }); u = uncGet(u.op); if (!u) continue; }   // the office answers again: no longer "couldn't confirm" (a refused write-back still waits for Check again)
    const m = noteMeta(), cur = st.current || { text: '', rev: 0, saved: 0 }; let x = m[u.k];
    if (st.committed) {
      if (u.discard && cur.op === u.op) {   // discarded here, but it landed and is still the shared version: a choice
        // what this device went back to: the version before it (its record is gone, or it still shows the discarded words: discarded in
        // another tab, Start over), or a newer edit made here, which is left alone; a new checklist item stays as a removed line
        let mine = !x || syncGet(u.k) === u.text ? u.was : syncGet(u.k); const t = isTask(u.k) && !LC.taskOf(mine) && LC.taskOf(u.text); if (t) mine = LC.taskLine('-', t.text);
        if (mine !== cur.text) {
          const o = { k: u.k, op: u.op, mine: mine, was: u.was, base: u.base, theirs: { text: cur.text, rev: cur.rev, saved: cur.saved, op: cur.op } }, kept = resPut(o);
          resApply(o, true); saveLocalNow();
          if (!kept) continue;   // this phone wouldn't keep the choice: the receipt stays (marked discarded), and the next check offers it again
        } else { if (!x) { x = m[u.k] = { rev: 0 }; syncSet(u.k, mine); } Object.assign(x, { rev: cur.rev, text: cur.text, at: cur.saved }); saveLocalNow(); }
      } else if (!u.discard && !u.fence && x && x.pending && x.op === u.op && syncGet(u.k) === u.text) {   // it landed: confirmed (a later version, if any, comes in with the read below)
        Object.assign(x, { rev: st.rev, text: u.text, pending: false, op: null, sent: null, at: cur.op === u.op ? cur.saved : Date.now() });
        jDrop(u.k, e => !isOffered(u.k, e.key) && e.text === u.text); sentMark(u.k, u.op); saveLocalNow();
      }
      uncDrop(u.op); continue;
    }
    if (cur.rev !== u.base) {   // never written, and now it never can be: the shared record moved past the version it was sent from
      uncDrop(u.op);
      if (u.discard && isTask(u.k) && x && !x.rev && !x.pending && !uncFor(u.k).length) { delete (L().dealTasks || {})[u.k]; delete m[u.k]; saveLocalNow(); }
      continue;
    }
    if (u.fence) await uncFence(u, u);   // a fence not answered yet: sent again, same id, same version
    else if (u.discard && !u.stuck && !uncFor(u.k).some(f => f.fence)) await uncFence(u, null, cur);   // it still could land: make sure it can't
  }
  saveLocalNow();
}
async function uncFence(u, f, cur) {   // the shared words written back from the version the discarded save was sent from
  if (!f) { const t0 = isTask(u.k) && LC.taskOf(u.text), t = isTask(u.k) ? (cur.rev ? cur.text : t0 ? LC.taskLine('-', t0.text) : '') : cur.text;
    if (isTask(u.k) && !LC.taskOf(t)) return;   // never an empty checklist line
    f = { k: u.k, op: noteOp(), text: t, base: u.base, was: cur.text, fence: true }; if (!uncPut(f)) return; }
  const r = await noteReq({ action: 'save', note: f.k, text: f.text, base: f.base, opId: f.op });
  if (!uncGet(f.op)) return;   // settled meanwhile (another tab): nothing to do
  if (!(r && r.notSent) && !definite(r, f.k, f.text, f.op)) return;   // no answer it can trust: checked (and sent again) next time
  uncDrop(f.op);
  if (r && r.refused) { uncAll().filter(d => d.k === f.k && d.discard && d.base === f.base).forEach(d => uncStuck(d, 'fence:' + (r.code || 'refused'))); return; }   // refused (say, the checklist is full): not tried again on its own
  if (!(r && r.ok)) return;   // not written (the record moved on): the next check settles the discarded save
  uncAll().filter(d => d.k === f.k && d.discard && d.base === f.base).forEach(d => uncDrop(d.op));   // written: a discarded save from that version can never land now
  const x = noteMeta()[f.k]; if (x && (x.rev || 0) === f.base) { x.rev = r.rev; if (!x.pending && !x.conflict) Object.assign(x, { text: f.text, at: Date.now() }); }
}
function notePush(k) {   // one save at a time per field, so a quick second edit goes out from the version the first one made
  const p = (notePushQ[k] || Promise.resolve()).then(() => notePushNow(k)); notePushQ[k] = p.catch(() => { }); return p;
}
// Keeps the value and its sync record on this device now (written and read back), never only in memory waiting for the 700 ms batch.
// If the browser won't keep it, the field says so ("Not saved on this phone") with Copy, instead of "will sync".
/* ---------- The sync journal (Codex, Dec 4, 2026) ----------
   lc.state is one snapshot of this tab's whole Desk, so another open tab with an older copy can write over it. Every deal note,
   closing note, home book note and checklist change that hasn't reached the shared record is therefore ALSO kept as its own
   entry, one localStorage key per save id: lc.op.<listing>.<save id>, tagged with the Desk link, the signed-in office and this tab.
   Written and read back before anything says "saved"; replayed over the snapshot when the Desk opens (the journal wins over a
   stale snapshot; two tabs' different drafts of one field become an explicit choice); dropped only once the engine confirms the
   save, or when Chris picks or discards. Ordinary saves and Start over never touch it. */
const JOURNAL = 'lc.op.' + LID + '.', JTAB = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// The entries this tab has seen: written itself, or brought back on open. A newer edit or a confirmation supersedes all of them,
// whichever tab or page load wrote them; an entry this tab has never seen (another tab's own unsent edit) is never dropped by it.
const JSEEN = new Set();
// Entries offered in a choice that Chris hasn't made yet: only Keep, Use or Discard on that choice removes them; a new edit, a
// confirmation or Discard of the change on screen never does (review, Dec 5, 2026).
const JOFFER = new Set();
const isOffered = (k, key) => JOFFER.has(key) || !!(DB && DB.noteSync && DB.noteSync[k] && DB.noteSync[k].conflict && DB.noteSync[k].conflict.key === key);
// The office password this page uses for notes, read fresh for every request and every check: the same reader the web Desk's
// adapter uses to send, so a note is never filed under one sign-in and sent under another.
function noteKeyNow() { try { return (typeof window.RANCH_NOTES_KEY === 'function' ? window.RANCH_NOTES_KEY() : localStorage.getItem('ranch.officeKey')) || ''; } catch (e) { return ''; } }
function keyHash(k) { let h = 2166136261; for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619); return (h >>> 0).toString(36); }
function jWho() { return keyHash(noteKeyNow()); }   // which office this device signed in to (a partition, not a lock)
/* ---------- Notes belong to one sign-in and one Desk link (Codex, Dec 5, 2026) ----------
   On the web Desk the deal notes, closing and home book notes, checklist and their sync records are kept apart from the rest of the
   Desk's snapshot, under lc.notes.<listing>.<sign-in>.<Desk link>. The sign-in is fixed when the page opens; if the office password
   in this browser changes (another tab signs in differently), this page stops showing, replaying and sending notes and asks for a
   reload. Notes an earlier Desk kept in the snapshot (lc.state), tied to no sign-in, stay in lc.state exactly as that Desk left them,
   so going back to it still finds and sends them; this Desk never writes them (nor anything an earlier copy of this Desk set aside,
   lc.state's legacyNotes). Nothing records who wrote them, and a sign-in that works for this home today doesn't prove it did, so
   they are only counted, under every sign-in: no words on the page, no Copy, Use or Discard, nothing sent (Codex, Dec 5, 2026).
   Whether the office now signed in should inherit them is Chris's decision; until he makes it, they stay quarantined. */
const NOTE_BIND = { who: '', lost: false, handled: [] };
let NOTE_LEGACY = [];   // [{k, h}]: what an earlier Desk kept here and never got onto the shared record (read when the page opens)
const NOTES_KEY = () => 'lc.notes.' + LID + '.' + NOTE_BIND.who + '.' + DESK_LINK_ID;
const bindOk = () => !!NOTE_BIND.who && !NOTE_BIND.lost && jWho() === NOTE_BIND.who;
function bindCheck() { if (NOTE_SYNC && NOTE_BIND.who && !NOTE_BIND.lost && jWho() !== NOTE_BIND.who) bindLose(); return bindOk(); }
function bindLose() {   // this page's notes stay saved under the sign-in they belong to; nothing of them stays on screen
  notesStore(); NOTE_BIND.lost = true; sentClear();
  const l = L(); NOTE_FIELDS.forEach(f => { l[f] = ''; }); l.dealTasks = {}; DB.noteSync = {}; ui.editing = null; try { render(); } catch (e) { }
}
function notesStrip(c) {   // the Desk snapshot (lc.state) to write: this Desk's notes never go in it; whatever an earlier Desk keeps there
  if (!NOTE_SYNC) return c;   // (its notes, checklist and sync records, read from storage right now) is written back exactly as it is
  let was = null; try { was = JSON.parse(localStorage.getItem('lc.state') || 'null'); } catch (e) { }
  const put = (o, k, v) => { if (v === undefined) delete o[k]; else o[k] = v; };
  put(c, 'noteSync', was && was.noteSync); put(c, 'legacyNotes', was && was.legacyNotes);
  Object.keys(c.tenants || {}).forEach(tk => { const l = c.tenants[tk].listings && c.tenants[tk].listings[LID]; if (!l) return;
    const o = was && was.tenants && was.tenants[tk] && was.tenants[tk].listings && was.tenants[tk].listings[LID] || {};
    NOTE_FIELDS.concat('dealTasks').forEach(f => put(l, f, o[f])); });
  return c;
}
function notesStore() {   // written and read back; true when kept
  if (!NOTE_SYNC || !NOTE_BIND.who || NOTE_BIND.lost) return true;
  const l = L(), fields = {}; NOTE_FIELDS.forEach(f => { fields[f] = l[f] || ''; });
  const body = JSON.stringify({ v: 1, who: NOTE_BIND.who, link: DESK_LINK_ID, fields: fields, tasks: l.dealTasks || {}, sync: DB.noteSync || {}, handled: NOTE_BIND.handled.slice(-200) });
  try { localStorage.setItem(NOTES_KEY(), body); return localStorage.getItem(NOTES_KEY()) === body; } catch (e) { return false; }
}
function notesBind() {   // once, as the page opens: this sign-in's notes on screen; what an earlier Desk kept is read, never adopted
  if (!NOTE_SYNC) return;
  NOTE_BIND.who = jWho(); NOTE_BIND.lost = false;
  const l = L(), blobs = [{ fields: l, tasks: l.dealTasks, sync: DB.noteSync }].concat(Array.isArray(DB.legacyNotes) ? DB.legacyNotes : []), seen = new Set();
  // what it never got onto the shared record: waiting, refused, a choice, or a value with no confirmed shared version (this listing's
  // own notes in lc.state, and anything an earlier copy of this Desk set aside there)
  NOTE_LEGACY = [];
  blobs.forEach(b => { if (!b || typeof b !== 'object') return; const sync = b.sync && typeof b.sync === 'object' ? b.sync : {}, vals = Object.assign({}, b.tasks && typeof b.tasks === 'object' ? b.tasks : {});
    NOTE_FIELDS.forEach(f => { if (b.fields && typeof b.fields[f] === 'string' && b.fields[f]) vals[f] = b.fields[f]; });
    Object.keys(vals).forEach(k => { const v = vals[k], x = sync[k], h = keyHash(k + '\n' + v);
      if (!LC.syncKey(k) || typeof v !== 'string' || !v || (isTask(k) && !LC.taskOf(v)) || seen.has(h)) return;
      if (x && x.rev > 0 && x.text === v && !x.pending && !x.conflict && !x.refused && !x.unsaved) return;
      seen.add(h); NOTE_LEGACY.push({ k: k, h: h }); }); });   // a count and a fingerprint only: the words aren't kept in this page
  NOTE_FIELDS.forEach(f => { delete l[f]; }); l.dealTasks = {}; DB.noteSync = {}; delete DB.legacyNotes;   // off the screen and out of this page; lc.state keeps them as they were (notesStrip reads them from storage)
  let st = null; try { st = JSON.parse(localStorage.getItem(NOTES_KEY()) || 'null'); } catch (e) { }
  if (st && typeof st === 'object' && st.who === NOTE_BIND.who && st.link === DESK_LINK_ID) {
    NOTE_FIELDS.forEach(f => { if (st.fields && typeof st.fields[f] === 'string') l[f] = st.fields[f]; });
    if (st.tasks && typeof st.tasks === 'object') l.dealTasks = st.tasks;
    if (st.sync && typeof st.sync === 'object') DB.noteSync = st.sync;
    NOTE_BIND.handled = Array.isArray(st.handled) ? st.handled.filter(h => typeof h === 'string') : [];
  }
}
// an earlier Desk's changes, counted only (one set aside by an earlier copy of this branch stays set aside); never compared with
// what this sign-in holds, so not even the count depends on their words matching
const legacyOffers = () => NOTE_SYNC && !NOTE_BIND.lost ? NOTE_LEGACY.filter(o => NOTE_BIND.handled.indexOf(o.h) < 0) : [];
function legacyBlock() {   // staff only (inside "My deal notes"): a count, nothing else
  const n = legacyOffers().length, one = n === 1; if (!n) return '';
  return `<div class="notice noprint" data-legacy="${n}" data-legacy-locked style="margin-top:12px"><p class="small" style="margin:0">${one ? 'One note or checklist change' : n + ' notes or checklist changes'} kept on this ${SYNC_DEV} by an earlier version of the Desk ${one ? 'isn’t' : 'aren’t'} shown, because the Desk can’t tell who wrote ${one ? 'it' : 'them'}. ${one ? 'It stays' : 'They stay'} on this ${SYNC_DEV} as ${one ? 'it was' : 'they were'}.</p></div>`;
}
if (typeof window !== 'undefined') window.addEventListener('storage', e => { if (!e.key || e.key === 'ranch.officeKey') bindCheck(); });
const jOk = e => !!(e && typeof e.k === 'string' && LC.syncKey(e.k) && typeof e.op === 'string' && e.op && typeof e.text === 'string' && Number.isInteger(e.base) && e.base >= 0 && typeof e.at === 'number' && isFinite(e.at));
function jRaw() { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (!key || key.indexOf(JOURNAL) !== 0) continue;
    let e = null; try { e = JSON.parse(localStorage.getItem(key)); } catch (err) { } out.push(Object.assign({}, e && typeof e === 'object' ? e : {}, { key, ok: jOk(e), mine: jOk(e) && e.who === jWho() && e.link === DESK_LINK_ID })); } } catch (e) { } return out; }
const jAll = () => jRaw().filter(e => e.mine);
// Saved under another sign-in or Desk link, or unreadable: never read out, sent, copied or deleted from here; only counted (staff only)
const jOrphans = () => jRaw().filter(e => !e.mine);
function uncOrphans(seen) { const ops = new Set(); if (!NOTE_SYNC || !NOTE_BIND.who) return 0;   // receipts and kept choices under another sign-in or Desk link: counted (once per save, with its journal entry), never read
  try { const kinds = [['lc.unc.' + LID + '.', UNC()], ['lc.res.' + LID + '.', RES()]]; for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i);
    kinds.forEach(([pre, mine]) => { if (key && key.indexOf(pre) === 0 && key.indexOf(mine) !== 0) { const op = key.slice(key.lastIndexOf('.') + 1); if (!seen.has(op)) ops.add(op); } }); } } catch (e) { }
  return ops.size; }
function jPut(k, text, base, op, res) {   // this edit, durably; then every older entry for this field that this tab has seen is superseded
  // res: the kept choice whose replay sent these words (its own copy, not an edit Chris typed), with its scope and base: written in the
  // same entry and read back with it, so the entry never exists without it; its retirement goes by this
  const key = JOURNAL + op, body = JSON.stringify(Object.assign({ v: 1, k, text, base: base || 0, op, at: Date.now(), tab: JTAB, who: jWho(), link: DESK_LINK_ID }, res ? { res: res } : {}));
  try { localStorage.setItem(key, body); if (localStorage.getItem(key) !== body) return false; } catch (e) { return false; }
  JSEEN.add(key); jAll().forEach(e => { if (e.k === k && e.key !== key && JSEEN.has(e.key) && !isOffered(k, e.key)) jDel(e.key); }); return true;
}
function jDel(key) { try { localStorage.removeItem(key); } catch (e) { } JSEEN.delete(key); JOFFER.delete(key); }
const jHas = (k, text) => jAll().some(e => e.k === k && e.text === text);
function jDrop(k, test) { jAll().forEach(e => { if (e.k === k && JSEEN.has(e.key) && test(e)) jDel(e.key); }); }   // only ever entries this tab has seen
const o0Marked = c => !!(c && c.draft && c.op && lineMarked(c.op));   // a draft on screen that Chris discarded in its own tab since
function journalReplay(only, keep) {   // keep: after a pick, the value on screen stays; anything newer is offered next, never swapped in   // on open (and after a choice): anything the journal holds that the snapshot lost comes back, waiting to send
  if (NOTE_SYNC && !bindOk()) return;   // another sign-in now: nothing replayed onto this page
  const m = noteMeta(), by = {};
  Object.keys(m).forEach(k => { const c = m[k] && m[k].conflict; if ((!only || k === only) && o0Marked(c)) { JOFFER.delete(c.key); if (c.key) jDel(c.key); m[k].conflict = null; } });   // refreshed: never offered again
  jAll().forEach(e => { if (lineMarked(e.op)) { if (!isOffered(e.k, e.key)) jDel(e.key); return; }   // a save Chris discarded (any tab, any of its ids): never put back or offered
    if (!only || e.k === only) (by[e.k] = by[e.k] || []).push(e); });
  Object.keys(by).forEach(k => {
    const x = m[k];
    const es = by[k].filter(e => { if (x && !x.pending && (x.rev || 0) > e.base && x.text === e.text) { jDel(e.key); return false; } return true; }).sort((a, b) => a.at - b.at);   // already confirmed
    if (!es.length) return;
    if (x && x.conflict && x.conflict.draft) {   // a choice is already on screen (say, after a reload): both sides of it are this tab's now; the next one is offered after it
      const ck = x.conflict.key || (es.find(e => e.text === x.conflict.text) || {}).key;
      if (ck) { JSEEN.add(ck); JOFFER.add(ck); }
      const rest = es.filter(e => e.key !== ck && e.text !== x.conflict.text);
      rest.forEach(e => { if (e.text === syncGet(k)) JSEEN.add(e.key); });
      // a snapshot another tab wrote can hold an older value than this field's newest kept edit: the newest edit goes on screen, the choice stays
      const newest = rest[rest.length - 1];
      if (newest && x.pending && !x.unsaved && !rest.some(e => e.text === syncGet(k))) { JSEEN.add(newest.key); syncSet(k, newest.text); Object.assign(x, { op: newest.op, sent: newest.text, rev: newest.base }); }
      return;
    }
    // an edit started from an older version than the one this device already confirmed (a closed tab's, say) is never put on
    // screen over the newer shared version: it's offered as an unsent edit from another tab, and if taken, sent from the newer version
    const settled = !!(x && !x.pending && !x.refused && !x.unsaved && x.rev > 0 && x.text === syncGet(k));
    const fresh = es.filter(e => !settled || e.base >= x.rev);
    if (!fresh.length) {
      const o = es.filter(e => e.text !== syncGet(k)).pop(); if (!o || x.conflict) return;   // a choice already on screen goes first
      JSEEN.add(o.key); JOFFER.add(o.key); x.conflict = { draft: true, stale: true, text: o.text, op: o.op, base: x.rev, saved: o.at, rev: 0, key: o.key };
      return;
    }
    let last = fresh[fresh.length - 1];
    if (keep && x) { const mine = fresh.filter(e => e.text === syncGet(k)).pop();
      if (mine) last = mine;
      else { const o = es.filter(e => e.text !== syncGet(k)).pop(); if (!o || x.conflict) return;
        JSEEN.add(o.key); JOFFER.add(o.key); x.conflict = { draft: true, stale: !x.pending, text: o.text, op: o.op, base: x.pending ? o.base : x.rev, saved: o.at, rev: 0, key: o.key }; return; } }
    const other = es.filter(e => e.text !== last.text).pop();
    JSEEN.add(last.key); es.forEach(e => { if (e.text === last.text) JSEEN.add(e.key); });   // the same words, seen; a different draft is only seen once it is offered
    if (!(x && x.pending && x.op === last.op && syncGet(k) === last.text)) {
      syncSet(k, last.text); m[k] = Object.assign(x || { rev: 0 }, { pending: true, op: last.op, sent: last.text, rev: last.base, refused: null, conflict: x && x.conflict && !x.conflict.draft ? x.conflict : null });
    }
    if (other) { JSEEN.add(other.key); JOFFER.add(other.key); m[k].conflict = { draft: true, text: other.text, op: other.op, base: other.base, saved: other.at, rev: 0, key: other.key }; }   // two drafts: Chris picks, nothing dropped; a third waits its turn
  });
  resReplay();   // on open, and after a pick: a kept choice for a discarded save that had landed is (back) on screen before anything is read or sent
  saveLocalNow();
}
// The last version each field got from this browser (any tab), so a version that came from another tab here isn't called "your other device"
const SENT = 'lc.sent.' + LID + '.';
// Save ids only, never words: which saves this browser sent for each field (answered or not), and the last one confirmed. A record
// the engine reports with one of these ids came from this tab or another tab here; anything else is "your other device".
function sentRead(k) { try { const s = JSON.parse(localStorage.getItem(SENT + k) || 'null'); return s && typeof s === 'object' && s.who === jWho() && s.link === DESK_LINK_ID ? s : null; } catch (e) { return null; } }
function sentWrite(k, s) { try { localStorage.setItem(SENT + k, JSON.stringify(Object.assign(s, { who: jWho(), link: DESK_LINK_ID }))); } catch (e) { } }
function sentMark(k, op) { const s = sentRead(k) || {}; s.done = { op: op, tab: JTAB }; s.tries = (Array.isArray(s.tries) ? s.tries : []).filter(t => t && t.op !== op); sentWrite(k, s); }   // confirmed: no longer a try
function sentTry(k, op) { if (typeof k !== 'string' || !op) return; const s = sentRead(k) || {}; s.tries = [{ op: op, tab: JTAB }].concat((Array.isArray(s.tries) ? s.tries : []).filter(t => t && t.op !== op)).slice(0, 10); sentWrite(k, s); }
function sentClear() { try { Object.keys(localStorage).forEach(key => { if (key.indexOf(SENT) === 0) localStorage.removeItem(key); }); } catch (e) { } }   // Start over, or a sign-in change
function sentHere(k, c) {   // 'self': a save this tab sent (perhaps answered late); 'tab': another tab in this browser; '' otherwise (matched by save id only)
  const s = sentRead(k); if (!s || !c || !c.op) return '';
  if (s.done && s.done.op === c.op) return s.done.tab === JTAB ? 'self' : 'tab';
  const t = (Array.isArray(s.tries) ? s.tries : []).find(t => t && t.op === c.op); return t ? (t.tab === JTAB ? 'self' : 'tab') : ''; }
function keepHere(x, k) {   // the snapshot (best effort) and, for anything not yet confirmed, the journal entry that must exist
  saveLocalNow(); x.unsaved = !!(x.pending || x.refused || x.conflict) && !jHas(k, syncGet(k)); dirty = true; scheduleSave(); return !x.unsaved; }
// A save Chris discarded in another tab, held here: its own journal entry goes and the field goes back to the last shared words, unless a
// newer edit made here is on screen (that edit is his, untouched, and goes out under its own id). The mark stays (another tab may hold it too).
// While that save's receipt is still open (no definite answer yet) it may already have landed: it says so, a new checklist item stays as
// a removed line while it is checked (as Discard does), and the check that follows settles it (a landed one comes back as a choice).
function discardedElsewhere(k, x, newer) { const m = noteMeta(), op = x.op || '', open = !!op && uncFor(k).some(u => lineOf(op).indexOf(u.op) >= 0);
  if (op) jDel(JOURNAL + op);
  if (newer) Object.assign(x, { op: null, sent: null });
  else { const was = syncGet(k), t0 = isTask(k) && !x.rev ? LC.taskOf(was) : null; x.replaced = [{ text: was, at: Date.now() }].concat(x.replaced || []).slice(0, 5);
    if (isTask(k) && !x.rev && (!open || !t0)) { delete (L().dealTasks || {})[k]; delete m[k]; }
    else { syncSet(k, t0 ? LC.taskLine('-', t0.text) : x.text || ''); Object.assign(x, { pending: false, op: null, sent: null, unsaved: false, conflict: null, refused: null }); } }
  saveLocalNow(); toast(open ? 'Discarded in another tab. It may already have reached your other devices; checking now.' : 'Discarded in another tab. It didn’t reach your other devices.');
  if (open) setTimeout(() => notesPull(), 0); }
// A button that was on screen before Chris discarded that same save in another tab (Try again, Keep, Use that one) is stale: it never
// sends, re-keeps or re-IDs the discarded words. The discard stands and the screen is refreshed to show it; to bring the words back he
// types them again (a new edit, which goes as usual). Only that save's own mark counts (Codex, Dec 5, 2026).
function staleDiscard(k, x) { if (!lineMarked(x.op)) return false;
  discardedElsewhere(k, x, false); if (noteMeta()[k] === x) keepHere(x, k); render(); return true; }
async function notePushNow(k, again) {   // sends this device's value; keeps it here whatever happens
  if (!bindCheck()) return 'held';
  const m = noteMeta(), x = m[k] || (m[k] = { rev: 0 });
  if (x.refused) return 'refused';   // waits for Chris: try again, copy or discard
  const raw = syncGet(k), text = LC.syncClean(raw);
  if (text !== raw) { syncSet(k, text); if (raw.length > 4000) toast('That note was over 4,000 characters, so only the first 4,000 are kept.'); }   // whatever path sends it (an edit, an open, a retry), the device holds what the engine keeps
  if (!x.pending && x.rev && !x.conflict && x.text === text) return x.unsaved ? 'unsaved' : 'synced';   // already the shared version: no second save, no new version
  if (isTask(k) && !LC.taskOf(text)) {   // never an empty checklist line: nothing is sent; a new one goes, an old one shows its last shared line
    jDrop(k, e => !isOffered(k, e.key) && !LC.taskOf(e.text)); if (!x.rev) { delete (L().dealTasks || {})[k]; delete m[k]; } else { syncSet(k, x.text || ''); Object.assign(x, { pending: false, op: null, sent: null }); }
    saveLocalNow(); return 'skip'; }
  if (!x.op || x.sent !== text) { x.op = noteOp(); x.sent = text; }   // a save id always goes with exactly one text
  if (x.conflict && x.conflict.draft) return 'conflict';   // two tabs' drafts wait for Chris to pick
  if (lineMarked(x.op)) { discardedElsewhere(k, x, false); return 'skip'; }   // Chris discarded exactly this save (in another tab): never sent again, under any id
  // a replay copy: the words a kept choice on screen put back here, sent because of it (an edit typed while it was up clears it first)
  // words an untagged entry already holds (Chris typed them, here or in another tab) are his, never re-tagged as a copy, even when
  // they equal the kept choice's own words and the kept choice is put back on screen over them (follow-up to review, Dec 5, 2026)
  // (an entry already under this save id keeps its tag exactly as it is: a resend never adds, drops or changes it)
  const kc = x.resOp && x.conflict && !x.conflict.draft ? resPicked(k, x.conflict, x) : null, op = x.op, prev = jAll().find(e => e.key === JOURNAL + op);
  const tag = prev ? (prev.res && typeof prev.res === 'object' ? prev.res : null) : kc && text === kc.mine && !jAll().some(e => e.k === k && e.text === text && !e.res) ? { op: kc.op, lid: LID, who: NOTE_BIND.who, link: DESK_LINK_ID, base: kc.base } : null;
  x.pending = true; jPut(k, text, x.rev || 0, op, tag); keepHere(x, k);
  INFLIGHT.add(k); try { document.querySelectorAll('[data-act="note-discard"]').forEach(b => { if (b.dataset.v === k) { b.disabled = true; b.style.display = 'none'; } }); } catch (e) { }
  const base = x.rev || 0;
  // its receipt first, on its own key: kept until the engine says, one way or the other, whether this save was written
  if (!uncFor(k).some(u => u.op === op) && !uncPut({ k: k, op: op, text: text, base: base, was: x.text || '', at: Date.now() })) { INFLIGHT.delete(k); return keepHere(x, k) ? 'held' : 'unsaved'; }
  sentTry(k, op);
  let r; try { r = await noteReq({ action: 'save', note: k, text: text, base: base, opId: op }); } finally { INFLIGHT.delete(k); }
  if ((r && r.notSent || definite(r, k, text, op)) && !(r && r.ok && lineMarked(op))) uncDrop(op);   // it never left, or the engine's own answer: written, or not written (written but discarded meanwhile in another tab: kept, so the next check offers the choice)
  else uncLater();   // no answer it can trust: it may have landed. Its status is read before it is sent again or called discarded
  if (r && r.reason === 'signin') return 'held';   // another sign-in now: this page's notes are put away, nothing settled
  // discarded (in another tab) while it was out, and not written: the discard stands; never retried, rebased (N1, N2) or offered as a
  // choice (written: its receipt stays and the next check offers the choice)
  if (!(r && r.ok) && lineMarked(op)) { const nw = syncGet(k) !== text; jDel(JOURNAL + op); if (x.op === op) discardedElsewhere(k, x, nw); keepHere(x, k); return nw ? 'held' : 'skip'; }   // (a newer edit typed meanwhile has its own id and stays)
  const same = r && r.conflict && r.current && r.current.text === text && r.current.rev;   // the shared record already holds exactly this: nothing to choose
  const ok = LC.syncConfirmed(r, k, text, op), newer = syncGet(k) !== text; let nop = '';   // edited again while this one was out: that edit still waits
  if (ok || same) { Object.assign(x, { rev: ok ? r.rev : r.current.rev, text: text, pending: newer, op: newer && x.op !== op ? x.op : null, sent: newer && x.op !== op ? x.sent : null, conflict: null, refused: null, at: ok ? Date.now() : r.current.saved || Date.now() });
    const now = syncGet(k); jDrop(k, e => !isOffered(k, e.key) && (!newer || e.text !== now)); if (ok) sentMark(k, op); }   // confirmed: every entry this tab has seen for it goes, except a newer edit still waiting (which keeps its own id)
  else if (r && r.conflict && !again && !newer && base > 0 && r.current && r.current.rev > base && (x.rev || 0) === base && typeof x.text === 'string' && r.current.text === x.text && (nop = reId(x))) {   // only from a version this device knew
    // the shared record moved on but still says exactly what this edit started from (say, another device wrote the same words back):
    // nothing of anyone's is lost, so it goes again from that version, once, without asking (review N1, Dec 5, 2026)
    Object.assign(x, { rev: r.current.rev, op: nop, sent: text }); keepHere(x, k); return notePushNow(k, true); }   // the same save, its line recorded
  else if (r && r.conflict && !again && !newer && r.current && r.current.op && r.current.op !== op && r.current.rev === base + 1 && (x.rev || 0) === base && sentHere(k, r.current) === 'self'
    && !lineMarked(r.current.op) && !uncFor(k).some(u => u.op === r.current.op && u.discard) && !resAll().some(o => o.k === k && o.op === r.current.op) && (nop = reId(x))) {
    // the one version since this edit's own is this tab's own earlier save of the same field (it timed out, then landed): this newer
    // edit replaces it, so it goes again from that version, once, without asking; nothing of anyone else's is in between (review N2)
    Object.assign(x, { rev: r.current.rev, text: r.current.text, at: r.current.saved || Date.now(), op: nop, sent: text }); keepHere(x, k); return notePushNow(k, true); }
  else if (r && r.conflict) x.conflict = r.current || { text: '', rev: 0 };
  else if (r && r.refused) x.refused = { code: String(r.code || ''), reason: String(r.reason || 'Your other devices didn’t take this change.') };
  keepHere(x, k);
  // an earlier version landed, but a newer edit on screen is still waiting: say so, never "saved across devices"
  if (ok || same) return x.unsaved ? 'unsaved' : newer ? 'held' : 'synced';
  return x.unsaved ? 'unsaved' : r && r.conflict ? 'conflict' : x.refused ? 'refused' : 'held';
}
async function notesPull() {   // on open, on coming back to the front and when the connection returns: other devices' changes, then anything waiting here
  if (!NOTE_SYNC || !E || !bindCheck()) return;
  if (notesPull.busy) { notesPull.more = true; return; }   // asked again while one runs (the connection came back, a Discard): once more right after
  notesPull.busy = true;
  try {
    // saves sent without a definite answer: their status first, so nothing is taken over, discarded or sent again on a guess;
    // then a fresh read, taken after those checks (never an earlier one)
    await uncSettle(); if (!bindOk()) return;
    const asked = Date.now(), r = await noteReq({ action: 'get' });
    if (!r || !r.ok) { ui.noteHold = (r && r.reason) || 'offline'; render(); return; }
    ui.noteHold = null; const m = noteMeta();
    resReplay(r.notes || {}, asked);   // kept choices: back on screen if another tab's snapshot lost them; gone once the shared record moved past them
    if (uncAll().length) uncLater();
    const keys = [...new Set(NOTE_FIELDS.concat(Object.keys(L().dealTasks || {}), Object.keys(r.notes || {})))].filter(LC.syncKey);
    for (const k of keys) {
      const s = r.notes && r.notes[k], x = m[k], step = LC.syncStep(s, withUnc(k, x), syncGet(k));
      // waiting here, changed here outside a sync (say, in the older Desk during a rollback), or already here before this device's
      // first sync: sent from the version it started from, so a different shared value comes back as a choice, never an overwrite
      if (step.act === 'push') { if (x && step.fresh) x.op = null; if (x && step.base === 0) x.rev = 0; await notePush(k); }
      else if (step.act === 'take') {   // a newer shared version: on screen; a choice still waiting stays, offered against it (never dropped unasked)
        const c = x && x.conflict && x.conflict.draft ? Object.assign(x.conflict, { stale: true, base: s.rev }) : null;
        syncSet(k, s.text); m[k] = Object.assign(x || {}, { rev: s.rev, text: s.text, at: s.saved, conflict: c }); }
    }
    dirty = true; scheduleSave(); render();
  } finally { notesPull.busy = false; if (notesPull.more) { notesPull.more = false; setTimeout(() => notesPull(), 0); } }
}
const taskWords = t => { const o = LC.taskOf(t); return o ? (o.state === 'x' ? 'Done: ' : o.state === '-' ? 'Removed: ' : 'To do: ') + o.text : t; };
function noteChoice(k, x) {   // both versions side by side; nothing is dropped until Chris picks
  const show = t => (isTask(k) ? taskWords(t) : t) || '(empty)';
  return `<div class="notice noprint" data-note-conflict="${k}" style="margin-top:12px"><p style="margin:0 0 8px"><b>Two versions, pick one.</b></p>
    <p class="small muted" style="margin:0">${x.conflict.stale && !x.pending ? 'On all your devices' : x.conflict.draft ? (x.pending ? 'Saved in this tab, not sent yet' : 'Saved in this tab') : 'On this ' + SYNC_DEV}</p><p class="serif" style="margin:0 0 10px;white-space:pre-wrap">${esc(show(syncGet(k)))}</p>
    <p class="small muted" style="margin:0">${x.conflict.stale ? 'An edit from another tab on this ' + SYNC_DEV + ', not sent' : x.conflict.draft ? 'Saved in another tab on this ' + SYNC_DEV : sentHere(k, x.conflict) === 'self' ? 'Sent earlier from this tab' : sentHere(k, x.conflict) === 'tab' ? 'From another tab on this ' + SYNC_DEV : 'From your other device'}${x.conflict.saved ? ' · ' + esc(when(x.conflict.saved)) : ''}</p><p class="serif" style="margin:0 0 10px;white-space:pre-wrap">${esc(show(x.conflict.text))}</p>
    <button class="btn small" data-act="note-keep" data-v="${k}">${x.conflict.draft ? 'Keep this one' : 'Keep mine everywhere'}</button>${x.conflict.rev || x.conflict.draft ? ` <button class="btn ghost small" data-act="note-take" data-v="${k}">${x.conflict.draft ? 'Use that one' : 'Use that version'}</button>` : ''}</div>`;
}
function noteLabel(k, cls) {
  if (caps.db) return '';
  if (!NOTE_SYNC) return `<p class="small muted ${cls || ''}" data-here-only>${NOTE_HERE_ONLY}</p>`;
  if (NOTE_BIND.lost) return `<p class="small ${cls || ''}" data-notes-signin>You signed in differently in another tab. Reload this page to see the notes for this sign-in.</p>`;
  const x = noteMeta()[k] || {}, st = LC.syncState(withUnc(k, x), ui.noteHold);
  if ((st === 'checking' || st === 'pending') && uncFor(k).some(u => u.stuck)) return `<p class="small ${cls || ''}" data-note-unchecked>${st === 'checking' ? 'Discarded here, but' : 'Saved on this ' + SYNC_DEV + ', but'} your office couldn’t confirm whether it already reached your other devices. It stays marked on this ${SYNC_DEV} and isn’t checked again on its own. <button type="button" class="btn text small" data-act="notes-recheck">Check again</button></p>`;
  if (st === 'checking') return `<p class="small muted ${cls || ''}" data-note-checking>Discarded here. It may already have reached your other devices; checking…</p>`;
  if (st === 'conflict') return noteChoice(k, x);
  if (st === 'refused' || st === 'unsaved') return noteStuck(k, x, st);
  if (st === 'hold') return `<p class="small muted ${cls || ''}" data-here-only>Saved on this ${SYNC_DEV}. Your other devices can’t be reached right now.</p>`;
  if (st === 'pending') return `<p class="small muted ${cls || ''}" data-note-held>Saved on this ${SYNC_DEV} · will sync${canDiscard(k) ? ` <button type="button" class="btn text small" data-act="note-discard" data-v="${k}">Discard this change</button>` : ''}</p>`;
  return st === 'synced' ? `<p class="small muted ${cls || ''}" data-note-synced>Saved across devices</p>` : '';
}
// A change that can't sync for a reason waiting won't fix (the checklist is full), or that this browser couldn't keep: the reason, and
// what Chris can do. Nothing here promises it "will sync".
function noteStuck(k, x, st) {
  const why = st === 'refused' ? `<b>Not synced.</b> ${esc(x.refused.reason)} It’s still on this ${SYNC_DEV}.` : `<b>Not saved on this ${SYNC_DEV}.</b> This browser wouldn’t keep it, and it hasn’t reached your other devices yet. Copy it so it isn’t lost.`;
  return `<div class="notice noprint" data-note-${st}="${k}" style="margin-top:10px"><p class="small" style="margin:0 0 8px">${why}</p>
    <button class="btn small" data-act="note-retry" data-v="${k}">Try again</button> <button class="btn ghost small" data-act="note-copy" data-v="${k}">Copy</button>${canDiscard(k) ? ` <button class="btn ghost small" data-act="note-discard" data-v="${k}">Discard this change</button>` : ''}</div>`;
}
async function syncEdit(k, v) {   // one edit to a synced field: kept here first (written and read back), then sent; the answer decides the words
  const raw = String(v || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ''), notes = !isTask(k), full = notes ? raw.trim() : raw;   // control characters out, then trimmed
  v = LC.syncClean(full);   // what the engine keeps (deskNoteClean_), so both hold the same words
  if (v.length < full.length) toast('That note was over 4,000 characters, so only the first 4,000 are kept.');
  if (NOTE_SYNC && !caps.db && !bindCheck()) { toast('You signed in differently in another tab. Reload this page first.'); render(); return 'held'; }
  syncSet(k, v);
  if (!NOTE_SYNC || caps.db) { dirty = true; scheduleSave(); render(); return caps.db ? 'db' : 'here'; }
  const x = noteMeta()[k] || (noteMeta()[k] = { rev: 0 });
  const draft = x.conflict && x.conflict.draft ? x.conflict : null;   // an edit doesn't dissolve another tab's draft: it stays offered
  Object.assign(x, { op: noteOp(), sent: v, pending: true, conflict: draft, refused: null }); delete x.resOp;   // typed by Chris: never a kept choice's replay copy, even while another tab's draft is up
  if (!jPut(k, v, x.rev || 0, x.op)) { /* not kept: keepHere marks it unsaved */ } keepHere(x, k); render();   // the edit and its "send this" are both on the device before any request
  const how = await notePush(k); render(); return how;
}
// Start over replaces this device's Desk, sync records included, so it waits while any deal note or checklist change hasn't reached
// the shared record: waiting to send, not kept by this browser, refused or two versions (Codex, Dec 4, 2026).
function syncUnsettled() { const m = (DB && DB.noteSync) || {}; return Object.keys(m).filter(k => { const x = m[k]; return !!(x && (x.pending || x.unsaved || x.refused || x.conflict)); }); }   // a discarded save still being checked holds nothing only this device has
function resetBlocked() {   // this tab's records AND the journal every tab writes to
  if (!NOTE_SYNC || caps.db) return false;   // sync off (or the artifact's own store): nothing here is waiting to send, and the journal outlives Start over
  const n = new Set(syncUnsettled().concat(jAll().map(e => e.k), resAll().map(o => o.k))).size; if (!n) return false;   // another sign-in's entries aren't this session's to clear, and outlive Start over untouched
  sheet(`<h3>Start over is paused</h3><p class="muted" data-reset-blocked>${n === 1 ? 'One of your deal notes or checklist changes hasn’t' : n + ' of your deal notes or checklist changes haven’t'} reached your other devices yet, and starting over on this ${SYNC_DEV} would erase ${n === 1 ? 'it' : 'them'}. They’re under “My deal notes” on the Overview (and the closing and home book notes): copy or discard each one, or pick a version, then start over. If you don’t see one here, it was saved in another tab: reload this page.</p><button class="btn wide" data-act="close">Back</button>`);
  return true;
}
// Changes kept on this device under a different sign-in or Desk link (or that can't be read): this session can't prove they're
// its own, so they're never shown, sent, copied or deleted from here; only counted, with how to get them back (Codex, Dec 5, 2026).
function orphanBlock() {
  const os = jOrphans(), uo = uncOrphans(new Set(os.map(e => e.op)));  if (!os.length && !uo) return '';
  const bad = os.filter(e => !e.ok).length, other = os.length - bad + uo, dev = SYNC_DEV;
  const a = other ? `${other === 1 ? '1 change was' : other + ' changes were'} saved on this ${dev} under a different sign-in or Desk link. Open the Desk with that sign-in and link to finish ${other === 1 ? 'it' : 'them'}. ` : '';
  const b = bad ? `${bad === 1 ? '1 saved change' : bad + ' saved changes'} couldn’t be read; ${bad === 1 ? 'it stays' : 'they stay'} on this ${dev}.` : `${other === 1 ? 'It stays' : 'They stay'} on this ${dev} until then.`;
  return `<div class="notice noprint" data-orphans="${os.length + uo}" style="margin-top:12px"><p class="small" style="margin:0">${a}${b}</p></div>`;
}
const syncToast = (how, k) => how === 'skip' ? null : toast(how === 'synced' ? 'Saved across devices.' : how === 'conflict' ? 'Two versions, pick one.' : how === 'db' ? 'Saved.' : how === 'here' ? NOTE_HERE_ONLY
  : how === 'unsaved' ? 'Not saved on this ' + SYNC_DEV + '. Copy it so it isn’t lost.' : how === 'refused' ? 'Not synced. ' + (((noteMeta()[k] || {}).refused || {}).reason || '') : 'Saved on this ' + SYNC_DEV + ' · will sync.');
/* ---------- Deal notes and deal checklist (Chris, Dec 4, 2026): his own, internal only ----------
   Only the agent sees these (staff only, never on a seller or buyer page, the portals, the listing pages or in any message). Nothing
   here sends, publishes, drafts or changes access: a checked item is a private reminder, not an action. */
const DEAL_TASKS_MAX = 80;   // the engine's DESK_TASK_MAX
function dealWorkBlock() {   // the web Desk only: on claude.ai the Desk's saved state is shared with everyone who opens the artifact, so these stay out of it
  if (!isStaff() || !NOTE_SYNC || caps.db) return '';
  if (NOTE_BIND.lost) return `<div class="sharebar noprint" id="dealwork"><div class="eyebrow">My deal notes · only you see these</div><p class="small" data-notes-signin style="margin:8px 0 0">You signed in differently in another tab. Reload this page to see the notes for this sign-in.</p></div>`;
  const l = L(), m = noteMeta(), note = l.dealNote || '';
  // a removal still only on this device stays on the list (struck through, with Undo) until the shared record confirms it,
  // so the checklist never looks synced while one is waiting
  const open = k => { const x = withUnc(k, m[k]); return !!(x && (x.pending || x.conflict || x.refused || x.unsaved || x.uncertain)); };
  const items = Object.keys(l.dealTasks || {}).sort().map(k => [k, LC.taskOf(l.dealTasks[k])]).filter(([k, t]) => t && (t.state !== '-' || open(k)));
  const st = k => LC.syncState(withUnc(k, m[k]), ui.noteHold);
  const states = items.map(([k]) => st(k)), all = s => states.length && states.every(x => x === s), retry = ` <button type="button" class="btn text small" data-act="notes-retry">Try now</button>`;
  const checking = uncAll().some(u => isTask(u.k) && (u.discard || u.fence));   // discarded here while its save had no answer (a new item stays on the list, struck through, while it's checked)
  const foot = states.some(x => x === 'refused' || x === 'unsaved') ? `<p class="small" data-tasks-stuck>Some checklist changes aren’t synced. Each one says why.</p>`
    : uncAll().some(u => isTask(u.k) && u.stuck) ? `<p class="small" data-tasks-unchecked>Your office couldn’t confirm whether some checklist changes already reached your other devices. They stay marked on this ${SYNC_DEV} and aren’t checked again on their own. <button type="button" class="btn text small" data-act="notes-recheck">Check again</button></p>`
    : checking ? `<p class="small muted" data-tasks-checking>Some checklist changes you discarded may already have reached your other devices. Checking…</p>`
    : states.some(x => x === 'pending') ? `<p class="small muted" data-tasks-held>Saved on this ${SYNC_DEV} · will sync${retry}</p>`
    : states.some(x => x === 'hold') ? `<p class="small muted" data-here-only>Saved on this ${SYNC_DEV}. Your other devices can’t be reached right now.${retry}</p>` : all('synced') ? '<p class="small muted" data-tasks-synced>Saved across devices</p>' : '';
  const line = (k, t) => t.state === '-' && st(k) === 'checking' && !(m[k] || {}).rev ? `<span style="text-decoration:line-through">${esc(t.text)}</span> <span class="muted" data-task-checking>· discarded here, checking…</span>`
    : t.state === '-' ? `<span style="text-decoration:line-through">${esc(t.text)}</span> <span class="muted">· removed on this ${SYNC_DEV}${st(k) === 'pending' || st(k) === 'hold' ? ', will sync' : ''}</span>`
    : `${esc(t.text)}${st(k) === 'pending' ? ' <span class="muted">· will sync</span>' : st(k) === 'checking' ? ' <span class="muted">· checking</span>' : ''}`;
  return `<div class="sharebar noprint" id="dealwork"><div class="eyebrow">My deal notes · only you see these</div>
    ${ui.editing === 'deal-note' ? `<form data-form="book-note" data-k="dealNote" style="margin-top:10px"><div class="field"><textarea name="text" data-dictate rows="5" maxlength="4000" aria-label="Deal notes">${esc(note)}</textarea></div><button class="btn">Save note</button> <button type="button" class="btn text small" data-act="edit" data-v="">Cancel</button>${noteLabel('dealNote')}</form>`
      : `<p class="small" style="margin:8px 0 0;white-space:pre-wrap" data-deal-note>${note ? esc(note) : '<span class="muted">No notes yet.</span>'}</p><button class="btn text small" data-act="edit" data-v="deal-note">${note ? 'Edit notes' : 'Add a note'}</button>${noteLabel('dealNote')}`}
    <div class="small" style="font-weight:600;margin:16px 0 4px">Checklist</div>
    ${items.map(([k, t]) => `<div data-task="${k}" data-sync="${st(k)}"><div style="display:flex;align-items:flex-start;gap:8px"><label class="check" style="flex:1;margin:6px 0;${t.state === 'x' ? 'opacity:.6' : ''}"><input type="checkbox" data-act="task-tick" data-v="${k}" ${t.state === 'x' ? 'checked' : ''} ${t.state === '-' ? 'disabled' : ''}> <span>${line(k, t)}</span></label>${t.state !== '-' ? `<button type="button" class="btn text small" data-act="task-rm" data-v="${k}" aria-label="Remove ${esc(t.text)}">Remove</button>` : `<button type="button" class="btn text small" data-act="task-undo" data-v="${k}" aria-label="Undo removing ${esc(t.text)}">Undo</button>`}</div>${st(k) === 'conflict' ? noteChoice(k, m[k]) : st(k) === 'refused' || st(k) === 'unsaved' ? noteStuck(k, m[k], st(k)) : (m[k] || {}).pending && canDiscard(k) ? `<button type="button" class="btn text small" data-act="note-discard" data-v="${k}" style="margin:0 0 4px 26px">Discard this change</button>` : ''}</div>`).join('') || '<p class="small muted" style="margin:4px 0">Nothing on your list yet.</p>'}
    <form data-form="task-add" style="display:flex;gap:8px;margin-top:8px"><input name="text" maxlength="200" placeholder="Add an item, e.g. order the appraisal" aria-label="New checklist item" style="flex:1;min-width:0" required><button class="btn small">Add</button></form>
    ${legacyBlock()}${orphanBlock()}${foot}</div>`;
}
/* ============================================================
   FOLLOW THIS HOME (buyers) · personal link is the sign-in
   ============================================================ */
function followerData() { if (!session.follower) return null; try { return E.followerView(LID, session.follower); } catch (e) { return null; } }
function followSheet() {
  const f = followerData();
  if (f && f.follower.active) return sheet(`<div class="eyebrow">Following</div><h3>You’re already following ${esc(street())}.</h3><a class="btn wide" href="#following">Open my homes</a>`);
  sheet(`<div class="eyebrow">Follow this home</div><h3>Be the first to know.</h3><p class="muted small" style="margin-top:-6px">A note the moment the price changes, an open house is set, or the status changes. Nothing else.</p>
  <form data-form="follow">${contactFields('f')}${honeypot()}
  <button class="btn wide">Follow this home</button><p class="consent-note">By following, you agree to texts or emails about this home only. Reply STOP or tap “Stop following” any time.</p></form><p class="small muted" style="margin-top:14px">No password. You get a personal link — that’s your sign-in.</p>`);
}
function following() {
  const f = followerData(), l = L();
  if (!f) return `<div class="private"><div class="phone"><div class="pbar"><span class="mark">MY HOMES</span><a href="#story" class="small">Back to the home</a></div>
    <div class="pad" style="padding-top:48px;padding-bottom:60px"><h1 class="serif" style="font-size:34px;margin:0 0 10px">Your saved homes.</h1><p class="muted">Open the personal link we sent you, or enter its code.</p>
    <form data-form="follow-login"><div class="field"><label for="fl">Your code</label><input id="fl" name="code" placeholder="FW-XXXXX" autocapitalize="characters" required></div><button class="btn wide">Open</button></form>
    ${ui.followError ? '<p class="small" style="color:var(--warn)">That code didn’t match.</p>' : ''}<p class="small muted" style="margin-top:22px">Not following yet? <a href="#story">See the home</a> and tap Follow.</p></div></div></div>`;
  const st = { under_contract: 'Under contract', closed: 'Sold', active: 'Available', market_engagement: 'Available', coming_soon: 'Coming soon' }[f.state] || 'Not on the market';
  const avail = ['active', 'market_engagement'].indexOf(f.state) >= 0;
  return `<div class="private"><div class="phone"><div class="pbar"><span class="mark">MY HOMES</span><button class="btn text small" data-act="follow-out">Sign out</button></div>
  <div class="pad" style="padding-top:28px"><p class="small muted" style="margin:0">${greeting()}${f.follower.name ? ', ' + esc(f.follower.name.split(' ')[0]) : ''}</p><h1 class="serif" style="font-size:34px;line-height:1.12;margin:6px 0 18px">The homes you’re following</h1></div>
  <a href="#story" class="fcard">${img(l.heroPhoto || 'front-dusk', '', 'style="width:100%;height:240px;object-fit:cover"')}<div class="pad" style="padding-top:16px;padding-bottom:18px">
    <div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline"><span class="serif" style="font-size:22px">${esc(street())}</span><span class="tag ${avail ? 'ok' : 'mute'}">${st}</span></div>
    <div class="small muted" style="margin-top:4px">${f.price ? LC.money(f.price) + ' · ' : ''}${V('beds')} beds · ${V('baths')} baths · ${esc(V('community'))}</div></div></a>
  <div class="pad" style="padding-top:26px"><div class="eyebrow" style="color:var(--muted);margin-bottom:12px">What’s changed</div>
    <div class="list">${f.feed.length ? f.feed.map(u => `<div><span style="color:var(--accent)" aria-hidden="true">●</span><span><b>${esc(u.title)}</b> — ${esc(u.text)}</span><span class="when">${ago(u.at)}</span></div>`).join('') : '<div class="muted">Nothing yet. You’ll get a note the moment something changes.</div>'}</div></div>
  <div class="pad" style="padding-top:26px;display:flex;flex-direction:column;gap:10px">${avail ? '<button class="btn wide" data-act="tour">Request a private tour</button>' : ''}
    <button class="btn ghost wide" data-act="place-lead" data-k="alerts">${avail ? 'Also send me similar Tehaleh homes' : 'Send me homes like this one'}</button>
    <a class="btn ghost wide" href="#tehaleh">Life in Tehaleh</a></div>
  <div class="pad" style="padding:30px 24px 60px"><div style="border-top:1px solid var(--line);padding-top:18px;display:flex;justify-content:space-between;align-items:center;gap:12px">
    <span class="small muted">${f.follower.active ? 'Updates by ' + (f.follower.channel === 'text' ? 'text' : 'email') + ' · code ' + esc(f.follower.code) : 'You’ve stopped following. Nothing more will be sent.'}</span>
    ${f.follower.active ? '<button class="btn text small" data-act="unfollow">Stop following</button>' : '<button class="btn text small" data-act="follow">Follow again</button>'}</div></div></div></div>`;
}
/* Needs you tiles (Chris, Dec 1, 2026, same as the Office): the deal items stay on top as full cards; everything else sits side by side,
   a colored tile per kind with its count, and a tap jumps to that part of the Desk. */
function needsTiles() {
  if (!isStaff()) return '';
  const num = (String(street()).match(/^\d+/) || [''])[0], out = [];
  if (typeof SocialUI !== 'undefined') { const p = SocialUI.waiting().filter(w => String(w.set.key).indexOf(num) === 0).reduce((a, w) => a + w.posts.length, 0);
    if (p) out.push(['social', 'Social posts', p, 'Ready for your OK', '#7A4656', '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="12" cy="12" r="4"/>']); }
  if (typeof ImproveUI !== 'undefined') { const it = ImproveUI.needs(), q = it.find(x => /^Seller question/.test(x.t));
    if (q) out.push(['sellerq', 'Seller questions', +((/: (\d+)$/.exec(q.t) || [])[1] || 1), 'Waiting for your answer', '#3E5878', '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01"/>']); }
  const fs = L().followers.filter(f => f.active).length; if (fs) out.push(['followers', 'Following this home', fs, 'Told about every change', '#2F5F53', '<path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z"/>']);
  if (!out.length) return '';
  return `<div class="eyebrow" style="color:var(--muted);margin:8px 0 12px">Everything else</div><div class="ntiles">${out.map(([id, t, n, sub, c, path]) => `<a href="#" class="ntile" data-scroll="${id}" style="--tone:${c}"><span class="nt-top"><span class="nt-i" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${path}</svg></span><span class="nt-n">${n}</span></span><span class="nt-t">${esc(t)}</span><span class="nt-s">${esc(sub)}</span></a>`).join('')}</div>`;
}
/* Marketing changes for this home (page words, a changed piece): Approve or "Not quite" with a note, the same as the Office (Chris, Dec 1, 2026) */
function mchParts(t) { const part = (k, nx) => { const m = new RegExp(k + ':\\s*([\\s\\S]*?)(?=\\n\\s*(?:' + nx + '):|$)', 'i').exec(t); return m ? m[1].trim() : ''; };
  return { lede: part('LEDE', 'STORY|MLS REMARKS'), story: part('STORY', 'MLS REMARKS|LEDE'), mls: part('MLS REMARKS', 'LEDE|STORY') }; }
function mchBlock() {
  if (!isStaff() || !ui.mchRows) return '';
  const k = homeKeyJs(street()), rows = ui.mchRows.map((r, i) => ({ r, row: i + 1 })).filter(x => x.row > 1 && /^ready/i.test(x.r[4] || '') && homeKeyJs(x.r[1]) === k);   // a redone row comes back here when it's Ready again
  if (!rows.length) return '';
  const para = t => String(t || '').split(/\n\s*\n/).map(x => `<p style="margin:0 0 10px;line-height:1.55">${esc(x.trim())}</p>`).join('');
  return `<div id="mchanges" style="margin-top:44px"><h2 class="serif" style="font-size:26px;margin:0 0 4px">Waiting for your OK</h2><p class="small muted" style="margin:0 0 14px">Approve it, or tell me what's not quite right and I'll redo it now.</p>
  ${rows.map(({ r, row }) => { const pw = /^page words$/i.test(String(r[2] || '').trim()), p = pw ? mchParts(String(r[6] || '')) : null; if (p && !p.lede && !p.story && !p.mls) p.story = String(r[6] || '');
    return `<div class="card" style="padding:18px;margin-bottom:12px"><div class="eyebrow">${esc(pw ? 'New page words' : (r[2] || 'Marketing change'))}</div><p style="margin:6px 0 10px">${esc(r[3] || '')}</p>
    ${pw ? `<details style="margin:8px 0"><summary style="cursor:pointer;font-weight:600;min-height:44px">The listing page story</summary>${p.lede ? `<p style="font-weight:600">${esc(p.lede)}</p>` : ''}${para(p.story)}</details>${p.mls ? `<details style="margin:8px 0"><summary style="cursor:pointer;font-weight:600;min-height:44px">Suggested MLS remarks · ${p.mls.length} characters</summary>${para(p.mls)}<button class="chip" type="button" data-act="mch-copy" data-row="${row}">Copy the MLS remarks</button></details>` : ''}` : (r[6] ? `<p class="small muted">${esc(r[6])}</p>` : '')}
    ${/^https?:\/\//.test(r[5] || '') ? `<a class="btn text small" href="${esc(r[5])}" target="_blank" rel="noopener">See it</a>` : ''}
    ${ui.mchNot === row ? `<form data-form="mch-redo" data-row="${row}" ${deskMchAttrs(r)} style="margin-top:8px"><div class="field"><label>What should change?</label><textarea name="note" rows="3" required></textarea></div><div class="chips"><button class="btn" type="submit">Redo it</button><button class="chip" type="button" data-act="mch-notx">Cancel</button></div></form>`
      : `<div class="chips" style="margin-top:8px"><button class="btn" type="button" data-act="mch-ok" data-row="${row}" ${deskMchAttrs(r)}>${pw ? 'Approve the page words' : 'Approve'}</button><button class="chip" type="button" data-act="mch-not" data-row="${row}">Not quite</button></div>`}</div>`; }).join('')}</div>`;
}
function followersBlock() {
  const fs = L().followers.filter(f => f.active);
  if (!fs.length) return '';
  return `<div id="followers" style="margin-top:44px"><h2 class="serif" style="font-size:26px;margin:0 0 4px">Following this home · ${fs.length}</h2><p class="small muted" style="margin:0 0 14px">Each is told automatically about price, open houses and status. Warm buyers — worth a personal call.</p>
  <div class="list">${fs.slice(0, 5).map(f => `<div><span aria-hidden="true">♡</span><span>${esc(f.name || 'A buyer')} <span class="muted small">· ${f.channel}${f.consent ? '' : ' · no consent, not messaged'}</span></span><span class="when">${ago(f.at)}</span></div>`).join('')}</div></div>`;
}

/* ============================================================
   CLOSING BOOK (seller keepsake) · HOME BOOK (new owners)
   ============================================================ */
const fmtDay = t => new Date(t).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
function bookShell(kind, inner) {
  const staff = isStaff();
  return `<div class="book"><div class="bookbar noprint"><span class="mark">${kind}</span><span class="row" style="gap:8px">${staff ? '<a class="btn text small" href="#desk-kit">The Desk</a>' : ''}<button class="btn ghost small" data-act="print">Save as PDF</button></span></div>${inner}
  <footer class="bookfoot"><div class="brands"><span class="b1">${esc(T().name.toUpperCase())}</span><span class="sep"></span><span class="b2">${esc(T().affiliation)}</span></div><div class="small">${esc(T().agent.name)} · ${esc(T().disclaimer)}</div></footer></div>`;
}
function closingBook() {
  const l = L(), staff = isStaff();
  if (!staff && !sellerData()) return sellerGate('closing-book');
  const listed = l.history.filter(h => h.to === 'active')[0], pend = l.history.filter(h => h.to === 'under_contract').slice(-1)[0], closed = l.history.filter(h => h.to === 'closed').slice(-1)[0];
  const dom = listed ? Math.max(1, Math.ceil(((pend || closed || { at: E.now() }).at - listed.at) / 864e5)) : null;
  const guests = l.openHouses.filter(o => o.status === 'completed').reduce((s, o) => s + o.guests + o.qr, 0);
  const nums = [[l.visits.length, 'visits to its story'], [l.leads.filter(d => d.kind === 'showing').length, 'private tour requests'], [l.scans.length, 'sign scans'], [guests, 'open-house guests'], [l.followers.length, 'buyers following it'], [l.visits.filter(v => v.source === 'seller-share').length, 'visits from your shared link']];
  const tl = [listed && [listed.at, 'Introduced to the world', 'Live on NWMLS, story published, the agent network told.']]
    .concat(l.openHouses.filter(o => o.status === 'completed').map(o => [o.completed, 'Open house', o.guests + o.qr + ' groups came through.']))
    .concat(pend ? [[pend.at, 'Under contract', 'An offer you accepted.']] : [])
    .concat(l.contract ? l.contract.milestones.map(m => [m.at, m.label, '']) : [])
    .concat(closed ? [[closed.at, 'Closed', 'The keys change hands.']] : []).filter(Boolean).sort((a, b) => a[0] - b[0]);
  const note = l.closingNote || `It was a privilege to introduce ${street()} to the people who will live its next chapter. Thank you for trusting us with it.`;
  const preview = ['under_contract', 'closed'].indexOf(l.state) < 0;
  return bookShell('CLOSING BOOK', `${preview ? `<div class="banner noprint" style="text-align:center">Preview — your seller sees this once the home is under contract. It fills in as the sale unfolds.</div>` : ''}
  <section class="bcover">${img('front-dusk', '', 'loading="eager"')}<div class="scrim"></div><div class="c"><div class="eyebrow" style="color:#D9C2A0">The story of a sale</div><h1>${esc(street())}</h1><p>${esc(V('community'))} · Bonney Lake, Washington${closed ? ' · ' + fmtDay(closed.at) : ''}</p></div></section>
  <section class="bsec narrow"><div class="eyebrow">A note from ${esc(T().agent.name.split(' ')[0])}</div>
    ${staff && ui.editing === 'closing-note' ? `<form data-form="book-note" data-k="closingNote" class="noprint"><div class="field"><textarea name="text" data-dictate rows="5" maxlength="4000" aria-label="Closing note">${esc(note)}</textarea></div><button class="btn">Save note</button>${noteLabel('closingNote')}</form>`
    : `<p class="serif bnote">${esc(note)}</p><p class="small muted">— ${esc(T().agent.name)}</p>${staff ? '<button class="btn text small noprint" data-act="edit" data-v="closing-note">Edit note</button>' + noteLabel('closingNote', 'noprint') : ''}`}</section>
  <section class="bsec narrow"><div class="eyebrow">By the numbers</div><div class="bnums">${nums.map(([v, k]) => `<div><div class="v">${Number(v).toLocaleString()}</div><div class="k">${k}</div></div>`).join('')}${dom ? `<div><div class="v">${dom}</div><div class="k">days from launch to contract</div></div>` : ''}</div>
    <p class="small muted">Counted by your own listing’s site and signs. Zillow and Redfin views aren’t included — there’s no legitimate feed, so we never estimate them.</p></section>
  <section class="bsec narrow"><div class="eyebrow">How it unfolded</div><div class="btl">${tl.length ? tl.map(([at, t, d]) => `<div><span class="d">${new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span><span><b>${esc(t)}</b>${d ? ' — ' + esc(d) : ''}</span></div>`).join('') : '<div class="muted">The timeline fills in as the sale unfolds.</div>'}</div></section>
  <section class="bsec wrap"><div class="eyebrow" style="text-align:center">The rooms you made home</div><div class="bphotos">${['great-room', 'kitchen-island', 'primary-bed2', 'deck-fire', 'mtn-alpenglow', 'greenbelt-yard'].map(id => img(id, '')).join('')}</div></section>
  <section class="bsec narrow" style="text-align:center"><div class="eyebrow">Your next chapter</div><p class="serif bnote">Wherever you land, we’ll check in once a year with what your old neighborhood is doing — and we’re here whenever you need us.</p></section>`);
}
const CARE = [
  ['Fall', ['Clean gutters and downspouts once the leaves drop', 'Service the furnace or heat pump; replace the filter', 'Blow out irrigation and shut off exterior hose bibs before the first freeze', 'Test smoke and carbon-monoxide detectors']],
  ['Winter', ['Watch for moss on the roof and treat it before it spreads', 'Keep the composite deck clear of leaves so it dries between rains', 'Check crawlspace or garage for moisture after big storms', 'Run the fireplace check: glass, pilot, and an annual service']],
  ['Spring', ['Wash the deck and siding; check caulking around windows', 'Service the central AC before the first warm week', 'Check the fence line along the greenbelt after winter wind', 'Restart irrigation and look for leaks']],
  ['Summer', ['Replace HVAC filters again during heavy-use months', 'Inspect the roof and gutters from the ground for damage', 'Clean the fire-pit burner and check its gas connection', 'Trim plantings back from siding and the AC unit']]
];
function homeBook() {
  const l = L(), staff = isStaff();
  if (!staff && !session.book) return `<div class="private"><div class="phone pad" style="padding-top:90px;padding-bottom:90px"><div class="eyebrow">Home book</div><h1 class="serif" style="font-size:34px">Welcome home.</h1><p class="muted">Open the personal link you received at closing, or enter its code.</p>
    <form data-form="book-login"><div class="field"><label for="bk">Your code</label><input id="bk" name="code" placeholder="HOME-XXXXX" autocapitalize="characters" required></div><button class="btn wide">Open my home book</button></form>${ui.bookError ? '<p class="small" style="color:var(--warn)">That code didn’t match.</p>' : ''}</div></div>`;
  const p = PLACES.tehaleh, facts = ['great_room', 'kitchen', 'main_floor', 'primary', 'fourth_bedroom', 'upper', 'deck', 'storage', 'lot', 'systems', 'garage', 'school_district'].map(k => E.fact(l, k)).filter(f => f && f.status === 'verified');
  const note = l.homeBookNote || `Welcome home. Everything we learned about ${street()} while we had the privilege of selling it is here — the details, the care, and the places nearby worth knowing. Keep it, and call any time.`;
  const favs = l.favorites || [];
  const first = ['Change the garage and door codes, and rekey the locks', 'Find the main water shut-off and the electrical panel, and label both', 'Move utilities and internet into your name (the sellers can share their providers)', 'Update your mailing address with USPS and your bank', 'Register appliance warranties and keep receipts in one folder', 'Check the Pierce County Assessor-Treasurer site for your property-tax schedule'];
  const preview = l.state !== 'closed';
  return bookShell('HOME BOOK', `${preview && staff ? `<div class="banner noprint" style="text-align:center">Preview — the new owners get this at closing with a private link${l.homeBook ? ' (' + esc(l.homeBook.code) + ')' : ''}, after you approve it.</div>` : ''}
  <section class="bcover">${img('great-room', '', 'loading="eager"')}<div class="scrim"></div><div class="c"><div class="eyebrow" style="color:#D9C2A0">Your home book</div><h1>Welcome to ${esc(street())}</h1><p>${esc(V('community'))} · Bonney Lake, Washington</p></div></section>
  <section class="bsec narrow"><div class="eyebrow">From ${esc(T().agent.name.split(' ')[0])}</div>
    ${staff && ui.editing === 'home-note' ? `<form data-form="book-note" data-k="homeBookNote" class="noprint"><div class="field"><textarea name="text" data-dictate rows="5" maxlength="4000" aria-label="Home book note">${esc(note)}</textarea></div><button class="btn">Save note</button>${noteLabel('homeBookNote')}</form>`
    : `<p class="serif bnote">${esc(note)}</p>${staff ? '<button class="btn text small noprint" data-act="edit" data-v="home-note">Edit note</button>' + noteLabel('homeBookNote', 'noprint') : ''}`}</section>
  <section class="bsec narrow"><div class="eyebrow">Your home at a glance</div><div class="bfacts">${facts.map(f => `<div><div class="k">${esc(f.label)}</div><div>${esc(f.value)}</div></div>`).join('')}</div>
    <p class="small muted">From the verified listing record. Confirm details against your inspection report and disclosures.</p></section>
  <section class="bsec narrow"><div class="eyebrow">Your first week</div><div class="list">${first.map(x => `<div><span aria-hidden="true">○</span><span>${esc(x)}</span></div>`).join('')}</div></section>
  <section class="bsec narrow"><div class="eyebrow">Caring for it, season by season</div><p class="small muted" style="margin-top:-4px">Written for Puget Sound weather and this home’s deck, fire pit, AC and greenbelt yard.</p>
    <div class="bcare">${CARE.map(([s, xs]) => `<div><h3 class="serif">${s}</h3><ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div></section>
  <section class="bsec narrow"><div class="eyebrow">${esc(T().agent.name.split(' ')[0])}’s local picks</div>
    ${favs.length ? `<div class="placelist">${favs.map((f, i) => `<div><h3 class="serif">${esc(f.name)} <span class="small muted">· ${esc(f.cat)}</span></h3><p>${esc(f.why)}</p>${staff ? `<button class="btn text small noprint" data-act="fav-del" data-i="${i}">Remove</button>` : ''}</div>`).join('')}</div>` : `<p class="muted">${staff ? 'Add the places you actually send clients — your coffee spot, the hardware store, the pizza on moving night. They appear in every home book in Tehaleh.' : 'Coming soon.'}</p>`}
    ${staff ? `<form data-form="fav" class="noprint favform"><input name="name" placeholder="Place" required aria-label="Place name"><input name="cat" placeholder="Category (coffee, dinner…)" required aria-label="Category"><input name="why" placeholder="Why you love it" required aria-label="Why"><button class="btn">Add pick</button></form>` : ''}</section>
  <section class="bsec narrow"><div class="eyebrow">Life in ${esc(p.name)}</div>${p.chapters.map(sec => `<h3 class="serif" style="font-size:22px;margin:26px 0 8px">${esc(sec.t)}</h3><div class="placelist">${(sec.items || []).map(([n, d, s]) => `<div><h3 class="serif" style="font-size:18px">${esc(n)}</h3><p>${esc(d)}</p>${srcLink(s)}</div>`).join('')}${sec.grid ? `<div><p>${sec.grid.map(g => esc(g[0]) + ' (ages ' + esc(g[1]) + ')').join(' · ')}</p>${srcLink(sec.src)}</div>` : ''}</div>`).join('')}
    <p class="small muted" style="margin-top:20px">${esc(p.fine)} Sources re-checked ${fmtDay(placeChecked('tehaleh'))}.</p></section>
  <section class="bsec narrow"><div class="eyebrow">People we trust</div><p>Painters, landscapers, organizers, designers — introductions only with your permission.</p><a class="btn ghost noprint" href="#home-edit">Ask for an introduction</a>
    <div class="eyebrow" style="margin-top:40px">Every year</div><p>A note on your home’s anniversary with what homes like yours are selling for — no automated estimate, just real sales. Any time sooner: <a href="#valuation">ask for a private valuation</a>.</p></section>`);
}
function placeChecked(k) { const d = DB.placeChecks && DB.placeChecks[k]; return d || new Date(PLACES[k].checked + 'T12:00:00').getTime(); }

/* ============================================================
   SILENT TALKERS (print)
   ============================================================ */
function talkerQR(id) {
  const url = shareUrl('t-' + id.toLowerCase());
  if (typeof qrcode !== 'function') return '';
  const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 3, margin: 0, scalable: true });
}
function talkersView() {
  const cards = E.talkers(LID), style = ui.talkerStyle || 'tent';
  const on = cards.filter(c => !c.held && !c.off), held = cards.filter(c => c.held);
  const scans = (L().talkerScans || []).reduce((m, s) => (m[s.id] = (m[s.id] || 0) + 1, m), {});
  const card = c => `<article class="talker t-${style}">${style === 'easel' ? `<div class="tph">${img(c.photo, '')}</div>` : ''}<div class="tin"><div class="eyebrow">${esc(c.room)}</div><h2 class="serif">${esc(c.title)}</h2><p>${esc(c.body)}</p>
    <div class="tfoot"><div class="tbrand"><span class="b1">${esc(T().name.toUpperCase())}</span><span class="small">${esc(T().affiliation)}</span></div>${style !== 'minimal' ? `<div class="tqr"><div class="code">${talkerQR(c.id)}</div><span class="small">See the full story</span></div>` : ''}</div></div></article>`;
  return deskShell('desk-kit', `<div class="noprint" style="padding:28px 0 8px"><a href="#desk-kit" class="small">← Print &amp; present</a>
    <h2 class="serif" style="font-size:34px;margin:10px 0 6px">Silent talkers</h2><p class="muted" style="margin:0 0 18px;max-width:64ch">Room cards for showings and open houses. Written only from verified facts — correct a fact once and every card reprints right. Each QR opens that part of the story and counts the scan.</p>
    <div class="quiet" style="border-top:none;padding-top:0"><span class="seg" role="group" aria-label="Card style">${[['tent', 'Tent card'], ['easel', 'Easel with photo'], ['minimal', 'Minimal']].map(([k, n]) => `<button data-act="talker-style" data-v="${k}" aria-pressed="${style === k}">${n}</button>`).join('')}</span><button class="btn" data-act="print">Print ${on.length} cards</button></div>
    <div class="rules" style="margin-top:20px">${cards.filter(c => !c.held).map(c => `<div class="rulerow"><div><div>${esc(c.room)} — ${esc(c.title)}${c.custom ? ' <span class="tag mute">yours</span>' : ''}</div><div class="small muted" style="margin-top:4px">From: ${esc(c.sources.join(' · '))}${scans[c.id] ? ' · scanned ' + scans[c.id] + '×' : ''}</div></div><span class="seg"><button data-act="talker-toggle" data-v="${c.id}" aria-pressed="${!c.off}">Include</button></span></div>`).join('')}
    ${held.map(c => `<div class="rulerow"><div><div class="muted">${esc(c.room)}</div><div class="small muted" style="margin-top:4px">${esc(c.why)}</div></div><span class="tag warn">Held</span></div>`).join('')}</div>
    <form data-form="talker" class="favform" style="margin-top:18px"><input name="room" placeholder="Room" required aria-label="Room"><input name="title" placeholder="Headline" required aria-label="Headline"><input name="body" placeholder="One or two sentences" required aria-label="Card text"><button class="btn">Add a card</button></form>
    <p class="small muted">Your own cards are checked against removed claims before they print.</p></div>
  <div class="talkers">${on.map(card).join('')}</div>`);
}

/* ============================================================
   PRINT & PRESENT hub, QUICK SETUP, PRESENTATION
   ============================================================ */
function deskKit() {
  const ls = E.listings();
  const tile = (h, t, d) => `<a class="card" href="#${h}"><span class="t">${t}</span><span class="muted">${d}</span></a>`;
  return deskShell('desk-kit', `<div style="padding:34px 0 90px"><p class="say" style="margin-top:0">Everything you hand someone, made from the same verified facts.</p>
  <div class="kitgrid">${tile('present', 'Listing presentation', 'Win the listing at the kitchen table — live proof from this home.')}${tile('quick', 'Set up a new listing', 'About ten minutes. The Concierge does the rest.')}
    ${tile('talkers', 'Silent talkers', 'Room cards for showings, each with its own QR.')}${tile('sign', 'Open-house sign', 'Permanent sign IDs that follow the home.')}
    ${tile('closing-book', 'Closing book', 'The seller’s keepsake of their sale.')}${tile('home-book', 'Home book', 'For the new owners: the home, its care and the area.')}</div>
  <h2 class="serif" style="font-size:26px;margin:56px 0 12px">Your listings</h2><div class="list">${ls.map(x => { const st = x.facts.filter(f => f.status === 'pending' || f.status === 'conflict').length, adr = (x.facts.find(f => f.key === 'address') || {}).value || x.id;
    return `<div><span aria-hidden="true">${x.id === LID ? '●' : '○'}</span><span>${esc(String(adr).split(',')[0])} <span class="small muted">· ${esc(LC.STATES[x.state])}${x.id === LID ? ' · open on The Desk' : (st ? ' · ' + st + ' fact' + (st > 1 ? 's' : '') + ' to confirm' : '') + (x.checklist && !x.checklist.photos ? ' · waiting on photos' : '') + ' · seller code ' + esc(x.sellers[0].code)}</span></span><span class="when">${ago(x.created || (x.history[0] || {}).at)}</span></div>`; }).join('')}</div></div>`);
}
function quickSetup() {
  if (ui.created) { const x = ui.created;
    return deskShell('desk-kit', `<div class="narrow" style="padding:40px 0 90px"><div class="eyebrow">Set up</div><p class="say" style="margin-top:8px">${esc(String(x.facts[0].value).split(',')[0])} is ready to prepare.</p>
    <div class="list">${[['Facts entered and verified by you', true], ['Square footage waits for a county or builder record', !x.facts.some(f => f.key === 'sqft')], ['Photos', x.checklist.photos], ['Seller invited · code ' + x.sellers[0].code, !!x.checklist.seller], ['Goes public only after a verified NWMLS status and your go-live', false]].map(([t, ok]) => `<div><span style="color:${ok ? 'var(--ok)' : 'var(--accent)'}" aria-hidden="true">${ok ? '✓' : '○'}</span><span>${esc(t)}</span></div>`).join('')}</div>
    <p class="muted">From here the Concierge drafts the story, social posts, agent email and silent talkers from these facts, and asks you only about what it can’t verify.</p><div class="acts" style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" data-act="quick-again">Set up another</button><a class="btn ghost" href="#desk-kit">Your listings</a></div></div>`); }
  const s = ui.qs || 1, steps = ['The home', 'Photos', 'Your seller', 'The look'];
  return deskShell('desk-kit', `<div class="narrow" style="padding:34px 0 90px"><p class="say" style="margin-top:0">A new listing in about ten minutes.</p>
  <div class="qsteps">${steps.map((n, i) => `<span class="${i + 1 === s ? 'c' : i + 1 < s ? 'd' : ''}">${i + 1} · ${n}</span>`).join('')}</div>
  <form data-form="quick" class="setupform" data-step="${s}">
  <fieldset ${s === 1 ? '' : 'hidden'}><div class="field"><label for="q-a">Address</label><input id="q-a" name="address" autocomplete="street-address" ${s === 1 ? 'required' : ''} value="${esc(ui.q.address || '')}"></div>
    <div class="qgrid"><div class="field"><label for="q-p">List price</label><input id="q-p" name="price" inputmode="numeric" value="${esc(ui.q.price || '')}"></div><div class="field"><label for="q-b">Bedrooms</label><input id="q-b" name="beds" inputmode="numeric" value="${esc(ui.q.beds || '')}"></div>
    <div class="field"><label for="q-ba">Baths</label><input id="q-ba" name="baths" inputmode="decimal" value="${esc(ui.q.baths || '')}"></div><div class="field"><label for="q-s">Square feet (optional)</label><input id="q-s" name="sqft" inputmode="numeric" value="${esc(ui.q.sqft || '')}"></div></div>
    <div class="field"><label for="q-h">What makes it special? (a few lines)</label><textarea id="q-h" name="highlights" rows="3" placeholder="Remodeled kitchen, west-facing deck, walk to the water">${esc(ui.q.highlights || '')}</textarea></div><p class="small muted">Highlights are held as pending until you confirm each one — nothing unverified publishes.</p></fieldset>
  <fieldset ${s === 2 ? '' : 'hidden'}><div class="field"><label for="q-ph">Google Drive photo folder (link or name)</label><input id="q-ph" name="photos" value="${esc(ui.q.photos || '')}"></div>
    <label class="check"><input type="checkbox" name="photosReady" ${ui.q.photosReady ? 'checked' : ''}> The photographer’s final photos are in the folder</label><p class="small muted">The Concierge sorts them into rooms and chapters and picks a lead photo you can change.</p></fieldset>
  <fieldset ${s === 3 ? '' : 'hidden'}><div class="field"><label for="q-sn">Seller name(s)</label><input id="q-sn" name="seller" value="${esc(ui.q.seller || '')}"></div><div class="field"><label for="q-se">Seller email</label><input id="q-se" name="sellerEmail" type="email" value="${esc(ui.q.sellerEmail || '')}"></div>
    <label class="check"><input type="checkbox" name="launchOk" ${ui.q.launchOk ? 'checked' : ''}> The seller agreed to launch and progress messages</label>
    <div class="field"><label for="q-t">How we write to them</label><select id="q-t" name="tone"><option value="celebratory">Celebratory</option><option value="quiet" ${ui.q.tone === 'quiet' ? 'selected' : ''}>Quiet — for a sensitive move</option></select></div></fieldset>
  <fieldset ${s === 4 ? '' : 'hidden'}><div class="field"><label>Presentation</label></div><div class="chips">${[['heritage', 'Warm Heritage'], ['arch', 'Modern Architectural'], ['editorial', 'Estate Editorial']].map(([k, n]) => `<button type="button" class="chip" data-act="q-mode" data-v="${k}" aria-pressed="${(ui.q.mode || 'editorial') === k}">${n}</button>`).join('')}</div>
    <p class="small muted" style="margin-top:14px">Your rules from Setup apply automatically — no need to choose them again.</p></fieldset>
  <div class="acts" style="display:flex;gap:10px;margin-top:22px">${s > 1 ? '<button type="button" class="btn ghost" data-act="q-back">Back</button>' : ''}<button class="btn">${s < 4 ? 'Continue' : 'Create the listing'}</button></div></form></div>`);
}
function slides() {
  const l = L(), a = E.assets(LID), r = E.report(LID), s = l.saved;
  const allVisits = l.visits.length, req = l.leads.filter(d => d.kind === 'showing').length;
  const qa = E.answer(LID, 'Is there a view of Mount Rainier?') || 'Answered instantly from the verified record.';
  return [
    `<div class="sl sl-photo">${img('front-dusk', 'bg', 'loading="eager"')}<div class="scrim"></div><div class="c"><div class="eyebrow" style="color:#D9C2A0">${esc(T().name)} · ${esc(T().affiliation)}</div><h1>Your home, introduced properly.</h1><p>A private concierge that markets it, reports to you and never gets a fact wrong.</p></div></div>`,
    `<div class="sl sl-split"><div class="ph">${img(l.heroPhoto || 'great-room', '')}</div><div class="c"><div class="eyebrow">01 · The story</div><h2>Every home becomes a story, not a listing.</h2><p>“${esc(a.headline)}”</p><p class="muted">Chapters, the photographer’s best work, and the neighborhood — on a page buyers actually finish.</p></div></div>`,
    `<div class="sl"><div class="c wide"><div class="eyebrow">02 · Launch</div><h2>The moment NWMLS confirms you’re live, everything goes.</h2><div class="sl-steps">${['NWMLS status verified', 'Your story publishes', 'You’re told first', 'Social posts and the agent network', 'A report every Friday'].map((t, i) => `<div><span>${i + 1}</span>${t}</div>`).join('')}</div><p class="muted">Nothing launches on a rumor. Nothing is sent twice.</p></div></div>`,
    `<div class="sl sl-split"><div class="c"><div class="eyebrow">03 · You’ll always know</div><h2>A private portal that tells you what happened — before you ask.</h2><p class="muted">Updates, open-house recaps, showing feedback without names, and your path to closing.</p></div><div class="phonemock"><div class="pm-top">YOUR CONCIERGE</div><div class="pm-h serif">Your home’s journey</div><div class="pm-l"><div class="eyebrow">Latest</div><p class="serif">${esc((l.updates[0] && l.updates[0].text) || 'Your home is officially live. Its story is ready to share.')}</p></div></div></div>`,
    `<div class="sl"><div class="c"><div class="eyebrow">04 · Buyers</div><h2>Questions answered in seconds. Judgment calls come to us.</h2><div class="sl-qa"><p class="q">“Is there a view of Mount Rainier?”</p><p class="serif">${esc(qa)}</p></div><p class="muted">Tour requests get an instant reply and a personal call. Buyers can follow the home and hear about every change.</p></div></div>`,
    `<div class="sl sl-dark"><div class="c wide"><div class="eyebrow" style="color:#D9C2A0">05 · Proof, from ${esc(street())}</div><h2>${allVisits ? 'Real numbers, from a real listing.' : 'Day one — every number starts here.'}</h2><div class="bnums light">${[[allVisits, 'story visits'], [req, 'tour requests'], [l.scans.length, 'sign scans'], [l.followers.filter(f => f.active).length, 'buyers following'], [Math.round(s.minutes / 6) / 10, 'agent hours given back']].map(([v, k]) => `<div><div class="v">${v}</div><div class="k">${k}</div></div>`).join('')}</div><p style="color:#B9B2A6">Counted, never estimated. Zillow and Redfin are shown as unavailable rather than guessed.</p></div></div>`,
    `<div class="sl"><div class="c wide"><div class="eyebrow">06 · Protected</div><h2>Rules that can’t be switched off.</h2><div class="sl-locks">${['Your price never changes without you', 'Nothing launches without a verified status and your OK', 'Offers and strategy always come to a person', 'Follow-ups only to people who agreed', 'Unverified claims never publish'].map(t => `<div>${t}</div>`).join('')}</div></div></div>`,
    `<div class="sl sl-split"><div class="ph">${img('primary-bed2', '')}</div><div class="c"><div class="eyebrow">07 · After the sale</div><h2>A closing book for you. A home book for them.</h2><p class="muted">The story of your sale, kept. And for the new owners, the home’s details, its care and the places nearby worth knowing.</p></div></div>`,
    `<div class="sl sl-photo">${img('deck-fire', 'bg')}<div class="scrim"></div><div class="c"><div class="eyebrow" style="color:#D9C2A0">Let’s begin</div><h1>Ten minutes today. We take it from there.</h1><div class="noprint" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:28px"><a class="btn light" href="#quick">Set up your listing</a><a class="btn line" href="#story">See a live story</a></div><p style="margin-top:28px">${esc(T().agent.name)} · ${esc(T().name)}</p></div></div>`
  ];
}
function present() {
  const all = slides(), i = Math.max(0, Math.min(all.length - 1, ui.slide || 0));
  return `<div class="deck" data-act="slide-tap"><div class="slide">${all[i].replace(/data-act="zoom"/g, "")}</div>
  <div class="dctl"><button data-act="slide" data-d="-1" aria-label="Previous slide" ${i === 0 ? 'disabled' : ''}>←</button><span>${i + 1} / ${all.length}</span><button data-act="slide" data-d="1" aria-label="Next slide" ${i === all.length - 1 ? 'disabled' : ''}>→</button><a href="#desk-kit" aria-label="Exit presentation">Exit</a></div></div>`;
}
document.addEventListener('keydown', e => {
  if (route() !== 'present') return;
  if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); ui.slide = Math.min(slides().length - 1, (ui.slide || 0) + 1); render(); }
  if (e.key === 'ArrowLeft') { ui.slide = Math.max(0, (ui.slide || 0) - 1); render(); }
  if (e.key === 'Escape') location.hash = 'desk-kit';
});
Object.assign(A, {
  'note-keep': async el => { const k = el.dataset.v, x = noteMeta()[k]; if (!x || !x.conflict) return;
    if (lineMarked(x.op)) { const o = x.conflict, open = uncFor(k).some(u => lineOf(x.op).indexOf(u.op) >= 0); if (o.draft) { JOFFER.delete(o.key); x.conflict = null; }   // "mine" is a save Chris discarded in another tab:
      staleDiscard(k, x); if (!o.draft) { if (!open) setTimeout(() => notesPull(), 0); return; }   // a shared version comes in with the read (already started when its receipt is open)
      if (noteMeta()[k]) journalReplay(k, true); render(); return; }   // a draft still waiting is offered again, as a choice; nothing is sent
    if (x.conflict.draft) { const o = x.conflict; x.conflict = null; JOFFER.delete(o.key); x.replaced = [{ text: o.text, at: Date.now() }].concat(x.replaced || []).slice(0, 5); jDrop(k, e => e.key === o.key || e.text === o.text); journalReplay(k, true);   // set aside; a third draft, if any, is offered next
      if (x.conflict) { render(); return; } }
    else { const c = x.conflict, was = { rev: x.rev, op: x.op, sent: x.sent, pending: x.pending }, nop = x.op ? reId(x) : noteOp();
      if (!nop) { toast('Couldn’t record that on this ' + SYNC_DEV + '. Nothing changed; pick again.'); return render(); }   // its earlier id couldn't be linked: not sent under a new one
      x.rev = c.rev; x.op = nop; x.conflict = null; x.pending = true; x.sent = syncGet(k);
      if (jPut(k, x.sent, x.rev, x.op) && keepHere(x, k)) resDone(k, c, x);   // his pick is kept (journal) before its kept choice goes
      else if (resPicked(k, c, x)) {   // a kept choice whose pick this phone wouldn't keep: nothing changes, so it can't come back later as an older choice
        jDel(JOURNAL + x.op); Object.assign(x, was, { conflict: c, unsaved: false }); saveLocalNow(); render(); toast('Couldn’t record that on this ' + SYNC_DEV + '. Nothing changed; pick again.'); return; } }
    const how = await notePush(k); render(); syncToast(how, k); },
  'task-tick': async el => { const k = el.dataset.v, t = LC.taskOf(syncGet(k)); if (!t || t.state === '-') return render(); syncToast(await syncEdit(k, LC.taskLine(t.state === 'x' ? ' ' : 'x', t.text)), k); },
  'task-rm': async el => { const k = el.dataset.v, t = LC.taskOf(syncGet(k)); if (!t) return; syncToast(await syncEdit(k, LC.taskLine('-', t.text)), k); },
  'task-undo': async el => { const k = el.dataset.v, t = LC.taskOf(syncGet(k)); if (!t || t.state !== '-') return;
    if (Object.values(L().dealTasks || {}).filter(x => !/^\[-\] /.test(x)).length >= DEAL_TASKS_MAX) return toast('Your checklist holds ' + DEAL_TASKS_MAX + ' items. Remove one first.');
    syncToast(await syncEdit(k, LC.taskLine(' ', t.text)), k); },
  'note-retry': async el => { const k = el.dataset.v, x = noteMeta()[k]; if (!x) return;
    if (staleDiscard(k, x)) { if (noteMeta()[k]) journalReplay(k, true); render(); return; }   // discarded in another tab since: never retried; another tab's draft, if any, is offered
    // a new id for the same save, its line recorded first, so a Discard in a tab still showing the earlier id reaches this one and
    // the other way round (Codex, Dec 5, 2026)
    const nop = x.op ? reId(x) : noteOp(); if (!nop) { toast('Couldn’t record that on this ' + SYNC_DEV + '. Nothing was sent.'); return render(); }
    x.refused = null; x.op = nop; x.pending = true; jPut(k, syncGet(k), x.rev || 0, x.op); keepHere(x, k); render(); syncToast(await notePush(k), k); render(); },
  'note-copy': el => { const k = el.dataset.v, v = syncGet(k), t = isTask(k) && LC.taskOf(v); copy(t ? t.text : v); },
  'note-discard': el => { const k = el.dataset.v, x = noteMeta()[k]; if (!x || !(x.refused || x.pending || x.unsaved)) return;   // back to the last version every device agreed on
    const shown = x.conflict && !x.conflict.draft ? x.conflict : null;   // the only kept choice this tap may retire is one on screen here
    if (!canDiscard(k)) { toast('This change is being sent right now. Discard it once it’s answered.'); return render(); }
    const us = uncFor(k).filter(u => !u.fence), unsure = us.length > 0, never = !x.rev && !unsure;   // never: this value only ever existed here; unsure: a save of it got no definite answer and may have landed
    // the discard goes on each open save's own receipt first, written and read back; if this phone won't keep that, nothing is discarded
    const marked = [];   // only the marks this tap writes: on failure, only those are taken back (one discarded earlier stays discarded)
    for (const u of us.filter(u => !u.discard)) { if (uncMark(u.op)) marked.push(u.op); else {
      const left = marked.concat([u.op]).filter(op => !uncUnmark(op));
      toast(left.length ? 'Couldn’t record that on this ' + SYNC_DEV + '. Your edit is still here, but part of the discard may stay marked; if a choice appears, pick the one you want.' : 'Couldn’t record that on this ' + SYNC_DEV + '. Nothing was discarded.');
      if (left.length) notesPull(); return render(); } }
    // and the rest of each save's line: the save on screen with no receipt open (refused, or answered "not written") and every earlier
    // id of it and of each open save (lc.anc): another tab or a journal recovery may still hold one (Codex, Dec 5, 2026). Best effort:
    // if this browser won't keep a mark, the discard still happens here and says so. Never an id this browser saw confirmed: that one
    // is on the shared record, so this discard says it's checking and reads at once.
    const sd = (sentRead(k) || {}).done, line = lineOf(x.op).concat(...us.map(u => ancOf(u.op))), landed = !!(sd && sd.op && lineOf(sd.op).some(o => line.indexOf(o) >= 0));   // (a later id of it that landed counts too)
    const own = line.filter((op, i) => op && line.indexOf(op) === i && !us.some(u => u.op === op) && !(sd && op === sd.op));
    const lost = own.filter(op => !uncMarked(op) && !uncMark(op)).length > 0 && !x.unsaved;
    x.replaced = [{ text: syncGet(k), at: Date.now() }].concat(x.replaced || []).slice(0, 5);
    const t0 = isTask(k) && !x.rev ? LC.taskOf(syncGet(k)) : null;   // a new item: a "removed" line while its save is checked, never an empty one
    if (isTask(k) && !x.rev && (!unsure || !t0)) { delete (L().dealTasks || {})[k]; delete noteMeta()[k]; }
    else { syncSet(k, t0 ? LC.taskLine('-', t0.text) : x.text || ''); Object.assign(x, { pending: false, op: null, sent: null, refused: null, unsaved: false }); }
    jDrop(k, e => !isOffered(k, e.key)); keepHere(x, k); resDone(k, shown, x); journalReplay(k, true);   // only what this tab showed; another tab's own unsent edit, if any, is offered next
    render(); toast((unsure || landed ? 'Discarded here. It may already have reached your other devices; checking now.' : never ? 'Discarded. It never reached your other devices.' : 'Discarded. Your other devices keep what they had.') + (lost ? ' Another tab on this ' + SYNC_DEV + ' may still show it; discard it there too.' : ''));
    if (unsure || landed) notesPull(); },
  'notes-retry': async () => { await notesPull(); render(); },
  'notes-recheck': async () => { uncAll().forEach(u => { if (u.stuck) uncUpdate(u.op, { stuck: '' }); }); Object.keys(UNC_NO).forEach(o => delete UNC_NO[o]); uncRounds = 0;
    await notesPull(); render(); if (uncAll().some(u => u.stuck)) toast('Your office still couldn’t confirm it. It stays marked on this ' + SYNC_DEV + '.'); },
  'note-take': async el => { const k = el.dataset.v, x = noteMeta()[k]; if (!x || !x.conflict || !(x.conflict.rev || x.conflict.draft)) return;
    if (x.conflict.draft && o0Marked(x.conflict)) { const o = x.conflict; JOFFER.delete(o.key); jDel(o.key); x.conflict = null;   // that draft was discarded in its own tab since
      if (staleDiscard(k, x)) { if (noteMeta()[k]) journalReplay(k, true); render(); return; }   // and so was this side: both discards stand
      journalReplay(k, true); keepHere(x, k); render(); toast('That version was discarded in another tab, so it wasn’t used. Yours stays here.');
      if (x.pending && !x.conflict) { syncToast(await notePush(k), k); render(); } return; }
    if (x.conflict.draft) { const o = x.conflict, mine = syncGet(k), nop = o.stale ? reId({ op: o.op }) : o.op;
      if (!nop) { toast('Couldn’t record that on this ' + SYNC_DEV + '. Nothing changed; pick again.'); return render(); }   // its earlier id couldn't be linked: not taken under a new one
      JOFFER.delete(o.key); x.replaced = [{ text: mine, at: Date.now() }].concat(x.replaced || []).slice(0, 5);
      syncSet(k, o.text); const from = o.stale ? x.rev || 0 : o.base || 0; Object.assign(x, { conflict: null, op: nop, sent: o.text, rev: from, pending: true });
      if (o.stale) jPut(k, o.text, x.rev, x.op);   // re-kept as an edit of the newer version (the older entry it came from is superseded)
      jDrop(k, e => e.text === mine && e.key !== o.key); journalReplay(k, true); keepHere(x, k); render();
      if (x.conflict) return;
      syncToast(await notePush(k), k); render(); return; }
    { const c = x.conflict, o = resOf(k, c);   // a version Chris discarded in another tab, shown here before that as an ordinary choice: it is put back as
      if (c.op && lineMarked(c.op) && x.resOp !== c.op && (o || uncFor(k).some(u => u.op === c.op))) {   // the kept choice it is, to pick knowingly (not there yet: the check that makes it runs first)
        if (o) { resApply(o, true); x.resOp = o.op; saveLocalNow(); render(); toast('That version is the edit you discarded in another tab. Pick again if you want it back.'); }
        else { render(); toast('That version is an edit you discarded in another tab. Checking it now.'); setTimeout(() => notesPull(), 0); }
        return; } }
    const kept = x.resOp === (x.conflict || {}).op;   // the choice on screen is the kept choice for the save Chris discarded
    jDrop(k, e => !isOffered(k, e.key));   // Chris chose the shared version: the drafts this tab showed are set aside (kept in replaced)
    x.replaced = [{ text: syncGet(k), at: Date.now() }].concat(x.replaced || []).slice(0, 5);   // the version set aside stays on this device
    const c = x.conflict; syncSet(k, c.text); Object.assign(x, { rev: c.rev, text: c.text, at: c.saved, pending: false, op: null, sent: null, conflict: null }); saveLocalNow(); resDone(k, c, x);
    const back = !!c.op && lineMarked(c.op) && kept; if (back) lineOf(c.op).forEach(o => { if (uncMarked(o)) uncUnmark(o); });   // he chose that very save's landed version on its own kept choice: its discard (on any id of it) no longer stands   // a lost write here only means the next read takes the same version
    dirty = true; scheduleSave(); render(); toast(back ? 'You brought back the edit you discarded. It’s the version on your other devices.' : 'Using the version from your other device.'); },
});
Object.assign(A, {
  follow: () => followSheet(),
  unfollow: () => { E.emit(LID, 'follow.stopped', { code: session.follower }); toast('Stopped. Nothing more will be sent.'); },
  'follow-out': () => { session.follower = null; keepSession(); location.hash = 'story'; },
  print: () => window.print(),
  'fav-del': el => { L().favorites.splice(el.dataset.i * 1, 1); dirty = true; scheduleSave(); render(); },
  'talker-style': el => { ui.talkerStyle = el.dataset.v; render(); },
  'talker-toggle': el => E.toggleTalker(LID, el.dataset.v),
  'q-mode': el => { ui.q.mode = el.dataset.v; el.parentNode.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === el)); },
  'q-back': () => { keepQuick(document.querySelector('[data-form=quick]')); ui.qs = Math.max(1, (ui.qs || 1) - 1); render(); },
  'quick-again': () => { ui.created = null; ui.q = {}; ui.qs = 1; render(); },
  slide: (el, e) => { e.stopPropagation(); ui.slide = Math.max(0, Math.min(slides().length - 1, (ui.slide || 0) + Number(el.dataset.d))); render(); },
  'slide-tap': (el, e) => { if (e.target.closest('a,button')) return; const n = slides().length; ui.slide = e.clientX > innerWidth * 0.35 ? Math.min(n - 1, (ui.slide || 0) + 1) : Math.max(0, (ui.slide || 0) - 1); render(); },
  'recheck-ok': el => { DB.placeChecks = DB.placeChecks || {}; DB.placeChecks.tehaleh = E.now(); E.resolve(LID, el.dataset.id, 'Sources re-checked by ' + T().agent.name); toast('Re-checked. The guide and home books show today’s date.'); }
});
ui.q = ui.q || {};
function keepQuick(f) { if (!f) return; ['address', 'price', 'beds', 'baths', 'sqft', 'highlights', 'photos', 'seller', 'sellerEmail', 'tone'].forEach(k => { if (f.elements[k]) ui.q[k] = f.elements[k].value; }); ['photosReady', 'launchOk'].forEach(k => { if (f.elements[k]) ui.q[k] = f.elements[k].checked; }); }
Object.assign(A, {
  'mch-ok': async el => { const r = (ui.mchRows || [])[+el.dataset.row - 1]; if (!r) return; el.disabled = true;   // R6: by record id and version, the same op as the Office
    const ref = deskMchRef(el, r), res = await Records.save({ kind: 'mchange', ref, status: 'Approved' }, deskRecHost());
    if (res.ok) { if (res.same || Records.ref('Marketing changes', r).ver !== ref.ver) liveLoad(true); else deskRecApply([r], res.records, 'Marketing changes'); toast('Approved. It replaces the old version on the next run.'); render(); } else deskRecFailed(res, el); },
  'mch-not': el => { ui.mchNot = +el.dataset.row; render(); },
  'mch-notx': () => { ui.mchNot = null; render(); },
  'mch-copy': async el => { const r = (ui.mchRows || [])[+el.dataset.row - 1] || [], t = mchParts(String(r[6] || '')).mls; try { await navigator.clipboard.writeText(t); toast('Copied.'); } catch (e) { toast('Select the text to copy it.'); } }
});
Object.assign(FORMS, { 'mch-redo': async f => { const row = +f.dataset.row, r = (ui.mchRows || [])[row - 1] || [], w = f.elements.note.value.trim(); if (!w) return; const b = f.querySelector('[type=submit]'); if (b) b.disabled = true;
  const res = await Records.save({ kind: 'mchange', ref: deskMchRef(f, r), status: 'Redo', note: w }, deskRecHost());   // R6: by record id and version
  if (res.ok) { if (res.same || Records.ref('Marketing changes', r).ver !== deskMchRef(f, r).ver) liveLoad(true); else deskRecApply([r], res.records, 'Marketing changes'); { deskFire('marketing · ' + (r[1] || '') + ' · ' + (r[2] || '') + ': Redo: ' + w); } ui.mchNot = null; toast('Got it. I’m redoing it; it comes back here for your OK.'); render(); }
  else deskRecFailed(res, b); } });
Object.assign(FORMS, { 'tc-ci': () => { }, 'tc-fix': async f => { const k = f.dataset.k, r = (ui.tcRows || []).find(x => tcKey(x) === k), t = f.elements.note.value.trim(); if (!r || !t) return;
    ui.tcCalls = Object.assign({}, ui.tcCalls, { [k]: 'Change it' }); ui.tcFix = null; render(); if (await liveAppend("'TC feedback'", [liveNow(), r[1], k, 'Change it', noFxJs(t)], 'Got it. Your TC is rewriting it; the new version comes back here.')) deskFire('tc · ' + r[1] + ' · Change it now: ' + t); } });   // no means not yet: the engine queues it, this wakes it now (Chris, Dec 1, 2026)
Object.assign(FORMS, { 'tc-edit': f => { const b = f.querySelector('[type=submit]'); if (b) { b.disabled = true; b.textContent = 'Saving…'; } tcSaveDesk(f.dataset.k, f.subject.value, f.body.value); } });
Object.assign(FORMS, {
  follow: async f => { const c = readContact(f); if (!c) return; if (!(await submitLead(f, 'follow', c))) return; const r = E.emit(LID, 'follow.created', { name: c.name, contact: c.email, consent: true, source: session.attribution || 'story' });
    if (!r.follower) return toast('Enter a mobile number or email.'); session.follower = r.follower.code; keepSession();
    sheet(`<div class="eyebrow">You’re following</div><h3>${r.existing ? 'Welcome back.' : 'Done. We’ll tell you the moment anything changes.'}</h3>${SITE ? `<p class="muted">We’ll email ${esc(c.email)} the moment the price, an open house or the status changes. Reply STOP any time.</p><button class="btn wide" data-act="close">Back to the home</button>` : `<p class="muted">Your personal link is your sign-in — no password. Code <b>${esc(r.follower.code)}</b>.</p><a class="btn wide" href="#following">Open my homes</a>`}`); },
  'follow-login': f => { try { E.followerView(LID, f.code.value.trim()); session.follower = f.code.value.trim().toUpperCase(); ui.followError = false; keepSession(); } catch (e) { ui.followError = true; } render(); },
  'book-login': f => { try { E.homeBook(LID, f.code.value.trim()); session.book = f.code.value.trim().toUpperCase(); ui.bookError = false; keepSession(); } catch (e) { ui.bookError = true; } render(); },
  'book-note': async f => { const k = f.dataset.k; if (NOTE_FIELDS.indexOf(k) < 0) return; ui.editing = null; syncToast(await syncEdit(k, f.elements.text.value), k); },
  'task-add': async f => { const v = f.elements.text.value.replace(/\s+/g, ' ').trim(); if (!v) return;
    if (Object.values(L().dealTasks || {}).filter(t => !/^\[-\] /.test(t)).length >= DEAL_TASKS_MAX) return toast('Your checklist holds ' + DEAL_TASKS_MAX + ' items. Remove one first.');
    const k = 'task-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); syncToast(await syncEdit(k, LC.taskLine(' ', v)), k); },
  fav: f => { L().favorites.push({ name: f.elements.name.value.trim(), cat: f.cat.value.trim(), why: f.why.value.trim() }); dirty = true; scheduleSave(); render(); },
  talker: f => { const r = E.addTalker(LID, { room: f.room.value, title: f.title.value, body: f.body.value }); toast(r.ok ? 'Card added.' : 'Not added — it repeats a removed claim (' + r.blocked.join(', ') + ').'); },
  quick: f => { keepQuick(f); const s = ui.qs || 1;
    if (s < 4) { ui.qs = s + 1; render(); return; }
    ui.created = E.createListing(Object.assign({}, ui.q, { mode: ui.q.mode || 'editorial' })); ui.qs = 1; render(); toast('Listing set up.'); }
});

/* ============================================================
   LIVE — the public site's Google Sheet, read and written on The Desk
   ============================================================ */
const LC_LISTED = 1795132800000;
const LIVE_SHEET = '1ROkc-18VbSn7kkLZYrTyJYiooMDLbBxYR0SSWItll2E';
// Desk jobs go on the Sheet's "To do" tab and start the one hourly check now (same as the Office; Chris, Nov 26, 2026)
function deskJob(job, why) {
  const when = new Date().toLocaleString('sv-SE', { timeZone: 'America/Los_Angeles' }).slice(0, 16);
  return callTool('Google Sheets', 'append_values', { spreadsheetId: LIVE_SHEET, range: "'To do'!A1", values: [[when, job, street(), why, job + '|desk:' + Date.now().toString(36), '', '', '']] })
    .then(() => callTool('Claude Code Remote', 'fire_trigger', { trigger_id: 'trig_01HavDAbqKXYeY9L2VnxYPoi', text: 'From the Desk, do this now: ' + job + ' · ' + street() + ' · ' + why }).catch(() => { }));
}
const noFxJs = v => String(v || '').replace(/^[=+\-@]/, "'$&");   // a note that starts with - or = stays text in the Sheet
// Wake the hourly check now for something the engine also queues (its To do row comes within 15 minutes either way), so nothing runs twice
function deskFire(what) { return callTool('Claude Code Remote', 'fire_trigger', { trigger_id: 'trig_01HavDAbqKXYeY9L2VnxYPoi', text: 'From the Desk, do this now: ' + what }).catch(() => { }); }
function deskSocRedo(set, note) {   // same as the Office: a Redo row in Marketing changes (listing-marketing.md JOB 2); the engine queues it, this wakes it now
  const when = new Date().toLocaleString('sv-SE', { timeZone: 'America/Los_Angeles' }).slice(0, 16);
  return callTool('Google Sheets', 'append_values', { spreadsheetId: LIVE_SHEET, range: "'Marketing changes'!A1", values: [[when, set.address, 'Social posts · ' + set.event, noFxJs(note), 'Redo', '', 'Chris asked for a redo of the ' + set.event + ' posts']] })
    .then(() => { deskFire('marketing · ' + set.address + ' · Social posts · ' + set.event + ': Redo: ' + note); }); }
const PORTAL_URL = 'https://homes.ranchpnw.com/sellers';
function sellerNames() { const k = homeKeyJs(street()), r = (ui.listRows || []).filter(x => homeKeyJs(x[0]) === k && !/removed/i.test(String(x[3] || ''))).pop(); return (r && String(r[4] || '').trim()) || 'your sellers'; }   // from the Listings tab, never baked into the public page
function portalCode() { const k = homeKeyJs(street()), r = (ui.listRows || []).filter(x => homeKeyJs(x[0]) === k && !/removed/i.test(String(x[3] || ''))).pop(); return r ? String(r[7] || '') : ''; }   // read from the Listings tab at run time: a portal code never sits in page source
const MARKETING_PRESETS = [
  ['Agent network email — all 10 offices', '~600 agents'],
  ['Local agent calls', ''],
  ['Social post', ''],
  ['Open house', ''],
  ['Broker preview', ''],
  ['Mailers / door hangers', ''],
  ['Other', '']
];
const liveRows = p => (p && p.values) || [];
async function liveLoad(quiet) {
  if (!caps.mcp || ui.liveBusy) return;
  ui.liveBusy = true; if (!quiet) render();
  try {
    const [leads, mk] = await Promise.all([
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: 'Leads!A2:J500' }),
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: 'Marketing!A2:E200' }).catch(() => null),
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: "'Open houses'!A2:G200" }).catch(() => null),
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: "'Showing agents'!A2:J500" }).catch(() => null),
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: "'Photo layout'!A2:F500" }).catch(() => null),
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: "'Hub done'!B2:B" }).catch(() => null),
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: 'Offers!A2:Q300' }).catch(() => null),
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: "'TC shadow'!A2:L2000" }).catch(() => null),
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: "'TC feedback'!A2:E2000" }).catch(() => null),
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: 'Listings!A1:K' }).catch(() => null),
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: "'What happened'!A2:E800" }).catch(() => null),
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: "'Seller timeline'!A2:E1000" }).catch(() => null),
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: "'Marketing changes'!A1:G400" }).catch(() => null),
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: 'Offers!R1:S300' }).catch(e => /grid|exceeds|out of range/i.test((e && e.message) || String(e)) ? callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: 'Offers!R1:R300' }).catch(e2 => /grid|exceeds|out of range/i.test((e2 && e2.message) || String(e2)) ? { values: [] } : null) : null),   // a grid that ends before S (or R) has no ties (or ids) yet   // R6: each record's id and its Listing tie, read on their own (an older grid may not have the columns)
      callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: "'Marketing changes'!H1:H400" }).catch(() => null)
    ]).then(r => { if (r[6] && r[13]) Records.withIds(liveRows(r[6]), r[13], 'Offers', false); ui.offersUnread = !!(r[6] && !r[13]); if (r[12] && r[14]) Records.withIds(liveRows(r[12]), r[14], 'Marketing changes', true); ui.tlRows = liveRows(r[11]); ui.mchRows = r[12] ? liveRows(r[12]) : ui.mchRows; ui.offerRows = liveRows(r[6]); ui.listRows = liveRows(r[9]); ui.whatRows = liveRows(r[10]); ui.tcRows = liveRows(r[7]); ui.tcCalls = {}; liveRows(r[8]).forEach(x => { if (x[2] && !/^edited$/i.test(x[3] || '')) ui.tcCalls[x[2]] = x[3]; }); ui.ohRows = liveRows(r[2]); ui.showRows = liveRows(r[3]); ui.fbOk = Object.assign({}, ui.fbOk); liveRows(r[5]).forEach(x => { if (/^fb:/.test(x[0])) ui.fbOk[String(x[0]).slice(3)] = 1; }); try { applyOpenHouses(ui.ohRows); } catch (e) {}
      try { const lr = liveRows(r[4]).filter(x => String(x[1]) === '19917'); const last = lr[lr.length - 1]; if (last && !ui.photoDraft) { const j = v => { try { return JSON.parse(v || '[]'); } catch (e) { return []; } }; applyLayout({ order: j(last[2]), hidden: j(last[3]), featured: j(last[4]) }); ui.layoutSaved = last[0]; } } catch (e) {}
      return r; });
    ui.live = { at: Date.now(), leads: liveRows(leads).filter(r => r[8] !== 'test').reverse(), marketing: liveRows(mk).reverse() };
  } catch (e) { ui.live = { at: Date.now(), error: (e && e.message) || 'Couldn’t reach the Sheet.' }; }
  ui.liveBusy = false; render();
}
async function liveAppend(tab, row, done) {
  try { await callTool('Google Sheets', 'append_values', { spreadsheetId: LIVE_SHEET, range: tab + '!A1', values: [row] }); toast(done); liveLoad(true); return true; }
  catch (e) { toast('Not saved — ' + ((e && e.message) || 'the Sheet didn’t respond') + '.'); return false; }
}
const liveNow = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };

/* ---------- share bar: the one public link, always at the top of the Desk ---------- */
const PUBLIC_PAGE = 'https://homes.ranchpnw.com/19917';
const SHARE_TEXT = 'Just listed in Tehaleh: 19917 145th St E, Bonney Lake. Five bedrooms, Mount Rainier views and a backyard on the greenbelt. Offered at $775,000.';
function shareBar() {
  if (!isStaff()) return '';
  return `<div class="sharebar"><div class="eyebrow">Share this listing</div>
    <div class="shareurl"><span>${PUBLIC_PAGE.replace('https://', '')}</span><button class="btn" data-act="share-listing">Share</button></div>
    <div class="chips" style="margin:12px 0 0"><button class="chip" data-act="share-copy">Copy link</button><button class="chip" data-act="share-copy-post">Copy link + caption</button><a class="chip" href="${PUBLIC_PAGE}" target="_blank" rel="noopener">Open page</a><a class="chip" href="https://developers.facebook.com/tools/debug/?q=${encodeURIComponent(PUBLIC_PAGE)}" target="_blank" rel="noopener">Refresh Facebook preview</a></div>
    <div class="small muted" style="margin-top:10px">This is the public page buyers and agents see. The Desk link stays private to you.</div></div>`;
}

/* ---------- open houses: add from the Desk, publishes to the listing page within a minute ---------- */
const OH_TIMES = (() => { const out = []; for (let h = 8; h <= 20; h++) for (const m of [0, 30]) out.push([String(h).padStart(2, '0') + String(m).padStart(2, '0'), ohClock(h, m, true)]); return out; })();
/* ---------- listing photos: order, feature, hide. Nothing is deleted; hidden photos can come back any time. ---------- */
function photoDraft() { if (!ui.photoDraft) { const hid = new Set(LAYOUT.hidden); ui.photoDraft = { list: LC.MEDIA.map(m => m.id).concat(ALL_MEDIA.filter(m => hid.has(m.id)).map(m => m.id)), hidden: LAYOUT.hidden.slice(), featured: FEATURED.slice() }; } return ui.photoDraft; }
function photoBlock() {
  if (!isStaff()) return '';
  if (!ui.photoOpen) return `<div class="sharebar" id="photos-edit"><div class="eyebrow">Listing photos</div><p class="small muted" style="margin:8px 0 12px">${LC.MEDIA.length} photos on the page · ${FEATURED.length} in the top grid${ui.layoutSaved ? ' · last arranged ' + esc(ui.layoutSaved) : ''}</p><button class="btn ghost" data-act="photo-open">Arrange photos</button></div>`;
  const d = photoDraft(), hid = new Set(d.hidden), fe = d.featured;
  const tile = (id, i) => { const m = M(id); if (!m) return ''; const f = fe.indexOf(id);
    return `<div class="ptile${hid.has(id) ? ' off' : ''}"><img src="${esc(m.thumb)}" alt="${esc(m.alt)}" loading="lazy"><div class="pt-n">${hid.has(id) ? 'Hidden' : f >= 0 ? '★ ' + (f + 1) : i + 1}</div><div class="pt-r">${esc(m.room)}</div>
      <div class="pt-a"><button data-act="photo-mv" data-id="${id}" data-d="-1" aria-label="Move earlier">↑</button><button data-act="photo-mv" data-id="${id}" data-d="1" aria-label="Move later">↓</button><button data-act="photo-top" data-id="${id}" aria-label="Move to first">⇤</button><button data-act="photo-star" data-id="${id}" aria-pressed="${f >= 0}" aria-label="${f >= 0 ? 'Remove from' : 'Add to'} the top grid">${f >= 0 ? '★' : '☆'}</button><button data-act="photo-hide" data-id="${id}" aria-label="${hid.has(id) ? 'Show' : 'Hide'}">${hid.has(id) ? 'Show' : 'Hide'}</button></div></div>`; };
  return `<div class="sharebar" id="photos-edit"><div class="eyebrow">Arrange listing photos</div>
    <p class="small muted" style="margin:8px 0 14px">↑ ↓ change the order on the page. ★ puts a photo in the top grid (up to 9, in star order). Hide takes it off the page; nothing is deleted, and Show brings it back.</p>
    <div class="ptiles">${d.list.map(tile).join('')}</div>
    <div class="chips" style="margin-top:16px"><button class="btn" data-act="photo-save" ${ui.busy === 'photos' ? 'disabled' : ''}>${ui.busy === 'photos' ? 'Publishing…' : 'Publish to the listing page'}</button><button class="chip" data-act="photo-reset">Back to the original order</button><button class="chip" data-act="photo-close">Cancel</button></div>
    <p class="small muted" style="margin-top:10px">Shows on homes.ranchpnw.com/19917 within a minute.</p></div>`;
}

/* ---------- pending: the deal at the top, the sellers right under it, listing-stage tools sink to the bottom ---------- */
function whenMs(v) { const t = String(v || ''), m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2}))?/.exec(t) || /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(t); if (!m) return 0;   // sheet dates in either shape, read the same on every browser
  const [y, mo, d] = /\//.test(t) ? [m[3], m[1], m[2]] : [m[1], m[2], m[3]]; return new Date(+y, +mo - 1, +d, +(m[4] || 12), +(m[5] || 0)).getTime(); }
function realStage() {   // one status per home: the same answer the Office shows (accepted offer, the Listings status), never the demo's own state
  const k = homeKeyJs(street()), r = (ui.listRows || []).filter(x => homeKeyJs(x[0]) === k && !/removed/i.test(String(x[3] || ''))).pop(), st = r ? String(r[3] || '') : '';
  if (/sold|closed/i.test(st)) return 'Closed'; if (pendingDeal() || /pending|contract/i.test(st)) return 'Under contract'; if (/coming soon/i.test(st)) return 'Coming soon'; if (/active|live/i.test(st)) return 'Live';   // closed wins, like the Office and the engine
  return r ? 'Getting ready' : ''; }
function pendingDeal() { const tab = [[]].concat(ui.offerRows || []);   // R6: only this listing's own offers (tied to it, or its whole address and city for a home listed once), the engine's rule
  if (ui.offersUnread) return ui.pendingWas || null;   // ties unread this time: the last answer stands
  return ui.pendingWas = Records.offersOn(tab, street(), ui.listRows || []).at.map(i => tab[i]).filter(r => /accept|mutual|pending|contract/i.test(r[9] || '') && !/not accepted|unaccepted|rejected|withdrawn/i.test(r[9] || '')).pop() || null; }
function sellerDates() { const k = homeKeyJs(street()), out = {}; (ui.tcRows || []).filter(r => homeKeyJs(r[1]) === k && /^seller date:/i.test(r[2] || '')).forEach(r => { out[String(r[2]).replace(/^seller date:\s*/i, '')] = { d: r[3], note: r[4] }; });
  (ui.tlRows || []).filter(r => homeKeyJs(r[1]) === k && r[2]).forEach(r => { const x = out[r[2]] = out[r[2]] || {}; if (r[0]) x.d = r[0]; if (r[3]) x.note = r[3]; x.done = /^done/i.test(String(r[4] || '').trim()); });   // what the sellers see wins (same as the Office)
  return Object.fromEntries(Object.entries(out).sort(([, p], [, q]) => (!!p.done === !!q.done ? 0 : p.done ? -1 : 1) || String(p.d || '9').localeCompare(String(q.d || '9')))); }
function dealBlock() {
  const o = pendingDeal(); if (!o || !isStaff()) return '';
  const sd = sellerDates(), day = v => /^\d{4}-\d\d-\d\d/.test(v || '') ? new Date(String(v).slice(0, 10) + 'T12:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : '';
  const now = new Date().toISOString().slice(0, 10), rows = Object.entries(sd);
  return `<div class="sharebar" id="deal"><div class="eyebrow">Under contract · closing ${esc(day(o[13]) || o[13] || 'date to come')}</div>
    <p class="small muted" style="margin:6px 0 0">${esc(String(o[2] || '').replace(/\s*\(.*\)/, ''))} · ${esc(o[6] || '')}. Inspection, appraisal and signing stay on watch here as they’re booked.</p>
    ${rows.length ? `<div class="list" style="margin-top:12px">${rows.map(([m, x]) => { const dn = x.done != null ? x.done : !!(x.d && String(x.d).slice(0, 10) < now); return `<div style="${dn ? 'opacity:.55' : ''}"><span aria-hidden="true">${dn ? '✓' : '●'}</span><span><b>${esc(m)}</b>${x.note ? `<br><span class="small muted">${esc(String(x.note).slice(0, 120))}</span>` : ''}</span><span class="when">${esc(day(x.d) || 'to come')}</span></div>`; }).join('')}</div>` : '<p class="small muted" style="margin-top:10px">Contract dates appear here once your TC reads the signed agreement.</p>'}</div>`;
}
function sellerBlock() {
  if (!isStaff()) return '';
  return `<div style="margin-top:28px">
  <div class="decision" style="margin-top:28px"><div class="eyebrow">Seller portal · ${esc(sellerNames())}</div><div class="t" style="margin-top:6px"><a href="${PORTAL_URL}" target="_blank" rel="noopener">${PORTAL_URL.replace('https://', '')}</a> · code <b>${portalCode()}</b></div><div class="d">${pendingDeal() ? 'They see the road to closing, their key dates and your updates.' : 'They see live visits, shares, scans, tour and follow counts (never names), your updates, the marketing log and showing feedback.'}</div>
    <div class="chips" style="margin-top:12px"><button class="chip" data-act="portal-copy">Copy their invite</button><a class="chip" href="${PORTAL_URL}#code=${portalCode()}" target="_blank" rel="noopener">Open it as them</a></div></div>
  ${caps.mcp ? `<details style="margin-top:22px"><summary class="btn ghost" style="display:inline-flex">Post an update to the sellers</summary>
    <form data-form="live-update" style="margin-top:16px"><div class="field"><label for="lu-t">Headline</label><input id="lu-t" name="headline" required placeholder="A strong first weekend"></div><div class="field"><label for="lu-m">Message</label><textarea id="lu-m" name="msg" required placeholder="Three showings booked for Saturday…"></textarea></div><button class="btn">Post to their portal</button></form></details>
${pendingDeal() ? `<details style="margin-top:12px"><summary class="btn ghost" style="display:inline-flex">Zillow &amp; Redfin numbers</summary><div style="margin-top:12px">` : ''}  <details style="margin-top:12px"><summary class="btn ghost" style="display:inline-flex">Update Zillow &amp; Redfin numbers</summary>
    <form data-form="live-portal" style="margin-top:16px"><div class="small muted" style="margin-bottom:12px">Copy the views and saves from each listing page. The sellers see these at the top of their portal.</div>
    <div class="row2"><div class="field"><label for="lp-zv">Zillow views</label><input id="lp-zv" name="zv" inputmode="numeric"></div><div class="field"><label for="lp-zs">Zillow saves</label><input id="lp-zs" name="zs" inputmode="numeric"></div></div>
    <div class="row2"><div class="field"><label for="lp-rv">Redfin views</label><input id="lp-rv" name="rv" inputmode="numeric"></div><div class="field"><label for="lp-rs">Redfin favorites</label><input id="lp-rs" name="rs" inputmode="numeric"></div></div><button class="btn">Update their portal</button></form></details>
${pendingDeal() ? '</div></details>' : ''}` : ''}</div>`;
}
/* ---------- marketing assets: every launch asset for this listing, as a gallery (source/marketing/build_assets.py) ---------- */
/* design usage: which looks and pieces actually get used, so weak looks can be cycled out (Design usage tab; weekly review task) */
function logDesign(look, piece, action) { if (!caps.mcp) return; callTool('Google Sheets', 'append_values', { spreadsheetId: LIVE_SHEET, range: "'Design usage'!A1", values: [[liveNow(), street(), look, piece, action, 'Desk']] }).catch(() => {}); }
document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('#assets .atile a'); if (a) logDesign(activeLook(), (a.querySelector('b') || {}).textContent || '', 'opened'); }, true);
const LOOK_NAMES = [['editorial', 'Estate Editorial'], ['arch', 'Modern Architectural'], ['heritage', 'Warm Heritage']];
function activeLook() { const num = (String(street()).match(/^\d+/) || [''])[0]; return L().mode || (typeof ASSET_LOOK !== 'undefined' && ASSET_LOOK[num]) || 'editorial'; }
function assetsBlock() {
  if (!isStaff() || typeof ASSETS === 'undefined') return '';
  const num = (String(street()).match(/^\d+/) || [''])[0], look = activeLook(), every = ASSETS[num] || [];
  const all = every.filter(a => !a.look || a.look === look);
  if (!all.length) return '';
  const tile = a => `<div class="atile"><a href="${esc(a.u)}" target="_blank" rel="noopener">${a.th ? `<img src="${esc(a.th)}" alt="" loading="lazy">` : '<span class="ph"></span>'}<b>${esc(a.t)}</b></a><button class="chip" data-act="asset-copy" data-u="${esc(a.u)}" data-t="${esc(a.t)}">Copy link</button></div>`;
  const order = [['Listing page', 'Ready now · pages'], ['Page', 'Ready now · pages'], ['Email', 'Ready now · agent email'], ['Carousel', 'Ready now · Instagram carousel'], ['Social', 'Ready now · posts and stories'], ['Film', 'Ready now · films'], ['Onsite', 'Day one · signs, cards and sheets for the home'], ['Print', 'Print · mailers, lookbook and leave-behinds']], groups = {};
  order.forEach(([k, g]) => all.filter(a => a.kind === k).forEach(a => (groups[g] = groups[g] || []).push(a)));
  const hasLooks = every.some(a => a.look);
  const soc = (typeof SocialUI !== 'undefined' && caps.mcp !== undefined) ? SocialUI.html(num) : '';
  const pendNow = pendingDeal() && !(typeof SOCIAL !== 'undefined' && SOCIAL.some(x => x.key === num && x.event === 'pending')) && caps.mcp
    ? `<div class="sharebar" id="socnow"><div class="eyebrow">Under contract posts</div><p class="small muted" style="margin:6px 0 10px">Made automatically once the contract shows up. Want them now?</p><button class="btn" data-act="soc-now" ${ui.socNow ? 'disabled' : ''}>${ui.socNow ? 'Making them · back here in a few minutes' : 'Make the under-contract posts now'}</button></div>` : '';
  // This seller's CMA & launch plan: the private link lives in the Listings tab (column "Launch plan"), never in this page's source
  const lr = ui.listRows || [], pc = lr.length ? lr[0].findIndex(h => /launch plan/i.test(h || '')) : -1, prow = pc < 0 ? null : lr.slice(1).filter(x => homeKeyJs(x[0]) === homeKeyJs(street()) && x[pc]).pop();
  const planBar = prow ? `<div class="sharebar" id="plan"><div class="eyebrow">CMA &amp; launch plan · private</div><p class="small muted" style="margin:6px 0 10px">Made for these sellers only. Unlisted, and never emailed by the system.</p><div class="chips"><a class="chip" href="${esc(prow[pc])}" target="_blank" rel="noopener">Open their plan</a><button class="chip" data-act="asset-copy" data-u="${esc(prow[pc])}" data-t="Launch plan">Copy link</button></div></div>` : '';
  return `${planBar}${pendNow}${soc ? `<div class="sharebar" id="social"><div class="eyebrow">Social posts · see them as they’ll look, then approve</div><p class="small muted" style="margin:6px 0 0">Nothing posts until you tap Approve. Then it’s scheduled in Metricool for the time shown.</p>${soc}</div>` : ''}<div class="sharebar" id="assets"><div class="eyebrow">Marketing assets · ${all.length}</div>
    ${hasLooks ? `<div style="margin-top:10px"><span class="small muted">Look</span> <span class="seg" role="group" aria-label="Marketing look">${LOOK_NAMES.map(([k, n]) => `<button data-act="mode" data-v="${k}" aria-pressed="${look === k}">${n}</button>`).join('')}</span></div>
    <p class="small muted" style="margin:8px 0 0">Every piece is made in all three looks at launch, so switching is instant. The look you pick here is the one you share and print.</p>` : '<p class="small muted" style="margin:6px 0 0">Everything made for this listing. Tap to open, or copy a link to send.</p>'}
    ${Object.keys(groups).map(g => `<div class="small" style="font-weight:600;margin:16px 0 8px">${esc(g)}</div>${/^(Print|Day one)/.test(g) ? '<p class="small muted" style="margin:-4px 0 8px">Print-ready PDFs. Open the ones you want and print them, or send them to your printer or mail house.</p>' : ''}<div class="agrid">${groups[g].map(tile).join('')}</div>`).join('')}
    <p class="small muted" style="margin-top:14px">Want a change? Tell the Concierge (“swap the postcard photo for the deck”). It’s made in a few minutes and comes back for your OK.</p></div>`;
}
const SIGN_SETS = { '19917': { editorial: 'noir', arch: 'daylight', heritage: 'heritage' } }; // look → sign style, printed by source/print/open_house_signs.py
function ohBlock() {
  if (!isStaff()) return '';
  const up = L().openHouses.filter(o => o.status === 'scheduled');
  const nextSat = (() => { const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); return d.toISOString().slice(0, 10); })();
  const opt = (sel) => OH_TIMES.map(([v, t]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${t}</option>`).join('');
  const num = (String(street()).match(/^\d+/) || [''])[0], ss = SIGN_SETS[num] || {}, styles = ss[activeLook()] ? [[ss[activeLook()], (LOOK_NAMES.find(x => x[0] === activeLook()) || [, ''])[1]]] : [];
  const signs = styles.length ? `<div style="margin-top:12px"><div class="small" style="font-weight:600">Sign-in signs with QR codes · print-ready</div><div class="chips" style="margin-top:8px">${styles.map(([k, t]) => `<a class="chip" href="https://homes.ranchpnw.com/print/open-house-signs-${num}-${k}.pdf" target="_blank" rel="noopener">${t}</a>`).join('')}</div><p class="small muted" style="margin-top:6px">Letter size, 4 pages each. Guests scan, sign in in about 20 seconds, and land in your Leads.</p></div>` : '<p class="small muted" style="margin-top:12px">No sign-in signs for this home yet. Ask your Concierge to make them.</p>';
  return `<div class="sharebar" id="openhouses"><div class="eyebrow">Open houses</div>${signs}
    ${up.length ? `<div class="list" style="margin-top:10px">${up.map(o => `<div><span aria-hidden="true">●</span><span><b>${esc(o.label)}</b><br><span class="small muted">On the listing page · comes off when it ends</span></span>${caps.mcp ? `<button class="btn text small" data-act="oh-cancel" data-id="${esc(o.id)}">Remove</button>` : ''}</div>`).join('')}</div>` : '<p class="small muted" style="margin:8px 0 0">Nothing scheduled. Add one below when the time is set — it won’t show anywhere until you publish it.</p>'}
    ${caps.mcp ? `<details style="margin-top:14px" ${ui.ohOpen ? 'open' : ''}><summary class="btn ghost" style="display:inline-flex">Add an open house</summary>
    <form data-form="oh-add" style="margin-top:16px"><div class="field"><label for="oh-d">Day</label><input id="oh-d" name="day" type="date" required value="${nextSat}"></div>
      <div class="row2"><div class="field"><label for="oh-s">Starts</label><select id="oh-s" name="start">${opt('1300')}</select></div><div class="field"><label for="oh-e">Ends</label><select id="oh-e" name="end">${opt('1500')}</select></div></div>
      <button class="btn" ${ui.busy === 'oh' ? 'disabled' : ''}>${ui.busy === 'oh' ? 'Publishing…' : 'Publish to the listing page'}</button>
      <p class="small muted" style="margin-top:10px">Shows on homes.ranchpnw.com/19917 within a minute. Still add it in NWMLS so it reaches Zillow and Redfin.</p></form></details>`
    : '<p class="small muted" style="margin-top:10px">Open The Desk on claude.ai and allow Google Sheets to add open houses here.</p>'}</div>`;
}

/* ---------- showings on the Desk: from ShowingTime emails. Agent contact shows here only, never in the seller portal. ---------- */
function homeKeyJs(s) { const m = String(s || '').toLowerCase().replace(/street/g, 'st').replace(/[^a-z0-9 ]/g, ' ').match(/^\s*(\d+)\s+(\S+)(?:\s+(\S+))?/); return m ? m.slice(1).filter(Boolean).join(' ') : ''; }
function showList() {
  const k = homeKeyJs(street()), rows = (ui.showRows || []).filter(r => homeKeyJs(r[1]) === k);
  return rows.map(r => ({ key: r[0], at: new Date(r[2]).getTime(), agent: r[3], firm: r[4], phone: r[5], email: r[6], status: r[7], type: r[8] }))
    .filter(x => !isNaN(x.at)).sort((a, b) => b.at - a.at);
}
/* ---------- offers on the Desk: from the Offers tab (logged in the Office). Staff only; never on the seller portal. ---------- */
function mailTid(u) { u = String(u || ''); const f = /thread-f:(\d+)/.exec(u); if (f) { try { return BigInt(f[1]).toString(16); } catch (e) { return ''; } } const h = /#[a-z]+\/([0-9a-f]{12,20})\b/i.exec(u); return h ? h[1] : ''; }
function offerMailHtml(tid, url) {
  const m = (ui.offerMail || {})[tid];
  if (!m) return `<div class="chips" style="margin:10px 0 0"><button class="chip" data-act="offer-mail" data-t="${esc(tid)}">Read the email here</button></div>`;
  if (m === 'loading') return '<p class="small muted" style="margin:10px 0 0">Opening the email…</p>';
  if (m.error) return `<p class="small muted" style="margin:10px 0 0">Couldn’t open it here (${esc(m.error)}). <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open in Gmail</a></p>`;
  return `<div style="margin-top:12px">${m.map(x => `<div style="padding:12px 14px;margin-top:8px;background:var(--paper2,rgba(128,120,108,.08));border-radius:10px"><div class="small"><b>${esc(String(x.sender || '').replace(/<.*>/, '').replace(/"/g, '').trim())}</b> · <span class="muted">${esc(new Date(x.date).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span></div>
    <div class="small" style="white-space:pre-wrap;margin-top:6px;line-height:1.5">${esc(String(x.plaintextBody || x.snippet || '').replace(/\n\s*On .{10,120}wrote:[\s\S]*$/, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000))}</div>
    ${(x.attachments || []).filter(a => a.filename).length ? `<div class="small muted" style="margin-top:6px">Attached: ${esc(x.attachments.map(a => a.filename).filter(Boolean).join(', '))}</div>` : ''}</div>`).join('')}
    <div class="chips" style="margin:10px 0 0"><button class="chip" data-act="offer-mail-close" data-t="${esc(tid)}">Hide email</button><a class="chip" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Reply in Gmail</a></div></div>`;
}
const SOC_OFFERED = 2.5;
function socCheck(r) { const pct = v => { const n = parseFloat(String(v || '').replace(/[^\d.]/g, '')); return isNaN(n) ? null : n; }, a = pct(r[15]), b = pct(r[16]), price = +String(r[5]).replace(/[^\d.]/g, '') || 0, base = a == null ? SOC_OFFERED : a;
  if (b == null) return { warn: false, text: (a != null ? a + '% offered · ' : '') + 'asked not filled in yet, check 17(b)' };
  const out = [];
  if (a != null && a !== SOC_OFFERED) out.push(`17(a) shows ${a}% as your offer; you offer ${SOC_OFFERED}%`);
  if (b > base) out.push(`asks ${b}%, ${+(b - base).toFixed(3)}% more than offered${price ? ', about $' + Math.round(price * (b - base) / 100).toLocaleString('en-US') + ' more from the sellers' : ''}`);
  return out.length ? { warn: true, text: 'Discrepancy: ' + out.join('; ') } : { warn: false, text: `${base}% offered · ${b}% asked · matches` };
}
function offerCompare(rs, money, esc, soc) {
  const num = v => +String(v || '').replace(/[^\d.]/g, '') || 0, days = v => { const m = /(\d+)\s*day/i.exec(v || ''); return /waiv/i.test(v || '') ? 0 : m ? +m[1] : null; };
  const when = v => /^\d{4}-\d\d-\d\d$/.test(v || '') ? new Date(v + 'T12:00') : null;
  const short = r => { const t = String(r[2] || 'Offer'), m = /\(([^)]+)\)/.exec(t); return m ? m[1] : t.trim().split(/\s+/).slice(-1)[0]; };
  const rows = [
    ['Price', r => num(r[5]), v => v ? money(v) : '—', 'max', 'highest'],
    ['Seller credit asked', r => num(r[8]), v => v ? money(v) : 'none', 'min', 'lowest'],
    ['Price minus credit', r => num(r[5]) - num(r[8]), v => v ? money(v) : '—', 'max', 'highest'],
    ['Financing', r => r[6] || '—', v => esc(v), '', ''],
    ['Earnest money', r => num(r[7]), v => v ? money(v) : '—', 'max', 'most'],
    ['Inspection', r => r[14] || '', v => esc(v || '—'), 'minDays', 'shortest'],
    ['Closing', r => r[13] || '', v => when(v) ? when(v).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : esc(v || '—'), 'minDate', 'soonest'],
    ['Buyer agent comp', r => soc(r), v => esc(v.text.replace(/^Discrepancy: /, '').replace(' offered · ', ' / ').replace(' asked · matches', ' · match')), 'soc', ''],
    ['Offer expires', r => r[10] || '', v => esc(String(v || '—').replace(/\s*\(offer expires\)/, '').replace(/^No expiration date on the offer$/, 'No deadline')), '', ''],
    ['Agent', r => [r[3], r[4]].filter(Boolean).join(', '), v => esc(v || '—'), '', '']
  ];
  const cell = (row, r, all) => { const [, get, fmt, how, word] = row, v = get(r), vs = all.map(get); let mark = '';
    if (how === 'max' || how === 'min') { const best = how === 'max' ? Math.max(...vs) : Math.min(...vs); if (new Set(vs).size > 1 && v === best) mark = word; }
    if (how === 'minDays') { const d = vs.map(days).filter(x => x != null); if (d.length > 1 && new Set(d).size > 1 && days(v) === Math.min(...d)) mark = word; }
    if (how === 'minDate') { const d = vs.map(when).filter(Boolean).map(x => +x); if (d.length > 1 && new Set(d).size > 1 && when(v) && +when(v) === Math.min(...d)) mark = word; }
    const warn = how === 'soc' && v.warn;
    return `<td style="padding:9px 10px;vertical-align:top;border-top:1px solid rgba(128,120,108,.22);${mark ? 'font-weight:600;' : ''}${warn ? 'color:#B3261E;font-weight:600;' : ''}">${fmt(v)}${mark ? `<div style="font-size:11px;font-weight:500;letter-spacing:.04em;text-transform:uppercase;opacity:.65;margin-top:2px">${mark}</div>` : ''}</td>`; };
  return `<div style="overflow-x:auto;-webkit-overflow-scrolling:touch;margin:0 -4px"><table style="border-collapse:collapse;width:100%;min-width:${140 + rs.length * 130}px;font-size:14px;line-height:1.35">
    <thead><tr><th style="text-align:left;padding:8px 10px;font-size:12px;font-weight:500;opacity:.6"></th>${rs.map(r => `<th style="text-align:left;padding:8px 10px;font-size:15px">${esc(short(r))}<div style="font-size:12px;font-weight:400;opacity:.6">${esc(String(r[0] || '').slice(5, 10).replace('-', '/'))} received</div></th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr><th style="text-align:left;padding:9px 10px;font-size:13px;font-weight:500;opacity:.7;vertical-align:top;border-top:1px solid rgba(128,120,108,.22);white-space:nowrap">${row[0]}</th>${rs.map(r => cell(row, r, rs)).join('')}</tr>`).join('')}</tbody></table></div>
    <p style="font-size:12px;opacity:.6;margin:8px 2px 0">Labels mark the strongest number in each row, not the better offer. Which offer is better is your sellers’ call.</p>`;
}
function offerAccepted(r) { const st = String(r[9] || ''); return /accept|mutual|pending|under contract/i.test(st) && !/not accepted|unaccepted/i.test(st); }
function offerWho(r) { const t = String(r[2] || 'Offer'), m = /\(([^)]+)\)/.exec(t); return m ? m[1] : t.trim().split(/\s+/).slice(-1)[0]; }
function offerRowNo(r) { const i = (ui.offerRows || []).indexOf(r); return i >= 0 ? i + 2 : 0; } // offerRows start at Offers!A2
// R6 (Dec 5, 2026): the same record op as the Office. Every offer on this home is found by its record id or exact words and checked
// against the version this Desk read; nothing is written by row number. Resolves to { ok, records, message }. Accepted is that offer's
// status only, never mutual acceptance.
// this listing's offers (Records.offersOn); without each offer's Listing cell (its read failed), a tied offer would read as untied, so
// nothing is saved or tied until it's read
function deskOffersOn(tab) { const on = Records.offersOn(tab, street(), ui.listRows || []);
  return ui.offersUnread ? Object.assign(on, { tie: [], cur: '', err: 'I couldn’t read the Offers tab’s Listing column just now, so I can’t save offers yet. Refresh, then try again.' }) : on; }
async function offerSetStatus(acceptRow, ver) { const all = ui.offerRows || [], tab = [[]].concat(all), on = deskOffersOn(tab), live = on.at, acc = acceptRow ? all[acceptRow - 2] : null;
  if (on.err) return { ok: false, nowrite: true, message: on.err };   // an address that could be more than one listing: nothing is decided for it
  if (acceptRow && (!acc || (ver && Records.ref('Offers', acc).ver !== ver))) return { ok: false, nowrite: true, changed: true, message: Records.CHANGED };   // that row isn't the offer that was drawn (deskRecFailed loads again)
  const res = await Records.save({ kind: 'offer', address: street(), accept: acc ? Records.ref('Offers', acc) : null, seen: live.map(i => Records.ref('Offers', tab[i])) }, deskRecHost());
  if (res.ok && res.same) liveLoad(true);   // saved on the first try but its answer was lost: load the rows as they are now
  else if (res.ok) deskRecApply(live.map(i => tab[i]), res.records, 'Offers');
  return res; }
// The Desk's side of the record op: the engine on office.ranchpnw.com/desk (its adapter sets RANCH_RECORD), the Sheets connector on claude.ai
function deskRecHost() { return { engine: typeof window !== 'undefined' && typeof window.RANCH_RECORD === 'function' ? window.RANCH_RECORD : null, call: callTool, sheet: LIVE_SHEET, who: String((T().agent && T().agent.name) || '').split(' ')[0], stamp: liveNow }; }
// a marketing change's button carries the record it was drawn for (id and version), so a refresh can't move the tap to another row
function deskMchAttrs(r) { const q = Records.ref('Marketing changes', r); return `data-rid="${esc(q.id)}" data-ver="${esc(q.ver)}"`; }
function deskMchRef(el, r) { return el.dataset.ver ? { id: el.dataset.rid || '', ver: el.dataset.ver } : Records.ref('Marketing changes', r); }
function deskRecApply(loaded, recs, tab) { const t = Records.TABS[tab], w = t.width; (recs || []).forEach((q, k) => { const r = loaded[k]; if (!r || !q) return; for (let i = 0; i < w; i++) r[i] = q.values[i]; if (q.id) r[w] = q.id; if (t.bind && typeof q.bind === 'string') { while (r.length < t.bind) r.push(''); r[t.bind - 1] = q.bind; } }); }
// the same tie as the Office: an offer shown as unclear is this listing's (its Listing cell gets the listing's tag), one offer at a time
async function offerTie(row, ver) { const all = ui.offerRows || [], tab = [[]].concat(all), on = deskOffersOn(tab), r = all[row - 2];
  if (!r || Records.ref('Offers', r).ver !== ver || (on.tie || []).indexOf(row - 1) < 0 || !on.cur) return { ok: false, nowrite: true, changed: true, message: Records.CHANGED };
  const res = await Records.save({ kind: 'bind', address: street(), ref: Records.ref('Offers', r), tag: on.cur }, deskRecHost());
  if (res.ok && res.same) liveLoad(true); else if (res.ok) deskRecApply([r], res.records, 'Offers');
  return res; }
// A save that didn't go through: say why; a change since this Desk loaded loads the live rows again; the button comes back only when nothing was written
function deskRecFailed(res, el) { toast(res.message); if (res.changed || res.code === 'same') { liveLoad(true); return; } if (el && (res.nowrite || res.reach) && !res.unsure) el.disabled = false; }
function offerBlock() {
  if (!isStaff() || !caps.mcp || !ui.live) return '';
  const k = homeKeyJs(street()), tab = [[]].concat(ui.offerRows || []), on = deskOffersOn(tab);   // R6: the listing's own offers, by its whole address
  const rs = on.at.concat(on.odd || []).sort((x, y) => x - y).map(i => tab[i]);   // plus any that are unclear (could be this home): shown, and a tap says why it can't save yet
  if (!rs.length) return '';
  const acc = rs.find(offerAccepted), others = acc ? rs.filter(r => r !== acc) : rs;
  const num = v => +String(v || '').replace(/[^\d.]/g, '') || 0, $ = v => '$' + Math.round(v).toLocaleString('en-US'), lp = num(V('price'));
  const line = (a, b) => b ? `<div style="display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-top:1px solid var(--line)"><span class="small muted" style="flex:0 0 auto;max-width:42%">${esc(a)}</span><span class="small" style="text-align:right">${b}</span></div>` : '';
  const money = v => '$' + Math.round(v).toLocaleString('en-US');
  const card = r => { const p = num(r[5]), c = num(r[8]);
      return `<div style="padding:14px 0 6px"><div><b>${p ? $(p) : 'Price not stated'}</b>${lp && p ? ` · <span class="small">${p === lp ? 'full price' : p > lp ? $(p - lp) + ' over list' : $(lp - p) + ' under list'}</span>` : ''}${r[9] ? ' · ' + esc(r[9]) : ''}<br><span class="small muted">${esc([r[2], r[3] && 'agent ' + r[3], r[4]].filter(Boolean).join(' · '))}</span></div>
      ${socCheck(r).warn ? `<p class="small" style="margin:10px 0 0;padding:8px 10px;border-left:3px solid #B3261E;background:rgba(179,38,30,.07);color:#8C1D18">${esc(socCheck(r).text)}</p>` : ''}<div style="margin-top:8px">${line('Closing date', /^\d{4}-\d\d-\d\d$/.test(r[13] || '') ? new Date(r[13] + 'T12:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : esc(r[13]))}${line('Inspection', esc(r[14]))}${line('Financing', esc(r[6]))}${line('Earnest money', num(r[7]) ? $(num(r[7])) : '')}${line('Seller credit asked', c ? $(c) : '')}${line('Price minus credit', c && p ? $(p - c) : '')}${line('Buyer agent comp (SOC)', esc(socCheck(r).text.replace(/^Discrepancy: /, '')))}${line('Response due', esc(r[10]))}${line('Received', esc(r[0]))}${line('Notes', esc(r[11]))}</div>
      ${mailTid(r[12]) ? offerMailHtml(mailTid(r[12]), r[12]) : ''}</div>`; };
  return `<div class="sharebar" id="offers" style="border-color:var(--ink,#1E2327)"><div class="eyebrow">${acc ? 'Accepted offer · ' + esc(offerWho(acc)) : rs.length > 1 ? rs.length + ' offers · compare side by side' : 'Offer received · needs your review'}</div>
    ${!acc && rs.length > 1 ? `<div style="margin:12px 0 4px">${offerCompare(rs.slice(), money, esc, socCheck)}</div><details style="margin-top:12px"><summary class="small" style="cursor:pointer;font-weight:600">Each offer in full, with its email</summary>` : ''}
    ${(acc ? [acc] : rs).slice().reverse().map(card).join('')}${!acc && rs.length > 1 ? '</details>' : ''}
    ${acc && others.length ? `<details style="margin-top:12px"${ui.offerOthers ? ' open' : ''}><summary class="small" style="cursor:pointer;font-weight:600">${others.length} other offer${others.length > 1 ? 's' : ''} · ${esc(others.map(r => offerWho(r) + ' ' + money(num(r[5]))).join(' · '))} · side by side</summary><div style="margin:12px 0 4px">${offerCompare(rs.slice(), money, esc, socCheck)}</div>${others.slice().reverse().map(card).join('<hr style="border:0;border-top:1px solid var(--line);margin:0">')}</details>` : ''}
    ${(on.odd || []).length || ui.offersUnread ? `<p class="small" style="margin:14px 0 6px">${esc(on.err)}</p><div class="chips">${(on.cur ? on.tie || [] : []).map(i => tab[i]).map(r => `<button class="chip" data-act="offer-tie" data-r="${offerRowNo(r)}" data-ver="${esc(Records.ref('Offers', r).ver)}">${ui.offerTieSure === Records.ref('Offers', r).ver ? 'Tap again to tie ' + esc(offerWho(r)) + '’s offer to this listing' : 'Tie ' + esc(offerWho(r)) + '’s offer (' + esc(r[1]) + ') to this listing'}</button>`).join('')}</div>` : ''}
    ${!acc ? `<div class="chips" style="margin:14px 0 0">${rs.map(r => `<button class="chip" data-act="offer-accept" data-r="${offerRowNo(r)}" data-ver="${esc(Records.ref('Offers', r).ver)}">${ui.offerSure === Records.ref('Offers', r).ver ? 'Tap again: ' + esc(offerWho(r)) + ' accepted' : esc(offerWho(r)) + ' accepted'}</button>`).join('')}</div><p class="small muted" style="margin:6px 0 0">Once your sellers sign, tap the accepted one. This folds into a summary and the other offers stay saved.</p>` : `<div class="chips" style="margin:12px 0 0"><button class="chip" data-act="offer-reopen">Not accepted after all</button></div>`}
    <p class="small muted" style="margin-top:10px">Private to you. The sellers’ portal never shows offers or agent details.</p></div>`;
}
/* ---------- TC drafts on the Desk: Gmail drafts the TC made for this listing ("Gmail draft created:" rows in TC shadow, column F = the
   draft link). Shown with the exact recipients and message; the agent taps Send twice or edits in Gmail. Nothing sends on its own. ---------- */
const tcKey = r => [r[0], r[1], String(r[2] || '').slice(0, 60)].join(' · ');
function tcDraftIdOf(r) { const m = /msg-a:(r-?\d+)/.exec(String(r[5] || '')); return /^gmail draft created/i.test(r[2] || '') && m ? m[1] : ''; }
function tcWaiting() { const k = homeKeyJs(street()), calls = ui.tcCalls || {};
  const rs = (ui.tcRows || []).filter(r => homeKeyJs(r[1]) === k && (tcDraftIdOf(r) || tcIsCheckin(r) || (/^gmail draft created/i.test(r[2] || '') && Date.now() - (Date.parse(String(r[0]).replace(' ', 'T')) || 0) < 3 * 864e5)) && !calls[tcKey(r)] && !r[8]).reverse();
  return rs.filter(tcIsDecision).concat(rs.filter(r => !tcIsCheckin(r)), rs.filter(r => tcIsCheckin(r) && !tcIsDecision(r))); }   // your calls first, then Gmail drafts, then check-ins
/* Chris's Gmail signature and any quoted earlier email ride in the draft's HTML. Split them off so the text shown and edited is only his message,
   and so an edit never strips the signature (Gmail drops the photo when a draft's HTML is rewritten, so an edited draft is re-made with it). */
function tcParts(d) { const h = String((d && d.htmlBody) || ''), at = re => { const i = h.search(re); return i < 0 ? h.length : i; };
  const iq = at(/<div[^>]*class="?gmail_quote/i), is = Math.min(at(/<div>\s*<br\s*\/?>\s*<div[^>]*class="?gmail_signature/i), at(/<div[^>]*class="?gmail_signature/i));
  return { main: h.slice(0, Math.min(iq, is)), sig: is < h.length, quote: iq < h.length }; }
function tcHtmlText(h) { try { const b = new DOMParser().parseFromString(String(h || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|tr|h\d)>/gi, '$&\n'), 'text/html').body;
  return (b.textContent || '').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); } catch (e) { return ''; } }
function tcBodyOf(d) { const p = tcParts(d); return (p.sig || p.quote || !(d && d.plaintextBody)) && p.main ? tcHtmlText(p.main) : String((d && d.plaintextBody) || '').trim(); }
const tcTextHtml = t => '<div dir="ltr">' + esc(String(t || '')).replace(/\n/g, '<br>') + '</div>';
const tcEmails = s => [...new Set(String(s || '').match(/[A-Z0-9._%+'-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [])];
// a check-in for a later day shows "Goes out Tue, Dec 1" and no Send until that day (same as the Office)
function tcCiLater(r) { if (/^decision for chris:/i.test(r[2] || '')) return ''; const v = String(r[3] || '').trim(), m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v), d = m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : v.slice(0, 10), today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && d > today ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : ''; }
/* Check-ins: routine touch-bases the TC writes into the sheet (not Gmail): "Check-in ready:" rows, F = "Subject: …" + body, G = "To: … | CC: …".
   The agent edits, then Approve & send (twice) sends it from Gmail with the Gmail signature; Skip and Change it go to TC feedback. */
const tcIsCheckin = r => /^check-in ready|^decision for chris:/i.test(r[2] || '');   // decisions are check-ins with choices
/* Decisions (Chris, Dec 1, 2026): "Decision for Chris: <question>" rows; F = complete options split by "=====" lines, each
   "Option A · <label> (recommended)", "Subject: …", blank line, body; G = "To: … | CC: … | Reply to: <message id>". Same as the Office. */
const tcIsDecision = r => /^decision for chris:/i.test(r[2] || '');
function tcDecOpts(r) { return String(r[5] || '').split(/\r?\n\s*={3,}\s*(?=\r?\n)/).map(blk => { const m = /^\s*option\s+([A-Z])\s*[·:\-–—]\s*(.*)\r?\n/i.exec(blk); if (!m) return null;
  const rest = blk.slice(m[0].length), sm = /^\s*subject:[ \t]*(.*)\r?\n?/i.exec(rest);
  return { key: m[1].toUpperCase(), label: m[2].replace(/\s*\(recommended\)\s*/i, '').trim(), rec: /\(recommended\)/i.test(m[2]), subject: sm ? sm[1].trim() : '', body: (sm ? rest.slice(sm[0].length) : rest).replace(/^\s*\n/, '').trim() }; }).filter(Boolean); }
const tcReplyId = r => (/reply[- ]to:\s*([0-9a-f]{8,})/i.exec(String(r[6] || '')) || [])[1] || '';
function tcCheckinOf(r) { if (tcIsDecision(r)) { const pk = (ui.tcPick || {})[tcKey(r)], o = tcDecOpts(r).find(x => x.key === pk) || {}, g = String(r[6] || '').replace(/\|?\s*reply[- ]to:.*$/i, ''), ci = g.search(/\bcc\s*:/i);
    return { subject: o.subject || '', body: o.body || '', to: tcEmails(ci < 0 ? g : g.slice(0, ci)).join(', '), cc: ci < 0 ? '' : tcEmails(g.slice(ci)).join(', '), pick: o }; }
  const f = String(r[5] || ''), m = /^\s*subject:[ \t]*(.*)\r?\n?/i.exec(f), g = String(r[6] || ''), ci = g.search(/\bcc\s*:/i);
  return { subject: m ? m[1].trim() : '', body: (m ? f.slice(m[0].length) : f).replace(/^\s*\n/, '').trim(), to: tcEmails(ci < 0 ? g : g.slice(0, ci)).join(', '), cc: ci < 0 ? '' : tcEmails(g.slice(ci)).join(', ') }; }
document.addEventListener('input', e => { const f = e.target.closest && e.target.closest('form[data-form=tc-ci]'); if (!f) return; ui.tcCi = ui.tcCi || {};
  ui.tcCi[f.dataset.k] = { to: f.elements.to.value, cc: f.elements.cc.value, subject: f.elements.subject.value, body: f.elements.body.value };
  if (ui.tcSure === f.dataset.k) { ui.tcSure = null; const b = f.querySelector('[data-act=tc-ci-send]'); if (b) b.textContent = 'Approve & send'; } });
async function tcRelinkDesk(oldId, url) { const col = liveRows(await callTool('Google Sheets', 'get_values', { spreadsheetId: LIVE_SHEET, range: "'TC shadow'!F1:F2000" }));
  for (let i = 0; i < col.length; i++) if (String((col[i] || [])[0] || '').indexOf('msg-a:' + oldId) >= 0) await callTool('Google Sheets', 'update_values', { spreadsheetId: LIVE_SHEET, range: "'TC shadow'!F" + (i + 1), values: [[url]] });
  (ui.tcRows || []).forEach(r => { if (String(r[5] || '').indexOf('msg-a:' + oldId) >= 0) r[5] = url; }); }
async function tcRemakeDesk(before, subject, body) { const p = tcParts(before); let replyTo = '';
  if (p.quote && before.threadId) { try { const t = await callTool('Gmail', 'get_thread', { threadId: before.threadId, messageFormat: 'METADATA_ONLY' }), ms = (t && t.messages) || []; if (ms.length) replyTo = ms[ms.length - 1].id; } catch (e) { }
    if (!replyTo) throw new Error('couldn’t find the email it answers, so edit it in Gmail'); }
  const nd = { to: before.toRecipients || [], subject, body, htmlBody: tcTextHtml(body), includeSignature: true };
  if ((before.ccRecipients || []).length) nd.cc = before.ccRecipients; if ((before.bccRecipients || []).length) nd.bcc = before.bccRecipients;
  if ((before.files || []).length) nd.attachments = tcAttOf(before); if (replyTo) nd.replyToMessageId = replyTo;
  const made = await callTool('Gmail', 'create_draft', nd); if (!made || !made.id) throw new Error('Gmail didn’t make the new draft');
  await tcRelinkDesk(before.id, made.viewUrl || ('https://mail.google.com/mail/#drafts?compose=' + made.id));
  await callTool('Gmail', 'delete_draft', { draftId: before.id }).catch(() => { });
  return made.id; }
async function tcCheckinSendDesk(k) { const r = (ui.tcRows || []).find(x => tcKey(x) === k); if (!r) return; if (tcCiLater(r)) return toast('This one goes out ' + tcCiLater(r) + '.');
  const c = tcCheckinOf(r), ed = (ui.tcCi || {})[k] || c, to = tcEmails(ed.to), cc = tcEmails(ed.cc);
  if (!to.length) { ui.tcSure = null; render(); return toast('Add who it goes to first.'); }
  if (/\[\s*chris\b/i.test(ed.subject + ' ' + ed.body)) { ui.tcSure = null; render(); return toast('Fill in the [Chris: …] spot first.'); }
  if (!String(ed.body || '').trim()) { ui.tcSure = null; render(); return toast('The message is empty.'); }
  if (ui.tcSure !== k) { ui.tcSure = k; return render(); }
  ui.tcSure = null; toast('Sending…');
  try { const msg = { to, subject: ed.subject, body: ed.body, htmlBody: tcTextHtml(ed.body), includeSignature: true }; if (cc.length) msg.cc = cc; if (tcReplyId(r)) msg.replyToMessageId = tcReplyId(r);   // keep a decision's answer in the email's thread
    await callTool('Gmail', 'send_message', msg);
    ui.tcCalls = Object.assign({}, ui.tcCalls, { [k]: 'Sent' }); if (ui.tcCi) delete ui.tcCi[k];
    const orig = 'To: ' + c.to + (c.cc ? ' | CC: ' + c.cc : '') + '\nSubject: ' + c.subject + '\n\n' + c.body, sent = 'To: ' + to.join(', ') + (cc.length ? ' | CC: ' + cc.join(', ') : '') + '\nSubject: ' + ed.subject + '\n\n' + String(ed.body).trim();
    await liveAppend("'TC feedback'", [liveNow(), r[1], k, 'Sent', ((tcIsDecision(r) ? 'Picked option ' + ((c.pick && c.pick.key) || '?') + ' (' + ((c.pick && c.pick.label) || '') + ') and sent it from the Desk' : 'Approved and sent this check-in from the Desk') + (orig.trim() === sent.trim() ? ' as written' : ' with edits') + '.\n\nORIGINAL:\n' + orig + '\n\nAS SENT:\n' + sent).slice(0, 45000)], 'Sent.');
  } catch (e) { toast('Not sent — ' + ((e && e.message) || 'try again') + '.'); }
  render(); }
/* Files on a Gmail draft, read from its RAW form (the regular view of a draft doesn't list attachments). null = couldn't read it. */
function mimeFiles(raw) {
  let t; try { t = atob(String(raw || '').replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '')); } catch (e) { return null; }
  if (!/\r?\n\r?\n/.test(t)) return null;
  const words = s => s.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (m, cs, enc, x) => { try { const bin = /b/i.test(enc) ? atob(x) : x.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (q, h) => String.fromCharCode(parseInt(h, 16)));
    return new TextDecoder(cs).decode(Uint8Array.from(bin, c => c.charCodeAt(0))); } catch (e) { return m; } });
  const qp = s => s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16)));
  const out = [], seen = {}, bs = [...new Set([...t.matchAll(/boundary="?([^";\r\n]+)"?/gi)].map(m => m[1].trim()))];
  bs.forEach(b => t.split('--' + b).forEach(seg => {
    const i = seg.search(/\r?\n\r?\n/); if (i < 0) return;
    const h = seg.slice(0, i).replace(/\r?\n[ \t]+/g, ' '), body = seg.slice(i).replace(/^\r?\n\r?\n/, '').replace(/\r?\n$/, '');
    if (/content-type:\s*multipart\//i.test(h) || /^\s*-*\s*$/.test(h)) return;
    const f = /filename\*=(?:utf-8'[^']*')?("?)([^";\r\n]+)\1/i.exec(h) || /filename=("?)([^";\r\n]+)\1/i.exec(h) || /\bname=("?)([^";\r\n]+)\1/i.exec(h);
    if (!f) return;
    let name = f[2].trim(); try { if (/filename\*=/i.test(f[0])) name = decodeURIComponent(name); } catch (e) { } name = words(name);
    const type = ((/content-type:\s*([^;\s]+)/i.exec(h) || [])[1] || 'application/octet-stream').toLowerCase(), enc = ((/content-transfer-encoding:\s*([^;\s]+)/i.exec(h) || [])[1] || '').toLowerCase();
    let content; try { content = enc === 'base64' ? body.replace(/[^A-Za-z0-9+/=]/g, '') : btoa(enc === 'quoted-printable' ? qp(body) : body); } catch (e) { return; }
    const disp = /content-disposition:\s*(attachment|inline)/i.exec(h), inline = disp ? /inline/i.test(disp[1]) : /content-id:/i.test(h);
    const key = name + ':' + content.length; if (seen[key]) return; seen[key] = 1;
    out.push({ filename: name, mimeType: type, content, inline, size: Math.floor(content.length * 3 / 4) });
  }));
  return out;
}
// a draft as it is in Gmail right now, with its files (null files = couldn't read them, so never send it from here)
async function gmailDraftDesk(id) { const d = await callTool('Gmail', 'get_draft', { draftId: id, messageFormat: 'FULL_CONTENT' });
  if (!d || !(d.subject || d.plaintextBody || d.toRecipients)) return null;
  let files = null; try { const r = await callTool('Gmail', 'get_draft', { draftId: id, messageFormat: 'RAW' }); files = mimeFiles(r && r.raw); } catch (e) { }
  return Object.assign({}, d, { files }); }
const tcFilesOf = d => ((d && d.files) || []).filter(x => !x.inline);
const tcAttOf = d => ((d && d.files) || []).map(x => { const o = { content: x.content, filename: x.filename, mimeType: x.mimeType }; if (x.inline) o.inline = true; return o; });
const kbOf = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
function tcUrlOf(x) { ui.tcUrls = ui.tcUrls || {}; const k = x.filename + x.content.length; if (!ui.tcUrls[k]) { const b = atob(x.content), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); ui.tcUrls[k] = URL.createObjectURL(new Blob([u], { type: x.mimeType })); } return ui.tcUrls[k]; }
// the TC's own wording (column E) so a draft can always be read here, even before Gmail answers this page
function tcOrigDesk(r) { const t = String(r[4] || '').replace(/^original draft \(as the tc wrote it\):\s*/i, '').replace(/\r?\n\s*\n\((?:drafted|replaces)[\s\S]*\)\s*$/i, '').trim();
  return t ? `<div class="small" style="padding:12px 14px;margin-top:8px;background:var(--paper2,rgba(128,120,108,.08));border-radius:10px;white-space:pre-wrap;line-height:1.5">${esc(t)}\n<span class="muted">${esc(r[6] || '')}</span></div>` : ''; }
async function tcDraftFetch(id) { ui.tcDraft = ui.tcDraft || {}; if (ui.tcDraft[id]) return; ui.tcDraft[id] = 'loading';
  try { ui.tcDraft[id] = (await gmailDraftDesk(id)) || { error: 'gone' }; }
  catch (e) { ui.tcDraft[id] = { error: /not ?found|404|no draft/i.test((e && e.message) || '') ? 'gone' : ((e && e.message) || 'not available') }; }
  render(); }
function tcBlock() {
  if (!isStaff() || !caps.mcp || !ui.live) return '';
  const rs = tcWaiting(); if (!rs.length) return '';
  const fix = k => ui.tcFix === k ? `<form data-form="tc-fix" data-k="${esc(k)}" style="margin-top:8px"><div class="field"><label>What would you change, or say instead?</label><textarea name="note" rows="3"></textarea></div><div class="chips"><button class="btn" type="submit">Save</button><button class="chip" type="button" data-act="tc-fixx">Cancel</button></div><p class="small muted" style="margin-top:6px">Your TC reads this on its next run and drafts it your way from then on.</p></form>` : '';
  const decCard = r => { const k = tcKey(r), c = tcCheckinOf(r), os = tcDecOpts(r).sort((a, b) => (b.rec ? 1 : 0) - (a.rec ? 1 : 0));
    return `<div style="padding:14px 0 6px;border-top:1px solid var(--line)"><div><b>Your call · ${esc(String(r[2]).replace(/^decision for chris:\s*/i, ''))}</b></div>${r[4] ? `<p class="small muted" style="margin:4px 0 0;white-space:pre-wrap">${esc(r[4])}</p>` : ''}
      <p class="small muted" style="margin:8px 0 0">Goes to ${esc(c.to || 'no one yet')}${c.cc ? ', CC ' + esc(c.cc) : ''}. Pick one to read the whole email, change anything, then send.</p>
      ${os.map(o => `<button class="chip" type="button" data-act="tc-pick" data-k="${esc(k)}" data-v="${esc(o.key)}" style="display:block;width:100%;text-align:left;height:auto;padding:10px 14px;margin-top:8px"><b>${esc(o.label)}</b>${o.rec ? ' · Recommended' : ''}<span class="small muted" style="display:block;margin-top:4px">${esc(String(o.body).slice(0, 150))}${String(o.body).length > 150 ? '…' : ''}</span></button>`).join('')}
      <div class="chips" style="margin-top:8px"><button class="chip" type="button" data-act="tc-fix" data-k="${esc(k)}">None of these</button></div>${fix(k)}</div>`; };
  const ciCard = r => { const k = tcKey(r), c = tcCheckinOf(r), ed = (ui.tcCi || {})[k] || c, dec = tcIsDecision(r);
    if (dec && !(ui.tcPick || {})[k]) return decCard(r);
    return `<div style="padding:14px 0 6px;border-top:1px solid var(--line)"><div><b>${dec ? 'Your call' : 'Check-in'} · ${esc(String(r[2]).replace(/^(check-in ready|decision for chris):\s*/i, '').replace(/\s*\(.*$/, ''))}</b></div>${dec ? `<p class="small" style="margin:4px 0 0">You picked: <b>${esc((c.pick && c.pick.label) || '')}</b> · <button class="chip" type="button" data-act="tc-unpick" data-k="${esc(k)}" style="min-height:32px">See the other choices</button></p>` : ''}${r[4] ? `<p class="small muted" style="margin:4px 0 0">${esc(r[4])}</p>` : ''}
      <form data-form="tc-ci" data-k="${esc(k)}" style="margin-top:8px">
        <div class="field"><label>To</label><input name="to" value="${esc(ed.to)}" placeholder="Add the email address"></div>
        <div class="field"><label>CC</label><input name="cc" value="${esc(ed.cc)}" placeholder="Optional"></div>
        <div class="field"><label>Subject</label><input name="subject" value="${esc(ed.subject)}"></div>
        <div class="field"><label>Message</label><textarea name="body" data-dictate rows="10" style="min-height:220px">${esc(ed.body)}</textarea></div>
        <p class="small muted" style="margin:0 0 8px">Your Gmail signature is added when it sends.</p>
        <div class="chips">${tcCiLater(r) ? `<span class="chip" style="cursor:default">Goes out ${esc(tcCiLater(r))}</span>` : `<button class="chip" type="button" data-act="tc-ci-send" data-k="${esc(k)}">${ui.tcSure === k ? 'Tap again to send to ' + esc(tcEmails(ed.to).join(', ')) : 'Approve & send'}</button>`}${dec ? `<button class="chip" type="button" data-act="tc-decdraft" data-k="${esc(k)}">Save to Gmail drafts</button>` : ''}<button class="chip" type="button" data-act="tc-skip" data-k="${esc(k)}">Skip</button><button class="chip" type="button" data-act="tc-fix" data-k="${esc(k)}">Change it</button></div></form>${fix(k)}</div>`; };
  const card = r => { if (tcIsCheckin(r)) return ciCard(r);
    const id = tcDraftIdOf(r), d = (ui.tcDraft || {})[id], k = tcKey(r), link = esc(/^https:\/\/mail\.google\.com\//.test(String(r[5] || '')) ? r[5] : 'https://mail.google.com/mail/#drafts');
    const title = esc(String(r[2]).replace(/^gmail draft created:\s*/i, '').replace(/\s*\(.*$/, ''));
    let inner;
    if (!id) inner = `${tcOrigDesk(r)}<div class="chips" style="margin:10px 0 0"><a class="chip" href="https://mail.google.com/mail/#drafts" target="_blank" rel="noopener noreferrer">Open your Gmail drafts</a><button class="chip" data-act="tc-handled" data-k="${esc(k)}">Handled</button></div><p class="small muted" style="margin:6px 0 0">It’s in your Gmail drafts. Send it from there, or check back within the hour and Send shows up here.</p>`;
    else if (!d || d === 'loading') { if (!d) setTimeout(() => tcDraftFetch(id)); inner = '<p class="small muted" style="margin:8px 0 0">Opening the draft…</p>'; }
    else if (d.error) inner = d.error === 'gone' ? '<p class="small muted" style="margin:8px 0 0">This draft isn’t in Gmail anymore (sent or deleted there). Tap Handled to clear it.</p>'
      : window.RANCH_ENGINE_CHECKS ? `${tcOrigDesk(r)}<div class="chips" style="margin:10px 0 0"><a class="chip" href="${link}" target="_blank" rel="noopener noreferrer">Open in Gmail to send</a><button class="chip" data-act="tc-handled" data-k="${esc(k)}">Handled</button></div><p class="small muted" style="margin:6px 0 0">This is the draft as your TC wrote it. It’s waiting in your Gmail drafts; send it from there.</p>`
      : `${tcOrigDesk(r)}<div class="chips" style="margin:10px 0 0"><button class="chip" data-act="tc-retry" data-k="${esc(id)}">Connect Gmail to send from here</button><a class="chip" href="${link}" target="_blank" rel="noopener noreferrer">Open in Gmail</a><button class="chip" data-act="tc-handled" data-k="${esc(k)}">Handled</button></div><p class="small muted" style="margin:6px 0 0">This is the draft as your TC wrote it. Gmail didn’t answer this page (${esc(d.error)}); tap Connect Gmail and allow it once, and Send appears here.</p>`;
    else if (ui.tcEdit === k) { const f = tcFilesOf(d);
      inner = `<form data-form="tc-edit" data-k="${esc(k)}" style="margin-top:8px"><p class="small muted" style="margin:0 0 8px">To: ${esc((d.toRecipients || []).join(', '))}${f.length ? ' · keeps ' + esc(f.map(x => x.filename).join(', ')) : ''}</p>
        <div class="field"><label>Subject</label><input name="subject" value="${esc(d.subject || '')}"></div>
        <div class="field"><label>Message</label><textarea name="body" data-dictate rows="16" style="min-height:320px">${esc(tcBodyOf(d))}</textarea></div>${tcExtra(d) ? `<p class="small muted" style="margin:0 0 8px">Plus ${esc(tcExtra(d))}, kept as they are.</p>` : ''}
        <div class="chips"><button class="btn" type="button" data-act="tc-savesend" data-k="${esc(k)}">Send to ${esc((d.toRecipients || []).concat((d.ccRecipients || []).map(c => 'CC ' + c)).join(', '))}</button><button class="chip" type="submit">Save to the draft</button><button class="chip" type="button" data-act="tc-editx">Cancel</button></div>
        <p class="small muted" style="margin-top:8px">Send goes out with your edits, your signature${f.length ? ' and the attachment' : ''}, in one tap. Save keeps it as a Gmail draft for later. Your TC learns from what you change.</p></form>`; }
    else { const f = tcFilesOf(d), to = (d.toRecipients || []).join(', '), blank = /\[\s*chris\b/i.test((d.subject || '') + ' ' + tcBodyOf(d));
      const files = f.map((x, i) => { const open = ui.tcView === k + '#' + i;
        return `<div style="margin-top:8px"><div class="small">📎 ${esc(x.filename)} <span class="muted">· ${kbOf(x.size)}</span></div><div class="chips" style="margin:6px 0 0">${/pdf/.test(x.mimeType) ? `<button class="chip" data-act="tc-view" data-k="${esc(k)}" data-i="${i}">${open ? 'Hide' : 'Open the PDF'}</button>` : ''}</div>
          ${open ? `<iframe src="${tcUrlOf(x)}" title="${esc(x.filename)}" style="width:100%;height:70vh;border:1px solid var(--line);margin-top:8px;background:#fff"></iframe>` : ''}</div>`; }).join('');
      inner = `<div style="padding:12px 14px;margin-top:8px;background:var(--paper2,rgba(128,120,108,.08));border-radius:10px"><div class="small"><b>${esc(d.subject || '(no subject)')}</b></div>
        <div class="small muted" style="margin-top:4px">To: ${esc(to)}${(d.ccRecipients || []).length ? ' · CC: ' + esc(d.ccRecipients.join(', ')) : ''}</div>
        <div class="small" style="white-space:pre-wrap;margin-top:8px;line-height:1.5">${esc(tcBodyOf(d))}${tcExtra(d) ? `<span class="muted">\n\n+ ${esc(tcExtra(d))}</span>` : ''}</div>${files}</div>
        <div class="chips" style="margin:10px 0 0">${blank ? `<button class="chip" data-act="tc-edit" data-k="${esc(k)}">Fill in your decision first</button>` : `<button class="chip" data-act="tc-send" data-k="${esc(k)}">${ui.tcSure === k ? 'Tap again to send to ' + esc(to) + (f.length ? ' with ' + f.length + ' attachment' + (f.length > 1 ? 's' : '') : '') : 'Send'}</button><button class="chip" data-act="tc-edit" data-k="${esc(k)}">Edit here</button>`}<a class="chip" href="${link}" target="_blank" rel="noopener noreferrer">Edit in Gmail</a><button class="chip" data-act="tc-handled" data-k="${esc(k)}">Handled</button><button class="chip" data-act="tc-fix" data-k="${esc(k)}">Change it</button></div>${fix(k)}${blank ? '<p class="small muted" style="margin:6px 0 0">This one has a [Chris: …] spot for your decision. Fill it in, then Send appears.</p>' : ''}`; }
    return `<div style="padding:14px 0 6px;border-top:1px solid var(--line)"><div><b>${title}</b></div>${inner}</div>`; };
  return `<div class="sharebar" id="tcdrafts"><div class="eyebrow">Ready to send · ${rs.length} email${rs.length > 1 ? 's' : ''} from your TC</div>${rs.map(card).join('')}
    <p class="small muted" style="margin-top:10px">Nothing goes out until you tap Send or Approve & send. Drafts are also in your Gmail drafts; check-ins live only here and in the Office.</p></div>`;
}
const tcExtra = d => { const p = tcParts(d); return [p.sig ? 'your signature' : '', p.quote ? 'the earlier email, quoted' : ''].filter(Boolean).join(' and '); };
const tcTextOf = d => 'Subject: ' + ((d && d.subject) || '') + '\n\n' + tcBodyOf(d) + (tcFilesOf(d).length ? '\n\n[Attached: ' + tcFilesOf(d).map(x => x.filename).join(', ') + ']' : '');
async function tcSaveDesk(k, subject, body, andSend) { const r = (ui.tcRows || []).find(x => tcKey(x) === k); if (!r) return; const id = tcDraftIdOf(r);
  try { const before = await gmailDraftDesk(id); if (!before) throw new Error('the draft is gone');
    if (before.files == null) throw new Error('couldn’t read its attachments, so edit it in Gmail');
    const bp = tcParts(before); let nid = id;
    if (bp.sig || bp.quote) nid = await tcRemakeDesk(before, subject, body);   // keeps the signature photo and the reply thread
    else { const up = { draftId: id, subject, body }; if (before.files.length) up.attachments = tcAttOf(before);   // update_draft drops files unless they're sent again
      await callTool('Gmail', 'update_draft', up); }
    const after = await gmailDraftDesk(nid); (ui.tcDraft = ui.tcDraft || {})[nid] = after || { error: 'gone' }; ui.tcEdit = null;
    const msg = after && tcFilesOf(after).length !== tcFilesOf(before).length ? 'Check the attachment in Gmail: it didn’t carry over.' : 'Saved to the draft.';
    if (after && tcTextOf(before) !== tcTextOf(after)) await liveAppend("'TC feedback'", [liveNow(), r[1], k, 'Edited', ('Edited on the Desk.\n\nBEFORE:\n' + tcTextOf(before) + '\n\nAFTER:\n' + tcTextOf(after)).slice(0, 45000)], msg);
    else toast(msg);
    if (andSend && after && tcFilesOf(after).length === tcFilesOf(before).length) { ui.tcSure = k; return tcSendDesk(k); }   // never send if a file fell off   // Send from the editor: one tap (Chris, Dec 1, 2026)
  } catch (e) { toast('Not saved — ' + ((e && e.message) || 'try again') + '.'); }
  render(); }
async function tcSendDesk(k) { const r = (ui.tcRows || []).find(x => tcKey(x) === k); if (!r) return; const id = tcDraftIdOf(r);
  if (ui.tcSure !== k) { ui.tcSure = k; return render(); }
  ui.tcSure = null; toast('Sending…');
  try { const d = await gmailDraftDesk(id);   // re-read: what goes out is what's in Gmail right now, attachments included
    if (!d) throw new Error('the draft is gone');
    if (!(d.toRecipients || []).length) throw new Error('the draft has no recipient');
    if (/\[\s*chris\b/i.test((d.subject || '') + ' ' + tcBodyOf(d))) { (ui.tcDraft = ui.tcDraft || {})[id] = d; render(); return toast('Fill in your decision first.'); }
    await callTool('Gmail', 'send_message', { draftId: id });   // Gmail sends the draft exactly as it is (attachments, reply thread) and removes it
    (ui.tcDraft = ui.tcDraft || {})[id] = { error: 'gone' }; ui.tcCalls = Object.assign({}, ui.tcCalls, { [k]: 'Sent' });
    await liveAppend("'TC feedback'", [liveNow(), r[1], k, 'Sent', ('Sent from the Desk.\n\nAS SENT:\n' + tcTextOf(d)).slice(0, 45000)], 'Sent.');
  } catch (e) { toast('Not sent — ' + ((e && e.message) || 'try again') + '.'); }
  render(); }
function showBlock() {
  if (!isStaff() || !caps.mcp) return '';
  const all = showList(), now = Date.now();
  if (!ui.live) return '';
  const up = all.filter(x => x.at >= now - 1800e3 && !/cancel|declin/i.test(x.status)).sort((a, b) => a.at - b.at);
  const done = all.filter(x => x.at < now - 1800e3 && !/cancel|declin/i.test(x.status) && !(ui.fbOk || {})[x.key]).slice(0, 8);
  const tel = p => String(p || '').replace(/[^\d]/g, '').replace(/^1?(\d{10})$/, '+1$1');
  const sms = (x, body) => `sms:${tel(x.phone)}?&body=${encodeURIComponent(body)}`;
  const first = x => String(x.agent || '').split(' ')[0] || 'there';
  const dayOf = x => new Date(x.at).toLocaleDateString('en-US', { weekday: 'long' });
  const timeOf = x => new Date(x.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const dayWord = x => { const a = new Date(x.at), n = new Date(); a.setHours(0, 0, 0, 0); n.setHours(0, 0, 0, 0); const d = Math.round((a - n) / 864e5); return d === 0 ? 'today' : d === 1 ? 'tomorrow' : d === -1 ? 'yesterday' : 'on ' + dayOf(x); };
  const me = () => `${T().agent.name} with Keller Williams Realty`;
  const place = () => { const a = V('address') || ''; const c = a.split(',')[1]; return street() + (c ? ', ' + c.trim() : ''); };
  const fbText = x => `Hi ${first(x)}, this is ${me()}, following up on your ${timeOf(x)} showing at ${place()} ${dayWord(x)}. Thanks again for showing it! Do you or your buyers have any questions, feedback or interest I can pass along to my sellers? Thank you!`;
  const preText = x => `Hi ${first(x)}, this is ${me()}. Thanks for booking ${place()} ${dayWord(x)} at ${timeOf(x)}. If you have any questions or need help with access, just reach out. I'm here to help! I'll follow up afterward for feedback. Thank you!`;
  const row = (x, fb) => `<div style="display:block;padding:14px 0"><div><b>${esc(new Date(x.at).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</b>${x.type === 'Agent preview' ? ' · Agent preview' : ''} · ${esc(x.status)}<br><span class="small muted">${esc(x.agent || 'Agent')}${x.firm ? ' · ' + esc(x.firm) : ''}${x.phone ? ' · ' + esc(x.phone) : ''}</span></div>
    <div class="chips" style="margin:10px 0 0">${x.phone ? (fb ? `<a class="btn" style="min-height:40px;padding:0 16px" href="${sms(x, fbText(x))}">Text for feedback</a>` : `<a class="chip" href="${sms(x, preText(x))}">Text before showing</a>`) + `<a class="chip" href="tel:${tel(x.phone)}">Call</a>` : ''}${fb && x.email ? `<button class="chip" data-act="show-fb" data-k="${esc(x.key)}">${ui.fbDone && ui.fbDone[x.key] ? 'Email draft saved' : 'Email instead'}</button>` : ''}${fb ? `<button class="chip" data-act="show-fbok" data-k="${esc(x.key)}">Got feedback · remove</button>` : ''}</div></div>`;
  return `<div class="sharebar" id="showings"><div class="eyebrow">Showings</div>
    ${all.length ? `${up.length ? `<p class="small" style="margin:10px 0 0">Coming up</p><div>${up.map(x => row(x, false)).join('<hr style="border:0;border-top:1px solid var(--line);margin:0">')}</div>` : ''}
    ${done.length ? `<p class="small" style="margin:16px 0 0">Shown · ask for feedback</p><div>${done.map(x => row(x, true)).join('<hr style="border:0;border-top:1px solid var(--line);margin:0">')}</div>` : ''}`
    : '<p class="small muted" style="margin:8px 0 0">No showings yet. Requests, confirmations and cancellations from ShowingTime appear here within 15 minutes.</p>'}
    <p class="small muted" style="margin-top:10px">Texts open in Messages, already written. Agent details stay here; your sellers see times and status only.</p></div>`;
}
function liveBlock() {
  if (!isStaff()) return '';
  if (caps.mcp && !ui.live && !ui.liveBusy) setTimeout(() => liveLoad(true), 0);
  const lv = ui.live, digits = s => String(s || '').replace(/[^\d+]/g, '');
  const leads = lv && lv.leads ? lv.leads.slice(0, 8) : [];
  const leadHtml = !caps.mcp ? '<p class="small muted">Open The Desk on claude.ai and allow Google Sheets to see live leads here.</p>'
    : lv && lv.error ? `<p class="small muted">${esc(lv.error)}</p>`
    : !lv ? '<p class="small muted">Loading…</p>'
    : !leads.length ? '<p class="small muted">No requests yet. Tour, home-value, follow and question requests from the website land here and in your inbox.</p>'
    : `<div class="list">${leads.map(r => `<div><span aria-hidden="true">●</span><span><b>${esc(r[1])}</b> · ${esc(r[2])}${r[5] ? `<span class="muted small"> · ${esc(String(r[5]).slice(0, 90))}</span>` : ''}<br><span class="small">${r[3] ? `<a href="tel:${digits(r[3])}">Call</a> · <a href="sms:${digits(r[3])}">Text</a> · ` : ''}${r[4] ? `<a href="mailto:${esc(r[4])}">Email</a>` : ''}${r[8] ? ` <span class="muted">· came from ${esc(r[8])}</span>` : ''}</span></span><span class="when">${esc(String(r[0]).split(' ')[0])}</span></div>`).join('')}</div>`;
  const mk = lv && lv.marketing ? lv.marketing.slice(0, 4) : [];
  return `<div style="margin-top:44px" id="live"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap"><h2 class="serif" style="font-size:26px;margin:0">Live from your website</h2>${caps.mcp ? `<button class="btn text small" data-act="live-load" ${ui.liveBusy ? 'disabled' : ''}>${ui.liveBusy ? 'Refreshing…' : 'Refresh'}</button>` : ''}</div>
  <p class="small muted" style="margin:4px 0 14px">Requests from homes.ranchpnw.com and gotehaleh.com${lv && lv.at ? ' · checked ' + ago(lv.at) : ''}</p>
  ${leadHtml}
  ${caps.mcp ? `<details style="margin-top:12px"><summary class="btn ghost" style="display:inline-flex">Log marketing</summary>
    <form data-form="live-mk" style="margin-top:16px"><div class="field"><label for="lm-w">What we did</label><select id="lm-w" name="what">${MARKETING_PRESETS.map(m => `<option data-reach="${esc(m[1])}">${esc(m[0])}</option>`).join('')}</select></div><div class="field"><label for="lm-r">Reach</label><input id="lm-r" name="reach" placeholder="~600 agents"></div><div class="field"><label for="lm-n">Notes the sellers will see</label><input id="lm-n" name="notes" placeholder="Called top Tehaleh agents personally"></div><button class="btn">Add to their timeline</button></form>
    ${mk.length ? `<div class="list" style="margin-top:14px">${mk.map(r => `<div><span aria-hidden="true">✓</span><span>${esc(r[2])}${r[3] ? ' <span class="muted small">· ' + esc(r[3]) + '</span>' : ''}</span><span class="when">${esc(String(r[0]).split(' ')[0])}</span></div>`).join('')}</div>` : ''}</details>
  <details style="margin-top:12px" open><summary class="btn ghost" style="display:inline-flex">Social results</summary>
    <div style="margin-top:14px"><p class="small muted" style="margin:0 0 12px">Pulls reach, clicks and boost results for every Instagram and Facebook post that mentions this home, and puts them on the sellers’ portal.</p><button class="btn" data-act="social-sync" ${ui.busy === 'social' ? 'disabled' : ''}>${ui.busy === 'social' ? 'Pulling from Metricool…' : 'Pull from Metricool'}</button>${ui.socialMsg ? `<p class="small" style="margin-top:10px">${esc(ui.socialMsg)}</p>` : ''}</div></details>
  <details style="margin-top:12px"><summary class="btn ghost" style="display:inline-flex">Log showing feedback</summary>
    <form data-form="live-show" style="margin-top:16px"><div class="field"><label for="ls-i">Interest</label><select id="ls-i" name="interest"><option>Strong interest</option><option>Some interest</option><option>Not for them</option><option>Second showing</option></select></div><div class="field"><label for="ls-f">Feedback (no buyer names)</label><textarea id="ls-f" name="fb" required placeholder="Loved the kitchen and the greenbelt; wondering about the yard size."></textarea></div><button class="btn">Share with the sellers</button></form></details>` : ''}
  </div>`;
}
const METRICOOL_BRAND = '6646044';
const SOCIAL_MATCH = /19917|145th st|homes\.ranchpnw\.com\/19917/i;
const mcDate = v => { const t = String(v || ''); return /^\d{12}/.test(t) ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)} ${t.slice(8, 10)}:${t.slice(10, 12)}` : t; };
async function socialSync() {
  ui.busy = 'social'; ui.socialMsg = ''; render();
  try {
    const from = new Date(LC_LISTED - 864e5).toISOString().slice(0, 19) + '-08:00', to = new Date(Date.now() + 864e5).toISOString().slice(0, 19) + '-08:00';
    const q = metrics => callTool('Metricool Social Media Management', 'getAnalyticsDataByMetrics', { brandId: METRICOOL_BRAND, from, to, metrics });
    // instagram: when, text, url, image, reach, views, interactions, spend, paid reach, paid clicks
    const [ig, fb] = await Promise.all([q(['IGPO02', 'IGPO03', 'IGPO06', 'IGPO05', 'IGPO14', 'IGPO28', 'IGPO24', 'IGPO26', 'IGPO19', 'IGPO22']).catch(() => null),
      q(['FBPO02', 'FBPO03', 'FBPO06', 'FBPO05', 'FBPO20', 'FBPO11', 'FBPO13', 'FBPO24', 'FBPO19', 'FBPO09']).catch(() => null)]);
    const rows = [], now = liveNow();
    [['instagram', ig], ['facebook', fb]].forEach(([net, p]) => ((p && p.rows) || []).filter(r => SOCIAL_MATCH.test(String(r[1] || '')) || SOCIAL_MATCH.test(String(r[2] || ''))).forEach(r =>
      rows.push([now, '19917 145th St E', net, mcDate(r[0]), r[2] || '', r[3] || '', r[4] || '', r[5] || '', r[6] || '', r[9] || '', r[7] || '', r[8] || ''])));
    if (!ig && !fb) throw new Error('Metricool didn’t respond');
    if (rows.length) await callTool('Google Sheets', 'append_values', { spreadsheetId: LIVE_SHEET, range: 'Social!A1', values: rows });
    ui.socialMsg = rows.length ? `${rows.length} post${rows.length === 1 ? '' : 's'} updated on the sellers’ portal.` : 'No posts about this home yet. Once the launch posts go out, pull again.';
  } catch (e) { ui.socialMsg = 'Not pulled — ' + ((e && e.message) || 'try again') + '.'; }
  ui.busy = null; render();
}
Object.assign(A, {
  'social-sync': () => socialSync(),
  'live-load': () => liveLoad(),
  'share-listing': async () => { try { if (navigator.share) { await navigator.share({ title: '19917 145th St E · Tehaleh', text: SHARE_TEXT, url: PUBLIC_PAGE }); return; } } catch (e) { if (e && e.name === 'AbortError') return; } copy(PUBLIC_PAGE); },
  'share-copy': () => copy(PUBLIC_PAGE),
  'share-copy-post': () => copy(SHARE_TEXT + '\n\nSee every room and book a private tour: ' + PUBLIC_PAGE),
  'oh-cancel': async (el) => { const id = el.dataset.id, o = ohFromId(id); if (!o) return;
    if (await liveAppend('Open houses', [id, '19917', o.label.split(' · ')[0], '', '', 'Canceled', liveNow()], 'Removed from the listing page.')) { applyOpenHouses([{ id, status: 'Canceled' }]); render(); } },
  'photo-open': () => { ui.photoOpen = true; ui.photoDraft = null; render(); },
  'photo-close': () => { ui.photoOpen = false; ui.photoDraft = null; render(); },
  'photo-mv': el => { const d = photoDraft(), i = d.list.indexOf(el.dataset.id), j = i + Number(el.dataset.d); if (i < 0 || j < 0 || j >= d.list.length) return; d.list.splice(i, 1); d.list.splice(j, 0, el.dataset.id); render(); },
  'photo-top': el => { const d = photoDraft(), i = d.list.indexOf(el.dataset.id); if (i <= 0) return; d.list.splice(i, 1); d.list.unshift(el.dataset.id); render(); },
  'photo-star': el => { const d = photoDraft(), id = el.dataset.id, f = d.featured.indexOf(id); if (f >= 0) d.featured.splice(f, 1); else { if (d.featured.length >= 9) return toast('The top grid holds 9. Unstar one first.'); d.featured.push(id); d.hidden = d.hidden.filter(x => x !== id); } render(); },
  'photo-hide': el => { const d = photoDraft(), id = el.dataset.id; if (d.hidden.includes(id)) d.hidden = d.hidden.filter(x => x !== id); else { d.hidden.push(id); d.featured = d.featured.filter(x => x !== id); } render(); },
  'photo-reset': () => { ui.photoDraft = { list: ALL_MEDIA.map(m => m.id), hidden: [], featured: DEFAULT_FEATURED.slice() }; render(); },
  'photo-save': async () => { const d = photoDraft(); ui.busy = 'photos'; render();
    const ok = await liveAppend('Photo layout', [liveNow(), '19917', JSON.stringify(d.list), JSON.stringify(d.hidden), JSON.stringify(d.featured), T().agent.name], 'Published. The listing page updates within a minute.');
    ui.busy = null; if (ok) { applyLayout({ order: d.list, hidden: d.hidden, featured: d.featured }); ui.layoutSaved = liveNow(); ui.photoOpen = false; ui.photoDraft = null; } render(); },
  'offer-mail': async (el) => { const t = el.dataset.t; ui.offerMail = Object.assign({}, ui.offerMail, { [t]: 'loading' }); render();
    try { const g = await callTool('Gmail', 'get_thread', { threadId: t, messageFormat: 'PLAIN_TEXT' }); ui.offerMail[t] = ((g && g.messages) || []).filter(x => !/no-?reply|do-?not-?reply|mailer-daemon|notifications?@/i.test(x.sender || '')); }
    catch (e) { ui.offerMail[t] = { error: (e && e.message) || 'not available' }; } render(); },
  'offer-accept': async (el) => { const n = +el.dataset.r, v = el.dataset.ver; if (ui.offerSure !== v) { ui.offerSure = v; return render(); }   // the confirm is for the offer as drawn, not a row number
    ui.offerSure = null; el.disabled = true; const res = await offerSetStatus(n, v); if (res.ok) toast('Marked accepted. The other offers stay saved.'); else deskRecFailed(res, el); render(); },
  'offer-tie': async (el) => { const n = +el.dataset.r, v = el.dataset.ver; if (ui.offerTieSure !== v) { ui.offerTieSure = v; return render(); }
    ui.offerTieSure = null; el.disabled = true; const res = await offerTie(n, v); if (res.ok) toast('Tied to this listing.'); else deskRecFailed(res, el); render(); },
  'offer-reopen': async (el) => { el.disabled = true; const res = await offerSetStatus(0); if (res.ok) toast('Back to comparing offers.'); else deskRecFailed(res, el); render(); },
  'tc-edit': (el) => { ui.tcEdit = el.dataset.k; ui.tcSure = null; render(); },
  'tc-editx': () => { ui.tcEdit = null; render(); },
  'tc-retry': (el) => { if ((ui.tcDraft || {})[el.dataset.k] === 'loading') return; if (ui.tcDraft) delete ui.tcDraft[el.dataset.k]; tcDraftFetch(el.dataset.k); render(); },   // a tap, so the shell can ask Chris to allow Gmail
  'tc-view': (el) => { const v = el.dataset.k + '#' + el.dataset.i; ui.tcView = ui.tcView === v ? null : v; render(); },
  'tc-send': (el) => { el.disabled = true; tcSendDesk(el.dataset.k); },
  'tc-savesend': (el) => { const f = el.closest('form'); if (!f) return; if (/\[\s*chris\b/i.test(f.subject.value + ' ' + f.body.value)) return toast('Fill in the [Chris …] spot first.');
    f.querySelectorAll('button').forEach(z => { z.disabled = true; }); el.textContent = 'Sending…'; tcSaveDesk(el.dataset.k, f.subject.value, f.body.value, true); },
  'tc-ci-send': (el) => { el.disabled = true; tcCheckinSendDesk(el.dataset.k); },
  'tc-pick': (el) => { (ui.tcPick = ui.tcPick || {})[el.dataset.k] = el.dataset.v; if (ui.tcCi) delete ui.tcCi[el.dataset.k]; ui.tcSure = null; render(); },
  'tc-unpick': (el) => { if (ui.tcPick) delete ui.tcPick[el.dataset.k]; if (ui.tcCi) delete ui.tcCi[el.dataset.k]; ui.tcSure = null; render(); },
  'tc-decdraft': async (el) => { const k = el.dataset.k, r = (ui.tcRows || []).find(x => tcKey(x) === k); if (!r) return;
    const c = tcCheckinOf(r), ed = (ui.tcCi || {})[k] || c, to = tcEmails(ed.to), cc = tcEmails(ed.cc);
    if (!to.length) return toast('Add who it goes to first.'); if (/\[\s*chris\b/i.test(ed.subject + ' ' + ed.body)) return toast('Fill in the [Chris …] spot first.');
    if (!String(ed.body || '').trim()) return toast('The message is empty.');
    el.disabled = true; el.textContent = 'Saving…';
    try { const msg = { to, subject: ed.subject, body: ed.body, htmlBody: tcTextHtml(ed.body), includeSignature: true }; if (cc.length) msg.cc = cc; if (tcReplyId(r)) msg.replyToMessageId = tcReplyId(r);
      await callTool('Gmail', 'create_draft', msg); ui.tcCalls = Object.assign({}, ui.tcCalls, { [k]: 'Handled' }); if (ui.tcCi) delete ui.tcCi[k];
      await liveAppend("'TC feedback'", [liveNow(), r[1], k, 'Handled', ('Picked option ' + ((c.pick && c.pick.key) || '?') + ' (' + ((c.pick && c.pick.label) || '') + ') and saved it to Gmail drafts from the Desk.\n\nAS SAVED:\nSubject: ' + ed.subject + '\n\n' + ed.body).slice(0, 45000)], 'Saved to your Gmail drafts.'); }
    catch (e) { el.disabled = false; el.textContent = 'Save to Gmail drafts'; toast('Not saved — ' + ((e && e.message) || 'try again') + '.'); }
    render(); },
  'tc-skip': async (el) => { const k = el.dataset.k, r = (ui.tcRows || []).find(x => tcKey(x) === k); if (!r) return; ui.tcCalls = Object.assign({}, ui.tcCalls, { [k]: 'Skipped' }); if (ui.tcCi) delete ui.tcCi[k]; render();
    await liveAppend("'TC feedback'", [liveNow(), r[1], k, 'Skipped', 'Skipped on the Desk'], 'Skipped. Your TC learns from that too.'); },
  'tc-fix': (el) => { ui.tcFix = el.dataset.k; render(); },
  'tc-fixx': () => { ui.tcFix = null; render(); },
  'tc-handled': async (el) => { const k = el.dataset.k, r = (ui.tcRows || []).find(x => tcKey(x) === k); if (!r) return; ui.tcCalls = Object.assign({}, ui.tcCalls, { [k]: 'Handled' }); render();
    await liveAppend("'TC feedback'", [liveNow(), r[1], k, 'Handled', 'Marked on the Desk'], 'Cleared.'); },
  'offer-mail-close': (el) => { delete (ui.offerMail || {})[el.dataset.t]; render(); },
  'asset-copy': async (el) => { logDesign(activeLook(), el.dataset.t || '', 'copied link'); try { await navigator.clipboard.writeText(el.dataset.u); el.textContent = 'Copied'; } catch (e) { el.textContent = el.dataset.u; } },
  'show-fbok': async (el) => {
    const x = showList().find(s => s.key === el.dataset.k); if (!x) return;
    ui.fbOk = Object.assign({}, ui.fbOk, { [x.key]: 1 }); render();
    await liveAppend('Hub done', [liveNow(), 'fb:' + x.key, 'Feedback received', street() + ' · ' + (x.agent || 'Agent')], 'Removed. Feedback is in.');
  },
  'show-fb': async (el) => {
    const x = showList().find(s => s.key === el.dataset.k); if (!x || !x.email) return;
    const first = String(x.agent || '').split(' ')[0] || 'there';
    const body = `Hi ${first},\n\nThank you for showing ${street()} on ${new Date(x.at).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })} at ${new Date(x.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. Would you mind sharing a little feedback? A few words on each is perfect:\n\n1. What did your buyers like most?\n2. Anything that gave them pause?\n3. How does it compare with other homes they've seen?\n4. Is it a contender?\n\nIf they have any questions, I'm happy to help. My direct line is ${T().agent.phone}.\n\nThank you!`;
    try { await callTool('Gmail', 'create_draft', { to: [x.email], subject: 'Feedback on ' + street() + '?', body: body + '\n\n— ' + T().agent.name, includeSignature: true });
      ui.fbDone = Object.assign({}, ui.fbDone, { [x.key]: 1 }); toast('Draft saved in Gmail. Review and send.'); render(); }
    catch (e) { toast((e && e.message && /address/i.test(e.message)) ? e.message : 'Couldn’t save the draft. Try again.'); }
  },
  'portal-copy': () => copy(`${sellerNames()} — your seller portal is live: ${PORTAL_URL}\nYour code: ${portalCode()}\nYou'll see visits, interest, everything we're doing to market the home, and showing feedback as it comes in. Your share link for social media is on the page too.`)
});
Object.assign(FORMS, {
  'live-update': async f => { const b = f.querySelector('button'); b.disabled = true; if (await liveAppend('Seller updates', [liveNow(), '19917 145th St E', f.headline.value.trim(), f.msg.value.trim(), T().agent.name], 'Posted. ' + sellerNames() + ' will see it on their portal.')) f.reset(); b.disabled = false; },
  'live-mk': async f => { const b = f.querySelector('button'); b.disabled = true; if (await liveAppend('Marketing', [liveNow(), '19917 145th St E', f.what.value, f.reach.value.trim(), f.notes.value.trim()], 'Added to the sellers’ timeline.')) f.reset(); b.disabled = false; },
  'live-portal': async f => { const v = n => f[n].value.replace(/[^\d]/g, ''); const rows = []; if (v('zv') || v('zs')) rows.push([liveNow(), '19917 145th St E', 'Zillow', v('zv'), v('zs'), '']); if (v('rv') || v('rs')) rows.push([liveNow(), '19917 145th St E', 'Redfin', v('rv'), v('rs'), '']);
    if (!rows.length) return toast('Add at least one number.'); const b = f.querySelector('button'); b.disabled = true;
    try { await callTool('Google Sheets', 'append_values', { spreadsheetId: LIVE_SHEET, range: 'Portals!A1', values: rows }); toast('Updated. The sellers see it now.'); f.reset(); } catch (e) { toast('Not saved — try again.'); } b.disabled = false; },
  'oh-add': async f => {
    const day = f.day.value, s = f.start.value, e = f.end.value;
    if (!/^\d{4}-\d\d-\d\d$/.test(day)) { toast('Pick a day.'); return; }
    if (e <= s) { toast('The end time needs to be after the start.'); return; }
    const id = 'OH-' + day.replace(/-/g, '') + '-' + s + '-' + e, o = ohFromId(id);
    if (!o || o.end < Date.now()) { toast('That time has already passed.'); return; }
    const [, sl, el] = /· (.+) – (.+)$/.exec(o.label) || [];
    ui.busy = 'oh'; render();
    const ok = await liveAppend('Open houses', [id, '19917', o.label.split(' · ')[0], sl || '', el || '', 'Published', liveNow()], 'Published · ' + o.label);
    ui.busy = null; if (ok) { applyOpenHouses([{ id, status: 'Published' }]); ui.ohOpen = false; } render();
  },
  'live-show': async f => { const b = f.querySelector('button'); b.disabled = true; if (await liveAppend('Showings', [liveNow(), '19917 145th St E', f.interest.value, f.fb.value.trim()], 'Shared with the sellers.')) f.reset(); b.disabled = false; }
});
document.addEventListener('change', e => { if (e.target && e.target.id === 'lm-w') { const r = e.target.selectedOptions[0].dataset.reach, i = document.getElementById('lm-r'); if (i && r && !i.value) i.value = r; } });


/* ---------- seller questions and the improvement tools for this home (source/app/src/improve.js) ---------- */
function improveBlock() {
  if (!isStaff() || typeof ImproveUI === 'undefined') return '';
  const items = ImproveUI.needs().filter(x => !/^Weekly review/.test(x.t)), qs = ImproveUI.questionsFor(street());
  const recent = qs.filter(x => x.r[4]).slice(-4).reverse();
  return `<div class="sharebar" id="sellerq"><div class="eyebrow">Seller questions</div>
    ${items.length ? items.map(x => `<div style="margin-top:12px"><div class="small" style="font-weight:600">${esc(x.t)}</div><div class="small muted" style="margin:4px 0 8px">${esc(x.s)}</div>${x.acts}</div>`).join('') : '<p class="small muted" style="margin:6px 0 0">Nothing waiting. Sellers ask in their portal (“Ask Chris”); facts from the contract are answered for you, anything else comes here.</p>'}
    ${recent.length ? `<details style="margin-top:12px"><summary class="small muted" style="cursor:pointer">Recent questions (${recent.length})</summary>${recent.map(x => `<p class="small" style="margin:8px 0 0">“${esc(x.r[4])}”<br><span class="muted">${esc(x.r[6] || 'Not answered yet')}</span></p>`).join('')}</details>` : ''}
    ${ImproveUI.tools()}</div>`;
}

/* ---------- what changed for this home (rule 22): the same feed the Office shows ---------- */
function whatChangedDesk() {
  if (!isStaff()) return '';
  const n = (street().match(/^\d{3,6}/) || [])[0], wk = Date.now() - 14 * 864e5;
  const r = (ui.whatRows || []).filter(x => n && String(x[1]).indexOf(n) === 0 && whenMs(x[0]) > wk).slice(-5).reverse();
  if (!r.length) return '';
  return `<div class="sharebar"><div class="eyebrow">What changed</div>${r.map(x => `<div class="small" style="margin-top:10px"><b>${esc(x[2])}</b><br><span class="muted">${esc(x[0])} · updated ${esc(x[3])}</span></div>`).join('')}</div>`;
}
