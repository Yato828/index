import {useState} from 'react'
import {createRoot} from 'react-dom/client'

type Coin = {
  mint:string, name?:string, symbol?:string, icon?:string,
  launched?:boolean, paired?:boolean, price?:number, cap?:number
}
const short=(mint:string)=>mint.slice(0,5)+'…'+mint.slice(-5)
const usd=(amount:number)=>amount.toLocaleString('en-US',{style:'currency',currency:'USD',notation:'compact',maximumSignificantDigits:4})

function Tile({coin:c}:{coin:Coin}){
  const [failed,setFailed]=useState('')
  const ticker=c.symbol?.replace(/^\$+/,'')
  return <a className="launch-tile" title={c.mint}
    href={'https://solscan.io/token/'+c.mint} target="_blank" rel="noopener noreferrer">
    <span className="launch-icon">
      {c.icon&&c.icon!==failed?<img src={c.icon} alt="" loading="lazy" referrerPolicy="no-referrer"
        onError={()=>setFailed(c.icon!)}/>:(ticker||c.mint).slice(0,3)}
    </span>
    <span className="launch-copy">
      <span>{c.launched?(c.paired?'Launched & paired':'Launched'):'Paired with $MEMAQ'}</span>
      <strong>{ticker?'$'+ticker:short(c.mint)}</strong>
      <b>{c.name||short(c.mint)}</b>
      <small>{Number.isFinite(c.price)?usd(c.price!):short(c.mint)}
        {Number.isFinite(c.cap)?' · Cap '+usd(c.cap!):''}</small>
    </span>
  </a>
}

function Launches({coins}:{coins:Coin[]}){
  const [expanded,toggle]=useState(false)
  const limit=6
  const visible=expanded?coins:coins.slice(0,limit)
  return <>
    <div className="launch-heading">
      <h2>Memecoin launches</h2>
      {coins.length>limit&&<button aria-controls="launch-grid" aria-expanded={expanded} onClick={()=>toggle(!expanded)}>
        {expanded?'Show less':'View all ('+coins.length+')'}
      </button>}
    </div>
    {!coins.length?<div className="launch-empty">
      <div className="launch-orb" aria-hidden="true"><img src="symbol.svg" alt=""/></div>
      <div><strong>Your coin in the launch feed</strong>
        <p>Pair with $MEMAQ at launch to appear here after verification.</p></div>
      <a href="launchpad.html#/launch" className="btn primary">Launch a coin</a>
    </div>:<div id="launch-grid" className="launch-grid">
      {visible.map(c=><Tile key={c.mint} coin={c}/>)}
    </div>}
  </>
}
const root=createRoot(document.getElementById('launches')!)
export function renderLaunches(coins:Coin[]){
  root.render(<Launches coins={coins}/>)
}
