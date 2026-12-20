import {createReadStream,readFileSync,statSync} from 'node:fs'
import {pipeline} from 'node:stream'

const root=new URL('../site/',import.meta.url)
const types={html:'text/html; charset=utf-8',js:'text/javascript',mjs:'text/javascript',css:'text/css',
  svg:'image/svg+xml',png:'image/png',webp:'image/webp',woff2:'font/woff2',json:'application/json',jpg:'image/jpeg'}
const project=JSON.parse(readFileSync(new URL('project.json',root)))
export function serve(req,res,path,mint){
  if(!['GET','HEAD'].includes(req.method))return false
  if(path==='/admin'){
    res.writeHead(308,{Location:'/admin/'})
    res.end()
    return true
  }
  if(path==='/'||path==='/admin/')path+='index.html'
  if(!/^\/(?:admin\/|icons\/|tokens\/|fonts\/)?[\w-]+\.[a-z0-9]+$/.test(path))return false
  const type=types[path.split('.').pop()]
  if(!type||['/package.json','/package-lock.json','/tsconfig.json','/components.json'].includes(path))return false
  const file=new URL(path.slice(1),root)
  const stat=statSync(file,{throwIfNoEntry:false})
  if(!stat?.isFile())return false
  res.setHeader('Content-Type',type)
  res.setHeader('Cache-Control','no-cache')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Frame-Options','DENY')
  if(path.startsWith('/admin/')){
    const rpc=path==='/admin/rewards.html'?' https://api.jup.ag https://solana-rpc.publicnode.com':''
    res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'"+rpc+"; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
  }
  if(path==='/project.json'){
    res.setHeader('Cache-Control','no-store')
    res.end(JSON.stringify({ca:mint,x:project.x,api:'self'}))
  }else{
    res.setHeader('Content-Length',stat.size)
    if(req.method==='HEAD')res.end()
    else pipeline(createReadStream(file),res,()=>{})
  }
  return true
}
