'use strict'
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s))
const symbol=name=>'<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><use href="#'+name+'"/></svg>'
const names=['BONK','WIF','POPCAT','PENGU','MEW','JUP','PYTH','JTO','ORCA','WEN']
const sampleCaps=[100e6,50e6,20e6,80e6,10e6]
const tokens=names.slice(0,5).map((t,i)=>({t,m:2,base:sampleCaps[i]}))
const capUSD=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumSignificantDigits:4})
let frame, playing=false
const sheet=$('#sheet'), area=$('#content'), diagram=$('#diagram')
const defaults=()=>tokens.map(o=>o.m)
const product=values=>values.reduce((a,b)=>a*b,1)
const label = IndexMotion.label
const canvas = $('#motion')
const ctx = canvas.getContext('2d')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const small = matchMedia('(max-width: 760px)')
let points, elapsed = 0, hover = -1, shown = -1

function paint() {
  ctx.setTransform(1,0,0,1,0,0)
  ctx.clearRect(0,0,canvas.width,canvas.height)
  const k = canvas.width/600
  ctx.setTransform(k,0,0,k,0,0)
  const done = IndexMotion.paint(ctx,tokens,points,elapsed,{small:small.matches,hover,hoverText:'Change'})
  if (done === shown) return
  shown = done
  const complete = done === tokens.length
  if (complete) $('#status').textContent = 'Calculated index ' + label(product(defaults()))
}
function sizeCanvas() {
  const target = Math.round(canvas.getBoundingClientRect().width * Math.min(devicePixelRatio || 1, 3))
  const pixels = Math.min(2400,Math.max(600,target))
  if (canvas.width !== pixels) canvas.width = canvas.height = pixels
  paint()
}
const nodeLabel=({t,m})=>'Change '+t+' or edit multipliers, currently '+m+' times'
function draw() {
  cancelAnimationFrame(frame)
  playing = false
  shown = hover = -1
  const n = tokens.length
  points = IndexMotion.layout(n)
  $('#count').toggleAttribute('data-long', n===3)
  elapsed = IndexMotion.length(n)
  $('#count').textContent = ['','One token','Two tokens','Three tokens','Four tokens','Five tokens'][n]
  $$('.node').forEach(el => el.remove())
  tokens.forEach(({t},i) => {
    const {x,y} = points[i]
    const button = document.createElement('button')
    button.className = 'node'
    button.style.left = (300+x)/6+'%'
    button.style.top = (310.2+y)/6+'%'
    button.setAttribute('aria-label', nodeLabel(tokens[i]))
    button.onclick = () => pickHeroToken(i)
    button.setAttribute('aria-haspopup','dialog')
    button.onpointerenter = e => {
      if (e.pointerType==='mouse' && !playing) { hover=i;paint() }
    }
    button.onpointerleave = () => {
      if (hover===i) { hover=-1;paint() }
    }
    diagram.append(button)
  })
  sizeCanvas()
}
function finished() {
  cancelAnimationFrame(frame)
  playing = false
  hover = -1
  elapsed = IndexMotion.length(tokens.length)
  paint()
}
function run(auto=false) {
  cancelAnimationFrame(frame)
  if (reduced.matches) {finished();return}
  playing = true
  hover = shown = -1
  $('#status').textContent = 'Combining '+tokens.length+' market cap multipliers'
  const start = performance.now() + (auto?65:110)
  const end = IndexMotion.length(tokens.length)
  function tick(now) {
    elapsed = Math.max(0, now - start) * (auto?Entrance.speed:1)
    if (elapsed >= end) { finished();return }
    paint()
    frame = requestAnimationFrame(tick)
  }
  tick(performance.now())
}
function setMultipliers(values,index=0) {
  const nodes=$$('.node')
  tokens.forEach((token,i)=>{
    token.m=values[i]
    nodes[i].setAttribute('aria-label',nodeLabel(token))
  })
  shown=-1
  finished()
  window.dispatchEvent(new CustomEvent('multipliers-changed',{detail:index}))
}
$('#hub').onclick = () => run()
reduced.addEventListener('change', finished)
small.addEventListener('change', sizeCanvas)
new ResizeObserver(sizeCanvas).observe(canvas)

