const {chromium}=require(process.env.HOME+'/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
const assert=require('node:assert/strict')
const coins=require('./site/tokens/coins.json')
const [token,quote,pool,creator]=coins.map(c=>c.mint)
const base='http://127.0.0.1:8789/'
const fakeApi='https://registry.test'
const poolData={address:pool,token,symbol:'WIF',liquidityUsd:12000,volume24hUsd:20000,feeRate:.0025,lpFeeShare:.84,priceInMemaq:2}
const launch={token,creator,complete:false,observed:Date.now()}
const modules=`
export async function checkQuote(mint){return {ready:true,mint}}
export async function inspectPair(mint,quote){return {matched:true,creator:'${creator}',complete:false}}
export async function prepare(args){
  window.preparedArgs=args
  return {mint:'${token}',quoteMint:args.quoteMint||null,fee:.00001,cost:null,
    async send(sign,sent){await sign({});sent('test-signature')}}
}`
;(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage({viewport:{width:1366,height:888},reducedMotion:'reduce'})
  const errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  page.setDefaultTimeout(5500)
  await page.routeWebSocket('**/*',socket=>socket.close())
  await page.addInitScript(addr=>{
    window.phantom={solana:{isPhantom:true,async connect(){return {publicKey:addr}},async signTransaction(){window.requestCount=(window.requestCount||0)+1;return {serialize(){return []}}}}}
  },creator)
  let market=100,enabled=false,registry=false,unavailable=false,fail=false,posts=0,swap=false
  await page.route('**/*',route=>{
    const url=route.request().url()
    const path=new URL(url).pathname
    if(url.startsWith(base)||url.startsWith('https://preview.test/')){
      if(path==='/pump-bundle.js')return route.fulfill({contentType:'application/javascript',body:modules})
      if(path==='/project.json'&&enabled)return route.fulfill({json:{ca:swap?pool:quote,api:registry?fakeApi:''}})
      if(url.startsWith('https://preview.test/'))return route.fulfill({path:'site/'+(path==='/'?'index.html':path.slice(1))})
      return route.continue()
    }
    if(url.startsWith('https://api.jup.ag/tokens/v2/search?query=')){
      const ids=new URL(url).searchParams.get('query').split(',')
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:ids.map(id=>({id,mcap:market,updatedAt:new Date().toISOString()}))})
    }
    if(url.startsWith('http://127.0.0.1:8791/api/intent'))return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{mint:'',token}})
    if(url.startsWith('http://127.0.0.1:8791/api/status'))return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{mint:''}})
    if(url.startsWith(fakeApi)){
      if(path==='/api/status')return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{mint:swap?pool:quote}})
      const headers={'access-control-allow-origin':'*'}
      if(unavailable)return route.fulfill({status:503,headers,body:'Unavailable'})
      if(path==='/api/history')return route.fulfill({headers,json:{mint:quote,coins:[],next:null}})
      if(path==='/api/index')return route.fulfill({headers,json:{mint:quote,launches:[launch],pools:[poolData],partial:false}})
      if(path==='/api/register'){
        posts++
        assert.deepEqual(route.request().postDataJSON(),{token})
        if(fail)return route.fulfill({status:503,headers,body:'down'})
      }
      return route.fulfill({headers,json:{mint:quote,token,pump:launch,pools:[poolData],found:true,partial:false,registered:path==='/api/register'}})
    }
    return route.abort()
  })
  const wait=selector=>page.waitForSelector(selector)
  const click=selector=>page.locator(selector).first().click()
  const match=(sel,word)=>page.waitForFunction(([s,w])=>document.querySelector(s)?.textContent.includes(w),[sel,word])
  const shot=async name=>{await page.waitForTimeout(125);await page.screenshot({path:'/tmp/memaq-'+name+'.png'})}
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.goto(base)
  await match('#registry-status','No verified $MEMAQ pairs to display.')
  assert.equal(await page.locator('#registry-list > *').count(),0)
  await wait('.launch-empty')
  assert.equal(await page.locator('#about,#tape-date,#fees,#example-volume').count(),0)
  await page.evaluate(()=>document.getElementById('pairs').scrollIntoView({block:'start'}))
  await shot('economics')
  await click('.pair-head button')
  await click('.mp-row')
  await match('#mp-warning','Preview only')
  await click('#mp-close')
  await page.goto(base+'launchpad.html#/build')
  await match('.total','8×')
  await click('#preview-edit')
  await page.fill('#m0','3')
  await click('#editor .primary')
  await match('.total','12×')
  assert.equal(await page.getByRole('button',{name:/Run calculation|replay|pause/i}).count(),0)
  await shot('finalbuild')
  const start=async()=>{
    await page.goto(base+'launchpad.html#/launch')
    await page.reload()
    await page.fill('#issue [name=name]','Testing')
    await page.fill('#issue [name=symbol]','TEST')
    await click('#submit-launch')
    await click('.asset-option')
    await page.fill('[name=uri]','ipfs://Test')
    await wait('#quote')
  }
  const submit=async()=>{await click('#submit-launch');await click('#wallet-list button')}
  await start()
  await match('#quote-note','pending')
  assert.equal(await page.isDisabled('#quote option[value=memaq]'),true)
  await submit()
  await match('#launch-result','Token created.')
  assert.equal(await page.evaluate(()=>Object.hasOwn(window.preparedArgs,'quoteMint')),false)
  await page.goto(base)
  await match('#launches','Testing')
  await page.evaluate(()=>localStorage.removeItem('index:indices:v1'))
  await page.reload()
  await match('#launches','Testing')
  console.log('SOL, pending mint and independent launch history passed')
  enabled=true;registry=true
  await start()
  await page.selectOption('#quote','memaq')
  await match('#quote-mint',quote)
  await page.evaluate(()=>document.querySelector('#quote').scrollIntoView({block:'center'}))
  await shot('trading-pair')
  await submit()
  await match('#launch-result','registered with MEMAQ')
  assert.equal(posts,1)
  assert.equal(await page.evaluate(()=>window.preparedArgs.quoteMint),quote)
  await click('#launch-result a[href^="#/index"]')
  await match('#market-reading','Market cap index · 1×')
  market=250
  await page.reload()
  await match('#market-reading','Market cap index · 2.5×')
  await click('#review a[href*="pair="]')
  await match('#mp-warning','Pair found')
  assert.equal(await page.locator('.registry-coin').count(),1)
  await shot('checkpair')
  await click('#mp-close')
  await match('#launches','Launched & paired')
  assert.equal(await page.locator('.launch-group').first().locator('.launch-tile').count(),1)
  await fit()
  console.log('Pump → saved index → Raydium → launch history passed')
  await page.setViewportSize({width:360,height:760})
  await click('.registry-coin')
  await match('#mp-warning','Pair found')
  await fit()
  await shot('mobilecheck')
  await click('.pool-view button:has-text("Register")')
  await match('#mp-evidence','Registered in MEMAQ')
  await click('#mp-close')
  assert.equal(posts,2)
  await start()
  await fit()
  await page.selectOption('#quote','memaq')
  swap=true
  await click('#submit-launch')
  await match('#launch-result','Pair settings changed')
  assert.equal(await page.evaluate(()=>!!window.requestCount),false)
  swap=false;fail=true
  await submit()
  await match('#launch-result','Pair check pending')
  assert.equal(await page.isVisible('#submit-launch'),false)
  console.log('Configuration change blocked. Confirmed launch cannot be resent on registry failure.')
  registry=false
  await page.goto('https://preview.test/?pair='+token+'#pairs')
  await match('#mp-evidence','Save check')
  await click('.pool-view button:has-text("Save check")')
  await match('#mp-evidence','Saved to this browser')
  await click('#mp-close')
  await wait('.registry-coin')
  assert.equal(posts,3)
  await fit()
  await page.evaluate(()=>document.getElementById('pairs').scrollIntoView({block:'start'}))
  await shot('mobilefees')
  await click('.registry-coin')
  await click('#mp-evidence button:has-text("Add to personal index")')
  await match('#chosen-tokens','WIF')
  assert.equal(await page.textContent('.total'),'1×')
  console.log('Verified mint handoff and snapshot tracking passed')
  registry=true
  await page.setViewportSize({width:1250,height:820})
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.goto(base)
  await match('#launches','Launched & paired')
  await page.evaluate(rows=>localStorage.setItem('index:indices:v1',JSON.stringify(rows)),coins.slice(2,7).map(c=>({launchMint:c.mint,name:c.name,ticker:c.symbol})))
  await page.reload()
  await wait('.launch-heading button')
  await page.locator('#launches').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}))
  await page.locator('.launch-window').hover()
  const position=()=>page.locator('.launch-belt').evaluate(el=>getComputedStyle(el).transform)
  const before=await position()
  await page.waitForTimeout(350)
  assert.notEqual(await position(),before)
  await shot('history')
  await click('.launch-heading button')
  assert.equal(await page.locator('.launch-grid .launch-tile').count(),6)
  assert.equal(await page.locator('#about,#tape-date,#fees,#example-volume').count(),0)
  await page.setViewportSize({width:320,height:740})
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  await fit()
  assert.deepEqual(errors,[])
  console.log('Read-only browser fallback and mobile flow passed')
}finally{await browser.close()}
})()
