import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectBatches, orderBatches } from './pagination.mjs';

test('complete lists order every date column, preserve database ID ties and place nulls like numbered pages', () => {
  const rows = [
    { id: '10', createdAt: '2026-11-01', dateReceived: '2026-11-03' },
    { id: '2', createdAt: '2026-11-01', dateReceived: '2026-11-02' },
    { id: '3', createdAt: '2026-11-01', dateReceived: '2026-11-03' },
    { id: '4', createdAt: null, dateReceived: '2020-01-01' },
  ];
  assert.deepEqual(orderBatches([...rows], ['createdAt', 'dateReceived']).map(r => r.id), ['2','10','3','4']);
  assert.deepEqual(orderBatches([...rows], ['createdAt'], true).map(r => r.id), ['4','3','2','10']);
});

test('complete reads carry the same upper boundary and stop on the final or empty batch', async () => {
  const calls = [];
  const items = await collectBatches(async params => {
    calls.push(params);
    return params.after
      ? { items: [{ id: 'Z' }], through: 'Z', nextAfter: null }
      : { items: [{ id: 'C' }], through: 'Z', nextAfter: 'C' };
  });
  assert.deepEqual(items.map(item => item.id), ['C', 'Z']);
  assert.equal(calls[1].through, 'Z');
  assert.deepEqual(await collectBatches(async () => ({ items: [], through: null, nextAfter: null })), []);
});

test('complete reads reject a cycling continuation or changing upper boundary and honor cancellation', async () => {
  let i = 0;
  await assert.rejects(collectBatches(async () => {
    const nextAfter = ['A', 'B', 'A'][i++];
    return { items: [{ id: nextAfter }], through: 'Z', nextAfter };
  }), /Invalid collection continuation/);
  assert.equal(i, 3);
  await assert.rejects(collectBatches(async ({ after }) => after
    ? { items: [], through: 'Y', nextAfter: null }
    : { items: [{ id: 'A' }], through: 'Z', nextAfter: 'A' }), /Invalid collection response/);
  const controller = new AbortController();
  let requests = 0;
  await assert.rejects(collectBatches(async (params, { signal }) => {
    assert.equal(signal, controller.signal);
    requests++;
    controller.abort();
    return { items: [{ id: 'A' }], through: 'Z', nextAfter: 'A' };
  }, { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(requests, 1);
});
