import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import '../public/core.js';import '../public/warehouse-core.js';import '../public/commercial-core.js';import '../public/analytics-core.js';import '../public/automation-core.js';import '../public/advanced-core.js';
import {securityFixture} from './security-fixture.mjs';
const C=globalThis.StorvexCore,W=globalThis.StorvexWarehouse,X=globalThis.StorvexAdvanced,A=globalThis.StorvexAutomation;
const w=W.DEFAULT,l=W.LOC,p='product-v18',time='2026-12-30T00:00:00Z';
function raw(){const d=globalThis.StorvexAnalytics.migrate(W.migrate(C.blank()));d.products=[{id:p,name:"Hàng",sku:"V18",unitId:"unit-each",active:true,price:100,salePrice:200,categoryId:""}];d.customers=[{id:"customer",code:"KH",name:"KH",active:true}];d.suppliers=[{id:"supplier",code:"NCC",name:"NCC",active:true}];return d;}
function act(d,cmd,a,ctx={}){return C.action(d,cmd,a,{requestId:randomUUID(),actor:"user-root",now:time,...ctx});}
function set(d,cmd,a,ctx){return act(d,cmd,{warehouseId:w,...a},ctx).data;}
function setup(mode="Advanced",strategy="FEFO"){return set(raw(),"advanced.config",{mode,strategy});}
function receipt(d,q=5,meta={}){return act(d,"advanced.receive.manual",{warehouseId:w,productId:p,locationId:l,unitId:"unit-each",quantity:q,unitPrice:100,...meta}).data;}
function issue(d,q=1,extra={}){return set(d,"advanced.issue",{productId:p,locationId:l,unitId:"unit-each",quantity:q,...extra});}
function order(d,kind,q,bin=l){return act(d,"commercial.order",{kind,warehouseId:w,partnerId:kind==="SALE"?"customer":"supplier",lines:[{productId:p,locationId:bin,quantity:q,price:kind==="SALE"?200:100}]});}
function fixture(){const f=securityFixture();f.c.setupSecurityV16();const root=f.session({id:"user-root"});f.c.snapshot_(f.ss,raw(),randomUUID());f.c.setupStorvexV170();return {...f,root};}
test("V18 migrates historical ledger and lot metadata without altering financial state",()=>{
 let d=raw();let r=act(d,"document.save",{value:{kind:"IN",warehouseId:w,lines:[{productId:p,locationId:l,quantity:10,unitId:"unit-each",unitPrice:100}]}});d=act(r.data,"document.post",{id:r.result.id}).data;
 d.inventoryLotTags=[{ledgerId:d.ledger[0].id,lotCode:"OLD",expiry:"2027-01-01"}];const before=JSON.stringify(d),n=X.migrate(d);assert.equal(JSON.stringify(d),before);assert.deepEqual(n.ledger,d.ledger);assert.deepEqual(n.documents,d.documents);assert.equal(X.config(n,w).mode,"Standard");assert.equal(n.advanced.stock[0].lotCode,"OLD");assert.equal(n.advanced.stock[0].serial,"");assert.deepEqual(X.migrate(n),n);C.validateState(n);
});
test("V18 migration backup first, repeat safe, preserves source; copy failure blocks migration",()=>{
 const f=fixture();const before=f.c.latest_(f.ss).data;f.fail.copy=true;assert.throws(()=>f.c.setupStorvexV180());assert.equal(f.properties.get("INVENTORY_SCHEMA_V18"),undefined);f.fail.copy=false;const res=f.c.setupStorvexV180();assert.ok(res.backupId);const after=f.c.latest_(f.ss).data;assert.equal(JSON.stringify(after.ledger),JSON.stringify(before.ledger));const rev=after.revision;f.c.setupStorvexV180();assert.equal(f.c.latest_(f.ss).data.revision,rev);
});
test("V18 hierarchical locations, optional levels, capacity by quantity/weight/volume and category",()=>{
 let d=setup();let area=act(d,"warehouse.location",{warehouseId:w,code:"A1",name:"Khu A",type:"AREA"});let bin=act(area.data,"warehouse.location",{warehouseId:w,parentId:area.result.id,code:"BIN1",name:"Ô",type:"BIN"});d=bin.data;assert.equal(d.locations.find(x=>x.id===bin.result.id).parentId,area.result.id);
 d=set(d,"advanced.product",{productId:p,weight:2,volume:0.5});d=set(d,"advanced.location",{locationId:bin.result.id,x:25,y:25,quantityMax:4,weightMax:6,volumeMax:2});assert.ok(X.suggest(d,w,p,3).some(x=>x.locationId===bin.result.id));assert.ok(!X.suggest(d,w,p,4).some(x=>x.locationId===bin.result.id));assert.throws(()=>receipt(d,4,{locationId:bin.result.id}),/sức chứa/);d=receipt(d,3,{locationId:bin.result.id});assert.equal(X.usage(d,w,bin.result.id).weight,6);assert.equal(X.usage(d,w,bin.result.id).volume,1.5);assert.equal(X.qr(w,bin.result.id),"STORVEX:LOC:"+w+":"+bin.result.id);
});
test("V18 serial uniqueness, required lot, expiry/manufacture validation, atomic rejection",()=>{
 let d=set(setup(),"advanced.product",{productId:p,lotRequired:true,serialRequired:true});
 assert.throws(()=>receipt(d,2),/lô\/serial/);assert.throws(()=>receipt(d,2,{lotCode:"L",serials:["S1","S1"]}),/serial/);assert.throws(()=>receipt(d,1,{lotCode:"L",serials:["S1"],manufactured:"2027-02-01",expiry:"2027-01-01"}));
 d=receipt(d,2,{lotCode:"L",serials:["s1","s2"],manufactured:"2026-01-01",expiry:"2027-02-01",source:"NCC"});assert.equal(d.advanced.stock.length,2);assert.equal(d.advanced.stock[0].serial,"S1");const before=JSON.stringify(d);
 assert.throws(()=>receipt(d,1,{lotCode:"L2",serials:["s1"]}),/Serial/);assert.equal(JSON.stringify(d),before);assert.equal(X.atp(d,w,p,time).physical,2);
});
test("V18 FIFO / FEFO / LIFO allocate real buckets while average cost remains unchanged",()=>{
 for(const [strategy,expected] of [["FIFO","FIRST"],["FEFO","SECOND"],["LIFO","SECOND"]]){
 let d=setup("Advanced",strategy);
 d=receipt(d,2,{lotCode:"FIRST",expiry:"2028-01-01",unitPrice:100});
 d=act(d,"advanced.receive.manual",{warehouseId:w,productId:p,locationId:l,unitId:"unit-each",quantity:2,unitPrice:300,lotCode:"SECOND",expiry:"2027-01-01"},{now:"2026-12-30T01:00:00Z"}).data;
 d=issue(d);const out=d.advanced.events.filter(e=>e.quantity<0).at(-1);assert.equal(out.pieces[0].lotCode,expected);assert.equal(d.ledger.at(-1).totalCost,-200);assert.equal(C.stock(d,p),3);C.validateState(d);}
});
test("V18 status buckets are disjoint; ATP excludes expired and reserved without double subtract",()=>{
 let d=receipt(setup(),5,{lotCode:"OK",expiry:"2027-01-01"});d=receipt(d,2,{lotCode:"EXPIRED",expiry:"2026-01-01"});let ok=d.advanced.stock.find(b=>b.lotCode==="OK");d=set(d,"advanced.status",{bucketId:ok.id,quantity:1,status:"QUARANTINE"});d=set(d,"advanced.reserve",{productId:p,quantity:2,expiresAt:"2027-01-01T00:00:00Z"});
 let b=X.atp(d,w,p,time);assert.equal(b.physical,7);assert.equal(b.eligible,4);assert.equal(b.reserved,2);assert.equal(b.available,2);assert.equal(b.expired,2);assert.equal(b.status.QUARANTINE,1);
 assert.throws(()=>issue(d,3));assert.deepEqual(X.discrepancies(d),[]);
});
test("V18 reservations block status/move/out, manual consume and expiry release",()=>{
 let d=receipt(setup(),4,{lotCode:"A"}),b=d.advanced.stock[0];let r=act(d,"advanced.reserve",{warehouseId:w,productId:p,quantity:3,expiresAt:"2026-12-31T00:00:00Z"});
 d=r.data;assert.throws(()=>set(d,"advanced.status",{bucketId:b.id,quantity:2,status:"DAMAGED"}));assert.throws(()=>issue(d,2));d=issue(d,2,{bucketId:b.id,reservationId:r.result.id});assert.equal(X.atp(d,w,p,time).reserved,1);
 assert.equal(X.atp(d,w,p,"2027-01-01T00:00:00Z").reserved,0);d=set(d,"advanced.config",{mode:"Standard",strategy:"FIFO"},{now:"2027-01-01T00:00:00Z"});assert.equal(d.advanced.reservations[0].status,"EXPIRED");
});
test("V18 serial internal location transfer is one ledger transaction, status/age retained",()=>{
 let d=receipt(setup(),2,{lotCode:"T",serials:["AA","BB"]});let b=act(d,"warehouse.location",{warehouseId:w,code:"BIN2",name:"B",type:"BIN"});d=b.data;
 const stock=d.advanced.stock[0];d=set(d,"advanced.move",{bucketId:stock.id,quantity:1,locationId:b.result.id});
 assert.equal(d.advanced.stock.find(x=>x.serial==="AA").locationId,b.result.id);assert.equal(d.advanced.stock.find(x=>x.serial==="AA").receivedAt,stock.receivedAt);assert.equal(C.stock(d,p),2);assert.equal(d.advanced.transit.length,0);C.validateState(d);
});
test("V18 inter-warehouse partial receipt and loss retain serial identities and reconcile transit",()=>{
 let d=receipt(setup(),3,{lotCode:"T",serials:["A","B","C"]});let r=act(d,"warehouse.save",{code:"WH2",name:"Kho 2"});d=r.data;const w2=r.result.id,l2=W.defaultLoc(d,w2);
 r=act(d,"warehouse.transfer.save",{source:w,destination:w2,items:[{productId:p,from:l,to:l2,quantity:3}]});const id=r.result.id;d=act(r.data,"warehouse.transfer.confirm",{id}).data;d=act(d,"warehouse.transfer.dispatch",{id}).data;assert.equal(d.advanced.transit.length,3);
 d=act(d,"warehouse.transfer.receive",{id,items:[{id:r.result.items[0].id,quantity:1}]}).data;assert.equal(d.advanced.transit.length,2);assert.equal(d.advanced.stock.length,1);
 d=act(d,"warehouse.transfer.loss",{id,reason:"Chênh lệch"}).data;assert.equal(d.advanced.transit.length,0);assert.equal(d.advanced.events.at(-1).kind,"TRANSIT_LOSS");C.validateState(d);
});
test("V18 old direct document cancellation restores exact lot identity and refuses invalid reversal",()=>{
 let d=receipt(setup(),3,{lotCode:"B",serials:["B1","B2","B3"]});const receiptId=d.documents.at(-1).id;d=issue(d,1);let issueId=d.documents.at(-1).id;
 assert.throws(()=>act(d,"document.cancel",{id:receiptId,reason:"Hủy"}));d=act(d,"document.cancel",{id:issueId,reason:"Hủy"}).data;assert.equal(d.advanced.stock.length,3);assert.equal(new Set(d.advanced.stock.map(b=>b.serial)).size,3);C.validateState(d);
});
test("V18 Professional receiving: PO, QC, QR putaway and atomic receipt, direct fulfillment blocked",()=>{
 let d=setup("Professional");let o=order(d,"PURCHASE",3);d=o.data;assert.throws(()=>act(d,"commercial.fulfill",{id:o.result.id,lines:[{id:o.result.lines[0].id,quantity:3}]}),/Professional/);
 let r=act(d,"advanced.receive.create",{warehouseId:w,orderId:o.result.id,lineId:o.result.lines[0].id,quantity:3,locationId:l,lotCode:"POLOT",serials:["PO1","PO2","PO3"]});d=r.data;const id=r.result.id;assert.equal(C.stock(d,p),0);assert.throws(()=>set(d,"advanced.receive.commit",{id}));
 d=set(d,"advanced.receive.qc",{id,status:"QUARANTINE"});assert.throws(()=>set(d,"advanced.receive.putaway",{id,locationId:l,scan:"bad"}));d=set(d,"advanced.receive.putaway",{id,locationId:l,scan:X.qr(w,l)});d=set(d,"advanced.receive.commit",{id});assert.equal(C.stock(d,p),3);assert.equal(X.atp(d,w,p,time).available,0);assert.equal(d.commercialOrders[0].status,"FULFILLED");assert.equal(d.advanced.tasks[0].status,"COMMITTED");assert.throws(()=>set(d,"advanced.receive.commit",{id}));
});
test("V18 Professional pick/scan/pack/ship and return exact serial, no quantity or financial double count",()=>{
 let d=receipt(setup("Professional"),3,{lotCode:"SALE",serials:["A1","A2","A3"]});let o=order(d,"SALE",2);d=o.data;
 let r=act(d,"advanced.pick.create",{warehouseId:w,orderId:o.result.id,lineId:o.result.lines[0].id,locationId:l,quantity:2});d=r.data;const t=r.result,alloc=d.advanced.reservations.find(x=>x.id===t.reservationId).allocations;
 assert.throws(()=>set(d,"advanced.pack",{id:t.id,packages:[{quantity:2}]}));
 for(const a of alloc){const b=d.advanced.stock.find(b=>b.id===a.bucketId);assert.throws(()=>set(d,"advanced.pick.scan",{id:t.id,bucketId:b.id,quantity:1,scan:X.qr(w,l),itemScan:"WRONG"}));d=set(d,"advanced.pick.scan",{id:t.id,bucketId:b.id,quantity:1,scan:X.qr(w,l),itemScan:b.serial});}
 assert.throws(()=>set(d,"advanced.pack",{id:t.id,packages:[{quantity:3}]}));d=set(d,"advanced.pack",{id:t.id,packages:[{quantity:1},{quantity:1}]});d=set(d,"advanced.ship",{id:t.id});assert.equal(C.stock(d,p),1);assert.equal(d.commercialOrders[0].cost,200);assert.equal(d.commercialOrders[0].recognized,400);const shipped=d.advanced.events.filter(x=>x.quantity<0).at(-1).pieces.map(b=>b.serial);
 d=act(d,"commercial.return",{id:o.result.id,lineId:o.result.lines[0].id,quantity:1}).data;assert.ok(d.advanced.stock.some(b=>shipped.includes(b.serial)));assert.equal(C.stock(d,p),2);C.validateState(d);
});
test("V18 advanced count by bin/lot/serial with stale count detection and immutable delta",()=>{
 let d=receipt(setup("Professional"),2,{lotCode:"COUNT",serials:["C1","C2"]});
 let r=act(d,"advanced.count.create",{warehouseId:w,productId:p,locationId:l,blind:true,cycle:"MONTHLY"});d=r.data;const t=r.result;
 assert.throws(()=>set(d,"advanced.count.commit",{id:t.id}));d=set(d,"advanced.count.record",{id:t.id,bucketId:t.counts[0].bucketId,counted:0});d=set(d,"advanced.count.record",{id:t.id,bucketId:t.counts[1].bucketId,counted:1});
 const stale=receipt(d,1,{lotCode:"C3",serials:["C3"]});assert.throws(()=>set(stale,"advanced.count.commit",{id:t.id}),/Tồn đã đổi/);
 d=set(d,"advanced.count.commit",{id:t.id});assert.equal(C.stock(d,p),1);assert.equal(d.ledger.at(-1).quantity,-1);assert.equal(d.advanced.tasks[0].status,"COMMITTED");C.validateState(d);
});
test("V18 base unit conversion uses original immutable unit ratio",()=>{
 let d=setup();let r=act(d,"master.save",{kind:"units",value:{code:"BOX",name:"Hộp",ratio:12,active:true}});d=r.data;d=receipt(d,2,{unitId:r.result.id,lotCode:"BOX"});assert.equal(C.stock(d,p),24);assert.equal(d.advanced.stock[0].quantity,24);assert.equal(d.documents.at(-1).lines[0].ratio,12);
});
test("V18 reconciliation detects tampered quantity, serial duplicates and transit mismatch",()=>{
 let d=receipt(setup(),2,{serials:["T1","T2"]});let n=structuredClone(d);n.advanced.stock[0].quantity=2;assert.throws(()=>C.validateState(n),/INTEGRITY/);n=structuredClone(d);n.advanced.stock[1].serial="T1";assert.throws(()=>C.validateState(n),/INTEGRITY/);n=structuredClone(d);n.advanced.transit.push({...n.advanced.stock[0],serial:"",transferKey:"invalid"});assert.throws(()=>C.validateState(n),/INTEGRITY/);
});
test("V18 signed GAS permission ceiling, stock atomicity, request retry, stale revision and read-only diagnostics",()=>{
 const f=fixture();f.c.setupStorvexV180();const ask=(cmd,a,id)=>f.ask(cmd,{warehouseId:w,...a},f.root.auth,id);
 let x=ask("advanced.config",{mode:"Advanced",strategy:"FEFO"});assert.equal(x.ok,true,x.error);
 const viewer=f.session({id:"viewer-18",roleIds:["viewer"],warehouseIds:[w]});assert.equal(f.ask("advanced.config",{warehouseId:w,mode:"Professional",strategy:"FIFO"},viewer.auth).ok,false);
 const body={productId:p,locationId:l,unitId:"unit-each",quantity:2,unitPrice:100,lotCode:"GAS"},rid=randomUUID();x=ask("advanced.receive.manual",body,rid);assert.equal(x.ok,true,x.error);assert.equal(x.data.advanced.stock.length,1);
 x=ask("advanced.receive.manual",body,rid);assert.equal(x.ok,true,x.error);assert.equal(x.duplicate,true);assert.equal(ask("advanced.receive.manual",{...body,quantity:3},rid).ok,false);
 assert.equal(ask("advanced.status",{revision:0,bucketId:x.data.advanced.stock[0].id,quantity:1,status:"DAMAGED"}).ok,false);
 assert.equal(f.ask("automation.diagnostics",{},viewer.auth).ok,false);assert.equal(f.ask("automation.diagnostics",{},f.root.auth).ok,true);
});
test("V18 signed GAS advanced stock operations require configured workflow approval",()=>{
 const f=fixture();f.c.setupStorvexV180();
 let x=f.ask("advanced.config",{warehouseId:w,mode:"Advanced",strategy:"FIFO"},f.root.auth);assert.equal(x.ok,true,x.error);
 const settings=f.c.secGet_(f.ss,"settings","global");settings.approvalWarehouses=[w];f.c.secWrite_(f.ss,"settings",settings);
 const a={warehouseId:w,locationId:l,productId:p,unitId:"unit-each",quantity:1,unitPrice:100};x=f.ask("advanced.receive.manual",a,f.root.auth);assert.equal(x.ok,false);assert.match(x.error,/APPROVAL_REQUIRED/);assert.equal(f.c.latest_(f.ss).data.ledger.length,0);
});
test("V18 scoped project excludes other warehouse, preserves hidden cost and blind expected count",()=>{
 const f=fixture();f.c.setupStorvexV180();let d=receipt(setup("Professional"),1,{lotCode:"VISIBLE"});let q=act(d,"warehouse.save",{name:"Hidden",code:"WHX"});d=q.data;d=act(d,"advanced.config",{warehouseId:q.result.id,mode:"Advanced",strategy:"FIFO"}).data;d=receipt(d,1,{warehouseId:q.result.id,locationId:W.defaultLoc(d,q.result.id),lotCode:"SECRET"});
 let count=act(d,"advanced.count.create",{warehouseId:w,productId:p,locationId:l,blind:true});d=count.data;f.c.snapshot_(f.ss,d,randomUUID());const u=f.session({id:"view18",roleIds:["viewer"],warehouseIds:[w]});const result=f.ask("list",{},u.auth);assert.equal(result.ok,true,result.error);assert.ok(!JSON.stringify(result.data.advanced).includes("SECRET"));assert.equal(result.data.ledger[0].totalCost,null);assert.equal(result.data.advanced.stock.length,1);
});
test("V18 aging and ABC XYZ turnover by selected warehouse and no mutation of financial history",()=>{
 let d=receipt(setup(),5,{lotCode:"A",expiry:"2027-02-01"});let o=order(d,"SALE",2);d=act(o.data,"commercial.fulfill",{id:o.result.id,lines:[{id:o.result.lines[0].id,quantity:2}]}).data;
 const aging=X.aging(d,w,"2027-01-01T00:00:00Z");assert.equal(aging[0].quantity,3);assert.equal(aging[0].ageDays,2);assert.equal(aging[0].value,300);const a=globalThis.StorvexAnalytics.analyze(d,{warehouseId:w,from:"2026-12-30",to:"2026-12-31"});assert.equal(a.inventory[0].abc,"A");assert.ok(["X","Y","Z"].includes(a.inventory[0].xyz));assert.ok(a.inventory[0].turnover>0);
});
test("V18 blank optional order ID is valid and linked reservation transfers to pick without double count",()=>{
 let d=receipt(setup("Professional"),5,{lotCode:"PICK"});d=set(d,"advanced.reserve",{orderId:"",productId:p,quantity:1,locationId:l});assert.equal(X.atp(d,w,p,time).reserved,1);
 let r=order(d,"SALE",3);d=r.data;d=set(d,"advanced.reserve",{orderId:r.result.id,productId:p,quantity:3,locationId:l});
 d=set(d,"advanced.pick.create",{orderId:r.result.id,lineId:r.result.lines[0].id,locationId:l,quantity:3});assert.equal(X.atp(d,w,p,time).reserved,4);assert.equal(d.advanced.reservations[1].status,"TRANSFERRED");assert.equal(d.advanced.tasks[0].status,"PICK_PENDING");
});
test("V18 explicit commercial return uses actual putaway bin and restores selected serial to quarantine",()=>{
 let d=setup("Professional");let bin=act(d,"warehouse.location",{warehouseId:w,code:"RET",name:"Khu trả",type:"BIN"});d=bin.data;let po=order(d,"PURCHASE",2);d=po.data;
 let r=act(d,"advanced.receive.create",{warehouseId:w,orderId:po.result.id,lineId:po.result.lines[0].id,quantity:2,locationId:bin.result.id,lotCode:"PL",serials:["R1","R2"]});d=r.data;const id=r.result.id;
 d=set(d,"advanced.receive.qc",{id,status:"AVAILABLE"});d=set(d,"advanced.receive.putaway",{id,locationId:bin.result.id,scan:X.qr(w,bin.result.id)});d=set(d,"advanced.receive.commit",{id});
 d=set(d,"advanced.return",{orderId:po.result.id,lineId:po.result.lines[0].id,locationId:bin.result.id,quantity:1,serials:["R2"]});assert.equal(d.advanced.stock.find(x=>x.serial==="R2"),undefined);assert.equal(d.advanced.stock[0].serial,"R1");
 d=set(d,"advanced.config",{mode:"Advanced",strategy:"FIFO"});let so=order(d,"SALE",1,bin.result.id);d=act(so.data,"commercial.fulfill",{id:so.result.id,lines:[{id:so.result.lines[0].id,quantity:1}]}).data;
 d=set(d,"advanced.return",{orderId:so.result.id,lineId:so.result.lines[0].id,locationId:l,quantity:1,serials:["R1"],status:"QUARANTINE"});assert.equal(d.advanced.stock[0].serial,"R1");assert.equal(d.advanced.stock[0].status,"QUARANTINE");assert.equal(d.advanced.stock[0].locationId,l);C.validateState(d);
});
test("V18 unexpected discovered serial count adds a new pending bucket through ledger",()=>{
 let d=receipt(setup("Professional"),1,{serials:["KNOWN"]});const r=act(d,"advanced.count.create",{warehouseId:w,productId:p,locationId:l,blind:true});d=r.data;const id=r.result.id;
 d=set(d,"advanced.count.record",{id,bucketId:r.result.counts[0].bucketId,counted:1});assert.throws(()=>set(d,"advanced.count.add",{id,quantity:1,serials:["KNOWN"]}));
 d=set(d,"advanced.count.add",{id,quantity:1,lotCode:"FOUND",status:"PENDING",serials:["FOUND"]});d=set(d,"advanced.count.commit",{id});assert.equal(C.stock(d,p),2);assert.equal(d.advanced.stock.find(b=>b.serial==="FOUND").status,"PENDING");C.validateState(d);
});
test("V18 ATP includes unreserved SO once and excludes committed quantities already reserved",()=>{
 let d=receipt(setup(),10,{lotCode:"ATP"});let r=order(d,"SALE",5);d=r.data;d=set(d,"advanced.reserve",{orderId:r.result.id,productId:p,quantity:3});let b=X.atp(d,w,p,time);assert.equal(b.available,7);assert.equal(b.unreservedDemand,2);assert.equal(b.projected,5);
});
test("V18 ATP one-pass index and automation reorder over 5000 products / 20000 bucket balances",()=>{
 const d=X.migrate(raw());d.products=Array.from({length:5000},(_,i)=>({id:"p"+i,sku:"P"+i,name:"P"+i,active:true}));d.advanced.stock=Array.from({length:20000},(_,i)=>({id:"b"+i,warehouseId:w,locationId:l,productId:"p"+(i%5000),status:"AVAILABLE",quantity:2,expiry:""}));
 const start=performance.now(),index=X.atpIndex(d,time);for(const p of d.products)assert.equal(index.get(w,p.id).available,8);assert.ok(performance.now()-start<5000);
});
test("V18 operation approval executes once and backup stores complete advanced state",()=>{
 const f=fixture();f.c.setupStorvexV180();let x=f.ask("advanced.config",{warehouseId:w,mode:"Advanced",strategy:"FIFO"},f.root.auth);assert.equal(x.ok,true,x.error);
 const settings=f.c.secGet_(f.ss,"settings","global");settings.approvalWarehouses=[w];f.c.secWrite_(f.ss,"settings",settings);
 const data={warehouseId:w,locationId:l,productId:p,unitId:"unit-each",quantity:1,unitPrice:100,serials:["APPROVED"]};
 const request=f.ask("operation.request",{command:"advanced.receive.manual",data},f.root.auth);assert.equal(request.ok,true,request.error);const a=request.value;
 const approver=f.session({id:"approver-v18",roleIds:["manager"],warehouseIds:[w]});x=f.ask("approval.decide",{id:a.id,decision:"APPROVED",version:a.version},approver.auth);assert.equal(x.ok,true,x.error);
 x=f.ask("operation.execute",{id:a.operationId},f.root.auth);assert.equal(x.ok,true,x.error);assert.equal(x.data.advanced.stock[0].serial,"APPROVED");
 x=f.ask("operation.execute",{id:a.operationId},f.root.auth);assert.equal(x.ok,true,x.error);assert.equal(x.duplicate,true);assert.equal(f.c.latest_(f.ss).data.ledger.length,1);
 const d=f.c.latest_(f.ss).data,backup=f.c.fullBackup_(f.ss,d,"Manual",randomUUID()),read=f.c.fullReadBackup_(backup.fileId);assert.equal(read.manifest.version,"1.8.0");assert.equal(JSON.stringify(read.data.advanced),JSON.stringify(d.advanced));assert.equal(JSON.stringify(read.data.ledger),JSON.stringify(d.ledger));
 const changed=JSON.parse(JSON.stringify(d));changed.products[0].name="Changed";changed.revision++;f.c.snapshot_(f.ss,changed,randomUUID());const restore=f.c.fullRestore_(f.ss,changed,{command:"storage.restore",requestId:randomUUID(),actor:"user-root",data:{id:backup.id,revision:changed.revision,confirm:"RESTORE"}});assert.equal(restore.ok,true);assert.equal(JSON.stringify(f.c.latest_(f.ss).data.advanced),JSON.stringify(d.advanced));
});
test("V18 delivery diagnostics prevents altering a live dispatch lease or completed job",()=>{
 const f=fixture();const job={id:"diag-test",kind:"push",status:"DISPATCHING",leaseUntil:new Date(Date.now()+100000).toISOString(),at:new Date().toISOString(),attempts:1};f.c.autoPut_(f.ss,"auJobs",job);
 assert.equal(f.ask("automation.job.control",{id:job.id,control:"cancel"},f.root.auth).ok,false);
 job.status="DONE";f.c.autoPut_(f.ss,"auJobs",job);assert.equal(f.ask("automation.job.control",{id:job.id,control:"cancel"},f.root.auth).ok,false);
 const d=f.ask("automation.diagnostics",{},f.root.auth);assert.equal(d.ok,true,d.error);assert.equal(d.counts.DONE,1);
});
