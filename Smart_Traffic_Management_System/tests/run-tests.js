'use strict';
/* Developer-only checks. The application itself needs no Node.js - open frontend/ in a browser or host it on GitHub Pages.
   Run with:  node tests/run-tests.js      (Node 18+, no npm install, no dependencies) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const FE = path.join(ROOT, 'frontend');
const plain = (v) => JSON.parse(JSON.stringify(v)); // normalise objects created inside the vm sandbox
const read = (f) => fs.readFileSync(path.join(FE, f), 'utf8');
const PAGES = ['dashboard', 'simulation', 'analytics', 'emergency', 'settings', 'admin'];

/* Load storage.js into a sandbox with a fake localStorage (or none, to test the in-memory fallback). */
function loadStorage({ withLocalStorage = true, quotaBytes = Infinity } = {}) {
  const data = {};
  const localStorage = withLocalStorage ? {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      const total = Object.entries(data).reduce((n, [kk, vv]) => (kk === k ? n : n + kk.length + vv.length), 0) + k.length + String(v).length;
      if (total > quotaBytes) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
      data[k] = String(v);
    },
    removeItem: (k) => { delete data[k]; },
  } : undefined;
  const win = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
  if (localStorage) Object.defineProperty(win, 'localStorage', { get: () => localStorage });
  else Object.defineProperty(win, 'localStorage', { get: () => { throw new Error('SecurityError'); } });
  const sandbox = { window: win, CustomEvent: class { constructor(t) { this.type = t; } }, console };
  vm.createContext(sandbox);
  vm.runInContext(read('js/storage.js'), sandbox);
  return { TS: win.TrafficStorage, data };
}
const dirs = (waits = [1, 2, 3, 4]) => ['North', 'South', 'East', 'West'].map((d, i) => ({ direction: d, vehicles_waiting: waits[i], vehicles_passed: i, density: 'Low', signal: i === 0 ? 'G' : 'R' }));
const snap = (o = {}) => ({ state: 'GREEN', mode: 'Adaptive', total_waiting: 10, total_passed: 5, emergency_active: false, directions: dirs(), ...o });

test('empty store: statistics and lists are empty but valid', () => {
  const { TS } = loadStorage();
  const s = TS.getStatistics();
  assert.equal(s.summary.snapshots, 0); assert.equal(s.emergency_events, 0); assert.equal(s.latest, null); assert.deepEqual(plain(s.directions), []);
  assert.deepEqual(plain(TS.getTraffic(20).records), []); assert.deepEqual(plain(TS.getEmergency(20).records), []);
  assert.equal(TS.getSettings().settings.vehicle_rate, '0.8');
});

test('traffic: save, retrieve newest-first, statistics, persistence across "reloads"', () => {
  const { TS, data } = loadStorage();
  TS.saveTraffic(snap({ total_waiting: 7, total_passed: 3 }));
  TS.saveTraffic(snap({ total_waiting: 30, total_passed: 9, emergency_active: true, state: 'EMG' }));
  const recs = TS.getTraffic(20).records;
  assert.equal(recs.length, 2); assert.equal(recs[0].id, 2); assert.equal(recs[0].system_state, 'EMG'); assert.equal(recs[0].emergency_active, 1);
  assert.ok(!('directions' in recs[0]));
  assert.match(recs[0].recorded_at, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  const s = TS.getStatistics();
  assert.equal(s.summary.snapshots, 2); assert.equal(s.summary.latest_passed, 9); assert.equal(s.summary.peak_waiting, 30); assert.equal(s.summary.emergency_snapshots, 1);
  assert.deepEqual(plain(s.directions.map((d) => d.direction)), ['East', 'North', 'South', 'West']);
  assert.equal(s.directions.find((d) => d.direction === 'North').signal_color, 'G');
  // a fresh module instance over the same storage sees the same data
  const again = vm.createContext({ window: { localStorage: { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } }, addEventListener() {}, dispatchEvent() {} }, CustomEvent: class {}, console });
  vm.runInContext(read('js/storage.js'), again);
  assert.equal(again.window.TrafficStorage.getStatistics().summary.snapshots, 2);
});

