// Contract days and money in tested code (roadmap A3, Tier 1). NOT wired into the engine, the Office or the Desk. Advisory only: workers
// use the command line (deadline.js) as an independent cross-check, and nothing relies on its dates until Chris signs off the worksheet
// source/checks/deadline-cases.md. Wording checked: Form 21 Computation of Time in the (c)2021 and (c)2022 copies; latest revision found
// in public copies is Rev. 7/23, not yet confirmed against Chris's signed contracts. Plain ASCII, no Node-only calls, so it can be pasted into Code.gs when it is wired.
// Tests: node source/deadlines/test_deadlines.js. Hand-check table for Chris: source/checks/deadline-cases.md.
//
// Rules and where they come from:
// - NWMLS Form 21, General Terms, "Computation of Time": a period in days starts the day after the event and ends at 9:00 p.m. on its
//   last day. A period of 5 days or less does not count Saturdays, Sundays or legal holidays. Except for the Possession Date, a last day on
//   a Saturday, Sunday or legal holiday moves to the next day that is none of those. A Closing Date on any of those (or a day the county
//   recording office is closed) moves to the next day that is none of those. "Legal holiday" is "as defined in RCW 1.16.050": Washington's
//   STATE legal holidays, not the federal list (so Columbus Day counts as a business day; the Friday after Thanksgiving does not).
// - NWMLS Legal Bulletin 219 (2021 forms revisions), same section: counting backward from Closing starts on the day before Closing; a last
//   day on a Saturday, Sunday or legal holiday moves FORWARD to the next day that is none of those.
// - RCW 1.16.050: New Year's Day, MLK Day (3rd Mon Jan), Presidents' Day (3rd Mon Feb), Memorial Day (last Mon May), Juneteenth (June 19,
//   added by SHB 1016, 2021; first observed 2022), Independence Day, Labor Day (1st Mon Sep), Veterans' Day (Nov 11), Thanksgiving (4th Thu
//   Nov), Native American Heritage Day (the Friday after), Christmas. A holiday on a Sunday is observed the Monday after; on a Saturday, the
//   Friday before. "Legislatively recognized days" in the same statute (e.g. Eid al-Fitr and Eid al-Adha, SSB 5106, 2025; Lunar New Year)
//   are not legal holidays for any purpose, so they are business days.
// The DEFAULT rule only. A contract's own date or time, an amendment, or a county recording-office closure overrides it; the signed text wins.
function ymd_(d) { return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2); }
// A real calendar date written YYYY-MM-DD, 2022-2099 only (the holiday list above is the law since Juneteenth was first observed).
function dayOf_(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s).trim()); if (!m) throw new Error('Date must be YYYY-MM-DD: ' + s);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); if (ymd_(d) !== m[1] + '-' + m[2] + '-' + m[3]) throw new Error('Not a real date: ' + s);
  if (+m[1] < 2022 || +m[1] > 2099) throw new Error('Dates from 2022 to 2099 only (the WA holiday list is checked for those years): ' + s);
  return d;
}
// 1 to 999 days. Form 21 does not define a 0-day period, so 0 is refused (count it by hand from the signed text).
function wholeDays_(n) { const t = String(n == null ? '' : n).trim(); if (!/^\d{1,3}$/.test(t) || Number(t) < 1) throw new Error('Days must be a whole number from 1 to 999 (Form 21 does not define a 0-day period): ' + n); return Number(t); }
// A result that lands outside 2022-2099 after the arithmetic is refused too, never answered from an unchecked holiday year.
function inRange_(d) { const y = d.getUTCFullYear(); if (y < 2022 || y > 2099) throw new Error('The answer falls outside 2022 to 2099 (the WA holiday list is checked for those years only): ' + ymd_(d)); return d; }
function nthWeekday_(y, mon, wd, n) { const d = new Date(Date.UTC(y, mon, 1)); while (d.getUTCDay() !== wd) d.setUTCDate(d.getUTCDate() + 1); d.setUTCDate(d.getUTCDate() + 7 * (n - 1)); return d; }
function lastWeekday_(y, mon, wd) { const d = new Date(Date.UTC(y, mon + 1, 0)); while (d.getUTCDay() !== wd) d.setUTCDate(d.getUTCDate() - 1); return d; }
function waHolidays_(y) {
  const out = {}, add = d => { out[ymd_(d)] = 1; };
  [[0, 1], [5, 19], [6, 4], [10, 11], [11, 25]].forEach(f => { const d = new Date(Date.UTC(y, f[0], f[1])), wd = d.getUTCDay(); add(d);
    if (wd === 0) add(new Date(Date.UTC(y, f[0], f[1] + 1)));          // Sunday -> the following Monday
    if (wd === 6) add(new Date(Date.UTC(y, f[0], f[1] - 1))); });      // Saturday -> the preceding Friday
  if (new Date(Date.UTC(y + 1, 0, 1)).getUTCDay() === 6) add(new Date(Date.UTC(y, 11, 31)));   // next New Year's on a Saturday -> Dec 31
  add(nthWeekday_(y, 0, 1, 3)); add(nthWeekday_(y, 1, 1, 3)); add(lastWeekday_(y, 4, 1)); add(nthWeekday_(y, 8, 1, 1));
  const tg = nthWeekday_(y, 10, 4, 4); add(tg); add(new Date(Date.UTC(y, 10, tg.getUTCDate() + 1)));
  return out;
}
function isBusinessDay_(d) { inRange_(d); const wd = d.getUTCDay(); return wd !== 0 && wd !== 6 && !waHolidays_(d.getUTCFullYear())[ymd_(d)]; }
function nextBusinessDay_(d) { const x = new Date(d.getTime()); while (!isBusinessDay_(x)) x.setUTCDate(x.getUTCDate() + 1); return x; }
const NOTE_ = ' (default Form 21 rule; the signed documents win)';
function form21Deadline_(eventDate, days, opts) {
  opts = opts || {}; const n = wholeDays_(days); let d = dayOf_(eventDate), rule;
  if (opts.possession) { d.setUTCDate(d.getUTCDate() + n); rule = 'possession: calendar days, never moved'; }
  else if (n <= 5) { let left = n; while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); if (isBusinessDay_(d)) left--; } rule = n + ' business days (5 or fewer: no weekends or WA legal holidays)'; }
  else { d.setUTCDate(d.getUTCDate() + n); const moved = !isBusinessDay_(d); d = nextBusinessDay_(d); rule = n + ' calendar days' + (moved ? ', last day moved to the next business day' : ''); }
  inRange_(d); return { date: ymd_(d), ends: opts.possession ? '' : '9:00 PM Pacific', rule: rule + NOTE_, basis: form21Basis_() };
}
// "N days before Closing" (Legal Bulletin 219). Only for 6 days or more: whether the 5-days-or-less business-day count also applies
// backward is not spelled out, so short backward periods are refused and counted by hand from the signed text.
function beforeClosing_(closingDate, days) {
  const n = wholeDays_(days); if (n <= 5) throw new Error('5 days or fewer before Closing: count by hand from the signed text (the form does not say how)');
  let d = dayOf_(closingDate); d.setUTCDate(d.getUTCDate() - n); const moved = !isBusinessDay_(d); d = nextBusinessDay_(d);
  return { date: ymd_(d), ends: '9:00 PM Pacific', rule: n + ' calendar days before Closing' + (moved ? ', moved forward to the next business day' : '') + NOTE_, basis: form21Basis_() };
}
function form21Basis_() { return 'Advisory cross-check from the NWMLS Form 21 computation-of-time rule and RCW 1.16.050 (form revision not yet broker-confirmed; worksheet not yet signed off by Chris); the signed contract and Chris decide'; }
// A Closing Date on a weekend or WA legal holiday moves to the next business day. County recording-office closures aren't known here.
function namedClosingDate_(date) { const d = dayOf_(date), b = inRange_(nextBusinessDay_(d)); return { date: ymd_(b), moved: ymd_(b) !== ymd_(d) }; }
// Money to the cent with whole-number arithmetic: price "650000" / "$650,000.00", percent "2.5" / "2.5%" (up to 4 decimals), rounded half
// up to the cent. A percent under 0.1 or over 20 is refused (0.025 and 25 are the slips we've seen): confirm it with Chris, never reinterpret.
function percentOfCents_(price, percent) {
  const m = /^\$?((?:[1-9]\d{0,2}(?:,\d{3})+)|(?:0|[1-9]\d*))(?:\.(\d{1,2}))?$/.exec(String(price == null ? '' : price).trim());
  const whole = m ? m[1].replace(/,/g, '') : '';
  if (!m || whole.length > 10 || !(Number(whole) > 0 || Number(m[2] || 0) > 0)) throw new Error('Price must be dollars like 650000 or $650,000.00: ' + price);
  const cents = BigInt(whole) * 100n + BigInt(((m[2] || '') + '00').slice(0, 2));
  const q = /^(\d{1,2})(?:\.(\d{1,4}))?$/.exec(String(percent == null ? '' : percent).trim().replace(/%$/, ''));
  if (!q) throw new Error('Percent must be written like 2.5 or 2.5%: ' + percent);
  const bp = BigInt(q[1]) * 10000n + BigInt(((q[2] || '') + '0000').slice(0, 4));   // percent x 10,000
  if (bp < 1000n || bp > 200000n) throw new Error('Percent must be between 0.1 and 20; check for a slipped decimal and confirm with Chris: ' + percent);
  return Number((cents * bp + 500000n) / 1000000n);   // cents x percent / 100, percent scaled by 10,000, half up
}
function dollars_(cents) { const s = (Math.abs(cents) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); return (cents < 0 ? '-$' : '$') + s; }
if (typeof module !== 'undefined') module.exports = { ymd_, dayOf_, waHolidays_, isBusinessDay_, nextBusinessDay_, form21Deadline_, beforeClosing_, form21Basis_, namedClosingDate_, percentOfCents_, dollars_ };
