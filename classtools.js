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
//   boardsReport(html, info)   the boards the teacher asked to save, as a page: the host makes the PDF, then calls
//                           boardsSaved(ok, text). info: {names, by, one (a student's name) or null}
//   logo()                  PadLink's symbol, for that page (an address or a data: picture)
//   wallId()                a new class wall's id ("w" and 10 hex digits)
//   showPick(pick, style, ticking, eachOnce, by)   a team picked: the name picker shows it, and every panel hears (picked)
//   tell(msg)               every panel hears this
//   outToday()              the names the picker leaves out today, for the open class's list
//   keptBoards              optional: where boards kept for next time go (the store keptboards.js asks for)
//   now()                   optional: the clock, for those
// }
// The host keeps the board's prepared polls etc. for its status: board.pagePoll, board.boardPolls, board.boardResume,
// board.boardWalls, board.boardVocab (its word sets), board.cardsNow (flashcards on it) (kept here, read by the host).
(function (root, factory) {
  const node = typeof module === 'object' && module.exports, core = root.PadCore || {};
  const api = factory(node ? require('./boardreport.js') : core.BoardReport, node ? require('./polls.js') : core.Polls, node ? require('./keptboards.js') : core.KeptBoards); // (they load first)
  if (node) module.exports = api;
  else (root.PadCore = root.PadCore || {}).ClassTools = api;
})(typeof self !== 'undefined' ? self : this, function (BoardReport, Polls, KeptBoards) {
  'use strict';

  const POLL = new Set(['pollStart', 'pollAgain', 'pollClose', 'pollTime', 'pollShow', 'pollEnd', 'pollCorrect', 'pollReveal', 'pollOnBoard', 'pollStar',
    'pollHide', 'pollSpot', 'pollShowAnswers', 'studentsCompareStop', 'pollBg', 'lessonShow', 'resultsScroll', 'pollExport', 'pollReport',
    'pollHistoryClear', 'pagePoll', 'boardPolls', 'boardResume', 'boardPollGo', 'boardPollSave']);
  const WALL = new Set(['pageWall', 'boardWalls', 'wallReport', 'wallData', 'wall']);
  const BOARDS = new Set(['boardsSave', 'boardPicture']);
  const CARDS = new Set(['cards', 'cardsNow', 'cardsGive', 'boardVocab']);
  const HAND = new Set(['handLower', 'handAllow', 'handPcChime']);
  const int = (v) => Number.isInteger(v);

  function create(cls, host) {
    const board = { pagePoll: null, boardPolls: null, boardResume: null, boardWalls: null, boardVocab: null, cardsNow: null, keptBoards: null };
    const notice = (text, by) => host.reply({ t: 'notice', text }, by);
    const showBoard = () => { if (host.showBoard) host.showBoard(); };
    // Boards kept for next time (keptboards.js): the panels hear how many, for which class and lesson (board.keptBoards).
    const kept = host.keptBoards ? KeptBoards.create(cls, host.keptBoards, { now: host.now, changed: () => host.news() }) : null;
    Object.defineProperty(board, 'keptBoards', { enumerable: true, get: () => (kept ? kept.status() : null) });
    const dayOf = (at) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    function poll(m, by) {
      const p = cls.polls;
      const sound = () => { if (typeof m.pcSound === 'boolean') host.pollSound(m.pcSound); };
      switch (m.t) {
        case 'pollStart': {
          sound();
          const problem = p.start({
            kind: m.kind, count: m.count, seconds: m.seconds, question: m.question, answers: m.answers, prompts: m.prompts, correct: m.correct, answer: m.answer,
            shuffle: m.shuffle === true, board: m.board !== false, page: m.page, pageQ: m.pageQ, background: m.background === true, qid: m.qid,
          });
          if (problem) notice(problem, by);
          return;
        }
        case 'pollClose': p.close(); return;
        case 'pollTime': sound(); p.addTime(int(m.seconds) ? m.seconds : 30); return;
        case 'pollShow': if (m.on === true) showBoard(); p.showResults(m.on === true); return;
        case 'pollEnd': p.end(); return;
        case 'pollAgain': { const problem = p.again(); if (problem) notice(problem, by); return; }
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
          const open = () => {
            const r = host.open(m, by); // (the class itself opens at once, with the boards below)
            cls.nextBoards = null;
            Promise.resolve(r).then((text) => { if (text) notice(text, by); else { showBoard(); cls.showJoin(true); joinChanged(); } });
          };
          if (typeof m.back === 'string' && kept) { // Their boards from last time
            delete m.blank; // (as it was; not what the next class starts with)
            kept.use(m.back, m.id, (set) => {
              if (!set) { notice('Those boards aren’t kept any more.', by); host.news(); return; }
              cls.nextBoards = set;
              open();
            });
          } else open();
          return true;
        }
        case 'studentsClose': {
          const close = () => { if (host.closing) host.closing(); cls.close(); joinChanged(); };
          if (m.keep === true && kept) { // Keep boards for next time: the class closes once they're safely kept
            const name = cls.className;
            kept.keep((problem, n, until) => {
              if (problem) { notice(problem, by); host.news(); return; }
              close();
              notice(`${n} board${n === 1 ? '' : 's'} kept for ${name}, until ${dayOf(until)}.`, by);
            });
            return true;
          }
          const used = cls.backId;
          close();
          if (m.forget === true && used && kept) kept.remove(used); // Close and delete the boards: last time's too
          return true;
        }
        case 'studentsKeptDelete': if (kept) { if (m.all === true) kept.removeAll(); else if (typeof m.id === 'string') kept.remove(m.id); } return true;
        case 'studentsKeptDays': if (kept && int(m.days)) kept.setDays(m.days); return true;
        case 'studentsJoin': if (m.on === true) showBoard(); cls.showJoin(m.on === true); joinChanged(); return true;
        case 'studentsApprove': if (typeof m.key === 'string') cls.approve(m.key); return true;
        case 'studentsLetIn': cls.approveAll(m.other === true); return true; // other: also those on another device than last time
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
        case 'pageWall': cls.setWall(m.wall && typeof m.wall === 'object' && JSON.stringify(m.wall).length < 6000000 ? m.wall : null); host.news(); return;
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
            const layout = ['nw', 'lot', 'cols'].includes(m.layout) ? m.layout : 'grid';
            const cols = layout === 'cols' ? (Array.isArray(m.cols) ? m.cols : []).slice(0, 4).filter((c) => typeof c === 'string' && c.trim()).map((c) => c.trim().slice(0, 24)) : [];
            if (layout === 'cols' && cols.length < 2) { notice('Type at least two headings for the columns.', by); return; }
            showBoard();
            host.deliver({
              type: 'wall', cmd: 'make', id: host.wallId(), names, cls: cls.className, layout,
              ...(cols.length ? { cols } : {}), ...(m.cover === true ? { cover: true } : {}), ...(typeof m.question === 'string' && m.question.trim() ? { question: m.question.slice(0, 200) } : {}),
            });
            cls.setPace(false);   // You lead…
            cls.setDrawing(false); // …and the class watches the whiteboard (Follow me): the wall, live
            return;
          }
          // cover: every note just its paper until the teacher shows the wall. question: over the notes. big: a note over
          // the whole whiteboard (note), the one before or after it (dir), or none (on: false).
          if (!['writing', 'names', 'hide', 'clear', 'cover', 'question', 'big'].includes(cmd) || !cls.wallId) return;
          const on = m.on === true;
          if (cmd === 'question') { host.deliver({ type: 'wall', cmd, wall: cls.wallId, text: typeof m.text === 'string' ? m.text.slice(0, 200) : '' }); return; }
          if (cmd === 'big') {
            if (on) showBoard();
            host.deliver({ type: 'wall', cmd, wall: cls.wallId, on, note: typeof m.note === 'string' ? m.note : null, dir: m.dir === 1 || m.dir === -1 ? m.dir : 0 });
            return;
          }
          if (cmd === 'writing' && on) cls.setDrawing(false); // writing on the wall: they need to see it
          host.deliver({ type: 'wall', cmd, wall: cls.wallId, note: typeof m.note === 'string' ? m.note : null, on });
          return;
        }
        default:
      }
    }

    /** Flashcards: the whiteboard has the words (board.boardVocab: its sets), shows them, and gives them to students;
     *  the panels turn them (cmd) and see how they stand (board.cardsNow). */
    function cards(m, by) {
      switch (m.t) {
        case 'boardVocab': board.boardVocab = Array.isArray(m.list) && m.list.length && JSON.stringify(m.list).length < 100000 ? m.list : null; host.news(); return;
        case 'cardsNow': board.cardsNow = m.now && typeof m.now === 'object' && JSON.stringify(m.now).length < 4000 ? m.now : null; host.news(); return;
        case 'cardsGive': {
          const problem = cls.giveCards(m.on === false ? null : m);
          if (problem) notice(problem, by);
          return;
        }
        case 'cards': {
          if (!['show', 'next', 'prev', 'flip', 'shuffle', 'side', 'stop', 'give'].includes(m.cmd)) return;
          if (m.cmd === 'give' && !cls.isOpen) { notice('Open the class first (Class tools → Students).', by); return; }
          if (m.cmd === 'show') showBoard();
          host.deliver({ type: 'cards', cmd: m.cmd, page: int(m.page) && m.page >= 0 && m.page < 10000 ? m.page : -1, side: m.side === 'd' ? 'd' : 'w' });
          return;
        }
        default:
      }
    }

    // ---------- the class's boards as a PDF ----------
    // Only when the teacher asks. The whiteboard draws one page at a time (boardPicture there and back), so a big class
    // never has every picture in memory twice; then the page goes to the host, which makes the PDF (boardsReport) and
    // says how it went (boardsSaved). Every panel hears how far it is: {t: 'boardsSaving', done, of} and then
    // {t: 'boardsSaved', ok, text}.
    const DrawWait = 20000; // the whiteboard draws a page well within this
    let saving = null; // {req, people, jobs: [{p, at}], i, names, by, until, making}
    let saveNo = 0;
    const savedNews = (ok, text) => { saving = null; host.tell({ t: 'boardsSaved', ok, text }); };
    function saveBoards(m, by) {
      if (saving) { notice('Still making the last PDF of the boards.', by); return; }
      if (!cls.isOpen) { notice('Open the class first.', by); return; }
      const keys = Array.isArray(m.keys) ? m.keys.filter((k) => typeof k === 'string').slice(0, 80) : null;
      const people = cls.boardsToSave(keys, m.all === true);
      const jobs = [];
      for (const p of people) { for (const at of p.pages) jobs.push({ p, at }); p.pages = []; }
      if (!jobs.length) { savedNews(false, keys && people.length === 1 ? `Nothing on ${people[0].name}’s board yet.` : 'Nobody has anything on their board yet.'); return; }
      saving = { req: ++saveNo, people, jobs, i: 0, names: m.names !== false, by, one: keys && people.length === 1 ? people[0].name : null, until: 0, making: false };
      nextBoard();
    }
    function nextBoard() {
      const a = saving;
      while (a.i < a.jobs.length) {
        const page = cls.boardPage(a.jobs[a.i].p.key, a.jobs[a.i].at);
        if (!page) { a.i++; continue; } // (taken out of the class meanwhile)
        if (a.i % 4 === 0) host.tell({ t: 'boardsSaving', done: a.i, of: a.jobs.length });
        a.until = Date.now() + DrawWait;
        host.deliver({ type: 'boardPicture', req: a.req, n: a.i, page: page.page, images: page.images });
        return;
      }
      const html = BoardReport.boardsHtml(a.people, a.names, host.logo ? host.logo() : null, cls.className, Polls.ReportCss);
      if (!html) { savedNews(false, 'The boards couldn’t be drawn. Try again.'); return; }
      a.making = true;
      host.tell({ t: 'boardsSaving', done: a.jobs.length, of: a.jobs.length });
      host.boardsReport(html, { names: a.names, by: a.by, one: a.one });
    }
    function boardPicture(m) {
      const a = saving;
      if (!a || a.making || m.req !== a.req || m.n !== a.i) return;
      const { p, at } = a.jobs[a.i];
      if (typeof m.picture === 'string') p.pages.push({ no: at + 1, picture: m.picture, tall: m.tall === true });
      a.i++;
      nextBoard();
    }
    /** Once a second: a whiteboard that stopped answering (closed, or reloaded) ends it. */
    function tick() {
      if (kept) kept.tick();
      if (saving && !saving.making && Date.now() > saving.until) savedNews(false, 'The whiteboard didn’t draw the boards. Open the whiteboard and try again.');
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

    /** The name picker, picking from the teams: a team (on the wheel or flashing, like a name), or a student from each
     *  team at once, on the whiteboard. */
    let lastPick = null; // {no, names, at}: picked again before it landed, it goes back in the draw
    function pickTeams(m, by) {
      const eachOnce = m.eachOnce !== false;
      if (lastPick && Date.now() < lastPick.at) cls.unpickTeams(lastPick.no, lastPick.names);
      lastPick = null;
      if (m.what === 'each') {
        const picks = cls.pickFromEach(eachOnce, host.outToday ? host.outToday() : []);
        if (!picks.length) { notice('Make teams first.', by); return; }
        const ms = 2600;
        if (eachOnce) lastPick = { no: 0, names: picks.map((p) => p.name), at: Date.now() + ms };
        showBoard();
        host.deliver({ type: 'teamPicks', on: true, ms, picks });
        host.tell({ t: 'picked', name: picks.map((p) => `${p.name} (team ${p.no})`).join(', '), teams: true, ms, by });
        return;
      }
      const pick = cls.pickTeam(eachOnce);
      if (!pick) { notice('Make teams first.', by); return; }
      const style = m.style === 'flash' ? 'flash' : 'wheel';
      if (eachOnce) lastPick = { no: pick.no, names: [], at: Date.now() + (style === 'wheel' ? 5200 : 3000) };
      host.showPick(pick, style, m.ticking !== false, eachOnce, by);
    }

    /** Teams: made the chosen way, moved, swapped, shown on the whiteboard, cleared; team boards on or off. */
    function teams(m, by) {
      const problem = (text) => { if (text) notice(text, by); };
      switch (m.t) {
        case 'teamsMake': problem(cls.makeTeams(typeof m.how === 'string' ? m.how : 'random', m.apart === true, m.size)); return true;
        case 'teamsPick': pickTeams(m, by); return true;
        case 'teamsPickReset': cls.resetTeamPicks(); return true;
        case 'teamsPickHide': host.deliver({ type: 'teamPicks', on: false }); return true;
        case 'teamsMove': if (typeof m.name === 'string' && int(m.team)) cls.moveToTeam(m.name, m.team); return true;
        case 'teamsSwap': if (typeof m.a === 'string' && typeof m.b === 'string') cls.swapSeats(m.a, m.b); return true;
        case 'centers': { // the teams go round the centers, a round of the timer each (the panel starts the timer too)
          if (m.on !== true) { cls.endCenters(); return true; }
          const wrong = cls.startCenters(m.names);
          if (wrong) problem(wrong); else showBoard();
          return true;
        }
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
      if (/^teams[A-Z]/.test(m.t) || m.t === 'teamBoards' || m.t === 'centers') return teams(m, by);
      if (WALL.has(m.t)) { wall(m, by); return true; }
      if (CARDS.has(m.t)) { cards(m, by); return true; }
      if (m.t === 'goal') { // the class goal: a number everyone works toward with right answers (0: no goal)
        if (!cls.isOpen) notice('Open the class first (Class tools → Students).', by);
        else cls.setGoal(int(m.target) ? m.target : 0);
        return true;
      }
      if (HAND.has(m.t)) { hand(m); return true; }
      if (BOARDS.has(m.t)) { if (m.t === 'boardsSave') saveBoards(m, by); else boardPicture(m); return true; }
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
        case 'lessonBoard': if (kept) kept.setLesson(msg); return true; // which board it has open (for boards kept from it)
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

    return { message, boardPost, board, tick, kept, boardsSaved: (ok, text) => savedNews(!!ok, String(text || '')) };
  }

  return { create };
});
