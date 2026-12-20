// Consecutive links sit in alternating planes. Paint the back of each ring
// first, then its near side across its neighbour for a real over/under joint.
const {sin,cos,PI}=Math
const tube=new Path2D('M-13 -13 H13 A13 13 0 0 1 13 13 H-13 A13 13 0 0 1 -13 -13Z')
const bridge=new Path2D('M-16 0 H16')
function metal(c,y,angle){
  const g=c.createLinearGradient(-3+angle,y-6,3+angle,y+6)
  for(const [x,color] of [[0,'#527497'],[.18,'#fbfdff'],[.34,'#e0efff'],[.56,'#93afcd'],[.8,'#48678e'],[1,'#a7c9ed']])g.addColorStop(x,color)
  return g
}
function link(c,item,front){
  const {x,y,angle,size,side,light}=item
  c.save()
  c.translate(x,y)
  c.rotate(angle)
  c.scale(size,size)
  const stroke=(path,width,color)=>{c.lineWidth=width;c.strokeStyle=color;c.stroke(path)}
  if(side){
    if(front){
      // The narrow link passes through both adjoining eyes.
      stroke(bridge,14,'#314c72')
      stroke(bridge,12,metal(c,0,light))
    }else{
      stroke(bridge,18,'#486182')
      stroke(bridge,16,metal(c,1,light))
    }
  }else{
    stroke(tube,13,'#345173')
    const gloss=c.createLinearGradient(-22+light,-21,17+light,19)
    for(const [f,s] of [[0,'#8eaeca'],[.18,'#fff'],[.36,'#7493be'],[.51,'#def0ff'],[.63,'#fff'],[.86,'#859cbb'],[1,'#e5f6ff']])gloss.addColorStop(f,s)
    stroke(tube,11.1,gloss)
    c.translate(0,-2.8)
    stroke(tube,2.1,'#ffffffca')
  }
  c.restore()
}
export function chain(c,x1,y1,x2,y2,sag,phase,count=7){
  const dx=x2-x1,dy=y2-y1
  const size=dx/((count-1)*35)
  const links=Array.from({length:count},(_,i)=>{
    const u=i/(count-1)
    return {x:x1+dx*u,y:y1+dy*u+sag*4*u*(1-u),
      angle:Math.atan2(dy+4*sag*(1-2*u),dx),side:i%2,
      light:7*sin(phase-u*PI),size:size*(1+.012*cos(phase+u*PI))}
  })
  c.save()
  c.lineCap=c.lineJoin='round'
  for(const item of links)if(item.side)link(c,item,false)
  for(const item of links)if(!item.side)link(c,item,false)
  for(const item of links)if(item.side)link(c,item,true)
  c.restore()
}
