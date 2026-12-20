import {config,request} from './registry.mjs?v=11'
export const el=(tag,text,cls)=>{
  const n=document.createElement(tag)
  if(text)n.textContent=text
  if(cls)n.className=cls
  return n
}
export const sol=n=>(Number(n)/1e9).toLocaleString('en-US',{maximumFractionDigits:9})+' SOL'
export const short=s=>s.slice(0,6)+'…'+s.slice(-5)
export function proof(address,label,path='tx'){
  const a=el('a',label+' ↗')
  a.href='https://solscan.io/'+path+'/'+encodeURIComponent(address)
  a.target='_blank'
  a.rel='noopener noreferrer'
  a.title=address
  return a
}
const capSource={pump:'Pump.fun',dexscreener:'DEX Screener',jupiter:'Jupiter'}
const displayWeight=n=>Number(n.toPrecision(6)).toString()
function capLabel(point,label){
  const value=point.cap.toLocaleString('en-US',{style:'currency',currency:'USD',maximumSignificantDigits:7})
  const line=el('small',label+' '+value)
  const source=el('small',capSource[point.source])
  const time=new Date(point.asOf)
  const stamp=el('time',time.toLocaleString('en-US',{dateStyle:'short',timeStyle:'short',timeZone:'UTC'})+' UTC')
  stamp.dateTime=time.toISOString()
  stamp.title=time.toUTCString()
  line.append(source,stamp)
  line.className='cap-point'
  return line
}
export function showRound(container,round,{query='',control}={}){
  container.replaceChildren()
  if(!round)return
  const links=el('div','','proofs')
  if(round.sourceSignature)links.append(proof(round.sourceSignature,round.venue==='amm'?'PumpSwap fee collection':'Pump curve fee collection'))
  if(round.signature)links.append(proof(round.signature,'Treasury deposit'),proof(round.treasury,'Treasury','account'))
  const total=el('h2',sol(round.lamports)+(round.id?' allocated':' proposed'))
  container.append(total,el('p',sol(round.feeLamports)+' in creator fees · '+displayWeight(round.totalWeight)+' total weight · '+round.allocations.length+(round.allocations.length===1?' launch':' launches')),links)
  let n=0
  for(const r of round.allocations){
    if(query&&![r.name,r.symbol,r.token,r.creator].some(v=>v.toLowerCase().includes(query.toLowerCase())))continue
    n++
    const row=el('div','','entry'),token=el('div'),weight=el('div')
    token.append(el('strong','$'+r.symbol),proof(r.token,short(r.token),'token'),
      proof(r.creator,'Creator '+short(r.creator),'account'),proof(r.launchSignature,'Launch'))
    weight.append(el('small','Fee weight'),el('strong',displayWeight(r.weight)+'×'))
    if(r.startCap&&r.roundCap){
      weight.append(capLabel(r.startCap,'Start'),capLabel(r.roundCap,'Round'))
    }else if(Array.isArray(r.days)){
      // Existing funded rounds keep their original, immutable receipts.
      for(const d of r.days)weight.append(proof(d.signature,'Archived receipt'))
    }
    row.append(token,weight)
    for(const kind of ['payout','buyback']){
      const cell=el('div'),payout=kind==='payout',signature=r[kind+'Signature']
      cell.append(el('small',payout?'Creator payout':'Buyback'),el('strong',sol(payout?r.creatorLamports:r.buybackLamports)))
      if(signature)cell.append(proof(signature,payout?'Paid':'Purchased'))
      else if(round.id){
        cell.append(el('small','Pending'))
        if(control)control(cell,r,kind)
      }
      row.append(cell)
    }
    container.append(row)
  }
  if(!n)container.append(el('p','No matching launches in this round.'))
}
async function start(){
  const notice=document.querySelector('#notice'),list=document.querySelector('#list')
  const filter=document.querySelector('#filter-round'),view=document.querySelector('#detail')
  const token=new URLSearchParams(location.search).get('token')
  if(token&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(token))filter.value=token
  const cfg=await config()
  if(!cfg.api||!cfg.ca){
    notice.textContent='No verified rounds to display. Each funded round includes a deposit receipt and a record of payments and buybacks.'
    return
  }
  let round,version=0
  const show=()=>showRound(view,round,{query:filter.value.trim()})
  async function load(){
    const id=++version
    const data=await request(cfg,'reward-rounds',{id:list.value||0})
    if(id!==version)return
    const refunds=document.querySelector('#reimbursements')
    refunds.replaceChildren()
    document.querySelector('#sponsored').hidden=!data.refunds?.length
    for(const r of data.refunds||[]){
      const row=el('div','','entry')
      row.append(proof(r.signature,'#'+r.ordinal+' · '+r.symbol),proof(r.token,short(r.token),'token'),
        proof(r.creator,short(r.creator),'account'),r.refundSignature?proof(r.refundSignature,sol(r.refundLamports)):'No verified refund')
      refunds.append(row)
      if(token===r.token)document.querySelector('#sponsored').open=true
    }
    if(!data.round){notice.textContent='No funded rounds yet. A verified treasury deposit opens each round.';return}
    round=data.round
    if(!list.options.length){
      for(const r of data.rounds)list.add(new Option('Round '+r.id+' · '+new Date(r.createdAt).toLocaleDateString('en-US',{dateStyle:'medium'}),r.id))
    }
    document.querySelector('.selectors').hidden=false
    notice.textContent='Round '+round.id+' · Fees collected '+new Date(round.sourceBlockTime*1000).toUTCString()
    show()
  }
  filter.oninput=show
  list.onchange=()=>{view.replaceChildren();round=null;load().catch(()=>notice.textContent='Round unavailable. Reload and try again.')}
  await load()
}
if(document.querySelector('#detail'))start().catch(()=>document.querySelector('#notice').textContent='Registry unavailable. Try again later.')
