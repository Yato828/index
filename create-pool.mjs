import {config,request} from './registry.mjs?v=9'

export function poolForm({token,cfg,live,refresh}){
  const form=document.createElement('form')
  form.className='fund-pool'
  form.innerHTML=`
    <strong>Open a Raydium pool</strong>
    <p>Deposit both tokens. Your ratio sets the opening price. You receive LP tokens and can lose money if prices move.</p>
    <label>Coin amount<input name="base" inputmode="decimal" required maxlength="41" placeholder="0.00"></label>
    <label>$MEMAQ amount<input name="quote" inputmode="decimal" required maxlength="41" placeholder="0.00"></label>
    <output></output>
    <p role="status"></p>
    <button class="btn primary" type="submit">Review pool</button>`
  const get=s=>form.querySelector(s)
  const status=get('[role=status]'),button=get('button')
  const base=get('[name=base]'),quote=get('[name=quote]')
  let preview,submitting=false,sent=false
  function reset(){
    preview=null
    status.textContent=''
    button.textContent='Review pool'
    const price=Number(quote.value)/Number(base.value)
    get('output').textContent=Number.isFinite(price)&&price>0?'1 coin ≈ '+price.toPrecision(7)+' MEMAQ':''
  }
  form.oninput=reset
  async function guard(owner){
    const current=await config()
    if(current.ca!==cfg.ca||current.api!==cfg.api||!live()||GodWallet.address!==owner)
      throw Error('Wallet or pair changed. Check the pair again.')
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if(submitting||sent||!live())return
    submitting=true
    form.inert=true
    try{
      if(!GodWallet.address){
        const dialog=document.getElementById('wallet-dialog')
        const closed=new Promise(r=>dialog.addEventListener('close',r,{once:true}))
        document.getElementById('wallet-button').click()
        await closed
      }
      const owner=GodWallet.address
      if(!owner)throw Error('Connect your wallet to review a pool.')
      await guard(owner)
      if(!preview){
        status.textContent='Checking token balances and simulating on Solana…'
        const {preparePool}=await import('./cpmm-bundle.js?v=2')
        const tx=await preparePool({address:owner,token,quote:cfg.ca,baseAmount:base.value,quoteAmount:quote.value})
        await guard(owner)
        preview={tx,owner,base:base.value,quote:quote.value}
        status.textContent='Pool '+tx.pool+' · Swap fee '+tx.fee+'%. Estimated SOL cost including rent and fees: '+tx.cost+' SOL. Confirm both mint addresses and amounts before signing.'
        button.textContent='Sign & fund pool'
        return
      }
      if(owner!==preview.owner||preview.base!==base.value||preview.quote!==quote.value)
        throw Error('Amounts or wallet changed. Review again.')
      const {tx}=preview
      if(cfg.api){
        status.textContent='Scheduling reserve verification…'
        await request(cfg,'watch-pool',{},{token},10000)
      }
      status.textContent='Waiting for wallet signature…'
      await tx.send(async transaction=>{
        await guard(owner)
        const bytes=await GodWallet.sign(transaction,owner)
        await guard(owner)
        return bytes
      },signature=>{
        sent=true
        button.hidden=true
        base.readOnly=quote.readOnly=true
        const link=document.createElement('a')
        link.href='https://solscan.io/tx/'+encodeURIComponent(signature)
        link.textContent='View transaction on Solscan'
        link.target='_blank'
        link.rel='noopener noreferrer'
        form.append(link)
        status.textContent='Waiting for Solana confirmation…'
      })
      status.textContent='Pool transaction confirmed. Checking funded reserves…'
      const {inspectPool}=await import('./cpmm-bundle.js?v=2')
      for(const delay of [1800,4000,9000,16000]){
        await new Promise(r=>setTimeout(r,delay))
        const result=await inspectPool(token,cfg.ca).catch(()=>null)
        if(result?.address===tx.pool){
          status.textContent='Funded pool confirmed. Raydium indexing may take a few minutes.'
          await refresh(result)
          return
        }
      }
      status.textContent='Transaction confirmed. Reserve verification pending. Recheck this pair later.'
    }catch(error){
      if(!sent)reset()
      status.textContent=error.message||'Unable to prepare this pool.'
    }finally{
      form.inert=false
      submitting=false
    }
  }
  return form
}
