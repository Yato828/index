import {config,request} from '../registry.mjs?v=11'
import {proof,showRound,sol,el,short} from '../rounds.mjs?v=4'

const $=id=>document.getElementById(id)
const list=$('round-list'),source=$('source'),deposit=$('deposit-id'),fieldset=$('commands')
let cfg,state,plan,busy=false
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
function report(text,signature){
  const target=$('ops-status')
  target.replaceChildren(text)
  if(signature)target.append(' ',proof(signature,'Check receipt'))
}
const check=(ok,message)=>{if(!ok)throw Error(message)}
const requireWallet=key=>check(GodWallet.address===key,'Connect the required wallet '+key)
async function api(action,params={}){
  const password=$('secret').value
  check(password,'Enter the admin password.')
  const r=await fetch(cfg.api+'/api/admin/rewards',{method:'POST',credentials:'omit',redirect:'error',
    cache:'no-store',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(140000),
    body:JSON.stringify({action,...params,password,mint:cfg.ca})})
  const result=await r.json()
  if(!r.ok)throw Object.assign(Error(result.error||'Rewards unavailable'),{code:r.status})
  return result
}
function run(work){
  return async()=>{
    if(busy)return
    busy=true
    fieldset.disabled=true
    report('Checking…')
    try{await work()}
    catch(e){report(e.message||'Could not complete this action. Check the original transaction before retrying.')}
    finally{fieldset.disabled=false;busy=false}
  }
}
function saveLocal(){
  try{localStorage.setItem('memaq:round:'+cfg.ca,JSON.stringify([source.value,deposit.value]))}catch{}
}
function resetPreview(){
  plan=null
  $('preview-body').replaceChildren()
  $('deposit').hidden=true
}
async function current(key){
  requireWallet(key)
  const live=await config()
  check(live.ca===cfg.ca&&cfg.api===live.api,'Configuration changed. Reload before signing.')
  const now=await api('status')
  check(now.creator===state.creator&&now.treasury===state.treasury&&now.sponsor===state.sponsor,'Wallet settings changed. Reload.')
  requireWallet(key)
}

async function transfer(from,to,amount,beforeBroadcast,onSent){
  const {solana}=await import('../solana-bundle.js?v=3')
  const {PublicKey,Connection,SystemProgram,Transaction,submitSigned,encodeSignature}=solana
  const conn=new Connection('https://solana-rpc.publicnode.com','confirmed')
  check(await conn.getGenesisHash()==='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d','Expected Solana mainnet.')
  const owner=new PublicKey(from)
  check(from!==to&&Number.isSafeInteger(amount)&&amount>0&&PublicKey.isOnCurve(new PublicKey(to).toBytes()),'Invalid amount or recipient.')
  const block=await conn.getLatestBlockhash()
  const tx=new Transaction({feePayer:owner,...block}).add(SystemProgram.transfer({fromPubkey:owner,toPubkey:new PublicKey(to),lamports:amount}))
  const message=tx.serializeMessage()
  const [fee,sim]=await Promise.all([conn.getFeeForMessage(tx.compileMessage()),conn.simulateTransaction(Transaction.from(tx.serialize({requireAllSignatures:false})))])
  check(!sim.value.err&&Number.isSafeInteger(fee.value),'Review failed. Check the SOL balance, rent and network fees.')
  check(confirm(['Transfer '+sol(amount),'From '+from,'To '+to,'Network fee '+sol(fee.value),'Confirm these addresses and review the transfer in your wallet.'].join('\n')),'Canceled.')
  await current(from)
  const signed=Transaction.from(await GodWallet.sign(tx,from))
  check(signed.verifySignatures()&&message.equals(signed.serializeMessage()),'Invalid or modified transaction.')
  requireWallet(from)
  await beforeBroadcast(encodeSignature(signed.signature),block.lastValidBlockHeight)
  return submitSigned(conn,signed,block.lastValidBlockHeight,onSent)
}

