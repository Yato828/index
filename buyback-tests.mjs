import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {prepareBuyback,buybackAccounts,validateSwap,buybackLink,jupiterProgram} from './site/buyback.mjs'
import {solana} from './site/solana-bundle.js?v=3'

const {PublicKey,SystemProgram,VersionedTransaction,TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID,encodeSignature}=solana
const {publicKey,privateKey}=generateKeyPairSync('ed25519')
const treasury=String(new PublicKey(publicKey.export({format:'der',type:'spki'}).subarray(-32)))
const addr=n=>String(new PublicKey(new Uint8Array(32).fill(n)))
const token=addr(9),program=String(TOKEN_2022_PROGRAM_ID)
const {source,destination}=buybackAccounts(treasury,token,program)
const sol='So11111111111111111111111111111111111111112',spl=String(TOKEN_PROGRAM_ID)
const exact=[treasury,source,destination,sol,token,spl,program,jupiterProgram,addr(4),jupiterProgram,addr(5)]
const route=Buffer.from('u2T6zDHErxRAQg8AAAAAAOS742gLAAAAMgAAAAAAAQAAAMEAECcAAQ==','base64')
const pumpAmm='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'
const volume=String(PublicKey.findProgramAddressSync([
  Buffer.from('user_volume_accumulator'),new PublicKey(treasury).toBytes()
],new PublicKey(pumpAmm))[0])
const opts={treasury,token,lamports:'1000000'}
const valid={...opts,source,destination,program,accounts:exact,data:route}

test('buyback binds Jupiter exact-input instruction to treasury, WSOL and canonical destination',()=>{
  assert.deepEqual(validateSwap(valid),{minOut:'48759373514',expectedOut:'49004395492'})
  assert.equal(buybackLink(token),'https://jup.ag/swap/SOL-'+token)
  assert.throws(()=>buybackLink(token+'?x'))
  const sharedData=Buffer.from('d19853937cfed8e90180969800000000001628090000000000320000000000040000002f010078170001470201102701031a980f0003a1010100000010270304','hex')
  const shared=[addr(5),treasury,source,addr(7),addr(8),destination,sol,token,spl,program,addr(4),jupiterProgram,addr(5)]
  assert.equal(validateSwap({...valid,accounts:shared,data:sharedData,lamports:'10000000'}).expectedOut,'600086')
  for(const k of [0,1,2,3,4,5,6,7,9]){
    const accounts=[...exact];accounts[k]=addr(31)
    assert.throws(()=>validateSwap({...valid,accounts}))
  }
  for(const offset of [0,8,24,26,28]){
    const data=Buffer.from(route);data[offset]^=1
    assert.throws(()=>validateSwap({...valid,data}))
  }
  for(const lamports of ['1',0,1.2,'1e6',-1,'18446744073709551616'])assert.throws(()=>validateSwap({...valid,lamports}))
  assert.throws(()=>validateSwap({...valid,destination:addr(7),accounts:exact.with(2,addr(7))}))
})

