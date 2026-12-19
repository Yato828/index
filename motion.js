/* Coordinates are in a 600 × 600 design space. The HTML buttons sit over the same points. */
const IndexMotion = (() => {
  const ink = '#1359f5', paper = '#fff', text = '#08162d'
  const TAU = Math.PI * 2, step = 920, hit = .60
  const clamp = x => Math.max(0, Math.min(x, 1))
  const smooth = x => (x = clamp(x), x * x * (3 - 2 * x))
  const mix = (a, b, t) => a + (b - a) * t
  const radius = value => Math.max(69, Math.min(114, 80 + 6 * Math.log2(Math.max(.25, value))))
  const length = n => n * step + 880
  const count = (ms, n) => Math.min(n, Math.max(0, Math.floor(ms / step - hit) + 1))
  const label = v => (v > 0 && v < .001 ? '<0.001' : String(+v.toFixed(3))) + '×'

  function layout(n) {
    const angles = [[], [0], [-90,90], [0,120,240], [45,135,225,315], [0,72,144,216,288]]
    return angles[n].map(deg => {
      const angle = (deg - 90) * Math.PI / 180
      const orbit = n === 4 ? 257 : n === 2 ? 222 : 234
      return {angle, orbit, x: orbit * Math.cos(angle), y: orbit * Math.sin(angle)}
    })
  }

  // Two tangent Béziers join the outlines as the small circle approaches the hub.
  function neck(c, R, r, d) {
    const gap = d - R - r
    if (gap >= 53 || d <= R - r + .1) return
    const acos = v => Math.acos(Math.max(-1, Math.min(v,1)))
    const u = gap >= 0 ? 0 : acos((d*d + R*R - r*r) / (2*d*R))
    const v = gap >= 0 ? 0 : acos((d*d + r*r - R*R) / (2*d*r))
    const tangent = acos((R-r)/d)
    const f = .51 * smooth((53-gap)/50)
    const a = mix(u, tangent, f), b = mix(v, Math.PI-tangent, f)
    const x1 = R*Math.cos(a), y1 = R*Math.sin(a)
    const x2 = d-r*Math.cos(b), y2 = r*Math.sin(b)
    const h = Math.min(.47*Math.hypot(x2-x1,y2-y1), 1.15*r)
    const ax = x1+h*Math.sin(a), ay = Math.max(1,y1-h*Math.cos(a))
    const bx = x2-h*Math.sin(b), by = Math.max(1,y2-h*Math.cos(b))
    c.beginPath()
    c.moveTo(x1,y1)
    c.bezierCurveTo(ax,ay,bx,by,x2,y2)
    c.lineTo(x2,-y2)
    c.bezierCurveTo(bx,-by,ax,-ay,x1,-y1)
    c.closePath()
    c.fillStyle = ink
    c.fill()
  }

  function paint(c, tokens, points, ms, {small = false, hover = -1, hoverText = 'Edit', caption = 'Index'} = {}) {
    const n = tokens.length, phase = ms/step, done = count(ms,n)
    const rest = ms >= length(n)
    const outer = small ? 64 : 58
    const totals = [1]
    for (const token of tokens) totals.push(totals.at(-1) * token.m)
    const i = Math.max(0, Math.min(n-1, Math.floor(phase)))
    const t = phase-i
    const after = (t-hit)*step
    const settle = smooth((ms-n*step-180)/530)
    const change = smooth((after+64)/260)
    const kick = Math.sin(Math.PI * clamp((after+17)/260))
    const R = mix(mix(radius(totals[i]),radius(totals[i+1]),change) + kick*5,93,settle)
    const color = l => 'rgba(89,146,220,'+(.74-l/350)+')'
    function disc(x,y,r,fill,stroke,weight=2) {
      c.beginPath()
      c.arc(x,y,r,0,TAU)
      if (fill) {c.fillStyle=fill;c.fill()}
      if (stroke) {c.lineWidth=weight;c.strokeStyle=stroke;c.stroke()}
    }
    function type(str,x,y,size,fill,weight=500,width=400) {
      c.fillStyle=fill
      c.font=weight+' '+size+'px "DM Sans", Arial, sans-serif'
      c.textAlign='center'
      c.textBaseline='middle'
      if ('letterSpacing' in c) c.letterSpacing=(-size*.024)+'px'
      c.fillText(str,x,y,width)
    }
    c.save()
    c.translate(300,310.2)
    let moving
    points.forEach(({x,y,angle,orbit},j) => {
      const p = phase-j
      const pull = smooth(p/.16)
      const returnToRing = smooth((p-.70)/.38)
      const lift = pull*(1-returnToRing)
      const dim = smooth((p-.51)/.27)*(1-smooth((ms-n*step+135-j*60)/359))
      const lineInk = Math.round(16+160*Math.max(lift,dim))
      c.strokeStyle=color(lineInk)
      c.lineWidth=small?2.55:2.15
      c.beginPath();c.moveTo(0,0);c.lineTo(x,y);c.stroke()
      const {m,t:ticker} = tokens[j]
      const mult='×'+m
      const pointer=hover===j && rest
      const opacity=1-.58*dim
      disc(x,y,outer,paper,color(Math.round(16+Math.max(lift*.78,1-opacity)*240)),small?2.6:2.1)
      if (pointer) disc(x,y,outer+7,null,ink,1.4)
      c.save()
      c.globalAlpha=opacity
      type(pointer?hoverText:ticker,x,y-(small?17:18),small?17:14,'#476183',600,outer*1.72)
      c.globalAlpha=opacity*(1-lift)
      type(mult,x,y+(small?16:12),small?37:33,text,650,outer*1.67)
      c.restore()
      if(p>=0 && p<.92) {
        const wind = Math.sin(Math.PI*clamp(p/.23))
        const travel = clamp((p-.17)/.43)
        const melt = clamp((p-hit)/.32)
        const r = outer*(1+.058*wind-.28*travel*travel-.46*smooth(melt))
        const contact = radius(totals[j]) + outer*.72 - 7
        const d = mix(orbit+wind*5, contact, travel*travel) -
          (contact-25)*(1-(1-melt)**2)
        moving={r,d,angle,alpha:smooth(p/.14),mult,ticker,travel,p}
      }
    })
    if (moving) {
      const {r,d,angle,alpha,mult,ticker,travel,p} = moving
      c.save()
      c.rotate(angle)
      c.globalAlpha=alpha
      neck(c,R,r,d)
      disc(d,0,r,ink)
      c.translate(d,0)
      c.rotate(-angle)
      const hide=smooth(travel/.58)
      c.globalAlpha=alpha*(1-hide)
      type(ticker,0,small?-17:-18,small?17:14,'#e4e4e4',500,r*1.72)
      c.globalAlpha=alpha*(1-smooth((p-.49)/.13))
      type(mult,0,(small?16:12)*(1-hide),small?37:33,'#fff',500,r*1.64)
      c.restore()
    }
    const sinceLast=ms-(n-1+hit)*step
    if(sinceLast>0 && sinceLast<720) {
      const q=sinceLast/720
      c.globalAlpha=.48*(1-q)**2
      disc(0,0,R+4+45*(1-(1-q)**2),null,ink,2)
      c.globalAlpha=1
    }
    disc(0,0,R,ink)
    type(caption,0,-.31*R,small?21:17,'#e9f6ff',600,R*1.39)
    c.beginPath();c.rect(-R*.9,-.156*R,R*1.8,.69*R);c.clip()
    const roll=smooth((after+76)/216)
    const dir=totals[i+1]<totals[i]?-1:1
    function number(v,dy) {
      const txt=label(v)
      const size=Math.min(.66,2.78/txt.length)*R
      type(txt,0,.21*R+dy,size,'#fff',700,R*1.58)
    }
    if(roll<1) {
      c.globalAlpha=1-smooth(roll)
      number(totals[i],-dir*roll*.53*R)
    }
    if(roll>0) {
      c.globalAlpha=smooth(roll)
      number(totals[i+1],dir*(1-roll)*.53*R)
    }
    c.restore()
    return done
  }
  return {layout, length, label, paint, neck}
})()