function control(cell,row,kind){
  const pending=row[kind+'Pending'],isBuy=kind==='buyback'
  const btn=el('button',pending?'Verify receipt':isBuy?'Review buyback':'Review payout')
  if(pending)cell.append(proof(pending,'Submitted'))
  cell.append(btn)
  btn.onclick=run(async()=>{
    const {treasury,round}=state
    const args={id:round.id,token:row.token,kind}
    let signature=pending
    const register=async(sig,expiry)=>{
      requireWallet(treasury)
      const result=await api('reserve',{...args,signature:sig,expiry})
      check(result.reserved,'Unable to reserve payment.')
      signature=sig
    }
    const submitted=sig=>report('Awaiting confirmation…',sig)
    try{
      if(!pending){
        await current(treasury)
        if(isBuy){
          report('Checking Jupiter route and balance changes…')
          const {prepareBuyback}=await import('../buyback.mjs?v=2')
          const quote=await prepareBuyback({treasury,token:row.token,lamports:row.buybackLamports})
          const amount=raw=>{
            const text=raw.padStart(quote.decimals+1,'0')
            return quote.decimals?text.slice(0,-quote.decimals)+'.'+text.slice(-quote.decimals):text
          }
          check(confirm(['Buy project tokens into '+treasury,'Mint '+row.token,'Spend '+sol(row.buybackLamports),
            'Route '+quote.route,'Expected '+amount(quote.expectedOut),'Minimum '+amount(quote.minOut),
            'Fees and rent '+sol(Number(quote.feeLamports)+Number(quote.rentLamports)),
            'Check the mint, price and limits independently. Review the swap in your wallet.'].join('\n')),'Canceled.')
          await quote.send(submitted,register)
        }else await transfer(treasury,row.creator,row.creatorLamports,register,submitted)
      }
      const result=await settle('settle',{...args,signature})
      report(result.settled?'Verified on Solana.':'No successful transaction. Reservation cleared.',signature)
    }finally{await load(round.id)}
  })
}
async function settle(action,params){
  for(let attempt=0;;attempt++){
    try{return await api(action,params)}
    catch(err){
      if(err.code===409&&err.message==='Awaiting finalized transaction'){
        if(attempt>=6)throw Error('Finalization pending. Use Verify receipt later. Do not send a replacement.')
        report('Waiting for finalization…',params.signature)
        await sleep(4000)
        continue
      }
      if(err.code!==422||!confirm('This signature expired and the RPC returned no transaction. Only release if you independently verified no funds moved. Release reservation?'))throw err
      return api(action,{...params,release:true})
    }
  }
}

