import {config, request, validMint} from './registry.mjs?v=11'

const status = document.querySelector('[data-reward-status]')
const receipt = document.querySelector('#reward-receipt')
const badges = document.querySelectorAll('[data-reward-badge]')
const slots = document.querySelector('[data-reward-slots]')

function label(tag, text, cls){
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (cls) node.className = cls
  return node
}

function proof(signature, text){
  if (typeof signature !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature)) return 'Pending'
  const link = label('a', text + ' ↗')
  link.href = 'https://solscan.io/tx/' + signature
  link.rel = 'noopener noreferrer'
  link.target = '_blank'
  return link
}

const sol = value => {
  if (!Number.isSafeInteger(value) || value < 0) throw Error('Missing amount')
  return (value / 1e9).toLocaleString('en-US', {maximumFractionDigits: 9}) + ' SOL'
}

function allocation(row){
  const entry = label('div', '', 'reward-entry')
  const coin = label('div')
  const short = row.token.slice(0, 6) + '…' + row.token.slice(-6)
  const mint = label('a', short)
  mint.href = 'https://solscan.io/token/' + row.token
  mint.rel = 'noopener noreferrer'
  mint.target = '_blank'
  mint.title = row.token
  const symbol = label('strong', row.symbol ? '$' + row.symbol : short)
  const id = label('small')
  id.append(mint, ' · ' + Number(row.weight.toPrecision(6)) + '× weight')
  coin.append(symbol, id)
  entry.append(coin)
  for (const [amount, name, signature, action] of [
    [row.creatorLamports, 'to creator', row.payoutSignature, 'Paid'],
    [row.buybackLamports, 'for buyback', row.buybackSignature, 'Purchased']
  ]){
    const cell = label('div')
    const state = label('small')
    state.append(amount ? proof(signature, action) : 'No allocation')
    cell.append(label('strong', sol(amount)), ' ' + name, state)
    entry.append(cell)
  }
  return entry
}

function showRound(round){
  const entries = document.createDocumentFragment()
  const fees = label('div', '', 'reward-proof')
  fees.append(proof(round.sourceSignature, 'Creator fee collection'), proof(round.signature, 'Round funding'))
  entries.append(fees)
  for (const row of round.allocations.slice(0, 3)) {
    if (validMint(row.token)) entries.append(allocation(row))
  }
  if (round.allocations.length > 3) {
    const more = label('a', 'See all ' + round.allocations.length + ' allocations ↗')
    more.href = 'rewards.html'
    entries.append(more)
  }
  receipt.replaceChildren(entries)
  receipt.hidden = false
}

function display(state, message, remaining, sponsor){
  const count = Number.isInteger(remaining) && remaining >= 0 && remaining <= 100
  const waiver = document.querySelector('[data-waiver]')
  if (waiver) {
    waiver.hidden = count && remaining === 0
    waiver.querySelector('[data-waiver-label]').textContent = count ? remaining + ' of 100 left' : 'First 100 launches'
  }
  for (const badge of badges) {
    // Keep the live status by the fixed pair. The hero only highlights connected rounds.
    badge.hidden = badge.classList.contains('reward-badge') && !['Rewards enabled', 'Awaiting funding'].includes(state)
    badge.textContent = badge.hidden ? '' : state
  }
  slots.textContent = count ? (remaining ? remaining + ' of 100 remaining.' : 'All 100 filled. No later service fee is currently set.') : ''
  if(sponsor&&count&&remaining>0&&slots.closest('form'))slots.append(' Sponsor review available for standard launches up to 0.05 SOL. Pay upfront. Refunds need approval.')
  if(!sponsor&&count&&remaining>0&&slots.closest('form'))slots.append(' No sponsor refunds available.')
  if (status) status.textContent = message
  if (receipt) receipt.hidden = true
}

let version = 0
async function refresh(){
  const id = ++version
  try {
    const cfg = await config()
    if (id !== version) return
    if (!cfg.api) {
      display('Rewards inactive', 'Payouts and buybacks are offline. No rounds have been verified.')
      return
    }
    const data = await request(cfg, 'rewards')
    if (id !== version) return
    const enabled = cfg.ca && data.enabled === true
    const round = cfg.ca && data.latest
    const state = !enabled ? 'Rewards inactive' : round ? 'Rewards enabled' : 'Awaiting funding'
    if (!round) {
      display(state, enabled
        ? 'The first round is awaiting funding. There are no confirmed payouts or buybacks yet.'
        : 'The fee index is inactive for this mint. No funded rounds to display.', data.freeRemaining,data.sponsor)
      return
    }
    const progress = round.allocations
    const paid = progress.filter(a => a.payoutSignature).length
    const bought = progress.filter(a => a.buybackSignature).length
    const summary = 'Round ' + round.id + ' allocated ' + sol(round.lamports) + ' from ' +
      sol(round.feeLamports) + ' in fees. Confirmed ' + paid + ' of ' + progress.length +
      ' creator payments and ' + bought + ' of ' + progress.length + ' buybacks.'
    display(state, summary, data.freeRemaining,data.sponsor)
    if (receipt) showRound(round)
  } catch {
    if (id === version) display('Status unavailable', 'Unable to verify round funding right now. Try again later.')
  }
}

window.addEventListener('mint-changed', () => {
  display('Checking rewards', 'Checking the new mint…')
  refresh()
})
window.addEventListener('pageshow', e => { if (e.persisted) refresh() })
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh() })
setInterval(() => { if (!document.hidden) refresh() }, 60000)
refresh()
