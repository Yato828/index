const root = document.querySelector('#pairing')
const steps = [...root.querySelectorAll('article')]
function coin(name,x,y,r){
  const brand = name==='MEMAQ'
  const src = brand?'symbol.svg':'tokens/'+name+'.webp'
  const size = brand?r*1.32:r*2
  return `<g transform="translate(${x} ${y})"><g class="drift">
    <circle r="${r+4}" fill="white" filter="url(#lift)"/>
    <image href="${src}" x="${-size/2}" y="${-size/2}" width="${size}" height="${size}" style="clip-path:circle(50%)"/>
    </g></g>`
}
function route(d,delay=0,token=''){
  const marker = token ? coin(token,0,0,15) : '<circle r="7" fill="#1359f5" stroke="white" stroke-width="3"/>'
  return `<path d="${d}" class="rail"/><g>${marker}
    <animateMotion path="${d}" dur="2.6s" begin="-${delay}s" repeatCount="indefinite"/></g>`
}
const scenes = [
  `${route('M96 98 C96 260 238 146 249 269',0,'wif')}
   ${route('M444 98 C444 260 302 146 291 269',.7,'MEMAQ')}
   ${coin('wif',96,90,42)}${coin('MEMAQ',444,90,42)}
   <text x="96" y="30">$WIF</text><text x="444" y="30">$MEMAQ</text>
   <ellipse cx="270" cy="294" rx="125" ry="41" class="ripple"/>
   <path fill="#1359f5" d="M166 262v38a104 33 0 0 0 208 0v-38Z"/>
   <ellipse cx="270" cy="262" rx="104" ry="33" fill="white" stroke="#1359f5" stroke-width="3"/>
   ${coin('wif',245,253,26)}${coin('MEMAQ',295,253,26)}
   <text x="270" y="316" fill="white">Raydium pool</text>`,
  `<circle cx="270" cy="184" r="145" class="orbit"/>
   ${[['wif',92,94],['bonk',448,94],['pengu',92,272],['popcat',448,272]].map(([name,x,y],i)=>
      route('M270 184 Q'+x+' 184 '+x+' '+y,i*.6)+coin(name,x,y,38)+
      `<text x="${x}" y="${y+73}">$${name.toUpperCase()}</text>`).join('')}
   ${coin('MEMAQ',270,184,63)}
   <text x="270" y="280">$MEMAQ</text>`,
  `<g class="streams">${route('M68 107 Q68 184 270 184 T472 107',0,'MEMAQ')}
   ${route('M472 107 Q472 44 270 44 T68 107',1,'wif')}
   ${route('M270 184 V260')}</g>
   ${coin('MEMAQ',68,107,41)}${coin('wif',472,107,41)}
   <text x="270" y="100">Swap fee</text><text x="270" y="145" class="big">0.25%</text>
   <rect x="50" y="238" width="440" height="110" rx="28" fill="#1359f5" filter="url(#lift)"/>
   <path d="M270 257v72" stroke="white" opacity=".4"/>
   <g fill="white"><text x="160" y="275">All LPs (84%)</text><text x="380" y="275">Your 10%</text>
   <text x="160" y="322" class="big" >$21.00</text><text x="380" y="322" class="big" >$2.10</text></g>`
]
steps.forEach((step,i)=>{
  const figure = step.querySelector('figure')
  figure.innerHTML = `<svg viewBox="0 0 540 370" aria-hidden="true">
    ${i===0?'<defs><filter id="lift" x="-50%" y="-50%" width="200%" height="220%"><feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#1359f5" flood-opacity=".22"/></filter></defs>':''}
    ${scenes[i]}</svg>`
})

const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const visible = new Set()
const observer = new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(entry.isIntersecting) visible.add(entry.target)
    else visible.delete(entry.target)
  }
  syncMotion()
})
root.querySelectorAll('figure svg').forEach(svg=>observer.observe(svg))
function syncMotion(){
  for(const svg of root.querySelectorAll('figure svg')){
    const playing = !reduced.matches && visible.has(svg)
    svg.parentElement.classList.toggle('still',!playing)
    if(!playing) svg.pauseAnimations()
    else svg.unpauseAnimations()
  }
}
reduced.onchange = syncMotion
syncMotion()

let active = -1
function selectScene(){
  const distances = steps.map(step=>{
    const rect = step.querySelector('.chapter').getBoundingClientRect()
    return Math.abs(rect.top+rect.height/2-innerHeight/2)
  })
  const current = distances.indexOf(Math.min(...distances))
  if(current===active)return
  active = current
  steps.forEach((step,i)=>step.classList.toggle('current',i===active))
}
window.addEventListener('scroll',selectScene,{passive:true})
window.addEventListener('resize',selectScene)
selectScene()
