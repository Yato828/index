'use strict'
const basket = new Map()
window.featured=fetch('tokens/coins.json').then(r=>r.json()).then(coins=>{
  for(const c of coins)basket.set(c.mint,c)
  return coins
}).catch(()=>[])
const $=s=>document.querySelector(s)
const make=(tag,cls,text)=>{
  const node=document.createElement(tag)
  if(cls)node.className=cls
  if(text!=null)node.textContent=text
  return node
}
const glyph=id=>{
  const node=document.createElementNS('http://www.w3.org/2000/svg','svg')
  node.setAttribute('aria-hidden','true')
  node.innerHTML='<use href="#'+id+'"/>'
  return node
}
const launchPair=c=>window.openMemaqPair(basket.get(c?.mint)||c)
document.querySelectorAll('[data-pair]').forEach(b=>b.onclick=()=>launchPair())
const menu=$('#menu-button'),nav=$('#nav'),panel=$('#settings'),filters=$('#filter')
function toggle(el,button,show){
  if(el===nav)nav.classList.toggle('show',show)
  else el.hidden=!show
  button.setAttribute('aria-expanded',show)
}
menu.onclick=()=>toggle(nav,menu,!nav.classList.contains('show'))
filters.onclick=()=>{
  $('#scope').value=all?'all':'index'
  $('#order').value=sort
  toggle(panel,filters,panel.hidden)
}
document.addEventListener('click',e=>{
  if(!menu.contains(e.target))toggle(nav,menu,false)
  if(!panel.contains(e.target)&&!filters.contains(e.target))toggle(panel,filters,false)
})
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return
  if(!panel.hidden){toggle(panel,filters,false);filters.focus()}
  if(nav.classList.contains('show')){toggle(nav,menu,false);menu.focus()}
})
const money=(n,compact=false)=>!Number.isFinite(n)?'—':n.toLocaleString('en-US',{
  style:'currency',currency:'USD',notation:compact?'compact':'standard',maximumSignificantDigits:compact?3:4
})
const symbol=c=>String(c.symbol||c.mint.slice(0,5)).replace(/^\$+/,'').toUpperCase()
function pct(value){
  if(!Number.isFinite(value))return make('span','','—')
  const p=make('span',value<0?'pct neg':'pct',Math.abs(value).toFixed(2)+'%')
  p.setAttribute('aria-label',value.toFixed(2)+'%')
  return p
}
function picture(c){
  const img=make('img')
  img.alt=''
  img.onerror=()=>img.remove()
  const src=basket.get(c.mint)?.icon||c.icon
  if(src)img.src=src
  else img.hidden=true
  return img
}
function tape(coins){
  const wrap=$('#ticker')
  wrap.replaceChildren()
  wrap.parentElement.hidden=false
  if(!coins.length){wrap.parentElement.hidden=true;return}
  const repeated=Array.from({length:Math.ceil(9/coins.length)},()=>coins).flat()
  for(const copy of [false,true]){
    const line=make('div','strip')
    if(copy)line.setAttribute('aria-hidden',true)
    for(const c of repeated){
      const b=make('button')
      b.title='Preview '+symbol(c)+' / $MEMAQ'
      b.tabIndex=-1
      b.onclick=()=>launchPair(c)
      b.append(picture(c),symbol(c),pct(c.change))
      line.append(b)
    }
    wrap.append(line)
  }
}
const query=$('#query'),rows=$('#list'),empty=$('#empty'),count=12
const lessMotion=matchMedia('(prefers-reduced-motion:reduce)')
const easing='cubic-bezier(.2,.8,.25,1)'
const reveal=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
    if(!isIntersecting)continue
    reveal.unobserve(target)
    if(!lessMotion.matches){
      target.classList.add('motion-in')
      if(target.matches('tr')){
        target.style.animationDelay=Math.min(5,target.rowIndex-1)*48+'ms'
        const bar=target.querySelector('.bar i')
        bar?.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:850,delay:100,easing,fill:'backwards'})
      }
      target.addEventListener('animationend',function done(e){
        if(e.target!==target)return
        target.classList.remove('motion-in')
        target.removeEventListener('animationend',done)
      })
    }
  }
},{rootMargin:'0px 0px 40px'})
for(const element of document.querySelectorAll('.toolbar,.story,.steps details,footer .brand'))reveal.observe(element)
let indexed=false,marketState='',sample=[],total=0,offset=0,showingCatalog=false,all=false,sort='cap',direction=-1,revision=0
function addRow(c,rank,catalog){
  const row=make('tr')
  row.dataset.mint=c.mint
  const cell=(x,cls)=>{
    const td=make('td',cls)
    td.append(x)
    row.append(td)
    return td
  }
  cell(String(rank))
  const coin=make('button','coin'),icon=make('span','icon',symbol(c)[0]),label=make('span')
  if(basket.has(c.mint)||c.icon?.startsWith('https://static.datapi.jup.ag/'))icon.append(picture(c))
  label.append(make('strong','',symbol(c)),make('small','',c.name))
  coin.append(icon,label)
  coin.title=c.mint
  coin.onclick=()=>launchPair(c)
  cell(coin)
  cell(money(c.price))
  cell(pct(c.change))
  cell(money(c.cap,true))
  const weight=cell('','weight')
  if(!catalog&&(!total||!Number.isFinite(c.cap)))weight.textContent='—'
  else if(!catalog){
    const ratio=c.cap/total,bar=make('span','bar'),fill=make('i')
    fill.style.width=ratio*100+'%'
    bar.append(fill)
    weight.append(bar,(ratio*100).toFixed(2)+'%')
  }else weight.textContent=c.mint.slice(0,4)+'…'+c.mint.slice(-4)
  const btn=make('button','pair')
  btn.setAttribute('aria-label','Preview pair for '+symbol(c))
  btn.append(glyph('link'),make('span','','Pair'))
  btn.onclick=()=>launchPair(c)
  cell(btn)
  rows.append(row)
}
async function render(){
  const version=++revision
  const q=query.value.trim().replace(/^\$/,'').toLowerCase()
  let coins=sample.filter(c=>[c.name,c.symbol,c.mint].some(v=>String(v||'').toLowerCase().includes(q)))
  const searchAll=all||!!q&&!coins.length
  let more=false
  if(searchAll){
    empty.textContent="Searching the catalog…"
    empty.hidden=false
    const data=await Market.catalog(query.value,offset,sort,direction)
    if(version!==revision)return
    coins=data.items
    more=data.more
  }else{
    coins.sort((a,b)=>direction*(sort==='date'?Date.parse(a.date)-Date.parse(b.date):a[sort]-b[sort]))
  }
  const previous=new Map()
  for(const row of rows.children){
    reveal.unobserve(row)
    if(!lessMotion.matches&&showingCatalog===searchAll)
      previous.set(row.dataset.mint,row.getBoundingClientRect().top)
  }
  showingCatalog=searchAll
  rows.replaceChildren()
  document.querySelectorAll('[data-sort]').forEach(b=>{
    b.className=b.dataset.sort===sort?(direction===1?'sorted asc':'sorted'):''
    b.parentElement.setAttribute('aria-sort',b.dataset.sort===sort?(direction===1?'ascending':'descending'):'none')
  })
  $('th.weight').textContent=searchAll?'Mint':'Weight'
  $('#stamp').textContent=searchAll?'Migration catalog · Quotes may be stale':marketState||'Sample coins · Quotes may be stale'
  $('#switch').textContent=searchAll?'← Back to index':'Explore all coins →'
  $('#pager').hidden=!searchAll||!offset&&!more
  $('#prev').disabled=offset===0
  $('#next').disabled=!more
  $('#page').textContent=String(offset/count+1)
  empty.hidden=coins.length>0
  empty.textContent=q?'No coins found. Try a different ticker or mint.':'Catalog unavailable. Reload to try again.'
  coins.forEach((c,i)=>addRow(c,offset+i+1,searchAll))
  for(const row of rows.children){
    const top=previous.get(row.dataset.mint)
    if(top===undefined){reveal.observe(row);continue}
    const delta=top-row.getBoundingClientRect().top
    if(Math.abs(delta)<1)continue
    row.animate([{transform:'translateY('+delta+'px)',opacity:.42},{transform:'none',opacity:1}],
      {duration:480,easing})
  }
}
query.oninput=()=>{offset=0;render()}
$('#apply').onclick=()=>{
  all=$('#scope').value==='all'
  sort=$('#order').value
  if(sort==='date')all=true
  offset=0;direction=-1
  toggle(panel,filters,false)
  render()
}
$('#switch').onclick=()=>{
  all=!showingCatalog
  if(!all&&sort==='date')sort='cap'
  query.value='';offset=0;render()
  $('#index').scrollIntoView()
}
$('#prev').onclick=()=>{offset=Math.max(0,offset-count);render();$('#index').scrollIntoView()}
$('#next').onclick=()=>{offset+=count;render();$('#index').scrollIntoView()}
document.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{
  direction=sort===b.dataset.sort?-direction:-1
  sort=b.dataset.sort
  offset=0
  render()
})
let indexRows=[],marketRevision=0
async function refreshIndex(){
  const version=++marketRevision
  const featured=await window.featured
  if(version!==marketRevision)return
  const members=indexRows.length>0
  const rows=members?indexRows.map(row=>({...basket.get(row.mint),...row})):featured
  const paint=(coins,state)=>{
    indexed=members
    window.memaqMembers=members?new Map(coins.map(c=>[c.mint,c])):null
    sample=coins
    total=coins.every(c=>Number.isFinite(c.cap)&&c.cap>0)?coins.reduce((n,c)=>n+c.cap,0):0
    marketState=state
    const label=members?'MEMAQ pairs':'Sample coins'
    $('#scope option[value=index]').textContent=label
    $('#ticker').parentElement.setAttribute('aria-label',label+' · 24-hour changes')
    tape(coins.filter(c=>Number.isFinite(c.change)).slice(0,30))
    render()
  }
  const label=members?'MEMAQ pairs':'Sample coins'
  if(!sample.length||indexed!==members||sample.length!==rows.length||rows.some((c,i)=>sample[i]?.mint!==c.mint))
    paint(members?rows.map(({mint,name,symbol,icon})=>({mint,name,symbol:symbol||mint.slice(0,6),icon})):rows,label+' · Fetching quotes')
  const latest=new Map()
  for(let i=0;i<rows.length;i+=40){
    const matches=await Market.launchMetadata(rows.slice(i,i+40).map(c=>c.mint)).catch(()=>[])
    if(version!==marketRevision)return
    for(const c of matches)latest.set(c.mint,c)
  }
  const coins=rows.map(row=>{
    const data=latest.get(row.mint)
    if(!data)return members?{mint:row.mint,name:row.name,symbol:row.symbol||row.mint.slice(0,6),icon:row.icon}:row
    return {...row,...data,icon:row.icon||data.icon,name:data.name||row.name}
  })
  const complete=coins.every(c=>Number.isFinite(c.cap)&&c.cap>0)
  paint(coins,label+(latest.size===rows.length&&complete?' · Jupiter quotes':' · Quotes may be missing or stale'))
}
window.addEventListener('registry-coins',e=>{
  indexRows=e.detail
  refreshIndex()
})
refreshIndex()
setInterval(()=>{if(!document.hidden)refreshIndex()},60000)
window.addEventListener('catalog-ready',()=>{if(all||query.value)render()})
