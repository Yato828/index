import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtempDisposableSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {evidence} from '../site/evidence.mjs'
import {createRegistry} from './server.mjs'

// Synthetic, correctly encoded 32-byte addresses. All external lookups are mocked.
const mint = '2'.repeat(44), token = '3'.repeat(44), creator = '4'.repeat(44)
const pool = {address:'5'.repeat(44), token, tokenReserve:100, memaqReserve:200}
const match = () => ({matched:true, complete:false, creator})
const empty = () => ({pools:[], partial:false})
const offline = () => { throw Error('private provider failure') }
const keys = Array.from({length:101}, (_, n) =>
  '6'.repeat(42) + n.toString(16).padStart(2, '0').replaceAll('0', 'z'))
const post = body => ({
  method:'POST', headers:{'Content-Type':'application/json; charset=utf-8'},
  body:typeof body === 'string' ? body : JSON.stringify(body)
})

async function open(t, options={}) {
  const inspect = t.mock.fn(options.inspect ?? (() => ({matched:false})))
  const search = t.mock.fn(options.search ?? empty)
  const list = t.mock.fn(options.list ?? empty)
  const quote = options.mint ?? mint
  const server = createRegistry({mint:quote, filename:options.filename, password:options.password, chain:options.chain||offline, inspect, search, list})
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const close = async () => {
    if (server.listening) await server[Symbol.asyncDispose]()
  }
  t.after(close)
  const base = 'http://127.0.0.1:' + server.address().port + '/api/'
  async function request(path, options={}, expected=200) {
    const response = await fetch(base + path, options)
    const data = response.status === 204 ? null : await response.json()
    assert.equal(response.status, expected, path + ' ' + JSON.stringify(data))
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return {data, headers:response.headers}
  }
  return {
    request, close, inspect, search, list,
    index: async (suffix='') => (await request('index?mint='+quote+suffix)).data,
    pair: async (key=token) => (await request('pair?mint='+quote+'&token='+key)).data,
    register: async (key=token, status=200) =>
      (await request('register?mint='+quote, post({token:key}), status)).data,
    calls: () => [inspect, search, list].map(fn => fn.mock.callCount())
  }
}

test('a missing or invalid quote mint cannot activate the registry', async t => {
  assert.throws(() => createRegistry({mint:'invalid'}), /Invalid MEMAQ mint/)
  const api = await open(t, {mint:''})
  assert.deepEqual((await api.request('status')).data, {configured:false, mint:''})
  await api.request('index?mint='+mint, {}, 503)
  await api.request('pair?mint='+mint+'&token='+token, {}, 503)
  await api.request('register?mint='+mint, post({token}), 503)
  assert.deepEqual(api.calls(), [0,0,0])
})

test('stale clients and invalid requests are rejected before any lookups', async t => {
  const api = await open(t, {inspect:match})
  const register = 'register?mint='+mint
  assert.deepEqual((await api.request('status')).data, {configured:true, mint})
  await api.request('index', {}, 409)
  await api.request('pair?mint='+creator+'&token='+token, {}, 409)
  await api.request('register?mint='+creator, post({token}), 409)
  await api.request('index?mint='+mint+'&after=invalid', {}, 400)
  await api.request('pair?mint='+mint, {}, 400)
  await api.request(register, {}, 404)
  await api.request(register, {method:'POST', body:JSON.stringify({token})}, 415)
  await api.request(register, post(' '.repeat(257)), 413)
  for (const bad of ['{', 'null', {}, [token], {token:1}, {token:mint},
    {token:'1'.repeat(32)}, {token:'not-an-address'}, {token, creator},
    {token, wallet:creator}, {token, complete:true}, {token, fees:100}]) {
    await api.request(register, post(bad), 400)
  }
  assert.deepEqual(api.calls(), [0,0,0])
  assert.deepEqual((await api.index()).launches, [])
})

