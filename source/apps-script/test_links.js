// checkLinks_: an email with a temporary Google link is never sent from the Office; real links and quoted older emails pass.
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/Code.gs', 'utf8'), m = src.match(/function checkLinks_\(text\) \{[\s\S]*?\n\}/);
assert(m, 'checkLinks_ is in Code.gs');
const check = new Function(m[0] + '; return checkLinks_;')();
const T = 'https://www.google.com/url?q=https://homes.ranchpnw.com/retreat?for%3DJeri&amp;source=gmail&amp;ust=1796850567799000&amp;sa=E';
assert.throws(() => check('<a href="' + T + '">Here</a>'), /temporary link/);
assert.throws(() => check(T.replace(/&amp;/g, '&')), /temporary link/);
assert.throws(() => check('<p><a href="' + T + '">x</a></p><blockquote>old</blockquote>'), /temporary link/);
check('<a href="https://homes.ranchpnw.com/retreat?for=Jeri">Here</a>'); check(''); check(undefined);
check('<p>Thanks</p><div class="gmail_quote"><a href="' + T + '">x</a></div>');
check('<p>Thanks</p><blockquote type="cite"><a href="' + T + '">x</a></blockquote>');
check('https://www.google.com/maps/place/Tehaleh');
assert(/if \(name === 'send_message'\) checkLinks_\(/.test(src), 'every Office send runs it');
console.log('links: all pass');
