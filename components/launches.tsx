import {useState} from 'react'
import {createRoot} from 'react-dom/client'

type Coin = {
  mint:string, name?:string, symbol?:string, icon?:string,
  selected:boolean, venue?:string, address?:string, price?:number, cap?:number, weight?:number
}
const short=(mint:string)=>mint.slice(0,5)+'…'+mint.slice(-5)
const usd=(amount:number)=>amount.toLocaleString('en-US',{style:'currency',currency:'USD',notation:'compact',maximumSignificantDigits:4})

function Tile({coin:c}:{coin:Coin}){
  const [failed,setFailed]=useState('')
  const ticker=c.symbol?.replace(/^\$+/,'')
  const label=ticker?'$'+ticker:short(c.mint)
  const href=c.address?'https://solscan.io/account/'+c.address:'https://pump.fun/coin/'+c.mint
  return <article className={'launch-tile'+(c.selected?' selected':'')} title={c.mint}>
    <span className="launch-icon" aria-hidden="true">
      {c.icon&&c.icon!==failed?<img src={c.icon} alt="" loading="lazy" referrerPolicy="no-referrer"
        onError={()=>setFailed(c.icon!)}/>:(ticker||c.mint).slice(0,3)}
    </span>
    <div className="launch-copy">
      <a className="launch-venue" href={href} target="_blank" rel="noopener noreferrer">
        {c.venue||'Verified launch'} ↗
      </a>
      <a href={'https://solscan.io/token/'+c.mint} target="_blank" rel="noopener noreferrer"
        aria-label={label+' on Solscan'}><strong>{label}</strong></a>
      {c.name&&<b>{c.name}</b>}
      {c.weight!=null&&<span className="launch-weight">{Number(c.weight.toPrecision(4))}× estimated weight</span>}
      <small>{[Number.isFinite(c.cap)&&'Cap '+usd(c.cap!),Number.isFinite(c.price)&&usd(c.price!)]
        .filter(Boolean).join(' · ')||short(c.mint)}</small>
    </div>
  </article>
}

function Launches({coins,unavailable}:{coins:Coin[],unavailable:boolean}){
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
      {unavailable?<div role="status"><strong>Launches unavailable</strong>
        <p>We couldn’t load verified launches. Please try again shortly.</p></div>:
        <div><strong>Your coin in the launch feed</strong>
          <p>Launch with $MEMAQ to appear here after verification.</p></div>}
      <a href="launchpad.html#/launch" className="btn primary">Launch a coin</a>
    </div>:<div id="launch-grid" className="launch-grid">
      {visible.map(c=><Tile key={c.mint} coin={c}/>)}
    </div>}
    {coins.length>0&&unavailable&&<p role="status">Some verified launches couldn’t be loaded.</p>}
  </>
}
const root=createRoot(document.getElementById('launches')!)
export function renderLaunches(coins:Coin[],unavailable=false){
  root.render(<Launches coins={coins} unavailable={unavailable}/>)
}
