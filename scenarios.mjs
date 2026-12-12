// Synthetic records only. Never substitute this test signer for a provider.
import {createHmac,randomBytes,timingSafeEqual,createHash} from 'node:crypto'
const fixtureKey=randomBytes(32)
export const scenarios=new Set(['match','mismatch','refund','late','dispute'])
export const tables=`
create table if not exists sandbox_cases (
 session_id text primary key references sandbox_sessions(id) on delete cascade,
 scenario text not null check(scenario in ('match','mismatch','refund','late','dispute')),
 outcome text check(outcome in ('Payment Verified','Review Required','Refund Pending','Refunded','Dispute Review')),
 tx text unique, utr text unique);
create table if not exists sandbox_receipts (
 event_id text primary key, session_id text not null references sandbox_cases(session_id) on delete cascade,
 payload_hash text not null, outcome text not null, recorded_at timestamptz not null default now());
revoke all on sandbox_cases,sandbox_receipts from public;`
const sign=body=>createHmac('sha256',fixtureKey).update(body).digest()
export function fixture(row,kind,overrides={}){
 const body=JSON.stringify({kind,event:row.ref+'-'+kind,creditedAt:Date.now(),time:Date.now(),merchant:'TEST-ONLY',
 order:row.order_id,ref:row.ref,amount:row.amount,currency:'INR',tx:'TEST-'+row.ref,utr:'TEST-UTR-'+row.ref,...overrides})
 return [body,sign(body)]
}
// Called inside an existing transaction with the session row locked.
export async function processFixture(client,row,body,signature){
 if(!Buffer.isBuffer(signature)||signature.length!==32||!timingSafeEqual(sign(body),signature))throw Error('signature')
 const e=JSON.parse(body)
 if(!Number.isSafeInteger(e.time)||Math.abs(Date.now()-e.time)>60000||e.merchant!=='TEST-ONLY'||!['credit','refund','returned','dispute'].includes(e.kind)||e.ref!==row.ref||e.order!==row.order_id||e.event!==row.ref+'-'+e.kind)throw Error('identity')
 const q=(s,v)=>client.query(s,v)
 const hash=createHash('sha256').update(body).digest('hex')
 const prior=(await q('select * from sandbox_receipts where event_id=$1',[e.event])).rows[0]
 if(prior){
 if(prior.session_id!==row.id||prior.payload_hash!==hash)throw Error('conflicting replay')
 return prior.outcome
 }
 const current=(await q('select * from sandbox_cases where session_id=$1 for update',[row.id])).rows[0]
 if(!current||row.state!=='Verification Pending')throw Error('case')
 const before=current.outcome
 const valid={credit:!before,refund:before==='Payment Verified',returned:before==='Refund Pending',dispute:before==='Payment Verified'}
 if(!valid[e.kind])throw Error('transition')
 const duplicate=(await q('select 1 from sandbox_cases where session_id<>$1 and (tx=$2 or utr=$3)',[row.id,e.tx,e.utr])).rows.length
 const hold=duplicate||!e.tx||!e.utr||e.currency!=='INR'||e.amount!==row.amount||
 (before&&(e.tx!==current.tx||e.utr!==current.utr))||
 (e.kind==='credit'&&(!Number.isSafeInteger(e.creditedAt)||e.creditedAt>=Number(row.expires)||Date.now()>=Number(row.expires)))
 const outcome=hold?'Review Required':{credit:'Payment Verified',refund:'Refund Pending',returned:'Refunded',dispute:'Dispute Review'}[e.kind]
 await q('update sandbox_cases set outcome=$2,tx=coalesce(tx,$3),utr=coalesce(utr,$4) where session_id=$1',[row.id,outcome,hold?null:e.tx,hold?null:e.utr])
 await q('insert into sandbox_receipts(event_id,session_id,payload_hash,outcome) values($1,$2,$3,$4)',[e.event,row.id,hash,outcome])
 await q('insert into sandbox_events(session_id,ref,state) values($1,$2,$3)',[row.id,row.ref,outcome])
 return outcome
}
export async function advanceFixture(client,row,scenario,outcome){
 let kind
 if(!outcome)kind='credit'
 else if(outcome==='Payment Verified'&&scenario==='refund')kind='refund'
 else if(outcome==='Payment Verified'&&scenario==='dispute')kind='dispute'
 else if(outcome==='Refund Pending'&&scenario==='refund')kind='returned'
 else return outcome
 const fields=scenario==='mismatch'?{amount:row.amount-100}:scenario==='late'?{creditedAt:Number(row.expires)+1}:{}
 return processFixture(client,row,...fixture(row,kind,fields))
}
