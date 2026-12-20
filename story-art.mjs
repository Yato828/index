// Shapes share a 640-unit stage. Coin faces are drawn inside the same
// projected metal rim as the six hero coins.
import {drawCoin} from './metal.mjs?v=1'

const {PI}=Math
const paths=new Map()
function ink(c,d,fill,line,width=1){
  let path=paths.get(d)
  if(!path)paths.set(d,path=new Path2D(d))
  if(fill){c.fillStyle=fill;c.fill(path)}
  if(line){c.strokeStyle=line;c.lineWidth=width;c.stroke(path)}
}
export function paint(c,x,y,u,v,...colors){
  const g=c.createLinearGradient(x,y,u,v)
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
  return g
}
function oval(c,x,y,w,h,fill){
  c.beginPath()
  c.ellipse(x,y,w,h,0,0,2*PI)
  c.fillStyle=fill;c.fill()
}
export function shadow(c,x,y,w,h,alpha=.25){
  c.save()
  c.translate(x,y);c.scale(w,h)
  const g=c.createRadialGradient(0,0,0,0,0,1)
  g.addColorStop(0,'#123f86')
  g.addColorStop(.5,'#174eaa8c')
  g.addColorStop(1,'#2457ba00')
  c.globalAlpha*=alpha
  oval(c,0,0,1,1,g)
  c.restore()
}

export function memaq(c){
  c.fillStyle='#fcfeff';c.fillRect(-95,-95,190,190)
  c.translate(-62,-46)
  ink(c,'M0 89 29 3h25L25 89Z','#1359f5')
  ink(c,'M29 3h25l13 86H42Z','#6CB2FF')
  ink(c,'M42 89 78 3h25L67 89Z','#1359F5')
  ink(c,'M78 3h25l20 86H96Z','#093DCF')
  c.translate(62,46)
}
export function sol(c){
  c.fillStyle=paint(c,18,-90,-20,90,'#243148','#091021','#050915')
  c.fillRect(-92,-92,184,184)
  ink(c,'M-36 -46 H60 L39 -24 H-57 Z M-57 -11 H39 L60 11 H-36 Z M-36 24 H60 L39 46 H-57 Z',
    paint(c,21,-49,-20,49,'#1ef4ac','#34cafc','#a457ff'))
}
export function coin(c,face,x,y,r,yaw,bank,phase,shine=0){
  c.save()
  c.translate(x,y);c.scale(r/100,r/100)
  drawCoin(c,face,yaw,bank,phase,-bank*.45,shine,r<50?64:112)
  c.restore()
}

// The pocket is painted after the falling coin. The back, lining, stitching,
// clasp and snap are separate so the coin actually passes behind the lip.
export function wallet(c,x,y,size,roll,impact,deposit){
  shadow(c,x+5,y+53*size,105*size,16*size,.25+impact*.1)
  c.save()
  c.translate(x,y+impact*4);c.rotate(roll)
  c.scale(size*(1+impact*.025),size*(1-impact*.045))
  c.lineJoin='round'
  ink(c,'M-80 -29 Q-79 -42 -63 -45 L49 -62 Q70 -64 70 -45 L70 20 L-80 20Z',
    paint(c,-5,-61,-3,-14,'#4f9cff','#0f52dd','#04289a'),'#1759c5',1.5)
  ink(c,'M-74 -32 Q-72 -39 -60 -41 L50 -57 Q63 -59 65 -48 L65 5 H-74Z','#092878')
  ink(c,'M-61 -33L43 -50Q55 -51 56 -42L59 -23H-61Z',paint(c,-55,-30,41,-48,'#a2bcdf','#fff','#b8d4f4'))
  if(deposit){
    c.save()
    c.beginPath();c.rect(-330,-370,660,392);c.clip()
    // The deposit moves in scene space, regardless of the wallet angle.
    c.scale(1/(size*(1+impact*.025)),1/(size*(1-impact*.045)))
    c.rotate(-roll)
    c.translate(-x,-y-4*impact)
    deposit(c)
    c.restore()
  }
  ink(c,'M-79 -32 Q-76 -25 -60 -25 H62 Q79 -25 79 -8 V38 Q79 55 62 55 H-60 Q-79 55 -79 36 Z',
    paint(c,-20,-28,-8,55,'#6baaff','#307afb','#1053eb','#003bbd'),'#083fbe',1.5)
  ink(c,'M-75 -30 Q-70 -26 -58 -26 H58 Q73 -26 76 -15',null,'#c8e5ff',2)
  c.save()
  c.setLineDash([3,5]);c.lineWidth=1.2
  ink(c,'M-69 -18 Q-61 -16 -51 -16 H58 Q70 -16 70 -5 V35 Q70 45 58 45 H-57 Q-70 45 -70 32Z',null,'#a9d5ffbc',1.45)
  c.restore()
  ink(c,'M84 -1 L44 -1 A21 21 0 0 0 44 41 H74 Q84 41 84 33Z','#0638b677')
  ink(c,'M85 -1 Q85 -6 79 -6 H44 A20 20 0 0 0 44 34 H79 Q85 34 85 29Z',
    paint(c,53,-6,55,34,'#91c6ff','#3e8cff','#1354eb'),'#104fcc',1.5)
  oval(c,45,16,10,10,'#003486')
  oval(c,45,14,10,10,paint(c,39,4,51,23,'#fff','#aac8ea','#f2faff','#8092ae'))
  oval(c,45,14,7.5,7.5,paint(c,44,7,48,22,'#9cadc6','#fdfefe'))
  c.restore()
}

