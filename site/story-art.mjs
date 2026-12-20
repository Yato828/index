// Shapes share a 640-unit stage. Coin faces are drawn inside the same
// projected metal rim as the six hero coins.
import {drawCoin} from './metal.mjs?v=1'

const {sin,PI}=Math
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

// A newly launched coin gets its own character. No existing memecoin
// is presented as a MEMAQ launch.
export function kitten(c,blink=0){
  const navy='#182039'
  c.lineJoin=c.lineCap='round'
  c.fillStyle=paint(c,0,-87,0,91,'#ffd064','#ff9f39')
  c.fillRect(-93,-93,186,186)
  ink(c,'M-59 98 Q-54 55 -36 44 L26 38 Q63 49 69 99Z','#fffbf0',navy,5)
  ink(c,'M-49 58 Q-26 44 49 51 L36 71 L-4 83 L-48 69Z','#165cff',navy,4)
  ink(c,'M-68 1 Q-65 -7 -62 -11 Q-65 -56 -55 -62 Q-49 -66 -22 -42 Q1 -48 24 -42 Q49 -67 57 -62 Q64 -56 62 -10 C85 34 52 60 -2 59 C-51 58 -85 36 -68 1Z','#fffbed',navy,5)
  ink(c,'M-56 -22 Q-58 -43 -53 -51 L-34 -38 Q-48 -32 -56 -22 M35 -38 L54 -51 Q59 -41 56 -22 Q48 -33 35 -38','#ff9a8b')
  ink(c,'M-59 33 Q-29 61 20 50 Q46 47 64 28 Q51 60 -12 56 Q-41 54 -59 33','#f5d8aa')
  for(const s of [-1,1]){
    c.save()
    c.scale(s,1)
    oval(c,45,20,12,7,'#ffafa2')
    const open=s===1?1-blink:1
    if(open>.16){
      oval(c,29,3,9.5,14*open,navy)
      oval(c,26,-1*open,3.3,3.4*open,'white')
    }else ink(c,'M20 7 Q29 -4 39 6',null,navy,5)
    ink(c,'M0 20 Q8 32 17 20 M56 11 L74 8 M57 18 L75 20',null,navy,4)
    c.restore()
  }
  ink(c,'M-6 14 Q0 12 6 14 L0 20 Z',navy,navy,3)
  oval(c,0,72,6,6,'#ffcd42')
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

export function buyback(c,x,y,rotation,turn,shine){
  shadow(c,x,y+67,85,13,.24)
  c.save()
  c.translate(x,y)
  c.rotate(rotation)
  for(let i=0;i<2;i++){
    const line='M-61 -8 A62 62 0 0 1 52 -33'
    ink(c,line,null,paint(c,-60,0,38,-40,'#78b4ff','#186bfd','#0646dc'),8)
    ink(c,'M37 -27 L59 -22 L58 -46Z','#0848dc','#0848dc',3)
    c.rotate(PI)
  }
  c.restore()
  coin(c,kitten,x,y,46,.32+.27*sin(turn),-.09,turn,shine)
}
