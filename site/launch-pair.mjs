import {chain} from './pair-chain.mjs?v=1'
import {coin,memaq,paint,shadow} from './story-art.mjs?v=2'

const canvas=document.querySelector('#launch .map canvas')
const ctx=canvas.getContext('2d')
const logo=document.querySelector('.artwork img')
const symbol=document.querySelector('#issue [name=symbol]')
const review=document.querySelector('[data-phase="1"]')
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const {cos,sin,PI}=Math
let visible=false,request=0,last=0,elapsed=0,strength=0
function mark(c){
  if(!logo.hidden&&logo.complete&&logo.naturalWidth){
    const size=Math.min(logo.naturalWidth,logo.naturalHeight)
    c.drawImage(logo,(logo.naturalWidth-size)/2,(logo.naturalHeight-size)/2,size,size,-91,-91,182,182)
    return
  }
  c.fillStyle=paint(c,-50,-85,56,87,'#598fff','#185df8','#063ab9')
  c.fillRect(-92,-92,184,184)
  const ticker=symbol.value.trim().toUpperCase()
  const text=ticker.length>4?ticker[0]:'$'+ticker
  c.textBaseline='middle';c.textAlign='center'
  c.font='850 '+(ticker?Math.min(94,205/text.length):104)+'px "DM Sans", sans-serif'
  c.fillStyle='white';c.fillText(text,0,6,146)
}

function draw(now){
  request=0
  const dt=last?Math.min((now-last)/1000,.05):0
  last=now
  if(!reduced.matches)elapsed+=dt
  // Reversing the review step mid-motion unwinds the same curve.
  const reviewing=review.getAttribute('aria-current')==='step'
  const direction=reviewing?1:-1
  strength=reduced.matches?Number(reviewing):Math.max(0,Math.min(1,strength+direction*dt*1.06))
  const taut=strength*strength*(3-2*strength)
  const t=elapsed*2*PI/7
  const spread=188+8*cos(t)+taut*12
  const dip=22+12*cos(t+1.4)-taut*10
  const ax=320-spread,ay=171-dip
  const bx=320+spread,by=171+dip
  const r=110
  ctx.setTransform(canvas.width/640,0,0,canvas.height/350,0,0)
  ctx.clearRect(0,0,640,350)
  shadow(ctx,ax,ay+83,137,73,.21);shadow(ctx,bx,by+84,137,73,.2)
  chain(ctx,ax+81,ay+4,bx-81,by-4,(1-taut)*(24-8*cos(t))+5,t)
  coin(ctx,mark,ax,ay,r,.38+.13*sin(t),-.23+.065*sin(t),t,Math.max(0,cos(t+.9))**54)
  coin(ctx,memaq,bx,by,r,-.41+.12*cos(t),.24+.065*sin(t),t+.6,Math.max(0,cos(t-2.3))**54)
  if(!reduced.matches)wake()
}
function wake(){
  if(!request&&visible&&!document.hidden)request=requestAnimationFrame(draw)
}
new IntersectionObserver(([entry])=>{
  visible=entry.isIntersecting
  last=0;wake()
}).observe(canvas)
new ResizeObserver(([{contentRect}])=>{
  if(!contentRect.width)return
  canvas.width=Math.min(1600,Math.round(contentRect.width*Math.max(2,devicePixelRatio)))
  canvas.height=Math.round(canvas.width*350/640)
  wake()
}).observe(canvas)
document.fonts.ready.then(wake)
document.addEventListener('visibilitychange',wake)
reduced.addEventListener('change',wake)
logo.addEventListener('load',wake)
logo.addEventListener('error',wake)
symbol.addEventListener('input',wake)
new MutationObserver(wake).observe(logo,{attributes:true,attributeFilter:['hidden','src']})
new MutationObserver(wake).observe(review,{attributes:true,attributeFilter:['aria-current']})
