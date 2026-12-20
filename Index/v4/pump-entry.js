import bs58 from 'bs58'
import {submit} from '../../transaction.mjs'
import './polyfill.js'
import {PUMP_SDK,OnlinePumpSdk,bondingCurvePda,isLegacyQuoteMint,PUMP_PROGRAM_ID} from '@pump-fun/pump-sdk'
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
