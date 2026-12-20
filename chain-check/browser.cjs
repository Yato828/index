const {chromium}=require(require.resolve('playwright',{paths:[__dirname,require('node:path').join(process.env.HOME||'','.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}))
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {randomBytes}=require('node:crypto')
const {address,rpc,sign,receipts}=require('./run.cjs')
const {Transaction}=require('@solana/web3.js')
const quote='4pgMRZ4Ueo6YgwP7En9QzL9HP98rk7Bn8Jn9X2pZpump'
;(async()=>{
 const {createRegistry}=await import('../backend/server.mjs')
 const {inspectPair}=await import('../site/pump-bundle.js')
 const origin='https://registry.example'
 const empty=()=>({pools:[],partial:false})
 const api=createRegistry({mint:quote,publicOrigin:origin,origins:new Set([origin]),password:randomBytes(24).toString('hex'),
   inspect:inspectPair,list:empty,search:empty,chain:(method,params)=>method==='getSlot'?999:rpc(method,params)})
 api.listen(0,'127.0.0.1')
 await once(api,'listening')
 const actual='http://127.0.0.1:'+api.address().port
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const context=await browser.newContext({viewport:{width:390,height:800},reducedMotion:'reduce'})
  const errors=[]
  await context.routeWebSocket('**/*',s=>s.close())
  await context.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url())
    if(url.origin==='https://solana-rpc.publicnode.com'){
      const {method,id,params}=req.postDataJSON()
      try{
        return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{id,jsonrpc:'2.0',result:rpc(method,params)}})
      }catch(e){
        if(e.message==='Dropped response after commit')return r.abort()
        throw e
      }
    }
    if(url.origin!==origin||url.pathname==='/api/address-stream')return r.abort()
    const response=await r.fetch({url:actual+url.pathname+url.search,headers:{...req.headers(),origin}})
    return r.fulfill({response})
  })
  const p=await context.newPage()
  p.on('pageerror',err=>errors.push(String(err)))
  p.setDefaultTimeout(7000)
  await p.exposeFunction('signInVM',bytes=>Array.from(sign(Transaction.from(Buffer.from(bytes)))))
  await p.addInitScript(owner=>{
    window.phantom={solana:{isPhantom:true,connect:async()=>({publicKey:owner}),signTransaction:async tx=>{
      const signed=await window.signInVM(Array.from(tx.serialize({requireAllSignatures:false})))
      return {serialize:()=>new Uint8Array(signed)}
    }}}
  },address)
  await p.goto(origin+'/launchpad.html#/launch')
  await p.waitForSelector('#submit-launch:enabled')
  await p.fill('[name=name]','Integration')
  await p.fill('[name=symbol]','TEST')
  await p.setInputFiles('[name=image]',{name:'logo.webp',mimeType:'image/webp',buffer:require('node:fs').readFileSync('site/tokens/wif.webp')})
  await p.click('#submit-launch')
  await p.waitForSelector('#quote-mint:visible')
  assert.ok(await p.isHidden('#manual'))
  assert.match(await p.textContent('#quote'),/MEMAQ/)
  await p.click('#submit-launch')
  await p.click('#wallet-list button')
  try{
    await p.waitForSelector('#launch-result:has-text("Saved to the public launch feed")',{timeout:18000})
  }catch(e){
    console.error(errors,await p.textContent('#launch-result'),await p.textContent('#quote-note'))
    throw e
  }
  assert.equal(receipts.size,1)
  const history=await (await context.request.get(actual+'/api/history')).json()
  const stats=await (await context.request.get(actual+'/api/rewards')).json()
  assert.equal(stats.eligible,1)
  assert.equal(stats.freeRemaining,99)
  assert.equal(stats.latest,null)
  await p.waitForSelector('#launch-result:has-text("Verified launch #1. Market cap sets your fee weight")')
  const [coin]=history.coins
  assert.equal(coin.name,'Integration')
  assert.equal(coin.symbol,'TEST')
  assert.equal(coin.paired,1)
  assert.equal(coin.launched,1)
  assert.equal(history.coins.length,1)
  assert.ok(coin.icon.startsWith(origin+'/api/media/'))
  const image=await context.request.get(actual+new URL(coin.icon).pathname)
  assert.deepEqual(await image.body(),require('node:fs').readFileSync('site/tokens/wif.webp'))
  await p.click('#launch-result a[href$="#launches"]')
  const tile=p.locator('#launches .launch-tile.selected')
  await tile.waitFor()
  assert.equal(await tile.getAttribute('title'),coin.mint)
  assert.match(await tile.textContent(),/Integration/)
  assert.equal(await p.locator('#launches .launch-tile').count(),1)
  assert.equal(await p.locator('#pairs').count(),0)
  assert.deepEqual(errors,[])
  console.log('Chrome UI → metadata → signed Pump pair → lost RPC response → SQLite launch with correct image passed')
 }finally{await browser.close();api.closeAllConnections();api.close()}
})()

