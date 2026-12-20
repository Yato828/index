// Treasury purchases are reviewed individually. No keys, auto-signing, or automatic replacements.
// Jupiter Build supplies a route. Construct setup, budget and cleanup here, never from its response.
import {solana} from './solana-bundle.js?v=3'
const {PublicKey,Connection,TransactionMessage,VersionedTransaction,TransactionInstruction,SystemProgram,
  ComputeBudgetProgram,Buffer,ata,TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID,unpackMint,unpackAccount,
  getTransferFeeConfig,createAssociatedTokenAccountIdempotentInstruction:createAta,
  createSyncNativeInstruction:sync,createCloseAccountInstruction:close,submitSigned,encodeSignature}=solana
const rpc='https://solana-rpc.publicnode.com'
const genesis='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
const native='So11111111111111111111111111111111111111112'
const spl=String(TOKEN_PROGRAM_ID)
export const jupiterProgram='JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'
const slippage=50
const assert=(ok,message='Unexpected swap route. No purchase submitted.')=>{if(!ok)throw Error(message)}
function key(value){
  const publicKey=new PublicKey(value)
  assert(String(publicKey)===value,'Invalid public key.')
  return publicKey
}
function uint(value){
  assert((typeof value==='string'||typeof value==='bigint'||Number.isSafeInteger(value))&&
    /^[1-9][0-9]{0,19}$/.test(String(value))&&BigInt(value)<(1n<<64n),'Invalid token amount.')
  return BigInt(value)
}
export function buybackLink(token){
  return 'https://jup.ag/swap/SOL-'+key(token)
}
export function buybackAccounts(treasury,token,program){
  const owner=key(treasury)
  assert(token!==native&&token!==treasury&&[spl,String(TOKEN_2022_PROGRAM_ID)].includes(program))
  return {source:String(ata(key(native),owner)),destination:String(ata(key(token),owner,false,key(program)))}
}

// Pump and Pump AMM can initialize their own per-wallet volume account on the
// first fill. Only these PDAs can consume additional, separately identified rent.
export function buybackVolumeAccounts(treasury,addresses){
  const seeds=[Buffer.from('user_volume_accumulator'),key(treasury).toBytes()]
  const programs=['6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P','pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA']
  return programs.map(program=>({
    address:String(PublicKey.findProgramAddressSync(seeds,key(program))[0]),program,space:137
  })).filter(p=>addresses.includes(p.address)&&addresses.includes(p.program))
}

// Accept only exact-input Jupiter V6 route_v2 or shared_accounts_route_v2. Check the
// actual signed instruction separately from quote JSON. Caller must also check program ID.
export function validateSwap({data,accounts,treasury,token,lamports,source,destination,program}){
  const raw=Buffer.from(data)
  const selector=raw.subarray(0,8).toString('hex')
  const shared=selector==='d19853937cfed8e9'
  const pos=shared?9:8
  assert((shared||selector==='bb64facc31c4af14')&&raw.length>=pos+31&&raw.length<=1232)
  const actual=buybackAccounts(treasury,token,program)
  assert(source===actual.source&&destination===actual.destination)
  const keys=shared?[null,treasury,source,null,null,destination,native,token,spl,program,null,jupiterProgram]
    :[treasury,source,destination,native,token,spl,program,jupiterProgram,null,jupiterProgram]
  assert(Array.isArray(accounts)&&accounts.length>keys.length&&keys.every((v,i)=>v===null||accounts[i]===v))
  const input=raw.readBigUInt64LE(pos),expected=raw.readBigUInt64LE(pos+8)
  const bps=raw.readUInt16LE(pos+16),count=raw.readUInt32LE(pos+22)
  assert(input===uint(lamports)&&bps===slippage&&raw.readUInt32LE(pos+18)===0&&count>0&&count<=16)
  const floor=expected*(10000n-BigInt(bps))/10000n
  assert(floor>0n)
  return {expectedOut:String(expected),minOut:String(floor)}
}

