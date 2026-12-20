// No outgoing RPC calls. Run the published UI bundles against an isolated private ledger.
const assert=require('node:assert/strict')
const {LiteSVM,FailedTransactionMetadata}=require('litesvm')
const {getTransactionDecoder}=require('@solana/kit')
const {Keypair,Transaction,PublicKey}=require('@solana/web3.js')
const {DatabaseSync}=require('node:sqlite')
const bs58=require('bs58')
const s=new LiteSVM(),wallet=Keypair.generate(),address=String(wallet.publicKey)
function put(address,programAddress,data,lamports=10000000n){
  s.setAccount({address,programAddress,data,space:BigInt(data.length),lamports,executable:false})
}
for(const [key,row] of Object.entries(require('./fixtures.json'))){
  if(row.program)s.addProgram(key,Buffer.from(row.program,'base64'))
  else put(key,row.owner,Buffer.from(row.data[0],'base64'),BigInt(row.lamports))
}
s.airdrop(address,10000000000n)
s.warpToSlot(1000n)
function advance(seconds=0){
  const clock=s.getClock()
  clock.unixTimestamp=BigInt(Math.floor(Date.now()/1000)+seconds)
  s.setClock(clock)
}
advance()
const receipts=new Map()
const context={slot:1000},wrap=value=>({context,value})
function account(key){
  const a=s.getAccount(key)
  return a?.data?{owner:a.programAddress,lamports:Number(a.lamports),data:[Buffer.from(a.data).toString('base64'),'base64'],executable:a.executable,rentEpoch:0}:null
}
function rpc(method,params){
  switch(method){
    case 'getGenesisHash':return '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
    case 'getLatestBlockhash':return wrap({blockhash:s.latestBlockhash(),lastValidBlockHeight:250})
    case 'getAccountInfo':return wrap(account(params[0]))
    case 'getMultipleAccounts':return wrap(params[0].map(account))
    case 'getBlockHeight':return 100
    case 'getBalance':return wrap(account(params[0]).lamports)
    case 'getFeeForMessage':return wrap(10000)
    case 'getSignatureStatuses':return wrap(params[0].map(key=>receipts.has(key)?{slot:1000,confirmations:1,confirmationStatus:'confirmed',err:null}:null))
    case 'getTransaction':return receipts.get(params[0])
    case 'simulateTransaction':
    case 'sendTransaction':{
      const bytes=Buffer.from(params[0],'base64'),decoded=getTransactionDecoder().decode(bytes)
      const sim=method==='simulateTransaction'
      let result
      try{
        s.withSigverify(!sim)
        result=sim?s.simulateTransaction(decoded):s.sendTransaction(decoded)
      }finally{s.withSigverify(true)}
      if(result instanceof FailedTransactionMetadata){
        console.error(result.toString().slice(0,240),result.meta().logs().slice(-9))
        throw Error('VM execution failed')
      }
      if(sim){
        const payer=result.postAccounts().find(a=>a.address===address)
        return wrap({err:null,logs:[],accounts:[{...account(address),lamports:Number(payer.lamports)}]})
      }
      const tx=Transaction.from(bytes),sig=bs58.encode(tx.signature),msg=tx.compileMessage(),keys=msg.accountKeys.map(String)
      assert(tx.verifySignatures())
      receipts.set(sig,{slot:1000,meta:{err:null},transaction:{signatures:[sig],message:{
        accountKeys:keys.map((pubkey,i)=>({pubkey,signer:msg.isAccountSigner(i)})),
        instructions:msg.instructions.map(ix=>({programId:keys[ix.programIdIndex],accounts:ix.accounts.map(i=>keys[i]),data:ix.data}))
      }}})
      console.log('Committed',bytes.length,'bytes',Number(result.computeUnitsConsumed()),'CU')
      if(receipts.size===1)throw Error('Dropped response after commit')
      return sig
    }
    default:throw Error(method)
  }
}
global.fetch=async(_,options)=>{
  const {id,method,params}=JSON.parse(options.body)
  return Response.json({jsonrpc:'2.0',id,result:rpc(method,params)})
}
function sign(t){
  const tx=Transaction.from(t.serialize({requireAllSignatures:false}))
  tx.partialSign(wallet)
  return tx.serialize()
}
async function run(){
  const pump=await import('../site/pump-bundle.js')
  const {history}=await import('../backend/history.mjs')
  const {reconciler}=await import('../backend/reconcile.mjs')
  const db=new DatabaseSync(':memory:')
  db.exec('CREATE TABLE launches(mint,token,creator,complete,observed)')
  const quote='4pgMRZ4Ueo6YgwP7En9QzL9HP98rk7Bn8Jn9X2pZpump'
  const feed=history(db,quote)
  const recover=reconciler(db,rpc,{icon:()=>null},db.prepare('INSERT INTO launches VALUES(?,?,?,?,?)'),pump.inspectPair)
  for(const paired of [false,true]){
    const name=paired?'Pair':'Launch'
    const tx=await pump.prepare({address,name,symbol:'TEST',uri:'https://example.org/token.json',...(paired?{quoteMint:quote}:{})})
    feed.intent(tx.mint,999)
    let job
    const sig=await tx.send(sign,key=>{job=recover.submit(feed,tx.mint,key,quote)})
    assert(receipts.has(sig)&&account(tx.mint))
    await job
    db.exec('UPDATE submitted SET next=0')
    await recover.tick(feed)
    const row=feed.page('').coins.find(r=>r.mint===tx.mint)
    assert.equal(row.name,name)
    assert.equal(row.paired,Number(paired))
    assert.equal(row.launched,1)
    console.log('Verified mint and registry',name)
  }
  await pool()
}
async function pool(){
  const {preparePool,inspectPool}=await import('../site/cpmm-bundle.js')
  const {TOKEN_PROGRAM_ID,getAssociatedTokenAddressSync}=require('../pool-sdk/node_modules/@solana/spl-token')
  function funded(){
    const mint=Keypair.generate().publicKey
    const data=Buffer.alloc(82),balance=Buffer.alloc(165)
    data.writeBigUInt64LE(1000000000n,36);data[44]=6;data[45]=1
    mint.toBuffer().copy(balance);wallet.publicKey.toBuffer().copy(balance,32)
    balance.writeBigUInt64LE(1000000000n,64);balance[108]=1
    put(String(mint),String(TOKEN_PROGRAM_ID),data)
    put(String(getAssociatedTokenAddressSync(mint,wallet.publicKey)),String(TOKEN_PROGRAM_ID),balance)
    return String(mint)
  }
  const token=funded(),quote=funded()
  const options={address,token,quote,baseAmount:'50',quoteAmount:'20'}
  const tx=await preparePool(options)
  await tx.send(sign,()=>{})
  await new Promise(resolve=>setTimeout(resolve,1500))
  const row=await inspectPool(token,quote)
  assert.equal(row.tokenReserve,50)
  assert.equal(row.memaqReserve,20)
  await assert.rejects(preparePool(options),/already exists/)
  console.log('Verified funded vaults and duplicate protection')
}
if(require.main!==module)module.exports={address,rpc,sign,receipts}
else run().catch(e=>{console.error(e.stack.slice(0,800));process.exitCode=1})
