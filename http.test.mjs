import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
test('checkout API isolation and transitions',async t=>{
 const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'18988'}})
 t.after(()=>server.kill())
 const url='http://127.0.0.1:18988/'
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
