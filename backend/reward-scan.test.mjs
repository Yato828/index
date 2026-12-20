import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {eligibleTrade,activityScanner} from './reward-scan.mjs'
import {rewardPool} from './amm-trade.mjs'
import {readFeeEvent,rewardCurve} from '../site/pump-bundle.js'
import {solana} from '../site/solana-bundle.js?v=3'

const encode=solana.encodeSignature
const bytes=s=>Buffer.from(solana.decodeSignature(s))
const key=n=>encode(Buffer.alloc(32,n))
const signature=n=>encode(Buffer.alloc(64,n))
const pump='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
const authority='Ce6TQqeHC9p8KetsN6JsjHK7UTZk7nasjjnr7XxXp9F1'
const day=86400
const entry={token:key(1),creator:key(2),mint:key(3),signature:signature(4),slot:100}
const sweep={signature:signature(5),slot:1000,blockTime:21000*day+43200}
const trader=key(6)
const u64=n=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(n));return b}
const field=s=>{const b=Buffer.alloc(4);b.writeUInt32LE(Buffer.byteLength(s));return Buffer.concat([b,Buffer.from(s)])}

// Synthetic Anchor CPI in Pump SDK 4.3.1 TradeEvent IDL order. SOL reserves
// and volume stay zero on this SPL quote. Only creator_fee is index evidence.
function event({token=entry.token,creator=entry.creator,quote=entry.mint,user=trader,
  fee=30000,amount=10000000,out=200000000,time=sweep.blockTime-100}={}){
  const data=Buffer.concat([
    Buffer.from('e445a52e51cb9a1dbddb7fd34ee661ee','hex'),
    bytes(token),u64(0),u64(out),Buffer.of(1),bytes(user),u64(time),
    u64(0),u64(1070000000000000),u64(0),u64(790000000000000),
    bytes(key(9)),u64(95),u64(95000),bytes(creator),u64(30),u64(fee),
    Buffer.of(0),u64(0),u64(0),u64(0),u64(time),field('buy_v3'),Buffer.of(0),
    u64(0),u64(0),u64(0),u64(0),Buffer.alloc(4),bytes(quote),u64(amount),
    u64(40000000000),u64(10000000000),u64(0),u64(0),u64(fee),u64(0)
  ])
  return {programId:pump,stackHeight:2,accounts:[authority],data:encode(data)}
}
function trade(id,ago,opts={}){
  const blockTime=sweep.blockTime-ago
  const ix=event({...opts,time:blockTime})
  return {slot:900-id,blockTime,
    transaction:{signatures:[signature(id)],message:{
      accountKeys:[{pubkey:trader,signer:true},{pubkey:entry.creator,signer:false},{pubkey:rewardCurve(entry.token),signer:false}],
      instructions:[{programId:pump}]}},
    meta:{err:null,innerInstructions:[{index:0,instructions:[{programId:key(15)},ix]}]}}
}
function launch(){
  const data=encode(Buffer.concat([Buffer.from([214,144,76,236,95,139,49,180]),
    field('Index example'),field('TEST'),field('ipfs://example'),bytes(entry.creator),Buffer.alloc(4)]))
  const accounts=Array.from({length:17},(_,i)=>key(i+10))
  accounts[0]=entry.token;accounts[2]=rewardCurve(entry.token);accounts[5]=entry.creator
  accounts[14]=authority;accounts[15]=pump;accounts[16]=entry.mint
  return {slot:entry.slot,blockTime:sweep.blockTime-day*10,meta:{err:null},transaction:{
    signatures:[entry.signature],message:{instructions:[{programId:pump,accounts,data}],
      accountKeys:accounts.map(pubkey=>({pubkey,signer:[entry.creator,entry.token].includes(pubkey)}))}}}
}

