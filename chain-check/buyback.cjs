// Read-only mainnet inputs. All signing, execution and state checks run on an
// isolated LiteSVM ledger with an ephemeral payer and synthetic SOL.
const assert=require('node:assert/strict')
const {Keypair,PublicKey}=require('@solana/web3.js')
const {getTransactionDecoder}=require('@solana/kit')
const {LiteSVM,FailedTransactionMetadata}=require('litesvm')
const token='4pgMRZ4Ueo6YgwP7En9QzL9HP98rk7Bn8Jn9X2pZpump' // unrelated public Pump market
const native='So11111111111111111111111111111111111111112'
const amm='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'
const jupiter='JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'
const amount='1000000',fee=12000

async function accounts(keys){
  const response=await fetch('https://api.mainnet-beta.solana.com',{method:'POST',
    headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(30000),
    body:JSON.stringify({id:1,jsonrpc:'2.0',method:'getMultipleAccounts',params:[keys,{encoding:'base64',commitment:'finalized'}]})})
  assert(response.ok,'Mainnet account read failed with HTTP '+response.status)
  const body=await response.json()
  assert(body.result,body.error?.message)
  return body.result
}
async function download(vm,treasury){
  const params=new URLSearchParams({inputMint:native,outputMint:token,amount,taker:treasury,slippageBps:'50',maxAccounts:'48'})
  const response=await fetch('https://api.jup.ag/swap/v2/build?'+params,{signal:AbortSignal.timeout(12000),redirect:'error'})
  assert(response.ok,'Jupiter quote failed with HTTP '+response.status)
  const quote=await response.json()
  assert(quote.routePlan?.length===1&&quote.routePlan[0].swapInfo.label==='Pump.fun Amm','Fixture market no longer routes directly to Pump AMM')
  const keys=[...new Set([...quote.swapInstruction.accounts.map(x=>x.pubkey),...Object.keys(quote.addressesByLookupTableAddress??{})])]
  const {value,context}=await accounts(keys)
  const programs=[jupiter,amm]
  const pointers=programs.map(address=>{
    const account=value[keys.indexOf(address)]
    assert(account?.executable&&account.owner==='BPFLoaderUpgradeab1e11111111111111111111111')
    return String(new PublicKey(Buffer.from(account.data[0],'base64').subarray(4,36)))
  })
  const sources=await accounts(pointers)
  programs.forEach((address,i)=>{
    const elf=Buffer.from(sources.value[i].data[0],'base64').subarray(45)
    assert.equal(elf.toString('hex',0,4),'7f454c46')
    vm.addProgram(address,elf)
  })
  keys.forEach((address,i)=>{
    const row=value[i]
    if(!row||row.executable||vm.getAccount(address)?.data)return
    vm.setAccount({address,programAddress:row.owner,data:Buffer.from(row.data[0],'base64'),
      space:BigInt(row.space),lamports:BigInt(row.lamports),executable:false})
  })
  return {context,quote}
}

async function run(){
  const vm=new LiteSVM(),wallet=Keypair.generate(),treasury=String(wallet.publicKey)
  const {context,quote}=await download(vm,treasury)
  const start=10000000000n
  vm.airdrop(treasury,start)
  vm.warpToSlot(BigInt(context.slot+5))
  const clock=vm.getClock()
  clock.unixTimestamp=BigInt(Math.floor(Date.now()/1000))
  vm.setClock(clock)
  function account(a){
    if(!a?.data||!a.lamports)return null
    return {owner:a.programAddress,lamports:Number(a.lamports),data:[Buffer.from(a.data).toString('base64'),'base64'],
      executable:a.executable,rentEpoch:0}
  }
  let reserved,committed
  globalThis.fetch=async(url,options={})=>{
    if(url.startsWith('https://api.jup.ag/swap/v2/build?'))return Response.json(quote)
    const {method,id,params}=JSON.parse(options.body)
    const reply=result=>Response.json({jsonrpc:'2.0',id,result})
    const wrap=value=>reply({context,value})
    switch(method){
      case 'getAccountInfo':return wrap(account(vm.getAccount(params[0])))
      case 'getGenesisHash':return reply('5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')
      case 'getLatestBlockhash':return wrap({blockhash:vm.latestBlockhash(),lastValidBlockHeight:250})
      case 'getMultipleAccounts':return wrap(params[0].map(k=>account(vm.getAccount(k))))
      case 'getFeeForMessage':return wrap(fee)
      case 'getMinimumBalanceForRentExemption':return reply(Number(vm.minimumBalanceForRentExemption(BigInt(params[0]))))
      case 'getBlockHeight':return reply(100)
      case 'getSignatureStatuses':
        assert.equal(params[0][0],committed)
        return wrap([{slot:context.slot,confirmations:1,err:null,confirmationStatus:'confirmed'}])
      case 'simulateTransaction':
      case 'sendTransaction':{
        const sim=method==='simulateTransaction'
        const bytes=Buffer.from(params[0],'base64')
        const decoded=getTransactionDecoder().decode(bytes)
        let result
        try{
          vm.withSigverify(!sim)
          result=sim?vm.simulateTransaction(decoded):vm.sendTransaction(decoded)
        }finally{vm.withSigverify(true)}
        if(result instanceof FailedTransactionMetadata){
          throw Error('Local execution failed: '+result.meta().logs().slice(-6).join(' '))
        }
        if(sim){
          const post=result.postAccounts()
          const rows=params[1].accounts.addresses.map(k=>account(post.find(a=>a.address===k)))
          return wrap({err:null,logs:[],accounts:rows})
        }
        assert(!committed)
        committed=solana.encodeSignature(solana.VersionedTransaction.deserialize(bytes).signatures[0])
        assert.equal(committed,reserved)
        return reply(committed)
      }
      default:throw Error('Unexpected RPC '+method)
    }
  }
  const {prepareBuyback,buybackAccounts,buybackVolumeAccounts}=await import('../site/buyback.mjs')
  const {solana}=await import('../site/solana-bundle.js?v=3')
  globalThis.GodWallet={address:treasury,async sign(tx){tx.sign([wallet]);return tx.serialize()}}
  const buy=await prepareBuyback({treasury,token,lamports:amount})
  const signature=await buy.send(sig=>assert.equal(sig,reserved),async sig=>{reserved=sig})
  assert.equal(signature,committed)
  const {source,destination}=buybackAccounts(treasury,token,vm.getAccount(token).programAddress)
  assert(!vm.getAccount(source)?.lamports)
  const ata=vm.getAccount(destination)
  const [volume]=buybackVolumeAccounts(treasury,quote.swapInstruction.accounts.map(a=>a.pubkey))
  const pda=vm.getAccount(volume.address)
  assert.equal(pda.programAddress,amm)
  assert.equal(pda.data.length,137)
  assert.equal(ata.lamports+pda.lamports,BigInt(buy.rentLamports))
  const received=Buffer.from(ata.data).readBigUInt64LE(64)
  assert(received>=BigInt(buy.minOut))
  const paid=start-vm.getAccount(treasury).lamports
  assert.equal(paid,BigInt(amount)+BigInt(fee)+BigInt(buy.rentLamports))
  console.log('Isolated Jupiter / Pump AMM buyback verified',{received,paid,ataRent:ata.lamports,pumpRent:pda.lamports})
}
run().catch(e=>{console.error(e.stack?.slice(0,650));process.exitCode=1})
