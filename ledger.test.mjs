import test from 'node:test'
import assert from 'node:assert/strict'
import {ledger} from './ledger.mjs'
import {createHmac,randomBytes,randomUUID} from 'node:crypto'
import {backup} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
const key=randomBytes(32)
function fixture(){
 const l=ledger(),s=l.start()
 function post(data={},bad=false){
 const body=JSON.stringify({...s,time:Date.now(),kind:'credit',merchant:'TEST',tx:'tx',id:'one',...data})
 return l.reconcile(body,bad?'0'.repeat(64):createHmac('sha256',key).update(body).digest('hex'),key)
 }
 return {l,s,post}
}
test('signature, timestamp, merchant, replay and transaction uniqueness',()=>{
 const {l,s,post}=fixture()
 assert.throws(()=>post({},true));assert.throws(()=>post({time:1}));assert.throws(()=>post({merchant:'wrong'}))
 assert.throws(()=>l.action(s.ref,'credit'))
 assert.equal(post().state,'Payment Verified');assert.throws(()=>post());assert.equal(post({...l.start(),tx:'tx',id:'two'}).review,1)
})
test('customer claims and duplicate UTR',()=>{
 const {l,s}=fixture()
 l.action(s.ref,'submit','123456789012')
 assert.throws(()=>l.action(l.start().ref,'submit','123456789012'))
 assert.equal(l.action(s.ref,'check').state,'Verification Pending')
})
test('ambiguous credit held',()=>{
 for(const v of [{amount:1},{currency:'USD'},{order:'other'}]){
 const {post}=fixture();assert.equal(post(v).review,1);assert.throws(()=>post({id:'two'}))}
})
test('expiry and late credit',()=>{
 const {l,s,post}=fixture();l.db.exec('update sessions set expires=0')
 assert.equal(l.get(s.ref).state,'Payment Expired');assert.equal(post().review,1)
})
test('refund lifecycle and dispute',()=>{
 const {post}=fixture();post()
 assert.equal(post({id:'2',kind:'refund'}).state,'Refund Pending')
 assert.equal(post({id:'3',kind:'returned'}).state,'Refunded')
 assert.equal(post({id:'4',kind:'dispute'}).review,1)
})
test('database unavailable, reopen and restore',async()=>{
 const d=mkdtempSync('/tmp/mz-'),p=d+'/db',l=ledger(p),s=l.start()
 await backup(l.db,p+'copy');l.db.close();assert.throws(()=>l.get(s.ref))
 for(const name of [p,p+'copy']){const x=ledger(name);assert.deepEqual(x.get(s.ref),s);x.db.close()}
 rmSync(d,{recursive:true})
})
import './pg-check.mjs'
