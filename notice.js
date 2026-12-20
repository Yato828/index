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
  import('./registry.mjs?v=11').then(async ({config}) => {
    const {api, ca} = await config()
    if (!api || !ca) message.textContent = 'Launches, payouts and buybacks aren’t live yet. Explore how they work below.'
  }).catch(() => {
    message.textContent = 'Feature status is unavailable. Check each action before signing.'
  })
})()
