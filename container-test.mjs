import {execFileSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
const password=randomBytes(24).toString('base64url')
const docker=(...args)=>execFileSync('docker',args,{encoding:'utf8',env:{...process.env,MEMAQ_ADMIN_PASSWORD:password}}).trim()
const origin='https://memaq.example'
const id=docker('run','--rm','-d','-p','127.0.0.1::8080','-e','MEMAQ_ADMIN_PASSWORD','-e','PUBLIC_ORIGIN='+origin,'-e','FRONTEND_ORIGINS=https://yato828.github.io','memaq-web:local')
try{
  const host='http://'+docker('port',id,'8080/tcp')
  const get=path=>fetch(host+path)
  for(let n=0;n<30;n++){
    if(await get('/api/status').then(r=>r.ok).catch(()=>false))break
    await new Promise(r=>setTimeout(r,200))
  }
  for(const path of ['/','/admin','/admin/admin.js','/launchpad.html','/solana-bundle.js','/tokens/coins.json','/icons/ban.webp','/fonts/dm-sans.woff2',
    '/notice.css','/notice.js','/rewards.html','/rewards.mjs','/rounds.css','/admin/rewards.html','/admin/operations.mjs','/buyback.mjs','/api/reward-rounds']){
    assert.equal((await get(path)).status,200,path)
  }
  assert.equal((await (await get('/api/rewards')).json()).enabled,false)
  const post=(site,secret)=>fetch(host+'/api/admin/address',{method:'POST',headers:{origin:site,'Content-Type':'application/json'},body:JSON.stringify({mint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',previous:'',password:secret})})
  assert.equal((await post('https://other.example',password)).status,403)
  assert.equal((await post(origin,'wrong')).status,401)
  assert.equal((await post('https://yato828.github.io',password)).status,200)
  assert.equal((await (await get('/project.json')).json()).ca,'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
  console.log('Production image, assets, allowed origins, wrong password and shared CA passed')
} finally{docker('stop','-t','2',id)}
