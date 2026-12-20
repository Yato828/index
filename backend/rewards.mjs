import {validMint} from '../site/pools.mjs'
import {launchCost} from './sponsorship.mjs'
import {marketWeights} from './reward-scan.mjs'
import {readSweep,verifyFeeDeposit} from './fee-evidence.mjs'

export const bps=3000,freeLaunches=100
const mainnet='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
const sig=s=>typeof s==='string'&&/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(s)
function check(ok,message,code=400){if(!ok)throw Object.assign(Error(message),{code})}
function atomic(db,task){
  db.exec('BEGIN IMMEDIATE')
  try{const value=task();db.exec('COMMIT');return value}
  catch(error){db.exec('ROLLBACK');throw error}
}

// Largest-remainder allocation. Deterministic tie break and no rounding loss.
export function allocate(lamports,entries){
  check(entries.length>0,'No eligible launches before this sweep.')
  check(Number.isSafeInteger(lamports)&&lamports>0,'No distributable balance')
  // Align the decimal weights as integers before multiplying by lamports.
  // This handles fractional ratios and scientific notation without taking
  // a floating-point remainder or imposing a ceiling on project growth.
  const parts=entries.map(({weight})=>{
    check(Number.isFinite(weight)&&weight>0,'Invalid weight')
    const [value,exp='0']=String(weight).split('e')
    const [whole,frac='']=value.split('.')
    return {digits:BigInt(whole+frac),exponent:Number(exp)-frac.length}
  })
  const scale=parts.reduce((n,p)=>Math.min(n,p.exponent),0)
  const weights=parts.map(p=>p.digits*10n**BigInt(p.exponent-scale))
  const total=weights.reduce((n,w)=>n+w,0n)
  const totalWeight=Number(String(total)+'e'+scale)
  check(Number.isFinite(totalWeight),'Invalid total weight')
  const rows=entries.map((e,i)=>{
    const units=BigInt(lamports)*weights[i]
    return {...e,amount:Number(units/total),rem:units%total}
  })
  rows.sort((a,b)=>a.rem===b.rem?a.token.localeCompare(b.token,'en'):a.rem>b.rem?-1:1)
  let remainder=lamports-rows.reduce((n,r)=>n+r.amount,0)
  const allocations=rows.map(({amount,rem,signature,slot,mint,...row})=>{
    if(remainder>0){amount++;remainder--}
    check(amount>=2,'Not enough SOL for both legs of every allocation.')
    return {...row,launchSignature:signature,creatorLamports:Math.floor(amount/2),buybackLamports:Math.ceil(amount/2)}
  })
  return {lamports,totalWeight,allocations}
}

