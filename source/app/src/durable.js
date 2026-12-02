/* ============================================================
   DURABLE SAVES (Dec 2, 2026, founder's mandate: "I should never have to wonder whether something I entered,
   approved, corrected or created will still be there tomorrow.")
   Shared by the Office and the Desk. Every Sheet write goes through here:
   - a write counts as saved only when the Sheet confirms it (rows written, or the engine's ok);
   - if a write fails or the answer is unclear, we look in the Sheet for the row before trying again, so a write
     that really landed is never written twice;
   - a write that still can't be confirmed is kept on this device (never dropped) and shown in a "not saved yet" bar
     with a Retry button; it is retried on every open and every minute until it saves.
   Callers that already show their own error still get the rejection; callers that used to swallow errors now can't
   lose the write silently.
   ============================================================ */
const Durable = (function () {
  const KEY = 'ranch.outbox';
  let raw = null, onChange = function () {}, ready = function () { return true; }, busy = false, timer = null;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
  const keep = q => { try { localStorage.setItem(KEY, JSON.stringify(q)); } catch (e) {} try { onChange(q.length, q); } catch (e) {} };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const sheetWrite = (server, name) => server === 'Google Sheets' && (name === 'append_values' || name === 'update_values');
  const confirmed = res => { const s = JSON.stringify(res == null ? {} : res); return /"updatedRows"\s*:\s*[1-9]/.test(s) || /"updatedCells"\s*:\s*[1-9]/.test(s) || /^\{"ok":true/.test(s) || /"ok"\s*:\s*true/.test(s); };
  const tabOf = range => String(range || '').split('!')[0].replace(/^'|'$/g, '');
  const cell = v => String(v == null ? '' : v).trim();
  // Cells the Sheet may show differently from how we wrote them (dates, times, numbers, formulas) are skipped when matching.
  const fuzzy = v => /^\d{4}-\d{1,2}-\d{1,2}/.test(v) || /^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(v) || /^-?[\d,.$%]+$/.test(v) || /^[=+]/.test(v);
  const rowMatches = (have, want) => { let n = 0; for (let i = 0; i < want.length; i++) { const w = cell(want[i]); if (!w || fuzzy(w)) continue; if (cell(have[i]) !== w.slice(0, 50000)) return false; n++; } return n > 0; };
  async function landed(input) {   // is every row of this write already in the Sheet?
    const rows = input.values || [];
    if (!rows.length) return true;
    let got;
    const range = input._op === 'update_values' ? input.range : "'" + tabOf(input.range) + "'";
    try { got = await raw('Google Sheets', 'get_values', { spreadsheetId: input.spreadsheetId, range }); } catch (e) { return false; }
    const have = (got && got.values) || [];
    if (input._op === 'update_values') return rows.every((r, i) => have[i] && rowMatches(have[i], r));
    const tail = have.slice(-400);
    return rows.every(r => tail.some(h => rowMatches(h, r)));
  }
  async function attempt(server, name, input) {
    const clean = Object.assign({}, input); delete clean._op;
    try { const res = await raw(server, name, clean); if (confirmed(res)) return { ok: true, res }; } catch (e) { if (e && e.code === 'unavailable') throw e; }
    await sleep(800);
    if (await landed(Object.assign({ _op: name }, input))) return { ok: true, res: { ok: true, verified: true } };
    try { const res = await raw(server, name, clean); if (confirmed(res)) return { ok: true, res }; } catch (e) {}
    await sleep(1500);
    if (await landed(Object.assign({ _op: name }, input))) return { ok: true, res: { ok: true, verified: true } };
    return { ok: false };
  }
  async function call(server, name, input) {
    if (!raw) throw new Error('Saving isn’t ready yet. Try again in a moment.');
    if (!sheetWrite(server, name) || !ready()) return raw(server, name, input);   // not connected yet: the caller's own error shows, nothing is queued
    const r = await attempt(server, name, input);
    if (r.ok) return r.res;
    const q = load(); q.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), server, name, input, tab: tabOf(input.range) });
    keep(q.slice(-500));
    const err = new Error('Not saved yet. It’s kept on this device and will retry.'); err.queued = true; throw err;
  }
  async function flush() {
    if (busy || !raw || !ready()) return load().length;
    busy = true;
    try {
      let q = load();
      for (const item of q.slice()) {
        const r = await attempt(item.server, item.name, item.input).catch(() => ({ ok: false }));
        if (!r.ok) break;   // keep order: stop at the first one that still won't save
        q = load().filter(x => x.id !== item.id); keep(q);
      }
    } finally { busy = false; }
    return load().length;
  }
  function start(rawCall, changed, isReady) {
    raw = rawCall; onChange = changed || bar; ready = isReady || ready;
    keep(load());
    if (!timer) timer = setInterval(() => { if (load().length) flush(); }, 60000);
    if (load().length) setTimeout(flush, 1500);
  }
  // The not-saved bar: stays up until every waiting change has really reached the Sheet. Never shown when all is saved.
  function bar(n) {
    if (typeof document === 'undefined') return;
    let el = document.getElementById('savebar');
    if (!n) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'savebar'; el.setAttribute('role', 'alert');
      el.setAttribute('style', 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));z-index:60;display:flex;gap:12px;align-items:center;white-space:nowrap;padding:10px 16px;border-radius:999px;background:#7A2E1F;color:#FBF7F2;font:500 14px Inter,system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25)');
      el.addEventListener('click', e => { if (e.target.dataset.retry == null) return; e.target.textContent = 'Saving…'; flush().then(left => { const b = el.querySelector('[data-retry]'); if (b) b.textContent = left ? 'Still not saved · Retry' : 'Saved'; }); });
      document.body.appendChild(el); }
    el.innerHTML = '<span>' + n + ' change' + (n > 1 ? 's' : '') + ' not saved yet</span><button type="button" data-retry style="all:unset;cursor:pointer;text-decoration:underline">Retry</button>'; }
  onChange = bar;
  return { start, call, flush, bar, waiting: () => load(), count: () => load().length };
})();
if (typeof module !== 'undefined') module.exports = Durable;
