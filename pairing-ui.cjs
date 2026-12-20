// Browser regression test for the actual Pages subdirectory. No external RPC, writes or wallets.
const assert=require('node:assert/strict')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,join(process.env.HOME||'','.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}))
// Separate the verified fixtures from the decorative, unpaired sky coins.
const [quote,pool,...mints]=[...'23456789A'].map(char=>char.repeat(44))
const [token,other,third]=mints
const base='https://preview.test/index/'
const api='https://registry.test'
const output=process.platform==='darwin'?'/private/tmp':tmpdir()
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1366,height:848},reducedMotion:'reduce'})
  const errors=[],writes=[],unrelated=[]
  page.on('pageerror',e=>{errors.push(String(e)); console.error(e)})
  page.setDefaultTimeout(5500)
  let active=false,partial=false,home=true
  await page.routeWebSocket('**/*',s=>{
    if(home)unrelated.push(s.url())
    return s.close()
  })
  await page.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url())
    if(req.method()!=='GET'){writes.push(req.url());return r.abort()}
    if(req.url().startsWith(base)){
      const file=u.pathname.slice(7)||'index.html'
      if(home&&['archive.json','snapshot.json'].includes(file))unrelated.push(file)
      if(file==='project.json'&&active)return r.fulfill({json:{ca:quote,api}})
      return r.fulfill({path:join(__dirname,'site',file)})
    }
    if(u.origin===api){
      const result=json=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{mint:quote,...json}})
      if(u.pathname==='/api/status')return result({})
      if(u.pathname==='/api/address-stream')return r.abort()
      if(u.pathname==='/api/index')return result({launches:mints.map((mint,i)=>({token:mint,symbol:'NEW'+i,complete:i===0||i===2})),
        pools:partial?[]:[{token,quote,address:pool,venue:'PumpSwap',tokenReserve:12,memaqReserve:6},
          {token:third,quote:other,address:pool,venue:'PumpSwap',tokenReserve:12,memaqReserve:6},
          {token:other,quote,address:pool,venue:'PumpSwap',tokenReserve:12,memaqReserve:6}],partial})
      if(u.pathname==='/api/history')return result({coins:[{mint:token,launched:1,paired:1,name:'New coin',seen:10},{mint:pool,paired:0,launched:1,name:'Unpaired coin'}],next:null})
      if(u.pathname==='/api/rewards')return result({enabled:true,freeRemaining:99})
    }
    if(home&&u.origin==='https://api.jup.ag'&&u.pathname==='/tokens/v2/search'){
      const ids=(u.searchParams.get('query')||'').split(',')
      if(active&&ids.every(id=>mints.includes(id)))return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:[]})
    }
    if(home)unrelated.push(req.url())
    return r.abort()
  })
  const fit=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  const noExplorer=async()=>{
    assert.equal(await page.locator('#index,#ticker,.tape,.quote-item,#query,#market-caption,#list,.chart,#settings,#pager,a[href$="#index"],.launch-belt,.launch-window,.launch-group').count(),0)
    assert.doesNotMatch(await page.textContent('body'),/Index explorer|Explore all coins|Migration catalog|Sample market data/i)
    assert.deepEqual(unrelated,[])
  }
  const shot=name=>page.screenshot({path:join(output,'memaq-home-'+name+'.png')})
  const center=async s=>{await page.locator(s).evaluate(n=>n.scrollIntoView({behavior:'instant',block:'center'}));await page.waitForTimeout(145)}
  await page.goto(base+'?pair='+token)
  await page.waitForSelector('#coinscape .float canvas')
  await page.waitForSelector('.launch-empty')
  assert.equal(await page.locator('#launches .btn:visible, #pairs .btn:visible').count(),1)
  await page.evaluate(()=>document.fonts.ready)
  await noExplorer()
  assert.equal(await page.locator('#nav a[href="#launches"]').count(),1)
  assert.equal(await page.locator('#coinscape .float').count(),6)
  assert.equal(await page.locator('#coinscape :is(button,a,[tabindex]),[data-pair],#memaq-pair,.fund-pool').count(),0)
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
  await page.click('#nav a[href="#launches"]')
  assert.equal(new URL(page.url()).hash,'#launches')
  await page.click('.actions a[href="#earn"]')
  await page.waitForSelector('#earn + figure svg')
  assert.match(await page.locator('#earn + figure').textContent(),/0.75 SOL/)
  assert.match(await page.locator('#fund + figure').textContent(),/PumpSwap pool/)
  for(const id of ['fund','discover','earn','rewards','launches','pairs']){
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
  for(const width of [1280,940,820,761,640,551,500,390,360,320]){
    await page.setViewportSize({width,height:820})
    await page.evaluate(()=>scrollTo(0,0))
    await page.waitForTimeout(90)
    await fit()
    assert.deepEqual(await split(),expected)
    if([940,761,551,500,390,320].includes(width))await shot(width)
    if([390,320].includes(width)){
      await page.click('#menu-button')
      await page.waitForSelector('#nav a[href="#launches"]')
      await page.keyboard.press('Escape')
      assert.equal(await page.getAttribute('#menu-button','aria-expanded'),'false')
      await page.click('#menu-button')
      await page.click('#nav a[href="#launches"]')
      assert.equal(new URL(page.url()).hash,'#launches')
      assert.equal(await page.isHidden('#nav'),true)
      await noExplorer()
      for(const id of ['earn','discover','fund']){
        await center('#'+id)
        await page.locator('#'+id).locator('..').screenshot({path:join(output,'memaq-home-'+id+'-'+width+'.png')})
      }
    }
  }
  console.log('Desktop and mobile menus, decorative sky, example split and no explorer, ticker or unrelated feeds passed')
  active=true
  await page.goto(base+'?pair='+token+'&view=active#pairs')
  await page.waitForSelector('#launches .launch-tile')
  await page.waitForSelector('#registry-list .selected')
  assert.equal(await page.locator('.registry-coin').count(),mints.length)
  assert.equal(await page.locator('.registry-coin a[href*="/account/"]').count(),1)
  assert.equal(await page.locator('.selected a:last-child').getAttribute('href'),'https://solscan.io/account/'+pool)
  assert.match(await page.textContent('#registry-list'),/Pump curve/)
  assert.match(await page.textContent('#registry-list'),/Pool unverified/)
  await page.waitForSelector('.launch-tile:has-text("New coin")')
  await noExplorer()
  const cards=page.locator('#launches .launch-grid .launch-tile')
  assert.equal(await cards.count(),6)
  await fit()
  await page.click('.launch-heading button')
  assert.deepEqual(await cards.evaluateAll(rows=>rows.map(row=>row.title).sort()),[...mints].sort())
  assert.doesNotMatch(await page.textContent('#launches'),/Unpaired coin/)
  await fit()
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
  await page.waitForSelector('#launches .launch-tile:has-text("New coin")')
  assert.equal(await cards.count(),6)
  await noExplorer()
  await center('#launches')
  await shot('launch-grid')
  home=false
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
