// Isolated integration check. Only the in-memory ledger receives transactions.
// Fetch the public Pump AMM program and canonical pool layout via getMultipleAccounts.
const assert=require('node:assert/strict')
const {LiteSVM,FailedTransactionMetadata}=require('litesvm')
const {getTransactionDecoder}=require('@solana/kit')
const {Keypair,Transaction,SystemProgram,PublicKey}=require('@solana/web3.js')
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
const download=globalThis.fetch
const spl='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const ata='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
async function read(keys){
  const response=await download('https://api.mainnet-beta.solana.com',{method:'POST',
    headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(30000),
    body:JSON.stringify({id:1,jsonrpc:'2.0',method:'getMultipleAccounts',params:[keys,{encoding:'base64',commitment:'finalized'}]})})
  assert(response.ok,'Mainnet account read failed with HTTP '+response.status)
  const body=await response.json()
  assert(body.result,body.error?.message)
  return body.result.value
}
async function seed({pool,poolQuote,program,global}){
  const [executable,config,state,vault,wsol]=await read([program,global,pool,poolQuote,native])
  assert(executable.executable&&executable.owner==='BPFLoaderUpgradeab1e11111111111111111111111')
  const pointer=String(new PublicKey(Buffer.from(executable.data[0],'base64').subarray(4,36)))
  const [source]=await read([pointer])
  const elf=Buffer.from(source.data[0],'base64').subarray(45)
  assert.equal(elf.toString('hex',0,4),'7f454c46')
  vm.addProgram(program,elf)
  put(native,wsol.owner,Buffer.from(wsol.data[0],'base64'),BigInt(wsol.lamports))
  put(global,config.owner,Buffer.from(config.data[0],'base64'),BigInt(config.lamports))
  // Pump AMM 4.3.1 Pool layout. Replace coin_creator and the creator fee bucket
  // in the private fixture only. Fresh creator, no real user's signature.
  const data=Buffer.from(state.data[0],'base64')
  assert.equal(state.owner,program)
  creatorKey.publicKey.toBuffer().copy(data,211)
  data.writeBigUInt64LE(accrued,279)
  put(pool,program,data,BigInt(state.lamports))
  const balance=Buffer.from(vault.data[0],'base64')
  assert.equal(vault.owner,spl)
  balance.writeBigUInt64LE(balance.readBigUInt64LE(64)+accrued,64)
  put(poolQuote,spl,balance,BigInt(vault.lamports)+accrued)
  vm.airdrop(creator,1_000_000_000n)
  vm.warpToSlot(BigInt(slot))
  const clock=vm.getClock()
  clock.unixTimestamp=1_800_000_000n
  vm.setClock(clock)
}

function tokenBalances(keys){
  return keys.flatMap((address,accountIndex)=>{
    const a=account(address)
    if(a?.owner!==spl)return []
    const data=Buffer.from(a.data[0],'base64')
    if(data.length!==165)return []
    return [{accountIndex,programId:spl,mint:String(new PublicKey(data.subarray(0,32))),
      owner:String(new PublicKey(data.subarray(32,64))),uiTokenAmount:{amount:String(data.readBigUInt64LE(64)),decimals:9}}]
  })
}
function account(key){
  const row=vm.getAccount(key)
  return row?.data?{owner:row.programAddress,lamports:Number(row.lamports),executable:row.executable,
    data:[Buffer.from(row.data).toString('base64'),'base64'],rentEpoch:0}:null
}
const balance=key=>account(key)?.lamports||0
function execute(bytes,simulate){
  const decoded=getTransactionDecoder().decode(bytes)
  const tx=Transaction.from(bytes),message=tx.compileMessage(),keys=message.accountKeys.map(String)
  const preBalances=keys.map(balance),preTokenBalances=tokenBalances(keys)
  if(!simulate)assert(tx.verifySignatures())
  let result
  try{
    vm.withSigverify(!simulate)
    result=simulate?vm.simulateTransaction(decoded):vm.sendTransaction(decoded)
  }finally{vm.withSigverify(true)}
  if(result instanceof FailedTransactionMetadata)throw Error(result.meta().logs().join('\n'))
  if(simulate)return {err:null,logs:result.meta().logs()}

  // Translate executed instructions into the subset of jsonParsed used by the backend.
  function parsed(programId,accounts,bytes,stackHeight){
    const result=(type,info)=>({programId,stackHeight,parsed:{type,info}})
    if(programId===ata&&(bytes.length===0||bytes[0]===1)){
      const [source,account,wallet,mint,systemProgram,tokenProgram]=accounts
      return result(bytes.length?'createIdempotent':'create',{source,account,wallet,mint,systemProgram,tokenProgram})
    }
    if(programId===spl&&bytes[0]===9){
      const [account,destination,owner]=accounts
      return result('closeAccount',{account,destination,owner})
    }
    if(programId===spl&&bytes[0]===12){
      const [source,mint,destination,authority]=accounts
      const tokenAmount={amount:String(bytes.readBigUInt64LE(1)),decimals:bytes[9]}
      return result('transferChecked',{source,mint,destination,authority,tokenAmount})
    }
    if(programId===spl&&bytes[0]===3){
      const [source,destination,authority]=accounts
      return result('transfer',{source,destination,authority,amount:String(bytes.readBigUInt64LE(1))})
    }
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
    meta:{err:null,preBalances,postBalances,innerInstructions,fee,preTokenBalances,postTokenBalances:tokenBalances(keys)},
    transaction:{signatures:[signature],message:{accountKeys,instructions}}})
  vm.warpToSlot(BigInt(++slot))
  return signature
}

