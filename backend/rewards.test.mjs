import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempDisposableSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {allocate,rewards} from './rewards.mjs'
import {solana} from '../site/solana-bundle.js?v=3'
const key=n=>solana.encodeSignature(Buffer.alloc(32,n))
const sig=n=>solana.encodeSignature(Buffer.alloc(64,n))
const cfg={mint:key(5),creator:key(6),treasury:key(7)}
const mint=cfg.mint,sourceSignature=sig(100),signature=sig(101)
function launch(n,match=true){
  return {tx:{slot:10+n,transaction:{signatures:[sig(n)],message:{accountKeys:[{pubkey:key(245),signer:true}]}}},
    info:{name:'Coin '+n,symbol:'C'+n,quote:match?mint:undefined},token:key(n),pair:match?{matched:true,creator:key(245)}:null,quote:mint,signature:sig(n)}
}
test('one eligible launch per mint, one free ordinal per verified launch, no slot for a pair alone',()=>{
  const db=new DatabaseSync(':memory:')
  const p=rewards(db,null,cfg)
  assert.equal(p.overview(mint).freeRemaining,100)
  for(let i=10;i<=110;i++){
    p.record(launch(i,i!==10))
    p.record(launch(i))
    if(i===108)assert.equal(p.overview(mint).freeRemaining,1)
  }
  const result=p.overview(mint)
  assert.equal(p.enrollment(mint,key(10)).eligible,false)
  assert.equal(p.enrollment(mint,key(11)).eligible,true)
  assert.equal(p.enrollment(key(199),key(11)).eligible,false)
  assert.equal(p.enrollment(mint,key(150)),null)
  assert.deepEqual([result.freeRemaining,result.verifiedLaunches,result.eligible],[0,101,100])
  assert.equal(p.overview(key(199)).enabled,false)
  assert.equal(p.overview(key(199)).eligible,0)
  db.close()
})
test('advertised 10 SOL example, exact conservation and no payout amplification',()=>{
  const entries=[1,2,3].map(weight=>({token:key(weight),weight}))
  const plan=allocate(3_000_000_000,entries)
  assert.equal(plan.totalWeight,6)
  const row=plan.allocations.find(a=>a.weight===2)
  assert.equal(row.creatorLamports,500_000_000)
  assert.equal(row.buybackLamports,500_000_000)
  assert.throws(()=>allocate(0,entries))
  assert.throws(()=>allocate(5,entries))
  assert.throws(()=>allocate(500,[]))
  for(const weight of [0,-1,NaN,Infinity,'2',null])assert.throws(()=>allocate(500,[{weight}]))
  const varied=allocate(7000,[0.5,1.5,5].map(weight=>({token:String(weight),weight})))
  assert.deepEqual(varied.allocations.map(r=>r.creatorLamports),[250,750,2500])
  assert.equal(allocate(18,[{weight:1e-8,token:'a'},{weight:2e-8,token:'b'}]).allocations[0].creatorLamports,3)
  for(const n of [16,17,20,1001,95832429,Number.MAX_SAFE_INTEGER]){
    const total=allocate(n,entries).allocations.reduce((n,a)=>n+BigInt(a.creatorLamports)+BigInt(a.buybackLamports),0n)
    assert.equal(total,BigInt(n))
  }
})
test('treasury receipts, restarts, CA rotation, duplicate and stale wallet requests',async()=>{
  using dir=mkdtempDisposableSync(join(tmpdir(),'rewards-'))
  const file=join(dir.path,'ledger')
  let db=new DatabaseSync(file),current=mint
  let sent=null,reserve=0
  const chain=async(method)=>{
    switch(method){
      case 'getGenesisHash':return '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
      case 'getBalance':return {value:reserve}
      case 'getBlockHeight':return 100
      case 'getSignatureStatuses':return {value:[sent]}
      default:throw Error(method)
    }
  }
  const deps={
    readSweep:async()=>({signature:sourceSignature,slot:100,feeLamports:10_000_000_000,blockTime:1786000000}),
    verifyFeeDeposit:async()=>({lamports:3_000_000_000,sourceSlot:100,slot:105}),
    verifySettlement:async(_,opts)=>{
      assert.equal(opts.treasury,cfg.treasury);assert.equal(opts.creator,key(245))
      assert.equal(opts.lamports,500_000_000)
      return {slot:108,received:opts.kind==='buyback'?'109999':null}
    },
    scan:async entries=>entries.map((r,i)=>({...r,weight:i+1}))
  }
  let p=rewards(db,chain,cfg,deps)
  const api=(action,params={})=>p.admin({action,mint,...params},()=>current)
  for(const n of [12,13,14])p.record(launch(n))
  p.record(launch(15,false))
  p.record(launch(140))
  const input={sourceSignature,signature}
  current=key(33)
  await assert.rejects(api('preview',input),/Configure/)
  current=mint
  const preview=await api('preview',input)
  assert.equal(preview.allocations.length,3)
  await api('prepare-deposit',{...input,expiry:230})
  assert.equal((await api('preview',input)).pending,signature)
  await assert.rejects(api('prepare-deposit',{...input,expiry:230}),/signed/)
  await assert.rejects(api('fund',{...input,signature:sig(222)}),/reserved/)
  await assert.rejects(api('fund',input),/balance/)
  reserve=3_000_000_000
  assert.equal(p.overview(mint).latest,null)
  const round=await api('fund',input)
  await assert.rejects(api('fund',input),/already allocated/)
  assert.equal(round.totalWeight,6)
  const args={token:key(13),id:round.id,kind:'payout',signature:sig(155),expiry:220}
  await api('reserve',args)
  await assert.rejects(api('reserve',{...args,signature:sig(156)}),/Existing/)
  await assert.rejects(api('settle',args),/Awaiting/)
  db.close()
  db=new DatabaseSync(file)
  p=rewards(db,chain,cfg,deps)
  const project=()=>p.ledger(mint,round.id).round.allocations.find(a=>a.token===args.token)
  assert.equal(project().payoutSignature,null)
  assert.equal(project().payoutPending,undefined)
  assert.equal((await api('status',{id:round.id})).round.allocations.find(a=>a.token===args.token).payoutPending,args.signature)
  sent={confirmationStatus:'finalized',err:null}
  await api('settle',args)
  await assert.rejects(api('settle',args),/settled/)
  assert.equal(project().payoutSignature,args.signature)
  await assert.rejects(api('reserve',{...args,kind:'buyback'}),/Existing/)
  const bb={...args,kind:'buyback',signature:sig(165)}
  await api('reserve',bb)
  sent.err={InstructionError:[0,1]}
  assert.deepEqual(await api('settle',bb),{failed:true})
  assert.equal(project().buybackSignature,null)
  bb.signature=sig(166)
  sent.err=null
  await api('reserve',bb)
  db.prepare('UPDATE reward_locks SET at=0').run()
  assert.equal(await p.reconcile(()=>key(199)),undefined)
  assert.equal(project().buybackSignature,null)
  assert.deepEqual(await p.reconcile(()=>mint),{settled:true})
  assert.equal(await p.reconcile(()=>mint),undefined)
  assert.equal(project().buybackSignature,bb.signature)
  assert.equal(project().received,'109999')
  assert.equal(p.ledger(key(33),round.id).round,null)
  db.close()
})

