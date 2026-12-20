import test from 'node:test'
import assert from 'node:assert/strict'
import {readAmmEvent,rewardPool} from './amm-trade.mjs'
import {readFeeEvent} from '../site/pump-bundle.js'
import {solana} from '../site/solana-bundle.js?v=3'

const encode=solana.encodeSignature
const bytes=s=>Buffer.from(solana.decodeSignature(s))
const key=n=>encode(Buffer.alloc(32,n))
const signature=n=>encode(Buffer.alloc(64,n))
const pump='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
const authority='Ce6TQqeHC9p8KetsN6JsjHK7UTZk7nasjjnr7XxXp9F1'
const entry={token:key(1),creator:key(2),mint:key(3),signature:signature(4),slot:100}
const sweep={signature:signature(5),slot:1000,blockTime:1800000000}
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

function poolEvidence(tx){
  const message=tx.transaction.message,group=tx.meta.innerInstructions[0]
  return readAmmEvent(message,group,group.instructions.length-1,entry)
}

test('Pump TradeEvent CPI returns SPL quote fee without losing precision',()=>{
  const ix=event({fee:9007199254740993n})
  assert.deepEqual(readFeeEvent(ix),{token:entry.token,creator:entry.creator,quote:entry.mint,trader,fee:'9007199254740993'})
  for(const bad of [{...ix,programId:key(12)},{...ix,accounts:[key(12)]},
    {...ix,data:encode(Buffer.alloc(400,4))},event({fee:0}),event({amount:0}),event({out:0})]){
    assert.equal(readFeeEvent(bad),null)
  }
})

test('canonical Pump AMM v2 buy, exact buy and sell count only signed creator fees',()=>{
  assert.equal(rewardPool(entry.token,entry.mint),pool)
  for(const method of ['buy_v2','buy_exact_quote_in_v2','sell_v2']){
    for(const route of [false,true]){
      const tx=poolTrade(12,100,{route,method,fee:9007199254740993n})
      assert.deepEqual(poolEvidence(tx),{
        token:entry.token,creator:entry.creator,quote:entry.mint,trader,fee:'9007199254740993'})
    }
  }
  for(const opts of [{address:key(35)},{fee:0},{base:0},{quote:0},{creator:key(36)}]){
    assert.equal(poolEvidence(poolTrade(12,100,opts)),null)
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
    assert.equal(poolEvidence(tx),null)
  }
  const routed=poolTrade(12,100,{route:true})
  routed.meta.innerInstructions[0].instructions.splice(1,0,{programId:key(60),stackHeight:2})
  assert.equal(poolEvidence(routed),null)
})
