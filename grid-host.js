// PadLink Go: the teacher's grid of student boards (teacher.html, the same page the PC serves), opened from the control
// screen's Class tools → Students → See their boards. It's PadLink Go's own page, so it's shown straight away; only its
// live connection goes to the class: on a computer hosting the class in the browser, straight to the board page around
// this frame (students-host.js); on the iPad, to the paired PC or computer, through Remote mode (a page opened from
// Remote mode's address inside PadLink Go would stop at Microsoft's "developer tunnel" notice, which Safari can't get
// past there). Loaded before teacher.js.
(() => {
  'use strict';
  let here = null;
  try { here = window.parent !== window && window.parent.PadLinkStudentsHost; } catch { /* another site's frame */ }
  if (here && here.localGrid) {
    window.PADLINK_GRID_SOCKET = (path) => {
      const ws = here.localGrid(path);
      addEventListener('pagehide', () => ws.close(), { once: true }); // the grid closed: the class stops sending to it
      return ws;
    };
    return;
  }
  let pc = null;
  try { pc = JSON.parse(localStorage.getItem('padlink-go.pc') || 'null'); } catch { /* storage unavailable */ }
  if (pc && pc.rtc && pc.control && window.PadLinkRtc) { const link = PadLinkRtc.link(pc.rtc); window.PADLINK_GRID_SOCKET = (path) => link.socket(path); }
  else if (pc && pc.url && pc.control) window.PADLINK_GRID_BASE = String(pc.url).replace(/\/+$/, '');
})();
