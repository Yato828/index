const {chromium}=require(process.env.HOME+'/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {once}=require('node:events')
const base='http://127.0.0.1:8789/'
;(async()=>{
  const {createRegistry}=await import('./backend/server.mjs')
  const password='temporary-test-only'
  const api=createRegistry({password,list:()=>({pools:[],partial:false}),chain:()=>null})
  api.listen(0,'127.0.0.1')
  await once(api,'listening')
  const port=api.address().port
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    const context=await browser.newContext({viewport:{width:1280,height:820},reducedMotion:'reduce'})
    await context.routeWebSocket('**/*',s=>s.close())
    await context.route('**/*',route=>{
      const url=route.request().url()
      if(url.startsWith(base+'registry.mjs'))return route.fulfill({contentType:'application/javascript',body:readFileSync('site/registry.mjs','utf8').replace('127.0.0.1:8791','127.0.0.1:'+port)})
      if(url.startsWith(base)||url.startsWith('http://127.0.0.1:'+port+'/'))return route.continue()
      return route.abort()
    })
    const a=await context.newPage(),b=await context.newPage(),c=await context.newPage()
    const errors=[]
    for(const p of [c,b]){
      p.setDefaultTimeout(6000)
      p.on('pageerror',e=>errors.push(String(e)))
      await p.goto(base,{waitUntil:'domcontentloaded'})
      await p.waitForSelector('.ca-badge:has-text("Not published")')
    }
    assert.equal(await b.locator('#ca-admin,#ca-form,footer a[href*="admin"]').count(),0)
    a.setDefaultTimeout(6000)
    a.on('pageerror',e=>errors.push(String(e)))
    await a.goto(base+'admin',{waitUntil:'domcontentloaded'})
    assert.equal(a.url(),base+'admin/')
    await a.waitForSelector('#ca-form:not([inert])')
    await a.screenshot({path:'/tmp/ca-panel.png'})
    const value='3'.repeat(44)
    await a.fill('#ca-input',value)
    await a.fill('#ca-password','bad')
    await a.click('#ca-form .primary')
    await a.waitForSelector('#ca-status:has-text("Incorrect password")')
    await a.fill('#ca-password',password)
    await a.click('#ca-form .primary')
    for(const p of [c,b]){
      await p.waitForFunction(m=>[...document.querySelectorAll('.ca-badge')].filter(el=>el.title===m&&!el.disabled).length===2,value)
    }
    console.log('Admin validation and two-tab sync passed')
    for(const width of [1280,1101,820,761,375,320]){
      await b.setViewportSize({width,height:780})
      await b.evaluate(()=>scrollTo(0,0))
      await b.waitForTimeout(120)
      assert.ok(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'width '+width)
      await b.screenshot({path:'/tmp/ca-'+width+'.png'})
      await b.locator('footer').screenshot({path:'/tmp/ca-footer-'+width+'.png'})
    }
    await b.reload({waitUntil:'domcontentloaded'})
    await b.waitForSelector('.ca-badge:enabled')
    await a.setViewportSize({width:320,height:740})
    await a.reload({waitUntil:'domcontentloaded'})
    await a.waitForSelector('#ca-remove:visible')
    assert.equal(await a.inputValue('#ca-input'),value)
    assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await a.screenshot({path:'/tmp/ca-admin-mobile.png'})
    a.once('dialog',d=>d.accept())
    await a.fill('#ca-password',password)
    await a.click('#ca-remove')
    await b.waitForSelector('.ca-badge:disabled')
    assert.deepEqual(errors,[])
    console.log('Reload, removal and responsive layouts passed')
  }finally{await browser.close();api.closeAllConnections();api.close()}
})()
