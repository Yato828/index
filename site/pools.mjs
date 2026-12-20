// Raydium API v3 is an indexed view. A match is evidence of a listed pool,
// never of a wallet's LP position, an executed trade or an amount owed.
// https://docs.raydium.io/reference/program-addresses
const CPMM = 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C'
const TOKEN_PROGRAMS = new Set([
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
])
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const MAX_PAGES = 10

// Only validates address encoding. The all-zero key is the system program.
export function validMint(value) {
  if (typeof value !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return false
  let n = 0n
  for (const c of value) n = n * 58n + BigInt(ALPHABET.indexOf(c))
  return n !== 0n && value.match(/^1*/)[0].length + Math.ceil(n.toString(16).length / 2) === 32
}

function supported(asset) {
  return validMint(asset?.address) && (asset.chainId == null || asset.chainId === 101)
    && (asset.programId == null || TOKEN_PROGRAMS.has(asset.programId))
}

function label(value, limit) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/g, '').trim().slice(0, limit)
    : ''
}

const nonnegative = value => Number.isFinite(value) && value >= 0 ? value : null

// https://docs.raydium.io/reference/fee-comparison
// CPMM config rates are millionths. Protocol/fund take a share of the
// trade fee. An optional creator fee is separate and isn't LP income.
function fees(row) {
  const {protocolFeeRate, fundFeeRate, tradeFeeRate} = row.config || {}
  const ppm = value => Number.isInteger(value) && value >= 0 && value <= 1e6
  const total = protocolFeeRate + fundFeeRate
  const lpFeeShare = ppm(protocolFeeRate) && ppm(fundFeeRate) && total <= 1e6
    ? (1e6 - total) / 1e6 : null
  const rate = tradeFeeRate == null ? row.feeRate : ppm(tradeFeeRate) ? tradeFeeRate / 1e6 : null
  const feeRate = !row.hasDynamicFee && Number.isFinite(rate) && rate >= 0 && rate < 1
    && (row.feeRate == null || row.feeRate === rate) ? rate : null
  return {feeRate, lpFeeShare}
}

function normalize(row, mint, token) {
  // poolType=standard also returns legacy AMM v4 pools.
  if (row?.programId !== CPMM || !validMint(row.id)) return
  const {mintA, mintB, mintAmountA, mintAmountB} = row
  if (!supported(mintA) || !supported(mintB) || mintA.address === mintB.address) return
  const first = mintA.address === mint
  if (!first && mintB.address !== mint) return
  const other = first ? mintB : mintA
  if (token && other.address !== token) return
  if (row.id === mint || row.id === other.address) return
  if (row.openTime != null && !(Number(row.openTime) * 1000 <= Date.now())) return
  // The API already converts mint balances into whole-token units.
  const tokenReserve = first ? mintAmountB : mintAmountA
  const memaqReserve = first ? mintAmountA : mintAmountB
  if (!nonnegative(tokenReserve) || !nonnegative(memaqReserve)) return
  const priceInMemaq = memaqReserve / tokenReserve
  if (!nonnegative(priceInMemaq)) return
  return {
    address: row.id, token: other.address,
    symbol: label(other.symbol, 24), name: label(other.name, 80),
    liquidityUsd: nonnegative(row.tvl), volume24hUsd: nonnegative(row.day?.volume),
    ...fees(row), tokenReserve, memaqReserve, priceInMemaq
  }
}

export async function discover({mint, token, signal, fetcher = fetch}) {
  if (!validMint(mint) || (token != null && (!validMint(token) || token === mint))) {
    throw new TypeError('Expected distinct Solana mint addresses')
  }
  const url = new URL('https://api-v3.raydium.io/pools/info/mint')
  url.searchParams.set('mint1', mint)
  if (token) url.searchParams.set('mint2', token)
  url.searchParams.set('poolType', 'standard')
  url.searchParams.set('poolSortField', 'liquidity')
  url.searchParams.set('sortType', 'desc')
  url.searchParams.set('pageSize', '100')
  const pools = new Map()
  for (let page = 1; page <= MAX_PAGES; page++) {
    url.searchParams.set('page', String(page))
    const response = await fetcher(url.href, {signal, credentials: 'omit'})
    if (!response.ok) throw new Error('Raydium HTTP ' + response.status)
    const body = await response.json()
    const result = body?.data
    if (body?.success !== true || !Array.isArray(result?.data) || typeof result.hasNextPage !== 'boolean') {
      throw new Error('Invalid Raydium pool response')
    }
    for (const row of result.data) {
      const pool = normalize(row, mint, token)
      if (pool && !pools.has(pool.address)) pools.set(pool.address, pool)
    }
    if (!result.hasNextPage) return {pools: [...pools.values()], partial: false}
  }
  return {pools: [...pools.values()], partial: true}
}
