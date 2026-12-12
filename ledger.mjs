import {DatabaseSync} from 'node:sqlite'
import {randomUUID,createHmac,timingSafeEqual} from 'node:crypto'
export function ledger(path=':memory:'){
 const db=new DatabaseSync(path)
 db.exec(`CREATE TABLE IF NOT EXISTS sessions(ref TEXT PRIMARY KEY,orderid TEXT,paise INTEGER,state TEXT,expires INTEGER,tx TEXT UNIQUE,utr TEXT UNIQUE,review INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,ref TEXT,kind TEXT,ts INTEGER);`)
 const run=(s,...p)=>db.prepare(s).run(...p)
 const raw=ref=>db.prepare('select * from sessions where ref=?').get(ref)
 function get(ref){
 run("update sessions set state='Payment Expired' where ref=? and expires<=? and state='Payment Pending'",ref,Date.now())
 const s=raw(ref)
 if(!s)throw Error('unknown')
 return {...s,order:s.orderid,amount:s.paise,currency:'INR'}
 }
 function start(sku='single',prior=null){
 const prices=new Map([['single',59900],['duo',99900],['advance',29970]])
 const price=prior?.amount??prices.get(sku)
 if(!price)throw Error('sku')
 const ref=randomUUID()
 run("insert into sessions(ref,orderid,paise,state,expires) values(?,?,?,'Payment Pending',?)",ref,prior?.order??("TEST-"+ref.slice(0,8)),price,Date.now()+600000)
 return get(ref)
 }
 function action(ref,kind,utr=null,id=randomUUID(),trusted=false,tx=null){
 db.exec('BEGIN IMMEDIATE')
 try{
 const s=get(ref),p=s.state
 if(utr!==null&&!/^\d{12}$/.test(utr))throw Error('utr')
 const next={
 submit:p==='Payment Pending'&&'Payment Submitted',
 check:p==='Payment Submitted'&&'Verification Pending',
 cancel:p==='Payment Pending'&&'Payment Failed',
 credit:trusted&&!s.review&&['Payment Pending','Payment Submitted','Verification Pending'].includes(p)&&'Payment Verified',
 fail:trusted&&['Payment Pending','Payment Submitted','Verification Pending'].includes(p)&&'Payment Failed',
 refund:trusted&&p==='Payment Verified'&&'Refund Pending',
 returned:trusted&&p==='Refund Pending'&&'Refunded',
 dispute:trusted&&p
 }[kind]
 if(!next||typeof next!=='string')throw Error('invalid transition')
 run('insert into events values(?,?,?,?)',id,ref,kind,Date.now())
 run('update sessions set state=?,utr=coalesce(?,utr),tx=coalesce(?,tx),review=max(review,?) where ref=?',next,utr,tx,Number(kind==='dispute'),ref)
 db.exec('COMMIT')
 return get(ref)
 }catch(e){db.exec('ROLLBACK');throw e}
 }
 // Offline synthetic fixture adapter only. No network handler.
 function reconcile(body,mac,key){
 if(!key||key.length<32||!/^[a-f0-9]{64}$/.test(mac)||!timingSafeEqual(createHmac('sha256',key).update(body).digest(),Buffer.from(mac,'hex')))throw Error('signature')
 const e=JSON.parse(body),s=get(e.ref)
 if(!Number.isSafeInteger(e.time)||Math.abs(Date.now()-e.time)>60000||!e.id||!e.tx||e.merchant!=='TEST'||!['credit','refund','returned','fail','dispute'].includes(e.kind))throw Error('event')
 const conflict=e.amount!==s.amount||e.currency!==s.currency||e.order!==s.order||(s.tx&&s.tx!==e.tx)||(!s.tx&&['refund','returned'].includes(e.kind))||db.prepare('select ref from sessions where tx=? and ref<>?').get(e.tx,e.ref)||(e.kind==='credit'&&['Payment Expired','Payment Failed'].includes(s.state))
 return action(e.ref,conflict?'dispute':e.kind,null,e.id,true,conflict?null:e.tx)
 }
 return {db,get,start,action,reconcile}
}
