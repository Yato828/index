import {useState} from 'react'
import {createRoot} from 'react-dom/client'

type Coin = {
  mint:string, name?:string, symbol?:string, icon?:string,
  launched?:boolean, paired?:boolean, price?:number, cap?:number
}
const short=(mint:string)=>mint.slice(0,5)+'…'+mint.slice(-5)
const usd=(amount:number)=>amount.toLocaleString('en-US',{style:'currency',currency:'USD',notation:'compact',maximumSignificantDigits:4})

function Tile({coin:c,copy=false}:{coin:Coin,copy?:boolean}){
  const [failed,setFailed]=useState('')
  const ticker=c.symbol?.replace(/^\$+/,'')
  return <a className="launch-tile" title={c.mint} tabIndex={copy?-1:0}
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
  const moving=coins.length>1
  return <>
    <div className="launch-heading">
      <h2>Memecoin launches</h2>
      {moving&&<button aria-expanded={expanded} onClick={()=>toggle(!expanded)}>
        {expanded?'Hide list':'View all ('+coins.length+')'}
      </button>}
    </div>
    {!coins.length?<div className="launch-empty">
      <div className="launch-orb" aria-hidden="true"><img src="symbol.svg" alt=""/></div>
      <div><strong>No launches or pairs to show yet</strong>
        <p>Coins launched here or paired with $MEMAQ appear here once confirmed.</p></div>
      <a href="launchpad.html#/launch" className="btn primary">Launch a coin</a>
    </div>:<>
      <div className={coins.length===1?"launch-window solo":"launch-window"}>
        <div className="launch-belt" style={{animationDuration:Math.ceil(5/coins.length)*coins.length*8+'s'}}>
          {Array.from({length:coins.length===1?1:2*Math.ceil(5/coins.length)},(_,i)=>
            <div className="launch-group" key={i} aria-hidden={i>0}>
              {coins.map(c=><Tile key={c.mint} coin={c} copy={i>0}/>)}
            </div>)}
        </div>
      </div>
      {moving&&expanded&&<div className="launch-grid">{coins.map(c=><Tile key={c.mint} coin={c}/>)}</div>}
    </>}
  </>
}
const root=createRoot(document.getElementById('launches')!)
export function renderLaunches(coins:Coin[]){
  root.render(<Launches coins={coins}/>)
}
