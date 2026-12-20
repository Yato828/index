'use strict'
;(()=>{
  // GitHub Pages runs without a backend. Only public data is requested here.
  const coins=new Map(),queries=new Map(),pending=new Set()
  const mintRE=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/
  let live=false,updated=0,archived=false
  const add=coin=>{
    if(!mintRE.test(coin.mint))return
    coin.stamp=Date.parse(coin.date)
    coin.words=(coin.name+' '+coin.symbol+' '+coin.mint).toLowerCase()
    coins.set(coin.mint,coin)
  }
  async function read(path,timeout=15000){
    const r=await fetch(path,{signal:AbortSignal.timeout(timeout),credentials:'omit'})
    if(!r.ok)throw Error('Fetch failed')
    return r.json()
  }
  const initial=read('snapshot.json').then(data=>{
    for(const coin of data.items)add(coin)
    updated=data.time
    return data
  }).catch(()=>({suggestions:[],count:0}))
  const archive=initial.then(()=>read('archive.json',90000)).then(rows=>{
    for(const [mint,symbol,name,stamp] of rows){
      if(!coins.has(mint))add({mint,symbol,name,date:new Date(stamp).toISOString()})
    }
    archived=true
    window.dispatchEvent(new Event('catalog-ready'))
  }).catch(()=>{})
  async function jupiter(path){
    const hit=queries.get(path)
    if(hit&&Date.now()-hit.time<30000)return hit.promise
    const promise=read('https://api.jup.ag/tokens/v2/'+path).then(data=>{
      if(!Array.isArray(data))throw Error('Unexpected feed')
      return data.filter(x=>mintRE.test(x.id)).map(x=>{
        const coin={mint:x.id,name:String(x.name||'').slice(0,80),symbol:String(x.symbol||x.id.slice(0,6)).slice(0,24),
          icon:x.icon?.startsWith('https://static.datapi.jup.ag/')?x.icon:null,
          price:x.usdPrice,cap:x.mcap,change:x.stats24h?.priceChange,updated:Date.now()}
        if((x.launchpad==='pump.fun'&&Date.parse(x.graduatedAt))||coins.has(x.id)){
          coin.date=Date.parse(x.graduatedAt)?x.graduatedAt:coins.get(x.id).date
          add(coin)
        }
        return coin
      })
    })
    if(queries.size>=100)queries.clear()
    queries.set(path,{time:Date.now(),promise})
    return promise
  }
  async function find(raw='',offset=0,sort='date',anySolana=false){
    const data=await initial
    const q=raw.trim().replace(/^\$/,'')
    const exact=mintRE.test(q),needle=q.toLowerCase()
    const matches=c=>exact?c.mint===q:c.words.includes(needle)
    const results=new Map()
    let offline=false
    if(anySolana){
      for(const v of data.suggestions)if(!q||(exact?v.mint===q:(v.name+' '+v.symbol).toLowerCase().includes(needle)))results.set(v.mint,v)
    }
    if(q||results.size){
      try{
        const rows=await jupiter('search?query='+encodeURIComponent(q||[...results.keys()].join(',')))
        if(anySolana)for(const v of rows)if(q?(!exact||v.mint===q):results.has(v.mint))results.set(v.mint,v)
      }catch{offline=true}
    }
    if(q||offset||sort==='cap'||!coins.size)await archive
    const list=exact?(coins.has(q)?[coins.get(q)]:[]):[...coins.values()].filter(matches)
    list.sort(sort==='cap'?(a,b)=>(b.cap||0)-(a.cap||0):(a,b)=>b.stamp-a.stamp)
    for(const coin of list.slice(0,offset+13))if(!results.has(coin.mint))results.set(coin.mint,coin)
    return {items:[...results.values()].slice(offset,offset+12),more:results.size>offset+12,
      live,updated,offline:offline||(!archived&&!list.length&&!results.size),archive:false,upload:false,
      count:archived?coins.size:Math.max(coins.size,data.count)}
  }
  function request(path){
    if(!path.startsWith('assets?'))throw Error('Use a public metadata URI.')
    return find(new URLSearchParams(path.slice(7)).get('q')||'',0,'cap',true)
  }
  async function catalog(value,offset,key,direction){
    await initial
    const raw=value.trim().replace(/^\$/,'')
    const term=raw.toLowerCase()
    const list=mintRE.test(raw)?[coins.get(raw)].filter(Boolean):
      [...coins.values()].filter(c=>!term||c.words.includes(term))
    const field=key==='date'?'stamp':key
    list.sort((a,b)=>{
      const x=a[field],y=b[field]
      if(!Number.isFinite(x)||!Number.isFinite(y))return Number.isFinite(y)-Number.isFinite(x)
      return direction*(x-y)
    })
    if(!list.length&&!archived&&raw){
      await archive
      if(archived)return catalog(value,offset,key,direction)
    }
    return {items:list.slice(offset,offset+12),more:list.length>offset+12}
  }
  async function launchMetadata(mints){
    const ids=mints.filter(id=>mintRE.test(id)).slice(0,100)
    if(!ids.length)return []
    const rows=await jupiter('search?query='+encodeURIComponent(ids.join(',')))
    return rows.filter(c=>ids.includes(c.mint))
  }
  window.Market={find,request,catalog,snapshot:initial,launchMetadata}
  function stream(){
    if(typeof WebSocket==='undefined')return
    const socket=new WebSocket('wss://pumpportal.fun/api/data')
    socket.onopen=()=>socket.send(JSON.stringify({method:'subscribeMigration'}))
    socket.onmessage=({data})=>{
      try{
        const msg=JSON.parse(data)
        if(!msg.error&&!msg.errors&&(/subscribed/i.test(msg.message)||mintRE.test(msg.mint)))live=true
        if(mintRE.test(msg.mint))pending.add(msg.mint)
        if(pending.size>300)pending.delete(pending.values().next().value)
      }catch{}
    }
    socket.onclose=()=>{live=false;setTimeout(stream,30000)}
  }
  async function refresh(){
    await initial
    if(document.hidden)return
    const ids=[...pending].slice(0,50)
    try{
      await jupiter(ids.length?'search?query='+ids.join(','):'toptraded/24h?limit=100')
      for(const id of ids)if(coins.has(id))pending.delete(id)
      updated=Date.now()
      window.dispatchEvent(new Event('market-update'))
    }catch{}
  }
  stream()
  refresh()
  setInterval(refresh,45000)
})()
