import bs58 from 'bs58'
import {submit} from '../../transaction.mjs'
import './polyfill.js'
import {PUMP_SDK,OnlinePumpSdk,bondingCurvePda,isLegacyQuoteMint,PUMP_PROGRAM_ID,
  canonicalPumpPoolPdaWithQuote,ammCreatorVaultPda,AMM_GLOBAL_PDA,PUMP_AMM_PROGRAM_ID,
  PUMP_AMM_EVENT_AUTHORITY_PDA} from '@pump-fun/pump-sdk'
import {NATIVE_MINT,TOKEN_PROGRAM_ID,getAssociatedTokenAddressSync,createAssociatedTokenAccountInstruction,
  createCloseAccountInstruction} from '@solana/spl-token'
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
  // Only omission requests SOL. Never downgrade an invalid or unavailable pair.
  const quote=Object.hasOwn(options,'quoteMint')?await resolvePair(options.quoteMint):null
  if(!quote)await assertMainnet()
  const mint=Keypair.generate()
  const instruction=await PUMP_SDK.createV2Instruction({
    mint:mint.publicKey,creator,user:creator,name,symbol,uri,mayhemMode:false,holderReward:false,
    quoteMint:quote?.mint,quoteTokenProgram:quote?.quoteTokenProgram,pumpQuote:quote?.pumpQuote?.accounts
  })
  // The first remaining create_v2 account selects the quote after 16 fixed accounts.
  if(quote&&!instruction.keys[16]?.pubkey.equals(quote.mint))throw Error('Pump pair verification failed.')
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
  if(simulation.value.err)throw Error(quote?'Pair simulation failed. Check the quote mint, SOL balance and token details.':'Transaction check failed. Check your SOL balance and token details.')
  const after=simulation.value.accounts?.[0]?.lamports
  const before=await network.getBalance(creator)
  const cost=after==null?null:(before-after)/1e9
  return {mint:mint.publicKey.toBase58(),quoteMint:quote?.mint.toBase58()??null,fee:fee.value/1e9,cost,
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