// Two forged oval links joined on alternating planes.
export function links(c,x,y,progress){
  c.save()
  c.translate(x,y);c.rotate(-.52)
  c.lineJoin=c.lineCap='round'
  // Two offset rings lock together. Draw the top half last at the crossing.
  const section=(d,dy=0)=>{
    ink(c,d,null,'#183969',12)
    ink(c,d,null,paint(c,-8,dy-16,4,dy+17,'#7a98b8','#ffffff','#c3dcfa','#6681ac','#edfbff'),10)
  }
  c.translate((1-progress)*16,0)
  section('M8 -12 H23 A12 12 0 0 1 23 12 H8 A12 12 0 1 1 8 -12Z')
  c.translate(-2*(1-progress)*16,0)
  section('M-8 -12 H-23 A12 12 0 0 0 -23 12 H-8 A12 12 0 1 0 -8 -12Z')
  c.translate(2*(1-progress)*16,0)
  c.save()
  c.beginPath();c.rect(-15,-24,33,24);c.clip()
  section('M8 -12 A12 12 0 0 0 8 12')
  c.restore()
  c.restore()
}

export function plane(c,x,y,angle,scale){
  c.save()
  c.translate(x,y);c.rotate(angle);c.scale(scale,scale)
  c.lineJoin='round'
  ink(c,'M-63 -41 L76 0 L-56 40 L-31 6Z','#b0d5ff')
  ink(c,'M-63 -41 L76 0 L-29 -3 Z',paint(c,0,-39,-15,-4,'#faffff','#f2faff','#b6d6ff'),'#fff',1.8)
  ink(c,'M-29 -3 L76 0 L-32 26Z',paint(c,-20,-2,0,24,'#327aff','#0c4ad0','#123885'))
  ink(c,'M-32 26 L-18 8 L76 0Z','#0c349f')
  ink(c,'M-18 8 L76 0 L-56 40Z',paint(c,-8,0,6,38,'#b8d5ff','#fff','#e0edff'),'#f4faff',1.8)
  c.restore()
}

// A single punched ticket, drawn once per side with a mirrored cut edge.
const half=new Path2D('M-98 -103 H107 A16 16 0 0 0 123 -87 V87 A16 16 0 0 0 107 103 H-98 Q-123 103 -123 78 V-78 Q-123 -103 -98 -103 Z')
const engraving=new Path2D()
for(let i=0;i<14;i++){
  engraving.moveTo(-125,50+i*5)
  engraving.bezierCurveTo(-50,135+i*2,35,30+i*8,125,93+i*2)
}
export function ticket(c,side,phase,split){
  c.save()
  c.scale(-side,1)
  c.save()
  c.translate(0,4)
  c.fillStyle='#14388f';c.fill(half)
  c.restore()
  c.clip(half)
  c.fillStyle=paint(c,-30,-105,0,107,'#2e80ff','#135af6','#0943ce')
  c.fill(half)
  c.lineWidth=1.15;c.strokeStyle='#c7ecff4f'
  c.stroke(engraving)
  const sweep=-side*Math.cos(phase)*440
  c.fillStyle=paint(c,sweep-150,-45,sweep+150,45,'#ffffff00','#d4f4ff25','#ffffff00')
  c.fill(half)
  c.lineWidth=3;c.strokeStyle='#daf2ff55'
  c.stroke(half)
  c.lineWidth=2;c.strokeStyle='#ffffffbd'
  c.setLineDash([6,8])
  const seam=122-9*split
  c.beginPath();c.moveTo(seam,-74);c.lineTo(seam,74);c.stroke()
  c.restore()
  c.save()
  c.translate(0,-53)
  if(side<0){
    ink(c,'M19 -10 H-16 Q-21 -10 -21 -15 Q-21 -19 -16 -20 L11 -24 Q15 -25 15 -21 V-10 M-21 -15 V12 Q-21 18 -14 18 H16 Q21 18 21 13 V-6 Q21 -10 17 -10 M21 -1 H11 A5 5 0 0 0 11 9 H21',null,'white',4)
  }else{
    c.rotate(split*.8-.4)
    for(let i=0;i<2;i++){
      ink(c,'M-20 -3 A20 20 0 0 1 16 -12 L19 -8 M19 -20 V-8 H7',null,'white',4)
      c.rotate(PI)
    }
  }
  c.restore()
}
