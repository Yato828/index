import {config,registry,validMint} from './registry.mjs?v=11'
import {showLaunches} from './history.mjs?v=10'

const byId=id=>document.getElementById(id)
const status=byId('registry-status'),list=byId('registry-list'),more=byId('more-pairs')
const short=mint=>mint.slice(0,6)+'…'+mint.slice(-6)
const requested=new URLSearchParams(location.search).get('pair')
let generation=0,limit=8,registered=[],settings={ca:'',api:''}

function node(tag,text){
  const el=document.createElement(tag)
  el.textContent=text
  return el
}
function external(url,text){
  const a=node('a',text+' ↗')
  a.href=url
  a.target='_blank'
  a.rel='noopener noreferrer'
  return a
}
function row({mint,symbol,venue,address}){
  const element=node('div','')
  element.className='registry-coin'
  element.classList.toggle('selected',requested===mint)
  const ticker=node('strong',symbol?'$'+symbol+' / $MEMAQ':short(mint)+' / $MEMAQ')
  ticker.title=mint
  element.append(ticker,external('https://solscan.io/token/'+mint,short(mint)),node('span',venue),
    address?external('https://solscan.io/account/'+address,'View pool'):external('https://pump.fun/coin/'+mint,'View on Pump'))
  return element
}
function draw(){
  list.replaceChildren(...registered.slice(0,limit).map(row))
  more.hidden=registered.length<=limit
}
function publish(cfg,rows){
  settings=cfg
  registered=rows
  draw()
  window.dispatchEvent(new CustomEvent('registry-coins',{detail:rows}))
  showLaunches(cfg,rows).catch(()=>{})
}
async function board(){
  const current=++generation
  try{
    const cfg=await config()
    if(current!==generation)return
    if(!cfg.ca){
      publish(cfg,[])
      status.textContent='Verified Pump launches and their PumpSwap pools will appear here after launch.'
      return
    }
    if(!list.children.length)status.textContent='Checking Pump launches and PumpSwap pools…'
    const entries=new Map()
    let after,partial=false
    do {
      const data=await registry(cfg,after)
      if(current!==generation)return
      const pools=new Map(data.pools.filter(p=>p.venue==='PumpSwap'&&p.quote===cfg.ca&&
        validMint(p.address)&&p.tokenReserve>0&&p.memaqReserve>0).map(p=>[p.token,p]))
      for(const launch of data.launches){
        const {token:mint,complete}=launch
        if(!validMint(mint)||mint===cfg.ca||typeof complete!=='boolean')continue
        const address=complete&&pools.get(mint)?.address
        const venue=address?'PumpSwap pool':data.partial?'Last verified on Pump':complete?'Curve complete · Pool unverified':'Pump curve'
        entries.set(mint,{mint,venue,address,symbol:launch.symbol||basket.get(mint)?.symbol,name:launch.name})
      }
      partial||=data.partial
      if(data.next&&(!validMint(data.next)||data.next<=after))throw Error('Invalid cursor')
      after=data.next
    }while(after)
    // Deep links can only highlight a pair that was already verified.
    const rows=[...entries.values()]
    if(entries.has(requested))rows.unshift(...rows.splice(rows.indexOf(entries.get(requested)),1))
    publish(cfg,rows)
    status.textContent=(rows.length?rows.length+(rows.length===1?' pair':' pairs')+' with the official $MEMAQ mint. ':'No verified $MEMAQ pairs to display. ')+
      (partial?'Some live checks are unavailable. ':'')+
      (validMint(requested)&&!entries.has(requested)?'The requested mint is not in this list.':'')
  }catch{
    if(current!==generation)return
    publish({ca:'',api:''},[])
    status.textContent='We couldn’t verify the registry right now. Try again later.'
  }
}
window.addEventListener('pageshow',e=>{if(e.persisted)board()})
window.addEventListener('mint-changed',()=>{
  limit=8
  publish({ca:'',api:''},[])
  board()
})
more.onclick=()=>{limit+=20;draw()}
board()
setInterval(()=>{if(!document.hidden)board()},90000)
