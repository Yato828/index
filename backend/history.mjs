// Confirm a launch against the exact Pump create_v2 call used by the launchpad.
// Recording the slot before signing prevents listing older unrelated SOL coins.
const pump='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const createV2=Buffer.from([214,144,76,236,95,139,49,180])

export async function rpc(method,params){
  const response=await fetch(process.env.SOLANA_RPC||'https://solana-rpc.publicnode.com',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(8000)
  })
  if(!response.ok)throw Error('RPC unavailable')
  const data=await response.json()
  if(data.error)throw Error('Solana RPC rejected '+method+' ('+data.error.code+'): '+String(data.error.message).slice(0,180))
  return data.result
}

export function created(tx,token,slot){
  if(!tx||tx.meta?.err!==null||!Number.isSafeInteger(tx.slot)||tx.slot<=slot||tx.slot-slot>1200)return
  const message=tx.transaction.message
  if(!message.accountKeys.some(k=>k.pubkey===token&&k.signer))return
  const ix=message.instructions.find(i=>i.programId===pump&&i.accounts?.[0]===token)
  if(!ix?.data||ix.data.length>1700)return
  let n=0n
  for(const char of ix.data){
    const d=alphabet.indexOf(char)
    if(d<0)return
    n=n*58n+BigInt(d)
  }
  const hex=n.toString(16)
  const bytes=Buffer.from(hex.length%2?'0'+hex:hex,'hex')
  if(!bytes.subarray(0,8).equals(createV2))return
  let at=8
  function field(max){
    if(at+4>bytes.length)return
    const size=bytes.readUInt32LE(at)
    at+=4
    if(!size||size>max||at+size>bytes.length)return
    const value=bytes.toString('utf8',at,at+size)
    at+=size
    return value
  }
  const name=field(80),symbol=field(24)
  if(name&&symbol)return {name,symbol,uri:field(200),quote:ix.accounts[16]}
}

// Cache small public thumbnails, keeping the original URL for large images.
async function thumbnail(url){
  if(!url)return null
  try{
    const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(4500)})
    const type=res.headers.get('content-type')?.split(';')[0]
    if(!res.ok||!['image/png','image/webp','image/jpeg'].includes(type)){
      await res.body?.cancel()
      return url
    }
    const parts=[]
    let size=0
    for await(const part of res.body){
      size+=part.length
      if(size>65536)return url
      parts.push(part)
    }
    if(size)return 'data:'+type+';base64,'+Buffer.concat(parts).toString('base64')
  }catch{}
  return url
}

export function history(db,mint){
  db.exec(`CREATE TABLE IF NOT EXISTS history(
    quote TEXT NOT NULL,token TEXT NOT NULL,name TEXT,symbol TEXT,icon TEXT,
    seen INTEGER NOT NULL,checked INTEGER DEFAULT 0,PRIMARY KEY(quote,token)) STRICT;
    CREATE TABLE IF NOT EXISTS intents(token TEXT PRIMARY KEY,slot INTEGER,expires INTEGER,quote TEXT) STRICT;
    INSERT OR IGNORE INTO history(quote,token,seen) SELECT mint,token,observed FROM launches;`)
  // Only a submitted signature can bind a pre-upgrade intent to its original
  // quote. Never reassign a pending launch to the latest admin address.
  if(!db.prepare("PRAGMA table_info(intents)").all().some(c=>c.name==='quote')){
    db.exec('ALTER TABLE intents ADD COLUMN quote TEXT')
    if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='submitted'").get()){
      db.exec(`UPDATE intents SET quote=(SELECT min(quote) FROM submitted WHERE submitted.token=intents.token
        HAVING count(DISTINCT quote)=1)`)
    }
  }
  const insert=db.prepare(`INSERT INTO history(quote,token,name,symbol,seen) VALUES(?,?,?,?,?)
    ON CONFLICT(quote,token) DO UPDATE SET name=coalesce(history.name,excluded.name),
    symbol=coalesce(history.symbol,excluded.symbol)`)
  const store=(quote,row)=>insert.run(quote,row.token,row.name||null,row.symbol||null,Date.now())
  const pending=db.prepare('SELECT slot FROM intents WHERE token=? AND quote=? AND expires>?')
  // Legacy independent pool observations are retained in storage, but are
  // never displayed as native Pump launches. Only launches contains proof.
  const get=db.prepare(`SELECT token AS mint,max(name) AS name,max(symbol) AS symbol,max(icon) AS icon,
    max(quote='') AS launched,max(quote!='') AS paired,max(seen) AS seen
    FROM history WHERE quote IN ('',?) AND token>? AND token IN
      (SELECT token FROM launches WHERE mint=?) GROUP BY token ORDER BY token LIMIT 101`)
  const enrich=db.prepare('UPDATE history SET name=coalesce(name,?),symbol=coalesce(symbol,?),icon=coalesce(?,icon) WHERE token=?')
  let busy=false
  async function metadata(){
    if(busy)return
    busy=true
    try{
      const tokens=db.prepare(`SELECT DISTINCT token FROM history WHERE quote IN ('',?)
        AND token IN (SELECT token FROM launches WHERE mint=?)
        AND checked<? AND (icon IS NULL OR name IS NULL) ORDER BY checked LIMIT 40`).all(mint,mint,Date.now()-60000).map(r=>r.token)
      if(!tokens.length)return
      const mark=db.prepare('UPDATE history SET checked=? WHERE token=?')
      for(const token of tokens)mark.run(Date.now(),token)
      const res=await fetch('https://api.jup.ag/tokens/v2/search?query='+tokens.join(','),{signal:AbortSignal.timeout(6000)})
      if(!res.ok)return
      const rows=(await res.json()).filter(coin=>tokens.includes(coin.id)).slice(0,40)
      async function worker(){
       while(rows.length){
        const coin=rows.pop()
        const icon=typeof coin.icon==='string'&&coin.icon.startsWith('https://static.datapi.jup.ag/')?coin.icon.slice(0,1000):null
        enrich.run(String(coin.name||'').slice(0,80)||null,String(coin.symbol||'').slice(0,24)||null,await thumbnail(icon),coin.id)
       }
      }
      await Promise.allSettled(Array.from({length:4},worker))
    }catch{}finally{busy=false}
  }
  return {
    mint,
    pairs(rows){if(mint)for(const row of rows)store(mint,row)},
    intent(token,slot){
      db.prepare('DELETE FROM intents WHERE expires<=?').run(Date.now())
      db.prepare('INSERT OR IGNORE INTO intents VALUES(?,?,?,?)').run(token,slot,Date.now()+86400000,mint)
      return !!pending.get(token,mint,Date.now())
    },
    slot:token=>pending.get(token,mint,Date.now())?.slot,
    launched:token=>!!db.prepare("SELECT 1 FROM history JOIN launches USING(token) WHERE quote='' AND token=? AND mint=?").get(token,mint),
    launch(token,info){
      if(!mint||info.quote!==mint)throw Error('Unexpected launch quote')
      store('',{token,...info})
      if(info.icon)enrich.run(info.name,info.symbol,info.icon,token)
      if(info.quote&&info.quote===mint)store(mint,{token,...info})
      db.prepare('DELETE FROM intents WHERE token=?').run(token)
    },
    page(after){
      const rows=get.all(mint,after,mint)
      const coins=rows.slice(0,100)
      return {coins,next:rows.length>100?coins.at(-1).mint:null}
    },
    metadata
  }
}