test('CORS permits the site and local previews and rejects other origins before writes', async t => {
  const api = await open(t, {inspect:match})
  const path = 'register?mint='+mint
  for (const origin of ['https://yato828.github.io','http://127.0.0.1:8789','http://localhost:8789']) {
    const {headers} = await api.request(path, {method:'OPTIONS', headers:{origin}}, 204)
    assert.equal(headers.get('access-control-allow-origin'), origin)
    assert.equal(headers.get('access-control-allow-headers'), 'Content-Type')
    assert.match(headers.get('access-control-allow-methods'), /POST/)
    const status = await api.request('status', {headers:{origin}})
    assert.equal(status.headers.get('access-control-allow-origin'), origin)
    assert.equal(status.headers.get('vary'), 'Origin')
  }
  for (const origin of ['null','https://yato828.github.io.example','http://localhost:8787']) {
    const opts = post({token})
    opts.headers.origin = origin
    const {headers} = await api.request(path, opts, 403)
    assert.equal(headers.has('access-control-allow-origin'), false)
    await api.request(path, {method:'OPTIONS', headers:{origin}}, 403)
  }
  assert.deepEqual(api.calls(), [0,0,0])
})

test('a GET never writes, repeated POSTs share evidence and persist one Pump record', async t => {
  t.mock.timers.enable({apis:['Date'], now:Date.now()})
  let complete = false
  const api = await open(t, {inspect:() => ({...match(), complete})})
  const preview = await api.pair()
  assert.deepEqual(preview.pump, {token, creator, complete:false, observed:Date.now()})
  assert.equal(preview.registered, false)
  assert.deepEqual((await api.index()).launches, [])
  const saved = await Promise.all([api.register(), api.register()])
  for (const data of saved) assert.deepEqual(data, {...preview, registered:true})
  assert.deepEqual((await api.index()).launches, [preview.pump])
  assert.deepEqual(api.calls(), [1,1,1])
  assert.deepEqual(api.inspect.mock.calls[0].arguments, [token, mint])
  assert.deepEqual(api.search.mock.calls[0].arguments, [{mint, token}])
  complete = true
  t.mock.timers.tick(15001)
  const newer = await api.pair()
  assert.equal(newer.pump.complete, true)
  assert.deepEqual((await api.index()).launches, [preview.pump])
  await api.register()
  assert.deepEqual((await api.index()).launches, [newer.pump])
  assert.deepEqual(api.calls(), [2,2,1])
})

test('durable launches survive a restart and stay scoped to their quote mint', async t => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'memaq-registry-'))
  const filename = join(dir.path, 'test.sqlite')
  try {
    const first = await open(t, {filename, inspect:match})
    const {pump} = await first.register()
    await first.close()
    const second = await open(t, {filename})
    assert.deepEqual((await second.index()).launches, [pump])
    await second.close()
    const other = await open(t, {filename, mint:creator})
    assert.deepEqual((await other.index()).launches, [])
    await other.close()
  } finally {
    dir.remove()
  }
})

test('a negative lookup never registers, and a failed source is reported as partial', async t => {
  const normal = await open(t)
  const none = await normal.register()
  assert.equal(none.partial, false)
  assert.equal(none.found, false)
  assert.equal(none.registered, false)
  assert.deepEqual((await normal.index()).launches, [])
  const lostPump = await open(t, {inspect:offline})
  const partial = await lostPump.register()
  assert.equal(partial.partial, true)
  assert.equal(partial.found, false)
  assert.equal(partial.registered, false)
  const lostRay = await open(t, {inspect:match, search:offline})
  const saved = await lostRay.register()
  assert.equal(saved.partial, true)
  assert.equal(saved.found, true)
  assert.equal(saved.registered, true)
  assert.deepEqual((await lostRay.index()).launches, [saved.pump])
})

