/* V1.8: physical allocations are separate from immutable financial ledger.
 * All mutations are applied to a cloned snapshot, then checked against the ledger. */
(function(g){
  const C=g.StorvexCore,W=g.StorvexWarehouse,A=g.StorvexAutomation,base=C.action,priorValidate=C.validateState;
  const clone=x=>JSON.parse(JSON.stringify(x)), uid=()=>typeof Utilities!=="undefined"?Utilities.getUuid():crypto.randomUUID();
  const fail=m=>{throw Error(m)}, sum=(xs,f=x=>x.quantity)=>xs.reduce((s,x)=>s+f(x),0);
  const modes=["Standard","Advanced","Professional"], statuses=["AVAILABLE","DAMAGED","QUARANTINE","PENDING"], strategies=["FIFO","FEFO","LIFO"];
  const str=(x,n=100)=>C.str(x,n), day=x=>A.date(x), key=x=>[x.warehouseId,x.locationId,x.productId].join("|");
  const wh=(d,w)=>W.warehouse(d,w), loc=(d,w,l)=>W.location(d,w,l), product=(d,p)=>d.products.find(x=>x.id===p&&x.active!==false)||fail("Hàng hóa không hợp lệ");
  const config=(d,w)=>d.advanced?.configs.find(x=>x.warehouseId===w)||{warehouseId:w,mode:"Standard",strategy:"FEFO"};
  const profile=(d,w,p)=>d.advanced?.profiles.find(x=>x.warehouseId===w&&x.productId===p)||{};
  const capacity=(d,w,l)=>d.advanced?.locations.find(x=>x.warehouseId===w&&x.locationId===l)||{};
  const isAdvanced=(d,w)=>config(d,w).mode!=="Standard";
  const isPro=(d,w)=>config(d,w).mode==="Professional";
  const match=(x,w,l,p)=>x.warehouseId===w&&(!l||x.locationId===l)&&(!p||x.productId===p);
  const active=(r,now)=>r.status==="ACTIVE"&&(!r.expiresAt||Date.parse(r.expiresAt)>Date.parse(now));
  function held(d,b,now,except=[]){return sum(d.advanced.reservations.filter(r=>active(r,now)&&!except.includes(r.id)).flatMap(r=>r.allocations).filter(a=>a.bucketId===b.id));}
  function nowFor(ctx){return ctx.now||new Date().toISOString();}
  function expiryValid(v){return !v||(/^\d{4}-\d{2}-\d{2}$/.test(v)&&day(v+"T00:00:00Z")===v);}
  function metadata(x={}){
    const lotCode=str(x.lotCode,80),manufactured=str(x.manufactured,10),expiry=str(x.expiry,10),source=str(x.source,150);
    if(!expiryValid(manufactured)||!expiryValid(expiry)||manufactured&&expiry&&manufactured>expiry)fail("Ngày sản xuất / hết hạn không hợp lệ");
    return {lotCode,manufactured,expiry,source};
  }
  function amount(v){v=Number(v||0);if(!Number.isFinite(v)||v<0||v>1e12)fail("Giới hạn không hợp lệ");return v;}
  function addEvent(d,event){d.advanced.events.push(event);}
  function usage(d,w,l){
    const rows=d.advanced.stock.filter(x=>match(x,w,l)), c=capacity(d,w,l);
    const quantity=sum(rows),weight=sum(rows,x=>x.quantity*(profile(d,w,x.productId).weight||0)),volume=sum(rows,x=>x.quantity*(profile(d,w,x.productId).volume||0));
    return {warehouseId:w,locationId:l,quantity,weight,volume,quantityMax:c.quantityMax||0,weightMax:c.weightMax||0,volumeMax:c.volumeMax||0};
  }
  function fits(d,w,l,p,q){
    const u=usage(d,w,l),c=capacity(d,w,l),pr=profile(d,w,p),p0=product(d,p);
    if(c.categoryId&&c.categoryId!==p0.categoryId)return false;
    // Do not silently treat unknown weight/volume as zero when a limit exists.
    if(u.weightMax&&(!pr.weight||d.advanced.stock.some(x=>match(x,w,l)&&!profile(d,w,x.productId).weight)))return false;
    if(u.volumeMax&&(!pr.volume||d.advanced.stock.some(x=>match(x,w,l)&&!profile(d,w,x.productId).volume)))return false;
    return (!u.quantityMax||u.quantity+q<=u.quantityMax)&&(!u.weightMax||u.weight+q*(pr.weight||0)<=u.weightMax+1e-8)&&(!u.volumeMax||u.volume+q*(pr.volume||0)<=u.volumeMax+1e-8);
  }
  function suggest(d,w,p,q){return d.locations.filter(l=>l.active&&l.warehouseId===w&&["BIN","DEFAULT"].includes(l.type)&&fits(d,w,l.id,p,q)).map(l=>({...usage(d,w,l.id),code:l.code,name:l.name})).sort((a,b)=>Number(!a.quantityMax)-Number(!b.quantityMax)||(a.quantityMax?a.quantityMax-a.quantity:Infinity)-(b.quantityMax?b.quantityMax-b.quantity:Infinity)||a.code.localeCompare(b.code));}
  function compare(strategy){return (a,b)=>(strategy==="FEFO"?(a.expiry||"9999").localeCompare(b.expiry||"9999"):0)||(strategy==="LIFO"?-1:1)*String(a.receivedAt).localeCompare(String(b.receivedAt))||a.id.localeCompare(b.id);}
  function eligible(b,now){return b.status==="AVAILABLE"&&(!b.expiry||b.expiry>=day(now));}
  function select(d,w,l,p,q,now,options={}){
    let left=q;const out=[],except=options.except||[],strategy=options.strategy||config(d,w).strategy;
    const rows=d.advanced.stock.filter(b=>match(b,w,l,p)&&(options.allStatuses||b.status==="AVAILABLE")&&(options.allowExpired||!b.expiry||b.expiry>=day(now))).sort(compare(strategy));
    if(options.originIds)rows.sort((a,b)=>Number(options.originIds.includes(b.originId))-Number(options.originIds.includes(a.originId)));
    for(const b of rows){if(options.strictOrigin&&!options.originIds.includes(b.originId))continue;const n=Math.min(left,Math.max(0,b.quantity-held(d,b,now,except)));if(n){out.push({bucketId:b.id,quantity:n});left-=n;}if(!left)break;}
    if(left)fail("Không đủ tồn khả dụng (vị trí/lô, hạn dùng hoặc giữ chỗ)");
    return out;
  }
  function expirySweep(d,now){
    for(const r of d.advanced.reservations)if(r.status==="ACTIVE"&&!active(r,now)){r.status="EXPIRED";r.closedAt=now;}
    for(const t of d.advanced.tasks)if(t.type==="PICK"&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status)&&d.advanced.reservations.find(r=>r.id===t.reservationId)?.status==="EXPIRED")t.status="EXPIRED";
  }
  function consume(d,alloc,w,l,p,q,now,options={}){
    if(!Array.isArray(alloc)||sum(alloc)!==q||new Set(alloc.map(a=>a.bucketId)).size!==alloc.length)fail("Phân bổ lô/serial không khớp số lượng");
    const pieces=[];
    for(const a of alloc){
      const b=d.advanced.stock.find(x=>x.id===a.bucketId),n=C.qty(a.quantity);
      if(!b||!match(b,w,l,p)||!options.allStatuses&&b.status!=="AVAILABLE"||!options.allowExpired&&b.expiry&&b.expiry<day(now)||n>b.quantity-held(d,b,now,options.except||[]))fail("Lô/serial không còn khả dụng");
      pieces.push({...b,quantity:n});b.quantity-=n;
    }
    d.advanced.stock=d.advanced.stock.filter(x=>x.quantity>0);
    return pieces;
  }
  function carry(rows,q){
    const out=[]; let left=q;
    for(const b of rows){let n=Math.min(left,b.quantity);if(n){out.push({...b,quantity:n});b.quantity-=n;left-=n;}if(!left)break;}
    return {pieces:out,left};
  }
  function newPieces(d,l,m,now,legacy=false){
    const q=l.quantity,w=W.whid(l),p=l.productId,pr=profile(d,w,p),meta=metadata(m),serials=Array.isArray(m?.serials)?m.serials.map(s=>str(s,100).toUpperCase()):[];
    if(serials.length&&(serials.length!==q||serials.some(s=>!s)||new Set(serials).size!==serials.length||serials.length>500))fail("Mỗi đơn vị cần một serial duy nhất (tối đa 500/lần)");
    if(!legacy&&isAdvanced(d,w)&&((pr.lotRequired&&!meta.lotCode)||(pr.serialRequired&&!serials.length)))fail("Sản phẩm yêu cầu lô/serial; sử dụng màn Kho nâng cao");
    const status=m?.status||"AVAILABLE";if(!statuses.includes(status))fail("Trạng thái tồn không hợp lệ");
    const existing=new Set(d.advanced.serialRegistry||[]);
    if(serials.some(s=>existing.has(s)))fail("Serial đã tồn tại trong lịch sử");
    d.advanced.serialRegistry.push(...serials);
    const b={originId:l.id,productId:p,warehouseId:w,locationId:W.locid(l),receivedAt:l.createdAt||l.at||now,...meta,status};
    return serials.length?serials.map(s=>({...b,serial:s,quantity:1})): [{...b,serial:"",quantity:q}];
  }
  function receive(d,l,pieces,now,legacy){
    const w=W.whid(l),locId=W.locid(l);
    if(!legacy&&isAdvanced(d,w)&&!fits(d,w,locId,l.productId,l.quantity))fail("Vị trí không đủ sức chứa hoặc không phù hợp hàng hóa");
    return pieces.map((b,i)=>{
      const row={...b,id:l.id+":"+i,warehouseId:w,locationId:locId,productId:l.productId};
      d.advanced.stock.push(row);return clone(row);
    });
  }
  function movement(d,l,now,opts={}){
    const w=W.whid(l),lId=W.locid(l),p=l.productId,doc=opts.index?opts.index.docs.get(l.docId):d.documents.find(x=>x.id===l.docId),legacy=!!opts.legacy,
      meta=opts.meta||(opts.index?opts.index.tags.get(l.id):d.inventoryLotTags?.find(x=>x.ledgerId===l.id))||{},strategy=legacy?"FEFO":config(d,w).strategy;
    let pieces=[],k=l.transferId&&l.transferId+":"+p,reverse=doc?.reverseOf;
    let order=doc?.commercialId&&(opts.index?opts.index.orders.get(doc.commercialId):d.commercialOrders?.find(o=>o.id===doc.commercialId)),commercialReturn=opts.index?opts.index.returns.has(l.docId):(d.commercialReturns||[]).some(r=>r.docId===l.docId);
    // For new commercial returns, original outbound allocations are restored, never fabricated.
    const history=(reverse||commercialReturn)?d.advanced.events.filter(e=>e.kind==="MOVEMENT"&&e.productId===p):[];
    if(l.quantity<0){
      const special=legacy||!!reverse||commercialReturn||opts.allStatuses;
      const originIds=reverse?d.ledger.filter(x=>x.docId===reverse&&x.quantity>0).map(x=>x.id):commercialReturn&&order?.kind==="PURCHASE"?d.ledger.filter(x=>x.quantity>0&&d.documents.some(y=>y.id===x.docId&&y.commercialId===order.id)).map(x=>x.id):null;
      const allowExpired=legacy||special||!isAdvanced(d,w);
      const allocations=opts.allocations||select(d,w,lId,p,-l.quantity,now,{allStatuses:special,allowExpired,except:opts.except,strategy,originIds,strictOrigin:!!originIds&&!legacy&&isAdvanced(d,w)});
      if(originIds&&!legacy&&isAdvanced(d,w)&&allocations.some(a=>!originIds.includes(d.advanced.stock.find(b=>b.id===a.bucketId)?.originId)))fail("Lô không thuộc chứng từ gốc");
      pieces=consume(d,allocations,w,lId,p,-l.quantity,now,{allStatuses:special,allowExpired,except:opts.except});
      if(!legacy&&pieces.some(b=>b.expiry&&b.expiry<day(now))&&!special){if(opts.expiryPolicy==="block")fail("EXPIRED: Lô đã hết hạn");opts.warnings?.push("Lô đã hết hạn");}
      if(k)d.advanced.transit.push(...pieces.map(b=>({...b,transferKey:k})));
    }else{
      let left=l.quantity,carried=[];
      if(k){const take=carry(d.advanced.transit.filter(b=>b.transferKey===k),left);carried=take.pieces;left=take.left;d.advanced.transit=d.advanced.transit.filter(b=>b.quantity>0);}
      else if(reverse||commercialReturn&&order?.kind==="SALE"){
        const candidate=history.filter(e=>e.quantity<0&&!e.transferId&&(reverse?e.docId===reverse:e.orderId===order.id&&!e.isReturn));
        const prior=history.filter(e=>e.quantity>0&&(reverse?e.reverseOf===reverse:e.orderId===order.id&&e.isReturn)).flatMap(e=>e.pieces);
        const values=candidate.flatMap(e=>e.pieces.map(b=>({...b})));
        // Return previously removed units in order; already returned portions are deducted.
        for(const r of prior){let n=r.quantity;for(const b of values){if(b.originId!==r.originId||b.serial!==r.serial)continue;const v=Math.min(b.quantity,n);b.quantity-=v;n-=v;if(!n)break;}}
        if(opts.returnSerials?.length){
          if(opts.returnSerials.length!==left||new Set(opts.returnSerials).size!==left)fail("Danh sách serial trả không khớp số lượng");
          const chosen=opts.returnSerials.map(s=>values.find(b=>b.serial===s&&b.quantity===1)||fail("Serial chưa xuất hoặc đã trả"));
          const take=carry(chosen,left);carried=take.pieces;left=take.left;
        }else{const take=carry(values,left);carried=take.pieces;left=take.left;}
      }
      if(left){
        if(!legacy&&(k||reverse||commercialReturn)&&isAdvanced(d,w))fail("Không truy xuất được lô/serial gốc để hoàn trả");
        carried.push(...newPieces(d,{...l,quantity:left},meta,now,legacy));
      }
      for(const b of carried){delete b.transferKey;if(opts.returnStatus)b.status=opts.returnStatus;}
      pieces=receive(d,l,carried,now,legacy);
    }
    addEvent(d,{id:l.id,kind:"MOVEMENT",warehouseId:w,locationId:lId,productId:p,docId:l.docId,transferId:l.transferId||"",orderId:order?.id||"",reverseOf:reverse||"",isReturn:commercialReturn,quantity:l.quantity,at:l.createdAt||l.at||now,pieces});
  }
  function trimTransit(d,now){
    for(const t of d.transfers||[])for(const x of t.items){
      const pending=x.dispatched-x.received-(x.returned||0)-(x.lost||0),k=t.id+":"+x.productId,rows=d.advanced.transit.filter(b=>b.transferKey===k),extra=sum(rows)-pending;
      if(extra<0)fail("Tồn đang chuyển không khớp");
      if(extra){const r=carry(rows,extra);addEvent(d,{id:"loss:"+t.id+":"+x.productId+":"+(x.lost||0),kind:"TRANSIT_LOSS",warehouseId:t.source,productId:x.productId,transferId:t.id,at:now,pieces:r.pieces});}
    }
    d.advanced.transit=d.advanced.transit.filter(b=>b.quantity>0);
  }
  function migrate(source){
    if(source.advanced?.schema===18)return clone(source);
    const d=clone(source);
    d.advanced={schema:18,configs:[],profiles:[],locations:[],stock:[],transit:[],events:[],reservations:[],tasks:[],serialRegistry:[]};
    const index={docs:new Map(d.documents.map(x=>[x.id,x])),tags:new Map((d.inventoryLotTags||[]).map(x=>[x.ledgerId,x])),orders:new Map((d.commercialOrders||[]).map(x=>[x.id,x])),returns:new Set((d.commercialReturns||[]).map(x=>x.docId))};
    for(const l of d.ledger)movement(d,l,l.createdAt||l.at||"1970-01-01T00:00:00Z",{legacy:true,index});
    trimTransit(d,new Date().toISOString());validate(d);return d;
  }
  function discrepancies(d){
    const map=new Map([...W.balances(d)].map(([k,b])=>[k,b.qty]));
    for(const b of d.advanced.stock)map.set(key(b),(map.get(key(b))||0)-b.quantity);
    return [...map].filter(([,v])=>v!==0).map(([locationProduct,delta])=>({locationProduct,delta}));
  }
  function validate(d){
    if(!d.advanced)return;
    const a=d.advanced;
    if(a.schema!==18||discrepancies(d).length)fail("INTEGRITY: Tồn lô/vị trí không khớp ledger");
    const ids=new Set(),serials=new Set(),registry=new Set(a.serialRegistry),origins=new Map(d.ledger.filter(l=>l.quantity>0).map(l=>[l.id,l.productId])),locs=new Map(d.locations.map(l=>[l.id,l.warehouseId]));
    if(registry.size!==a.serialRegistry.length)fail("INTEGRITY: Trùng serial registry");
    for(const b of [...a.stock,...a.transit]){
      if(origins.get(b.originId)!==b.productId||!Number.isSafeInteger(b.quantity)||b.quantity<=0||!statuses.includes(b.status)||b.serial&&(b.quantity!==1||serials.has(b.serial)||!registry.has(b.serial)))fail("INTEGRITY: Lô/serial không hợp lệ");
      if(b.serial)serials.add(b.serial);
      if(b.transferKey)continue;
      if(ids.has(b.id))fail("INTEGRITY: Bucket trùng");ids.add(b.id);
      if(locs.get(b.locationId)!==b.warehouseId)fail("INTEGRITY: Vị trí không thuộc kho");
    }
    const pending=new Map();
    for(const t of d.transfers||[])for(const x of t.items)pending.set(t.id+":"+x.productId,x.dispatched-x.received-(x.returned||0)-(x.lost||0));
    for(const b of a.transit)pending.set(b.transferKey,(pending.get(b.transferKey)||0)-b.quantity);
    if([...pending.values()].some(q=>q!==0))fail("INTEGRITY: Tồn đang chuyển sai");
    const heldTotals=new Map(),byId=new Map(a.stock.map(b=>[b.id,b]));
    for(const r of a.reservations.filter(r=>r.status==="ACTIVE"))for(const x of r.allocations){if(!Number.isSafeInteger(x.quantity)||x.quantity<=0||!byId.has(x.bucketId)||byId.get(x.bucketId).warehouseId!==r.warehouseId||byId.get(x.bucketId).productId!==r.productId)fail("INTEGRITY: Giữ chỗ sai");heldTotals.set(x.bucketId,(heldTotals.get(x.bucketId)||0)+x.quantity);}
    for(const [id,n] of heldTotals)if(n>(byId.get(id)?.quantity||0))fail("INTEGRITY: Giữ chỗ vượt tồn");
  }
  function atpIndex(d,now=new Date().toISOString()){
    const m=new Map(),buckets=new Map(d.advanced.stock.map(b=>[b.id,b])),transfers=new Map((d.transfers||[]).flatMap(t=>t.items.map(x=>[t.id+":"+x.productId,t.destination])));
    const get=(w,p)=>{const k=w+"|"+p;if(!m.has(k))m.set(k,{physical:0,eligible:0,reserved:0,available:0,incoming:0,inTransit:0,committed:0,linkedReserved:0,unreservedDemand:0,projected:0,status:Object.fromEntries(statuses.map(s=>[s,0])),expired:0});return m.get(k);};
    for(const b of d.advanced.stock){const v=get(b.warehouseId,b.productId);v.physical+=b.quantity;v.status[b.status]+=b.quantity;if(eligible(b,now))v.eligible+=b.quantity;else if(b.status==="AVAILABLE")v.expired+=b.quantity;}
    for(const r of d.advanced.reservations)if(active(r,now))for(const a of r.allocations){const b=buckets.get(a.bucketId);if(b&&eligible(b,now)){const v=get(b.warehouseId,b.productId);v.reserved+=a.quantity;if(r.orderId)v.linkedReserved+=a.quantity;}}
    for(const o of d.commercialOrders||[])if(o.status!=="CANCELLED")for(const l of o.lines){const v=get(o.warehouseId,l.productId);if(o.kind==="PURCHASE")v.incoming+=l.quantity-l.fulfilled;else if(o.kind==="SALE")v.committed+=l.quantity-l.fulfilled;}
    for(const b of d.advanced.transit){const to=transfers.get(b.transferKey);if(to)get(to,b.productId).inTransit+=b.quantity;}
    for(const v of m.values()){v.available=v.eligible-v.reserved;v.unreservedDemand=Math.max(0,v.committed-v.linkedReserved);v.projected=v.available+v.incoming+v.inTransit-v.unreservedDemand;}
    return {get};
  }
  function atp(d,w,p,now=new Date().toISOString()){return atpIndex(d,now).get(w,p);}
  function createReservation(d,a,ctx){
    const now=nowFor(ctx),w=a.warehouseId,p=a.productId,q=C.qty(a.quantity),l=a.locationId||"";
    wh(d,w);product(d,p);if(l)loc(d,w,l);
    const expiresAt=a.expiresAt?new Date(a.expiresAt).toISOString():"";
    if(expiresAt&&Date.parse(expiresAt)<=Date.parse(now))fail("Hạn giữ chỗ phải ở tương lai");
    const order=a.orderId&&d.commercialOrders?.find(o=>o.id===a.orderId&&o.warehouseId===w&&o.kind==="SALE"&&["CONFIRMED","PARTIAL"].includes(o.status)),line=order?.lines?.find(l=>l.productId===p);
    if(a.orderId&&(!line||q+sum(d.advanced.reservations.filter(r=>active(r,now)&&r.orderId===a.orderId&&r.productId===p),r=>sum(r.allocations))>line.quantity-line.fulfilled))fail("Giữ chỗ vượt đơn bán còn lại");
    const r={id:uid(),warehouseId:w,productId:p,orderId:order?.id||"",quantity:q,allocations:select(d,w,l,p,q,now),expiresAt,status:"ACTIVE",createdAt:now,createdBy:ctx.actor||"admin",note:str(a.note,250)};
    d.advanced.reservations.push(r);return r;
  }
  function pickReservation(d,a,ctx){
    const now=nowFor(ctx);let left=a.quantity;
    const taken=[],sources=[];
    for(const r of d.advanced.reservations.filter(r=>r.orderId===a.orderId&&r.productId===a.productId&&r.warehouseId===a.warehouseId&&active(r,now)&&!d.advanced.tasks.some(t=>t.reservationId===r.id&&!["CANCELLED","EXPIRED","COMMITTED"].includes(t.status)))){
      for(const x of r.allocations){
        const b=d.advanced.stock.find(b=>b.id===x.bucketId);
        if(!b||!match(b,a.warehouseId,a.locationId,a.productId)||!eligible(b,now))continue;
        const q=Math.min(left,x.quantity);if(q){taken.push({bucketId:b.id,quantity:q});x.quantity-=q;left-=q;sources.push(r.id);}if(!left)break;
      }
      r.allocations=r.allocations.filter(x=>x.quantity);if(!r.allocations.length)finishReservation(r,"TRANSFERRED",now);
      if(!left)break;
    }
    // Hold converted allocations while the remainder is selected.
    const r={id:uid(),warehouseId:a.warehouseId,productId:a.productId,orderId:a.orderId,quantity:a.quantity,allocations:[],expiresAt:a.expiresAt?new Date(a.expiresAt).toISOString():"",status:"ACTIVE",createdAt:now,createdBy:ctx.actor||"admin",sourceReservations:[...new Set(sources)]};
    if(r.expiresAt&&Date.parse(r.expiresAt)<=Date.parse(now))fail("Hạn giữ chỗ phải ở tương lai");
    // Do not extend a reservation beyond its original expiry without an explicit new hold.
    for(const id of r.sourceReservations){const old=d.advanced.reservations.find(x=>x.id===id);if(old?.expiresAt&&(!r.expiresAt||old.expiresAt<r.expiresAt))r.expiresAt=old.expiresAt;}
    const merge=x=>{const existing=r.allocations.find(v=>v.bucketId===x.bucketId);if(existing)existing.quantity+=x.quantity;else r.allocations.push({...x});};
    taken.forEach(merge);d.advanced.reservations.push(r);
    if(left)select(d,a.warehouseId,a.locationId,a.productId,left,now).forEach(merge);
    const line=d.commercialOrders.find(o=>o.id===a.orderId)?.lines.find(l=>l.productId===a.productId);
    if(!line||sum(d.advanced.reservations.filter(x=>x.orderId===a.orderId&&x.productId===a.productId&&active(x,now)),x=>sum(x.allocations))>line.quantity-line.fulfilled)fail("Giữ chỗ vượt đơn còn lại");
    return r;
  }
  function finishReservation(r,status,now){r.status=status;r.closedAt=now;}
  function processBase(d,cmd,a,ctx,opts={}){
    const before=d.ledger.length,ret=base(d,cmd,a,ctx),next=ret.data;ret.warnings=ret.warnings||[];
    // The base command uses the same cloned state; allocations are added only after successful ledger mutation.
    const orderId=cmd==="commercial.fulfill"?a.id:"";
    for(const l of next.ledger.slice(before)){
      let extra={...opts,warnings:ret.warnings||[],expiryPolicy:ctx.expiryPolicy};
      if(l.quantity<0&&orderId&&!opts.allocations){
        const reservations=next.advanced.reservations.filter(r=>active(r,nowFor(ctx))&&r.orderId===orderId&&r.productId===l.productId);
        let left=-l.quantity;const allocations=[];
        for(const r of reservations){for(const x of r.allocations){const b=next.advanced.stock.find(b=>b.id===x.bucketId);if(!b||!match(b,W.whid(l),W.locid(l),l.productId)||!eligible(b,nowFor(ctx)))continue;let n=Math.min(left,x.quantity);if(n){const old=allocations.find(a=>a.bucketId===x.bucketId);if(old)old.quantity+=n;else allocations.push({bucketId:x.bucketId,quantity:n});x.quantity-=n;left-=n;}if(!left)break;}r.allocations=r.allocations.filter(x=>x.quantity);if(!r.allocations.length)finishReservation(r,"CONSUMED",nowFor(ctx));}
        if(left){
          const shadow=clone(next);
          for(const x of allocations){const b=shadow.advanced.stock.find(b=>b.id===x.bucketId);b.quantity-=x.quantity;}
          const rest=select(shadow,W.whid(l),W.locid(l),l.productId,left,nowFor(ctx));
          for(const item of rest){const existing=allocations.find(x=>x.bucketId===item.bucketId);if(existing)existing.quantity+=item.quantity;else allocations.push(item);}
        }
        extra.allocations=allocations;
      }
      if(opts.metas)extra.meta=opts.metas[l.productId];
      movement(next,l,nowFor(ctx),extra);
    }
    if(cmd==="commercial.cancel"){for(const r of next.advanced.reservations)if(r.orderId===a.id&&r.status==="ACTIVE")finishReservation(r,"RELEASED",nowFor(ctx));for(const t of next.advanced.tasks)if(t.orderId===a.id&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status))t.status="CANCELLED";}
    trimTransit(next,nowFor(ctx));validate(next);return ret;
  }
  function action(source,cmd,input={},ctx={}){
    if(!cmd.startsWith("advanced.")&&!source.advanced)return base(source,cmd,input,ctx);
    const a=input.value||input,now=nowFor(ctx),actor=ctx.actor||"admin",rid=ctx.requestId||uid(),d=migrate(source);
    expirySweep(d,now);
    if(!cmd.startsWith("advanced.")){
      if(cmd==="commercial.fulfill"){
        const o=(d.commercialOrders||[]).find(x=>x.id===a.id);
        if(o&&isPro(d,o.warehouseId))fail("Kho Professional: sử dụng nhận hàng hoặc pick/pack trong Kho nâng cao");
      }
      if(cmd==="warehouse.save"&&a.active===false&&d.advanced.tasks.some(t=>t.warehouseId===a.id&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status)))fail("Kho đang có tác vụ nâng cao");
      if(cmd==="master.save"&&input.kind==="products"&&a.active===false&&d.advanced.tasks.some(t=>t.productId===a.id&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status)))fail("Hàng hóa đang có tác vụ nâng cao");
      const ret=processBase(d,cmd,input,ctx);
      // Deletion/deactivation of a bin with pending tasks must not orphan work.
      if(cmd==="warehouse.location"&&a.active===false&&ret.data.advanced.tasks.some(t=>t.locationId===a.id&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status)))fail("Vị trí đang có tác vụ nâng cao");
      return ret;
    }
    if(a.revision!==undefined&&a.revision!==d.revision)fail("CONFLICT: Dữ liệu đã thay đổi; tải lại");
    if(d.audit.some(x=>x.id===rid))fail("Mã yêu cầu đã dùng");
    const w=a.warehouseId;wh(d,w);
    if(!["advanced.config","advanced.location","advanced.product"].includes(cmd)&&!isAdvanced(d,w))fail("Bật chế độ Advanced hoặc Professional trước");
    const state=d.advanced,task=()=>state.tasks.find(t=>t.id===a.id&&t.warehouseId===w)||fail("Không tìm thấy tác vụ");
    const bucket=()=>state.stock.find(b=>b.id===a.bucketId&&b.warehouseId===w)||fail("Không tìm thấy lô/serial");
    const upsert=(rows,r,match)=>{const i=rows.findIndex(match);if(i<0)rows.push(r);else rows[i]=r;return r;};
    let result,output=d;
    if(cmd==="advanced.receive.manual"||cmd==="advanced.issue"){
      const incoming=cmd==="advanced.receive.manual",p=product(d,a.productId),unit=d.units.find(u=>u.id===a.unitId&&u.active!==false)||fail("Đơn vị không hợp lệ"),q=C.qty(a.quantity),baseQty=q*unit.ratio;
      if(!Number.isSafeInteger(baseQty)||baseQty>1e9)fail("Số lượng quy đổi không hợp lệ");
      loc(d,w,a.locationId);
      let opts={};if(incoming)opts.meta=a;else if(a.bucketId){
        const b=bucket();if(b.productId!==p.id||b.locationId!==a.locationId)fail("Lô không khớp hàng/vị trí");
        if(a.reservationId){
          const r=state.reservations.find(r=>r.id===a.reservationId&&r.warehouseId===w&&!r.orderId&&active(r,now));
          const x=r?.allocations.find(x=>x.bucketId===b.id);if(!x||x.quantity<baseQty)fail("Giữ chỗ không khớp");
          x.quantity-=baseQty;r.allocations=r.allocations.filter(x=>x.quantity);if(!r.allocations.length)finishReservation(r,"CONSUMED",now);
        }
        opts.allocations=[{bucketId:b.id,quantity:baseQty}];
      }
      if(!incoming&&a.reservationId&&!a.bucketId)fail("Chọn lô được giữ chỗ");
      const saved=base(d,"document.save",{value:{kind:incoming?"IN":"OUT",warehouseId:w,type:incoming?"OTHER":"OTHER",note:str(a.note||a.source,250),lines:[{productId:p.id,locationId:a.locationId,unitId:unit.id,quantity:q,unitPrice:incoming?C.amount(a.unitPrice??p.price??0):p.salePrice||0}]}},{...ctx,requestId:uid()});
      const ret=processBase(saved.data,"document.post",{id:saved.result.id},{...ctx,requestId:uid()},opts);output=ret.data;result=ret.result;
    }else if(cmd==="advanced.return"){
      const o=d.commercialOrders?.find(o=>o.id===a.orderId&&o.warehouseId===w),line=o?.lines?.find(l=>l.id===a.lineId);
      if(!line)fail("Không tìm thấy dòng hàng đã giao/nhận");
      loc(d,w,a.locationId);const q=C.qty(a.quantity);let opts={};
      const serials=Array.isArray(a.serials)?a.serials.map(x=>str(x,100).toUpperCase()):[];
      if(o.kind==="SALE"){
        opts.returnSerials=serials;opts.returnStatus=a.status||"QUARANTINE";if(!statuses.includes(opts.returnStatus))fail("Trạng thái trả hàng không hợp lệ");
      }else if(serials.length){
        if(serials.length!==q||new Set(serials).size!==q)fail("Serial trả không khớp số lượng");
        opts.allocations=serials.map(s=>{const b=state.stock.find(x=>match(x,w,a.locationId,line.productId)&&x.serial===s);if(!b)fail("Serial không ở vị trí trả");return {bucketId:b.id,quantity:1};});
      }
      const ret=processBase(d,"commercial.return",{id:o.id,lineId:line.id,quantity:q,locationId:a.locationId},{...ctx,advancedWorkflow:true,requestId:uid()},opts);output=ret.data;result=ret.result;
    }else if(cmd==="advanced.config"){
      if(!modes.includes(a.mode)||!strategies.includes(a.strategy))fail("Chế độ hoặc phương thức xuất không hợp lệ");
      if(a.mode!=="Professional"&&state.tasks.some(t=>t.warehouseId===w&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status)))fail("Cần hoàn tất hoặc hủy tác vụ Professional trước khi đổi chế độ");
      if(a.mode==="Standard"&&(state.reservations.some(r=>r.warehouseId===w&&active(r,now))||state.tasks.some(r=>r.warehouseId===w&&!["COMMITTED","CANCELLED","EXPIRED"].includes(r.status))))fail("Cần đóng các giữ chỗ/tác vụ trước khi về Standard");
      result=upsert(state.configs,{id:w,warehouseId:w,mode:a.mode,strategy:a.strategy},x=>x.warehouseId===w);
    }else if(cmd==="advanced.location"){
      loc(d,w,a.locationId);
      const r={id:a.locationId,warehouseId:w,locationId:a.locationId,x:Math.min(99,amount(a.x)),y:Math.min(99,amount(a.y)),quantityMax:amount(a.quantityMax),weightMax:amount(a.weightMax),volumeMax:amount(a.volumeMax),categoryId:str(a.categoryId,80)};
      if(r.categoryId&&!d.categories.some(c=>c.id===r.categoryId))fail("Nhóm hàng không hợp lệ");
      result=upsert(state.locations,r,x=>x.locationId===r.locationId&&x.warehouseId===w);
      const u=usage(d,w,r.locationId);if((u.quantityMax&&u.quantity>u.quantityMax)||(u.weightMax&&u.weight>u.weightMax)||(u.volumeMax&&u.volume>u.volumeMax)||state.stock.some(b=>match(b,w,r.locationId)&&!fits(d,w,r.locationId,b.productId,0)))fail("Sức chứa mới không phù hợp tồn hiện có");
    }else if(cmd==="advanced.product"){
      product(d,a.productId);
      result=upsert(state.profiles,{id:w+":"+a.productId,warehouseId:w,productId:a.productId,lotRequired:!!a.lotRequired,serialRequired:!!a.serialRequired,weight:amount(a.weight),volume:amount(a.volume)},x=>x.warehouseId===w&&x.productId===a.productId);
      if(state.stock.some(b=>match(b,w,"",a.productId)&&!fits(d,w,b.locationId,b.productId,0)))fail("Kích thước mới vượt giới hạn vị trí");
    }else if(cmd==="advanced.tag"||cmd==="advanced.status"){
      const b=bucket(),q=C.qty(a.quantity);
      if(q>b.quantity-held(d,b,now))fail("Không thể đổi lô/trạng thái của phần giữ chỗ");
      if(cmd==="advanced.tag"&&(b.serial||b.lotCode))fail("Chỉ phân loại hàng chưa có lô/serial; không sửa lịch sử");
      const status=cmd==="advanced.status"?a.status:b.status;if(!statuses.includes(status))fail("Trạng thái sai");
      const pieces=cmd==="advanced.tag"?newPieces(d,{id:b.originId,productId:b.productId,warehouseId:w,locationId:b.locationId,quantity:q,createdAt:b.receivedAt},{...a,status},now):[{...b,status,quantity:q}];
      b.quantity-=q;state.stock=state.stock.filter(x=>x.quantity);
      const tagged=pieces.map(x=>({...x,id:uid()}));state.stock.push(...tagged);
      result={id:rid,warehouseId:w};addEvent(d,{id:rid,kind:cmd==="advanced.tag"?"TAG":"STATUS",warehouseId:w,locationId:b.locationId,productId:b.productId,at:now,reason:str(a.reason,250),pieces:tagged});
    }else if(cmd==="advanced.reserve"){
      result=createReservation(d,a,ctx);
    }else if(cmd==="advanced.release"){
      result=state.reservations.find(r=>r.id===a.id&&r.warehouseId===w&&active(r,now))||fail("Giữ chỗ không còn hiệu lực");finishReservation(result,"RELEASED",now);
      for(const t of state.tasks)if(t.reservationId===result.id&&t.status!=="COMMITTED")t.status="CANCELLED";
    }else if(cmd==="advanced.receive.create"||cmd==="advanced.pick.create"){
      if(!isPro(d,w))fail("Tác vụ này cần chế độ Professional");
      const type=cmd.includes("receive")?"RECEIVE":"PICK",o=d.commercialOrders?.find(o=>o.id===a.orderId&&o.warehouseId===w&&o.kind===(type==="RECEIVE"?"PURCHASE":"SALE")&&["CONFIRMED","PARTIAL"].includes(o.status)),line=o?.lines.find(l=>l.id===a.lineId),q=C.qty(a.quantity);
      if(!line)fail("Dòng đơn không hợp lệ");
      if(q+sum(state.tasks.filter(t=>t.type===type&&t.orderId===o.id&&t.lineId===line.id&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status)))>line.quantity-line.fulfilled)fail("Vượt số lượng đơn còn lại");
      const locationId=a.locationId||line.locationId;loc(d,w,locationId);
      result={id:uid(),type,warehouseId:w,orderId:o.id,lineId:line.id,productId:line.productId,locationId,quantity:q,status:type==="RECEIVE"?"QC_PENDING":"PICK_PENDING",createdAt:now,createdBy:actor};
      if(type==="RECEIVE"){result.meta={...metadata(a),serials:Array.isArray(a.serials)?a.serials.map(x=>str(x,100)):[],status:"PENDING"};if(!fits(d,w,locationId,line.productId,q))fail("Vị trí putaway không đủ sức chứa");}
      else{const r=pickReservation(d,{warehouseId:w,locationId,productId:line.productId,orderId:o.id,quantity:q,expiresAt:a.expiresAt},ctx);result.reservationId=r.id;result.scanned=0;result.scans=[];}
      state.tasks.push(result);
    }else if(cmd==="advanced.receive.qc"){
      result=task();if(result.type!=="RECEIVE"||result.status!=="QC_PENDING"||!statuses.includes(a.status)||a.status==="PENDING")fail("QC không hợp lệ");
      result.meta.status=a.status;result.qcNote=str(a.reason,250);result.status="PUTAWAY_PENDING";
    }else if(cmd==="advanced.receive.putaway"){
      result=task();if(result.type!=="RECEIVE"||result.status!=="PUTAWAY_PENDING")fail("Chưa QC");
      loc(d,w,a.locationId);if(!fits(d,w,a.locationId,result.productId,result.quantity))fail("Vị trí không còn đủ sức chứa");
      if(a.scan!==qr(w,a.locationId))fail("QR vị trí không khớp");
      result.locationId=a.locationId;result.status="READY";
    }else if(cmd==="advanced.receive.commit"||cmd==="advanced.ship"){
      result=task();const incoming=cmd==="advanced.receive.commit";
      if(result.type!==(incoming?"RECEIVE":"PICK")||result.status!==(incoming?"READY":"PACKED"))fail("Chưa hoàn tất quy trình");
      let opts={};if(incoming)opts.meta=result.meta;
      else {const r=state.reservations.find(r=>r.id===result.reservationId&&active(r,now));if(!r)fail("Giữ chỗ đã hết hạn");opts.allocations=clone(r.allocations);finishReservation(r,"CONSUMED",now);}
      const ret=processBase(d,"commercial.fulfill",{id:result.orderId,lines:[{id:result.lineId,quantity:result.quantity,locationId:result.locationId}]},{...ctx,advancedWorkflow:true,requestId:uid()},opts);
      output=ret.data;const t=output.advanced.tasks.find(t=>t.id===result.id);t.status="COMMITTED";t.committedAt=now;result=t;
    }else if(cmd==="advanced.pick.scan"){
      result=task();if(result.type!=="PICK"||result.status!=="PICK_PENDING"||a.scan!==qr(w,result.locationId))fail("Sai trạng thái hoặc QR vị trí");
      const r=state.reservations.find(r=>r.id===result.reservationId&&active(r,now)),b=state.stock.find(b=>b.id===a.bucketId);
      const allocation=r?.allocations.find(x=>x.bucketId===b?.id);
      if(!allocation||!eligible(b,now))fail("Lô không nằm trong danh sách pick");
      if(b.serial&&str(a.itemScan).toUpperCase()!==b.serial||!b.serial&&a.itemScan!==b.id&&(!b.lotCode||a.itemScan!==b.lotCode))fail("Mã lô/serial không khớp");
      const n=C.qty(a.quantity),prev=sum(result.scans.filter(x=>x.bucketId===b.id));if(prev+n>allocation.quantity)fail("Quét vượt số lượng pick");
      result.scans.push({bucketId:b.id,quantity:n,at:now});result.scanned+=n;if(result.scanned===result.quantity)result.status="PICKED";
    }else if(cmd==="advanced.pack"){
      result=task();if(result.type!=="PICK"||result.status!=="PICKED"||!Array.isArray(a.packages)||!a.packages.length||a.packages.length>100)fail("Chưa pick đủ hoặc kiện không hợp lệ");
      result.packages=a.packages.map((x,i)=>({id:result.id+"-PK"+(i+1),quantity:C.qty(x.quantity),note:str(x.note,150)}));if(sum(result.packages)!==result.quantity)fail("Tổng số lượng kiện sai");result.status="PACKED";
    }else if(cmd==="advanced.task.cancel"){
      result=task();if(["COMMITTED","CANCELLED","EXPIRED"].includes(result.status))fail("Tác vụ đã kết thúc");result.status="CANCELLED";
      const r=state.reservations.find(r=>r.id===result.reservationId&&active(r,now));if(r)finishReservation(r,"RELEASED",now);
    }else if(cmd==="advanced.move"){
      const b=bucket(),n=C.qty(a.quantity);loc(d,w,a.locationId);if(a.locationId===b.locationId||n>b.quantity-held(d,b,now))fail("Vị trí đích hoặc số lượng sai");
      // An internal transfer is one atomic ledger transaction, using inherited costing.
      let r=base(d,"warehouse.transfer.save",{source:w,destination:w,items:[{productId:b.productId,from:b.locationId,to:a.locationId,quantity:n}]},{...ctx,requestId:uid()});
      const transferId=r.result.id;r=base(r.data,"warehouse.transfer.confirm",{id:transferId},{...ctx,requestId:uid()});
      r=processBase(r.data,"warehouse.transfer.dispatch",{id:transferId},{...ctx,requestId:uid()},{allocations:[{bucketId:b.id,quantity:n}],allStatuses:true});
      r=processBase(r.data,"warehouse.transfer.receive",{id:transferId,items:[{id:r.result.items[0].id,quantity:n}]},{...ctx,requestId:uid()});
      output=r.data;result=r.result;
    }else if(cmd==="advanced.count.create"){
      if(!isPro(d,w))fail("Kiểm kê theo lô/serial cần Professional");
      loc(d,w,a.locationId);product(d,a.productId);
      const rows=state.stock.filter(b=>match(b,w,a.locationId,a.productId));
      if(rows.length>500)fail("Tách kiểm kê tối đa 500 lô/serial");
      result={id:uid(),type:"COUNT",warehouseId:w,locationId:a.locationId,productId:a.productId,quantity:sum(rows),blind:!!a.blind,cycle:str(a.cycle,40),status:"COUNTING",createdAt:now,createdBy:actor,counts:rows.map(b=>({bucketId:b.id,expected:b.quantity,counted:null,lotCode:b.lotCode,serial:b.serial,status:b.status}))};
      if(!rows.length)result.counts.push({bucketId:"NEW",expected:0,counted:null,lotCode:"",serial:"",status:"AVAILABLE"});
      state.tasks.push(result);
    }else if(cmd==="advanced.count.add"){
      result=task();if(result.type!=="COUNT"||result.status!=="COUNTING"||result.counts.length>=500)fail("Không thêm được dòng phát hiện");
      const q=C.qty(a.quantity),m=metadata(a),serials=Array.isArray(a.serials)?a.serials.map(s=>str(s,100).toUpperCase()):[];
      if(serials.length&&(serials.length+result.counts.length>500||serials.length!==q||new Set(serials).size!==q||serials.some(s=>!s||state.serialRegistry.includes(s)||result.counts.some(c=>c.serial===s))))fail("Serial mới không hợp lệ hoặc đã tồn tại");
      const add=(n,serial)=>result.counts.push({bucketId:"NEW:"+uid(),expected:0,counted:n,lotCode:m.lotCode,serial,status:a.status||"PENDING",meta:{...m,status:a.status||"PENDING",serials:serial?[serial]:[]}});
      if(serials.length)serials.forEach(s=>add(1,s));else add(q,"");
    }else if(cmd==="advanced.count.record"){
      result=task();if(result.type!=="COUNT"||result.status!=="COUNTING")fail("Không thể nhập kiểm kê");
      const row=result.counts.find(x=>x.bucketId===a.bucketId),q=Number(a.counted);
      if(!row||!Number.isSafeInteger(q)||q<0||q>1e9||row.serial&&q>1)fail("Số đếm không hợp lệ");
      row.counted=q;
    }else if(cmd==="advanced.count.commit"){
      result=task();if(result.type!=="COUNT"||result.status!=="COUNTING"||result.counts.some(x=>x.counted===null))fail("Chưa đếm đủ");
      const rows=state.stock.filter(b=>match(b,w,result.locationId,result.productId));
      if(rows.length!==result.counts.filter(x=>!x.bucketId.startsWith("NEW")).length||rows.some(b=>!result.counts.some(x=>x.bucketId===b.id&&x.expected===b.quantity&&x.status===b.status)))fail("Tồn đã đổi, tạo lại phiên kiểm kê");
      let n=d;
      for(const r of result.counts){
        const delta=r.counted-r.expected;if(!delta)continue;
        const b=rows.find(b=>b.id===r.bucketId),p=product(d,result.productId),kind=delta>0?"IN":"OUT";
        if(delta>0&&b?.serial)fail("Serial chỉ được đếm 0 hoặc 1");
        const balance=W.balance(n,w,result.locationId,p.id),price=balance.qty&&!balance.unknown?Math.round(balance.value/balance.qty):p.price;
        const saved=base(n,"document.save",{value:{kind,warehouseId:w,type:"STOCKTAKE",note:"Kiểm kê "+result.id,lines:[{productId:p.id,locationId:result.locationId,quantity:Math.abs(delta),unitId:"unit-each",unitPrice:price||0}]}},{...ctx,requestId:uid()});
        const meta=b?{...b,serials:[]}:r.meta||a.meta;
        const ret=processBase(saved.data,"document.post",{id:saved.result.id},{...ctx,requestId:uid()},delta<0?{allocations:[{bucketId:r.bucketId,quantity:-delta}],allStatuses:true}:{meta});n=ret.data;
      }
      output=n;result=output.advanced.tasks.find(t=>t.id===result.id);result.status="COMMITTED";result.committedAt=now;
    }else fail("Thao tác kho nâng cao không hợp lệ");
    output.revision++;output.audit.push({id:rid,at:now,actor,action:cmd,target:result.id,summary:cmd,fingerprint:ctx.fingerprint||""});
    validate(output);return {data:output,result};
  }
  function qr(w,l){return "STORVEX:LOC:"+w+":"+l;}
  function aging(d,w,now=new Date().toISOString()){
    const balances=W.balances(d);return d.advanced.stock.filter(b=>b.warehouseId===w).map(b=>{const v=balances.get(key(b)),ageDays=Math.max(0,Math.floor((Date.parse(day(now))-Date.parse(day(b.receivedAt)))/864e5));return {...b,ageDays,value:v&&!v.unknown&&v.qty&&Number.isFinite(v.value)?Math.round(v.value*b.quantity/v.qty):null};});
  }
  C.action=action;C.validateState=d=>{priorValidate(d);validate(d);};
  g.StorvexAdvanced={modes,statuses,strategies,migrate,config,profile,capacity,usage,suggest,atp,atpIndex,qr,aging,discrepancies,validate,held,active,metadata,eligible};
})(globalThis);
