'use strict'
;(()=>{
  const menu=document.getElementById('menu-button')
  const nav=document.getElementById('nav')
  function setMenu(show){
    nav.classList.toggle('show',show)
    menu.setAttribute('aria-expanded',String(show))
  }
  menu.onclick=()=>setMenu(!nav.classList.contains('show'))
  document.addEventListener('click',event=>{
    if(!menu.contains(event.target))setMenu(false)
  })
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&nav.classList.contains('show')){
      setMenu(false)
      menu.focus()
    }
  })

  const lessMotion=matchMedia('(prefers-reduced-motion:reduce)')
  const reveal=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting)continue
      reveal.unobserve(target)
      if(lessMotion.matches)continue
      target.classList.add('motion-in')
      target.addEventListener('animationend',function done(event){
        if(event.target!==target)return
        target.classList.remove('motion-in')
        target.removeEventListener('animationend',done)
      })
    }
  },{rootMargin:'0px 0px 40px'})
  for(const element of document.querySelectorAll('.story,.steps details,footer .brand'))reveal.observe(element)
})()
