// Offline preparation only. No network, secrets or checkout imports.
// Use only with a trusted server order and independently verified merchant profile.
export async function prepareQR(profile, order, sign) {
 if(profile?.dynamicQrApproved!==true || profile?.verifiedDisplayName!=='MOODZILLA')
   throw Error('Verify Paytm eligibility and business name first')
 const {mid,posId}=profile
 const {orderId,amountPaise,currency}=order
 if(![mid,posId,orderId].every(v=>typeof v==='string' && /^[a-zA-Z0-9_-]{1,50}$/.test(v))
    || currency!=='INR'||!Number.isSafeInteger(amountPaise)||amountPaise<=0)throw Error('Invalid order or merchant')
 const amount=String(BigInt(amountPaise)/100n)+'.'+String(amountPaise%100).padStart(2,'0')
 const body={mid,orderId,amount,businessType:'UPI_QR_CODE',posId}
 const signature=await sign(JSON.stringify(body))
 if(typeof signature!=='string'||!signature.trim())throw Error('Signature required')
 return {head:{channelId:'WEB',signature},body}
}
// Preserve provider data exactly. Caller must authenticate and bind the response first.
export function renderPayload(qrData,render){
 if(typeof qrData!=='string'||!qrData.trim()) throw Error('Missing provider QR')
 return render(qrData)
}

