import {createHmac,timingSafeEqual} from 'node:crypto';
const cfg=()=>({mode:process.env.STORVEX_MODE||((process.env.GAS_URL||process.env.GAS_SECRET||process.env.ADMIN_PASSWORD||process.env.SESSION_SECRET)?'live':'demo'),url:process.env.GAS_URL,gas:process.env.GAS_SECRET,session:process.env.SESSION_SECRET,password:process.env.ADMIN_PASSWORD});
const mac=(key,v)=>createHmac('sha256',key).update(v).digest('hex');
const eq=(a,b)=>{const x=Buffer.from(String(a??'')),y=Buffer.from(String(b??''));return x.length===y.length&&timingSafeEqual(x,y);};
const ready=c=>c.mode==='live'&&/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(c.url||'')&&[c.gas,c.session].every(x=>typeof x==='string'&&x.length>=32&&!x.startsWith('REPLACE'))&&c.gas!==c.session&&typeof c.password==='string'&&c.password.length>=16&&!c.password.startsWith('REPLACE');
const cookieName='storvex_session';
function valid(req,c){const t=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.split('=')[1]||'';const [expiry,sig,extra]=t.split('.');return !extra&&/^\d+$/.test(expiry||'')&&Number(expiry)>Date.now()&&eq(sig,mac(c.session,expiry));}
function cookie(req,value,age){const secure=process.env.VERCEL||req.headers['x-forwarded-proto']==='https';return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure?'; Secure':''}`;}
const response=(res,status,body)=>res.status(status).json(body);
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 const c=cfg(); const action=req.query?.action||new URL(req.url,'http://localhost').searchParams.get('action');
 if(req.method==='GET'&&action==='status')return response(res,200,{mode:c.mode,configured:c.mode==='demo'||ready(c),authenticated:ready(c)?valid(req,c):false,version:'0.1.0'});
 if(req.method!=='POST')return response(res,405,{ok:false,error:'Method not allowed'});
 if(!ready(c))return response(res,503,{ok:false,error:'Chưa cấu hình chế độ Google Sheets.'});
 if(req.headers.origin){let host;try{host=new URL(req.headers.origin).host;}catch{return response(res,403,{ok:false,error:'Origin không hợp lệ.'});}if(host!==req.headers.host)return response(res,403,{ok:false,error:'Origin không hợp lệ.'});}
 if(!String(req.headers['content-type']||'').startsWith('application/json'))return response(res,415,{ok:false,error:'JSON required'});
 let body;try{body=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!body||typeof body!=='object'||Array.isArray(body)||JSON.stringify(body).length>16000)throw Error();}catch{return response(res,400,{ok:false,error:'Yêu cầu không hợp lệ.'});}
 if(action==='login'){
  // Hash to fixed length before comparing. Use a unique high-entropy admin password.
  if(typeof body.password!=='string'||!eq(mac(c.session,body.password),mac(c.session,c.password)))return response(res,401,{ok:false,error:'Mật khẩu không đúng.'});
  const expiry=String(Date.now()+8*3600*1000);res.setHeader('Set-Cookie',cookie(req,expiry+'.'+mac(c.session,expiry),28800));return response(res,200,{ok:true});
 }
 if(action==='logout'){res.setHeader('Set-Cookie',cookie(req,'',0));return response(res,200,{ok:true});}
 if(!valid(req,c))return response(res,401,{ok:false,error:'Phiên đăng nhập đã hết hạn.'});
 if(!['list','createProduct','movement','backup'].includes(action))return response(res,400,{ok:false,error:'Thao tác không hợp lệ.'});
 const payload=JSON.stringify({action,data:body.data||{},requestId:body.requestId||'',ts:Date.now()});
 try{
  const upstream=await fetch(c.url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({payload,sig:mac(c.gas,payload)}),redirect:'follow',signal:AbortSignal.timeout(50000)});
  if(!upstream.ok)throw Error('Upstream');const out=await upstream.json();if(typeof out.ok!=='boolean')throw Error('Invalid response');
  return response(res,out.ok?200:422,out);
 }catch{return response(res,502,{ok:false,error:'Không nhận được phản hồi từ Google Sheets. Giao dịch có thể đã ghi; hãy thử lại cùng yêu cầu, không tạo phiếu mới.'});}
}
