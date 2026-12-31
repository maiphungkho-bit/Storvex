import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import '../public/core.js';import '../public/warehouse-core.js';import '../public/commercial-core.js';import '../public/analytics-core.js';import '../public/automation-core.js';
import {securityFixture} from './security-fixture.mjs';
import {dispatchAutomation,dispatchAuthorized} from '../api/automation.js';
const C=globalThis.StorvexCore,W=globalThis.StorvexWarehouse,A=globalThis.StorvexAutomation;
function data(){const d=globalThis.StorvexAnalytics.migrate(W.migrate(C.blank()));d.products=[{id:'product-auto',name:'Hàng tự động',sku:'AUTO',active:true,unitId:'unit-each',min:10,max:50,price:100,salePrice:200}];d.suppliers=[{id:'supplier-auto',name:'NCC',active:true}];d.customers=[{id:'customer-auto',name:'KH',active:true}];return d;}
function fixture(){const f=securityFixture();f.c.setupSecurityV16();const root=f.session({id:'user-root',email:'root@example.com'});const d=data();f.c.snapshot_(f.ss,d,randomUUID());f.c.setupStorvexV170();const sent=[];f.c.MailApp={getRemainingDailyQuota:()=>100,sendEmail:m=>sent.push(m)};return {...f,root,d,sent};}
const rule=(extra={})=>({name:'Cảnh báo tồn',type:'inventory',schedule:{frequency:'daily',time:'00:00'},options:{remindHours:24,target:50},actions:['notify'],channels:{app:true,email:true,push:false},recipients:{userIds:['user-root']},...extra});
function save(f,r=rule()){const x=f.ask('automation.rule.save',r,f.root.auth);assert.equal(x.ok,true,x.error);return x.value;}
function run(f,r){const x=f.ask('automation.rule.run',{id:r.id},f.root.auth);assert.equal(x.ok,true,x.error);return x;}
function jobs(f){return f.c.autoRows_(f.ss,'auJobs');}
function pump(f){f.c.autoProcess_(f.ss,f.c.latest_(f.ss).data,100);}
function enableEmail(f){const x=f.ask('notifications.preferences.save',{channels:{inventory:{app:true,email:true,push:true},schedule:{app:true,email:true,push:true}}},f.root.auth);assert.equal(x.ok,true,x.error);}
function act(d,cmd,input,opts={}){return C.action(d,cmd,input,{requestId:randomUUID(),actor:'user-root',now:'2026-12-30T00:00:00Z',...opts});}