const acceptable=v=>names.includes(v?.t)||(
  typeof v?.t==='string' && v.t.length>0 && v.t.length<=24 && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v.mint))
// Migrate only the previous app's exact keys, leaving unrelated storage untouched.
function migrateIndexStorage(storage,suffix){
  const previous=String.fromCharCode(103,111,100,109,111,100,101)+suffix
  const current='index'+suffix
  const value=storage.getItem(previous)
  if(value!==null && storage.getItem(current)===null){
    storage.setItem(current,value)
    storage.removeItem(previous)
  }
}
try{
  migrateIndexStorage(localStorage,':indices:v1')
  migrateIndexStorage(localStorage,':favorites:v1')
  migrateIndexStorage(sessionStorage,':build:draft')
}catch{}
const key='index:indices:v1'
let saved=[]
try{
  const initial=JSON.parse(localStorage.getItem(key)||'[]')
  if(Array.isArray(initial)) saved=initial.filter(o=>typeof o?.name==='string' && Array.isArray(o.tokens)&&o.tokens.length>0&&o.tokens.length<=5&&o.tokens.every(v=>acceptable(v)&&v.m>=0&&Number.isFinite(v.m)))
}catch{}
function persist(){
  try{localStorage.setItem(key,JSON.stringify(saved));return true}catch{return false}
}
const copy=ar=>ar.map(t=>({...t}))
function esc(s){const d=document.createElement('div');d.textContent=s;return d.innerHTML}
function dismiss(){sheet.close()}
$('#close').onclick=dismiss
sheet.addEventListener('click',ev=>{
  if(ev.target!==sheet)return
  const b=sheet.getBoundingClientRect()
  if(ev.clientX<b.left||ev.clientX>b.right||ev.clientY<b.top||ev.clientY>b.bottom)dismiss()
})
function pickHeroToken(index){
  finished()
  const current=tokens[index]
  $('#sheetTitle').textContent='Change token'
  area.innerHTML=`<div class="row hero-selection"><b></b><button type="button" class="quiet">Edit multipliers ${symbol('controls')}</button></div>
    <input class="field" id="hero-query" type="search" autocomplete="off" placeholder="Name, ticker or mint address" aria-label="Search Solana tokens">
    <div id="token-menu" class="hero-results"></div>
    <p class="small" role="status"></p>`
  $('.hero-selection b').textContent=current.t+' · '+label(current.m)
  $('.hero-selection button').onclick=()=>openPanel('edit',index)
  const query=$('#hero-query'),menu=$('#token-menu'),note=menu.nextElementSibling
  let revision=0,timer
  function option(coin){
    const t=coin.symbol, mint=coin.mint
    const hasCap=Number.isFinite(coin.cap)&&coin.cap>0
    const row=document.createElement('button')
    row.type='button'
    row.disabled=tokens.some(v=>v.mint&&mint?v.mint===mint:v.t.toUpperCase()===t.toUpperCase())
    row.title=mint||'Default token'
    row.innerHTML='<div><b></b><small></small></div><span></span>'+symbol(row.disabled?'check':'plus')
    row.querySelector('b').textContent=t
    row.querySelector('small').textContent=mint?coin.name+' · '+mint.slice(0,5)+'…'+mint.slice(-5):'Default token'
    row.querySelector('span').textContent=hasCap?capUSD.format(coin.cap):'Default cap'
    row.onclick=()=>{
      tokens[index]={t,mint,m:current.m,base:hasCap?coin.cap:sampleCaps[index],snapshot:hasCap}
      dismiss()
      setMultipliers(defaults(),index)
      run()
    }
    menu.append(row)
  }
  async function search(version){
    const q=query.value.trim()
    try{
      const data=q?await Market.request('assets?'+new URLSearchParams({q})):await Market.find('',0,'cap')
      if(version!==revision||!query.isConnected||!sheet.open)return
      menu.replaceChildren()
      data.items.forEach(option)
      if(q&&!data.items.length){
        for(const t of names)if(t.includes(q.toUpperCase().replace(/^\$/,'')))option({symbol:t})
      }
      if(!menu.childElementCount)note.textContent='No matches. Try the full mint address.'
      else note.textContent='Switch tokens and keep your multiplier. If market data is unavailable, the calculator uses a default market cap.'
    }catch{
      if(version!==revision||!query.isConnected)return
      menu.replaceChildren()
      for(const t of names)if(t.includes(q.toUpperCase().replace(/^\$/,'')))option({symbol:t})
      note.textContent='Search is unavailable. Choose a default token or try again.'
    }
  }
  query.oninput=()=>{
    const version=++revision
    clearTimeout(timer)
    menu.textContent='Searching…'
    note.textContent=''
    timer=setTimeout(()=>search(version),280)
  }
  sheet.addEventListener('close',()=>{clearTimeout(timer);revision++},{once:true})
  sheet.showModal()
  sheet.scrollTop=0
  query.focus()
  menu.textContent='Searching…'
  search(revision)
}
function openPanel(type,focus=-1){
  if(type==='build'){if(sheet.open)dismiss();Composer.build();return}
  const inBuilder=Composer.active()
  const nums=inBuilder?Composer.values():defaults()
  const sign=Math.abs(parseFloat(label(product(nums)))-product(nums))<1e-10?'=':'≈'

  if(playing || hover!==-1)finished()
  const titles={edit:'Edit multipliers',build:'Build index',saved:'My indices',formula:'Index formula',about:'How it works'}
  $('#sheetTitle').textContent=titles[type]
  area.innerHTML=''
  if(type==='about')area.innerHTML=`
    <h3>Choose your tokens</h3>
    <p>Choose up to five Solana tokens to build your index</p>
    <h3>Set a multiplier for each one</h3>
    <p>Compare each market cap with its value at index launch. A double gives 2× and a 50% drop gives 0.5×</p>
    <h3>Multiply them together</h3>
    <p>If one market cap doubles and another triples, the index reaches 6×</p>
    <p class="small">The calculator uses available market data or default values. Calculations involve no trades or payouts.</p>
    <button class="primary action" data-open="build">Build index ${symbol('plus')}</button>`
  if(type==='formula')area.innerHTML=`
    <p>Multiplicative Index Engine</p>
    <div class="math"><i>R</i><sub>i</sub>(<i>t</i>) = <span class="frac"><span><i>MC</i><sub>i</sub>(<i>t</i>)</span><span><i>MC</i><sub>i</sub>(0)</span></span></div>
    <p>Divide each token’s current market cap by its market cap at index launch to get its multiplier</p>
    <div class="math"><i>G</i>(<i>t</i>) = <i>G</i><sub>0</sub> × <span style="display:inline-grid;vertical-align:middle;line-height:1.12"><i style="font-size:.55em">n</i><span>∏</span><span style="font-size:.5em">i=1</span></span> <i>R</i><sub>i</sub>(<i>t</i>)</div>
    <p>Multiply the starting index by every selected ratio. The index starts at 1×</p>
    <div class="summary">${nums.length?nums.join(' × ')+' '+sign+' '+esc(label(product(nums))):'Add a token to preview your index'}</div>
    ${inBuilder?'':'<button class="primary action" data-open="edit">Edit multipliers '+symbol('controls')+'</button>'}`
  if(type==='edit')edit()

  if(type==='saved')collection()
  sheet.scrollTop=0
  if(!sheet.open)sheet.showModal()
  if(focus>=0){const input=$$('.step input')[focus];input.focus();input.select()}
  else $('#close').focus({preventScroll:true})
}
function edit(source=tokens, apply=null){
  area.innerHTML='<p>Set each token’s market cap multiplier to two decimal places. The calculator rounds the result to three decimal places</p><form id="editor" novalidate>'+
    source.map(({t,m},i)=>`<div class="lined row"><label for="m${i}">${esc(t)}</label><div class="step">
    <button type="button" data-delta="-0.25" aria-label="Lower ${esc(t).replaceAll('"','&quot;')}">−</button>
    <input id="m${i}" type="text" inputmode="decimal" maxlength="12" autocomplete="off" value="${m}"><span class="times">×</span>
    <button type="button" data-delta="0.25" aria-label="Raise ${esc(t).replaceAll('"','&quot;')}">+</button></div></div>`).join('')+
    '<div class="summary row"><span>Index</span><output id="editTotal"></output></div><div class="warning" id="error" role="alert"></div><button type="button" class="reset" id="reset">Reset all to 2×</button><button class="action primary">Calculate index</button></form>'
  if(!apply)area.insertAdjacentHTML('beforeend','<button type="button" class="quiet action" data-open="saved">My indices</button>')
  const values=$$('.step input')
  const read=input=>{const s=input.value.trim().replace(',','.');return /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(s)?Number(s):NaN}
  function update(){
    const nums=values.map(read)
    const valid=nums.every(v=>Number.isFinite(v)&&v>=0)&&Number.isFinite(product(nums))
    $('#editTotal').textContent=valid?label(product(nums)):''
    $('#error').textContent=valid?'':'Enter a non-negative number with up to two decimal places'
    $('#editor .primary').disabled=!valid
  }
  area.querySelectorAll('[data-delta]').forEach(btn=>btn.onclick=()=>{
    const input=btn.parentElement.querySelector('input')
    input.value=Number(Math.max(0,(read(input)||0)+Number(btn.dataset.delta)).toFixed(2))
    update()
  })
  $('#reset').onclick=()=>{values.forEach(input=>input.value='2');update()}
  $('#editor').oninput=update
  $('#editor').onsubmit=e=>{
    e.preventDefault();update();if($('#editor .primary').disabled)return
    if(apply){apply(values.map(read));return}
    setMultipliers(values.map(read));dismiss();run()
  };update()
}
function collection(){
  area.innerHTML='<p>'+(saved.length?'Indices saved in this browser':'Build your first index to save it here')+'</p>'
  saved.forEach((o,i)=>{
    const row=document.createElement('div');row.className='saved lined row'
    row.innerHTML=`<button><b>${esc(o.name)}</b><span class="small">${o.tokens.map(t=>esc(t.t)).join(' · ')}</span></button><b>${esc(label(product(o.tokens.map(v=>v.m))))}</b><button class="delete" aria-label="Remove saved index">${symbol('bin')}</button>`
    row.firstChild.onclick=()=>{dismiss();Composer.openSaved(o)}
    row.lastChild.onclick=()=>{
      row.lastChild.innerHTML='Remove';row.lastChild.style.width='auto'
      row.lastChild.onclick=()=>{const removed=saved.splice(i,1)[0];const ok=persist();if(removed.id && location.hash==='#/index/'+removed.id){location.replace('#/build');return}collection();if(!ok)area.querySelector('p').textContent='Change kept for this session only'}
    }
    area.append(row)
  })
  area.insertAdjacentHTML('beforeend',`<button class="action primary" data-open="build">Build index ${symbol('plus')}</button>`)
}
document.addEventListener('click',e=>{const button=e.target.closest('[data-open]');if(button)openPanel(button.dataset.open)})

function opening() {
  if (reduced.matches || !window.CanvasRenderingContext2D) { finished(); return }
  finished()
  elapsed = 0
  paint()
  const brand = $('.brand')
  brand.style.pointerEvents = 'none'
  try {
    Entrance.start({
      target:canvas, tokens, reduced, small,
      onFinish(skipped) {
        brand.style.pointerEvents = ''
        if(skipped) finished()
        else run(true)
      }
    })
  } catch (error) {
    brand.style.pointerEvents = ''
    document.getElementById('gm-intro')?.remove()
    document.documentElement.classList.remove('entering')
    finished()
    console.warn(error)
  }
}

draw()
let logoTurns = 0
$('.brand').onclick = () => {
  if (!reduced.matches) $('.brand img').style.transform = 'rotate(' + (++logoTurns * 180) + 'deg)'
  if ($('#home').hidden) location.hash = '#/'
}
const root = document.documentElement
if(root.classList.contains('pre-entry')) {
  root.classList.remove('pre-entry')
  try {sessionStorage.setItem('index:entered','1')}catch{}
  opening()
}
