import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quoteOrder, makeOrder, fmtAmount } from '../src/lib.mjs';

test('quote math: 10 kg curly lettuce', () => {
  const q = quoteOrder({ crop: 'selada-kriting', kg: 10 });
  assert.equal(q.totalIdr, 280000);
  assert.ok(Math.abs(q.totalXlm - 280000 / 5200) < 1e-6);
  assert.ok(Math.abs(q.farmerReceivesXlm + q.coopFeeXlm - q.totalXlm) < 1e-6);
  assert.ok(Math.abs(q.coopFeeXlm / q.totalXlm - 0.02) < 1e-6);
});

test('unknown crop rejected', () => {
  assert.throws(() => quoteOrder({ crop: 'durian', kg: 1 }), /unknown crop/);
});

test('order memo hash commits to terms', () => {
  const a = makeOrder(quoteOrder({ crop: 'pakcoy', kg: 5 }));
  const b = makeOrder(quoteOrder({ crop: 'pakcoy', kg: 6 }));
  assert.match(a.id, /^PP-[0-9A-F]{8}$/);
  assert.equal(a.memoHash.length, 64);
  assert.notEqual(a.memoHash, b.memoHash);
});

test('amount formatting for Stellar ops', () => {
  assert.equal(fmtAmount(53.8461538), '53.8461538');
  assert.equal(fmtAmount(10), '10');
});
