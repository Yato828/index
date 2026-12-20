import {settings,config,followMint} from './registry.mjs?v=11'

const badges=document.querySelectorAll('.ca-badge')
const get=id=>document.getElementById(id)
const message=get('project-message')
const compact=matchMedia('(max-width: 900px)')
let mint,api,timer,loading=true

function notify(text){
  clearTimeout(timer)
  message.hidden=false
  message.textContent=text
  timer=setTimeout(()=>{message.hidden=true},2500)
}
function render(){
  for(const badge of badges){
    badge.disabled=!mint
    const text=mint?(compact.matches?mint.slice(0,8)+'…'+mint.slice(-8):mint):loading?'Loading…':mint===''?'Not published':'Unavailable'
    badge.querySelector('span').textContent=text
    badge.title=mint||'Solana contract address'
    badge.setAttribute('aria-label',mint?'Copy contract address '+mint:'Contract address '+text)
  }
}
function sync(value){
  const changed=mint!==undefined&&value!==mint
  loading=false
  mint=value
  render()
  if(changed)window.dispatchEvent(new Event('mint-changed'))
}
compact.onchange=render
for(const badge of badges)badge.onclick=async()=>{
  if(!mint)return
  const address=mint
  try{await navigator.clipboard.writeText(address);notify('Contract address copied')}
  catch{window.prompt('Copy this Solana mint',address)}
}
render()
try{
  const cfg=await settings()
  api=cfg.api
  const social=document.querySelector('.x-link')
  if(/^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}$/.test(cfg.x))social.href=cfg.x
  if(api){
    try{sync((await config()).ca)}
    finally{followMint(api,sync)}
  }else sync(cfg.ca)
}catch{loading=false;render()}
