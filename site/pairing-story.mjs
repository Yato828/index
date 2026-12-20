import {coin,kitten,memaq,sol,wallet,links,buyback,plane,paint,shadow} from './story-art.mjs?v=1'

const {PI,sin,cos}=Math
const tau=PI*2
const clamp=x=>Math.min(1,Math.max(0,x))
const unit=(x,a,b)=>clamp((x-a)/(b-a))
const ease=x=>x*x*(3-2*x)
const ramp=(x,a,b)=>ease(unit(x,a,b))
const bell=(x,mid,width)=>Math.exp(-(((x-mid)/width)**2))

// All quantities stay in an SVG overlay so type stays sharp at every pixel
// density. The canvas and text use the same coordinate system.
const captions=[
  `<text x="170" y="59">Your coin</text>
   <text x="470" y="59">$MEMAQ</text>
   <text x="320" y="454" class="result">Creator fees in <tspan fill="#0b4dd9">$MEMAQ</tspan></text>`,
  `<g text-anchor="start">
     <text x="48" y="68" class="legend">Fee weight</text>
     <text x="42" y="164" class="multiple">2×</text>
   </g>
   <text x="97" y="414" class="result">$50K</text>
   <text x="97" y="447" class="legend">Start</text>
   <text x="497" y="68" class="result cap">$100K</text>
   <text x="497" y="102" class="legend">Market cap</text>`,
  `<text x="320" y="59" class="result">3 SOL round</text>
   <text x="320" y="238" class="legend">2× weight</text>
   <text x="320" y="298" class="share">1 SOL</text>
   <text x="154" y="412" class="legend">Your wallet</text>
   <text x="154" y="457" class="amount">0.50 SOL</text>
   <text x="486" y="412" class="legend">Buyback budget</text>
   <text x="486" y="457" class="amount">0.50 SOL</text>`
]

// The pair closes once per cycle. Each collection crosses the edge of the
// pocket before the wallet settles back into position.
function pairing(c,t){
  const phase=t*tau
  const joined=ramp(t,0,.17)-ramp(t,.86,1)
  const offset=24*(1-joined)-4*bell(t,.18,.038)
  const bob=sin(phase)*4
  const fee=(t*2+.015)%1
  const travel=unit(fee,.26,.84)
  const impact=bell(fee,.826,.052)
  const blink=bell(t,.63,.018)
  const scale=1.04
  const roll=-.065-.055*impact
  const wx=320,wy=349
  wallet(c,wx,wy,scale,roll,impact,pocket=>{
    if(travel<=0||travel>=1)return
    const x=459-150*(1-(1-travel)**2)
    const y=176+42*travel+149*travel*travel
    const r=35*ramp(travel,0,.22)*(1-.14*ramp(travel,.66,1))
    coin(c,memaq,x,y,r,.62*cos(PI*travel),-.45+travel*.6,phase)
  })
  c.save()
  c.globalAlpha=joined
  links(c,320,165+bob,joined)
  c.restore()
  for(const side of [-1,1]){
    const x=320+side*(146+offset),y=166+bob+side*3*sin(phase*2)
    const tilt=-side*(.42+.13*cos(phase+side)+.36*(1-joined))
    const bank=side*(.22+.08*sin(phase*2))
    shadow(c,x+2,y+26,111,85,.23)
    coin(c,side===1 ? memaq : p=>kitten(p,blink),x,y,88,tilt,bank,.4+sin(phase+side),bell(t,side===1 ? .725 : .245,.035))
  }
}

