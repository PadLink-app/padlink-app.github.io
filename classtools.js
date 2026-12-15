// Class tools' student messages and the whiteboard's posts about the class, for any host of the shared class
// (students.js): PadLink in Chrome (go/students-host.js) and the Windows app (Classroom/ClassEngine.cs, on V8) give it the
// class and a host, and it does the rest the same way on both. The host does what only it can: the whiteboard
// (deliver), the panels (news, reply), its own settings (get/set), opening a class (class lists, being reachable),
// Send my page, files and reports, and the class wall's ids.
//
// host = {
//   deliver(cmd)            a command for the whiteboard (an object)
//   reply(msg, by)          a message for the one who asked ('board': the whiteboard's panel; 'pad': the iPad)
//   news()                  every panel hears how the class stands
//   get(key) / set(key, v)  the host's own settings: pollShuffle, lobbyPcChime, handPcChime, studentsKeepDraw,
//                           studentsSelfCheck (booleans), studentToolsOff (a list)
//   pollSound(on)           the timer's chime switch also does a poll's time up
//   showBoard()             optional: put the whiteboard up for the class (Windows opens it if it's closed)
//   open(m, by)             opens the class with m.id's class list (may be async); returns a notice text or null
//   closing()               optional: before the class closes (stop listing its code)
//   joinChanged()           optional: the join code shown or hidden
//   sendPage(team)          Send my page: asks the whiteboard; returns a problem (text) or null
//   exportPolls(names, by)  the lesson's polls as CSV; returns the notice text
//   pollReport(m, by)       the poll report (m.names, m.allDays); the host makes and saves it, and tells the asker
//   wallReport(ids, names, by) / wallData(m, by)   a class wall's report: asked, then the whiteboard's walls come
//   wallId()                a new class wall's id ("w" and 10 hex digits)
// }
// The host keeps the board's prepared polls etc. for its status: board.pagePoll, board.boardPolls, board.boardResume,
// board.boardWalls (kept here, read by the host).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.PadCore = root.PadCore || {}).ClassTools = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const POLL = new Set(['pollStart', 'pollClose', 'pollTime', 'pollShow', 'pollEnd', 'pollCorrect', 'pollReveal', 'pollOnBoard', 'pollStar',
    'pollHide', 'pollSpot', 'pollShowAnswers', 'studentsCompareStop', 'pollBg', 'lessonShow', 'resultsScroll', 'pollExport', 'pollReport',
    'pollHistoryClear', 'pagePoll', 'boardPolls', 'boardResume', 'boardPollGo', 'boardPollSave']);
  const WALL = new Set(['pageWall', 'boardWalls', 'wallReport', 'wallData', 'wall']);
  const HAND = new Set(['handLower', 'handAllow', 'handPcChime']);
  const int = (v) => Number.isInteger(v);

  function create(cls, host) {
    const board = { pagePoll: null, boardPolls: null, boardResume: null, boardWalls: null };
    const notice = (text, by) => host.reply({ t: 'notice', text }, by);
    const showBoard = () => { if (host.showBoard) host.showBoard(); };

    function poll(m, by) {
      const p = cls.polls;
      const sound = () => { if (typeof m.pcSound === 'boolean') host.pollSound(m.pcSound); };
      switch (m.t) {
        case 'pollStart': {
          sound();
          const problem = p.start({
            kind: m.kind, count: m.count, seconds: m.seconds, question: m.question, answers: m.answers, correct: m.correct, answer: m.answer,
            shuffle: m.shuffle === true, board: m.board !== false, page: m.page, pageQ: m.pageQ, background: m.background === true, qid: m.qid,
          });
          if (problem) notice(problem, by);
          return;
        }
        case 'pollClose': p.close(); return;
        case 'pollTime': sound(); p.addTime(int(m.seconds) ? m.seconds : 30); return;
        case 'pollShow': if (m.on === true) showBoard(); p.showResults(m.on === true); return;
        case 'pollEnd': p.end(); return;
        case 'pollCorrect': p.setCorrect(int(m.choice) ? m.choice : -1); return;
        case 'pollReveal': p.reveal(m.on === true); return;
        case 'pollOnBoard': p.setOnBoard(m.on === true); return;
        case 'pollStar':
          if (int(m.choice) && !p.star(m.choice, m.on !== false)) notice('Up to 4 answers can be starred: tap a starred one to take it off.', by);
          return;
        case 'pollHide': if (int(m.choice)) p.hideAnswer(m.choice, m.on !== false); return;
        case 'pollSpot': {
          const choices = Array.isArray(m.choices) ? m.choices.slice(0, 20) : [];
          if (choices.length) showBoard();
          p.spot(choices, m.named === true);
          return;
        }
        case 'pollShowAnswers': {
          const keys = Array.isArray(m.keys) ? m.keys.filter((k) => typeof k === 'string') : [];
          if (m.all === true || keys.length) showBoard();
          p.showAnswers(int(m.id) ? m.id : 0, m.all === true ? null : keys, m.named === true);
          return;
        }
        case 'studentsCompareStop': p.showAnswers(0, [], false); cls.compare([], false); return; // drawings or boards
        case 'pollBg': { const bg = int(m.id) ? p.backgroundOf(m.id) : null; if (bg) host.reply(bg, by); return; }
        case 'lessonShow': if (m.on === true) showBoard(); p.showLesson(m.on === true, m.answers === true, int(m.only) ? m.only : 0); return;
        case 'resultsScroll':
          if (typeof m.pos === 'number' && Number.isFinite(m.pos)) host.deliver({ type: 'resultsScroll', pos: Math.min(1, Math.max(0, m.pos)) });
          else if (m.dir === -1 || m.dir === 0 || m.dir === 1) host.deliver({ type: 'resultsScroll', dir: m.dir });
          return;
        case 'pollExport': notice(host.exportPolls(m.names !== false, by), by); return;
        case 'pollReport': host.pollReport(m, by); return;
        case 'pollHistoryClear': {
          const n = cls.clearKept();
          notice(n === 0 ? 'No poll results were kept for this class.' : `Cleared ${n} kept poll result${n === 1 ? '' : 's'} for ${cls.className}.`, by);
          host.news();
          return;
        }
        // The whiteboard's prepared polls (Class tools lists them, and starts or edits them on the whiteboard)
        case 'pagePoll': board.pagePoll = m.poll && typeof m.poll === 'object' && JSON.stringify(m.poll).length <= 16000 ? m.poll : null; host.news(); return;
        case 'boardPolls': board.boardPolls = Array.isArray(m.list) && JSON.stringify(m.list).length <= 200000 ? m.list : null; host.news(); return;
        case 'boardResume': board.boardResume = m.resume && typeof m.resume === 'object' && JSON.stringify(m.resume).length < 2000 ? m.resume : null; host.news(); return;
        case 'boardPollGo': if (int(m.page) && m.page >= 0 && m.page < 10000) host.deliver({ type: 'goPage', page: m.page }); return;
        case 'boardPollSave': {
          if (!m.poll || typeof m.poll !== 'object') return;
          if (JSON.stringify(m.poll).length > 16000) { notice('That poll is too long to save.', by); return; }
          const page = int(m.page) && m.page >= -1 && m.page < 10000 ? m.page : -1;
          const pageQ = int(m.pageQ) && m.pageQ >= -1 && m.pageQ < 20 ? m.pageQ : -1;
          host.deliver({ type: 'pollSave', page, pageQ, poll: m.poll });
          return;
        }
        default:
      }
    }

    /** The Students panel. Returns true if it was one of its messages. */
    function students(m, by) {
      switch (m.t) {
        case 'studentsOpen': {
          const r = host.open(m, by);
          Promise.resolve(r).then((text) => { if (text) notice(text, by); else { showBoard(); cls.showJoin(true); joinChanged(); } });
          return true;
        }
        case 'studentsClose': if (host.closing) host.closing(); cls.close(); joinChanged(); return true;
        case 'studentsJoin': if (m.on === true) showBoard(); cls.showJoin(m.on === true); joinChanged(); return true;
        case 'studentsApprove': if (typeof m.key === 'string') cls.approve(m.key); return true;
        case 'studentsLetIn': cls.approveAll(); return true;
        case 'studentsRemove': if (typeof m.key === 'string') cls.remove(m.key); return true;
        case 'studentsAllow': {
          if (typeof m.key !== 'string' || typeof m.on !== 'boolean') return true;
          const off = cls.allow(m.key, m.on);
          if (off) host.set('studentToolsOff', off);
          return true;
        }
        case 'lobbyPcChime': host.set('lobbyPcChime', m.on === true); host.news(); return true;
        case 'studentsEyes': cls.setEyesUp(m.on === true); return true; // Eyes up: every screen covered (or not)
        // The pace (Pages and pace): You lead (watching, or Let them draw) or Their own pace, on the pages chosen.
        case 'studentsFollow': cls.setDrawing(m.on !== true); return true; // (before 0.58: Follow me)
        case 'studentsDraw': cls.setDrawing(m.on === true); return true;
        case 'studentsPace': cls.setPace(m.own === true); return true;
        case 'studentsRange': cls.setRange(int(m.from) ? m.from : 0, int(m.to) ? m.to : 0); return true;
        case 'studentsKeepDraw': host.set('studentsKeepDraw', m.on === true); cls.setKeepDrawing(m.on === true); host.news(); return true;
        case 'studentsLessonAll': cls.useLessonPages(); return true;
        // Their own pace: locking in a page's poll shows ✓ or the right answer (kept for next time by the host)
        case 'studentsSelfCheck': host.set('studentsSelfCheck', m.on === true); cls.setSelfCheck(m.on === true); return true;
        case 'studentsSend': { // Send my page: the whiteboard sends the page it's on (board post forStudents); team: one team only
          if (!cls.isOpen) { notice('Open the class first.', by); return true; }
          const team = int(m.team) && m.team > 0 ? m.team : 0;
          cls.sendToTeam = team;
          const problem = host.sendPage(team);
          if (problem) { cls.sendToTeam = 0; notice(problem, by); }
          return true;
        }
        default: return false;
      }
    }
    function joinChanged() { if (host.joinChanged) host.joinChanged(); }

    /** The class wall: Make puts one on the whiteboard's page (a note for each name); the teacher switches writing and
     *  names on or off, hides or clears a note; the whiteboard says what's on its page. */
    function wall(m, by) {
      switch (m.t) {
        case 'pageWall': cls.setWall(m.wall && typeof m.wall === 'object' && JSON.stringify(m.wall).length < 400000 ? m.wall : null); host.news(); return;
        case 'boardWalls': board.boardWalls = Array.isArray(m.list) && m.list.length && JSON.stringify(m.list).length < 100000 ? m.list : null; host.news(); return;
        case 'wallReport': {
          const ids = [...new Set((Array.isArray(m.ids) ? m.ids : []).filter((x) => typeof x === 'string' && x.length > 0 && x.length <= 40))].slice(0, 12);
          if (ids.length) host.wallReport(ids, m.names !== false, by);
          return;
        }
        case 'wallData': host.wallData(m, by); return;
        case 'wall': {
          const cmd = typeof m.cmd === 'string' ? m.cmd : '';
          if (cmd === 'make') {
            if (!cls.isOpen) { notice('Open the class first: each student gets a note.', by); return; }
            const names = cls.wallNames();
            if (!names.length) { notice('No one is in the class yet.', by); return; }
            showBoard();
            const layout = m.layout === 'nw' || m.layout === 'lot' ? m.layout : 'grid';
            host.deliver({ type: 'wall', cmd: 'make', id: host.wallId(), names, cls: cls.className, layout });
            cls.setPace(false);   // You lead…
            cls.setDrawing(false); // …and the class watches the whiteboard (Follow me): the wall, live
            return;
          }
          if (!['writing', 'names', 'hide', 'clear'].includes(cmd) || !cls.wallId) return;
          const on = m.on === true;
          if (cmd === 'writing' && on) cls.setDrawing(false); // writing on the wall: they need to see it
          host.deliver({ type: 'wall', cmd, wall: cls.wallId, note: typeof m.note === 'string' ? m.note : null, on });
          return;
        }
        default:
      }
    }

    /** Raise hand: the teacher lowers one hand (key) or all; switches one student's button off or on; this computer's chime. */
    function hand(m) {
      switch (m.t) {
        case 'handLower': cls.lowerHand(typeof m.key === 'string' ? m.key : null); return;
        case 'handAllow': if (typeof m.key === 'string' && typeof m.on === 'boolean') cls.allowHand(m.key, m.on); return;
        case 'handPcChime': host.set('handPcChime', m.on === true); host.news(); return;
        default:
      }
    }

    /** Teams: made the chosen way, moved, swapped, shown on the whiteboard, cleared; team boards on or off. */
    function teams(m, by) {
      const problem = (text) => { if (text) notice(text, by); };
      switch (m.t) {
        case 'teamsMake': problem(cls.makeTeams(typeof m.how === 'string' ? m.how : 'random', m.apart === true)); return true;
        case 'teamsMove': if (typeof m.name === 'string' && int(m.team)) cls.moveToTeam(m.name, m.team); return true;
        case 'teamsSwap': if (typeof m.a === 'string' && typeof m.b === 'string') cls.swapSeats(m.a, m.b); return true;
        case 'teamsShow': if (m.on === true) showBoard(); cls.showTeams(m.on === true); return true;
        case 'teamsClear': cls.clearTeams(); return true;
        case 'teamBoards': problem(cls.setTeamBoards(m.on === true)); return true;
        default: return false;
      }
    }

    /**
     * One of Class tools' messages (from the whiteboard's panel or the iPad). Returns true if it was the class's; false
     * for the host's own (timer, class lists, the picker…) and for "students" (how it stands: the host answers that).
     */
    function message(m, by) {
      if (!m || typeof m.t !== 'string') return false;
      if (POLL.has(m.t)) { poll(m, by); return true; }
      if (m.t === 'pcSet' && m.key === 'pollShuffle') { if (typeof m.value === 'boolean') { host.set('pollShuffle', m.value); host.news(); } return true; }
      if (/^students./.test(m.t) || m.t === 'lobbyPcChime') return students(m, by);
      if (/^teams[A-Z]/.test(m.t) || m.t === 'teamBoards') return teams(m, by);
      if (WALL.has(m.t)) { wall(m, by); return true; }
      if (HAND.has(m.t)) { hand(m); return true; }
      return false;
    }

    /**
     * A post from the whiteboard about the class: its copy of itself (mirror), its lesson pages, a draw poll's page,
     * Stop showing, Send my page's page. Returns the whiteboard's status text for forStudents, true if it was one of
     * these, false otherwise.
     */
    function boardPost(msg) {
      if (!msg || typeof msg.type !== 'string') return false;
      switch (msg.type) {
        case 'mirror': if (msg.msg) cls.fromBoard(msg.msg); return true;
        case 'lessonPages': cls.lessonPages(msg.pages, msg.keys, msg.go, msg.all); return true;
        case 'lessonAt': cls.teacherAt(typeof msg.key === 'string' ? msg.key : null, msg.hidden === true); return true;
        case 'lessonHide': cls.lessonHide(typeof msg.key === 'string' ? msg.key : null, msg.hidden === true); return true;
        case 'lessonChanged': cls.lessonChanged(); return true;
        case 'stopShowing': cls.show(null, null, false); return true; // the whiteboard's Stop showing
        case 'pollBg': // the page a draw poll asked for: kept with the poll and sent to every student
          if (msg.page && typeof msg.page === 'object') cls.polls.setBackground(msg.page, msg.images, sentPageBytes());
          return true;
        case 'forStudents': {
          const r = cls.sendPage(msg.page, msg.images && typeof msg.images === 'object' ? msg.images : {});
          host.deliver({ type: 'status', text: r.problem || `${r.sent === 1 ? 'Sent to 1 student.' : `Sent to ${r.sent} students.`} Students who join later get it too.` });
          return true;
        }
        default: return false;
      }
    }
    /** The biggest page Send my page sends (students.js's limit). */
    function sentPageBytes() {
      const g = typeof globalThis !== 'undefined' ? globalThis : self;
      return g.PadCore && g.PadCore.Students ? g.PadCore.Students.MaxSentPageBytes : 24000000;
    }

    return { message, boardPost, board };
  }

  return { create };
});
