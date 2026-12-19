// Orthographic view of a cylinder. The cap's projected radius follows cos(yaw),
// while the exposed edge and the reeding follow sin(yaw).
const {sin, cos, abs, PI}=Math
function coinFace(ctx,img,symbol,tilt,bank,light,twist,shine){
  const width=ctx.canvas.width
  ctx.setTransform(1,0,0,1,0,0)
  ctx.clearRect(0,0,width,width)
  ctx.translate(width/2,width/2)
  ctx.scale(width/222,width/222)
  ctx.rotate(bank)
  const front=cos(tilt)>0
  const r=Math.max(.001,abs(cos(tilt))),x=Math.sign(sin(tilt)||1)*(front?1:-1),depth=13*abs(sin(tilt))
  const gradient=(a,b,c,d,colors)=>{
    const g=ctx.createLinearGradient(a,b,c,d)
    colors.forEach(([stop,color])=>g.addColorStop(stop,color))
    return g
  }
  const disc=(radius,paint)=>{
    ctx.beginPath()
    ctx.arc(0,0,radius,0,2*PI)
    ctx.fillStyle=paint
    ctx.fill()
  }
  const rim=gradient(0,-100,0,100,[
    [0,'#5a6981'],[.08,'#e6f5ff'],[.2,'#fff'],[.28,'#8193ac'],
    [.40,'#475572'],[.56,'#a7bbd2'],[.62,'white'],[.68,'#a6c0db'],[.83,'#516280'],[.96,'#a6bed8'],[1,'#effaff']
  ])
  ctx.save()
  ctx.scale(x,1)
  ctx.beginPath()
  ctx.ellipse(-depth,0,100*r,100,0,PI*.5,PI*1.5)
  ctx.ellipse(depth,0,100*r,100,0,PI*1.5,PI*2.5)
  ctx.closePath()
  ctx.fillStyle=rim
  ctx.fill()
  // Grooves move with the coin instead of sliding on a fixed screen-space mask.
  ctx.beginPath()
  const spacing=2*PI/152
  for(let a=-PI/2+(tilt*x%spacing);a<PI/2;a+=spacing){
    const y=sin(a)*99.6,sx=-r*99.6*cos(a)
    ctx.moveTo(sx-depth+1,y);ctx.lineTo(sx+depth,y)
  }
  ctx.lineWidth=1.6
  ctx.strokeStyle='rgba(7,18,40,.47)'
  ctx.stroke()
  ctx.translate(0,.9)
  ctx.lineWidth=.85
  ctx.strokeStyle='rgba(255,255,255,.72)'
  ctx.stroke()
  ctx.restore()
  ctx.translate(x*depth,0)
  ctx.scale(r,1)
  const sheen=ctx.createConicGradient(light-bank,0,0)
  const palette=['#fbffff','#99b4d1','#f7fbff','#7587a3','#f2f9ff','#fff','#a1b2cc','#677991','#e0eeff','#fff','#839cb7','#fbffff']
  palette.forEach((color,i)=>sheen.addColorStop(i/(palette.length-1),color))
  disc(100,'#8095b1')
  disc(99,sheen)
  disc(93,gradient(-55,-88,40,89,[[0,'#546783'],[.5,'#adbed7'],[1,'#fff']]))
  disc(90.5,'#fff')
  ctx.save()
  ctx.clip()
  if(front){
    ctx.rotate(twist)
    const crop=Math.min(img.naturalWidth,img.naturalHeight)
    ctx.drawImage(img,(img.naturalWidth-crop)/2,(img.naturalHeight-crop)/2,crop,crop,-91,-91,182,182)
    ctx.rotate(-twist)
  }else{
    disc(91,'#1157f4')
    ctx.fillStyle='white'
    ctx.textBaseline='middle';ctx.textAlign='center'
    ctx.font='900 '+(symbol.length>4?'32':'44')+'px "DM Sans"'
    ctx.fillText('$'+symbol,0,2,152)
  }
  const shift=sin(light)*87
  ctx.fillStyle=gradient(shift-135,-64,shift+135,55,[[0,'#102a541c'],[.3,'#ffffff02'],[.46,'#ffffff35'],[.6,'#ffffff00'],[1,'#102a5428']])
  ctx.fillRect(-100,-100,200,200)
  ctx.restore()
  if(shine>0 && r>.45){
    // A reflection travels along the projected rim, not across the token artwork.
    const a=-1.95-bank+.34*sin(light*2)
    ctx.translate(95*cos(a),95*sin(a))
    ctx.scale(1/r,1)
    ctx.rotate(-bank)
    ctx.scale(shine,shine)
    const glow=ctx.createRadialGradient(0,0,0,0,0,26)
    glow.addColorStop(0,'white')
    glow.addColorStop(.3,'#e7faffaa')
    glow.addColorStop(1,'#d1f4ff00')
    disc(26,glow)
    ctx.beginPath()
    ctx.moveTo(0,-22)
    for(let i=0;i<4;i++){
      ctx.quadraticCurveTo(1,-1,22,0)
      ctx.rotate(PI/2)
    }
    ctx.fillStyle='white'
    ctx.fill()
  }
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
  ['MEW',26,17,6.4,.48,.42,-.16],
  ['WEN',74,15,6.2,-.61,-.41,.15]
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
  let moving=false
  for(const p of pieces){
    const {el,idx,ctx,img,coin,bank,angle,twist}=p
    const ph=time*(1.25+idx*.06)+idx*1.96
    const parallax=reduced.matches?0:1-idx*.11
    const motion=reduced.matches?0:1
    const entry=1-Math.min(1,Math.max(0,(time-burstStart-idx*.043)/1.24))
    const intro=reduced.matches?0:entry**3
    const spin=p.flip?Math.min(1,Math.max(0,(t-p.flip)/600)):0
    if(p.flip&&spin===1){
      p.flip=0
      if(!document.querySelector('dialog[open]')&&visible)window.openMemaqPair(coin)
    }else if(p.flip)moving=true
    const jump=sin(spin*PI)
    // Each coin can be flicked out of its resting orbit. Substeps keep the
    // spring stable even after a slow frame on mobile.
    if(!p.drag){
      for(let j=0;j<3;j++)for(const axis of [p.horizontal,p.vertical]){
        const h=dt/3
        axis.speed-=(axis.dist*112+axis.speed*12)*h
        axis.dist+=axis.speed*h
      }
    }
    p.hover+=((p.active&&!reduced.matches?1:0)-p.hover)*(1-Math.exp(-dt*10))
    // The entrance sweeps in from the sky.
    const side=idx%2===0?-1:1
    const dx=intro?side*stage.clientWidth*.28:0
    const dy=intro?(idx>3?-110:135):0
    const arc=sin(PI*intro)*.28
    const range=reducedSize.matches ? .62 : 1
    const x=range*(motion*8*cos(ph*.72)+mouse.u*parallax*19)+dx*intro-dy*arc
    const y=range*(motion*(9+idx*.6)*sin(ph)+mouse.v*parallax*14)-36*jump+dy*intro-abs(dx)*arc*.85
    const scale=1+p.hover*.14+jump*.23-.99*intro
    const yaw=angle*(1-p.hover*.78)+motion*.15*sin(ph*.87)+mouse.u*parallax*.18+Math.sign(angle)*(spin*PI*2-intro*PI*2)
    const roll=bank*(1-p.hover*.56)+motion*.095*cos(ph*.77)
    const inertia=p.horizontal.speed*.0025+p.horizontal.dist*.01
    el.style.transform='translate3d('+(x+p.horizontal.dist)+'px,'+(y+p.vertical.dist)+'px,0) scale('+scale+')'
    const shine=reduced.matches?0:Math.max(0,cos(time*1.25+idx*2.39))**46
    coinFace(ctx,img,coin.symbol,yaw+inertia,roll+p.vertical.dist*.004,.5+sin(ph*.73)*.95+yaw,twist,shine)
  }
  if((!reduced.matches&&visible&&!document.hidden)||moving)start()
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

const featured=await window.featured
burstStart=time
await Promise.all(layout.map(async ([symbol,left,top,size,angle,bank,twist],idx)=>{
  const coin=featured.find(c=>c.symbol===symbol)
  if(!coin)return
  const img=new Image()
  img.src=coin.icon
  try{await img.decode()}catch{return}
  const el=document.createElement('button')
  el.className='float f-'+symbol
  el.style.cssText='--x:'+left+'%;--y:'+top+'%;--size:'+size+'%'
  el.setAttribute('aria-label',coin.name+' · $'+coin.symbol+' pair preview')
  el.dataset.ticker='$'+coin.symbol
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=idx<2?440:280
  const ctx=canvas.getContext('2d')
  el.append(canvas)
  const piece={el,idx,ctx,img,coin,angle,bank,twist,hover:0,active:false,flip:0,
    horizontal:{dist:0,speed:0},vertical:{dist:0,speed:0}}
  let dragged=false
  el.onpointerdown=e=>{
    dragged=false
    if(reduced.matches||e.button!==0||!e.isPrimary||piece.flip)return
    el.setPointerCapture(e.pointerId)
    piece.drag={x:e.clientX,y:e.clientY,last:e.timeStamp}
  }
  el.onpointermove=e=>{
    const drag=piece.drag
    if(!drag||!e.isPrimary)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(!dragged&&Math.hypot(dx,dy)<6)return
    dragged=true
    el.classList.add('grabbed')
    const dt=Math.max(8,e.timeStamp-drag.last)
    for(const [axis,delta] of [[piece.horizontal,dx],[piece.vertical,dy]]){
      axis.dist=Math.max(-155,Math.min(155,axis.dist+delta))
      axis.speed=Math.max(-920,Math.min(920,delta*1000/dt))
    }
    Object.assign(drag,{x:e.clientX,y:e.clientY,last:e.timeStamp})
  }
  el.onlostpointercapture=e=>{
    if(piece.drag&&e.timeStamp-piece.drag.last>75)piece.horizontal.speed=piece.vertical.speed=0
    el.classList.remove('grabbed')
    piece.drag=null
  }
  el.onpointerenter=e=>{if(e.pointerType!=='touch')piece.active=true}
  el.onpointerleave=()=>piece.active=false
  el.onclick=e=>{
    if(dragged&&e.detail)return
    if(pieces.some(p=>p.flip))return
    if(reduced.matches)window.openMemaqPair(coin)
    else {piece.flip=performance.now();start()}
  }
  pieces.push(piece)
  stage.append(el)
  start()
}))
