import assert from 'node:assert/strict'
import test from 'node:test'
import {createRequire} from 'node:module'
import {validMint,pumpMint} from './site/pools.mjs'
import {evidence,listPools} from './site/evidence.mjs'

const require=createRequire(new URL('./Index/v4/package.json',import.meta.url))
const {PublicKey}=require('@solana/web3.js')
const {getAssociatedTokenAddressSync,TOKEN_2022_PROGRAM_ID,TOKEN_PROGRAM_ID,NATIVE_MINT}=require('@solana/spl-token')
const {PUMP_SDK,PUMP_PROGRAM_ID,PUMP_AMM_PROGRAM_ID,pumpPoolAuthorityPda,bondingCurvePda,
  canonicalPumpPoolPdaWithQuote,pumpIdl}=require('@pump-fun/pump-sdk')
const key=n=>new PublicKey(new Uint8Array(32).fill(n))
const creator=key(230),quote=key(231),base=key(1),mint=String(quote),token=String(base)
const genesis='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
const amm=PUMP_SDK.offlinePumpAmmProgram
function fixture(size=1){
  const accounts=new Map(),reads=[],rows=[],records=[]
  function put(address,owner,size){
    const info={owner:String(owner),data:Buffer.alloc(size),executable:false}
    accounts.set(String(address),info)
    return info
  }
  function putMint(address,program,decimals){
    const info=put(address,program,82)
    info.data[44]=decimals
    info.data[45]=1
    return info
  }
  function vault(address,pool,mint,owner,amount){
    const info=put(address,owner,165)
    info.data.set(mint.toBuffer())
    info.data.set(pool.toBuffer(),32)
    info.data.writeBigUInt64LE(amount,64)
    info.data[108]=1
    return info
  }
  const quoteInfo=putMint(quote,TOKEN_PROGRAM_ID,8)
  for(let i=1;i<=size;i++){
    const base=key(i)
    const baseInfo=putMint(base,TOKEN_2022_PROGRAM_ID,6)
    const curve=put(bondingCurvePda(base),PUMP_PROGRAM_ID,166)
    curve.data.set(pumpIdl.accounts.find(a=>a.name==='BondingCurve').discriminator)
    curve.data[48]=1
    curve.data.set(creator.toBuffer(),49)
    curve.data.set(quote.toBuffer(),83)
    const pool=canonicalPumpPoolPdaWithQuote(base,quote)
    const baseAta=getAssociatedTokenAddressSync(base,pool,true,TOKEN_2022_PROGRAM_ID)
    const quoteAta=getAssociatedTokenAddressSync(quote,pool,true,TOKEN_PROGRAM_ID)
    const state=put(pool,PUMP_AMM_PROGRAM_ID,amm.account.pool.size)
    const data=state.data
    data.set(amm.idl.accounts.find(a=>a.name==='pool').discriminator)
    data.set(pumpPoolAuthorityPda(base).toBuffer(),11)
    data.set(base.toBuffer(),43)
    data.set(quote.toBuffer(),75)
    data.set(baseAta.toBuffer(),139)
    data.set(quoteAta.toBuffer(),171)
    data.set(creator.toBuffer(),211)
    data.fill(255,245,261)
    data.writeBigInt64LE(-20_000_000n,245)
    data.writeBigUInt64LE(1_000_000n,271)
    data.writeBigUInt64LE(2_000_000n,279)
    const baseVault=vault(baseAta,pool,base,TOKEN_2022_PROGRAM_ID,10_000_000n)
    const quoteVault=vault(quoteAta,pool,quote,TOKEN_PROGRAM_ID,500_000_000n)
    rows.push({token:String(base)})
    records.push({curve,state,pool,baseInfo,quoteInfo,baseVault,quoteVault})
  }
  function chain(method,params){
    if(method==='getGenesisHash')return genesis
    assert.equal(method,'getMultipleAccounts')
    assert.equal(params[1].encoding,'base64')
    reads.push(params[0])
    return {value:params[0].map(k=>{
      const a=accounts.get(k)
      return a?{...a,data:[a.data.toString('base64'),'base64']}:null
    })}
  }
  return {chain,rows,reads,accounts,records,...records[0]}
}