test('sponsorship covers only the verified original launch debit, excludes slot 101 and cannot reuse a receipt',async()=>{
  const sponsor=key(249)
  const db=new DatabaseSync(':memory:')
  const a=launch(12)
  const body=solana.encodeSignature(Buffer.from([214,144,76,236,95,139,49,180,3,0,0,0,67,97,116,1,0,0,0,67]))
  const ix={programId:'6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',accounts:[a.token,key(50),key(51),key(52),key(53),key(245)],data:body}
  const tx={slot:a.tx.slot,transaction:{signatures:[a.signature,sig(200)],message:{
    accountKeys:[{signer:true,writable:true,pubkey:key(245)},{signer:true,writable:true,pubkey:a.token}],instructions:[ix]
  }},meta:{err:null,fee:10000,preBalances:[500000000],postBalances:[490000000]}}
  const chain=async method=>{
    if(method==='getGenesisHash')return '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
    if(method==='getBlockHeight')return 100
    if(method==='getSignatureStatuses')return {value:[{err:null,confirmationStatus:'finalized'}]}
    if(method==='getTransaction')return tx
    throw Error(method)
  }
  const p=rewards(db,chain,{...cfg,sponsor},{verifySettlement:async(_,args)=>{
    assert.equal(args.kind,'payout');assert.equal(args.treasury,sponsor);assert.equal(args.creator,key(245))
    assert.equal(args.lamports,10000000);assert.equal(args.depositSlot,a.tx.slot)
    return {slot:110}
  }})
  for(let i=12;i<=112;i++)p.record(launch(i))
  const api=(action,opts={})=>p.admin({mint,action,token:a.token,id:0,kind:'refund',signature:sig(200),expiry:220,...opts},()=>mint)
  assert.equal(p.ledger(mint).refunds.length,100)
  assert.equal(p.enrollment(mint,key(111)).sponsorReview,true)
  assert.equal(p.enrollment(mint,key(112)).sponsorReview,false)
  await assert.rejects(api('cost',{token:key(112)}),/ineligible/)
  assert.equal((await api('cost')).lamports,10000000)
  tx.transaction.message.instructions.push(ix)
  await assert.rejects(api('cost'),/standard/)
  tx.transaction.message.instructions.pop()
  tx.meta.postBalances[0]=300000000
  await assert.rejects(api('cost'),/standard/)
  tx.meta.postBalances[0]=490000000
  await api('reserve')
  db.prepare('UPDATE reward_locks SET at=0').run()
  assert.deepEqual(await p.reconcile(()=>mint),{settled:true})
  assert.equal(p.ledger(mint).refunds[0].refundLamports,10000000)
  await assert.rejects(api('reserve'),/settled/)
  db.close()
})