test('V17 schedule uses Vietnam time, month-end clamping, weekly slots and overnight quiet hours',()=>{
 const daily=A.schedule({frequency:'daily',time:'07:00'});assert.equal(A.slot(daily,'2026-12-29T23:59:00Z'),null);assert.equal(A.slot(daily,'2026-12-30T00:00:00Z'),'2026-12-30');
 assert.equal(A.slot(A.schedule({frequency:'monthly',time:'00:00',day:31}),'2027-02-28T01:00:00Z'),'2027-02-28');
 assert.equal(A.slot(A.schedule({frequency:'weekly',time:'08:00',weekday:1}),'2026-12-30T03:00:00Z'),null);
 const p=A.preferences({quiet:{enabled:true,from:'22:00',to:'07:00'}});assert.equal(A.quiet(p,'2026-12-30T16:00:00Z'),true);assert.equal(A.quiet(p,'2026-12-30T04:00:00Z'),false);
 assert.throws(()=>A.schedule({frequency:'daily',time:'25:00'}));
});
test('V17 typed rule conditions, template whitelist and reorder reserve incoming/committed quantities',()=>{
 assert.throws(()=>A.rule(rule({conditions:[{field:'secret',op:'eq',value:'x'}]})));assert.throws(()=>A.rule(rule({actions:['eval']})));assert.throws(()=>A.rule(rule({options:{remindHours:0}})));
 assert.equal(A.matches({quantity:5},[{field:'quantity',op:'lte',value:'5'}]),true);assert.equal(A.matches({balance:null},[{field:'balance',op:'gt',value:0}]),false);
 assert.equal(A.template('{{title}} {{secret}}',{title:'<Hàng>',secret:'x'}),'<Hàng> ');
 const d=data();d.ledger=[{id:'in',warehouseId:W.DEFAULT,locationId:W.LOC,productId:'product-auto',quantity:5,createdAt:'2026-12-01',totalCost:500}];d.commercialOrders=[{kind:'PURCHASE',warehouseId:W.DEFAULT,lines:[{productId:'product-auto',quantity:10,fulfilled:2}],status:'CONFIRMED'},{kind:'SALE',warehouseId:W.DEFAULT,lines:[{productId:'product-auto',quantity:4,fulfilled:1}],status:'CONFIRMED'}];
 const b=A.reorder(d,'product-auto',W.DEFAULT,50);assert.deepEqual(b,{physical:5,incoming:8,reserved:3,projected:10,reorder:40});
});
test('V17 migration backup-first, idempotent and does not create user/stock changes',()=>{
 const f=fixture(),before=f.c.latest_(f.ss).data,backup=f.properties.get('RELEASE_BACKUP_V170');assert.ok(backup);f.c.setupStorvexV170();assert.equal(f.properties.get('RELEASE_BACKUP_V170'),backup);assert.equal(JSON.stringify(f.c.latest_(f.ss).data),JSON.stringify(before));assert.equal(f.properties.get('SPREADSHEET_ID'),'test-sheet');
 const bad=securityFixture();bad.c.setupSecurityV16();bad.fail.copy=true;assert.throws(()=>bad.c.setupStorvexV170());assert.equal(bad.properties.get('AUTOMATION_SCHEMA_V17'),undefined);
});
test('V17 rules require admin; save replay and version conflicts, preview has zero side effects',()=>{
 const f=fixture(),op=f.session({id:'operator-auto',roleIds:['operator'],warehouseIds:[W.DEFAULT]});assert.equal(f.ask('automation.rule.save',rule(),op.auth).ok,false);
 const id=randomUUID(),r=f.ask('automation.rule.save',rule(),f.root.auth,id);assert.equal(r.ok,true,r.error);assert.equal(f.ask('automation.rule.save',rule(),f.root.auth,id).duplicate,true);assert.equal(f.ask('automation.rule.save',{...r.value,version:0},f.root.auth).ok,false);
 const before=jobs(f).length,p=f.ask('automation.rule.preview',rule(),f.root.auth);assert.equal(p.ok,true,p.error);assert.equal(p.total,1);assert.equal(jobs(f).length,before);
});
test('V17 immutable manual request IDs and cooldown prevent duplicate notifications/jobs',()=>{
 const f=fixture(),r=save(f),id=randomUUID();assert.equal(f.ask('automation.rule.run',{id:r.id},f.root.auth,id).ok,true);const n=jobs(f).length;assert.equal(f.ask('automation.rule.run',{id:r.id},f.root.auth,id).duplicate,true);assert.equal(jobs(f).length,n);
 pump(f);const notices=f.ask('notifications.list',{},f.root.auth);assert.equal(notices.ok,true,notices.error);assert.equal(notices.unread,1);f.c.autoSweep_(f.ss,f.c.latest_(f.ss).data);assert.equal(jobs(f).filter(j=>j.ruleId===r.id&&j.kind==='notify').length,1);
 assert.equal(f.ask('notifications.read',{all:true},f.root.auth).ok,true);assert.equal(f.ask('notifications.list',{},f.root.auth).unread,0);
});
test('V17 notifications, preferences and subscriptions remain private per user',()=>{
 const f=fixture(),r=save(f),other=f.session({id:'other-auto'});run(f,r);pump(f);const row=f.ask('notifications.list',{},f.root.auth).rows[0];assert.equal(f.ask('notifications.list',{},other.auth).total,0);assert.equal(f.ask('notifications.read',{id:row.id},other.auth).ok,false);
 enableEmail(f);assert.equal(f.ask('automation.overview',{},other.auth).preferences.channels.inventory.email,false);
 const sub={endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{p256dh:'a'.repeat(87),auth:'b'.repeat(22)}};const res=f.ask('automation.subscription.save',{subscription:sub},f.root.auth);assert.equal(res.ok,true,res.error);assert.equal(f.ask('automation.subscriptions',{},other.auth).rows.length,0);assert.equal(f.ask('automation.subscription.revoke',{id:res.id},other.auth).ok,false);
 assert.equal(f.ask('automation.subscription.save',{subscription:{...sub,endpoint:'https://127.0.0.1/private'}},f.root.auth).ok,false);
});
test('V17 revoke permissions and resolve condition before work cancels pending delivery',()=>{
 const f=fixture(),r=save(f);run(f,r);const u=f.c.secGet_(f.ss,'users','user-root');u.active=false;f.c.secWrite_(f.ss,'users',u);pump(f);assert.equal(jobs(f)[0].status,'CANCELLED');assert.equal(f.sent.length,0);
 const q=fixture(),v=save(q);run(q,v);const d=q.c.latest_(q.ss).data;d.products[0].min=0;d.ledger=[{id:'in-auto',productId:'product-auto',warehouseId:W.DEFAULT,locationId:W.LOC,quantity:20,totalCost:2000,createdAt:new Date().toISOString()}];q.c.snapshot_(q.ss,d,randomUUID());pump(q);assert.equal(jobs(q)[0].status,'CANCELLED');
});
test('V17 MailApp sends once, honors quota, UNKNOWN does not automatically resend',()=>{
 const f=fixture();enableEmail(f);const r=save(f);run(f,r);pump(f);pump(f);assert.equal(f.sent.length,1);pump(f);assert.equal(f.sent.length,1);assert.match(f.sent[0].htmlBody,/<h2>Storvex/);
 const q=fixture();enableEmail(q);const v=save(q);run(q,v);pump(q);q.c.MailApp.getRemainingDailyQuota=()=>0;pump(q);assert.equal(jobs(q).find(x=>x.kind==='email').status,'RETRY');assert.equal(q.sent.length,0);
 const u=fixture();enableEmail(u);run(u,save(u));pump(u);u.c.MailApp.sendEmail=()=>{throw Error('network after send');};pump(u);assert.equal(jobs(u).find(x=>x.kind==='email').status,'UNKNOWN');pump(u);assert.equal(u.sent.length,0);
});
test('V17 escaped email templates, stale rule versions and quiet hours',()=>{
 const f=fixture();enableEmail(f);const t=f.ask('automation.template.save',{name:'Escape',title:'{{title}}',body:'<script>{{text}}</script>'},f.root.auth);assert.equal(t.ok,true,t.error);const r=save(f,rule({templateId:t.value.id}));run(f,r);pump(f);pump(f);assert.ok(f.sent[0].htmlBody.includes('&lt;script&gt;'));
 const q=fixture(),v=save(q);run(q,v);assert.equal(q.ask('automation.rule.save',{...v,active:false},q.root.auth).ok,true);pump(q);assert.equal(jobs(q)[0].status,'CANCELLED');
});
test('V17 reorder creates proposal with no stock changes and no duplicate OPEN proposal',()=>{
 const f=fixture(),r=save(f,rule({actions:['reorder']})),rev=f.c.latest_(f.ss).data.revision;run(f,r);pump(f);run(f,r);pump(f);const rows=f.ask('automation.proposals',{},f.root.auth).rows;assert.equal(rows.length,1);assert.equal(rows[0].quantity,50);assert.equal(f.c.latest_(f.ss).data.revision,rev);assert.equal(f.c.latest_(f.ss).data.ledger.length,0);
 assert.equal(f.ask('automation.proposal.close',{id:rows[0].id,version:0},f.root.auth).ok,false);
});
test('V17 FIFO age and expiry candidates use stock on hand; paid debt is not reminded',()=>{
 const d=data();d.ledger=[{id:'lot-a',productId:'product-auto',warehouseId:W.DEFAULT,locationId:W.LOC,quantity:10,totalCost:1000,createdAt:'2026-10-01T01:00:00Z'}];d.inventoryLotTags=[{ledgerId:'lot-a',lotCode:'LÔ-1',expiry:'2026-12-31'}];
 assert.equal(A.candidates(d,A.rule(rule({type:'expiry',options:{days:7}})),'2026-12-30T01:00:00Z')[0].days,1);assert.equal(A.candidates(d,A.rule(rule({type:'slow',options:{days:30}})),'2026-12-30T01:00:00Z').length,1);
 assert.equal(A.candidates(d,A.rule(rule({type:'debt'})),'2026-12-30T01:00:00Z').length,0);
});
test('V17 FEFO chooses expiry first, blocks expired POS, warn mode returns messages without altering source',()=>{
 let d=data();d.ledger=[{id:'lot-1',docId:'receipt-1',productId:'product-auto',warehouseId:W.DEFAULT,locationId:W.LOC,quantity:5,totalCost:500,unitCost:100,createdAt:'2026-11-01T01:00:00Z'},{id:'lot-2',docId:'receipt-2',productId:'product-auto',warehouseId:W.DEFAULT,locationId:W.LOC,quantity:5,totalCost:500,unitCost:100,createdAt:'2026-11-02T01:00:00Z'}];d.inventoryLotTags=[{ledgerId:'lot-1',lotCode:'GOOD',expiry:'2027-01-01'},{ledgerId:'lot-2',lotCode:'OLD',expiry:'2026-12-01'}];
 const payload={warehouseId:W.DEFAULT,partnerId:'customer-auto',lines:[{productId:'product-auto',quantity:2,price:200,locationId:W.LOC}]};assert.throws(()=>act(d,'commercial.pos',payload,{expiryPolicy:'block'}),/EXPIRED/);assert.equal(d.ledger.length,2);const ret=act(d,'commercial.pos',payload,{expiryPolicy:'warn'});assert.equal(ret.warnings.length,1);const ls=A.lotBalances(ret.data);assert.equal(ls.find(x=>x.lotCode==='OLD').quantity,3);assert.equal(ls.find(x=>x.lotCode==='GOOD').quantity,5);
});
test('V17 lot tagging requires revision/management and rejects historical relabel after outbound',()=>{
 const f=fixture();let d=f.c.latest_(f.ss).data;d.ledger=[{id:'lot-new',productId:'product-auto',warehouseId:W.DEFAULT,locationId:W.LOC,quantity:5,totalCost:500,createdAt:'2026-12-01T01:00:00Z'}];f.c.snapshot_(f.ss,d,randomUUID());const res=f.ask('automation.lot.save',{ledgerId:'lot-new',lotCode:'L1',expiry:'2027-01-01',revision:d.revision},f.root.auth);assert.equal(res.ok,true,res.error);
 d=f.c.latest_(f.ss).data;d.ledger.push({id:'out-1',productId:'product-auto',warehouseId:W.DEFAULT,locationId:W.LOC,quantity:-1,totalCost:-100,createdAt:'2026-12-02T01:00:00Z'});f.c.snapshot_(f.ss,d,randomUUID());assert.equal(f.ask('automation.lot.save',{ledgerId:'lot-new',lotCode:'L2',expiry:'2027-02-01',revision:d.revision},f.root.auth).ok,false);
});
test('V17 job leases recover crashes; UNKNOWN requires explicit RESEND and audit',()=>{
 const f=fixture(),r=save(f);run(f,r);let j=jobs(f)[0];j.status='SENDING';j.leaseUntil=new Date(0).toISOString();f.c.autoPut_(f.ss,'auJobs',j);pump(f);assert.equal(jobs(f)[0].status,'UNKNOWN');assert.equal(f.ask('automation.job.control',{id:j.id,control:'retry'},f.root.auth).ok,false);assert.equal(f.ask('automation.job.control',{id:j.id,control:'retry',confirm:'RESEND'},f.root.auth).ok,true);
});
test('V17 Node dispatcher uses independent bearer; report XLSX bytes valid and internal commands not public',async()=>{
 assert.equal(dispatchAuthorized('Bearer '+'a'.repeat(64),'a'.repeat(64)),true);assert.equal(dispatchAuthorized('wrong','a'.repeat(64)),false);
 let taken=false,out;await dispatchAutomation(async(cmd,v)=>{if(cmd.endsWith('claim')){if(taken)return {job:null};taken=true;return {job:{id:'job',kind:'report',lease:'lease',report:{format:'xlsx',columns:['name','quantity'],rows:[{name:'Tiếng Việt',quantity:5}],revision:1}}};}out=v;return {ok:true};});assert.equal(Buffer.from(out.base64,'base64').subarray(0,2).toString(),'PK');assert.equal(out.revision,1);
});
test('V17 Push invalid subscriptions expire; partial sends produce UNKNOWN completion payload',async()=>{
 const old={...process.env};Object.assign(process.env,{VAPID_PUBLIC_KEY:'p',VAPID_PRIVATE_KEY:'s',VAPID_SUBJECT:'mailto:test@example.com'});
 try{let count=0,done;await dispatchAutomation(async(cmd,v)=>{if(cmd.endsWith('claim'))return count++?{job:null}:{job:{id:'push',kind:'push',lease:'l',message:{title:'Storvex'},subscriptions:[{id:'expired',subscription:{endpoint:'https://fcm.googleapis.com/fcm/send/example'}}]}};done=v;return {ok:true};},{send:async()=>{throw Object.assign(Error('gone'),{statusCode:410});}});assert.deepEqual(done.expiredSubscriptions,['expired']);
 count=0;await dispatchAutomation(async(cmd,v)=>{if(cmd.endsWith('claim'))return count++?{job:null}:{job:{id:'push',kind:'push',lease:'l',message:{},subscriptions:[{id:'x',subscription:{endpoint:'https://fcm.googleapis.com/fcm/send/example'}}]}};done=v;return {ok:true};},{send:async()=>{throw Error('timeout');}});assert.equal(done.uncertain,true);
 }finally{process.env=old;}
});
test('V17 restore pauses queued effects; full backup retains rules/prefs but excludes runtime queue/subscriptions',()=>{
 const f=fixture(),r=save(f);run(f,r);f.c.autoPauseForRestore_(f.ss);assert.equal(jobs(f)[0].status,'CANCELLED');assert.equal(f.c.autoGet_(f.ss,'auState','settings').paused,true);
 const saved=f.c.fullBackup_(f.ss,f.c.latest_(f.ss).data,'Test',randomUUID());const read=f.c.fullReadBackup_(saved.fileId);assert.ok(read.security.auRules);assert.equal(read.security.auJobs,undefined);assert.equal(read.security.auSubscriptions,undefined);
});

