import {spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {networkInterfaces} from 'node:os'
import assert from 'node:assert/strict'
assert.ok(Object.values(networkInterfaces()).flat().every(i=>i.internal),'Network must be disabled')
const dbPath='/tmp/qa.sqlite'
const env={PATH:process.env.PATH,HOME:'/tmp',NODE_ENV:'test',YOUPI_ALLOW_LOCALHOST_MODE:'true',YOUPI_MODE:'localhost',YOUPI_BIND_HOST:'127.0.0.1',SQLITE_DB_PATH:dbPath,PAYMENT_API_PORT:'6100',CHECKOUT_PORTAL_PORT:'7000',BASE_PAYMENT_API_URL:'http://127.0.0.1:6100',BASE_CHECKOUT_URL:'http://127.0.0.1:7000',DEFAULT_MERCHANT_NAME:'MOODZILLA',DEFAULT_APP_NAME:'MOODZILLA',DEFAULT_PRIMARY_COLOR:'#D9C8F5',INTERNAL_SERVICE_TOKEN:randomBytes(32).toString('hex')}
const children=[]
function launch(app){
 const child=spawn(process.execPath,['apps/'+app+'/src/index.js'],{env,stdio:['ignore','ignore','pipe']})
 child.stderr.on('data',data=>{for(const line of String(data).split('\n'))if(/Error:|ERR_MODULE|^ +at /.test(line)&&!/secret|token|password|key/i.test(line))console.log(line.slice(0,160))})
 children.push(child)
}
async function get(port,path){
 for(let i=0;i<45;i++){
  assert.ok(children.every(c=>c.exitCode===null),'Startup failed')
  let r
  try{r=await fetch('http://127.0.0.1:'+port+path,{signal:AbortSignal.timeout(2000),redirect:'error'})}catch{await delay(200);continue}
  assert.equal(r.status,200,path+' failed '+r.status)
  return r
 }
 throw Error('No response '+path)
}
try{
 launch('payment-api')
 assert.equal((await (await get(6100,'/api/v1/health')).json()).service,'payment-api')
 console.log('PASS upstream API')
 const db=new DatabaseSync(dbPath)
 const id='11111111-2222-4333-8444-555555555555',order='TEST-MZ-599'
 const m=db.prepare('select id from merchants limit 1').get()
 db.prepare("insert into payment_sessions(id,merchant_id,order_id,amount_paise,currency,method,status,created_at,updated_at) values(?,?,?,59900,'INR','UPI','EXPIRED',?,?)").run(id,m.id,order,new Date().toISOString(),new Date().toISOString())
 const {Database}=await import('./packages/db/src/database.js')
 const {ReceivingAccountRepository}=await import('./packages/db/src/repositories/receiving-account.repository.js')
 const connection=new Database({dbPath})
 const accounts=new ReceivingAccountRepository(connection)
 const make=name=>accounts.create({merchantId:m.id,upiId:name+'@invalid',payeeName:'MOODZILLA TEST',isActive:false,isMerchantEnabled:false})
 const a=make('sample-a'),b=make('sample-b')
 assert.ok(!a.isActive&&!b.isActive)
 accounts.activateAccount(m.id,a.id)
 assert.equal(accounts.findActiveForMerchant(m.id).id,a.id)
 db.prepare('update payment_sessions set receiving_account_id=? where id=?').run(a.id,id)
 accounts.activateAccount(m.id,b.id)
 assert.equal(accounts.findActiveForMerchant(m.id).id,b.id)
 assert.equal(accounts.findByMerchantId(m.id).filter(x=>x.isActive).length,1)
 assert.equal(db.prepare('select receiving_account_id from payment_sessions where id=?').get(id).receiving_account_id,a.id)
 assert.equal(accounts.findById(a.id).isActive,false)
 connection.close()
 console.log('PASS test account creation, exclusive switch and retained expired order link')
 db.close()
 const state=await (await get(6100,'/api/v1/checkout/'+id+'/state')).json()
 assert.equal(state.orderId,order)
 assert.equal(Number(state.amount),599)
 assert.equal(state.status,'EXPIRED')
 console.log('PASS upstream synthetic state')
 launch('checkout-portal')
 await get(7000,'/health')
 const sdk=await (await get(7000,'/youpi.js')).text()
 assert.ok(sdk.length>100)
 const html=await (await get(7000,'/checkout/'+id)).text()
 console.log('HTML checks',html.length,html.includes(order),html.includes('599'),html.includes('MOODZILLA'))
 assert.ok(html.includes(order)&&html.includes('599')&&html.includes('MOODZILLA'),'Checkout data mismatch')
 console.log('PASS upstream checkout and SDK')
 writeFileSync('result.json',JSON.stringify({order,amount:599,currency:'INR',status:'EXPIRED',api:true,checkout:true,sdk:true,accounts:true}))
}finally{for(const c of children)c.kill('SIGKILL')}
