import bs58 from 'bs58'
import {submit} from '../transaction.mjs'
import './polyfill.js'
import {PublicKey,Connection,Transaction,ComputeBudgetProgram,SystemProgram,TransactionInstruction,TransactionMessage,VersionedTransaction} from '@solana/web3.js'
import {getAssociatedTokenAddressSync as ata,unpackMint,unpackAccount,TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID,getTransferFeeConfig,createAssociatedTokenAccountIdempotentInstruction,createSyncNativeInstruction,createCloseAccountInstruction} from '@solana/spl-token'
import {Buffer} from 'buffer'
import {CREATE_CPMM_POOL_PROGRAM as programId,CREATE_CPMM_POOL_FEE_ACC as feeAccount,
  getCpmmPdaAmmConfigId,getCreatePoolKeys,makeCreateCpmmPoolInInstruction,CpmmConfigInfoLayout,CpmmPoolInfoLayout} from '@raydium-io/raydium-sdk-v2'
import BN from 'bn.js'

const endpoint='https://solana-rpc.publicnode.com'
const genesis='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
const configId=getCpmmPdaAmmConfigId(programId,0).publicKey
const native='So11111111111111111111111111111111111111112'
const network=new Connection(endpoint,'confirmed')
// Keep the treasury tools on the same local, pinned SDK as pool creation.
export const solana=Object.freeze({
  PublicKey,Connection,Transaction,ComputeBudgetProgram,SystemProgram,TransactionInstruction,
  TransactionMessage,VersionedTransaction,Buffer,ata,unpackAccount,unpackMint,getTransferFeeConfig,
  TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID,createAssociatedTokenAccountIdempotentInstruction,
  createSyncNativeInstruction,createCloseAccountInstruction,
  encodeSignature:bs58.encode,decodeSignature:bs58.decode,
  submitSigned:(conn,tx,expiry,onSent)=>submit(conn,tx,expiry,onSent,bs58.encode)
})
function keys(token,quote){
  if(token===quote)throw Error('Choose two different mints.')
  const sorted=[new PublicKey(token),new PublicKey(quote)].sort((a,b)=>a.toBuffer().compare(b.toBuffer()))
  const [mintA,mintB]=sorted
  return {mintA,mintB,...getCreatePoolKeys({programId,configId,mintA,mintB})}
}
export function units(input,decimals){
  const text=String(input).trim()
  if(!/^\d{1,20}(\.\d{1,20})?$/.test(text))throw Error('Enter a positive decimal amount.')
  const [whole,fraction='']=text.split('.')
  if(fraction.length>decimals)throw Error('Use at most '+decimals+' decimal places.')
  const amount=new BN(whole+fraction.padEnd(decimals,'0'))
  if(amount.isZero()||amount.bitLength()>64)throw Error('Amount outside the token range.')
  return amount
}
function mintData(key,account){
  if(!account||![TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID].some(p=>p.equals(account.owner)))throw Error('Both addresses must be token mints.')
  const data=unpackMint(key,account,account.owner)
  if(!data.isInitialized||getTransferFeeConfig(data))throw Error('Uninitialized or transfer-fee token. Use Raydium directly.')
  return data
}
export async function inspectPool(token,quote,rpcUrl=endpoint){
  const conn=rpcUrl===endpoint?network:new Connection(rpcUrl,'confirmed')
  const k=keys(token,quote)
  const [pool,a,b]=await conn.getMultipleAccountsInfo([k.poolId,k.vaultA,k.vaultB])
  if(!pool?.owner.equals(programId)||!a||!b)return null
  const data=CpmmPoolInfoLayout.decode(pool.data)
  if(!data.mintA.equals(k.mintA)||!data.mintB.equals(k.mintB)||!data.configId.equals(configId)||
    !data.vaultA.equals(k.vaultA)||!data.vaultB.equals(k.vaultB)||BigInt(data.openTime.toString())>BigInt(Math.floor(Date.now()/1000)))return null
  const balances=[a,b].map((info,i)=>{
    const key=i?'B':'A'
    const account=unpackAccount(k['vault'+key],info,data['mintProgram'+key])
    if(!account.mint.equals(k['mint'+key])||!account.owner.equals(k.authority)||account.isFrozen)return 0
    const fees=['protocolFeesMint','fundFeesMint','creatorFeesMint'].reduce((n,p)=>n+BigInt(data[p+key].toString()),0n)
    return Number(account.amount-fees)/10**data['mintDecimal'+key]
  })
  if(k.mintB.toBase58()===token)balances.reverse()
  if(!balances.every(n=>n>0&&Number.isFinite(n)))return null
  const [tokenReserve,memaqReserve]=balances
  return {address:k.poolId.toBase58(),token,tokenReserve,memaqReserve,priceInMemaq:memaqReserve/tokenReserve,source:'rpc'}
}