test('invalid and wrapped SOL mints stop before Pump reads',async()=>{
  assert.ok(validMint(mint))
  assert.ok(validMint('1'.repeat(31)+'2'))
  for(const value of [null,{},[mint],'1'.repeat(32),'2'.repeat(32),'z'.repeat(44),
    mint+' ',mint+'\n',mint.slice(0,-1)+'0','1'+mint])assert.equal(validMint(value),false)
  assert.ok(validMint(String(NATIVE_MINT)))
  assert.equal(pumpMint(String(NATIVE_MINT)),false)
  for(const pair of [[mint,mint],['',token],[mint,'bad'],[mint,String(NATIVE_MINT)],[String(NATIVE_MINT),token]])
    await assert.rejects(evidence(...pair),/Invalid pair/)
})

test('canonical PumpSwap read distinguishes real liquidity from virtual quotes and fee buckets',async()=>{
  const f=fixture()
  const result=await evidence(mint,token,f)
  assert.equal(result.pump.complete,true)
  assert.equal(result.partial,false)
  assert.deepEqual(result.pools,[{token,quote:mint,venue:'PumpSwap',address:String(f.pool),
    tokenReserve:10,memaqReserve:4.97,priceInMemaq:0.48}])
  assert.equal(f.reads.length,3)
  f.state.data=f.state.data.subarray(0,261)
  assert.equal((await evidence(mint,token,f)).pools[0].memaqReserve,5)
})

test('no reverse pair, mismatched quote, other program or AMM-only listing can add membership',async()=>{
  const f=fixture()
  for(const [q,b] of [[token,mint],[String(creator),token]]){
    const info=await evidence(q,b,f)
    assert.equal(info.found,false)
    assert.deepEqual(info.pools,[])
  }
  f.curve.data[48]=0
  const open=await evidence(mint,token,f)
  assert.equal(open.pump.complete,false)
  assert.deepEqual(open.pools,[])
  f.curve.owner=String(PUMP_AMM_PROGRAM_ID)
  assert.equal((await evidence(mint,token,f)).found,false)
})

test('invalid pool, ATA, mint owner, authority, empty or fee-only reserves do not count as liquidity',async()=>{
  for(const change of [
    f=>f.accounts.delete(String(f.pool)),
    f=>f.state.owner=mint,
    f=>f.state.executable=true,
    f=>f.state.data[0]^=1,
    f=>f.state.data[9]=1,
    ...[11,43,75,139,171].map(at=>f=>f.state.data[at]^=1),
    f=>f.baseVault.data[0]^=1,
    f=>f.quoteVault.data[32]^=1,
    f=>f.baseInfo.owner=mint,
    f=>f.quoteVault.owner=String(TOKEN_2022_PROGRAM_ID),
    f=>f.baseVault.data[108]=2,
    f=>f.baseVault.data.writeBigUInt64LE(0n,64),
    f=>f.quoteVault.data.writeBigUInt64LE(3_000_000n,64),
    f=>f.quoteVault.data.writeBigUInt64LE(0n,64),
    f=>f.state.data.writeBigInt64LE(-500_000_000n,245)
  ]){
    const f=fixture()
    change(f)
    const result=await evidence(mint,token,f)
    assert.equal(result.found,true)
    assert.deepEqual(result.pools,[],String(change))
  }
})

test('a full page batches RPC reads and keeps each pool plus both vaults together',async()=>{
  const f=fixture(100)
  const page=await listPools(mint,f.rows,f)
  assert.equal(page.partial,false)
  assert.equal(page.launches.length,100)
  assert.deepEqual(page.pools.map(p=>p.token),f.rows.map(r=>r.token))
  assert.ok(f.reads.length<=9)
  assert.ok(f.reads.every(r=>r.length<=100))
})

test('partial or unavailable RPC never supplies a fake live pool',async()=>{
  const f=fixture()
  const chain=(...args)=>{
    if(f.reads.length)throw Error('Missing pool')
    return f.chain(...args)
  }
  const d=await evidence(mint,token,{chain})
  assert.equal(d.partial,true)
  assert.equal(d.found,true)
  assert.deepEqual(d.pools,[])
  const badChain=()=>String(creator)
  assert.equal((await evidence(mint,token,{chain:badChain})).unavailable,true)
  const page=await listPools(mint,f.rows,{chain:badChain})
  assert.deepEqual(page,{launches:f.rows,pools:[],partial:true})
})