// canonicalPumpPoolPda(key(1),key(3)) from the local Pump SDK 4.3.1.
const pool='7gCpP2W89J3BjvMwYq2CzVFmfjHJvxhohRd35C5vFN2X'
const amm='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'
const eventAuthority='GS4CU59F31iL7aR2Q8zVS8DRrcRnXX1yjQ66TqNVQnaR'
const config='ADyA8hdefvWN2dbGGWFotbzWxrAvLW83WG6QCVXvJKqw'
function poolTrade(id,ago,{route=false,method='buy_v2',user=trader,creator=entry.creator,
  address=pool,fee=123n,base=500,quote=20000}={}){
  const blockTime=sweep.blockTime-ago
  const buy=method!=='sell_v2'
  const tag={buy_v2:'b817ee6167c5d33d',buy_exact_quote_in_v2:'c2ab1c46684d5b2f',sell_v2:'5df6823ce7e940b2'}[method]
  const accounts=[address,user,config,entry.token,entry.mint,...Array.from({length:10},(_,i)=>key(i+10)),eventAuthority,amm]
  const swap={programId:amm,accounts,stackHeight:route?2:1,data:encode(Buffer.concat([
    Buffer.from(tag,'hex'),u64(base),u64(quote)]))}
  // Synthetic Anchor event fields in pump_amm.json order.
  const data=Buffer.concat([
    Buffer.from('e445a52e51cb9a1d'+(buy?'67f4521f2cf57777':'3e2f370aa503dc2a'),'hex'),
    u64(blockTime),u64(base),u64(quote),u64(1),u64(2),u64(3),u64(4),
    u64(quote),u64(10),u64(20),u64(15),u64(30),u64(20020),u64(20050),
    bytes(address),bytes(user),bytes(accounts[5]),bytes(accounts[6]),bytes(key(50)),bytes(key(51)),
    bytes(creator),u64(60),u64(fee),
    ...(buy?[Buffer.of(0),u64(0),u64(0),u64(0),u64(blockTime),u64(1),field(method)]:[]),
    u64(0),u64(0),u64(0),u64(0),Buffer.alloc(16),Buffer.of(0),u64(500000),
    u64(0),u64(0),u64(fee),u64(0)
  ])
  const event={programId:amm,stackHeight:route?3:2,accounts:[eventAuthority],data:encode(data)}
  return {slot:900-id,blockTime,transaction:{signatures:[signature(id)],message:{
    accountKeys:accounts.map(pubkey=>({pubkey,signer:pubkey===user})),
    instructions:[route?{programId:key(31)}:swap]}},
    meta:{err:null,innerInstructions:[{index:0,instructions:route?[swap,event]:[event]}]}}
}

function fixture(t,trades,ammTrades=[]){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const history=[...trades,launch()]
  const transactions=new Map([...history,...ammTrades].map(tx=>[tx.transaction.signatures[0],tx]))
  const calls=[]
  async function chain(method,[id,opts]){
    calls.push([method,id,opts.before])
    assert.equal(opts.commitment,'finalized')
    if(method==='getTransaction'){
      assert.equal(opts.encoding,'jsonParsed')
      return transactions.get(id)
    }
    assert.equal(method,'getSignaturesForAddress')
    assert.ok(id===rewardCurve(entry.token)||id===pool)
    const rows=(id===pool?ammTrades:history).map(tx=>({
      slot:tx.slot,signature:tx.transaction.signatures[0],blockTime:tx.blockTime,err:tx.meta.err}))
    const start=opts.before?rows.findIndex(row=>row.signature===opts.before)+1:0
    if(opts.before)assert(start>0)
    return rows.slice(start,start+opts.limit)
  }
  const run=blocked=>activityScanner(db,chain,blocked)([entry],sweep)
  return {run,calls,transactions}
}

test('Pump TradeEvent CPI returns SPL quote fee without losing precision',()=>{
  const ix=event({fee:9007199254740993n})
  assert.deepEqual(readFeeEvent(ix),{token:entry.token,creator:entry.creator,quote:entry.mint,trader,fee:'9007199254740993'})
  for(const bad of [{...ix,programId:key(12)},{...ix,accounts:[key(12)]},
    {...ix,data:encode(Buffer.alloc(400,4))},event({fee:0}),event({amount:0}),event({out:0})]){
    assert.equal(readFeeEvent(bad),null)
  }
})

test('skip self deals, unrelated mints, failed trades and out-of-window receipts',()=>{
  const ok=trade(10,604800)
  assert.equal(eligibleTrade(ok,entry,sweep).fee,'30000')
  for(const bad of [trade(11,604801),trade(12,-1),{...ok,slot:entry.slot},{...ok,slot:sweep.slot},
    {...ok,meta:{...ok.meta,err:'failed'}},trade(13,40,{token:key(11)}),trade(14,40,{quote:key(0)}),
    trade(15,40,{creator:key(11)}),trade(16,40,{user:entry.creator}),trade(17,40,{user:key(13)})]){
    assert.equal(eligibleTrade(bad,entry,sweep),null)
  }
  ok.transaction.message.accountKeys[1].signer=true
  assert.equal(eligibleTrade(ok,entry,sweep),null)
})

test('one fee day counts once, two distinct UTC days cap weight at 3 and reuse evidence',async t=>{
  assert.equal((await fixture(t,[]).run())[0].weight,1)
  const today=[trade(10,3600),trade(11,43199)]
  assert.equal((await fixture(t,today).run())[0].weight,2)
  const f=fixture(t,[...today,trade(12,43201),trade(13,day*2)])
  const [row]=await f.run()
  assert.equal(row.weight,3)
  assert.deepEqual(row.days,[
    {day:21000,signature:signature(10),fee:'30000'},
    {day:20999,signature:signature(12),fee:'30000'}
  ])
  const count=f.calls.length
  assert.deepEqual(await f.run(),[row])
  assert.equal(f.calls.length,count)
})