function setup(t){
  const fetch=globalThis.fetch,wallet=globalThis.GodWallet
  t.after(()=>{globalThis.fetch=fetch;globalThis.GodWallet=wallet})
  const state={events:[],extraDebit:0,modified:false,amount:49004395492n,priceImpactPct:'0.01'}
  globalThis.GodWallet={address:treasury,async sign(tx,owner){
    assert.equal(owner,treasury)
    state.events.push('wallet')
    if(state.modified)tx.message.recentBlockhash=addr(22)
    tx.signatures[0]=sign(null,tx.message.serialize(),privateKey)
    return tx.serialize()
  }}
  const account=(owner,data=Buffer.alloc(0),lamports=10000000)=>({owner,data:[data.toString('base64'),'base64'],lamports,rentEpoch:0,executable:false})
  const mint=Buffer.alloc(82);mint[44]=6;mint[45]=1
  const payer=String(SystemProgram.programId),rent=2039280,fee=12000
  globalThis.fetch=async(url,options)=>{
    if(String(url).startsWith('https://api.jup.ag/swap/v2/build?')){
      const params=new URL(url).searchParams
      assert.equal(params.get('inputMint'),sol)
      assert.equal(params.get('outputMint'),token)
      assert.equal(params.get('taker'),treasury)
      assert.equal(params.get('amount'),opts.lamports)
      return Response.json({inputMint:sol,outputMint:token,inAmount:opts.lamports,outAmount:'49004395492',
        otherAmountThreshold:'48759373515',swapMode:'ExactIn',slippageBps:50,priceImpactPct:state.priceImpactPct,
        routePlan:[{swapInfo:{label:'Example'}}],
        setupInstructions:[{programId:payer,data:'ignored'}],
        swapInstruction:{programId:jupiterProgram,data:route.toString('base64'),
          accounts:[...exact,...(state.volume?[pumpAmm,volume]:[])].map((pubkey,i)=>({pubkey,isSigner:i===0,isWritable:[1,2].includes(i)||pubkey===volume}))}})
    }
    assert.match(url,/^https:\/\/solana-rpc\.publicnode\.com\/?$/)
    const {id,method,params}=JSON.parse(options.body)
    const reply=result=>Response.json({jsonrpc:'2.0',id,result})
    const wrap=value=>reply({context:{slot:100},value})
    switch(method){
      case 'getGenesisHash':return reply('5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')
      case 'getAccountInfo':return wrap(account(program,mint))
      case 'getLatestBlockhash':return wrap({blockhash:addr(8),lastValidBlockHeight:250})
      case 'getFeeForMessage':return wrap(fee)
      case 'getMultipleAccounts':return wrap(params[0].map(k=>k===treasury?account(payer):null))
      case 'getMinimumBalanceForRentExemption':assert.equal(params[0],137);return reply(682375)
      case 'simulateTransaction':{
        assert.deepEqual(params[1].accounts.addresses,[treasury,source,destination,...(state.volume?[volume]:[])])
        const tx=VersionedTransaction.deserialize(Buffer.from(params[0],'base64'))
        assert.equal(tx.message.compiledInstructions.length,8)
        assert.equal(tx.message.header.numRequiredSignatures,1)
        const out=Buffer.alloc(165)
        out.set(new PublicKey(token).toBytes());out.set(new PublicKey(treasury).toBytes(),32)
        out.writeBigUInt64LE(state.amount,64);out[108]=1
        const accounts=[account(payer,Buffer.alloc(0),9000000-fee-rent-state.extraDebit),null,account(program,out,rent)]
        if(state.volume){
          const data=Buffer.alloc(137)
          data.write('56ff700e66359afa',0,'hex')
          data.set(new PublicKey(treasury).toBytes(),8)
          accounts.push(account(pumpAmm,data,state.volume))
          accounts[0].lamports-=state.volume
        }
        return wrap({err:null,logs:[],accounts})
      }
      case 'getBlockHeight':return reply(100)
      case 'sendTransaction':{
        const tx=VersionedTransaction.deserialize(Buffer.from(params[0],'base64'))
        assert.equal(encodeSignature(tx.signatures[0]),state.registered)
        state.events.push('broadcast')
        return reply(state.registered)
      }
      case 'getSignatureStatuses':return wrap([{slot:101,confirmations:1,err:null,confirmationStatus:'confirmed'}])
      default:assert.fail('Unexpected RPC '+method)
    }
  }
  return state
}
test('Jupiter purchase uses a reviewed local transaction and registers before broadcasting once',async t=>{
  const s=setup(t)
  const p=await prepareBuyback(opts)
  assert.equal(p.rentLamports,'2039280')
  assert.equal(p.feeLamports,'12000')
  assert.equal(p.expectedOut,'49004395492')
  assert.deepEqual(s.events,[])
  const sent=await p.send(signature=>{s.events.push('tracked');assert.equal(signature,s.registered)},async(sig,expiry)=>{
    s.events.push('reserved');assert.equal(expiry,250);s.registered=sig
  })
  assert.equal(sent,s.registered)
  assert.deepEqual(s.events,['wallet','reserved','broadcast','tracked'])
  await assert.rejects(p.send(),/Already/)
})
test('unexpected debit, poor fill, altered transaction or failed reservation cannot submit',async t=>{
  const s=setup(t)
  s.extraDebit=10
  await assert.rejects(prepareBuyback(opts),/Unexpected SOL debit/)
  s.extraDebit=0;s.priceImpactPct='0.2'
  await assert.rejects(prepareBuyback(opts),/price impact/)
  s.priceImpactPct='0';s.amount=1n
  await assert.rejects(prepareBuyback(opts),/minimum/)
  s.amount=49004395492n;s.modified=true
  await assert.rejects((await prepareBuyback(opts)).send(),/modified/)
  s.modified=false
  await assert.rejects((await prepareBuyback(opts)).send(assert.fail,async()=>{throw Error('reservation conflict')}),/conflict/)
  const p=await prepareBuyback(opts)
  globalThis.GodWallet.address=addr(5)
  await assert.rejects(p.send(),/treasury/)
  assert.deepEqual(s.events,['wallet','wallet'])
})
test('review includes only independently verified additional Pump volume rent',async t=>{
  const s=setup(t)
  s.volume=682375
  assert.equal((await prepareBuyback(opts)).rentLamports,String(2039280+s.volume))
  s.volume++
  await assert.rejects(prepareBuyback(opts),/Pump account or rent/)
  assert.deepEqual(s.events,[])
})
