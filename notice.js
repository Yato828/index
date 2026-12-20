// Set this to false and publish once to remove the notice on every page.
;(() => {
  const showNotice = true
  if (!showNotice || document.getElementById('site-notice')) return

  const notice = document.createElement('div')
  notice.id = 'site-notice'
  notice.setAttribute('role', 'note')
  const label = document.createElement('strong')
  label.textContent = 'Early access'
  const message = document.createElement('span')
  const early = 'Some features are still in development.'
  message.textContent = early
  notice.append(label, message)
  document.body.prepend(notice)

  // On a static host there is no shared ledger. Show exactly what is offline.
  const registry = import('./registry.mjs?v=11')
  let version = 0
  async function refresh() {
    const id = ++version
    try {
      const {api, ca} = await (await registry).config()
      if (id === version) message.textContent = api && ca ? early : 'Launches, payouts and buybacks aren’t live yet.'
    } catch {
      if (id === version) message.textContent = 'Feature status is unavailable. Check each action before signing.'
    }
  }
  window.addEventListener('mint-changed', refresh)
  window.addEventListener('pageshow', event => { if (event.persisted) refresh() })
  refresh()
})()
