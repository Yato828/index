import assert from 'node:assert/strict'
import test from 'node:test'
import {estimate, usePool} from './site/fees.mjs'

test('separate $10,000 examples show gross fees by role and no index reward', () => {
  assert.deepEqual(estimate(), {listing: 0, curve: 30, graduated: 5, lp: 2.1})
  assert.equal(usePool(null), false)
})

test('no trading volume means no trading fees', () => {
  assert.deepEqual(estimate({curveVolume: 0, graduatedVolume: 0, poolVolume: 0}),
    {listing: 0, curve: 0, graduated: 0, lp: 0})
})

test('custom quote fees accrue only in their corresponding venue', () => {
  assert.deepEqual(estimate({curveVolume: 5000, graduatedVolume: 600, ownership: 0}),
    {listing: 0, curve: 15, graduated: 0.3, lp: 0})
})

test('LP estimate responds to its own volume, fee rate, LP split and ownership', () => {
  assert.equal(estimate({poolVolume: 2500, feeRate: 0.01, lpFeeShare: 0.8, ownership: 0.25}).lp, 5)
  assert.equal(estimate({ownership: 1}).lp, 21)
  assert.equal(estimate({lpFeeShare: 0}).lp, 0)
  assert.equal(estimate({feeRate: 0}).lp, 0)
})

test('invalid values cannot become fee estimates', () => {
  for (const field of ['curveVolume', 'graduatedVolume', 'poolVolume', 'feeRate', 'ownership', 'lpFeeShare']) {
    for (const value of [NaN, Infinity, -0.01, '1000', null, 1e13]) {
      assert.throws(() => estimate({[field]: value}), RangeError)
    }
  }
  for (const field of ['feeRate', 'ownership', 'lpFeeShare']) {
    assert.throws(() => estimate({[field]: 1.01}), RangeError)
  }
})
