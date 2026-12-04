(function () {
  'use strict';
  const { fmt, esc, $ } = Utils;
  const SIGNAL_ORDER = ['North', 'South', 'East', 'West'];

  function renderSignals(dirs) {
    const byName = Object.fromEntries(dirs.map((d) => [d.direction, d]));
    $('signalOverview').innerHTML = SIGNAL_ORDER.map((name) => {
      const d = byName[name];
      const c = d ? d.signal_color : null;
      return `<div class="signal-box"><div class="signal-lamps"><i class="lamp red ${c === 'R' ? 'on' : ''}"></i><i class="lamp yellow ${c === 'Y' ? 'on' : ''}"></i><i class="lamp green ${c === 'G' ? 'on' : ''}"></i></div><b>${name}</b><small>${d ? esc(d.density) + ' density' : 'No data yet'}</small></div>`;
    }).join('');
  }

  function loadOverview() {
    try {
      const s = TrafficStorage.getStatistics();
      const t = TrafficStorage.getTraffic(6);
      $('mSnapshots').textContent = fmt(s.summary.snapshots);
      $('mPassed').textContent = fmt(s.summary.latest_passed);
      $('mWaiting').textContent = fmt(s.summary.peak_waiting);
      $('mEmergency').textContent = fmt(s.emergency_events);

      const dirs = s.directions || [];
      const max = Math.max(1, ...dirs.map((x) => x.vehicles_waiting));
      $('directionBars').innerHTML = dirs.length
        ? dirs.map((x) => `<div class="direction-row"><strong>${esc(x.direction)}</strong><div class="bar-track"><div class="bar-fill" style="width:${Math.max(2, (x.vehicles_waiting / max) * 100)}%"></div></div><span>${fmt(x.vehicles_waiting)} waiting</span></div>`).join('')
        : '<div class="activity-empty">No snapshots yet. Start the simulation to collect data.</div>';
      $('trafficTag').textContent = dirs.length ? 'LATEST SNAPSHOT' : 'NO DATA';
      $('latestSnapshot').textContent = s.latest
        ? `Last saved: ${s.latest.recorded_at} · ${s.latest.system_state} · ${s.latest.operating_mode}`
        : 'No traffic snapshot has been saved.';
      renderSignals(dirs);

      $('recentTraffic').innerHTML = t.records.length
        ? t.records.map((x) => `<tr><td>${esc(x.recorded_at)}</td><td>${esc(x.system_state)}</td><td>${esc(x.operating_mode)}</td><td>${fmt(x.total_waiting)}</td><td>${fmt(x.total_passed)}</td></tr>`).join('')
        : '<tr><td colspan="5">No traffic logs yet.</td></tr>';
    } catch (e) {
      console.error(e);
      $('directionBars').innerHTML = '<div class="activity-empty">Unable to read saved data from browser storage.</div>';
      $('recentTraffic').innerHTML = '<tr><td colspan="5">Unable to read saved data.</td></tr>';
    }
  }

  loadOverview();
  TrafficStorage.onChange(loadOverview);   // refreshes when the simulation (this or another tab) saves data
  setInterval(loadOverview, 15000);
})();
