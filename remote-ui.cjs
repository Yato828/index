const {chromium}=require(process.env.HOME+'/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {randomBytes}=require('node:crypto')
const [token,quote,owner]=require('./site/tokens/coins.json').map(c=>c.mint)
;(async()=>{
 const {createRegistry}=await import('./backend/server.mjs')
 const origin='https://registry.example'
 const password=randomBytes(24).toString('base64url')
 const empty=()=>({pools:[],partial:false})
 const api=createRegistry({publicOrigin:origin,origins:new Set([origin]),password,
   inspect:()=>({matched:false}),list:empty,search:empty,chain:method=>method==='getAccountInfo'?{value:{owner:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',data:{parsed:{type:'mint',info:{isInitialized:true}}}}}:100})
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
    if(url.origin!==origin||url.pathname==='/api/address-stream')return r.abort()
    if(url.pathname==='/pump-bundle.js')return r.fulfill({contentType:'text/javascript',body:`
      export async function checkQuote(mint){return {ready:true,mint}}
      export async function prepare(options){
        window.prepared=options
        throw Error('Dry run complete')
      }`})
    const response=await r.fetch({url:actual+url.pathname+url.search,headers:{...req.headers(),origin}})
    return r.fulfill({response})
  })
  const p=await context.newPage()
  p.on('pageerror',err=>errors.push(String(err)))
  p.setDefaultTimeout(7000)
  await p.addInitScript(owner=>{
    window.phantom={solana:{isPhantom:true,connect:async()=>({publicKey:owner})}}
  },owner)
  await p.goto(origin+'/admin/')
  await p.fill('#ca-input',quote)
  await p.fill('#ca-password',password)
  await p.click('#ca-form .primary')
  await p.waitForSelector('#ca-status.success')
  await p.goto(origin+'/?pair='+token)
  await p.waitForSelector('.ca-badge:enabled')
  assert.equal(await p.locator('#memaq-pair,.fund-pool,[data-pair]').count(),0)
  await p.goto(origin+'/launchpad.html#/launch')
  await p.waitForSelector('#submit-launch:enabled')
  await p.fill('[name=name]','Integration')
  await p.fill('[name=symbol]','TEST')
  await p.setInputFiles('[name=image]',{name:'logo.webp',mimeType:'image/webp',buffer:require('node:fs').readFileSync('site/tokens/wif.webp')})
  await p.click('#submit-launch')
  await p.waitForSelector('#quote-mint:visible')
  assert.ok(await p.isHidden('#manual'))
  assert.equal(await p.locator('select#quote').count(),0)
  await p.click('#submit-launch')
  await p.click('#wallet-list button')
  await p.waitForSelector('#launch-result:has-text("Dry run complete")')
  const args=await p.evaluate(()=>window.prepared)
  assert.equal(args.quoteMint,quote)
  assert.ok(args.uri.startsWith(origin+'/api/media/'))
  const metadata=await (await fetch(actual+new URL(args.uri).pathname)).json()
  assert.equal(metadata.name,'Integration')
  assert.equal(metadata.symbol,'TEST')
  assert.equal((await fetch(actual+new URL(metadata.image).pathname)).status,200)
  assert.deepEqual(errors,[])
  console.log('Same-origin admin, inert third-party mint link, hosted image, JSON and MEMAQ quote passed')
 }finally{await browser.close();api.closeAllConnections();api.close()}
})()

