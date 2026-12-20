import {validMint} from '../site/pools.mjs'
import {assertMainnet,directTransfer,finalizedReceipt} from './fee-evidence.mjs'
import {buybackAccounts,buybackVolumeAccounts,jupiterProgram,validateSwap} from '../site/buyback.mjs'
import {solana} from '../site/solana-bundle.js?v=3'

const spl=String(solana.TOKEN_PROGRAM_ID)
const native='So11111111111111111111111111111111111111112'
const ata='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'

function check(ok,message='Invalid settlement evidence'){
  if(!ok)throw Object.assign(Error(message),{code:400})
}

function parsed(ix,programId,type,fields){
  check(ix?.programId===programId&&ix.parsed?.type===type&&
    Object.entries(fields).every(([key,value])=>ix.parsed.info?.[key]===value),
    'Unexpected buyback setup or cleanup')
}

function tokens(row){
  const raw=row?.uiTokenAmount?.amount
  check(typeof raw==='string'&&/^\d{1,20}$/.test(raw)&&BigInt(raw)<(1n<<64n),'Invalid raw token balance')
  return BigInt(raw)
}

// Match the exact instruction envelope built in site/buyback.mjs, including
// creation and closing of the temporary WSOL account, not an unrelated swap.
async function bought(chain,receipt,treasury,token,lamports){
  const {tx:{meta,transaction},instructions}=receipt
  const keys=transaction.message.accountKeys
  const before=meta.preTokenBalances,after=meta.postTokenBalances
  check(Array.isArray(before)&&Array.isArray(after)&&instructions.length===6)
  const outputs=after.filter(row=>row.owner===treasury)
  check(outputs.length===1&&outputs[0].mint===token,'Expected only the purchased token in treasury outputs')
  const {programId:program,accountIndex:index}=outputs[0]
  const [wrap,fund,sync,create,swap,close]=instructions
  check(swap?.programId===jupiterProgram&&typeof swap.data==='string'&&swap.data.length<=1700,'Expected a Jupiter swap')
  let source,destination,minOut
  try{
    const accounts=buybackAccounts(treasury,token,program)
    source=accounts.source
    destination=accounts.destination
    const route=validateSwap({data:solana.decodeSignature(swap.data),accounts:swap.accounts,
      treasury,token,lamports,source,destination,program})
    minOut=BigInt(route.minOut)
  }catch{check(false,'Swap does not match the budget, token or supported route')}
  const wrapped=keys.findIndex(k=>k.pubkey===source)
  check(keys[index]?.pubkey===destination&&keys[index].writable===true&&keys[wrapped]?.writable===true&&
    meta.preBalances?.[wrapped]===0&&meta.postBalances?.[wrapped]===0,'Unexpected treasury accounts')
  parsed(wrap,ata,'createIdempotent',{source:treasury,wallet:treasury,account:source,mint:native,tokenProgram:spl})
  check(directTransfer(fund,treasury,source)===lamports,'Wrong wrapped SOL amount')
  parsed(sync,spl,'syncNative',{account:source})
  parsed(create,ata,'createIdempotent',{source:treasury,wallet:treasury,account:destination,mint:token,tokenProgram:program})
  parsed(close,spl,'closeAccount',{account:source,destination:treasury,owner:treasury})

  const prior=before.filter(row=>row.owner===treasury||row.accountIndex===index)
  const existing=prior[0]
  check(prior.length<=1&&(!existing||(existing.accountIndex===index&&existing.owner===treasury&&
    existing.mint===token&&existing.programId===program)),'Unexpected treasury token inputs')
  const received=tokens(outputs[0])-(existing?tokens(existing):0n)
  check(received>=minOut,'Insufficient token increase in the treasury')
  let rent=receipt.change(destination)
  check(existing?rent===0:meta.preBalances[index]===0&&rent>0&&rent<=5_000_000,'Unexpected account rent')
  for(const {address,program,space} of buybackVolumeAccounts(treasury,swap.accounts)){
    const i=keys.findIndex(k=>k.pubkey===address)
    check(i>=0,'Missing Pump account')
    if(meta.preBalances[i]===meta.postBalances[i])continue
    const amount=receipt.change(address)
    check(meta.preBalances[i]===0&&amount>0,'Unexpected Pump account change')
    const created=receipt.inner(swap).filter(ix=>ix.programId==='11111111111111111111111111111111'&&
      ix.parsed?.type==='createAccount'&&ix.parsed.info?.newAccount===address)
    const info=created[0]?.parsed.info
    check(created.length===1&&info.source===treasury&&info.owner===program&&info.space===space&&info.lamports===amount,
      'Invalid Pump volume account creation')
    const expected=await chain('getMinimumBalanceForRentExemption',[space,{commitment:'finalized'}])
    check(expected===amount&&rent+amount<=5_000_000,'Invalid Pump account rent')
    rent+=amount
  }
  check(meta.fee<=20_000&&BigInt(-receipt.change(treasury))===BigInt(lamports)+BigInt(meta.fee)+BigInt(rent),
    'Treasury debit differs from the buyback amount, network fee and rent')
  return received.toString()
}

export async function verifySettlement(chain,{signature,treasury,token,creator,kind,lamports,depositSlot}){
  check([treasury,creator,token].every(validMint)&&new Set([treasury,creator,token]).size===3&&
    ['payout','buyback'].includes(kind)&&Number.isSafeInteger(lamports)&&lamports>0&&
    Number.isSafeInteger(depositSlot)&&depositSlot>0,'Invalid allocation')
  await assertMainnet(chain)
  const receipt=await finalizedReceipt(chain,signature,treasury)
  const {slot,instructions,tx:{meta}}=receipt
  check(slot>depositSlot,'Settlement must follow funding')
  check(Number.isSafeInteger(meta.fee)&&meta.fee>0,'Missing transaction fee')
  if(kind==='buyback')return {slot,received:await bought(chain,receipt,treasury,token,lamports)}
  check(instructions.length===1&&directTransfer(instructions[0],treasury,creator)===lamports&&
    receipt.change(creator)===lamports&&BigInt(-receipt.change(treasury))===BigInt(lamports)+BigInt(meta.fee),
    'Expected a single exact creator payment')
  return {slot,received:null}
}
