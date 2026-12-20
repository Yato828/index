// Browser regression test for the actual Pages subdirectory. No external RPC, writes or wallets.
const assert=require('node:assert/strict')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,join(process.env.HOME||'','.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}))
const [token,quote,pool,other,third]=require('./site/tokens/coins.json').map(c=>c.mint)
const base='https://preview.test/index/'
const api='https://registry.test'
const output=process.platform==='darwin'?'/private/tmp':tmpdir()
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1366,height:848},reducedMotion:'reduce'})
  const errors=[],writes=[]
  page.on('pageerror',e=>{errors.push(String(e)); console.error(e)})
  page.setDefaultTimeout(5500)
  let active=false,partial=false
  await page.routeWebSocket('**/*',s=>s.close())
  await page.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url())
    if(req.method()!=='GET'){writes.push(req.url());return r.abort()}
    if(req.url().startsWith(base)){
      const file=u.pathname.slice(7)||'index.html'
      if(file==='project.json'&&active)return r.fulfill({json:{ca:quote,api}})
      return r.fulfill({path:join(__dirname,'site',file)})
    }
    if(u.origin===api){
      const result=json=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{mint:quote,...json}})
      if(u.pathname==='/api/status')return result({})
      if(u.pathname==='/api/index')return result({launches:[{token,complete:true},{token:other,complete:false},{token:third,complete:true}],
        pools:partial?[]:[{token,quote,address:pool,venue:'PumpSwap',tokenReserve:12,memaqReserve:6},
          {token:third,quote:other,address:pool,venue:'PumpSwap',tokenReserve:12,memaqReserve:6},
          {token:other,quote,address:pool,venue:'PumpSwap',tokenReserve:12,memaqReserve:6}],partial})
      if(u.pathname==='/api/history')return result({coins:[{mint:token,launched:1,paired:1,name:'New coin'},{mint:pool,paired:0,launched:1}],next:null})
      if(u.pathname==='/api/rewards')return result({enabled:true,freeRemaining:99})
    }
    return r.abort()
  })
  const fit=async()=>assert.deepEqual(await page.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,document.querySelector('.chart').scrollWidth-document.querySelector('.chart').clientWidth]),[0,0])
  const shot=name=>page.screenshot({path:join(output,'memaq-home-'+name+'.png')})
  const center=async s=>{await page.locator(s).evaluate(n=>n.scrollIntoView({behavior:'instant',block:'center'}));await page.waitForTimeout(145)}
  await page.goto(base+'?pair='+token)
  await page.waitForSelector('#coinscape .float canvas')
  await page.waitForSelector('#list .coin')
  await page.waitForSelector('.launch-empty')
  await page.evaluate(()=>document.fonts.ready)
  assert.equal(await page.locator('#coinscape .float').count(),6)
  assert.equal(await page.locator('#coinscape :is(button,a,[tabindex]),#ticker :is(button,a),#list :is(a,button),[data-pair],#memaq-pair,.fund-pool').count(),0)
  assert.equal(await page.evaluate(()=>typeof window.openMemaqPair),'undefined')
  assert.doesNotMatch(await page.locator('body').textContent(),/Raydium|WIF\s*\/\s*\$?MEMAQ|CPMM|Check pair|LP fee|Fee calculator/i)
  for(const piece of await page.locator('#coinscape .float').all()){
    assert.equal(await piece.evaluate(el=>getComputedStyle(el).pointerEvents),'none')
    const b=await piece.boundingBox()
    await page.mouse.click(b.x+b.width/2,b.y+b.height/2)
  }
  assert.equal(await page.locator('dialog[open]').count(),0)
  assert.equal(await page.locator('.hero .primary').getAttribute('href'),'launchpad.html#/launch')
  await shot('desktop')
  await page.click('.actions a[href="#earn"]')
  await page.waitForSelector('#earn + figure svg')
  assert.match(await page.locator('#earn + figure').textContent(),/0.75 SOL/)
  assert.match(await page.locator('#fund + figure').textContent(),/PumpSwap pool/)
  for(const id of ['fund','discover','earn','rewards','pairs','index']){
    await center('#'+id)
    if(['fund','discover','earn'].includes(id))assert.equal(await page.locator('#'+id+' + figure').evaluate(el=>getComputedStyle(el).opacity),'1')
    await shot(id)
  }
  const {allocate}=await import('./backend/rewards.mjs')
  const {allocations}=allocate(3e9,[1,2,3].map(weight=>({token:String(weight),weight})))
  await page.click('#rewards details:nth-child(3) summary')
  const expected=allocations.map(a=>[a.weight+'×',...[a.creatorLamports,a.buybackLamports].map(v=>(v/1e9).toFixed(2)+' SOL')])
  const split=()=>page.locator('.example-split tbody tr').evaluateAll(rows=>rows.map(r=>Array.from(r.cells,c=>c.innerText)))
  assert.deepEqual(await split(),expected)
  await page.fill('#query','WIF')
  await page.locator('#list .coin').first().click()
  assert.equal(await page.locator('dialog[open]').count(),0)
  await page.fill('#query','')
  for(const width of [1280,940,820,761,640,551,500,390,360,320]){
    await page.setViewportSize({width,height:820})
    await page.evaluate(()=>scrollTo(0,0))
    await page.waitForTimeout(90)
    await fit()
    assert.deepEqual(await split(),expected)
    if([940,761,551,500,390,320].includes(width))await shot(width)
    if([390,320].includes(width)){
      for(const id of ['earn','discover','fund']){
        await center('#'+id)
        await page.locator('#'+id).locator('..').screenshot({path:join(output,'memaq-home-'+id+'-'+width+'.png')})
      }
    }
  }
  console.log('Desktop and mobile decoration, launch CTA, example, static preview and deep link passed')
  active=true
  await page.goto(base+'?pair='+token+'&view=active#pairs')
  await page.waitForSelector('#launches .launch-tile')
  await page.waitForSelector('#registry-list .selected')
  assert.equal(await page.locator('.registry-coin').count(),3)
  assert.equal(await page.locator('.registry-coin a[href*="/account/"]').count(),1)
  assert.equal(await page.locator('.selected a:last-child').getAttribute('href'),'https://solscan.io/account/'+pool)
  assert.match(await page.textContent('#registry-list'),/Pump curve/)
  assert.match(await page.textContent('#registry-list'),/Pool unverified/)
  await page.waitForSelector('.launch-tile:has-text("New coin")')
  assert.equal(await page.locator('.launch-group').first().locator('.launch-tile').count(),3)
  await fit()
  await page.click('.launch-heading button')
  assert.equal(await page.locator('.launch-grid .launch-tile').count(),3)
  await center('#pairs')
  await shot('verified')
  partial=true
  await page.reload()
  await page.waitForSelector('#registry-list .selected')
  assert.doesNotMatch(await page.textContent('#registry-list'),/PumpSwap pool|Pump curve/)
  await page.setViewportSize({width:1280,height:820})
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.goto(base)
  await page.waitForSelector('.float canvas')
  await page.waitForTimeout(1750)
  await shot('animated')
  const position=()=>page.locator('.float').first().evaluate(el=>el.style.transform)
  const from=await position()
  await page.waitForTimeout(250)
  assert.notEqual(await position(),from)
  await center('#launches')
  await page.locator('.launch-window').hover()
  const belt=()=>page.locator('.launch-belt').evaluate(el=>getComputedStyle(el).transform)
  const before=await belt()
  await page.waitForTimeout(220)
  assert.notEqual(await belt(),before)
  await page.goto(base+'launchpad.html#/build')
  await page.waitForSelector('.total:has-text("8×")')
  await page.click('#preview-edit')
  await page.fill('#m0','3')
  await page.click('#editor .primary')
  await page.waitForSelector('.total:has-text("12×")')
  assert.deepEqual(errors,[])
  assert.deepEqual(writes,[])
  console.log('Pump, pending migration, verified PumpSwap and stale status, launch feed and personal index passed')
 }finally{await browser.close()}
})()
