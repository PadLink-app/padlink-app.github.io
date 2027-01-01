// PadLink in the browser on a computer: the Class tools panel's timer, class lists and Pick at random, run here
// (on Windows, PadLink runs them). The logic is the shared JavaScript (wwwroot/core/timer.js and rosters.js, the same
// behavior as the Windows app); this page keeps the class lists in this browser and shows the timer and the name picked
// on the board itself (on Windows they float over the whole screen). Students' parts come later (step 4), so the panel
// hides them here. Loaded after board-host.js, on a computer.
(() => {
  'use strict';
  const bh = window.PadLinkBoardHost;
  if (!window.PADLINK_DESK || !bh || !window.PadCore || !PadCore.Timer || !PadCore.Rosters) return;
  window.PADLINK_NO_STUDENTS = true; // class.js: the panel without the parts that need students

  const store = {
    get(k) { try { return localStorage.getItem('padlink-host.' + k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem('padlink-host.' + k, v); } catch { /* private mode */ } },
  };
  // Every change goes to the board's panel and to the iPad (if one is connected), as on Windows.
  const news = (msg) => {
    bh.deliver(msg);
    if (window.PadLinkIpadHost) window.PadLinkIpadHost.toPad(msg);
    const me = window.PadLinkClassHost;
    if (me && me.onNews) me.onNews(msg); // (students-host.js: the timer on students' screens too)
  };
  const randomInt = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };

  // ---------- the timer ----------
  const timer = PadCore.Timer.ClassTimer({
    changed: () => { news(timer.toMessage(false)); showTimer(); },
    expired: () => { news(timer.toMessage(true)); showTimer(); if (timer.pcSound) chime(); },
    roundOver: () => { news(timer.toMessage(false, true)); showTimer(); if (timer.pcSound) chime(); }, // repeating (centers)
  });
  const savedBox = parseInt(store.get('timerBox'), 10);
  if (savedBox >= 0 && savedBox <= 2) timer.setBoxSize(savedBox);

  // ---------- class lists and Pick at random ----------
  const rosters = PadCore.Rosters.RosterStore({
    load: () => { try { return JSON.parse(store.get('rosters') || 'null'); } catch { return null; } },
    save: (d) => store.set('rosters', JSON.stringify(d)),
    today: () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; },
    randomInt,
  });
  let lastPick = null; // {id, name, revealAt}: spun again before the wheel stopped, that name goes back in the draw

  function classMessage(m, by = 'board') {
    switch (m.t) {
      case 'timer': timer.handle(m); if (Number.isInteger(m.boxSize)) store.set('timerBox', String(timer.boxSize)); return;
      case 'timerNow': news(timer.toMessage(false)); return;
      case 'rosters': news(rosters.toMessage()); return;
      case 'rosterSave':
        try {
          const id = rosters.save(typeof m.id === 'string' ? m.id : null, String(m.name || ''), Array.isArray(m.students) ? m.students.map(String) : [], m.kind === 'list' ? 'list' : 'class');
          news(rosters.toMessage(id, by));
        } catch (e) { news({ t: 'notice', text: e.message }); }
        return;
      case 'rosterNumbers': news(rosters.toMessage(rosters.saveNumbers(Number.isInteger(m.from) ? m.from : 1, Number.isInteger(m.to) ? m.to : 30), by)); return;
      case 'rosterKind': rosters.setKind(String(m.id || ''), String(m.kind || '')); news(rosters.toMessage()); return;
      case 'rosterDelete': rosters.remove(String(m.id || '')); news(rosters.toMessage()); return;
      case 'pickReset': rosters.resetCalled(String(m.id || '')); news(rosters.toMessage()); return;
      case 'pickOut': if (Array.isArray(m.names)) rosters.setOut(String(m.id || ''), m.names.filter((n) => typeof n === 'string')); news(rosters.toMessage()); return;
      case 'pick': {
        const style = m.style === 'flash' ? 'flash' : 'wheel';
        const eachOnce = m.eachOnce !== false, ticking = m.ticking !== false, id = String(m.id || '');
        if (lastPick && lastPick.id === id && Date.now() < lastPick.revealAt) rosters.unpick(lastPick.id, lastPick.name);
        let pick;
        try { pick = rosters.pick(id, eachOnce, style, typeof m.name === 'string' ? m.name : null); }
        catch (e) { news({ t: 'notice', text: e.message }); return; }
        if (!pick) { news({ t: 'notice', text: 'That class has no names yet.' }); return; }
        const ms = showPick(pick, style, ticking);
        lastPick = pick.added ? { id, name: pick.name, revealAt: Date.now() + ms } : null;
        news(rosters.toMessage());
        news({ t: 'picked', name: pick.name, left: pick.left, total: pick.total, wrapped: pick.wrapped, eachOnce, ms, by });
        return;
      }
      case 'pickHide': hidePick(); return;
      case 'students': return; // (no students here yet)
      default: break; // the students' tools (polls, joining, teams, the class wall): not in the browser yet (hidden there)
    }
  }

  const before = bh.onPost;
  bh.onPost = (msg) => {
    if (msg.type === 'class' && msg.msg && typeof msg.msg.t === 'string') { classMessage(msg.msg); return true; }
    return before ? before(msg) : false;
  };

  // ---------- on the board: the timer box, the name picked, the chime ----------
  const css = document.createElement('style');
  css.textContent = `
    .host-timer { position: fixed; z-index: 70; bottom: 20px; right: 20px; padding: 10px 22px; border-radius: 18px; background: #1e5be0; color: #fff;
      font: 700 44px/1.1 system-ui, -apple-system, 'Segoe UI', sans-serif; font-variant-numeric: tabular-nums; box-shadow: 0 10px 30px rgba(20, 40, 90, .25); pointer-events: none; }
    .host-timer.s0 { font-size: 28px; padding: 6px 14px; } .host-timer.s2 { font-size: 72px; padding: 14px 30px; }
    .host-timer.soon { background: #b45309; } .host-timer.paused { background: #64748b; } .host-timer.done { background: #c92a2a; animation: hostPulse 1s ease-in-out 6; }
    .host-timer.switching { background: #157f3c; } .host-timer { text-align: center; } .host-timer small { display: block; margin-top: 2px; font-size: .42em; font-weight: 700; }
    @keyframes hostPulse { 50% { transform: scale(1.06); } }
    .host-pick { position: fixed; inset: 0; z-index: 71; display: flex; align-items: center; justify-content: center; background: rgba(8, 10, 16, .47); }
    .host-pick.going { opacity: 0; transition: opacity .35s; }
    .host-wheel { position: absolute; display: grid; place-items: center; border-radius: 50%; box-shadow: 0 12px 50px rgba(0, 0, 0, .4); }
    .host-wheel canvas { display: block; will-change: transform; }
    .host-wheel .hub { position: absolute; width: 12%; height: 12%; border-radius: 50%; background: radial-gradient(circle, #1e6fe0 0 45%, #fff 47%); }
    .host-wheel .pin { position: absolute; top: -3%; width: 9%; fill: #fff; stroke: #1d2330; stroke-width: 3; stroke-linejoin: round; filter: drop-shadow(0 3px 2px rgba(0, 0, 0, .3)); }
    .host-pick .card { position: relative; min-width: 40vw; max-width: 80vw; padding: 36px 56px; border-radius: 28px; background: #fff; color: #0f172a; text-align: center;
      font: 800 clamp(40px, 7vw, 110px)/1.1 system-ui, -apple-system, 'Segoe UI', sans-serif; box-shadow: 0 30px 80px rgba(0, 0, 0, .3); }
    .host-pick .card.landed { color: #1f5eff; animation: hostLand .35s ease-out; }
    @keyframes hostLand { from { transform: scale(.85); } }
    .host-pick small { display: block; margin-top: 12px; font: 500 18px system-ui, sans-serif; color: #64748b; }`;
  document.head.appendChild(css);

  let timerEl = null, timerTick = 0;
  const fmt = (ms) => { const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? `${h}:${String(m).padStart(2, '0')}` : String(m)) + ':' + String(x).padStart(2, '0'); };
  function showTimer() {
    const s = timer.snapshot();
    clearInterval(timerTick);
    if (s.state === 'idle') { if (timerEl) { timerEl.remove(); timerEl = null; } return; }
    if (!timerEl) { timerEl = document.createElement('div'); timerEl.className = 'host-timer'; document.body.appendChild(timerEl); }
    const paint = () => {
      const now = timer.snapshot();
      timerEl.className = `host-timer s${timer.boxSize} ${now.state}${now.switching ? ' switching' : now.state === 'running' && now.remainingMs <= 10000 ? ' soon' : ''}`;
      timerEl.textContent = now.state === 'done' ? 'Time’s up' : fmt(now.remainingMs);
      if (now.rounds > 1 && now.state !== 'done') { // it repeats: which round, or to switch places
        const under = document.createElement('small');
        under.textContent = now.switching ? `Switch! Next: round ${now.round + 1}` : `Round ${now.round} of ${now.rounds}`;
        timerEl.appendChild(under);
      }
    };
    paint();
    if (s.state === 'running') timerTick = setInterval(paint, 250);
    if (s.state === 'done') setTimeout(() => { if (timer.snapshot().state === 'done') timer.stop(); }, 12000); // the box goes after a while
  }

  let audio = null;
  const ctx = () => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; } return audio; };
  function tone(freq, at, len, vol = 0.25) {
    const a = ctx();
    if (!a) return;
    const o = a.createOscillator(), g = a.createGain();
    o.frequency.value = freq;
    o.type = 'sine';
    g.gain.setValueAtTime(0, a.currentTime + at);
    g.gain.linearRampToValueAtTime(vol, a.currentTime + at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + at + len);
    o.connect(g).connect(a.destination);
    o.start(a.currentTime + at);
    o.stop(a.currentTime + at + len + 0.05);
  }
  function chime() { [880, 1108, 1318].forEach((f, i) => tone(f, i * 0.28, 1.1)); }
  // (the browser lets a page play sound only after a click or key: the first one here unlocks it)
  addEventListener('pointerdown', () => { const a = ctx(); if (a && a.state === 'suspended') a.resume(); }, { once: true });

  let pickEl = null, pickTimers = [];
  function hidePick() { pickTimers.forEach(clearTimeout); pickTimers = []; if (pickEl) { pickEl.remove(); pickEl = null; } }
  /** The name picked, big on the board: a wheel that spins and slows onto it, or names flashing in a card (the same two
      as on Windows, PickerOverlay.cs). Returns how long (ms) until the name shows. */
  const SPIN_MS = 5200, SHOWN_MS = 7000;
  const WHEEL = ['#e84c3d', '#c27c0e', '#27ae60', '#2980b9', '#8e44ad', '#16a085', '#d35400', '#2c3ea0', '#c0392b', '#1a8cc8'];
  const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3); // fast, then a long slow-down
  function showPick(pick, style, ticking) {
    hidePick();
    const box = document.createElement('div');
    box.className = 'host-pick';
    box.innerHTML = '<div class="card"></div>';
    box.addEventListener('pointerdown', hidePick);
    document.body.appendChild(box);
    pickEl = box;
    const card = box.firstChild;
    const pool = (pick.pool && pick.pool.length ? pick.pool : [pick.name]).slice(0, 200);
    if (!pool.includes(pick.name)) pool[0] = pick.name;
    const later = (fn, ms) => pickTimers.push(setTimeout(fn, ms));
    const land = () => {
      card.hidden = false;
      card.textContent = pick.name;
      card.classList.add('landed');
      const small = document.createElement('small');
      small.textContent = 'Click anywhere to close';
      card.appendChild(small);
      if (ticking) tone(660, 0, 0.5, 0.2);
      later(() => { box.classList.add('going'); later(() => { if (pickEl === box) hidePick(); }, 350); }, SHOWN_MS);
    };
    // (a device set to reduce motion: the name at once, with nothing spinning or flashing)
    if (pool.length < 2 || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { land(); return 0; }
    if (style === 'flash') {
      // Random names, quick at first and slowing down, ending on the one picked.
      let at = 0, last = '';
      for (let step = 55; at < 3300; step *= 1.13) {
        later(() => {
          let n = last;
          while (n === last) n = pool[randomInt(pool.length)];
          card.textContent = last = n;
          if (ticking) tone(1200, 0, 0.04, 0.08);
        }, at);
        at += step;
      }
      later(land, at);
      return Math.round(at);
    }
    // The wheel: drawn once, then turned by the browser; it stops with the name under the pointer, a random distance
    // from the slice's edges.
    card.hidden = true;
    const wheel = document.createElement('div');
    wheel.className = 'host-wheel';
    const pic = drawWheel(pool);
    wheel.append(pic);
    wheel.insertAdjacentHTML('beforeend', '<i class="hub"></i><svg class="pin" viewBox="0 0 40 50" aria-hidden="true"><path d="M3 3h34L20 46z"/></svg>');
    box.prepend(wheel);
    const sweep = 360 / pool.length;
    const stop = (pool.indexOf(pick.name) + 0.5) * sweep + ((randomInt(71) - 35) / 100) * sweep;
    const turn = 360 * 6 + (360 - stop % 360);
    const from = performance.now();
    let edges = 0, ticked = -100;
    const frame = (now) => {
      if (pickEl !== box) return;
      const angle = turn * ease((now - from) / SPIN_MS);
      pic.style.transform = `rotate(${angle}deg)`;
      const passed = Math.floor(angle / sweep);
      if (passed !== edges) { edges = passed; if (ticking && now - ticked >= 38) { ticked = now; tone(1200, 0, 0.04, 0.08); } }
      if (now - from < SPIN_MS) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    later(() => { pic.style.transform = `rotate(${turn}deg)`; land(); }, SPIN_MS);
    return SPIN_MS;
  }
  function drawWheel(names) {
    const size = Math.round(Math.min(innerWidth, innerHeight) * 0.8), k = Math.min(2, devicePixelRatio || 1);
    const c = document.createElement('canvas');
    c.width = c.height = Math.round(size * k);
    c.style.width = c.style.height = size + 'px';
    const g = c.getContext('2d'), n = names.length, r = size / 2 - 4, sweep = Math.PI * 2 / n;
    g.scale(k, k);
    g.translate(size / 2, size / 2);
    const px = Math.max(7, Math.min(r * 0.085, 2 * Math.PI * r * 0.62 / n * 0.62));
    g.font = `700 ${px}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + i * sweep;
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r, a, a + sweep); g.closePath();
      g.fillStyle = WHEEL[i === n - 1 && n % WHEEL.length === 1 ? 3 : i % WHEEL.length]; // (never two the same side by side)
      g.fill();
      g.strokeStyle = 'rgba(255, 255, 255, .35)'; g.lineWidth = 1; g.stroke();
      g.save();
      g.rotate(a + sweep / 2);
      let name = names[i];
      if (g.measureText(name).width > r * 0.72) { while (name.length > 1 && g.measureText(name + '…').width > r * 0.72) name = name.slice(0, -1); name = name.trimEnd() + '…'; }
      g.fillStyle = '#fff';
      g.fillText(name, r * 0.93, 0);
      g.restore();
    }
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.strokeStyle = '#fff'; g.lineWidth = Math.max(3, size / 120); g.stroke();
    return c;
  }

  // ---------- Setup → Class lists: keep them safe, or move them (to another computer, or from the Windows app) ----------
  // The class lists live in this browser only: a file of them is the backup. The same format as the Windows app's
  // rosters.json (in %AppData%\PadLink), so classes come over from there too.
  function saveListsFile() {
    const d = new Date();
    const name = `PadLink class lists ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
    const file = new File([JSON.stringify(rosters.data(), null, 2)], name, { type: 'application/json' });
    if (window.GoStore) window.GoStore.shareFile(file, name); // (a download on a computer)
  }
  function openListsFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', async () => {
      const f = input.files && input.files[0];
      if (!f) return;
      try {
        const n = rosters.merge(JSON.parse(await f.text()));
        news(rosters.toMessage());
        news({ t: 'notice', text: `${n} class list${n === 1 ? '' : 's'} brought in.` });
      } catch (e) { news({ t: 'notice', text: e instanceof SyntaxError ? 'That isn’t a PadLink class lists file.' : e.message }); }
    });
    input.click();
  }
  addEventListener('load', () => {
    const add = document.querySelector('#suAddList');
    if (!add || document.querySelector('#suListsFile')) return;
    const row = document.createElement('div');
    row.id = 'suListsFile';
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:10px';
    const note = document.createElement('p');
    note.className = 'note';
    note.textContent = 'Class lists are kept in this browser on this computer. Save them as a file to keep them safe or move them to another computer; a Windows PC’s rosters.json (in %AppData%\\PadLink) opens here too.';
    for (const [text, fn] of [['Save class lists as a file', saveListsFile], ['Open a class lists file', openListsFile]]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-add';
      b.textContent = text;
      b.addEventListener('click', fn);
      row.appendChild(b);
    }
    add.after(note, row);
  });

  window.PadLinkClassHost = { showPick, timer, rosters, classMessage, news, tone, chime };
})();
