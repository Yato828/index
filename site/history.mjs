import {validMint,request,config} from './registry.mjs?v=9'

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
  if(!cfg.api)return
  await request(cfg,'intent',{},{token},10000)
  return cfg
}
const pendingPrefix='memaq:pending:'
export async function queueLaunch(cfg,token,signature){
  if(!validMint(token)||!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature))return
  const key=pendingPrefix+token
  try{
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({signature,api:cfg.api,at:Date.now()}))
  }catch{}
  const url=new URL(cfg.api+'/api/launch')
  url.searchParams.set('signature',signature)
  const response=await fetch(url,{method:'POST',credentials:'omit',keepalive:true,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({token})})
  if(response.ok)try{localStorage.removeItem(key)}catch{}
}
function retrySubmissions(cfg){
  if(!cfg.api)return
  try{
    for(const key of Object.keys(localStorage).filter(k=>k.startsWith(pendingPrefix))){
      const {signature,api,at}=JSON.parse(localStorage.getItem(key))
      if(!Number.isFinite(at)||Date.now()-at>86400000){localStorage.removeItem(key);continue}
      if(api===cfg.api)queueLaunch(cfg,key.slice(pendingPrefix.length),signature).catch(()=>{})
    }
  }catch{}
}
async function publish(cfg,row){
  if(!cfg?.api||!row.signature||row.synced)return
  await request(cfg,'launch',{signature:row.signature},{token:row.mint})
  try{localStorage.removeItem(pendingPrefix+row.mint)}catch{}
  await save([{quote:'',mint:row.mint,synced:true}])
}
export async function saveLaunch(item,cfg){
  const row=local(item)
  await save([row]).catch(()=>{})
  if(!cfg?.api||!row.signature)return false
  for(const delay of [0,2500,6000]){
    if(delay)await new Promise(r=>setTimeout(r,delay))
    try{await publish(cfg,row);return true}catch{}
  }
  return false
}
export function savePairs(quote,rows){
  return save(rows.filter(r=>validMint(r.token)&&r.token!==quote).map(r=>({
    quote,mint:r.token,name:r.name,symbol:r.symbol,icon:validIcon(r.icon)?r.icon:null
  }))).catch(()=>{})
}

let revision=0
export async function showLaunches(cfg,live=[]){
  retrySubmissions(cfg)
  mediaOrigin=cfg.api
  const version=++revision
  const [{renderLaunches},saved,snapshot]=await Promise.all([
    import('./launches.js?v=8'),records().catch(()=>[]),window.Market.snapshot,window.featured
  ])
  if(version!==revision)return
  const market=new Map((snapshot.items||[]).map(c=>[c.mint,c]))
  const coins=new Map()
  function add(row){
    const {mint}=row
    if(!validMint(mint)||mint===cfg.ca)return
    const old=coins.get(mint)
    const known=basket.get(mint)||market.get(mint)||{}
    const base=old||{name:known.name,symbol:known.symbol,icon:known.icon}
    coins.set(mint,{...base,mint,
      name:row.name||base.name,symbol:row.symbol||base.symbol,
      icon:base.icon?.startsWith('data:')?base.icon:validIcon(row.icon)?row.icon:base.icon,
      launched:!!(old?.launched||row.launched||row.quote===''),
      paired:!!(old?.paired||row.paired||cfg.ca&&(row.quote===cfg.ca||row.launchQuote===cfg.ca)),
      seen:Math.max(old?.seen||0,row.seen||0)})
  }
  const paint=()=>{if(version===revision)renderLaunches([...coins.values()].sort((a,b)=>b.seen-a.seen))}
  for(const row of saved){
    if(row.quote&&row.quote!==cfg.ca)continue
    add(row)
    if(!row.quote&&row.signature&&!row.synced)publish(cfg,row).catch(()=>{})
  }
  const legacy=[]
  try{
    for(const item of JSON.parse(localStorage.getItem('index:indices:v1')||'[]')){
      if(!validMint(item?.launchMint))continue
      const row=local(item)
      add(row)
      if(!saved.some(r=>!r.quote&&r.mint===row.mint))legacy.push(row)
    }
  }catch{}
  save(legacy).catch(()=>{})
  for(const coin of live)add({...coin,paired:true})
  paint()
  if(cfg.api)try{
    let after
    do{
      const page=await request(cfg,'history',after?{after}:{})
      if(version!==revision)return
      const cache=[]
      for(const row of page.coins){
        if(!validMint(row.mint))continue
        add(row)
        const data={mint:row.mint,name:row.name,symbol:row.symbol,seen:row.seen,icon:validIcon(row.icon)?row.icon:null}
        if(row.launched)cache.push({...data,quote:'',synced:true})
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
    const matches=await window.Market.launchMetadata(ids.slice(i,i+40)).catch(()=>[])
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
