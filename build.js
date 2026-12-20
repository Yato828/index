/* A saved index starts at 1×. Scenario values never change that baseline. */
const Composer = (() => {
  const routeKey = 'index:build:draft'
  const form = $('#draft')
  const name = $('#index-name')
  const ticker = $('#index-ticker')
  const note = $('#thesis')
  const stage = $('#build-stage')
  const eq = $('#calculation')
  const title = $('#sheetTitle')
  const active = () => !$('#builder').hidden
  const sample = () => ({
    name:'Cat Season', ticker:'CATS', thesis:'One index for the next wave of cat memes on Solana',
    tokens:[
      {t:'POPCAT',m:2,mint:'7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr'},
      {t:'MEW',m:2,mint:'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5'},
      {t:'WEN',m:2,mint:'WENWENvqqNya429ubCdR81ZmD69brwQaaBYY6p3LCpk'}
    ]
  })
  const empty = () => ({name:'',ticker:'',thesis:'',tokens:[]})
  let draft = sample()
  try {
    const v=JSON.parse(sessionStorage.getItem(routeKey))
    if (v && ['name','ticker','thesis'].every(k=>typeof v[k]==='string') &&
        /^[A-Z0-9]{0,8}$/.test(v.ticker) && Array.isArray(v.tokens) && v.tokens.length<=5 &&
        v.tokens.every(t=>t && acceptable(t) && Number.isFinite(t.m) && t.m>=0) &&
        new Set(v.tokens.map(o=>o.mint||o.t)).size===v.tokens.length) draft=v
  } catch {}
  function remember() {
    try {sessionStorage.setItem(routeKey,JSON.stringify(draft))}catch{}
  }

  let incoming=''
  try{
    const data=JSON.parse(sessionStorage.getItem('memaq:add-coin'))
    sessionStorage.removeItem('memaq:add-coin')
    if(location.hash==='#/build'&&data&&acceptable(data)&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(data.mint)){
      if(!sessionStorage.getItem(routeKey))draft=empty()
      if(draft.tokens.some(v=>v.mint===data.mint))incoming='This coin is already in your index.'
      else if(draft.tokens.length===5)incoming='Your draft is full. Remove a coin before adding another.'
      else{
        draft.tokens.push({mint:data.mint,t:data.t,m:1})
        remember()
      }
    }
  }catch{}
  let model=draft,sim=true,sessionID='',raf=0,displayed=1
  const isForm=()=>model===draft
  const values=()=>model.tokens.map(v=>sim?v.m:1)
  const featured=fetch('tokens/coins.json').then(r=>r.ok?r.json():[]).catch(()=>[])
  const cards=new Map()
  const el=(tag,cls,text)=>{
    const node=document.createElement(tag)
    if(cls)node.className=cls
    if(text!=null)node.textContent=text
    return node
  }
  function rememberIcons(coins) {
    for(const coin of coins){
      if(coin.icon && !cards.has(coin.mint))cards.set(coin.mint,coin)
    }
  }
  function avatar(token) {
    const mark=el('span','asset-face',token.t.replace(/^\$/,'').slice(0,1).toUpperCase())
    mark.setAttribute('aria-hidden','true')
    function load(){
      const src=cards.get(token.mint)?.icon
      if(!src||!(/^(?:tokens|icons)\/[a-z0-9-]+\.webp$/.test(src) || src.startsWith('https://static.datapi.jup.ag/')))return
      const img=new Image()
      img.alt='';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove()
      img.src=src;mark.append(img)
    }
    if(cards.has(token.mint))load()
    else fetched.then(load)
    return mark
  }
  const fetched=featured.then(async coins=>{
    rememberIcons(coins)
    if(!window.Market&&document.readyState==='loading')await new Promise(done=>document.addEventListener('DOMContentLoaded',done,{once:true}))
    return window.Market?.snapshot
  }).then(data=>rememberIcons(data?.items||[]))

  stage.innerHTML=`
    <div class="sky-window">
      <div class="row sky-mode"><strong id="studio-name"></strong></div>
      <div class="sky-value"><span id="studio-value"></span><span id="studio-label"></span></div>
    </div>
    <div id="studio-rows"></div>`
  $('.sky-mode').append($('#mode'))
  stage.append($('#build-footer'))
  const rows=$('#studio-rows')
  const number=$('#studio-value')
  function sizeValue(n){
    const text=label(n)
    number.textContent=text
    number.style.setProperty('--digits',Math.max(3,text.length))
  }
  function countTo(target,animate){
    cancelAnimationFrame(raf)
    if(!animate || reduced.matches || displayed===target || target>1e7 || displayed>1e7){
      displayed=target;sizeValue(target);return
    }
    const from=displayed,start=performance.now()
    function tick(time){
      const progress=Math.min(1,Math.max(0,(time-start)/510))
      displayed=progress===1?target:from+(target-from)*(1-(1-progress)**4)
      sizeValue(progress===1?target:+displayed.toFixed(2))
      if(progress<1)raf=requestAnimationFrame(tick)
    }
    raf=requestAnimationFrame(tick)
  }
  function equation(nums,total){
    eq.replaceChildren()
    if(!nums.length)return
    nums.forEach((v,i)=>{
      if(i)eq.append(el('span','op','×'))
      eq.append(el('span','factor',v))
    })
    eq.append(el('span','op',Math.abs(parseFloat(label(total))-total)<1e-10?'=':'≈'),el('strong','total',label(total)))
  }
  function showValues(animate=true){
    const nums=values(),total=product(nums)
    const description=sim?'Calculated value':'Launch value'
    $('#studio-label').textContent=description
    $('#baseline').setAttribute('aria-pressed',!sim)
    $('#scenario').setAttribute('aria-pressed',sim)
    $('#build-footer').hidden=!nums.length
    $('#preview-edit').disabled=!nums.length
    let i=0
    for(const line of rows.querySelectorAll('.constituent')){
      const amount=nums[i++]
      const range=line.querySelector('input')
      range.value=amount
      range.setAttribute('aria-valuetext',label(amount))
      line.style.setProperty('--fill',100*amount/Number(range.max)+'%')
      line.querySelector('.multiple').textContent=label(amount)
    }
    if(!isForm())$$('#review .summary-value').forEach((out,i)=>out.textContent=label(nums[i]))
    equation(nums,total)
    countTo(total,animate)
    $('#announce').textContent=description+' '+label(total)
  }
  function fitText(){
    if(!active()||!isForm())return
    note.style.height='auto'
    note.style.height=(note.scrollHeight+2)+'px'
  }
  function updateText(){
    $('#studio-name').textContent=model.ticker?'$'+model.ticker:'Index'
    if(!isForm())return
    $('#length').textContent=draft.thesis.length+' / 140'
    $('#clear-draft').textContent=(!draft.tokens.length&&!draft.name&&!draft.ticker&&!draft.thesis)?'Load Cat Season':'Clear draft'
    $('.ticker-input').classList.toggle('long',draft.ticker.length>6)
    fitText()
  }
  function components(added){
    const fragment=document.createDocumentFragment()
    const max=Math.max(4,...model.tokens.map(o=>Math.ceil(o.m)))
    model.tokens.forEach((token,i)=>{
      const line=el('div','constituent')
      line.style.setProperty('--delay',i*56+'ms')
      if(i===added)line.classList.add('new-entry')
      const identity=el('button','asset-name')
      identity.type='button'
      identity.title=token.mint||token.t
      identity.setAttribute('aria-label','Edit multiplier for '+token.t)
      identity.append(avatar(token),el('strong','',token.t))
      const range=el('input','adjust')
      range.type='range';range.step='0.01';range.min='0';range.max=max
      range.setAttribute('aria-label',token.t+' market cap multiplier')
      range.oninput=()=>{
        token.m=Number(range.value)
        sim=true
        if(isForm())remember()
        showValues(false)
      }
      const bar=el('div','meter')
      bar.append(el('span','rail'),range)
      const editOne=el('button','multiple')
      editOne.type='button'
      editOne.setAttribute('aria-label','Enter exact multiplier for '+token.t)
      identity.onclick=editOne.onclick=()=>multipliers(i)
      line.append(el('span','position',String(i+1)),identity,bar,editOne)
      fragment.append(line)
    })
    if(!model.tokens.length){
      const add=el('button','first-token','Choose your first token')
      add.insertAdjacentHTML('afterbegin',symbol('plus'))
      add.onclick=picker
      fragment.append(add)
    }
    rows.replaceChildren(fragment)
  }
  function selection(){
    const picked=$('#chosen-tokens')
    picked.replaceChildren()
    for(const token of draft.tokens){
      const chip=el('button','token-chip')
      chip.type='button';chip.title=token.mint||token.t
      chip.append(avatar(token),el('span','',token.t))
      chip.insertAdjacentHTML('beforeend',symbol('cross'))
      chip.setAttribute('aria-label','Remove '+token.t)
      chip.onclick=()=>{
        draft.tokens=draft.tokens.filter(v=>v!==token)
        remember();refresh()
        $('.add-token')?.focus({preventScroll:true})
      }
      picked.append(chip)
    }
    if(draft.tokens.length<5) {
      const add=el('button','add-token')
      add.type='button'
      add.innerHTML=symbol('plus')+' Add token'
      add.onclick=picker
      picked.append(add)
    }
    $('#capacity').textContent=draft.tokens.length+' of 5'
  }
  function refresh(added=-1){
    $('#build-warning').textContent=''
    if(isForm()){
      name.value=draft.name;ticker.value=draft.ticker;note.value=draft.thesis
      selection()
    }else showSummary()
    updateText()
    components(added)
    showValues()
  }
  function picker(){
    if(draft.tokens.length>=5 || !isForm())return
    title.textContent='Add a token'
    area.innerHTML='<input class="field" type="search" id="token-query" aria-label="Search tokens" autocomplete="off" spellcheck="false" placeholder="Name, ticker or mint address"><div id="token-menu"></div>'
    const query=$('#token-query'),menu=$('#token-menu')
    let revision=0,timer
    async function filter(){
      const version=++revision
      const q=query.value.trim().replace(/^\$/,'')
      menu.textContent='Searching…'
      try{
        const main=(await featured).filter(v=>q.length>=32 ? v.mint===q :
          (v.symbol+' '+v.name).toLowerCase().includes(q.toLowerCase()))
        let result=main.length?{items:main}:await window.Market.catalog(q,0,'cap',-1)
        if(!result.items.length && q && revision===version)result=await window.Market.find(q,0,'cap',true)
        if(version!==revision||!query.isConnected)return
        rememberIcons(result.items)
        menu.replaceChildren()
        for(const coin of result.items){
          const row=el('button','choice')
          row.disabled=draft.tokens.some(v=>v.mint===coin.mint)
          row.title=coin.mint
          const info=el('span','choice-info')
          info.append(el('b','',coin.symbol),el('small','',coin.name+' · '+coin.mint.slice(0,5)+'…'+coin.mint.slice(-5)))
          row.append(avatar({mint:coin.mint,t:coin.symbol}),info)
          row.insertAdjacentHTML('beforeend',symbol(row.disabled?'check':'plus'))
          row.onclick=()=>{
            if(draft.tokens.length>=5)return
            draft.tokens.push({t:coin.symbol,mint:coin.mint,m:2})
            remember();dismiss();refresh(draft.tokens.length-1)
          }
          menu.append(row)
        }
        if(result.more || (q && main.length))menu.append(el('p','small','Enter the full mint address for an exact match.'))
        if(!result.items.length)menu.textContent='No matches. Try the full mint address.'
      }catch{if(version===revision)menu.textContent='Search unavailable. Please try again.'}
    }
    query.oninput=()=>{revision++;clearTimeout(timer);timer=setTimeout(filter,180)}
    sheet.addEventListener('close',()=>{revision++;clearTimeout(timer)},{once:true})
    filter();sheet.showModal();query.focus()
  }
  function fromMarket(coins){
    draft={...empty(),tokens:coins.slice(0,5).map(v=>({t:v.symbol,mint:v.mint,m:2}))}
    remember();go('#/build')
  }
  function multipliers(i=-1) {
    if(!model.tokens.length)return
    title.textContent='Edit multipliers'
    edit(model.tokens,nums=>{
      model.tokens.forEach((o,index)=>o.m=nums[index])
      if(isForm())remember()
      sim=true
      dismiss()
      const max=Math.max(4,...nums.map(Math.ceil))
      rows.querySelectorAll('.adjust').forEach(input=>input.max=max)
      showValues(false)
    })
    sheet.showModal()
    if(i>=0){const field=$$('.step input')[i];field.focus();field.select()}
  }
  function showSummary(){
    const launched=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(model.launchMint||'')
    const review=$('#review')
    review.innerHTML='<p class="byline">'+(launched?'Local index':sessionID===model.id?'Saved for this session':'My indices')+
      (model.ticker?' &nbsp; / &nbsp; $'+esc(model.ticker):'')+'</p><h1 id="saved-title">'+esc(model.name)+'</h1>'+
      (model.thesis?'<p class="story">'+esc(model.thesis)+'</p>':'')+
      '<div id="saved-tokens"></div><div id="market-reading" role="status"></div>'+
      '<p class="note">'+(launched?'<a href="https://pump.fun/coin/'+model.launchMint+'" target="_blank" rel="noopener">View launched token ↗</a> · <a href="./?pair='+model.launchMint+'#pairs">View verified pairs →</a>':'Saved in this browser. Remix the index to save a new scenario.')+'</p>'+
      '<div class="ctas"><button id="approve" class="primary">Remix index</button><button id="back-edit" class="quiet">My indices</button></div>'
    for(const token of model.tokens){
      const line=el('div','row lined')
      line.append(avatar(token),el('strong','',token.t))
      if(token.mint)line.append(el('span','mint-id',token.mint.slice(0,5)+'…'+token.mint.slice(-4)))
      line.append(el('span','summary-value'))
      $('#saved-tokens').append(line)
    }
    observeMarket(saved.find(o=>o.id===model.id),$('#market-reading'))
    $('#approve').onclick=remix
    $('#back-edit').onclick=()=>openPanel('saved')
  }
  function create(){
    if(!isForm() || !model.tokens.length || !model.name.trim() || !model.ticker)return
    const item={id:Date.now().toString(36),name:model.name.trim(),ticker:model.ticker,thesis:model.thesis.trim(),
      tokens:model.tokens.map(({t,mint})=>({t,mint,m:1})),scenario:model.tokens.map(o=>o.m)}
    saved.unshift(item)
    if(!persist())sessionID=item.id
    observeMarket(item)
    draft=empty();remember()
    location.replace('#/index/'+item.id)
  }
  function loadItem(item){
    model={id:item.id,launchMint:item.launchMint,name:item.name,ticker:typeof item.ticker==='string'?item.ticker:'',thesis:typeof item.thesis==='string'?item.thesis:'',
      tokens:item.tokens.map((o,i)=>{
        const m=item.scenario?.[i]
        return {t:o.t,mint:o.mint,m:Number.isFinite(m)&&m>=0?m:o.m}
      })}
  }
  function remix(){
    draft={...model,tokens:copy(model.tokens)}
    remember();go('#/build')
  }
  function go(hash){
    if(location.hash===hash)navigate()
    else location.hash=hash
  }
  function navigate(){
    if(sheet.open)dismiss()
    const hash=location.hash
    const record=hash.startsWith('#/index/')&&saved.find(v=>v.id===hash.slice(8))
    const launch=hash==='#/build'||!!record
    if(hash==='#/review'){location.replace('#/build');return}
    cancelAnimationFrame(raf)
    const issue=hash==='#/launch',docs=hash==='#/docs'
    $('#docs').hidden=!docs
    $('nav a[href="#/docs"]').setAttribute('aria-current',docs?'page':'false')
    $('nav a[href="#/build"]').setAttribute('aria-current',launch?'page':'false')
    $('#launch').hidden=!issue
    $$('[data-launch]').forEach(el=>el.setAttribute('aria-current',issue?'page':'false'))
    $('#builder').hidden=!launch
    if(launch){
      if(record)loadItem(record);else model=draft
      sim=isForm()
      form.hidden=!isForm();$('#review').hidden=isForm()
      $('.build-copy').setAttribute('aria-labelledby',isForm()?'build-title':'saved-title')
      refresh()
    }
    window.scrollTo(0,0)
  }
  function openSaved(item){
    if(item.id)go('#/index/'+item.id)
    else {loadItem(item);remix()}
  }
  function inputs(){
    ticker.value=ticker.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8)
    Object.assign(draft,{name:name.value,ticker:ticker.value,thesis:note.value})
    $('#build-warning').textContent=''
    remember();updateText()
  }
  form.oninput=inputs
  form.onsubmit=e=>{
    e.preventDefault();inputs()
    const error=$('#build-warning')
    if(!draft.name.trim()){error.textContent='Enter an index name';name.focus();return}
    if(!draft.ticker){error.textContent='Enter a ticker';ticker.focus();return}
    if(!draft.tokens.length){error.textContent='Choose at least one token';return}
    create()
  }
  $('#clear-draft').onclick=()=>{
    draft=$('#clear-draft').textContent==='Load Cat Season'?sample():empty()
    model=draft;sim=true;remember();refresh()
  }
  $('#preview-edit').onclick=()=>multipliers()
  $('#baseline').onclick=()=>{sim=false;showValues(false)}
  $('#scenario').onclick=()=>{sim=true;showValues(false)}
  window.addEventListener('resize',fitText)
  window.addEventListener('hashchange',navigate)
  reduced.addEventListener('change',()=>{if(active())showValues(false)})
  if(location.hash && location.hash!=='#/')navigate()
  if(incoming)$('#build-warning').textContent=incoming
  return {active,fromMarket,openSaved,build:()=>go('#/build'),values}
})()
