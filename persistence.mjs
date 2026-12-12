import {scenarios,tables,advanceFixture} from './scenarios.mjs'
import {createHash,randomUUID} from 'node:crypto'
const digest=token=>createHash('sha256').update(token).digest('hex')
export const ddl=`create table if not exists sandbox_sessions (
 id text primary key, ref uuid unique not null, order_id text unique not null,
 amount int not null check(amount in (59900,99900,29970)),
 state text not null check(state in ('Payment Pending','Payment Failed','Payment Expired','Payment Submitted','Verification Pending')),
 expires bigint not null, purge_at timestamptz not null default now()+interval '1 day');
 create table if not exists sandbox_events (
 session_id text references sandbox_sessions(id) on delete cascade,
 ref uuid not null, state text not null, recorded_at timestamptz not null default now());
 revoke all on sandbox_sessions,sandbox_events from public;`+tables
export async function postgres(url){
 const {Pool}=await import('pg')
 const pool=new Pool({connectionString:url,max:3,connectionTimeoutMillis:5000,statement_timeout:5000})
 pool.on('error',()=>console.error('database connection unavailable'))
 await pool.query(ddl)
 return {health:()=>pool.query('select 1 from sandbox_sessions limit 1'),run:async(...args)=>{
 const client=await pool.connect()
 try{
 await client.query('begin')
 const value=await operate(client,...args)
 await client.query('commit')
 return value
 }catch(e){await client.query('rollback');throw e}
 finally{client.release()}
 }}
}
export async function operate(client,token,path,sku){
 const key=digest(token)
 const q=(sql,params)=>client.query(sql,params)
 if(sku){
 const amount=scenarios.has(sku)?59900:new Map([['single',59900],['duo',99900],['advance',29970]]).get(sku)
 if(!amount)throw Error('invalid sku')
 await q('lock table sandbox_sessions in share row exclusive mode')
 await q('delete from sandbox_sessions where purge_at<=now()')
 if(Number((await q('select count(*) n from sandbox_sessions')).rows[0].n)>=2000)return {error:429}
 await q("insert into sandbox_sessions(id,ref,order_id,amount,state,expires) values($1,$2,$3,$4,'Payment Pending',$5)",[key,randomUUID(),'TEST-'+randomUUID().slice(0,13),amount,Date.now()+600000])
 if(scenarios.has(sku))await q('insert into sandbox_cases(session_id,scenario) values($1,$2)',[key,sku])
 }
 const row=(await q('select * from sandbox_sessions where id=$1 and purge_at>now() for update',[key])).rows[0]
 if(!row)return {error:401}
 let {state,ref,amount,order_id:order}=row,expires=Number(row.expires)
 const sample=(await q('select * from sandbox_cases where session_id=$1',[key])).rows[0]
 if(path==='/simulate'&&sample&&state==='Verification Pending'){
 await advanceFixture(client,row,sample.scenario,sample.outcome)
 }else if(path==='/simulate')return {error:409}
 if(state==='Payment Pending'&&expires<=Date.now())state='Payment Expired'
 if(path==='/retry'&&['Payment Failed','Payment Expired'].includes(state)){
 ref=randomUUID();expires=Date.now()+600000;state='Payment Pending'
 }else if(path==='/cancel'&&state==='Payment Pending')state='Payment Failed'
 else if(path==='/submit'&&state==='Payment Pending')state='Payment Submitted'
 else if(path==='/check'&&state==='Payment Submitted')state='Verification Pending'
 else if(!['/session','/status','/simulate'].includes(path))return {error:409}
 if(sku||row.state!==state||row.ref!==ref){
 await q('update sandbox_sessions set ref=$1,expires=$2,state=$3 where id=$4',[ref,expires,state,key])
 await q('insert into sandbox_events(session_id,ref,state) values($1,$2,$3)',[key,ref,state])
 }
 if(sample){
 const outcome=(await q('select outcome from sandbox_cases where session_id=$1',[key])).rows[0].outcome
 const history=(await q('select state from sandbox_events where session_id=$1 order by recorded_at',[key])).rows.map(r=>r.state)
 return {state:outcome||state,scenario:sample.scenario,history,ref,amount,order,expires,currency:'INR'}
 }
 return {state,ref,amount,order,expires,currency:'INR'}
}
