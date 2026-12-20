// Cross-check the deployed admin page against an ephemeral local Solana VM.
// The only browser requests allowed are the loopback app and VM-adapted RPC.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {randomBytes}=require('node:crypto')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,require('node:path').join(process.env.HOME||'','.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}))
const {creator,treasury,mint,rpc,receipts,balance,setup}=require('./fee-flow.cjs')

async function run(){
  const {inspectPair}=await import('../site/pump-bundle.js')
  const {createRegistry}=await import('../backend/server.mjs')
  const {sponsor,launch,sign,address}=await setup()
  const origins=new Set()
  const password=randomBytes(24).toString('hex')
  // This mint exists only in the local VM. Inject market data for the server.
  const readMarketCaps=async entries=>new Map(entries.map(e=>[e.token,{cap:50000,source:'pump',asOf:Date.now()}]))
  const app=createRegistry({origins,password,mint,readMarketCaps,inspect:inspectPair,rewardConfig:{mint,creator,treasury,sponsor},chain:rpc})
  app.listen(0,'127.0.0.1')
  await once(app,'listening')
  const origin='http://127.0.0.1:'+app.address().port
  origins.add(origin)
  let browser,page
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    const context=await browser.newContext({serviceWorkers:'block'})
    const errors=[]
    await context.routeWebSocket('**/*',s=>s.close())
    await context.route('**/*',async route=>{
      const req=route.request()
      const url=new URL(req.url())
      if(url.origin===origin)return route.continue()
      if(url.origin!=='https://solana-rpc.publicnode.com')return route.abort()
      const {id,method,params}=req.postDataJSON()
      try{
        const result=rpc(method,params)
        return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{id,jsonrpc:'2.0',result}})
      }catch(e){errors.push(e.message);return route.abort()}
    })
    const post=async path=>{
      const res=await context.request.post(origin+'/api/'+path,{data:{token:launch.mint},headers:{origin}})
      assert.equal(res.status(),200,await res.text())
    }
    await post('intent?mint='+mint)
    const initial=balance(address)
    const signature=await launch.send(tx=>sign(address,tx.serialize({requireAllSignatures:false})),()=>{})
    await post('launch?mint='+mint+'&signature='+signature)
    const cost=initial-balance(address)
    assert(cost>0&&cost<=50000000)
    let active=creator
    page=await context.newPage()
    page.setDefaultTimeout(9000)
    page.on('pageerror',e=>errors.push(e.message))
    page.on('dialog',dialog=>dialog.accept())
    await page.exposeFunction('activeAddress',()=>active)
    await page.exposeFunction('signInVM',bytes=>Array.from(sign(active,bytes)))
    await page.addInitScript(()=>{
      window.phantom={solana:{isPhantom:true,connect:async()=>({publicKey:await window.activeAddress()}),
        signTransaction:async tx=>{
          const result=await window.signInVM(Array.from(tx.serialize({requireAllSignatures:false})))
          return {serialize:()=>Uint8Array.from(result)}
        }}}
    })
    const connect=async key=>{
      active=key
      await page.click('#wallet-button')
      if(await page.locator('#wallet-list button:has-text("Disconnect")').isVisible()){
        await page.click('#wallet-list button:has-text("Disconnect")')
        if(!await page.isVisible('#wallet-dialog'))await page.click('#wallet-button')
      }
      await page.click('#wallet-list button:has-text("Phantom")')
      await page.waitForSelector('#wallet-button.connected')
    }
    const action=async(selector,text)=>{
      await page.click(selector)
      await page.waitForSelector('#commands:enabled')
      assert.match(await page.textContent('#ops-status'),text)
    }
    await page.goto(origin+'/admin/rewards.html')
    await page.fill('#secret',password)
    await action('#load',/loaded/)
    await connect(creator)
    await page.click('#session details:first-of-type summary')
    await action('#collect',/Collection confirmed/)
    await action('#preview',/Split checked/)
    assert.match(await page.textContent('#preview-body'),/0.03 SOL proposed/)
    await action('#deposit',/Transfer confirmed/)
    await action('#fund',/Round 1 published/)
    await connect(treasury)
    await action('#settlements button:has-text("Review payout")',/Verified on Solana/)
    assert.equal(balance(address),initial-cost+15000000)
    await connect(sponsor)
    await page.click('#sponsor-area summary')
    await action('#refunds button:has-text("Review refund")',/Reimbursement verified/)
    assert.equal(balance(address),initial+15000000)
    assert.equal(receipts.size,5)
    const ledger=await (await context.request.get(origin+'/api/reward-rounds')).json()
    assert.equal(ledger.refunds[0].refundLamports,cost)
    const allocation=ledger.round.allocations[0]
    assert.equal(allocation.weight,1)
    assert.equal(allocation.creator,address)
    assert.equal(allocation.buybackLamports,15000000)
    assert.equal(allocation.buybackSignature,null)
    assert.ok(receipts.has(allocation.payoutSignature))
    assert.deepEqual(errors,[])
    console.log('Admin + LiteSVM: verified pair, fee collection, funding, SOL payment and launch reimbursement',cost)
  }catch(e){
    if(page)console.error(await page.textContent('#ops-status',{timeout:600}).catch(()=>''),e.message.slice(0,400))
    throw e
  }finally{await browser?.close();app.closeAllConnections();app.close()}
}
run().catch(e=>{console.error(e.stack.slice(0,700));process.exitCode=1})
