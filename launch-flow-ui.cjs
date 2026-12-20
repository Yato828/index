// Run with node launch-flow-ui.cjs. Browser requests stay inside Playwright.
// No wallet, private keys, signatures or chain calls are involved.
const assert=require('node:assert/strict')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,
  join(process.env.HOME||'','.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}))
const [mint,quote,creator,newQuote]=[...'4567'].map(c=>c.repeat(44))
const wif=require('./site/tokens/coins.json').find(c=>c.symbol==='WIF').mint
const origin='https://launch.test'
let run=0
const load=page=>page.goto(origin+'/index/launchpad.html?quote=SOL&run='+(++run)+'#/launch')
const mockPump=`
export async function checkQuote(mint){
  window.checks=(window.checks||0)+1
  return {mint,ready:!window.unsupported}
}
export async function prepare(args){
  window.prepared=args
  return {mint:'${mint}',quoteMint:window.wrongPair?null:args.quoteMint,fee:.00001,cost:null,
    async send(sign,sent){
      if(window.rejectBeforeSign)window.unsupported=true
      await sign({})
      window.broadcast=true
      const sig='2'.repeat(85)
      sent(sig)
      return sig
    }}
}`
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1366,height:920},reducedMotion:'reduce',serviceWorkers:'block'})
  const errors=[],wifRequests=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  page.setDefaultTimeout(6000)
  await page.addInitScript(creator=>{
    window.phantom={solana:{isPhantom:true,async connect(){return {publicKey:creator}},async signTransaction(){
      window.signRequested=true
      if(window.rejectAfterSign)window.unsupported=true
      return {serialize(){return []}}
    }}}
  },creator)
  let ca='',api='',active=quote,reserved=true,posted=0,upload=false
  await page.routeWebSocket('**/*',socket=>socket.close())
  await page.route('**/*',r=>{
    const u=new URL(r.request().url())
    if(/\/wif\.webp$/i.test(u.pathname)||u.href.includes(wif))wifRequests.push(u.href)
    if(u.origin!==origin)return r.abort()
    const p=u.pathname
    if(p==='/index/project.json')return r.fulfill({json:{ca,api}})
    if(p==='/index/pump-bundle.js')return r.fulfill({contentType:'text/javascript',body:mockPump})
    if(p.startsWith('/index/'))return r.fulfill({path:join(__dirname,'site',p.slice(7))})
    if(p==='/api/status')return r.fulfill({json:{mint:active}})
    if(p==='/api/capabilities')return r.fulfill({json:{upload}})
    if(p==='/api/metadata'&&upload)return r.fulfill({json:{uri:origin+'/api/media/mooncat.json'}})
    if(p==='/api/rewards')return r.fulfill({json:{mint:active,enabled:true,freeRemaining:99,enrollment:{ordinal:1,eligible:true}}})
    if(p==='/api/intent')return r.fulfill({status:reserved?200:409,json:{mint:active,token:mint}})
    if(p==='/api/register'||p==='/api/launch'){
      posted++
      return r.fulfill({json:{mint:active,token:mint,pump:{token:mint,creator},registered:true}})
    }
    return r.abort()
  })
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow')
  const shot=async name=>{
    await page.evaluate(()=>document.fonts.ready)
    await fit()
    await page.screenshot({path:join(tmpdir(),'launch-'+name+'.png'),fullPage:true})
  }
  const text=async (selector,match)=>page.locator(selector).filter({hasText:match}).waitFor()
  const click=selector=>page.locator(selector).click()
  const canvas=page.locator('#launch .map canvas')
  // Wait for the visible coin itself to change, independently of live HTML labels.
  async function preview(previous='',color=''){
    await canvas.scrollIntoViewIfNeeded()
    const image=await page.waitForFunction(({previous,color})=>{
      const source=document.querySelector('#launch .map canvas')
      if(!source?.width||!source.height||!source.checkVisibility({opacityProperty:true,visibilityProperty:true}))return
      const sample=document.createElement('canvas')
      sample.width=128
      sample.height=96
      const ctx=sample.getContext('2d')
      ctx.drawImage(source,0,0,128,96)
      const {data}=ctx.getImageData(0,0,128,96)
      if(new Set(new Uint32Array(data.buffer)).size<2)return
      let pink=0,lime=0
      for(let i=0;i<data.length;i+=4){
        const r=data[i],g=data[i+1],b=data[i+2]
        if(data[i+3]<180)continue
        if(r>180&&g<90&&b>150)pink++
        if(g>180&&r<90&&b<90)lime++
      }
      if(color==='pink'&&(pink<50||lime>10))return
      if(color==='lime'&&(lime<50||pink>10))return
      if(color==='removed'&&(pink>10||lime>10))return
      const result=sample.toDataURL()
      if(result!==previous)return result
    },{previous,color})
    const value=await image.jsonValue()
    await image.dispose()
    return value
  }
  const identity=async(name,symbol)=>{
    await page.fill('#issue [name=name]',name)
    await page.fill('#issue [name=symbol]',symbol)
    await text('#project-name',name)
    await text('#project-symbol','$'+symbol.toUpperCase())
    assert.equal(await page.innerText('#project-name'),name)
    assert.equal(await page.innerText('#project-symbol'),'$'+symbol.toUpperCase())
  }
  // Small, in-memory PNG fixtures with colors absent from the default pair.
  const logo=async color=>{
    const encoded=await page.evaluate(fill=>{
      const c=document.createElement('canvas'),ctx=c.getContext('2d')
      c.width=96;c.height=64
      ctx.fillStyle=fill
      ctx.fillRect(0,0,c.width,c.height)
      return c.toDataURL().split(',')[1]
    },color==='pink'?'#ff00ee':'#00ff00')
    await page.setInputFiles('#issue [name=image]',{name:color+'.png',mimeType:'image/png',buffer:Buffer.from(encoded,'base64')})
    const image=page.locator('#issue .artwork img')
    await image.waitFor()
    await image.evaluate(img=>img.decode())
  }
  const next=async()=>{
    await page.fill('#issue [name=name]','Moon Cat')
    await page.fill('#issue [name=symbol]','CATS')
    await click('#submit-launch')
    await text('#quote','$CATS / $MEMAQ')
    await page.fill('input[name=uri]','ipfs://Test')
    await fit()
  }
  const ready=async()=>{
    await load(page)
    await next()
    await text('#quote-mint',quote)
    assert.equal(await page.isEnabled('#submit-launch'),true)
  }
  const launch=async()=>{
    await click('#submit-launch')
    await click('#wallet-list button')
  }
  const noSignature=async()=>assert.equal(await page.evaluate(()=>!!window.signRequested),false)
  for(const width of [1366,390,320]){
    await page.setViewportSize({width,height:900})
    await load(page)
    await page.waitForSelector('#submit-launch:enabled')
    assert.equal(await page.locator('#launch select, .asset-option, .moon, #asset-query, .map :is(a,button,[tabindex],.ring,.orbit,.trail,.guide), #center-token, .quote-token').count(),0)
    assert.doesNotMatch(await page.textContent('#launch'),/\bWIF\b|dogwifhat/i)
    await canvas.waitFor()
    assert.equal(await canvas.count(),1)
    await page.evaluate(()=>document.fonts.ready)
    const original=await preview()
    await shot('details-'+width)
    await identity('Moon Cat','cats')
    const entered=await preview(original)
    await identity('W'.repeat(32),'W'.repeat(13))
    await preview(entered)
    await fit()
    await next()
    await text('#quote-note','pending')
    assert.equal(await page.isEnabled('#submit-launch'),false)
    await shot('review-'+width)
    await noSignature()
    await click('nav a[href="#/docs"]')
    await text('#docs','PumpSwap')
    assert.doesNotMatch(await page.innerText('#docs'),/Raydium|qualifying trades?|active days|seven days|distinct UTC|pairs board/i)
    assert.equal(await page.locator('#docs a[href$="#pairs"]').count(),0)
    assert.match(await page.innerText('#docs'),/market cap/i)
    await fit()
    await click('nav a[href="#/build"]')
    await page.waitForSelector('#builder')
    await fit()
    await click('nav [data-launch]')
    await text('#quote-note','pending')
  }
  ca=quote
  await load(page)
  await next()
  await text('#quote-note','offline')
  assert.equal(await page.isEnabled('#submit-launch'),false)
  api='self'
  await load(page)
  await page.evaluate(()=>window.unsupported=true)
  await next()
  await text('#quote-note','unavailable')
  assert.equal(await page.isEnabled('#submit-launch'),false)
  await page.evaluate(()=>window.unsupported=false)
  await click('#check-quote')
  await text('#quote-mint',quote)
  assert.equal(await page.isEnabled('#submit-launch'),true)
  await ready()
  await shot('available-320')
  active=newQuote
  await click('#submit-launch')
  await text('#launch-result','settings changed')
  await noSignature()
  active=quote
  await ready()
  reserved=false
  await launch()
  await text('#launch-result','reserve')
  await noSignature()
  reserved=true
  await ready()
  await page.evaluate(()=>window.wrongPair=true)
  await launch()
  await text('#launch-result','Unexpected trading pair')
  await noSignature()
  await ready()
  await page.evaluate(()=>window.rejectBeforeSign=true)
  await launch()
  await text('#launch-result','could not be verified')
  await noSignature()
  await ready()
  await page.evaluate(()=>window.rejectAfterSign=true)
  await launch()
  await text('#launch-result','could not be verified')
  assert.equal(await page.evaluate(()=>!!window.broadcast),false)
  assert.equal(posted,0)
  upload=true
  await load(page)
  await page.waitForSelector('#submit-launch:enabled')
  const placeholderName=await page.innerText('#project-name')
  const placeholderSymbol=await page.innerText('#project-symbol')
  await identity('Moon Cat','CATS')
  const initial=await preview()
  await logo('pink')
  const pink=await preview(initial,'pink')
  await logo('lime')
  const lime=await preview(pink,'lime')
  await click('#remove-image')
  await page.locator('#issue .artwork img').waitFor({state:'hidden'})
  const cleared=await preview(lime,'removed')
  await logo('pink')
  await preview(cleared,'pink')
  await click('#submit-launch')
  await text('#quote','$CATS / $MEMAQ')
  await text('#quote-mint',quote)
  assert.equal(await page.isHidden('#manual'),true)
  await launch()
  await text('#launch-result','registered with MEMAQ')
  await text('#launch-result','Market cap sets your fee weight for future funded rounds.')
  const launchHref='./?pair='+mint+'#launches'
  assert.equal(await page.getAttribute('#launch-result a[href$="#launches"]','href'),launchHref)
  assert.equal(await page.evaluate(()=>window.prepared.quoteMint),quote)
  assert.equal(await page.evaluate(()=>window.prepared.symbol),'CATS')
  assert.equal(await page.evaluate(()=>window.prepared.name),'Moon Cat')
  assert.equal(await page.evaluate(()=>window.prepared.uri),origin+'/api/media/mooncat.json')
  assert.equal(await page.evaluate(()=>window.checks),4)
  assert.ok(posted>=2)
  assert.ok(await page.isHidden('#submit-launch'))
  await click('#new-launch')
  assert.equal(await page.inputValue('#issue [name=name]'),'')
  await preview('','removed')
  assert.equal(await page.innerText('#project-name'),placeholderName)
  assert.equal(await page.innerText('#project-symbol'),placeholderSymbol)
  await fit()
  await page.goto(origin+'/index/launchpad.html#/index/'+mint)
  await page.waitForSelector('#review a[href$="#launches"]')
  assert.equal(await page.getAttribute('#review a[href$="#launches"]','href'),launchHref)
  assert.deepEqual(errors,[])
  assert.deepEqual(wifRequests,[])
  console.log('Live coin preview, logo replacement, fixed MEMAQ pair, pending state, API and Pump guards, saved launch, registration, Docs and builder passed')
 }finally{await browser.close()}
})()
