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
// Connect just the two snapshots in this example, without inventing a price history.
const growth = 'M96 228 C252 228 288 124 444 124'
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
  `<defs>
     <linearGradient id="cap-fill" x1="0" y1="0" x2="0" y2="1">
       <stop stop-color="#1365fa" stop-opacity=".5"/><stop offset="1" stop-color="#1365fa" stop-opacity="0"/>
     </linearGradient>
   </defs>
   <text x="96" y="135">Starting cap</text>
   <text x="96" y="190" class="big">$50K</text>
   <text x="444" y="31">Cap this round</text>
   <text x="444" y="86" class="big">$100K</text>
   <path d="${growth} V277 H96Z" fill="url(#cap-fill)"/>
   <path d="M96 228H444V124" fill="none" stroke="white" stroke-width="3" stroke-dasharray="5 9"/>
   <path d="${growth}" fill="none" stroke="#1359f5" stroke-width="6"/>
   <circle cx="444" cy="124" r="14" class="cap-pulse"/>
   <g fill="#1359f5" stroke="white" stroke-width="5">
     <circle cx="96" cy="228" r="12"/><circle cx="444" cy="124" r="12"/>
   </g>
   <g opacity="0">
     <animateMotion path="${growth}" dur="4.8s" repeatCount="indefinite" rotate="auto"/>
     <animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes="0;.09;.19;.81;.91;1" dur="4.8s" repeatCount="indefinite"/>
     <path d="M-24 -19 30 0 -24 19 -13 0Z" fill="white" stroke="#1359f5" stroke-width="3" stroke-linejoin="round"/>
     <path d="M-14 -2 27 0 -15 7 -11 0Z" fill="#78baff"/>
   </g>
   <rect x="105" y="280" rx="37" width="330" height="74" fill="#1359f5" filter="url(#lift)"/>
   <text x="270" y="329" class="allocation" fill="white">2× fee weight</text>`,
  `<text x="270" y="30">Example round · 3 SOL</text>
   <g transform="translate(34 50)">
     <rect width="76" height="44" rx="14" fill="white"/>
     <rect x="84" width="152" height="44" rx="14" fill="#1359f5"/>
     <rect x="244" width="228" height="44" rx="14" fill="white"/>
     <text x="38" y="30">1×</text><text x="160" y="30" fill="white">You · 2×</text><text x="358" y="30">3×</text>
   </g>
   <text x="270" y="131" class="subline">Your share · 2 of 6</text>
   <text x="270" y="180" class="big">1 SOL</text>
   ${route('M270 192 C270 228 146 202 146 261')}
   ${route('M270 192 C270 228 394 202 394 261')}
   <g filter="url(#lift)">
    <rect x="25" y="251" width="490" height="108" rx="29" fill="#1359f5"/>
    <path d="M270 271v68" stroke="white" opacity=".45"/>
   </g>
   <g fill="white">
     <text x="146" y="291">Your wallet</text><text x="394" y="291">Buyback budget</text>
     <text x="146" y="334" class="allocation">0.50 SOL</text><text x="394" y="334" class="allocation">0.50 SOL</text>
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