test('V17 report claim/complete is lease-bound; permission race cancels export before file storage',()=>{
 const f=fixture(),r=save(f,rule({type:'schedule',actions:['report'],report:{type:'inventory',format:'xlsx',period:'current'}}));run(f,r);pump(f);const job=f.c.autoDispatch_(f.ss,f.c.latest_(f.ss).data,{command:'internal.automation.claim',data:{}}).job;assert.ok(job?.report);assert.ok(job.lease);
 const user=f.c.secGet_(f.ss,'users','user-root');user.warehouseIds=[W.DEFAULT];f.c.secWrite_(f.ss,'users',user);
 const out=f.c.autoDispatch_(f.ss,f.c.latest_(f.ss).data,{command:'internal.automation.complete',data:{id:job.id,lease:job.lease,revision:job.report.revision,base64:Buffer.from('PK-test').toString('base64')}});assert.equal(out.ok,true);assert.equal(jobs(f).find(x=>x.id===job.id).status,'CANCELLED');assert.equal(f.c.autoRows_(f.ss,'auReports').length,0);
});
test('V17 recipient warehouse ceilings prevent unauthorized alerts even when rule targets all warehouses',()=>{
 const f=fixture(),viewer=f.session({id:'viewer-auto',roleIds:['viewer'],warehouseIds:[]});const r=save(f,rule({recipients:{userIds:['viewer-auto']}}));run(f,r);assert.equal(jobs(f).length,0);assert.equal(f.ask('automation.lots',{},viewer.auth).ok,true);
});
test('V17 larger candidate sets progress across ticks without losing alerts or resetting active signals',()=>{
 const f=fixture();const d=f.c.latest_(f.ss).data;d.products=Array.from({length:250},(_,i)=>({...d.products[0],id:'p-auto-'+i,sku:'AUTO'+i}));f.c.snapshot_(f.ss,d,randomUUID());const r=save(f);f.c.autoSweep_(f.ss,d);f.c.autoSweep_(f.ss,d);f.c.autoSweep_(f.ss,d);const js=jobs(f).filter(x=>x.ruleId===r.id);assert.equal(js.length,250);assert.equal(new Set(js.map(x=>x.candidate.key)).size,250);f.c.autoSweep_(f.ss,d);assert.equal(jobs(f).filter(x=>x.ruleId===r.id).length,250);
});
test('V17 trigger installation is idempotent and removes only its own trigger',()=>{
 const f=fixture(),triggers=[{getHandlerFunction:()=> 'unrelated'}];f.c.ScriptApp={getProjectTriggers:()=>triggers,newTrigger:()=>({timeBased(){return this;},everyMinutes(n){assert.equal(n,1);return this;},create(){triggers.push({getHandlerFunction:()=> 'runStorvexAutomation'});}}),deleteTrigger:t=>triggers.splice(triggers.indexOf(t),1)};f.c.installStorvexAutomationTrigger();f.c.installStorvexAutomationTrigger();assert.equal(triggers.length,2);f.c.removeStorvexAutomationTrigger();assert.equal(triggers.length,1);
});
test('V17 approval outcome notifies requester without amounts; result read checks current document permission',()=>{
 const f=fixture();const d=f.c.latest_(f.ss).data;d.documents.push({id:'doc-approved',kind:'IN',status:'DRAFT',warehouseId:W.DEFAULT,createdBy:'user-root',lines:[],code:'PNTEST'});f.c.snapshot_(f.ss,d,randomUUID());f.c.secWrite_(f.ss,'approvals',{id:'approval-test',documentId:'doc-approved',status:'APPROVED',requestedBy:'user-root'});f.c.autoSecurityEvent_(f.ss,{command:'approval.decide',requestId:randomUUID(),after:{id:'approval-test',documentId:'doc-approved',status:'APPROVED',requestedBy:'user-root',amount:999999}});const rs=f.ask('notifications.list',{},f.root.auth);assert.equal(rs.ok,true,rs.error);assert.equal(rs.rows.length,1);assert.ok(!JSON.stringify(rs.rows).includes('999999'));
});
test('V17 previous-month report range, email list recipients and test-only rules never run by scheduler',()=>{
 const f=fixture(),r=A.rule(rule({type:'schedule',report:{type:'inventory',format:'pdf',period:'previousMonth'}}));assert.deepEqual(A.reportConfig(r,'2027-01-01T01:00:00Z'),{type:'inventory',from:'2026-12-01',to:'2026-12-31',warehouseId:''});
 const saved=save(f,rule({recipients:{emailList:['root@example.com']}}));run(f,saved);assert.equal(jobs(f).length,1);const q=f.ask('automation.template.test',{templateId:'default'},f.root.auth);assert.equal(q.ok,true,q.error);const n=jobs(f).length;f.c.autoSweep_(f.ss,f.c.latest_(f.ss).data);assert.equal(jobs(f).length,n);
});

test('V17 lot metadata retries reuse request ID after revision advances',()=>{
 const f=fixture();const d=f.c.latest_(f.ss).data;d.ledger=[{id:'tag-retry',productId:'product-auto',warehouseId:W.DEFAULT,locationId:W.LOC,quantity:1,totalCost:100,createdAt:'2026-12-01T01:00:00Z'}];f.c.snapshot_(f.ss,d,randomUUID());const id=randomUUID(),payload={ledgerId:'tag-retry',lotCode:'RETRY',expiry:'2027-01-01',revision:d.revision};const a=f.ask('automation.lot.save',payload,f.root.auth,id);assert.equal(a.ok,true,a.error);assert.equal(f.ask('automation.lot.save',payload,f.root.auth,id).duplicate,true);assert.equal(f.ask('automation.lot.save',{...payload,lotCode:'DIFFERENT'},f.root.auth,id).ok,false);
});
