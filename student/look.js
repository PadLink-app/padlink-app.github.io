// Dark toolbars, on or off, remembered on this device (look.css has the colors). It runs in the page's head, so a dark
// page never flashes white first. The page you write on stays white. Students' pages are always light.
(() => {
  'use strict';
  const KEY = 'padlink.look';
  const students = /\/student(\/|$)/.test(location.pathname);
  const read = () => { try { return localStorage.getItem(KEY) === 'dark'; } catch { return false; } };
  const show = (dark) => {
    if (dark && !students) document.documentElement.dataset.look = 'dark'; else delete document.documentElement.dataset.look;
    for (const b of document.querySelectorAll('[data-look-switch]')) { if (b.type === 'checkbox') b.checked = !!dark; else b.setAttribute('aria-checked', String(!!dark)); }
    dispatchEvent(new CustomEvent('padlink-look', { detail: { dark } }));
  };
  window.PadLook = {
    get dark() { return document.documentElement.dataset.look === 'dark'; },
    set(dark) { try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch { /* this visit only */ } show(dark); },
  };
  show(read());
  // PadLink's other windows on this device change with it (the student grid, the boards list).
  addEventListener('storage', (e) => { if (e.key === KEY) show(read()); });
  // Any button marked data-look-switch turns it on and off.
  addEventListener('DOMContentLoaded', () => show(read()));
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-look-switch]')) window.PadLook.set(!window.PadLook.dark); });
})();
