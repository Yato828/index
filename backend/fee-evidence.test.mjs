import assert from 'node:assert/strict'
import test from 'node:test'
import {readSweep,verifyFeeDeposit} from './fee-evidence.mjs'

// The sweep accounts and event bytes come from running the Pump program in
// LiteSVM with 100,000,000 synthetic lamports in the curve creator-fee bucket.
// RPC envelopes and signatures are test data only.
const pump='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
const system='11111111111111111111111111111111'
const authority='Ce6TQqeHC9p8KetsN6JsjHK7UTZk7nasjjnr7XxXp9F1'
const mint='4pgMRZ4Ueo6YgwP7En9QzL9HP98rk7Bn8Jn9X2pZpump'
const creator='2DYKaRPBeNM5WdW8rNsYEktjPrnd89Mm4Lzp3qonSzoj'
const treasury='2RJD1KnDRGEkvuFfAGrJ7PD28LRE9LRDjZznDywagzmr'
const curve='Bo7y3tHzXczRyfgAKkRR2ncUZmYN9femoRsfivACbxMK'
const vault='84UycNuBmMfpKdf6k21aaAbEUeYVGL75uNUPGXWNYz1K'
const signature='32acN4jvkNEGnU1QuTZx2U8BFLdxJMfJPtyVHsDnvGxgnC8Kn9gVd6TpbofWWjCuXiEZyesEaSgHs3njsZxr3tLk'
const sourceSignature='33k8aLHMyRtJfT8Jpovwzm3euxSG5KZwKXffudwGN54QX8nsYpF3VQtnCc4ruRFKbTiGW5MsTtCYPQVPd92Gewim'
const options={signature,mint,creator,treasury,bps:2000}
const feeLamports=100_000_000,lamports=20_000_000

function fixture(split=false){
  const sweep={programId:pump,data:'6WnrsKuUXDK',accounts:[
    creator,'4wTV1YmiEkRvAtNtsSGPtUrqRYQMe5SKy2uB4Jjaxnjf',mint,'So11111111111111111111111111111111111111112',
    'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',system,
    curve,'HBe1FmrQHWgPu7zehrsGrUEJnALp69B4d11GmJr9rwtT',vault,'7kmi1HPkntSLwcTGn8BVpExoDKAE83apcYY8tkxw7Ay4',authority,pump
  ]}
  const event={programId:pump,stackHeight:2,data:'XdR7KBPV264BRuy4hfbFYKmSEWFVNbKgdhDg28UJETNzmxH9NJznveCAh5b144vQddxFEwJKdzj8dRTzQVW2qsGJDBsFU3wwUB4QsWVqdCcGd6NzcMQkZ8V27n65BNJpYZZBxZGKW3pD7TUUeWW5tb5kHeXg9sXoz9oM6qu6YHkcbmYt7rTU4CFhGKca8udH6MMdCHw8C8hoTL4LHZJxRR4ccpSt'}
  const collect={programId:pump,data:'4MsYv8onxfd',accounts:[creator,vault,system,authority,pump]}
  const transfer=(source,destination,amount)=>({programId:system,parsed:{type:'transfer',info:{source,destination,lamports:amount}}})
  const withdrawal={...transfer(vault,creator,feeLamports),stackHeight:2}
  const deposit=transfer(creator,treasury,lamports)
  const budget={programId:'ComputeBudget111111111111111111111111111111'}
  const accountKeys=[creator,treasury,vault,curve].map((pubkey,i)=>({pubkey,signer:i===0,writable:true}))
  const source={
    slot:500,blockTime:1800000000,
    transaction:{signatures:[split?sourceSignature:signature],message:{accountKeys,instructions:[budget,sweep,collect]}},
    meta:{err:null,preBalances:[1000000000,0,0,100860050],postBalances:[1099665400,0,329600,860050],
      innerInstructions:[{index:1,instructions:[event]},{index:2,instructions:[withdrawal]}]}
  }
  const payment=split?{
    slot:501,blockTime:1800000001,
    transaction:{signatures:[signature],message:{accountKeys,instructions:[budget]}},
    meta:{err:null,preBalances:source.meta.postBalances,postBalances:[1099660400,0,329600,860050]}
  }:source
  payment.transaction.message.instructions.push(deposit)
  payment.meta.postBalances[0]-=lamports
  payment.meta.postBalances[1]+=lamports
  async function chain(method,params){
    if(method==='getGenesisHash')return '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
    assert.equal(method,'getTransaction')
    assert.equal(params[1].commitment,'finalized')
    assert.equal(params[1].encoding,'jsonParsed')
    return params[0]===sourceSignature?source:payment
  }
  return {chain,source,payment,sweep,collect,event,withdrawal,deposit}
}

