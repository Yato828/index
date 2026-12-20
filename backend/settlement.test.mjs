import test from 'node:test'
import assert from 'node:assert/strict'
import {verifySettlement} from './settlement.mjs'
import {buybackAccounts,jupiterProgram} from '../site/buyback.mjs'
import {solana} from '../site/solana-bundle.js?v=3'

const key=i=>new solana.PublicKey(new Uint8Array(32).fill(i)).toBase58()
const treasury=key(1),token=key(2),creator=key(3)
const native='So11111111111111111111111111111111111111112'
const spl=String(solana.TOKEN_PROGRAM_ID)
const ata='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
const signature=solana.encodeSignature(Buffer.alloc(64,9))
const lamports=23_000_000,depositSlot=56,slot=57
const budget={programId:'ComputeBudget111111111111111111111111111111'}
const payout={treasury,token,creator,signature,lamports,depositSlot,kind:'payout'}
const buyback={...payout,kind:'buyback'}
const instruction=(programId,type,info)=>({programId,parsed:{type,info}})
const pay=destination=>instruction('11111111111111111111111111111111','transfer',{source:treasury,destination,lamports})

function receipt(addresses,instructions,meta){
  const accountKeys=addresses.map((pubkey,i)=>({pubkey,writable:true,signer:i===0}))
  const tx={slot,blockTime:1800000001,meta:{err:null,...meta},transaction:{signatures:[signature],message:{accountKeys,instructions}}}
  async function chain(method,params){
    if(method==='getGenesisHash')return '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
    assert.equal(method,'getTransaction')
    assert.equal(params[0],signature)
    assert.equal(params[1].commitment,'finalized')
    return tx
  }
  return {chain,tx,meta:tx.meta,accountKeys,instructions}
}

test('settlement accepts only an exact, signed, successful payout after the deposit',async()=>{
  const make=()=>receipt([treasury,creator],[budget,pay(creator)],{
    fee:5000,preBalances:[lamports+5000,0],postBalances:[0,lamports]
  })
  assert.deepEqual(await verifySettlement(make().chain,payout),{slot,received:null})
  for(const change of [
    f=>{f.tx.slot=depositSlot},
    f=>{f.accountKeys[0].signer=false},
    f=>{f.meta.err='failure'},
    f=>{f.meta.postBalances[1]--},
    f=>{f.instructions.push(pay(creator))},
    f=>{f.instructions[1].parsed.info.destination=token},
    f=>{f.instructions[1].parsed.info.lamports--}
  ]){
    const f=make()
    change(f)
    await assert.rejects(verifySettlement(f.chain,payout),{code:400})
  }
  await assert.rejects(verifySettlement(async(m,p)=>m==='getTransaction'?null:make().chain(m,p),payout),{code:409})
})

function purchase(existing=false){
  const program=existing?spl:String(solana.TOKEN_2022_PROGRAM_ID)
  const {source,destination}=buybackAccounts(treasury,token,program)
  const create=(account,mint,tokenProgram)=>instruction(ata,'createIdempotent',{source:treasury,wallet:treasury,account,mint,tokenProgram})
  const raw=Buffer.alloc(39)
  raw.write('bb64facc31c4af14',0,'hex')
  raw.writeBigUInt64LE(BigInt(lamports),8)
  raw.writeBigUInt64LE(10_000n,16)
  raw.writeUInt16LE(50,24)
  raw.writeUInt32LE(1,30)
  const swap={programId:jupiterProgram,data:solana.encodeSignature(raw),accounts:[
    treasury,source,destination,native,token,spl,program,jupiterProgram,key(4),jupiterProgram,key(5)
  ]}
  const initial=existing?9_007_199_254_740_992n:0n
  const balance=amount=>({programId:program,owner:treasury,mint:token,accountIndex:2,uiTokenAmount:{amount:String(amount)}})
  const fee=12_000,rent=2_039_280
  return receipt([treasury,source,destination],[
    budget,budget,create(source,native,spl),pay(source),instruction(spl,'syncNative',{account:source}),
    create(destination,token,program),swap,instruction(spl,'closeAccount',{account:source,destination:treasury,owner:treasury})
  ],{
    fee,preBalances:[100_000_000,0,existing?rent:0],postBalances:[100_000_000-lamports-fee-(existing?0:rent),0,rent],
    preTokenBalances:existing?[balance(initial)]:[],postTokenBalances:[balance(initial+9_987n)]
  })
}

test('Jupiter buyback reports raw increase, accounting separately for a new ATA and existing balances',async()=>{
  for(const existing of [true,false]){
    assert.deepEqual(await verifySettlement(purchase(existing).chain,buyback),{slot,received:'9987'})
  }
})
test('Pump AMM first swap allows exact rent for its treasury volume PDA only',async()=>{
  const program='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'
  const address=String(solana.PublicKey.findProgramAddressSync([
    Buffer.from('user_volume_accumulator'),new solana.PublicKey(treasury).toBytes()
  ],new solana.PublicKey(program))[0])
  const rent=682375
  const run=async(change=()=>{})=>{
    const f=purchase()
    f.instructions[6].accounts.push(program,address)
    f.accountKeys.push({pubkey:address,writable:true,signer:false})
    f.meta.preBalances.push(0)
    f.meta.postBalances.push(rent)
    f.meta.postBalances[0]-=rent
    const info={source:treasury,newAccount:address,owner:program,space:137,lamports:rent}
    f.meta.innerInstructions=[{index:6,instructions:[instruction('11111111111111111111111111111111','createAccount',info)]}]
    const chain=(method,params)=>method==='getMinimumBalanceForRentExemption'&&params[0]===137?rent:f.chain(method,params)
    change(info,f)
    return verifySettlement(chain,buyback)
  }
  assert.deepEqual(await run(),{slot,received:'9987'})
  for(const change of [
    i=>{i.owner=token},i=>{i.newAccount=creator},i=>{i.source=creator},i=>{i.space++},
    (i,f)=>{i.lamports++;f.meta.postBalances[3]++;f.meta.postBalances[0]--},
    (i,f)=>{f.meta.innerInstructions[0].index=5},(i,f)=>{f.instructions[6].accounts.pop()}
  ])await assert.rejects(run(change),{code:400})
})

test('reject extra SOL debit, wrong wallet, mismatched swap route, unexpected holdings and insufficient output',async()=>{
  for(const change of [
    f=>{f.meta.postBalances[0]--},
    f=>{f.meta.preBalances[1]=123},
    f=>{f.meta.postBalances[1]=123},
    f=>{f.accountKeys[2].pubkey=creator},
    f=>{f.meta.postTokenBalances[0].uiTokenAmount.amount='9949'},
    f=>{f.meta.postTokenBalances[0].owner=creator},
    f=>{f.meta.postTokenBalances[0].mint=creator},
    f=>{f.meta.preTokenBalances.push({...f.meta.postTokenBalances[0],accountIndex:3})},
    f=>{f.instructions[6].programId=creator},
    f=>{f.instructions[6].accounts[1]=token},
    f=>{f.instructions[6].data='unexpected'},
    f=>{f.instructions[7].parsed.info.destination=creator},
    f=>{f.instructions.push(pay(creator))}
  ]){
    const f=purchase()
    change(f)
    await assert.rejects(verifySettlement(f.chain,buyback),{code:400},String(change))
  }
})
