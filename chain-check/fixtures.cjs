// Read-only mainnet snapshot. This process has no wallet or submit path.
const {PublicKey,Keypair}=require('@solana/web3.js')
const {PUMP_SDK,QUOTE_CONTROL_PDA,bondingCurvePda}=require('../Index/v4/node_modules/@pump-fun/pump-sdk')
const ray=require('../pool-sdk/node_modules/@raydium-io/raydium-sdk-v2')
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
  const program=ray.CREATE_CPMM_POOL_PROGRAM
  const keys=[...[1,4,9,10,11,14,15].map(i=>ix.keys[i].pubkey),QUOTE_CONTROL_PDA,quote,bondingCurvePda(quote),program,ray.getCpmmPdaAmmConfigId(program,0).publicKey,ray.CREATE_CPMM_POOL_FEE_ACC]
  const pool='5NxFCL8AWzt6qsatzaW1c2Z1AkTaJLp3hfVGajeeSqZk'
  const [state]=await read([pool])
  const bytes=Buffer.from(state.data[0],'base64')
  keys.push(pool,...[139,171].map(offset=>new PublicKey(bytes.subarray(offset,offset+32))))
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
