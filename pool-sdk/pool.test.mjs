import bs58 from 'bs58'
import test from 'node:test'
import assert from 'node:assert/strict'
import {PublicKey,Transaction,Keypair} from '@solana/web3.js'
import {TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID,getAssociatedTokenAddressSync as ata} from '@solana/spl-token'
import {CREATE_CPMM_POOL_PROGRAM as programId,getCpmmPdaAmmConfigId,getCreatePoolKeys} from '@raydium-io/raydium-sdk-v2'
const bundle='../site/cpmm-bundle.js'
const key=n=>new PublicKey(new Uint8Array(32).fill(n))
const wallet=Keypair.generate()
const owner=wallet.publicKey,a=key(2),b=key(3)
const configId=getCpmmPdaAmmConfigId(programId,0).publicKey
const keys=getCreatePoolKeys({programId,configId,mintA:a,mintB:b})
const account=(program,data)=>({data:[data.toString('base64'),'base64'],executable:false,owner:program.toBase58(),lamports:1,rentEpoch:0})
test('pool amount conversion never rounds amounts or accepts invalid input',async ()=>{
  const {units}=await import(bundle+'?amount')
  assert.equal(units('18446744073.709551615',9).toString(),'18446744073709551615')
  for(const value of ['0','-1','0.0000000001','1e9','18446744073.709551616'])assert.throws(()=>units(value,9))
})
test('build the official instruction for both mint orders and reject missing signatures',async t=>{
  const accounts=new Map()
  for(const [mint,program,decimals] of [[a,TOKEN_PROGRAM_ID,6],[b,TOKEN_2022_PROGRAM_ID,9]]){
    const data=Buffer.alloc(82)
    data[44]=decimals; data[45]=1
    accounts.set(mint.toBase58(),account(program,data))
    const vault=Buffer.alloc(165)
    vault.set(mint.toBytes());vault.set(owner.toBytes(),32)
    vault.writeBigUInt64LE(100000000000n,64);vault[108]=1
    accounts.set(ata(mint,owner,false,program).toBase58(),account(program,vault))
  }
  const cfg=Buffer.alloc(236)
  cfg.writeBigUInt64LE(2500n,12)
  accounts.set(configId.toBase58(),account(programId,cfg))
  const original=globalThis.fetch
  t.after(()=>{globalThis.fetch=original})
  let transaction,verified
  globalThis.fetch=async (url,options)=>{
    const {id,method,params}=JSON.parse(options.body)
    const reply=result=>Response.json({jsonrpc:'2.0',id,result})
    const wrap=value=>reply({context:{slot:1},value})
    switch(method){
      case 'getGenesisHash':return reply('5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')
      case 'getMultipleAccounts':return wrap(params[0].map(k=>accounts.get(k)||null))
      case 'getBalance':return wrap(1000000000)
      case 'getLatestBlockhash':return wrap({blockhash:key(4).toBase58(),lastValidBlockHeight:300})
      case 'getBlockHeight':return reply(100)
      case 'simulateTransaction':
        transaction=Transaction.from(Buffer.from(params[0],'base64'))
        return wrap({err:null,logs:[],accounts:[{...account(programId,Buffer.alloc(0)),lamports:800000000}]})
      case 'getSignatureStatuses':return wrap([{slot:101,confirmations:1,err:null,confirmationStatus:'confirmed'}])
      case 'sendTransaction':{
        const signed=Transaction.from(Buffer.from(params[0],'base64'))
        assert.ok(signed.verifySignatures())
        assert.ok(signed.serializeMessage().equals(transaction.serializeMessage()))
        verified=true
        return reply(bs58.encode(signed.signature))
      }
      default:assert.fail('Unexpected RPC method '+method)
    }
  }
  const {preparePool}=await import(bundle+'?simulated')
  const common={address:owner.toBase58(),token:a.toBase58(),quote:b.toBase58(),baseAmount:'1.5',quoteAmount:'3'}
  for(const args of [common,{...common,token:common.quote,quote:common.token,baseAmount:'3',quoteAmount:'1.5'}]){
    const tx=await preparePool(args)
    assert.equal(tx.pool,keys.poolId.toBase58())
    assert.equal(tx.cost,0.2)
    assert.equal(tx.fee,0.25)
    const ix=transaction.instructions.at(-1)
    assert.ok(ix.programId.equals(programId))
    assert.ok(ix.keys[4].pubkey.equals(a)&&ix.keys[5].pubkey.equals(b))
    assert.equal(ix.data.readBigUInt64LE(8),1500000n)
    assert.equal(ix.data.readBigUInt64LE(16),3000000000n)
    await assert.rejects(tx.send(t=>t.serialize({requireAllSignatures:false}),()=>assert.fail()),/Invalid signature/)
    verified=false
    let tracked
    const signature=await tx.send(t=>{
      const copy=Transaction.from(t.serialize({requireAllSignatures:false}))
      copy.partialSign(wallet)
      return copy.serialize()
    },sig=>{tracked=sig})
    assert.equal(signature,tracked)
    assert.ok(verified)
  }
  await assert.rejects(preparePool({...common,quoteAmount:'99999'}),/Insufficient/)
  accounts.set(keys.poolId.toBase58(),account(programId,Buffer.alloc(637)))
  await assert.rejects(preparePool(common),/already exists/)
})
