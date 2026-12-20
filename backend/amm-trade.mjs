// Pump SDK 4.3.1, swap/pda.ts and idl/pump_amm.json. Only migrated,
// token-quoted canonical pools are eligible. No extra RPC is needed.
import {solana} from '../site/solana-bundle.js?v=3'
const {PublicKey,decodeSignature,encodeSignature}=solana
const pump=new PublicKey('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P')
const amm=new PublicKey('pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA')
const program=amm.toBase58()
const pda=(id,...seeds)=>PublicKey.findProgramAddressSync(seeds,id)[0]
const authority=pda(amm,Buffer.from('__event_authority')).toBase58()
const globalConfig=pda(amm,Buffer.from('global_config')).toBase58()

export function rewardPool(token,mint){
  const base=new PublicKey(token).toBuffer(),quote=new PublicKey(mint).toBuffer()
  const owner=pda(pump,Buffer.from('pool-authority'),base)
  return pda(amm,Buffer.from('pool'),Buffer.alloc(2),owner.toBuffer(),base,quote).toBase58()
}

// A routed trade may be invoked via CPI. Bind the event to its immediate
// caller, never to a different swap earlier in the same transaction.
function caller(message,group,index,height){
  if(height===2)return message.instructions[group.index]
  for(let i=index-1;i>=0;i--){
    const ix=group.instructions[i]
    if(!Number.isInteger(ix.stackHeight)||ix.stackHeight<height-1)return
    if(ix.stackHeight===height-1)return ix
  }
}

export function readAmmEvent(message,group,index,entry){
  const ix=group.instructions[index]
  // Anchor's event CPI requires the AMM's event-authority PDA to sign.
  if(ix.programId!==program||ix.accounts?.length!==1||ix.accounts[0]!==authority||
    !Number.isInteger(ix.stackHeight)||ix.stackHeight<2||
    typeof ix.data!=='string'||ix.data.length>800)return null
  const swap=caller(message,group,index,ix.stackHeight),a=swap?.accounts
  if(swap?.programId!==program||!Array.isArray(a)||a[2]!==globalConfig||
    a[3]!==entry.token||a[4]!==entry.mint||a[15]!==authority||a[16]!==program||
    !message.accountKeys.some(k=>k.signer&&k.pubkey===a[1])||
    typeof swap.data!=='string'||swap.data.length>34)return null
  let args,data
  try{
    args=Buffer.from(decodeSignature(swap.data))
    data=Buffer.from(decodeSignature(ix.data))
  }catch{return null}
  const method=args.toString('hex',0,8)
  const buy=method==='b817ee6167c5d33d'||method==='c2ab1c46684d5b2f' // buy_v2, buy_exact_quote_in_v2
  if(args.length!==24||!buy&&method!=='5df6823ce7e940b2')return null // sell_v2
  // Anchor event prefix plus BuyEvent / SellEvent. The sole variable field
  // in BuyEvent is the Borsh string ix_name at offset 409.
  if(data.toString('hex',0,16)!==(buy?'e445a52e51cb9a1d67f4521f2cf57777':'e445a52e51cb9a1d3e2f370aa503dc2a'))return null
  if(buy?data.length<502||data.length!==502+data.readUInt32LE(409):data.length!==457)return null
  const key=at=>encodeSignature(data.subarray(at,at+32))
  const fee=data.readBigUInt64LE(360) // coin_creator_fee, in quote base units
  if(!fee||!data.readBigUInt64LE(24)||!data.readBigUInt64LE(72)||
    key(128)!==a[0]||key(160)!==a[1]||key(192)!==a[5]||key(224)!==a[6]||
    key(320)!==entry.creator||a[0]!==rewardPool(entry.token,entry.mint))return null
  return {token:a[3],quote:a[4],creator:entry.creator,trader:a[1],fee:fee.toString()}
}
