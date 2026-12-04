'use strict';
/* Smart Adaptive Traffic Light Management System
   Approaches: 0=South 1=West 2=North 3=East (index = clockwise order). Local frame per approach:
   a = distance along travel direction (0 = centre), b = lateral offset to the driver's right. */
const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
const C = 500, E = 500, L = 24, BX = 48, STOP_A = -88, ACC = 140, DEC = 240;
const NAME = ['South', 'West', 'North', 'East'], ORDER = [2, 0, 3, 1];
const HV = [[0, -1], [1, 0], [0, 1], [-1, 0]], RV = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const w = (i, a, b) => [C + a * HV[i][0] + b * RV[i][0], C + a * HV[i][1] + b * RV[i][1]];
const stopS = E + STOP_A, boxS = E - BX;
const TY = {
  car: { l: 26, w: 13, v: 110 }, bus: { l: 46, w: 15, v: 90 }, moto: { l: 16, w: 7, v: 125 },
  amb: { l: 30, w: 14, v: 130 }, fire: { l: 44, w: 15, v: 115 }
};
const COLS = ['#e74c3c', '#3498db', '#f1c40f', '#ecf0f1', '#2ecc71', '#9b59b6', '#e67e22', '#1abc9c', '#95a5a6'];
// One approach gets green at a time; PH[i] serves approach i (its straight, left and right paths never conflict with each other)
const PH = NAME.map((n, i) => ({ n: n + ' approach', a: [i] }));
const MAN = { N: PH[2], S: PH[0], E: PH[3], W: PH[1] };

/* ---------- lane paths ---------- */
function localPts(m) {
  const p = [[-E, L]];
  if (m === 'S') { p.push([E, L]); return p; }
  p.push([-BX, L]);
  for (let k = 1; k <= 14; k++) {
    const f = k / 14 * Math.PI / 2;
    p.push(m === 'R' ? [-BX + L * Math.sin(f), 2 * L - L * Math.cos(f)] : [-BX + 3 * L * Math.sin(f), -2 * L + 3 * L * Math.cos(f)]);
  }
  p.push(m === 'R' ? [-L, E] : [L, -E]);
  return p;
}
const PATH = [];
for (let i = 0; i < 4; i++) {
  PATH[i] = {};
  for (const m of ['S', 'L', 'R']) {
    const pts = localPts(m).map(([a, b]) => w(i, a, b)), cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    PATH[i][m] = { pts, cum, len: cum[cum.length - 1] };
  }
}
function at(p, s) {
  const c = p.cum; let k = 1;
  while (k < c.length - 1 && c[k] < s) k++;
  const f = Math.min(1, Math.max(0, (s - c[k - 1]) / (c[k] - c[k - 1] || 1))), A = p.pts[k - 1], B = p.pts[k];
  return [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, Math.atan2(B[1] - A[1], B[0] - A[0])];
}

/* ---------- state ---------- */
let vs = [], S, uid = 0, hudT = 0;
function fresh() {
  return { run: false, paused: false, state: 'IDLE', ph: null, t: 0, last: -1, age: [0, 0, 0, 0], sincePed: 0,
    manual: null, passed: [0, 0, 0, 0], emH: 0, q: [0, 0, 0, 0], eq: [], acc: 0, rate: +document.getElementById('rate').value, ev: null };
}
S = fresh();
const phId = v => v.i;
const inBox = v => Math.abs(v.x - C) < BX + 2 && Math.abs(v.y - C) < BX + 2;
const front = v => v.s + TY[v.t].l / 2;
const inX = v => front(v) > stopS && (inBox(v) || v.s < boxS);
const serves = (p, v) => p && p.a.includes(v.i);
const emgVeh = () => vs.find(v => v.em && (!v.counted || inX(v)));
const waiting = i => vs.filter(v => v.i === i && !v.counted).length;
const demand = k => waiting(k);
function density(n) { return n === 0 ? 'Empty' : n <= 4 ? 'Low' : n <= 8 ? 'Medium' : 'High'; }
function lamp(i, k) {
  const p = S.ph;
  if (!p || !p.a.includes(i)) return 'R';
  return S.state === 'GREEN' || S.state === 'EMG' ? 'G' : S.state === 'YELLOW' ? 'Y' : 'R';
}
const go = v => lamp(v.i, v.m === 'L' ? 'L' : 'T') === 'G';