test('qualify only the swept mint, excluding other funds in the same creator vault',async()=>{
  const f=fixture()
  f.withdrawal.parsed.info.lamports+=777
  f.source.meta.preBalances[2]+=777
  f.source.meta.postBalances[0]+=777
  assert.deepEqual(await verifyFeeDeposit(f.chain,options),{
    signature,sourceSignature:signature,slot:500,blockTime:1800000000,
    sourceSlot:500,sourceBlockTime:1800000000,feeLamports,lamports
  })
})

test('read collection independently and match the later exact treasury payment',async()=>{
  const f=fixture(true)
  assert.deepEqual(await readSweep(f.chain,{mint,creator,signature:sourceSignature}),{
    signature:sourceSignature,slot:500,blockTime:1800000000,feeLamports,venue:'curve'
  })
  const deposit=await verifyFeeDeposit(f.chain,{...options,sourceSignature})
  assert.equal(deposit.sourceSlot,500)
  assert.equal(deposit.slot,501)
  assert.equal(deposit.lamports,lamports)
  f.payment.slot=499
  await assert.rejects(verifyFeeDeposit(f.chain,{...options,sourceSignature}),/after collection/)
})

function ammFixture(){
  const f=fixture(true)
  const program='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'
  const spl='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',native='So11111111111111111111111111111111111111112'
  const ata='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
  const global='ADyA8hdefvWN2dbGGWFotbzWxrAvLW83WG6QCVXvJKqw',events='GS4CU59F31iL7aR2Q8zVS8DRrcRnXX1yjQ66TqNVQnaR'
  const pool='5NxFCL8AWzt6qsatzaW1c2Z1AkTaJLp3hfVGajeeSqZk',poolQuote='GQCPkg7EYLsjHBpBWKumdY7mok85eS5P3eP9xxQjKro5'
  const recipient='3Eb6YC7HNyBgPWeU77a2aQz57uk3g2yUK4dUAtYFQ5co',vaultQuote='F1Go93t7AsFzyde4hhVDN6h1er69YMMgukXdvUGuaDMq'
  const ownerQuote='HgwonGHNrz6FGPewgQDztY5eFEb5vgS9d3c28HiXJhBf'
  const create={programId:ata,parsed:{type:'createIdempotent',info:{
    source:creator,wallet:creator,mint:native,tokenProgram:spl,account:ownerQuote
  }}}
  const close={programId:spl,parsed:{type:'closeAccount',info:{account:ownerQuote,owner:creator,destination:creator}}}
  const sweep={programId:program,data:'6WnrsKuUXDK',accounts:[
    creator,global,pool,native,spl,poolQuote,recipient,vaultQuote,system,ata,events,program
  ]}
  const collect={programId:program,data:'ToNg27JNfmT',accounts:[
    native,spl,creator,recipient,vaultQuote,ownerQuote,events,program
  ]}
  const event={programId:program,stackHeight:2,data:'A6hvucYmBYpcaz4dHngnabJx8Us4eiZeEP5X35ZZ5hZcTifz8d2KPwbEc6KoRkg8i1ZfT3Ygi6gtBC6CAsUB1tucwnfep6fbjZVpzQCpfzDA2pXj3wTAZjtR5UBCAkN12rpc4eni1B7V1TCsBa3rN6zMd6cJk2GMeFwm7DuzDf1ePYbqUje77KPL8RzXj5qHwB6pBbUUtXjs15Xs1WZtLKik1NfPt6iGzFGkZzsbXgbq5aNJNj3LTyR3BUruyZtwMBCupDs6'}
  function checked(source,destination,authority,amount){
    const tokenAmount={amount:String(amount),decimals:9}
    return {programId:spl,stackHeight:2,parsed:{type:'transferChecked',info:{source,destination,authority,mint:native,tokenAmount}}}
  }
  const swept=checked(poolQuote,vaultQuote,pool,feeLamports)
  // Collection also includes 777 lamports from a different mint.
  const paid=checked(vaultQuote,ownerQuote,recipient,feeLamports+777)
  f.source.transaction.message={
    accountKeys:[creator,ownerQuote,vaultQuote,poolQuote].map((pubkey,i)=>({pubkey,writable:true,signer:i===0})),
    instructions:[create,sweep,collect,close]
  }
  f.source.meta={err:null,preBalances:[1000000000,0,2039280+777,feeLamports+2039280],
    postBalances:[1000000000+feeLamports+777-5000,0,2039280,2039280],
    innerInstructions:[{index:1,instructions:[swept,event]},{index:2,instructions:[paid]}]}
  return {...f,sweep,collect,create,close,event,swept,paid}
}

