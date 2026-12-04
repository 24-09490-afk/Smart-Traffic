(function () {
  'use strict';
  const { fmt, esc, $ } = Utils;

  function loadAnalytics() {
    try {
      const s = TrafficStorage.getStatistics();
      const t = TrafficStorage.getTraffic(20);
      $('aSnapshots').textContent = fmt(s.summary.snapshots);
      $('aPassed').textContent = fmt(s.summary.latest_passed);
      $('aWaiting').textContent = fmt(s.summary.peak_waiting);
      $('aEmergency').textContent = fmt(s.emergency_events);

      const rec = [...t.records].reverse();
      const max = Math.max(1, ...rec.map((x) => +x.total_passed));
      $('passedChart').innerHTML = rec.length
        ? rec.map((x, i) => `<div class="chart-col" title="${esc(x.recorded_at)}: ${esc(x.total_passed)} passed"><div class="bar" style="height:${Math.max(3, (+x.total_passed / max) * 145)}px"></div><small>${i + 1}</small></div>`).join('')
        : '<div class="activity-empty">No traffic records yet.</div>';

      const dirs = s.directions || [];
      const dmax = Math.max(1, ...dirs.map((x) => x.vehicles_waiting));
      $('analyticsDirections').innerHTML = dirs.length
        ? dirs.map((x) => `<div class="direction-row"><strong>${esc(x.direction)}</strong><div class="bar-track"><div class="bar-fill" style="width:${Math.max(2, (x.vehicles_waiting / dmax) * 100)}%"></div></div><span>${fmt(x.vehicles_waiting)}</span></div>`).join('')
        : '<div class="activity-empty">No direction records yet.</div>';

      $('analyticsRows').innerHTML = t.records.length
        ? t.records.map((x) => `<tr><td>#${esc(x.id)}</td><td>${esc(x.recorded_at)}</td><td>${esc(x.system_state)}</td><td>${esc(x.operating_mode)}</td><td>${fmt(x.total_waiting)}</td><td>${fmt(x.total_passed)}</td><td>${+x.emergency_active ? 'Yes' : 'No'}</td></tr>`).join('')
        : '<tr><td colspan="7">No traffic records yet.</td></tr>';
    } catch (e) {
      console.error(e);
      $('analyticsRows').innerHTML = '<tr><td colspan="7">Could not read analytics from browser storage.</td></tr>';
    }
  }

  $('refreshBtn').addEventListener('click', loadAnalytics);
  loadAnalytics();
  TrafficStorage.onChange(loadAnalytics);
  setInterval(loadAnalytics, 15000);
})();