export async function preparePool({address,token,quote,baseAmount,quoteAmount}){
  if([token,quote].includes(native))throw Error('Use Raydium directly for SOL pairs.')
  const owner=new PublicKey(address)
  const k=keys(token,quote)
  const [hash,accounts]=await Promise.all([network.getGenesisHash(),network.getMultipleAccountsInfo([k.mintA,k.mintB,configId,k.poolId])])
  if(hash!==genesis)throw Error('Expected Solana mainnet.')
  const [a,b,config,pool]=accounts
  if(pool)throw Error('This Raydium pool already exists. Check the pair again.')
  if(!config?.owner.equals(programId))throw Error('Could not verify Raydium fee settings.')
  const info=CpmmConfigInfoLayout.decode(config.data)
  if(info.disableCreatePool||info.index!==0)throw Error('Pool creation unavailable.')
  const first=k.mintA.toBase58()===token
  const amountA=units(first?baseAmount:quoteAmount,mintData(k.mintA,a).decimals)
  const amountB=units(first?quoteAmount:baseAmount,mintData(k.mintB,b).decimals)
  const userA=ata(k.mintA,owner,false,a.owner),userB=ata(k.mintB,owner,false,b.owner)
  const [ua,ub]=await network.getMultipleAccountsInfo([userA,userB])
  for(const [pubkey,row,program,amount] of [[userA,ua,a.owner,amountA],[userB,ub,b.owner,amountB]]){
    if(!row||unpackAccount(pubkey,row,program).amount<BigInt(amount.toString()))throw Error('Insufficient token balance. You must hold both assets in this wallet.')
  }
  const ix=makeCreateCpmmPoolInInstruction(programId,owner,configId,k.authority,k.poolId,k.mintA,k.mintB,k.lpMint,
    userA,userB,ata(k.lpMint,owner),k.vaultA,k.vaultB,feeAccount,a.owner,b.owner,k.observationId,amountA,amountB,new BN(0))
  const block=await network.getLatestBlockhash()
  const tx=new Transaction({feePayer:owner,...block}).add(ComputeBudgetProgram.setComputeUnitLimit({units:450000}),ix)
  const message=tx.serializeMessage()
  const [simulation,balance]=await Promise.all([network.simulateTransaction(Transaction.from(tx.serialize({requireAllSignatures:false})),undefined,[owner]),network.getBalance(owner)])
  if(simulation.value.err)throw Error('Raydium simulation failed. Check SOL for rent and fees, token support and both balances.')
  const after=simulation.value.accounts?.[0]?.lamports
  if(!Number.isSafeInteger(after)||after>balance)throw Error('Unable to estimate SOL cost. Review again.')
  return {pool:k.poolId.toBase58(),fee:info.tradeFeeRate.toNumber()/10000,cost:(balance-after)/1e9,
    async send(sign,onSent){
      if(await network.getBlockHeight()>=block.lastValidBlockHeight-10)throw Error('Review expired. Please review again.')
      const signed=Transaction.from(await sign(tx))
      if(!message.equals(signed.serializeMessage())||!signed.verifySignatures())throw Error('Invalid signature or modified transaction.')
      return submit(network,signed,block.lastValidBlockHeight,onSent,bs58.encode)
    }}
}
