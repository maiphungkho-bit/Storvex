export const VERSION='0.1.0';
export const clean=(v,max=160)=>String(v??'').trim().slice(0,max);
export const uid=()=>crypto.randomUUID();
export function productInput(p){
 const sku=clean(p.sku,40).toUpperCase(),name=clean(p.name),unit=clean(p.unit,30),category=clean(p.category,80), min=Number(p.min??0);
 if(!sku||!name||!unit||!Number.isSafeInteger(min)||min<0||min>1e9)throw Error('Kiểm tra SKU, tên, đơn vị và tồn tối thiểu (số nguyên không âm).');
 return {sku,name,unit,category,min};
}
export function movementInput(p){
 const productId=clean(p.productId,80),type=p.type,qty=Number(p.qty),note=clean(p.note,500);
 if(!productId||!['IN','OUT'].includes(type)||!Number.isSafeInteger(qty)||qty<=0||qty>1e9)throw Error('Số lượng phải là số nguyên dương hợp lệ.');
 return {productId,type,qty,note};
}
export function stocks(data){const map=new Map(data.products.map(p=>[p.id,0])); for(const m of data.movements)map.set(m.productId,(map.get(m.productId)||0)+(m.type==='IN'?m.qty:-m.qty)); return data.products.map(p=>({...p,stock:map.get(p.id)||0}));}
export function apply(data,action,payload,requestId,now=new Date().toISOString()){
 if(!/^[a-zA-Z0-9-]{16,80}$/.test(requestId||''))throw Error('Mã yêu cầu không hợp lệ.');
 const d=structuredClone(data);
 if(action==='createProduct'){
  const p=productInput(payload); const existing=d.products.find(x=>x.id===requestId);
  if(existing){if(!Object.keys(p).every(k=>p[k]===existing[k]))throw Error('Mã yêu cầu đã được sử dụng.');return d;}
  if(d.products.some(x=>x.sku===p.sku))throw Error('SKU đã tồn tại.');
  d.products.push({...p,id:requestId,createdAt:now});
 }else if(action==='movement'){
  const p=movementInput(payload),existing=d.movements.find(x=>x.id===requestId);
  if(existing){if(!Object.keys(p).every(k=>p[k]===existing[k]))throw Error('Mã yêu cầu đã được sử dụng.');return d;}
  const product=stocks(d).find(x=>x.id===p.productId);if(!product)throw Error('Không tìm thấy sản phẩm.');
  if(p.type==='OUT'&&p.qty>product.stock)throw Error('Không đủ tồn kho để xuất.');
  d.movements.push({...p,id:requestId,createdAt:now});
 }else throw Error('Thao tác không hợp lệ.');
 return d;
}
export function demoData(){const now=new Date().toISOString();const products=[['SP-001','Thùng carton 30×20','Cái','Bao bì',20,120],['SP-002','Băng keo trong','Cuộn','Bao bì',15,42],['SP-003','Túi đóng hàng M','Cái','Bao bì',50,35],['SP-004','Tem nhãn SKU','Cuộn','Vật tư',10,0],['SP-005','Màng xốp chống sốc','Cuộn','Vật tư',5,18]].map(([sku,name,unit,category,min],i)=>({id:`demo-product-000${i}`,sku,name,unit,category,min,createdAt:now}));const movements=[120,42,35,0,18].flatMap((qty,i)=>qty?[{id:`demo-movement-00${i}`,productId:products[i].id,type:'IN',qty,note:'Tồn đầu kỳ (demo)',createdAt:now}]:[]);return {products,movements};}