// The craft follows the tangent of the same curve that drives the number.
// The route is an illustration between two snapshots, not price history.
function flight(c,t,stage){
  const p=ramp(t,.045,.68)
  const reset=ramp(t,.875,1)
  const x=u=>96+404*u
  const rise=u=>.68*u+.32*ease(u)-.057*sin(tau*u)
  const y=u=>340-164*rise(u)
  const a=u=>Math.atan2(y(u+.0005)-y(u-.0005),.404)
  const px=x(p),py=y(p)
  const length=Math.ceil(110*p)
  const line=(end,n)=>{
    c.beginPath();c.moveTo(x(0),y(0))
    for(let i=1;i<=n;i++)c.lineTo(x(end*i/n),y(end*i/n))
  }
  line(1,110)
  c.lineWidth=5;c.strokeStyle='#ffffff9c';c.stroke()
  if(length>0){
    c.save()
    c.globalAlpha=1-reset
    line(p,length)
    c.lineWidth=9;c.strokeStyle=paint(c,96,352,500,176,'#569eff','#1260ff','#0c49df')
    c.stroke()
    c.lineTo(px,425);c.lineTo(96,425);c.closePath()
    c.fillStyle=paint(c,0,181,0,414,'#2479ff68','#428fff35','#3282ef00')
    c.fill()
    c.restore()
  }
  for(const end of [0,1]){
    c.beginPath();c.arc(x(end),y(end),11,0,tau)
    c.fillStyle=end&&p<.98?'#98caff':'#105af5';c.fill()
    c.lineWidth=5;c.strokeStyle='#fff';c.stroke()
  }
  const roll=a(p)-.1-.045*cos(tau*t*2)
  const out=ramp(t,.79,.985)
  const enter=1-ramp(t,0,.11)
  const dx=out*244-enter*192
  const sx=px+dx,sy=py-12-out*72+enter*31+4*sin(tau*t*2)
  shadow(c,sx-4,sy+26,76,16,.18)
  plane(c,sx,sy,roll,.87+.1*sin(PI*p))
  // One value drives both counters. Fixed-width digits keep the positions
  // of the decimal point and multiplication sign stable throughout the climb.
  const cap=Math.round(100*(1+rise(p)))/2
  const weight=cap/50
  const number=(reduced.matches?weight:weight.toFixed(2))+'×'
  if(stage.multiple.textContent!==number){
    stage.multiple.textContent=number
    stage.cap.textContent='$'+cap+'K'
  }
  const opacity=ramp(t,0,.045)*(1-ramp(t,.951,1))
  stage.multiple.setAttribute('opacity',opacity)
  stage.cap.setAttribute('opacity',opacity)
}

// 3 SOL is six 0.50 SOL units. Only the middle two belong to this launch.
// One slips into the creator wallet, one is reserved for buying the coin.
function distribution(c,t){
  const phase=t*tau
  const lift=bell(t,.215,.105)
  const travel=ramp(t,.26,.68)
  const refill=ramp(t,.78,.935)
  const hit=bell(t,.664,.048)
  const rowY=128
  for(let i=0;i<6;i++){
    const x=100+88*i
    const own=i===2||i===3
    const z=own?(travel>0?refill:1):1
    if(own){
      c.beginPath();c.arc(x,rowY,34,0,tau)
      c.fillStyle='#4076c626';c.fill()
      c.strokeStyle='#f5fcffaa';c.lineWidth=2;c.stroke()
    }
    if(z<.002)continue
    c.save()
    if(!own)c.globalAlpha=.44-.16*lift
    const y=rowY+(own?-9*lift:2*sin(phase+(i-2.5)*.65))
    const radius=(own?38+lift*3:33)*z
    const yaw=(i<3?1:-1)*(.14+(own ? .26*lift : .32)+.12*cos(phase+i))
    coin(c,sol,x,y,radius,yaw,(i-2.5)*.07,phase)
    c.restore()
  }
  const left=154,right=486,cy=317
  function transfer(ctx,side){
    if(travel<=0||travel>=1)return
    const u=travel
    const x=320+side*(44+122*ramp(u,.12,.68))
    const y=rowY-8+209*u
    const size=(41-11*ramp(u,0,.29))*(1-ramp(u,.81,1))
    const tilt=side*(.39-.85*sin(PI*u))
    coin(ctx,sol,x,y,size,tilt,side*(.035+.33*sin(PI*u)),phase)
  }
  const scale=.94,roll=-.055-.08*hit
  wallet(c,left,cy,scale,roll,hit,pocket=>transfer(pocket,-1))
  transfer(c,1)
  buyback(c,right,cy-8,-.16+PI*ramp(t,.48,.87),phase,hit)
}

