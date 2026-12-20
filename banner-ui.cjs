// Run with node banner-ui.cjs. Exercise the Pages subpath with no API,
// external network, or changes to the checked-in notice switch.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {readFile}=require('node:fs/promises')
const {createServer}=require('node:http')
const {join,extname}=require('node:path')
const {tmpdir}=require('node:os')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,
  join(process.env.HOME||'','.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}))

const pages=[
  ['home','','.hero'],
  ['launch','launchpad.html#/launch','#launch'],
  ['docs','launchpad.html#/docs','#docs'],
  ['builder','launchpad.html#/build','#builder'],
  ['rewards','rewards.html','main'],
  ['admin','admin/','#ca-form'],
  ['operations','admin/rewards.html','main']
]
const output=process.platform==='darwin'?'/private/tmp':tmpdir()
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript',
  '.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml',
  '.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'}
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost')
    const path=decodeURIComponent(url.pathname)
    if(!path.startsWith('/index/')||path.split('/').some(s=>s==='..'||s.startsWith('.')))throw Error()
    const file=path.slice(7)+(path.endsWith('/')?'index.html':'')
    const type=mime[extname(file)]
    if(!type)throw Error()
    const body=await readFile(join(__dirname,'site',file))
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'}).end(body)
  }catch{res.writeHead(404).end()}
})

function geometry(){
  const notice=document.querySelector('#site-notice')
  const head=document.querySelector('header')||document.querySelector('main')
  const rect=n=>n.getBoundingClientRect().toJSON()
  const visible=n=>{
    const {x,y,width,height}=rect(n)
    const style=getComputedStyle(n)
    const hit=document.elementFromPoint(x+width/2,y+Math.min(height/2,32))
    // On a static host the admin form is inert, so its main receives hits.
    return style.visibility==='visible'&&Number(style.opacity)>0&&width>0&&height>0&&
      (n.contains(hit)||!!n.closest('[inert]')&&hit===head)
  }
  const brand=head.querySelector('.brand')
  return {
    count:document.querySelectorAll('#site-notice').length,
    notice:notice&&rect(notice),
    first:notice===document.body.firstElementChild,
    readable:!!notice&&visible(notice)&&!!notice.innerText.trim()&&
      notice.scrollWidth<=notice.clientWidth+1&&notice.scrollHeight<=notice.clientHeight+1,
    top:scrollY,overflow:document.documentElement.scrollWidth-innerWidth,
    head:rect(head),brand:rect(brand),brandVisible:visible(brand),
    centered:Math.max(parseFloat(getComputedStyle(document.body).paddingTop),(innerHeight-rect(head).height)/2)
  }
}

async function run(){
  let browser
  const failures=[]
  try{
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    const origin='http://127.0.0.1:'+server.address().port
    browser=await chromium.launch({channel:'chrome',headless:true})
    const context=await browser.newContext({reducedMotion:'reduce',serviceWorkers:'block'})
    await context.routeWebSocket('**/*',socket=>socket.close())
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?
      route.continue():route.abort())

    async function check([name,path,selector],width,enabled){
      const label=[name,width,enabled?'on':'off'].join('-')
      const page=await context.newPage()
      page.setDefaultTimeout(6000)
      page.on('pageerror',err=>failures.push(label+' '+err.message))
      let changes=0
      try{
        await page.setViewportSize({width,height:840})
        if(!enabled)await page.route(url=>url.origin===origin&&url.pathname==='/index/notice.js',async route=>{
          const response=await route.fetch()
          const body=(await response.text()).replace('const showNotice = true',()=>{
            changes++
            return 'const showNotice = false'
          })
          await route.fulfill({response,body})
        })
        const response=await page.goto(origin+'/index/'+path)
        assert.equal(response.status(),200)
        await page.locator(selector).waitFor({state:'visible'})
        if(enabled)await page.locator('#site-notice').filter({hasText:'live yet'}).waitFor({state:'visible'})
        await page.evaluate(async()=>{
          await document.fonts.ready
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        })
        const state=await page.evaluate(geometry)
        await page.screenshot({path:join(output,'banner-'+label+'.png'),clip:{x:0,y:0,width,height:450}})
        assert.equal(state.top,0,'unexpected page scroll')
        assert.equal(state.overflow,0,'horizontal overflow')
        assert.equal(state.count,Number(enabled),'notice count')
        assert.equal(changes,Number(!enabled),'notice switch replacement count')
        assert.ok(state.brandVisible,'brand obscured')
        if(enabled){
          const box=state.notice
          assert.ok(state.first,'notice must be the first element in body')
          assert.ok(state.readable,'notice is obscured, clipped or empty')
          assert.ok(Math.abs(box.top)<=1&&box.bottom<=450,'notice hidden at top')
          assert.ok(box.left>=-1&&box.right<=width+1,'notice outside viewport')
          assert.ok(Math.min(state.head.top,state.brand.top)>=box.bottom-1,'notice overlaps header')
        }else{
          const expected=name==='admin'?state.centered:0
          assert.ok(Math.abs(state.head.top-expected)<=1,'empty space after disabling notice')
        }
        return state
      }catch(err){failures.push(label+' '+err.message)}
      finally{await page.close()}
    }

    for(const route of pages)for(const width of [390,1280]){
      const on=await check(route,width,true)
      const off=await check(route,width,false)
      if(!on||!off)continue
      const delta=on.head.top-off.head.top
      const height=on.notice.height
      const centered=route[0]==='admin'
      if(delta<(centered?0:height)-1||delta>height+1||Math.abs(on.head.height-off.head.height)>1)
        failures.push(route[0]+' '+width+' header moved '+delta+' px for '+height+' px notice')
      console.log(route[0],width,'notice',height,'header top on/off',on.head.top,off.head.top)
    }
    assert.deepEqual(failures,[])
    console.log('Notice passed at both widths. Screenshots in '+output+'/banner-*.png')
  }finally{
    if(browser)await browser.close()
    server.closeAllConnections()
    server.close()
  }
}
run().catch(error=>{console.error(error);process.exitCode=1})
