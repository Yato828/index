const root = document.querySelector('#pairing')
const steps = [...root.querySelectorAll('article')]

// Only the quote is a real coin. The star stands for the visitor’s new mint.
function badge(x, brand = false) {
  return `<g transform="translate(${x} 92)"><g class="drift">
    <circle r="51" fill="white" filter="url(#lift)"/>
    ${brand ? '<image href="symbol.svg" x="-33" y="-26" width="66" height="52"/>'
      : '<circle r="46" fill="url(#mint-gloss)"/><use color="white" href="#star" x="-29" y="-29" width="58" height="58" fill="white"/>'}
  </g></g>`
}
function route(d,delay=0) {
  return `<path d="${d}" class="rail"/><circle r="6" fill="#1359f5" stroke="white" stroke-width="3">
    <animateMotion path="${d}" dur="2.4s" begin="-${delay}s" repeatCount="indefinite"/></circle>`
}
function stack(x,n,label) {
  const top = 254 - 48*n
  return `<g transform="translate(${x} 0)">
    <text class="big" y="${top-38}">${n}×</text>
    ${Array.from({length:n},(_,i)=>`<g class="layer" style="--delay:${(i+n)*.27}s">
      <g transform="translate(0 ${206-i*48})">
        <path d="M-64 0v27a64 18 0 0 0 128 0V0Z" fill="url(#rim)"/>
        <ellipse rx="64" ry="18" fill="#f5fbff" stroke="#1359f5" stroke-width="3"/>
        <ellipse rx="53" ry="12" fill="#d1e7ff"/>
      </g></g>`).join('')}
    <text y="307">${label}</text>
  </g>`
}
const scenes = [
  `<defs>
     <filter id="lift" x="-50%" y="-50%" width="200%" height="220%"><feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#1359f5" flood-opacity=".22"/></filter>
     <linearGradient id="mint-gloss" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#67c9ff"/><stop offset="1" stop-color="#164de3"/></linearGradient>
     <linearGradient id="rim"><stop stop-color="#0b45d9"/><stop offset=".5" stop-color="#2674ff"/><stop offset="1" stop-color="#0b45d9"/></linearGradient>
   </defs>
   ${route('M102 114 C102 226 270 149 270 240')}
   ${route('M438 114 C438 226 270 149 270 240',.5)}
   ${badge(102)}${badge(438,true)}
   <text x="102" y="24">Your coin</text><text x="438" y="24">$MEMAQ</text>
   <ellipse cx="270" cy="294" rx="126" ry="36" class="ripple"/>
   <path fill="url(#rim)" d="M135 246v40a135 32 0 0 0 270 0v-40Z"/>
   <ellipse cx="270" cy="246" rx="135" ry="32" fill="white" stroke="#1359f5" stroke-width="3"/>
   <ellipse cx="270" cy="246" rx="107" ry="23" fill="#dcf1ff"/>
   <text x="270" y="303" fill="white">PumpSwap pool</text>
   <text x="270" y="358" class="subline">After migration</text>`,
  `<text x="270" y="28">Your fee index weight</text>
   ${stack(98,1,'Launch')}${stack(270,2,'1 day')}${stack(442,3,'2+ days')}
   <text x="270" y="353" class="subline">Qualifying days in the last week</text>`,
  `<text x="270" y="30">Example round · 3 SOL</text>
   <g transform="translate(78 55)">
     ${Array.from({length:6},(_,i)=>`<rect x="${i*65}" y="0" rx="8" width="59" height="22" fill="${i<3?'#1359f5':'white'}"/>`).join('')}
   </g>
   <text x="270" y="117" class="subline">Your 3× weight · 3 of 6 shares</text>
   <text x="270" y="171" class="big">1.5 SOL</text>
   ${route('M270 192 C270 228 146 202 146 261')}
   ${route('M270 192 C270 228 394 202 394 261')}
   <g filter="url(#lift)">
    <rect x="25" y="251" width="490" height="108" rx="29" fill="#1359f5"/>
    <path d="M270 271v68" stroke="white" opacity=".45"/>
   </g>
   <g fill="white">
     <text x="146" y="291">Your wallet</text><text x="394" y="291">Buyback budget</text>
     <text x="146" y="334" class="allocation">0.75 SOL</text><text x="394" y="334" class="allocation">0.75 SOL</text>
   </g>`
]
steps.forEach((step,i)=>{
  step.querySelector('figure').innerHTML = `<svg viewBox="0 0 540 370" aria-hidden="true">${scenes[i]}</svg>`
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
