// Loads the Form 21 day-counting and money functions straight out of Code.gs, so the tests and the command line use the exact code that runs.
const fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8');
const grab = n => { const i = src.indexOf('function ' + n + '('); if (i < 0) throw new Error('missing ' + n); let d = 0; for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; if (src[k] === '}' && !--d) return src.slice(i, k + 1); } };
const names = ['ymd_', 'dayOf_', 'wholeDays_', 'nthWeekday_', 'lastWeekday_', 'waHolidays_', 'isBusinessDay_', 'nextBusinessDay_', 'form21Deadline_', 'form21Basis_', 'namedClosingDate_', 'percentOfCents_', 'dollars_'];
module.exports = new Function(names.map(grab).join('\n') + '\nreturn {' + names.join(',') + '};')();
