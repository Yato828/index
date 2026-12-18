'use strict'
;(()=>{
  const panels=document.querySelectorAll('.project-links')
  const message=document.getElementById('project-message')
  let timer,last=''
  function notify(text){
    clearTimeout(timer)
    message.textContent=text
    message.hidden=false
    timer=setTimeout(()=>{message.hidden=true},2400)
  }
  function render({ca,x}){
    if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(ca||''))ca=''
    if(!/^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}$/.test(x||''))x=''
    if(last===ca+'|'+x)return
    last=ca+'|'+x
    window.memaqMint=ca
    for(const panel of panels){
      const copy=panel.querySelector('.contract'),social=panel.querySelector('.x-link')
      copy.disabled=!ca
      copy.title=ca||'$MEMAQ contract address coming soon'
      copy.setAttribute('aria-label',ca?'Copy $MEMAQ contract address '+ca:copy.title)
      copy.querySelector('span').textContent=ca?ca.slice(0,5)+'…'+ca.slice(-5):'Mint pending'
      copy.onclick=async()=>{
        if(!ca)return
        try{await navigator.clipboard.writeText(ca);notify('$MEMAQ address copied')}
        catch{window.prompt('Copy $MEMAQ contract address',ca)}
      }
      social.title=x?'MEMAQ on X':'X profile coming soon'
      social.setAttribute('aria-label',social.title)
      social.setAttribute('aria-disabled',String(!x))
      if(x)social.href=x
      else social.removeAttribute('href')
    }
  }
  async function refresh(){
    if(document.hidden)return
    try{
      const r=await fetch('./project.json?v='+Math.floor(Date.now()/60000),{cache:'no-store',credentials:'omit'})
      if(r.ok)render(await r.json())
    }catch{}
  }
  render({})
  refresh()
  setInterval(refresh,60000)
  document.addEventListener('visibilitychange',refresh)
})()
