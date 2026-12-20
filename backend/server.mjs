import {rewards} from './rewards.mjs'
import {adminPassword,addressManager} from './admin.mjs'
import {isIP} from 'node:net'
import {serve} from './web.mjs'
import {mediaStore} from './media.mjs'
import {reconciler} from './reconcile.mjs'
import {history,rpc} from './history.mjs'
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {evidence, listPools, pumpMint, validMint} from '../site/evidence.mjs'

const defaults = new Set(['https://yato828.github.io','http://127.0.0.1:8789','http://localhost:8789'])
const bad = (code, message) => Object.assign(new Error(message), {code})

async function bodyOf(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')) throw bad(415,'JSON required')
  let raw=''
  for await (const part of req) {
    raw+=part
    if(raw.length>256) throw bad(413,'Payload too large')
  }
  try {
    const data=JSON.parse(raw)
    if(data && typeof data.token==='string' && Object.keys(data).length===1) return data.token
  } catch {}
  throw bad(400,'Send only the token mint')
}

export function createRegistry({rewardConfig={},readMarketCaps,mint='', filename=':memory:', inspect, chain=rpc,password,publicOrigin='',origins=defaults,trustProxy=false,background=false}={}) {
  if(publicOrigin&&(new URL(publicOrigin).origin!==publicOrigin||!publicOrigin.startsWith('https://')||publicOrigin.length>110))throw Error('Set an HTTPS PUBLIC_ORIGIN without a trailing slash')
  if(mint && !pumpMint(mint)) throw Error('Invalid MEMAQ mint')
  const db=new DatabaseSync(filename)
  // Only the fact that a Pump coin was created with this quote is durable.
  // A completed curve does not prove a funded PumpSwap pool. Check its vaults on each refresh.
  db.exec(`CREATE TABLE IF NOT EXISTS launches(
    mint TEXT NOT NULL, token TEXT NOT NULL, creator TEXT NOT NULL,
    complete INTEGER NOT NULL, observed INTEGER NOT NULL, PRIMARY KEY(mint,token)) STRICT`)
  const save=db.prepare(`INSERT INTO launches VALUES(?,?,?,?,?)
    ON CONFLICT(mint, token) DO UPDATE SET creator=excluded.creator,
    complete=excluded.complete, observed=excluded.observed
    WHERE excluded.observed > launches.observed`)
  const media=mediaStore(db,publicOrigin)
  const program=rewards(db,chain,rewardConfig,{readMarketCaps})
  const check=inspect|| (async (token,quote)=>{
    const {inspectPairs}=await import('../site/pump-bundle.js')
    return (await inspectPairs([token],quote,chain))[0]
  })
  const recover=reconciler(db,chain,media,save,check,program.record)
  async function verifyMint(address){
    const result=await chain('getAccountInfo',[address,{encoding:'jsonParsed',commitment:'confirmed'}])
    const account=result?.value
    return !!account&&!account.executable&&['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(account.owner)
      &&account.data?.parsed?.type==='mint'&&account.data.parsed.info?.isInitialized===true
  }
  const manager=addressManager(db,password,mint,publicOrigin?verifyMint:null)
  let currentFeed=history(db,manager.mint)
  const read=db.prepare(`SELECT l.token,l.creator,l.complete,l.observed,h.name,h.symbol
    FROM launches l LEFT JOIN history h ON h.token=l.token AND h.quote=l.mint
    WHERE l.mint=? AND l.token>? ORDER BY l.token LIMIT 101`)
  const cache=new Map(), limits=new Map()
  let inflight=0
  function limited(key) {
    const now=Date.now()
    const hit=limits.get(key)
    if(hit && hit.until>now) return ++hit.n>60
    if(limits.size>=2048)limits.delete(limits.keys().next().value)
    limits.set(key,{until:now+60000,n:1})
    return false
  }
  function cached(key, load) {
    const prior=cache.get(key)
    if(prior && prior.until>Date.now())return prior.data
    if(inflight>=10)throw bad(503,'Busy, try again shortly')
    inflight++
    const entry={until:Infinity}
    entry.data=Promise.resolve().then(load).then(v=>{
      entry.until=Date.now()+(v.partial?3000:key.startsWith('list:')?60000:15000)
      return v
    }).catch(err=>{cache.delete(key);throw err}).finally(()=>inflight--)
    if(cache.size>=512)cache.delete(cache.keys().next().value)
    cache.set(key,entry)
    return entry.data
  }
  const server=createServer({requestTimeout:15000,headersTimeout:8000}, async (req,res)=>{
    const reply=(code,data)=>{
      res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff','Vary':'Origin'})
      res.end(JSON.stringify(data))
    }
    try {
      const url=new URL(req.url,'http://localhost')
      const route=req.method+' '+url.pathname
      if(!url.pathname.startsWith('/api/')){
        if(serve(req,res,url.pathname,manager.mint))return
        throw bad(404,'Unknown route')
      }
      if(/^\/api\/media\/[a-f0-9]{64}$/.test(url.pathname)&&['GET','HEAD'].includes(req.method))return media.get(url.pathname.slice(11),res)
      const origin=req.headers.origin
      if(origin && !origins.has(origin))throw bad(403,'Origin denied')
      if(origin)res.setHeader('Access-Control-Allow-Origin',origin)
      if(req.method==='OPTIONS'){
        res.setHeader('Access-Control-Allow-Headers','Content-Type')
        res.setHeader('Access-Control-Allow-Methods','GET, POST')
        return reply(204)
      }
      const forwarded=req.headers['x-forwarded-for']?.split(',').at(-1).trim()
      const client=trustProxy&&isIP(forwarded)?forwarded:req.socket.remoteAddress
      if(limited(client))throw bad(429,'Try again in a minute')
      if(route==='GET /api/capabilities')return reply(200,{upload:!!publicOrigin})
      if(route==='POST /api/metadata'){
        if(!origin||!origins.has(origin))throw bad(403,'Origin required')
        return reply(201,await media.upload(req))
      }
      if(route==='GET /api/address-stream')return manager.subscribe(res)
      if(route==='POST /api/admin/rewards'){
        const data=await manager.authorize(req)
        return reply(200,await program.admin(data,()=>manager.mint))
      }
      if(route==='GET /api/rewards'||route==='GET /api/reward-rounds'){
        const target=url.searchParams.get('mint')
        if(target!==null&&target!==manager.mint)throw bad(409,'Quote mint changed')
        if(route==='GET /api/rewards'&&url.searchParams.has('token')){
          const token=url.searchParams.get('token')
          if(!validMint(token))throw bad(400,'Invalid mint')
          return reply(200,{mint:manager.mint,token,enrollment:program.enrollment(manager.mint,token)})
        }
        return reply(200,route.endsWith('/rewards')?program.overview(manager.mint):
          program.ledger(manager.mint,Number(url.searchParams.get('id'))))
      }
      if(route==='POST /api/admin/address'){
        const next=await manager.update(req)
        currentFeed=history(db,next)
        cache.clear()
        return reply(200,{mint:next})
      }
      // Keep an in-flight lookup bound to its original quote and history.
      const mint=manager.mint,feed=currentFeed
      if(route==='GET /api/status')return reply(200,{mint,configured:!!mint})
      if(route==='GET /api/history'){
        const after=url.searchParams.get('after')||''
        if(after&&!validMint(after))throw bad(400,'Invalid cursor')
        if(chain===rpc)void feed.metadata()
        const page=feed.page(after)
        for(const row of page.coins){
          if(row.launched&&row.paired)row.market=program.reading(mint,row.mint)
        }
        return reply(200,{mint,...page})
      }
      if(route==='POST /api/intent'||route==='POST /api/launch'){
        if(!mint)throw bad(503,'MEMAQ mint pending')
        const token=await bodyOf(req)
        if(url.searchParams.get('mint')!==mint||manager.mint!==mint)throw bad(409,'Quote mint changed')
        if(!pumpMint(token)||token===mint)throw bad(400,'Invalid mint')
        if(route==='POST /api/intent'){
          const slot=await cached('slot:'+Math.floor(Date.now()/1000),()=>chain('getSlot',[{commitment:'confirmed'}]))
          if(!Number.isSafeInteger(slot))throw bad(503,'No slot')
          if(manager.mint!==mint)throw bad(409,'Quote mint changed')
          if(!feed.intent(token,slot))throw bad(409,'Intent belongs to another quote')
          return reply(200,{mint,token})
        }
        if(feed.launched(token))return reply(200,{mint,token,registered:true})
        const slot=feed.slot(token)
        const signature=url.searchParams.get('signature')
        if(!slot||!signature||!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature))throw bad(400,'Missing launch evidence')
        if(!await recover.submit(feed,token,signature,mint))throw bad(409,'Launch not verified')
        return reply(200,{mint,token,registered:true})
      }
      if(!['GET /api/index','GET /api/pair','POST /api/register'].includes(route))throw bad(404,'Unknown route')
      if(!mint)throw bad(503,'MEMAQ mint pending')
      if(url.searchParams.get('mint')!==mint)throw bad(409,'Quote mint changed')
      if(route==='GET /api/index'){
        const cursor=url.searchParams.get('after')||''
        if(cursor && !validMint(cursor))throw bad(400,'Invalid cursor')
        const rows=read.all(mint,cursor)
        const launches=rows.slice(0,100).map(({name,symbol,...row})=>({...row,complete:!!row.complete,
          ...(symbol?{symbol}:{}),...(name?{name}:{})}))
        const key='list:'+mint+':'+launches.map(r=>r.token+'@'+r.observed).join(',')
        const page=await cached(key,()=>listPools(mint,launches,{chain,inspect}))
        if(manager.mint!==mint)throw bad(409,'Quote mint changed')
        return reply(200,{mint,...page,next:rows.length>100?launches.at(-1).token:null})
      }
      const write=req.method==='POST'
      const token=write?await bodyOf(req):url.searchParams.get('token')
      if(!pumpMint(token)||token===mint)throw bad(400,'Invalid pair')
      if(mint!==manager.mint)throw bad(409,'Quote mint changed')
      const key='pair:'+mint+':'+token
      if(write&&url.searchParams.get('fresh')==='1'&&Number.isFinite(cache.get(key)?.until))cache.delete(key)
      const result=await cached(key,()=>evidence(mint,token,{inspect,chain}))
      if(manager.mint!==mint)throw bad(409,'Quote mint changed')
      if(result.unavailable)throw bad(503,'Pump verification unavailable')
      if(write && result.pump){
        const {creator,complete,observed}=result.pump
        save.run(mint,token,creator,Number(complete),observed)
        feed.pairs([result.pump])
      }
      return reply(200,{...result,registered:write && !!result.pump})
    } catch(err) {
      const known=Number.isInteger(err.code) && err.code>=400 && err.code<=599
      reply(known?err.code:500,{error:known?err.message:'Registry unavailable'})
    }
  })
  const tasks=[]
  if(background){
    const refreshCaps=()=>program.refreshCaps(manager.mint).catch(()=>console.warn('Market cap refresh deferred'))
    refreshCaps()
    tasks.push(setInterval(refreshCaps,5000))
    tasks.push(setInterval(()=>recover.tick(currentFeed),5000))
    tasks.push(setInterval(()=>program.reconcile(()=>manager.mint).catch(()=>console.warn('Receipt verification unavailable')),15000))
    tasks.push(setInterval(()=>currentFeed.metadata(),60000))
    for(const timer of tasks)timer.unref()
  }
  server.on('close',()=>{for(const timer of tasks)clearInterval(timer);db.close()})
  return server
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const {ca}=JSON.parse(readFileSync(new URL('../site/project.json',import.meta.url)))
  const host=process.env.HOST||'127.0.0.1', port=Number(process.env.PORT||8791)
  const publicOrigin=process.env.PUBLIC_ORIGIN||''
  const local=['localhost','127.0.0.1','::1'].includes(host)&&!publicOrigin
  if(!local&&(!process.env.MEMAQ_ADMIN_PASSWORD||!publicOrigin||!process.env.MEMAQ_DB))
    throw Error('Public mode requires PUBLIC_ORIGIN, MEMAQ_ADMIN_PASSWORD and MEMAQ_DB')
  const origins=local?new Set([...defaults].filter(o=>o.startsWith('http://')).concat(['http://localhost:'+port,'http://127.0.0.1:'+port])):
    new Set([publicOrigin,...(process.env.FRONTEND_ORIGINS||'').split(',').filter(Boolean)])
  for(const origin of origins)if(!local&&(!origin.startsWith('https://')||new URL(origin).origin!==origin))throw Error('Invalid frontend origin')
  const rewardConfig={sponsor:process.env.MEMAQ_SPONSOR,creator:process.env.MEMAQ_FEE_CREATOR,treasury:process.env.MEMAQ_TREASURY,mint:process.env.MEMAQ_REWARDS_MINT}
  const server=createRegistry({rewardConfig,mint:ca,password:adminPassword(),filename:process.env.MEMAQ_DB||new URL('./registry.sqlite',import.meta.url),
    publicOrigin,origins,trustProxy:process.env.TRUST_PROXY==='1',background:true})
  server.listen(port,host,()=>console.log('MEMAQ web and registry',host,port))
}
