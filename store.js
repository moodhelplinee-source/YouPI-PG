const base=new URL('.',import.meta.url).origin
const root=document.querySelector('[data-mz-sandbox]')
if(root){
 const slot='mz-synthetic-v2'
 const get=()=>sessionStorage.getItem(slot)
 async function show(path='/status'){
  root.replaceChildren()
  function add(tag,text,click){
   const e=document.createElement(tag);e.textContent=text
   if(click){e.type='button';e.onclick=click}
   root.append(e)
  }
  add('b','MOODZILLA · Test checkout')
  add('p','Synthetic orders only. No payment or shipment.')
  const options=()=>{
   add('button','Single hoodie · ₹599',()=>show('/demo/single'))
   add('button','Hoodie duo · ₹999',()=>show('/demo/duo'))
   add('button','Duo · 30% COD advance · ₹299.70',()=>show('/demo/advance'))
   add('p','Verification scenarios · ₹599 test order')
   for(const [key,label] of Object.entries({match:'Matching credit',mismatch:'Wrong amount',refund:'Full refund',late:'Late credit',dispute:'Disputed credit'}))
    add('button',label,()=>show('/demo/'+key))
  }
  if(path==='/status'&&!get())return options()
  try{
   const headers={'X-MZ-Test':'1'}
   if(path==='/status')headers.Authorization='Bearer '+get()
   const r=await fetch(base+path,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',headers})
   if(!r.ok)throw Error()
   const data=await r.json()
   if(data.token)sessionStorage.setItem(slot,data.token)
   add('h2',data.order+' · ₹'+(data.amount/100).toFixed(2))
   if(data.scenario)add('p','SIMULATION · '+data.scenario+' · No funds moved')
   if(data.history)add('p',data.history.join(' → '))
   add('p',data.state+' · Shipping inactive')
   add('button','Open test payment',()=>location.assign(base+'/checkout#'+get()))
   add('button','Refresh order',()=>show())
   add('button','New test order',()=>{sessionStorage.removeItem(slot);show()})
  }catch{
   add('p','Unable to verify this test order. No payment confirmed.')
   add('button','Start again',()=>{sessionStorage.removeItem(slot);show()})
  }
 }
 show()
}
