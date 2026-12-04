/* Shared page shell (sidebar, top bar, footer, storage status, clock).
   Each page sets <body data-page="..." data-title="..."> and wraps its content in #pageContent. */
(function () {
  'use strict';

  const NAV = [
    ['dashboard', 'Dashboard', 'dashboard.html', '⌂'],
    ['simulation', 'Live Simulation', 'simulation.html', '◉'],
    ['analytics', 'Traffic Analytics', 'analytics.html', '▥'],
    ['emergency', 'Emergency Events', 'emergency.html', '⚑'],
    ['settings', 'System Settings', 'settings.html', '⚙'],
    ['admin', 'Admin & Logs', 'admin.html', '▤'],
  ];

  const body = document.body;
  const active = body.dataset.page || 'dashboard';
  const title = body.dataset.title || 'Smart Traffic Control';
  const content = document.getElementById('pageContent');
  if (!content) return;

  document.title = title + ' | Smart Traffic';

  const frame = document.createElement('div');
  frame.className = 'app-frame';
  frame.innerHTML = `
  <aside class="sidebar" id="sidebar">
    <a class="brand" href="dashboard.html"><span class="brand-mark">ST</span><span><strong>SMART TRAFFIC</strong><small>CONTROL CENTER</small></span></a>
    <div class="nav-caption">WORKSPACE</div>
    <nav class="side-nav" aria-label="Main navigation">
      ${NAV.map(([key, label, url, icon]) =>
        `<a class="nav-link ${key === active ? 'active' : ''}" href="${url}"><span class="nav-icon">${icon}</span><span>${label}</span>${key === 'simulation' ? '<span class="live-mark"></span>' : ''}</a>`
      ).join('')}
    </nav>
    <div class="sidebar-bottom"><div class="system-mini"><span class="pulse-dot"></span><div><b>Local system</b><small>Browser · LocalStorage</small></div></div><small class="sidebar-version">Academic demonstration build</small></div>
  </aside>
  <section class="app-area">
    <div class="topbar">
      <div class="topbar-left"><button class="menu-toggle" id="menuToggle" aria-label="Toggle navigation">☰</button><div><div class="eyebrow" id="topEyebrow"></div><div class="topbar-title" id="topTitle"></div></div></div>
      <div class="topbar-right"><span class="system-pill"><span class="pulse-dot" id="topDbDot"></span><span id="topDbStatus">Checking storage</span></span><span class="local-time" id="localClock">--:--:--</span></div>
    </div>
    <div id="contentSlot"></div>
    <footer class="site-footer"><span>Smart Adaptive Traffic Light Management System</span><span>Simulation data · Browser storage</span></footer>
  </section>`;

  frame.querySelector('#topEyebrow').textContent = 'TRAFFIC OPERATIONS / ' + active.toUpperCase();
  frame.querySelector('#topTitle').textContent = title;
  frame.querySelector('#contentSlot').replaceWith(content);
  body.prepend(frame);

  // Mobile menu
  const menu = document.getElementById('menuToggle');
  const side = document.getElementById('sidebar');
  menu.addEventListener('click', () => side.classList.toggle('open'));

  // Clock
  const clock = document.getElementById('localClock');
  const tick = () => { clock.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); };
  tick();
  setInterval(tick, 1000);

  // Storage status pill
  function checkStorage() {
    const dot = document.getElementById('topDbDot');
    const label = document.getElementById('topDbStatus');
    const h = window.TrafficStorage.health();
    dot.classList.toggle('offline', !h.persistent);
    label.textContent = h.persistent ? 'Storage online' : 'Storage: memory only';
  }
  checkStorage();
})();
