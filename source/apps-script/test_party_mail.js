// Test for partyMail_ in Code.gs (Chris, Dec 1, 2026: every email from every party on a live deal is watched).
// Run: node source/apps-script/test_party_mail.js   (made-up addresses only)
const fs=require('fs'), src=fs.readFileSync(require("path").join(__dirname, "Code.gs"),'utf8');
const grab=n=>{const i=src.indexOf('function '+n+'(');let d=0,j=src.indexOf('{',i);for(let k=j;k<src.length;k++){if(src[k]=='{')d++;if(src[k]=='}'){d--;if(!d)return src.slice(i,k+1);}}};
const AGENT_EMAIL='chris@kw.example';
let queries=[];
const mk=(id,subj,msgs)=>({getId:()=>id,getMessageCount:()=>msgs.length,getFirstMessageSubject:()=>subj,getMessages:()=>msgs.map(m=>({isDraft:()=>false,isInTrash:()=>false,getHeader:h=>m.unsub&&h=='List-Unsubscribe'?'x':'',getFrom:()=>m.from,getTo:()=>m.to||'',getCc:()=>m.cc||'',getPlainBody:()=>m.body||''}))});
const threads=[
 mk('t1','Inspection Response / Appraisal',[{from:'Elise Hughes <elise@jls.example>',to:'Chris <chris+x@kw.example>',cc:'service@title.example'}]),
 mk('t2','Questions for sellers.',[{from:'elise@jls.example',to:'chris@kw.example'}]),
 mk('t3','Title desk note',[{from:'service@title.example',to:'chris@kw.example',body:'re 13157 file'}]),
 mk('t4','Title desk generic',[{from:'service@title.example',to:'chris@kw.example',body:'hello'}]),
 mk('t5','Newsletter',[{from:'elise@jls.example',to:'chris@kw.example',unsub:1}]),
 mk('t6','From a removed address',[{from:'office@jls.example',to:'chris@kw.example'}]),
 mk('t7','Seller hi',[{from:'seller1@mail.example',to:'chris@kw.example'}]),
 mk('t8','Already seen',[{from:'elise@jls.example',to:'chris@kw.example'}]),
];
const store={};global.CacheService={getScriptCache:()=>({get:k=>store[k]||null,put:(k,v)=>{store[k]=v;}})};
global.PropertiesService={getScriptProperties:()=>({getProperty:()=>''})};
global.GmailApp={getAliases:()=>['chris@alias.example'],search:(q,start)=>{queries.push(q);return start?[]:threads;}};
eval(grab('homeKey_')+';'+grab('ownAddrs_')+';'+grab('othersCount_')+';'+grab('partyMail_')+';global.partyMail_=partyMail_;global.homeKey_=homeKey_;global.ownAddrs_=ownAddrs_;global.othersCount_=othersCount_;');
const tabs={'Deal contacts':[['Home','Role','Name','Email'],['19917 145th St E',"Buyer's agent",'E','elise@jls.example'],['19917 145th St E','Escrow','T','service@title.example'],['13157 175th Ave E #P2','Escrow','T','service@title.example'],['19917 145th St E','','','office@jls.example'],['19917 145th St E','Remove','','office@jls.example'],['19917 145th St E','','','chris+stats@kw.example'],['99999 Gone St','Lender','','gone@x.example']],
 'Sellers':[['Code','Sellers','Home','Page','Listed','Status','Photo day','Closed on','Emails'],['A','x','19917 145th St E','','','Pending','','','seller1@mail.example, seller2@mail.example']]};
const get=n=>tabs[n]||[];
const live={'19917 145th st':'19917 145th St E','13157 175th ave':'13157 175th Ave E #P2'};
const out=partyMail_(get,live,[],{'tc|mailx:t8:1':1});

const want = { 'mailx:t1:1': '19917 145th St E', 'mailx:t2:1': '19917 145th St E', 'mailx:t3:1': '13157 175th Ave E #P2', 'mailx:t4:1': '19917 145th St E / 13157 175th Ave E #P2', 'mailx:t7:1': '19917 145th St E' };
const got = {}; out.forEach(x => { got[x.ref] = x.a; });
const bad = Object.keys(want).filter(k => got[k] !== want[k]).concat(Object.keys(got).filter(k => !(k in want)));
if (bad.length) { console.error('FAIL', bad, got); process.exit(1); } console.log('PASS: party mail is caught without the address; removed, own, newsletter and seen mail are not');

const again = partyMail_(get, live, [], {}); const skipped = ['mailx:t5:1', 'mailx:t6:1'].filter(r => store['pm|' + r]);
if (skipped.length !== 2) { console.error('FAIL: skipped threads not cached', store); process.exit(1); }
if (again.length !== 0) { console.error('FAIL: a second run with no new messages should read nothing (quick cache)', again.length); process.exit(1); }
console.log('PASS: non-deal threads are cached and unchanged threads are not re-read');
