import test from 'node:test'
import assert from 'node:assert/strict'
import {submit} from './transaction.mjs'
const signed={signature:'local',serialize:()=>Buffer.from('test')}
test('expired wallet review never goes to RPC',async()=>{
  await assert.rejects(submit({getBlockHeight:async()=>100},signed,102,assert.fail,String),/expired/)
})
test('a failed confirmation cannot be displayed as success',async()=>{
  const network={
    getBlockHeight:async()=>100,
    sendRawTransaction:async()=>'wrong',
    getSignatureStatuses:async keys=>{
      assert.deepEqual(keys,['local'])
      return {value:[{confirmationStatus:'confirmed',err:{InstructionError:[0,1]}}]}
    }
  }
  await assert.rejects(submit(network,signed,200,sig=>assert.equal(sig,'local'),String),/failed on Solana/)
})
