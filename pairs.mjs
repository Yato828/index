import {checkPair, config, registry, validMint} from './registry.mjs?v=9'
import {poolForm} from './create-pool.mjs?v=2'
import {savePairs,showLaunches} from './history.mjs?v=9'
const byId=id=>document.getElementById(id)
const status=byId('registry-status'), list=byId('registry-list'), more=byId('more-pairs')
const short=mint=>mint.slice(0,6)+'…'+mint.slice(-6)
const usd=value=>Number.isFinite(value)?value.toLocaleString('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2}):'—'
function node(tag,text,cls){
  const el=document.createElement(tag)
  if(cls)el.className=cls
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
function action(text,run){
  const b=node('button',text)
  b.type='button'
  b.onclick=run
  return b
}
let registered=[],settings={ca:'',api:''}
function updateFeed(){
  showLaunches(settings,registered).catch(error=>console.warn('Launch strip unavailable',error))
}
window.addEventListener('storage',e=>{if(!e.key||e.key==='index:indices:v1')updateFeed()})
window.addEventListener('pageshow',e=>{if(e.persisted)refreshBoard()})
updateFeed()

let generation=0,limit=8
async function board(){
  const current=++generation
  const cfg=await config()
  if(current!==generation)return
  settings=cfg
  registered=[]
  if(!cfg.ca){
    list.replaceChildren()
    more.hidden=true
    updateFeed()
    status.textContent='Waiting for the official $MEMAQ mint.'
    return
  }
  if(!list.children.length)status.textContent='Looking up Pump launches and Raydium pools…'
  const entries=new Map()
  let after,partial=false,tail=false
  async function page(){
    if(!tail){
     do{
      const data=await registry(cfg,after)
      if(current!==generation)return
      for(const row of [...data.pools,...data.launches]){
        if(!validMint(row.token)||row.token===cfg.ca)continue
        const item=entries.get(row.token)||{mint:row.token,symbol:basket.get(row.token)?.symbol,count:0}
        if(row.address){
          item.count++
          item.name||=row.name
          item.symbol||=row.symbol?.replace(/^\$+/,'')
          if(row.liquidityUsd!=null)item.tvl=(item.tvl||0)+row.liquidityUsd
          else item.incomplete=true
        }else item.pump=true
        entries.set(row.token,item)
      }
      partial||=data.partial
      if(data.next&&data.next<=after)throw Error('Invalid cursor')
      after=data.next
     }while(after)
    }
    const rows=[...entries.values()]
    if(!tail){
      registered=rows
      window.dispatchEvent(new CustomEvent('registry-coins',{detail:rows}))
      await savePairs(cfg.ca,rows.map(r=>({...r,token:r.mint})))
      if(current!==generation)return
      updateFeed()
    }
    const visible=rows.slice(0,limit)
    tail=visible.length<rows.length
    const count=rows.length
    status.textContent=(count?count+(count===1?' coin':' coins')+(partial||after?' found so far. ':'. '):'')+
      (cfg.api?'Registered Pump launches':'Pump checks saved in this browser')+
      ' and funded Raydium CPMM pools. '+(partial?'Some sources are incomplete. ':'')+
      (count?'Open a coin to check its latest status.':partial?'':'No matches yet.')
    list.replaceChildren(...visible.map(item=>{
      const row=action('',()=>window.openMemaqPair(basket.get(item.mint)||item))
      row.title=item.mint
      row.className='registry-coin'
      row.append(node('strong',item.symbol?'$'+item.symbol:short(item.mint)),
        node('code',item.symbol?short(item.mint):'Solana mint'),
        node('span',[item.pump?'Pump':'',item.count?item.count+' CPMM '+(item.count===1?'pool':'pools'):''].filter(Boolean).join(' · ')),
        node('span',item.count?'TVL '+usd(item.incomplete?null:item.tvl):'Check curve'),node('b','→'))
      return row
    }))
    more.hidden=!tail&&!after
    more.disabled=false
  }
  const failure=()=>{if(current===generation){status.textContent='Could not load all pairs. Check a mint directly or try again later.';more.disabled=false}}
  more.onclick=()=>{more.disabled=true;limit+=20;page().catch(failure)}
  await page().catch(()=>{failure();updateFeed()})
}
function refreshBoard(){
  board().catch(()=>{status.textContent='Could not load project settings. Check back later.'})
}

function poolView(pool){
  const row=node('div','','pool-view')
  row.append(external('https://solscan.io/account/'+pool.address,'Raydium CPMM · '+short(pool.address)),
    node('span','TVL '+usd(pool.liquidityUsd)+' · 24h volume '+usd(pool.volume24hUsd)),
    node('span','1 token ≈ '+pool.priceInMemaq.toLocaleString('en-US',{maximumSignificantDigits:5})+' MEMAQ'))
  return row
}
export async function showPair(token,box,warning,live,ready){
  const cfg=await config()
  if(!live())return
  ready(cfg)
  if(!cfg.ca){
    warning.textContent='Preview only. Pair checks open once the official $MEMAQ mint is published. Listing pays no bonus.'
    return
  }
  if(cfg.ca===token){warning.textContent='Choose a coin other than $MEMAQ.';return}
  const quote=external('https://solscan.io/token/'+cfg.ca,'$MEMAQ · '+cfg.ca)
  async function check(register){
    box.replaceChildren(quote)
    warning.textContent='Checking the Pump curve and Raydium reserves…'
    try{
      const result=await checkPair(cfg,token,register)
      const {pump,pools,found,partial}=result
      if(found){
        const rows=pump?[pump,...pools]:pools
        await savePairs(cfg.ca,rows)
        if(!registered.some(c=>c.mint===token))registered.push({mint:token,name:pools[0]?.name,symbol:pools[0]?.symbol})
        updateFeed()
      }
      if(!live())return
      warning.textContent=(found?'Pair found. ':partial?'Pair status unknown. ':'No matching pair found. ')+
        (partial?'Some results are unavailable. ':'')+'Raydium data may lag. A match proves neither project approval nor LP ownership.'
      if(pump){
        const summary=node('div','','pool-view')
        summary.append(external('https://pump.fun/coin/'+token,'Pump · Native $MEMAQ quote'),
          node('span',pump.complete?'Curve complete. Check Pump for migration status.':'Bonding curve open at last check.'))
        if(register){
          summary.append(node('b',result.registered?'Registered in MEMAQ.':result.stored?'Saved to this browser.':'Could not save this check.'))
          refreshBoard()
        }else summary.append(action(cfg.api?'Register Pump launch →':'Save check in this browser →',()=>check(true)))
        box.append(summary)
      }
      if(found){
        const symbol=basket.get(token)?.symbol||pools.find(p=>p.symbol)?.symbol||short(token)
        const track=action('Add to personal index →',()=>{
          try{
            sessionStorage.setItem('memaq:add-coin',JSON.stringify({mint:token,t:symbol}))
            location.href='launchpad.html#/build'
          }catch{warning.textContent='Allow browser storage to pass this coin to the index builder.'}
        })
        const share=action('Copy link to this pair',async()=>{
          const url=new URL('./?pair='+token+'#pairs',location.href).href
          try{await navigator.clipboard.writeText(url);share.textContent='Pair link copied'}
          catch{window.prompt('Copy link to pair',url)}
        })
        box.append(track,share)
      }
      for(const pool of pools)box.append(poolView(pool))
      if(!found&&!partial){
        box.append(poolForm({token,cfg,live,async refresh(pool){
          await savePairs(cfg.ca,[pool])
          await checkPair(cfg,token,true,true).catch(()=>{})
          refreshBoard()
          if(live())box.append(poolView(pool))
        }}),external('https://raydium.io/liquidity/create-pool/','Open Raydium instead'))
      }
    }catch{
      if(!live())return
      warning.textContent='Could not verify this pair. No new listing confirmed. Try again later.'
    }
  }
  await check(false)
}

refreshBoard()
window.addEventListener('mint-changed',()=>{
  byId('memaq-pair')?.close()
  window.dispatchEvent(new CustomEvent('registry-coins',{detail:[]}))
  list.replaceChildren()
  more.hidden=true
  limit=8
  refreshBoard()
})
setInterval(()=>{if(!document.hidden)refreshBoard()},90000)
const pair=new URLSearchParams(location.search).get('pair')
if(validMint(pair))window.featured.then(()=>window.openMemaqPair(basket.get(pair)||{mint:pair}))
