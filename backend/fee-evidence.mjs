import {validMint} from '../site/pools.mjs'

// Pump SDK 4.3.1, SOL v3 bonding-curve and WSOL v2 AMM fees. A creator vault can contain
// proceeds from many mints. Only a mint-specific sweep proves attribution.
const mainnet='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
const pump='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
const amm='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'
const spl='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const ata='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
const global='4wTV1YmiEkRvAtNtsSGPtUrqRYQMe5SKy2uB4Jjaxnjf'
const authority='Ce6TQqeHC9p8KetsN6JsjHK7UTZk7nasjjnr7XxXp9F1'
const sol='So11111111111111111111111111111111111111112'
const system='11111111111111111111111111111111'
const compute='ComputeBudget111111111111111111111111111111'
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const sweepTag='6WnrsKuUXDK',collectTag='4MsYv8onxfd'

function check(ok,message='Invalid fee evidence',code=400){
  if(!ok)throw Object.assign(Error(message),{code})
}

function decode(value,size){
  check(typeof value==='string'&&value.length>=size&&value.length<=Math.ceil(size*1.37))
  let n=0n
  for(const c of value){
    const i=alphabet.indexOf(c)
    check(i>=0)
    n=n*58n+BigInt(i)
  }
  const hex=n.toString(16)
  check(n>0n&&Math.ceil(hex.length/2)+value.match(/^1*/)[0].length===size)
  return Buffer.from(hex.padStart(size*2,'0'),'hex')
}

export async function assertMainnet(chain){
  check(await chain('getGenesisHash',[])===mainnet,'Expected Solana mainnet')
}

export async function finalizedReceipt(chain,signature,payer){
  decode(signature,64)
  const tx=await chain('getTransaction',[signature,{
    encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:1
  }])
  check(tx,'Transaction not finalized or unavailable',409)
  const {meta,transaction,slot,blockTime}=tx
  check(meta?.err===null&&Number.isSafeInteger(slot)&&slot>0&&Number.isSafeInteger(blockTime)&&blockTime>0)
  const keys=transaction?.message?.accountKeys,ix=transaction?.message?.instructions
  check(transaction?.signatures?.length===1&&transaction.signatures[0]===signature&&
    keys?.[0]?.pubkey===payer&&keys[0].signer===true&&keys[0].writable===true&&Array.isArray(ix),
    'Expected the configured wallet to sign and pay for this transaction')
  function change(address){
    const i=keys.findIndex(k=>k.pubkey===address)
    const before=meta.preBalances?.[i],after=meta.postBalances?.[i]
    check(keys[i]?.writable===true&&Number.isSafeInteger(before)&&before>=0&&Number.isSafeInteger(after)&&after>=0)
    return after-before
  }
  const instructions=ix.filter(i=>i.programId!==compute)
  const inner=instruction=>meta.innerInstructions?.find(group=>group.index===ix.indexOf(instruction))?.instructions||[]
  return {slot,blockTime,instructions,inner,change,tx}
}

export function directTransfer(ix,from,to){
  const info=ix?.parsed?.info
  check(ix?.programId===system&&ix.parsed?.type==='transfer'&&info?.source===from&&
    info.destination===to&&Number.isSafeInteger(info.lamports)&&info.lamports>0,'Expected a direct SOL transfer')
  return info.lamports
}

function wrappedTransfer(tx,ix,from,to,owner){
  const payments=tx.inner(ix).filter(i=>i.programId===spl&&i.stackHeight===2&&
    ['transfer','transferChecked'].includes(i.parsed?.type))
  const parsed=payments[0]?.parsed,info=parsed?.info
  check(payments.length===1&&info?.source===from&&info.destination===to&&info.authority===owner,
    'Expected a direct WSOL transfer')
  const checked=parsed.type==='transferChecked'
  if(checked)check(info.mint===sol&&info.tokenAmount?.decimals===9,'Expected wrapped SOL')
  const raw=checked?info.tokenAmount.amount:info.amount
  check(typeof raw==='string'&&/^[1-9][0-9]{0,19}$/.test(raw),'Invalid WSOL amount')
  return BigInt(raw)
}

