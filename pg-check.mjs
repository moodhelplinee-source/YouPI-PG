import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import {randomUUID} from 'node:crypto'
test('Postgres staging migration and snapshot restore', async()=>{
 const db=new PGlite()
 const owner=randomUUID(),request=randomUUID()
 await db.exec(`create role anon; create role authenticated;
 create table public.demo_orders(id integer primary key,owner_id uuid,status text,shipping jsonb,advance int,total int);
 create table public.demo_payments(order_id int,state text);
 insert into public.demo_orders select n,'${owner}', case when n=3 then 'Cancelled' else 'Received' end,
 jsonb_build_object('payment_gateway',case when n=4 then 'legacy' else 'selfhosted' end),300,999 from generate_series(1,5) n;
 insert into public.demo_payments values(2,'paid');`)
 await db.exec(readFileSync('fixture.sql','utf8'))
 const start=(user=owner,id=1,r=request)=>db.query('select demo_upi.start_attempt($1,$2,$3) as ref',[user,id,r]).then(r=>r.rows[0].ref)
 const reject=(fn,code)=>assert.rejects(fn,e=>e.code===code)
 await reject(()=>start(randomUUID()),'P0001')
 for(const id of [2,3,4])await reject(()=>start(owner,id),'P0001')
 const ref=await start()
 assert.equal(await start(),ref)
 await reject(()=>start(owner,1,randomUUID()),'23505')
 await reject(()=>start(owner,5,request),'23505')
 assert.equal(Number((await db.query('select amount_paise from demo_upi.attempt')).rows[0].amount_paise),30000)
 console.log('PG PASS ownership, legacy, paid, cancelled, amount, idempotency')
 for(const role of ['anon','authenticated']){
 await db.exec('set role '+role)
 await reject(()=>db.query('select * from demo_upi.attempt'),'42501')
 await reject(()=>start(),'42501')
 await db.exec('reset role')
 }
 await reject(()=>db.exec("update demo_upi.attempt set state='verified'"),'23514')
 const receipt=(merchant)=>db.query("insert into demo_upi.receipt values('sandbox',$1,'e1',$2,repeat('a',64),'held',now())",[merchant,ref])
 await reject(()=>receipt('other'),'23503')
 await receipt('TEST')
 await reject(()=>receipt('TEST'),'23505')
 const second=await start(owner,5,randomUUID())
 await db.query("update demo_upi.attempt set bank_utr='123456789012',transaction_id='test-tx' where ref=$1",[ref])
 for(const column of ['bank_utr','transaction_id'])await reject(()=>db.query('update demo_upi.attempt set '+column+'=(select '+column+' from demo_upi.attempt where ref=$1) where ref=$2',[ref,second]),'23505')
 console.log('PG PASS role restrictions, duplicate UTR, transaction and receipt, merchant binding')
 const snapshot=await db.dumpDataDir('none')
 await db.close()
 const restored=new PGlite({loadDataDir:snapshot})
 const result=await restored.query('select a.ref,a.state,o.status,r.outcome from demo_upi.attempt a join demo_upi.receipt r using(ref) join demo_orders o on o.id=a.order_id')
 assert.deepEqual(result.rows,[{ref,state:'pending',status:'Received',outcome:'held'}])
 await restored.close()
 console.log('PG PASS snapshot restore and unchanged fulfillment')
})
import {ddl,operate} from './persistence.mjs'
test('runtime token survives restore, access isolated and retry retains price',async()=>{
 const db=new PGlite()
 await db.exec(ddl)
 const token=randomUUID()
 const first=await db.transaction(tx=>operate(tx,token,'/session','advance'))
 await operate(db,token,'/cancel')
 const second=await operate(db,token,'/retry')
 assert.equal(first.order,second.order)
 assert.notEqual(first.ref,second.ref)
 assert.equal(second.amount,29970)
 await operate(db,token,'/submit')
 await operate(db,token,'/check')
 const snapshot=await db.dumpDataDir('none')
 await db.close()
 const restored=new PGlite({loadDataDir:snapshot})
 assert.equal((await operate(restored,token,'/status')).state,'Verification Pending')
 assert.equal((await operate(restored,'invalid','/status')).error,401)
 assert.equal((await operate(restored,token,'/credit')).error,409)
 assert.equal((await restored.query('select * from sandbox_events')).rows.length,5)
 await restored.close()
})
import {fixture as signedCase,processFixture} from './scenarios.mjs'
test('isolated reconciliation scenarios, idempotency, disputes and refunds',async()=>{
 const db=new PGlite()
 try{
 await db.exec(ddl)
 for(const [sku,expected] of Object.entries({match:['Payment Verified'],mismatch:['Review Required'],late:['Review Required'],refund:['Payment Verified','Refund Pending','Refunded'],dispute:['Payment Verified','Dispute Review'],single:[]})){
 const token=randomUUID()
 const run=(path,product)=>db.transaction(tx=>operate(tx,token,path,product))
 const order=await run('/session',sku)
 assert.equal((await run('/simulate')).error,409)
 await run('/submit')
 await run('/check')
 if(!expected.length){assert.equal((await run('/simulate')).error,409);continue}
 if(sku==='match'){
 const row=(await db.query('select * from sandbox_sessions where ref=$1',[order.ref])).rows[0]
 const [body,mac]=signedCase(row,'credit')
 await assert.rejects(processFixture(db,row,body,Buffer.alloc(32)),/signature/)
 await assert.rejects(processFixture(db,row,...signedCase(row,'credit',{time:1})),/identity/)
 await assert.rejects(processFixture(db,row,...signedCase(row,'credit',{merchant:'other'})),/identity/)
 for(let n=0;n<2;n++)assert.equal(await db.transaction(tx=>processFixture(tx,row,body,mac)),'Payment Verified')
 await assert.rejects(processFixture(db,row,...signedCase(row,'credit',{amount:1})),/conflicting replay/)
 }
 for(const state of expected)assert.equal((await run('/simulate')).state,state)
 const final=await run('/status')
 assert.equal(final.history.length,3+expected.length)
 assert.equal(final.state,expected.at(-1))
 assert.equal((await run('/retry')).error,409)
 assert.equal((await run('/simulate')).history.length,final.history.length)
 }
 }finally{await db.close()}
})