test('resume a bounded scan without counting partial work or charging twice',async t=>{
  const f=fixture(t,[...Array.from({length:18},(_,i)=>trade(10+i,3600+i,{fee:0})),trade(28,7200)])
  assert.deepEqual(await f.run(),[])
  assert.equal(f.calls.length,14)
  assert.equal((await f.run())[0].weight,2)
  assert.equal(f.calls.filter(c=>c[1]===entry.signature).length,1)
  assert.equal(f.calls.some(c=>c[2]===signature(21)),true)
})
test('do not silently drop missing receipts or a mismatched launch',async t=>{
  const f=fixture(t,[trade(10,60)])
  f.transactions.delete(signature(10))
  await assert.rejects(f.run(),{code:503})
  f.transactions.set(signature(10),trade(10,60))
  assert.equal((await f.run())[0].weight,2)
  const g=fixture(t,[])
  g.transactions.get(entry.signature).transaction.message.instructions[0].accounts[16]=key(55)
  await assert.rejects(g.run(),{code:503})
})

test('canonical Pump AMM v2 buy, exact buy and sell count only signed creator fees',()=>{
  assert.equal(rewardPool(entry.token,entry.mint),pool)
  for(const method of ['buy_v2','buy_exact_quote_in_v2','sell_v2']){
    for(const route of [false,true]){
      const tx=poolTrade(12,100,{route,method,fee:9007199254740993n})
      assert.deepEqual(eligibleTrade(tx,entry,sweep),{
        token:entry.token,creator:entry.creator,quote:entry.mint,trader,fee:'9007199254740993'})
    }
  }
  for(const opts of [{address:key(35)},{fee:0},{base:0},{quote:0},{creator:key(36)},{user:entry.creator}]){
    assert.equal(eligibleTrade(poolTrade(12,100,opts),entry,sweep),null)
  }
})

test('reject forged, mismatched or truncated AMM events, wrong swap and sibling CPI',()=>{
  for(const alter of [
    (swap,event)=>event.accounts=[authority],
    (swap,event)=>event.programId=pump,
    (swap,event)=>event.stackHeight=1,
    (swap,event)=>event.data=encode(bytes(event.data).subarray(0,368)),
    (swap,event)=>event.data='*',
    (swap,event)=>event.data=poolTrade(4,100,{method:'sell_v2'}).meta.innerInstructions[0].instructions[0].data,
    swap=>swap.accounts[0]=key(20),
    swap=>swap.accounts[1]=key(8),
    swap=>swap.accounts[3]=key(9),
    swap=>swap.accounts[4]=key(10),
    swap=>swap.accounts[15]=authority,
    swap=>swap.programId=pump,
    swap=>swap.data=encode(Buffer.alloc(24)),
    (swap,event,msg)=>msg.accountKeys[1].signer=false,
  ]){
    const tx=poolTrade(12,100)
    const msg=tx.transaction.message
    alter(msg.instructions[0],tx.meta.innerInstructions[0].instructions[0],msg)
    assert.equal(eligibleTrade(tx,entry,sweep),null)
  }
  const routed=poolTrade(12,100,{route:true})
  routed.meta.innerInstructions[0].instructions.splice(1,0,{programId:key(60),stackHeight:2})
  assert.equal(eligibleTrade(routed,entry,sweep),null)
})

test('one shared day cap across migration and exclusion of project wallets on both venues',async t=>{
  const curve=trade(15,day),sameDay=poolTrade(14,day-100),today=poolTrade(13,60)
  const migrated=fixture(t,[curve],[today,sameDay])
  assert.deepEqual((await migrated.run())[0].days.map(d=>d.signature),[signature(15),signature(13)])
  assert.equal((await fixture(t,[curve],[sameDay]).run())[0].weight,2)
  const treasury=key(51),owner=key(52),sponsor=key(53)
  const blocked=[treasury,owner,sponsor]
  const ownTrade=trade(20,day,{user:treasury})
  ownTrade.transaction.message.accountKeys[0].pubkey=treasury
  const f=fixture(t,[ownTrade],[poolTrade(19,50,{user:sponsor}),poolTrade(18,80,{user:owner})])
  assert.equal((await f.run())[0].weight,3)
  assert.equal((await f.run(blocked))[0].weight,1)
  const n=f.calls.length
  assert.equal((await f.run([...blocked].reverse()))[0].weight,1)
  assert.equal(f.calls.length,n)
  for(const tx of [today,curve]){
    tx.transaction.message.accountKeys.push({pubkey:treasury,signer:true})
    assert.equal(eligibleTrade(tx,entry,sweep,blocked),null)
  }
})

test('resume a partial migrated-pool scan within the original 14-call budget',async t=>{
  const rejected=Array.from({length:15},(_,i)=>poolTrade(10+i,100+i,{fee:0}))
  const f=fixture(t,[],[...rejected,poolTrade(25,300)])
  assert.deepEqual(await f.run(),[])
  assert.equal(f.calls.length,14)
  const [score]=await f.run()
  assert.equal(score.weight,2)
  assert.deepEqual(score.days,[{day:21000,signature:signature(25),fee:'123'}])
  assert.equal(f.calls.filter(c=>c[1]===rewardCurve(entry.token)).length,1)
  assert.ok(f.calls.some(c=>c[1]===pool&&c[2]===signature(20)))
})
