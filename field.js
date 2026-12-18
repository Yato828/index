'use strict'
// Polar grid around the index. The same attraction field follows a pointer or the active token.
;(()=>{
  if(!window.CanvasRenderingContext2D)return
  const field=document.createElement('canvas')
  field.id='field';field.width=field.height=900;field.setAttribute('aria-hidden','true')
  diagram.prepend(field)
  const c=field.getContext('2d')
  const dots=Array.from({length:480},(_,i)=>{
    const angle=i*2.39996323, r=100+182*Math.sqrt(i/480)
    return {x:Math.cos(angle)*r,y:Math.sin(angle)*r,r}
  })
  let px=0,py=0,strength=0,tracking=false,visible=false,id,last=0
  diagram.addEventListener('pointermove',e=>{
    const b=diagram.getBoundingClientRect()
    px=(e.clientX-b.left)*600/b.width-300
    py=(e.clientY-b.top)*600/b.height-310
    tracking=true
  })
  diagram.addEventListener('pointerleave',()=>tracking=false)
  function tick(t){
    if(!visible||reduced.matches||document.hidden)return
    id=requestAnimationFrame(tick)
    if(t-last<32)return
    last=t
    c.setTransform(1.5,0,0,1.5,450,465)
    c.clearRect(-300,-310,600,600)
    strength+=((tracking?1:0)-strength)*.14
    const active=playing?points[Math.floor(elapsed/920)]:null
    const phase=elapsed%920/920
    const pull=active?Math.sin(phase*Math.PI)**2:0
    const ax=active?active.x*(1-phase):0,ay=active?active.y*(1-phase):0
    c.rotate(.06*Math.sin(t*.00027))
    c.fillStyle='#101010'
    for(const p of dots){
      const dx=px-p.x,dy=py-p.y
      const local=strength*Math.max(0,1-(dx*dx+dy*dy)/18000)**2
      const sweep=pull*Math.max(0,1-((ax-p.x)**2+(ay-p.y)**2)/17000)
      const wave=Math.sin(p.r*.036-t*.0016)
      const scale=1+.022*wave
      const x=p.x*scale-dx*local*.57+(ax-p.x)*sweep*.5
      const y=p.y*scale-dy*local*.57+(ay-p.y)*sweep*.5
      if(Math.abs(y)>284||Math.abs(x)>292)continue
      c.globalAlpha=.14+.068*wave+.5*local+.38*sweep
      c.beginPath();c.arc(x,y,1.06+local*1.4+sweep,0,Math.PI*2);c.fill()
    }
  }
  function resume(){
    cancelAnimationFrame(id)
    if(reduced.matches){field.width=900;return}
    tick(performance.now())
  }
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;resume()}).observe(diagram)
  document.addEventListener('visibilitychange',resume)
  reduced.addEventListener('change',resume)
})()
