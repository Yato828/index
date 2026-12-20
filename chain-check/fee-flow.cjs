// Isolated integration check. Only the in-memory ledger receives transactions.
// Run fixtures.cjs beforehand to cache program binaries and account layouts.
const assert=require('node:assert/strict')
const {LiteSVM,FailedTransactionMetadata}=require('litesvm')
const {getTransactionDecoder}=require('@solana/kit')
const {Keypair,Transaction,SystemProgram}=require('@solana/web3.js')
const bs58=require('bs58')
const vm=new LiteSVM()
const creatorKey=Keypair.generate(),treasuryKey=Keypair.generate(),recipient=Keypair.generate()
const creator=String(creatorKey.publicKey),treasury=String(treasuryKey.publicKey)
const mint='4pgMRZ4Ueo6YgwP7En9QzL9HP98rk7Bn8Jn9X2pZpump'
const native='So11111111111111111111111111111111111111112'
const accrued=100_000_003n
const receipts=new Map()
const height=100
let slot=1000

function put(address,programAddress,data,lamports){
  vm.setAccount({address,programAddress,data,space:BigInt(data.length),lamports,executable:false})
}
function seed(curve){
  for(const [key,row] of Object.entries(require('./fixtures.json'))){
    if(row.program){vm.addProgram(key,Buffer.from(row.program,'base64'));continue}
    const data=Buffer.from(row.data[0],'base64')
    let lamports=BigInt(row.lamports)
    if(key===curve){
      // Pump 4.3.1 BondingCurve offsets for creator and native creator_fee.
      assert.equal(data.readBigUInt64LE(125),0n)
      creatorKey.publicKey.toBuffer().copy(data,49)
      data.writeBigUInt64LE(accrued,125)
      lamports+=accrued
    }
    put(key,row.owner,data,lamports)
  }
  const wsol=Buffer.alloc(82)
  wsol[44]=9
  wsol[45]=1
  put(native,'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',wsol,2039280n)
  vm.airdrop(creator,1_000_000_000n)
  vm.warpToSlot(BigInt(slot))
  const clock=vm.getClock()
  clock.unixTimestamp=BigInt(Math.floor(Date.now()/1000))
  vm.setClock(clock)
}

function account(key){
  const row=vm.getAccount(key)
  return row?.data?{owner:row.programAddress,lamports:Number(row.lamports),executable:row.executable,
    data:[Buffer.from(row.data).toString('base64'),'base64'],rentEpoch:0}:null
}
const balance=key=>account(key)?.lamports||0
function execute(bytes,simulate,requested=[]){
  const decoded=getTransactionDecoder().decode(bytes)
  const tx=Transaction.from(bytes),message=tx.compileMessage(),keys=message.accountKeys.map(String)
  const preBalances=keys.map(balance)
  if(!simulate)assert(tx.verifySignatures())
  let result
  try{
    vm.withSigverify(!simulate)
    result=simulate?vm.simulateTransaction(decoded):vm.sendTransaction(decoded)
  }finally{vm.withSigverify(true)}
  if(result instanceof FailedTransactionMetadata)throw Error(result.meta().logs().join('\n'))
  if(simulate)return {err:null,logs:result.meta().logs(),accounts:requested.map(address=>{
    const row=result.postAccounts().find(a=>a.address===address)
    return row?{...account(address),lamports:Number(row.lamports)}:null
  })}

  // Translate executed instructions into the subset of jsonParsed used by the backend.
  function parsed(programId,accounts,bytes,stackHeight){
    if(programId===String(SystemProgram.programId)&&bytes.readUInt32LE()===2){
      const [source,destination]=accounts
      const info={source,destination,lamports:Number(bytes.readBigUInt64LE(4))}
      return {programId,stackHeight,parsed:{type:'transfer',info}}
    }
    return {programId,accounts,stackHeight,data:bs58.encode(bytes)}
  }
  const instructions=message.instructions.map(ix=>parsed(keys[ix.programIdIndex],ix.accounts.map(i=>keys[i]),bs58.decode(ix.data),1))
  const innerInstructions=result.innerInstructions().map((row,index)=>({index,instructions:row.map(inner=>{
    const ix=inner.instruction()
    return parsed(keys[ix.programIdIndex()],Array.from(ix.accounts(),i=>keys[i]),Buffer.from(ix.data()),inner.stackHeight())
  })}))
  const signature=bs58.encode(tx.signature)
  const accountKeys=keys.map((pubkey,i)=>({pubkey,signer:message.isAccountSigner(i),writable:message.isAccountWritable(i)}))
  const postBalances=keys.map(balance)
  const fee=preBalances.reduce((sum,n,i)=>sum+n-postBalances[i],0)
  receipts.set(signature,{slot,blockTime:Number(vm.getClock().unixTimestamp),
    meta:{err:null,preBalances,postBalances,innerInstructions,fee},
    transaction:{signatures:tx.signatures.map(s=>bs58.encode(s.signature)),message:{accountKeys,instructions}}})
  vm.warpToSlot(BigInt(++slot))
  return signature
}