/* ---------- vehicles ---------- */
function spawnVeh(i, t, em) {
  const r = Math.random(), m = em ? (r < .5 ? 'S' : 'R') : r < .6 ? 'S' : r < .8 ? 'L' : 'R';
  const v = { id: uid++, i, m, t, s: 0, v: 60, em: !!em, counted: false, col: COLS[Math.random() * COLS.length | 0] };
  [v.x, v.y, v.a] = at(PATH[i][m], 0);
  if (em) vs.forEach(o => { if (o.i === i && o.m === 'L' && front(o) < stopS) o.m = 'S'; }); // queued left-turners ahead go straight so they cannot block the ambulance
  vs.push(v);
  if (em) saveEmergencyEvent(v);
}
function spawn(dt) {
  S.acc += dt * S.rate;
  while (S.acc >= 1) { S.acc -= 1; S.q[Math.random() * 4 | 0]++; }
  for (let i = 0; i < 4; i++) {
    if (vs.some(o => o.i === i && o.s < 70)) continue;
    const e = S.eq.findIndex(x => x.i === i);
    if (e >= 0) { spawnVeh(i, S.eq[e].t, true); S.eq.splice(e, 1); }
    else if (S.q[i] > 0) { S.q[i]--; const r = Math.random(); spawnVeh(i, r < .68 ? 'car' : r < .82 ? 'bus' : 'moto', false); }
  }
}
function canGo(v) {
  if (front(v) > stopS - .5) return true;
  let ok = go(v);
  if (!ok && S.state === 'YELLOW' && S.ph.a.includes(v.i) &&
    stopS - front(v) < v.v * v.v / (2 * DEC)) ok = true; // too close to stop safely
  if (ok && vs.some(o => o !== v && inX(o) && phId(o) !== phId(v))) return false; // never enter with a conflicting vehicle in the box
  return ok;
}
function step(v, dt) {
  const T = TY[v.t], p = PATH[v.i][v.m];
  let vmax = T.v, gap = 1e9;
  if (v.m !== 'S' && inBox(v)) vmax = Math.min(vmax, 70);
  if (front(v) <= stopS && !canGo(v)) gap = stopS - front(v);
  const cx = Math.cos(v.a), cy = Math.sin(v.a);
  for (const o of vs) {
    if (o === v) continue;
    const dx = o.x - v.x, dy = o.y - v.y, fwd = dx * cx + dy * cy, lat = -dx * sin0(cx, cy) + dy * cx;
    if (fwd > 0 && Math.abs(lat) < (T.w + TY[o.t].w) / 2 + 3 && Math.cos(o.a) * cx + Math.sin(o.a) * cy > .3)
      gap = Math.min(gap, fwd - (T.l + TY[o.t].l) / 2);
  }
  let des = vmax;
  if (gap < 1e8) des = Math.min(vmax, Math.sqrt(2 * DEC * .8 * Math.max(0, gap - 8)));
  v.v = v.v < des ? Math.min(des, v.v + ACC * dt) : Math.max(des, v.v - DEC * 1.2 * dt);
  if (gap < 2) v.v = 0;
  v.s += v.v * dt;
  [v.x, v.y, v.a] = at(p, Math.min(v.s, p.len));
  if (!v.counted && front(v) > stopS) { v.counted = true; S.passed[v.i]++; }
}
const sin0 = (cx, cy) => cy; // lateral axis helper: lat = -dx*sin + dy*cos

