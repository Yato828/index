// Optional live smoke test. The page and script are local, only public reads go online.
const {chromium}=require('playwright')
const {resolve}=require('node:path')
const assert=require('node:assert/strict')

async function main(){
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    const page=await browser.newPage()
    const site='https://yato828.github.io/index/'
    const rpc='https://solana-rpc.publicnode.com/'
    const methods=['getGenesisHash','getMultipleAccounts','getAccountInfo']
    await page.route('**/*',route=>{
      const request=route.request()
      if(request.url()===site)return route.fulfill({contentType:'text/html',body:'<!DOCTYPE html>'})
      if(request.url()===site+'pump-bundle.js')return route.fulfill({
        contentType:'text/javascript',path:resolve(__dirname,'../../site/pump-bundle.js')
      })
      if(request.url()===rpc&&(request.method()==='OPTIONS'||
        (request.method()==='POST'&&methods.includes(request.postDataJSON().method))))return route.continue()
      return route.abort()
    })
    await page.goto(site)
    // This is a public example Pump token. It is unrelated to the configured MEMAQ mint.
    const example='4pgMRZ4Ueo6YgwP7En9QzL9HP98rk7Bn8Jn9X2pZpump'
    const {pair,quote}=await page.evaluate(async mint=>{
      const {inspectPair,checkQuote}=await import('./pump-bundle.js')
      const pair=await inspectPair(mint,'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
      const quote=await checkQuote(mint)
      return {pair,quote}
    },example)
    assert.equal(pair.matched,false)
    assert.ok(pair.creator)
    assert.equal(quote.ready,true)
    assert.equal(quote.mint,example)
    console.log('Public Solana RPC reads passed with the Pages origin.',{pair,quote})
  }finally{
    await browser.close()
  }
}
main().catch(error=>{console.error(error);process.exitCode=1})
