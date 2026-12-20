'use strict'
;(()=>{
  const form=$('#issue'), result=$('#launch-result')
  const submit=$('#submit-launch'),another=$('#new-launch'),back=$('#phase-back')
  const field=k=>form.elements.namedItem(k),value=k=>field(k).value.trim()
  const bytes=s=>new TextEncoder().encode(s).length
  const uriOK=s=>/^(https:\/\/[^/\s]+\/[^\s]+|ipfs:\/\/[A-Za-z0-9]+(?:\/[^\s]*)?)$/.test(s)
  let phase=0,art,prepared=false,upload=false,published='',busy=false
  let members=[],options=[],suggestions=[],revision=0,timer
  const query=$('#asset-query')
  const quote=$('#quote'),custom=quote.querySelector('[value=memaq]')
  const quoteNote=$('#quote-note'),quoteLink=$('#quote-mint')
  const registry=import('./registry.mjs?v=9')
  const historyModule=import('./history.mjs?v=9')
  let eligible=null,quoteVersion=0
  registry.then(async({settings,followMint})=>{
    let prior
    followMint((await settings()).api,mint=>{
      if((prior!==undefined&&prior!==mint)||(eligible&&eligible.ca!==mint)){
        eligible=null
        custom.disabled=true
        quoteVersion++
        if(!busy&&!prepared)checkOptions()
      }
      prior=mint
    })
  }).catch(()=>{})
  function quoteDetails(){
    if(!eligible)return
    const memaq=quote.value==='memaq'
    quoteLink.hidden=!memaq
    quoteNote.textContent=memaq
      ? 'Native Pump pair. Creator fees accrue in $MEMAQ. '+(eligible.api?'The public mint is submitted for listing after confirmation.':'The pair check is saved in this browser.')
      : 'This launch trades against SOL. A separate funded pool is needed to join MEMAQ.'
  }
  quote.onchange=quoteDetails
  async function checkOptions(){
    const version=++quoteVersion
    const wasSelected=quote.value==='memaq'
    eligible=null
    custom.disabled=true
    quoteLink.hidden=true
    quoteNote.textContent='Checking $MEMAQ availability…'
    try{
      const cfg=await (await registry).config()
      if(version!==quoteVersion)return
      if(!cfg.ca){
        quoteNote.textContent='SOL launches are available. The official $MEMAQ mint is pending.'
        return
      }
      const {checkQuote}=await import('./pump-bundle.js?v=7')
      const info=await checkQuote(cfg.ca)
      if(version!==quoteVersion||busy||prepared)return
      if(!info.ready||info.mint!==cfg.ca)throw Error()
      eligible=cfg
      custom.disabled=false
      quoteLink.href='https://solscan.io/token/'+cfg.ca
      quoteLink.textContent='$MEMAQ · '+cfg.ca+' ↗'
      quoteDetails()
    }catch{
      if(version===quoteVersion)quoteNote.textContent='Pump eligibility could not be verified. $MEMAQ launches are disabled.'
    }finally{
      if(version===quoteVersion&&wasSelected&&!eligible)quoteNote.textContent+=' Select SOL explicitly to change your pair.'
    }
  }
  async function assertQuote(cfg){
    if(!cfg){
      if(quote.value!=='sol')throw Error('Choose a supported trading pair.')
      return
    }
    const current=await (await registry).config()
    if(quote.value!=='memaq'||current.ca!==cfg.ca||current.api!==cfg.api)
      throw Error('Pair settings changed. Reload and review the quote mint.')
  }
  async function afterLaunch(cfg,token,notice){
    notice.textContent='Checking the new Pump pair…'
    try{
      const {config,checkPair}=await registry
      const now=await config()
      if(now.ca!==cfg.ca||now.api!==cfg.api)throw Error()
      const checked=await checkPair(cfg,token,true)
      if(!checked.pump)throw Error()
      notice.textContent=checked.registered?'Pump launch registered with MEMAQ.':
        checked.stored?'Pump pair verified and saved in this browser.':'Pump pair verified for this session.'
    }catch{
      notice.textContent='Token confirmed. Pair check pending. Use the link above to verify it without relaunching.'
    }
  }
  const addressLabel=m=>m.slice(0,6)+'…'+m.slice(-6)
  const catMints=['7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr','MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5','WENWENvqqNya429ubCdR81ZmD69brwQaaBYY6p3LCpk']
  const examples=[
    {symbol:'PNUT',mint:'2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump'},
    {symbol:'MOODENG',mint:'ED5nyyWEzpPPiWimP8vYm7sD7TD3LAt3Q3gRTWHzPJBY'},
    {symbol:'CHILLGUY',mint:'Df6yfrKC8kZE3KNkrHERKzAetSxbrWeniQfyJY4Jpump'},
    {symbol:'PIPPIN',mint:'Dfh5DzRgSvvCFDoYc2ciTkMrbDfRKybA4SoFbPmApump'},
    {symbol:'BONK',mint:'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'}
  ]
  const list=fetch('tokens/coins.json').then(r=>r.ok?r.json():[]).catch(()=>[])
  const icons=new Map(examples.map(v=>[v.mint,(v.symbol==='BONK'?'tokens/':'icons/')+v.symbol.toLowerCase()+'.webp']))
  list.then(rows=>rows.forEach(v=>{
    if(/^(icons|tokens)\/[a-z0-9-]+\.webp$/.test(v.icon))icons.set(v.mint,v.icon)
  }))
  const map=$('.map')
  // The short arc and the bright leading dot orbit at different speeds from the coins.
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
    $('#project-name').textContent=value('name')||'Your token'
    $('#project-symbol').textContent='$'+(ticker||'TICKER')
    const photo=$('#center-token img')
    photo.hidden=!!ticker&&!art
    photo.classList.toggle('photo',!!art)
    if(photo.getAttribute('src')!==(art||'avatar.png?v=3'))photo.src=art||'avatar.png?v=3'
    $('#center-token strong').textContent=art||!ticker?'':'$'+ticker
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
    if(e.target===query)return
    if(phase===0){
      published=''
      if(e.target===field('symbol'))e.target.value=e.target.value.replace(/^\$/,'').toUpperCase()
      preview()
    }
    if(!busy&&!prepared)result.textContent=''
  }
  function icon(container,v){
    const local=icons.get(v.mint)
    if(!local&&!v.icon?.startsWith('https://static.datapi.jup.ag/'))return
    const img=new Image()
    img.alt='';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove()
    img.src=local||v.icon;container.prepend(img)
  }
  function orbit(){
    const group=$('#satellite-tokens')
    const example=phase===0&&!members.length
    const changedMode=map.classList.contains('example')!==example
    map.classList.toggle('example',example)
    $('#preview-caption').textContent=example?'Sample coins':members.length+' of 5 selected'
    const stagger=changedMode||!group.childElementCount
    for(let i=0;i<5;i++){
      const angle=i*Math.PI*2/5-Math.PI/2,x=195*Math.cos(angle),y=195*Math.sin(angle)
      const v=example?examples[i]:members[i],old=group.children[i]
      // Keep unchanged slots mounted, so the other four don't flash on selection.
      if(old&&!changedMode&&old.dataset.mint===(v?.mint||''))continue
      const moon=document.createElement(example?'span':'button')
      moon.dataset.mint=v?.mint||''
      if(example){
        moon.setAttribute('role','img')
        moon.setAttribute('aria-label',v.symbol)
      }else{
        moon.type='button'
        moon.setAttribute('aria-label',v?'Find '+v.symbol+' in the token list':'Choose index tokens')
        moon.onclick=()=>{
          if(phase!==1)go(1)
          if(phase!==1)return
          query.value=v?.mint||''
          clearTimeout(timer)
          search()
          query.focus()
        }
      }
      moon.className='moon'
      moon.style.cssText='left:'+(50+x/5)+'%;top:'+(50+y/5)+'%;--delay:'+(stagger?i*60:0)+'ms'
      if(v){
        moon.classList.add('filled')
        moon.title=v.symbol+' · '+v.mint
        const text=document.createElement('span')
        text.textContent=v.symbol.slice(0,8);moon.append(text);icon(moon,v)
      }else moon.textContent='＋'
      if(old)old.replaceWith(moon)
      else group.append(moon)
    }
  }
  const dollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2})
  const capText=v=>Number.isFinite(v.cap)&&v.cap>0?dollars.format(v.cap):'Cap unavailable'
  function showChoices(){
    const box=$('#asset-options')
    const active=document.activeElement
    const focusMint=box.contains(active)?active.title:''
    const scrollTop=box.scrollTop
    box.replaceChildren()
    for(const v of options){
      const chosen=members.some(o=>o.mint===v.mint)
      const btn=document.createElement('button')
      btn.type='button';btn.className='asset-option'
      btn.disabled=!chosen&&members.length>=5
      btn.title=v.mint
      btn.setAttribute('aria-pressed',chosen)
      btn.innerHTML='<span><b>'+esc(v.symbol)+'</b> '+esc(v.name)+'<small>'+addressLabel(v.mint)+' · '+capText(v)+' · 1×</small></span>'+symbol(chosen?'check':'plus')
      icon(btn,v)
      btn.onclick=()=>{
        if(chosen)members=members.filter(o=>o.mint!==v.mint)
        else if(members.length<5)members.push(v)
        sync()
      }
      box.append(btn)
      if(v.mint===focusMint)btn.focus({preventScroll:true})
    }
    if(!options.length)box.textContent='No results. Try a mint address.'
    box.scrollTop=scrollTop
  }
  function renderMembers(){
    const picked=$('#members')
    const before=new Set([...picked.children].map(el=>el.dataset.mint))
    picked.replaceChildren()
    $('#amount').textContent=members.length+' of 5'
    for(const v of members){
      const b=document.createElement('button')
      b.type='button'
      b.dataset.mint=v.mint
      if(!before.has(v.mint))b.classList.add('fresh')
      b.title=v.mint
      b.setAttribute('aria-label','Remove '+v.symbol+', '+capText(v)+', starting multiplier 1×')
      b.textContent='$'+v.symbol+' · '+capText(v)+' · 1×  ✕'
      b.onclick=()=>{members=members.filter(o=>o.mint!==v.mint);sync()}
      icon(b,v)
      picked.append(b)
    }
  }
  function sync(){
    if(prepared||busy)return
    renderMembers()
    result.textContent=''
    showChoices();orbit()
  }
  async function search(){
    const req=++revision
    $('#asset-options').textContent='Searching…'
    try{
      const rows=await list
      if(req!==revision)return
      const input=query.value.trim().replace(/^\$/,'')
      const term=input.toLowerCase()
      const exact=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(input)
      const matches=rows.filter(c=>exact?c.mint===input:
        !term||[c.symbol,c.name,c.mint].some(t=>t.toLowerCase().includes(term)))
      if(matches.length){
        options=matches
        suggestions=rows.filter(v=>catMints.includes(v.mint))
        $('#cats').hidden=suggestions.length!==3
        showChoices()
      }
      const data=await Market.request('assets?'+new URLSearchParams({q:query.value}))
      if(req!==revision)return
      const merged=new Map(matches.map(c=>[c.mint,c]))
      for(const item of data.items){
        const last=merged.get(item.mint)
        if(!last||item.updated>last.updated)merged.set(item.mint,item)
      }
      options=[...merged.values()]
      if(!query.value)suggestions=options.filter(v=>catMints.includes(v.mint))
      $('#cats').hidden=suggestions.length!==3
      showChoices()
      if(data.offline)$('#asset-options').append('Showing cached matches.')
    }catch{
      if(req===revision)$('#asset-options').textContent='Search unavailable. Check your connection and try again.'
    }
  }
  query.oninput=()=>{revision++;clearTimeout(timer);timer=setTimeout(search,350)}
  query.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();clearTimeout(timer);search()}}
  $('#cats').onclick=()=>{members=suggestions.slice();sync()}
  let host=''
  function storage(enabled){
    upload=!!enabled
    $('#logo-hint').textContent=(upload?'':'Preview only · ')+'PNG, JPG or WebP up to 2 MB'
    $('#manual').hidden=upload
    $('#storage-note').textContent=(upload?'Your logo and metadata will be public on the MEMAQ server before signing, even if you cancel. ':'')+'Your token launches on pump.fun. Your personal index stays in this browser. A listing alone pays no rewards.'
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
    orbit()
    $$('.phase').forEach((el,i)=>el.hidden=i!==n)
    $$('[data-phase]').forEach((el,i)=>{
      el.disabled=i>n
      el.classList.toggle('done',i<n)
      el.setAttribute('aria-current',i===n?'step':'false')
    })
    result.textContent=''
    submit.textContent=n?'Launch ↗':'Choose tokens →'
    back.hidden=!n
    if(n===1){
      if(!eligible)checkOptions()
      query.value=''
      search()
      for(const member of members){
        if(Number.isFinite(member.cap)&&member.cap>0)continue
        Market.request('assets?'+new URLSearchParams({q:member.mint})).then(({items})=>{
          const quote=items.find(v=>v.mint===member.mint)
          if(!members.includes(member)||!Number.isFinite(quote?.cap)||busy||prepared)return
          Object.assign(member,{cap:quote.cap,updated:quote.updated})
          renderMembers()
        }).catch(()=>{})
      }
    }
    else {clearTimeout(timer);revision++}
    if(!reduced.matches&&direction){
      const next=form.querySelector('.phase:not([hidden])')
      next.animate([{opacity:.3,transform:'translateX('+direction*22+'px)'},{opacity:1,transform:'none'}],{duration:415,easing:'cubic-bezier(.16,.76,.18,1)'})
      pop($('#center-token'))
    }
    if(!$('#launch').hidden)window.scrollTo(0,0)
  }
  $$('[data-phase]').forEach((b,i)=>b.onclick=()=>go(i))
  back.onclick=()=>go(phase-1)
  function open(list){
    if(list&&!busy&&!prepared){members=list.slice(0,5);sync();go(0)}
    if(location.hash!=='#/launch')location.hash='/launch'
    else window.scrollTo(0,0)
  }
  window.LaunchProject={open}
  $$('[data-launch]').forEach(b=>b.onclick=()=>open())
  $('#cats').hidden=true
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
  ready.finally(()=>submit.disabled=false)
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
    $$('#manual input,#download,#cats,#asset-query,#quote').forEach(el=>el.disabled=false)
    eligible=null;custom.disabled=true;quoteVersion++
    prepared=false;form.reset();artwork();members=[];sync()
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
    if(!members.length){result.textContent='Select at least one token for your index.';return}
    const index=members.map(v=>({t:v.symbol,mint:v.mint,m:1}))
    const cfg=quote.value==='memaq'?eligible:null
    if(quote.value!=='sol'&&!cfg){result.textContent='This quote is unavailable. Review the trading pair.';return}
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
      await assertQuote(cfg)
      assertActive()
      result.textContent='Connecting wallet…'
      const address=await connect()
      assertActive()
      if(!address){result.textContent='Connect a wallet to launch.';return}
      let uri=upload?published:value('uri')
      if(upload&&!uri){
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
      const {prepare}=await import('./pump-bundle.js?v=7')
      tx=await prepare({address,name,symbol,uri,...(cfg?{quoteMint:cfg.ca}:{})})
      if(tx.quoteMint!==(cfg?.ca??null))throw Error('Unexpected trading pair. Signing cancelled.')
      assertActive()
      if(GodWallet.address!==address)throw Error('Wallet changed. Please try again.')
      submit.textContent='Waiting for wallet…'
      result.textContent='$'+symbol+' / '+(cfg?'$MEMAQ':'SOL')+' · MEMAQ service fee: 0 SOL · Network fee: '+tx.fee+' SOL'+(tx.cost==null?'':' · Estimated total: '+tx.cost.toFixed(9)+' SOL')
      const feed=await historyModule
      const target=await feed.beginLaunch(tx.mint).catch(()=>{throw Error('The registry could not reserve this launch. Try again before signing.')})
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
        if(target)feed.queueLaunch(target,tx.mint,signature).catch(()=>{})
        submit.textContent='Confirming on Solana…'
        result.innerHTML='<a target="_blank" rel="noopener" href="https://solscan.io/tx/'+encodeURIComponent(signature)+'">View transaction ↗</a>'
      })
      confirmed=true
      result.insertAdjacentHTML('afterbegin','Token created. <a target="_blank" rel="noopener" href="https://pump.fun/coin/'+tx.mint+'">Open on pump.fun ↗</a> · ')
      const item={id:tx.mint,signature:target?signature:null,launchMint:tx.mint,quoteMint:tx.quoteMint,name:data.name,ticker:data.symbol,thesis:data.description,tokens:index}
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
      pairing.href='./?pair='+tx.mint+'#pairs'
      pairing.textContent='Check $MEMAQ pair →'
      result.append(link,document.createElement('br'),pairing)
      if(target){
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
          if(enrollment.eligible)progress.append(' Base weight 1× for future funded rounds.')
          if(enrollment.sponsorReview)progress.append(' Eligible for sponsor review. A refund requires approval.')
          if(enrollment.eligible||enrollment.sponsorReview){
            const rewards=document.createElement('a')
            rewards.href='rewards.html?token='+tx.mint
            rewards.textContent='Check receipts →'
            progress.append(' ',rewards)
          }
        }).catch(()=>{})
      }
      if(cfg){
        const notice=document.createElement('span')
        result.append(document.createElement('br'),notice)
        afterLaunch(cfg,tx.mint,notice)
      }
    }catch(err){
      if(confirmed)result.append(' Token confirmed. The local index could not be saved.')
      else if(sent)result.prepend(err.message+' ')
      else result.textContent=(err.code===4001?'Signature declined.':err.message||'Launch failed.')+(tx?' Check the mint before retrying: '+tx.mint:'')
    }finally{
      window.removeEventListener('hashchange',interrupt)
      prepared=sent
      if(sent){
        submit.hidden=true;back.hidden=true
        $$('[data-phase],.moon,#manual input,#download,#quote,#cats,#asset-query,#members button,.asset-option').forEach(el=>el.disabled=true)
      }
      another.hidden=!sent
      busy=false
      form.inert=false
      submit.textContent='Launch ↗'
      submit.disabled=sent
    }
  }
})()
