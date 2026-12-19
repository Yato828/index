/* A saved index starts at 1×.
   Hypothetical multipliers are separate, so editing them cannot change launch values. */
const Composer = (() => {
  const routeKey = 'index:build:draft'
  const all = IndexMotion.layout(5)
  const order = [0,2,3,4,1]
  const stage = $('#build-stage')
  const graph = $('#build-canvas')
  const c = graph.getContext('2d')
  const form = $('#draft')
  const name = $('#index-name')
  const ticker = $('#index-ticker')
  const note = $('#thesis')
  const eq = $('#calculation')
  const title = $('#sheetTitle')
  const active = () => !$('#builder').hidden
  const sample = () => ({
    name:'Cat Season', ticker:'CATS', thesis:'One index for the next wave of cat memes on Solana',
    tokens:[
      {t:'POPCAT',m:2,slot:0,mint:'7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr'},
      {t:'MEW',m:2,slot:2,mint:'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5'},
      {t:'WEN',m:2,slot:3,mint:'WENWENvqqNya429ubCdR81ZmD69brwQaaBYY6p3LCpk'}
    ]
  })
  const empty = () => ({name:'',ticker:'',thesis:'',tokens:[]})
  let draft = sample()
  const validToken = v => v && acceptable(v) && Number.isFinite(v.m) && v.m>=0
  function readDraft() {
    try {
      const v=JSON.parse(sessionStorage.getItem(routeKey))
      if (v && ['name','ticker','thesis'].every(k=>typeof v[k]==='string') &&
          /^[A-Z0-9]{0,8}$/.test(v.ticker) && Array.isArray(v.tokens) && v.tokens.length<=5 &&
          v.tokens.every(t=>validToken(t) && order.includes(t.slot)) &&
          new Set(v.tokens.map(o=>o.slot)).size===v.tokens.length &&
          new Set(v.tokens.map(o=>o.mint||o.t)).size===v.tokens.length) draft=v
    } catch {}
  }
  readDraft()
  function remember() {
    try {sessionStorage.setItem(routeKey,JSON.stringify(draft))}catch{}
  }
  let page='build', model=draft, sim=true, hover=-1, raf, clock=Infinity, last=-1, transient=false
  const isForm = () => page==='build'
  const ratios = () => model.tokens.map(v=>({...v, m:sim?v.m:1}))
  const isReady = () => model.tokens.length>0
  function size() {
    if(!active()) return
    const px=Math.min(2400,Math.max(600,Math.round(graph.getBoundingClientRect().width*Math.min(3,devicePixelRatio||1))))
    if(graph.width!==px) graph.width=graph.height=px
    paintDiagram()
  }
  function fitText() {
    if(!active() || !isForm())return
    note.style.height='auto'
    note.style.height=(note.scrollHeight+2)+'px'
  }
  function drawPlus({x,y},slot) {
    c.save()
    c.translate(300,310.2)
    c.lineWidth=small.matches?2.6:1.9
    c.strokeStyle=hover===slot?'#1359f5':'#90b4dd'
    c.setLineDash([6,6])
    c.beginPath();c.moveTo(0,0);c.lineTo(x,y);c.stroke()
    c.translate(x,y)
    c.fillStyle='#fff'
    c.beginPath();c.arc(0,0,small.matches?64:58,0,Math.PI*2);c.fill();c.stroke()
    c.setLineDash([]);c.strokeStyle=hover===slot?'#1359f5':'#5579a5'
    const l=hover===slot?15:11.5
    c.beginPath();c.moveTo(-l,0);c.lineTo(l,0);c.moveTo(0,-l);c.lineTo(0,l);c.stroke()
    c.restore()
  }
  function paintDiagram(progress=1,added=-1) {
    if(!active())return
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,graph.width,graph.height)
    const scale=graph.width/600
    c.setTransform(scale,0,0,scale,0,0)
    const list=ratios()
    const n=list.length
    const cap=model.ticker?'$'+model.ticker:'Index'
    if(isForm()) {
      order.forEach(slot=>{if(!list.some(v=>v.slot===slot)) drawPlus(all[slot],slot)})
    }
    if(!n) {
      c.beginPath();c.arc(300,310.2,93,0,2*Math.PI)
      c.fillStyle='#1359f5';c.fill()
      c.fillStyle='white';c.textAlign='center';c.textBaseline='middle'
      c.font='700 26px "DM Sans",Arial,sans-serif';c.fillText(cap,300,310.2,147)
      return
    }
    const points=isForm()?list.map(v=>all[v.slot]):IndexMotion.layout(n)
    if(added>=0 && progress<1){
      const k=1-(1-progress)**3
      const p=points[added]
      points[added]={...p,x:p.x*k,y:p.y*k}
    }
    const done=IndexMotion.paint(c,list,points,Math.min(clock,IndexMotion.length(n)),{
      small:small.matches,hover:isForm()?list.findIndex(v=>v.slot===hover):hover,caption:cap
    })
    if(done!==last){
      last=done
      eq.querySelectorAll('.factor').forEach((el,i)=>el.classList.toggle('pending',i>=done))
      eq.querySelectorAll('.answer').forEach(el=>el.classList.toggle('undone',done<n))
      if(done===n)$('#announce').textContent=(sim?'Calculated value ':'Launch value ')+label(product(list.map(o=>o.m)))
    }
  }
  function rest(){
    cancelAnimationFrame(raf);clock=Infinity;hover=-1;last=-1
  }
  function runPreview() {
    if(!isReady())return
    sim=true;refresh()
    if(reduced.matches)return
    const start=performance.now()
    function tick(t){
      clock=(t-start)*1.27
      if(clock<IndexMotion.length(model.tokens.length))raf=requestAnimationFrame(tick)
      else clock=Infinity
      paintDiagram()
    }
    tick(start)
  }
  function equationView() {
    eq.replaceChildren()
    const nums=ratios().map(t=>t.m)
    const term=(value,cl)=>{const e=document.createElement('span');e.className=cl;e.textContent=value;eq.append(e)}
    if(!nums.length){term('Choose your first token','tip');return}
    nums.forEach((v,i)=>{if(i)term('×','op');term(v,'factor')})
    const total=product(nums)
    term(Math.abs(parseFloat(label(total))-total)<1e-10?'=':'≈','op answer')
    term(label(total),'total answer')
    eq.classList.toggle('wide',nums.join('').length>=10)
  }
  function hits() {
    stage.querySelectorAll('.build-slot').forEach(e=>e.remove())
    $('#index-core').disabled=!isReady()
    $('#index-core').hidden=$('#index-core').disabled
    const layout=isForm()?all:IndexMotion.layout(model.tokens.length)
    layout.forEach((point,slot)=>{
      const i=isForm()?model.tokens.findIndex(t=>t.slot===slot):slot
      const token=model.tokens[i]
      const btn=document.createElement('button')
      btn.className='build-slot'
      btn.setAttribute('aria-label',token?'Adjust the market cap for '+token.t:'Add a token in slot '+(slot+1))
      btn.style.left=(300+point.x)/6+'%'
      btn.style.top=(310.2+point.y)/6+'%'
      btn.onclick=()=>token?multipliers(i):picker(slot)
      btn.onpointerenter=e=>{if(e.pointerType==='mouse'){hover=slot;paintDiagram()}}
      btn.onpointerleave=()=>{hover=-1;paintDiagram()}
      stage.append(btn)
    })
  }
  function selection() {
    const picked=$('#chosen-tokens')
    picked.replaceChildren()
    for(const v of draft.tokens){
      const chip=document.createElement('button')
      chip.type='button';chip.title=v.mint||v.t;chip.innerHTML=esc(v.t)+' '+symbol('cross')
      chip.setAttribute('aria-label','Remove '+v.t)
      chip.onclick=()=>{draft.tokens=draft.tokens.filter(item=>item!==v);remember();refresh()}
      picked.append(chip)
    }
    if(draft.tokens.length<5) {
      const add=document.createElement('button')
      add.type='button';add.className='add-token'
      add.innerHTML=symbol('plus')+' Add token'
      add.onclick=()=>picker(order.find(slot=>!draft.tokens.some(v=>v.slot===slot)))
      picked.append(add)
    }
    $('#capacity').textContent=draft.tokens.length+' of 5'
    $('#length').textContent=draft.thesis.length+' / 140'
    $('#clear-draft').textContent=(!draft.tokens.length&&!draft.name&&!draft.ticker&&!draft.thesis)?'Load Cat Season':'Start over'
    $('.ticker-input').classList.toggle('long',draft.ticker.length>6)
    fitText()
  }
  function refresh(added=-1){
    rest()
    $('#build-warning').textContent=''
    if(isForm()){
      name.value=draft.name;ticker.value=draft.ticker;note.value=draft.thesis
      selection()
    }else showSummary()
    $('#at-start').hidden=page!=='review'
    $('#baseline').setAttribute('aria-pressed',!sim)
    $('#scenario').setAttribute('aria-pressed',sim)
    $('#preview-motion').disabled=!isReady()
    $('#preview-edit').disabled=!isReady()
    equationView();hits();size()
    if(added>=0&&!reduced.matches) {
      const start=performance.now()
      function animate(t){
        const p=Math.min(1,(t-start)/410)
        paintDiagram(p,added)
        if(p<1)raf=requestAnimationFrame(animate)
      }
      animate(start)
    }
  }
  function picker(slot){
    if(draft.tokens.length>=5 || !isForm())return
    rest();paintDiagram()
    title.textContent='Add a token'
    area.innerHTML='<input class="field" type="search" id="token-query" aria-label="Search tokens" placeholder="Name, ticker or mint address"><div id="token-menu"></div>'
    const query=$('#token-query'),menu=$('#token-menu')
    let revision=0,timer
    async function filter(){
      const version=++revision
      menu.textContent='Searching…'
      try{
        const {items,more}=await window.Market.find(query.value,0,query.value?'cap':'date')
        if(version!==revision)return
        menu.replaceChildren()
        for(const coin of items){
          const row=document.createElement('button')
          row.disabled=draft.tokens.some(v=>v.mint===coin.mint)
          row.title=coin.mint
          row.innerHTML='<b>'+esc(coin.symbol)+'</b><span>'+esc(coin.name)+' · '+esc(coin.mint.slice(-6))+'</span>'+symbol(row.disabled?'check':'plus')
          row.onclick=()=>{
            if(draft.tokens.length>=5)return
            draft.tokens.push({t:coin.symbol,mint:coin.mint,m:2,slot})
            remember();dismiss();refresh(draft.tokens.length-1)
          }
          menu.append(row)
        }
        if(more){
          const tip=document.createElement('p')
          tip.textContent='Showing 12 matches. Enter the full mint address for an exact match.'
          menu.append(tip)
        }
        if(!items.length)menu.textContent='No indexed matches. Try a mint address.'
      }catch{menu.textContent='Search unavailable. Please try again.'}
    }
    query.oninput=()=>{clearTimeout(timer);timer=setTimeout(filter,350)}
    filter();sheet.showModal();query.focus()
  }
  function fromMarket(coins){
    draft={...empty(),tokens:coins.map((v,i)=>({t:v.symbol,mint:v.mint,m:2,slot:order[i]}))}
    remember();go('#/build')
  }
  function multipliers(i=-1) {
    if(!isReady())return
    rest();paintDiagram()
    title.textContent='Edit multipliers'
    edit(model.tokens,values=>{
      model.tokens.forEach((o,i)=>o.m=values[i])
      if(isForm())remember()
      dismiss();runPreview()
    })
    sheet.showModal()
    if(i>=0){const field=$$('.step input')[i];field.focus();field.select()}
  }
  function showSummary() {
    const launched=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(model.launchMint||'')
    $('#review').innerHTML='<p class="byline">'+(launched?'Index · Local index':transient?'Saved for this session':'My indices')+
      (model.ticker?' &nbsp; / &nbsp; $'+esc(model.ticker):'')+'</p><h1>'+esc(model.name)+'</h1>'+
      (model.thesis?'<p class="story">'+esc(model.thesis)+'</p>':'')+
      model.tokens.map(o=>'<div class="row lined"><span>'+esc(o.t)+(o.mint?' · '+esc(o.mint.slice(0,5))+'…'+esc(o.mint.slice(-4)):'')+'</span><span>'+(sim?label(o.m):'1×')+'</span></div>').join('')+
      '<p class="note">'+(launched?'Index calculation · <a href="https://pump.fun/coin/'+model.launchMint+'" target="_blank" rel="noopener">View launched token ↗</a>':'No transactions were sent.')+'</p>'+
      '<div class="ctas"><button id="approve" class="primary">Remix index</button><button id="back-edit" class="quiet">My indices</button></div>'
    $('#approve').onclick=remix
    $('#back-edit').onclick=()=>openPanel('saved')
  }
  function create() {
    if(!isForm() || !model.tokens.length || !model.name.trim() || !model.ticker)return
    const item={id:Date.now().toString(36),name:model.name.trim(),ticker:model.ticker,thesis:model.thesis.trim(),
      tokens:model.tokens.map(({t,mint})=>({t,mint,m:1})),scenario:model.tokens.map(o=>o.m)}
    saved.unshift(item);transient=!persist()
    draft=empty();remember()
    location.replace('#/index/'+item.id)
  }
  function loadItem(item){
    model={launchMint:item.launchMint,name:item.name,ticker:typeof item.ticker==='string'?item.ticker:'',thesis:typeof item.thesis==='string'?item.thesis:'',
      tokens:item.tokens.map((o,i)=>{
        const m=item.scenario?.[i]
        return {t:o.t,mint:o.mint,m:Number.isFinite(m)&&m>=0?m:o.m,slot:order[i]}
      })}
  }
  function remix() {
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
    if(hash==='#/review'){
      location.replace('#/build');return
    }
    rest()
    if(playing)finished()
    const issue=hash==='#/launch',docs=hash==='#/docs'
    $('#docs').hidden=!docs
    $('nav a[href="#/docs"]').setAttribute('aria-current',docs?'page':'false')
    $('nav a[href="#/build"]').setAttribute('aria-current',launch?'page':'false')
    $('#launch').hidden=!issue
    $$('[data-launch]').forEach(el=>el.setAttribute('aria-current',issue?'page':'false'))
    $('#journey').hidden=launch||issue||docs
    $('#home').hidden=launch||issue||docs
    $('#builder').hidden=!launch;$('#build-footer').hidden=!launch
    $('.brand').setAttribute('aria-label',launch||issue||docs?'Index home':'Index, rotate logo')
    if(launch){
      page=record?'detail':'build'
      if(record)loadItem(record);else model=draft
      sim=isForm()
      form.hidden=!isForm();$('#review').hidden=isForm()
      document.title='Index · '+(record?model.name:isForm()?'Build index':'Review index')
      refresh()
    }else if(docs){
      document.title='Docs · Index'
    }else if(issue){
      document.title='Launch · Index'
    }else{
      document.title='Index · Solana Launchpad'
      sizeCanvas()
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
    remember();selection();paintDiagram()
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
  $('#preview-motion').onclick=$('#index-core').onclick=runPreview
  $('#preview-edit').onclick=()=>multipliers()
  $('#baseline').onclick=()=>{sim=false;refresh()}
  $('#scenario').onclick=()=>{sim=true;refresh()}
  new ResizeObserver(()=>{fitText();size()}).observe(stage)
  window.addEventListener('resize',fitText)
  window.addEventListener('hashchange',navigate)
  reduced.addEventListener('change',()=>{if(active()){rest();paintDiagram()}})
  if(location.hash && location.hash!=='#/')navigate()
  return {active, fromMarket, openSaved, build:()=>go('#/build'), values:()=>ratios().map(v=>v.m)}
})()
