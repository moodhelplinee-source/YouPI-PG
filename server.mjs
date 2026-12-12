import http from 'node:http'
import {readFileSync} from 'node:fs'
import QR from 'qrcode-terminal/vendor/QRCode/index.js'
import {ledger} from './ledger.mjs'
import {randomBytes} from 'node:crypto'
const l=ledger(),sessions=new Map(),html=readFileSync('index.html'),js=readFileSync('ui.js')
const server=http.createServer((req,res)=>{
 const send=(code,value,type='application/json')=>{
 res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"})
 res.end(type==='application/json'?JSON.stringify(value):value)}
 try{
 const u=req.url
 if(req.method==='GET'){
 if(u==='/health'){l.db.prepare('select 1').get();return send(200,{sandbox:true})}
 if(u==='/')return send(200,html,'text/html; charset=utf-8')
 if(u==='/ui.js')return send(200,js,'text/javascript')
 }
 if(req.method!=='POST'||req.headers['x-mz-test']!=='1'||Number(req.headers['content-length']||0)||req.headers['transfer-encoding']||req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return send(403,{})
 let token=req.headers.cookie?.match(/(?:^|; )mztest=([a-f0-9]{64})(?:;|$)/)?.[1],ref=sessions.get(token)
 if(u==='/session'&&!ref){
 if(sessions.size>=2000)return send(429,{})
 token=randomBytes(32).toString('hex');ref=l.start().ref;sessions.set(token,ref)
 res.setHeader('Set-Cookie','mztest='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=1800'+(process.env.RENDER?'; Secure':''))
 }
 if(!ref)return send(401,{})
 let s=l.get(ref)
 if(u==='/retry'&&['Payment Failed','Payment Expired'].includes(s.state)){s=l.start();sessions.set(token,s.ref)}
 else if(['/submit','/cancel','/check'].includes(u))s=l.action(ref,u.slice(1))
 else if(u!=='/session')return send(404,{})
 const q=new QR(0,1);q.addData('MZ-TEST:'+s.ref+':INR:'+s.amount);q.make()
 send(200,{...s,matrix:q.modules})
 }catch(e){console.error('sandbox',e.code||'transition');send(e.code?503:409,{})}
})
server.listen(process.env.PORT||8080,process.env.RENDER?'0.0.0.0':'127.0.0.1')
