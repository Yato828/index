import {test} from 'node:test'
import assert from 'node:assert/strict'
import {snapshot,compare} from './site/readings.mjs'
const mints=['2','3','4'].map(c=>c.repeat(44))
const coins=mints.map(mint=>({mint}))
const rows=mints.map((id,i)=>({id,mcap:(i+1)*100,updatedAt:'2026-01-01T00:00:00Z'}))
const read=items=>snapshot(coins,async()=>Response.json(items))
test('uses actual mints, preserves order, multiplies ratios at a 1× baseline',async()=>{
  const start=await read(rows.toReversed())
  assert.equal(compare(start,start).value,1)
  const next=await read(rows.map(o=>({...o,mcap:o.mcap*2})))
  assert.equal(compare(start,next).value,8)
  next.points[0].cap=300
  assert.deepEqual(compare(start,next),{value:12,ratios:[3,2,2]})
  next.points[1].cap=100
  assert.equal(compare(start,next).value,3)
})
test('rejects incomplete, duplicated, substituted or older observations',async()=>{
  for(const items of [rows.slice(0,2),[...rows,rows[0]],[{...rows[0],mcap:0},...rows.slice(1)]])
    await assert.rejects(read(items))
  const start=await read(rows)
  const now=await read(rows)
  now.points.reverse()
  assert.throws(()=>compare(start,now))
  now.points.reverse()
  now.points[0].asOf--
  assert.throws(()=>compare(start,now))
  await assert.rejects(snapshot([...coins,coins[0]]))
})
