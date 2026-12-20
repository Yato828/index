async function bounded(promise,ms){
  let timer
  try{
    return await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('RPC timeout')),ms)
    })])
  }finally{clearTimeout(timer)}
}

// The payer signature identifies the exact signed bytes even when the HTTP reply is lost.
export async function submit(network,signed,expiry,onSent,encode){
  const bytes=signed.serialize()
  const signature=encode(signed.signature)
  if(await bounded(network.getBlockHeight(),8000)>=expiry-3)throw Error('Signature expired. Review again.')
  const broadcast=network.sendRawTransaction(bytes,{maxRetries:5,skipPreflight:false})
  onSent(signature)
  try{
    await bounded(broadcast,12000)
  }catch(error){
    if(error?.logs?.length||error?.message?.includes('Transaction simulation failed')){
      throw Error('Solana preflight rejected this transaction. Review balances and refresh.')
    }
    // An uncertain transport response is not evidence of failure. Never sign a replacement here.
  }
  const end=Date.now()+90000
  while(Date.now()<end){
    const remaining=end-Date.now()
    const result=await bounded(network.getSignatureStatuses([signature],{searchTransactionHistory:remaining<15000}),Math.min(remaining,8000)).catch(()=>null)
    const status=result?.value?.[0]
    if(['confirmed','finalized'].includes(status?.confirmationStatus)){
      if(status.err)throw Error('Transaction failed on Solana. Check the transaction details.')
      return signature
    }
    await new Promise(resolve=>setTimeout(resolve,1800))
  }
  throw Error('Confirmation pending. Check this signature before trying again.')
}
