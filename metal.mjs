// Orthographic view of a cylinder. The cap's projected radius follows cos(yaw),
// while the exposed edge and the reeding follow sin(yaw).
const {sin, cos, abs, PI}=Math
export function drawCoin(ctx,face,tilt,bank,light,twist,shine=0,grooves=152,symbol=""){
  ctx.save()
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
  const spacing=2*PI/grooves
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
    face(ctx)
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
  ctx.restore()
}
