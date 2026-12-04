/* Small shared helpers used by every page (formatting, HTML escaping, element lookup). */
(function () {
  'use strict';
  const fmt = (v) => Number(v || 0).toLocaleString();
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  window.Utils = { fmt, esc, $: (id) => document.getElementById(id) };
})();
