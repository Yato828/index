import bs58 from 'bs58'
import {submit} from '../../transaction.mjs'
import './polyfill.js'
import {PUMP_SDK,OnlinePumpSdk,bondingCurvePda,isLegacyQuoteMint,PUMP_PROGRAM_ID,
  canonicalPumpPoolPdaWithQuote,ammCreatorVaultPda,AMM_GLOBAL_PDA,PUMP_AMM_PROGRAM_ID,
  PUMP_AMM_EVENT_AUTHORITY_PDA,pumpPoolAuthorityPda,CANONICAL_POOL_INDEX} from '@pump-fun/pump-sdk'
import {NATIVE_MINT,TOKEN_PROGRAM_ID,getAssociatedTokenAddressSync,createAssociatedTokenAccountInstruction,
  createCloseAccountInstruction,TOKEN_2022_PROGRAM_ID,unpackAccount,unpackMint} from '@solana/spl-token'
import {Connection,PublicKey,Transaction,Keypair,PACKET_DATA_SIZE,SIGNATURE_LENGTH_IN_BYTES} from '@solana/web3.js'

// PublicNode supports browser HTTP RPC from GitHub Pages.
const network=new Connection('https://solana-rpc.publicnode.com','confirmed')
const pump=new OnlinePumpSdk(network)
const mainnetGenesis='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
let clusterCheck
async function assertMainnet(){
  clusterCheck??=network.getGenesisHash().then(hash=>{
    if(hash!==mainnetGenesis)throw Error('Expected Solana mainnet. Please try again later.')
  }).catch(error=>{clusterCheck=undefined;throw error})
  await clusterCheck
}

function mintKey(value){
  if(typeof value!=='string'||!value)throw Error('A Solana mint address is required.')
  const key=new PublicKey(value)
  // Pump treats both the zero key and wrapped SOL as a request for the SOL path.
  if(isLegacyQuoteMint(key))throw Error('A Pump token mint is required for this pair.')
  return key
}

async function readCurve(mint){
  await assertMainnet()
  const account=await network.getAccountInfo(bondingCurvePda(mint))
  if(!account||!account.owner.equals(PUMP_PROGRAM_ID)||account.executable)return null
  return PUMP_SDK.decodeBondingCurve(account)
}

export async function inspectPair(mint,quoteMint){
  const base=mintKey(mint),quote=mintKey(quoteMint)
  const curve=base.equals(quote)?null:await readCurve(base)
  if(!curve)return {matched:false,complete:false,creator:''}
  return {
    matched:curve.quoteMint.equals(quote),
    complete:curve.complete,
    creator:curve.creator.toBase58()
  }
}

function readMint(address,info){
  if(!info||info.executable||![TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID].some(p=>p.equals(info.owner)))return
  const mint=unpackMint(address,info,info.owner)
  if(mint.isInitialized)return {...mint,program:info.owner}
}

function readVault(address,info,mint,pool){
  if(!info||info.executable||!mint.program.equals(info.owner))return
  const vault=unpackAccount(address,info,mint.program)
  if(vault.isInitialized&&!vault.isFrozen&&vault.mint.equals(mint.address)&&vault.owner.equals(pool))return vault.amount
}

// Read the AMM and both canonical ATAs at the same slot. The SDK uses
// different quote balances for liquidity and pricing on v2 pools.
function verifiedPool({base,quote,keys},[info,baseInfo,quoteInfo]){
  const [pool,baseAta,quoteAta]=keys
  if(!info||info.executable||!info.owner.equals(PUMP_AMM_PROGRAM_ID)||info.data.length<211)return
  const amm=PUMP_SDK.offlinePumpAmmProgram
  // Older accounts omit trailing fields (including the two fee buckets).
  const data=Buffer.alloc(Math.max(info.data.length,amm.account.pool.size))
  data.set(info.data)
  const state=amm.coder.accounts.decode('pool',data)
  if(state.index!==CANONICAL_POOL_INDEX||!state.creator.equals(pumpPoolAuthorityPda(base.address))||
    !state.baseMint.equals(base.address)||!state.quoteMint.equals(quote.address)||
    !state.poolBaseTokenAccount.equals(baseAta)||!state.poolQuoteTokenAccount.equals(quoteAta))return
  const tokens=readVault(baseAta,baseInfo,base,pool),balance=readVault(quoteAta,quoteInfo,quote,pool)
  if(!tokens||!balance)return
  const liquid=balance-BigInt(state.creatorFees.toString())-BigInt(state.protocolFees.toString())
  const effective=balance+BigInt(state.virtualQuoteReserves.toString())
  if(liquid<=0n||effective<=0n)return
  const tokenReserve=Number(tokens)/10**base.decimals,memaqReserve=Number(liquid)/10**quote.decimals
  const priceInMemaq=Number(effective)/10**quote.decimals/tokenReserve
  return {venue:'PumpSwap',address:String(pool),token:String(base.address),quote:String(quote.address),
    tokenReserve,memaqReserve,priceInMemaq}
}

