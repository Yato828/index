// Browser regression test for the actual Pages subdirectory. No external RPC, writes or wallets.
const assert=require('node:assert/strict')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,join(process.env.HOME||'','.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}))
// Separate the verified fixtures from the decorative, unpaired sky coins.
const [quote,pool,...mints]=[...'23456789A'].map(char=>char.repeat(44))
const [token,other,third]=mints
// WIF is allowed as a labelled illustration, never as a selectable or listed launch.
const external=require('./site/tokens/coins.json').find(c=>c.symbol==='WIF').mint,unpaired='C'.repeat(44)
const launches=mints.map((mint,i)=>({mint,launched:1,paired:1,symbol:'NEW'+i,name:i?'Coin '+i:'New coin',seen:10-i}))
launches[0].market={cap:100000,start:50000,weight:2}
const excluded=[{mint:external,launched:0,paired:1,name:'External pair',symbol:'WIF'},
  {mint:unpaired,launched:1,paired:0,name:'Unpaired coin'}]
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
  let active=false,partial=false,home=true,history='full'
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
      if(u.pathname==='/api/index')return result({launches:[...mints,external].map((mint,i)=>({token:mint,symbol:'NEW'+i,complete:i===0||i===2})),
        pools:partial?[]:[{token,quote,address:pool,venue:'PumpSwap',tokenReserve:12,memaqReserve:6},
          {token:third,quote:other,address:pool,venue:'PumpSwap',tokenReserve:12,memaqReserve:6},
          {token:other,quote,address:pool,venue:'PumpSwap',tokenReserve:12,memaqReserve:6}],partial})
      if(u.pathname==='/api/history'){
        if(history==='offline')return r.fulfill({status:503,headers:{'Access-Control-Allow-Origin':'*'}})
        if(history==='empty')return result({coins:excluded,next:null})
        if(!u.searchParams.has('after'))return result({coins:launches.slice(0,3),next:third})
        return result({coins:[...launches.slice(3),...excluded],next:null})
      }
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
    assert.equal(await page.locator('#pairs,#registry-list,#more-pairs,a[href$="#pairs"]').count(),0)
    assert.equal(await page.locator('#launches').count(),1)
    assert.doesNotMatch(await page.textContent('#launches'),/\bWIF\b|dogwifhat/i)
    assert.equal(await page.locator('a[href*="'+external+'"],[data-mint="'+external+'"],[title="'+external+'"]').count(),0)
    assert.doesNotMatch(await page.textContent('body'),/Index explorer|Explore all coins|Migration catalog|Sample market data|Verified \$MEMAQ pairs|active days|qualifying day|seven days|distinct UTC/i)
    assert.deepEqual(unrelated,[])
  }
  const shot=name=>page.screenshot({path:join(output,'memaq-home-'+name+'.png')})
  const center=async s=>{await page.locator(s).evaluate(n=>n.scrollIntoView({behavior:'instant',block:'center'}));await page.waitForTimeout(145)}
  const labels={
    fund:[/\$WIF\b/i,/\$MEMAQ\b/i,/creator fees in \$MEMAQ/i],
    discover:[/\$50K/i,/\$100K/i,/2×/i,/fee weight/i],
    earn:[/3 SOL round/i,/\b1 SOL/i,/your wallet/i,/buyback budget/i]
  }
  async function diagram(id){
    const figure=page.locator('#'+id+' + figure[aria-label]')
    const context=id+' at '+page.viewportSize().width+'px'
    await figure.locator('canvas').waitFor()
    const view=await figure.evaluate(panel=>{
      const visible=element=>element.checkVisibility({opacityProperty:true,visibilityProperty:true})
      const canvas=panel.querySelector('canvas')
      const texts=[...panel.querySelectorAll('svg text')].filter(visible)
      const clipped=texts.filter(text=>{
        const box=text.getBoundingClientRect()
        return !box.width||!box.height||[panel,text.ownerSVGElement].some(frame=>{
          const edge=frame.getBoundingClientRect()
          return box.left<edge.left-.5||box.right>edge.right+.5||box.top<edge.top-.5||box.bottom>edge.bottom+.5
        })
      }).map(text=>text.textContent)
      // Sample only the illustration, so distinct captions cannot disguise a blank or repeated scene.
      const sample=document.createElement('canvas')
      sample.width=48
      sample.height=32
      const ctx=sample.getContext('2d')
      ctx.drawImage(canvas,0,0,sample.width,sample.height)
      const pixels=ctx.getImageData(0,0,sample.width,sample.height)
      return {caption:texts.map(t=>t.textContent).join(' ').replace(/\s+/g,' '),clipped,
        painted:visible(canvas)&&new Set(new Uint32Array(pixels.data.buffer)).size>1,
        image:sample.toDataURL()}
    })
    assert.ok(view.painted,context+' has an empty or hidden illustration')
    assert.deepEqual(view.clipped,[],context+' clipped SVG text')
    for(const label of labels[id])assert.match(view.caption,label,context+' · '+view.caption)
    assert.doesNotMatch(view.caption,/PumpSwap pool/i)
    if(id==='fund')assert.match(view.caption+' '+await page.innerText('#fund'),/\bexample\b/i,context)
    if(id==='earn'){
      assert.match(view.caption+' '+await page.innerText('#earn'),/2×/,context)
      assert.equal(view.caption.match(/0\.50 SOL/gi)?.length,2,context)
    }
    return view.image
  }
  await page.goto(base+'?pair='+token)
  await page.waitForSelector('#coinscape .float canvas')
  await page.waitForSelector('.launch-empty')
  assert.equal(await page.locator('#launches .btn:visible').count(),1)
  await page.evaluate(()=>document.fonts.ready)
  await noExplorer()
  assert.equal(await page.locator('#nav a[href="#launches"]').count(),1)
  assert.equal(await page.locator('#coinscape .float').count(),6)
  assert.equal(await page.locator('#coinscape :is(button,a,[tabindex]),[data-pair],#memaq-pair,.fund-pool').count(),0)
  assert.equal(await page.evaluate(()=>typeof window.openMemaqPair),'undefined')
  assert.doesNotMatch(await page.locator('body').textContent(),/Raydium|CPMM|Check pair|LP fee|Fee calculator/i)
  assert.equal(await page.locator('#fund + figure :is(a,button,[tabindex])').count(),0)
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
  assert.match(await page.textContent('#fund'),/PumpSwap pool/i)
  assert.match(await page.textContent('#discover'),/market cap/i)
  const scenes=new Set()
  for(const id of [...Object.keys(labels),'rewards','launches']){
    await center('#'+id)
    if(labels[id]){
      assert.equal(await page.locator('#'+id+' + figure').evaluate(el=>getComputedStyle(el).opacity),'1')
      scenes.add(await diagram(id))
    }
    await shot(id)
  }
  assert.equal(scenes.size,3,'Desktop illustrations should differ')
  const {allocate}=await import('./backend/rewards.mjs')
  const {allocations}=allocate(3e9,[1,2,3].map(weight=>({token:String(weight),weight})))
  if(!await page.isVisible('.example-split'))await page.click('#rewards details:has(.example-split) summary')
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
    if([390,360,320].includes(width)){
      await page.click('#menu-button')
      await page.waitForSelector('#nav a[href="#launches"]')
      await page.keyboard.press('Escape')
      assert.equal(await page.getAttribute('#menu-button','aria-expanded'),'false')
      await page.click('#menu-button')
      await page.click('#nav a[href="#launches"]')
      assert.equal(new URL(page.url()).hash,'#launches')
      assert.equal(await page.isHidden('#nav'),true)
      await noExplorer()
      const mobileScenes=new Set()
      for(const id of Object.keys(labels)){
        await center('#'+id+' + figure')
        mobileScenes.add(await diagram(id))
        await page.locator('#'+id).locator('..').screenshot({path:join(output,'memaq-home-'+id+'-'+width+'.png')})
      }
      assert.equal(mobileScenes.size,3,'Mobile illustrations should differ at '+width+'px')
    }
  }
  console.log('Desktop and mobile menus, decorative sky, example split and no explorer, ticker or unrelated feeds passed')
  active=true
  await page.goto(base+'?pair='+token+'&view=active#launches')
  const selected=page.locator('#launches .launch-tile.selected')
  await selected.locator('a[href*="/account/"]').waitFor()
  assert.equal(await selected.getAttribute('title'),token)
  assert.equal(await selected.locator('a[href*="/account/"]').getAttribute('href'),'https://solscan.io/account/'+pool)
  assert.match(await selected.textContent(),/New coin/)
  assert.match(await selected.textContent(),/2× estimated weight/)
  assert.match(await selected.textContent(),/Cap .100K/)
  assert.match(await selected.textContent(),/PumpSwap pool/)
  const card=mint=>page.locator('.launch-tile[title="'+mint+'"]')
  assert.match(await card(other).textContent(),/Pump curve/)
  assert.equal(await card(other).locator('a[href*="pump.fun/coin/"]').getAttribute('href'),'https://pump.fun/coin/'+other)
  assert.match(await card(third).textContent(),/Pool unverified/)
  await noExplorer()
  const cards=page.locator('#launches .launch-grid .launch-tile')
  assert.equal(await cards.count(),6)
  await fit()
  await page.click('.launch-heading button')
  assert.deepEqual(await cards.evaluateAll(rows=>rows.map(row=>row.title).sort()),[...mints].sort())
  assert.equal(await cards.locator('a[href*="/account/"]').count(),1)
  assert.doesNotMatch(await page.textContent('#launches'),/Unpaired coin|External pair/)
  await fit()
  await center('#launches')
  await shot('verified')
  partial=true
  await page.reload()
  await selected.filter({hasText:'Last verified on Pump'}).waitFor()
  assert.doesNotMatch(await page.textContent('#launches'),/PumpSwap pool|Pump curve/)
  assert.equal(await cards.locator('a[href*="/account/"]').count(),0)
  // URL parameters, local cache and /api/index alone cannot establish platform membership.
  history='empty'
  await page.goto(base+'?pair='+external+'#launches')
  await page.waitForSelector('#launches .launch-empty')
  assert.equal(await cards.count(),0)
  await noExplorer()
  history='offline'
  await page.reload()
  await page.waitForSelector('#launches .launch-empty:has-text("Launches unavailable")')
  assert.equal(await cards.count(),0)
  history='full'
  partial=false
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