/* ---------- traffic phase state machine ---------- */
function pick() {
  let b = -1, bs = 0;
  for (let n = 1; n <= 4; n++) {
    const k = (S.last + n) % 4, d = demand(k);
    if (d > 0) { const sc = d + S.age[k]; if (sc > bs) { bs = sc; b = k; } }
  }
  return b;
}
function goY() { S.state = 'YELLOW'; S.t = 3; }
function choose(ev) {
  if (ev) { S.ph = PH[ev.i]; S.state = 'EMG'; S.t = 25; return; }
  if (S.manual) { S.ph = S.manual; S.state = 'GREEN'; S.t = 15; return; }
  if (S.sincePed >= 4) {
    if (vs.some(inX)) { S.t = .2; return; }
    S.state = 'PED'; S.t = 8; S.ph = null; S.sincePed = 0; return;
  }
  const k = pick();
  if (k < 0) { S.t = .3; return; } // no demand: stay all-red instead of serving an empty phase
  for (let j = 0; j < 4; j++) if (j !== k && demand(j) > 0) S.age[j]++;
  S.age[k] = 0; S.last = k; S.ph = PH[k]; S.state = 'GREEN'; S.t = 15; S.sincePed++;
}
function fsm(dt) {
  const ev = S.ev = emgVeh();
  S.t -= dt;
  switch (S.state) {
    case 'GREEN': if (S.t <= 0 || (S.manual && S.manual.n !== S.ph.n) || (ev && !serves(S.ph, ev))) goY(); break;
    case 'EMG': if (!ev || S.t <= 0 || !serves(S.ph, ev)) goY(); break;
    case 'YELLOW': if (S.t <= 0) { S.state = 'ALLRED'; S.t = 1; } break;
    case 'PED': if (S.t <= 0) { S.state = 'ALLRED'; S.t = 1; S.ph = null; } break;
    case 'ALLRED': if (S.t <= 0) choose(ev); break;
  }
}
function update(dt) {
  if (!S.run || S.paused) return;
  spawn(dt); fsm(dt);
  for (const v of vs) step(v, dt);
  vs = vs.filter(v => { if (v.s >= PATH[v.i][v.m].len) { if (v.em) S.emH++; return false; } return true; });
}

