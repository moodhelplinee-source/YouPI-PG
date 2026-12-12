import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareQR,renderPayload} from './paytm.mjs'
const p={dynamicQrApproved:true,verifiedDisplayName:'MOODZILLA',mid:'TEST',posId:'TEST1'}
const o={orderId:'TEST2',amountPaise:59900,currency:'INR'}
test('require verified name and eligibility',async()=>{
 for(const patch of [{verifiedDisplayName:'Other'},{dynamicQrApproved:false},{posId:''}])await assert.rejects(prepareQR({...p,...patch},o,()=> 'stub'))
})
test('reject amount errors and empty signature',async()=>{
 for(const amountPaise of [0,-1,1.1,'599'])await assert.rejects(prepareQR(p,{...o,amountPaise},()=> 'stub'))
 await assert.rejects(prepareQR(p,o,()=> ''))
})
test('sign exact body and preserve QR',async()=>{
 let raw
 const r=await prepareQR(p,o,s=>{raw=s;return 'stub'})
 assert.equal(raw,JSON.stringify(r.body));assert.equal(r.body.amount,'599.00')
 assert.equal(renderPayload('TEST:unaltered',x=>x),'TEST:unaltered')
})