test('traffic: limit handling and validation', () => {
  const { TS } = loadStorage();
  for (let i = 0; i < 25; i++) TS.saveTraffic(snap({ total_passed: i }));
  assert.equal(TS.getTraffic().records.length, 20);
  assert.equal(TS.getTraffic(5).records.length, 5);
  assert.equal(TS.getTraffic(5).records[0].total_passed, 24);
  assert.throws(() => TS.saveTraffic({}), /Four direction/);
  assert.throws(() => TS.saveTraffic(snap({ directions: dirs().slice(0, 3) })), /Four direction/);
  assert.throws(() => TS.saveTraffic(snap({ directions: dirs().map((d) => ({ ...d, direction: 'Up' })) })), /valid direction/);
  const r = TS.saveTraffic(snap({ total_waiting: -5, directions: dirs().map((d) => ({ ...d, signal: 'X' })) }));
  assert.ok(r.success); assert.equal(TS.getStatistics().summary.peak_waiting, 10); // -5 clamped to 0, peak stays from earlier rows
  assert.equal(TS.getStatistics().directions[0].signal_color, 'R');
});

test('history trimming keeps statistics counters', () => {
  const { TS } = loadStorage();
  for (let i = 0; i < 1010; i++) TS.saveTraffic(snap({ total_waiting: i === 3 ? 999 : 1 }));
  assert.equal(TS.getTraffic(1000).records.length, 1000);
  const s = TS.getStatistics();
  assert.equal(s.summary.snapshots, 1010); assert.equal(s.summary.peak_waiting, 999);
});

test('emergency events: save, retrieve, validation', () => {
  const { TS } = loadStorage();
  TS.saveEmergency({ vehicle_type: 'Ambulance', direction: 'North', movement: 'Straight', event_status: 'Detected' });
  TS.saveEmergency({ vehicle_type: 'Fire truck', direction: 'West', movement: 'Right turn' });
  const r = TS.getEmergency(10).records;
  assert.equal(r.length, 2); assert.equal(r[0].vehicle_type, 'Fire truck'); assert.equal(r[0].event_status, 'Detected'); assert.equal(r[1].id, 1);
  assert.equal(TS.getStatistics().emergency_events, 2);
  assert.throws(() => TS.saveEmergency({ vehicle_type: 'Tank', direction: 'North' }), /Invalid/);
  assert.throws(() => TS.saveEmergency({ vehicle_type: 'Ambulance', direction: 'Up' }), /Invalid/);
});

test('settings: save, retrieve, range validation', () => {
  const { TS } = loadStorage();
  TS.saveSettings(1.4);
  assert.equal(TS.getSettings().settings.vehicle_rate, '1.4');
  for (const bad of [-0.1, 2.1, 'abc', '', null, undefined, true]) assert.throws(() => TS.saveSettings(bad), /between 0 and 2/);
  TS.saveSettings(0); assert.equal(TS.getSettings().settings.vehicle_rate, '0');
});

test('corrupt stored JSON does not break the app', () => {
  const { TS, data } = loadStorage();
  for (const k of Object.values(TS.KEYS)) data[k] = '{not json';
  assert.deepEqual(plain(TS.getTraffic().records), []); assert.equal(TS.getStatistics().summary.snapshots, 0); assert.equal(TS.getSettings().settings.vehicle_rate, '0.8');
  TS.saveTraffic(snap()); assert.equal(TS.getStatistics().summary.snapshots, 1);
});

test('quota exceeded: oldest records are dropped and the save still succeeds', () => {
  const { TS } = loadStorage({ quotaBytes: 12000 });
  for (let i = 0; i < 80; i++) TS.saveTraffic(snap({ total_passed: i }));
  assert.equal(TS.getTraffic(1).records[0].total_passed, 79);
});

