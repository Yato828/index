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
  message.textContent = 'Some features are still in development.'
  notice.append(label, message)
  document.body.prepend(notice)

  // On a static host there is no shared ledger. Show exactly what is offline.
  import('./registry.mjs?v=10').then(async ({settings}) => {
    const {api, ca} = await settings()
    if (!api) message.textContent = ca
      ? 'Launch registration, payouts, buybacks and refunds are offline.'
      : 'Pairing, launch registration, payouts, buybacks and refunds aren’t live yet.'
  }).catch(() => {
    message.textContent = 'Feature status is unavailable. Check each action before signing.'
  })
})()
