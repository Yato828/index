import {checkPair, config, registry, validMint} from './registry.mjs?v=6'
import {usePool} from './fees.mjs?v=6'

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
let generation=0
async function board(){
  const current=++generation
  list.replaceChildren()
  more.hidden=true
  const cfg=await config()
  if(current!==generation)return
  if(!cfg.ca){
    status.textContent='Waiting for the official mint. The sample coins above are separate.'
    return
  }
  status.textContent='Looking up Pump launches and Raydium pools…'
  const entries=new Map()
  let after,partial=false,tail=false
  async function page(){
    if(!tail){
      const data=await registry(cfg,after)
      if(current!==generation)return
      for(const row of [...data.pools,...data.launches]){
        if(!validMint(row.token)||row.token===cfg.ca)continue
        const item=entries.get(row.token)||{mint:row.token,symbol:basket.get(row.token)?.symbol,count:0}
        if(row.address){
          item.count++
          item.symbol||=row.symbol?.replace(/^\$+/,'')
          if(row.liquidityUsd!=null)item.tvl=(item.tvl||0)+row.liquidityUsd
          else item.incomplete=true
        }else item.pump=true
        entries.set(row.token,item)
      }
      partial||=data.partial
      after=data.next
    }
    const rows=[...entries.values()]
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
  let limit=8
  const failure=()=>{if(current===generation){status.textContent='Could not load all pairs. Check a mint directly or try again later.';more.disabled=false}}
  more.onclick=()=>{more.disabled=true;limit+=20;page().catch(failure)}
  await page().catch(failure)
}
function refresh(){
  board().catch(()=>{status.textContent='Could not load project settings. Check back later.'})
}

function poolView(pool){
  const row=node('div','','pool-view')
  row.append(external('https://solscan.io/account/'+pool.address,'Raydium CPMM · '+short(pool.address)),
    node('span','TVL '+usd(pool.liquidityUsd)+' · 24h volume '+usd(pool.volume24hUsd)),
    node('span','1 token ≈ '+pool.priceInMemaq.toLocaleString('en-US',{maximumSignificantDigits:5})+' MEMAQ'))
  if([pool.volume24hUsd,pool.feeRate,pool.lpFeeShare].every(Number.isFinite)&&pool.volume24hUsd<=1e12){
    row.append(action('Estimate LP fees →',()=>{
      if(usePool(pool)){
        byId('memaq-pair').close()
        byId('fees').scrollIntoView()
      }
    }))
  }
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
      if(!live())return
      const {pump,pools,found,partial}=result
      warning.textContent=(found?'Pair found. ':partial?'Pair status unknown. ':'No matching pair found. ')+
        (partial?'Some results are unavailable. ':'')+'Raydium data may lag. A match proves neither project approval nor LP ownership.'
      if(pump){
        const summary=node('div','','pool-view')
        summary.append(external('https://pump.fun/coin/'+token,'Pump · Native $MEMAQ quote'),
          node('span',pump.complete?'Curve complete. Check Pump for migration status.':'Bonding curve open at last check.'))
        if(register){
          summary.append(node('b',result.registered?'Registered in MEMAQ.':result.stored?'Saved to this browser.':'Could not save this check.'))
          refresh()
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
        box.append(node('p','An existing token needs a separate pool. On Raydium, select Standard (CPMM), confirm both mints and set the initial price. Funding both sides costs fees and puts both assets at risk.'),
          external('https://raydium.io/liquidity/create-pool/','Create on Raydium'))
      }
    }catch{
      if(!live())return
      warning.textContent='Could not verify this pair. No new listing confirmed. Try again later.'
    }
  }
  await check(false)
}

refresh()
const pair=new URLSearchParams(location.search).get('pair')
if(validMint(pair))window.featured.then(()=>window.openMemaqPair(basket.get(pair)||{mint:pair}))
