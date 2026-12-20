'use strict'
;(() => {
  const button = document.getElementById('wallet-button')
  const dialog = document.getElementById('wallet-dialog')
  const title = document.getElementById('wallet-title')
  const info = document.getElementById('wallet-info')
  const list = document.getElementById('wallet-list')
  const status = document.getElementById('wallet-status')
  const registered = new Set()
  let current, address, pending = false, unsubscribe
  const solana = chains => chains?.some(chain => chain.startsWith('solana:'))
  const account = accounts => accounts?.find(a => solana(a.chains))?.address

  function standard(wallet) {
    const f = wallet.features
    return {
      name: wallet.name,
      async sign(tx, expected) {
        const account=wallet.accounts.find(a=>a.address===expected && a.chains.includes('solana:mainnet'))
        const signer=f['solana:signTransaction']
        if(!account||!signer)throw Error('Choose a wallet that supports signing Solana mainnet transactions.')
        const [result]=await signer.signTransaction({account,chain:'solana:mainnet',transaction:tx.serialize({requireAllSignatures:false})})
        return result.signedTransaction
      },
      async connect() {
        const result = await f['standard:connect'].connect()
        return account(result.accounts)
      },
      disconnect: () => f['standard:disconnect']?.disconnect(),
      listen: update => f['standard:events']?.on('change', event => {
        if (event.accounts) update(account(event.accounts))
      })
    }
  }

  function injected(name, provider) {
    return {
      name,
      async sign(tx) {
        if(!provider.signTransaction)throw Error('Signing unavailable in this wallet.')
        return (await provider.signTransaction(tx)).serialize()
      },
      async connect() {
        const response = await provider.connect()
        return (response?.publicKey || provider.publicKey)?.toString()
      },
      disconnect: () => provider.disconnect?.(),
      listen(update) {
        const change = key => update(key?.toString())
        const clear = () => update(null)
        provider.on?.('accountChanged', change)
        provider.on?.('disconnect', clear)
        return () => {
          provider.removeListener?.('accountChanged', change)
          provider.removeListener?.('disconnect', clear)
        }
      }
    }
  }

  function wallets() {
    const options = [...registered].map(standard)
    const phantom = window.phantom?.solana || window.solana
    const legacy = [['Phantom', phantom?.isPhantom && phantom], ['Solflare', window.solflare]]
    for (const [name, provider] of legacy) {
      if (provider?.connect && !options.some(w => w.name.toLowerCase() === name.toLowerCase()))
        options.push(injected(name, provider))
    }
    return options
  }

  function action(text, handler, style='lined') {
    const el = document.createElement('button')
    el.className = style
    el.textContent = text
    el.onclick = handler
    el.disabled = pending
    list.append(el)
  }

  function render(message='') {
    button.textContent = address ? address.slice(0,4)+'…'+address.slice(-4) : 'Connect Wallet'
    button.classList.toggle('connected', !!address)
    title.textContent = current ? 'Wallet connected' : 'Connect Wallet'
    status.textContent = message
    list.replaceChildren()
    if (current) {
      info.textContent = current.name + ' · Solana'
      const full = document.createElement('address')
      full.textContent = address
      list.append(full)
      action('Copy address', async () => {
        try {
          await navigator.clipboard.writeText(address)
          status.textContent = 'Address copied'
        } catch { status.textContent = 'Select the address above to copy it manually.' }
      }, 'action quiet')
      action('Disconnect', disconnect, 'action primary')
      return
    }
    const options = wallets()
    info.textContent = options.length
      ? 'Choose a Solana wallet to share your public address. No signatures or transactions.'
      : 'No Solana wallet detected. Enable a wallet extension such as Phantom or Solflare, or open this page in your wallet browser.'
    for (const wallet of options) action(wallet.name, () => connect(wallet))
    if (!options.length) action('Check again', () => render('Wallet check complete.'), 'action primary')
  }

  window.GodWallet=Object.freeze({
    get address(){return address},
    sign(tx,expected){
      if(!current||expected!==address)throw Error('Wallet changed. Try again.')
      return current.sign(tx,expected)
    }
  })
  function update(next) {
    address = next || null
    if (!address) {
      current = null
      unsubscribe?.()
      unsubscribe = null
    }
    render()
  }

  async function connect(wallet) {
    if (pending) return
    pending = true
    render('Confirm the connection in '+wallet.name+'…')
    try {
      const key = await wallet.connect()
      if (!key) throw Error('No account')
      current = wallet
      unsubscribe = wallet.listen(next => {
        if (current === wallet) update(next)
      })
      pending = false
      update(key)
      dialog.close()
    } catch (error) {
      pending = false
      update(null)
      render(error?.code === 4001 ? 'Connection cancelled.' : 'Could not connect. Unlock your wallet and try again.')
    }
  }

  async function disconnect() {
    pending = true
    render('Disconnecting…')
    try {
      await current.disconnect()
      update(null)
      dialog.close()
    } catch {
      update(null)
      render('Disconnected locally. Check site permissions in your wallet.')
    } finally {
      pending = false
      list.querySelectorAll('button').forEach(b => b.disabled = false)
    }
  }

  button.onclick = () => {
    if (!pending) render()
    dialog.showModal()
  }
  dialog.querySelector('.close').onclick = () => dialog.close()
  dialog.onclick = event => {
    if (event.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close()
  }

  // Wallet Standard supports extensions loaded both before and after this script.
  const api = Object.freeze({
    register(...entries) {
      const accepted = entries.filter(w => solana(w.chains) && w.features?.['standard:connect']?.connect)
      accepted.forEach(w => registered.add(w))
      if (dialog.open && !pending && !current) render()
      return () => {
        accepted.forEach(w => registered.delete(w))
        if (dialog.open && !pending && !current) render()
      }
    }
  })
  window.addEventListener('wallet-standard:register-wallet', event => event.detail(api))
  window.dispatchEvent(new CustomEvent('wallet-standard:app-ready', {detail:api}))
})()
