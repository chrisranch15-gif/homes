/* ---------- R6 · Writes that matter, by record identity (source/app/src/records.js) ----------
   Shared by the Office (source/office/index.html, injected at the Records marker by inject_sites.py) and the Desk (build.py).
   The plan block below is a copy of the one in source/apps-script/Code.gs, kept identical (source/apps-script/test_records.js). */
/* ---------- R6 record plan: BEGIN (this block is identical in source/apps-script/Code.gs and source/app/src/records.js; test_records.js checks) ----------
   Writes that matter (an offer's status, a marketing change's OK, an improvement call, a seller question's answer) find their record by
   its id, or, before the record has one, by its exact words; check the version (a fingerprint of the record's own cells) the screen read;
   and only then say which cells change. Nothing here reads or writes the Sheet: the engine (record_) runs this plan under its lock,
   and the Office and the Desk use the same functions to say which records they showed, so both sides agree on what is meant. */
const REC_TABS = {
  'Offers': { width: 17, id: 18, bind: 19 },     // A Received .. Q SOC asked; R Record id; S Listing (which listing it was made on, tied by Chris)
  'Marketing changes': { width: 7, id: 8 },      // A When .. G Note; H Record id
  'Improvement review': { width: 14, id: 15 },   // A Week of .. N Undo; O Record id
  'Seller questions': { width: 11, id: 12 }      // A When asked .. K Source of the answer; L Record id
};
const REC_KINDS = { offer: 'Offers', bind: 'Offers', mchange: 'Marketing changes', review: 'Improvement review', answer: 'Seller questions' };
const REC_ID = /^rec-[a-z0-9]{8,32}$/, REC_CHANGED = 'This changed since you opened it. Refresh.';
const REC_CONFLICT = 'This changed while it was saving, so I stopped. Check it in the Sheet before you tap again.', REC_OFFICE = 'Open the Office to do this.';
const REC_HELD = 'This is still being finished. Check What happened.';
const REC_CALLS = /^(Approve|Not quite|None of these|I don't understand|Skip|Picked [A-D])$/;
function recCells_(row, width) { const out = []; for (let i = 0; i < width; i++) { const v = row ? row[i] : ''; out.push(v === null || v === undefined ? '' : String(v)); } return out; }
// the record's version: a 53-bit fingerprint of its own cells (never its id), as the Sheet displays them
function recFp_(row, width) {
  const s = JSON.stringify(recCells_(row, width)); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'v' + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
// a record's version: its own cells, and its Listing cell when that has words (so a row never tied reads as it did before that column)
function recVer_(tab, row) { const t = REC_TABS[tab], c = recCells_(row, t.width), b = t.bind ? String((row && row[t.bind - 1]) || '').trim() : '';
  return b ? recFp_(c.concat([b]), t.width + 1) : recFp_(c, t.width); }
function recIdOf_(tab, row) { const id = String((row && row[REC_TABS[tab].width]) || '').trim(); return REC_ID.test(id) ? id : ''; }
// what a screen sends for a record it shows: its id (blank until the engine gives it one) and the version it read
function recRef_(tab, row) { return { id: recIdOf_(tab, row), ver: recVer_(tab, row) }; }
function recHome_(s) { const m = String(s || '').toLowerCase().replace(/street/g, 'st').replace(/[^a-z0-9 ]/g, ' ').match(/^\s*(\d+)\s+(\S+)(?:\s+(\S+))?/); return m ? m.slice(1).filter(Boolean).join(' ') : ''; }
function recAccepted_(st) { st = String(st || ''); return /accept|mutual|pending|under contract/i.test(st) && !/not accepted|unaccepted/i.test(st); }
function recWho_(r) { const t = String(r[2] || 'Offer'), m = /\(([^)]+)\)/.exec(t); return m ? m[1] : t.trim().split(/\s+/).slice(-1)[0]; }
// Which listing an offer belongs to (R6, Dec 6 review). A listing is a home (its whole street address, unit and direction included, and
// its city) and a transaction (the Listings row it was listed on: its tag, from the row's portal code, or from its address and city
// when it has none yet). Only a listing with its portal code has a tag anyone writes: before its code, nothing is tied to it. Two rows of
// one home with the same tag (the same portal code, or neither with one) can't be told apart: nothing counts for either until one gets
// its own code. An offer counts for a listing only on a verified binding:
//  - its Listing cell (Offers S) carries that listing's tag: tied when it was logged from that listing, or by Chris's tap; or
//  - with no tag, its address names that home's whole street address and exactly its city (", WA" and a ZIP aside; or the City cell's
//    words outside a bracket, "Bonney Lake (Tehaleh)" also being "Bonney Lake"), that home was listed only once, and the offer isn't
//    dated before the listing's Listed date.
// A Removed Listings row with its own portal code is still that home's earlier listing (its tag and date stay evidence; it's never on
// the market); a Removed copy of a live listing (its tag, in any spelling) is set aside, and one without a code only marks its tag as once
// there (old); either one on another Listed date says the home was listed before (prior), so no untied row binds by its address alone. A tag
// that names no listing at all (its row deleted, or a code changed by hand) is never read as untied: the row is unclear until Chris
// ties it.
// Anything less is a candidate, never a match: an offer without a city, a city that only starts the same ("Bonney Lake Heights"), or a
// home listed more than once (an old offer at the same address is never the new listing's). A candidate is shown and holds the
// listing's saves and the ripple until it's tied; nothing is moved for it. Listings rows are one home only when street address and
// city agree word for word, so a row never borrows another row's city.
const REC_SHORT = { street: 'st', avenue: 'ave', av: 'ave', road: 'rd', drive: 'dr', lane: 'ln', court: 'ct', place: 'pl', boulevard: 'blvd', highway: 'hwy', parkway: 'pkwy', terrace: 'ter',
  circle: 'cir', north: 'n', south: 's', east: 'e', west: 'w', northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw', apartment: 'unit', apt: 'unit', suite: 'unit', ste: 'unit', washington: 'wa' };
function recAddr_(s) { const out = []; String(s || '').toLowerCase().replace(/#/g, ' unit ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).forEach(w => { if (!w) return; w = REC_SHORT[w] || w;
  if (!(w === 'unit' && out[out.length - 1] === 'unit')) out.push(w); }); return out.join(' '); }
function recTok_(s) { const a = recAddr_(s); return a ? a.split(' ') : []; }
function recPre_(x, y) { if (x.length > y.length) return false; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; }   // y starts with x
function recPlace_(c) { return c.filter((w, i) => w !== 'wa' && w !== 'usa' && w !== 'us' && !/^\d{5}$/.test(w) && !(/^\d{4}$/.test(w) && /^\d{5}$/.test(c[i - 1] || ''))); }   // city words only: never the state, a ZIP (or the +4 right after it) or the country
const REC_GONE = /sold|closed|expired|withdrawn|cancel/i;   // a Listings status that is off the market
function recTagIn_(s) { const m = /\bL-([a-z0-9]{8})\b/i.exec(String(s || '')); return m ? 'L-' + m[1].toLowerCase() : ''; }   // a listing tag written in a cell
// a Listings row's transaction tag (A address, B city, H portal code): never the portal code itself, which is a sign-in. Without a code,
// its address and city words (", WA" or a ZIP aside, so a respelled city is the same listing)
function recTag_(r) { r = r || []; const code = String(r[7] || '').trim().toUpperCase();
  return 'L-' + recFp_([code ? 'code ' + code : 'row ' + recAddr_(r[0]) + ' | ' + recPlace_(recTok_(r[1])).join(' ')], 1).slice(1, 9).padStart(8, '0'); }
// a date cell as yyyy-mm-dd, whether it reads as a Date (the engine) or as the Sheet shows it (the screens); other words as written
function recDay_(v) { const s = String(v == null ? '' : v).trim(); if (!s) return '';
  const m = !(v instanceof Date) && /^(\d{4})-(\d\d)-(\d\d)(?:[ T]|$)/.exec(s); if (m) return m[1] + '-' + m[2] + '-' + m[3];   // "2026-12-06" or "2026-12-06 14:05" as written, the same in every browser
  const d = v instanceof Date ? v : new Date(s.replace(/^(\d{4})-(\d\d)-(\d\d)$/, '$1/$2/$3')), p = n => String(n).padStart(2, '0');
  return isNaN(d) ? s : d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function recCity_(x, y) { const n = Math.min(x.length, y.length); for (let i = 0; i < n; i++) if (x[i] !== y[i]) return false; return true; }   // a row's city agrees when every word matches as far as the shorter goes; a row without one agrees with any (it then binds only where its street address names one home)
// the Listings tab (A address, B city, D status, H portal code) as homes: { a: street address words, c: city words, names: the city
// as it may be written (exactly), tags: every listing of it (and Removed ones with their own code), rows: how many listings it has had,
// dup: two live rows share a tag (the same row written twice, its code, Listed date, status, price and city alike, is one listing), coded: the tags made from
// a portal code (the only ones written into a row), day: each listing's Listed date, pre: each listing's tag before its code, sig: its row as
// written, old: the tags of Removed rows without a code, prior: a Removed row on another Listed date (an earlier listing), live: a
// row not Removed, cur: its listings on the market, last: its latest listing not Removed (by Listed date), bad: the row of the listing it
// is now when that row's own address and city disagree (recClash_; [A, B, kind]): such a home binds nothing until Chris fixes it }
function recHomes_(listings, pool) { const out = [], gone = r => /removed/i.test(String((r || [])[3] || ''));   // live rows first: a Removed row is only evidence
  (listings || []).filter(r => !gone(r)).concat((listings || []).filter(gone)).forEach(r => { r = r || []; let a = recEnd_(recTok_(r[0]), 2); const w = recTok_(r[1]), c = recPlace_(w), c2 = recPlace_(recTok_(String(r[1] || '').replace(/\([^)]*\)/g, ' ')));
    if (a.length < 2 || /^address$/i.test(String(r[0]).trim())) return;
    const clash = !gone(r) && recClash_(r);   // its own A and B disagree: while it's the home's listing now, the home binds nothing until Chris fixes the row
    [w, c].some(v => v.length && a.length > v.length + 1 && recPre_(v, a.slice(a.length - v.length)) && (a = a.slice(0, a.length - v.length)));   // the city written in the address too, as the City column has it ("\u2026, Bonney Lake, WA") or as its city words
    let h = out.filter(x => x.a.join(' ') === a.join(' ') && x.c.join(' ') === c.join(' '))[0];   // one home per street address and city exactly: a row without its city is never merged into one with a city (or the other way), so it never borrows one
    const tag = recTag_(r), day = recDay_(r[8]), code = String(r[7] || '').trim(), st = String(r[3] || ''), sig = [st, r[2], r[1]].map(v => String(v || '').trim().toLowerCase()).join('|'), who = recSellers_(r[4]), near = x => x.live && recCould_(recRowAt_(r), x);   // near: a live home this row's street (or a shorter form of it) and city could be
    const same = gone(r) && (h && h.tags.indexOf(tag) >= 0 ? h : out.filter(x => x.live && x.tags.indexOf(tag) >= 0)[0]);
    if (same) { if ((code ? day && same.day[tag] !== day || recOthers_(who, same.who[tag]) : !(day && same.day[tag] === day && recSameSellers_(who, same.who[tag])))) same.prior = true; return; }   // a Removed copy of a live listing (its tag): set aside, and evidence of an earlier listing unless it's surely the same one (its code; without one, its Listed date) and its sellers don't differ
    if (gone(r) && !code) { out.filter(x => x === h || near(x)).forEach(x => {   // its home, and each listed home its street and city could be
        if (day && Object.keys(x.pre).some(t => x.pre[t] === tag && x.day[t] === day && recSameSellers_(who, x.who[t]))) return;   // the live row before its code: the same Listed date (never two blanks) and the same sellers, both named
        if (x.old.indexOf(tag) < 0) x.old.push(tag); x.prior = true; }); return; }   // a Removed row without a code: never a home of its own; unless it's the live row before its code (same Listed date), evidence of an earlier listing
    if (!h) out.push(h = { a: a, c: c, names: [c, c2].map(v => v.join(' ')).filter((v, i, l) => v && l.indexOf(v) === i), badT: {}, tags: [], rows: 0, dup: false, coded: [], day: {}, pre: {}, sig: {}, who: {}, old: [], prior: false, live: false, cur: [], last: '', at: '' });
    if (clash) h.badT[tag] = [String(r[0]).trim(), String(r[1] || '').trim(), clash];   // badT: each listing (by tag) whose row's address and city disagree
    if (gone(r)) { h.tags.push(tag); h.rows++; h.coded.push(tag); h.day[tag] = day; h.who[tag] = who; out.forEach(x => { if (x !== h && near(x)) x.prior = true; }); return; }   // an earlier listing with its own code (and history for each listed home it could be)
    if (h.tags.indexOf(tag) < 0) { h.tags.push(tag); h.rows++; if (code) h.coded.push(tag); h.day[tag] = day; h.pre[tag] = recTag_([r[0], r[1]]); h.sig[tag] = sig; h.who[tag] = who; } else if (!(code && day && h.day[tag] === day && h.sig[tag] === sig)) h.dup = true;   // the same row written twice (code, Listed date, status, price and city all alike) is one listing
    h.live = true; if (!REC_GONE.test(st) && h.cur.indexOf(tag) < 0) h.cur.push(tag);
    if (!h.last || day >= h.at) { h.last = tag; h.at = day; } });   // the latest Listed date (a row without one counts as the oldest; a tie goes to the lower row)
  out.forEach(h => { const l = recLive_(h); h.bad = (l ? [l] : h.cur.length ? h.cur : Object.keys(h.badT)).filter(t => h.badT[t]).map(t => h.badT[t]); });   // bad: the listing it is now disagrees with itself (an earlier listing's row never holds a clean new one); with no one listing now, any on the market
  out.forEach(h => { h.n = (pool || listings || []).filter(r => recCould_(recRowAt_(r || []), h)).length; });   // n: every Listings row ever (Removed, copies, any spelling, any city; pool: the whole tab) that could be this home
  return out; }
// a Listings row's street read on its own, never with B's help: A up to its first comma (a unit after it kept; a state or ZIP at its end
// set aside), so a city written in A never hides the street. null for a header or a row too short to read.
function recRowAt_(r) { if (!r[0] || /^address$/i.test(String(r[0]).trim())) return null; const parts = String(r[0]).split(','); let k = 1; while (k < parts.length && /^\s*(#|(unit|apt|apartment|suite|ste)\b)/i.test(parts[k])) k++;
  const s = recEnd_(recTok_(parts.slice(0, k).join(' ')), 2), b = String(r[1] || '');
  return s.length < 2 ? null : { s: s, c: [recPlace_(recTok_(b)), recPlace_(recTok_(b.replace(/\([^)]*\)/g, ' ')))], unsure: (parts.length < 2 && !String(r[1] || '').trim()) || recLoose_(s) }; }   // c: its city in B (as written, and without a part in brackets); unsure: where its street ends and a city begins can't be told (no comma and no city in B, or recLoose_)
// whether a Listings row's own address (A) and city (B) disagree, so neither can be trusted to say which home it is: the last city written
// in A after the comma that ends its street isn't B's (a lot, space, unit or other number, a state or ZIP, and a part in brackets
// (or country) set aside; Mt and Mount, Ft and Fort, St and Saint, Pt for Port or Point, Is, Pk, Hts, Hbr, Lk, Vly, Bch, Spgs, Ctr, Crk and Fed alike; a neighborhood before the city, or one part of B, is fine), a city in A is B's city without the direction it starts with ("\u2026, Wenatchee"
// with East Wenatchee), a direction on its own between A's commas that a unit or B's city could take, or B's city starting with a
// direction run into A with no comma before it ("#5-E Wenatchee" or "Unit 5 E Wenatchee" with East Wenatchee: that direction could be
// the unit's or the street's). Such a listing binds nothing on any path (its address, a tag, a tie or the memory) until Chris fixes the
// row. A county, "City of" or "Unincorporated" in B or in A's city parts is 'unsure': which city it is can't be proved, so it's held too.
// A street that, with only a proved city (B's, at its end) set aside, doesn't end in a street type word and at most a direction and a
// unit is 'run' too (recStreetOk_): "100 Main St Seattle" with Tacoma, or "100 Broadway", can't be told from a longer street.
const REC_TOWN = { mount: 'mt', fort: 'ft', saint: 'st', port: 'pt', point: 'pt', island: 'is', park: 'pk', heights: 'hts', harbor: 'hbr', lake: 'lk', valley: 'vly', beach: 'bch', springs: 'spgs', center: 'ctr', creek: 'crk', federal: 'fed' };
function recClash_(r) {   // '' when they agree; 'city' when A names another city; 'run' when where A's street ends can't be told; 'unsure' when which city can't be proved
  const key = w => w.map(x => REC_TOWN[x] || x).join('');   // a city's words as one key (SeaTac and Sea-Tac alike)
  const place = x => { const w = recPlace_(recTok_(String(x || '').replace(/\([^)]*\)/g, ' ')));   // a part's city words: a part in brackets, a state, ZIP or country set aside
    return (w.length > 1 || w[0] !== 's') && w.every(v => ['wash', 'state', 'united', 'states', 'of', 'america', 'u', 's', 'a'].indexOf(v) >= 0) ? [] : w; };
  const B = String(r[1] || ''), A = String(r[0] || ''), parts = A.split(','); let k = 1; while (k < parts.length && /^\s*(#|(unit|apt|apartment|suite|ste)\b)/i.test(parts[k])) k++;
  const bk = place((/\(([^)]*)\)/.exec(B) || [])[1] || ''), b0 = B.split(/,|\s-\s|\//).map(place).filter(w => w.length), bp = b0.length ? b0 : bk.length ? [bk] : []; if (!bp.length) return recStreetOk_(recEnd_(recTok_(parts.slice(0, k).join(' ')), 2)) ? '' : 'run';   // B's city parts ("Bonney Lake, Tehaleh", "Puyallup - South Hill", "East Wenatchee/Douglas")
  if ([B].concat(parts.slice(k)).some(x => (w => w.some((v, i) => /^(county|co|cnty|cty|unincorporated)$/.test(v) || (v === 'city' && w[i + 1] === 'of')))(recTok_(x)))) return 'unsure';   // a county, "City of" or "Unincorporated" in its city: which city it is can't be proved, so it's held
  const bs = [[].concat.apply([], bp)].concat(bp), names = bs.concat([bk]).filter(v => v.length).map(key);   // B whole, each of its parts, or only the part in brackets ("Bonney Lake (Tehaleh)")
  const s = recEnd_(recTok_(parts.slice(0, k).join(' ')), 2), lone = x => (w => w.length === 1 && REC_DIRS.test(w[0]))(place(x)), dir = bs.some(v => REC_DIRS.test(v[0]));
  if (parts.slice(k).some(lone) && (s.indexOf('unit') >= 0 || dir)) return 'run';   // a direction on its own between commas: the street's only when there's no unit and no city starting with one it could be ("4242 Practice Ln, E" in Bonney Lake)
  const cs = parts.slice(k).map(place).map(w => (i => i > 0 ? w.slice(0, i) : w)(w.findIndex(x => /\d/.test(x) || /^(unit|lot|space|spc|sp|bldg|building|fl|floor|rm|room|no|trlr|trailer)$/.test(x)))).filter(w => w.length && !w.some(x => /\d/.test(x)) && !(w.length === 1 && w[0].length < 3)
    && !/^(#|unit|lot|space|spc|sp|bldg|building|fl|floor|rm|room|no|trlr|trailer|upper|lower|rear|front|back|adu|ph|penthouse|basement|bsmt|cottage)$/.test(w[0]));   // the city parts after A's street (a unit, lot or other number after a city in the same part cut off: "\u2026, Seattle #5")
  const segs = A.split(',').filter(x => place(x).length), last = place(segs[segs.length - 1]).join(' '), full = recEnd_(recTok_(A), 2);
  const ran = (w, v) => w.length > v.length + 1 && recPre_(v, w.slice(w.length - v.length));   // words that end in a city with more before them
  const st = (w => { for (let n = w.length - 2; n > 0; n--) if (names.indexOf(key(w.slice(w.length - n))) >= 0) return w.slice(0, w.length - n); return w; })(s);   // its street with only a city proved set aside: B's city, if A's street ends with it (a one-letter direction left right before it could be the city's: "100 Main St W Richland" with Richland, so it's held; NE, SW and the like never start a city)
  return (cs.length > 0 && names.indexOf(key(cs[cs.length - 1])) < 0 && names.indexOf(key([].concat.apply([], cs))) < 0)   // the city A ends with isn't B's
    || cs.some(c => names.indexOf(key(c)) < 0 && bs.some(v => REC_DIRS.test(v[0]) && v.length > 1 && key(c) === key(v.slice(1)))) ? 'city'   // B's city without its direction
    : dir && bs.some(v => REC_DIRS.test(v[0]) && (ran(s, v) || (ran(full, v) && !(segs.length > 1 && last === v.join(' '))))) || !recStreetOk_(st) || (st.length < s.length && /^[nsew]$/.test(st[st.length - 1])) ? 'run' : ''; }   // B's city, starting with a direction, run into A with no comma before it
// whether a street's words end where a street ends: its street type words together (St, Ave, Rd, Way, Trail..., or a pair such as
// "Ave Ct" or "Loop Rd"; a "St" right after its number, as in St Paul Ave, aside; never after a direction, as "E St" is a street), never after other words that follow a
// numbered street ("320th Federal Way", "320 Federal Way"), then at most a route number after Hwy or SR, a direction (N.E. with its dots too) and a unit,
// lot, space or building (a number or one letter, then at most one more: "Unit 5 E", "#5-A", "Space 12"). Like recLoose_, but no other
// words, so a city left in it ("100 Main St Seattle", "100 Main St Federal Way") or a street with no type ("100 Broadway") can't be
// told from a longer street, and its listing is held. (A city run into a street with no type of its own and no number, "100 Main
// University Place", reads as a street named that: where it ends can't be told without the comma.)
function recStreetOk_(s) { const ty = w => REC_TYPES.test(w) || /^(trail|square|route|sr)$/.test(w), first = REC_DIRS.test(s[1] || '') ? 2 : 1;
  let at = s.map((w, i) => i && ty(w) ? i : -1).filter(i => i >= 0); if (at.length > 1 && at[0] === 1 && s[1] === 'st') at = at.slice(1);
  if (!at.length || at[at.length - 1] - at[0] !== at.length - 1 || s.slice(first, at[0] - 1).some(w => /^\d+(st|nd|rd|th)?$/.test(w))) return false;
  const t = at[at.length - 1]; let j = t + 1; if (/^(hwy|route|sr)$/.test(s[t]) && /^\d+$/.test(s[j] || '')) j++;
  if (REC_DIRS.test(s[j] || '')) { j++; if (/^[ns]$/.test(s[j - 1]) && /^[ew]$/.test(s[j] || '')) j++; }
  if (/^(lot|space|spc|sp|bldg|building|trlr|trailer)$/.test(s[j] || '') && s[j + 1] === 'unit') j++;   // "Space #12" (# reads as unit)
  if (/^(unit|lot|space|spc|sp|bldg|building|trlr|trailer)$/.test(s[j] || '') && /\d|^[a-z]$/.test(s[j + 1] || '')) { j += 2; if (/^([a-z]|\d+)$/.test(s[j] || '') && /\d/.test(s[j - 1] + (s[j] || ''))) j++; }
  return j === s.length; }
// whether an address names a city after the comma that ends its street
function recCityIn_(s) { const t = recTok_(s), p = recRowAt_([s, '']); return !!(p && recPre_(p.s, t) && recPlace_(t.slice(p.s.length)).length); }
// a street's words without a state, ZIP (or its +4) or country at their end, never fewer than min words
function recEnd_(s, min) { s = s.slice(); while (s.length > min) { const w = s[s.length - 1]; if (s[s.length - 2] !== 'unit' && (w === 'wa' || w === 'usa' || w === 'us' || /^\d{5}$/.test(w) || (/^\d{4}$/.test(w) && /^\d{5}$/.test(s[s.length - 2] || '')))) s.pop(); else break; } return s; }   // (a unit's own number is never a ZIP)
// whether a street's words may run into a city: no street type, or more words after its last one than a direction and a unit
function recLoose_(s) { let li = -1; s.forEach((w, i) => { if (i && REC_TYPES.test(w)) li = i; }); if (li < 0) return true; const tail = s.slice(li + 1); let j = 0;
  if (REC_DIRS.test(tail[j] || '')) j++; if (tail[j] === 'unit' && tail[j + 1]) j += 2; return j < tail.length; }
// whether a row (recRowAt_) could be home h, on any spelling: the same house number, the street's name words of one inside the other's
// (a street type, a direction or city words more or less, in any order), and no unit that clearly differs (recUnitFits_). Its city is
// never used to rule a row out (a city can be written many ways). A direction rules a row out only when both sides state it clearly:
// the row is not unsure (recRowAt_), the home's street is not loose (recLoose_) and the home has a city; otherwise "North Bend" could read as n.
const REC_DIRS = /^(n|s|e|w|ne|nw|se|sw)$/, REC_TYPES = /^(st|ave|rd|ln|dr|ct|pl|blvd|hwy|pkwy|ter|cir|way|loop|trl|sq)$/;
function recCould_(p, h) { if (!p) return false;
  const part = t => { const o = { num: t[0], name: [], dir: [], unit: [] }; for (let i = 1; i < t.length; i++) { const w = t[i]; if (w === 'unit') { o.unit = t.slice(i + 1); break; } else if (REC_DIRS.test(w)) o.dir.push(w); else if (!REC_TYPES.test(w)) o.name.push(w); } return o; };
  const x = part(p.s), y = part(h.a), trim = u => recTrim_(u, p.c || []), sub = (u, v) => u.every(w => v.indexOf(w) >= 0), fits = (u, v) => !u.length || !v.length || (sub(u, v) && sub(v, u)), clear = !p.unsure && !recLoose_(h.a) && h.c.length;   // a direction rules a row out only when both sides state it clearly; a unit only when both are one clean word
  return x.num === y.num && (sub(x.name, y.name) || sub(y.name, x.name)) && recUnitFits_(trim(x.unit), recHomeUnit_(h)) && (!clear || fits(x.dir, y.dir)); }
// whether two units (the words after "unit", "#" or "Apt"; a Listings row's own city in B set aside from its end) could be one: two units each written as one clean word
// differ unless they're the same word or the same number written with a leading zero (1 and 5, 5 and 5A, 5A and 5B, B1 and B10, A and B
// differ; 05 and 5 could be one). A unit written in parts ("5-A", "5 A", or other words after it: a building, a city with no comma) could be
// any unit, so the home holds.
// Two units that could be one are only ever a maybe: never taken as the same unit, and nothing is moved for it.
// a home's unit as its Listings row has it, with any state, ZIP or its own city left at the end of A set aside
function recHomeUnit_(h) { const i = h.a.indexOf('unit'); return i < 0 ? [] : recTrim_(h.a.slice(i + 1), [h.c].concat(h.names.map(n => n.split(' ')))); }
// a unit's words with a state, ZIP or country and then one of its own city's spellings (cities) set aside from their end
function recTrim_(u, cities) { u = recEnd_(u, 1); const c = cities.filter(c => c.length && u.length > c.length && recPre_(c, u.slice(u.length - c.length)))[0]; return c ? u.slice(0, u.length - c.length) : u; }
function recUnitFits_(u, v) { if (!u.length || !v.length || u.length > 1 || v.length > 1 || u[0] === v[0]) return true;
  const n = /^([a-z]*)(\d+)([a-z]*)$/, a = n.exec(u[0]), b = n.exec(v[0]);
  return !!(a && b && a[1] === b[1] && +a[2] === +b[2] && a[3] === b[3]); }
// the listing a home is now: its one listing on the market, or its last one when none is; '' when two are on the market
function recLive_(h) { return h.dup ? '' : h.cur.length === 1 ? h.cur[0] : h.cur.length ? '' : h.last; }
// whose a row is (s: its address; tag: its Listing cell's tag, if any): { h, tag } a verified binding to one listing of home h;
// { cand: [homes], loose: [homes] } homes it could be, never counted (loose: those only by a unit written another way, or run into a city that starts with a direction; cut: those of them by the second); {} none. A shorter street address (no direction or unit) fits nothing.
function recOwner_(homes, s, tag) { const t = recTok_(s); if (t.length < 2) return {};
  let st = homes.filter(h => recPre_(h.a, t) && t[h.a.length] !== 'unit'); const top = Math.max.apply(null, [0].concat(st.map(h => h.a.length))); st = st.filter(h => h.a.length === top);
  const oc = h => recPlace_(t.slice(h.a.length)).join(' '), cf = h => !oc(h) || h.names.some(n => recCity_(n.split(' '), oc(h).split(' '))), fit = h => cf(h) && !odd(h);   // nothing after the street, or a city that agrees
  const odd = h => !unitOf(h.a).length && String(s).indexOf(',') >= 0 && !!p && p.s.length === h.a.length + 1 && recPre_(h.a, p.s) && REC_DIRS.test(p.s[h.a.length]);   // odd: a home without a unit whose street a comma ends one direction past ("100 Main St E, Wenatchee" for 100 Main St in East Wenatchee): never bound, held
  const p = recRowAt_([s, '']), unitOf = a => { const i = a.indexOf('unit'); return i < 0 ? [] : a.slice(i + 1); }, dirs = a => a.slice(1, a.indexOf('unit') < 0 ? a.length : a.indexOf('unit')).filter(w => REC_DIRS.test(w)), cw = p && recPre_(p.s, t) ? recPlace_(t.slice(p.s.length)) : [];
  if (p && cw.length) p.c = [cw];   // the city after its comma is its own city (set aside from its unit's end)
  const may = () => homes.filter(h => (st.indexOf(h) < 0 || (!fit(h) && cw.length && p && p.s.length > h.a.length)) && p && recCould_(p, h) && (!cw.length || !h.c.length || h.names.some(n => recCity_(n.split(' '), cw)))
      && (u => { const v = recHomeUnit_(h); return u.length && v.length && !(u.length === 1 && v.length === 1 && u[0] === v[0]); })(recTrim_(unitOf(p.s), p.c || []))
      && (x => { const y = dirs(h.a); return !x.length || !y.length || x.join(' ') === y.join(' '); })(dirs(p.s)));   // a unit written another way ("5-A" or "5 A" for 5A, "05" for 5) in a city that agrees (after a comma, also a home whose street the row's runs past), no direction before the unit that differs: the homes it could be, never a match by itself
  const dfc = h => !!unitOf(h.a).length && REC_DIRS.test(oc(h).split(' ')[0]), lonely = x => x.split(',').some(y => (w => w.length === 1 && REC_DIRS.test(w[0]))(recPlace_(recTok_(y)))), lone = lonely(String(s).split(',').slice(1).join(',')),   // a direction on its own between commas ("Unit 5, E, Wenatchee", "East" or "E." alike) could be the unit's
      sure = h => !dfc(h) || (!!p && String(s).indexOf(',') >= 0 && !lone && p.s.join(' ') === h.a.join(' '));
  // sure: a unit home whose city starts with a direction (East Wenatchee) reads a record's street only to a comma that ends it there ("#5-E Wenatchee",
  // "Unit 5 East, Wenatchee" or "#5-East Wenatchee" could be unit 5E), never a lone direction between commas ("Unit 5, E, Wenatchee"); on every path (a tag or a tie never settles it). A home whose own Listings row
  // contradicts itself (bad: recClash_) is never bound at all: its rows are only ever candidates until Chris fixes the row.
  const cut = st.filter(h => cf(h) && (odd(h) || !sure(h))), loose = m => m.concat(cut.filter(h => m.indexOf(h) < 0));   // cut: homes it could be only by a direction that could be the street's, the unit's or the city's; with the unit maybes, never bound (rewritten, never tied)
  const b = recNamed_(homes, tag);   // tied to a listing: that one, when the row's own address doesn't say otherwise (a unit written another way does: never bound, even by a tag)
  if (b.length) return b.length === 1 && !b[0].dup && !b[0].bad.length && st.indexOf(b[0]) >= 0 && fit(b[0]) && sure(b[0]) ? { h: b[0], tag: tag } : { cand: b, loose: loose(may()).filter(h => b.indexOf(h) >= 0), cut: cut.filter(h => b.indexOf(h) >= 0) };
  if (tag) { const c0 = st.filter(h => fit(h) || cut.indexOf(h) >= 0), maybe = may().filter(h => c0.indexOf(h) < 0), c = c0.concat(maybe); return c.length ? { cand: c, loose: loose(maybe), cut: cut } : {}; }   // a tag no listing has now is never read as untied: the homes it could be, never a match
  const exact = st.filter(h => !h.bad.length && oc(h) && fit(h) && h.names.indexOf(oc(h)) >= 0 && sure(h));
  if (exact.length === 1 && exact[0].n === 1 && exact[0].rows === 1 && !exact[0].prior && !exact[0].dup) return { h: exact[0], tag: exact[0].tags[0] };   // by address only for a home with exactly one Listings row ever, in any spelling
  const c0 = st.filter(h => exact.indexOf(h) >= 0 || !h.c.length || fit(h) || cut.indexOf(h) >= 0), maybe = may().filter(h => c0.indexOf(h) < 0), cand = c0.concat(maybe);   // no city, or one that only starts the same
  return cand.length ? { cand: cand, loose: loose(maybe), cut: cut.filter(h => cand.indexOf(h) >= 0) } : {}; }   // loose: those it could be only by a unit written another way, never taken as the home's own
// the homes a listing tag names; none for a tag no listing has now
// sellers as name words ("John & Mary Smith": john, mary, smith); two sellers differ only when both are named and share no name word
function recSellers_(v) { return String(v || '').toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length > 1 && w !== 'and'); }
function recOthers_(x, y) { return !!(x && y && x.length && y.length && !x.some(w => y.indexOf(w) >= 0)); }   // evidence they differ (sets history, never collapses)
function recSameSellers_(x, y) { return !!(x && y && x.length && y.length && x.slice().sort().join(' ') === y.slice().sort().join(' ')); }   // evidence they're the same: both named, the same name words
function recNamed_(homes, tag) { return tag ? homes.filter(h => h.tags.indexOf(tag) >= 0) : []; }
// a row (when: its date) dated before listing cur of home h was listed
function recBefore_(h, cur, when) { const d = h ? h.day[cur] : '', w = recDay_(when); return !!(d && /^\d{4}-\d\d-\d\d$/.test(d) && /^\d{4}-\d\d-\d\d$/.test(w) && w < d); }
// an untied row received before the listing it could be was listed, at a home listed more than once: an earlier listing's
function recEarlier_(h, cur, when) { return !!h && (h.rows > 1 || h.prior) && recBefore_(h, cur, when); }
// a Deals row's date for that rule: the earliest of Updated, Contract date and Closing date (a re-saved old deal keeps its contract date)
function recDealDay_(r) { return [(r || [])[0], (r || [])[7], (r || [])[8]].map(recDay_).filter(d => /^\d{4}-\d\d-\d\d$/.test(d)).sort()[0] || ''; }
// what Chris is told about a home whose own Listings row contradicts itself (recClash_)
function recBadSay_(h) { const x = h.bad[0]; return 'The Listings tab has ' + x[0] + ((w => (w.length === 1 && w[0] === 's') || w.some(v => ['wash', 'state', 'united', 'states', 'of', 'america', 'u', 's', 'a'].indexOf(v) < 0))(recPlace_(recTok_(x[1]))) ? ' with the city ' + x[1] : ' with no city') + (x[2] === 'run' ? ', and I can\u2019t tell where its street ends and its city begins' : x[2] === 'unsure' ? ', and I can\u2019t be sure which city it\u2019s in' : ', and they don\u2019t agree'); }
// the listing a screen shows, from its own Listings address (and city, when it gives one): { h } or { amb: [homes] } or {}
function recListing_(homes, address) { const t = recTok_(address);
  let st = homes.filter(h => h.live && recPre_(h.a, t) && t[h.a.length] !== 'unit'); const top = Math.max.apply(null, [0].concat(st.map(h => h.a.length))); st = st.filter(h => h.a.length === top);
  const sc = h => recPlace_(t.slice(h.a.length)).join(' '), named = st.filter(h => sc(h) && h.names.indexOf(sc(h)) >= 0), use = named.length ? named : st.filter(h => !sc(h));
  return use.length === 1 ? { h: use[0] } : use.length ? { amb: use } : {}; }
// the listing a screen shows (recListing_), where the screen's street (the Desk's street alone, or the Office's A; a unit after a comma kept) can also be a row that disagrees
// with itself: that row's home when nothing else is; never a clean listing in its place, and fail closed (amb) when both are on the market
function recWant_(homes, address) { return (w => { if (w.amb) return w; const b = homes.filter(h => h.live && h.bad.length && h.bad.some(x => ((recRowAt_([x[0], '']) || {}).s || []).join(' ') === ((recRowAt_([address, '']) || {}).s || []).join(' ')));   // a row that disagrees whose street (A to its first comma) is the screen's address: the Desk's street alone
    const bm = b.filter(h => h.cur.length);   // (an earlier listing's row off the market never holds a clean listing on it)
    return !b.length || (w.h && b.indexOf(w.h) >= 0) ? w : w.h ? (bm.length ? { amb: [w.h].concat(bm) } : w) : b.length === 1 ? { h: b[0] } : { amb: b }; })(recListing_(homes, address)); }
// the offers that count for a listing (rows: the Offers tab with its header): { at, odd, tie } row indexes, cur (the listing's tag,
// which a tie writes), and err when a save must wait. odd: offers that could be this listing's (shown, never counted); tie: those of
// them a tie would make this listing's (its tag, and nothing in the offer's own address against it).
function recOffersOn_(rows, address, listings) { const homes = recHomes_(listings), want = recWant_(homes, address), A = String(address || '').trim(), bi = REC_TABS.Offers.bind - 1;
  if (recTok_(address).length < 2) return { at: [], odd: [], err: 'This doesn\u2019t say which home.' };
  if (want.amb) return { at: [], odd: [], err: want.amb.some(h => h.bad.length) ? recBadSay_(want.amb.filter(h => h.bad.length)[0]) + ', so I can\u2019t tell which listing ' + A + ' is. Fix the address or city on the Listings tab, then refresh.' : want.amb.some(h => !h.c.length) ? 'A Listings row for ' + A + ' has no city, so I can\u2019t tell which listing it is. Add the city (or remove the extra row) in the Listings tab, then refresh.'
    : 'More than one listing matches ' + A + '. Make the addresses in the Listings tab tell them apart (unit or city), then refresh.' };
  const t0 = recTok_(address), at = [], odd = [], unit = [], ran = [], held = [], live = r => r[1] && !/withdrawn|rejected|expired/i.test(String(r[9] || ''));
  if (!want.h) { const longer = homes.filter(h => h.live && t0.length < h.a.length && recPre_(t0, h.a));   // the screen's address is a shorter form of a listing's
    for (let i = 1; i < (rows || []).length; i++) { const r = rows[i] || []; if (live(r) && recTok_(r[1])[0] === t0[0]) odd.push(i); }
    return { at: [], odd: odd, err: longer.length ? 'The Listings tab has ' + A + ' with more to its address (direction or unit). Use the whole address here, then refresh.'
      : 'There\u2019s no listing for ' + A + ' in the Listings tab, so no offer can be tied to it. Add it there, then refresh.' }; }
  const L = want.h, cur = recLive_(L), tie = [], later = [];   // later: offers a tie will make this listing's once it has its portal code
  if (L.dup) return { at: [], odd: [], tie: [], err: 'Two Listings rows for ' + A + ' have the same portal code (or neither has one yet), so I can\u2019t tell this listing from the earlier one. Give this listing its own portal code in the Listings tab, then refresh.' };
  const can = L.c.length && L.coded.indexOf(cur) >= 0;   // only a listing with its portal code is tied to
  if (!cur) return { at: [], odd: [], tie: [], err: 'Two Listings rows for ' + A + ' are on the market. Mark the old one Sold, Withdrawn or Removed, then refresh.' };
  if (L.bad.length) return { at: [], tie: [], err: recBadSay_(L) + ', so I can\u2019t tie or count any offer for it. Fix the address or city on the Listings tab, then refresh.',   // its own row contradicts itself: nothing binds it
    odd: (rows || []).map((r, i) => i && r && live(r) ? i : 0).filter(i => { if (!i) return false; const tg = recTagIn_(rows[i][bi]), o = recOwner_(homes, rows[i][1], tg); return !(tg && L.tags.indexOf(tg) >= 0 && tg !== cur) && !(o.cand && !tg && recEarlier_(L, cur, rows[i][0])) && (o.cand ? o.cand.indexOf(L) >= 0 : !o.h && recTok_(rows[i][1])[0] === L.a[0]); }) };   // its offers shown (never counted), so the screen says why
  for (let i = 1; i < (rows || []).length; i++) { const r = rows[i] || []; if (!live(r)) continue;
    const tg = recTagIn_(r[bi]), o = recOwner_(homes, r[1], tg);
    if (o.h === L) { if (o.tag !== cur) continue;   // tied to an earlier listing of this home: that listing's history, never this one's
      if (tg || !recBefore_(L, cur, r[0])) at.push(i); else { odd.push(i); (can ? tie : later).push(i); } }   // untied and dated before this listing: nothing says it's this one's
    else if (o.cand && o.cand.indexOf(L) >= 0 && !tg && recEarlier_(L, cur, r[0])) continue;   // untied, and received before this listing was listed: an earlier one's
    else if (o.cand ? o.cand.indexOf(L) >= 0 : !o.h && recTok_(r[1])[0] === L.a[0]) { odd.push(i); if ((o.cut || []).indexOf(L) >= 0) ran.push(i); else if ((o.loose || []).indexOf(L) >= 0) unit.push(i); else if (tg && tg === cur && o.cand && o.cand.length === 1 && o.cand[0] === L) held.push(i); if (recOwner_(homes, r[1], cur).h === L) (can ? tie : later).push(i); } }   // could be this listing's, or has its number and fits none (unit: only by a unit written another way)
  const fix = odd.filter(i => tie.indexOf(i) < 0 && later.indexOf(i) < 0 && unit.indexOf(i) < 0 && ran.indexOf(i) < 0 && held.indexOf(i) < 0), who = l => l.map(i => recWho_(rows[i])).join(', ');
  const one = (l, how, fix) => l.length ? 'The ' + (l.length > 1 ? 'offers from ' : 'offer from ') + who(l) + ' ' + how(l.length > 1) + ', so a tie won\u2019t settle ' + (l.length > 1 ? 'them' : 'it') + '. If ' + (l.length > 1 ? 'they\u2019re' : 'it\u2019s') + ' this listing\u2019s, ' + fix + '.' : '';
  const plain = [one(unit, m => m ? 'write the unit another way' : 'writes the unit another way', 'write the unit as ' + A + ' does' + (unit.every(i => recCityIn_(rows[i][1])) ? '' : ' and add the city after a comma')), one(ran, m => m ? 'don\u2019t show whether the direction in them belongs to the street, the unit or the city' : 'doesn\u2019t show whether the direction in it belongs to the street, the unit or the city', 'write the address as the Listings tab has it, with a comma before the city'), one(held, m => m ? 'carry this listing\u2019s tag, but their addresses aren\u2019t this listing\u2019s' : 'carries this listing\u2019s tag, but its address isn\u2019t this listing\u2019s', 'make its address and the Listings tab agree')].filter(Boolean).join(' ');   // the same advice the engine gives
  return { at: at, odd: odd, tie: tie, cur: can ? cur : '', err: !L.c.length ? 'Add the city for ' + A + ' in the Listings tab, then refresh.'   // a listing without its city isn't a whole address: shown, never saved
    : !can && odd.length ? [later.length ? 'The Offers tab has ' + who(later) + ' that I can\u2019t tie to ' + A + ' until it has its portal code (it\u2019s made when you launch). Add the code in the Listings tab, then tie ' + (later.length > 1 ? 'them.' : 'it.') : 'Add the portal code for ' + A + ' in the Listings tab when you launch.',
      fix.length ? 'The Offers tab has ' + who(fix) + ' under an address that isn\u2019t quite this listing\u2019s. Make it match the Listings tab (unit and city too), then refresh.' : '', plain].filter(Boolean).join(' ')   // only the offers a tie will settle are named for one
    : [tie.length ? 'The Offers tab has ' + who(tie) + ' that I can\u2019t tie to this listing on my own. If they\u2019re this listing\u2019s, tap \u201cTie to this listing\u201d on each one, then save again.' : '',
      fix.length ? 'The Offers tab has ' + who(fix) + ' under an address that isn\u2019t quite this listing\u2019s. Make it match the Listings tab (unit and city too), then refresh.' : '', plain].filter(Boolean).join(' ') }; }
// whether a row (s: its address; tag: a listing tag it carries) counts for the listing a screen shows, by the same rule as the engine
function recCounts_(listings, address, s, tag, when) { const homes = recHomes_(listings), want = recWant_(homes, address); if (!want.h || !want.h.c.length) return false;
  const o = recOwner_(homes, s, tag || ''), cur = recLive_(want.h); return o.h === want.h && o.tag === cur && (!!tag || !recBefore_(want.h, cur, when)); }
// Find the record a screen means. By id when it has one; otherwise the one row whose words are exactly what the screen read.
function recFind_(tab, rows, ref) {
  const t = REC_TABS[tab]; if (!t || !ref || typeof ref.ver !== 'string' || typeof ref.id !== 'string') return { err: 'changed' };
  const hits = [], blank = recFp_([], t.width);   // a blank row is never a record, so a screen that lost its row can't land in an empty one
  if (ref.ver === blank) return { err: 'changed' };
  if (ref.id) { for (let i = 1; i < rows.length; i++) if (String((rows[i] || [])[t.width] || '').trim() === ref.id) hits.push(i);
    if (hits.length !== 1) return { err: hits.length ? 'twice' : 'changed' };
    return recVer_(tab, rows[hits[0]]) === ref.ver ? { at: hits[0] } : { err: 'changed' }; }
  for (let i = 1; i < rows.length; i++) if (recVer_(tab, rows[i]) === ref.ver) hits.push(i);
  return hits.length === 1 ? { at: hits[0] } : { err: hits.length ? 'same' : 'changed' };
}
function recText_(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, n); }
// req: what the screen asked; tabs: { [tab]: display values, header first; Listings for an offer }; ctx: { who, now (the save's time, as text) }.
// Gives { ok: false, code, reason } (nothing to write), or { ok: true, tab, cells: [{ at, col, value, text }], targets, hub, what }.
// cells: at = index in rows (Sheet row = at + 1), col = 1-based column; text = keep as typed (never a formula).
function recPlan_(req, tabs, ctx) {
  const no = (code, reason) => ({ ok: false, code: code, reason: reason || REC_CHANGED });
  const who = recText_(ctx && ctx.who, 40).replace(/[^\p{L} .'\u2019-]/gu, '') || 'Agent';
  const tab = REC_KINDS[req && req.kind]; if (!tab) return no('kind', 'That isn\u2019t something this can save.');
  const rows = (tabs && tabs[tab]) || [];
  const one = ref => { const f = recFind_(tab, rows, ref); if (!f.err) return { at: f.at, r: rows[f.at] };
    return { bad: f.err === 'same' ? no('same', 'Two rows in ' + tab + ' read exactly the same, so I can\u2019t tell which one you meant. Remove the extra one in the Sheet, then refresh.') : no(f.err === 'twice' ? 'twice' : 'changed') }; };
  const done = (cells, targets, what, hub) => ({ ok: true, tab: tab, cells: cells, targets: targets, what: what, hub: hub || null });
  if (req.kind === 'bind') {   // Chris says an offer the screen showed as unclear is this listing's: its Listing cell gets the listing's tag
    const on = recOffersOn_(rows, req.address, tabs.Listings), bc = REC_TABS.Offers.bind; if (!on.cur) return no('home', on.err);
    if (String(req.tag || '') !== on.cur) return no('changed');   // the listing was relisted (or changed) since the screen loaded
    const f = one(req.ref); if (f.bad) return f.bad; if (on.tie.indexOf(f.at) < 0) return no('changed');   // only an offer shown as unclear here, which the tie makes this listing's
    const was = String(f.r[bc - 1] || '').trim(), wt = recTagIn_(was);
    if (was && (!wt || recNamed_(recHomes_(tabs.Listings), wt).length)) return no('kind', 'That offer\u2019s Listing cell already says something. Clear it in the Offers tab if it\u2019s wrong, then refresh.');   // never over another tie (one naming no listing now may be replaced)
    return done([{ at: f.at, col: bc, value: String(req.address || '').trim() + ' \u00b7 ' + on.cur, text: true }], [f.at], 'Offer tied to ' + String(req.address || '').trim() + ': ' + recWho_(f.r));
  }
  if (req.kind === 'offer') {
    const on = recOffersOn_(rows, req.address, tabs.Listings), k = recHome_(req.address); if (on.err) return no('home', on.err);   // never another listing's offer
    const live = on.at, seen = Array.isArray(req.seen) ? req.seen : [];
    if (!seen.length || seen.length !== live.length) return no('changed');   // an offer was logged, withdrawn or moved since the screen loaded
    const at = []; for (let i = 0; i < seen.length; i++) { const f = one(seen[i]); if (f.bad) return f.bad; if (live.indexOf(f.at) < 0 || at.indexOf(f.at) >= 0) return no('changed'); at.push(f.at); }
    let acc = -1; if (req.accept) { const f = one(req.accept); if (f.bad) return f.bad; if (at.indexOf(f.at) < 0) return no('changed'); acc = f.at;
      if (at.some(i => i !== acc && recAccepted_(rows[i][9]))) return no('changed'); }   // another offer is already marked accepted
    const cells = [], moves = [];
    at.forEach(i => { const st = String(rows[i][9] || '');
      const to = acc >= 0 ? (i === acc ? 'Accepted' : /^received|^countered/i.test(st) ? 'Not accepted' : st) : (recAccepted_(st) || /not accepted/i.test(st) ? 'Received' : st);
      if (to !== st) { cells.push({ at: i, col: 10, value: to }); moves.push(recWho_(rows[i]) + ' \u2192 ' + to); } });
    if (!cells.length) return no('changed');   // nothing would change: the screen is out of date
    const what = acc >= 0 ? 'offer accepted' : 'offers reopened';
    return done(cells, at, what + ': ' + moves.join('; '), ['offer-status:' + k, what, moves.join('; ')]);
  }
  const f = one(req.ref); if (f.bad) return f.bad;
  if (req.kind === 'mchange') {
    if (req.status === 'Approved') return done([{ at: f.at, col: 5, value: 'Approved' }], [f.at], 'Marketing change approved: ' + recText_(f.r[2], 60));
    const note = recText_(req.note, 1000); if (req.status !== 'Redo' || !note) return no('kind', 'Say what should change.');
    return done([{ at: f.at, col: 4, value: (String(f.r[3] || '') + ' \u00b7 ' + who + ': ' + note).replace(/^ \u00b7 /, '').slice(0, 4000), text: true }, { at: f.at, col: 5, value: 'Redo' }], [f.at], 'Marketing change sent back: ' + recText_(f.r[2], 60));
  }
  if (req.kind === 'review') {
    if (req.undo === true) return done([{ at: f.at, col: 14, value: 'Undo' }], [f.at], 'Improvement undo: ' + recText_(f.r[2], 60));
    if (!REC_CALLS.test(String(req.call || ''))) return no('kind', 'That isn\u2019t one of the choices.');
    return done([{ at: f.at, col: 10, value: String(req.call) }, { at: f.at, col: 11, value: recText_(req.note, 1000), text: true }], [f.at], 'Improvement ' + req.call + ': ' + recText_(f.r[2], 60));
  }
  // answer: a seller's question, answered (or an auto-answer fixed) in the agent's words
  const text = recText_(req.text, 2000); if (!text) return no('kind', 'Write the answer first.');
  return done([{ at: f.at, col: 7, value: text, text: true }, { at: f.at, col: 8, value: who }, { at: f.at, col: 9, value: req.fix ? 'Fixed by ' + who : 'Answered' }, { at: f.at, col: 10, value: String((ctx && ctx.now) || ''), text: true }],
    [f.at], (req.fix ? 'Answer fixed: ' : 'Answered: ') + recText_(f.r[4], 60));
}
// The row as it must read after the save: its cells with the planned values.
function recAfter_(tab, row, cells, at) { const t = REC_TABS[tab], out = recCells_(row, t.width); if (t.bind) out[t.bind - 1] = String((row && row[t.bind - 1]) || '');
  cells.forEach(c => { if (c.at === at) out[c.col - 1] = String(c.value); }); return out; }
// One fingerprint of a request, without its save id or sign-in, so a reused save id with different words is told apart from a retry.
function recSig_(req) { const keep = {}; ['kind', 'address', 'accept', 'seen', 'ref', 'tag', 'status', 'note', 'call', 'undo', 'text', 'fix', 'who'].forEach(k => { if (req && req[k] !== undefined) keep[k] = req[k]; });
  return recFp_([JSON.stringify(keep)], 1); }
/* ---------- R6 record plan: END ---------- */
/* ---------- the client side, shared by the Office and the Desk (rule 19: one op, both screens) ----------
   Records.ref(tab, row)       what a screen sends for a record it shows (row: the loaded cells; the Record id rides at REC_TABS[tab].width)
   Records.offersOn(rows, address, listings)  the offers the engine counts for that listing: { at: row indexes, err }
   Records.withIds(rows, ids, tab, header)  joins a separately read Record id column (and an offer's Listing column) onto loaded rows (that read may fail on an old grid)
   Records.save(req, host)     one save. host: { engine(body) -> answer, or null where there's no engine; who }
     office.ranchpnw.com and the web Desk: the engine's op 'record' (record id, version, script lock, a durable intent, read-back, save id).
     claude.ai has no engine and no lock, so these writes aren't made there at all: it says "Open the Office to do this." and writes nothing.
   It always resolves (never throws) to { ok, records, same, changed, unsure, conflict, code, reason, message }; message is what to show. */
const Records = (() => {
  const MSG = { busy: 'Busy for a moment. Try again.', unsure: 'I couldn’t confirm this saved. Refresh and check it before you tap again.',
    reach: 'Couldn’t reach your Sheet, so nothing is confirmed. Refresh and check it before you tap again.', signin: 'Sign in again, then try.' };
  const vals = r => (r && (r.values || (r.valueRanges && r.valueRanges[0] && r.valueRanges[0].values))) || [];
  function newOp() { const a = new Uint8Array(12); try { crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); }
    return 'rec-op-' + Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); }
  // ids: the Record id column read from row 1; header: whether rows[0] is the tab's header row (otherwise rows[0] is Sheet row 2)
  function withIds(rows, ids, tab, header) { const t = REC_TABS[tab], idv = vals(ids), off = header ? 0 : 1;   // ids: the Record id column (and, for a tab with one, the Listing column after it)
    (rows || []).forEach((r, i) => { const c = idv[i + off] || [], v = String(c[0] || '').trim(), b = t.bind ? String(c[t.bind - t.id] || '').trim() : ''; if (!Array.isArray(r)) return;
      if (REC_ID.test(v) || b) while (r.length < t.width) r.push('');
      if (REC_ID.test(v)) r[t.width] = v; if (b) { while (r.length < t.bind) r.push(''); r[t.bind - 1] = b; } }); return rows; }
  function done(o) { o = o || {};
    if (o.ok) return Object.assign({ message: '' }, o);
    const message = o.changed || o.code === 'changed' || o.code === 'twice' ? REC_CHANGED : o.conflict ? REC_CONFLICT : o.code === 'held' ? REC_HELD : o.code === 'office' ? REC_OFFICE : o.busy ? MSG.busy : o.unsure ? MSG.unsure : o.reach ? MSG.reach : o.reason === 'locked' ? MSG.signin : o.reason || MSG.unsure;
    return Object.assign({}, o, { ok: false, message }); }
  const inflight = {};
  // One save. A tap while the same save is still out is not sent again. A save with no answer, or an engine error part way, goes once more
  // with the same save id: the engine then finishes what it started (or finds it done) and never writes twice.
  async function save(req, host) {
    req = Object.assign({}, req, { who: host.who }); if (!req.opId) req.opId = newOp();
    if (!host.engine) return done({ code: 'office', nowrite: true });   // no engine here (claude.ai): nothing is written by this path
    const key = req.kind + '|' + JSON.stringify(req.ref || req.accept || req.address || '');
    if (inflight[key]) return done({ busy: true, nowrite: true, code: 'inflight' });
    inflight[key] = 1;
    try {
      let last = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        let a; try { a = await host.engine(Object.assign({ op: 'record' }, req)); } catch (e) { a = null; }
        if (a && a.busy && attempt) return done({ unsure: true });   // the first try may still be writing: never say "nothing was written"
        if (a && (a.ok || a.nowrite || a.unsure || a.conflict || a.refused || a.reason === 'locked')) return done(a);
        last = a;   // no answer, or an engine error: ask once more with the same save id
      }
      return done(last ? Object.assign({ unsure: true }, last) : { reach: true });
    } finally { delete inflight[key]; }
  }
  return { ref: recRef_, fp: recFp_, find: recFind_, plan: recPlan_, offersOn: recOffersOn_, counts: recCounts_, dealDay: recDealDay_, tag: recTag_, tagIn: recTagIn_, withIds, save, newOp, CHANGED: REC_CHANGED, CONFLICT: REC_CONFLICT, HELD: REC_HELD, OFFICE: REC_OFFICE, TABS: REC_TABS };
})();
if (typeof module !== 'undefined') module.exports = Records;