// Up to one registry page. The API supplies its own mainnet RPC transport
// without ever embedding its URL or credentials in a browser response.
export async function inspectPairs(tokens,quoteMint,rpc){
  const quoteKey=mintKey(quoteMint)
  if(!tokens.length||tokens.length>100||tokens.includes(quoteMint))throw Error('Invalid registry page')
  const bases=tokens.map(mintKey)
  if(!rpc)await assertMainnet()
  else if(await rpc('getGenesisHash',[])!==mainnetGenesis)throw Error('Expected Solana mainnet')
  async function accounts(keys){
    if(!rpc)return network.getMultipleAccountsInfo(keys)
    const {value}=await rpc('getMultipleAccounts',[keys.map(String),{commitment:'confirmed',encoding:'base64'}])
    if(!Array.isArray(value)||value.length!==keys.length)throw Error('Incomplete account data')
    return value.map(a=>{
      if(!a)return null
      if(a.data?.[1]!=='base64')throw Error('Invalid account encoding')
      return {...a,owner:new PublicKey(a.owner),data:Buffer.from(a.data[0],'base64')}
    })
  }
  const curves=await accounts(bases.map(base=>bondingCurvePda(base)))
  const results=curves.map((info,i)=>{
    if(!info||info.executable||!info.owner.equals(PUMP_PROGRAM_ID))return {matched:false}
    const curve=PUMP_SDK.decodeBondingCurve(info)
    return {matched:curve.quoteMint.equals(quoteKey),creator:String(curve.creator),complete:curve.complete,base:bases[i]}
  })
  const complete=results.filter(pair=>pair.matched&&pair.complete)
  // A completed curve is not proof of migration or funded vaults.
  // Chunking keeps every RPC request within the 100-account limit.
  const groups=[]
  for(let i=0;i<complete.length;i+=33)groups.push(complete.slice(i,i+33))
  await Promise.all(groups.map(async group=>{
    try{
      const [q,...assets]=await accounts([quoteKey,...group.map(r=>r.base)])
      const quote=readMint(quoteKey,q)
      if(!quote)throw Error('Missing quote mint')
      const candidates=group.map((row,i)=>{
        const base=readMint(row.base,assets[i])
        if(!base)throw Error('Missing base mint')
        const pool=canonicalPumpPoolPdaWithQuote(base.address,quoteKey)
        const ata=mint=>getAssociatedTokenAddressSync(mint.address,pool,true,mint.program)
        return {row,base,quote,keys:[pool,ata(base),ata(quote)]}
      })
      const snapshot=await accounts(candidates.flatMap(v=>v.keys))
      candidates.forEach((candidate,i)=>{
        try{candidate.row.pool=verifiedPool(candidate,snapshot.slice(3*i,3*i+3))}
        catch{candidate.row.partial=true}
      })
    }catch{for(const row of group)row.partial=true}
  }))
  return results.map(({base,...result})=>result)
}

async function resolvePair(mint){
  const key=mintKey(mint)
  await assertMainnet()
  // Resolves the SPL program, depth gate and any migrated PumpSwap pools and vaults.
  const quote=await pump.resolveQuoteMint(key)
  if(!quote.mint.equals(key)||quote.source==='sol')throw Error('Unexpected Pump quote mint.')
  if(quote.source==='pumpCoin'){
    if(!quote.pumpQuote?.accounts)throw Error('Missing Pump quote accounts.')
  }else if(!await readCurve(key)){
    // A Pump coin can also be explicitly listed. Refuse unrelated listed assets.
    throw Error('The configured quote mint is not a Pump coin.')
  }
  return quote
}

export async function checkQuote(mint){
  const quote=await resolvePair(mint)
  return {ready:true,mint:quote.mint.toBase58(),source:quote.source}
}

