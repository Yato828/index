import assert from 'node:assert/strict'
import test from 'node:test'
import {discover, validMint} from './site/pools.mjs'

// Selected fields of a real Raydium WSOL / USDC mainnet response.
// The two mints stand in for the index and a constituent in these tests.
const mint = 'So11111111111111111111111111111111111111112'
const token = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const secondPool = '7JuwJuNU88gurFnyWeiyGKbFmExMWcmRZntn9imEzdny'
const row = {
  id: '47hq28mcL7q5GhBg7epyGF2dnuJd4MKFt8QhT7CzYUp4',
  programId: 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C',
  mintA: {address: mint, symbol: 'WSOL', name: 'Wrapped SOL', chainId: 101},
  mintB: {address: token, symbol: 'USDC', name: 'USD Coin', chainId: 101},
  mintAmountA: 2.571454449, mintAmountB: 155.670262,
  feeRate: 0.003, config: {protocolFeeRate: 120000, fundFeeRate: 40000, tradeFeeRate: 3000},
  tvl: 311.21, day: {volume: 22.649350267648565}, openTime: '1749098776'
}
const page = (data, hasNextPage = false) => Response.json({success: true, data: {data, hasNextPage}})
const lookup = (...rows) => discover({mint, token, fetcher: async () => page(rows)})

test('validates decoded byte count, including leading zeros, before any fetch', async () => {
  assert.ok(validMint(mint))
  assert.ok(validMint('1'.repeat(31) + '2'))
  for (const invalid of [null, {}, [mint], '1'.repeat(32), '2'.repeat(32), 'z'.repeat(44),
    mint + ' ', mint + '\n', mint.slice(0, -1) + '0', '1' + mint]) {
    assert.equal(validMint(invalid), false)
  }
  const fetcher = () => assert.fail('invalid mint reached API')
  for (const args of [{mint: ''}, {mint, token: mint}, {mint, token: 'bad'}]) {
    await assert.rejects(discover({...args, fetcher}), /distinct Solana/)
  }
})

test('passes mint filter and cancellation, normalizes price and fee units in either orientation', async () => {
  const signal = new AbortController().signal
  const forward = await discover({mint, token, signal, fetcher: async (url, options) => {
    const {origin, pathname, searchParams} = new URL(url)
    assert.equal(origin + pathname, 'https://api-v3.raydium.io/pools/info/mint')
    assert.equal(searchParams.get('mint1'), mint)
    assert.equal(searchParams.get('mint2'), token)
    assert.equal(searchParams.get('poolType'), 'standard')
    assert.equal(options.signal, signal)
    assert.equal(options.credentials, 'omit')
    return page([row])
  }})
  assert.deepEqual(forward, {partial: false, pools: [{
    address: row.id, token, symbol: 'USDC', name: 'USD Coin',
    liquidityUsd: row.tvl, volume24hUsd: row.day.volume, feeRate: 0.003, lpFeeShare: 0.84,
    memaqReserve: row.mintAmountA, tokenReserve: row.mintAmountB,
    priceInMemaq: row.mintAmountA / row.mintAmountB
  }]})
  assert.deepEqual(await lookup({...row, mintA: row.mintB, mintB: row.mintA,
    mintAmountA: row.mintAmountB, mintAmountB: row.mintAmountA}), forward)
})

test('does not accept wrong pair, spoof metadata, wrong program, unopened or empty pools', async () => {
  const bad = [
    {programId: row.id}, {id: 'short'}, {id: mint}, {mintA: row.mintB}, {mintB: row.mintA},
    {mintA: {...row.mintA, address: secondPool}}, {mintB: {...row.mintB, address: secondPool}},
    {mintB: {...row.mintB, chainId: 103}}, {mintA: {...row.mintA, programId: secondPool}},
    {openTime: '999999999999'}, {mintAmountA: 0}, {mintAmountB: 0}, {mintAmountA: -3},
    {mintAmountB: true}, {mintAmountB: '1'}, {mintAmountA: Number.MAX_VALUE, mintAmountB: 0.1}
  ]
  assert.deepEqual(await lookup(null, ...bad.map(change => ({...row, ...change}))),
    {partial: false, pools: []})
})

test('avoids invented prices, fees or shares when data is incomplete or contradictory', async () => {
  for (const change of [{config: null, feeRate: null}, {config: {}, hasDynamicFee: true},
    {config: {protocolFeeRate: 999999, fundFeeRate: 20000, tradeFeeRate: 500}}]) {
    const {pools: [pool]} = await lookup({...row, ...change, tvl: undefined, day: {volume: -1}})
    assert.equal(pool.feeRate, null)
    assert.equal(pool.lpFeeShare, null)
    assert.equal(pool.liquidityUsd, null)
    assert.equal(pool.volume24hUsd, null)
  }
})

test('scans all pairs, deduplicates pool addresses without dropping separate pools for one mint', async () => {
  let calls = 0
  const result = await discover({mint, fetcher: async url => {
    const params = new URL(url).searchParams
    assert.equal(params.has('mint2'), false)
    assert.equal(params.get('page'), String(++calls))
    return calls === 1 ? page([row], true) : page([row, {...row, id: secondPool}])
  }})
  assert.equal(result.partial, false)
  assert.deepEqual(result.pools.map(p => p.address), [row.id, secondPool])
})

test('flags a partial scan at the page limit', async () => {
  let calls = 0
  const result = await discover({mint, fetcher: async () => {
    assert.ok(++calls <= 10)
    return page([row], true)
  }})
  assert.equal(result.partial, true)
  assert.equal(result.pools.length, 1)
  assert.equal(calls, 10)
})

test('API errors and aborted scans never become an empty pair list', async () => {
  assert.deepEqual(await lookup(), {pools: [], partial: false})
  await assert.rejects(discover({mint, fetcher: async () => new Response(null, {status: 429})}), /429/)
  for (const body of [{success: false}, {success: true, data: {data: []}}, null]) {
    await assert.rejects(discover({mint, fetcher: async () => Response.json(body)}), /Invalid Raydium/)
  }
  await assert.rejects(discover({mint, signal: AbortSignal.abort(), fetcher: async (_, {signal}) =>
    signal.throwIfAborted()}), {name: 'AbortError'})
})
