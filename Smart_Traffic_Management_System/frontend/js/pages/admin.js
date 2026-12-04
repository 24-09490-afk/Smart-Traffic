(function () {
  'use strict';
  const { fmt, esc, $ } = Utils;

  function download(filename, mime, content) {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

  function loadAdmin() {
    const h = TrafficStorage.health();
    $('adminDb').textContent = h.persistent ? 'ONLINE' : 'MEMORY ONLY';
    $('adminDb').style.color = h.persistent ? '#2ecc8a' : '#ff6b6b';

    try {
      const s = TrafficStorage.getStatistics();
      const t = TrafficStorage.getTraffic(30);
      const e = TrafficStorage.getEmergency(30);
      $('adminTraffic').textContent = fmt(s.summary.snapshots);
      $('adminEmergency').textContent = fmt(s.emergency_events);
      $('adminState').textContent = (s.latest && s.latest.system_state) || 'No data';

      $('adminTrafficRows').innerHTML = t.records.length
        ? t.records.map((x) => `<tr><td>#${esc(x.id)}</td><td>${esc(x.recorded_at)}</td><td>${esc(x.system_state)}</td><td>${esc(x.operating_mode)}</td><td>${fmt(x.total_waiting)}</td><td>${fmt(x.total_passed)}</td><td>${+x.emergency_active ? 'Yes' : 'No'}</td></tr>`).join('')
        : '<tr><td colspan="7">No traffic records yet.</td></tr>';

      $('adminEmergencyRows').innerHTML = e.records.length
        ? e.records.map((x) => `<tr><td>#${esc(x.id)}</td><td>${esc(x.recorded_at)}</td><td>${esc(x.vehicle_type)}</td><td>${esc(x.direction)}</td><td>${esc(x.movement)}</td><td>${esc(x.event_status)}</td></tr>`).join('')
        : '<tr><td colspan="6">No emergency records yet.</td></tr>';
    } catch (err) {
      console.error(err);
      $('adminDb').textContent = 'CHECK';
      $('adminTrafficRows').innerHTML = '<tr><td colspan="7">Could not read records from browser storage.</td></tr>';
      $('adminEmergencyRows').innerHTML = '<tr><td colspan="6">Could not read records from browser storage.</td></tr>';
    }
  }

  /* Reports: download everything that is stored in this browser. */
  $('exportCsv').addEventListener('click', () => {
    const data = TrafficStorage.exportAll();
    const trafficHeader = ['id', 'recorded_at', 'system_state', 'operating_mode', 'total_waiting', 'total_passed', 'emergency_active'];
    const emergencyHeader = ['id', 'recorded_at', 'vehicle_type', 'direction', 'movement', 'event_status'];
    const rows = (list, cols) => list.map((r) => cols.map((c) => csvCell(r[c])).join(',')).join('\n');
    const csv = 'TRAFFIC LOGS\n' + trafficHeader.join(',') + '\n' + rows(data.traffic_logs, trafficHeader) +
      '\n\nEMERGENCY LOGS\n' + emergencyHeader.join(',') + '\n' + rows(data.emergency_logs, emergencyHeader) + '\n';
    download(`traffic-report-${stamp()}.csv`, 'text/csv;charset=utf-8', csv);
  });
  $('exportJson').addEventListener('click', () => {
    download(`traffic-backup-${stamp()}.json`, 'application/json', JSON.stringify(TrafficStorage.exportAll(), null, 2));
  });
  $('clearData').addEventListener('click', () => {
    if (window.confirm('Delete ALL saved traffic records, emergency events and settings from this browser? This cannot be undone.')) {
      TrafficStorage.clearAll();
      loadAdmin();
    }
  });

  $('refreshBtn').addEventListener('click', loadAdmin);
  loadAdmin();
  TrafficStorage.onChange(loadAdmin);
  setInterval(loadAdmin, 20000);
})();
