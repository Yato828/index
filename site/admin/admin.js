import {config,followMint} from '../registry.mjs?v=11'

const get=id=>document.getElementById(id)
const form=get('ca-form'),editor=get('ca-input'),password=get('ca-password')
const status=get('ca-status'),remove=get('ca-remove')
let api,previous,editing=false
function report(message,success=false){
  status.textContent=message
  status.classList.toggle('success',success)
}
function display(mint){
  previous=mint
  editor.value=mint
  remove.hidden=!mint
  password.value=''
}
async function save(next){
  if(editing||!api||!password.reportValidity())return
  if(!next&&!confirm('Remove the contract address and disable $MEMAQ pairing?'))return
  editing=true
  form.inert=true
  report('Saving…')
  try{
    const response=await fetch(api+'/api/admin/address',{
      method:'POST',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000),
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({mint:next,previous,password:password.value})
    })
    const data=await response.json()
    if(!response.ok){
      report(response.status===409?'The address changed. Reload this page before saving.':data.error||'Could not save the address.')
      return
    }
    display(data.mint)
    report(next?'Contract address updated.':'Contract address removed.',true)
  }catch{report('Check the server connection and try again.')}
  finally{password.value='';form.inert=false;editing=false}
}
form.onsubmit=e=>{
  e.preventDefault()
  const next=editor.value.trim()
  if(next)save(next)
  else report('Paste the full Solana mint address.')
}
remove.onclick=()=>save('')
try{
  const cfg=await config()
  if(!cfg.api)throw Error()
  api=cfg.api
  display(cfg.ca)
  form.inert=false
  followMint(api,mint=>{
    if(editing||mint===previous)return
    if(editor.value!==previous){report('The address changed. Reload this page before saving.');return}
    display(mint)
    report('The contract address changed in another session.')
  })
}catch{report('The admin server is unavailable. Check the connection and reload.')}
