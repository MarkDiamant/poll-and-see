import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchAllListedPolls } from '../lib/listedPolls.ts';

// Fake client that behaves like the public API: at most `cap` rows per request.
function fake(rows, { cap = 1000, failCall = -1, calls = [] } = {}) {
  return {
    calls,
    from() {
      const q = { opts: [] };
      q.select = () => q;
      q.eq = () => q;
      q.order = (c, o) => { q.opts.push([c, o.ascending]); return q; };
      q.range = async (a, b) => {
        calls.push({ a, b, order: q.opts.slice() });
        if (calls.length - 1 === failCall) return { data: null, error: { message: 'boom' } };
        return { data: rows.slice(a, Math.min(b, a + cap - 1) + 1), error: null };
      };
      return q;
    },
  };
}
const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, region: i < 12 ? 'Universal' : i % 10 === 0 ? 'US' : 'UK' }));
const count = (polls, r) => polls.filter((p) => p.region === 'Universal' || p.region === r).length;

test('returns every listed poll beyond the 1000-row API cap, region counts match the full data', async () => {
  for (const n of [0, 1, 999, 1000, 1001, 1010, 2500]) {
    const rows = mk(n);
    const { data, error } = await fetchAllListedPolls(fake(rows));
    assert.equal(error, null);
    assert.equal(data.length, n);
    assert.equal(count(data, 'UK'), count(rows, 'UK'));
    assert.equal(count(data, 'US'), count(rows, 'US'));
  }
});

test('uses a stable order (published_at desc, then id) on every page', async () => {
  const c = fake(mk(1010));
  await fetchAllListedPolls(c);
  assert.equal(c.calls.length, 2);
  for (const call of c.calls) assert.deepEqual(call.order, [['published_at', false], ['id', true]]);
  assert.deepEqual([c.calls[0].a, c.calls[0].b, c.calls[1].a, c.calls[1].b], [0, 999, 1000, 1999]);
});

test('removes rows repeated across a page boundary', async () => {
  const rows = [...mk(1000), { id: 1000, region: 'UK' }, { id: 5000, region: 'UK' }];
  assert.equal((await fetchAllListedPolls(fake(rows))).data.length, 1001);
});

test('an error on any page fails the whole load instead of returning a short list', async () => {
  const r = await fetchAllListedPolls(fake(mk(1010), { failCall: 1 }));
  assert.equal(r.data, null);
  assert.ok(r.error);
});
