import test from 'node:test'
import assert from 'node:assert/strict'
import bs58 from 'bs58'
import {PublicKey, SystemProgram} from '@solana/web3.js'
import {getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID} from '@solana/spl-token'
import * as bundle from '../site/solana-bundle.js'

const {solana}=bundle
const mint=new PublicKey(new Uint8Array(32).fill(7))
const owner=new PublicKey(new Uint8Array(32).fill(9))

test('treasury bundle exports only the shared Solana API',()=>{
  assert.deepEqual(Object.keys(bundle),['solana'])
  assert.ok(Object.isFrozen(solana))
  for(const name of ['Connection','PublicKey','Transaction','TransactionMessage','VersionedTransaction',
    'TransactionInstruction','Buffer','ata','unpackAccount','unpackMint','getTransferFeeConfig',
    'createAssociatedTokenAccountIdempotentInstruction','createSyncNativeInstruction','createCloseAccountInstruction',
    'encodeSignature','decodeSignature','submitSigned']){
    assert.equal(typeof solana[name],'function',name)
  }
  assert.equal(String(solana.SystemProgram.programId),String(SystemProgram.programId))
  assert.equal(typeof solana.ComputeBudgetProgram.setComputeUnitLimit,'function')
})

test('treasury and SDK derive the same vaults for SPL Token and Token-2022',()=>{
  for(const program of [TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID]){
    const expected=getAssociatedTokenAddressSync(mint,owner,true,program)
    const key=p=>new solana.PublicKey(p.toBytes())
    const bundled=program===TOKEN_PROGRAM_ID?solana.TOKEN_PROGRAM_ID:solana.TOKEN_2022_PROGRAM_ID
    assert.equal(String(bundled),String(program))
    assert.equal(String(solana.ata(key(mint),key(owner),true,bundled)),String(expected))
  }
})

test('receipt tracking uses the submitted signature even when the RPC response is lost',async()=>{
  const signature=Uint8Array.from({length:64},(_,n)=>n)
  const id=bs58.encode(signature)
  assert.deepEqual(new Uint8Array(solana.decodeSignature(id)),signature)
  const signed={signature,serialize:()=>new Uint8Array([1,2,3])}
  const calls=[]
  const fakeLedger={
    getBlockHeight:async()=>120,
    sendRawTransaction:async bytes=>{calls.push([...bytes]);throw Error('Disconnected')},
    getSignatureStatuses:async keys=>{
      assert.deepEqual(keys,[id])
      return {value:[{confirmationStatus:'finalized',err:null}]}
    }
  }
  assert.equal(await solana.submitSigned(fakeLedger,signed,160,sig=>calls.push(sig)),id)
  assert.deepEqual(calls,[[1,2,3],id])
})