/* ---------- rendering ---------- */
function local(i, fn) { ctx.save(); ctx.translate(C, C); ctx.rotate((i - 1) * Math.PI / 2); fn(); ctx.restore(); }
function drawRoad() {
  ctx.fillStyle = '#2d4a38'; ctx.fillRect(0, 0, 1000, 1000);
  ctx.fillStyle = '#9097a0';
  ctx.fillRect(C - BX - 14, 0, 2 * BX + 28, 1000); ctx.fillRect(0, C - BX - 14, 1000, 2 * BX + 28);
  ctx.fillStyle = '#383b41'; ctx.fillRect(C - BX, 0, 2 * BX, 1000); ctx.fillRect(0, C - BX, 1000, 2 * BX);
  for (let i = 0; i < 4; i++) local(i, () => {
    ctx.fillStyle = '#e6b800'; ctx.fillRect(-E, -2.5, E - BX, 1.8); ctx.fillRect(-E, .7, E - BX, 1.8);
    ctx.fillStyle = '#fff'; ctx.fillRect(STOP_A, 0, 4, BX);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let b = -42; b < 42; b += 11) ctx.fillRect(-84, b, 26, 6);
    const z = waiting(i);
    ctx.fillStyle = z ? 'rgba(0,220,255,.22)' : 'rgba(0,220,255,.07)'; ctx.fillRect(-250, 2, 162, BX - 4);
    ctx.strokeStyle = z ? '#00dcff' : '#2c7a88'; ctx.setLineDash([5, 4]); ctx.strokeRect(-250, 2, 162, BX - 4); ctx.setLineDash([]);
  });
  ctx.strokeStyle = 'rgba(255,255,255,.13)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) for (const m of ['S', 'L', 'R']) { ctx.beginPath(); PATH[i][m].pts.forEach((q, k) => k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke(); }
  ctx.setLineDash([]);
}
function chip(x, y, wd, h, col, txt, fs, tc) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x - wd / 2, y - h / 2, wd, h, 4); ctx.fill();
  ctx.fillStyle = tc || '#fff'; ctx.font = `bold ${fs}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y + 1);
}
const LC = { R: '#e74c3c', Y: '#f1c40f', G: '#2ecc71' };
function drawSignals() {
  const walk = S.state === 'PED';
  for (let i = 0; i < 4; i++) {
    const [x, y] = w(i, -104, 66), t = lamp(i, 'T'), l = lamp(i, 'L');
    ctx.fillStyle = '#0b0d10'; ctx.beginPath(); ctx.roundRect(x - 9, y - 22, 18, 44, 4); ctx.fill();
    ['R', 'Y', 'G'].forEach((c, k) => { ctx.fillStyle = t === c ? LC[c] : '#2a2f36'; ctx.beginPath(); ctx.arc(x, y - 12 + k * 12, 5, 0, 7); ctx.fill(); });
    ctx.fillStyle = '#0b0d10'; ctx.fillRect(x + 11, y - 8, 16, 16);
    ctx.fillStyle = l === 'R' ? '#4a2020' : LC[l]; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('↰', x + 19, y);
    if (S.ph && S.ph.a.includes(i) && (S.state === 'GREEN' || S.state === 'YELLOW')) {
      ctx.fillStyle = S.state === 'GREEN' ? '#2ecc71' : '#f1c40f'; ctx.font = 'bold 22px sans-serif'; ctx.fillText(Math.ceil(S.t), x, y + 38);
    }
    const [px, py] = w(i, -70, -62), ws = walk && (S.t > 2 || Math.floor(performance.now() / 300) % 2);
    chip(px, py, 38, 15, ws ? '#2ecc71' : '#e74c3c', walk ? 'WALK' : 'STOP', 10);
    const [lx, ly] = w(i, -300, 84), n = waiting(i), d = density(n);
    chip(lx, ly, 96, 38, 'rgba(10,15,20,.88)', '', 10);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.fillText(NAME[i] + ' · ' + n, lx, ly - 8);
    ctx.font = '11px sans-serif'; ctx.fillStyle = { Empty: '#9aa', Low: '#2ecc71', Medium: '#f1c40f', High: '#ff6b5a' }[d]; ctx.fillText(d, lx, ly + 8);
  }
}
function drawV(v) {
  const T = TY[v.t], l = T.l, wd = T.w, f = Math.floor(performance.now() / 160) % 2;
  ctx.save(); ctx.translate(v.x, v.y); ctx.rotate(v.a);
  ctx.fillStyle = '#0a0a0a';
  if (v.t === 'moto') { ctx.fillRect(-l / 2, -1.5, 5, 3); ctx.fillRect(l / 2 - 5, -1.5, 5, 3); }
  else for (const sx of [-.32, .32]) for (const sy of [-1, 1]) ctx.fillRect(sx * l - 3, sy * wd / 2 - 1.8, 6, 3.6);
  ctx.fillStyle = v.t === 'amb' ? '#f4f6f8' : v.t === 'fire' ? '#d62718' : v.t === 'moto' ? '#333' : v.col;
  ctx.beginPath(); ctx.roundRect(-l / 2, -wd / 2, l, wd, v.t === 'moto' ? 2 : 4); ctx.fill();
  ctx.fillStyle = 'rgba(25,35,55,.8)';
  if (v.t === 'car') ctx.fillRect(l * .1, -wd / 2 + 2, l * .2, wd - 4);
  if (v.t === 'bus') { ctx.fillRect(l * .38, -wd / 2 + 2, 4, wd - 4); for (let k = -2; k < 3; k++) ctx.fillRect(k * 8 - 3, -wd / 2 + 1, 6, 2); }
  if (v.t === 'moto') { ctx.fillStyle = v.col; ctx.beginPath(); ctx.arc(-1, 0, 3.4, 0, 7); ctx.fill(); }
  if (v.em) {
    if (v.t === 'amb') { ctx.fillStyle = '#d62718'; ctx.fillRect(-6, -1.5, 10, 3); ctx.fillRect(-1.5, -6, 3, 12); ctx.fillRect(l * .3, -wd / 2 + 2, 3, wd - 4); }
    else { ctx.fillStyle = '#ddd'; ctx.fillRect(-l / 2 + 4, -2, l - 18, 4); ctx.fillStyle = 'rgba(25,35,55,.8)'; ctx.fillRect(l * .3, -wd / 2 + 2, 3, wd - 4); }
    ctx.shadowBlur = 12; ctx.shadowColor = f ? '#f33' : '#38f';
    ctx.fillStyle = f ? '#ff2a2a' : '#2a6bff'; ctx.fillRect(l * .12, -wd / 2 + 1, 4, wd / 2 - 1);
    ctx.fillStyle = f ? '#2a6bff' : '#ff2a2a'; ctx.fillRect(l * .12, 0, 4, wd / 2 - 1);
  }
  ctx.restore();
}
function draw() {
  ctx.clearRect(0, 0, 1000, 1000); drawRoad(); vs.forEach(drawV); drawSignals();
}

/* ---------- dashboard ---------- */
const $ = id => document.getElementById(id);

/* ---------- Browser LocalStorage integration (via js/storage.js) ---------- */
const LOG_INTERVAL_MS = 10000;
let lastEmergencyIds = new Set();

function updateStorageStatus() {
  const dot = $('dbDot'), status = $('dbStatus'), msg = $('dbMessage');
  const h = TrafficStorage.health();
  if (dot) dot.className = 'db-dot ' + (h.persistent ? 'online' : 'offline');
  if (status) status.textContent = h.persistent ? 'LocalStorage active' : 'Memory only';
  if (msg) msg.textContent = h.message;
}

function loadSystemSettings() {
  try {
    const savedRate = Number(TrafficStorage.getSettings().settings.vehicle_rate);
    if (Number.isFinite(savedRate) && savedRate >= 0 && savedRate <= 2) {
      S.rate = savedRate;
      const slider = $('rate'), label = $('rateV');
      if (slider) slider.value = String(savedRate);
      if (label) label.textContent = String(savedRate);
    }
  } catch (error) {
    console.warn('Could not load saved settings:', error.message);
  }
}

function saveTrafficSnapshot() {
  const waitingCounts = [0, 1, 2, 3].map(waiting);
  const directions = NAME.map((name, i) => ({
    direction: name,
    vehicles_waiting: waitingCounts[i],
    vehicles_passed: S.passed[i],
    density: density(waitingCounts[i]),
    signal: lamp(i, 'T')
  }));
  try {
    TrafficStorage.saveTraffic({
      state: S.state,
      mode: S.manual ? 'Manual' : 'Adaptive',
      total_waiting: waitingCounts.reduce((a, b) => a + b, 0),
      total_passed: S.passed.reduce((a, b) => a + b, 0),
      emergency_active: !!S.ev,
      directions
    });
    updateStorageStatus();
  } catch (error) {
    console.warn('Traffic snapshot was not saved:', error.message);
  }
}

function saveEmergencyEvent(vehicle) {
  if (!vehicle || !vehicle.em) return;
  const key = `${vehicle.id}`;
  if (lastEmergencyIds.has(key)) return;
  lastEmergencyIds.add(key);
  try {
    TrafficStorage.saveEmergency({
      vehicle_type: vehicle.t === 'amb' ? 'Ambulance' : 'Fire truck',
      direction: NAME[vehicle.i],
      movement: vehicle.m === 'S' ? 'Straight' : 'Right turn',
      event_status: 'Detected'
    });
  } catch (error) {
    console.warn('Emergency event was not saved:', error.message);
  }
}

setInterval(() => {
  if (S && S.run && !S.paused) saveTrafficSnapshot();
}, LOG_INTERVAL_MS);

updateStorageStatus();
loadSystemSettings();

$('dirs').innerHTML = ORDER.map(i => `<div class="dir" id="d${i}"></div>`).join('');
function hud() {
  const q = [0, 1, 2, 3].map(waiting), tot = q.reduce((a, b) => a + b, 0), ev = S.ev;
  const modeKey = !S.run ? ['Idle', 'idle'] : S.paused ? ['Paused', 'pause'] : ev ? ['Emergency Mode', 'emg'] :
    S.state === 'YELLOW' || S.state === 'ALLRED' ? ['Transition Mode', 'trans'] : S.state === 'PED' ? ['Pedestrian Mode', 'ped'] :
    S.manual ? ['Manual Mode', ''] : ['Adaptive Mode', ''];
  $('mode').textContent = modeKey[0]; $('mode').className = 'badge ' + modeKey[1];
  const st = S.state, tm = $('timer').parentElement;
  tm.className = 'card timer ' + (st === 'GREEN' ? 'G' : st === 'YELLOW' ? 'Y' : st === 'ALLRED' ? 'R' : '');
  $('timer').textContent = !S.run ? '--' : st === 'EMG' ? 'EMG' : st === 'PED' ? Math.ceil(S.t) : Math.max(0, Math.ceil(S.t));
  $('tlabel').textContent = { IDLE: 'Simulation not started', GREEN: 'Green countdown (fixed 15 s)', YELLOW: 'Yellow transition', ALLRED: 'All-red clearance',
    PED: 'Pedestrian WALK phase', EMG: 'Emergency green (priority)' }[st];
  $('phase').textContent = S.ph ? S.ph.n : st === 'PED' ? 'Pedestrian crossing' : 'None (all red)';
  const nk = pick();
  $('next').textContent = S.manual ? 'Manual: ' + S.manual.n : ev ? 'Emergency ' + NAME[ev.i] : S.sincePed >= 4 ? 'Pedestrian phase' : nk >= 0 ? PH[nk].n : 'Waiting for demand';
  for (const i of ORDER) {
    const n = q[i], d = density(n), c = lamp(i, 'T'), em = vs.some(v => v.em && v.i === i && !v.counted);
    $('d' + i).innerHTML = `<span><b>${NAME[i]}</b><span class="dot ${c}"></span><span class="cnt">${n}</span><span class="chip ${d}">${d}</span></span>
      <span>Passed: ${S.passed[i]}</span><small>Sensor: ${em ? '<b style="color:#ff6b5a">EMERGENCY VEHICLE</b>' : n ? 'Vehicles detected' : 'Clear'} · Through: ${{ G: 'Green', Y: 'Yellow', R: 'Red' }[c]} · Left: ${{ G: 'Green', Y: 'Yellow', R: 'Red' }[lamp(i, 'L')]} · Pedestrian: ${st === 'PED' ? 'WALK' : 'STOP'}</small>`;
  }
  $('emgCard').classList.toggle('on', !!ev);
  $('emg').innerHTML = ev ? `<b style="color:#ff6b5a">Priority active</b><br>Type: ${ev.t === 'amb' ? 'Ambulance' : 'Fire truck'}<br>Direction: ${NAME[ev.i]} approach (${ev.m === 'S' ? 'straight' : 'right turn'})<br>Status: ${ev.counted ? 'passing through intersection' : 'detected at sensor'}`
    : 'No emergency vehicle detected<br>Emergency mode: off';
  $('stats').innerHTML = `<span>Waiting: <b>${tot}</b></span><span>Passed: <b>${S.passed.reduce((a, b) => a + b, 0)}</b></span>
    <span>Emergency handled: <b>${S.emH}</b></span><span>Mode: <b>${modeKey[0]}</b></span>` +
    ORDER.map(i => `<span>${NAME[i]} passed: <b>${S.passed[i]}</b></span>`).join('');
}

/* ---------- controls ---------- */
$('bStart').onclick = () => { if (!S.run) { S.run = true; S.paused = false; S.state = 'ALLRED'; S.t = 1; } };
$('bPause').onclick = () => { if (S.run) S.paused = true; };
$('bResume').onclick = () => { S.paused = false; };
$('bReset').onclick = () => { const r = S.rate; vs = []; S = fresh(); S.rate = r; document.querySelectorAll('#manual button').forEach(b => b.classList.remove('active')); hud(); };
$('bAdd').onclick = () => { for (let i = 0; i < 4; i++) S.q[i] += 4; };
$('bEmg').onclick = () => { if (S.run) S.eq.push({ i: Math.random() * 4 | 0, t: Math.random() < .5 ? 'amb' : 'fire' }); };
$('rate').oninput = e => { S.rate = +e.target.value; $('rateV').textContent = e.target.value; };
$('rate').onchange = e => {
  try {
    TrafficStorage.saveSettings(Number(e.target.value));
  } catch (error) {
    console.warn('Could not save vehicle generation setting:', error.message);
  }
};
document.querySelectorAll('#manual button').forEach(b => b.onclick = () => {
  S.manual = MAN[b.dataset.m] || null;
  document.querySelectorAll('#manual button').forEach(x => x.classList.toggle('active', x === b && !!b.dataset.m));
});

let prev = performance.now();
(function loop(now) {
  const dt = Math.min(.05, (now - prev) / 1000); prev = now;
  update(dt); draw();
  if ((hudT += dt) > .1) { hudT = 0; hud(); }
  requestAnimationFrame(loop);
})(prev);
hud();
