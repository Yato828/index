import {drawCoin} from './metal.mjs?v=1'
const {sin,cos,abs,PI}=Math
function coinFace(ctx,img,symbol,tilt,bank,light,twist,shine){
  const width=ctx.canvas.width
  ctx.setTransform(1,0,0,1,0,0)
  ctx.clearRect(0,0,width,width)
  ctx.translate(width/2,width/2)
  ctx.scale(width/222,width/222)
  const face=ctx=>{
    const crop=Math.min(img.naturalWidth,img.naturalHeight)
    ctx.drawImage(img,(img.naturalWidth-crop)/2,(img.naturalHeight-crop)/2,crop,crop,-91,-91,182,182)
  }
  drawCoin(ctx,face,tilt,bank,light,twist,shine,152,symbol)
}

const hero=document.querySelector('.hero')
const stage=document.querySelector('#coinscape')
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
const pieces=[]
const mouse={x:0,y:0,u:0,v:0}
let time=0,last=0,visible=true,frame=0
let burstStart=0,previousPaint=0
const reducedSize=matchMedia('(max-width:760px)')
const flight=document.querySelector('#flight')
const plane=document.querySelector('#plane')
const plumes=flight.querySelectorAll('.plume')
const clouds=hero.querySelectorAll('.clouds')
let width=hero.clientWidth,height=hero.clientHeight
new ResizeObserver(([{contentRect:r}])=>{
  width=r.width
  height=r.height
}).observe(hero)
function wind(){
  const narrow=width<=550
  const path=u=>[
    width*(u*1.36-.15),
    height*(narrow ? .135 : .156)+height*((narrow ? .10 : .31)*Math.pow(2*u-1,2)-.066*sin(u*PI)-.13*(u-.5)+.026*sin(3*PI*u))
  ]
  const t=((time+2)%26)/13
  flight.style.opacity=t<1&&!reduced.matches?String(Math.min(1,(1-t)*7)):0
  if(t>=1||reduced.matches)return
  const [x,y]=path(t)
  const [xx,yy]=path(t+.001)
  plane.setAttribute('transform','translate('+x+' '+y+') rotate('+Math.atan2(yy-y,xx-x)*180/PI+') scale('+(narrow ? .49 : .76)+')')
  plumes.forEach((p,k)=>{
    const [a,b]=path(t-.27)
    const [c,d]=path(t-.135)
    const offset=(k?1:-1)*(narrow?2:4)
    p.setAttribute('d','M'+a+' '+(b+offset*2.5)+' Q'+(2*c-(a+x)*.5)+' '+(2*d-(b+y)*.5+offset*1.6)+' '+(x-10)+' '+(y+offset))
  })
}
const layout=[
  // symbol, horizontal position, height, diameter in percent of the stage width,
  // yaw, bank, orientation of the artwork
  ['WIF',11,43,13.4, .62,-.45,.17],
  ['BONK',89,38,12.5,-.66,.50,-.23],
  ['POPCAT',23,78,8.9,-.45,.44,-.2],
  ['PENGU',76,80,9.6,.55,-.34,.18],
  ['MEW',21,15,6.4,.48,.42,-.16],
  ['WEN',79,14,6.2,-.61,-.41,.15]
]
function draw(t){
  frame=0
  if(!reduced.matches&&t-previousPaint<15){start();return}
  previousPaint=t
  const dt=Math.min(.045,(t-last)/1000||.016)
  last=t
  if(!reduced.matches)time+=dt
  const amount=1-Math.exp(-dt*6)
  mouse.u+=(mouse.x-mouse.u)*amount
  mouse.v+=(mouse.y-mouse.v)*amount
  wind()
  const scroll=Math.min(1,Math.max(0,-hero.getBoundingClientRect().top/height))
  clouds.forEach((cloud,i)=>{
    const depth=i?1:.42
    cloud.style.transform=reduced.matches?'none':
      'translate3d('+(mouse.u*depth*-21)+'px,'+(depth*(scroll*50+mouse.v*-10))+'px,0)'
  })
  for(const p of pieces){
    const {el,idx,ctx,img,symbol,bank,angle,twist}=p
    const ph=time*(1.25+idx*.06)+idx*1.96
    const parallax=reduced.matches?0:1-idx*.11
    const motion=reduced.matches?0:1
    const entry=1-Math.min(1,Math.max(0,(time-burstStart-idx*.043)/1.24))
    const intro=reduced.matches?0:entry**3
    // The entrance sweeps in from the sky.
    const side=idx%2===0?-1:1
    const dx=intro?side*stage.clientWidth*.28:0
    const dy=intro?(idx>3?-110:135):0
    const arc=sin(PI*intro)*.28
    const range=reducedSize.matches ? .62 : 1
    const x=range*(motion*8*cos(ph*.72)+mouse.u*parallax*19)+dx*intro-dy*arc
    const y=range*(motion*(9+idx*.6)*sin(ph)+mouse.v*parallax*14)+dy*intro-abs(dx)*arc*.85
    const scale=1-.99*intro
    const yaw=angle+motion*.15*sin(ph*.87)+mouse.u*parallax*.18+Math.sign(angle)*(-intro*PI*2)
    const roll=bank+motion*.095*cos(ph*.77)
    el.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+scale+')'
    const shine=reduced.matches?0:Math.max(0,cos(time*1.25+idx*2.39))**46
    coinFace(ctx,img,symbol,yaw,roll,.5+sin(ph*.73)*.95+yaw,twist,shine)
  }
  if(!reduced.matches&&visible&&!document.hidden)start()
}
function start(){if(!frame)frame=requestAnimationFrame(draw)}
reduced.addEventListener('change',start)
start()
hero.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch')return
  const r=hero.getBoundingClientRect()
  mouse.x=(e.clientX-r.left)/r.width*2-1
  mouse.y=(e.clientY-r.top)/r.height*2-1
})
hero.addEventListener('pointerleave',()=>{mouse.x=mouse.y=0})
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)start()}).observe(hero)
document.addEventListener('visibilitychange',start)

burstStart=time
await Promise.all(layout.map(async ([symbol,left,top,size,angle,bank,twist],idx)=>{
  const img=new Image()
  img.src='tokens/'+symbol.toLowerCase()+'.webp'
  try{await img.decode()}catch{return}
  const el=document.createElement('span')
  el.className='float f-'+symbol
  el.style.cssText='--x:'+left+'%;--y:'+top+'%;--size:'+size+'%'
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=idx<2?440:280
  const ctx=canvas.getContext('2d')
  el.append(canvas)
  pieces.push({el,idx,ctx,img,symbol,angle,bank,twist})
  stage.append(el)
  start()
}))
