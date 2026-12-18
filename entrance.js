/* One continuous sign, logo and index. All times are in milliseconds. */
const Entrance = (() => {
  const duration = 2110
  const speed = 1.56
  const clamp = t => Math.min(1,Math.max(0,t))
  const smooth = t => (t=clamp(t),t*t*(3-2*t))
  const ease = t => (t=clamp(t),t*t*t*(10-15*t+6*t*t))
  const out = t => 1-(1-clamp(t))**4
  const lerp = (a,b,t) => a+(b-a)*t
  const ink = '#101010'
  const paper = '#fcfcfa'
  const parts = {
    'header': [1310,535,-22],
    '.title-a': [1340,620,104],
    '.title-b': [1430,610,104],
    '.lead': [1570,500,21],
    '.ctas': [1660,450,18]
  }
  function reveal(time,selector) {
    const [delay,len,distance] = parts[selector]
    const q = clamp((time-delay)/len)
    const title = selector.startsWith('.title')
    return {alpha: title ? 1 : smooth(q*1.3), y:distance*(1-out(q)), title}
  }

  // The diagram's final size and position come from the responsive page.
  function draw(c, time, width, height, target, tokens, small) {
    const aim = ease((time-1040)/865)
    const opening = Math.min(width*.60,height*.38,398)/285
    const size = lerp(opening, target.size/600, aim) * (1-.054*Math.sin(Math.PI*smooth((time-924)/525)))
    const x = lerp(width/2,target.x,aim)
    const y = lerp(height/2+7*opening,target.y,aim)
    const turn = ease((time-70)/475)
    const iris = ease((time-88)/502)
    const spread = ease((time-1180)/733)
    const scale = lerp(54,80,spread)
    const R = scale * Math.pow((Math.hypot(width,height)*.514)/(54*opening), 1-iris)
    const outer = small ? 64 : 58
    const points = IndexMotion.layout(tokens.length)

    function disc(x,y,r,color) {
      if(r<=0)return
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill()
    }
    function type(str,x,y,size,color,weight=500,max=400) {
      c.font=weight+' '+size+'px "Helvetica Neue", Helvetica, Arial, sans-serif'
      c.fillStyle=color
      c.textAlign='center';c.textBaseline='middle'
      if('letterSpacing' in c)c.letterSpacing=(-size*.024)+'px'
      c.fillText(str,x,y,max)
    }

    c.save()
    c.translate(x,y)
    c.scale(size,size)
    // Short clockwise unfurl. A narrow bridge holds each bud until the line is taut.
    if(time>414)points.forEach(({angle,orbit},j)=>{
      const p = clamp((time-414-j*39)/414)
      if(!p)return
      const e = ease(p)
      const pop = Math.sin(clamp((p-.45)/.55)*Math.PI)
      const unfold = ease((time-1170-24*j)/695)
      const twist = -.69*(1-ease((time-401)/665)) + .114*Math.sin(Math.PI*unfold)
      const a = angle+twist
      const r = lerp(34.3*(.61+.39*e)+1.55*pop,outer,unfold)
      const d = lerp(108*e+7*pop,orbit,unfold)
      const line = lerp(18.36,small?2.55:2.15,unfold)
      c.save()
      c.rotate(a)
      c.lineWidth=line;c.strokeStyle=ink
      c.beginPath();c.moveTo(0,0);c.lineTo(d,0);c.stroke()
      if(p<.99&&d>scale-r)IndexMotion.neck(c,scale,r,d)
      c.translate(d,0)
      c.rotate(-a)
      const invert = ease((time-1390-j*40)/414)
      const border = small ? 2.6 : 2.1
      disc(0,0,r+border*.5*invert,ink)
      disc(0,0,(r-border*.5)*invert,paper)
      const textIn = smooth((time-1595-j*38)/252)
      if(textIn>0) {
        c.globalAlpha=textIn
        type(tokens[j].t,0,-(small?17:18)+8*(1-textIn),small?17:14,'#545452')
        type('×'+tokens[j].m,0,(small?16:12)+10*(1-textIn),small?37:33,ink,500,outer*1.67)
      }
      c.restore()
    })
    disc(0,0,R,ink)
    // The white mark becomes the multiplication sign in the first reading.
    const shift = ease((time-1240)/481)
    const enter = smooth((time-1510)/253)
    const handoff = smooth((time-1735)/78)
    const numberSize=R*.66
    if (handoff<1) {
      c.save()
      c.font='500 '+numberSize+'px "Helvetica Neue", Helvetica, Arial, sans-serif'
      c.textAlign='center'
      c.textBaseline='middle'
      if ('letterSpacing' in c) c.letterSpacing=(-numberSize*.024)+'px'
      const glyph=c.measureText('×')
      const dx=(c.measureText('1').width+glyph.actualBoundingBoxRight-glyph.actualBoundingBoxLeft)/2
      const dy=(glyph.actualBoundingBoxDescent-glyph.actualBoundingBoxAscent)/2
      c.translate(dx*shift, (.21*R+dy)*shift)
      c.rotate(Math.PI/4*turn)
      const arm = lerp(lerp(41,33.4,iris),numberSize*.297,shift)
      const w = arm*lerp(.526,.254,shift)
      c.globalAlpha=1-handoff
      c.beginPath()
      c.rect(-w/2,-arm,w,2*arm)
      c.rect(-arm,-w/2,2*arm,w)
      c.fillStyle='#fff'
      c.fill()
      c.restore()
    }
    if(enter>0) {
      c.globalAlpha=enter
      type('Index',0,-R*.31+10*(1-enter),small?21:17,'#d8d8d8',400)
      c.globalAlpha=enter*(1-handoff)
      type('1',-.29*numberSize,R*.21+11*(1-enter),numberSize,'#fff')
      c.globalAlpha=handoff
      type('1×',0,R*.21,numberSize,'#fff',500,R*1.58)
    }
    c.restore()
  }

  function start({target,tokens,small,reduced,onFinish}) {
    const root = document.documentElement
    const layer = document.createElement('canvas')
    layer.id='gm-intro'
    layer.setAttribute('aria-hidden','true')
    document.body.append(layer)
    const c=layer.getContext('2d')
    const layers=Object.keys(parts).map(k=>[k,document.querySelector(k)]).filter(v=>v[1])
    let width,height,timer,animation,box,ended=false
    function measure(){
      width=window.innerWidth;height=window.innerHeight
      const dpr=Math.min(2,window.devicePixelRatio||1,3000/Math.max(width,height))
      layer.width=Math.round(width*dpr);layer.height=Math.round(height*dpr)
      const b=target.getBoundingClientRect()
      box={x:b.left+b.width/2,y:b.top+b.height*.517,size:b.width}
    }
    function finish(event) {
      if(ended)return
      ended=true
      clearTimeout(timer)
      cancelAnimationFrame(animation)
      for(const [name,fn] of events)window.removeEventListener(name,fn,true)
      reduced.removeEventListener('change',finish)
      layer.remove()
      for(const [,el] of layers) {
        el.style.removeProperty('opacity')
        el.style.removeProperty('transform')
      }
      root.classList.remove('entering')
      onFinish(Boolean(event))
    }
    const events=[['resize',measure],['pointerdown',finish],['wheel',finish],
      ['touchmove',finish],['keydown',finish],['hashchange',finish],['pagehide',finish]]
    function render(ms) {
      if(ms>=duration || !box.size){finish();return}
      c.setTransform(layer.width/width,0,0,layer.height/height,0,0)
      c.clearRect(0,0,width,height)
      draw(c,ms,width,height,box,tokens,small.matches)
      if(ms>1320)layer.style.pointerEvents='none'
      for(const [key,el] of layers) {
        const {alpha,y,title}=reveal(ms,key)
        el.style.opacity=alpha
        el.style.transform='translate3d(0,'+y+(title?'%':'px')+',0)'
      }
    }
    for(const [name,fn] of events)window.addEventListener(name,fn,{capture:true,passive:true})
    reduced.addEventListener('change',finish)
    root.classList.add('entering')
    measure()
    const t0=performance.now()
    function loop(now) {
      render(Math.max(0,now-t0))
      if(!ended)animation=requestAnimationFrame(loop)
    }
    timer=setTimeout(()=>finish(true),duration+1000)
    loop(t0)
  }
  return {start,draw,reveal,duration,speed}
})()