function rpc(method,params){
  const wrap=value=>({context:{slot},value})
  switch(method){
    case 'getGenesisHash':return '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
    case 'getAccountInfo':return wrap(account(params[0]))
    case 'getMultipleAccounts':return wrap(params[0].map(account))
    case 'getBalance':return wrap(balance(params[0]))
    case 'getSlot':return slot-1
    case 'getSignaturesForAddress':return [...receipts.entries()].reverse()
      .filter(([,row])=>row.transaction.message.accountKeys.some(k=>k.pubkey===params[0]))
      .map(([signature,row])=>({signature,blockTime:row.blockTime,slot:row.slot,err:null}))
    case 'getFeeForMessage':return wrap(Buffer.from(params[0],'base64')[0]*5000)
    case 'getLatestBlockhash':return wrap({blockhash:vm.latestBlockhash(),lastValidBlockHeight:height+150})
    case 'getBlockHeight':return height
    case 'simulateTransaction':return wrap(execute(Buffer.from(params[0],'base64'),true,params[1]?.accounts?.addresses))
    case 'sendTransaction':return execute(Buffer.from(params[0],'base64'),false)
    case 'getSignatureStatuses':return wrap(params[0].map(key=>receipts.has(key)?
      {slot:receipts.get(key).slot,confirmations:null,confirmationStatus:'finalized',err:null}:null))
    case 'getTransaction':
      assert(['confirmed','finalized'].includes(params[1].commitment))
      return receipts.get(params[0])
    default:throw Error('Unsupported local method '+method)
  }
}
globalThis.fetch=async(_,options)=>{
  const {id,method,params}=JSON.parse(options.body)
  return Response.json({id,jsonrpc:'2.0',result:rpc(method,params)})
}
function transfer(wallet,toPubkey,lamports){
  const tx=new Transaction({feePayer:wallet.publicKey,recentBlockhash:vm.latestBlockhash()})
  tx.add(SystemProgram.transfer({fromPubkey:wallet.publicKey,toPubkey,lamports}))
  tx.sign(wallet)
  return execute(tx.serialize(),false)
}

async function run(){
  const {collectMainFees,rewardCurve}=await import('../site/pump-bundle.js')
  const {readSweep,verifyFeeDeposit}=await import('../backend/fee-evidence.mjs')
  const {verifySettlement}=await import('../backend/settlement.mjs')
  const {bps}=await import('../backend/rewards.mjs')
  seed(rewardCurve(mint))
  let tracked
  const sourceSignature=await collectMainFees({
    creator,mint,
    sign(unsigned){
      const signed=Transaction.from(unsigned.serialize({requireAllSignatures:false}))
      signed.sign(creatorKey)
      return signed.serialize()
    },
    beforeBroadcast(signature){tracked=signature},
    onSent(signature){assert.equal(signature,tracked)}
  })
  assert.equal(sourceSignature,tracked)
  const evidence=await readSweep(rpc,{signature:sourceSignature,mint,creator})
  assert.equal(BigInt(evidence.feeLamports),accrued)
  const share=accrued*BigInt(bps)/10_000n
  const signature=transfer(creatorKey,treasuryKey.publicKey,share)
  const funding=await verifyFeeDeposit(rpc,{mint,creator,treasury,bps,signature,sourceSignature})
  assert.equal(funding.lamports,Number(share))
  assert.equal(balance(treasury),funding.lamports)
  const payment=transfer(treasuryKey,recipient.publicKey,share/2n)
  const payout=await verifySettlement(rpc,{kind:'payout',signature:payment,creator:String(recipient.publicKey),
    treasury,token:mint,depositSlot:funding.slot,lamports:Number(share/2n)})
  assert.equal(balance(String(recipient.publicKey)),Number(share/2n))
  assert(payout.slot>funding.slot)
  console.log('LiteSVM fees verified in lamports:',{swept:evidence.feeLamports,treasury:funding.lamports,payout:Number(share/2n)})
}
if(require.main===module)run().catch(e=>{console.error(e.stack.slice(0,1000));process.exitCode=1})
else module.exports={creator,treasury,mint,rpc,receipts,balance,async setup(){
  const {rewardCurve,prepare}=await import('../site/pump-bundle.js')
  seed(rewardCurve(mint))
  const sponsorKey=Keypair.generate(),sponsor=String(sponsorKey.publicKey)
  const address=String(recipient.publicKey)
  for(const key of [address,treasury,sponsor])vm.airdrop(key,1_000_000_000n)
  const launch=await prepare({address,name:'Integration',symbol:'DEMO',uri:'https://example.org/token.json',quoteMint:mint})
  const sign=(payer,bytes)=>{
    const tx=Transaction.from(Buffer.from(bytes))
    const signer=[recipient,creatorKey,treasuryKey,sponsorKey].find(k=>String(k.publicKey)===payer)
    assert(signer&&tx.recentBlockhash===vm.latestBlockhash())
    tx.partialSign(signer)
    return tx.serialize()
  }
  return {address,sponsor,launch,sign}
}}