async function poolSource(receipt,mint,creator,combined){
  const {rewardPoolAccounts}=await import('../site/pump-bundle.js')
  const {pool,poolQuote,vault,vaultQuote,ownerQuote,authority,global}=rewardPoolAccounts(mint,creator)
  const {instructions,tx:{transaction,meta}}=receipt
  const [create,sweep,collect,close]=instructions
  const opened=create?.parsed?.info,closed=close?.parsed?.info
  check(instructions.length===(combined?5:4)&&create?.programId===ata&&['create','createIdempotent'].includes(create.parsed?.type)&&
    opened?.mint===sol&&opened.tokenProgram===spl&&opened.account===ownerQuote&&opened.source===creator&&opened.wallet===creator,
    'Expected a fresh creator WSOL account')
  const ownerIndex=transaction.message.accountKeys.findIndex(k=>k.pubkey===ownerQuote)
  check(ownerIndex>=0&&meta.preBalances?.[ownerIndex]===0&&meta.postBalances?.[ownerIndex]===0&&
    close?.programId===spl&&close.parsed?.type==='closeAccount'&&closed?.account===ownerQuote&&
    closed.destination===creator&&closed.owner===creator,'Expected WSOL to be unwrapped to the creator')
  function matches(ix,tag,keys){
    return ix?.programId===amm&&ix.data===tag&&ix.accounts?.length===keys.length&&keys.every((k,i)=>k===ix.accounts[i])
  }
  check(matches(sweep,sweepTag,[creator,global,pool,sol,spl,poolQuote,vault,vaultQuote,system,ata,authority,amm]),
    'Expected a canonical MEMAQ PumpSwap creator fee sweep')
  check(matches(collect,'ToNg27JNfmT',[sol,spl,creator,vault,vaultQuote,ownerQuote,authority,amm]),
    'Expected collection from the same PumpSwap vault')

  // Anchor SweepPoolFeeEvent records the specific pool and amount. WSOL
  // transfers also move lamports, so the pool's SOL debit must agree exactly.
  const events=receipt.inner(sweep).filter(i=>i.programId===amm&&i.stackHeight===2)
  check(events.length===1,'Missing PumpSwap fee sweep event')
  const data=decode(events[0].data,193)
  check(data.toString('hex',0,16)==='e445a52e51cb9a1d82a42461e48287a5'&&data[192]===1&&
    [pool,mint,sol,vault,creator].every((k,i)=>data.subarray(24+i*32,56+i*32).equals(decode(k,32))),
    'Unexpected PumpSwap fee event')
  const amount=data.readBigUInt64LE(184)
  check(amount>0n&&amount===BigInt(-receipt.change(poolQuote))&&
    wrappedTransfer(receipt,sweep,poolQuote,vaultQuote,pool)===amount&&
    wrappedTransfer(receipt,collect,vaultQuote,ownerQuote,vault)>=amount,'PumpSwap fee amount mismatch')
  return {tx:receipt,feeLamports:Number(amount),venue:'amm'}
}

async function source(chain,{signature,mint,creator},combined=false){
  check(validMint(mint)&&validMint(creator)&&mint!==creator&&mint!==sol,'Invalid MEMAQ fee configuration')
  await assertMainnet(chain)
  const tx=await finalizedReceipt(chain,signature,creator)
  if(tx.instructions.some(ix=>ix.programId===amm))return poolSource(tx,mint,creator,combined)
  const [sweep,collect]=tx.instructions
  const a=sweep?.accounts,b=collect?.accounts
  check(tx.instructions.length===(combined?3:2)&&sweep?.programId===pump&&sweep.data===sweepTag&&
    a?.length===13&&a[0]===creator&&a[1]===global&&a[2]===mint&&a[3]===sol&&a[6]===system&&
    a[11]===authority&&a[12]===pump,'Expected a SOL sweep from the configured MEMAQ curve')
  const curve=a[7],vault=a[9]
  check(collect?.programId===pump&&collect.data===collectTag&&b?.length===5&&
    b[0]===creator&&b[1]===vault&&b[2]===system&&b[3]===authority&&b[4]===pump,
    'Expected Pump collection from the swept vault')

  // Anchor event CPI, SweepBondingCurveFeeEvent, timestamp, mint, curve,
  // native quote (zero pubkey), recipient, amount, creator bucket (1).
  const events=tx.inner(sweep).filter(i=>i.programId===pump)
  check(events.length===1&&events[0].stackHeight===2,'Missing Pump fee sweep event')
  const data=decode(events[0].data,161)
  check(data.toString('hex',0,16)==='e445a52e51cb9a1d742b4dbd117a482b'&&data[160]===1&&
    data.subarray(24,56).equals(decode(mint,32))&&data.subarray(56,88).equals(decode(curve,32))&&
    data.subarray(88,120).equals(Buffer.alloc(32))&&data.subarray(120,152).equals(decode(vault,32)),
    'Unexpected fee sweep event')
  const feeLamports=-tx.change(curve)
  check(feeLamports>0&&data.readBigUInt64LE(152)===BigInt(feeLamports),'No matching swept fee balance')
  const payouts=tx.inner(collect).filter(i=>i.programId===system)
  check(payouts.length===1&&payouts[0].stackHeight===2&&directTransfer(payouts[0],vault,creator)>=feeLamports,
    'Creator did not collect the swept fees')
  return {tx,feeLamports,venue:'curve'}
}

export async function readSweep(chain,{signature,mint,creator}){
  const {tx,feeLamports,venue}=await source(chain,{signature,mint,creator})
  return {signature,slot:tx.slot,blockTime:tx.blockTime,feeLamports,venue}
}

// Callers must atomically reserve both unique signatures when crediting the ledger.
export async function verifyFeeDeposit(chain,{signature,sourceSignature=signature,mint,creator,treasury,bps}){
  check(validMint(treasury)&&treasury!==creator&&treasury!==mint&&Number.isInteger(bps)&&bps>0&&bps<=10000,
    'Invalid rewards treasury or fee share')
  const combined=sourceSignature===signature
  const {tx,feeLamports}=await source(chain,{signature:sourceSignature,mint,creator},combined)
  const paid=combined?tx:await finalizedReceipt(chain,signature,creator)
  check(combined||(paid.slot>tx.slot&&paid.instructions.length===1),'Expected a separate transfer after collection')
  const lamports=directTransfer(paid.instructions.at(-1),creator,treasury)
  const expected=BigInt(feeLamports)*BigInt(bps)/10000n
  check(BigInt(lamports)===expected&&paid.change(treasury)===lamports,'Treasury did not receive the exact fee share')
  return {signature,sourceSignature,slot:paid.slot,blockTime:paid.blockTime,
    sourceSlot:tx.slot,sourceBlockTime:tx.blockTime,feeLamports,lamports}
}