async function quote(treasury,token,lamports){
  const params=new URLSearchParams({inputMint:native,outputMint:token,amount:lamports,taker:treasury,
    slippageBps:String(slippage),maxAccounts:'48'})
  const res=await fetch('https://api.jup.ag/swap/v2/build?'+params,{
    signal:AbortSignal.timeout(12000),redirect:'error',cache:'no-store',credentials:'omit'})
  assert(res.ok,'No Jupiter route is available for this amount. Try again later.')
  const q=await res.json()
  assert(q.inputMint===native&&q.outputMint===token&&q.inAmount===lamports&&q.swapMode==='ExactIn'&&
    q.slippageBps===slippage&&q.swapInstruction?.programId===jupiterProgram&&q.routePlan?.length>0)
  assert(q.priceImpactPct!=null&&Math.abs(Number(q.priceImpactPct))<=.03,'Route exceeds the price impact limit or cannot be priced.')
  return q
}
function tokenAmount(address,account,owner,mint,program){
  const parsed=unpackAccount(address,account,program)
  assert(parsed.owner.equals(owner)&&parsed.mint.equals(mint)&&parsed.isInitialized&&!parsed.isFrozen&&
    !parsed.delegate&&!parsed.closeAuthority,'Unexpected treasury token account.')
  return parsed.amount
}
async function tablesFor(conn,quote){
  const tables=Object.keys(quote.addressesByLookupTableAddress??{})
  assert(tables.length<=10)
  // Resolve addresses against RPC. The aggregator cannot supply its own lookup mappings.
  return Promise.all(tables.map(async address=>{
    const table=(await conn.getAddressLookupTable(key(address))).value
    assert(table?.isActive(),'Route lookup expired. Review again.')
    return table
  }))
}
export async function prepareBuyback({treasury,token,lamports}){
  const owner=key(treasury),mint=key(token),wsol=key(native)
  lamports=String(uint(lamports))
  assert(token!==native&&treasury!==token&&PublicKey.isOnCurve(owner.toBytes()),'Invalid treasury or target mint.')
  const wallet=globalThis.GodWallet
  const checkWallet=()=>assert(wallet?.address===treasury&&globalThis.GodWallet===wallet,'Connect the treasury wallet.')
  checkWallet()
  const conn=new Connection(rpc,{commitment:'confirmed',disableRetryOnRateLimit:true,
    fetch:(url,options)=>fetch(url,{...options,signal:AbortSignal.timeout(12000)})})
  const [hash,info]=await Promise.all([conn.getGenesisHash(),conn.getAccountInfo(mint)])
  assert(hash===genesis&&info,'Expected a Solana mainnet mint.')
  const program=String(info.owner)
  const {source,destination}=buybackAccounts(treasury,token,program)
  const src=key(source),dst=key(destination)
  const details=unpackMint(mint,info,info.owner)
  assert(details.isInitialized&&!getTransferFeeConfig(details),'Unsupported transfer fee or uninitialized mint.')
  const expiresAt=Date.now()+60000
  const q=await quote(treasury,token,lamports)
  const ix=q.swapInstruction
  const data=Buffer.from(ix.data,'base64')
  const accounts=ix.accounts.map(a=>a.pubkey)
  const {expectedOut,minOut}=validateSwap({data,accounts,treasury,token,lamports,source,destination,program})
  const threshold=uint(q.otherAmountThreshold)
  assert(expectedOut===q.outAmount&&threshold>=BigInt(minOut)&&threshold<=BigInt(minOut)+1n)
  const keys=ix.accounts.map(({pubkey,isWritable,isSigner})=>{
    assert(typeof isWritable==='boolean'&&typeof isSigner==='boolean'&&(!isSigner||pubkey===treasury))
    return {pubkey:key(pubkey),isWritable,isSigner}
  })
  assert(keys.some(k=>k.isSigner)&&[src,dst].every(a=>keys.some(k=>k.isWritable&&a.equals(k.pubkey))))
  const [tables,block]=await Promise.all([tablesFor(conn,q),conn.getLatestBlockhash()])
  const instructions=[
    ComputeBudgetProgram.setComputeUnitLimit({units:1400000}),
    ComputeBudgetProgram.setComputeUnitPrice({microLamports:5000}),
    createAta(owner,src,owner,wsol),
    SystemProgram.transfer({fromPubkey:owner,toPubkey:src,lamports:BigInt(lamports)}),
    sync(src),createAta(owner,dst,owner,mint,info.owner),
    new TransactionInstruction({programId:key(jupiterProgram),keys,data}),
    close(src,owner,owner)
  ]
  const message=new TransactionMessage({payerKey:owner,recentBlockhash:block.blockhash,instructions}).compileToV0Message(tables)
  const tx=new VersionedTransaction(message),review=Buffer.from(message.serialize())
  assert(tx.signatures.length===1&&tx.serialize().length<=1232,'Route is too large. Please review another route.')
  const others=[...new Set(ix.accounts.filter(a=>a.isWritable&&![source,destination,treasury].includes(a.pubkey)).map(a=>a.pubkey))]
  const volumes=buybackVolumeAccounts(treasury,accounts).filter(p=>others.includes(p.address))
  const addresses=[treasury,source,destination,...volumes.map(p=>p.address)]
  const [fee,rows,simulation]=await Promise.all([
    conn.getFeeForMessage(message),
    conn.getMultipleAccountsInfo([owner,src,dst,...others.map(key)]),
    conn.simulateTransaction(tx,{sigVerify:false,accounts:{encoding:'base64',addresses}})
  ])
  const [payer,wrapped,existing,...rest]=rows
  assert(payer?.owner.equals(SystemProgram.programId)&&Number.isSafeInteger(payer.lamports),'Check the treasury balance.')
  assert(!wrapped,'Use a dedicated SOL treasury without a wrapped SOL account.')
  assert(!rest.some(a=>a&&(a.owner.equals(TOKEN_PROGRAM_ID)||a.owner.equals(TOKEN_2022_PROGRAM_ID))&&
    a.data.length>=165&&new PublicKey(a.data.subarray(32,64)).equals(owner)),'Additional treasury token accounts are not allowed.')
  assert(Number.isSafeInteger(fee.value)&&fee.value>0&&fee.value<=20000,'Fee estimate unavailable.')
  assert(simulation.value.err===null&&simulation.value.accounts?.length===addresses.length,'Route simulation failed. Check SOL, rent and liquidity.')
  const [after,closed,output]=simulation.value.accounts
  assert(!closed&&output&&output.owner===program&&Number.isSafeInteger(after?.lamports)&&Number.isSafeInteger(output.lamports))
  const beforeTokens=existing?tokenAmount(dst,existing,owner,mint,info.owner):0n
  const afterTokens=tokenAmount(dst,{...output,owner:info.owner,data:Buffer.from(output.data[0],'base64')},owner,mint,info.owner)
  assert(afterTokens-beforeTokens>=BigInt(minOut),'Output below minimum.')
  let rentLamports=existing?0:output.lamports
  for(const [i,{address,program,space}] of volumes.entries()){
    const pre=rest[others.indexOf(address)],post=simulation.value.accounts[i+3]
    if(!post&&!pre)continue
    if(pre){
      assert(post?.owner===program&&pre.owner.equals(key(program))&&post.lamports===pre.lamports,'Unexpected change to Pump account rent.')
      continue
    }
    const raw=Buffer.from(post.data[0],'base64')
    assert(post.owner===program&&!post.executable&&raw.length===space&&raw.subarray(0,8).toString('hex')==='56ff700e66359afa'&&
      new PublicKey(raw.subarray(8,40)).equals(owner)&&Number.isSafeInteger(post.lamports)&&post.lamports>0&&
      post.lamports===await conn.getMinimumBalanceForRentExemption(space),'Unexpected Pump account or rent.')
    rentLamports+=post.lamports
  }
  assert(rentLamports<=5000000&&BigInt(payer.lamports-after.lamports)===BigInt(lamports)+BigInt(fee.value+rentLamports),
    'Unexpected SOL debit or extra account rent. Purchase blocked.')
  const guard=()=>{
    checkWallet()
    assert(Date.now()<expiresAt,'Quote expired. Review again.')
  }
  guard()
  let used=false
  return Object.freeze({
    treasury,token,lamports,expectedOut,minOut,decimals:details.decimals,feeLamports:String(fee.value),
    rentLamports:String(rentLamports),expiresAt,slippageBps:slippage,priceImpactPct:q.priceImpactPct,
    route:q.routePlan.map(r=>String(r.swapInfo.label).slice(0,42)).join(' → '),
    async send(onSent=()=>{},beforeBroadcast){
      guard()
      assert(!used,'Already reviewed. Check the original transaction.')
      used=true
      const signed=VersionedTransaction.deserialize(await wallet.sign(tx,treasury))
      guard()
      const signature=signed.signatures[0]
      const verifier=await crypto.subtle.importKey('raw',owner.toBytes(),{name:'Ed25519'},false,['verify'])
      assert(signed.signatures.length===1&&review.equals(Buffer.from(signed.message.serialize()))&&
        await crypto.subtle.verify('Ed25519',verifier,signature,review),'Invalid signature or modified swap.')
      assert(await conn.getBlockHeight()<block.lastValidBlockHeight-10,'Blockhash expired. Review again.')
      guard()
      if(beforeBroadcast)await beforeBroadcast(encodeSignature(signature),block.lastValidBlockHeight)
      guard()
      return submitSigned(conn,{signature,serialize:()=>signed.serialize()},block.lastValidBlockHeight,onSent)
    }
  })
}
