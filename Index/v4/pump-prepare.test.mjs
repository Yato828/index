import bs58 from 'bs58'
// Offline end-to-end checks of the published artifact. Only synthetic accounts are
// served, and an ephemeral in-memory wallet signs only the offline fixture. All RPC calls are intercepted.
import test from 'node:test'
import assert from 'node:assert/strict'
import {PublicKey,Transaction,Keypair} from '@solana/web3.js'
import {getAssociatedTokenAddressSync,NATIVE_MINT,TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID} from '@solana/spl-token'
import {
  GLOBAL_PDA,GLOBAL_SIZE,QUOTE_CONTROL_PDA,PUMP_PROGRAM_ID,PUMP_AMM_PROGRAM_ID,
  BONDING_CURVE_SIZE,bondingCurvePda,canonicalPumpPoolPdaWithQuote,pumpIdl
} from '@pump-fun/pump-sdk'

const key=n=>new PublicKey(new Uint8Array(32).fill(n))
const wallet=Keypair.generate()
const creator=wallet.publicKey,quote=key(2),baseVault=key(3),quoteVault=key(4)
const pool=canonicalPumpPoolPdaWithQuote(quote,NATIVE_MINT)
const blockhash=key(5).toBase58()
const context={slot:10}
const account=(data,owner=PUMP_PROGRAM_ID)=>({
  data:[data.toString('base64'),'base64'],owner:owner.toBase58(),executable:false,lamports:1,rentEpoch:0
})

function fixtures(migrated){
  const accounts=new Map()
  const put=(key,data,owner)=>accounts.set(key.toBase58(),account(data,owner))
  const pumpAccount=(name,size)=>{
    const data=Buffer.alloc(size)
    data.set(pumpIdl.accounts.find(a=>a.name===name).discriminator)
    return data
  }
  // Pump SDK 4.3.1 Global and BondingCurve layouts, with a SOL-quoted root.
  const global=pumpAccount('Global',GLOBAL_SIZE)
  global[8]=1
  global.writeBigUInt64LE(1073000000000000n,73)
  global.writeBigUInt64LE(30000000000n,81)
  global.writeBigUInt64LE(793100000000000n,89)
  global.writeBigUInt64LE(1000000000000000n,97)
  global[GLOBAL_SIZE-1]=2 // max_curve_depth
  put(GLOBAL_PDA,global)
  accounts.set(QUOTE_CONTROL_PDA.toBase58(),null)
  const mint=Buffer.alloc(82)
  mint[44]=6
  mint[45]=1
  put(quote,mint,TOKEN_2022_PROGRAM_ID)
  const curve=pumpAccount('BondingCurve',BONDING_CURVE_SIZE)
  if(!migrated)global.copy(curve,8,73,97)
  curve.writeBigUInt64LE(1000000000000000n,40)
  curve[48]=Number(migrated)
  curve.set(creator.toBytes(),49)
  put(bondingCurvePda(quote),curve)
  if(migrated){
    const data=Buffer.alloc(261)
    data.set(baseVault.toBytes(),139)
    data.set(quoteVault.toBytes(),171)
    put(pool,data,PUMP_AMM_PROGRAM_ID)
    for(const [vault,token,amount,program] of [
      [baseVault,quote,206900000000000n,TOKEN_2022_PROGRAM_ID],
      [quoteVault,NATIVE_MINT,85000000000n,TOKEN_PROGRAM_ID]
    ]){
      const balance=Buffer.alloc(165)
      balance.set(token.toBytes(),0)
      balance.set(pool.toBytes(),32)
      balance.writeBigUInt64LE(amount,64)
      balance[108]=1 // initialized SPL token account
      put(vault,balance,program)
    }
  }
  return accounts
}

