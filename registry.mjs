import {validMint,evidence,listPools} from './evidence.mjs?v=6'
export {validMint}

// Only configuration served with this site may select the quote and registry.
// Neither URL parameters nor wallet-provided metadata can change them.
export async function config(){
  const r=await fetch('./project.json?v='+Math.floor(Date.now()/60000),{
    cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(7000)
  })
  if(!r.ok)throw Error('Could not load project settings.')
  const {ca,x,api}=await r.json()
  const local=['localhost','127.0.0.1'].includes(location.hostname)&&location.port==='8789'
  if(ca&&(!validMint(ca)||ca==='So11111111111111111111111111111111111111112'))throw Error('Check the official mint configuration.')
  if(api && (new URL(api).origin!==api || !api.startsWith('https://')))throw Error('Invalid registry URL.')
  return {ca:ca||'',x,api:api||(local?'http://127.0.0.1:8791':'')}
}

async function request({api,ca},path,params={},post){
  const query=new URLSearchParams({mint:ca,...params})
  const r=await fetch(api+'/api/'+path+'?'+query,{
    credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(16000),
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
      .filter(v=>validMint(v?.token)&&Number.isFinite(v.observed)).slice(0,25)
  }catch{return []}
}

export async function checkPair(cfg,token,register=false){
  const {ca,api}=cfg
  if(!validMint(token)||token===ca||!ca)throw Error('Choose two different mints.')
  if(api){
    const result=await (register?request(cfg,'register',{},{token}):request(cfg,'pair',{token}))
    if(result.token!==token)throw Error('Unexpected token.')
    return result
  }
  const result=await evidence(ca,token)
  if(register&&result.pump){
    try{
      const entries=[result.pump,...saved(ca).filter(v=>v.token!==token)].slice(0,25)
      localStorage.setItem(storageKey(ca),JSON.stringify(entries))
      result.stored=true
    }catch{}
  }
  return result
}

export async function registry(cfg,after){
  if(!cfg.ca)throw Error('Mint pending.')
  if(cfg.api)return request(cfg,'index',after?{after}:{})
  return {mint:cfg.ca, launches:saved(cfg.ca),...await listPools(cfg.ca)}
}