test('a full outage returns 503, caches briefly and recovers without inventing a launch', async t => {
  t.mock.timers.enable({apis:['Date'], now:Date.now()})
  let down = true
  const api = await open(t, {inspect:() => down ? offline() : match(), search:offline})
  const failure = await api.register(token, 503)
  assert.deepEqual(failure, {error:'Pair sources unavailable'})
  assert.deepEqual((await api.index()).launches, [])
  down = false
  await api.register(token, 503)
  assert.deepEqual(api.calls(), [1,1,1])
  t.mock.timers.tick(3001)
  assert.equal((await api.register()).registered, true)
  assert.deepEqual(api.calls(), [2,2,1])
})

test('Raydium pools are discoverable, expire independently and never become Pump launches', async t => {
  t.mock.timers.enable({apis:['Date'], now:Date.now()})
  let available = true
  const ray = () => ({pools:available ? [pool] : [], partial:false})
  const api = await open(t, {search:ray, list:ray})
  const result = await api.register()
  assert.equal(result.found, true)
  assert.equal(result.registered, false)
  assert.equal(result.pump, null)
  assert.deepEqual(result.pools, [pool])
  assert.deepEqual(await api.index(), {mint, launches:[], pools:[pool], partial:false, next:null})
  assert.deepEqual(api.list.mock.calls[0].arguments, [mint])
  available = false
  assert.deepEqual((await api.index()).pools, [pool])
  assert.deepEqual((await api.index('&after='+token)).pools, [])
  assert.deepEqual(api.calls(), [1,1,1])
  t.mock.timers.tick(60001)
  assert.equal((await api.pair()).found, false)
  assert.deepEqual((await api.index()).pools, [])
  assert.deepEqual((await api.index()).launches, [])
  assert.deepEqual(api.calls(), [2,2,2])
})

test('launch pagination has no gaps or duplicates across the per-client rate limit', async t => {
  t.mock.timers.enable({apis:['Date'], now:Date.now()})
  const api = await open(t, {inspect:match})
  for (const key of keys.slice(0,60)) await api.register(key)
  await api.register(keys[60], 429)
  assert.deepEqual(api.calls(), [60,60,0])
  t.mock.timers.tick(60001)
  for (const key of keys.slice(60)) await api.register(key)
  const first = await api.index()
  assert.equal(first.launches.length, 100)
  assert.equal(first.next, first.launches.at(-1).token)
  const last = await api.index('&after='+first.next)
  assert.equal(last.next, null)
  const collected = [...first.launches, ...last.launches].map(item => item.token)
  assert.deepEqual(collected, keys.toSorted())
  assert.deepEqual(api.calls(), [101,101,1])
})

test('parallel lookups share an in-flight check and release capacity afterwards', {timeout:5000}, async t => {
  const started = Promise.withResolvers()
  const release = Promise.withResolvers()
  let pending = 0
  const api = await open(t, {inspect:() => {
    if (++pending === 10) started.resolve()
    return release.promise
  }})
  const previews = keys.slice(0,10).map(key => api.pair(key))
  await started.promise
  const samePair = api.register(keys[0])
  try {
    await api.register(keys[10], 503)
  } finally {
    release.resolve(match())
  }
  const [saved, first] = await Promise.all([samePair, ...previews])
  assert.deepEqual(saved, {...first, registered:true})
  assert.deepEqual(api.calls(), [10,10,0])
  assert.equal((await api.register(keys[10])).registered, true)
  assert.deepEqual(api.calls(), [11,11,0])
})

test('a hung source times out without discarding evidence from the other source', async t => {
  t.mock.timers.enable({apis:['setTimeout']})
  const hung = () => new Promise(() => {})
  const ray = evidence(mint, token, {inspect:hung, search:() => ({pools:[pool], partial:false})})
  const both = evidence(mint, token, {inspect:hung, search:hung})
  await Promise.resolve()
  t.mock.timers.tick(12001)
  const result = await ray
  assert.equal(result.found, true)
  assert.equal(result.partial, true)
  assert.equal(result.unavailable, false)
  assert.equal(result.pump, null)
  assert.deepEqual(result.pools, [pool])
  assert.equal((await both).unavailable, true)
})