export function rewards(db,chain,config={},dependencies={}){
  const {creator='',treasury='',mint:bound='',sponsor=''}=config
  const sweepRead=dependencies.readSweep||readSweep
  const depositRead=dependencies.verifyFeeDeposit||verifyFeeDeposit
  const enabled=mint=>!!mint&&mint===bound&&[bound,creator,treasury].every(validMint)&&new Set([creator,treasury,bound]).size===3
  db.exec(`CREATE TABLE IF NOT EXISTS launch_entries(
    ordinal INTEGER PRIMARY KEY, token TEXT UNIQUE NOT NULL,signature TEXT UNIQUE NOT NULL,
    mint TEXT NOT NULL, creator TEXT NOT NULL,name TEXT NOT NULL,symbol TEXT NOT NULL,slot INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS reward_rounds(
    id INTEGER PRIMARY KEY,mint TEXT,treasury TEXT,creator TEXT,sourceSignature TEXT UNIQUE,signature TEXT UNIQUE,
    depositSlot INTEGER,createdAt INTEGER,plan TEXT) STRICT;
    CREATE TABLE IF NOT EXISTS reward_locks(
    item TEXT PRIMARY KEY,signature TEXT UNIQUE,expiry INTEGER,at INTEGER) STRICT;
    CREATE TABLE IF NOT EXISTS reward_receipts(
    item TEXT PRIMARY KEY,signature TEXT UNIQUE,slot INTEGER,received TEXT) STRICT;`)
  const caps=marketWeights(db,chain,dependencies)
  const scan=dependencies.scan||caps.scan
  const enroll=db.prepare('INSERT OR IGNORE INTO launch_entries(token,signature,mint,creator,name,symbol,slot) VALUES(?,?,?,?,?,?,?)')
  const rows=db.prepare('SELECT * FROM launch_entries WHERE mint=? AND slot<? ORDER BY ordinal')
  const count=db.prepare('SELECT count(*) n FROM launch_entries')
  const read=db.prepare('SELECT * FROM reward_rounds WHERE mint=? AND id=?')
  const lock=db.prepare('SELECT * FROM reward_locks WHERE item=?')
  const paid=db.prepare('SELECT * FROM reward_receipts WHERE item=?')
  const item=(id,token,kind)=>[id,token,kind].join('/')
  const used=s=>db.prepare('SELECT 1 FROM reward_rounds WHERE sourceSignature=? OR signature=?').get(s,s)||
    db.prepare('SELECT 1 FROM reward_receipts WHERE signature=?').get(s)
  function record({info,tx,signature,token,pair,quote}){
    const signer=tx.transaction.message.accountKeys[0]
    if(!signer?.signer||!validMint(signer.pubkey)||tx.transaction.signatures?.[0]!==signature||!sig(signature))return
    const matched=signer.pubkey!==treasury&&quote&&info.quote===quote&&pair?.matched&&pair.creator===signer.pubkey
    const inserted=enroll.run(token,signature,matched?quote:'',signer.pubkey,info.name,info.symbol,tx.slot)
    if(matched&&inserted.changes)caps.track(signature,tx.blockTime)
  }
  function round(data,priv=false){
    if(!data)return null
    const {plan,...result}=data
    Object.assign(result,JSON.parse(plan))
    for(const r of result.allocations){
      for(const kind of ['payout','buyback']){
        const key=item(data.id,r.token,kind)
        const receipt=paid.get(key)
        r[kind+'Signature']=receipt?.signature||null
        if(kind==='buyback')r.received=receipt?.received||null
        if(priv)r[kind+'Pending']=lock.get(key)?.signature||null
      }
    }
    return result
  }
  const sponsored=mint=>enabled(mint)&&validMint(sponsor)&&![treasury,creator,mint].includes(sponsor)
  const first=db.prepare('SELECT * FROM launch_entries WHERE ordinal<=? ORDER BY ordinal')
  function refunds(mint,priv=false){
    if(!sponsored(mint))return []
    return first.all(freeLaunches).map(r=>{
      const key=item(0,r.token,'refund')
      const receipt=paid.get(key)
      return {...r,refundSignature:receipt?.signature||null,refundLamports:Number(receipt?.received)||null,
        ...(priv?{pending:lock.get(key)?.signature||null}:{})}
    })
  }
  function enrollment(mint,token){
    const launch=db.prepare('SELECT ordinal,mint FROM launch_entries WHERE token=?').get(token)
    if(!launch)return null
    return {ordinal:launch.ordinal,eligible:!!mint&&launch.mint===mint,
      sponsorReview:sponsored(mint)&&launch.ordinal<=freeLaunches}
  }
  function overview(mint){
    const verifiedLaunches=count.get().n
    return {mint,enabled:enabled(mint),treasury:enabled(mint)?treasury:'',verifiedLaunches,
      freeRemaining:Math.max(0,freeLaunches-verifiedLaunches),bps,sponsor:sponsored(mint)?sponsor:null,
      eligible:mint?db.prepare('SELECT count(*) n FROM launch_entries WHERE mint=?').get(mint).n:0,
      latest:round(db.prepare('SELECT * FROM reward_rounds WHERE mint=? ORDER BY id DESC LIMIT 1').get(mint))}
  }
  function ledger(mint,id){
    const rounds=db.prepare('SELECT id,createdAt,sourceSignature,signature FROM reward_rounds WHERE mint=? ORDER BY id DESC').all(mint)
    return {mint,rounds,refunds:refunds(mint),round:round(read.get(mint,id||rounds[0]?.id||0))}
  }
  async function proposal(mint,sourceSignature){
    check(sig(sourceSignature)&&!used(sourceSignature),'Unknown or already allocated sweep',409)
    const sweep=await sweepRead(chain,{signature:sourceSignature,mint,creator})
    const entries=rows.all(mint,sweep.slot)
    check(!entries.some(e=>e.creator===treasury),'Use a treasury separate from project launch wallets.')
    const scored=await scan(entries,sweep)
    if(scored.length!==entries.length)return {inProgress:true,checked:scored.length,count:entries.length}
    const lamports=Number(BigInt(sweep.feeLamports)*BigInt(bps)/10000n)
    const result=allocate(lamports,scored)
    return {...result,sourceSignature,sourceSlot:sweep.slot,sourceBlockTime:sweep.blockTime,feeLamports:sweep.feeLamports,
      venue:sweep.venue||'curve'}
  }
  let busy=false
  async function admin(data,current){
    const {mint,action,sourceSignature,signature,token,kind,id,expiry}=data
    const guard=()=>check(mint===current()&&enabled(mint),'Configure this mint and its two distinct wallets on the server.',409)
    guard()
    check(!busy,'Rewards operation in progress. Retry shortly.',409)
    busy=true
    try{
      if(action==='status')return {...overview(mint),creator,refunds:refunds(mint,true),round:round(read.get(mint,id||0),true)}
      if(action==='preview'||action==='fund'||action==='prepare-deposit'){
        const key='deposit/'+sourceSignature
        const plan=await proposal(mint,sourceSignature)
        guard()
        const pending=lock.get(key)
        if(plan.inProgress)return plan
        if(action==='preview')return {...plan,pending:pending?.signature||null}
        if(action==='prepare-deposit'){
          check(!pending&&sig(signature)&&!used(signature),'Deposit already signed or invalid signature. Recheck the original.',409)
          const height=await chain('getBlockHeight',[{commitment:'confirmed'}])
          check(Number.isSafeInteger(height)&&Number.isSafeInteger(expiry)&&height<expiry&&expiry<=height+200,'Expired funding signature')
          guard()
          db.prepare('INSERT INTO reward_locks VALUES(?,?,?,?)').run(key,signature,expiry,Date.now())
          return {reserved:true}
        }
        check(!pending||pending.signature===signature,'Use the reserved deposit signature.',409)
        check(sig(signature)&&signature!==sourceSignature&&!used(signature),'Missing or already allocated treasury deposit',409)
        const receipt=await depositRead(chain,{mint,creator,treasury,sourceSignature,signature,bps})
        guard()
        check(receipt.lamports===plan.lamports&&receipt.sourceSlot===plan.sourceSlot,'Deposit and source differ')
        const reserve=await chain('getBalance',[treasury,{commitment:'finalized',minContextSlot:receipt.slot}])
        guard()
        return atomic(db,()=>{
          check(!used(signature)&&!used(sourceSignature),'Already allocated',409)
          check(rows.all(mint,plan.sourceSlot).length===plan.allocations.length,'New launches finalized. Check the split again.',409)
          let outstanding=plan.lamports
          for(const row of db.prepare('SELECT * FROM reward_rounds WHERE treasury=?').all(treasury)){
            for(const entry of round(row).allocations){
              if(!entry.payoutSignature)outstanding+=entry.creatorLamports
              if(!entry.buybackSignature)outstanding+=entry.buybackLamports
            }
          }
          check(Number.isSafeInteger(reserve?.value)&&reserve.value>=outstanding,'Treasury balance does not cover outstanding allocations.',409)
          const id=db.prepare('INSERT INTO reward_rounds(mint,treasury,creator,sourceSignature,signature,depositSlot,createdAt,plan) VALUES(?,?,?,?,?,?,?,?)')
            .run(mint,treasury,creator,sourceSignature,signature,receipt.slot,Date.now(),JSON.stringify(plan)).lastInsertRowid
          db.prepare('DELETE FROM reward_locks WHERE item=?').run(key)
          return round(read.get(mint,id),true)
        })
      }
      const deposit=action==='check-deposit'&&sig(sourceSignature)
      const key=deposit?'deposit/'+sourceSignature:item(id,token,kind)
      let row,entry
      const refund=kind==='refund'&&id===0&&!deposit
      let refundAmount
      if(refund){
        check(sponsored(mint),'Sponsorship inactive',409)
        entry=first.all(freeLaunches).find(r=>r.token===token)
        check(entry&&entry.creator!==sponsor,'Unknown or ineligible launch')
        refundAmount=await launchCost(chain,entry)
        guard()
        if(action==='cost')return {lamports:refundAmount,creator:entry.creator,sponsor}
        row={depositSlot:entry.slot}
      }else if(!deposit){
        check(Number.isSafeInteger(id)&&validMint(token)&&['payout','buyback'].includes(kind),'Invalid allocation')
        row=read.get(mint,id)
        entry=row&&JSON.parse(row.plan).allocations.find(r=>r.token===token)
        check(entry&&row.treasury===treasury,'Unknown allocation or treasury')
      }
      check(!paid.get(key),'Already settled',409)
      const pending=lock.get(key)
      check(await chain('getGenesisHash',[])===mainnet,'Expected mainnet')
      if(action==='reserve'){
        check(!pending&&!used(signature)&&sig(signature)&&!db.prepare('SELECT 1 FROM reward_locks WHERE signature=?').get(signature),
          'Existing payment or invalid signature',409)
        const height=await chain('getBlockHeight',[{commitment:'confirmed'}])
        check(Number.isSafeInteger(height)&&Number.isSafeInteger(expiry)&&expiry>height&&expiry<=height+200,'Check transaction expiry')
        guard()
        db.prepare('INSERT INTO reward_locks VALUES(?,?,?,?)').run(key,signature,expiry,Date.now())
        return {reserved:true}
      }
      check((action==='settle'||deposit)&&pending&&pending.signature===signature,'Check the saved signature before trying again.',409)
      const response=await chain('getSignatureStatuses',[[signature],{searchTransactionHistory:true}])
      const status=response?.value?.[0]
      if(status?.confirmationStatus==='finalized'&&status.err){
        db.prepare('DELETE FROM reward_locks WHERE item=?').run(key)
        return {failed:true}
      }
      if(!status&&status===null&&await chain('getBlockHeight',[{commitment:'finalized'}])>pending.expiry+32){
        // Never infer failure from a timeout or one missing status. Keep the
        // signed evidence for review when archival RPC coverage is uncertain.
        check(data.release===true,'Expired and missing. Check the explorer before explicitly releasing this reservation.',422)
        const old=await chain('getTransaction',[signature,{encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:1}])
        check(old===null,'Receipt exists. Do not resend.',409)
        guard()
        db.prepare('DELETE FROM reward_locks WHERE item=?').run(key)
        return {released:true}
      }
      check(status?.confirmationStatus==='finalized','Awaiting finalized transaction',409)
      if(deposit)return {finalized:true}
      const verify=dependencies.verifySettlement||(await import('./settlement.mjs')).verifySettlement
      const proof=await verify(chain,{treasury:refund?sponsor:treasury,creator:entry.creator,token,kind:refund?'payout':kind,signature,depositSlot:row.depositSlot,
        lamports:refund?refundAmount:kind==='buyback'?entry.buybackLamports:entry.creatorLamports})
      guard()
      return atomic(db,()=>{
        check(!used(signature)&&!paid.get(key),'Receipt already used',409)
        db.prepare('INSERT INTO reward_receipts VALUES(?,?,?,?)').run(key,signature,proof.slot,refund?String(refundAmount):proof.received??null)
        db.prepare('DELETE FROM reward_locks WHERE item=?').run(key)
        return {settled:true}
      })
    }finally{busy=false}
  }
  // Resume verification even if the operator closed the tab after broadcast.
  // This worker can only look up receipts. It never sends or replaces a payment.
  let cursor=''
  async function reconcile(current){
    const mint=current()
    if(busy||!enabled(mint))return
    const pending=db.prepare(`SELECT l.* FROM reward_locks l
      LEFT JOIN reward_rounds r ON r.id=CAST(l.item AS INTEGER)
      WHERE (r.mint=? AND r.treasury=? OR (? AND l.item LIKE '0/%/refund'))
      AND l.at<? AND l.item>? ORDER BY l.item LIMIT 1`)
      .get(mint,treasury,Number(sponsored(mint)),Date.now()-60000,cursor)
    cursor=pending?.item||''
    if(!pending)return
    const [id,token,kind]=pending.item.split('/')
    try{
      return await admin({action:'settle',mint,signature:pending.signature,id:Number(id),token,kind},current)
    }catch(error){
      if(error.code!==409&&error.code!==422)console.warn('Receipt review deferred',pending.signature)
    }
  }
  return {record,overview,enrollment,ledger,admin,reconcile,refreshCaps:caps.refresh,reading:caps.reading}
}
