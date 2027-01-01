// PadLink in the browser on a computer: PadLink Go on the iPad draws on this board, over the internet, as it does with
// PadLink on a Windows PC in whiteboard mode. This page stands in for the PC (rtc-host.js): it shows the pairing QR code
// (Boards → Connect your iPad, the board's own PadLink Go window), asks Allow with the iPad's 4-digit number, keeps the
// paired devices' keys (only their SHA-256, in this browser), and passes messages between the iPad and the board:
// the iPad's whiteboard commands ("wb") go to board.js, and the board's own copy ("mirror") and news ("toPad") go to
// the iPad. The PC-only parts (the screen, the mouse, typing) aren't offered. Loaded after board-host.js, on a computer.
(() => {
  'use strict';
  const bh = window.PadLinkBoardHost;
  if (!window.PADLINK_DESK || !bh || !window.PadLinkRtcHost || !window.PadLinkQr) return;

  const VERSION = '0.103.0';    // what this host says it is (PadLink Go asks for 0.41 or newer to control)
  const CODE_MS = 10 * 60000;   // a pairing code works once, for 10 minutes
  const ASK_MS = 2 * 60000;     // how long Allow waits
  const MAX_DEVICES = 12;
  const enc = new TextEncoder();
  const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const hexOf = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const json = (status, obj) => ({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(obj) });
  const ua = navigator.userAgent;
  const NAME = /CrOS/.test(ua) ? 'Chromebook' : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows PC' : 'This computer';

  // ---------- paired devices: their name and their key's SHA-256, in this browser ----------
  const DEV = 'padlink-host.devices';
  const loadDevices = () => { try { const v = JSON.parse(localStorage.getItem(DEV) || '[]'); return Array.isArray(v) ? v.filter((d) => d && /^[0-9a-f]{64}$/.test(d.hash)) : []; } catch { return []; } };
  const saveDevices = (all) => { try { localStorage.setItem(DEV, JSON.stringify(all.slice(0, MAX_DEVICES))); } catch { /* private mode */ } };
  async function deviceFor(key) {
    if (typeof key !== 'string' || key.length < 40 || key.length > 64) return null;
    const hash = await hexOf(key);
    return loadDevices().find((d) => d.hash === hash) || null;
  }
  function seen(hash) {
    const all = loadDevices();
    const d = all.find((x) => x.hash === hash);
    if (d) { d.lastSeen = Date.now(); saveDevices(all); }
  }

  // ---------- hosting ----------
  // The tests, all on one computer: a local signaling server (never on the real site).
  const testSignal = () => { try { return /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? localStorage.getItem('padlink.testSignal') : null; } catch { return null; } };
  let host = null, starting = null, hostState = '';
  function startHosting() {
    if (host) return Promise.resolve(host);
    if (!starting) {
      starting = window.PadLinkRtcHost.start({ http, socket, status: (s) => { hostState = s; if (s === 'ready') refreshDialog(); } }, testSignal() ? { signal: testSignal() } : {})
        .then((h) => { host = h; return h; }, (e) => { starting = null; throw e; });
    }
    return starting;
  }

  // ---------- pairing: a one-time code in the QR code, then Allow here ----------
  let code = null; // {text, until}
  const newCode = () => {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const r = crypto.getRandomValues(new Uint8Array(8));
    code = { text: [...r].map((x) => A[x % A.length]).join(''), until: Date.now() + CODE_MS };
  };
  let failures = [];
  const pairings = new Map(); // wait id → {decided: Promise, result, key}

  async function pairStart(body) {
    failures = failures.filter((t) => Date.now() - t < 10 * 60000);
    if (failures.length >= 10) return json(429, { error: 'busy' });
    const good = code && Date.now() < code.until && typeof body.code === 'string' && body.code.toUpperCase() === code.text;
    if (!good) { failures.push(Date.now()); return json(403, { error: 'code' }); }
    code = null; // one use
    refreshDialog();
    const name = typeof body.name === 'string' && body.name.trim() && body.name.length <= 40 ? body.name.trim() : 'iPad';
    // The same iPad pairing again (it sends the key it has): still known here, it needs no Allow.
    const same = await deviceFor(body.key);
    if (same) { seen(same.hash); return json(200, { status: 'allowed', key: body.key, pc: NAME, control: true, version: VERSION, again: true }); }
    const pin = String(crypto.getRandomValues(new Uint16Array(1))[0] % 10000).padStart(4, '0');
    const wait = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
    const p = { result: null, key: null };
    p.decided = askAllow(name, pin).then(async (answer) => {
      p.result = answer;
      if (answer === 'allow') {
        const key = b64url(crypto.getRandomValues(new Uint8Array(32)));
        const all = loadDevices();
        let unique = name;
        for (let n = 2; all.some((d) => d.name === unique); n++) unique = `${name} ${n}`;
        all.unshift({ hash: await hexOf(key), name: unique, added: Date.now(), lastSeen: Date.now() });
        saveDevices(all);
        p.key = key;
        refreshDialog();
      }
    });
    pairings.set(wait, p);
    setTimeout(() => pairings.delete(wait), 5 * 60000);
    return json(200, { wait, pin });
  }

  async function pairWait(body) {
    const p = typeof body.wait === 'string' ? pairings.get(body.wait) : null;
    if (!p) return json(404, { status: 'gone' });
    await Promise.race([p.decided, new Promise((r) => setTimeout(r, 25000))]);
    if (!p.result) return json(200, { status: 'waiting' });
    pairings.delete(body.wait);
    if (p.result === 'allow' && p.key) return json(200, { status: 'allowed', key: p.key, pc: NAME, control: true, version: VERSION });
    return json(200, { status: p.result === 'timeout' ? 'timeout' : 'declined' });
  }

  /** Allow on this computer: the iPad shows the same 4 digits. Resolves 'allow', 'no' or 'timeout'. */
  let asking = null;
  function askAllow(name, pin) {
    if (asking) asking.done('no'); // a newer request replaces one still waiting
    return new Promise((resolve) => {
      const box = document.createElement('div');
      box.className = 'dialog';
      box.innerHTML = '<div class="sheet small"><header><h2></h2><p class="sub"></p></header><div class="body"><p style="font-size:40px;font-weight:700;letter-spacing:8px;text-align:center;margin:8px 0"></p></div><footer><button type="button" data-a="no">Not now</button><button type="button" data-a="allow" class="primary">Allow</button></footer></div>';
      box.querySelector('h2').textContent = `Allow “${name}” to draw on this board?`;
      box.querySelector('.sub').textContent = `Click Allow only if the ${name} in your hand shows this number. It can then draw on your boards here from PadLink Go, until you forget it (Boards → Connect your iPad).`;
      box.querySelector('.body p').textContent = pin;
      document.body.appendChild(box);
      const timer = setTimeout(() => done('timeout'), ASK_MS);
      function done(answer) {
        clearTimeout(timer);
        box.remove();
        if (asking && asking.done === done) asking = null;
        resolve(answer);
      }
      asking = { done };
      box.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => done(b.dataset.a)));
    });
  }

  // ---------- Go's requests ----------
  async function http(req) {
    const path = req.path.split('?')[0];
    let body = {};
    try { if (req.body && req.body.length) body = JSON.parse(new TextDecoder().decode(req.body)); } catch { body = {}; }
    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || req.headers.Authorization || '');
    if (req.method === 'POST' && path === '/go/pair') return pairStart(body);
    if (req.method === 'POST' && path === '/go/pair/wait') return pairWait(body);
    if (req.method === 'POST' && path === '/go/check') {
      const d = bearer && await deviceFor(bearer[1]);
      if (!d) return json(401, { error: 'unpaired' });
      seen(d.hash);
      return json(200, { version: VERSION, pc: NAME });
    }
    if (path === '/check') {
      const d = await deviceFor(new URLSearchParams(req.path.split('?')[1] || '').get('d'));
      return { status: d ? 200 : 403, body: '' };
    }
    // Sending boards, the student grid and the rest of the PC's addresses aren't here yet.
    return json(404, { error: 'not here' });
  }

  // ---------- the iPad's live connection ----------
  let pad = null;          // the device drawing now (one at a time, as on the PC)
  let mirroring = false;   // it asked for the board's own copy
  async function socket(sock) {
    // The teacher's grid on the iPad (See their boards): the class on this computer answers it (students-host.js).
    if (sock.path.split('?')[0] === '/teacher/ws') {
      if (window.PadLinkStudentsHost) window.PadLinkStudentsHost.gridSocket(sock); else sock.close();
      return;
    }
    const q = new URLSearchParams(sock.path.split('?')[1] || '');
    const d = sock.path.startsWith('/ws') ? await deviceFor(q.get('d')) : null;
    if (!d) { sock.close(); return; }
    if (pad && pad !== sock) { try { pad.send(JSON.stringify({ t: 'bye', why: 'replaced' })); } catch { /* gone */ } pad.close(); }
    pad = sock;
    mirroring = false;
    seen(d.hash);
    sock.onclose = () => {
      if (pad !== sock) return;
      pad = null;
      mirroring = false;
      bh.deliver({ type: 'device', connected: false });
    };
    sock.onmessage = (data) => {
      if (typeof data !== 'string') return;
      let m;
      try { m = JSON.parse(data); } catch { return; }
      if (m.t === 'ping') sock.send(JSON.stringify({ t: 'pong', c: m.c }));
      else if (m.t === 'wb') {
        const { t, ...cmd } = m;
        if (cmd.mirror === 'start' || cmd.mirror === 'stop') mirroring = cmd.mirror === 'start';
        bh.deliver({ type: 'wb', cmd });
      } else if (window.PadLinkExt && window.PadLinkExt.handle(m)) { /* the tabs, with PadLink for Chrome (ext-host.js) */ }
      else if (window.PadLinkClassHost && typeof m.t === 'string') window.PadLinkClassHost.classMessage(m, 'pad'); // Class tools (class-host.js)
      // (mode, stream, keys, the mouse: the PC's own; nothing to do in a browser)
    };
    sock.send(JSON.stringify(hello()));
    // How the timer stands (it may already be running), as the PC tells an iPad that connects.
    if (window.PadLinkClassHost) sock.send(JSON.stringify(window.PadLinkClassHost.timer.toMessage(false)));
    bh.deliver({ type: 'device', connected: true });
    if (window.PadLinkExt) window.PadLinkExt.connected();
  }
  /** What this computer says to the iPad: a whiteboard (and with PadLink for Chrome, its tabs: ext-host.js). */
  function hello() {
    const w = Math.round(screen.width * (devicePixelRatio || 1)), h = Math.round(screen.height * (devicePixelRatio || 1));
    const msg = { t: 'hello', version: VERSION, monitors: [{ i: 0, name: 'This screen', w, h }], monitor: 0, routing: 'auto', board: true, page: null, host: NAME, web: true, studentsJoin: !!window.PADLINK_STUDENTS_JOIN };
    const ext = window.PadLinkExt && window.PadLinkExt.hello();
    return ext ? { ...msg, ...ext, board: ext.board } : msg;
  }

  // The board's messages for the iPad.
  bh.onPost = (msg) => {
    if (msg.type === 'mirror' && msg.msg) {
      // Only while the iPad draws its own copy (and it always hears the board is ready); the laser is for students.
      if (pad && (msg.msg.t === 'mready' || (mirroring && msg.msg.t !== 'mlaser'))) pad.send(JSON.stringify(msg.msg));
      return true;
    }
    if (msg.type === 'toPad' && msg.msg) { if (pad) pad.send(JSON.stringify(msg.msg)); return true; }
    if (msg.type === 'goPair') { if (!msg.refresh || !code || Date.now() > code.until) newCode(); dialogOpen = true; startHosting().then(refreshDialog, () => showDialog({ error: 'Can’t reach PadLink’s connection service. Check the internet connection, then try again.' })); refreshDialog(); return true; }
    if (msg.type === 'goPairClosed') { dialogOpen = false; return true; }
    if (msg.type === 'goForget') {
      saveDevices(loadDevices().filter((d) => d.hash !== msg.hash));
      if (pad) pad.close();
      refreshDialog();
      return true;
    }
    return false;
  };

  // ---------- the board's PadLink Go window: the QR code and the paired devices ----------
  let dialogOpen = false;
  function ago(t) {
    const d = (Date.now() - (t || 0)) / 86400000;
    return d < 1 / 24 ? 'just now' : d < 1 ? 'today' : d < 2 ? 'yesterday' : `${Math.floor(d)} days ago`;
  }
  function showDialog(extra) {
    const devices = loadDevices().map((d) => ({ name: d.name, hash: d.hash, lastSeen: ago(d.lastSeen) }));
    bh.deliver({ type: 'goPair', devices, ...extra });
  }
  function refreshDialog() {
    if (!dialogOpen) return;
    if (!code || Date.now() > code.until) newCode(); // used (a device just paired) or too old: a fresh one
    if (!host || hostState !== 'ready' || !code) { showDialog({ error: hostState === 'reconnecting' ? 'Reconnecting to PadLink’s connection service…' : 'Making a pairing code…' }); return; }
    const info = { ...host.info, c: code.text, n: NAME };
    const link = 'https://padlink-app.github.io/pair.html#p=' + b64url(enc.encode(JSON.stringify(info)));
    const qr = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(window.PadLinkQr.svg(link));
    showDialog({ qr, link });
  }

  // An iPad paired before: be there for it whenever a board is open here.
  if (loadDevices().length) startHosting().catch(() => { /* offline: tried again when the window is opened */ });
  window.PadLinkIpadHost = {
    link: () => (host && code ? { ...host.info, c: code.text, n: NAME } : null),
    state: () => hostState,
    connected: () => !!pad,
    /** News for the iPad too (Class tools: the timer, the class lists, the name picked). */
    toPad(msg) { if (pad) pad.send(JSON.stringify(msg)); },
    /** A picture of a tab for the iPad (ext-host.js): true if it went. */
    sendBinary(buf) { if (!pad) return false; pad.send(buf); return true; },
    /** Says hello again (PadLink for Chrome just connected: the iPad can switch tabs now). */
    rehello() { if (pad) { pad.send(JSON.stringify(hello())); if (window.PadLinkExt) window.PadLinkExt.connected(); } },
  };
})();