test('historical pairs survive a restart without claiming current liquidity',async t=>{
  const dir=mkdtempDisposableSync(join(tmpdir(),'memaq-feed-'))
  t.after(()=>dir.remove())
  const filename=join(dir.path,'history.sqlite')
  const api=await open(t,{filename,list:()=>({pools:[{...pool,name:'Test',symbol:'T'}],partial:false})})
  await api.index()
  await api.close()
  const fresh=await open(t,{filename})
  assert.deepEqual((await fresh.index()).pools,[])
  const {coins}= (await fresh.request('history')).data
  assert.equal(coins.length,1)
  assert.equal(coins[0].name,'Test')
  assert.equal(coins[0].paired,1)
  assert.equal(coins[0].launched,0)
})

test('only confirmed new Pump creates with prior intent enter the launch feed',async t=>{
  const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  const buf=Buffer.from([214,144,76,236,95,139,49,180,3,0,0,0,67,97,116,1,0,0,0,67])
  let n=BigInt('0x'+buf.toString('hex')),data=''
  while(n){data=alphabet[Number(n%58n)]+data;n/=58n}
  const ix={programId:'6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',accounts:[token],data}
  const tx={slot:99,meta:{err:null},transaction:{message:{accountKeys:[{pubkey:token,signer:true}],instructions:[ix]}}}
  const api=await open(t,{mint:'',chain:method=>method==='getSlot'?100:structuredClone(tx)})
  const launch=(char,code)=>api.request('launch?signature='+char.repeat(88),post({token}),code)
  await launch('a',400)
  await api.request('intent',post({token}))
  await launch('b',409)
  tx.slot=101;tx.meta.err='failed'
  await launch('c',409)
  tx.meta.err=null
  await launch('d',200)
  await launch('d',200)
  const {coins}=(await api.request('history')).data
  assert.equal(coins.length,1)
  assert.equal(coins[0].name,'Cat')
  assert.equal(coins[0].paired,0)
  assert.equal(coins[0].launched,1)
})

test('CA edits require the password, reject stale writes and survive restart',async t=>{
  const dir=mkdtempDisposableSync(join(tmpdir(),'memaq-address-'))
  t.after(()=>dir.remove())
  const filename=join(dir.path,'settings.sqlite'),password='temporary-test-only'
  const opts={mint:'',filename,password}
  const api=await open(t,opts)
  const edit=(mint,previous,code,secret=password)=>api.request('admin/address',post({mint,previous,password:secret}),code)
  await edit(mint,'',401,'wrong')
  await edit('invalid','',400)
  await edit('So11111111111111111111111111111111111111112','',400)
  await edit(mint,'',200)
  await edit(token,'',409)
  await edit(token,mint,200)
  await api.request('index?mint='+mint,{},409)
  assert.equal((await api.request('history')).data.mint,token)
  await api.close()
  const reopened=await open(t,opts)
  assert.equal((await reopened.request('status')).data.mint,token)
  await reopened.request('admin/address',post({mint:'',previous:token,password}))
  assert.equal((await reopened.request('status')).data.configured,false)
})

