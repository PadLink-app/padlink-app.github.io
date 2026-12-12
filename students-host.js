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
// team boards are cards on the grid. The wall and hands come in later steps; the panel hides them until then. Loaded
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

  let statusTimer = 0;
  const cls = PadCore.Students.StudentClass({
    randomInt, randomKey, off: Array.isArray(offSaved) ? offSaved : [], keepDrawing: store.get('studentsKeepDraw') === '1',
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
  setInterval(() => { cls.lobbyTick(); cls.polls.tick(); }, 1000);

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
    if (listed && host) host.unlistCode(listed);
    listed = '';
    listState = '';
  }
  addEventListener('pagehide', () => { if (cls.isOpen) unlist(); });
  // The class lives in this tab: closing or reloading it with students in asks first (their boards would be lost).
  addEventListener('beforeunload', (e) => { if (cls.isOpen && cls.status().inClass > 0) { e.preventDefault(); e.returnValue = ''; } });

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
  // What the whiteboard prepared: the page's poll (Class tools offers to start it) and every page's polls.
  let pagePoll = null, boardPolls = null, boardResume = null;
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
    s.pagePoll = pagePoll;
    s.boardPolls = boardPolls;
    s.boardResume = boardResume;
    s.boardWalls = boardWalls; // the class walls in this board (Class tools lists them)
    s.handPcChime = store.get('handPcChime') !== '0';
    s.grid = 'teacher.html?k=' + GRID_KEY; // See their boards (here in a frame; on the iPad, Go's own copy of the page)
    for (const p of s.people) p.remote = false; // (everyone joins over the internet here: no label needed)
    return s;
  }
  function news() {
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
    if (!roster) return { t: 'notice', text: 'Choose a class list first (add one in Class tools → Setup → Class lists).' };
    if (roster.kind && roster.kind !== 'class') return { t: 'notice', text: `“${roster.name}” is a list for the picker, not a class. Make it a class in Setup → Other lists to open it.` };
    if (!roster.students.length) return { t: 'notice', text: 'That class list has no names yet.' };
    unlist();
    if (typeof m.blank === 'boolean') store.set('studentsStartBlank', m.blank ? '1' : '0'); // (kept for next time)
    cls.open(roster.name, roster.students, roster.id, store.get('studentsStartBlank') === '1', roster.seats || null);
    cls.showJoin(true);
    try { await startHosting(); } catch (e) {
      console.warn('PadLink: students can’t connect', e);
      return { t: 'notice', text: 'Students can’t connect from this browser right now. Check the internet connection, then open the class again.' };
    }
    showJoin();
    listCode();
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

  function pollMessage(m, by) {
    const p = cls.polls;
    const sound = () => { if (typeof m.pcSound === 'boolean') pollPcSound = m.pcSound; };
    switch (m.t) {
      case 'pollStart': {
        sound();
        const problem = p.start({
          kind: m.kind, count: m.count, seconds: m.seconds, question: m.question, answers: m.answers, correct: m.correct, answer: m.answer,
          shuffle: m.shuffle === true, board: m.board !== false, page: m.page, pageQ: m.pageQ, background: m.background === true, qid: m.qid,
        });
        if (problem) reply({ t: 'notice', text: problem }, by);
        return;
      }
      case 'pollClose': p.close(); return;
      case 'pollTime': sound(); p.addTime(Number.isInteger(m.seconds) ? m.seconds : 30); return;
      case 'pollShow': p.showResults(m.on === true); return;
      case 'pollEnd': p.end(); return;
      case 'pollCorrect': p.setCorrect(Number.isInteger(m.choice) ? m.choice : -1); return;
      case 'pollReveal': p.reveal(m.on === true); return;
      case 'pollOnBoard': p.setOnBoard(m.on === true); return;
      case 'pollStar':
        if (Number.isInteger(m.choice) && !p.star(m.choice, m.on !== false)) reply({ t: 'notice', text: 'Up to 4 answers can be starred: tap a starred one to take it off.' }, by);
        return;
      case 'pollHide': if (Number.isInteger(m.choice)) p.hideAnswer(m.choice, m.on !== false); return;
      case 'pollSpot': p.spot(Array.isArray(m.choices) ? m.choices.slice(0, 20) : [], m.named === true); return;
      case 'pollShowAnswers': {
        const keys = Array.isArray(m.keys) ? m.keys.filter((k) => typeof k === 'string') : [];
        p.showAnswers(Number.isInteger(m.id) ? m.id : 0, m.all === true ? null : keys, m.named === true);
        return;
      }
      case 'studentsCompareStop': p.showAnswers(0, [], false); cls.compare([], false); return; // drawings or boards
      case 'pollBg': { const bg = Number.isInteger(m.id) ? p.backgroundOf(m.id) : null; if (bg) reply(bg, by); return; }
      case 'lessonShow': p.showLesson(m.on === true, m.answers === true, Number.isInteger(m.only) ? m.only : 0); return;
      case 'resultsScroll':
        if (typeof m.pos === 'number' && Number.isFinite(m.pos)) bh.deliver({ type: 'resultsScroll', pos: Math.min(1, Math.max(0, m.pos)) });
        else if (m.dir === -1 || m.dir === 0 || m.dir === 1) bh.deliver({ type: 'resultsScroll', dir: m.dir });
        return;
      case 'pollExport': reply({ t: 'notice', text: exportPolls(m.names !== false) }, by); return;
      case 'pollReport': { // the report, as on Windows; here the browser's print window saves it as a PDF
        const logo = new URL('brand-symbol.png', location.href).href;
        const qids = (Array.isArray(boardPolls) ? boardPolls : []).map((q) => q && q.qid).filter((q) => typeof q === 'string');
        const r = m.allDays === true ? cls.allDaysReport(qids, m.names !== false, logo) : cls.polls.reportHtml(m.names !== false, cls.className, logo);
        if (!r) { reply({ t: 'notice', text: m.allDays === true ? 'No poll results kept for this class on this board’s questions yet.' : 'No poll has closed with answers yet.' }, by); return; }
        printPage(r.html);
        reply({ t: 'notice', text: `The poll report (${r.count} poll${r.count === 1 ? '' : 's'}) is in the print window on this computer: choose Save as PDF.` }, by);
        return;
      }
      case 'pollHistoryClear': { // forget this class's kept poll results
        const n = cls.clearKept();
        reply({ t: 'notice', text: n === 0 ? 'No poll results were kept for this class.' : `Cleared ${n} kept poll result${n === 1 ? '' : 's'} for ${cls.className}.` }, by);
        news();
        return;
      }
      // The whiteboard's prepared polls (Class tools lists them, and starts or edits them on the whiteboard)
      case 'pagePoll': pagePoll = m.poll && typeof m.poll === 'object' && JSON.stringify(m.poll).length <= 16000 ? m.poll : null; news(); return;
      case 'boardPolls': boardPolls = Array.isArray(m.list) && JSON.stringify(m.list).length <= 200000 ? m.list : null; news(); return;
      case 'boardResume': boardResume = m.resume && typeof m.resume === 'object' ? m.resume : null; news(); return;
      case 'boardPollGo': if (Number.isInteger(m.page) && m.page >= 0 && m.page < 10000) bh.deliver({ type: 'goPage', page: m.page }); return;
      case 'boardPollSave': {
        if (!m.poll || typeof m.poll !== 'object') return;
        if (JSON.stringify(m.poll).length > 16000) { reply({ t: 'notice', text: 'That poll is too long to save.' }, by); return; }
        const page = Number.isInteger(m.page) && m.page >= -1 && m.page < 10000 ? m.page : -1;
        const pageQ = Number.isInteger(m.pageQ) && m.pageQ >= -1 && m.pageQ < 20 ? m.pageQ : -1;
        bh.deliver({ type: 'pollSave', page, pageQ, poll: m.poll });
        return;
      }
      case 'pcSet':
        if (m.key === 'pollShuffle' && typeof m.value === 'boolean') { store.set('pollShuffle', m.value ? '1' : '0'); news(); }
        return;
      default: return;
    }
  }
  const POLL_MESSAGES = new Set(['pollStart', 'pollClose', 'pollTime', 'pollShow', 'pollEnd', 'pollCorrect', 'pollReveal', 'pollOnBoard', 'pollStar',
    'pollHide', 'pollSpot', 'pollShowAnswers', 'studentsCompareStop', 'pollBg', 'lessonShow', 'resultsScroll', 'pollExport', 'pollReport',
    'pollHistoryClear', 'pagePoll', 'boardPolls', 'boardResume', 'boardPollGo', 'boardPollSave']);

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

  function studentsMessage(m, by) {
    switch (m.t) {
      case 'studentsOpen': openClass(m).then((r) => { if (r) ch.news(r); }); return;
      case 'studentsClose': unlist(); cls.close(); return;
      case 'studentsJoin': cls.showJoin(m.on === true); showJoin(); return;
      case 'studentsApprove': if (typeof m.key === 'string') cls.approve(m.key); return;
      case 'studentsLetIn': cls.approveAll(); return;
      case 'studentsRemove': if (typeof m.key === 'string') cls.remove(m.key); return;
      case 'studentsAllow': {
        if (typeof m.key !== 'string' || typeof m.on !== 'boolean') return;
        const off = cls.allow(m.key, m.on);
        if (off) store.set('studentToolsOff', JSON.stringify(off));
        return;
      }
      case 'lobbyPcChime': store.set('lobbyPcChime', m.on === true ? '1' : '0'); news(); return;
      case 'studentsEyes': cls.setEyesUp(m.on === true); return; // Eyes up: every screen covered (or not)
      // The pace (Pages and pace): You lead (watching, or Let them draw) or Their own pace, on the pages chosen.
      case 'studentsFollow': cls.setDrawing(m.on !== true); return; // (before 0.58: Follow me)
      case 'studentsDraw': cls.setDrawing(m.on === true); return;
      case 'studentsPace': cls.setPace(m.own === true); return;
      case 'studentsRange': cls.setRange(Number.isInteger(m.from) ? m.from : 0, Number.isInteger(m.to) ? m.to : 0); return;
      case 'studentsKeepDraw': store.set('studentsKeepDraw', m.on === true ? '1' : '0'); cls.setKeepDrawing(m.on === true); return;
      case 'studentsLessonAll': cls.useLessonPages(); return;
      case 'studentsSend': // Send my page: the whiteboard sends the page it's on (forStudents, below); team: one team only
        if (!cls.isOpen) { ch.news({ t: 'notice', text: 'Open the class first.' }); return; }
        cls.sendToTeam = Number.isInteger(m.team) ? m.team : 0;
        bh.deliver({ type: 'sendPage' });
        return;
      case 'students': reply(status(by === 'pad'), by); showJoin(); return;
      default: reply(status(by === 'pad'), by); // the tools that come in later steps: how the class stands, unchanged
    }
  }

  /** The class wall (as PadServer.Students.cs): Make puts one on the whiteboard's page (a note for each name), and
   *  the teacher switches writing and names on or off, hides or clears a note; the whiteboard says what's on its page. */
  let boardWalls = null;
  let wallReq = 0, wallAsked = null; // the wall report asked for, until the whiteboard sends the walls
  function wallMessage(m, by) {
    switch (m.t) {
      case 'pageWall': cls.setWall(m.wall && typeof m.wall === 'object' && JSON.stringify(m.wall).length < 400000 ? m.wall : null); news(); return;
      case 'boardWalls': boardWalls = Array.isArray(m.list) && m.list.length && JSON.stringify(m.list).length < 100000 ? m.list : null; news(); return;
      case 'wallReport': { // the whiteboard draws each wall and gives its notes (wallData, below); then the print window
        const ids = (Array.isArray(m.ids) ? m.ids : []).filter((x) => typeof x === 'string').slice(0, 12);
        if (!ids.length) return;
        const req = ++wallReq;
        wallAsked = { req, names: m.names !== false, by };
        bh.deliver({ type: 'wall', cmd: 'report', req, ids });
        return;
      }
      case 'wallData': {
        const a = wallAsked;
        if (!a || m.req !== a.req) return;
        wallAsked = null;
        const html = PadCore.WallReport.wallReportHtml(m.walls, a.names, new URL('brand-symbol.png', location.href).href, cls.className, PadCore.Polls.ReportCss);
        if (!html) { reply({ t: 'notice', text: 'That wall isn’t on the whiteboard any more.' }, a.by); return; }
        printPage(html);
        reply({ t: 'notice', text: 'The class wall’s report is in the print window on this computer: choose Save as PDF.' }, a.by);
        return;
      }
      case 'wall': {
        const cmd = typeof m.cmd === 'string' ? m.cmd : '';
        if (cmd === 'make') {
          if (!cls.isOpen) { reply({ t: 'notice', text: 'Open the class first: each student gets a note.' }, by); return; }
          const names = cls.wallNames();
          if (!names.length) { reply({ t: 'notice', text: 'No one is in the class yet.' }, by); return; }
          const id = 'w' + [...crypto.getRandomValues(new Uint8Array(5))].map((x) => x.toString(16).padStart(2, '0')).join('');
          const layout = m.layout === 'nw' || m.layout === 'lot' ? m.layout : 'grid';
          bh.deliver({ type: 'wall', cmd: 'make', id, names, cls: cls.className, layout });
          cls.setPace(false);   // You lead…
          cls.setDrawing(false); // …and the class watches the whiteboard (Follow me): the wall, live
          return;
        }
        if (!['writing', 'names', 'hide', 'clear'].includes(cmd) || !cls.wallId) return;
        const on = m.on === true;
        if (cmd === 'writing' && on) cls.setDrawing(false); // writing on the wall: they need to see it
        bh.deliver({ type: 'wall', cmd, wall: cls.wallId, note: typeof m.note === 'string' ? m.note : null, on });
        return;
      }
      default:
    }
  }
  const WALL_MESSAGES = new Set(['pageWall', 'boardWalls', 'wallReport', 'wallData', 'wall']);

  /** Raise hand: the teacher lowers one hand (key) or all; switches one student's button off or on; this computer's chime. */
  function handMessage(m) {
    switch (m.t) {
      case 'handLower': cls.lowerHand(typeof m.key === 'string' ? m.key : null); return;
      case 'handAllow': if (typeof m.key === 'string') cls.allowHand(m.key, m.on === true); return;
      case 'handPcChime': store.set('handPcChime', m.on === true ? '1' : '0'); news(); return;
      default:
    }
  }
  const HAND_MESSAGES = new Set(['handLower', 'handAllow', 'handPcChime']);

  /** Teams: made the chosen way, moved, swapped, shown on the whiteboard, cleared; team boards on or off. */
  function teamsMessage(m, by) {
    const problem = (text) => { if (text) reply({ t: 'notice', text }, by); };
    switch (m.t) {
      case 'teamsMake': problem(cls.makeTeams(typeof m.how === 'string' ? m.how : 'random', m.apart === true)); return;
      case 'teamsMove': if (typeof m.name === 'string' && Number.isInteger(m.team)) cls.moveToTeam(m.name, m.team); return;
      case 'teamsSwap': if (typeof m.a === 'string' && typeof m.b === 'string') cls.swapSeats(m.a, m.b); return;
      case 'teamsShow': cls.showTeams(m.on === true); return;
      case 'teamsClear': cls.clearTeams(); return;
      case 'teamBoards': problem(cls.setTeamBoards(m.on === true)); return;
      default: reply(status(by === 'pad'), by); // the tools that come in later steps: how the class stands, unchanged
    }
  }

  // Class tools' messages, from this board's panel and from the iPad (ipad-host.js calls PadLinkClassHost.classMessage):
  // the students' ones here, the rest to class-host.js as before.
  const classMessage = ch.classMessage;
  ch.classMessage = (m, by) => {
    if (POLL_MESSAGES.has(m.t) || (m.t === 'pcSet' && m.key === 'pollShuffle')) { pollMessage(m, by); return; }
    if (/^students/.test(m.t) || m.t === 'lobbyPcChime') { studentsMessage(m, by); return; }
    if (/^teams[A-Z]/.test(m.t) || m.t === 'teamBoards') { teamsMessage(m, by); return; }
    if (WALL_MESSAGES.has(m.t)) { wallMessage(m, by); return; }
    if (HAND_MESSAGES.has(m.t)) { handMessage(m); return; }
    classMessage(m, by);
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
    // The whiteboard's copy of itself: for students following (and for the iPad, as before).
    if (msg.type === 'mirror' && msg.msg) cls.fromBoard(msg.msg);
    switch (msg.type) {
      case 'lessonPages': cls.lessonPages(msg.pages, msg.keys, msg.go, msg.all); return true;
      case 'lessonAt': cls.teacherAt(typeof msg.key === 'string' ? msg.key : null, msg.hidden === true); return true;
      case 'lessonHide': cls.lessonHide(typeof msg.key === 'string' ? msg.key : null, msg.hidden === true); return true;
      case 'lessonChanged': cls.lessonChanged(); return true;
      case 'stopShowing': cls.show(null, null, false); return true; // the whiteboard's Stop showing
      case 'pollBg': // the page a draw poll asked for: kept with the poll and sent to every student
        if (msg.page && typeof msg.page === 'object') cls.polls.setBackground(msg.page, msg.images, PadCore.Students.MaxSentPageBytes);
        return true;
      case 'forStudents': {
        const r = cls.sendPage(msg.page, msg.images && typeof msg.images === 'object' ? msg.images : {});
        bh.deliver({ type: 'status', text: r.problem || `${r.sent === 1 ? 'Sent to 1 student.' : `Sent to ${r.sent} students.`} Students who join later get it too.` });
        return true;
      }
      default: return before ? before(msg) : false;
    }
  };

  kept.ready.then(() => news()); // (what this class was asked on earlier days: the whiteboard's next question)
  window.PadLinkStudentsHost = { cls, status, kept, longLink: () => longLink(cls.code), gridSocket, localGrid };
})();
