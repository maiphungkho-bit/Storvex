// V1.8 stored in the same partitioned snapshot as ledger; no external stock tables.
function setupStorvexV180() {
  var p=PropertiesService.getScriptProperties(), ss=SpreadsheetApp.openById(p.getProperty("SPREADSHEET_ID"));
  if(p.getProperty("AUTOMATION_SCHEMA_V17")!=="17") throw Error("Nâng cấp từ V1.7.0: chạy setupStorvexV170 trước nếu chưa thiết lập.");
  return withLock_(function(){
    var current=latest_(ss), backup=p.getProperty("RELEASE_BACKUP_V180");
    if(!backup){
      var f=ss.copy("Storvex-before-v180-"+Date.now());
      DriveApp.getFileById(f.getId()).moveTo(DriveApp.getFolderById(p.getProperty("DRIVE_FOLDER_ID")));
      backup=f.getId();p.setProperty("RELEASE_BACKUP_V180",backup);
    }
    if(current.data.advanced?.schema!==18){
      var next=StorvexAdvanced.migrate(current.data);
      next.revision++;
      next.audit.push({id:Utilities.getUuid(),at:new Date().toISOString(),actor:"migration",action:"MIGRATION_V180",target:"inventory",summary:"Khởi tạo chi tiết tồn; không thay đổi ledger"});
      snapshot_(ss,next,Utilities.getUuid());
    }
    p.setProperty("INVENTORY_SCHEMA_V18","18");p.setProperty("STORVEX_RELEASE","1.8.0");
    return {status:"APPLIED_OR_VERIFIED",version:"1.8.0",backupId:backup};
  });
}
var ADVANCED_COMMANDS_=["advanced.return","advanced.count.add","advanced.receive.manual","advanced.issue","advanced.config","advanced.location","advanced.product","advanced.tag","advanced.status","advanced.reserve","advanced.release","advanced.receive.create","advanced.receive.qc","advanced.receive.putaway","advanced.receive.commit","advanced.pick.create","advanced.pick.scan","advanced.pack","advanced.ship","advanced.task.cancel","advanced.move","advanced.count.create","advanced.count.record","advanced.count.commit"];
// Require warehouse-wide inventory management, not a fabricated ownership record.
(function(){
  var P=StorvexSecurity,old=P.authorize,project=P.project,rule=P.commandRule;
  function resource(cmd){
    if(["advanced.config","advanced.location","advanced.product"].includes(cmd))return "warehouses";
    if(cmd==="advanced.receive.manual")return "receipts";
    if(cmd==="advanced.issue")return "issues";
    if(cmd==="advanced.move")return "transfers";
    if(cmd==="advanced.return"||cmd.indexOf("advanced.receive.")===0||["advanced.ship","advanced.pack","advanced.pick.create","advanced.pick.scan"].includes(cmd))return "commercial";
    if(cmd.indexOf("advanced.count.")===0)return "stocktake";
    return "inventory";
  }
  P.commandRule=function(d,cmd,input){
    if(!ADVANCED_COMMANDS_.includes(cmd))return rule(d,cmd,input);
    var a=input.value||input,r=d.advanced?.tasks.find(t=>t.id===a.id&&t.warehouseId===a.warehouseId);
    return {resource:resource(cmd),action:["advanced.return","advanced.receive.manual","advanced.issue","advanced.move","advanced.receive.commit","advanced.ship","advanced.count.commit"].includes(cmd)?"post":"manage",wh:a.warehouseId,record:r||a};
  };
  P.authorize=function(d,u,s,cmd,input){
    if(!ADVANCED_COMMANDS_.includes(cmd))return old(d,u,s,cmd,input);
    var a=input.value||input,w=a.warehouseId,r=P.commandRule(d,cmd,input),byTask=d.advanced?.tasks.find(t=>t.id===a.id&&t.warehouseId===w),orderId=a.orderId||byTask?.orderId;
    if(!w||!P.can(u,s,"inventory","manage",null,w)||!P.can(u,s,r.resource,r.action==="post"&&r.resource==="commercial"?"update":r.action,null,w))throw Error("PERMISSION: Thiếu quyền quản lý tác nghiệp kho");
    if(orderId){
      var order=(d.commercialOrders||[]).find(o=>o.id===orderId&&o.warehouseId===w);
      if(!order||!P.can(u,s,"commercial","update",P.enriched(s,"commercial",order),w))throw Error("PERMISSION: Không có quyền đối với đơn");
    }
    if(["advanced.count.commit","advanced.receive.manual"].includes(cmd)&&!P.can(u,s,"cost","read",null,w))throw Error("PERMISSION: Cần quyền giá vốn để điều chỉnh kiểm kê");
    return r;
  };
  P.project=function(d,u,s){
    var out=project(d,u,s);
    if(!d.advanced)return out;
    var a=d.advanced,ws=new Set(out.warehouses.filter(w=>P.can(u,s,"inventory","read",null,w.id)).map(w=>w.id)),ps=new Set(out.products.map(p=>p.id)),ls=new Set(out.locations.map(l=>l.id)),os=new Set(out.commercialOrders.map(o=>o.id)),ds=new Set(out.documents.map(o=>o.id)),ts=new Set(out.transfers.map(o=>o.id)),copy=x=>JSON.parse(JSON.stringify(x));
    var visible=x=>ws.has(x.warehouseId)&&(!x.productId||ps.has(x.productId))&&(!x.locationId||ls.has(x.locationId));
    var stock=a.stock.filter(visible).map(copy),ids=new Set(stock.map(b=>b.id));
    var reservations=a.reservations.filter(r=>visible(r)&&P.can(u,s,"inventory","read",null,r.warehouseId)).map(r=>({...copy(r),orderId:os.has(r.orderId)?r.orderId:"",note:P.can(u,s,"inventory","manage",null,r.warehouseId)?r.note:"",allocations:r.allocations.filter(x=>ids.has(x.bucketId))}));
    var tasks=a.tasks.filter(t=>visible(t)&&(!t.orderId||os.has(t.orderId))&&P.can(u,s,t.type==="COUNT"?"stocktake":"commercial","read",t,t.warehouseId)).map(t=>{
      var v=copy(t);if(v.blind&&v.status==="COUNTING"){delete v.quantity;v.counts.forEach(c=>delete c.expected);}return v;
    });
    var transit=a.transit.filter(b=>ps.has(b.productId)&&[...ts].some(t=>b.transferKey===t+":"+b.productId)).map(copy);
    var events=a.events.filter(e=>visible(e)&&(!e.transferId||ts.has(e.transferId))&&(!e.docId||ds.has(e.docId))&&(!e.orderId||os.has(e.orderId))).map(e=>({...copy(e),pieces:e.pieces.filter(b=>visible(b))}));
    out.advanced={schema:18,configs:a.configs.filter(visible).map(copy),profiles:a.profiles.filter(visible).map(copy),locations:a.locations.filter(visible).map(copy),stock,transit,reservations,tasks,events,serialRegistry:[...new Set([...stock,...transit].map(b=>b.serial).filter(Boolean))]};
    // Do not disclose invisible receipt IDs or origin references from another warehouse.
    var ledgerIds=new Set(out.ledger.map(l=>l.id));
    for(var b of [...out.advanced.stock,...out.advanced.transit,...out.advanced.events.flatMap(e=>e.pieces)])if(!ledgerIds.has(b.originId))b.originId="";
    return out;
  };
  var oldTarget=approvalTarget_;
  ["advanced.return","advanced.receive.manual","advanced.issue","advanced.move","advanced.receive.commit","advanced.ship","advanced.count.commit"].forEach(cmd=>APPROVAL_COMMANDS_V16_.push(cmd));
  approvalTarget_=function(ss,d,cmd,input){
    if(!cmd.startsWith("advanced."))return oldTarget(ss,d,cmd,input);
    var a=input.value||input,w=a.warehouseId,t=d.advanced?.tasks.find(t=>t.id===a.id&&t.warehouseId===w),b=d.advanced?.stock.find(b=>b.id===a.bucketId&&b.warehouseId===w);
    if(!w||!t&&!b&&!["advanced.return","advanced.receive.manual","advanced.issue"].includes(cmd))throw Error("Không tìm thấy tác vụ/lô để duyệt");
    // Conservative value: unknown value requires approval at every threshold; hash pins stock revision.
    return {record:{id:t?.id||b?.id||a.orderId||a.productId,warehouseId:w,kind:cmd==="advanced.ship"?"SALE":"IN"},resource:resource(cmd),warehouses:[w],amount:Number.MAX_SAFE_INTEGER,unknown:true,hash:storageHash_(JSON.stringify({revision:d.revision,command:cmd,input,task:t,bucket:b}))};
  };
})();