test('credit only the canonical WSOL pool sweep before a separate native SOL deposit',async()=>{
  for(const type of ['create','createIdempotent']){
    const f=ammFixture()
    f.create.parsed.type=type
    const sweep=await readSweep(f.chain,{mint,creator,signature:sourceSignature})
    assert.equal(sweep.venue,'amm')
    assert.equal(sweep.feeLamports,feeLamports)
    const payment=await verifyFeeDeposit(f.chain,{...options,sourceSignature})
    assert.equal(payment.lamports,lamports)
  }
})

test('reject a noncanonical pool, missing unwrap, incorrect vault or overstated WSOL amount',async()=>{
  for(const change of [
    f=>{f.sweep.accounts[2]=curve},
    f=>{f.sweep.accounts[3]=mint},
    f=>{f.collect.accounts[4]=vault},
    f=>{f.create.parsed.type='recoverNested'},
    f=>{f.create.parsed.info.wallet=treasury},
    f=>{f.close.parsed.info.destination=treasury},
    f=>{f.source.meta.preBalances[1]=1},
    f=>{f.source.meta.postBalances[1]=1},
    f=>{f.source.meta.postBalances[3]++},
    f=>{f.event.data=f.event.data.slice(0,-1)+'1'},
    f=>{f.swept.parsed.info.tokenAmount.amount='99999999'},
    f=>{f.paid.parsed.info.authority=creator},
    f=>{f.paid.parsed.info.tokenAmount.amount='99999999'}
  ]){
    const f=ammFixture()
    change(f)
    await assert.rejects(readSweep(f.chain,{mint,creator,signature:sourceSignature}),{code:400},String(change))
  }
})

test('reject ambiguous, unrelated or unsuccessful receipts',async()=>{
  for(const change of [
    f=>{f.source.meta.err='failed'},
    f=>{f.source.transaction.signatures[0]=sourceSignature},
    f=>{f.source.transaction.message.accountKeys[0].signer=false},
    f=>{f.source.transaction.message.instructions.splice(1,1)},
    f=>{f.source.transaction.message.instructions.push(f.deposit)},
    f=>{f.sweep.accounts[2]=treasury},
    f=>{f.sweep.accounts[3]=mint},
    f=>{f.sweep.data='4MsYv8onxfd'},
    f=>{f.event.data=f.event.data.slice(0,-1)+'1'},
    f=>{f.event.programId=system},
    f=>{f.event.stackHeight=3},
    f=>{f.collect.accounts[1]=treasury},
    f=>{f.collect.programId=system},
    f=>{f.withdrawal.parsed.info.lamports--},
    f=>{f.source.meta.postBalances[3]++},
    f=>{f.deposit.parsed.info.destination=creator},
    f=>{f.deposit.parsed.info.lamports++},
    f=>{f.payment.meta.postBalances[1]--},
    f=>{f.payment.meta.postBalances[1]=Number.MAX_SAFE_INTEGER+1}
  ]){
    const f=fixture()
    change(f)
    await assert.rejects(verifyFeeDeposit(f.chain,options),{code:400},String(change))
  }
  await assert.rejects(verifyFeeDeposit(fixture().chain,{...options,bps:1999}),/exact fee share/)
  await assert.rejects(verifyFeeDeposit(async()=>'other',options),/mainnet/)
  await assert.rejects(verifyFeeDeposit(async(m,p)=>m==='getTransaction'?null:fixture().chain(m,p),options),{code:409})
})
