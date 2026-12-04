(function () {
  'use strict';
  const { esc, $ } = Utils;
  let records = [];

  function render() {
    const q = $('eventSearch').value.toLowerCase();
    const type = $('eventType').value;
    const rows = records.filter((x) =>
      (type === 'all' || x.vehicle_type === type) &&
      `${x.vehicle_type} ${x.direction} ${x.movement} ${x.event_status}`.toLowerCase().includes(q));
    $('emergencyRows').innerHTML = rows.length
      ? rows.map((x) => `<tr><td>#${esc(x.id)}</td><td>${esc(x.recorded_at)}</td><td>${esc(x.vehicle_type)}</td><td>${esc(x.direction)}</td><td>${esc(x.movement)}</td><td>${esc(x.event_status)}</td></tr>`).join('')
      : `<tr><td colspan="6">${records.length ? 'No matching emergency events.' : 'No emergency events yet. Start the simulation and press "Add Emergency Vehicle".'}</td></tr>`;
  }

  function loadEmergency() {
    try {
      const r = TrafficStorage.getEmergency(100);
      records = r.records || [];
      $('eTotal').textContent = records.length;
      $('eAmb').textContent = records.filter((x) => x.vehicle_type === 'Ambulance').length;
      $('eFire').textContent = records.filter((x) => x.vehicle_type === 'Fire truck').length;
      $('eLatest').textContent = records[0] ? records[0].recorded_at : 'None yet';
      render();
    } catch (e) {
      console.error(e);
      $('emergencyRows').innerHTML = '<tr><td colspan="6">Could not read event history from browser storage.</td></tr>';
    }
  }

  $('refreshBtn').addEventListener('click', loadEmergency);
  $('eventSearch').addEventListener('input', render);
  $('eventType').addEventListener('change', render);
  loadEmergency();
  TrafficStorage.onChange(loadEmergency);
})();
