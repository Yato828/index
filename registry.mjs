import {validMint,pumpMint,evidence,listPools} from './evidence.mjs?v=11'
export {validMint}

// Only configuration served with this site may select the quote and registry.
// Neither URL parameters nor wallet-provided metadata can change them.
export async function settings(){
  const r=await fetch(new URL('./project.json?v='+Math.floor(Date.now()/60000),import.meta.url),{
    cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(7000)
  })
  if(!r.ok)throw Error('Could not load project settings.')
  const {ca,x,api}=await r.json()
  const local=['localhost','127.0.0.1'].includes(location.hostname)&&location.port==='8789'
  if(ca&&!pumpMint(ca))throw Error('Check the official mint configuration.')
  if(api==='self')return {ca:ca||'',x,api:location.origin}
  if(api && (new URL(api).origin!==api || !api.startsWith('https://')))throw Error('Invalid registry URL.')
  return {ca:ca||'',x,api:api||(local?'http://127.0.0.1:8791':'')}
}

export async function config(){
  const cfg=await settings()
  if(!cfg.api)return cfg
  const response=await fetch(cfg.api+'/api/status',{
    credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5000)
  })
  if(!response.ok)throw Error('Registry unavailable.')
  const {mint}=await response.json()
  if(mint!==''&&!pumpMint(mint))throw Error('Invalid registry address.')
  return {...cfg,ca:mint}
}

export function followMint(api,receive){
  if(!api)return
  let stream,interval
  const poll=()=>config().then(cfg=>receive(cfg.ca)).catch(()=>{})
  const fallback=()=>{interval??=setInterval(poll,15000)}
  function connect(){
    if(!window.EventSource)return fallback()
    stream=new EventSource(api+'/api/address-stream')
    stream.onmessage=event=>{
      const {mint}=JSON.parse(event.data)
      if(mint===''||pumpMint(mint))receive(mint)
      clearInterval(interval)
      interval=undefined
    }
    stream.onerror=fallback
  }
  connect()
  window.addEventListener('pagehide',()=>{stream?.close();clearInterval(interval);interval=undefined})
  window.addEventListener('pageshow',e=>{if(e.persisted)connect()})
}

export async function request({api,ca},path,params={},post,timeout=16000){
  const query=new URLSearchParams({mint:ca,...params})
  const r=await fetch(api+'/api/'+path+'?'+query,{
    credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(timeout),
    ...(post?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(post)}:{})
  })
  if(!r.ok)throw Error('Registry unavailable.')
  const result=await r.json()
  if(result.mint!==ca)throw Error('Unexpected quote mint.')
  return result
}

const storageKey=ca=>'memaq:checks:'+ca
function saved(ca){
  try{
    return JSON.parse(localStorage.getItem(storageKey(ca))||'[]')
      .filter(v=>pumpMint(v?.token)&&v.token!==ca&&Number.isFinite(v.observed))
  }catch{return []}
}

export async function checkPair(cfg,token,register=false,fresh=false){
  const {ca,api}=cfg
  if(!pumpMint(token)||token===ca||!pumpMint(ca))throw Error('A distinct Pump launch and the official quote mint are required.')
  if(api){
    const result=await (register?request(cfg,'register',fresh?{fresh:'1'}:{},{token}):request(cfg,'pair',{token}))
    if(result.token!==token)throw Error('Unexpected token.')
    return result
  }
  const result=await evidence(ca,token)
  if(register&&result.pump){
    try{
      const entries=[result.pump,...saved(ca).filter(v=>v.token!==token)]
      localStorage.setItem(storageKey(ca),JSON.stringify(entries))
      result.stored=true
    }catch{}
  }
  return result
}

export async function registry(cfg,after){
  if(!cfg.ca)throw Error('Mint pending.')
  if(cfg.api)return request(cfg,'index',after?{after}:{})
  const rows=saved(cfg.ca).filter(r=>!after||r.token>after).sort((a,b)=>a.token<b.token?-1:a.token>b.token?1:0)
  const page=rows.slice(0,100)
  return {mint:cfg.ca,...await listPools(cfg.ca,page),next:rows.length>100?page.at(-1).token:null}
}