function capFixture(db,size=3){
  const entries=Array.from({length:size},(_,i)=>launch(12+i))
  const quotes=new Map(entries.map(e=>[e.token,50000]))
  const start=1800000000
  let clock=start*1000,readCount=0
  const transactions=new Map()
  for(const e of entries){
    const accounts=Array(17).fill(key(10))
    accounts[0]=e.token
    accounts[16]=mint
    const data=solana.encodeSignature(Buffer.from([214,144,76,236,95,139,49,180,3,0,0,0,67,97,116,1,0,0,0,67]))
    e.tx.blockTime=start
    const ix={programId:'6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',accounts,data}
    transactions.set(e.signature,{slot:e.tx.slot,blockTime:start,meta:{err:null},
      transaction:{signatures:[e.signature],message:{accountKeys:[...e.tx.transaction.message.accountKeys,
        {signer:true,pubkey:e.token}],instructions:[ix]}}})
  }
  const chain=async(method,[id,opts])=>{
    if(method==='getBalance')return {value:6000000000}
    if(method==='getBlockHeight')return 100
    assert.equal(method,'getTransaction')
    assert.equal(opts.commitment,'finalized')
    return transactions.get(id)
  }
  const deps={
    now:()=>clock,
    readSweep:async(_,args)=>({signature:args.signature,slot:1000,blockTime:start+1,feeLamports:10000000000}),
    verifyFeeDeposit:async()=>({lamports:3000000000,sourceSlot:1000,slot:1002}),
    readMarketCaps:async list=>{
      assert.ok(list.length<=30)
      readCount++
      return new Map(list.map(e=>[e.token,{cap:quotes.get(e.token),source:'dexscreener',asOf:clock}]))
    }
  }
  let program=rewards(db,chain,cfg,deps)
  for(const e of entries)program.record(e)
  return {
    entries,quotes,transactions,
    reset:()=>{program=rewards(db,chain,cfg,deps)},
    advance:ms=>{clock+=ms},
    api:(action,source=sourceSignature)=>program.admin({action,mint,sourceSignature:source,signature,expiry:155,
      // Data from the request must never supply a weight.
      weight:200,startCap:{cap:0.01},roundCap:{cap:999999}},()=>mint),
    poll:()=>program.refreshCaps(mint),
    reading:token=>program.reading(mint,token),
    count:()=>readCount
  }
}
test('server captures the first cap once and pins a fractional, uncapped split across restart, transfer and funding',async t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const f=capFixture(db)
  await f.poll()
  assert.equal(f.reading(key(12)).weight,1)
  f.advance(61000)
  for(const [i,cap] of [25000,100000,250000].entries())f.quotes.set(key(12+i),cap)
  await f.poll()
  assert.equal(f.reading(key(13)).weight,2)
  const plan=await f.api('preview')
  assert.equal(plan.totalWeight,7.5)
  const a=plan.allocations.find(r=>r.token===key(13))
  assert.equal(a.startCap.cap,50000)
  assert.equal(a.roundCap.cap,100000)
  assert.equal(a.creatorLamports,400000000)
  assert.equal(a.buybackLamports,400000000)
  assert.deepEqual(plan.allocations.map(r=>r.weight),[0.5,2,5])
  f.advance(600000)
  f.quotes.set(key(13),75000)
  f.reset()
  await f.poll()
  assert.equal(f.reading(key(13)).weight,1.5)
  const n=f.count()
  assert.deepEqual(await f.api('preview'),plan)
  await f.api('prepare-deposit')
  const paid=await f.api('fund')
  assert.equal(paid.allocations.find(r=>r.token===key(13)).weight,2)
  assert.equal(f.count(),n)
  const next=await f.api('preview',sig(121))
  assert.equal(next.allocations.find(r=>r.token===key(13)).weight,1.5)
})
test('absent caps fail closed, retries preserve earlier baselines and check the original finalized quote',async t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const f=capFixture(db)
  const first=f.entries[0],tx=f.transactions.get(first.signature)
  f.quotes.delete(first.token)
  await f.poll()
  assert.equal(f.reading(first.token),undefined)
  f.advance(2000)
  tx.transaction.message.instructions[0].accounts[16]=key(9)
  await assert.rejects(f.api('preview'),/finalize launch/)
  tx.transaction.message.instructions[0].accounts[16]=mint
  await assert.rejects(f.api('preview'),/Market cap unavailable/)
  assert.equal(db.prepare('SELECT count(*) n FROM cap_rounds').get().n,0)
  assert.equal(db.prepare('SELECT count(*) n FROM reward_locks').get().n,0)
  f.advance(61000)
  f.quotes.set(first.token,75000)
  f.quotes.set(key(13),100000)
  await f.poll()
  const plan=await f.api('preview')
  assert.equal(plan.allocations.find(r=>r.token===first.token).startCap.cap,75000)
  assert.equal(plan.allocations.find(r=>r.token===key(13)).weight,2)
  f.advance(301000)
  assert.equal(f.reading(first.token),undefined)
  f.quotes.set(first.token,0)
  await assert.rejects(f.api('preview',sig(128)),/Market cap unavailable/)
})
test('launch confirmation and price batches resume without partial funding or reusing a previous sweep',async t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const f=capFixture(db,32)
  await f.poll()
  await f.poll()
  f.advance(1500)
  f.quotes.set(key(43),150000)
  for(const expected of [12,24,30]){
    const step=await f.api('preview')
    assert.deepEqual(step,{inProgress:true,count:32,checked:expected})
  }
  const result=await f.api('preview')
  assert.equal(result.totalWeight,34)
  assert.equal(result.allocations.length,32)
  assert.equal(result.allocations.find(e=>e.token===key(43)).weight,3)
})
