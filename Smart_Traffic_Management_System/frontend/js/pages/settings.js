(function () {
  'use strict';
  const { $ } = Utils;
  const rateInput = $('vehicleRate');
  const msg = $('settingsMessage');

  function reloadSettings() {
    try {
      const r = TrafficStorage.getSettings();
      if (r.settings.vehicle_rate !== undefined) rateInput.value = r.settings.vehicle_rate;
      msg.textContent = 'Saved setting loaded successfully.';
    } catch (e) {
      msg.textContent = e.message;
    }
  }

  $('saveSettings').addEventListener('click', () => {
    const value = Number(rateInput.value);
    if (rateInput.value === '' || !Number.isFinite(value) || value < 0 || value > 2) {
      msg.textContent = 'Enter a value from 0 to 2.';
      return;
    }
    try {
      msg.textContent = TrafficStorage.saveSettings(value).message;
    } catch (e) {
      msg.textContent = e.message;
    }
  });

  $('reloadSettings').addEventListener('click', reloadSettings);

  const h = TrafficStorage.health();
  $('settingsDb').textContent = h.persistent ? 'AVAILABLE' : 'MEMORY ONLY';
  if (!h.persistent) $('settingsDb').classList.add('danger');

  reloadSettings();
})();
