// Students joining a class, in JavaScript: the same rules as the Windows app's Classroom/StudentClass.cs (and its
// Lobby part), for PadLink in a browser on a computer (go/students-host.js). The teacher opens the class with one of
// their class lists and a new 6-letter code; a student's page sends the code, gets the names, taps theirs and waits;
// the teacher lets them in (or not); their own whiteboard is kept here, in memory only, for the lesson: closing the
// class tells everyone and forgets every board. It speaks the student pages' messages unchanged (student.js,
// student-host.js): code → names, join → waiting / approved, resume → ready, load → board, save → saved, and errors
// with why: closed, code, name, taken, full, gone, declined, removed, full-board, slow.
// The teacher's board on students' Chromebooks too (StudentClass.Follow.cs and .Pacing.cs): Follow me (they watch the
// whiteboard live: the board's own copy of itself, mready/mimg/mpage/mlive/mlaser, kept here for students who arrive
// later), Send my page, and the lesson's pace: You lead (watching, or Let them draw on their copy of the teacher's page)
// or Their own pace (a copy of each page students can see, or only the pages chosen). The teacher's pictures are kept
// once for the class (refs), and links in what students save stay only if they're the teacher's.
// The teacher's grid (StudentClass.Grid.cs, .Show.cs, .Compare.cs): who's in with a picture of the page each is on,
// one board to look at closely (live), the teacher writing on it (marks re-sent until a save shows the board has them),
// who hasn't started, one board on show to the class, and 2 to 4 side by side (A, B, C, D) on the whiteboard.
// Teams (StudentClass.Teams.cs, .TeamBoards.cs, with wwwroot/core/teams.js): made from the class list's home teams or
// on the fly, moved and swapped, told to each student, shown on the whiteboard; team boards, one shared board per team
// (each student changes only their own marks), are cards on the grid like a student's board.
// Boards from last time (keptboards.js): a class opened with the boards it kept hands each student theirs when the teacher
// lets them in, and never before; one waiting on another device than last time is pointed out, and let in on its own.
// No browser or Node APIs here: the clock and the random numbers are given to it (node --test 'tests/core/*.test.js').
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const core = root.PadCore || {};
  const api = factory(node ? require('./polls.js') : core.Polls, node ? require('./teams.js') : core.Teams); // (both load first)
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PadCore = root.PadCore || {}).Students = api;
})(typeof self !== 'undefined' ? self : this, (Polls, Teams) => {
  'use strict';

  const MaxStudents = 60;
  const MaxBoardBytes = 24000000;       // one student's board, pictures included
  const MaxBadCodes = 20;               // wrong codes on one connection before it's ignored
  const MaxBadCodesAll = 100;           // and from everyone, per ten minutes (in a browser there's no address to tell apart)
  const BadCodeWindow = 10 * 60000;
  const LobbyGap = 10000;               // a few students starting to wait together share one chime
  const LobbyRemind = 60000;            // then a reminder while anyone is still waiting
  const CodeLetters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I to mix up
  const ToolKeys = ['shapes', 'text', 'math', 'notes', 'pictures', 'pages', 'move', 'clear', 'hand'];
  const MaxSentPageBytes = 24000000;    // a page sent to students, pictures included
  // The class wall (StudentClass.Wall.cs): what a note can hold, its colors, the parking lot's notes per student.
  const MaxWallText = 280, MaxWallStrokes = 150, MaxWallPoints = 1500, MaxWallInkChars = 60000, MaxWallNotes = 200, WallLotCap = 5;
  const MaxWallQuestion = 200, MaxWallHeading = 24;
  const WallInk = ['#1f2328', '#1971c2', '#e03131', '#2f9e44'];
  const MaxNoteLength = 80;             // a raised hand's few words
  const WallFills = ['#fff3a3', '#ffd6e7', '#d3eaff', '#d8f5c8', '#ffe0b8'];

  const J = (o) => JSON.stringify(o);
  const same = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'accent' }) === 0;
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  const cleanNames = (names) => {
    const out = [];
    for (const n of names || []) {
      const t = String(n).trim();
      if (t && !out.some((x) => same(x, t))) out.push(t);
    }
    return out;
  };

  /**
   * opts: now() → ms; randomInt(n) → 0..n-1 (crypto); randomKey() → a long random hex string (crypto);
   * changed() when anything the teacher sees changes; lobbyChime('waiting' | 'reminder'); off: tool keys switched off.
   * The whiteboard is asked (as the Windows app asks it): follow(on) (start or stop its copy for students),
   * lessonWanted(which, from, to) (send its pages: 'cur' or 'all'), lessonLive(on) (send the page it's on as it changes).
   * timerNow() → the class timer's message, or null (for a student arriving).
   * Polls (polls.js): pollWantBg() (a draw poll asks the whiteboard for its page), pollShown(cmd) (drawings side by
   * side: a compareBoards command for the whiteboard), pollTimeUp() (a poll's time ran out), pollDraft(key, text) and
   * pollDrawing(key, id, drawing, locked) (for the teacher's grid), remember(record) (a prepared question answered).
   * The grid: gridShown(cmd) (a board on show, or boards side by side: a showStudent / compareBoards / showScroll
   * command for the whiteboard). Grids connect with grid(link).
   * Teams: teamsShown(cmd) (every team on the whiteboard: a "teams" command, on or off).
   */
  function StudentClass(opts) {
    const o = opts || {};
    const now = o.now || (() => Date.now());
    const randomInt = o.randomInt;
    const randomKey = o.randomKey;
    if (!randomInt || !randomKey) throw new Error('StudentClass needs randomInt and randomKey');
    const changed = () => { if (o.changed) o.changed(); };

    const students = new Map(); // key → student
    let names = [], isOpen = false, code = '', className = '', rosterId = null, joinShown = false;
    let lobbyChimed = -Infinity, badCodes = [];
    const off = new Set((o.off || []).filter((k) => ToolKeys.includes(k)));
    const tell = (name, ...args) => { try { if (o[name]) o[name](...args); } catch { /* the board's problem, not the class's */ } };

    // Follow me: the whiteboard's copy of itself (pages by pid, items by id, pictures by id), for students arriving late.
    let following = false, copyPid = 0, copyLive = null, mirrorHidden = false;
    const copyImages = new Map(), copyPages = new Map();
    let sentPages = []; // Send my page: {sid, json}, for students who join later
    // The pace (StudentClass.Pacing.cs).
    let ownPace = false, drawing = false, startBlank = false, keepDrawing = !!o.keepDrawing, rangeFrom = 0, rangeTo = 0;
    const lesson = new Map(), lessonVer = new Map(); // key → {order, sid, body, json, live, images: Set}
    let teacherKey = null, teacherHidden = false, leadSrc = null, goOnce = false, liveSaid = false;
    // The teacher's pictures, kept once for the class (url → name, name → url), and the teacher's links.
    const sharedByUrl = new Map(), sharedByName = new Map(), teacherLinks = new Set();

    const send = (link, text) => { try { if (link) link.send(text); } catch { /* gone */ } };
    const shut = (link) => { try { if (link) link.close(); } catch { /* gone */ } };

    // Polls (StudentClass.Poll.cs): the lesson's polls, for the students let in.
    const book = Polls.PollBook({
      now, session: randomKey().slice(0, 10), isOpen: () => isOpen, selfCheck: o.selfCheck !== false,
      student: (key) => students.get(key),
      approved: () => [...students.values()].filter((s) => s.approved).sort(byName),
      followers: () => followers(),
      send: (s, text) => send(s.link, text),
      changed,
      wantBg: () => tell('pollWantBg'),
      shown: (cmd) => tell('pollShown', cmd),
      timeUp: () => tell('pollTimeUp'),
      remember: (rec) => tell('remember', rec, rosterId, className),
      seats: () => {
        const at = new Map();
        for (const t of teams || []) for (const m of t.members) for (const s of students.values()) if (s.approved && same(s.name, m.name)) at.set(s.key, t.no);
        return at;
      },
      otherCovered: () => compareKeys.length > 0,
      clearShown: (compareToo) => { if (compareToo) compareKeys = []; else show(null, null, false); },
      pollChanged: () => { if (compareKeys.length) tell('gridShown', compareJson()); },
      answerChanged: (key) => compareMayHaveChanged(key),
    });

    // Kept results (StudentClass.History.cs): the host keeps each class's answered prepared questions from lesson to
    // lesson (option remember, above) and gives them back (keptOf(rosterId): oldest first); keptClear(rosterId) forgets.
    const keptNow = () => { if (rosterId == null || !o.keptOf) return []; try { const k = o.keptOf(rosterId); return Array.isArray(k) ? k : []; } catch { return []; } };
    /** The report of every day this class answered the board's questions (boardQids in its order), or null. */
    function allDaysReport(boardQids, names, logo) { return rosterId == null ? null : book.allDaysReportHtml(boardQids, keptNow(), names, className, logo); }
    /** Forget this class's kept results (this lesson's polls stay until it ends, not kept again). How many there were. */
    function clearKept() {
      let n = 0;
      if (rosterId != null && o.keptClear) { try { n = o.keptClear(rosterId) || 0; } catch { n = 0; } }
      book.forgetQids();
      return n;
    }

    // The teacher's grid: its connections, and what's on show to the class.
    const views = new Set(); // {link, watching, sent: Set of "key/id" pictures it has}
    const testSent = new Map(); // (the Windows tests' "pictures this grid has", by their id)
    let workSince = 0;       // when the teacher last said go (the grid's "Not started")
    let shownKey = null, shownPage = null, shownNamed = false, shownDraw = false, shownScroll = 0;
    let compareKeys = [], compareNamed = false;

    // Teams: home teams and seats from the class list (by name, any case), the teams made, team boards.
    const maker = Teams.Maker(randomInt);
    const homeSeats = new Map(); // lower-case name → [team, seat]
    let teams = null, teamHow = '', teamSize = 4, teamsShown = false, teamBoardsOn = false, sendToTeam = 0;
    let centers = null; // centers (stations) the teams go round, by name, one a round of the timer: null = none going
    const teamBoards = new Map(); // team no → {board (like a student, key team-N), owners: tid → key | 'teacher', mates: key → id, bytes}
    const viewOnly = new Set();   // students the teacher made view only on team boards (keys)

    // Boards kept from last time: the set the next open hands out, and the one this class was opened with
    // {id, boards: lower-case name → {name, dev, at, state, boardId, images, sharedIds, thumb}} (each stays here as it was
    // kept, so a student let in by mistake can be taken out and the right one gets the board).
    let nextBoards = null, back = null;

    /** Opens the class: blank, each student starts on a blank board (their own pace); otherwise the teacher's board
     *  (You lead, watching). With boards from last time (nextBoards), as that class was: on their own boards. */
    function open(name, list, id = null, blank = false, seats = null) {
      const kept = nextBoards && id != null && nextBoards.classId === id ? nextBoards : null; // (never another class's)
      nextBoards = null;
      close();
      if (kept) blank = !!kept.blank;
      className = String(name || '');
      rosterId = id;
      names = cleanNames(list);
      setHomeSeats(seats);
      let c = '';
      for (let i = 0; i < 6; i++) c += CodeLetters[randomInt(CodeLetters.length)];
      code = c;
      isOpen = true;
      book.newLesson(rosterId, randomKey().slice(-10)); // (the same class again today: its earlier polls are back)
      if (wall) lessonWalls.add(wall.id); // a wall already on the whiteboard's page: in this lesson's report too
      startBlank = ownPace = drawing = !!blank;
      if (blank) noteGo(); // blank boards: they're working from the start
      changed();
      if (!blank) setFollow(true);
      if (kept) {
        bringBack(kept);
        if (!blank && kept.pace === 'own') { setRange(kept.from, kept.to); setPace(true); } // (only the pages they had)
        else if (!blank) setDrawing(true);
      }
      noteLive();
      return code;
    }

    // ---------- boards from last time (keptboards.js) ----------

    const NoWork = workSignature(null);
    /** Whether a student's board has work of their own on it (not just the teacher's pages). */
    const hasWork = (s) => s.workSig != null && s.workSig !== NoWork;
    /** The board kept for a student waiting (or in), or null; whether they're on another device than last time. */
    const keptFor = (s) => (back && back.boards.get(lower(s.name))) || null;
    const otherDevice = (s) => { const b = keptFor(s); return !!b && !(s.dev && s.dev === b.dev); };

    /** The boards this class kept, ready for their students (names on the class list only). */
    function bringBack(set) {
      const pics = Array.isArray(set.pics) ? set.pics : [], boards = new Map();
      for (const b of Array.isArray(set.students) ? set.students : []) {
        if (!b || typeof b.name !== 'string' || !b.state || !names.some((n) => same(n, b.name))) continue;
        const images = {};
        for (const [id, at] of Object.entries(b.images || {})) if (typeof pics[at] === 'string') images[id] = pics[at];
        boards.set(lower(b.name), { name: b.name, dev: b.dev || null, at: b.at || set.at || 0, state: b.state, boardId: b.boardId || '', images, sharedIds: b.sharedIds || [], thumb: b.thumb || null });
        noteTeacherLinks(b.state); // (any links still on it are the teacher's: a student's were taken off when it was saved)
      }
      back = boards.size ? { id: set.id, boards } : null;
    }

    /** The teacher deleted the kept boards it was opened with: the ones still waiting go too. (A board already handed back
     *  is that student's board today.) */
    function forgetBack(ids) {
      if (!back || !ids.includes(back.id)) return;
      back = null;
      changed();
    }

    /** Let in: their own board from last time, if one was kept. */
    function handBack(s) {
      const b = keptFor(s);
      if (!b || s.state != null) return;
      s.state = JSON.parse(J(b.state));
      s.boardId = b.boardId;
      s.images = { ...b.images };
      s.sharedIds = new Set(b.sharedIds);
      s.bytes = J(s.state).length + Object.entries(s.images).reduce((n, [id, url]) => n + (s.sharedIds.has(id) ? 0 : url.length), 0);
      s.thumb = b.thumb;
      s.updated = now();
      s.workSig = workSignature(s.state);
      s.backAt = b.at;
      const t = thumbJson(s);
      if (t) toViews(() => t);
    }

    /**
     * The boards to keep for next time (null: the class isn't open, or has no class list): every student in the class with
     * work of their own, and those from last time whose student wasn't here. Each picture is in it once (pics), and only
     * the pictures still on a board. The teacher's pages lose their version, so the next class sends them fresh.
     */
    function boardsToKeep() {
      if (!isOpen || rosterId == null) return null;
      const pics = [], picAt = new Map(), keys = new Set(), out = [], t = now();
      let size = 0;
      const add = (b, at) => {
        const state = JSON.parse(J(b.state)), used = new Set(), images = {};
        for (const pg of Array.isArray(state.pages) ? state.pages : []) {
          if (!pg || typeof pg !== 'object') continue;
          if (typeof pg.src === 'string') { keys.add(pg.src); delete pg.sent; }
          if (pg.doc && Number.isFinite(pg.doc.img)) used.add(String(pg.doc.img));
          const ids = new Set();
          for (const it of Array.isArray(pg.items) ? pg.items : []) if (it && typeof it === 'object') picturesIn(it, ids);
          for (const id of ids) used.add(String(id));
        }
        for (const [id, url] of Object.entries(b.images)) {
          if (!used.has(id)) continue;
          if (!picAt.has(url)) { picAt.set(url, pics.length); pics.push(url); size += url.length; }
          images[id] = picAt.get(url);
        }
        size += J(state).length + (b.thumb ? b.thumb.length : 0);
        out.push({ name: b.name, dev: b.dev || null, at, state, boardId: b.boardId, images, sharedIds: [...b.sharedIds].filter((id) => id in images), thumb: b.thumb || null });
      };
      const inClass = [...students.values()].filter((s) => s.approved);
      for (const s of inClass.sort(byName)) if (s.state && hasWork(s)) add(s, t);
      if (back) for (const b of back.boards.values()) if (!inClass.some((s) => same(s.name, b.name))) add(b, b.at);
      return { v: 1, at: t, classId: rosterId, className, blank: startBlank, pace: ownPace ? 'own' : 'lead', from: rangeFrom, to: rangeTo, keys: [...keys], students: out, pics, size };
    }

    /**
     * The class as it stands, for the host to keep on its device while the class is open (a reload, a crash, or iPadOS
     * closing the app then picks it up with restore): who's in and their boards, the code and the class list. Not the
     * connections (students' pages reconnect by themselves), a poll going on, what's on show or the teams.
     */
    function snapshot() {
      if (!isOpen) return null;
      return {
        v: 1, at: now(), className, names: [...names], rosterId, code, joinShown, startBlank,
        seats: Object.fromEntries(homeSeats),
        shared: [...sharedByName], goal: book.goalKept(), back: back ? back.id : null, // (which kept boards it was opened with)
        students: [...students.values()].filter((s) => s.approved).map((s) => ({
          key: s.key, name: s.name, dev: s.dev || null, since: s.since, state: s.state, boardId: s.boardId, images: s.images, bytes: s.bytes,
          thumb: s.thumb, updated: s.updated, sharedIds: [...s.sharedIds], worked: s.worked, workSig: s.workSig, backAt: s.backAt || 0,
        })),
      };
    }
    /** What changed since the last snapshot, cheaply (the host keeps a new one when this changes). */
    function snapshotMark() {
      if (!isOpen) return '';
      let latest = 0, approvedCount = 0;
      for (const s of students.values()) if (s.approved) { approvedCount++; if (s.updated > latest) latest = s.updated; }
      return `${code}|${approvedCount}|${latest}|${joinShown}|${startBlank}|${names.length}|${J(book.goalKept())}`;
    }
    /** The class kept by snapshot, opened again with the same code: its students in, their boards as they were. kept: the
     *  boards from last time it was opened with (snap.back), for students who haven't come yet. */
    function restore(snap, kept = null) {
      if (!snap || snap.v !== 1 || !Array.isArray(snap.names) || typeof snap.code !== 'string' || !Array.isArray(snap.students)) return false;
      open(snap.className, snap.names, snap.rosterId || null, !!snap.startBlank, snap.seats || null);
      code = snap.code;
      joinShown = !!snap.joinShown;
      if (kept && kept.id === snap.back && kept.classId === rosterId) bringBack(kept);
      if (snap.goal && Number.isInteger(snap.goal.target)) book.setGoal(snap.goal.target, snap.goal);
      for (const [name, url] of Array.isArray(snap.shared) ? snap.shared : []) { sharedByName.set(name, url); sharedByUrl.set(url, name); }
      for (const k of snap.students) {
        if (!k || typeof k.key !== 'string' || typeof k.name !== 'string' || students.size >= MaxStudents) continue;
        students.set(k.key, {
          key: k.key, name: k.name, approved: true, link: null, dev: k.dev || null, since: k.since || now(), waitingSince: k.since || now(),
          state: k.state ?? null, boardId: k.boardId || '', images: k.images && typeof k.images === 'object' ? k.images : {}, bytes: k.bytes || 0,
          thumb: k.thumb || null, updated: k.updated || 0, tab: null,
          sharedIds: new Set(Array.isArray(k.sharedIds) ? k.sharedIds : []), seenImages: new Set(), knownPages: new Set(), got: new Set(),
          atSrc: null, atSince: now(), worked: k.worked || 0, workSig: k.workSig ?? null, teacherInk: [], seenShown: new Set(),
          backAt: k.backAt || 0, backSaid: true,
        });
      }
      changed();
      return true;
    }

    function close() {
      if (!isOpen && students.size === 0) return;
      book.reset(rosterId);
      resetWall();
      resetHands();
      eyesUp = false;
      cards = null;
      const wasShown = shownKey != null, wasCompare = compareKeys.length > 0;
      shownKey = null; shownPage = null; shownNamed = shownDraw = false; shownScroll = 0;
      compareKeys = []; compareNamed = false; workSince = 0;
      if (wasShown) tell('gridShown', { type: 'showStudent', off: true });
      if (wasCompare) tell('gridShown', { type: 'compareBoards', off: true });
      for (const v of views) v.watching = null;
      const wasTeamsShown = teamsShown;
      teams = null; teamHow = ''; teamsShown = teamBoardsOn = false; sendToTeam = 0; centers = null;
      teamBoards.clear(); viewOnly.clear(); homeSeats.clear();
      if (wasTeamsShown) tell('teamsShown', { type: 'teams', on: false });
      const links = [...students.values()].map((s) => s.link).filter(Boolean);
      const wasFollowing = following;
      students.clear();
      back = null;
      names = [];
      isOpen = false;
      code = '';
      className = '';
      rosterId = null;
      joinShown = false;
      following = false;
      copyImages.clear(); copyPages.clear(); copyPid = 0; copyLive = null; mirrorHidden = false;
      sentPages = [];
      ownPace = drawing = startBlank = false;
      rangeFrom = rangeTo = 0;
      lesson.clear(); lessonVer.clear();
      leadSrc = null; goOnce = false;
      sharedByUrl.clear(); sharedByName.clear(); teacherLinks.clear();
      for (const l of links) { send(l, J({ t: 'closed' })); shut(l); }
      if (wasFollowing) tell('follow', false);
      noteLive(); // the whiteboard stops sending live copies
      changed();
    }

    /** The class list was edited while the class is open: who can join follows (students already in stay). */
    function updateList(list, seats = null) {
      if (!isOpen) return;
      names = cleanNames(list);
      setHomeSeats(seats); // teams already made stay as they are until they're made again
      changed();
    }
    /** The class list's home teams and seats: {name: [team, seat]}. */
    function setHomeSeats(seats) {
      homeSeats.clear();
      if (!seats || typeof seats !== 'object') return;
      for (const [n, ts] of Object.entries(seats)) {
        if (Array.isArray(ts) && Number.isInteger(ts[0]) && ts[0] > 0) homeSeats.set(String(n).trim().toLowerCase(), [ts[0], Number.isInteger(ts[1]) ? ts[1] : 0]);
      }
    }

    const codeOk = (c) => isOpen && typeof c === 'string' && c.trim().toUpperCase() === code;

    // Wrong codes: someone guessing, on connection after connection.
    function guessing() { const t = now(); badCodes = badCodes.filter((x) => t - x < BadCodeWindow); return badCodes.length >= MaxBadCodesAll; }

    /** One student connection: {send(text), close(), remote?}. Its messages go to handle(); gone() when it closes. */
    function connection(link, me = null) {
      const conn = { me, bad: 0 }; // (me: the tests act as a student this way, without a connection of theirs)
      return {
        get student() { return conn.me; },
        /** A message from the student's page (already parsed). Returns the reply's text, or null. */
        handle(msg) {
          if (!msg || typeof msg !== 'object') return null;
          const text = (k) => (typeof msg[k] === 'string' ? msg[k] : null);
          switch (msg.t) {
            case 'code': {
              if (conn.bad >= MaxBadCodes || guessing()) return J({ t: 'error', why: 'slow' });
              const reply = namesFor(text('code'));
              if (reply.includes('"why":"code"')) { conn.bad++; badCodes.push(now()); }
              return reply;
            }
            case 'join': {
              if (conn.me || conn.bad >= MaxBadCodes || guessing()) return null;
              const d = text('dev');
              const r = join(text('code'), text('name'), link, d && d.length >= 16 && d.length <= 40 ? d : null);
              if (r.reply.includes('"why":"code"')) { conn.bad++; badCodes.push(now()); }
              if (r.student) conn.me = r.student;
              return r.reply;
            }
            case 'resume': {
              const tab = text('tab') && text('tab').length <= 40 ? text('tab') : null;
              const r = resume(text('key'), link, tab, msg.take !== false);
              send(link, r.reply);
              if (r.student) { conn.me = r.student; welcome(r.student); }
              return null;
            }
            case 'load':
              if (!conn.me || !conn.me.approved) return null;
              send(link, board(conn.me));
              sendMissedPages(conn.me); // pages the teacher sent that its board doesn't have yet
              if (conn.me.backAt && !conn.me.backSaid) { conn.me.backSaid = true; send(link, J({ t: 'back', at: conn.me.backAt })); } // "Welcome back"
              for (const op of conn.me.teacherInk) send(link, J({ ...op, t: 'tink' })); // and the teacher's marks
              return null;
            case 'at': // the lesson page its board is on (the teacher's progress at their own pace, and the grid)
              if (conn.me && conn.me.approved) {
                conn.me.atSrc = text('src') && text('src').length < 40 ? text('src') : null;
                conn.me.atSince = now();
                if (book.selfOpen) changed();
              }
              return null;
            case 'save':
              return conn.me && conn.me.approved ? save(conn.me, msg) : null;
            case 'pollAnswer': // a poll answer: a choice, typed words or a drawing (and/or lock it in)
              if (conn.me && conn.me.approved && Number.isInteger(msg.id)) {
                const typed = typeof msg.text === 'string' && msg.text.length <= 2000 ? msg.text : null;
                if (book.answer(conn.me, msg.id, Number.isInteger(msg.choice) ? msg.choice : null, msg.lock === true, msg.drawing, typed) === true) conn.me.worked = now(); // a page's poll at their own pace: working
                const p = book.current;
                if (p && p.kind === 'draw' && p.id === msg.id) {
                  const a = p.answers.get(conn.me.key);
                  if (a && a.drawing) { tell('pollDrawing', conn.me.key, p.id, a.drawing, a.locked); toViews(() => ({ t: 'pollDrawing', key: conn.me.key, id: p.id, drawing: a.drawing, locked: a.locked })); }
                }
              }
              return null;
            case 'pollDraw': // their drawing so far, for the teacher's grid (not an answer)
              if (conn.me && conn.me.approved && Number.isInteger(msg.id)) {
                const d = book.drawDraft(conn.me, msg.id, msg.drawing);
                if (d) { tell('pollDrawing', conn.me.key, msg.id, d, false); toViews(() => ({ t: 'pollDrawing', key: conn.me.key, id: msg.id, drawing: d, locked: false })); }
              }
              return null;
            case 'pollDraft': // what they're typing, for the teacher's grid (not an answer)
              if (conn.me && conn.me.approved && Number.isInteger(msg.id)) {
                const d = book.draft(conn.me, msg.id, typeof msg.text === 'string' && msg.text.length <= 2000 ? msg.text : null);
                if (d != null) { tell('pollDraft', conn.me.key, d); toViews(() => ({ t: 'pollDraft', key: conn.me.key, text: d })); }
              }
              return null;
            case 'teamLoad': // the Chromebook opened its team's board
              return conn.me && conn.me.approved ? teamBoardFor(conn.me) || J({ t: 'error', why: 'noteam' }) : null;
            case 'teamOps': // marks on the team's board: add, change or erase (their own only)
              return conn.me && conn.me.approved ? teamOps(conn.me, msg) : null;
            case 'hand': // Raise hand: up (with a few words) or down; this decides about the chime
              if (conn.me && conn.me.approved) setHand(conn.me, msg.up === true, text('note'));
              return null;
            case 'cards': // flashcards: how many they know so far
              if (conn.me && conn.me.approved) cardsKnown(conn.me, msg);
              return null;
            case 'wallWrite': // the class wall: words or a drawing on their own note
              return conn.me && conn.me.approved ? wallWrite(conn.me, msg) : null;
            case 'ping': return J({ t: 'pong' });
            default: return null;
          }
        },
        gone() { if (conn.me) left(conn.me, link); },
      };
    }

    function namesFor(c) {
      if (!isOpen) return J({ t: 'error', why: 'closed' });
      if (!codeOk(c)) return J({ t: 'error', why: 'code' });
      const taken = [...students.values()].filter((s) => s.approved || s.link).map((s) => s.name);
      return J({ t: 'names', class: className, names: names.map((n) => ({ name: n, taken: taken.some((x) => same(x, n)) })) });
    }

    /**
     * A student asks to join as one of the names. The same Chromebook asking again (its dev id) after its connection
     * dropped takes its own place back, and if the teacher let it in meanwhile, it's in now.
     */
    function join(c, name, link, dev = null) {
      const no = (why) => ({ reply: J({ t: 'error', why }), student: null });
      if (!isOpen) return no('closed');
      if (!codeOk(c)) return no('code');
      const match = names.find((n) => typeof name === 'string' && same(n, name.trim()));
      if (!match) return no('name');
      const existing = [...students.values()].find((s) => same(s.name, match));
      const sameDev = !!(existing && dev && existing.dev === dev);
      if (sameDev && existing.approved) return { reply: J({ t: 'approved', key: existing.key, name: existing.name }), student: null };
      if (existing && (existing.approved || existing.link) && !sameDev) return no('taken');
      let stale = null;
      if (existing) { students.delete(existing.key); stale = existing.link; }
      if (students.size >= MaxStudents) return no('full');
      const others = existing ? -1 : [...students.values()].filter((s) => !s.approved && s.link).length; // (-1: asking again, no chime)
      const t = now();
      const s = {
        key: randomKey(), name: match, approved: false, link, dev, since: existing ? existing.since : t,
        waitingSince: existing ? existing.waitingSince : t, state: null, boardId: '', images: {}, bytes: 0, thumb: null, updated: 0, tab: null,
        sharedIds: new Set(), seenImages: new Set(), knownPages: new Set(), got: new Set(), atSrc: null, atSince: now(),
        worked: 0, workSig: null, teacherInk: [], seenShown: new Set(), backAt: 0, backSaid: false,
      };
      students.set(s.key, s);
      if (stale && stale !== link) shut(stale);
      if (others >= 0) lobbyArrived(others);
      changed();
      return { reply: J({ t: 'waiting', name: s.name }), student: s };
    }

    /**
     * A student who was let in, (back) on its board. The newest page wins; a page that was replaced by another tab and
     * is only reconnecting by itself (take: false) is told "replaced" instead of taking the class back.
     */
    function resume(key, link, tab = null, take = true) {
      const s = isOpen && typeof key === 'string' ? students.get(key) : null;
      if (!s || !s.approved) return { reply: J({ t: 'error', why: isOpen ? 'gone' : 'closed' }), student: null };
      if (tab && !take && s.link && s.link !== link && s.tab && s.tab !== tab) return { reply: J({ t: 'replaced' }), student: null };
      if (tab) s.tab = tab;
      const old = s.link;
      s.link = link;
      s.seenImages.clear(); // a new page on the Chromebook: it has none of the teacher's board yet
      s.seenShown.clear();
      s.knownPages.clear();
      if (old && old !== link) shut(old); // the same student on a second tab: the newest wins
      changed();
      return { reply: J({ t: 'ready', name: s.name, class: className }), student: s };
    }

    /** A student (back) on its board: which tools are on, whether to follow the teacher (and the page if so), the timer. */
    function welcome(s) {
      if (!s.approved) return;
      send(s.link, toolsJson());
      sendTeam(s); // their team (or none)
      send(s.link, J({ t: 'follow', on: following }));
      if (following) sendWhole(s);
      const timer = o.timerNow ? o.timerNow() : null;
      if (timer) send(s.link, typeof timer === 'string' ? timer : J(timer));
      if (compareKeys.length && !book.answersOn) send(s.link, J({ t: 'compare', on: true })); // boards side by side: look at the board
      if (shownKey) sendShown(s); // a classmate's board on show
      book.welcome(s); // a poll, if there is one
      wallWelcome(s); // the class wall: their note (one is added if they have none)
      sendHand(s);
      if (cards) send(s.link, cardsJson()); // flashcards the teacher gave them
      if (eyesUp) send(s.link, J({ t: 'eyes', on: true })); // Eyes up: on their screen too
    }

    /** A connection closed: no longer connected; one still waiting gives up. */
    function left(s, link) {
      if (s.link !== link) return;
      s.link = null;
      if (!s.approved) students.delete(s.key);
      changed();
    }

    function approve(key) {
      const s = students.get(key);
      if (!s || s.approved) return;
      s.approved = true;
      handBack(s); // their own board from last time
      placeOnTeam(s); // teams already made: on their home team, or the smallest
      send(s.link, J({ t: 'approved', key: s.key, name: s.name }));
      if (teamsShown) tell('teamsShown', teamsBoardJson());
      changed();
    }

    /** Everyone waiting, except (until other) one whose board from last time was made on another device: the teacher looks
     *  at who that is first. */
    function approveAll(other = false) { for (const s of [...students.values()]) if (!s.approved && (other || !otherDevice(s))) approve(s.key); }

    /** Not let in, or taken out of the class: told, disconnected and forgotten (board too; one from last time waits for
     *  them again, as it was kept). */
    function remove(key) {
      const s = students.get(key);
      if (!s) return;
      students.delete(key);
      viewOnly.delete(key);
      hands.delete(key); handOff.delete(key);
      leaveTeam(s.name);
      send(s.link, J({ t: 'error', why: s.approved ? 'removed' : 'declined' }));
      shut(s.link);
      if (teamsShown) tell('teamsShown', teamsBoardJson());
      if (shownKey === key) show(null, null, true);
      if (compareKeys.includes(key)) compare(compareKeys.filter((k) => k !== key), compareNamed); // (two left: still side by side)
      changed();
    }

    /** The student's board saved: its pages, and its pictures (each arrives once and is kept with it). */
    function save(s, msg) {
      if (!students.has(s.key)) return J({ t: 'error', why: 'gone' });
      const images = msg.images && typeof msg.images === 'object' ? msg.images : null;
      const refs = msg.refs && typeof msg.refs === 'object' ? msg.refs : null;
      const stateText = msg.state === undefined ? '' : J(msg.state);
      let add = stateText.length;
      if (images) for (const [id, url] of Object.entries(images)) if ((!(id in s.images) || s.sharedIds.has(id)) && typeof url === 'string') add += url.length;
      let imageBytes = 0;
      for (const [id, url] of Object.entries(s.images)) if (!s.sharedIds.has(id)) imageBytes += url.length;
      if (imageBytes + add > MaxBoardBytes) return J({ t: 'error', why: 'full-board' });
      s.state = msg.state === undefined ? null : JSON.parse(stateText);
      const sig = workSignature(s.state);
      if (sig !== (s.workSig == null ? workSignature(null) : s.workSig)) s.worked = now(); // their own work changed (not the teacher's page arriving)
      s.workSig = sig;
      stripStudentLinks(s.state); // links are the teacher's
      if (typeof msg.id === 'string') s.boardId = msg.id;
      if (images) for (const [id, url] of Object.entries(images)) if (typeof url === 'string') { s.images[id] = url; s.sharedIds.delete(id); }
      // The teacher's pictures come by name: not sent back, and not counted towards the limit.
      if (refs) for (const [id, name] of Object.entries(refs)) if (id.length < 20 && sharedByName.has(name)) { s.images[id] = sharedByName.get(name); s.sharedIds.add(id); }
      s.bytes = imageBytes + add;
      // The pages the teacher sent that the board now has (they aren't sent to it again).
      const marks = new Set();
      if (s.state && Array.isArray(s.state.pages)) {
        for (const pg of s.state.pages) {
          if (pg && typeof pg.sent === 'string') s.got.add(pg.sent);
          if (pg && Array.isArray(pg.items)) for (const it of pg.items) if (it && typeof it.tid === 'string') marks.add(it.tid);
        }
      }
      // The teacher's marks the board now has (or no longer has, for an erase) are done.
      s.teacherInk = s.teacherInk.filter((op) => (op.op === 'add' ? !marks.has(op.tid) : marks.has(op.tid)));
      if (typeof msg.thumb === 'string' && msg.thumb.length < 400000 && msg.thumb.startsWith('data:image/')) s.thumb = msg.thumb;
      s.updated = now();
      saved(s);
      changed();
      return J({ t: 'saved' });
    }

    /** The student's board as the whiteboard loads it (data: null for a new one). */
    function board(s) {
      if (s.state == null) return J({ t: 'board', data: null });
      return J({ t: 'board', data: { id: s.boardId, name: s.name, state: s.state, images: s.images } });
    }

    const isOff = (k) => (k === 'move' ? !ownPace : off.has(k)); // moving between pages: only at their own pace
    const toolsJson = () => J({ t: 'tools', allow: Object.fromEntries(ToolKeys.map((k) => [k, !isOff(k)])) });

    /** A tool switched on or off for every student's board. Returns the keys now off (to keep for next time). */
    function allow(key, on) {
      if (!ToolKeys.includes(key) || key === 'move' || on !== off.has(key)) return null;
      if (on) off.delete(key); else off.add(key);
      const json = toolsJson();
      for (const s of students.values()) if (s.approved && s.link) send(s.link, json);
      if (key === 'hand') { // Raise hand switched on or off for the whole class: off, every hand goes down
        if (!on) { const t = now(); for (const h of hands.values()) if (h.up) lowerOne(h, t); }
        for (const s of followers()) sendHand(s);
      }
      changed();
      return [...off];
    }

    function showJoin(on) {
      on = !!on && isOpen;
      if (joinShown === on) return false;
      joinShown = on;
      changed();
      return true;
    }

    // ---------- the lobby chime ----------

    function lobbyArrived(others) {
      const t = now();
      if (others === 0 && t - lobbyChimed >= LobbyGap) { lobbyChimed = t; if (o.lobbyChime) o.lobbyChime('waiting'); }
    }

    /** Every second or so: someone still waiting a while after the last chime gets a reminder. */
    function lobbyTick() {
      if (!isOpen) return;
      handTick(); // (raised hands' chimes, once a second too)
      const waiting = [...students.values()].filter((s) => !s.approved && s.link);
      if (!waiting.length) return;
      const t = now();
      const since = Math.min(...waiting.map((s) => s.waitingSince));
      if (t - since >= LobbyRemind && t - lobbyChimed >= LobbyRemind) { lobbyChimed = t; if (o.lobbyChime) o.lobbyChime('reminder'); }
    }

    // ---------- for the teacher ----------

    /**
     * How the class stands, as the Windows app's "students" message: the Class tools panel shows it unchanged. notes:
     * for the teacher's own screens (the whiteboard, which the class can see, gets less of an open poll). The parts
     * that come in later steps (hands, teams, the wall) are there, empty or off.
     */
    function status(notes = true) {
      const all = [...students.values()];
      const approved = all.filter((s) => s.approved).sort(byName);
      const waiting = all.filter((s) => !s.approved).sort((a, b) => a.since - b.since);
      return {
        t: 'students', open: isOpen, name: className, code, following, joinShown,
        inClass: approved.length, connected: approved.filter((s) => s.link).length, waiting: waiting.length,
        people: approved.map((s) => ({ key: s.key, name: s.name, connected: !!s.link, remote: !!(s.link && s.link.remote), handOff: handOff.has(s.key), raises: (hands.get(s.key) || {}).raises || 0, ...(s.backAt && back ? { back: true } : {}) })),
        hands: handsFor(notes), poll: book.status(notes), polls: book.history(), lesson: book.lessonSummary(), asked: book.askedQids(keptNow()), kept: keptNow().length, hasList: rosterId != null,
        teams: teamsStatus(), teamsShown, teamSizes: teams ? null : teamSizes(), homeTeams: homeSeats.size > 0, teamBoards: teamBoardsOn,
        asking: waiting.map((s) => ({ key: s.key, name: s.name, ...(keptFor(s) ? { kept: true, other: otherDevice(s) } : {}) })),
        withWork: approved.filter(hasWork).length, // (closing the class: how many boards there are to keep)
        back: back ? { total: back.boards.size, waiting: [...back.boards.values()].filter((b) => !approved.some((s) => same(s.name, b.name))).length } : null,
        total: names.length,
        notHere: names.filter((n) => !all.some((s) => same(s.name, n))).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })),
        allow: Object.fromEntries(ToolKeys.map((k) => [k, !isOff(k)])),
        pace: ownPace ? 'own' : 'lead', drawing, startBlank, keepDrawing, rangeFrom, rangeTo, lessonPages: lesson.size,
        selfCheck: book.selfCheck, selfPaced: book.selfStatus(approved, (src) => (lesson.has(src) ? lesson.get(src).order + 1 : null)), eyesUp, comparing: compareKeys.length, wall: wallStatus(notes),
        goal: book.goalStatus(), cards: cardsStatus(),
      };
    }

    /** Everyone: waiting first, then those in, by name. */
    function people() {
      return [...students.values()].sort((a, b) => (a.approved - b.approved) || byName(a, b))
        .map((s) => ({ key: s.key, name: s.name, approved: s.approved, connected: !!s.link }));
    }

    // ---------- Follow me: the teacher's board, live ----------

    const followers = () => [...students.values()].filter((s) => s.approved && s.link);

    /** The teacher turns Follow me on or off (the board starts or stops its copy for students). */
    function setFollow(on) {
      if (!isOpen) on = false;
      on = !!on;
      if (following === on) return;
      following = on;
      const now = followers();
      for (const s of now) { s.knownPages.clear(); send(s.link, J({ t: 'follow', on })); }
      if (on) for (const s of now) sendWhole(s);
      for (const s of now) sendWall(s); // the wall: writing only while they see it
      tell('follow', on);
      changed();
    }

    /** A message from the board's copy of itself (mready, mimg, mpage, mlive, mlaser): kept, and passed to students following. */
    function fromBoard(msg) {
      if (!msg || typeof msg !== 'object' || !isOpen) return;
      switch (msg.t) {
        case 'mready': // the board (re)loaded: its pages are numbered from the start again
          copyPages.clear();
          copyPid = 0;
          copyLive = null;
          for (const s of students.values()) s.knownPages.clear();
          if (following) tell('follow', true);
          if (liveSaid) tell('lessonLive', true);
          return;
        case 'mimg':
          if (Number.isFinite(msg.id) && typeof msg.url === 'string') copyImages.set(msg.id, msg.url);
          return;
        case 'mpage': {
          const pid = msg.pid;
          if (!Number.isFinite(pid)) return;
          mirrorHidden = msg.hide === true; // a page hidden from students: they stay on the last page they could see
          if (mirrorHidden) return;
          const first = msg.first === true;
          let p = copyPages.get(pid);
          if (first || !p) { p = { items: new Map(), ids: [], bg: null, h: null, doc: null, view: null }; copyPages.set(pid, p); }
          if (Array.isArray(msg.add)) for (const pair of msg.add) if (Array.isArray(pair) && pair.length === 2 && Number.isFinite(pair[0])) p.items.set(pair[0], pair[1]);
          p.ids = Array.isArray(msg.ids) ? msg.ids.slice() : [];
          const keep = new Set(p.ids);
          for (const k of [...p.items.keys()]) if (!keep.has(k)) p.items.delete(k);
          p.bg = msg.bg ?? null; p.h = msg.h ?? null; p.doc = msg.doc ?? null; p.view = msg.view ?? null;
          copyPid = pid;
          if (!following) return;
          const pictures = picturesOf(p), json = J(msg);
          for (const s of followers()) {
            sendPictures(s, pictures);
            if (s.knownPages.has(pid) && !first) send(s.link, json); // the change only
            else { s.knownPages.add(pid); send(s.link, wholePage(pid, p)); }
          }
          return;
        }
        case 'mlaser': // the teacher's laser: over the teacher's board (Follow me) or the board on show. Not kept.
          if (msg.on === 'shown' ? shownKey != null : following && !mirrorHidden) { const json = J(msg); for (const s of followers()) send(s.link, json); }
          return;
        case 'mlive': {
          if (mirrorHidden) return; // drawing on a hidden page
          const json = J(msg);
          copyLive = json;
          if (!following) return;
          const inHand = new Set();
          if (msg.preview && typeof msg.preview === 'object') picturesIn(msg.preview, inHand);
          for (const s of followers()) { sendPictures(s, inHand); send(s.link, json); }
          return;
        }
        default:
      }
    }

    function sendWhole(s) {
      const p = copyPid && copyPages.get(copyPid);
      if (!p) return;
      sendPictures(s, picturesOf(p));
      s.knownPages.add(copyPid);
      send(s.link, wholePage(copyPid, p));
      if (copyLive) send(s.link, copyLive);
    }
    function sendPictures(s, ids) {
      for (const id of ids) {
        if (s.seenImages.has(id) || !copyImages.has(id)) continue;
        s.seenImages.add(id);
        send(s.link, J({ t: 'mimg', id, url: copyImages.get(id) }));
      }
    }
    const wholePage = (pid, p) => J({
      t: 'mpage', pid, first: true, bg: p.bg, h: p.h, doc: p.doc, ids: p.ids,
      add: p.ids.filter((id) => p.items.has(id)).map((id) => [id, p.items.get(id)]), view: p.view,
    });
    function picturesOf(p) {
      const ids = new Set();
      if (p.doc && Number.isFinite(p.doc.img)) ids.add(p.doc.img);
      for (const it of p.items.values()) if (it && typeof it === 'object') picturesIn(it, ids);
      return ids;
    }
    function picturesIn(item, ids) {
      if (item.type === 'image' && Number.isFinite(item.img)) ids.add(item.img);
      if (Array.isArray(item.items)) for (const c of item.items) if (c && typeof c === 'object') picturesIn(c, ids);
    }

    // ---------- the teacher's pictures (kept once) and links ----------

    /** Names each picture of a page about to go to students (kept for the class): {id: name}. */
    function shareImages(images) {
      const refs = {};
      for (const [id, url] of Object.entries(images || {})) {
        if (typeof url !== 'string' || !url) continue;
        let name = sharedByUrl.get(url);
        if (!name) { name = 'c' + (sharedByUrl.size + 1).toString(36) + '-' + url.length.toString(36); sharedByUrl.set(url, name); sharedByName.set(name, url); }
        refs[id] = name;
      }
      return refs;
    }
    function noteTeacherLinks(node) {
      if (Array.isArray(node)) { for (const c of node) noteTeacherLinks(c); return; }
      if (!node || typeof node !== 'object') return;
      if (typeof node.href === 'string' && teacherLinks.size < 5000) teacherLinks.add(node.href);
      for (const v of Object.values(node)) noteTeacherLinks(v);
    }
    function stripStudentLinks(node) {
      if (Array.isArray(node)) { for (const c of node) stripStudentLinks(c); return; }
      if (!node || typeof node !== 'object') return;
      if ('href' in node && !(typeof node.href === 'string' && teacherLinks.has(node.href))) delete node.href;
      for (const v of Object.values(node)) stripStudentLinks(v);
    }

    // ---------- Send my page ----------

    /**
     * The page the teacher is on, as a new page on every student's own board (and for students who join later). Ends
     * Follow me, so students start on it (drawing). Returns {sent: how many got it now, problem: text or null}.
     */
    function sendPage(page, images) {
      if (!isOpen) return { sent: 0, problem: 'The class isn’t open.' };
      if (!page || typeof page !== 'object') return { sent: 0, problem: 'There’s no page to send.' };
      let sid = 's';
      for (let i = 0; i < 12; i++) sid += '0123456789abcdef'[randomInt(16)];
      const copy = JSON.parse(J(page));
      copy.sent = sid;
      noteTeacherLinks(copy); // its links may stay on students' boards
      const team = sendToTeam; // one team only (asked for this page), or everyone
      sendToTeam = 0;
      if (team !== 0 && !(teams && teams.some((t) => t.no === team))) return { sent: 0, problem: 'That team isn’t there any more.' };
      const json = J({ t: 'page', sid, page: copy, images: images || {}, refs: shareImages(images) });
      if (json.length > MaxSentPageBytes) return { sent: 0, problem: 'This page is too big to send (its pictures are over 24 MB).' };
      let sent = 0;
      if (teamBoardsOn) { // team boards on: the page goes onto the team boards (every team's, or one team's)
        addTeamPage(team, copy, images || {}, sid);
        sent = followers().filter((s) => { const t = teamOf(s.name); return t && (team === 0 || t.no === team); }).length;
      } else {
        sentPages.push({ sid, json, team });
        for (const s of followers()) if (inTeam(s, team)) { send(s.link, json); sent++; }
      }
      if (!ownPace) drawing = true; // You lead: they can draw on it now
      noteGo(); // a new page to work on
      setFollow(false);
      noteLive();
      changed();
      return { sent, problem: null };
    }

    /** The pages the teacher sent that this student's board doesn't have yet (after it loads), and where to be. */
    function sendMissedPages(s) {
      for (const { sid, json, team } of sentPages) if (!s.got.has(sid) && inTeam(s, team)) send(s.link, json);
      if (startBlank) return;
      for (const lp of [...lesson.values()].sort((a, b) => a.order - b.order)) if (!s.got.has(lp.sid)) send(s.link, lp.json);
      if (!ownPace && drawing && leadSrc) send(s.link, J({ t: 'lead', src: leadSrc }));
      book.sendSelfAll(s); // the pages' polls, at their own pace
    }

    // ---------- the pace: You lead, Let them draw, Their own pace ----------

    /** Students drawing on their copies of the teacher's pages: the teacher's changes follow live. */
    const lessonLiveNow = () => isOpen && !startBlank && drawing;
    function noteLive() {
      const now = lessonLiveNow();
      if (now === liveSaid) return;
      liveSaid = now;
      tell('lessonLive', now);
    }
    const want = (which) => tell('lessonWanted', which, rangeFrom, rangeTo);
    function sendTools() { const json = toolsJson(); for (const s of followers()) send(s.link, json); }

    /** You lead (false) or Their own pace (true). */
    function setPace(own) {
      own = !!own;
      if (!isOpen || ownPace === own) return;
      ownPace = drawing = own;
      leadSrc = null;
      goOnce = own;
      if (own) noteGo();
      if (!own) book.endSelf(); // back to You lead: the pages' polls close and join the lesson's polls
      sendTools();
      setFollow(!own); // You lead: everyone watches the teacher's page; their own pace: their own boards
      if (own && !startBlank) want('all');
      noteLive();
      changed();
    }

    /** You lead: Let them draw on (each on their own copy of the teacher's page) or off (watching). */
    function setDrawing(on) {
      on = !!on;
      if (!isOpen || ownPace || drawing === on) return;
      drawing = on;
      if (!on) leadSrc = null;
      if (on) noteGo();
      const wantCur = on && !startBlank && !teacherHidden && teacherKey != null;
      setFollow(!on);
      if (wantCur) want('cur');
      noteLive();
      changed();
    }

    /** You lead: turning the page leaves drawing on (kept for next time by the host). */
    function setKeepDrawing(on) { keepDrawing = !!on; changed(); }

    /** Their own pace: only these whiteboard pages (from, to; 0 and 0: every page not hidden). */
    function setRange(from, to) {
      from = Number.isInteger(from) ? from : 0;
      to = Number.isInteger(to) ? to : 0;
      if (from <= 0 || to <= 0) from = to = 0;
      else {
        from = Math.min(Math.max(from, 1), 999);
        to = Math.min(Math.max(to, 1), 999);
        if (to < from) [from, to] = [to, from];
      }
      if (rangeFrom === from && rangeTo === to) return;
      rangeFrom = from;
      rangeTo = to;
      if (isOpen && !startBlank && ownPace) want('all');
      changed();
    }
    const inRange = (num) => rangeFrom <= 0 || (num >= rangeFrom && num <= rangeTo);

    /** A class that started with empty boards gets the teacher's lesson pages after all. */
    function useLessonPages() {
      if (!isOpen || !startBlank) return;
      startBlank = false;
      sendTools();
      if (ownPace) want('all');
      else { setFollow(!drawing); if (drawing) want('cur'); }
      noteLive();
      changed();
    }

    /** The whiteboard is on another page (its key; hidden from students or not). */
    function teacherAt(key, hidden) {
      const moved = key !== teacherKey;
      teacherKey = key || null;
      teacherHidden = !!hidden;
      if (!isOpen || ownPace || !drawing || !moved || hidden || !key) return;
      // You lead with drawing on, and the teacher turned to a page students can see.
      if (keepDrawing && !startBlank) { noteGo(); want('cur'); } // a new page to work on
      else setDrawing(false); // teach first: everyone watches the new page
    }

    /**
     * The whiteboard's pages for students (board.js lessonSend): each a copy {key, order, num, page, images}. keys: every
     * page students can see now (any other is taken off their boards); all: every page they could see (a page in all
     * but not in keys is outside the pages chosen: a student keeps it if they wrote on it); go: the page to take them to.
     */
    function lessonPages(pages, keys, go, all) {
      if (!isOpen || startBlank || !Array.isArray(pages)) return;
      const fresh = [];
      for (const n of pages) {
        if (!n || typeof n !== 'object' || typeof n.key !== 'string' || !n.key || n.key.length >= 40 || !n.page || typeof n.page !== 'object') continue;
        const key = n.key, order = Number.isInteger(n.order) ? n.order : 0;
        if (ownPace && Number.isInteger(n.num) && !inRange(n.num)) continue; // their own pace, pages chosen: not this one
        const images = n.images && typeof n.images === 'object' ? n.images : {};
        if (ownPace) book.notePage(key, order, n); // its polls (beside the page), answered at their own pace
        const page = JSON.parse(J(n.page));
        for (const k of ['poll', 'polls', 'hidden', 'key', 'sent', 'src']) delete page[k];
        noteTeacherLinks(page);
        const body = J(page) + '|' + Object.keys(images).join(',') + '|' + order;
        const had = lesson.get(key);
        if (had && had.body === body) continue; // the same as students have
        const ver = (lessonVer.get(key) || 0) + 1;
        lessonVer.set(key, ver);
        const sid = `L${key}.${ver}`;
        page.sent = sid;
        page.src = key;
        const refs = shareImages(images);
        const json = J({ t: 'page', sid, src: key, order, lesson: true, page, images, refs });
        if (json.length > MaxSentPageBytes) continue; // too big to send
        const newImages = {};
        for (const [id, url] of Object.entries(images)) if (!had || !had.images.has(id)) newImages[id] = url;
        const live = had ? J({ t: 'page', sid, src: key, order, lesson: true, page, images: newImages, refs }) : json;
        const lp = { order, sid, body, json, live, images: new Set(Object.keys(images)) };
        lesson.set(key, lp);
        fresh.push(lp);
      }
      const gone = [];
      if (Array.isArray(keys)) {
        const keep = new Set(keys.filter((k) => typeof k === 'string'));
        const seen = Array.isArray(all) ? new Set(all.filter((k) => typeof k === 'string')) : null;
        for (const k of [...lesson.keys()]) if (!keep.has(k)) { lesson.delete(k); book.dropSelf(k, 0); gone.push({ k, keep: !!(seen && seen.has(k)) }); }
      }
      let goNow = typeof go === 'string' && lesson.has(go) && (ownPace ? goOnce : drawing) ? go : null;
      if (goNow && ownPace) goOnce = false;
      else if (goNow) leadSrc = goNow;
      if (teamBoardsOn) { changed(); return; } // on their team boards: their own boards get the pages when they come back
      // Page by page to everyone: the whole class gets the first page first.
      const to = followers();
      for (const lp of fresh.sort((a, b) => a.order - b.order)) for (const s of to) send(s.link, lp.live);
      for (const s of to) {
        for (const g of gone) send(s.link, J(g.keep ? { t: 'unpage', src: g.k, keep: true } : { t: 'unpage', src: g.k }));
        if (goNow) send(s.link, J({ t: 'lead', src: goNow }));
      }
      changed();
    }

    /** A page hidden from students (taken off their boards) or shown again. */
    function lessonHide(key, hidden) {
      if (key === teacherKey) teacherHidden = !!hidden;
      if (!isOpen || startBlank || !key) return;
      if (hidden) { if (lesson.delete(key)) { if (!teamBoardsOn) { const json = J({ t: 'unpage', src: key }); for (const s of followers()) send(s.link, json); } changed(); } }
      else if (ownPace) want('all');
    }

    /** The whiteboard's pages changed (added, deleted or moved): at their own pace, students' boards follow. */
    function lessonChanged() { if (isOpen && !startBlank && ownPace) want('all'); }

    // ---------- the teacher's grid (StudentClass.Grid.cs) ----------

    const iso = (t) => (t ? new Date(t).toISOString() : null);
    function noteGo() { workSince = now(); }
    function toViews(make) {
      for (const v of views) {
        const m = make(v);
        if (m != null) send(v.link, typeof m === 'string' ? m : J(m));
      }
    }
    function pagesOf(s) {
      const pages = s.state && Array.isArray(s.state.pages) ? s.state.pages.length : 0;
      const cur = s.state && Number.isInteger(s.state.cur) ? s.state.cur : 0;
      return [pages, Math.min(Math.max(cur, 0), Math.max(0, pages - 1))];
    }
    /** A board's own work as one number: the student's items, and the teacher's cards they moved. */
    function workSignature(state) {
      let h = 0x811c9dc5;
      const add = (text) => { for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 10; };
      if (state && Array.isArray(state.pages)) {
        for (const pg of state.pages) {
          if (!pg || !Array.isArray(pg.items)) continue;
          for (const it of pg.items) if (it && typeof it === 'object' && (it.by == null || (it.by === 'lesson' && it.moved === true))) add(J(it));
        }
      }
      return h >>> 0;
    }
    const approvedOne = (key) => { const s = typeof key === 'string' ? students.get(key) : null; return s && s.approved ? s : null; };
    /** A student let in, or a team board ("team-3"), for the grid. */
    const findBoard = (key) => approvedOne(key) || (teamBoardByKey(key) || {}).board || null;
    /** A board saved (a student's, or a team's): its picture to every grid, the board to grids looking at it closely,
     *  the whiteboard if it's on show. */
    function saved(s) {
      const thumb = thumbJson(s);
      toViews((v) => (v.watching === s.key ? boardForTeacher(s, v.sent) : null));
      if (thumb) toViews(() => thumb);
      shownMayHaveChanged(s.key); // on show to the class: the whiteboard follows
    }

    /** The class for the grid: who's waiting, each student let in (no pictures: see thumbJson), what's on show. */
    function rosterJson() {
      // Team boards first (while there are any): one card per team, connected if anyone on it is.
      const cards = [...teamBoards.entries()].sort((a, b) => a[0] - b[0]).map(([no, tb]) => {
        const members = membersOf(no);
        const [pages, cur] = pagesOf(tb.board);
        return {
          key: tb.board.key, name: tb.board.name, team: true, members,
          connected: [...students.values()].some((s) => s.link && members.some((m) => same(m, s.name))),
          pages, cur, updated: iso(tb.board.updated),
          viewOnly: members.filter((m) => [...students.values()].some((s) => viewOnly.has(s.key) && same(s.name, m))),
          memberWorked: memberWorked(members),
        };
      });
      const list = [...students.values()].filter((s) => s.approved).sort(byName).map((s) => {
        const [pages, cur] = pagesOf(s);
        return {
          key: s.key, name: s.name, connected: !!s.link, pages, cur, updated: iso(s.updated),
          since: iso(s.since), worked: iso(s.worked), poll: book.stateOf(s.key), ans: book.answerOf(s.key),
        };
      });
      return J({
        t: 'roster', open: isOpen, name: className, following,
        waiting: [...students.values()].filter((s) => !s.approved).length,
        waitingOther: [...students.values()].filter((s) => !s.approved && otherDevice(s)).map((s) => s.name), students: cards.concat(list),
        shown: shownKey, shownPage, shownNamed, shownDraw, teamBoards: teamBoardsOn, compare: compareKeys, compareNamed,
        workSince: drawing || ownPace || teamBoardsOn ? iso(workSince) : null, now: iso(now()),
      });
    }

    /** The picture of the page a student is on, with its page number (null: none yet). */
    function thumbJson(s) {
      if (!s.thumb) return null;
      const [pages, cur] = pagesOf(s);
      const j = { t: 'thumb', key: s.key, thumb: s.thumb, pages, cur, updated: iso(s.updated), worked: iso(s.worked) };
      const tb = teamBoardByKey(s.key); // a team board: when each teammate last worked on it
      if (tb) j.memberWorked = memberWorked(membersOf(Number(s.key.slice(5))));
      return J(j);
    }

    /** One student's whole board, to look at closely, with the pictures this grid doesn't have yet (sent: updated). */
    function boardForTeacher(s, sent) {
      const images = {};
      for (const [id, url] of Object.entries(s.images)) { const k = s.key + '/' + id; if (!sent.has(k)) { sent.add(k); images[id] = url; } }
      const board = { t: 'board', key: s.key, name: s.name, state: s.state, images, pending: s.teacherInk };
      const tb = teamBoardByKey(s.key);
      if (tb) board.owners = ownersOf(tb); // a team board: who made each mark (the teacher only)
      return J(board);
    }

    /** A grid connected ({send(text), close()}): it gets the class, every picture and any drawings, then talks here. */
    function grid(link) {
      const v = { link, watching: null, sent: new Set() };
      views.add(v);
      send(link, rosterJson());
      for (const s of [...teamBoards.values()].map((tb) => tb.board).concat([...students.values()].filter((x) => x.approved))) { const t = thumbJson(s); if (t) send(link, t); }
      for (const d of book.drawingsForGrid()) send(link, J(d));
      return {
        handle(msg) {
          if (!msg || typeof msg !== 'object') return;
          const int = (x) => (Number.isInteger(x) ? x : null);
          switch (msg.t) {
            case 'pollBg': { const bg = int(msg.id) != null ? book.backgroundOf(msg.id) : null; if (bg) send(link, J(bg)); return; }
            case 'watch': {
              const s = findBoard(msg.key);
              v.watching = s ? s.key : null;
              if (s) send(link, boardForTeacher(s, v.sent));
              return;
            }
            case 'mark': { // the teacher writing on the board they're looking at
              const s = findBoard(v.watching);
              if (!s) return;
              const tid = teacherMark(s, msg);
              if (tid && typeof msg.ref === 'string') send(link, J({ t: 'marked', ref: msg.ref, tid }));
              return;
            }
            case 'show': show(typeof msg.key === 'string' ? msg.key : null, int(msg.page), msg.named === true, typeof msg.draw === 'boolean' ? msg.draw : null); return;
            case 'pollStar': case 'pollHide':
              if (int(msg.choice) != null) { if (msg.t === 'pollHide') book.hideAnswer(msg.choice, msg.on !== false); else book.star(msg.choice, msg.on !== false); }
              return;
            case 'pollSpot': book.spot(Array.isArray(msg.choices) ? msg.choices.slice(0, 20) : [], msg.named === true); return;
            case 'compare': compare(Array.isArray(msg.keys) ? msg.keys.filter((k) => typeof k === 'string') : [], msg.named === true); return;
            case 'showScroll': if (typeof msg.y === 'number') showScroll(msg.y); return;
            case 'follow': // watching the teacher (You lead, drawing off), or Let them draw
              if (msg.on === true) { if (ownPace) setPace(false); else setDrawing(false); } else setDrawing(true);
              return;
            case 'letIn': approveAll(msg.other === true); return;
            case 'teamRemove': // a mark off the team board this grid is looking at, whoever made it
              teamRemove(v.watching, typeof msg.tid === 'string' ? msg.tid : null);
              return;
            case 'viewOnly': // a student on a team board: watching only, or drawing again
              if (typeof msg.name === 'string') setViewOnly(msg.name, msg.on === true);
              return;
            default: return;
          }
        },
        gone() { views.delete(v); },
      };
    }
    /** How the class stands changed: every grid hears (the host calls it, a few changes at a time). */
    function gridNews() { if (views.size) { const r = rosterJson(); toViews(() => r); } }

    // ---------- the teacher writing on a student's board ----------

    const ItemTypes = ['stroke', 'shape', 'text', 'group'];
    function checkStroke(o) {
      const tool = o.tool === 'highlighter' ? 'highlighter' : 'pen';
      const color = typeof o.color === 'string' ? o.color.toLowerCase() : '';
      if (!/^#[0-9a-f]{6}$/.test(color)) return null;
      if (typeof o.size !== 'number' || !Number.isFinite(o.size) || o.size <= 0 || o.size > 80) return null;
      if (!Array.isArray(o.pts) || o.pts.length === 0 || o.pts.length > 5000) return null;
      const pts = [];
      for (const p of o.pts) {
        if (!Array.isArray(p) || p.length < 2 || p.length > 3) return null;
        const q = [];
        for (let i = 0; i < p.length; i++) {
          const d = p[i];
          if (typeof d !== 'number' || !Number.isFinite(d) || Math.abs(d) > 100000) return null;
          q.push(i === 2 ? Math.min(1, Math.max(0, d)) : Math.round(d * 100) / 100);
        }
        pts.push(q);
      }
      const item = { type: 'stroke', tool, color, size: o.size, pts };
      if (tool === 'pen') item.medium = 'pen';
      return item;
    }
    /** A mark the teacher may put on a student's board: a stroke, or a shape, text box or group (no pictures). */
    function checkTeacherItem(o) {
      if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
      if (o.type === 'stroke') return checkStroke(o);
      if (!ItemTypes.includes(o.type)) return null;
      const json = J(o);
      if (json.length > 60000 || json.includes('"type":"image"')) return null;
      const copy = JSON.parse(json);
      delete copy.by; delete copy.tid; delete copy.id;
      return copy;
    }
    const isTeacherTid = (tid) => typeof tid === 'string' && /^t[0-9a-f]{12}$/.test(tid);

    /**
     * The teacher's mark on a student's board (add), a change to one of their marks (update), or one taken back
     * (erase). It goes to the board now, and again whenever it opens, until a save shows it has it. Returns its id.
     */
    function teacherMark(s, msg) {
      const kind = msg.op === 'erase' || msg.op === 'update' ? msg.op : 'add';
      const pageOf = () => (Number.isInteger(msg.page) ? Math.min(999, Math.max(0, msg.page)) : 0);
      let op;
      if (kind === 'add') {
        const item = checkTeacherItem(msg.item);
        if (!item) return null;
        let tid = 't';
        for (let i = 0; i < 12; i++) tid += '0123456789abcdef'[randomInt(16)];
        item.tid = tid;
        item.by = 'teacher';
        op = { op: 'add', tid, page: pageOf(), item };
      } else {
        if (!isTeacherTid(msg.tid)) return null;
        op = { op: kind, tid: msg.tid };
        if (kind === 'update') {
          const item = checkTeacherItem(msg.item);
          if (!item) return null;
          item.tid = msg.tid;
          item.by = 'teacher';
          op.page = pageOf();
          op.item = item;
        }
      }
      if (op.item) noteTeacherLinks(op.item); // the teacher's links may stay on the student's board
      const tb = teamBoardByKey(s.key);
      if (tb) {
        if (!teamTeacherMark(tb, op)) return null;
        tb.board.updated = now();
        saved(tb.board); // other grids looking at it follow (and the whiteboard, if it's on show)
        return op.tid;
      }
      if (!students.has(s.key)) return null;
      if (kind === 'erase') s.teacherInk = s.teacherInk.filter((x) => x.tid !== op.tid);
      const first = kind === 'update' ? s.teacherInk.findIndex((x) => x.tid === op.tid && (x.op === 'add' || x.op === 'update')) : -1;
      if (first >= 0) s.teacherInk[first] = { ...op, op: s.teacherInk[first].op }; // (still an add if the board never had it)
      else s.teacherInk.push(op);
      if (s.teacherInk.length > 500) s.teacherInk.shift();
      send(s.link, J({ ...op, t: 'tink' }));
      shownMayHaveChanged(s.key); // on show: the mark shows on the whiteboard now
      return op.tid;
    }

    // ---------- a student's board on show to the class (StudentClass.Show.cs) ----------

    /** Show a student's board (a page of it; named or not), or stop (key null). draw: let them keep drawing on it. */
    function show(key, page, named, draw = null) {
      if (key != null) { // one thing on the whiteboard at a time
        if (compareKeys.length) compare([], false);
        if (book.answersOn) book.showAnswers(0, [], false);
      }
      if (key != null && !findBoard(key)) return;
      if (key == null && shownKey == null) return;
      const pg = Number.isInteger(page) ? Math.min(999, Math.max(0, page)) : null;
      if (shownKey !== key || shownPage !== pg) shownScroll = 0; // another board or page: its top
      shownDraw = typeof draw === 'boolean' ? draw : shownKey !== key ? false : shownDraw;
      shownKey = key;
      shownPage = pg;
      shownNamed = !!named;
      for (const viewer of followers()) sendShown(viewer);
      tell('gridShown', shownJson());
      changed(); // the grids show what's on show
    }

    function boardPictures(item, ids) {
      if (!item || typeof item !== 'object') return;
      if (item.type === 'image' && item.img != null) ids.add(String(item.img));
      if (Array.isArray(item.items)) for (const c of item.items) boardPictures(c, ids);
    }
    /** A page of a student's board (with the teacher's marks still on their way) and the pictures it uses. */
    function pageOfBoard(s, which) {
      const [count, cur] = pagesOf(s);
      const at = Math.min(Math.max(which == null ? cur : which, 0), Math.max(0, count - 1));
      const src = count > 0 ? s.state.pages[at] : null;
      const page = src && typeof src === 'object' ? JSON.parse(J(src)) : { bg: 'white', items: [] };
      if (Array.isArray(page.items)) {
        const have = new Set(page.items.map((i) => i && i.tid).filter(Boolean));
        for (const op of s.teacherInk) {
          if (op.op === 'add' && Math.min(op.page || 0, Math.max(0, count - 1)) === at && !have.has(op.tid)) { have.add(op.tid); page.items.push(JSON.parse(J(op.item))); }
        }
      }
      const ids = new Set();
      if (page.doc && page.doc.img != null) ids.add(String(page.doc.img));
      if (Array.isArray(page.items)) for (const it of page.items) boardPictures(it, ids);
      return { page, at, count, ids };
    }
    function shownJson() {
      const s = findBoard(shownKey);
      if (!s) return { type: 'showStudent', off: true };
      const { page, at, count, ids } = pageOfBoard(s, shownPage);
      const images = {};
      for (const id of ids) if (id in s.images) images[id] = s.images[id];
      return { type: 'showStudent', key: s.key, name: shownNamed ? s.name : null, named: shownNamed, page, images, pageNo: at + 1, pages: count, scroll: shownScroll };
    }
    /** What's on show, for one student's screen: the page (each picture once), their own board (drawing on), or nothing. */
    function sendShown(viewer) {
      const s = findBoard(shownKey);
      if (!s) { send(viewer.link, J({ t: 'shown', on: false })); return; }
      // Their own board, or their team's: they keep working on it, with a note (if allowed).
      const tbv = teamBoardOf(viewer);
      const mine = s === viewer || (teamBoardByKey(s.key) && tbv && tbv.board === s);
      if (mine && shownDraw) { send(viewer.link, J({ t: 'shown', on: false, mine: true })); return; }
      const { page, at, count, ids } = pageOfBoard(s, shownPage);
      const images = {};
      for (const id of ids) { const k = s.key + '/' + id; if (id in s.images && !viewer.seenShown.has(k)) { viewer.seenShown.add(k); images[id] = s.images[id]; } }
      send(viewer.link, J({ t: 'shown', on: true, key: s.key, name: shownNamed ? s.name : null, page, images, pageNo: at + 1, pages: count, scroll: shownScroll }));
    }
    // ---------- boards saved as a PDF (classtools.js) ----------

    /** Something a student, a teammate or the teacher put on it (not only the lesson page's own things). */
    const pageHasWork = (pg) => !!pg && Array.isArray(pg.items) && pg.items.some((it) => it && typeof it === 'object' && (it.by !== 'lesson' || it.moved === true));
    /** The boards to save, teams first, then students A to Z: each one's pages (0-based) with work on them (all: every
     *  page), and the numbers of those with nothing. keys: only these. */
    function boardsToSave(keys, all) {
      const boards = [...teamBoards.entries()].sort((a, b) => a[0] - b[0]).map(([no, tb]) => ({ s: tb.board, team: no }))
        .concat([...students.values()].filter((s) => s.approved).sort(byName).map((s) => ({ s, team: 0 })));
      return boards.filter((b) => !keys || keys.includes(b.s.key)).map(({ s, team }) => {
        const pages = [], empty = [];
        for (let at = 0; at < pagesOf(s)[0]; at++) (pageHasWork(pageOfBoard(s, at).page) ? pages : empty).push(at);
        return { key: s.key, name: s.name, team, members: team ? membersOf(team) : [], pages: all && pages.length + empty.length ? pages.concat(empty).sort((a, b) => a - b) : pages, empty: all ? [] : empty.map((at) => at + 1) };
      });
    }
    /** One page of a board, with its pictures, for the whiteboard to draw (null: gone). */
    function boardPage(key, at) {
      const s = findBoard(key);
      if (!s || at >= pagesOf(s)[0]) return null;
      const { page, ids } = pageOfBoard(s, at);
      const images = {};
      for (const id of ids) if (id in s.images) images[id] = s.images[id];
      return { page, images };
    }

    /** The teacher scrolled the board on show: the whiteboard and the students follow (only where it is). */
    function showScroll(y) {
      if (!Number.isFinite(y) || shownKey == null) return;
      shownScroll = Math.min(1, Math.max(0, Math.round(y * 10000) / 10000));
      const json = J({ t: 'shownScroll', y: shownScroll });
      for (const viewer of followers()) send(viewer.link, json);
      tell('gridShown', { type: 'showScroll', y: shownScroll });
    }
    function shownMayHaveChanged(key) {
      compareMayHaveChanged(key);
      if (key == null || key !== shownKey) return;
      for (const viewer of followers()) sendShown(viewer);
      tell('gridShown', shownJson());
    }

    // ---------- boards side by side (StudentClass.Compare.cs) ----------

    const covered = () => compareKeys.length > 0 || book.answersOn;
    /** Compare these boards (2 to 4, labelled A to D), or stop (fewer). */
    function compare(keys, named) {
      let list = [...new Set(Array.isArray(keys) ? keys : [])].filter((k) => findBoard(k)).slice(0, 4);
      if (!isOpen || list.length < 2) list = [];
      named = !!named;
      if (list.length === compareKeys.length && list.every((k, i) => k === compareKeys[i]) && named === compareNamed) return;
      const was = covered();
      compareKeys = list;
      compareNamed = named;
      if (list.length && book.answersOn) book.showAnswers(0, [], false); // drawings on show give way
      const stopShown = list.length > 0 && shownKey != null;
      if (was !== covered()) { const json = J({ t: 'compare', on: covered() }); for (const s of followers()) send(s.link, json); }
      if (stopShown) show(null, null, false); // one board on show gives way
      tell('gridShown', compareJson());
      changed();
    }
    function compareJson() {
      if (!compareKeys.length) return { type: 'compareBoards', off: true };
      const boards = [];
      compareKeys.forEach((key, i) => {
        const s = findBoard(key);
        if (!s) return;
        const label = String.fromCharCode(65 + i), name = compareNamed ? s.name : null;
        const answer = teamBoardByKey(s.key) ? null : book.compareAnswer(s.key); // a poll: their answer, not their board
        if (answer) { boards.push({ ...answer, key: s.key, label, name }); return; }
        const { page, at, count, ids } = pageOfBoard(s, null);
        const images = {};
        for (const id of ids) if (id in s.images) images[id] = s.images[id];
        boards.push({ key: s.key, label, name, page, images, pageNo: at + 1, pages: count });
      });
      return { type: 'compareBoards', named: compareNamed, boards };
    }
    function compareMayHaveChanged(key) { if (key != null && compareKeys.includes(key)) tell('gridShown', compareJson()); }
    /** The whiteboard (re)loaded: what's on show again. */
    function shownNow() { return compareKeys.length ? compareJson() : shownKey ? shownJson() : null; }

    // ---------- teams (StudentClass.Teams.cs) ----------

    const lower = (n) => String(n).trim().toLowerCase();
    const homeOf = (name) => homeSeats.get(lower(name)) || [0, 0];
    const teamOf = (name) => (teams ? teams.find((t) => t.members.some((m) => same(m.name, name))) : null) || null;
    const inTeam = (s, team) => !team || (teamOf(s.name) || {}).no === team;
    const membersOf = (no) => ((teams && teams.find((t) => t.no === no)) || { members: [] }).members.map((m) => m.name);
    const sortSeats = (t) => t.members.sort((a, b) => a.seat - b.seat);
    /** When each of these teammates last worked on their team's board (null: not yet). */
    const memberWorked = (members) => members.map((m) => { const s = [...students.values()].find((x) => same(x.name, m)); return iso(s && s.worked); });

    /** Makes teams the chosen way (home, mixed, seat, random) from the students in the class now. What's wrong, or null. */
    function makeTeams(how, apart, size) {
      if (!isOpen) return 'Open the class first.';
      const people = [...students.values()].filter((s) => s.approved).sort(byName)
        .map((s) => { const [homeTeam, homeSeat] = homeOf(s.name); return { name: s.name, homeTeam, homeSeat }; });
      if (!people.length) return 'Nobody is in the class yet: let students in first.';
      if ([Teams.Home, Teams.Mixed, Teams.SameSeat].includes(how) && homeSeats.size === 0) {
        return 'This class list has no home teams yet. Add Team and Seat numbers in Class tools → Setup → Class lists → Edit.';
      }
      teamSize = [2, 3, 4, 5].includes(size) ? size : 4;
      teams = maker.make(how, people, !!apart, teamSize);
      resetTeamPicks();
      teamHow = [Teams.Home, Teams.Mixed, Teams.SameSeat].includes(how) ? how : Teams.Random;
      for (const s of followers()) sendTeam(s);
      teamsNews();
      return null;
    }

    /** Moves a student to another team (its first free seat; their home seat on their home team). The team they left
     *  closes up: whoever has its highest seat takes the empty one. */
    function moveToTeam(name, no) {
      const to = teams && teams.find((t) => t.no === no);
      const from = teamOf(name);
      if (!to || !from || from === to) return;
      const who = from.members.find((m) => same(m.name, name));
      from.members.splice(from.members.indexOf(who), 1);
      if (from.members.length) {
        const last = from.members.reduce((a, b) => (b.seat > a.seat ? b : a));
        if (last.seat > who.seat) last.seat = who.seat;
      }
      sortSeats(from);
      const [homeTeam, homeSeat] = homeOf(who.name);
      to.members.push({ name: who.name, seat: Teams.seatFor(to, homeTeam === to.no ? homeSeat : 0) });
      sortSeats(to);
      sendTeamTo(from);
      sendTeamTo(to);
      teamsNews();
    }

    /** Two students swap places (team and seat). */
    function swapSeats(a, b) {
      if (!teams || same(a, b)) return;
      const ta = teamOf(a), tb = teamOf(b);
      if (!ta || !tb) return;
      const ma = ta.members.find((m) => same(m.name, a)), mb = tb.members.find((m) => same(m.name, b));
      [ma.name, mb.name] = [mb.name, ma.name];
      sendTeamTo(ta);
      if (tb !== ta) sendTeamTo(tb);
      teamsNews();
    }

    /** No teams any more: every Chromebook drops its team card (the team boards stay for the grid). */
    function clearTeams() {
      if (!teams) return;
      teams = null;
      teamHow = '';
      resetTeamPicks();
      teamBoardsOn = false; // everyone back on their own board
      centers = null;
      for (const s of followers()) sendTeam(s);
      showTeams(false);
      teamsNews();
    }

    // ---------- centers: the teams go round, one center each round of the repeating timer ----------
    // The team in place i (0 first) starts at center i and moves along by one each round. The whiteboard and each
    // student's team card work out where from the timer's round, so nothing is sent as the rounds go by.
    /** Starts centers with these names (2 to 12), shown on the whiteboard. What's wrong, or null. The timer is the
     *  panel's to start: a round for each center. */
    function startCenters(list) {
      if (!teams) return 'Make teams first.';
      const names = (Array.isArray(list) ? list : []).filter((n) => typeof n === 'string')
        .map((n) => n.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)).filter(Boolean).slice(0, 12);
      if (names.length < 2) return 'Name at least two centers, each on its own line.';
      centers = names;
      for (const s of followers()) sendTeam(s);
      showTeams(true);
      return null;
    }
    /** Centers over. finished: the last round ended by itself, so the whiteboard says so for a moment. */
    function endCenters(finished) {
      if (!centers) return;
      centers = null;
      for (const s of followers()) sendTeam(s);
      const was = teamsShown;
      teamsShown = false;
      if (was) tell('teamsShown', { type: 'teams', on: false, ...(finished ? { finished: true } : {}) });
      changed();
    }
    /** The timer, for centers: over with its last round, when it's stopped, or when another timer (one round) starts. */
    function timerForCenters(m) {
      if (centers && (m.state === 'done' || m.state === 'idle' || !(m.rounds > 1))) endCenters(m.state === 'done');
    }

    /** Every team on the whiteboard (for the class to find their seats), or not. */
    function showTeams(on) {
      if (!teams) on = false;
      if (teamsShown === !!on && !on) return;
      teamsShown = !!on;
      tell('teamsShown', on ? teamsBoardJson() : { type: 'teams', on: false });
      changed();
    }
    function teamsNews() {
      if (teamsShown) tell('teamsShown', teamsBoardJson());
      changed();
    }
    /** Every team, for the whiteboard (the class sees it): names and seats only. */
    function teamsBoardJson() {
      return { type: 'teams', on: true, className, ...(centers ? { centers } : {}), teams: (teams || []).map((t) => ({ no: t.no, members: t.members.map((m) => ({ name: m.name, seat: m.seat })) })) };
    }

    /** A student let in (or back) while there are teams: on their home team, or the smallest. */
    function placeOnTeam(s) {
      if (!teams || teamOf(s.name)) return;
      const [homeTeam, homeSeat] = homeOf(s.name);
      const t = maker.addToSmallest(teams, s.name, teamHow === Teams.Home ? homeTeam : 0, teamHow === Teams.Home || teamHow === Teams.Mixed ? homeSeat : 0);
      if (t) { sortSeats(t); sendTeamTo(t); }
    }
    function leaveTeam(name) {
      const t = teamOf(name);
      if (!t) return;
      t.members = t.members.filter((m) => !same(m.name, name));
      sendTeamTo(t);
    }
    /** Everyone on this team gets their card again (someone joined, left or moved). */
    function sendTeamTo(t) { for (const s of followers()) if (t.members.some((m) => same(m.name, s.name))) sendTeam(s); }

    /** A student's team card: their team, seat and teammates (or none). Nothing about anyone else's team. */
    function sendTeam(s) {
      const t = teamOf(s.name);
      if (!t) { send(s.link, J({ t: 'team', no: 0 })); return; }
      const seat = t.members.find((m) => same(m.name, s.name)).seat;
      send(s.link, J({
        t: 'team', no: t.no, seat, members: t.members.map((m) => ({ name: m.name, seat: m.seat })),
        shoulder: Teams.shoulderOf(seat), face: Teams.faceOf(seat),
        boards: teamBoardsOn, // working on the team's board (the Chromebook switches boards)
        viewOnly: viewOnly.has(s.key), // on the team board: watching, not drawing
        ...(centers ? { centers: { names: centers, at: teams.indexOf(t) } } : {}),
      }));
    }

    /** The teams for the teacher's panels (who's connected, where). */
    /** The teams each size would make of who's here now ({2: [2, 2, 3], …}), for the teacher choosing one. */
    function teamSizes() {
      const n = [...students.values()].filter((s) => s.approved).length;
      return n ? { 2: Teams.sizes(n, 2), 3: Teams.sizes(n, 3), 4: Teams.sizes(n, 4), 5: Teams.sizes(n, 5) } : null;
    }
    function teamsStatus() {
      if (!teams) return null;
      const linked = (name) => [...students.values()].some((s) => s.approved && s.link && same(s.name, name));
      return { how: teamHow, size: teamSize, centers, picked: { teams: teams.filter((t) => teamsPicked.has(t.no)).length, mates: teams.reduce((n, t) => n + t.members.filter((m) => matesPicked.has(lower(m.name))).length, 0) }, list: teams.map((t) => ({ no: t.no, members: t.members.map((m) => ({ name: m.name, seat: m.seat, connected: linked(m.name) })) })) };
    }

    // ---------- picking from the teams: a team, or one student from each ----------
    // Each once (the picker's own setting): no team twice until every team has been picked; no student twice until
    // everyone on their team has had a turn. New teams start afresh.
    const teamsPicked = new Set(), matesPicked = new Set();
    function resetTeamPicks() { teamsPicked.clear(); matesPicked.clear(); }
    /** A random team, as the name picker shows it ({no, name, pool, left, total, wrapped, added}), or null: no teams. */
    function pickTeam(eachOnce) {
      const all = (teams || []).filter((t) => t.members.length).map((t) => t.no);
      if (!all.length) return null;
      let pool = eachOnce ? all.filter((no) => !teamsPicked.has(no)) : all, wrapped = false;
      if (!pool.length) { teamsPicked.clear(); pool = all; wrapped = true; }
      const no = pool[randomInt(pool.length)];
      if (eachOnce) teamsPicked.add(no);
      changed();
      return { no, name: `Team ${no}`, pool: pool.map((n) => `Team ${n}`), left: eachOnce ? all.filter((n) => !teamsPicked.has(n)).length : all.length, total: all.length, wrapped, added: !!eachOnce };
    }
    /** One student from every team, at random: [{no, name, pool}]. out: names left out today. */
    function pickFromEach(eachOnce, out) {
      const picks = [];
      for (const t of teams || []) {
        const here = t.members.map((m) => m.name).filter((n) => !(out || []).some((x) => same(x, n)));
        if (!here.length) continue;
        let pool = eachOnce ? here.filter((n) => !matesPicked.has(lower(n))) : here;
        if (!pool.length) { for (const n of here) matesPicked.delete(lower(n)); pool = here; }
        const name = pool[randomInt(pool.length)];
        if (eachOnce) matesPicked.add(lower(name));
        picks.push({ no: t.no, name, pool });
      }
      if (picks.length) changed();
      return picks;
    }
    /** Picks nobody saw (picked again before they landed): back in the draw. */
    function unpickTeams(no, names) { teamsPicked.delete(no); for (const n of names || []) matesPicked.delete(lower(n)); }

    // ---------- team boards (StudentClass.TeamBoards.cs) ----------

    const MaxTeamItems = 5000, MaxTeamBytes = 24000000, MaxItemBytes = 300000;
    const hex = (n) => { let h = ''; for (let i = 0; i < n; i++) h += '0123456789abcdef'[randomInt(16)]; return h; };

    /** Starts or ends team boards (they need teams). What's wrong, or null. */
    function setTeamBoards(on) {
      on = !!on;
      if (on && !teams) return 'Make teams first.';
      if (teamBoardsOn === on) return null;
      teamBoardsOn = on;
      if (on) { noteGo(); for (const t of teams) boardFor(t.no); } // teams start working together
      for (const s of followers()) sendTeam(s); // each Chromebook switches boards
      changed();
      return null;
    }

    /** A team's board (made, with one blank page, the first time). */
    function boardFor(no) {
      let tb = teamBoards.get(no);
      if (tb) return tb;
      tb = {
        board: {
          key: 'team-' + no, name: `Team ${no}`, approved: true, boardId: 'team-' + no, link: null,
          state: { pages: [{ bg: 'white', h: 1080, items: [] }], cur: 0 }, images: {}, thumb: null, updated: 0, worked: 0, teacherInk: [],
        },
        owners: new Map(), mates: new Map(), bytes: 0,
      };
      teamBoards.set(no, tb);
      return tb;
    }
    function teamBoardByKey(key) {
      if (typeof key !== 'string' || !/^team-\d+$/.test(key)) return null;
      return teamBoards.get(Number(key.slice(5))) || null;
    }
    /** The team board this student works on now, or null. */
    function teamBoardOf(s) { const t = teamBoardsOn ? teamOf(s.name) : null; return t ? boardFor(t.no) : null; }
    const indexOfTid = (items, tid) => items.findIndex((i) => i && i.tid === tid);
    const teamMates = (no, but) => followers().filter((f) => f !== but && (teamOf(f.name) || {}).no === no);

    /** The team board as this student's whiteboard loads it: their own marks unlocked, everyone else's locked. */
    function teamBoardFor(s) {
      const tb = teamBoardOf(s), team = teamOf(s.name);
      if (!tb || !team) return null;
      let mate = tb.mates.get(s.key);
      if (!mate) { mate = hex(8); tb.mates.set(s.key, mate); }
      const state = JSON.parse(J(tb.board.state));
      for (const p of state.pages || []) for (const o of (p && p.items) || []) if (o && typeof o.tid === 'string' && tb.owners.get(o.tid) === s.key) delete o.by;
      return J({ t: 'board', data: { id: tb.board.boardId, name: tb.board.name, state, images: tb.board.images }, team: { no: team.no, mate } });
    }

    /** A whiteboard item a student may put on a team board: a stroke, shape, text or group of them (no pictures). */
    function checkTeamItem(o) {
      if (!o || typeof o !== 'object' || Array.isArray(o) || !ItemTypes.includes(o.type)) return null;
      const json = J(o);
      if (json.length > MaxItemBytes || json.includes('"type":"image"')) return null;
      const copy = JSON.parse(json);
      delete copy.by; delete copy.tid;
      return copy;
    }

    /** A student's marks on their team's board: each checked (their own marks only), kept, and passed to their
     *  teammates and the teacher. Answers an error for the student, or null. */
    function teamOps(s, msg) {
      const tb = teamBoardOf(s), team = teamOf(s.name);
      if (!tb || !team) return J({ t: 'error', why: 'noteam' });
      if (viewOnly.has(s.key)) return J({ t: 'notice', text: 'Your teacher has made the team board view only for you.' });
      const mate = tb.mates.get(s.key);
      if (!mate) return null; // not loaded yet
      const board = tb.board, pages = board.state.pages;
      const others = teamMates(team.no, s);
      let done = 0;
      for (const op of Array.isArray(msg.ops) ? msg.ops : []) {
        if (!op || typeof op !== 'object' || ++done > 60) break;
        const id = op.id;
        if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,24}$/.test(id)) continue;
        const tid = mate + '_' + id;
        const owner = tb.owners.get(tid);
        if (owner && owner !== s.key) continue; // someone else's: never
        if (op.op === 'erase') {
          if (!owner) continue;
          for (const p of pages) {
            const k = p && Array.isArray(p.items) ? indexOfTid(p.items, tid) : -1;
            if (k >= 0) { tb.bytes -= J(p.items[k]).length; p.items.splice(k, 1); }
          }
          tb.owners.delete(tid);
          s.worked = now(); // their own work on the team's board
          for (const o of others) send(o.link, J({ t: 'tink', op: 'erase', tid }));
          continue;
        }
        if (op.op !== 'add' && op.op !== 'update') continue;
        const item = checkTeamItem(op.item);
        if (!item) continue;
        stripStudentLinks(item); // links are the teacher's
        item.id = id;
        item.tid = tid;
        item.by = 'mate';
        const size = J(item).length;
        let list = null, at = -1, pageNo = 0; // where it is now (a change keeps its place), or a new one on the page given
        for (let i = 0; i < pages.length && !list; i++) {
          const its = pages[i] && pages[i].items;
          const k = Array.isArray(its) ? indexOfTid(its, tid) : -1;
          if (k >= 0) { list = its; at = k; pageNo = i; }
        }
        if (list) {
          tb.bytes += size - J(list[at]).length;
          list[at] = item;
        } else {
          pageNo = Number.isInteger(op.page) ? op.page : -1;
          const target = pageNo >= 0 && pageNo < pages.length && pages[pageNo] && pages[pageNo].items;
          if (!Array.isArray(target)) continue;
          if (tb.owners.size >= MaxTeamItems || tb.bytes + size > MaxTeamBytes) return J({ t: 'notice', text: 'Your team’s board is full.' });
          target.push(item);
          tb.bytes += size;
          tb.owners.set(tid, s.key);
        }
        s.worked = now();
        const json = J({ t: 'tink', op: list ? 'update' : 'add', tid, page: pageNo, item });
        for (const o of others) send(o.link, json);
      }
      if (typeof msg.thumb === 'string' && msg.thumb.length < 400000 && msg.thumb.startsWith('data:image/')) board.thumb = msg.thumb;
      if (Number.isInteger(msg.cur)) board.state.cur = Math.min(Math.max(msg.cur, 0), Math.max(0, pages.length - 1));
      board.updated = now();
      saved(board);
      changed(); // (the grid's "Not started": they've worked)
      return null;
    }

    /** The teacher writes on a team board (or takes a mark back): it goes to every member at once. */
    function teamTeacherMark(tb, op) {
      const pages = tb.board.state.pages;
      if (op.op === 'erase' || op.op === 'update') {
        if (tb.owners.get(op.tid) !== 'teacher') return null;
        let found = false;
        for (const p of pages) {
          const k = p && Array.isArray(p.items) ? indexOfTid(p.items, op.tid) : -1;
          if (k < 0) continue;
          if (op.op === 'erase') p.items.splice(k, 1); else p.items[k] = JSON.parse(J(op.item));
          found = true;
          if (op.op === 'update') break;
        }
        if (op.op === 'erase') tb.owners.delete(op.tid);
        else if (!found) return null;
      } else {
        const page = Math.min(Math.max(op.page || 0, 0), pages.length - 1);
        pages[page].items.push(JSON.parse(J(op.item)));
        tb.owners.set(op.tid, 'teacher');
      }
      const no = Number(tb.board.key.slice(5));
      const json = J({ ...op, t: 'tink' });
      if (teamBoardsOn) for (const s of teamMates(no, null)) send(s.link, json);
      return op.tid;
    }

    /** The teacher removes a mark from a team board, whoever made it: gone for everyone on the team. */
    function teamRemove(boardKey, tid) {
      const tb = teamBoardByKey(boardKey);
      if (!tb || typeof tid !== 'string' || !tid || tid.length > 60) return false;
      let found = false;
      for (const p of tb.board.state.pages) {
        const k = p && Array.isArray(p.items) ? indexOfTid(p.items, tid) : -1;
        if (k >= 0) { tb.bytes -= J(p.items[k]).length; p.items.splice(k, 1); found = true; }
      }
      if (!found) return false;
      tb.owners.delete(tid);
      const no = Number(tb.board.key.slice(5));
      if (teamBoardsOn) { const json = J({ t: 'tink', op: 'erase', tid }); for (const s of teamMates(no, null)) send(s.link, json); }
      tb.board.updated = now();
      saved(tb.board);
      return true;
    }

    /** A student watching their team's board only (can't draw on it), or drawing again. Their marks stay. */
    function setViewOnly(name, on) {
      const s = [...students.values()].find((x) => x.approved && same(x.name, name));
      if (!s || (on ? viewOnly.has(s.key) : !viewOnly.has(s.key))) return;
      if (on) viewOnly.add(s.key); else viewOnly.delete(s.key);
      sendTeam(s);
      changed();
    }

    /** A page the teacher sent, added to team boards (all of them, or one team's). */
    function addTeamPage(team, page, images, sid) {
      for (const t of teams || []) {
        if (team !== 0 && t.no !== team) continue;
        const tb = boardFor(t.no);
        const copy = JSON.parse(J(page));
        for (const o of Array.isArray(copy.items) ? copy.items : []) {
          if (!o || typeof o !== 'object') continue;
          const tid = 'p' + hex(16); // the teacher's: locked for everyone
          o.tid = tid;
          o.by = 'teacher';
          tb.owners.set(tid, 'teacher');
        }
        tb.board.state.pages.push(copy);
        for (const [id, url] of Object.entries(images)) if (typeof url === 'string') tb.board.images[id] = url;
        const json = J({ t: 'page', sid, page: copy, images });
        for (const s of followers()) if ((teamOf(s.name) || {}).no === t.no) send(s.link, json);
      }
    }

    /** Who made each mark on a team board (for the teacher only): tid → name ("Teacher" for theirs). */
    function ownersOf(tb) {
      const names = {};
      for (const [tid, key] of tb.owners) names[tid] = key === 'teacher' ? 'Teacher' : students.has(key) ? students.get(key).name : 'Left the class';
      return names;
    }
    /** For the tests: the teams as "1: Ava 1, Ben 2 | 2: …". */
    function teamsText() { return teams ? teams.map((t) => `${t.no}: ` + t.members.map((m) => `${m.name} ${m.seat}`).join(', ')).join(' | ') : ''; }
    /** For the tests: a team board's items, as "who:type" in order, page by page. */
    function teamBoardText(no) {
      const tb = teamBoards.get(no);
      if (!tb) return '';
      return tb.board.state.pages.map((p, i) => `${i}: ` + p.items.map((it) => {
        const k = tb.owners.get(it.tid);
        return `${k ? (k === 'teacher' ? 'teacher' : (students.get(k) || {}).name || '?') : '?'}:${it.type}`;
      }).join(', ')).join(' | ');
    }

    /** Something for every student in class (the timer, say). */
    function toAll(msg) { if (msg && msg.t === 'timer') timerForCenters(msg); const json = typeof msg === 'string' ? msg : J(msg); for (const s of followers()) send(s.link, json); }

    // ---------- Raise hand (StudentClass.Hands.cs) ----------
    // A student's tap only puts their hand up or down; this decides when to chime: one chime per student, then quiet
    // (raising again soon after lowering is silent); at most one chime per gap for the whole class (a hand raised
    // meanwhile chimes when the gap is over); a reminder for a hand that waited a while. Notes go to the teacher's own
    // screens only. o.handRules() → {quiet, gap, reminder} in ms (the teacher's settings), o.handChime(why).
    const hands = new Map();   // key → {up, since, order, note, raises, lowered, owed, reminded}
    const handOff = new Set(); // students whose hand button the teacher switched off
    let lastChime = -Infinity, raiseCount = 0;
    const AtOnce = 5000;       // raised this soon after a chime: that chime was for this hand too
    const handRules = () => ({ quiet: 3 * 60000, gap: 15000, reminder: 2 * 60000, ...(o.handRules ? o.handRules() : {}) });
    const handAllowed = (key) => !off.has('hand') && !handOff.has(key);

    /** Plain text on one line, at most 80 characters. */
    function cleanNote(note) {
      if (typeof note !== 'string' || !note.trim()) return '';
      // eslint-disable-next-line no-control-regex
      let clean = note.normalize().replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ').split(' ').filter(Boolean).join(' ');
      if (clean.length > MaxNoteLength) clean = clean.slice(0, MaxNoteLength).trimEnd();
      if (/[\ud800-\udbff]$/.test(clean)) clean = clean.slice(0, -1);
      return clean;
    }
    function lowerOne(h, t) { h.up = false; h.lowered = t; h.owed = false; h.note = ''; }
    function tryChime(t, rules, why) {
      if (t - lastChime < rules.gap) return null;
      lastChime = t;
      for (const h of hands.values()) h.owed = false;
      return why;
    }
    function sendHand(s) {
      const h = hands.get(s.key);
      const up = !!(h && h.up);
      send(s.link, J({ t: 'hand', up, note: up ? h.note : '', allowed: handAllowed(s.key) }));
    }

    /** A student puts their hand up (with a few words, or none) or down. Ignored when switched off. */
    function setHand(s, up, note) {
      if (!s.approved || !students.has(s.key)) return;
      if (up && !handAllowed(s.key)) { sendHand(s); return; }
      let h = hands.get(s.key);
      if (!h) { h = { up: false, since: 0, order: 0, note: '', raises: 0, lowered: null, owed: false, reminded: false }; hands.set(s.key, h); }
      const t = now();
      let chime = null;
      if (up) {
        h.note = cleanNote(note);
        if (!h.up) {
          const rules = handRules();
          h.up = true; h.since = t; h.order = ++raiseCount; h.raises++; h.reminded = false;
          const quiet = h.lowered != null && t - h.lowered < rules.quiet;
          const withLast = t - lastChime < AtOnce;
          h.owed = !quiet && !withLast;
          if (h.owed) chime = tryChime(t, rules, 'raised');
        }
      } else if (h.up) lowerOne(h, t);
      sendHand(s);
      if (chime) tell('handChime', chime);
      changed();
    }

    /** The teacher lowers one hand (key) or every hand (null). */
    function lowerHand(key) {
      const t = now();
      for (const [k, h] of hands) if (h.up && (key == null || k === key)) { lowerOne(h, t); const s = students.get(k); if (s) sendHand(s); }
      changed();
    }

    /** The teacher switches one student's hand button off or on (lowering their hand when off). */
    function allowHand(key, on) {
      const s = students.get(key);
      if (!s) return;
      if (on) handOff.delete(key);
      else { handOff.add(key); const h = hands.get(key); if (h && h.up) lowerOne(h, now()); }
      sendHand(s);
      changed();
    }

    /** Once a second while the class is open: a hand that waited through the gap chimes now; a reminder per raise. */
    function handTick() {
      if (!isOpen) return;
      const t = now(), rules = handRules();
      const up = [...hands.values()].filter((h) => h.up);
      let chime = up.some((h) => h.owed) ? tryChime(t, rules, 'raised') : null;
      const due = up.filter((h) => !h.reminded && t - h.since >= rules.reminder);
      if (!chime && due.length && (chime = tryChime(t, rules, 'reminder'))) for (const h of due) h.reminded = true;
      else if (chime) for (const h of due) h.reminded = true; // one chime does for both
      if (chime) tell('handChime', chime);
    }

    /** The hands up, in the order raised: for the teacher (with notes) or for the whiteboard (without). */
    function handsFor(notes) {
      const t = now();
      return [...hands.entries()].filter(([k, h]) => h.up && students.has(k)).sort((a, b) => a[1].order - b[1].order)
        .map(([k, h]) => ({ key: k, name: students.get(k).name, waited: Math.max(0, Math.floor((t - h.since) / 1000)), note: notes ? h.note : '', raises: h.raises }));
    }
    function resetHands() { hands.clear(); handOff.clear(); lastChime = -Infinity; }

    // ---------- flashcards: a word set from the board, on each student's screen to practice at their own pace ----------
    // The teacher sees only how many have finished (known every card once), not who; nothing is kept.
    let cards = null; // { id, title, words: [[word, meaning]…], side: 'w' or 'd' (what shows first), known: key → how many }
    let cardsNo = 0;
    const cardsJson = () => J(cards ? { t: 'cards', id: cards.id, title: cards.title, words: cards.words, side: cards.side } : { t: 'cards', id: 0 });
    /** Gives them to everyone (o: title, words, side), or takes them back (null). What's wrong, or null. */
    function giveCards(o) {
      if (!o) {
        if (!cards) return null;
        cards = null;
      } else {
        if (!isOpen) return 'Open the class first (Class tools → Students).';
        const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
        const words = (Array.isArray(o.words) ? o.words : []).slice(0, 40).filter(Array.isArray).map((w) => [clean(w[0], 60), clean(w[1], 180)]).filter((w) => w[0] && w[1]);
        if (!words.length) return 'There are no words in that set.';
        cards = { id: ++cardsNo, title: clean(o.title, 60), words, side: o.side === 'd' ? 'd' : 'w', known: new Map() };
      }
      const json = cardsJson();
      for (const s of followers()) send(s.link, json);
      changed();
      return null;
    }
    function cardsKnown(s, msg) {
      if (!cards || msg.id !== cards.id) { send(s.link, cardsJson()); return; }
      const n = Number.isInteger(msg.known) ? Math.max(0, Math.min(cards.words.length, msg.known)) : 0;
      const was = cards.known.get(s.key) || 0;
      if (n > was) { cards.known.set(s.key, n); s.worked = now(); changed(); } // (going through them again doesn't undo a finish)
    }
    function cardsStatus() {
      if (!cards) return null;
      const here = [...students.values()].filter((s) => s.approved), n = cards.words.length;
      return { id: cards.id, title: cards.title, n, of: here.length, done: here.filter((s) => cards.known.get(s.key) === n).length, started: here.filter((s) => cards.known.has(s.key)).length };
    }

    // ---------- Eyes up (StudentClass.Eyes.cs): every student's screen says "Eyes on the teacher" ----------
    let eyesUp = false;
    function setEyesUp(on) {
      on = !!on && isOpen;
      if (eyesUp === on) return;
      eyesUp = on;
      const json = J({ t: 'eyes', on });
      for (const s of followers()) send(s.link, json);
      changed();
    }

    // ---------- The class wall (StudentClass.Wall.cs) ----------
    // A whiteboard page with a note for each student (or Notice and Wonder: two each; or a parking lot: notes appear when
    // written, up to WallLotCap each). The whiteboard owns the page: it says which wall is on the page it's on now
    // (setWall, from its pageWall) and does what it's asked (o.wallCommand(cmd): add, write, post, remove…). Here: who
    // owns which note, and the checks on every student's writing (their own note, writing on, what a note can hold).
    // Each student hears only which notes are theirs; names reach the teacher's screens only.
    // Your own columns (layout 'cols'): 2 to 4 headings, a note for each student under each (kinds c1, c2, c3, c4).
    // A wall can have a question (q, on the page and over each student's note while they write). Covered: every note is
    // just its paper on the whiteboard and on students' screens until the teacher shows the wall; each student still sees
    // their own (its words and drawing come from here: the whiteboard's copy for students has neither).
    let wall = null;                 // {id, writing, names, layout, cols, q, cover, big, notes: [{id, name, hidden, text, ink, kind, fill}]}
    const wallStrokes = new Map();   // note id → its drawing, while the wall is covered
    const wallAsked = new Set();     // "wall|name": a note asked of the whiteboard for someone without one
    const wallPosting = new Map();   // parking lot: lower-case name → notes asked for, not on the wall yet
    const wallLayout = (l) => (l === 'nw' || l === 'lot' || l === 'cols' ? l : 'grid');
    const wallKinds = (w) => (w.layout === 'nw' ? ['n', 'w'] : w.layout === 'cols' ? w.cols.map((_, i) => 'c' + (i + 1)) : w.layout === 'lot' ? [] : ['']);
    const wallKind = (k) => (/^(n|w|c[1-4])$/.test(k) ? k : '');
    /** A column's heading, short (I notice, I wonder, or the teacher's own); '' for a note with no column. */
    const wallHeading = (w, kind) => (kind === 'n' ? 'I notice' : kind === 'w' ? 'I wonder' : /^c/.test(kind) ? w.cols[Number(kind[1]) - 1] || '' : '');
    const wallFill = (f) => (typeof f === 'string' && WallFills.includes(f.toLowerCase()) ? f.toLowerCase() : null);

    /** The teacher's own column headings: 2 to 4 that aren't blank, or none. */
    function cleanWallCols(cols) {
      const out = (Array.isArray(cols) ? cols : []).slice(0, 4).map((c) => Polls.cleanText(typeof c === 'string' ? c : '', MaxWallHeading)).filter(Boolean);
      return out.length >= 2 ? out : [];
    }

    function readWall(w) {
      if (!w || typeof w !== 'object' || typeof w.id !== 'string' || !w.id || w.id.length > 40) return null;
      const out = {
        id: w.id, writing: w.writing === true, names: w.names === true, layout: wallLayout(w.layout), cols: cleanWallCols(w.cols),
        q: Polls.cleanText(typeof w.q === 'string' ? w.q : '', MaxWallQuestion), cover: w.cover === true, big: typeof w.big === 'string' ? w.big.slice(0, 40) : '', notes: [],
      };
      if (out.layout === 'cols' && out.cols.length < 2) out.layout = 'grid';
      for (const n of Array.isArray(w.notes) ? w.notes : []) {
        if (!n || typeof n.id !== 'string' || !n.id || n.id.length > 40 || out.notes.length >= MaxWallNotes) continue;
        const text = typeof n.text === 'string' ? n.text : '';
        if (Array.isArray(n.strokes)) wallStrokes.set(n.id, cleanWallInk(n.strokes) || []);
        out.notes.push({
          id: n.id, name: String(n.name || '').trim(), hidden: n.hidden === true, text: text.slice(0, MaxWallText),
          ink: n.ink === true, kind: wallKind(n.kind), fill: wallFill(n.fill) || '',
        });
      }
      if (!out.cover) wallStrokes.clear();
      return out;
    }

    /** The whiteboard says which wall is on its page now (or none): students learn which notes are theirs, and anyone
     *  in the class without a note gets one (the whiteboard is asked to add it). */
    function setWall(w) {
      wall = readWall(w);
      if (wall && isOpen) lessonWalls.add(wall.id); // for the lesson's poll report
      wallPosting.clear(); // (the whiteboard's word on what's there now)
      for (const s of followers()) sendWall(s);
      const ask = wallAsk();
      if (ask) tell('wallCommand', ask);
      changed();
    }

    /** The names to add to the wall (students in the class without a note), as a whiteboard command, or null. */
    function wallAsk() {
      if (!wall) return null;
      const kinds = wallKinds(wall);
      const add = [...students.values()].filter((s) => s.approved).map((s) => s.name)
        .filter((n) => kinds.some((k) => !wall.notes.some((x) => same(x.name, n) && x.kind === k)))
        .filter((n) => { const k = wall.id + '|' + n.toLowerCase(); if (wallAsked.has(k)) return false; wallAsked.add(k); return true; })
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
      return add.length ? { type: 'wall', cmd: 'add', wall: wall.id, names: add } : null;
    }

    /** A student (back) in the class: their notes, and a note if they have none yet. */
    function wallWelcome(s) {
      sendWall(s);
      const ask = wallAsk();
      if (ask) tell('wallCommand', ask);
    }

    /** Which notes are this student's (never anyone else's names), and whether they can write now. */
    function sendWall(s) {
      if (!s.approved) return;
      const w = wall;
      const mine = w ? w.notes.filter((n) => same(n.name, s.name)).map((n) => ({
        id: n.id, text: n.text, hidden: n.hidden, kind: n.kind, fill: n.fill, head: wallHeading(w, n.kind) || undefined,
        strokes: w.cover && n.ink ? wallStrokes.get(n.id) || [] : undefined, // (covered: the page they watch has only its paper)
      })) : null;
      const said = J({
        t: 'wall', on: !!w, id: w ? w.id : null, writing: !!(w && w.writing && following), mine, name: s.name,
        layout: w ? w.layout : null, cap: w && w.layout === 'lot' ? WallLotCap : 0, fills: WallFills,
        q: w ? w.q : '', cover: !!(w && w.cover),
      });
      if (s.wallSaid === said && s.wallLink === s.link) return; // (someone else wrote: nothing new for them)
      s.wallSaid = said;
      s.wallLink = s.link;
      send(s.link, said);
    }

    /** Words for a note: up to 280 characters and 12 lines, no control characters. */
    function cleanWallText(text) {
      if (typeof text !== 'string' || !text) return '';
      // eslint-disable-next-line no-control-regex
      const clean = text.replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, '').split('\n').slice(0, 12).join('\n');
      return clean.slice(0, MaxWallText);
    }

    /** A note's drawing: strokes of points inside the note (0–1), in the wall's colors. Null if it's too big. */
    function cleanWallInk(strokes) {
      if (!Array.isArray(strokes)) return [];
      if (strokes.length > MaxWallStrokes || J(strokes).length > MaxWallInkChars) return null;
      const out = [];
      for (const st of strokes) {
        if (!st || !Array.isArray(st.p) || st.p.length < 2 || st.p.length > MaxWallPoints) continue;
        const color = WallInk.includes(st.c) ? st.c : '#1f2328';
        const width = Number.isFinite(st.w) ? Math.min(16, Math.max(1, st.w)) : 3;
        const pts = [];
        let ok = true;
        for (const v of st.p) { if (typeof v !== 'number' || Number.isNaN(v)) { ok = false; break; } pts.push(Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4); }
        if (!ok || pts.length % 2 !== 0) continue;
        out.push({ c: color, w: width, p: pts });
      }
      return out;
    }

    /** A student writes or draws on their note (or posts a new one, in a parking lot). Checked here, then the
     *  whiteboard is asked to put it on the page. Returns a message for the student, or null. */
    function wallWrite(s, msg) {
      const notice = (text) => J({ t: 'notice', text });
      if (!s.approved || !wall || msg.wall !== wall.id) return notice('The class wall isn’t on the board now.');
      if (!wall.writing || !following) return notice('Your teacher has stopped writing on the wall for now.');
      const text = cleanWallText(msg.text);
      const ink = cleanWallInk(msg.ink);
      if (ink == null) return notice('That drawing is too big for a note.');
      const fill = wallFill(msg.fill);
      const empty = !text.trim() && ink.length === 0;
      let cmd;
      if (msg.note === 'new') { // the parking lot: a new note, only once there's something on it
        if (wall.layout !== 'lot') return notice('You can only write on your own note.');
        if (empty) return null;
        const key = s.name.toLowerCase();
        const have = wall.notes.filter((n) => same(n.name, s.name)).length + (wallPosting.get(key) || 0);
        if (have >= WallLotCap) return notice(`You have ${WallLotCap} notes already. Change or delete one of them.`);
        if (wall.notes.length + [...wallPosting.values()].reduce((a, b) => a + b, 0) >= MaxWallNotes) return notice('The parking lot is full.');
        wallPosting.set(key, (wallPosting.get(key) || 0) + 1);
        s.worked = now();
        cmd = { type: 'wall', cmd: 'post', wall: wall.id, name: s.name, text, ink, fill };
      } else {
        const note = wall.notes.find((n) => n.id === msg.note);
        if (!note || !same(note.name, s.name)) return notice('You can only write on your own note.');
        if (note.hidden) return notice('Your teacher has hidden your note for now.');
        if (wall.layout === 'lot' && (empty || msg.delete === true)) { // the parking lot: an empty note goes
          wall.notes.splice(wall.notes.indexOf(note), 1);
          cmd = { type: 'wall', cmd: 'remove', wall: wall.id, note: note.id };
        } else {
          note.text = text;
          note.ink = ink.length > 0;
          if (wall.cover) wallStrokes.set(note.id, ink);
          if (fill) note.fill = fill;
          cmd = { type: 'wall', cmd: 'write', wall: wall.id, note: note.id, text, ink, fill };
        }
        s.worked = now(); // their own work
      }
      tell('wallCommand', cmd);
      return null;
    }

    /** The names for a new wall: the class list (so a student who joins later already has a note), and anyone in the
     *  class who isn't on it, A to Z (at most 200). */
    function wallNames() {
      const out = [...names];
      for (const s of students.values()) if (s.approved && !out.some((n) => same(n, s.name))) out.push(s.name);
      const seen = new Set();
      return out.filter((n) => { const k = n.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })).slice(0, 200);
    }

    /** The wall for the teacher's Class tools: each note's name (only on the teacher's own screens), words, drawing, hidden. */
    function wallStatus(withNames) {
      if (!wall) return null;
      const shut = wall.cover && !withNames; // (covered: the whiteboard's own panel, which the class sees, has no words either)
      return {
        id: wall.id, writing: wall.writing, names: wall.names, layout: wall.layout, cols: wall.cols, q: wall.q, cover: wall.cover, big: wall.big,
        ...wallProgress(withNames),
        notes: wall.notes.map((n, i) => ({
          id: n.id, name: withNames ? n.name : null, no: i + 1, hidden: n.hidden, text: shut ? '' : n.text, ink: shut ? false : n.ink, kind: n.kind,
          head: wallHeading(wall, n.kind), done: noteDone(n),
          here: [...students.values()].some((s) => s.approved && same(s.name, n.name)),
        })),
      };
    }

    const noteDone = (n) => !!n.text.trim() || n.ink;
    /** Who has written: how many of the students here have something on every note of theirs (a parking lot: on one),
     *  and, for the teacher's own screens, who hasn't yet, with the columns still empty if they've started. */
    function wallProgress(withNames) {
      const kinds = wall.layout === 'lot' ? null : wallKinds(wall);
      const people = [...students.values()].filter((s) => s.approved).sort(byName);
      const left = [];
      for (const s of people) {
        const has = new Set(wall.notes.filter((n) => same(n.name, s.name) && noteDone(n)).map((n) => n.kind));
        const missing = kinds ? kinds.filter((k) => !has.has(k)) : has.size ? [] : [''];
        if (missing.length) left.push({ name: s.name, missing: has.size ? missing.map((k) => wallHeading(wall, k)) : [] });
      }
      return { wrote: people.length - left.length, of: people.length, toGo: withNames ? left : null };
    }

    /** The class closed. The wall stays (it's on the whiteboard's page, so the next lesson's class gets each note back). */
    function resetWall() { wallAsked.clear(); wallPosting.clear(); lessonWalls.clear(); }
    /** The class walls on the whiteboard during this class (their ids), for the lesson's poll report. */
    const lessonWalls = new Set();

    /** For the tests: who owns each note, and its words ("Ava=hello | Ben="). */
    function wallText() {
      return wall ? wall.notes.map((n) => `${n.name}${n.kind ? '/' + n.kind : ''}=${n.text}${n.ink ? '+ink' : ''}${n.hidden ? ' (hidden)' : ''}`).join(' | ') : '';
    }

    return {
      setWall, wallWrite, wallNames, wallText, lessonWallIds: () => [...lessonWalls], get wallId() { return wall ? wall.id : null; },
      setSelfCheck: (on) => book.setSelfCheck(on), get selfCheck() { return book.selfCheck; },
      giveCards, setGoal: (target) => { if (isOpen) book.setGoal(target); },
      lowerHand, allowHand, setEyesUp, handTick, get eyesUp() { return eyesUp; },
      handsUp: () => [...hands.values()].filter((h) => h.up).length,
      /** The boards kept from last time for the next open to hand out (keptboards.js), which the open class has, what to keep. */
      set nextBoards(set) { nextBoards = set || null; }, get backId() { return back ? back.id : null; }, boardsToKeep, forgetBack,
      open, close, snapshot, snapshotMark, restore, updateList, connection, approve, approveAll, remove, allow, showJoin, lobbyTick, status, people,
      setFollow, fromBoard, sendPage, setPace, setDrawing, setKeepDrawing, setRange, useLessonPages, teacherAt, lessonPages,
      lessonHide, lessonChanged, toAll, polls: book, allDaysReport, clearKept, grid, gridNews, show, compare, shownNow, boardsToSave, boardPage,
      makeTeams, pickTeam, pickFromEach, unpickTeams, resetTeamPicks: () => { resetTeamPicks(); changed(); }, startCenters, endCenters, moveToTeam, swapSeats, clearTeams, showTeams, setTeamBoards, setViewOnly, teamRemove, teamsText, teamBoardText,
      teamsNow: () => (teamsShown ? teamsBoardJson() : null),
      set sendToTeam(n) { sendToTeam = Number.isInteger(n) && n > 0 ? n : 0; },
      get following() { return following; }, get lessonLive() { return liveSaid; },
      get isOpen() { return isOpen; }, get code() { return code; }, get className() { return className; },
      get rosterId() { return rosterId; }, get joinShown() { return joinShown; },
      /** For the Windows tests (SharedClassForTests.cs): what they ask of the C# class for one student, by key. */
      test: {
        welcome: (key) => { const s = students.get(key); if (s) welcome(s); },
        /** A message as from this student's page, connected or not (the C# class's AnswerPoll, SetHand…): its reply. */
        as: (key, msg) => { const s = students.get(key); return s ? connection({ send: () => {}, close: () => {} }, s).handle(msg) : null; },
        wallWriteAs: (name, msg) => { const s = [...students.values()].find((x) => x.approved && same(x.name, name)); return s ? wallWrite(s, msg) : null; },
        teacherMark: (key, msg) => { const s = findBoard(key); return s ? teacherMark(s, msg) : null; },
        boardForTeacher: (key, sentId) => { const s = findBoard(key); if (!s) return null; if (!testSent.has(sentId)) testSent.set(sentId, new Set()); return boardForTeacher(s, testSent.get(sentId)); },
        teamBoardFor: (key) => { const s = students.get(key); return s && s.approved ? teamBoardFor(s) : null; },
        rosterJson: () => rosterJson(),
        shownJson: () => J(shownJson()),
        isViewOnly: (name) => [...students.values()].some((s) => viewOnly.has(s.key) && same(s.name, name)),
        approved: (key) => { const s = findBoard(key); return s ? J({ key: s.key, name: s.name }) : null; }, // (a student let in, or a team board)
        sendPage: (page, images) => J(sendPage(page, images)),
        state: () => J({
          following, drawing, ownPace, startBlank, rangeFrom, rangeTo, keepDrawing, shownKey, compareKeys, eyesUp, lessonLive: liveSaid,
          sharedImageCount: sharedByName.size, allowed: Object.fromEntries(ToolKeys.map((k) => [k, !isOff(k)])),
        }),
        lessonForTest: () => J(Object.fromEntries([...lesson].map(([k, lp]) => [k, lp.sid]))),
        sendMissedPages: (key) => { const s = students.get(key); if (s) sendMissedPages(s); },
        board: (key) => { const s = students.get(key); return s ? board(s) : null; },
        compareJson: () => J(compareJson()),
        picturesOf: (name) => { const s = [...students.values()].find((x) => x.name === name); return J(s ? [Object.keys(s.images).filter((k) => s.sharedIds.has(k)).length, Object.keys(s.images).filter((k) => !s.sharedIds.has(k)).length] : [0, 0]); },
        studentItem: (item) => { const copy = JSON.parse(J(item)); stripStudentLinks(copy); return J(copy); },
        showScroll: (y) => showScroll(y),
        teamBoardsOn: () => teamBoardsOn,
      },
      /** For the tests: a student's saved board (null if none). */
      boardOf: (name) => { const s = [...students.values()].find((x) => x.name === name); return s ? s.state : null; },
    };
  }

  return { StudentClass, MaxStudents, MaxBoardBytes, MaxBadCodes, MaxSentPageBytes, ToolKeys, CodeLetters, LobbyRemind, LobbyGap, WallFills, WallLotCap, MaxWallText };
});