test('shared domain serves the site, isolates private files and publishes immutable metadata',async t=>{
  const origin='https://memaq.example'
  const server=createRegistry({publicOrigin:origin,origins:new Set([origin,'https://yato828.github.io']),chain:offline})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server[Symbol.asyncDispose]())
  const base='http://127.0.0.1:'+server.address().port
  assert.match(await (await fetch(base+'/admin')).text(),/ca-form/)
  assert.equal((await (await fetch(base+'/project.json')).json()).api,'self')
  for(const path of ['/backend/.admin-password','/.git/config','/registry.sqlite','/package.json','/admin/..%2fbackend/admin.mjs']){
    assert.equal((await fetch(base+path)).status,404)
  }
  const form=new FormData()
  form.set('name','Launch')
  form.set('symbol','TEST')
  form.set('image',new Blob([Buffer.from('bad')],{type:'image/png'}),'logo.png')
  const post=site=>fetch(base+'/api/metadata',{method:'POST',headers:{origin:site},body:form})
  assert.equal((await post('https://other.example')).status,403)
  assert.equal((await post(origin)).status,400)
  const logo=await import('node:fs/promises').then(m=>m.readFile(new URL('../site/tokens/wif.webp',import.meta.url)))
  form.set('image',new Blob([logo],{type:'image/webp'}),'logo.webp')
  const result=await post('https://yato828.github.io')
  assert.equal(result.status,201)
  const {uri}=await result.json()
  assert.ok(uri.startsWith(origin+'/api/media/'))
  const data=await (await fetch(base+new URL(uri).pathname)).json()
  assert.equal(data.symbol,'TEST')
  const image=await fetch(base+new URL(data.image).pathname)
  assert.deepEqual(Buffer.from(await image.arrayBuffer()),logo)
})

test('pending launch survives a restart and appears in the feed only after independent verification',async t=>{
  const dir=mkdtempDisposableSync(join(tmpdir(),'memaq-recovery-'))
  t.after(()=>dir.remove())
  const filename=join(dir.path,'retry.sqlite')
  const api=await open(t,{filename,chain:method=>method==='getSlot'?100:null})
  await api.request('intent',post({token}))
  const signature='8'.repeat(88)
  await api.request('launch?signature='+signature,post({token}),409)
  assert.equal((await api.request('history')).data.coins.length,0)
  await api.close()
  const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  const bytes=Buffer.from([214,144,76,236,95,139,49,180,3,0,0,0,67,97,116,1,0,0,0,67])
  let n=BigInt('0x'+bytes.toString('hex')),data=''
  while(n){data=alphabet[Number(n%58n)]+data;n/=58n}
  const ix={programId:'6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',accounts:[token,...Array(15).fill(creator),mint],data}
  const tx={slot:101,meta:{err:null},transaction:{message:{accountKeys:[{pubkey:token,signer:true}],instructions:[ix]}}}
  const server=createRegistry({mint,filename,inspect:match,chain:()=>tx,background:true,list:empty})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server[Symbol.asyncDispose]())
  const base='http://127.0.0.1:'+server.address().port
  for(let i=0;i<24;i++){
    const page=await (await fetch(base+'/api/history')).json()
    if(page.coins.length){
      assert.equal(page.coins[0].launched,1)
      assert.equal(page.coins[0].paired,1)
      assert.equal((await (await fetch(base+'/api/index?mint='+mint)).json()).launches.length,1)
      return
    }
    await new Promise(r=>setTimeout(r,500))
  }
  assert.fail('Recovery timed out')
})

test('pool review never lists a coin without funded on-chain reserves',async t=>{
  const api=await open(t)
  await api.request('watch-pool?mint='+mint,post({token}),202)
  await api.request('watch-pool?mint='+token,post({token}),409)
  assert.deepEqual((await api.request('history')).data.coins,[])
  const {DatabaseSync}=await import('node:sqlite')
  const {poolWatch}=await import('./pool-watch.mjs')
  using dir=mkdtempDisposableSync(join(tmpdir(),'memaq-watch-'))
  const path=join(dir.path,'db')
  const first=new DatabaseSync(path)
  poolWatch(first,offline).add(mint,token)
  first.close()
  const db=new DatabaseSync(path)
  t.after(()=>db.close())
  const pairs=[]
  const feed={pairs:rows=>pairs.push(...rows)}
  for(const result of [null,{...pool,tokenReserve:0},pool,pool]){
    db.exec('UPDATE pool_watch SET due=0')
    await poolWatch(db,async()=>result).tick(mint,feed)
    assert.equal(pairs.length,result===pool?1:0)
  }
})
