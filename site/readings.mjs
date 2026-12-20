import {validMint} from './pools.mjs?v=6'

// Preserve the original 1× product of market-cap ratios. Never backfill a
// missing cap with the price, FDV, the sample basket, or a user's scenario.
export async function snapshot(tokens,fetcher=fetch){
  const mints=tokens.map(t=>t.mint)
  if(!mints.length||mints.length>5||!mints.every(validMint)||new Set(mints).size!==mints.length)
    throw Error('Expected one to five distinct mints')
  const r=await fetcher('https://api.jup.ag/tokens/v2/search?query='+mints.join(','),{
    credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)
  })
  if(!r.ok)throw Error('Market unavailable')
  const rows=await r.json()
  const points=mints.map(mint=>{
    const matches=rows.filter(row=>row?.id===mint)
    const cap=matches[0]?.mcap, asOf=Date.parse(matches[0]?.updatedAt)
    if(matches.length!==1||!Number.isFinite(cap)||cap<=0||!Number.isFinite(asOf)||asOf>Date.now()+60000)
      throw Error('Incomplete quotes')
    return {mint,cap,asOf}
  })
  return {time:Date.now(),points}
}

export function compare(start,now){
  if(!start?.points?.length||start.points.length!==now?.points?.length)throw Error('Incomplete basket')
  const ratios=now.points.map(({mint,cap,asOf},i)=>{
    const base=start.points[i]
    if(mint!==base.mint||!Number.isFinite(base.cap)||base.cap<=0||
       !Number.isFinite(base.asOf)||!Number.isFinite(asOf)||asOf<base.asOf||!Number.isFinite(cap)||cap<=0)
      throw Error('Mismatched snapshots')
    return cap/base.cap
  })
  const value=ratios.reduce((v,r)=>v*r,1)
  if(!Number.isFinite(value)||value<=0)throw Error('Invalid index value')
  return {value,ratios}
}

const pending=new WeakMap()
function read(record){
  // A single request on save/launch and when reopening the saved view.
  if(pending.has(record))return pending.get(record)
  const task=snapshot(record.tokens).finally(()=>pending.delete(record))
  pending.set(record,task)
  return task
}
export async function observe(record,view,persist){
  if(!record)return
  const age=ms=>{
    const minutes=Math.max(0,Math.floor((Date.now()-ms)/60000))
    if(minutes<1)return 'just now'
    if(minutes<60)return minutes+' min ago'
    return minutes<1440?Math.floor(minutes/60)+' hr ago':Math.floor(minutes/1440)+' d ago'
  }
  const format=x=>x<.001?'<0.001×':Number(x.toFixed(3))+'×'
  try{
    const now=await read(record)
    if(!record.start){
      record.start=now
      if(!persist(record))record.temporaryStart=true
    }
    const {value,ratios}=compare(record.start,now)
    if(!view?.isConnected)return
    const oldest=Math.min(...now.points.map(point=>point.asOf))
    const intro=document.createElement('strong')
    intro.textContent='Market cap index · '+format(value)
    const equation=document.createElement('span')
    equation.textContent=ratios.map((r,i)=>record.tokens[i].t+' '+format(r)).join(' · ')
    const note=document.createElement('small')
    note.textContent='First complete snapshot '+age(record.start.time)+'. Oldest Jupiter quote '+age(oldest)+
      '. Indicative only.'+(record.temporaryStart?' Baseline kept for this session.':'')
    view.replaceChildren(intro,equation,note)
  }catch{
    if(view?.isConnected)view.textContent='A full set of Jupiter market caps is unavailable. Only your personal scenario is shown.'
  }
}
