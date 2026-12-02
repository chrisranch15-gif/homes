/* Pacific time, whatever the machine's own time zone. The Sheet's times ("2026-12-03 09:30") are Pacific wall-clock times. */
'use strict';
const TZ = 'America/Los_Angeles';
const parts = ms => { const o = {}; new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  .formatToParts(new Date(ms)).forEach(p => { o[p.type] = p.value; }); return o; };
const offset = ms => { const p = parts(ms); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000; };   // Pacific minus UTC
function parse(v) {                                    // a Date, epoch ms, ISO with a zone, or a Pacific "YYYY-MM-DD[ HH:mm]" -> ms, or null
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.getTime();
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v || '').trim(); if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*([AaPp][Mm])?)?$/.exec(s);
  if (!m) { const n = /[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? Date.parse(s) : NaN; return isNaN(n) ? null : n; }   // anything else must carry its own zone
  let h = m[4] === undefined ? 12 : +m[4];                                   // a bare date means noon
  if (m[7]) { if (h < 1 || h > 12) return null; h = h % 12 + (/p/i.test(m[7]) ? 12 : 0); }
  const Y = +m[1], M = +m[2], D = +m[3], mi = +(m[5] || 0), se = +(m[6] || 0);
  if (M < 1 || M > 12 || D < 1 || D > 31 || h > 23 || mi > 59 || se > 59) return null;
  const wall = Date.UTC(Y, M - 1, D, h, mi, se);
  if (new Date(wall).getUTCDate() !== D) return null;                         // Feb 30 and the like are not dates
  const before = offset(wall - 864e5 / 2), after = offset(wall + 864e5 / 2);   // the offsets either side of any clock change that day
  const fits = [wall - before, wall - after].filter(ms => offset(ms) === wall - ms).sort((a, b) => a - b);
  return fits.length ? fits[0] : wall - before;                               // the first of a repeated hour; a skipped hour (spring forward) moves ahead
}
const day = ms => { const p = parts(ms); return p.year + '-' + p.month + '-' + p.day; };
const stamp = ms => { const p = parts(ms); return day(ms) + ' ' + p.hour + ':' + p.minute; };
const hour = ms => Number(parts(ms).hour) % 24;
module.exports = { parse, day, stamp, hour, TZ };
