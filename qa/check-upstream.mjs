// Independent offline QA harness. Run inside a disposable no-network Linux container.
// Supply a clean, read-only checkout with dependencies preinstalled. Never mount production data.
import {readFileSync,existsSync,mkdtempSync,rmSync,readdirSync} from 'node:fs'
import {tmpdir,networkInterfaces} from 'node:os'
import {join,resolve} from 'node:path'
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
const cwd=resolve(process.argv[2]||'.')
const read=p=>readFileSync(join(cwd,p),'utf8')
const api='apps/payment-api/src/index.js',portal='apps/checkout-portal/src/index.js'
const pkg=JSON.parse(read('package.json'))
assert.equal(pkg.name,'youpi-pg')
assert.equal(pkg.scripts['start:prod:api'],'node '+api)
assert.ok(read(portal).includes('CHECKOUT_PORTAL_PORT'))
assert.ok(read(api).includes('YOUPI_BIND_HOST'))
assert.ok(read('apps/checkout-portal/src/server.js').includes('/youpi.js'))
assert.ok(read('apps/payment-api/src/index.js').includes('/api/v1/health'))
console.log('Static entry points OK. No runtime started.')
if(!process.argv.includes('--smoke'))process.exit(0)
assert.equal(process.env.YOUPI_RIGHTS_REVIEWED,'yes','Written licence review required')
assert.ok(Object.values(networkInterfaces()).flat().every(i=>i.internal),'Require loopback-only container')
assert.ok(!readdirSync(cwd).some(f=>f==='.env'||f==='.env.local'))
assert.ok(!existsSync(join(cwd,'data')),'Require fresh disposable checkout')
assert.equal(process.versions.node.split('.')[0],'24')
assert.ok(+process.versions.node.split('.')[1]>=23)
const dir=mkdtempSync(join(tmpdir(),'youpi-qa-'))
const env={PATH:process.env.PATH,HOME:dir,YOUPI_MODE:'localhost',YOUPI_ALLOW_LOCALHOST_MODE:'true',NODE_ENV:'test',YOUPI_BIND_HOST:'127.0.0.1',PAYMENT_API_PORT:'6100',CHECKOUT_PORTAL_PORT:'7000',BASE_PAYMENT_API_URL:'http://127.0.0.1:6100',BASE_CHECKOUT_URL:'http://127.0.0.1:7000',SQLITE_DB_PATH:join(dir,'test.sqlite')}
const children=[]
try{
 for(const file of [api,portal])children.push(spawn(process.execPath,[file],{cwd,env,stdio:'ignore'}))
 for(const [port,path] of [[6100,'/api/v1/health'],[7000,'/health'],[7000,'/youpi.js']]){
 let ok=false
 for(let n=0;n<40&&!ok;n++){
 assert.ok(children.every(c=>c.exitCode===null),'Component exited')
 try{
 const r=await fetch('http://127.0.0.1:'+port+path,{redirect:'error',signal:AbortSignal.timeout(1000)})
 const body=await r.text()
 ok=r.status===200&&(path.endsWith('.js')?body.length>100&&/javascript/.test(r.headers.get('content-type')||''):body.length>0)
 }catch{}
 if(!ok)await delay(250)
 }
 assert.ok(ok,'Failed '+path)
 console.log('PASS',port,path)
 }
}finally{
 for(const child of children)if(child.exitCode===null)child.kill('SIGKILL')
 rmSync(dir,{recursive:true,force:true})
}
