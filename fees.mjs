import {validMint} from './pools.mjs'

// All rates and shares are fractions. Each volume belongs to one venue.
// https://pump.fun/docs/fees — Custom Pair coins, creator fees enabled.
// https://docs.raydium.io/reference/fee-comparison — CPMM, base fee only.
const CURVE = 0.003
const GRADUATED = 0.0005
const LP_SHARE = 0.84
const TIERS = [0.005, 0.03, 0.25, 0.30, 0.35, 0.40, 0.50, 0.70, 0.75, 1, 1.5, 2, 2.5, 4]
const inRange = (x, max) => Number.isFinite(x) && x >= 0 && x <= max

export function estimate({
  curveVolume = 10000, graduatedVolume = 10000, poolVolume = 10000,
  feeRate = 0.0025, lpFeeShare = LP_SHARE, ownership = 0.1
} = {}) {
  if (![curveVolume, graduatedVolume, poolVolume].every(x => inRange(x, 1e12))) {
    throw new RangeError('Enter a volume from $0 to $1 trillion.')
  }
  if (![feeRate, lpFeeShare, ownership].every(x => inRange(x, 1))) {
    throw new RangeError('Enter fees and shares between 0% and 100%.')
  }
  return {
    listing: 0,
    curve: curveVolume * CURVE,
    graduated: graduatedVolume * GRADUATED,
    lp: poolVolume * feeRate * lpFeeShare * ownership
  }
}

const dollars = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'})
const percent = new Intl.NumberFormat('en-US', {
  style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 4
})
const usd = value => value > 0 && value < 0.01 ? '<$0.01' : dollars.format(value)
const share = value => (value * 100).toLocaleString('en-US', {maximumFractionDigits: 4}) + '%'
const times = '<span class="fc-times" aria-hidden="true">×</span>'

function feeRow(id, role, venue, formula) {
  return `
    <div class="fc-row" role="group" aria-labelledby="fc-${id}-title">
      <div id="fc-${id}-title" class="fc-party"><strong>${role}</strong>${venue}</div>
      <div class="fc-equation">
        <label class="fc-volume">Eligible volume
          <span class="fc-box">$<input id="fc-${id}" type="number" inputmode="decimal"
            aria-label="${venue} volume in USD" value="10000" min="0" max="1000000000000" step="any" required></span>
        </label>
        ${times}${formula}
      </div>
      <div class="fc-gross">Gross fees<output id="fc-${id}-out" aria-label="${venue} gross fees"></output></div>
    </div>`
}

function mount(root) {
  root.setAttribute('aria-labelledby', 'fc-title')
  root.innerHTML = `
    <h2 id="fc-title">Fee calculator</h2>
    <p class="fc-intro"><b>Index membership pays $0.</b> Compare separate trading volumes below. Each example stands on its own.</p>
    <div class="fc-sheet">
      ${feeRow('curve', 'Coin creator', 'Pump.fun bonding curve', '<span>Creator fee<b>' + percent.format(CURVE) + '</b></span>')}
      ${feeRow('graduated', 'Coin creator', 'PumpSwap after graduation', '<span>Creator fee<b>' + percent.format(GRADUATED) + '</b></span>')}
      ${feeRow('lp', 'Liquidity provider', 'Raydium CPMM', `
        <label>Pool fee<select id="fc-tier">
          ${TIERS.map(tier => '<option value="' + tier + '"' + (tier === 0.25 ? ' selected' : '') + '>' + percent.format(tier / 100) + '</option>').join('')}
        </select></label>
        ${times}<span>To LPs<b id="fc-split">${share(LP_SHARE)}</b></span>
        ${times}<label>Your share<span class="fc-box"><input id="fc-own" type="number" value="10"
          min="0" max="100" inputmode="decimal" step="any" required aria-label="Assumed share of pool liquidity in percent">%</span></label>`)}
      <p id="fc-source" hidden>Based on 24h data for <a target="_blank" rel="noopener noreferrer"></a>. Your LP share is an assumption.</p>
      <p id="fc-error" role="status" hidden></p>
    </div>
    <div class="fc-notes">
      <p><a href="https://pump.fun/docs/fees" target="_blank" rel="noopener noreferrer">Pump custom pairs</a> use these rates on the curve and in the canonical PumpSwap pool. Both examples assume you receive the full creator fee in the quote token. Holder Rewards replaces this fee.</p>
      <p><a href="https://docs.raydium.io/reference/fee-comparison" target="_blank" rel="noopener noreferrer">Raydium fees</a> accrue in the pool. Enter the share of liquidity you provide. These USD estimates exclude costs. Network fees, price changes and <a href="https://docs.raydium.io/algorithms/impermanent-loss" target="_blank" rel="noopener noreferrer">impermanent loss</a> can outweigh fees.</p>
    </div>`

  const get = key => root.querySelector('#fc-' + key)
  const tier = get('tier')
  const source = get('source')
  const error = get('error')
  const fields = ['curve', 'graduated', 'lp', 'own'].map(get)
  let split = LP_SHARE

  function render() {
    const [curveVolume, graduatedVolume, poolVolume, own] = fields.map(field =>
      field.validity.valid ? field.valueAsNumber : 0)
    const result = estimate({
      curveVolume, graduatedVolume, poolVolume, feeRate: Number(tier.value) / 100,
      lpFeeShare: split, ownership: own / 100
    })
    const invalidVolume = fields.slice(0, 3).some(field => !field.validity.valid)
    const invalidShare = !get('own').validity.valid
    error.hidden = !invalidVolume && !invalidShare
    error.textContent = [
      invalidVolume && 'Enter a volume from $0 to $1 trillion.',
      invalidShare && 'Enter a pool share between 0% and 100%.'
    ].filter(Boolean).join(' ')
    get('split').textContent = share(split)
    for (const key of ['curve', 'graduated', 'lp']) {
      const output = get(key + '-out')
      const valid = get(key).validity.valid && !(key === 'lp' && invalidShare)
      const text = valid ? usd(result[key]) : '—'
      if (output.value !== text) output.value = text
    }
  }

  root.addEventListener('input', event => {
    if (event.target === tier || event.target === get('lp')) source.hidden = true
    if (event.target === tier) split = LP_SHARE
    render()
  })
  render()

  return pool => {
    const {address, volume24hUsd, feeRate, lpFeeShare} = pool || {}
    if (!validMint(address) || !inRange(volume24hUsd, 1e12)
      || !inRange(feeRate, 1) || !inRange(lpFeeShare, 1)) return false
    get('lp').value = String(volume24hUsd)
    tier.querySelector('[data-pool]')?.remove()
    const rate = Number((feeRate * 100).toFixed(4))
    if (!TIERS.includes(rate)) {
      const option = new Option(percent.format(feeRate), String(rate))
      option.dataset.pool = ''
      tier.add(option)
    }
    tier.value = String(rate)
    split = lpFeeShare
    const link = source.querySelector('a')
    link.textContent = address.slice(0, 6) + '…' + address.slice(-6)
    link.href = 'https://solscan.io/account/' + address
    source.hidden = false
    render()
    return true
  }
}

const root = typeof document === 'undefined' ? null : document.getElementById('fees')
const prefill = root && mount(root)

// Takes one normalized discover() result. Never infer a wallet position.
export function usePool(pool) {
  return prefill ? prefill(pool) : false
}
