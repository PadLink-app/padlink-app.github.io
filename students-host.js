// PadLink in the browser on a computer: students join the class here, as they do with PadLink on a Windows PC over
// Remote mode. The teacher opens the class with a class list (Class tools → Open the class); this page then:
//   - keeps a students' room of its own on PadLink's signaling server (rtc-host.js, opts.students), signed with this
//     computer's key, so a student's page knows it reached this computer and nobody else;
//   - lists the class code there, so students type it at getpadlink.com/student (the join screen's QR code carries the
//     whole link, so scanning it works even when the code can't be listed);
//   - answers each student's /student/ws connection with the shared joining rules (wwwroot/core/students.js, the same as
//     the Windows app's StudentClass): their name, waiting to be let in, and their own board, kept in this tab for the
//     lesson only (closing the class, or this tab, forgets every board);
//   - tells the Class tools panel (here and on the iPad) how the class stands, and chimes when someone starts waiting.
// The teacher's board reaches students too (as MainForm.cs wires it on Windows): the whiteboard's copy of itself (its
// "mirror" posts) feeds Follow me, its lessonPages / lessonAt / lessonHide / lessonChanged posts feed the pace, and the
// class asks it back (follow, lessonSend, lessonLive, sendPage). Polls (wwwroot/core/polls.js, as the Windows app's
// StudentClass.Poll.cs): Class tools starts and runs them, the whiteboard shows them (its status leaves out an open
// poll's answers: the class can see it), a draw poll asks the whiteboard for its page (pollBgSend → pollBg), drawings
// go side by side on it (compareBoards), and Export as CSV downloads the lesson's polls here. The teacher's grid
// (teacher.html, as the PC serves it: StudentClass.Grid.cs) opens over this board in a frame, talking to this page
// directly (grid-host.js, localGrid), and on the paired iPad over its link (ipad-host.js passes its /teacher/ws
// connections here); a board on show or boards side by side go to the whiteboard. Teams (StudentClass.Teams.cs and
// .TeamBoards.cs, with the class list's home teams and seats): made, moved, swapped and shown on the whiteboard here,
// team boards are cards on the grid. The class wall, Raise hand and Eyes up too (every Class tools message goes to the
// shared wwwroot/core/classtools.js). The class is kept on this device while it's open (a reload picks it up), and the
// screen stays on (Wake Lock). Loaded
// after class-host.js and ipad-host.js.
(() => {
  'use strict';
  const bh = window.PadLinkBoardHost, ch = window.PadLinkClassHost;
  if (!window.PADLINK_DESK || !bh || !ch || !window.PadLinkRtcHost || !window.PadLinkQr || !PadCore.Students) return;
  window.PADLINK_STUDENTS_JOIN = true; // class.js and the iPad: show Open the class

  const SITE = 'https://padlink-app.github.io/student/';
  const SHORT = 'getpadlink.com/student';
  const MAX_MESSAGE = 32 << 20;      // a board saved with its pictures
  const MAX_NEWCOMER = 64 << 10;     // before being let in there's only a code and a name to send
  const LIST_AGAIN = 30 * 60000;     // the code is listed again while the class is open (it expires by itself after 12 h)
  const store = {
    get(k) { try { return localStorage.getItem('padlink-host.' + k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem('padlink-host.' + k, v); } catch { /* private mode */ } },
  };
  const randomInt = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
  const randomKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const testSignal = () => { try { return /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? localStorage.getItem('padlink.testSignal') : null; } catch { return null; } };
  let offSaved = [];
  let pollPcSound = true; // the timer's chime switch also does a poll's time up (as on Windows)
  try { offSaved = JSON.parse(store.get('studentToolsOff') || '[]'); } catch { /* none */ }

  /**
   * Each class's answers to the board's prepared questions, kept in this browser from lesson to lesson (as the Windows
   * app's KeptPolls.cs keeps them on the PC), by class list, until the teacher clears them: IndexedDB padlink-host-kept,
   * one record per class {id, name, polls: [...]}, read once when the page opens and kept in memory.
   */
  const kept = (() => {
    const MaxPolls = 2000;
    const classes = new Map(); // class list id → {id, name, polls}
    let db = null;
    const ready = new Promise((resolve) => {
      try {
        const req = indexedDB.open('padlink-host-kept', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('classes', { keyPath: 'id' });
        req.onsuccess = () => {
          db = req.result;
          const all = db.transaction('classes').objectStore('classes').getAll();
          all.onsuccess = () => { for (const c of all.result || []) if (c && typeof c.id === 'string' && Array.isArray(c.polls)) classes.set(c.id, c); resolve(); };
          all.onerror = () => resolve();
        };
        req.onerror = () => resolve();
      } catch { resolve(); }
    });
    const save = (c) => { try { if (db) db.transaction('classes', 'readwrite').objectStore('classes').put(c); } catch (e) { console.warn('Kept results: not saved', e); } };
    return {
      ready,
      keep(rec, id, name) {
        if (!rec || typeof id !== 'string' || typeof rec.sid !== 'string') return;
        let c = classes.get(id);
        if (!c) classes.set(id, c = { id, name: '', polls: [] });
        if (name) c.name = name;
        c.polls = c.polls.filter((p) => p.sid !== rec.sid);
        c.polls.push(rec);
        if (c.polls.length > MaxPolls) c.polls.splice(0, c.polls.length - MaxPolls);
        save(c);
      },
      of: (id) => (classes.get(id) || { polls: [] }).polls,
      clear(id) {
        const n = (classes.get(id) || { polls: [] }).polls.length;
        classes.delete(id);
        try { if (db) db.transaction('classes', 'readwrite').objectStore('classes').delete(id); } catch { /* gone anyway */ }
        return n;
      },
    };
  })();

  /**
   * Students' boards kept for next time (the rules: wwwroot/core/keptboards.js), in this browser only: the list (no names)
   * in localStorage, each class's boards in IndexedDB padlink-host-boards. Apart from the lessons (store.js): never in a
   * board's file, a backup, or anything sent. As safe as this device's own lock: a browser has no key of its own.
   */
  const boardsKept = (() => {
    const LIST = 'keptBoards';
    const db = new Promise((resolve) => {
      try {
        const req = indexedDB.open('padlink-host-boards', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('sets');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch { resolve(null); }
    });
    const index = () => { try { const i = JSON.parse(store.get(LIST)); if (i && Array.isArray(i.list)) return i; } catch { /* none */ } return { days: 14, list: [] }; };
    const remove = async (ids) => { const d = await db; try { if (d) { const s = d.transaction('sets', 'readwrite').objectStore('sets'); for (const id of ids) s.delete(id); } } catch { /* gone anyway */ } };
    // A set the list doesn't have (the page closed while it was saving) goes, an hour on (its id starts with when)
    db.then((d) => {
      if (!d) return;
      try {
        const r = d.transaction('sets').objectStore('sets').getAllKeys();
        r.onsuccess = () => { const has = index().list.map((m) => m.id), old = r.result.filter((id) => !has.includes(id) && Date.now() - parseInt(String(id).split('-')[0], 36) > 3600000); if (old.length) remove(old); };
      } catch { /* nothing kept */ }
    });
    return {
      index, remove,
      setIndex(i) { const t = JSON.stringify(i); store.set(LIST, t); return store.get(LIST) === t; },
      save(id, set, done) {
        db.then((d) => {
          const t = d.transaction('sets', 'readwrite');
          t.objectStore('sets').put(set, id);
          t.oncomplete = () => done(true);
          t.onerror = t.onabort = () => done(false);
        }).catch((e) => { console.warn('PadLink: the boards were not kept', e); done(false); });
      },
      load(id, done) {
        db.then((d) => {
          const r = d.transaction('sets').objectStore('sets').get(id);
          r.onsuccess = () => done(r.result || null);
          r.onerror = () => done(null);
        }).catch(() => done(null));
      },
      newId: () => Date.now().toString(36) + '-' + randomKey(),
    };
  })();

  let statusTimer = 0;
  const cls = PadCore.Students.StudentClass({
    randomInt, randomKey, off: Array.isArray(offSaved) ? offSaved : [], keepDrawing: store.get('studentsKeepDraw') === '1',
    selfCheck: store.get('studentsSelfCheck') !== '0', // their own pace: ✓ or the right answer as they lock in (on unless switched off)
    // The whiteboard is asked, as on Windows: its copy for students following, its pages, its live changes.
    follow: (on) => bh.deliver({ type: 'follow', on }),
    lessonWanted: (which, from, to) => bh.deliver({ type: 'lessonSend', which, from, to }),
    lessonLive: (on) => bh.deliver({ type: 'lessonLive', on }),
    timerNow: () => { const m = ch.timer.toMessage(false); return m && m.state && m.state !== 'idle' ? m : null; },
    // Many changes come together (a whole class let in): the panels hear once.
    changed: () => { if (!statusTimer) statusTimer = setTimeout(() => { statusTimer = 0; news(); }, 50); },
    lobbyChime: (why) => {
      ch.news({ t: 'lobbyChime', why });
      if (store.get('lobbyPcChime') !== '0') ch.tone(660, 0, 0.35), ch.tone(990, 0.18, 0.6);
    },
    // Polls: a draw poll on the whiteboard's page, drawings side by side on it, a poll's time up.
    pollWantBg: () => bh.deliver({ type: 'pollBgSend' }),
    pollShown: (cmd) => bh.deliver(cmd),
    pollTimeUp: () => { ch.news({ t: 'pollChime' }); if (pollPcSound) ch.chime(); },
    // The grid: a student's board on show, or boards side by side, on the whiteboard.
    gridShown: (cmd) => bh.deliver(cmd),
    // Teams: every team and seat over the whiteboard (or not).
    teamsShown: (cmd) => bh.deliver(cmd),
    // The class wall: the whiteboard adds notes, writes students' words and drawings on them, posts and removes them.
    wallCommand: (cmd) => bh.deliver(cmd),
    // Kept results: each answered prepared question, for this class list, from lesson to lesson (above).
    remember: (rec, id, name) => { kept.keep(rec, id, name); news(); },
    keptOf: (id) => kept.of(id),
    keptClear: (id) => kept.clear(id),
    // Raise hand: this decides when to chime (StudentClass.Hands.cs); the panels hear it, and this computer chimes.
    handChime: (why) => {
      ch.news({ t: 'handChime', why });
      if (store.get('handPcChime') !== '0') { ch.tone(880, 0, 0.3); ch.tone(1175, 0.15, 0.5); }
    },
  });
  setInterval(() => { cls.lobbyTick(); cls.polls.tick(); tools.tick(); }, 1000);

  // ---------- the students' room ----------
  let host = null, starting = null, listed = '', listState = '', listTimer = 0;
  function startHosting() {
    if (host) return Promise.resolve(host);
    if (!starting) {
      starting = PadLinkRtcHost.start({ http: async () => ({ status: 404 }), socket }, { students: true, ...(testSignal() ? { signal: testSignal() } : {}) })
        .then((h) => { host = h; return h; }, (e) => { starting = null; throw e; });
    }
    return starting;
  }

  /** The long link: the students' room and this computer's key in the fragment (never sent to a server). */
  function longLink(code) {
    if (!host) return null;
    const r = btoa(JSON.stringify(host.info)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `${SITE}?c=${code}#r=${r}`;
  }

  async function listCode() {
    clearTimeout(listTimer);
    if (!cls.isOpen || !host) return;
    const code = cls.code;
    listState = await host.listCode(code);
    if (code !== cls.code) return; // closed or opened again meanwhile
    listed = listState === 'ok' ? code : '';
    showJoin();
    listTimer = setTimeout(listCode, listState === 'ok' ? LIST_AGAIN : 60000);
  }
  function unlist() {
    clearTimeout(listTimer);
    clearTimeout(closedTimer);
    if (listed && host) host.unlistCode(listed);
    listed = '';
    listState = '';
    closedCode = '';
  }
  // A closed class's code stays listed for a while: a student's page that was reconnecting when the teacher closed
  // the class (a phone asleep, or the teacher away on the boards list) still finds this computer, and is told the
  // class has finished (students.js answers 'closed'). Unlisted at once, it said "Still trying…" forever.
  const CLOSED_LISTED = 10 * 60 * 1000;
  let closedCode = '', closedTimer = 0;
  function keepClosedListed() {
    const code = listed;
    clearTimeout(listTimer);
    if (!code || !host) { unlist(); return; }
    closedCode = code; // (the listing itself lasts 12 h: it only needs taking away later)
    closedTimer = setTimeout(() => { if (closedCode === code && !cls.isOpen) unlist(); }, CLOSED_LISTED);
  }
  addEventListener('pagehide', () => { if (cls.isOpen || closedCode) unlist(); });
  // Closing or reloading the tab with students in asks first: the class is kept on this device and comes back when
  // PadLink Go opens again (pickUpClass, below), but students are cut off until then.
  let leaveAsked = false; // (the teacher already chose, in beforeLeave)
  addEventListener('beforeunload', (e) => { if (!leaveAsked && cls.isOpen && cls.status().inClass > 0) { e.preventDefault(); e.returnValue = ''; } });

  /** One student's connection (their join page, or their board page). */
  function socket(sock) {
    if (sock.path !== '/student/ws') { sock.close(); return; }
    const link = { send: (text) => sock.send(text), close: () => sock.close(), remote: true };
    const conn = cls.connection(link);
    sock.onmessage = (data) => {
      if (typeof data !== 'string') return;
      if (data.length > (conn.student && conn.student.approved ? MAX_MESSAGE : MAX_NEWCOMER)) {
        if (conn.student && conn.student.approved) sock.send('{"t":"error","why":"full-board"}');
        return;
      }
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      const reply = conn.handle(msg);
      if (reply != null) sock.send(reply);
    };
    sock.onclose = () => conn.gone();
  }

  // ---------- the teacher's grid ----------
  const GRID_KEY = randomKey(); // (in the grid's address: only this board and the paired iPad are given it)
  const MAX_GRID = 2 << 20;     // the teacher's marks: a stroke, a text box, a group
  /** A grid connected ({path, send(text), close(), then onmessage(text) and onclose()}): rtc-host.js's sockets, or localGrid. */
  function gridSocket(sock) {
    const q = new URLSearchParams(sock.path.split('?')[1] || '');
    if (sock.path.split('?')[0] !== '/teacher/ws' || q.get('k') !== GRID_KEY) { sock.close(); return; }
    const view = cls.grid({ send: (text) => sock.send(text), close: () => sock.close() });
    sock.onmessage = (data) => {
      if (typeof data !== 'string' || data.length > MAX_GRID) return;
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      view.handle(msg);
    };
    sock.onclose = () => view.gone();
  }
  /**
   * The grid in a frame over this board (grid-host.js): a stand-in WebSocket for teacher.js, talking to this page
   * directly. Messages go one way at a time, after the current one (as a real socket's would).
   */
  function localGrid(path) {
    const ws = { readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null };
    const side = { path, onmessage: null, onclose: null };
    const end = (tell) => {
      if (ws.readyState === 3) return;
      ws.readyState = 3;
      if (side.onclose) side.onclose();
      if (tell && ws.onclose) try { ws.onclose({ code: 1000 }); } catch { /* the frame is gone */ }
    };
    side.send = (text) => {
      if (ws.readyState !== 1) return;
      Promise.resolve().then(() => { if (ws.readyState === 1 && ws.onmessage) try { ws.onmessage({ data: text }); } catch { end(false); } });
    };
    side.close = () => setTimeout(() => end(true));
    ws.send = (text) => {
      if (ws.readyState !== 1) return;
      const t = String(text);
      Promise.resolve().then(() => { if (ws.readyState === 1 && side.onmessage) side.onmessage(t); });
    };
    ws.close = () => end(false);
    setTimeout(() => {
      if (ws.readyState !== 0) return;
      ws.readyState = 1;
      try { if (ws.onopen) ws.onopen({}); } catch { /* the frame's problem */ }
      gridSocket(side);
    });
    return ws;
  }

  // ---------- the Class tools panel (here and on the iPad), and the join code on the board ----------
  // What the whiteboard prepared (the page's poll, every page's polls, where the class left off, its walls) is kept by
  // the shared Class tools (wwwroot/core/classtools.js: tools.board, below).
  /** notes: for the teacher's own screens (the iPad); the whiteboard, which the class can see, gets less of a poll. */
  function status(notes = true) {
    const s = cls.status(notes);
    s.remote = true;
    s.viaNetwork = false;
    s.lobbyPcChime = store.get('lobbyPcChime') !== '0';
    s.joinAddress = listed ? SHORT : longLink(cls.code);
    s.joinCorner = false;
    s.startBlankPref = store.get('studentsStartBlank') === '1'; // what the next class starts with
    s.pollShuffle = store.get('pollShuffle') === '1'; // (new polls start shuffled or not)
    s.pagePoll = tools.board.pagePoll;
    s.boardPolls = tools.board.boardPolls;
    s.boardResume = tools.board.boardResume;
    s.boardVocab = tools.board.boardVocab; // its word sets, and the flashcards on it now
    s.cardsNow = tools.board.cardsNow;
    s.keptBoards = tools.board.keptBoards; // students' boards kept for next time (how many, for which class and lesson)
    s.boardWalls = tools.board.boardWalls; // the class walls in this board (Class tools lists them)
    s.handPcChime = store.get('handPcChime') !== '0';
    s.grid = 'teacher.html?k=' + GRID_KEY; // See their boards (here in a frame; on the iPad, Go's own copy of the page)
    for (const p of s.people) p.remote = false; // (everyone joins over the internet here: no label needed)
    return s;
  }
  function news() {
    keepClass();
    cls.gridNews();
    bh.deliver(status(false));
    if (window.PadLinkIpadHost) window.PadLinkIpadHost.toPad(status(true));
    showJoin();
  }
  /** A reply for the one who asked: the whiteboard's panel, or the iPad. */
  function reply(msg, by) {
    if (by === 'pad') { if (window.PadLinkIpadHost) window.PadLinkIpadHost.toPad(msg); } else bh.deliver(msg);
  }

  let joinSent = '';
  function showJoin() {
    if (!cls.isOpen || !cls.joinShown) {
      if (joinSent !== 'off') bh.deliver({ type: 'joinCode', on: false });
      joinSent = 'off';
      return;
    }
    const link = longLink(cls.code);
    const key = `${cls.code}|${cls.className}|${listed}|${listState}|${!!link}`;
    if (key === joinSent) return;
    joinSent = key;
    const code = cls.code;
    bh.deliver({
      type: 'joinCode', on: true, code: `${code.slice(0, 3)} ${code.slice(3)}`, className: cls.className,
      // The short address once the code is listed; until then (or if it can't be), the QR code and the long link.
      address: listed ? SHORT : listState && link ? 'the student link (Copy link)' : null, copy: link,
      qr: link ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(PadLinkQr.svg(link)) : null,
    });
  }

  async function openClass(m) {
    const id = typeof m.id === 'string' ? m.id : null;
    const roster = ch.rosters.list().find((r) => r.id === id);
    if (!roster) return 'Choose a class list first (add one in Class tools → Class settings → Class lists).';
    if (roster.kind && roster.kind !== 'class') return `“${roster.name}” is a list for the picker, not a class. Make it a class in Class settings → Other lists to open it.`;
    if (!roster.students.length) return 'That class list has no names yet.';
    unlist();
    if (typeof m.blank === 'boolean') store.set('studentsStartBlank', m.blank ? '1' : '0'); // (kept for next time)
    cls.open(roster.name, roster.students, roster.id, store.get('studentsStartBlank') === '1', roster.seats || null);
    cls.showJoin(true);
    try { await startHosting(); } catch (e) {
      console.warn('PadLink: students can’t connect', e);
      return 'Students can’t connect from this browser right now. Check the internet connection, then open the class again.';
    }
    showJoin();
    listCode();
    keepAwake();
    return null;
  }

  /** Export as CSV: the lesson's closed polls, downloaded on this computer (as Windows saves them on the PC). */
  function exportPolls(names) {
    const r = cls.polls.csv(names, cls.className);
    if (!r) return 'No poll results to export yet: close a poll first.';
    const d = new Date(), two = (n) => String(n).padStart(2, '0');
    const safe = (cls.className || 'Class').replace(/[\\/:*?"<>|]/g, '-').trim();
    const file = `${safe} polls ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}${names ? '' : ' (no names)'}.csv`;
    const url = URL.createObjectURL(new Blob(['\ufeff' + r.text], { type: 'text/csv' })); // (a BOM: Excel reads the dashes and accents)
    const a = document.createElement('a');
    a.href = url;
    a.download = file;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return `Saved ${r.count} poll${r.count === 1 ? '' : 's'} to this computer’s Downloads: ${file}`;
  }

  /** A report page in the browser's print window (Save as PDF there), from a frame of its own. */
  function printPage(html) {
    const old = document.getElementById('reportPrint');
    if (old) old.remove();
    const f = document.createElement('iframe');
    f.id = 'reportPrint';
    f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
    f.addEventListener('load', () => {
      setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { console.warn('Report: could not print', e); } }, 300);
    }, { once: true });
    f.srcdoc = html;
    document.body.appendChild(f);
  }

  // Class tools' student messages and the whiteboard's posts about the class: the shared rules (classtools.js), the
  // same as the Windows app's; this page gives them the whiteboard, the panels, its settings and its files.
  let wallReq = 0, wallAsked = null; // the wall report asked for, until the whiteboard sends the walls
  const tools = PadCore.ClassTools.create(cls, {
    deliver: (cmd) => bh.deliver(cmd),
    reply,
    news,
    get: (key) => store.get(key) === '1',
    set: (key, v) => store.set(key, Array.isArray(v) ? JSON.stringify(v) : v ? '1' : '0'),
    pollSound: (on) => { pollPcSound = on; },
    open: (m) => openClass(m),
    closing: () => { keepClosedListed(); forgetClass(); letSleep(); },
    joinChanged: () => showJoin(),
    sendPage: () => { bh.deliver({ type: 'sendPage' }); return null; }, // the whiteboard sends the page it's on (forStudents)
    exportPolls: (names) => exportPolls(names),
    pollReport(m, by) { // the report, as on Windows; here the browser's print window saves it as a PDF
      const logo = new URL('brand-symbol.png', location.href).href;
      const qids = (Array.isArray(tools.board.boardPolls) ? tools.board.boardPolls : []).map((q) => q && q.qid).filter((q) => typeof q === 'string');
      const r = m.allDays === true ? cls.allDaysReport(qids, m.names !== false, logo) : cls.polls.reportHtml(m.names !== false, cls.className, logo);
      const walls = m.allDays === true ? [] : cls.lessonWallIds();
      if (!r && !walls.length) { reply({ t: 'notice', text: m.allDays === true ? 'No poll results kept for this class on this board’s questions yet.' : 'No poll has closed with answers yet.' }, by); return; }
      if (walls.length) { // this lesson's class walls go in too (the whiteboard has them): polls first, then the walls
        const req = ++wallReq;
        wallAsked = { req, names: m.names !== false, by, poll: r || { html: null, count: 0 } };
        bh.deliver({ type: 'wall', cmd: 'report', req, ids: walls.slice(0, 12) });
        return;
      }
      printPage(r.html);
      reply({ t: 'notice', text: `The poll report (${r.count} poll${r.count === 1 ? '' : 's'}) is in the print window on this computer: choose Save as PDF.` }, by);
    },
    wallReport(ids, names, by) { // the whiteboard draws each wall and gives its notes (wallData); then the print window
      const req = ++wallReq;
      wallAsked = { req, names, by };
      bh.deliver({ type: 'wall', cmd: 'report', req, ids });
    },
    wallData(m) {
      const a = wallAsked;
      if (!a || m.req !== a.req) return;
      wallAsked = null;
      if (a.poll) { // the lesson's report: its polls, then its walls (or the walls alone, if no poll closed)
        const extra = PadCore.WallReport.wallSectionHtml(m.walls, a.names);
        const logo = new URL('brand-symbol.png', location.href).href;
        const html = a.poll.html ? (extra ? a.poll.html.replace('</body>', extra + '</body>') : a.poll.html) : PadCore.WallReport.wallReportHtml(m.walls, a.names, logo, cls.className, PadCore.Polls.ReportCss);
        if (!html) { reply({ t: 'notice', text: 'No poll has closed with answers yet.' }, a.by); return; }
        printPage(html);
        const n = a.poll.count, w = Array.isArray(m.walls) ? m.walls.length : 0;
        reply({ t: 'notice', text: `The lesson’s report (${n} poll${n === 1 ? '' : 's'}${w ? `, ${w} class wall${w === 1 ? '' : 's'}` : ''}) is in the print window on this computer: choose Save as PDF.` }, a.by);
        return;
      }
      const html = PadCore.WallReport.wallReportHtml(m.walls, a.names, new URL('brand-symbol.png', location.href).href, cls.className, PadCore.Polls.ReportCss);
      if (!html) { reply({ t: 'notice', text: 'That wall isn’t on the whiteboard any more.' }, a.by); return; }
      printPage(html);
      reply({ t: 'notice', text: 'The class wall’s report is in the print window on this computer: choose Save as PDF.' }, a.by);
    },
    logo: () => new URL('brand-symbol.png', location.href).href,
    boardsReport(html, info) { // the class's boards: the print window here saves them as a PDF
      printPage(html);
      tools.boardsSaved(true, `${info.one ? `${info.one}’s board is` : 'The boards are'} in the print window on this computer: choose Save as PDF.`);
    },
    showPick(pick, style, ticking, eachOnce, by) { // a team picked: the same picker as names
      const ms = ch.showPick(pick, style, ticking);
      ch.news({ t: 'picked', name: pick.name, left: pick.left, total: pick.total, wrapped: pick.wrapped, eachOnce, teams: true, ms, by });
    },
    tell: (msg) => ch.news(msg),
    outToday: () => { const r = ch.rosters.toMessage().rosters.find((x) => x.id === cls.rosterId); return r ? r.out : []; },
    keptBoards: boardsKept,
    wallId: () => 'w' + [...crypto.getRandomValues(new Uint8Array(5))].map((x) => x.toString(16).padStart(2, '0')).join(''),
  });

  // Class tools' messages, from this board's panel and from the iPad (ipad-host.js calls PadLinkClassHost.classMessage):
  // the class's ones to the shared rules, how the class stands from here, the rest to class-host.js as before.
  const classMessage = ch.classMessage;
  const STUDENT_ASKS = /^(students|teams[A-Z]|teamBoards|centers|poll|hand|wall|lesson)/;
  ch.classMessage = (m, by) => {
    if (tools.message(m, by)) return;
    if (STUDENT_ASKS.test(m.t)) { reply(status(by === 'pad'), by); if (m.t === 'students') showJoin(); return; } // how the class stands
    classMessage(m, by);
    if (m.t === 'rosterDelete') tools.kept.classDeleted(String(m.id || '')); // (and its students' kept boards)
    // The class list edited while the class is open: who can join follows.
    if (cls.isOpen && (m.t === 'rosterSave' || m.t === 'rosterDelete')) {
      const r = ch.rosters.list().find((x) => x.id === cls.rosterId);
      if (r) cls.updateList(r.students, r.seats || null);
    }
  };
  // The class timer on every student's screen too.
  ch.onNews = (msg) => { if (msg && msg.t === 'timer') cls.toAll(msg); };

  const before = bh.onPost;
  bh.onPost = (msg) => {
    if (msg.type === 'class' && msg.msg && typeof msg.msg.t === 'string') { ch.classMessage(msg.msg, 'board'); return true; }
    // The whiteboard's copy of itself (mirror) goes on to the iPad too, as before.
    if (msg.type === 'mirror') { tools.boardPost(msg); return before ? before(msg) : false; }
    if (tools.boardPost(msg)) return true;
    return before ? before(msg) : false;
  };

  // ---------- the class kept on this device while it's open (step 6c) ----------
  // A reload, a crash, or iPadOS closing PadLink Go would otherwise lose every student's board: the class (who's in,
  // their boards, the code) is kept in this browser's storage (IndexedDB padlink-host-class) as it changes, and picked up
  // when the page opens again, with the same code, so students' pages reconnect by themselves. Forgotten when the class
  // closes, or after 12 hours.
  const KEEP_FOR = 12 * 3600000;
  const classDb = new Promise((resolve) => {
    try {
      const req = indexedDB.open('padlink-host-class', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('class');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
  let keptMark = '', keepTimer = 0;
  function keepClass() {
    if (!cls.isOpen || keepTimer) return;
    keepTimer = setTimeout(async () => {
      keepTimer = 0;
      const mark = cls.snapshotMark();
      if (!mark || mark === keptMark) return;
      const db = await classDb;
      if (!db || !cls.isOpen) return;
      try {
        db.transaction('class', 'readwrite').objectStore('class').put(cls.snapshot(), 'now');
        keptMark = mark;
      } catch (e) { console.warn('PadLink: the class was not kept on this device', e); }
    }, 2000);
  }
  async function forgetClass() {
    clearTimeout(keepTimer); keepTimer = 0; keptMark = '';
    const db = await classDb;
    try { if (db) db.transaction('class', 'readwrite').objectStore('class').delete('now'); } catch { /* gone anyway */ }
  }
  async function pickUpClass() {
    const db = await classDb;
    if (!db || cls.isOpen) return;
    const snap = await new Promise((resolve) => {
      try { const r = db.transaction('class').objectStore('class').get('now'); r.onsuccess = () => resolve(r.result || null); r.onerror = () => resolve(null); } catch { resolve(null); }
    });
    if (!snap) return;
    // (opened with boards from last time: the ones whose students haven't come yet are still waiting for them)
    const back = typeof snap.back === 'string' ? await new Promise((resolve) => tools.kept.use(snap.back, snap.rosterId, resolve)) : null;
    if (!(Date.now() - snap.at < KEEP_FOR) || cls.isOpen || !cls.restore(snap, back)) { if (!cls.isOpen) forgetClass(); return; }
    keptMark = cls.snapshotMark();
    try { await startHosting(); } catch (e) { console.warn('PadLink: students can’t connect', e); }
    showJoin();
    listCode();
    keepAwake();
    news();
    const n = snap.students.length;
    bh.deliver({ type: 'status', text: `Your class is back (${cls.className}, ${n} student${n === 1 ? '' : 's'}): their boards were kept on this device, and they reconnect by themselves.` });
  }

  // ---------- the screen kept on while a class is open (step 6b) ----------
  // A computer, a board's browser or an iPad running the class shouldn't sleep mid-lesson; where the browser allows it,
  // the screen stays on while a class is open. If the page was hidden (another app, the screen off), the class waited:
  // the teacher is told, and students' pages reconnect by themselves.
  let wake = null, hiddenAt = 0;
  async function keepAwake() {
    if (!cls.isOpen || wake || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
    try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { wake = null; }
  }
  function letSleep() { if (wake) { try { wake.release(); } catch { /* released */ } wake = null; } }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { if (cls.isOpen) hiddenAt = Date.now(); return; }
    keepAwake();
    if (cls.isOpen && !listed) listCode(); // (iPadOS may take the short address's listing down while it's away)
    const away = hiddenAt ? Math.round((Date.now() - hiddenAt) / 1000) : 0;
    hiddenAt = 0;
    if (cls.isOpen && away >= 10) {
      const t = away < 90 ? `${away} seconds` : `${Math.round(away / 60)} minutes`;
      bh.deliver({ type: 'status', text: `PadLink Go was in the background for ${t}: the class waited. Students’ pages reconnect by themselves.` });
    }
  });

  kept.ready.then(() => news()); // (what this class was asked on earlier days: the whiteboard's next question)
  pickUpClass();
  // ---------- leaving the board with a class open ----------
  // The boards list has no class: leaving the board would cut students off ("Reconnecting…" on their devices) until a
  // board opens again here and picks the class up. So it asks: close the class too (students are told it finished),
  // keep it for a board opened next, or stay.
  /** Before the board closes: resolves true to go on (the class closed or kept), false to stay. */
  function beforeLeave() {
    if (!cls.isOpen) return Promise.resolve(true);
    const st = cls.status(), now = status();
    const n = st.inClass, waiting = st.waiting, work = (st.withWork || 0) + ((st.back || {}).waiting || 0);
    const canKeep = !!(now.keptBoards && now.keptBoards.can && work);
    return new Promise((resolve) => {
      const back = document.createElement('div');
      back.className = 'leave-class-back';
      back.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:rgba(20,26,38,.45);font:15px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif';
      const box = document.createElement('div');
      box.setAttribute('role', 'alertdialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-labelledby', 'leaveClassTitle');
      box.style.cssText = 'box-sizing:border-box;width:min(420px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;background:#fff;color:#1d2433;border-radius:18px;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,.25)';
      const h = document.createElement('h2');
      h.id = 'leaveClassTitle';
      h.style.cssText = 'margin:0 0 8px;font-size:19px';
      h.textContent = `${cls.className || 'Your class'} is still open`;
      const p = document.createElement('p');
      p.style.cssText = 'margin:0 0 16px;color:#4a5468';
      p.textContent = n ? `${n} student${n === 1 ? ' is' : 's are'} in it.` : waiting ? `${waiting} student${waiting === 1 ? ' is' : 's are'} waiting to be let in.` : 'No students are in it yet.';
      const say = (text) => { p.setAttribute('role', 'alert'); p.textContent = text; };
      const col = document.createElement('div');
      col.style.cssText = 'display:grid;grid-auto-rows:max-content;gap:8px';
      const LOOK = { main: 'background:#2563eb;color:#fff', plain: 'background:#eef2ff;color:#1d4ed8', bad: 'background:#fdecec;color:#b3261e' };
      const gone = () => { back.remove(); removeEventListener('keydown', esc, true); };
      const btn = (label, sub, look, act) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.style.cssText = `height:auto;min-height:46px;padding:8px 14px;border:0;border-radius:12px;font:inherit;font-weight:700;cursor:pointer;${LOOK[look]}`;
        b.textContent = label;
        if (sub) { const s = document.createElement('small'); s.style.cssText = 'display:block;font-size:13px;font-weight:500'; s.textContent = sub; b.append(s); }
        b.addEventListener('click', () => act(b));
        return b;
      };
      const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); gone(); resolve(false); } };
      addEventListener('keydown', esc, true);
      // (leaving once students' devices have been sent "closed": everything queued on the connections has gone out)
      const leave = async () => {
        gone();
        leaveAsked = true;
        try { if (window.PadLinkRtcHost && window.PadLinkRtcHost.flushed) await window.PadLinkRtcHost.flushed(5000); } catch { /* gone */ }
        setTimeout(() => resolve(true), 1000); // (handed to the connection is not yet arrived)
      };
      const keep = canKeep ? btn('Keep boards and close the class', `For next time, on this computer only. Deleted ${new Date(now.keptBoards.until).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} if you don’t use them.`, 'main', () => {
        for (const b of col.children) b.disabled = true;
        say('Keeping the boards…');
        tools.message({ t: 'studentsClose', keep: true }, null);
        let tries = 0; // (closed once they're safely kept; still open: they couldn't be)
        const wait = setInterval(() => {
          if (!cls.isOpen) { clearInterval(wait); leave(); } else if (++tries > 100) {
            clearInterval(wait);
            for (const b of col.children) b.disabled = false;
            say('The boards couldn’t be kept, so the class is still open. Stay, and save them as a PDF.');
          }
        }, 100);
      }) : null;
      const close = btn(work ? 'Close and delete the boards' : 'Close the class', '', work ? 'bad' : 'main', () => { tools.message({ t: 'studentsClose', forget: true }, null); leave(); });
      const open = btn('Keep the class open', 'Students wait until you open a board here again.', 'plain', () => { gone(); leaveAsked = true; resolve(true); });
      const stay = btn('Stay on this board', '', 'plain', () => { gone(); resolve(false); });
      col.append(...[keep, close, open, stay].filter(Boolean));
      box.append(h, p, col);
      back.append(box);
      document.body.append(back);
      (keep || (work ? stay : close)).focus();
    });
  }

  window.PadLinkStudentsHost = { cls, tools, status, kept, longLink: () => longLink(cls.code), gridSocket, localGrid, beforeLeave };
})();