test('export and clear', () => {
  const { TS } = loadStorage();
  TS.saveTraffic(snap()); TS.saveEmergency({ vehicle_type: 'Ambulance', direction: 'East' }); TS.saveSettings(1.1);
  const x = TS.exportAll();
  assert.equal(x.traffic_logs.length, 1); assert.equal(x.emergency_logs.length, 1); assert.equal(x.settings.vehicle_rate, '1.1');
  TS.clearAll();
  assert.equal(TS.getStatistics().summary.snapshots, 0); assert.equal(TS.getEmergency().records.length, 0); assert.equal(TS.getSettings().settings.vehicle_rate, '0.8');
});

test('LocalStorage blocked: falls back to in-memory storage and reports it', () => {
  const { TS } = loadStorage({ withLocalStorage: false });
  assert.equal(TS.health().persistent, false); assert.equal(TS.health().mode, 'memory');
  TS.saveTraffic(snap()); assert.equal(TS.getStatistics().summary.snapshots, 1);
});

test('no backend, database, PHP or localhost references remain anywhere in the project', () => {
  const bad = /(\/api\/|fetch\(|XMLHttpRequest|mysql|express|require\(|\.php|<\?php|localhost|127\.0\.0\.1|<script[^>]+src="(https?:)?\/\/)/i;
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(ROOT)) {
    if (f.includes(`${path.sep}tests${path.sep}`) || f.endsWith('README.md')) continue;
    if (!/\.(html|js|css|json)$/.test(f)) continue;
    assert.ok(!bad.test(fs.readFileSync(f, 'utf8')), `backend-style reference found in ${path.relative(ROOT, f)}`);
  }
  for (const gone of ['backend', 'database', 'package.json', 'package-lock.json', '.env.example', 'node_modules', 'frontend/js/api.js']) {
    assert.ok(!fs.existsSync(path.join(ROOT, gone)), `${gone} should have been removed`);
  }
});

test('every local link / script / stylesheet uses a relative path and exists', () => {
  const files = [...PAGES.map((p) => `frontend/${p}.html`), 'frontend/index.html', 'index.html'];
  for (const f of files) {
    const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of html.matchAll(/(?:href|src)="([^"#]+)"/g)) {
      assert.ok(!m[1].startsWith('/') && !/^https?:/.test(m[1]), `${f}: non-relative path ${m[1]}`);
      assert.ok(fs.existsSync(path.join(ROOT, path.dirname(f), m[1])), `${f}: missing file ${m[1]}`);
    }
  }
  for (const m of read('js/layout.js').matchAll(/'([a-z]+\.html)'/g)) assert.ok(fs.existsSync(path.join(FE, m[1])), `nav target ${m[1]}`);
});

test('every page loads utils.js and storage.js before the scripts that use them', () => {
  for (const p of PAGES) {
    const html = read(p + '.html');
    const order = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(order.indexOf('js/utils.js') >= 0 && order.indexOf('js/storage.js') > order.indexOf('js/utils.js'), `${p}: utils/storage order`);
    assert.ok(order.indexOf('js/layout.js') > order.indexOf('js/storage.js'), `${p}: layout after storage`);
  }
});

test('every element id used by a page script exists in that page (or the shared layout)', () => {
  const layoutIds = new Set([...read('js/layout.js').matchAll(/id="([\w-]+)"/g)].map((m) => m[1]));
  for (const p of PAGES) {
    const html = read(p + '.html');
    const js = read(p === 'simulation' ? 'js/simulation.js' : `js/pages/${p}.js`);
    const htmlIds = new Set([...html.matchAll(/id="([\w-]+)"/g)].map((m) => m[1]));
    const used = new Set([...js.matchAll(/(?:\$|getElementById)\(\s*'([\w-]+)'\s*\)/g)].map((m) => m[1]));
    for (const id of used) {
      if (/^d[0-3]$/.test(id)) continue; // simulation.js builds d0..d3 itself
      assert.ok(htmlIds.has(id) || layoutIds.has(id), `${p}: script uses #${id} but it does not exist`);
    }
  }
});
