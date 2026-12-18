'use strict'
;(() => {
  const dialog = document.createElement('dialog')
  dialog.id = 'memaq-pair'
  dialog.setAttribute('aria-labelledby', 'mp-title')
  dialog.innerHTML = `
    <style>
      #memaq-pair{--ink:#10111b;--accent:#7045ff;--lime:#c2ff42;box-sizing:border-box;color:var(--ink);background:#fff;width:min(492px,calc(100vw - 34px));padding:clamp(18px,5vw,28px);border:2px solid;border-radius:16px;box-shadow:6px 6px var(--ink);max-height:88dvh;overflow:auto;overscroll-behavior:contain;font:500 16px/1.4 'DM Sans',system-ui,sans-serif;text-align:left}
      #memaq-pair::backdrop{background:rgb(16 17 27 / .55);backdrop-filter:blur(4px)}
      #memaq-pair [hidden]{display:none!important}
      #memaq-pair button,#memaq-pair input{font:inherit;color:inherit;box-sizing:border-box;letter-spacing:normal;background:white}
      #memaq-pair button{display:flex;align-items:center;justify-content:center;gap:10px;cursor:pointer;padding:0;border:0;font-weight:800}
      #memaq-pair :focus-visible{outline:3px solid var(--accent);outline-offset:2px}
      #memaq-pair p{margin:8px 0 16px;letter-spacing:-.01em}
      #memaq-pair .mp-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
      #mp-title{margin:0;font:900 clamp(23px,6vw,32px)/1.05 'DM Sans',system-ui,sans-serif;letter-spacing:-.055em}
      #memaq-pair #mp-close{width:38px;height:38px;border:2px solid;border-radius:50%;flex:none}
      #memaq-pair #mp-close:hover{background:var(--lime)}
      #memaq-pair #mp-query{width:100%;padding:12px 14px;border:2px solid var(--ink);border-radius:12px;height:50px;appearance:none}
      #memaq-pair #mp-message{font-size:14px;color:#545568;margin:18px 0 6px}
      #mp-results{padding:5px;margin:0 -5px;max-height:min(320px,38dvh);overflow:auto;overscroll-behavior:contain}
      #memaq-pair .mp-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;width:100%;height:62px;padding:6px 8px;text-align:left;border-radius:10px}
      #memaq-pair .mp-row:hover,#memaq-pair .mp-row:focus-visible{background:#ede8ff}
      #memaq-pair .mp-row small,#memaq-pair .mp-row strong{display:block;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
      #memaq-pair .mp-row small{font-size:13px;font-weight:550;color:#515164}
      #memaq-pair .mp-row::after{content:"›";font:600 28px/1 system-ui}
      #memaq-pair .mp-icon{display:grid;place-items:center;position:relative;border:2px solid var(--ink);border-radius:50%;overflow:hidden;width:38px;height:38px;background:var(--lime);font-size:17px;font-weight:900;color:var(--ink)}
      #memaq-pair .mp-icon img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
      #mp-tokens{display:grid;grid-template-columns:1fr 1fr;position:relative;overflow:hidden;border-radius:14px;border:2px solid;margin:20px 0 14px}
      #mp-tokens>span{display:grid;justify-items:center;gap:8px;background:var(--lime);padding:18px 12px;font-size:clamp(16px,4vw,21px);font-weight:900;text-align:center;overflow-wrap:anywhere;min-width:0}
      #mp-tokens>span+span{background:var(--accent);border-left:2px solid var(--ink);color:#fff}
      #mp-tokens::after{content:"/";position:absolute;top:50%;left:50%;translate:-50% -50%;display:grid;place-items:center;width:30px;height:30px;background:white;border:2px solid;border-radius:50%;font-weight:900}
      #mp-tokens .mp-icon{background:white;width:46px;height:46px}
      #mp-mint{display:block;font:14px/1.5 ui-monospace,monospace;overflow-wrap:anywhere;user-select:all}
      #memaq-pair #mp-warning{border-top:1px solid #d9d8df;margin-top:18px;padding-top:16px;font-size:15px}
      #memaq-pair #mp-copy{width:100%;min-height:50px;border-radius:12px;background:var(--lime);border:2px solid;box-shadow:3px 3px}
      #memaq-pair #mp-copy:active{translate:2px 2px;box-shadow:1px 1px}
      #memaq-pair #mp-change{width:100%;margin-top:10px;min-height:40px;color:#5732cf}
      #memaq-pair #mp-change:hover{text-decoration:underline}
      #mp-manual{width:100%;box-sizing:border-box;margin-top:12px;font-size:14px}
    </style>
    <div class="mp-top">
      <h2 id="mp-title"></h2>
      <button type="button" id="mp-close" aria-label="Close">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M4 16 16 4" stroke="currentColor" stroke-width="2.4"/></svg>
      </button>
    </div>
    <div id="mp-picker">
      <p>Choose your Solana token to preview its index pair.</p>
      <input id="mp-query" type="search" placeholder="Name, ticker or mint address" aria-label="Name, ticker or mint address" autocomplete="off" spellcheck="false" autocapitalize="none" maxlength="80">
      <p id="mp-message" role="status"></p>
      <div id="mp-results"></div>
    </div>
    <div id="mp-preview" hidden>
      <div id="mp-tokens"></div>
      <p id="mp-weight" hidden></p>
      <strong id="mp-source"></strong>
      <code id="mp-mint"></code>
      <p id="mp-warning"><strong>Pairing is unavailable.</strong> Index entry requires a liquidity pair with the official $MEMAQ token. Its mint address hasn’t been published yet.</p>
      <button type="button" id="mp-copy" aria-live="polite">Copy pair details</button>
      <textarea id="mp-manual" aria-label="Select and copy these pair details" rows="5" readonly hidden></textarea>
      <button type="button" id="mp-change">Choose another coin</button>
    </div>`
  const get = id => dialog.querySelector('#mp-' + id)
  const query = get('query'), results = get('results'), message = get('message')
  const copy = get('copy'), manual = get('manual')
  const short = m => m.slice(0, 5) + '…' + m.slice(-5)
  const ticker = coin => coin.symbol ? '$' + coin.symbol.replace(/^\$+/, '') : short(coin.mint)
  let revision = 0, timer

  // A 32-byte public key is necessary, but doesn't establish that the mint exists.
  function validMint(mint) {
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return false
    const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
    let n = 0n
    for (const c of mint) n = n * 58n + BigInt(alphabet.indexOf(c))
    const bytes = n === 0n ? 0 : Math.ceil(n.toString(16).length / 2)
    return bytes + mint.match(/^1*/)[0].length === 32
  }

  function icon(coin) {
    const node = document.createElement('span')
    node.className = 'mp-icon'
    node.setAttribute('aria-hidden', 'true')
    node.textContent = (coin.symbol || coin.mint).replace(/^\$+/, '').slice(0, 1)
    if (coin.icon?.startsWith('https://static.datapi.jup.ag/') || coin.icon?.startsWith('icons/') || coin === memaq && coin.icon) {
      const image = document.createElement('img')
      image.alt = ''
      image.onerror = () => image.remove()
      image.src = coin.icon
      node.append(image)
    }
    return node
  }
  const memaq = {symbol: 'MEMAQ', icon: 'avatar.png'}

  function preview(coin, custom = false) {
    const current = ++revision
    clearTimeout(timer)
    get('picker').hidden = true
    get('preview').hidden = false
    get('title').textContent = 'Pair preview'
    get('tokens').replaceChildren(...[coin, memaq].map(token => {
      const item = document.createElement('span')
      item.append(icon(token), ticker(token))
      return item
    }))
    const label = custom ? 'Unverified Solana address' : 'Solana mint'
    const weight=get('weight')
    weight.hidden=true
    window.Market.snapshot.then(({items})=>{
      if(current!==revision||!items||!(coin.cap>0))return
      const sample=items.filter(c=>basket.includes(c.mint))
      if(sample.length!==basket.length)return
      const inSample=sample.some(c=>c.mint===coin.mint)
      const total=sample.reduce((n,c)=>n+c.cap,inSample?0:coin.cap)
      const percent=(100*coin.cap/total).toLocaleString('en-US',{maximumSignificantDigits:3})
      weight.textContent=inSample?'Sample index weight: '+percent+'%':
        'Adding this coin to the sample would give it a weight of '+percent+'% by market cap.'
      weight.hidden=false
    })
    get('source').textContent = label
    get('mint').textContent = coin.mint
    copy.textContent = 'Copy pair details'
    manual.hidden = true
    const mint=window.memaqMint
    get('warning').textContent=mint
      ? 'Preview only. Pool creation and index verification are still in development.'
      : 'Pairing is unavailable. Index entry requires a liquidity pair with the official $MEMAQ token. Its mint address hasn’t been published yet.'
    const details = [ticker(coin) + ' / $MEMAQ · Preview', label, coin.mint,
      mint?'$MEMAQ mint: '+mint:'$MEMAQ mint unpublished. Pairing unavailable.'].join('\n')
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(details)
        if (revision === current) copy.textContent = 'Pair details copied'
      } catch {
        if (revision !== current) return
        manual.value = details
        manual.hidden = false
        manual.select()
      }
    }
    dialog.scrollTop = 0
    copy.focus({preventScroll:true})
  }

  function choice(coin, custom = false) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'mp-row'
    const text = document.createElement('span'), main = document.createElement('strong')
    const sub = document.createElement('small')
    main.textContent = custom ? 'Preview this address' : ticker(coin)
    sub.textContent = [short(coin.mint), coin.name].filter(Boolean).join(' · ')
    text.append(main, sub)
    button.append(icon(coin), text)
    button.title = coin.mint
    button.onclick = () => preview(coin, custom)
    return button
  }

  function search(immediate = false) {
    const current = ++revision
    clearTimeout(timer)
    const value = query.value.trim().replace(/^\$/, '')
    results.replaceChildren()
    const exact = validMint(value)
    if (!exact && value.length >= 32 && !value.includes(' ')) {
      message.textContent = 'Check the full Solana mint address.'
      return
    }
    if (exact) results.append(choice({mint:value}, true))
    message.textContent = 'Searching Solana tokens…'
    timer = setTimeout(async () => {
      let data
      try {
        data = await window.Market.catalog(value,0,'cap',-1)
        if (value && !data.items.length) data = await window.Market.find(value, 0, 'cap', true)
      } catch {
        data = {items:[], offline:true}
      }
      if (current !== revision) return
      const coins = data.items.filter(c => validMint(c.mint) && (!exact || c.mint === value))
      if (!coins.length) {
        message.textContent = exact ? 'No catalog match. Check the address before using it.'
          : data.offline ? 'Search unavailable. Paste a mint address to preview a pair.'
          : 'No matches. Try a different ticker or the full mint address.'
        return
      }
      message.textContent = !value ? 'From the token catalog' : data.offline ? 'Cached matches' : 'Matching tokens'
      results.replaceChildren(...coins.map(c => choice(c)))
    }, immediate ? 0 : 250)
  }

  function picker() {
    get('title').textContent = 'Pair with $MEMAQ'
    get('preview').hidden = true
    get('picker').hidden = false
    query.focus()
    query.select()
    search(true)
  }
  query.oninput = () => search()
  query.onkeydown = e => {
    if (e.isComposing) return
    if (e.key === 'ArrowDown') results.firstElementChild?.focus()
    if (e.key === 'Enter') {
      e.preventDefault()
      if (results.childElementCount === 1) results.firstElementChild.click()
      else if (results.childElementCount) results.firstElementChild.focus()
      else search(true)
    }
  }
  get('change').onclick = picker
  get('close').onclick = () => dialog.close()
  dialog.onclick = e => {
    if (e.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
  }
  dialog.onclose = () => { ++revision; clearTimeout(timer) }
  window.openMemaqPair = coin => {
    if (!dialog.isConnected) document.body.append(dialog)
    if (!dialog.open) dialog.showModal()
    query.value = ''
    if (validMint(coin?.mint)) preview(coin)
    else picker()
  }
})()