export async function prepare(options){
  const {address,name,symbol,uri}=options
  const creator=new PublicKey(address)
  // A missing quote must never silently create a SOL-quoted mint.
  const quote=await resolvePair(options.quoteMint)
  const mint=Keypair.generate()
  const instruction=await PUMP_SDK.createV2Instruction({
    mint:mint.publicKey,creator,user:creator,name,symbol,uri,mayhemMode:false,holderReward:false,
    quoteMint:quote.mint,quoteTokenProgram:quote.quoteTokenProgram,pumpQuote:quote.pumpQuote?.accounts
  })
  // The first remaining create_v2 account selects the quote after 16 fixed accounts.
  if(!instruction.keys[16]?.pubkey.equals(quote.mint))throw Error('Pump pair verification failed.')
  const {blockhash,lastValidBlockHeight}=await network.getLatestBlockhash()
  const tx=new Transaction({feePayer:creator,blockhash,lastValidBlockHeight}).add(instruction)
  // A deep chain of migrated tokens can exceed the wallet's legacy packet limit.
  const message=tx.serializeMessage()
  // One compact signature count byte, then a signature for the mint and the creator.
  if(message.length+1+2*SIGNATURE_LENGTH_IN_BYTES>PACKET_DATA_SIZE)throw Error('This pair exceeds the Solana transaction size limit. Try a shorter metadata URI.')
  tx.partialSign(mint)
  const fee=await network.getFeeForMessage(tx.compileMessage())
  if(fee.value===null)throw Error('Blockhash expired. Try again.')
  const simulation=await network.simulateTransaction(Transaction.from(tx.serialize({requireAllSignatures:false})),undefined,[creator])
  if(simulation.value.err)throw Error('Pair simulation failed. Check the quote mint, SOL balance and token details.')
  const after=simulation.value.accounts?.[0]?.lamports
  const before=await network.getBalance(creator)
  const cost=after==null?null:(before-after)/1e9
  return {mint:mint.publicKey.toBase58(),quoteMint:quote.mint.toBase58(),fee:fee.value/1e9,cost,
    async send(sign,onSent){
      if(await network.getBlockHeight()>=lastValidBlockHeight-8)throw Error('Transaction expired. Please start again.')
      const signed=Transaction.from(await sign(tx))
      if(!message.equals(signed.serializeMessage())||!signed.verifySignatures())throw Error('Invalid signatures or modified transaction.')
      return submit(network,signed,lastValidBlockHeight,onSent,bs58.encode)
    }}
}

// The event CPI is signed by Pump's event authority. An arbitrary program
// logging a copied TradeEvent cannot count toward a project's fee weight.
import {PUMP_EVENT_AUTHORITY_PDA} from '@pump-fun/pump-sdk'
export function rewardCurve(token){return bondingCurvePda(new PublicKey(token)).toBase58()}
export function readFeeEvent(ix){
  if(ix.programId!==PUMP_PROGRAM_ID.toBase58()||ix.accounts?.[0]!==PUMP_EVENT_AUTHORITY_PDA.toBase58()
      ||typeof ix.data!=='string'||ix.data.length>6000)return null
  const data=bs58.decode(ix.data)
  if(data.subarray(0,16).toString('hex')!=='e445a52e51cb9a1dbddb7fd34ee661ee')return null
  const decoded=PUMP_SDK.offlinePumpProgram.coder.events.decode(data.subarray(8).toString('base64'))
  if(decoded?.name!=='tradeEvent')throw Error('Cannot decode Pump trade')
  const d=decoded.data
  if(d.creatorFee.isZero()||d.tokenAmount.isZero()||d.quoteAmount.isZero())return null
  return {token:String(d.mint),quote:String(d.quoteMint),creator:String(d.creator),trader:String(d.user),fee:String(d.creatorFee)}
}

