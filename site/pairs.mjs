import {config,registry,validMint} from './registry.mjs?v=11'
import {showLaunches} from './history.mjs?v=12'

// An index entry describes the venue. Only the launch history can add a card.
async function venues(cfg){
  const entries=new Map()
  let after
  do{
    const data=await registry(cfg,after)
    const pools=new Map(data.pools.filter(p=>p.venue==='PumpSwap'&&p.quote===cfg.ca&&
      validMint(p.address)&&p.tokenReserve>0&&p.memaqReserve>0).map(p=>[p.token,p.address]))
    for(const {token,complete,name,symbol} of data.launches){
      if(!validMint(token)||token===cfg.ca||typeof complete!=='boolean')continue
      const address=complete?pools.get(token):undefined
      const venue=address?'PumpSwap pool':data.partial?'Last verified on Pump':complete?'Pool unverified':'Pump curve'
      entries.set(token,{venue,address,name,symbol})
    }
    if(data.next&&(!validMint(data.next)||data.next<=after))throw Error('Invalid cursor')
    after=data.next
  }while(after)
  return entries
}

let generation=0
async function refresh(){
  const current=++generation
  const cfg=await config().catch(()=>null)
  if(current===generation)await showLaunches(cfg,venues)
}
window.addEventListener('pageshow',e=>{if(e.persisted)refresh()})
window.addEventListener('mint-changed',()=>{
  // Invalidate the previous mint's in-flight history and pool lookups immediately.
  showLaunches({ca:'',api:''})
  refresh()
})
refresh()
setInterval(()=>{if(!document.hidden)refresh()},90000)
