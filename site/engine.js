'use strict'
;(()=>{
  const big=(op)=>'<span class="limits"><sup>n</sup><span>'+op+'</span><sub>i=1</sub></span>'
  const equations=[
    ['Market cap multiplier','Rᵢ(t) = <span class="frac"><span>MCᵢ(t)</span><span>MCᵢ(0)</span></span>','Divide the current market cap by the market cap at index launch.'],
    ['Log multiplier','Lᵢ(t) = ln Rᵢ(t)','Take the natural logarithm of each positive ratio.'],
    ['Sum of logs','S(t) = '+big('∑')+' Lᵢ(t)','Add the log multipliers across all selected tokens.'],
    ['Multiplier','M(t) = exp(S(t))','Exponentiate the sum to recover the product.'],
    ['Index value','G(t) = G₀ × '+big('∏')+' Rᵢ(t)','Multiply the starting index value by that product.']
  ]
  for(const list of $$('.math-list')){
    const home=list.closest('#engine')
    list.innerHTML=equations.map(([name,formula,description])=>`<div class="formula-line"><div class="math-expression">${formula}</div><div><b>${name}</b>${home?'<output></output>':'<p>'+description+'</p>'}</div></div>`).join('')
  }
  const scenarios={growth:[2,3,4,2,5],surge:[2,5,5,4,5],double:[2,2,2,2,2],half:[2,2,2,2,.5],loss:[.8,.8,.8,.8,.8]}
  const decimals=x=>String(+x.toFixed(3))
  const fields=tokens.map((_,i)=>{
    const label=document.createElement('label')
    label.innerHTML='<span></span><small></small><input type="range" min="0" max="10" step="0.01"><output></output>'
    $('#factors').append(label)
    const el=label.querySelector('input')
    el.oninput=()=>{
      const values=defaults()
      values[i]=Number(el.value)
      setMultipliers(values,i)
    }
    return el
  })
  function update(index){
    const snapshots=tokens.some(v=>v.snapshot)
    const launchCaps=tokens.map(v=>v.base)
    const currentCaps=tokens.map(({base,m})=>base*m)
    const values=defaults()
    const value=product(values)
    const factor=values[index]
    const sum=value?values.reduce((s,f)=>s+Math.log(f),0):null
    fields.forEach((f,i)=>{
      const token=tokens[i],ticker=f.parentElement.firstElementChild
      ticker.textContent=token.t
      ticker.title=token.mint||token.t
      f.setAttribute('aria-label',token.t+' market cap multiplier')
      f.previousElementSibling.title=token.snapshot?'Starting market cap from the latest available data':'Default starting market cap'
      if(+f.value!==values[i]) f.max=Math.max(10,Math.ceil(values[i]))
      f.value=values[i]
      f.previousElementSibling.textContent=capUSD.format(launchCaps[i])+(snapshots&&!token.snapshot?'*':'')+' → '+capUSD.format(currentCaps[i])
      f.nextElementSibling.textContent=label(values[i])
      f.setAttribute('aria-valuetext',label(values[i])+', '+f.previousElementSibling.textContent)
      f.style.setProperty('--filled',values[i]/f.max*100+'%')
      f.parentElement.classList.toggle('selected',i===index)
    })
    const preset=Object.keys(scenarios).find(key=>scenarios[key].every((v,i)=>v===values[i]))
    $$('[data-preset]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.preset===preset))
    $('#expression').textContent=values.join(' × ')+(Math.abs(value-Number(decimals(value)))>1e-10?' ≈ ':' = ')+label(value)
    const live=[tokens[index].t+' · '+capUSD.format(currentCaps[index])+' / '+capUSD.format(launchCaps[index])+' = '+label(factor),factor?decimals(Math.log(factor)):'Undefined',value?decimals(sum):'Undefined',value?label(value):'Direct product: 0×',label(value)]
    $$('#engine .formula-line output').forEach((o,i)=>o.textContent=live[i])
    $('#factors .cap-key').textContent=snapshots?'Market cap · Start → Calculated'+(tokens.some(v=>!v.snapshot)?' · * Default':''):'Market cap · Default → Calculated'
    $('#log-note').textContent='MCᵢ(0) is the market cap at index launch. MCᵢ(t) is the calculated market cap. G₀ = 1. '+(value?'Your multipliers determine the market caps and index value.':'A zero multiplier has no real logarithm. The direct product is zero.')
  }
  $$('[data-preset]').forEach(btn=>btn.onclick=()=>{
    setMultipliers(scenarios[btn.dataset.preset],4)
    if(!reduced.matches)$('#expression').animate([{transform:'translateY(12px)',opacity:.35},{transform:'none',opacity:1}],{duration:340})
  })
  addEventListener('multipliers-changed',e=>update(e.detail))
  update(0)
})()
