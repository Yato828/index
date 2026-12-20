'use strict'
;(() => {
  const dialog = document.createElement('dialog')
  dialog.id = 'memaq-pair'
  dialog.setAttribute('aria-labelledby', 'mp-title')
  dialog.innerHTML = `

    <div class="mp-top">
      <h2 id="mp-title"></h2>
      <button type="button" id="mp-close" aria-label="Close">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M4 16 16 4" stroke="currentColor" stroke-width="2.4"/></svg>
      </button>
    </div>
    <div id="mp-picker">
      <p>Search a Solana coin or paste its mint to check the pair.</p>
      <input id="mp-query" type="search" placeholder="Name, ticker or mint address" aria-label="Name, ticker or mint address" autocomplete="off" spellcheck="false" autocapitalize="none" maxlength="80">
      <p id="mp-message" role="status"></p>
      <div id="mp-results"></div>
    </div>
    <div id="mp-preview" hidden>
      <div id="mp-tokens"></div>
      <p id="mp-weight" hidden></p>
      <strong id="mp-source"></strong>
      <code id="mp-mint"></code><a id="mp-verify" target="_blank" rel="noopener noreferrer">View on Solscan ↗</a>
      <p id="mp-warning" role="status"></p>
      <div id="mp-evidence"></div>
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
    return n !== 0n && bytes + mint.match(/^1*/)[0].length === 32
  }

  function icon(coin) {
    const node = document.createElement('span')
    node.className = 'mp-icon'
    node.setAttribute('aria-hidden', 'true')
    node.textContent = (coin.symbol || coin.mint).replace(/^\$+/, '').slice(0, 1)
    if (coin.icon?.startsWith('https://static.datapi.jup.ag/') || coin.icon?.startsWith('icons/') || coin.icon?.startsWith('tokens/') || coin === memaq && coin.icon) {
      const image = document.createElement('img')
      image.alt = ''
      image.onerror = () => image.remove()
      image.src = coin.icon
      node.append(image)
    }
    return node
  }
  const memaq = {symbol: 'MEMAQ', icon: 'avatar.png?v=3'}

  function preview(coin, custom = false) {
    const current = ++revision
    clearTimeout(timer)
    get('picker').hidden = true
    get('preview').hidden = false
    get('title').textContent = 'Check pair'
    get('tokens').replaceChildren(...[coin, memaq].map(token => {
      const item = document.createElement('span')
      item.append(icon(token), ticker(token))
      return item
    }))
    const label = custom ? 'Unverified Solana address' : 'Solana mint'
    const weight=get('weight')
    weight.hidden=true
    window.featured.then(sample=>{
      if(current!==revision)return
      if(window.memaqMembers){
        const values=[...window.memaqMembers.values()]
        const member=window.memaqMembers.get(coin.mint)
        if(member&&values.every(c=>Number.isFinite(c.cap)&&c.cap>0)){
          weight.textContent='Index weight: '+(100*member.cap/values.reduce((n,c)=>n+c.cap,0)).toLocaleString('en-US',{maximumSignificantDigits:3})+'%'
          weight.hidden=false
        }
        return
      }
      if(!sample.length||!(coin.cap>0))return
      const inSample=basket.has(coin.mint)
      const total=sample.reduce((n,c)=>n+c.cap,inSample?0:coin.cap)
      const percent=(100*coin.cap/total).toLocaleString('en-US',{maximumSignificantDigits:3})
      weight.textContent=inSample?'Sample index weight: '+percent+'%':
        'Adding this coin to the sample would give it a weight of '+percent+'% by market cap.'
      weight.hidden=false
    })
    get('source').textContent = label
    get('mint').textContent = coin.mint
    get('verify').href='https://solscan.io/token/'+coin.mint
    copy.textContent = 'Copy pair details'
    copy.classList.remove('copied')
    manual.hidden = true
    const warning=get('warning'),box=get('evidence')
    warning.textContent='Checking the official mint…'
    box.replaceChildren()
    const live=()=>current===revision && dialog.open
    copy.disabled=true
    import('./pairs.mjs?v=11').then(({showPair})=>showPair(coin.mint,box,warning,live,cfg=>{
      const mint=cfg.ca
      if(mint===coin.mint)return
      copy.disabled=false
      const details = [ticker(coin) + ' / $MEMAQ', label, coin.mint,
        mint?'$MEMAQ mint: '+mint:'$MEMAQ mint unpublished. Pairing unavailable.'].join('\n')
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(details)
          if (live()) {copy.textContent = 'Pair details copied';copy.classList.add('copied')}
        } catch {
          if (!live()) return
          manual.value = details
          manual.hidden = false
          manual.select()
        }
      }
    })).catch(()=>{if(live())warning.textContent='Pair check unavailable. Try again later.'})
    dialog.scrollTop = 0
    get('close').focus({preventScroll:true})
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
        const featured=(await window.featured).filter(c=>exact?c.mint===value:
          (c.symbol+' '+c.name).toLowerCase().includes(value.toLowerCase()))
        data=featured.length?{items:featured}:await window.Market.catalog(value,0,'cap',-1)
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
