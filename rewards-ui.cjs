// Browser integration against a disposable MEMAQ registry. No public requests,
// wallet, private key or live deposit is needed to exercise the receipt views.
const assert=require('node:assert/strict')
const {randomBytes}=require('node:crypto')
const {once}=require('node:events')
const {mkdtempDisposableSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,
  join(process.env.HOME||'','.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}))
const key=i=>String(i).repeat(44)
const signature=i=>String(i).repeat(88)
const mint=key(2),creator=key(3),treasury=key(4),token=key(5),owner=key(6)
const shots=process.platform==='darwin'?'/private/tmp':tmpdir()

// Seed only this test's SQLite file. No mocked admin authorization or UI data.
async function seed(filename){
  const {allocate}=await import('./backend/rewards.mjs')
  const db=new DatabaseSync(filename)
  try{
    const launch={mint,creator:owner,token,signature:signature(2),name:'Demo Coin',symbol:'DEMO',slot:100}
    const put=db.prepare('INSERT INTO launch_entries (mint,creator,token,signature,name,symbol,slot) VALUES (?,?,?,?,?,?,?)')
    put.run(mint,owner,token,launch.signature,launch.name,launch.symbol,100)
    put.run('',owner,key(7),signature(3),'SOL Launch','TEST',101)
    const sourceBlockTime=Math.floor(Date.now()/1000)
    const startCap={asOf:sourceBlockTime*1000-10000,cap:50000,source:'pump'}
    const roundCap={asOf:sourceBlockTime*1000,cap:100000,source:'dexscreener'}
    const plan={...allocate(300000000,[{...launch,weight:2,startCap,roundCap}]),sourceBlockTime,sourceSlot:200,feeLamports:1e9}
    db.prepare(`INSERT INTO reward_rounds
      (id,mint,treasury,creator,sourceSignature,signature,depositSlot,createdAt,plan)
      VALUES (1,?,?,?,?,?,?,?,?)`).run(mint,treasury,creator,signature(5),signature(6),201,Date.now(),JSON.stringify(plan))
    db.prepare('INSERT INTO reward_receipts (item,signature,slot,received) VALUES (?,?,?,?)')
      .run('1/'+token+'/payout',signature(7),202,null)
  }finally{db.close()}
}

async function run(){
  const {createRegistry}=await import('./backend/server.mjs')
  using dir=mkdtempDisposableSync(join(tmpdir(),'memaq-ui-'))
  const filename=join(dir.path,'rewards.sqlite')
  const origins=new Set()
  const password=randomBytes(24).toString('base64url')
  const errors=[]
  const api=createRegistry({filename,origins,mint,password,rewardConfig:{mint,creator,treasury},
    list:async()=>({pools:[],partial:false}),
    chain:async method=>{errors.push('Unexpected chain request '+method);throw Error('Offline test')}
  })
  let browser
  try{
    api.listen(0,'127.0.0.1')
    await once(api,'listening')
    const origin='http://127.0.0.1:'+api.address().port
    origins.add(origin)
    browser=await chromium.launch({channel:'chrome',headless:true})
    const context=await browser.newContext({reducedMotion:'reduce',serviceWorkers:'block'})
    await context.routeWebSocket('**/*',socket=>socket.close())
    await context.route('**/*',route=>{
      const req=route.request()
      const url=new URL(req.url())
      if(url.origin!==origin)return route.abort()
      if(req.method()==='POST'&&(url.pathname!=='/api/admin/rewards'||req.postDataJSON().action!=='status')){
        errors.push('Unexpected POST '+url.pathname)
        return route.abort()
      }
      return route.continue()
    })
    const page=await context.newPage()
    page.setDefaultTimeout(7000)
    page.on('pageerror',err=>errors.push(String(err)))
    async function checkSizes(name,section){
      await page.evaluate(()=>document.fonts.ready)
      for(const width of [1280,390,320]){
        await page.setViewportSize({width,height:840})
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())))
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
        assert.equal(overflow,0,name+' at '+width+' has horizontal overflow')
        if(name==='admin'||name==='denied'){
          assert.ok(await page.evaluate(()=>
            document.querySelector('.manage>p').getBoundingClientRect().top>=
            document.querySelector('main h1').getBoundingClientRect().bottom
          ),'Main mint overlaps the admin heading at '+width)
        }
        if(width===320)continue
        const opts={path:join(shots,'reward-'+name+'-'+width+'.png'),mask:[page.locator('#secret')],maskColor:'#cbdffa'}
        if(section)await page.locator(section).screenshot(opts)
        else await page.screenshot({...opts,fullPage:true})
      }
      await page.setViewportSize({width:1280,height:840})
    }
    await page.goto(origin+'/')
    await page.waitForSelector('[data-reward-badge]:has-text("Awaiting funding")')
    assert.match(await page.textContent('[data-reward-slots]'),/100 of 100/)
    assert.ok(await page.isHidden('#reward-receipt'))
    await page.click('.reward-heading a')
    await page.waitForSelector('#notice:has-text("No funded rounds")')
    await seed(filename)
    await page.goto(origin+'/')
    await page.waitForSelector('.reward-entry')
    assert.match(await page.textContent('[data-reward-slots]'),/98 of 100/)
    assert.match(await page.textContent('.reward-entry'),/DEMO/)
    assert.equal(await page.locator('.reward-entry').count(),1)
    assert.equal(await page.locator('.reward-entry a:has-text("Paid")').getAttribute('href'),
      'https://solscan.io/tx/'+signature(7))
    await checkSizes('hero','.hero')
    await page.click('.reward-pitch a')
    assert.equal(new URL(page.url()).hash,'#rewards')
    await page.click('#rewards details:nth-child(3) summary')
    assert.match(await page.textContent('#rewards details:nth-child(3) p'),/0\.5 SOL/)
    await checkSizes('flywheel','#flywheel')
    await page.click('.reward-heading a')
    await page.waitForSelector('#detail .entry')
    assert.match(await page.textContent('#detail > p'),/1 launch$/)
    assert.match(await page.textContent('#detail'),/2×/)
    assert.equal(await page.locator('#detail .cap-point time').count(),2)
    assert.match(await page.textContent('#detail'),/Start \$50,000Pump\.fun/)
    assert.match(await page.textContent('#detail'),/Round \$100,000DEX Screener/)
    assert.match(await page.textContent('#detail'),/0\.15 SOL/)
    assert.equal(await page.locator('#detail .entry a:has-text("Paid")').count(),1)
    assert.equal(await page.locator('#detail .entry small:has-text("Pending")').count(),1)
    await page.fill('#filter-round','other')
    assert.match(await page.textContent('#detail'),/No matching launches/)
    await page.fill('#filter-round','demo')
    assert.equal(await page.locator('#detail .entry').count(),1)
    await checkSizes('ledger')
    await page.click('.notes a')
    await page.waitForSelector('#docs h2:has-text("Half for you")')
    assert.match(await page.textContent('#docs'),/30%/)
    await page.click('#docs [data-launch]')
    await page.waitForSelector('#launch [data-reward-slots]:has-text("98 of 100")')
    await checkSizes('launch')
    await page.goto(origin+'/admin/')
    await page.click('.manage-link')
    await page.waitForSelector('#load:enabled')
    const login=async(secret,code,message)=>{
      await page.fill('#secret',secret)
      const pending=page.waitForResponse(response=>response.url()===origin+'/api/admin/rewards')
      await page.click('#load')
      assert.equal((await pending).status(),code)
      await page.waitForSelector('#ops-status:has-text("'+message+'")')
    }
    await login('wrong password',401,'Incorrect password')
    assert.ok(await page.isHidden('#session'))
    await checkSizes('denied')
    await login(password,200,'Round records loaded')
    assert.ok(await page.isVisible('#session'))
    assert.match(await page.textContent('#accounts'),/Eligible launches 1/)
    assert.equal(await page.locator('#settlements button:has-text("Review buyback")').count(),1)
    assert.equal(await page.locator('#settlements button:has-text("Review payout")').count(),0)
    await page.click('#session summary')
    await checkSizes('admin')
    assert.deepEqual(errors,[])
    console.log('Rewards Chrome checks passed at 1280, 390 and 320 px. SQLite fixtures only. Screenshots in '+shots+'/reward-*.png')
  }finally{
    if(browser)await browser.close()
    api.closeAllConnections()
    await api[Symbol.asyncDispose]()
  }
}
run().catch(error=>{console.error(error);process.exitCode=1})
