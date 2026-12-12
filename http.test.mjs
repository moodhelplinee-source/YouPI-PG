import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
test('checkout API isolation and transitions',async t=>{
 const server=spawn(process.execPath,['server.mjs'],{env:{PATH:process.env.PATH,PORT:'18988'}})
 t.after(()=>server.kill())
 const url='http://127.0.0.1:18988/'
 const origin='http://127.0.0.1:4173'
 for(let n=0;n<50;n++){try{if((await fetch(url+'health')).ok)break}catch{}await delay(100)}
 let cookie=''
 const send=(path,headers={'x-mz-test':'1',cookie},body)=>fetch(url+path,{method:'POST',headers,body})
 for(const [path,code] of [['submit',401],['session',200],['cancel',200],['retry',200],['submit',200],['check',200],['credit',404],['admin',404],['webhook',404],['retry',404]]){
 const r=await send(path);assert.equal(r.status,code,path)
 if(path==='session')cookie=r.headers.get('set-cookie').split(';')[0]
 if(code===200)assert.ok((await r.json()).matrix.length>20)
 }
 assert.equal((await send('session',{})).status,403)
 assert.equal((await send('session',undefined,'{"amount":0}')).status,403)
 const a=await (await send('session')).json(),b=await (await send('session',{'x-mz-test':'1'})).json()
 assert.notEqual(a.ref,b.ref);assert.equal(a.state,'Verification Pending')
})
test('store handoff, allowed origins, retry continuity, reload and verification hold',async t=>{
 const server=spawn(process.execPath,['server.mjs'],{env:{PATH:process.env.PATH,PORT:'18989'}})
 t.after(()=>server.kill())
 const url='http://127.0.0.1:18989/'
 for(let n=0;n<50;n++){try{if((await fetch(url+'health')).ok)break}catch{}await delay(100)}
 assert.match(await (await fetch(url+'store')).text(),/data-mz-sandbox/)
 const origin='http://127.0.0.1:4173'
 const post=(p,token='',from=origin)=>fetch(url+p,{method:'POST',headers:{origin:from,'x-mz-test':'1',...(token?{Authorization:'Bearer '+token}:{})}})
 assert.equal((await post('demo/single','','https://example.org')).status,403)
 assert.equal((await post('demo/1')).status,400)
 assert.equal((await post('status')).status,401)
 for(const [sku,amount] of [['single',59900],['duo',99900],['advance',29970]]){
 const r=await post('demo/'+sku)
 assert.equal(r.headers.get('access-control-allow-origin'),origin)
 const s=await r.json()
 assert.equal(s.amount,amount)
 for(const path of ['session','cancel','retry','submit','check','status']){
 const state=await (await post(path,s.token)).json()
 assert.equal(state.order,s.order);assert.equal(state.amount,amount)
 if(path==='status')assert.equal(state.state,'Verification Pending')
 }
 }
})