function rpc(method,params){
  const wrap=value=>({context:{slot},value})
  switch(method){
    case 'getGenesisHash':return '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
    case 'getMultipleAccounts':return wrap(params[0].map(account))
    case 'getAccountInfo':return wrap(account(params[0]))
    case 'getLatestBlockhash':return wrap({blockhash:vm.latestBlockhash(),lastValidBlockHeight:height+150})
    case 'getBlockHeight':return height
    case 'simulateTransaction':return wrap(execute(Buffer.from(params[0],'base64'),true))
    case 'sendTransaction':return execute(Buffer.from(params[0],'base64'),false)
    case 'getSignatureStatuses':return wrap(params[0].map(key=>receipts.has(key)?
      {slot:receipts.get(key).slot,confirmations:null,confirmationStatus:'finalized',err:null}:null))
    case 'getTransaction':
      assert.equal(params[1].commitment,'finalized')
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
  const {collectPoolFees,rewardPoolAccounts}=await import('../site/pump-bundle.js')
  const {readSweep,verifyFeeDeposit}=await import('../backend/fee-evidence.mjs')
  const {verifySettlement}=await import('../backend/settlement.mjs')
  const {bps}=await import('../backend/rewards.mjs')
  const keys=rewardPoolAccounts(mint,creator)
  await seed(keys)
  const other=String(recipient.publicKey)
  await assert.rejects(collectPoolFees({creator:other,mint,sign:assert.fail}),/creator or mint/)
  const occupied=rewardPoolAccounts(mint,other).ownerQuote
  put(occupied,spl,Buffer.alloc(165),2_039_280n)
  await assert.rejects(collectPoolFees({creator:other,mint,sign:assert.fail}),/already has a wrapped SOL/)
  const start=balance(keys.poolQuote)
  let tracked
  const sourceSignature=await collectPoolFees({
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
  assert.equal(start-balance(keys.poolQuote),Number(accrued))
  assert.equal(balance(keys.ownerQuote),0)
  const tx=receipts.get(sourceSignature)
  assert.equal(tx.transaction.message.instructions[0].parsed.type,'create')
  await assert.rejects(collectPoolFees({creator,mint,sign:assert.fail}),/No mint-specific/)
  if(process.argv.includes('trace')){
    console.log('keys',keys,'creator',creator)
    console.log('events',JSON.stringify(tx.meta.innerInstructions.filter(g=>[1,2].includes(g.index))
      .map(g=>g.instructions.filter(i=>i.stackHeight===2)),null,1))
  }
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
  console.log('LiteSVM Pump AMM fees verified in lamports:',{swept:evidence.feeLamports,treasury:funding.lamports,payout:Number(share/2n)})
}
run().catch(e=>{console.error(e.stack.slice(0,1000));process.exitCode=1})
