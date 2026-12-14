const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('assets/app.js', 'utf8');
const at = '2024-12-09T12:00:00.000Z';
const gen = '2024-12-14T08:00:00Z';
const opening = { date: '2024-12-01', from: null, to: [38, 52], reason: 'Forecast opened.' };
const move = { date: '2024-12-10', from: opening.to, to: [44, 58], reason: 'More blue tiles.' };
const row = { id: 'tiles', created: opening.date, history: [opening, move] };
const data = {
  generatedAt: gen, counts: { resolved: 2 },
  predictions: [row, { ...row, id: 'bells', created: move.date }],
  resolved: ['clouds', 'stars'].map(id => ({ id, created: move.date, resolvedOn: move.date }))
};

function load(raw, blocked, loaded = false) {
  const events = {}, writes = [], reads = [], module = { exports: {} };
  const on = (name, fn) => { events[name] = fn; };
  const document = { documentElement: { lang: 'it' }, querySelector: () => null, addEventListener: on };
  const window = { addEventListener: on, localStorage: {
    getItem(key) { reads.push(key); if (blocked === 'get') throw Error(); return raw; },
    setItem(key, value) { if (blocked === 'set') throw Error(); writes.push([key, JSON.parse(value)]); }
  } };
  vm.runInNewContext(source, { module, window, document, addEventListener: on,
    fetch: () => loaded ? Promise.resolve({ ok: true, json: () => data }) : new Promise(() => {}) });
  return { ...module.exports, events, writes, reads, document };
}

for (const [label, raw] of Object.entries({
  absent: null, corrupt: '{', array: '[]', missing: '{}', invalid: '{"at":"oops","gen":"v"}',
  numeric: '{"at":1,"gen":"v"}', incomplete: JSON.stringify({ at }),
  future: JSON.stringify({ at: '2999-01-01T00:00:00Z', gen }), blocked: JSON.stringify({ at, gen })
})) test('first visit when ' + label, () => {
  assert.equal(load(raw, label === 'blocked' ? 'get' : null).seen, null);
});

test('one read, no write on load or visible, save loaded generation on hidden and pagehide', async () => {
  const app = load(JSON.stringify({ at, gen: 'older' }), null, true);
  await new Promise(setImmediate);
  assert.equal(app.seen.at, at);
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
    assert.deepEqual(value, { at: new Date(value.at).toISOString(), gen });
  }
  assert.deepEqual(app.reads, ['pd-seen']);
  assert.equal(app.seen.at, at);
});

test('no data, no write', () => {
  const app = load();
  app.events.pagehide();
  assert.deepEqual(app.writes, []);
});

test('blocked writes are harmless', async () => {
  const app = load(null, 'set', true);
  await new Promise(setImmediate);
  app.events.pagehide();
  assert.deepEqual(app.writes, []);
});

const { changesSince, visitSentence } = load();
const sentence = (changes, days = 5) => visitSentence(changes, new Date(Date.parse(at) + days * 86400000))
  .replace(/<[^>]+>/g, '');

test('new takes precedence over moved and resolved rows count only once', () => {
  const changes = changesSince(data, at);
  assert.equal(sentence(changes), 'since 9 Dec: 1 band moved · 1 new · 2 resolved');
  assert.deepEqual([...changes.fresh], ['bells']);
  assert.deepEqual([...changes.resolved], ['clouds', 'stars']);
  for (const id of ['tiles', 'bells', 'clouds']) assert.match(visitSentence(changes), new RegExp('href="#' + id + '"'));
});

function active(history, extra = []) {
  return changesSince({ predictions: [{ ...row, history }, ...extra] }, at);
}

test('openings and same-day changes do not count', () => {
  assert.equal(sentence(active([{ ...opening, date: move.date }, { ...move, date: '2024-12-09' }])),
    'nothing changed since 9 Dec');
});

test('first from, last to and last reason, omitting zero counts', () => {
  const last = { date: '2024-12-11', from: move.to, to: [50, 64], reason: '' };
  const changes = active([opening, move, last]);
  const change = changes.moved.get(row.id);
  assert.deepEqual([...change.from], opening.to);
  assert.deepEqual([...change.to], last.to);
  assert.equal(change.reason, '');
  assert.equal(sentence(changes), 'since 9 Dec: 1 band moved');
  assert.equal(sentence(active([move], [{ ...row, id: 'dots' }])), 'since 9 Dec: 2 bands moved');
});

test('return to starting band is unchanged', () => {
  assert.equal(sentence(active([move, { ...move, from: move.to, to: [38, 52] }])), 'nothing changed since 9 Dec');
});

test('year only after 60 days', () => {
  assert.equal(sentence(active([]), 60), 'nothing changed since 9 Dec');
  assert.equal(sentence(active([move]), 61), 'since 9 Dec 2024: 1 band moved');
});

for (const [instant, day, count] of [
  ['2024-12-09T22:30Z', '2024-12-10', 1], ['2024-12-09T23:30Z', '2024-12-10', 0],
  ['2024-12-10T00:30Z', '2024-12-10', 0], ['2024-03-31T22:30Z', '2024-04-01', 0],
  ['2024-10-27T22:30Z', '2024-10-28', 1]
]) test('Rome day for all three dates at ' + instant, () => {
  const diff = changesSince({ predictions: [
    { id: 'x', history: [{ ...move, date: day }] }, { id: 'y', created: day }
  ], resolved: [{ id: 'z', resolvedOn: day }] }, instant);
  assert.deepEqual([diff.moved.size, diff.fresh.size, diff.resolved.size], [count, count, count]);
});

test('the book timezone overrides Rome', () => {
  const diff = changesSince({ ...data, timezone: 'America/New_York' }, '2024-12-10T00:30Z');
  assert.equal(diff.moved.size, 1);
});

test('only the final reason makes moved a button', () => {
  const { visitMark } = load();
  assert.match(visitMark(row.id, active([move])), /<button[^>]*>moved<\/button> 38–52 → 44–58/);
  const last = { ...move, from: move.to, to: [50, 64], reason: ' ' };
  assert.equal(visitMark(row.id, active([move, last])), '<span class="visit-mark">moved 38–52 → 50–64</span>');
  assert.equal(visitMark(row.id, active([move, { ...last, to: opening.to }])), '');
});