// Only a mint-specific SOL sweep is eligible. A creator vault can otherwise
// contain fees from several unrelated tokens. No key is held by the API.
export async function collectMainFees({creator,mint,sign,onSent,beforeBroadcast}){
  await assertMainnet()
  const owner=new PublicKey(creator),base=mintKey(mint),native=new PublicKey('So11111111111111111111111111111111111111112')
  const curve=await readCurve(base)
  if(!curve?.creator.equals(owner)||!isLegacyQuoteMint(curve.quoteMint))
    throw Error('Expected a SOL Pump curve owned by the configured creator.')
  if(!curve.creatorFee||curve.creatorFee.isZero())throw Error("No mint-specific SOL creator fees to sweep.")
  const sweep=await PUMP_SDK.sweepCreatorFeeInstruction({payer:owner,mint:base,creator:owner,quoteMint:native})
  const collect=await PUMP_SDK.offlinePumpProgram.methods.collectCreatorFee().accountsPartial({creator:owner}).instruction()
  return sendCollection(owner,[sweep,collect],sign,onSent,beforeBroadcast)
}

export function rewardPool(mint){
  return String(canonicalPumpPoolPdaWithQuote(mintKey(mint),NATIVE_MINT))
}
export function rewardPoolAccounts(mint,creator){
  const pool=new PublicKey(rewardPool(mint)),owner=new PublicKey(creator)
  const vault=ammCreatorVaultPda(owner)
  const quote=authority=>String(getAssociatedTokenAddressSync(NATIVE_MINT,authority,true))
  return {pool:String(pool),poolQuote:quote(pool),vault:String(vault),vaultQuote:quote(vault),
    ownerQuote:quote(owner),program:String(PUMP_AMM_PROGRAM_ID),authority:String(PUMP_AMM_EVENT_AUTHORITY_PDA),
    global:String(AMM_GLOBAL_PDA)}
}

// After graduation the canonical WSOL pool keeps its own creator-fee bucket.
// The mint-specific sweep must precede collection from the shared creator vault.
export async function collectPoolFees({creator,mint,sign,onSent,beforeBroadcast}){
  await assertMainnet()
  const owner=new PublicKey(creator),base=mintKey(mint)
  const accounts=rewardPoolAccounts(mint,creator),ata=new PublicKey(accounts.ownerQuote)
  const [info,existing]=await network.getMultipleAccountsInfo([new PublicKey(accounts.pool),ata])
  if(existing)throw Error('Creator already has a wrapped SOL account. This operation only closes a new temporary account.')
  if(!info?.owner.equals(PUMP_AMM_PROGRAM_ID)||info.executable)throw Error('No canonical PumpSwap SOL pool for this mint.')
  const amm=PUMP_SDK.offlinePumpAmmProgram
  const state=amm.coder.accounts.decode('pool',info.data)
  if(!state.coinCreator.equals(owner)||!state.baseMint.equals(base)||!state.quoteMint.equals(NATIVE_MINT)||
    String(state.poolQuoteTokenAccount)!==accounts.poolQuote)throw Error('Pool creator or mint does not match.')
  if(!state.creatorFees||state.creatorFees.isZero())throw Error('No mint-specific PumpSwap creator fees to sweep.')
  const sweep=await PUMP_SDK.sweepPoolCreatorFeeInstruction({payer:owner,mint:base,coinCreator:owner,quoteMint:NATIVE_MINT})
  const collect=await amm.methods.collectCoinCreatorFee().accountsPartial({
    coinCreator:owner,coinCreatorTokenAccount:ata,quoteMint:NATIVE_MINT,quoteTokenProgram:TOKEN_PROGRAM_ID
  }).instruction()
  return sendCollection(owner,[
    // An account created while the signer is reviewing must never be closed.
    createAssociatedTokenAccountInstruction(owner,ata,owner,NATIVE_MINT),
    sweep,collect,createCloseAccountInstruction(ata,owner,owner)
  ],sign,onSent,beforeBroadcast)
}

async function sendCollection(owner,instructions,sign,onSent,beforeBroadcast){
  const block=await network.getLatestBlockhash()
  const tx=new Transaction({feePayer:owner,...block}).add(...instructions)
  const message=tx.serializeMessage()
  const sim=await network.simulateTransaction(Transaction.from(tx.serialize({requireAllSignatures:false})))
  if(sim.value.err)throw Error('Pump sweep unavailable. Check creator, SOL balance and accrued fees.')
  const signed=Transaction.from(await sign(tx))
  if(!message.equals(signed.serializeMessage())||!signed.verifySignatures())throw Error('Invalid sweep signature or modified message.')
  await beforeBroadcast?.(bs58.encode(signed.signature),block.lastValidBlockHeight)
  return submit(network,signed,block.lastValidBlockHeight,onSent,bs58.encode)
}
