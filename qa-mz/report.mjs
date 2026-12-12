import http from 'node:http'
import {readFileSync} from 'node:fs'
const data=JSON.parse(readFileSync('result.json'))
if(data.status!=='EXPIRED'||data.order!=='TEST-MZ-599'||data.amount!==599||!data.api||!data.checkout||!data.accounts||!data.sdk)throw Error('Checks incomplete')
http.createServer((req,res)=>{
 res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'")
 res.setHeader('Cache-Control','no-store')
 if(req.method!=='GET'||!['/','/health'].includes(req.url)){res.writeHead(404);return res.end()}
 if(req.url==='/health'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(data))}
 res.setHeader('Content-Type','text/html; charset=utf-8')
 res.end(`<!doctype html><html lang=en><meta name=viewport content="width=device-width, initial-scale=1"><title>MOODZILLA · YouPI test results</title><style>body{background:#f7f4fc;font:16px/1.6 system-ui;color:#271e3b;max-width:450px;margin:8vh auto;padding:18px}article{padding:24px;border-radius:24px;background:white}header{font-weight:900;letter-spacing:-1px;font-size:26px}strong{background:#d9c8f5;padding:5px 12px;border-radius:12px}p{border-bottom:1px solid #eee;padding-bottom:12px}b{float:right;color:#00674a}</style><header>MOODZILLA</header><h1>YouPI-PG test results</h1><article><strong>Offline build check</strong><p>Original payment API <b>Passed</b></p><p>Checkout HTML <b>Passed</b></p><p>Checkout SDK delivery <b>Passed</b></p><p>Two test accounts added <b>Passed</b></p><p>Single active account <b>Passed</b></p><p>Expired order link retained <b>Passed</b></p>TEST-MZ-599 · ₹599 · Expired</article><p>Synthetic accounts and order only. No bank verification performed. The test processes stopped after the build. No payments are accepted here.</p></html>`)
}).listen(Number(process.env.PORT||8080),'0.0.0.0')
