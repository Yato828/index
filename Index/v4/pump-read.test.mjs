// Offline checks for the actual browser artifact. No wallet or keypair is used.
import test from 'node:test'
import assert from 'node:assert/strict'
import {PublicKey} from '@solana/web3.js'
import {bondingCurvePda,PUMP_PROGRAM_ID,pumpIdl} from '@pump-fun/pump-sdk'

const address=n=>new PublicKey(new Uint8Array(32).fill(n)).toBase58()
const token=address(1),quote=address(2),creator=address(3)
const genesis='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
const native='So11111111111111111111111111111111111111112'
const mismatch={matched:false,complete:false,creator:''}

function fixture(){
  const data=Buffer.alloc(166)
  data.set(pumpIdl.accounts.find(a=>a.name==='BondingCurve').discriminator)
  data.set(new PublicKey(creator).toBytes(),49)
  data.set(new PublicKey(quote).toBytes(),83)
  return {data:[data.toString('base64'),'base64'],owner:PUMP_PROGRAM_ID.toBase58(),
    executable:false,lamports:1,rentEpoch:0}
}

test('read-only verification of canonical Pump pairs',async t=>{
  let hash='different-cluster',account=fixture(),reads=0
  const original=globalThis.fetch
  t.after(()=>{globalThis.fetch=original})
  globalThis.fetch=async (url,init)=>{
    const {id,method,params}=JSON.parse(init.body)
    let result
    if(method==='getGenesisHash')result=hash
    else {
      assert.equal(method,'getAccountInfo')
      assert.equal(params[0],bondingCurvePda(token).toBase58())
      reads++
      result={context:{slot:1},value:account}
    }
    return Response.json({jsonrpc:'2.0',id,result})
  }
  const {inspectPair,prepare,checkQuote}=await import('../../site/pump-bundle.js')
  for(const invalid of ['',null,undefined,native,PublicKey.default.toBase58()]){
    await assert.rejects(checkQuote(invalid),/mint/)
    await assert.rejects(prepare({address:creator,quoteMint:invalid}),/mint/)
  }
  await assert.rejects(inspectPair(token,quote),/mainnet/)
  await assert.rejects(prepare({address:creator}),/mainnet/)
  assert.equal(reads,0)
  hash=genesis
  assert.deepEqual(await inspectPair(token,token),mismatch)
  assert.deepEqual(await inspectPair(token,quote),{matched:true,complete:false,creator})
  assert.deepEqual(await inspectPair(token,address(4)),{matched:false,complete:false,creator})
  const data=Buffer.from(account.data[0],'base64')
  data[48]=1
  account.data[0]=data.toString('base64')
  assert.deepEqual(await inspectPair(token,quote),{matched:true,complete:true,creator})
  account.owner=creator
  assert.deepEqual(await inspectPair(token,quote),mismatch)
  account=fixture()
  account.executable=true
  assert.deepEqual(await inspectPair(token,quote),mismatch)
  account=fixture()
  account.data[0]=Buffer.alloc(166).toString('base64')
  await assert.rejects(inspectPair(token,quote))
  account=null
  assert.deepEqual(await inspectPair(token,quote),mismatch)
})
