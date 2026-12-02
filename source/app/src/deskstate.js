/* ============================================================
   ONE DESK, EVERY DEVICE (Dec 2, 2026). The Desk's working state used to live in two places that never met: the claude.ai Desk saved
   to that artifact's own storage, and office.ranchpnw.com/desk only to the browser it was used in. Now every copy also keeps it in
   Chris's Sheet (tab "Desk state <listing>", one row per piece of up to 45,000 characters), so a change made on the phone is there on
   the laptop, in either copy.
   Safe by design: before writing, the Sheet's revision is read. If another device saved something newer since this one last loaded,
   nothing is overwritten: the newer version is loaded here, and what this device had is kept as a local backup (never thrown away).
   ============================================================ */
const DeskState = (function () {
  const PART = 45000, ROWS = 80;
  function create(o) {   // o: { call(server, tool, input), sheet, key, store? }
    const tab = "'Desk state " + o.key + "'", st = o.store || (typeof localStorage !== 'undefined' ? localStorage : null);
    let known = 0;   // the revision this device last loaded or saved
    async function read() {
      const r = await o.call('Google Sheets', 'get_values', { spreadsheetId: o.sheet, range: tab + '!A1:D' + (ROWS + 1) });
      const rows = ((r && r.values) || []).slice(1).filter(x => x && x[0] === o.key && x[3] != null && x[3] !== '');
      if (!rows.length) return { rev: 0, json: null };
      const rev = Number(rows[0][1]) || 0;
      if (rows.some(x => Number(x[1]) !== rev)) return { rev: rev, json: null, torn: true };   // a half-finished write: don't trust it
      rows.sort((a, b) => Number(a[2]) - Number(b[2]));
      return { rev: rev, json: rows.map(x => String(x[3]).replace(/^~/, '')).join('') };   // each piece is stored as "~" + text so the Sheet never reads it as a formula
    }
    async function load() { const s = await read(); if (s.json) known = s.rev; return s; }
    async function save(body, rev, have) {   // have: the newest revision this device already holds by another route (the artifact's own sync)
      const cur = await read();
      if (cur.rev > Math.max(known, have || 0) && cur.json) {   // someone else saved after this device loaded: theirs is newer
        try { if (st) st.setItem('lc.state.backup.' + Date.now(), body); } catch (e) {}
        known = cur.rev; return { conflict: true, remote: cur };
      }
      const parts = []; for (let i = 0; i < body.length; i += PART) parts.push(body.slice(i, i + PART));
      if (parts.length > ROWS) throw new Error('Desk state too large for the Sheet (' + body.length + ' characters)');
      const values = [['Key', 'Rev', 'Part', 'Text']].concat(parts.map((p, i) => [o.key, String(rev), String(i), '~' + p]));
      while (values.length < ROWS + 1) values.push(['', '', '', '']);   // clears pieces left from a longer earlier save
      await o.call('Google Sheets', 'update_values', { spreadsheetId: o.sheet, range: tab + '!A1:D' + (ROWS + 1), values: values });
      const back = await read();   // verified write: the Sheet must now hold exactly this revision and text
      if (back.rev !== rev || back.json !== body) throw new Error('Desk state did not read back the same');
      known = rev; return { ok: true };
    }
    return { load, save, known: () => known, tab: tab };
  }
  return { create };
})();
if (typeof module !== 'undefined') module.exports = DeskState;
