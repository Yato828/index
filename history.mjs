import {validMint,request,config} from './registry.mjs?v=11'

let mediaOrigin, database
function open(){
  return database??=new Promise((resolve,reject)=>{
    const req=indexedDB.open('memaq-history',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('coins',{keyPath:['quote','mint']})
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
async function records(){
  const db=await open()
  return new Promise((resolve,reject)=>{
    const req=db.transaction('coins').objectStore('coins').getAll()
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
const defined=coin=>Object.fromEntries(Object.entries(coin).filter(([,v])=>v!=null&&v!==''))
const validIcon=src=>typeof src==='string'&&((mediaOrigin&&src.startsWith(mediaOrigin+'/api/media/'))||/^(?:data:image\/(?:webp|png|jpeg);base64,|https:\/\/static\.datapi\.jup\.ag\/|tokens\/|icons\/)/.test(src))
async function save(rows){
  if(!rows.length)return
  const db=await open()
  await new Promise((resolve,reject)=>{
    const tx=db.transaction('coins','readwrite')
    const store=tx.objectStore('coins')
    for(const row of rows){
      const req=store.get([row.quote,row.mint])
      req.onsuccess=()=>{
        const old=req.result
        store.put({...old,...defined(row),quote:row.quote,icon:old?.icon?.startsWith('data:')?old.icon:row.icon||old?.icon,seen:old?.seen||row.seen||Date.now()})
      }
    }
    tx.oncomplete=resolve
    tx.onabort=()=>reject(tx.error)
  })
}
function local(item){
  return {quote:'',mint:item.launchMint,launchQuote:item.quoteMint,
    name:typeof item.name==='string'?item.name:null,symbol:typeof item.ticker==='string'?item.ticker:null,
    icon:validIcon(item.thumbnail)?item.thumbnail:null,signature:item.signature}
}
export async function beginLaunch(token){
  const cfg=await config()
  if(!cfg.api||!validMint(cfg.ca))return
  await request(cfg,'intent',{},{token},10000)
  return cfg
}
const pendingPrefix='memaq:pending:'
export async function queueLaunch(cfg,token,signature){
  if(!cfg?.api||!validMint(cfg.ca)||!validMint(token)||token===cfg.ca||!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature))return
  const key=pendingPrefix+token
  try{
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({signature,api:cfg.api,ca:cfg.ca,at:Date.now()}))
  }catch{}
  const url=new URL(cfg.api+'/api/launch')
  url.searchParams.set('signature',signature)
  url.searchParams.set('mint',cfg.ca)
  const response=await fetch(url,{method:'POST',credentials:'omit',keepalive:true,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({token})})
  if(response.ok)try{localStorage.removeItem(key)}catch{}
}
function retrySubmissions(cfg){
  if(!cfg.api||!validMint(cfg.ca))return
  try{
    for(const key of Object.keys(localStorage).filter(k=>k.startsWith(pendingPrefix))){
      const {signature,api,ca,at}=JSON.parse(localStorage.getItem(key))
      if(!Number.isFinite(at)||Date.now()-at>86400000){localStorage.removeItem(key);continue}
      if(api===cfg.api&&ca===cfg.ca)queueLaunch(cfg,key.slice(pendingPrefix.length),signature).catch(()=>{})
    }
  }catch{}
}
async function publish(cfg,row){
  if(!cfg?.api||!cfg.ca||row.launchQuote!==cfg.ca||!row.signature||row.synced)return
  await request(cfg,'launch',{signature:row.signature},{token:row.mint})
  try{localStorage.removeItem(pendingPrefix+row.mint)}catch{}
  await save([{quote:'',mint:row.mint,synced:true}])
}
export async function saveLaunch(item,cfg){
  const row=local(item)
  await save([row]).catch(()=>{})
  if(!cfg?.api||!cfg.ca||row.launchQuote!==cfg.ca||!row.signature)return false
  for(const delay of [0,2500,6000]){
    if(delay)await new Promise(r=>setTimeout(r,delay))
    try{await publish(cfg,row);return true}catch{}
  }
  return false
}
// Enrich only mints that were verified by the registry, never the market catalog.
async function launchMetadata(mints){
  if(!mints.length)return []
  const url=new URL('https://api.jup.ag/tokens/v2/search')
  url.searchParams.set('query',mints.join(','))
  const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(10000)})
  if(!response.ok)return []
  const rows=await response.json()
  return rows.filter(c=>mints.includes(c?.id)).map(c=>({
    mint:c.id,name:String(c.name||'').slice(0,80),symbol:String(c.symbol||'').slice(0,24),
    icon:typeof c.icon==='string'&&c.icon.startsWith('https://static.datapi.jup.ag/')?c.icon:null,
    price:c.usdPrice,cap:c.mcap
  }))
}

let revision=0
export async function showLaunches(cfg,live=[]){
  retrySubmissions(cfg)
  mediaOrigin=cfg.api
  const version=++revision
  const [{renderLaunches},saved]=await Promise.all([
    import('./launches.js?v=10'),records().catch(()=>[])
  ])
  if(version!==revision)return
  const coins=new Map()
  function add(row){
    const {mint}=row
    if(!validMint(mint)||mint===cfg.ca)return
    const base=coins.get(mint)||{}
    coins.set(mint,{...base,mint,
      name:row.name||base.name,symbol:row.symbol||base.symbol,
      icon:base.icon?.startsWith('data:')?base.icon:validIcon(row.icon)?row.icon:base.icon,
      launched:!!(base.launched||row.launched||row.quote===''),
      paired:!!(base.paired||row.paired||cfg.ca&&(row.quote===cfg.ca||row.launchQuote===cfg.ca)),
      seen:Math.max(base.seen||0,row.seen||0)})
  }
  const paint=()=>{if(version===revision)renderLaunches([...coins.values()].sort((a,b)=>b.seen-a.seen))}
  // Local artwork can enrich a verified launch. A local record, a historical
  // pool or a saved personal index alone cannot claim public membership.
  const artwork=new Map()
  for(const row of saved){
    if(!cfg.ca||!(row.quote===cfg.ca||row.launchQuote===cfg.ca))continue
    if(!artwork.has(row.mint)||row.icon?.startsWith('data:'))artwork.set(row.mint,row)
    if(!row.quote&&row.signature&&!row.synced)publish(cfg,row).catch(()=>{})
  }
  function verified(row){
    const local=artwork.get(row.mint)
    add({...row,icon:row.icon||local?.icon,name:row.name||local?.name,symbol:row.symbol||local?.symbol})
  }
  for(const coin of live)verified({...coin,paired:true})
  paint()
  if(cfg.api&&cfg.ca)try{
    let after
    do{
      const page=await request(cfg,'history',after?{after}:{})
      if(version!==revision)return
      const cache=[]
      for(const row of page.coins){
        if(!validMint(row.mint)||!row.paired)continue
        verified(row)
        const data={mint:row.mint,name:row.name,symbol:row.symbol,seen:row.seen,icon:validIcon(row.icon)?row.icon:null}
        if(row.launched)cache.push({...data,quote:'',launchQuote:cfg.ca,synced:true})
        if(row.paired&&cfg.ca)cache.push({...data,quote:cfg.ca})
      }
      save(cache).catch(()=>{})
      if(page.next&&(!validMint(page.next)||page.next<=after))break
      after=page.next
    }while(after)
    paint()
  }catch{}
  const ids=[...coins.keys()]
  for(let i=0;i<ids.length;i+=40){
    const matches=await launchMetadata(ids.slice(i,i+40)).catch(()=>[])
    if(version!==revision)return
    const updates=[]
    for(const match of matches){
      const c=coins.get(match.mint)
      if(!c)continue
      const icon=c.icon?.startsWith('data:')?c.icon:match.icon||c.icon
      const row={...c,...defined(match),icon,name:c.name||match.name,symbol:c.symbol||match.symbol}
      coins.set(c.mint,row)
      updates.push({quote:c.launched?'':cfg.ca,mint:c.mint,name:row.name,symbol:row.symbol,icon})
    }
    if(updates.length){save(updates).catch(()=>{});paint()}
  }
}
