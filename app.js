'use strict'
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s))
const symbol=name=>'<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><use href="#'+name+'"/></svg>'
const names=['BONK','WIF','POPCAT','PENGU','MEW','JUP','PYTH','JTO','ORCA','WEN']
const sheet=$('#sheet'), area=$('#content')
const product=values=>values.reduce((a,b)=>a*b,1)
const label = v => (v>0 && v<.001 ? '<0.001' : String(+v.toFixed(3)))+'×'
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
const small=matchMedia('(max-width:760px)')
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
function observeMarket(record,view){
  if(view)view.textContent='Checking market caps…'
  import('./readings.mjs?v=6').then(m=>m.observe(record,view,o=>{
    if(!saved.includes(o))return false
    // A delayed quote must never overwrite a newer edit from another tab.
    try{
      const records=JSON.parse(localStorage.getItem(key)||'[]')
      const match=records.find(v=>v.id===o.id)
      if(!match||JSON.stringify(match.tokens)!==JSON.stringify(o.tokens))return false
      if(match.start){o.start=match.start;return true}
      match.start=o.start
      localStorage.setItem(key,JSON.stringify(records))
      return true
    }catch{return false}
  })).catch(()=>{if(view)view.textContent='Market data unavailable.'})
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
function openPanel(type){
  if(type==='build'){if(sheet.open)dismiss();Composer.build();return}
  if(type!=='saved')return
  $('#sheetTitle').textContent='My indices'
  collection()
  sheet.scrollTop=0
  if(!sheet.open)sheet.showModal()
  $('#close').focus({preventScroll:true})
}
function edit(source, apply){
  area.innerHTML='<p>Set each token’s market cap multiplier to two decimal places. The calculator rounds the result to three decimal places</p><form id="editor" novalidate>'+
    source.map(({t,m},i)=>`<div class="lined row"><label for="m${i}">${esc(t)}</label><div class="step">
    <button type="button" data-delta="-0.25" aria-label="Lower ${esc(t).replaceAll('"','&quot;')}">−</button>
    <input id="m${i}" type="text" inputmode="decimal" maxlength="12" autocomplete="off" value="${m}"><span class="times">×</span>
    <button type="button" data-delta="0.25" aria-label="Raise ${esc(t).replaceAll('"','&quot;')}">+</button></div></div>`).join('')+
    '<div class="summary row"><span>Index</span><output id="editTotal"></output></div><div class="warning" id="error" role="alert"></div><button type="button" class="reset" id="reset">Reset all to 2×</button><button class="action primary">Apply multipliers</button></form>'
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
    apply(values.map(read))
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