const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const stacked=matchMedia('(max-width:820px), (max-height:530px)')
const root=document.querySelector('#pairing')
const stages=[...root.querySelectorAll('article')].map((article,i)=>{
  const panel=article.querySelector('figure')
  panel.innerHTML=`<canvas aria-hidden="true"></canvas><svg viewBox="0 0 640 492" aria-hidden="true">${captions[i]}</svg>`
  const canvas=panel.querySelector('canvas')
  return {article,panel,chapter:article.querySelector('.chapter'),canvas,
    ctx:canvas.getContext('2d'),multiple:panel.querySelector('.multiple'),cap:panel.querySelector('.cap'),
    draw:[pairing,flight,distribution][i],period:[6800,6200,6600][i],
    poster:[.313,.73,.478][i],elapsed:0,visible:false}
})

function render(stage,t){
  const {ctx,canvas}=stage
  ctx.setTransform(canvas.width/640,0,0,canvas.height/492,0,0)
  ctx.clearRect(0,0,640,492)
  ctx.lineJoin=ctx.lineCap='round'
  stage.draw(ctx,t,stage)
}
const sizeObserver=new ResizeObserver(entries=>{
  for(const {target,contentRect} of entries){
    const stage=stages.find(s=>s.panel===target)
    const {canvas}=stage
    const width=Math.min(1600,Math.round(contentRect.width*Math.max(1.75,window.devicePixelRatio)))
    if(!width||canvas.width===width)continue
    canvas.width=width
    canvas.height=Math.round(width*492/640)
    render(stage,reduced.matches?stage.poster:stage.elapsed/stage.period)
  }
})
for(const s of stages)sizeObserver.observe(s.panel)

let active=-1,raf=0,last=0
function tick(now){
  raf=0
  const delta=last?Math.min(65,now-last):0
  last=now
  let again=false
  for(const stage of stages){
    if(!stage.running)continue
    again=true
    stage.elapsed=(stage.elapsed+delta)%stage.period
    render(stage,stage.elapsed/stage.period)
  }
  if(again)raf=requestAnimationFrame(tick)
}
function sync(){
  for(const [i,s] of stages.entries()){
    const run=s.visible&&(stacked.matches||active===i)&&!document.hidden&&!reduced.matches
    if(run&&!s.running){
      s.elapsed=0
      render(s,0)
    }
    s.running=run
    s.panel.classList.toggle('playing',run)
    if(reduced.matches)render(s,s.poster)
  }
  if(!raf&&stages.some(s=>s.running)){
    last=0;raf=requestAnimationFrame(tick)
  }
}
function selectScene(){
  const distances=stages.map(s=>{
    const rect=s.chapter.getBoundingClientRect()
    return Math.abs(rect.top+rect.height/2-innerHeight/2)
  })
  const i=distances.indexOf(Math.min(...distances))
  if(i===active)return
  active=i
  stages.forEach((s,j)=>s.article.classList.toggle('current',i===j))
  sync()
}
const visible=new IntersectionObserver(entries=>{
  for(const entry of entries){
    const stage=stages.find(s=>s.panel===entry.target)
    stage.visible=entry.isIntersecting
  }
  sync()
},{threshold:0})
for(const stage of stages)visible.observe(stage.panel)
window.addEventListener('scroll',selectScene,{passive:true})
window.addEventListener('resize',selectScene)
stacked.addEventListener('change',sync)
reduced.addEventListener('change',sync)
document.addEventListener('visibilitychange',sync)
selectScene()

// Repeat the same pair beside the flywheel, without adding a fourth timeline.
document.querySelectorAll('.cycle canvas').forEach((canvas,i)=>{
  const c=canvas.getContext('2d')
  c.scale(2.5,2.5)
  coin(c,i ? memaq : kitten,36,36,33,i ? -.42 : .42,i ? .19 : -.19,.27)
})
