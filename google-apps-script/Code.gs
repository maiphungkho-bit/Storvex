// Storvex 0.1.0 — copy into a bound Google Apps Script project.
function setupStorvex(){
  var ss=SpreadsheetApp.getActiveSpreadsheet(); if(!ss)throw Error('Open Apps Script from a Google Sheet.');
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID',ss.getId());
  ['Products','Movements'].forEach(function(name){var sh=ss.getSheetByName(name);if(!sh)sh=ss.insertSheet(name);if(sh.getLastRow()===0){sh.appendRow(name==='Products'?['ID','SKU','Name','Unit','Category','Min','Created At','JSON']:['ID','Product ID','Type','Quantity','Note','Created At','JSON']);sh.setFrozenRows(1);}});
}
function doGet(){return json_({ok:false,error:'Signed POST required'});}
function json_(x){return ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON);}
function equal_(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;var n=0;for(var i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
function signature_(s,k){return Utilities.computeHmacSha256Signature(s,k,Utilities.Charset.UTF_8).map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');}
function clean_(v,n){return String(v==null?'':v).trim().slice(0,n);}
function safe_(v){return typeof v==='string'?"'"+v:v;}
function read_(sh){var n=sh.getLastRow();if(n<2)return [];var col=sh.getLastColumn();return sh.getRange(2,col,n-1,1).getValues().map(function(r){if(!r[0])throw Error('Dữ liệu kho bị thiếu. Không chỉnh trực tiếp Google Sheets.');return JSON.parse(r[0]);});}
function getData_(ss){return {products:read_(ss.getSheetByName('Products')),movements:read_(ss.getSheetByName('Movements'))};}
function same_(a,b){return Object.keys(b).every(function(k){return a[k]===b[k];});}
function doPost(e){
 var lock=null,locked=false;
 try{
  var props=PropertiesService.getScriptProperties(),secret=props.getProperty('GAS_SECRET'),raw=e&&e.postData&&e.postData.contents;
  if(!secret||secret.length<32||!raw||raw.length>40000)return json_({ok:false,error:'Unauthorized'});
  var env=JSON.parse(raw);if(typeof env.payload!=='string'||!equal_(env.sig,signature_(env.payload,secret)))return json_({ok:false,error:'Unauthorized'});
  var req=JSON.parse(env.payload);if(typeof req.ts!=='number'||Math.abs(Date.now()-req.ts)>300000)return json_({ok:false,error:'Expired request'});
  if(['list','createProduct','movement','backup'].indexOf(req.action)<0)throw Error('Thao tác không hợp lệ.');
  lock=LockService.getScriptLock();locked=lock.tryLock(20000);if(!locked)throw Error('Kho đang bận. Hãy thử lại cùng yêu cầu.');
  var ss=SpreadsheetApp.openById(props.getProperty('SPREADSHEET_ID')),d=getData_(ss),p=req.data||{},id=req.requestId,now=new Date().toISOString();
  if(req.action==='list')return json_({ok:true,data:d});
  if(req.action==='backup'){
   var folderId=props.getProperty('DRIVE_FOLDER_ID');if(!folderId)throw Error('Chưa cấu hình DRIVE_FOLDER_ID.');
   var folder=DriveApp.getFolderById(folderId),name='Storvex-'+now.replace(/[:.]/g,'-')+'.json';folder.createFile(name,JSON.stringify({version:'0.1.0',exportedAt:now,data:d}),MimeType.PLAIN_TEXT);return json_({ok:true,fileName:name});
  }
  if(typeof id!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(id))throw Error('Mã yêu cầu không hợp lệ.');
  if(req.action==='createProduct'){
   var v={sku:clean_(p.sku,40).toUpperCase(),name:clean_(p.name,160),unit:clean_(p.unit,30),category:clean_(p.category,80),min:Number(p.min==null?0:p.min)};
   if(!v.sku||!v.name||!v.unit||!Number.isSafeInteger(v.min)||v.min<0||v.min>1e9)throw Error('Kiểm tra thông tin sản phẩm.');
   var old=d.products.find(function(x){return x.id===id;});if(old){if(!same_(old,v))throw Error('Mã yêu cầu đã được sử dụng.');return json_({ok:true,data:d});}
   if(d.products.some(function(x){return x.sku===v.sku;}))throw Error('SKU đã tồn tại.');
   v.id=id;v.createdAt=now;ss.getSheetByName('Products').appendRow([id,v.sku,v.name,v.unit,v.category,v.min,now].map(safe_).concat(JSON.stringify(v)));d.products.push(v);
  }else{
   var m={productId:clean_(p.productId,80),type:p.type,qty:Number(p.qty),note:clean_(p.note,500)};
   if(!m.productId||['IN','OUT'].indexOf(m.type)<0||!Number.isSafeInteger(m.qty)||m.qty<=0||m.qty>1e9)throw Error('Số lượng không hợp lệ.');
   var prior=d.movements.find(function(x){return x.id===id;});if(prior){if(!same_(prior,m))throw Error('Mã yêu cầu đã được sử dụng.');return json_({ok:true,data:d});}
   if(!d.products.some(function(x){return x.id===m.productId;}))throw Error('Không tìm thấy sản phẩm.');
   var stock=d.movements.reduce(function(sum,x){return x.productId===m.productId?sum+(x.type==='IN'?x.qty:-x.qty):sum;},0);
   if(m.type==='OUT'&&m.qty>stock)throw Error('Không đủ tồn kho để xuất.');
   m.id=id;m.createdAt=now;ss.getSheetByName('Movements').appendRow([id,m.productId,m.type,m.qty,m.note,now].map(safe_).concat(JSON.stringify(m)));d.movements.push(m);
  }
  SpreadsheetApp.flush();return json_({ok:true,data:d});
 }catch(err){console.error(String(err));return json_({ok:false,error:'Lỗi xử lý: '+String(err.message||err).slice(0,180)});}
 finally{if(locked)lock.releaseLock();}
}
