// Read-only mainnet snapshot. This process has no wallet or submit path.
const {PublicKey,Keypair}=require('@solana/web3.js')
const {PUMP_SDK,QUOTE_CONTROL_PDA,bondingCurvePda,canonicalPumpPoolPdaWithQuote,PUMP_AMM_PROGRAM_ID}=require('../Index/v4/node_modules/@pump-fun/pump-sdk')
const {NATIVE_MINT}=require('../pool-sdk/node_modules/@solana/spl-token')
const {writeFileSync}=require('node:fs')
const {join}=require('node:path')
async function read(keys){
  const res=await fetch('https://api.mainnet-beta.solana.com',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id:1,jsonrpc:'2.0',method:'getMultipleAccounts',params:[keys.map(String),{encoding:'base64',commitment:'finalized'}]}),
    signal:AbortSignal.timeout(30000)})
  if(!res.ok)throw Error('RPC '+res.status+' '+(await res.text()).slice(0,140))
  const {result,error}=await res.json()
  if(error)throw Error(error.message)
  return result.value
}
async function run(){
  const creator=Keypair.generate().publicKey
  const ix=await PUMP_SDK.createV2Instruction({user:creator,creator,mint:Keypair.generate().publicKey,name:'Test',symbol:'TEST',uri:'https://example.org/a',mayhemMode:false,holderReward:false})
  const quote=new PublicKey('4pgMRZ4Ueo6YgwP7En9QzL9HP98rk7Bn8Jn9X2pZpump')
  const keys=[...[1,4,9,10,11,14,15].map(i=>ix.keys[i].pubkey),QUOTE_CONTROL_PDA,quote,bondingCurvePda(quote)]
  const pool=canonicalPumpPoolPdaWithQuote(quote,NATIVE_MINT)
  const [state]=await read([pool])
  if(!state||state.executable||state.owner!==String(PUMP_AMM_PROGRAM_ID))throw Error('Expected a canonical PumpSwap account')
  const market=PUMP_SDK.offlinePumpAmmProgram.coder.accounts.decode('pool',Buffer.from(state.data[0],'base64'))
  if(!market.baseMint.equals(quote)||!market.quoteMint.equals(NATIVE_MINT))throw Error('Expected the PumpSwap SOL quote market')
  keys.push(pool,market.poolBaseTokenAccount,market.poolQuoteTokenAccount)
  const accounts=await read(keys)
  const data={}
  for(const [i,row] of accounts.entries()){
    if(!row)continue
    const address=String(keys[i])
    if(row.executable){
      const bytes=Buffer.from(row.data[0],'base64')
      const pointer=new PublicKey(bytes.subarray(4,36))
      const [source]=await read([pointer])
      const elf=Buffer.from(source.data[0],'base64').subarray(45)
      if(elf.toString('hex',0,4)!=='7f454c46')throw Error('Not an ELF')
      data[address]={program:elf.toString('base64')}
      console.log(address,elf.length,'program bytes')
    }else{
      data[address]=row
      console.log(address,row.space,'account bytes')
    }
  }
  writeFileSync(join(__dirname,'fixtures.json'),JSON.stringify(data))
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
