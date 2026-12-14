const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('assets/app.js', 'utf8');

const at = '2025-12-09T12:00:00.000Z';
const seen = { at, gen: at, bands: { a: [38, 52] } };
const a = { id: 'a', created: '2025-12-01', probLow: 44, probHigh: 58 };
const b = { id: 'b', created: '2025-12-10', probLow: 20, probHigh: 30 };
const data = {
  generatedAt: '2025-12-12T10:00:00+01:00', counts: { resolved: 2 },
  predictions: [a, b],
  resolved: ['c', 'd'].map(id => ({ id, created: b.created, resolvedOn: '2025-12-11' }))
};

function load(raw, { blocked, failWrite, book } = {}) {
  const events = {}, writes = [], reads = [], module = { exports: {} };
  const listen = (name, fn) => { events[name] = fn; };
  const document = {
    documentElement: { lang: 'it' }, querySelector: () => null, addEventListener: listen
  };
  const localStorage = {
    getItem(key) { reads.push(key); if (blocked) throw Error('blocked'); return raw; },
    setItem(key, value) { if (failWrite) throw Error('quota'); writes.push([key, JSON.parse(value)]); }
  };
  vm.runInNewContext(source, {
    module, document, window: { addEventListener: listen, localStorage }, addEventListener: listen,
    fetch: () => book ? Promise.resolve({ ok: true, json: () => book }) : new Promise(() => {})
  });
  return { ...module.exports, events, document, writes, reads };
}

for (const [name, raw, blocked] of [
  ['absent', null], ['corrupt', '{'], ['wrong shape', '{}'], ['invalid date', JSON.stringify({ ...seen, at: 'oops' })],
  ['impossible date', JSON.stringify({ ...seen, at: '2025-02-31T12:00:00Z' })],
  ['missing zone', JSON.stringify({ ...seen, at: '2025-12-09T12:00:00' })],
  ['missing bands', JSON.stringify({ at, gen: at })], ['bad interval', JSON.stringify({ ...seen, bands: { a: [90, 2] } })],
  ['future', JSON.stringify({ ...seen, at: '2999-01-01T00:00:00Z' })], ['blocked', null, true]
]) {
  test(name + ' storage behaves as first visit', () => assert.equal(load(raw, { blocked }).seen, null));
}

test('reads once, writes all active bands only on hidden and pagehide, keeps baseline', async () => {
  const app = load(JSON.stringify(seen), { book: data });
  await new Promise(setImmediate);
  assert.deepEqual(app.writes, []);
  app.document.visibilityState = 'visible';
  app.events.visibilitychange();
  assert.equal(app.writes.length, 0);
  app.document.visibilityState = 'hidden';
  app.events.visibilitychange();
  assert.equal(app.writes.length, 1);
  app.events.pagehide();
  assert.equal(app.writes.length, 2);
  for (const [key, value] of app.writes) {
    assert.equal(key, 'pd-seen');
    assert.deepEqual(value, { at: new Date(value.at).toISOString(), gen: data.generatedAt, bands: { a: [44, 58], b: [20, 30] } });
  }
  assert.deepEqual(app.reads, ['pd-seen']);
  assert.deepEqual(structuredClone(app.seen), seen);
});

test('no write before data loads', () => {
  const app = load(null);
  app.events.pagehide();
  assert.equal(app.writes.length, 0);
});

test('a failed write is silent', async () => {
  const app = load(null, { book: data, failWrite: true });
  await new Promise(setImmediate);
  assert.doesNotThrow(() => app.events.pagehide());
});

const { changesSince, sentence } = load(null);
const diff = (predictions, baseline = seen) => changesSince({ predictions }, baseline);
const words = (changes, days = 1) => sentence(changes, new Date(Date.parse(at) + days * 86400000)).replace(/<[^>]+>/g, '');

test('one unrecorded move, one new forecast and two resolutions with stable links', () => {
  const changes = changesSince(data, seen);
  assert.equal(words(changes), 'since 9 Dec: 1 band moved · 1 new · 2 resolved');
  assert.deepEqual([...sentence(changes).matchAll(/href="#([^"]+)"/g)].map(m => m[1]), ['f-a', 'f-b', 'f-c']);
  assert.equal(changes.moved.get('a').reason, undefined);
});

test('opening, absent prior band, null interval and net-zero changes are quiet', () => {
  const unchanged = { ...a, probLow: 38, probHigh: 52, history: [
    { date: b.created, from: null, to: [38, 52] },
    { date: b.created, from: [38, 52], to: [44, 58] },
    { date: b.created, from: [44, 58], to: [38, 52] }
  ] };
  assert.equal(words(diff([unchanged, { ...a, id: 'x' }])), 'nothing changed since 9 Dec');
  assert.equal(diff([{ ...a, probLow: null, probHigh: null }]).moved.size, 0);
});

test('multiple revisions use saved and current bounds and only the latest matching reason', () => {
  const history = [
    { date: b.created, from: [38, 52], to: [40, 54], reason: 'First' },
    { date: b.created, from: [40, 54], to: [44, 58], reason: 'Last' }
  ];
  assert.deepEqual(structuredClone(diff([{ ...a, history }]).moved.get('a')),
    { from: [38, 52], to: [44, 58], reason: 'Last' });
  assert.equal(diff([{ ...a, probHigh: 60, history }]).moved.get('a').reason, undefined);
});

test('created after visit takes precedence over movement', () => {
  assert.equal(words(diff([{ ...b, id: 'a' }])), 'since 9 Dec: 1 new');
});

test('same-day snapshots detect moves, pluralize and omit zero counts', () => {
  const changes = diff([a, { ...a, id: 'z' }], { ...seen, bands: { a: [30, 50], z: [40, 54] } });
  assert.equal(words(changes), 'since 9 Dec: 2 bands moved');
  assert.match(sentence(changes, new Date(), [{ id: 'z' }, a]), /href="#f-z"/);
  assert.match(sentence(changes, new Date(), [{ id: 'z' }]), /href="#f-z"/);
});

for (const [stamp, day, timezone] of [
  ['2025-12-09T23:30:00Z', '2025-12-10'], ['2025-12-10T00:30:00Z', '2025-12-10'],
  ['2025-03-30T22:30:00Z', '2025-03-31'], ['2025-10-26T22:30:00Z', '2025-10-26'],
  ['2025-12-09T23:30:00Z', '2025-12-09', 'America/New_York']
]) {
  test('calendar day ' + stamp + ' in ' + (timezone || 'Rome'), () => {
    const changes = changesSince({ timezone, predictions: [{ ...a, created: day, history: [
      { date: day, from: [38, 52], to: [44, 58], reason: 'Undated within day' }
    ] }], resolved: [{ id: 'c', resolvedOn: day }] }, { ...seen, at: stamp });
    assert.equal(changes.day, day);
    assert.equal(changes.moved.get('a').reason, undefined);
    assert.equal(changes.resolved.size, 0);
  });
}

test('year appears only beyond 60 days', () => {
  assert.equal(words(diff([]), 60), 'nothing changed since 9 Dec');
  assert.equal(words(diff([a]), 90), 'since 9 Dec 2025: 1 band moved');
});
