import http from 'node:http'
import {readFileSync} from 'node:fs'
import QR from 'qrcode-terminal/vendor/QRCode/index.js'
import {ledger} from './ledger.mjs'
import {randomBytes} from 'node:crypto'
const l=ledger(),sessions=new Map(),html=readFileSync('index.html'),js=readFileSync('ui.js')
const storeJS=readFileSync('store.js')
const storeHTML=html.toString().replace(/<article>[\s\S]*$/,'<article><section>ORDER PREVIEW</section><main data-mz-sandbox></main></article><script type="module" src="/store.js"></script></html>')
const origins=new Set(['http://127.0.0.1:4173','http://localhost:4173','https://mz-upi-sandbox-8938bd5.onrender.com'])
const server=http.createServer((req,res)=>{
 const send=(code,value,type='application/json')=>{
 res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"})
 res.end(type==='application/json'?JSON.stringify(value):value)}
 try{
 const u=req.url
 const origin=req.headers.origin
 const external=u.startsWith('/demo/')||u==='/status'
 if(external&&origin){
  if(!origins.has(origin))return send(403,{})
  res.setHeader('Vary','Origin')
  res.setHeader('Access-Control-Allow-Origin',origin)
  res.setHeader('Access-Control-Allow-Headers','Authorization, X-MZ-Test')
  res.setHeader('Access-Control-Allow-Methods','POST')
  if(req.method==='OPTIONS')return send(204,{})
 }
 if(req.method==='GET'){
 if(u==='/store')return send(200,storeHTML,'text/html; charset=utf-8')
 if(u==='/store.js')return send(200,storeJS,'text/javascript')
 if(u==='/checkout')return send(200,html,'text/html; charset=utf-8')
 if(u==='/health'){l.db.prepare('select 1').get();return send(200,{sandbox:true})}
 if(u==='/')return send(200,html,'text/html; charset=utf-8')
 if(u==='/ui.js')return send(200,js,'text/javascript')
 }
 if(req.method!=='POST'||req.headers['x-mz-test']!=='1'||Number(req.headers['content-length']||0)||req.headers['transfer-encoding']||!external&&req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return send(403,{})
 const auth=req.headers.authorization
 if(external){
  if(u==='/status'){
   const ref=sessions.get(auth?.match(/^Bearer ([a-f0-9]{64})$/)?.[1])
   if(!ref)return send(401,{})
   const {order,state,amount}=l.get(ref)
   return send(200,{order,state,amount})
  }
  if(!/^\/demo\/(single|duo|advance)$/.test(u))return send(400,{})
  if(sessions.size>=2000)return send(429,{})
  const token=randomBytes(32).toString('hex')
  const {ref,order,state,amount}=l.start(u.slice(6))
  sessions.set(token,ref)
  return send(201,{order,state,amount,token})
 }
 let token=auth?auth.match(/^Bearer ([a-f0-9]{64})$/)?.[1]:req.headers.cookie?.match(/(?:^|; )mztest=([a-f0-9]{64})(?:;|$)/)?.[1],ref=sessions.get(token)
 if(auth&&!ref)return send(401,{})
 if(u==='/session'&&!ref){
 if(sessions.size>=2000)return send(429,{})
 token=randomBytes(32).toString('hex');ref=l.start().ref;sessions.set(token,ref)
 res.setHeader('Set-Cookie','mztest='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=1800'+(process.env.RENDER?'; Secure':''))
 }
 if(!ref)return send(401,{})
 let s=l.get(ref)
 if(u==='/retry'&&['Payment Failed','Payment Expired'].includes(s.state)){s=l.start(null,s);sessions.set(token,s.ref)}
 else if(['/submit','/cancel','/check'].includes(u))s=l.action(ref,u.slice(1))
 else if(u!=='/session')return send(404,{})
 const q=new QR(0,1);q.addData('MZ-TEST:'+s.ref+':INR:'+s.amount);q.make()
 send(200,{...s,matrix:q.modules})
 }catch(e){console.error('sandbox',e.code||'transition');send(e.code?503:409,{})}
})
server.listen(process.env.PORT||8080,process.env.RENDER?'0.0.0.0':'127.0.0.1')
