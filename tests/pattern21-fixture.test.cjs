const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./fixtures/synthetic/pattern21.json');

test('Pattern 21 fixture: explicitly fictional, stable IDs and example.com sources only', () => {
  assert.match(fixture.note, /Synthetic/);
  const rows = [...fixture.predictions, ...fixture.resolved];
  assert.equal(new Set(rows.map(p => p.id)).size, rows.length);
  for (const p of rows) {
    assert.match(p.id, /^synthetic-/);
    assert.match(p.question, /^Synthetic /);
    assert.match(p.summary, /Fictional/);
    for (const source of p.sources) assert.equal(new URL(source.url).hostname, 'example.com');
    if (p.market) assert.equal(new URL(p.market.url).hostname, 'example.com');
  }
});

test('Pattern 21 fixture: equal probability isolates all confidence and market cases', () => {
  const p = fixture.predictions.slice(0, 6);
  assert.deepEqual(p.slice(0, 3).map(p => p.confidence), ['Low', 'Medium', 'High']);
  for (const row of p) assert.deepEqual([row.probLow, row.probHigh, row.midpoint], [38, 52, 45]);
  assert.deepEqual(p.slice(0, 4).map(p => p.market?.gapPts ?? null), [14, -14, 0, null]);
  for (const row of p.filter(p => p.market)) assert.equal(row.market.gapPts, row.midpoint - row.market.yesPrice);
  assert.equal(new Set(p.map(p => p.domain)).size, 5);
  assert.equal(p[0].confidence, p[3].confidence);
  assert.notEqual(p[0].domain, p[3].domain);
});

test('Pattern 21 fixture: edge bands and Brier zero, coin, above coin and missing are explicit', () => {
  assert.deepEqual(fixture.predictions.slice(6).map(p => [p.probLow, p.probHigh, p.midpoint]), [[0, 0, 0], [100, 100, 100], [0, 100, 50]]);
  assert.deepEqual(fixture.resolved.map(p => p.brier), [0, .125, .25, .5, null]);
  assert.deepEqual([...new Set(fixture.resolved.map(p => p.outcome))].sort(), ['No', 'Yes']);
  assert.equal(fixture.counts.active, fixture.predictions.length);
  assert.equal(fixture.counts.resolved, fixture.resolved.length);
  assert.equal(Object.values(fixture.counts.byDomain).reduce((a, b) => a + b, 0), fixture.predictions.length);
});
