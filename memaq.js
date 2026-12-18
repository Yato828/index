'use strict'
const basket = [
  "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump",
  "2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump",
  "ED5nyyWEzpPPiWimP8vYm7sD7TD3LAt3Q3gRTWHzPJBY",
  "Df6yfrKC8kZE3KNkrHERKzAetSxbrWeniQfyJY4Jpump",
  "BcHEaaTCvycPwwsJ9yQTXdHP9X2gCLkznDbZ8VySpump",
  "CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump",
  "Dfh5DzRgSvvCFDoYc2ciTkMrbDfRKybA4SoFbPmApump",
  "2czA996zn3KGDrdfjvFnm7WzSv212gGSp8M5ptsRTxFH",
  "9PR7nCP9DpcUotnDPVLUBUZKu5WAYkwrCUx9wDnSpump",
  "FeR8VBqNRSUD5NtXAj2n3j1dAHkZHfyDktKuLXD4pump"
]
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
const launchPair=c=>window.openMemaqPair(c&&basket.includes(c.mint)?{...c,icon:'icons/'+symbol(c).toLowerCase()+'.webp'}:c)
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
const info=$('#info')
$('#about').onclick=()=>info.showModal()
$('#info .close').onclick=()=>info.close()
const money=(n,compact=false)=>!Number.isFinite(n)?'—':n.toLocaleString('en-US',{
  style:'currency',currency:'USD',notation:compact?'compact':'standard',maximumSignificantDigits:compact?3:4
})
const formatDate=t=>new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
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
  img.src=basket.includes(c.mint)?'icons/'+symbol(c).toLowerCase()+'.webp':c.icon
  return img
}
function tape(coins){
  const wrap=$('#ticker')
  if(!coins.length){wrap.parentElement.hidden=true;return}
  $('#tape-date').textContent=formatDate(coins[0].updated)
  $('#pause').onclick=()=>{
    const paused=wrap.classList.toggle('paused')
    $('#pause').setAttribute('aria-pressed',paused)
    $('#pause').setAttribute('aria-label',paused?'Play ticker':'Pause ticker')
  }
  for(const copy of [false,true]){
    const line=make('div','strip')
    if(copy)line.setAttribute('aria-hidden',true)
    for(const c of coins){
      const b=make('button')
      b.title='Preview '+symbol(c)+' / $MEMAQ · '+formatDate(c.updated)
      b.tabIndex=-1
      b.onclick=()=>launchPair(c)
      b.append(picture(c),symbol(c),pct(c.change))
      line.append(b,glyph('star'))
    }
    wrap.append(line)
  }
}
const query=$('#query'),rows=$('#list'),empty=$('#empty'),count=12
let sample=[],total=0,offset=0,showingCatalog=false,all=false,sort='cap',direction=-1,revision=0
function addRow(c,rank,catalog){
  const row=make('tr')
  const cell=(x,cls)=>{
    const td=make('td',cls)
    td.append(x)
    row.append(td)
    return td
  }
  cell(String(rank))
  const coin=make('button','coin'),icon=make('span','icon',symbol(c)[0]),label=make('span')
  if(c.icon?.startsWith('https://static.datapi.jup.ag/'))icon.append(picture(c))
  label.append(make('strong','',symbol(c)),make('small','',c.name))
  coin.append(icon,label)
  coin.title=c.mint
  coin.onclick=()=>launchPair(c)
  cell(coin)
  const date=c.updated?formatDate(c.updated):'No quote available'
  cell(money(c.price)).title=date
  cell(pct(c.change)).title=date
  cell(money(c.cap,true)).title=date
  const weight=cell('','weight')
  if(!catalog){
    const ratio=c.cap/total,bar=make('span','bar'),fill=make('i')
    fill.style.width=ratio*100+'%'
    bar.append(fill)
    weight.append(bar,(ratio*100).toFixed(2)+'%')
  }else weight.textContent=c.date?formatDate(c.date):'—'
  const btn=make('button','pair')
  btn.setAttribute('aria-label','Preview pair for '+symbol(c))
  btn.append(glyph('link'))
  btn.onclick=()=>launchPair(c)
  cell(btn)
  rows.append(row)
}
async function render(){
  const version=++revision
  const q=query.value.trim().replace(/^\$/,'').toLowerCase()
  let coins=sample.filter(c=>[c.name,c.symbol,c.mint].some(v=>v.toLowerCase().includes(q)))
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
  showingCatalog=searchAll
  rows.replaceChildren()
  document.querySelectorAll('[data-sort]').forEach(b=>{
    b.className=b.dataset.sort===sort?(direction===1?'sorted asc':'sorted'):''
    b.parentElement.setAttribute('aria-sort',b.dataset.sort===sort?(direction===1?'ascending':'descending'):'none')
  })
  $('th.weight').textContent=searchAll?'Migrated':'Weight'
  $('#stamp').textContent=searchAll?'Migration catalog · Quotes may be stale':'Sample coins · Snapshot '+(sample.length?formatDate(sample[0].updated):'unavailable')
  $('#switch').textContent=searchAll?'← Index preview':'Explore all coins →'
  $('#pager').hidden=!searchAll||!offset&&!more
  $('#prev').disabled=offset===0
  $('#next').disabled=!more
  $('#page').textContent=String(offset/count+1)
  empty.hidden=coins.length>0
  empty.textContent=q?'No coins found. Try a different ticker or mint.':'Catalog unavailable. Reload to try again.'
  coins.forEach((c,i)=>addRow(c,offset+i+1,searchAll))
}
query.oninput=()=>{offset=0;render()}
$('#apply').onclick=()=>{
  all=$('#scope').value==='all'
  sort=$('#order').value
  offset=0;direction=-1
  toggle(panel,filters,false)
  render()
}
$('#switch').onclick=()=>{
  all=!showingCatalog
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
Market.snapshot.then(({items})=>{
  sample=basket.map(mint=>items?.find(c=>c.mint===mint)).filter(Boolean)
  total=sample.reduce((n,c)=>n+c.cap,0)
  tape(sample)
  render()
})
window.addEventListener('catalog-ready',()=>{if(all||query.value)render()})