test('prepare creates and simulates a single Pump instruction for each launch route',async t=>{
  const originalFetch=globalThis.fetch
  t.after(()=>{globalThis.fetch=originalFetch})
  let accounts,simulation,feeMessage,verified
  const lookup=address=>{
    assert.ok(accounts.has(address),'Unexpected account read '+address)
    return accounts.get(address)
  }
  globalThis.fetch=async (_url,options)=>{
    const {id,method,params}=JSON.parse(options.body)
    const reply=result=>Response.json({jsonrpc:'2.0',id,result})
    const value=v=>reply({context,value:v})
    switch(method){
      case 'getGenesisHash':return reply('5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')
      case 'getMultipleAccounts':return value(params[0].map(lookup))
      case 'getAccountInfo':return value(lookup(params[0]))
      case 'getLatestBlockhash':return value({blockhash,lastValidBlockHeight:200})
      case 'getBlockHeight':return reply(100)
      case 'getBalance':return value(1_000_000_000)
      case 'getFeeForMessage':
        feeMessage=Buffer.from(params[0],'base64')
        return value(10000)
      case 'simulateTransaction':
        assert.deepEqual(params[1].accounts.addresses,[creator.toBase58()])
        simulation=Transaction.from(Buffer.from(params[0],'base64'))
        return value({err:null,logs:[],accounts:[{...account(Buffer.alloc(0)),lamports:990_000_000}]})
      case 'getSignatureStatuses':return value([{slot:101,confirmations:1,err:null,confirmationStatus:'confirmed'}])
      case 'sendTransaction':{
        const signed=Transaction.from(Buffer.from(params[0],'base64'))
        assert.ok(signed.verifySignatures())
        assert.ok(signed.serializeMessage().equals(feeMessage))
        verified=true
        return reply(bs58.encode(signed.signature))
      }
      default:assert.fail('Unexpected RPC call '+method)
    }
  }
  const {prepare}=await import('../../site/pump-bundle.js')
  await t.test('Missing or SOL quote stops before simulation',async()=>{
    const options={address:creator.toBase58(),name:'Example',symbol:'TEST',uri:'ipfs://example'}
    await assert.rejects(prepare(options),/mint/)
    await assert.rejects(prepare({...options,quoteMint:NATIVE_MINT.toBase58()}),/mint/)
    assert.equal(simulation,undefined)
  })
  for(const route of ['Pump curve','PumpSwap']){
    await t.test(route,async ()=>{
      const migrated=route==='PumpSwap'
      accounts=fixtures(migrated)
      simulation=feeMessage=undefined
      const options={address:creator.toBase58(),name:'Example',symbol:'TEST',uri:'ipfs://example'}
      options.quoteMint=quote.toBase58()
      const launch=await prepare(options)
      assert.equal(launch.quoteMint,options.quoteMint)
      assert.equal(launch.fee,0.00001)
      assert.equal(launch.cost,0.01)
      assert.ok(simulation.serializeMessage().equals(feeMessage))
      assert.ok(simulation.feePayer.equals(creator))
      assert.equal(simulation.instructions.length,1)
      const [instruction]=simulation.instructions
      assert.ok(instruction.programId.equals(PUMP_PROGRAM_ID))
      assert.deepEqual([...instruction.data.subarray(0,8)],pumpIdl.instructions.find(i=>i.name==='create_v2').discriminator)
      const mint=new PublicKey(launch.mint)
      assert.ok(instruction.keys[0].pubkey.equals(mint))
      assert.ok(instruction.keys[2].pubkey.equals(bondingCurvePda(mint)))
      assert.ok(instruction.keys[5].pubkey.equals(creator))
      const expected=[
        quote,getAssociatedTokenAddressSync(quote,bondingCurvePda(mint),true,TOKEN_2022_PROGRAM_ID),
        TOKEN_2022_PROGRAM_ID,QUOTE_CONTROL_PDA,bondingCurvePda(quote),
        ...(migrated?[pool,baseVault,quoteVault]:[])
      ]
      assert.deepEqual(instruction.keys.slice(16).map(k=>k.pubkey.toBase58()),expected.map(k=>k.toBase58()))
      assert.equal(instruction.keys[17].isWritable,true)
      // Return the unchanged, unsigned bytes to exercise the signature guard.
      let walletCalled=false
      await assert.rejects(launch.send(tx=>{
        walletCalled=true
        assert.ok(feeMessage.equals(tx.serializeMessage()))
        assert.equal(tx.signatures[0].signature,null)
        assert.ok(tx.signatures[1].signature)
        return tx.serialize({requireAllSignatures:false})
      },()=>assert.fail('No transaction may be sent')),/Invalid signatures/)
      assert.ok(walletCalled)
      verified=false
      let tracked
      const signature=await launch.send(tx=>{
        const copy=Transaction.from(tx.serialize({requireAllSignatures:false}))
        copy.partialSign(wallet)
        return copy.serialize()
      },sig=>{tracked=sig})
      assert.equal(signature,tracked)
      assert.ok(verified)
    })
  }
})
