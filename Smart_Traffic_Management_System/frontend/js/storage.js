/* Centralized storage manager (the app's only data layer - there is no server or database).
   Every page and the simulation read and write data ONLY through window.TrafficStorage.

   Data lives in the browser's LocalStorage under the "smartTraffic.v1." prefix:
     traffic    - array of traffic snapshots (each with its four per-direction rows), oldest first
     emergency  - array of emergency vehicle events, oldest first
     settings   - key/value object (vehicle_rate)
     meta       - running counters (id sequences, totals, peak) so statistics survive history trimming

   Field names follow the original table columns (system_state, vehicle_type, recorded_at, ...), so the pages kept their rendering code. */
(function () {
  'use strict';

  const NS = 'smartTraffic.v1.';
  const KEY = { traffic: NS + 'traffic', emergency: NS + 'emergency', settings: NS + 'settings', meta: NS + 'meta' };

  // History is trimmed to the newest records so LocalStorage (~5 MB per origin) is never exhausted.
  const MAX_TRAFFIC = 1000;
  const MAX_EMERGENCY = 500;

  const DIRECTIONS = ['North', 'South', 'East', 'West'];
  const VEHICLE_TYPES = ['Ambulance', 'Fire truck'];
  const SIGNALS = ['R', 'Y', 'G'];
  const DEFAULT_SETTINGS = { vehicle_rate: '0.8' };
  const DEFAULT_META = { nextTrafficId: 1, nextEmergencyId: 1, snapshots: 0, peakWaiting: 0, emergencySnapshots: 0, emergencyEvents: 0 };

  /* ---------- low-level store: LocalStorage, or in-memory if the browser blocks it ---------- */
  function detectLocalStorage() {
    try {
      const ls = window.localStorage;
      const probe = NS + '__probe';
      ls.setItem(probe, '1');
      ls.removeItem(probe);
      return ls;
    } catch (e) {
      return null; // private mode, blocked cookies/storage, or sandboxed iframe
    }
  }
  const ls = detectLocalStorage();
  const memory = {};
  const raw = {
    get: (k) => (ls ? ls.getItem(k) : Object.prototype.hasOwnProperty.call(memory, k) ? memory[k] : null),
    set: (k, v) => { if (ls) ls.setItem(k, v); else memory[k] = v; },
    remove: (k) => { if (ls) ls.removeItem(k); else delete memory[k]; },
  };

  function read(key, fallback) {
    try {
      const s = raw.get(key);
      if (s === null || s === undefined || s === '') return fallback;
      const v = JSON.parse(s);
      return v === null || v === undefined ? fallback : v;
    } catch (e) {
      return fallback; // corrupt JSON: behave as empty; the next write replaces it
    }
  }
  function write(key, value) {
    try { raw.set(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  const readList = (key) => { const v = read(key, []); return Array.isArray(v) ? v : []; };
  const readMeta = () => Object.assign({}, DEFAULT_META, read(KEY.meta, {}));

  /* ---------- validation (same rules the backend applied) ---------- */
  const toInt = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };
  const nonNegInt = (v) => Math.min(4294967295, Math.max(0, toInt(v)));
  const text = (v, fallback, max) => String(v ?? fallback).slice(0, max);
  const truthy = (v) => !(v === undefined || v === null || v === false || v === 0 || v === '' || v === '0');
  const invalid = (message) => new Error(message);

  /** "YYYY-MM-DD HH:MM:SS" in the visitor's local time (the format the old DB timestamps had). */
  function timestamp(d) {
    const p = (n) => String(n).padStart(2, '0');
    d = d || new Date();
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }
  function parseLimit(l) {
    if (l === undefined || l === null) return 20;
    return Math.min(1000, Math.max(1, toInt(l)));
  }
  function notifyChange() {
    try { window.dispatchEvent(new CustomEvent('trafficstorage:change')); } catch (e) { /* ignore */ }
  }

  /* Write a list; if the browser quota is hit, drop the oldest half and retry once. */
  function writeListWithTrim(key, list) {
    if (write(key, list)) return true;
    const trimmed = list.slice(Math.floor(list.length / 2));
    if (!write(key, trimmed)) return false;
    list.splice(0, list.length - trimmed.length);
    return true;
  }

  /* ---------- traffic records ---------- */
  function saveTraffic(body) {
    const data = body || {};
    if (!Array.isArray(data.directions) || data.directions.length !== 4) throw invalid('Four direction records are required.');
    const directions = data.directions
      .filter((d) => d && typeof d === 'object' && DIRECTIONS.includes(String(d.direction ?? '')))
      .map((d) => ({
        direction: String(d.direction),
        vehicles_waiting: nonNegInt(d.vehicles_waiting),
        vehicles_passed: nonNegInt(d.vehicles_passed),
        density: text(d.density, 'Empty', 20),
        signal_color: SIGNALS.includes(d.signal ?? 'R') ? (d.signal ?? 'R') : 'R',
      }));
    if (directions.length !== 4) throw invalid('Four valid direction records are required.');

    const meta = readMeta();
    const record = {
      id: meta.nextTrafficId,
      system_state: text(data.state, 'UNKNOWN', 20),
      operating_mode: text(data.mode, 'Adaptive', 20),
      total_waiting: nonNegInt(data.total_waiting),
      total_passed: nonNegInt(data.total_passed),
      emergency_active: truthy(data.emergency_active) ? 1 : 0,
      recorded_at: timestamp(),
      directions,
    };
    const list = readList(KEY.traffic);
    list.push(record);
    if (list.length > MAX_TRAFFIC) list.splice(0, list.length - MAX_TRAFFIC);
    if (!writeListWithTrim(KEY.traffic, list)) throw new Error('Browser storage is full or unavailable; the snapshot was not saved.');

    meta.nextTrafficId += 1;
    meta.snapshots += 1;
    meta.peakWaiting = Math.max(meta.peakWaiting, record.total_waiting);
    meta.emergencySnapshots += record.emergency_active;
    write(KEY.meta, meta);
    notifyChange();
    return { success: true, message: 'Traffic snapshot saved.', id: record.id };
  }

  function getTraffic(limit) {
    const n = parseLimit(limit);
    const list = readList(KEY.traffic);
    // newest first, without the per-direction rows (same shape the list API used to return)
    const records = list.slice(-n).reverse().map(({ directions, ...row }) => row);
    return { success: true, records };
  }

  /* ---------- emergency events ---------- */
  function saveEmergency(body) {
    const data = body || {};
    const type = String(data.vehicle_type ?? '');
    const direction = String(data.direction ?? '');
    if (!VEHICLE_TYPES.includes(type) || !DIRECTIONS.includes(direction)) throw invalid('Invalid emergency event data.');

    const meta = readMeta();
    const record = {
      id: meta.nextEmergencyId,
      vehicle_type: type,
      direction,
      movement: text(data.movement, 'Unknown', 30),
      event_status: text(data.event_status, 'Detected', 30),
      recorded_at: timestamp(),
    };
    const list = readList(KEY.emergency);
    list.push(record);
    if (list.length > MAX_EMERGENCY) list.splice(0, list.length - MAX_EMERGENCY);
    if (!writeListWithTrim(KEY.emergency, list)) throw new Error('Browser storage is full or unavailable; the event was not saved.');

    meta.nextEmergencyId += 1;
    meta.emergencyEvents += 1;
    write(KEY.meta, meta);
    notifyChange();
    return { success: true, message: 'Emergency event recorded.', id: record.id };
  }

  function getEmergency(limit) {
    const n = parseLimit(limit);
    return { success: true, records: readList(KEY.emergency).slice(-n).reverse() };
  }

  /* ---------- settings ---------- */
  function getSettings() {
    const stored = read(KEY.settings, {});
    return { success: true, settings: Object.assign({}, DEFAULT_SETTINGS, stored && typeof stored === 'object' ? stored : {}) };
  }

  function saveSettings(vehicleRate) {
    const rate = vehicleRate === null || vehicleRate === undefined || vehicleRate === '' || typeof vehicleRate === 'boolean' ? NaN : Number(vehicleRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 2) throw invalid('Vehicle rate must be between 0 and 2.');
    const settings = Object.assign({}, getSettings().settings, { vehicle_rate: String(rate) });
    if (!write(KEY.settings, settings)) throw new Error('Browser storage is full or unavailable; the setting was not saved.');
    notifyChange();
    return { success: true, message: 'Settings saved.' };
  }

  /* ---------- statistics (computed from stored records + running counters) ---------- */
  function getStatistics() {
    const meta = readMeta();
    const list = readList(KEY.traffic);
    const latest = list.length ? list[list.length - 1] : null;
    const directions = latest && Array.isArray(latest.directions)
      ? latest.directions
          .map((d) => ({
            direction: d.direction,
            vehicles_passed: Number(d.vehicles_passed) || 0,
            vehicles_waiting: Number(d.vehicles_waiting) || 0,
            density: d.density,
            signal_color: d.signal_color,
          }))
          .sort((a, b) => a.direction.localeCompare(b.direction))
      : [];
    return {
      success: true,
      summary: {
        snapshots: meta.snapshots,
        latest_passed: latest ? Number(latest.total_passed) || 0 : 0,
        peak_waiting: meta.peakWaiting,
        emergency_snapshots: meta.emergencySnapshots,
      },
      emergency_events: meta.emergencyEvents,
      latest: latest
        ? { recorded_at: latest.recorded_at, total_waiting: latest.total_waiting, total_passed: latest.total_passed, system_state: latest.system_state, operating_mode: latest.operating_mode }
        : null,
      directions,
    };
  }

  /* ---------- status / maintenance ---------- */
  function health() {
    const persistent = !!ls;
    return {
      success: true,
      persistent,
      mode: persistent ? 'localStorage' : 'memory',
      message: persistent
        ? 'Browser LocalStorage is available; data persists after refresh.'
        : 'LocalStorage is blocked in this browser; data will be lost when the tab closes.',
    };
  }

  function exportAll() {
    return {
      app: 'smart-adaptive-traffic-light-management-system',
      version: 1,
      exported_at: timestamp(),
      settings: getSettings().settings,
      meta: readMeta(),
      traffic_logs: readList(KEY.traffic),
      emergency_logs: readList(KEY.emergency),
    };
  }

  function clearAll() {
    Object.values(KEY).forEach((k) => { try { raw.remove(k); } catch (e) { /* ignore */ } });
    notifyChange();
    return { success: true, message: 'All saved traffic records, emergency events and settings were cleared.' };
  }

  /** Call cb whenever data changes - in this tab, or in another tab (e.g. the simulation running in one tab
      while the dashboard is open in another). Returns an unsubscribe function. */
  function onChange(cb) {
    const local = () => cb();
    const cross = (e) => { if (e.key === null || (e.key && e.key.indexOf(NS) === 0)) cb(); };
    window.addEventListener('trafficstorage:change', local);
    window.addEventListener('storage', cross);
    return () => { window.removeEventListener('trafficstorage:change', local); window.removeEventListener('storage', cross); };
  }

  window.TrafficStorage = {
    health, getStatistics, getTraffic, saveTraffic, getEmergency, saveEmergency,
    getSettings, saveSettings, exportAll, clearAll, onChange,
    DIRECTIONS, VEHICLE_TYPES, KEYS: KEY,
  };
})();
