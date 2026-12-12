const linked=location.pathname==='/checkout'
if(linked&&/^#[0-9a-f]{64}$/.test(location.hash)){
 sessionStorage.setItem('mz-synthetic-v2',location.hash.slice(1))
 history.replaceState(null,'','/checkout')
}
if(linked){
 const link=document.createElement('a')
 link.href='/store';link.textContent='View test order'
 document.querySelector('article').after(link)
}
let interval
const el=id=>document.getElementById(id)
async function render(path='/session'){
 clearInterval(interval)
 el('actions').replaceChildren()
 el('qr').hidden=true
 el('timer').textContent=''
 const button=(label,url)=>{const b=document.createElement('button');b.textContent=label;b.onclick=()=>render(url);el('actions').append(b)}
 try{
 const response=await fetch(path,{method:'POST',headers:{'X-MZ-Test':'1',...(linked?{Authorization:'Bearer '+sessionStorage.getItem('mz-synthetic-v2')}:{})}})
 if(!response.ok)throw Error()
 const s=await response.json()
 el('amount').textContent='₹'+(s.amount/100).toFixed(2)
 el('order').textContent=s.order
 el('statusText').textContent=(s.scenario?'Test · ':'')+s.state
 el('info').textContent='Simulation only. No money moved.'
 if(s.state==='Payment Pending'){
 const c=el('qr'),ctx=c.getContext('2d')
 c.hidden=false;c.width=c.height=(s.matrix.length+8)*8
 ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#21182e'
 s.matrix.forEach((row,y)=>row.forEach((v,x)=>{if(v)ctx.fillRect((x+4)*8,(y+4)*8,8,8)}))
 interval=setInterval(()=>{const t=Math.ceil((s.expires-Date.now())/1000);if(t<=0)return render();el('timer').textContent='Expires in '+Math.floor(t/60)+':'+String(t%60).padStart(2,'0')},500)
 el('info').textContent='Test QR only. Google Pay, PhonePe, Paytm and other UPI apps are disabled.'
 button('Simulate submission','/submit');button('Cancel','/cancel')
 }else if(s.state==='Payment Submitted')button('Check verification','/check')
 else if(['Payment Failed','Payment Expired'].includes(s.state))button('Retry test','/retry')
 else if(s.scenario){
 el('info').textContent='Simulation only. No money moved. '+s.history.join(' → ')
 if(s.state==='Verification Pending')button('Run signed test record','/simulate')
 else if(s.scenario==='refund'&&s.state==='Payment Verified')button('Simulate refund request','/simulate')
 else if(s.state==='Refund Pending')button('Run test refund record','/simulate')
 else if(s.scenario==='dispute'&&s.state==='Payment Verified')button('Simulate dispute','/simulate')
 else if(['Review Required','Dispute Review'].includes(s.state))el('info').textContent+=' · Held for review. Shipping inactive.'
 }
 else if(s.state==='Verification Pending'){el('info').textContent='Awaiting independent verification. This test cannot confirm an order.';button('Refresh status','/session')}
 }catch{el('statusText').textContent='Test session unavailable';button('Reload','/session')}
}
render()