function displayRefunds(){
  const box=$('refunds')
  box.replaceChildren()
  $('sponsor-area').hidden=!state.sponsor
  if(!state.sponsor)return
  $('sponsor-address').textContent='Sponsor '+state.sponsor
  for(const r of state.refunds){
    const row=el('div','','entry')
    row.append(proof(r.signature,'#'+r.ordinal+' · '+r.symbol),proof(r.token,short(r.token),'token'),proof(r.creator,short(r.creator),'account'))
    box.append(row)
    if(r.refundSignature){row.append(proof(r.refundSignature,sol(r.refundLamports)));continue}
    const button=el('button',r.pending?'Verify receipt':'Review refund')
    row.append(button)
    button.onclick=run(async()=>{
      const args={kind:'refund',id:0,token:r.token}
      let signature=r.pending
      try{
        if(!signature){
          const cost=await api('cost',args)
          check(cost.sponsor===state.sponsor&&cost.creator===r.creator,'Sponsor settings changed.')
          await transfer(cost.sponsor,r.creator,cost.lamports,async(sig,expiry)=>{
            const result=await api('reserve',{...args,signature:sig,expiry})
            check(result.reserved,'Unable to reserve refund.')
            signature=sig
          },sig=>report('Awaiting reimbursement…',sig))
        }
        const result=await settle('settle',{...args,signature})
        report(result.settled?'Reimbursement verified.':'No successful payment. Reservation cleared.',signature)
      }finally{await load(state.round?.id)}
    })
  }
}
async function load(id){
  const data=await request(cfg,'reward-rounds')
  list.replaceChildren(...data.rounds.map(r=>new Option('Round '+r.id+' · '+new Date(r.createdAt).toLocaleDateString(),r.id)))
  if(id)list.value=String(id)
  state=await api('status',{id:Number(list.value)})
  $('accounts').textContent='Creator '+state.creator+' · Treasury '+state.treasury+' · Eligible launches '+state.eligible
  $('session').hidden=false
  displayRefunds()
  if(!state.round)$('settlements').textContent='No funded rounds yet.'
  else showRound($('settlements'),state.round,{control})
}
$('load').onclick=run(async()=>{await load();report('Round records loaded.')})
list.onchange=run(async()=>{await load(Number(list.value));report('Round loaded.')})
source.oninput=()=>{deposit.value='';resetPreview();saveLocal()}
deposit.oninput=()=>{saveLocal();$('deposit').hidden=!!deposit.value||!plan||!!plan.pending}
$('collect').onclick=run(async()=>{
  const creator=state.creator
  check(state.eligible,'There are no eligible projects. Check before collecting.')
  check(!source.value.trim(),'Complete or archive the current signatures before collecting again.')
  await current(creator)
  const amm=$('venue').value==='amm'
  const detail=amm?'PumpSwap pool (unwrap WSOL to SOL)':'Pump curve (SOL)'
  check(confirm('Sweep accrued fees for '+cfg.ca+' on the '+detail+' and collect the whole creator vault to '+creator+'? No treasury transfer yet.'),'Canceled.')
  const pump=await import('../pump-bundle.js?v=11')
  const collect=amm?pump.collectPoolFees:pump.collectMainFees
  await collect({creator,mint:cfg.ca,sign:tx=>GodWallet.sign(tx,creator),
    beforeBroadcast:async signature=>{await current(creator);resetPreview();source.value=signature;deposit.value='';saveLocal()},
    onSent:sig=>report('Awaiting creator fee collection…',sig)})
  report('Collection confirmed. Wait for finalization before verifying.',source.value)
})
async function calculate(action){
  for(;;){
    const result=await api(action,{sourceSignature:source.value.trim(),signature:deposit.value.trim()})
    if(!result.inProgress)return result
    report('Checking launches and market caps · '+result.checked+' of '+result.count+' launches complete')
    await sleep(1500)
  }
}
$('preview').onclick=run(async()=>{
  resetPreview()
  plan=await calculate('preview')
  showRound($('preview-body'),plan)
  if(plan.pending){deposit.value=plan.pending;saveLocal()}
  $('deposit').hidden=!!deposit.value.trim()||!!plan.pending
  report(plan.pending?'A deposit is already signed. Verify the original receipt.':'Split checked. Review funding before signing.',plan.pending)
})
$('deposit').onclick=run(async()=>{
  check(plan&&source.value.trim()===plan.sourceSignature&&!deposit.value,'Check the source before transferring.')
  const {creator,treasury}=state
  await transfer(creator,treasury,plan.lamports,async(signature,expiry)=>{
    const result=await api('prepare-deposit',{sourceSignature:plan.sourceSignature,signature,expiry})
    check(result.reserved,'Eligibility changed. Check the split again before transferring.')
    plan.pending=signature;deposit.value=signature;saveLocal();$('deposit').hidden=true
  },sig=>report('Awaiting treasury transfer…',sig))
  report('Transfer confirmed. Wait for finalization before publishing.',deposit.value)
})
$('fund').onclick=run(async()=>{
  check(source.value.trim()&&deposit.value.trim(),'Provide both signatures.')
  if(plan?.pending===deposit.value){
    const checked=await settle('check-deposit',{sourceSignature:source.value.trim(),signature:deposit.value.trim()})
    if(!checked.finalized){deposit.value='';saveLocal();resetPreview();report('Deposit failed or expired. Recheck the collection.');return}
  }
  const round=await calculate('fund')
  source.value='';deposit.value='';saveLocal();resetPreview()
  await load(round.id)
  report('Funding verified. Round '+round.id+' published.')
})
async function init(){
  cfg=await config()
  check(cfg.api&&cfg.ca,'Set up the API and official mint before funding rewards.')
  const status=await request(cfg,'rewards')
  check(status.enabled,'Inactive. Configure the rewards mint, fee creator and treasury on the server.')
  $('ops-settings').textContent='Main mint '+cfg.ca
  try{[source.value,deposit.value]=JSON.parse(localStorage.getItem('memaq:round:'+cfg.ca)||'["",""]')}catch{}
  fieldset.disabled=false
}
init().catch(error=>{$('ops-settings').textContent=error.message})
