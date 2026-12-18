'use strict'
;(()=>{
  const {find,request}=window.Market
  const target=id=>{
    if(id==='top')window.scrollTo({top:0,behavior:reduced.matches?'instant':'smooth'})
    else document.getElementById(id).scrollIntoView({behavior:reduced.matches?'instant':'smooth'})
  }
  $$('[data-scroll]').forEach(b=>b.onclick=()=>{
    if($('#home').hidden){
      window.addEventListener('hashchange',()=>requestAnimationFrame(()=>target(b.dataset.scroll)),{once:true})
      location.hash='#/'
    }else target(b.dataset.scroll)
  })
  const observer=new IntersectionObserver(entries=>entries.forEach(e=>{
    if(e.isIntersecting){e.target.classList.add('seen');observer.unobserve(e.target)}
  }),{threshold:.08})
  $$('.reveal').forEach(el=>observer.observe(el))
  const picked=new Map(),query=$('#lookup'),coins=$('#coins')
  let page=0,revision=0,timer,current=[]
  const money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2})
  const price=v=>Number.isFinite(v)?'$'+v.toLocaleString('en-US',{maximumSignificantDigits:4}):'N/A'
  const delta=v=>Number.isFinite(v)?(v>0?'+':'')+v.toFixed(1)+'%':'N/A'
  const short=m=>m.slice(0,5)+'…'+m.slice(-5)
  function avatar(v){
    const el=document.createElement('span')
    el.className='avatar'
    el.textContent=v.symbol.slice(0,2)
    if(v.icon){
      const img=new Image()
      img.alt='';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove()
      img.src=v.icon;el.append(img)
    }
    return el
  }
  const flow=$('.confluence'),sources=$('#tributaries'),routes=$('#routes')
  let suggestions=[]
  new IntersectionObserver(([entry])=>flow.classList.toggle('in-view',entry.isIntersecting)).observe(flow)
  function highlight(focus=-1){
    const selected=suggestions.map(v=>picked.has(v.mint))
    for(const [i,line] of Array.from(routes.children).entries()){
      const active=focus<0?selected[i]:focus===i
      line.classList.toggle('active',active)
      line.classList.toggle('dim',!active&&(focus>=0||selected.includes(true)))
      const button=sources.children[i]
      button.setAttribute('aria-pressed',selected[i])
      button.disabled=!selected[i]&&picked.size===5
    }
    $('#destination').textContent=picked.size?picked.size+' / 5':'Index'
    $('#destination').setAttribute('aria-label',picked.size?'View '+picked.size+' selected tokens':'Browse tokens')
  }
  function suggest(items){
    if(suggestions.length||items.length<5)return
    const unique=new Set()
    for(const v of items){
      if(unique.has(v.symbol.toUpperCase()))continue
      unique.add(v.symbol.toUpperCase())
      suggestions.push(v)
      if(suggestions.length===5)break
    }
    if(suggestions.length<5){suggestions=items.slice(0,5)}
    for(const [i,v] of suggestions.entries()){
      const button=document.createElement('button'),caption=document.createElement('span')
      caption.textContent=v.symbol
      button.title=v.name+' · '+v.mint
      button.setAttribute('aria-label','Include '+v.symbol+' in index')
      button.append(caption)
      button.onpointerenter=button.onfocus=()=>highlight(i)
      button.onpointerleave=button.onblur=()=>highlight()
      button.onclick=()=>toggle(v)
      sources.append(button)
      const y=30+i*60
      const path='M0 '+y+' C150 '+y+' 170 150 320 150'
      const line=document.createElementNS('http://www.w3.org/2000/svg','g')
      line.innerHTML='<path class="thread" d="'+path+'"/><path class="trace" d="'+path+'"/>'
      line.style.setProperty('--delay',Math.abs(i-2)*-.16+'s')
      routes.append(line)
    }
    highlight()
  }
  function toggle(v){
    if(picked.has(v.mint))picked.delete(v.mint)
    else if(picked.size<5)picked.set(v.mint,v)
    selection()
  }
  function selection(){
    highlight()
    $('#picked').replaceChildren()
    for(const v of picked.values()){
      const b=document.createElement('button')
      b.textContent=v.symbol+' ×';b.title='Remove '+v.mint
      b.onclick=()=>{picked.delete(v.mint);selection()}
      $('#picked').append(b)
    }
    $('#basket').hidden=!picked.size
    $$('#coins .add').forEach((el,i)=>{
      const on=picked.has(current[i].mint)
      el.innerHTML=symbol(on?'check':'plus')
      el.setAttribute('aria-pressed',on)
      el.disabled=!on&&picked.size===5
    })
  }
  $('#compose').onclick=()=>window.LaunchProject.open([...picked.values()])
  function render(items,animate){
    current=items;coins.replaceChildren()
    items.forEach((v,i)=>{
      const row=document.createElement('div')
      row.className='marketrow asset'
      const date=new Date(v.date).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})
      row.innerHTML=`<div class="identity"><div><b>${esc(v.symbol)}</b> <span>${esc(v.name)}</span>
        <button class="copy-mint">${short(v.mint)} ⧉</button></div></div>
        <span class="when">${date}</span><span class="price">${price(v.price)}</span>
        <span class="change">${delta(v.change)}</span><span class="cap">${Number.isFinite(v.cap)?money.format(v.cap):'N/A'}</span>
        <button class="add" aria-label="Toggle token in index"></button>`
      row.querySelector('.price').title=v.updated?'Quote as of '+new Date(v.updated).toLocaleString():'No price available'
      const id=row.querySelector('.identity')
      id.prepend(avatar(v))
      const link=document.createElement('a')
      link.href='https://pump.fun/coin/'+v.mint;link.target='_blank';link.rel='noopener noreferrer'
      link.textContent='↗';link.title='View '+v.symbol+' on pump.fun';id.append(link)
      const copy=row.querySelector('.copy-mint')
      copy.title=v.mint
      copy.onclick=async()=>{
        try{await navigator.clipboard.writeText(v.mint);copy.textContent='Copied ✓';setTimeout(()=>copy.textContent=short(v.mint)+' ⧉',1600)}
        catch{copy.textContent=v.mint}
      }
      row.querySelector('.add').onclick=()=>toggle(v)
      coins.append(row)
      if(animate&&!reduced.matches)row.animate([{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],{duration:370,delay:i*34,fill:'backwards'})
    })
    selection()
  }
  async function load(animate=true){
    const rev=++revision
    if(animate)$('#feed').textContent='Looking up graduated tokens…'
    $('#refresh').disabled=true
    try{
      const result=await find(query.value,page*12,$('#ranking').value)
      if(rev!==revision)return
      if(!query.value&&!page)suggest(result.items)
      $('#indexed').textContent=result.count?result.count.toLocaleString('en-US')+' ':''
      const time=result.updated?new Date(result.updated).toLocaleTimeString('en-GB'):'N/A'
      $('#feed').textContent=result.offline?'Search offline · Showing cached matches':
        [result.live?'Migration stream connected':'Jupiter snapshots','Feed updated '+time].join('  /  ')
      if(animate||!coins.contains(document.activeElement))render(result.items,animate)
      if(!result.items.length)coins.textContent=query.value?'No indexed migration found. Try the full mint address.':'Waiting for migration data…'
      $('#next').disabled=!result.more
      $('#prev').disabled=!page
      $('#where').textContent='Page '+(page+1)
      $('#history').hidden=!result.archive
    }catch{
      if(rev===revision)$('#feed').textContent='Catalog unavailable. Please retry.'
    }finally{if(rev===revision)$('#refresh').disabled=false}
  }
  let searching=false
  query.oninput=()=>{
    if(!!query.value.trim()!==searching){
      searching=!searching
      $('#ranking').value=searching?'cap':'date'
    }
    page=0;revision++;clearTimeout(timer);timer=setTimeout(load,380)
  }
  $('#ranking').onchange=()=>{page=0;load()}
  $('#refresh').onclick=()=>load()
  $('#history').onclick=async e=>{
    const b=e.currentTarget;b.disabled=true
    try{await request('archive',{method:'POST'});load()}
    catch{$('#feed').textContent='Could not import this archive page.'}
    finally{b.disabled=false}
  }
  for(const [id,n] of [['prev',-1],['next',1]])$('#'+id).onclick=()=>{page+=n;load();target('market')}
  load()
  window.addEventListener("market-update",()=>{if(!query.value&&!page&&!$("#home").hidden)load(false)})
  setInterval(()=>{if(!document.hidden&&!$('#home').hidden&&!query.value&&!page)load(false)},35000)
  document.addEventListener('keydown',e=>{
    if(e.key==='/'&&!sheet.open&&!document.querySelector('dialog[open]')&&!e.target.matches('input,textarea,select')&&!$('#home').hidden){
      e.preventDefault();target('market');query.focus({preventScroll:true})
    }
  })
  // Measure in document space so the reveal never feeds back into its own timing.
  const track=$('.track'),engine=$('#engine')
  let parts=[],frame=0,measure=true,previous=0
  function layout(){
    parts=$$('#engine .engine-title, #engine .lift-mask, #reason, #factors .cap-key, #factors label, #expression, #engine .presets, .derivation > .row, #engine .formula-line, #log-note, .derivation > button').map(el=>{
      const top=el.getBoundingClientRect().top+window.scrollY
      const title=el.classList.contains('lift-mask')
      const span=Math.min(innerHeight*.32,title?265:190)
      return {el,start:top-innerHeight+Math.min(22,el.offsetHeight*.18),span}
    })
    measure=false
  }
  function renderTransition(now){
    frame=0
    if($('#home').hidden){measure=true;return}
    if(measure)layout()
    const y=window.scrollY
    const range=Math.max(1,document.documentElement.scrollHeight-innerHeight)
    track.style.transform='scaleX('+Math.min(1,Math.max(0,y/range))+')'
    if(reduced.matches)return
    const dt=previous?Math.min(50,now-previous):16
    previous=now
    const smoothing=1-Math.exp(-dt/78)
    let moving=false
    for(const part of parts){
      const t=Math.max(0,Math.min(1,(y-part.start)/part.span))
      const target=1-(1-t)**3
      if(part.value===target)continue
      if(part.value===undefined||Math.abs(target-part.value)<.001)part.value=target
      else{
        part.value+=(target-part.value)*smoothing
        moving=true
      }
      part.el.style.setProperty('--shown',part.value.toFixed(4))
    }
    if(moving)schedule()
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(renderTransition)}
  function reset(){measure=true;schedule()}
  new ResizeObserver(reset).observe(engine)
  for(const event of ['resize','hashchange','pageshow'])addEventListener(event,reset,{passive:true})
  addEventListener('scroll',schedule,{passive:true})
  reduced.addEventListener('change',reset)
  schedule()
})()
