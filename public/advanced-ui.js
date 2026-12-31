import "./automation-core.js";
import "./advanced-core.js";
import QRCode from "qrcode";
import {BrowserMultiFormatReader} from "@zxing/browser";
const X=globalThis.StorvexAdvanced,W=globalThis.StorvexWarehouse,C=globalThis.StorvexCore,A=globalThis.StorvexAnalytics;
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const num=x=>x==null?"—":new Intl.NumberFormat("vi-VN",{maximumFractionDigits:2}).format(x);
const status={AVAILABLE:"Khả dụng",DAMAGED:"Hư hỏng",QUARANTINE:"Cách ly",PENDING:"Chờ QC",QC_PENDING:"Chờ kiểm định",PUTAWAY_PENDING:"Chờ xếp hàng",READY:"Sẵn sàng nhập",PICK_PENDING:"Chờ lấy hàng",PICKED:"Đã lấy đủ",PACKED:"Đã đóng gói",COMMITTED:"Đã ghi sổ",COUNTING:"Đang đếm",CANCELLED:"Đã hủy",EXPIRED:"Hết hạn",ACTIVE:"Đang giữ",RELEASED:"Đã nhả",CONSUMED:"Đã sử dụng",TRANSFERRED:"Đã chuyển sang pick"};
const modes={Standard:"Standard · Kho tiêu chuẩn",Advanced:"Advanced · Kho nâng cao",Professional:"Professional · Kho chuyên nghiệp"};
const b=(text,act,id="",primary=false)=>`<button type="button" class="${primary?"primary":"secondary"}" data-adv="${e(act)}" data-id="${e(id)}">${e(text)}</button>`;
const input=(name,label,value="",type="text",attrs="")=>`<label>${e(label)}<input name="${name}" type="${type}" value="${e(value)}" ${attrs}></label>`;
const check=(name,label,value)=>`<label class="adv-check"><input type="checkbox" name="${name}" ${value?"checked":""}> ${e(label)}</label>`;
const opt=(values,v)=>values.map(x=>{const [id,name]=Array.isArray(x)?x:[x.id,x.name];return `<option value="${e(id)}" ${id===v?"selected":""}>${e(name)}</option>`;}).join("");
const sel=(name,label,values,v="",blank=false)=>`<label>${e(label)}<select name="${name}" ${blank?"":"required"}>${blank?'<option value="">— Không chọn —</option>':""}${opt(values,v)}</select></label>`;
const table=(head,rows)=>rows.length?`<div class="table-wrap adv-table"><table><thead><tr>${head.map(h=>`<th>${e(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map((v,i)=>`<td data-label="${e(head[i])}">${v}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`:'<div class="empty">Chưa có dữ liệu phù hợp.</div>';
export function createAdvanced({inventory,mode,execute,notify,selectedWarehouse}){
  let host,d,w="",tab="overview",query="",offset=0,editing=null,scanControls=null,scanGeneration=0,busy=false;
  const can=(r,a)=>globalThis.StorvexCan?.(r,a,undefined,w)??true,manage=()=>{const a=globalThis.StorvexIdentity;if(!a?.user)return true;return globalThis.StorvexSecurity.can({...a.user,roleIds:["effective"]},{roles:[{id:"effective",grants:a.grants}]},"inventory","manage",null,w);},pro=()=>X.config(d,w).mode==="Professional",advanced=()=>X.config(d,w).mode!=="Standard";
  const warehouse=()=>d.warehouses.find(x=>x.id===w),locations=()=>d.locations.filter(l=>l.warehouseId===w&&l.active!==false),products=()=>d.products.filter(p=>p.active!==false),pname=id=>d.products.find(p=>p.id===id)?.name||id,lname=id=>d.locations.find(l=>l.id===id)?.code||id;
  const locationSelect=(value="",name="locationId",label="Vị trí",blank=false)=>sel(name,label,locations().map(l=>[l.id,l.code+" · "+l.name]),value,blank);
  const productSelect=(value="")=>sel("productId","Hàng hóa",products().map(p=>[p.id,p.sku+" · "+p.name]),value);
  const statusSelect=(value="AVAILABLE")=>sel("status","Trạng thái",X.statuses.map(x=>[x,status[x]]),value);
  const qty=(name="quantity",label="Số lượng",value=1,min=1)=>input(name,label,value,"number",`min="${min}" max="1000000000" step="1" required`);
  const decimal=(name,label,value=0)=>input(name,label,value,"number",'min="0" step="any"');
  const meta=(x={})=>input("lotCode","Mã lô",x.lotCode)+input("manufactured","Ngày sản xuất",x.manufactured,"date")+input("expiry","Hạn sử dụng",x.expiry,"date")+input("source","Nguồn hàng",x.source)+`<label class="adv-full">Serial (mỗi dòng một mã; để trống nếu không theo dõi)<textarea name="serials" rows="3">${e((x.serials||[]).join("\n"))}</textarea></label>`;
  const unitSelect=()=>sel("unitId","Đơn vị quy đổi",d.units.filter(x=>x.active!==false).map(x=>[x.id,x.name+" × "+x.ratio]),"unit-each");
  const escRows=rows=>rows.map(row=>row.map(e));
  function pageRows(rows){const filtered=rows.filter(row=>!query||JSON.stringify(row).toLocaleLowerCase("vi").includes(query.toLocaleLowerCase("vi")));offset=Math.min(offset,Math.max(0,Math.floor((filtered.length-1)/50)*50));return {rows:filtered.slice(offset,offset+50),footer:filtered.length>50?`<div class="pager">${b("Trước","prev")}<span>${offset+1}–${Math.min(filtered.length,offset+50)} / ${filtered.length}</span>${b("Sau","next")}</div>`:""};}
  const filter=()=>`<label class="adv-search">Tìm kiếm<input data-adv-search value="${e(query)}" placeholder="Mã hàng, vị trí, lô, serial"></label>`;
  function form(title,cmd,fields,id="",extra={}){
    editing={cmd,id,extra};
    host.innerHTML=`<section class="panel pad adv-form"><h2>${e(title)}</h2><p class="muted">${e(warehouse()?.name)} · ${e(modes[X.config(d,w).mode])}</p><form data-adv-form><div class="adv-grid">${fields}</div><p data-adv-hint class="muted"></p><p role="alert" data-adv-error class="form-error"></p><footer class="dialog-footer adv-footer">${b("Hủy","cancel")}<button type="submit" class="primary">Lưu / Xác nhận</button></footer></form></section>`;
    updateHint();
  }
  function updateHint(){
    const f=host?.querySelector("[data-adv-form]");if(!f)return;
    const cmd=editing?.cmd,fd=new FormData(f),p=fd.get("productId")||editing?.extra?.productId,order=d.commercialOrders?.find(o=>o.id===fd.get("orderId")),line=order?.lines.find(l=>l.id===fd.get("lineId")),n=Number(fd.get("quantity")||editing?.extra?.quantity||1)*(d.units.find(u=>u.id===fd.get("unitId"))?.ratio||1),pid=p||line?.productId;
    if(cmd==="advanced.receive.create"||cmd==="advanced.pick.create"||cmd==="advanced.return"){
      const lineSelect=f.elements.lineId;if(order&&lineSelect&&lineSelect.dataset.order!==order.id){lineSelect.dataset.order=order.id;lineSelect.innerHTML=opt(order.lines.filter(l=>cmd==="advanced.return"?l.fulfilled>l.returned:l.quantity>l.fulfilled).map(l=>[l.id,pname(l.productId)+" · còn "+(cmd==="advanced.return"?l.fulfilled-l.returned:l.quantity-l.fulfilled)]),lineSelect.value);const l=order.lines.find(x=>x.id===lineSelect.value);if(l&&f.elements.locationId)f.elements.locationId.value=l.locationId;}
    }
    const hint=f.querySelector("[data-adv-hint]");if(!hint)return;
    if(["advanced.receive.manual","advanced.receive.create","advanced.receive.putaway"].includes(cmd)&&pid&&n>0){
      try{hint.textContent="Putaway đề xuất: "+(X.suggest(d,w,pid,n).slice(0,4).map(x=>x.code).join(", ")||"Không có vị trí phù hợp");}catch{hint.textContent="Chọn hàng và số lượng để xem gợi ý.";}
    }else if(pid&&Number.isFinite(n)&&n>0&&fd.has("unitId"))hint.textContent="Quy đổi: "+num(n)+" đơn vị cơ sở";
  }
  function map(){
    // Spatial rows follow configured coordinates, with unconfigured locations placed in free cells.
    const all=locations().filter(l=>!query||JSON.stringify(l).toLowerCase().includes(query.toLowerCase())||d.advanced.stock.some(b=>b.locationId===l.id&&(JSON.stringify(b)+pname(b.productId)).toLowerCase().includes(query.toLowerCase()))),cells=Array.from({length:24},()=>[]);
    all.forEach((l,i)=>{const c=X.capacity(d,w,l.id),idx=c.id?Math.min(3,Math.floor(c.y/25))*6+Math.min(5,Math.floor(c.x/17)):i%24;cells[idx].push(l);});
    return `<section class="panel pad"><h2>Sơ đồ kho</h2><p class="muted">Chọn vị trí để xem sức chứa và in QR. Sửa tọa độ X/Y trong cấu hình vị trí.</p><div class="adv-map-scroll"><div class="adv-map">${cells.map(ls=>`<div class="adv-cell">${ls.map(l=>{const u=X.usage(d,w,l.id),full=u.quantityMax&&u.quantity>=u.quantityMax;return `<button class="adv-bin ${full?"full":u.quantity?"used":""}" data-adv="location-detail" data-id="${e(l.id)}"><strong>${e(l.code)}</strong><span>${num(u.quantity)}${u.quantityMax?" / "+num(u.quantityMax):""}</span></button>`;}).join("")}</div>`).join("")}</div></div></section>`;
  }
  function overview(){
    const index=X.atpIndex(d),rows=products().map(p=>({p,...index.get(w,p.id)})),tot=k=>num(rows.reduce((n,x)=>n+x[k],0)),used=locations().filter(l=>X.usage(d,w,l.id).quantity>0).length;
    return `<div class="adv-kpis">${[["Tồn thực tế",tot("physical")],["Khả dụng",tot("available")],["Giữ chỗ",tot("reserved")],["Đang chuyển đến",tot("inTransit")],["Vị trí đang dùng",used+" / "+locations().length],["Chờ nhập PO",tot("incoming")]].map(([t,v])=>`<article class="panel pad"><span class="muted">${e(t)}</span><strong>${e(v)}</strong></article>`).join("")}</div>
      <section class="panel pad"><h2>Khả năng đáp ứng (ATP)</h2><p class="muted">Đơn vị cơ sở. Tồn khả dụng = tồn AVAILABLE chưa hết hạn − giữ chỗ; hàng chờ QC, cách ly, hỏng không bị trừ hai lần. Dự kiến trừ thêm nhu cầu đơn bán chưa được giữ chỗ.</p>${filter()}${(()=>{const v=pageRows(rows.map(x=>[x.p.sku+" · "+x.p.name,num(x.physical),num(x.eligible),num(x.reserved),num(x.available),num(x.incoming),num(x.inTransit),num(x.unreservedDemand),num(x.projected)]));return table(["Hàng hóa","Thực tế","Đủ điều kiện","Giữ chỗ","Khả dụng","PO","Đang chuyển","SO chưa giữ","Dự kiến"],escRows(v.rows))+v.footer;})()}</section><section class="panel pad"><h2>Chi tiết hàng đang chuyển</h2>${table(["Hàng hóa","Lô","Serial","Kho nguồn","Kho đích","SL"],escRows(d.advanced.transit.filter(b=>d.transfers.some(t=>b.transferKey===t.id+":"+b.productId&&[t.source,t.destination].includes(w))).slice(0,100).map(b=>{const t=d.transfers.find(t=>b.transferKey===t.id+":"+b.productId);return [pname(b.productId),b.lotCode||"—",b.serial||"—",d.warehouses.find(w=>w.id===t.source)?.name,d.warehouses.find(w=>w.id===t.destination)?.name,b.quantity];})))}</section>`;
  }
  function render(){
    if(!host?.isConnected)return;
    editing=null;
    const cfg=X.config(d,w),tabs=[["overview","Tổng quan & ATP"],["locations","Vị trí & sơ đồ"],["products","Quy cách & đơn vị"],["lots","Lô / serial"],["reservations","Giữ chỗ"],["workflow","Nhập · Pick · Pack"],["counts","Kiểm kê"],["reports","Phân tích & đối soát"]];
    let body="";
    if(tab==="overview")body=overview();
    if(tab==="locations"){
      const rows=locations().map(l=>{const u=X.usage(d,w,l.id),c=X.capacity(d,w,l.id);return [l.code,l.name,l.type,lname(l.parentId)||"—",num(u.quantity)+" / "+(u.quantityMax?num(u.quantityMax):"∞"),num(u.weight)+" / "+(u.weightMax?num(u.weightMax):"∞"),num(u.volume)+" / "+(u.volumeMax?num(u.volumeMax):"∞"),c.categoryId?d.categories.find(x=>x.id===c.categoryId)?.name||c.categoryId:"Mọi nhóm",l.id];});
      const v=pageRows(rows);
      body=map()+`<section class="panel pad"><div class="adv-heading"><h2>Cây vị trí & sức chứa</h2>${b("Quản lý cây vị trí","hierarchy")}</div>${filter()}${table(["Mã","Tên","Loại","Cha","SL / max","kg / max","m³ / max","Nhóm","Thao tác"],v.rows.map(r=>[...r.slice(0,-1).map(e),b("Chi tiết","location-detail",r.at(-1))+(manage()?b("Cấu hình","location-edit",r.at(-1)):"")]))}${v.footer}</section>`;
    }
    if(tab==="products"){
      const rows=products().map(p=>{const x=X.profile(d,w,p.id);return [p.sku,p.name,x.lotRequired?"Bắt buộc":"Tùy chọn",x.serialRequired?"Bắt buộc":"Tùy chọn",num(x.weight||0),num(x.volume||0),p.id];}),v=pageRows(rows);
      body=`<section class="panel pad"><h2>Thuộc tính hàng lưu kho</h2>${filter()}${table(["SKU","Tên","Lô","Serial","kg / đơn vị","m³ / đơn vị",""],v.rows.map(r=>[...r.slice(0,-1).map(e),manage()?b("Sửa","product-edit",r.at(-1)):""]))}${v.footer}</section><section class="panel pad"><div class="adv-heading"><h2>Quy đổi đơn vị hiện có</h2>${b("Quản lý đơn vị","units")}</div>${table(["Mã","Đơn vị","Tỷ lệ cơ sở"],escRows(d.units.map(u=>[u.code||u.id,u.name,u.ratio])))}</section>`;
    }
    if(tab==="lots"){
      const rows=d.advanced.stock.filter(x=>x.warehouseId===w).map(x=>[pname(x.productId),lname(x.locationId),x.lotCode||"Chưa theo dõi",x.serial||"—",x.manufactured||"—",x.expiry||"—",status[x.status],num(x.quantity),num(X.held(d,x,new Date().toISOString())),x.id]),v=pageRows(rows);
      body=`<section class="panel pad"><div class="adv-heading"><h2>Tồn chi tiết theo lô và serial</h2><div class="actions">${advanced()&&manage()?b("Nhập lô / serial","manual-receive","",true)+b("Xuất theo lô","manual-issue"):""}${b("Tra cứu lịch sử","trace")}</div></div>${filter()}${table(["Hàng hóa","Vị trí","Lô","Serial","NSX","HSD","Trạng thái","SL","Giữ","Thao tác"],v.rows.map(r=>[...r.slice(0,-1).map(e),b("Chi tiết","bucket",r.at(-1))]))}${v.footer}</section>`;
    }
    if(tab==="reservations"){
      const rows=d.advanced.reservations.filter(r=>r.warehouseId===w),v=pageRows(rows);
      body=`<section class="panel pad"><div class="adv-heading"><h2>Giữ chỗ tồn kho</h2>${advanced()&&manage()?b("Tạo giữ chỗ","reserve","",true):""}</div>${filter()}${table(["Hàng hóa","Đơn bán","Số lượng còn giữ","Hạn","Trạng thái",""],v.rows.map(r=>[e(pname(r.productId)),e(d.commercialOrders?.find(o=>o.id===r.orderId)?.code||"Thủ công"),num(r.allocations.reduce((n,x)=>n+x.quantity,0)),e(r.expiresAt?r.expiresAt.slice(0,16):"Không hạn"),e(status[X.active(r,new Date().toISOString())?"ACTIVE":r.status==="ACTIVE"?"EXPIRED":r.status]),manage()&&X.active(r,new Date().toISOString())?b("Nhả giữ chỗ","release",r.id):""]))}${v.footer}</section>`;
    }
    if(tab==="workflow"){
      const rows=d.advanced.tasks.filter(t=>t.warehouseId===w&&t.type!=="COUNT"),v=pageRows(rows);
      body=`<section class="panel pad"><div class="adv-heading"><h2>Nhập hàng & giao hàng</h2><div class="actions">${pro()&&manage()?b("Nhận PO","receive","",true)+b("Tạo pick list","pick"):""}${advanced()&&manage()?b("Trả hàng theo lô/serial","return"):""}</div></div>${pro()?"":'<p class="notice">Bật Professional để tạo quy trình nhập/QC/putaway và pick/pack.</p>'}${filter()}${table(["Loại","Đơn hàng","Hàng hóa","Vị trí","SL","Trạng thái",""],v.rows.map(t=>[e(t.type==="RECEIVE"?"Nhận PO":"Pick"),e(d.commercialOrders?.find(o=>o.id===t.orderId)?.code||t.orderId),e(pname(t.productId)),e(lname(t.locationId)),num(t.quantity),e(status[t.status]||t.status),b("Mở tác vụ","task",t.id)]))}${v.footer}</section>`;
    }
    if(tab==="counts"){
      const v=pageRows(d.advanced.tasks.filter(t=>t.warehouseId===w&&t.type==="COUNT"));
      body=`<section class="panel pad"><div class="adv-heading"><h2>Kiểm kê vị trí, lô và serial</h2>${pro()&&manage()?b("Tạo phiên kiểm kê","count","",true):""}</div>${filter()}${table(["Vị trí","Hàng hóa","Chu kỳ","Kiểu","Trạng thái",""],v.rows.map(t=>[e(lname(t.locationId)),e(pname(t.productId)),e(t.cycle||"Đột xuất"),e(t.blind?"Đếm mù":"Có đối chiếu"),e(status[t.status]),b("Mở phiên","task",t.id)]))}${v.footer}</section>`;
    }
    if(tab==="reports"){
      const aging=X.aging(d,w),v=pageRows(aging),diff=X.discrepancies(d).filter(x=>x.locationProduct.startsWith(w+"|"));
      let analysis=[];try{analysis=A.analyze(d,{warehouseId:w}).inventory||[];}catch{}
      body=`<section class="panel pad"><h2>Đối soát ledger với vị trí / lô / serial</h2><p class="${diff.length?"form-error":"notice"}">${diff.length?"Phát hiện "+diff.length+" chênh lệch trong phạm vi hiển thị":"Không phát hiện chênh lệch số lượng trong phạm vi hiển thị."}</p>${table(["Khóa","Chênh lệch"],escRows(diff.map(x=>[x.locationProduct,x.delta])))}</section>
        <section class="panel pad"><div class="adv-heading"><h2>Tuổi tồn kho theo lô</h2>${b("Báo cáo ABC/XYZ & vòng quay","analytics")}</div>${filter()}${table(["Hàng hóa","Vị trí","Lô","Serial","Tuổi (ngày)","SL","Giá trị ước tính"],escRows(v.rows.map(x=>[pname(x.productId),lname(x.locationId),x.lotCode||"—",x.serial||"—",x.ageDays,x.quantity,num(x.value)])))}${v.footer}<p class="muted">Giá trị phân bổ theo bình quân vị trí, không phải phương pháp tính giá theo lô.</p></section>
        <section class="panel pad"><h2>ABC / XYZ và vòng quay (30 ngày)</h2>${table(["Hàng hóa","ABC","XYZ","Vòng quay","Số ngày tồn"],escRows(analysis.slice(0,100).map(x=>[x.name,x.abc,x.xyz,num(x.turnover),num(x.inventoryDays)])))}</section><section class="panel pad"><h2>Mức sử dụng vị trí</h2>${table(["Vị trí","SL","Sức chứa","Sử dụng"],escRows(locations().map(l=>{const u=X.usage(d,w,l.id);return [l.code,u.quantity,u.quantityMax||"Chưa đặt",u.quantityMax?num(100*u.quantity/u.quantityMax)+"%":"—"];})))}</section>`;
    }
    host.innerHTML=`<header class="welcome"><div><h1>Kho nâng cao</h1><p>${e(modes[cfg.mode])} · ${e(cfg.strategy)}</p></div><div class="actions">${manage()?b("Cấu hình chế độ","config"):""}</div></header><div class="adv-toolbar"><label>Kho<select data-adv-warehouse>${opt(d.warehouses.map(x=>[x.id,x.name]),w)}</select></label><nav class="auto-tabs" aria-label="Kho nâng cao">${tabs.map(([id,t])=>b(t,"tab",id,id===tab)).join("")}</nav></div><p data-adv-error role="alert"></p>${body}`;
  }
  function detailLocation(id){
    const l=locations().find(x=>x.id===id);if(!l)return;const u=X.usage(d,w,id),code=X.qr(w,id);
    host.innerHTML=`<section class="panel pad adv-form"><h2>${e(l.code)} · ${e(l.name)}</h2><p>${e(l.type)} · ${num(u.quantity)} đơn vị</p><div class="adv-label"><img data-location-qr alt="QR vị trí"><strong>${e(l.code)}</strong><small>${e(code)}</small></div><div class="actions">${b("Quay lại","cancel")}${b("Sao chép mã","copy-location",id)}${b("In QR","print")}${manage()?b("Cấu hình","location-edit",id,true):""}</div></section>`;
    const img=host.querySelector("[data-location-qr]");QRCode.toDataURL(code,{width:220,margin:2,errorCorrectionLevel:"M"}).then(url=>{if(img.isConnected)img.src=url;}).catch(err=>notify(err.message,true));
  }
  function detailBucket(id){
    const x=d.advanced.stock.find(b=>b.id===id&&b.warehouseId===w);if(!x)return;
    host.innerHTML=`<section class="panel pad"><h2>${e(pname(x.productId))}</h2><p>${e(lname(x.locationId))} · ${e(x.lotCode||"Chưa theo dõi")} · ${e(x.serial||"Không serial")} · ${num(x.quantity)} đơn vị · ${e(status[x.status])}</p><p>NSX: ${e(x.manufactured||"—")} · HSD: ${e(x.expiry||"—")} · Nguồn: ${e(x.source||"—")}</p><p class="adv-code">Mã chi tiết: ${e(x.id)}</p><div class="actions">${b("Quay lại","cancel")}${manage()&&advanced()?(!x.lotCode&&!x.serial?b("Gắn lô/serial","tag",id):"")+b("Đổi trạng thái","status",id)+b("Chuyển vị trí","move",id)+b("Xuất lô này","manual-issue",id):""}</div></section>`;
  }
  function detailTask(id){
    const t=d.advanced.tasks.find(t=>t.id===id&&t.warehouseId===w);if(!t)return;
    let actions=b("Quay lại","cancel"),content="",canEdit=manage()&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status);
    if(t.type==="RECEIVE"){
      content=`<p>Lô: ${e(t.meta?.lotCode||"—")} · HSD: ${e(t.meta?.expiry||"—")} · QC: ${e(status[t.meta?.status]||"—")}</p>`;
      if(canEdit&&t.status==="QC_PENDING")actions+=b("Kiểm định QC","qc",id,true);
      if(canEdit&&t.status==="PUTAWAY_PENDING")actions+=b("Xác nhận putaway","putaway",id,true);
      if(canEdit&&t.status==="READY")actions+=b("Ghi nhận nhập","receive-commit",id,true);
    }else if(t.type==="PICK"){
      const r=d.advanced.reservations.find(r=>r.id===t.reservationId);
      content=table(["Lô / Serial","Mã chi tiết","Yêu cầu","Đã quét",""],(r?.allocations||[]).map(a=>{const b0=d.advanced.stock.find(b=>b.id===a.bucketId);return [e(b0?.serial||b0?.lotCode||"Chưa theo dõi"),e(a.bucketId),num(a.quantity),num((t.scans||[]).filter(s=>s.bucketId===a.bucketId).reduce((n,x)=>n+x.quantity,0)),canEdit&&t.status==="PICK_PENDING"?b("Quét","pick-scan",a.bucketId):""];}));
      content+=`<p>Đã lấy: ${num(t.scanned)} / ${num(t.quantity)}</p>`;
      if(t.packages)content+=`<div class="adv-packages">${t.packages.map(p=>`<article><strong>${e(p.id)}</strong><p>${num(p.quantity)} đơn vị</p>${b("In nhãn","package",p.id)}</article>`).join("")}</div>`;
      if(canEdit&&t.status==="PICKED")actions+=b("Đóng gói","pack",id,true);
      if(canEdit&&t.status==="PACKED")actions+=b("Ghi nhận xuất","ship",id,true);
    }else{
      content=table(["Lô / serial",...(t.blind&&t.status==="COUNTING"?[]:["Tồn sổ"]),"Đếm thực tế",""],t.counts.map(c=>[e(c.serial||c.lotCode||"Chưa theo dõi"),...(t.blind&&t.status==="COUNTING"?[]:[num(c.expected)]),num(c.counted),canEdit?b("Nhập số đếm","count-record",c.bucketId):""]));
      if(canEdit)actions+=b("Thêm hàng phát hiện","count-add",id)+b("Chốt kiểm kê","count-commit",id,true);
    }
    host.innerHTML=`<section class="panel pad" data-task-id="${e(id)}"><h2>${e(t.type==="RECEIVE"?"Nhận hàng":t.type==="PICK"?"Lấy & đóng gói":"Kiểm kê")} · ${e(status[t.status])}</h2><p>${e(pname(t.productId))} · ${e(lname(t.locationId))}${t.type==="COUNT"&&t.blind&&t.status==="COUNTING"?"":" · "+num(t.quantity)+" đơn vị"}</p>${content}<div class="actions">${actions}${canEdit?b("Hủy tác vụ","task-cancel",id):""}</div></section>`;
  }
  async function apply(cmd,id,data={}){
    if(busy)return;
    busy=true;
    try{await execute(cmd,{...data,id:id||undefined,warehouseId:w,revision:d.revision});}finally{busy=false;}
  }
  function stopScan(){scanGeneration++;scanControls?.stop();scanControls=null;const v=host?.querySelector("video");if(v)v.srcObject=null;}
  async function scan(field){
    stopScan();const generation=scanGeneration,f=host.querySelector("form"),video=document.createElement("video");video.className="adv-video";video.autoplay=true;video.playsInline=true;f.prepend(video);
    try{const reader=new BrowserMultiFormatReader();const controls=await reader.decodeFromVideoDevice(undefined,video,(r,err,controls)=>{if(r&&generation===scanGeneration){f.elements[field].value=r.getText();controls.stop();video.remove();scanControls=null;}});if(generation!==scanGeneration)controls.stop();else scanControls=controls;}catch(err){video.remove();notify("Không mở được camera: "+err.message,true);}
  }
  const scanner=(name,label)=>input(name,label,"","text","required")+b("Quét camera","scan",name);
  function handler(ev){
    const target=ev.target.closest("[data-adv]");if(!target||!host.contains(target))return;
    ev.preventDefault();const act=target.dataset.adv,id=target.dataset.id,t=d.advanced.tasks.find(t=>t.id===id),activeTask=d.advanced.tasks.find(t=>t.id===host.querySelector("[data-task-id]")?.dataset.taskId),x=d.advanced.stock.find(b=>b.id===id);
    if(act==="scan"){scan(id);return;}
    stopScan();
    if(act==="tab"){tab=id;query="";offset=0;render();return;}
    if(act==="cancel"){render();return;}
    if(act==="prev"||act==="next"){offset=Math.max(0,offset+(act==="prev"?-50:50));render();return;}
    if(act==="hierarchy"||act==="units"||act==="analytics"){if(act==="hierarchy")document.querySelector('.sidebar [data-page="warehouses"]')?.click();else globalThis.StorvexNavigate(act);return;}
    if(act==="config"){const c=X.config(d,w);form("Chế độ vận hành","advanced.config",sel("mode","Chế độ",Object.entries(modes),c.mode)+sel("strategy","Phương thức lấy hàng",X.strategies.map(k=>[k,k]),c.strategy));return;}
    if(act==="location-detail"){detailLocation(id);return;}
    if(act==="location-edit"){const c=X.capacity(d,w,id);form("Sơ đồ & sức chứa · "+lname(id),"advanced.location",decimal("x","Tọa độ X (0–99)",c.x)+decimal("y","Tọa độ Y (0–99)",c.y)+decimal("quantityMax","Giới hạn số lượng (0 = không giới hạn)",c.quantityMax)+decimal("weightMax","Giới hạn kg",c.weightMax)+decimal("volumeMax","Giới hạn m³",c.volumeMax)+sel("categoryId","Nhóm hàng được phép",d.categories.map(c=>[c.id,c.name]),c.categoryId,true),"",{locationId:id});return;}
    if(act==="copy-location"){navigator.clipboard?.writeText(X.qr(w,id)).then(()=>notify("Đã sao chép mã QR"),()=>notify("Không sao chép được",true));return;}
    if(act==="print"){window.print();return;}
    if(act==="product-edit"){const p=X.profile(d,w,id);form("Quy cách · "+pname(id),"advanced.product",decimal("weight","kg / đơn vị",p.weight)+decimal("volume","m³ / đơn vị",p.volume)+check("lotRequired","Bắt buộc mã lô khi nhập",p.lotRequired)+check("serialRequired","Bắt buộc serial khi nhập",p.serialRequired),"",{productId:id});return;}
    if(act==="bucket"){detailBucket(id);return;}
    if(act==="manual-receive"){form("Nhập kho theo lô / serial","advanced.receive.manual",productSelect()+locationSelect()+unitSelect()+qty()+decimal("unitPrice","Giá vốn / đơn vị cơ sở")+statusSelect()+meta()+input("note","Ghi chú"));return;}
    if(act==="manual-issue"){form("Xuất kho nâng cao","advanced.issue",(x?`<p>${e(pname(x.productId))} · ${e(lname(x.locationId))} · ${e(x.serial||x.lotCode||"Chưa theo dõi")}</p>`:productSelect()+locationSelect())+unitSelect()+qty()+input("note","Lý do xuất")+(x?sel("reservationId","Sử dụng giữ chỗ thủ công",d.advanced.reservations.filter(r=>!r.orderId&&r.warehouseId===w&&X.active(r,new Date().toISOString())&&r.allocations.some(a=>a.bucketId===x.id)).map(r=>[r.id,r.note||r.id]),"",true):""),"",x?{bucketId:x.id,productId:x.productId,locationId:x.locationId}:{});return;}
    if(act==="tag"||act==="status"||act==="move"){if(!x)return;form(act==="tag"?"Phân loại tồn cũ":act==="status"?"Điều chỉnh trạng thái":"Chuyển vị trí nội bộ","advanced."+act,qty("quantity","SL (đơn vị cơ sở)",x.quantity)+(act==="tag"?meta():act==="status"?statusSelect(x.status):locationSelect("","locationId","Vị trí đích"))+input("reason","Lý do"),"",{bucketId:id});return;}
    if(act==="trace"){const history=d.advanced.events.filter(q=>q.warehouseId===w).slice().reverse();
      host.innerHTML=`<section class="panel pad"><div class="adv-heading"><h2>Truy xuất vòng đời hàng hóa</h2>${b("Quay lại","cancel")}</div><p class="muted">Tìm theo lô, serial, mã hàng, vị trí hoặc chứng từ.</p><label>Từ khóa<input data-trace placeholder="Tìm lô / serial"></label><div data-trace-list></div></section>`;
      let traceOffset=0;const paint=()=>{const q=host.querySelector("[data-trace]").value.toLowerCase(),rows=history.filter(x=>JSON.stringify(x).toLowerCase().includes(q)||pname(x.productId).toLowerCase().includes(q));traceOffset=Math.min(traceOffset,Math.max(0,Math.floor((rows.length-1)/100)*100));host.querySelector("[data-trace-list]").innerHTML=table(["Thời điểm","Sự kiện","Hàng hóa","Vị trí","SL","Lô/serial","Chứng từ"],escRows(rows.slice(traceOffset,traceOffset+100).map(x=>[x.at,x.kind,pname(x.productId),lname(x.locationId),x.quantity??"—",x.pieces.map(b=>b.serial||b.lotCode||"Chưa theo dõi").join(", "),x.docId||x.transferId||"—"])))+(rows.length>100?`<div class="pager"><button data-trace-prev>Trước</button><span>${traceOffset+1}–${Math.min(rows.length,traceOffset+100)} / ${rows.length}</span><button data-trace-next>Sau</button></div>`:"");host.querySelector("[data-trace-prev]")?.addEventListener("click",()=>{traceOffset=Math.max(0,traceOffset-100);paint();});host.querySelector("[data-trace-next]")?.addEventListener("click",()=>{traceOffset+=100;paint();});};
      host.querySelector("[data-trace]").oninput=()=>{traceOffset=0;paint();};paint();return;}
    if(act==="reserve"){form("Giữ chỗ tồn","advanced.reserve",productSelect()+locationSelect("","locationId","Vị trí (tùy chọn)",true)+qty()+sel("orderId","Liên kết đơn bán", (d.commercialOrders||[]).filter(o=>o.warehouseId===w&&o.kind==="SALE"&&["CONFIRMED","PARTIAL"].includes(o.status)).map(o=>[o.id,o.code]),"",true)+input("expiresAt","Hết hạn giữ chỗ","","datetime-local")+input("note","Ghi chú"));return;}
    if(act==="release"){form("Nhả giữ chỗ","advanced.release",input("reason","Lý do"),id);return;}
    if(act==="receive"||act==="pick"){const orders=(d.commercialOrders||[]).filter(o=>o.warehouseId===w&&o.kind===(act==="receive"?"PURCHASE":"SALE")&&["CONFIRMED","PARTIAL"].includes(o.status));if(!orders.length){notify("Không có đơn phù hợp. Tạo đơn ở phân hệ Kinh doanh.",true);return;}form(act==="receive"?"Tiếp nhận đơn mua":"Tạo danh sách lấy hàng",act==="receive"?"advanced.receive.create":"advanced.pick.create",sel("orderId","Đơn hàng",orders.map(o=>[o.id,o.code]))+sel("lineId","Dòng hàng",orders[0].lines.map(l=>[l.id,pname(l.productId)]))+locationSelect()+qty()+(act==="receive"?meta():input("expiresAt","Hạn giữ chỗ","","datetime-local")));return;}
    if(act==="task"){detailTask(id);return;}
    if(act==="qc"){form("Kiểm định chất lượng","advanced.receive.qc",sel("status","Kết quả",[["AVAILABLE","Đạt"],["QUARANTINE","Cách ly"],["DAMAGED","Hư hỏng"]])+input("reason","Ghi chú QC"),id);return;}
    if(act==="putaway"){form("Xếp hàng vào vị trí","advanced.receive.putaway",locationSelect(t.locationId)+scanner("scan","QR vị trí"),id,{productId:t.productId,quantity:t.quantity});return;}
    if(act==="pick-scan"){form("Quét xác nhận lấy hàng","advanced.pick.scan",scanner("scan","QR vị trí")+scanner("itemScan","Mã lô / serial / chi tiết")+qty(),activeTask.id,{bucketId:id});return;}
    if(act==="pack"){form("Đóng gói","advanced.pack",input("packageQuantities","Số lượng mỗi kiện, cách nhau dấu phẩy",String(t.quantity),"text","required"),id);return;}
    if(act==="package"){const p=activeTask?.packages.find(p=>p.id===id);if(!p)return;host.innerHTML=`<section class="panel pad"><h2>Nhãn kiện hàng</h2><div class="adv-label"><img data-location-qr alt="QR kiện"><strong>${e(p.id)}</strong><p>${e(pname(activeTask.productId))} · ${num(p.quantity)} đơn vị</p></div><div class="actions">${b("Quay lại","cancel")}${b("In nhãn","print")}</div></section>`;const img=host.querySelector("img");QRCode.toDataURL("STORVEX:PACKAGE:"+p.id,{width:220}).then(s=>img.src=s);return;}
    if(act==="count"){form("Phiên kiểm kê mới","advanced.count.create",locationSelect()+productSelect()+input("cycle","Chu kỳ / đợt","Hàng tháng")+check("blind","Đếm mù (ẩn số lượng sổ trong phiên)",true));return;}
    if(act==="count-add"){form("Thêm lô/serial phát hiện khi đếm","advanced.count.add",qty()+statusSelect("PENDING")+meta(),id);return;}
    if(act==="return"){const orders=(d.commercialOrders||[]).filter(o=>o.warehouseId===w&&o.lines.some(l=>l.fulfilled>l.returned));if(!orders.length){notify("Không có đơn đã giao/nhận để trả.",true);return;}form("Trả hàng theo vị trí / serial","advanced.return",sel("orderId","Đơn mua/bán",orders.map(o=>[o.id,o.code]))+sel("lineId","Dòng hàng",orders[0].lines.map(l=>[l.id,pname(l.productId)]))+locationSelect()+qty()+statusSelect("QUARANTINE")+'<label class="adv-full">Serial trả (mỗi dòng một mã; có thể để trống để phân bổ theo lịch sử)<textarea name="serials" rows="3"></textarea></label>');return;}
    if(act==="count-record"){form("Nhập số đếm","advanced.count.record",qty("counted","Số lượng đếm",0,0),activeTask.id,{bucketId:id});return;}
    if(["receive-commit","ship","count-commit","task-cancel"].includes(act)){const cmd={"receive-commit":"advanced.receive.commit","ship":"advanced.ship","count-commit":"advanced.count.commit","task-cancel":"advanced.task.cancel"}[act];form("Xác nhận "+({"receive-commit":"ghi nhập","ship":"ghi xuất","count-commit":"điều chỉnh chênh lệch","task-cancel":"hủy tác vụ"}[act]),cmd,'<p class="adv-full">Hành động được ghi nhật ký và kiểm tra quyền/phê duyệt trước khi ghi dữ liệu.</p>',id);return;}
  }
  function mount(node){
    stopScan();host=node;const raw=inventory();
    if(!raw.advanced&&mode()==="live"){host.innerHTML='<section class="panel pad"><h1>Kho nâng cao</h1><p class="notice">Chạy migration setupStorvexV180 rồi tải lại dữ liệu.</p></section>';return;}
    try{d=raw.advanced?raw:X.migrate(raw);}catch(err){host.textContent=err.message;return;}
    const selected=selectedWarehouse?.();if(selected&&d.warehouses.some(x=>x.id===selected))w=selected;
    if(!d.warehouses.some(x=>x.id===w))w=d.warehouses[0]?.id;
    if(!w){host.textContent="Chưa có kho trong phạm vi truy cập.";return;}
    render();
    host.onclick=handler;
    host.onchange=ev=>{if(ev.target.matches("[data-adv-warehouse]")){w=ev.target.value;query="";offset=0;const global=document.querySelector("#warehouse-select");if(global){global.value=w;global.dispatchEvent(new Event("change",{bubbles:true}));}else render();}else updateHint();};
    host.oninput=ev=>{if(ev.target.matches("[data-adv-search]")){query=ev.target.value;offset=0;render();const n=host.querySelector("[data-adv-search]");n?.focus();n?.setSelectionRange(query.length,query.length);}else if(ev.target.name==="quantity")updateHint();};
    host.onsubmit=async ev=>{if(!ev.target.matches("[data-adv-form]"))return;ev.preventDefault();if(busy)return;stopScan();const f=new FormData(ev.target),data={...editing.extra,...Object.fromEntries(f)};for(const key of ["quantity","counted","unitPrice","weight","volume","weightMax","volumeMax","quantityMax","x","y"])if(key in data)data[key]=Number(data[key]);for(const key of ["lotRequired","serialRequired","blind"])if(ev.target.elements[key])data[key]=f.has(key);if("serials" in data)data.serials=data.serials.split(/[\n,]+/).map(s=>s.trim()).filter(Boolean);if(data.expiresAt)data.expiresAt=new Date(data.expiresAt).toISOString();if(data.packageQuantities){data.packages=data.packageQuantities.split(",").map(v=>({quantity:Number(v.trim())}));delete data.packageQuantities;}
      const submit=ev.target.querySelector("[type=submit]");submit.disabled=true;try{await apply(editing.cmd,editing.id,data);}catch(err){const n=host.querySelector("[data-adv-error]");if(n)n.textContent=err.message;notify(err.message,true);}finally{submit.disabled=false;}};
  }
  return {mount,stop:stopScan};
}
