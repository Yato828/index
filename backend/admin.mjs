import {randomBytes,scrypt,scryptSync,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {readFileSync,writeFileSync} from 'node:fs'
import {validMint} from '../site/evidence.mjs'

const derive=promisify(scrypt)
const options={N:32768,r:8,p:3,maxmem:64*1024*1024}
const error=(code,message)=>Object.assign(new Error(message),{code})

export function adminPassword(){
  if(process.env.MEMAQ_ADMIN_PASSWORD){
    if(process.env.MEMAQ_ADMIN_PASSWORD.length<16)throw Error('Use at least 16 characters for MEMAQ_ADMIN_PASSWORD')
    return process.env.MEMAQ_ADMIN_PASSWORD
  }
  const file=new URL('./.admin-password',import.meta.url)
  try{
    writeFileSync(file,randomBytes(24).toString('base64url')+'\n',{flag:'wx',mode:0o600})
  }catch(err){if(err.code!=='EEXIST')throw err}
  const secret=readFileSync(file,'utf8').trim()
  if(secret.length<16)throw Error('Invalid admin password file')
  return secret
}

export function addressManager(db,password,initial,verifyMint){
  const salt=randomBytes(16)
  const hash=password?scryptSync(password,salt,32,options):null
  db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT')
  let current=db.prepare("SELECT value FROM settings WHERE key='mint'").get()?.value??initial
  const listeners=new Set()
  let verifying=false,failed=0,reset=0
  function send(res){res.write('data: '+JSON.stringify({mint:current})+'\n\n')}
  function subscribe(res){
    if(listeners.size>=500)throw error(503,'Too many connections')
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform',
      'X-Accel-Buffering':'no','Vary':'Origin'})
    listeners.add(res)
    send(res)
    const timer=setInterval(()=>res.write(': keepalive\n\n'),20000)
    res.once('close',()=>{clearInterval(timer);listeners.delete(res)})
  }
  async function authorize(req){
    if(!hash)throw error(503,'Admin unavailable')
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw error(415,'JSON required')
    let body=''
    req.setEncoding('utf8')
    for await(const chunk of req){
      body+=chunk
      if(body.length>1024)throw error(413,'Request too large')
    }
    let data
    try{data=JSON.parse(body)}catch{throw error(400,'Invalid JSON')}
    if(typeof data?.password!=='string'||typeof data.mint!=='string')throw error(400,'Invalid request')
    if(Date.now()>=reset){failed=0;reset=Date.now()+60000}
    if(verifying||failed>=6)throw error(429,'Try again in a minute')
    verifying=true
    try{
      if(!timingSafeEqual(hash,await derive(data.password,salt,32,options))){
        failed++
        throw error(401,'Incorrect password')
      }
      failed=0
      return data
    }finally{verifying=false}
  }
  async function update(req){
    const data=await authorize(req)
    if(data.previous!==current)throw error(409,'The address changed. Reopen the editor.')
    const mint=data.mint.trim()
    if(mint&&(!validMint(mint)||mint==='So11111111111111111111111111111111111111112'))
      throw error(400,'Enter a valid Solana token mint.')
    if(mint&&verifyMint){
      const result=await verifyMint(mint).catch(()=>{throw error(503,'Solana verification unavailable. Try again.')})
      if(!result)throw error(400,'This address is not an initialized Solana token mint.')
    }
    if(data.previous!==current)throw error(409,"The address changed. Reopen the editor.")
    db.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('mint',?)").run(mint)
    current=mint
    for(const res of listeners)send(res)
    return mint
  }
  return {get mint(){return current},subscribe,update,authorize}
}
