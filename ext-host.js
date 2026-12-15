// PadLink in Chrome with the PadLink for Chrome extension (step 7 of "PadLink on any computer", chrome-extension/):
// PadLink Go on the iPad switches this window's tabs, sees the tab the class sees, and writes and points over it, as it
// does with PadLink on a Windows PC. This page talks to the extension (chrome.runtime.connect with its id; it only
// answers padlink-app.github.io and local tests), and to the iPad through ipad-host.js, in the iPad's own words: the
// whiteboard button ("board") leaves the whiteboard for the last tab or comes back to it; the screen ("stream", "ack")
// gets pictures of the tab (JPEG frames, as the Windows app's); "ink" and "laser" are drawn over the tab; "tabs", "tab",
// "tabOpen", "tabClose" list and switch tabs. Without the extension, nothing here does anything. Loaded after
// ipad-host.js.
(() => {
  'use strict';
  const EXT_ID = 'nblnocgpfmigaoclnnhcllfphpjegjob';
  const FRAME_JPEG = 1;
  if (!window.PADLINK_DESK || !window.PadLinkIpadHost) return;
  const can = () => !!(window.chrome && chrome.runtime && typeof chrome.runtime.connect === 'function');

  let port = null, ready = false, board = true, tabs = [];
  let stream = { on: false, w: 1280, q: 70 }, waitingAck = false, asking = false;
  const pad = () => window.PadLinkIpadHost;
  const toPad = (msg) => pad().toPad(msg);

  function connect() {
    if (!can() || port) return;
    try { port = chrome.runtime.connect(EXT_ID); } catch { port = null; return; }
    port.onMessage.addListener(fromExt);
    port.onDisconnect.addListener(() => {
      void (chrome.runtime && chrome.runtime.lastError); // (not installed, or its worker restarted)
      const was = ready;
      port = null;
      ready = false;
      if (was) { toPad({ t: 'tabsOff' }); setTimeout(connect, 1000); } // its worker restarted: again, soon
    });
    port.postMessage({ t: 'hello' });
  }
  const ask = (m) => { if (port) try { port.postMessage(m); } catch { /* reconnecting */ } };

  function fromExt(m) {
    if (!m || typeof m.t !== 'string') return;
    switch (m.t) {
      case 'hello':
        ready = true;
        board = document.visibilityState === 'visible';
        pad().rehello(); // the iPad hears it can switch tabs now
        return;
      case 'tabs': tabs = Array.isArray(m.tabs) ? m.tabs : []; toPad({ t: 'tabs', tabs }); return;
      case 'active':
        board = !!m.board;
        toPad({ t: 'board', open: board });
        if (!board) nextPicture();
        return;
      case 'picture':
        asking = false;
        if (m.data) sendPicture(m.data);
        else if (m.none === 'restricted') toPad({ t: 'notice', text: `“${m.title || 'That tab'}” is one of Chrome’s own pages: PadLink can’t show it or write on it.` });
        return;
      case 'notice': toPad({ t: 'notice', text: m.text }); return;
      case 'error': console.warn('PadLink for Chrome:', m.what, m.error); asking = false; return;
      default:
    }
  }

  // ---------- the tab the class sees, as pictures for the iPad (one at a time: the iPad says when it's ready) ----------
  function nextPicture() {
    if (!ready || board || !stream.on || waitingAck || asking || !pad().connected()) return;
    asking = true;
    ask({ t: 'picture', q: stream.q });
  }
  async function sendPicture(dataUrl) {
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const bmp = await createImageBitmap(blob);
      const scale = Math.min(1, stream.w / bmp.width);
      const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
      let jpeg;
      if (scale < 1 && typeof OffscreenCanvas === 'function') {
        const c = new OffscreenCanvas(w, h);
        c.getContext('2d').drawImage(bmp, 0, 0, w, h);
        jpeg = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: stream.q / 100 })).arrayBuffer());
      } else jpeg = new Uint8Array(await blob.arrayBuffer());
      bmp.close && bmp.close();
      // [kind][flags][view seq][view x, y, width, height][picture]: the whole tab
      const frame = new Uint8Array(20 + jpeg.length);
      const v = new DataView(frame.buffer);
      v.setUint8(0, FRAME_JPEG); v.setUint8(1, 0); v.setUint16(2, 0, true);
      v.setFloat32(4, 0, true); v.setFloat32(8, 0, true); v.setFloat32(12, 1, true); v.setFloat32(16, 1, true);
      frame.set(jpeg, 20);
      if (!board && pad().sendBinary(frame.buffer)) waitingAck = true;
    } catch (e) { console.warn('PadLink: a picture of the tab wasn’t sent', e); }
  }

  /** One of the iPad's messages: true if it was the tabs' (the whiteboard's own go on as before). */
  function handle(m) {
    if (!ready || !m || typeof m.t !== 'string') return false;
    switch (m.t) {
      case 'board': ask({ t: board ? 'away' : 'home' }); return true;
      case 'stream':
        stream = { on: m.on === true, w: Number.isInteger(m.w) ? Math.max(320, Math.min(2560, m.w)) : 1280, q: Number.isInteger(m.q) ? m.q : 70 };
        toPad({ t: 'codec', codec: 'jpeg' }); // (pictures: the tab is captured as JPEG)
        waitingAck = false;
        nextPicture();
        return true;
      case 'ack': waitingAck = false; nextPicture(); return true;
      case 'keyframe': case 'view': case 'quality': return true;
      case 'ink': case 'laser': if (!board) ask(m); return true;
      case 'tabs': ask({ t: 'tabs' }); return true;
      case 'tab': if (Number.isInteger(m.id)) ask({ t: 'tab', id: m.id }); return true;
      case 'tabHome': ask({ t: 'home' }); return true;
      case 'tabOpen': if (typeof m.url === 'string' && m.url.length < 2000) ask({ t: 'open', url: m.url }); return true;
      case 'tabClose': if (Number.isInteger(m.id)) ask({ t: 'close', id: m.id }); return true;
      default: return false;
    }
  }

  window.PadLinkExt = {
    get ready() { return ready; },
    get board() { return board; },
    handle,
    /** What the iPad's hello says while the extension is there: it can switch tabs; the screen is this tab's size. */
    hello: () => (ready ? { tabs: true, board, monitors: [{ i: 0, name: 'This window', w: Math.round(innerWidth * (devicePixelRatio || 1)), h: Math.round(innerHeight * (devicePixelRatio || 1)) }] } : null),
    /** The iPad connected (again): what it should show now. */
    connected() { if (ready) { ask({ t: 'tabs' }); toPad({ t: 'board', open: board }); } },
  };
  connect();
})();
