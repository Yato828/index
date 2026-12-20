'use strict'
;(()=>{
  const form=$('#issue'), result=$('#launch-result')
  const submit=$('#submit-launch'),another=$('#new-launch'),back=$('#phase-back')
  const field=k=>form.elements.namedItem(k),value=k=>field(k).value.trim()
  const bytes=s=>new TextEncoder().encode(s).length
  const uriOK=s=>/^(https:\/\/[^/\s]+\/[^\s]+|ipfs:\/\/[A-Za-z0-9]+(?:\/[^\s]*)?)$/.test(s)
  let phase=0,art,prepared=false,upload=false,published='',busy=false
  const quoteNote=$('#quote-note'),quoteLink=$('#quote-mint'),retry=$('#check-quote')
  const registry=import('./registry.mjs?v=11')
  const historyModule=import('./history.mjs?v=12')
  const pump=()=>import('./pump-bundle.js?v=11')
  let eligible=null,quoteVersion=0

  function availability(message,canRetry){
    eligible=null
    quoteNote.textContent=message
    quoteLink.hidden=true
    retry.hidden=!canRetry
    if(phase===1)submit.disabled=true
  }
  registry.then(async({settings,followMint})=>{
    let prior
    followMint((await settings()).api,mint=>{
      if((prior!==undefined&&prior!==mint)||(eligible&&eligible.ca!==mint)){
        quoteVersion++
        if(!prepared){
          availability('The official mint changed. Check the new pair before signing.',true)
          if(!busy&&phase===1)checkOptions()
        }
        window.dispatchEvent(new Event('mint-changed'))
      }
      prior=mint
    })
  }).catch(()=>{})
  async function verifyPump(ca){
    const {checkQuote}=await pump()
    const info=await checkQuote(ca)
    if(info?.ready!==true||info.mint!==ca)throw Error('Unsupported quote')
  }
  async function checkOptions(){
    if(busy||prepared)return
    const version=++quoteVersion
    availability('Checking the official $MEMAQ mint…',false)
    try{
      const cfg=await (await registry).config()
      if(version!==quoteVersion)return
      if(!cfg.ca)return availability('Launches are closed while the official $MEMAQ mint is pending. You can still preview your pair.',true)
      if(!cfg.api)return availability('The MEMAQ launch registry is offline. Signing is unavailable.',true)
      quoteNote.textContent='Checking the $MEMAQ pair on Pump…'
      await verifyPump(cfg.ca)
      if(version!==quoteVersion||busy||prepared)return
      eligible=cfg
      quoteNote.textContent='Check the $MEMAQ address before signing. This pair is permanent.'
      quoteLink.href='https://solscan.io/token/'+cfg.ca
      quoteLink.textContent=cfg.ca+' ↗'
      quoteLink.hidden=false
      if(phase===1)submit.disabled=false
    }catch{
      if(version===quoteVersion)availability('We couldn’t verify the official pair on Pump. Signing is unavailable.',true)
    }
  }
  retry.onclick=checkOptions
  async function assertQuote(cfg){
    try{
      const current=await (await registry).config()
      if(!cfg?.api||!cfg.ca||eligible!==cfg||current.ca!==cfg.ca||current.api!==cfg.api)
        throw Error('Pair settings changed')
      await verifyPump(cfg.ca)
      if(eligible!==cfg)throw Error('Pair settings changed')
    }catch{
      const message='Pair settings changed or the $MEMAQ pair could not be verified. Check again before signing.'
      availability(message,true)
      throw Error(message)
    }
  }
  async function afterLaunch(cfg,token,notice){
    notice.textContent='Checking the new Pump pair…'
    try{
      const {config,checkPair}=await registry
      const now=await config()
      if(now.ca!==cfg.ca||now.api!==cfg.api)throw Error()
      const checked=await checkPair(cfg,token,true)
      if(!checked.pump)throw Error()
      notice.textContent=checked.registered?'Pump launch registered with MEMAQ.':'Pump pair verified.'
    }catch{
      notice.textContent='Token confirmed. Pair check pending. Check the launch feed without relaunching.'
    }
  }
  const map=$('.map')
  // Two quiet trails orbit the preview of the exact launch pair.
  const paths=map.querySelector('svg')
  for(const [r,period,offset] of [[144,16,70],[240,26,-150]]){
    const ring=document.createElementNS(paths.namespaceURI,'g')
    ring.setAttribute('class','trail')
    ring.style.cssText='--period:'+period+'s;--start:'+offset+'deg'
    for(let i=0;i<8;i++){
      const s=document.createElementNS(paths.namespaceURI,'circle')
      s.setAttribute('r',r)
      s.setAttribute('pathLength','360')
      s.setAttribute('stroke-dasharray','4.2 355.8')
      s.setAttribute('stroke-dashoffset',offset<0?4*i-28:32-4*i)
      s.setAttribute('opacity',(i+1)/9)
      ring.append(s)
    }
    const glint=document.createElementNS(paths.namespaceURI,'path')
    glint.setAttribute('d','M0 -9 Q1 -1 9 0 Q1 1 0 9 Q-1 1 -9 0 Q-1 -1 0 -9Z')
    glint.setAttribute('transform','translate('+r+' 0)')
    ring.append(glint)
    paths.append(ring)
  }
  const pop=el=>{
    if(!reduced.matches)el.animate([{scale:'.93'},{scale:'1.06',offset:.55},{scale:'1'}],{duration:440,easing:'ease-out'})
  }
  function metadata(){
    const name=value('name'),symbol=value('symbol')
    if(!name||!symbol||bytes(name)>32||bytes(symbol)>13)throw Error('Enter a name up to 32 bytes and a ticker up to 13 bytes.')
    if(!/^[A-Z0-9]+$/.test(symbol))throw Error('Use letters and numbers for the ticker.')
    const data={name,symbol,description:value('description')}
    for(const key of ['website','twitter','telegram']){
      const link=value(key)
      if(!link)continue
      if(!field(key).validity.valid||!link.startsWith('https://'))throw Error('Use a full HTTPS address for each social link.')
      data[key]=link
    }
    const file=field('image').files[0]
    if(file&&(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2000000))throw Error('Choose a PNG, JPEG or WebP logo up to 2 MB.')
    return data
  }
  function preview(){
    const ticker=value('symbol')
    const wasText=!!$('#center-token strong').textContent
    field('name').closest('label').classList.toggle('complete',!!value('name')&&bytes(value('name'))<=32)
    field('symbol').closest('label').classList.toggle('complete',/^[A-Z0-9]{1,13}$/.test(ticker))
    $('#project-name').textContent=value('name')||'Your coin'
    $('#project-symbol').textContent='$'+(ticker||'TICKER')
    $('#quote').textContent=(ticker?'$'+ticker:'Your coin')+' / $MEMAQ'
    const photo=$('#center-token img')
    photo.hidden=!art
    if(art)photo.src=art
    else photo.removeAttribute('src')
    // Keep the full ticker in the label. Truncating it on the coin can suggest a different pair.
    $('#center-token strong').textContent=art?'':(ticker.length>4?ticker[0]:'$'+ticker)
    if(wasText!==!!$('#center-token strong').textContent)pop($('#center-token'))
  }
  function artwork(){
    if(art)URL.revokeObjectURL(art)
    const file=field('image').files[0]
    art=file&&file.size<=2000000&&['image/png','image/jpeg','image/webp'].includes(file.type)?URL.createObjectURL(file):null
    const img=$('.artwork img')
    img.hidden=!art
    if(art)img.src=art
    else img.removeAttribute('src')
    $('#remove-image').hidden=!file
    published='';storage(host&&art);preview()
    if(art)pop($('#center-token'))
  }
  field('image').onchange=artwork
  $('#remove-image').onclick=()=>{field('image').value='';artwork()}
  form.oninput=e=>{
    if(phase===0){
      published=''
      if(e.target===field('symbol'))e.target.value=e.target.value.replace(/^\$/,'').toUpperCase()
      preview()
    }
    if(!busy&&!prepared)result.textContent=''
  }
  let host=''
  function storage(enabled){
    upload=!!enabled
    $('#logo-hint').textContent=(upload?'':'Preview only · ')+'PNG, JPG or WebP up to 2 MB'
    $('#manual').hidden=upload
    $('#storage-note').textContent=upload?'Your logo and metadata become public on MEMAQ before signing, even if you cancel.':''
  }
  function go(n){
    if(busy||prepared)return
    try{
      if(n>0)metadata()
      if(n===1&&upload&&!field('image').files[0])throw Error('Choose a logo before continuing.')
    }catch(e){
      result.textContent=e.message
      result.scrollIntoView({block:'nearest'})
      return
    }
    const direction=n-phase
    phase=n
    $$('.phase').forEach((el,i)=>el.hidden=i!==n)
    $$('[data-phase]').forEach((el,i)=>{
      el.disabled=i>n
      el.classList.toggle('done',i<n)
      el.setAttribute('aria-current',i===n?'step':'false')
    })
    result.textContent=''
    submit.textContent=n?'Launch with $MEMAQ ↗':'Review pair →'
    back.hidden=!n
    if(n===1)checkOptions()
    else {quoteVersion++;eligible=null;submit.disabled=false}
    if(!reduced.matches&&direction){
      const next=form.querySelector('.phase:not([hidden])')
      next.animate([{opacity:.3,transform:'translateX('+direction*22+'px)'},{opacity:1,transform:'none'}],{duration:415,easing:'cubic-bezier(.16,.76,.18,1)'})
      pop($('#center-token'))
    }
    if(!$('#launch').hidden)window.scrollTo(0,0)
  }
  $$('[data-phase]').forEach((b,i)=>b.onclick=()=>go(i))
  back.onclick=()=>go(phase-1)
  function open(){
    if(location.hash!=='#/launch')location.hash='/launch'
    else window.scrollTo(0,0)
  }
  window.LaunchProject={open}
  $$('[data-launch]').forEach(b=>b.onclick=()=>open())
  go(0)
  async function initializeStorage(){
    const {api}=await (await registry).settings()
    if(!api)return storage(false)
    const response=await fetch(api+'/api/capabilities',{credentials:'omit',signal:AbortSignal.timeout(5000)})
    if(response.ok&&(await response.json()).upload===true)host=api
    storage(host&&art)
  }
  const ready=initializeStorage().catch(()=>storage(false))
  submit.disabled=true
  ready.finally(()=>{if(!phase)submit.disabled=false})
  $('#download').onclick=()=>{
    try{
      if(!uriOK(value('art')))throw Error('Enter a public logo URL first.')
      const data={...metadata(),image:value('art'),showName:true}
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
      a.download='metadata.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
    }catch(e){result.textContent=e.message}
  }
  another.onclick=()=>{
    $$('#manual input,#download').forEach(el=>el.disabled=false)
    eligible=null;quoteVersion++
    prepared=false;form.reset();artwork()
    another.hidden=true;submit.disabled=false;submit.hidden=false
    go(0)
  }
  async function connect(){
    if(GodWallet.address)return GodWallet.address
    const dialog=$('#wallet-dialog')
    const closed=new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}))
    $('#wallet-button').click()
    await closed
    return GodWallet.address
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if(busy||prepared||submit.disabled)return
    if(!phase){go(1);return}
    if(!upload&&(!uriOK(value('uri'))||bytes(value('uri'))>200)){result.textContent='Enter the public metadata URI, up to 200 bytes.';field('uri').focus();return}
    const cfg=eligible
    if(!cfg?.ca||!cfg.api){result.textContent='Check the $MEMAQ pair before launching.';return}
    let sent=false,confirmed=false,tx
    busy=true;submit.disabled=true
    const route=location.hash
    let interrupted=false
    const interrupt=()=>{interrupted=true}
    window.addEventListener('hashchange',interrupt)
    function assertActive(){
      if(interrupted||location.hash!==route||$('#launch').hidden)throw Error('Launch interrupted.')
    }
    try{
      const data=metadata()
      const {name,symbol}=data
      form.inert=true
      result.textContent='Verifying the $MEMAQ pair…'
      await assertQuote(cfg)
      assertActive()
      result.textContent='Connecting wallet…'
      const address=await connect()
      assertActive()
      if(!address){result.textContent='Connect a wallet to launch.';return}
      let uri=upload?published:value('uri')
      if(upload&&!uri){
        if(host!==cfg.api)throw Error('Launch registry changed. Reload to review your upload settings.')
        const file=field('image').files[0]
        if(!file)throw Error('Go back and choose a logo.')
        result.textContent='Publishing metadata…'
        const payload=new FormData()
        for(const [k,v] of Object.entries({...data,image:file}))payload.append(k,v)
        const response=await fetch(host+'/api/metadata',{method:'POST',body:payload,
          credentials:'omit',redirect:'error',signal:AbortSignal.timeout(25000)})
        const resultData=await response.json()
        if(!response.ok)throw Error(resultData.error||'Upload unavailable.')
        if(!resultData.uri?.startsWith(host+'/api/media/'))throw Error('Unexpected metadata address.')
        published=uri=resultData.uri
      }
      assertActive()
      if(!uriOK(uri)||bytes(uri)>200)throw Error('Enter a valid metadata URI.')
      result.textContent='Checking the token creation transaction on Solana…'
      const {prepare}=await pump()
      tx=await prepare({address,name,symbol,uri,quoteMint:cfg.ca})
      if(tx.quoteMint!==cfg.ca)throw Error('Unexpected trading pair. Signing cancelled.')
      assertActive()
      if(GodWallet.address!==address)throw Error('Wallet changed. Please try again.')
      submit.textContent='Waiting for wallet…'
      result.textContent='$'+symbol+' / $MEMAQ · MEMAQ service fee 0 SOL · Network fee '+tx.fee+' SOL'+(tx.cost==null?'':' · Estimated total '+tx.cost.toFixed(9)+' SOL')
      const feed=await historyModule
      const target=await feed.beginLaunch(tx.mint).catch(()=>{throw Error('The registry could not reserve this launch. Try again before signing.')})
      if(target?.ca!==cfg.ca||target.api!==cfg.api)throw Error('The launch registry changed. Review the pair again.')
      assertActive()
      const signature=await tx.send(async t=>{
        await assertQuote(cfg)
        assertActive()
        if(GodWallet.address!==address)throw Error('Wallet changed. Please try again.')
        const signed=await GodWallet.sign(t,address)
        await assertQuote(cfg)
        assertActive()
        if(GodWallet.address!==address)throw Error('Wallet changed. Please try again.')
        return signed
      },signature=>{
        sent=true
        feed.queueLaunch(target,tx.mint,signature).catch(()=>{})
        submit.textContent='Confirming on Solana…'
        result.innerHTML='<a target="_blank" rel="noopener" href="https://solscan.io/tx/'+encodeURIComponent(signature)+'">View transaction ↗</a>'
      })
      confirmed=true
      result.insertAdjacentHTML('afterbegin','Token created. <a target="_blank" rel="noopener" href="https://pump.fun/coin/'+tx.mint+'">Open on pump.fun ↗</a> · ')
      const item={id:tx.mint,signature,launchMint:tx.mint,quoteMint:tx.quoteMint,name:data.name,ticker:data.symbol,thesis:data.description,tokens:[{t:data.symbol,mint:tx.mint,m:1}]}
      // Store a small local copy only after confirmation. A missing logo never blocks saving.
      if(art)try{
        const image=$('.artwork img')
        const canvas=document.createElement('canvas')
        canvas.width=canvas.height=192
        const side=Math.min(image.naturalWidth,image.naturalHeight)
        if(side){
          canvas.getContext('2d').drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,192,192)
          item.thumbnail=canvas.toDataURL('image/webp',.8)
        }
      }catch{}
      const sync=feed.saveLaunch(item,target)
      saved.unshift(item)
      let stored=persist()
      if(!stored&&item.thumbnail){delete item.thumbnail;stored=persist()}
      observeMarket(item)
      result.append(document.createElement('br'))
      const link=document.createElement('a')
      link.href='#/index/'+item.id;link.textContent=stored?'Open saved index →':'Open session-only index →'
      const pairing=document.createElement('a')
      pairing.href='./?pair='+tx.mint+'#launches'
      pairing.textContent='View your launch →'
      result.append(link,document.createElement('br'),pairing)
      const progress=document.createElement('span')
      progress.textContent='Saving to the public launch feed…'
      result.append(document.createElement('br'),progress)
      sync.then(async ok=>{
        progress.textContent=ok?'Saved to the public launch feed.':'Feed verification pending. Keep your transaction link.'
        if(!ok)return
        const {request}=await registry
        const {enrollment}=await request(target,'rewards',{token:tx.mint})
        if(!enrollment)return
        progress.append(' Verified launch #'+enrollment.ordinal+'.')
        if(enrollment.eligible)progress.append(' Market cap sets your fee weight for future funded rounds.')
        if(enrollment.sponsorReview)progress.append(' Eligible for sponsor review. A refund requires approval.')
        if(enrollment.eligible||enrollment.sponsorReview){
          const rewards=document.createElement('a')
          rewards.href='rewards.html?token='+tx.mint
          rewards.textContent='Check receipts →'
          progress.append(' ',rewards)
        }
      }).catch(()=>{})
      const notice=document.createElement('span')
      result.append(document.createElement('br'),notice)
      afterLaunch(cfg,tx.mint,notice)
    }catch(err){
      if(confirmed)result.append(' Token confirmed. The local index could not be saved.')
      else if(sent)result.prepend(err.message+' ')
      else result.textContent=(err.code===4001?'Signature declined.':err.message||'Launch failed.')+(tx?' Check the mint before retrying: '+tx.mint:'')
    }finally{
      window.removeEventListener('hashchange',interrupt)
      prepared=sent
      if(sent){
        submit.hidden=true;back.hidden=true
        $$('[data-phase],#manual input,#download').forEach(el=>el.disabled=true)
      }
      another.hidden=!sent
      busy=false
      form.inert=false
      submit.textContent='Launch with $MEMAQ ↗'
      submit.disabled=sent||!eligible
    }
  }
})()
