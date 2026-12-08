// Test for confirm_ receipts in Code.gs (Chris, Dec 8, 2026: introductions get their own receipt, sent only to the person introducing).
// Run: node source/apps-script/test_receipts.js   (made-up addresses only)
const fs=require('fs'), src=fs.readFileSync(require('path').join(__dirname,'Code.gs'),'utf8');
const grab=n=>{const i=src.indexOf('function '+n+'(');if(i<0)throw new Error('missing '+n);let d=0,j=src.indexOf('{',i);for(let k=j;k<src.length;k++){if(src[k]=='{')d++;if(src[k]=='}'){d--;if(!d)return src.slice(i,k+1);}}};
const sent=[];global.GmailApp={sendEmail:(to,subj,text,o)=>sent.push({to,subj,text,o})};
global.ScriptApp={getService:()=>({getUrl:()=>'https://x.example/exec'})};
global.AGENT_NAME='Agent Name';global.BRAND='Brand';global.AFFILIATION='Affil';global.AGENT_EMAIL='agent@x.example';
global.mailBudget_=()=>true;global.safeFirst_=n=>String(n||'').split(' ')[0];global.esc_=s=>String(s);global.shell_=s=>s;global.token_=()=>'t';
global.knownHome_=l=>l==='19917 145th St E'?'19917 145th St E':'the home';
eval('global.TYPES='+src.slice(src.indexOf('const TYPES = ')+14,src.indexOf('};',src.indexOf('const TYPES = '))+1)+';'+grab('confirm_')+';global.confirm_=confirm_;'+grab('details_')+';global.details_=details_;');
let fail=0;const ok=(c,m)=>{if(!c){fail++;console.error('FAIL',m)}else console.log('PASS',m)};
ok(TYPES.introduction&&TYPES.introduction.needs.join()==='name,phone,email,question','introduction is a known type needing name, phone, email and the details');
const v={name:'Pat Test',phone:'2535550100',email:'pat@x.example',question:'Introduction from the Retreat page. Friend Sam, reach them at sam@x.example.',listing:'The Retreat at Glacier Pointe'};
confirm_('introduction',v);
ok(sent.length===1&&sent[0].to==='pat@x.example','introduction receipt goes only to the person introducing');
ok(sent[0].subj==='Thank you for the introduction'&&/reach out to them personally/.test(sent[0].text),'introduction receipt has its own wording');
ok(!/sam@x\.example|Sam/.test(sent[0].text+sent[0].o.htmlBody),'the receipt never repeats what was typed (the friend)');
ok(details_('introduction',v)===v.question,'the friend details reach the Leads row for the agent');
sent.length=0;confirm_('question',{...v,question:'q'});ok(sent[0].subj==='Your question','a question from a page that is not a listing says "Your question", not "about the home"');
sent.length=0;confirm_('question',{...v,question:'q',listing:'19917 145th St E'});ok(sent[0].subj==='Your question about 19917 145th St E','a question about one of our homes still names it');
for(const t of ['updates','community-tour','introduction']){sent.length=0;confirm_(t,v);ok(!/[—–]/.test(sent[0].text.split('\n\n')[0]),t+' receipt has no dashes (Chris, Nov 30)')}
if(fail){console.error(fail+' failed');process.exit(1)}
