// Polls, in JavaScript: the same rules as the Windows app's Classroom/StudentClass.Poll.cs (with DrawPoll.cs and
// Lesson.cs), for PadLink in a browser on a computer. Used by students.js (StudentClass), which gives it the class.
// The teacher asks; every student answers on their Chromebook: A–B up to A–H (or pick all that fit), True/False,
// Yes/No, Fist to Five, a number, a short or long answer, a word cloud, or a drawing. A choice tapped but not locked in
// still counts when the poll closes. While it's open only the teacher's own screens see how the answers are going (the
// whiteboard, which the class can see, gets how many answered); once closed the teacher can show the results (bars, no
// names), the correct answer, and typed answers picked to show big. Every poll of the lesson is kept, in memory, until
// the class closes: Lesson so far sums them up, and they export as a CSV file.
// No browser or Node APIs here (node --test 'tests/core/*.test.js').
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PadCore = root.PadCore || {}).Polls = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  const MaxPollSeconds = 3600;
  const MaxQuestionLength = 200;
  const MaxAnswerLength = 80;
  const MaxCloudLength = 40;   // a word cloud: a word or a few
  const MaxTypedLength = 60;   // a short answer
  const MaxLongLength = 1000;  // a long answer
  const MaxTypedChoices = 100; // different answers to one typed poll
  const MaxSpot = 4;           // typed answers shown big at once
  const MaxCompare = 4;        // drawings side by side
  const MaxDrawStrokes = 400, MaxDrawPoints = 40000;
  const FistWords = ["I don't get it yet", 'I need a lot of help', 'I need some help', "I'm getting there", "I've got it", 'I could teach it'];
  const Kinds = ['tf', 'yn', 'draw', 'num', 'text', 'long', 'multi', 'cloud', 'fist'];

  const J = (o) => JSON.stringify(o);
  const cmp = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base' });
  const sameName = (a, b) => cmp(a, b) === 0;
  const isTyped = (k) => k === 'num' || k === 'text' || k === 'long' || k === 'cloud';
  const noCorrect = (k) => k === 'draw' || k === 'fist' || k === 'cloud';
  const knownKind = (k) => Kinds.includes(k);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const int = (v) => (Number.isInteger(v) ? v : null);

  /** Words as typed, made safe: no control or format characters, single spaces, at most max characters. */
  function cleanText(text, max) {
    if (typeof text !== 'string' || !text.trim()) return '';
    let t = text.normalize().replace(/[\p{Cc}\p{Cf}]/gu, ' ');
    t = t.split(' ').filter(Boolean).join(' ');
    if (t.length > max) t = t.slice(0, max).trimEnd();
    if (t.length && /[\uD800-\uDBFF]/.test(t[t.length - 1])) t = t.slice(0, -1);
    return t;
  }
  const cleanQid = (q) => (typeof q === 'string' && /^[A-Za-z0-9]{4,40}$/.test(q) ? q : null);

  /** The choices a poll of this kind has (letters: 2 to 8 of them). */
  function pollChoices(kind, count) {
    switch (kind) {
      case 'tf': return ['True', 'False'];
      case 'yn': return ['Yes', 'No'];
      case 'draw': return ['Drew'];
      case 'num': case 'text': case 'long': case 'cloud': return [];
      case 'fist': return ['0', '1', '2', '3', '4', '5'];
      default: return 'ABCDEFGH'.slice(0, clamp(Number.isInteger(count) ? count : 4, 2, 8)).split('');
    }
  }

  const DecimalRe = /^[+-]?(\d+\.?\d*|\.\d+)$/;
  /**
   * A typed number, as shown (cleaned up) and its matching key (its value), or null if it isn't a number. Takes
   * 1,000 · -3.5 · .5 · 3/4 (a fraction matches its decimal: 3/4 and 0.75 are the same answer).
   */
  function numberAnswer(typed) {
    const t = String(typed == null ? '' : typed).replace(/[\s,]/g, '').replace(/−/g, '-');
    if (t.length === 0 || t.length > 24) return null;
    let value;
    const slash = t.indexOf('/');
    if (slash > 0) {
      const top = t.slice(0, slash), bottom = t.slice(slash + 1);
      if (!DecimalRe.test(top) || !DecimalRe.test(bottom) || Number(bottom) === 0) return null;
      value = Number(top) / Number(bottom);
    } else {
      if (!DecimalRe.test(t)) return null;
      value = Number(t);
    }
    if (!Number.isFinite(value)) return null;
    let key = String(Number(value.toFixed(9))); // (no trailing zeros: 2.50 and 2.5 match)
    if (key === '-0') key = '0';
    const shown = t.startsWith('+') ? t.slice(1) : t.startsWith('.') ? '0' + t : t.startsWith('-.') ? '-0' + t.slice(1) : t;
    return { shown, key };
  }

  /** A typed answer, as shown and its matching key (capitals, extra spaces, end punctuation and quotes don't matter). */
  function textAnswer(typed, max = MaxTypedLength) {
    const t = cleanText(String(typed == null ? '' : typed).split(/\s+/).filter(Boolean).join(' '), max);
    const key = t.replace(/^["'“”‘’.!? ]+|["'“”‘’.!? ]+$/g, '').toLowerCase();
    return key.length === 0 ? null : { shown: t, key };
  }

  /** A drawing as a student sent it, made safe: strokes only (pen or highlighter), within limits; null when empty. */
  function cleanDrawing(node) {
    if (!Array.isArray(node)) return null;
    const clean = [];
    let points = 0;
    for (const s of node.slice(0, MaxDrawStrokes)) {
      if (!s || typeof s !== 'object' || s.type !== 'stroke' || !Array.isArray(s.pts)) continue;
      const tool = s.tool === 'highlighter' ? 'highlighter' : 'pen';
      const color = typeof s.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.color) ? s.color : '#1f2328';
      const size = typeof s.size === 'number' && Number.isFinite(s.size) ? clamp(s.size, 1, 60) : 6;
      const keep = [];
      for (const p of s.pts) {
        if (points >= MaxDrawPoints) break;
        if (!Array.isArray(p) || p.length < 2 || typeof p[0] !== 'number' || typeof p[1] !== 'number' || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
        const pr = p.length > 2 && typeof p[2] === 'number' && Number.isFinite(p[2]) ? clamp(p[2], 0, 1) : 0.5;
        keep.push([Math.round(clamp(p[0], -200, 2200) * 10) / 10, Math.round(clamp(p[1], -200, 31000) * 10) / 10, Math.round(pr * 100) / 100]);
        points++;
      }
      if (!keep.length) continue;
      const item = { type: 'stroke', tool, color, size, pts: keep };
      if (tool === 'pen') item.medium = 'pen';
      clean.push(item);
    }
    return clean.length ? clean : null;
  }

  /** "9:05 AM", "13:05" (24 h) or "2026-10-27": the computer's local time, without the browser's Intl. */
  const two = (n) => String(n).padStart(2, '0');
  const clock12 = (d) => `${d.getHours() % 12 || 12}:${two(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
  const clock24 = (d) => `${d.getHours()}:${two(d.getMinutes())}`;
  const day = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

  /** A CSV cell: quoted when needed, and never read as a formula by a spreadsheet. */
  function cell(s) {
    s = String(s == null ? '' : s);
    if (s.length && '=+-@\t\r'.includes(s[0])) s = "'" + s;
    return /[,"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  /**
   * The lesson's polls for one class. ctx (from students.js):
   *   now() → ms; isOpen(); session (this lesson's id);
   *   student(key) → the student (approved, name, link) or undefined; approved() → those let in, by name;
   *   followers() → those let in and connected; send(student, text);
   *   changed(); wantBg() (a draw poll asks the whiteboard for its page); shown(json) (drawings for the whiteboard:
   *   compareBoards); timeUp() (a poll's time ran out); remember(record) (a prepared question answered: kept).
   * The teacher's grid (students.js): otherCovered() (boards side by side on the whiteboard now), clearShown() (one
   * thing on the whiteboard at a time: a board on show, or boards side by side, give way to drawings), pollChanged()
   * (started, closed, ended, its page arrived) and answerChanged(key) (a student's answer or typing): boards being
   * compared follow.
   */
  // The poll report's look (StudentClass.PollReport.cs ReportCss, unchanged).
  const ReportCss = `@page { size: Letter; margin: 0.55in 0.55in 0.7in; }
* { box-sizing: border-box; }
body { margin: 0; font: 10.5pt/1.45 "Segoe UI", "Helvetica Neue", Arial, sans-serif; color: #0B2A4A; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.top { display: flex; justify-content: space-between; align-items: center; padding-bottom: 12px; border-bottom: 3px solid #1690FF; }
.brand { display: flex; align-items: center; gap: 10px; }
.brand img { height: 34px; }
.brand b { display: block; font-size: 15pt; line-height: 1.1; letter-spacing: -0.01em; }
.brand small { display: block; font-size: 9pt; letter-spacing: 0.12em; text-transform: uppercase; color: #1690FF; font-weight: 600; }
.when { text-align: right; font-size: 9pt; color: #4A6585; }
h1 { margin: 18px 0 2px; font-size: 24pt; letter-spacing: -0.01em; }
.lede { margin: 0 0 14px; color: #4A6585; }
h2 { margin: 22px 0 8px; font-size: 13pt; color: #0B2A4A; }
h2::after { content: ''; display: block; width: 36px; height: 3px; margin-top: 4px; border-radius: 2px; background: #FFB703; }
h3 { margin: 4px 0 10px; font-size: 12pt; }
.muted { color: #7d8ba1; font-weight: 400; }
.cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.card { padding: 12px 14px; border-radius: 12px; background: #F1F6FD; }
.card b { display: block; font-size: 20pt; line-height: 1.1; }
.card span { font-size: 9pt; color: #4A6585; }
.card.good { background: #EAF7EE; }
.card.good b { color: #2b8a3e; }
table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
th { text-align: left; font-size: 8.5pt; font-weight: 600; color: #4A6585; text-transform: uppercase; letter-spacing: 0.05em; padding: 6px 8px; border-bottom: 1.5px solid #D5E0EE; }
td { padding: 6px 8px; border-bottom: 1px solid #EBF0F7; vertical-align: top; }
.glance td.no { font-weight: 700; color: #1690FF; width: 40px; }
.tag { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 8pt; font-weight: 600; }
.tag.warn { background: #FFF1E0; color: #B45309; }
.tag.ok { background: #EAF7EE; color: #2b8a3e; }
.poll { margin: 0 0 14px; padding: 14px 16px; border: 1px solid #DCE6F2; border-radius: 14px; break-inside: avoid; }
.poll-head { display: flex; align-items: center; gap: 10px; font-size: 9pt; }
.pill { padding: 2px 10px; border-radius: 10px; background: #1690FF; color: #fff; font-weight: 700; }
.poll-body { display: grid; grid-template-columns: 1fr 210px; gap: 18px; }
.bars { display: flex; flex-direction: column; gap: 7px; }
.bar { display: grid; grid-template-columns: 54px 1fr 70px; align-items: center; gap: 8px; }
.label { font-weight: 700; }
.track { height: 22px; border-radius: 6px; background: #EEF2F8; overflow: hidden; }
.fill { height: 100%; border-radius: 6px; background: #1690FF; }
.bars.words .bar { grid-template-columns: 54px minmax(60px, 32%) 1fr 70px; }
.words { font-size: 9pt; color: #0B2A4A; overflow-wrap: anywhere; line-height: 1.25; }
.bar.right .words { color: #2b8a3e; font-weight: 600; }
.bar.right .label { color: #2b8a3e; }
.bar.right .fill { background: #2f9e44; }
.num { font-size: 9pt; color: #4A6585; }
.num b { color: #0B2A4A; }
.stats { margin: 0; font-size: 9pt; }
.stats dt { color: #7d8ba1; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 6px; }
.stats dt:first-child { margin-top: 0; }
.stats dd { margin: 0; font-weight: 600; }
.bars.typed .bar { grid-template-columns: minmax(54px, 38%) 1fr 70px; }
.bars.typed .label { font-weight: 600; overflow-wrap: anywhere; line-height: 1.25; }
.answers { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.ans { padding: 7px 10px; border-radius: 9px; background: #F4F7FB; break-inside: avoid; }
.ans p { margin: 0; font-size: 10pt; line-height: 1.35; white-space: pre-wrap; overflow-wrap: anywhere; }
.ans span { display: block; margin-top: 3px; font-size: 8.5pt; color: #4A6585; }
.ans.right { background: #EAF7EE; }
.ans.right p { color: #2b8a3e; font-weight: 600; }
.poll:has(.answers) { break-inside: auto; }
.who:empty { display: none; }
.who { margin-top: 10px; padding-top: 8px; border-top: 1px dashed #DCE6F2; font-size: 8.5pt; }
.who p { margin: 2px 0; }
.who b { display: inline-block; min-width: 46px; }
.grid td.c, .grid th.c { text-align: center; width: 44px; }
.grid td.yes { background: #EAF7EE; color: #2b8a3e; font-weight: 700; }
.grid td.no { background: #FDF0EE; color: #C92A2A; }
.grid td.none { color: #B0BBCB; }
.grid td.score { font-weight: 700; white-space: nowrap; }
.students h2 { break-after: avoid; }
.note { margin-top: 12px; padding: 10px 14px; border-radius: 12px; font-size: 9.5pt; }
.note.warn { background: #FFF6EA; }
.note.ok { background: #EAF7EE; }
.how { margin-top: 8px; padding: 12px 16px; border-radius: 14px; background: #F4F7FB; font-size: 9pt; break-inside: avoid; }
.how h2 { margin-top: 0; }
.how p { margin: 4px 0; }
.end { display: flex; align-items: center; justify-content: center; gap: 8px; margin-top: 18px; font-size: 9pt; color: #4A6585; }
.end img { height: 18px; }
`;

  function PollBook(ctx) {
    const now = () => ctx.now();
    const changed = () => { if (ctx.changed) ctx.changed(); };
    const sendTo = (s, text) => ctx.send(s, text);
    const followers = () => ctx.followers();

    let session = ctx.session; // this lesson's id (a new one each time the class opens: newLesson)
    // Each class's polls from earlier today (by class list), kept while the app runs: closing the class and opening it
    // again the same day brings them back to Lesson so far (StudentClass's _earlierToday). Never saved; gone with a new day.
    const earlierToday = new Map(); // class list id → {day, polls}
    const today = () => new Date(now()).toDateString();
    let poll = null;        // the poll in Class tools now (open, or closed and not yet ended)
    let polls = [];         // this lesson's polls, the one now included
    let ids = 0;
    let answersPoll = 0, answersShown = [], answersNamed = false; // drawings on the whiteboard
    const bgSent = new Map(); // student key → poll ids whose page it has (once per page load)

    const has = (p, choice, i) => choice >= 0 && (p.multi ? i >= 0 && i < 30 && ((choice >> i) & 1) === 1 : choice === i);
    const validChoice = (p, c) => Number.isInteger(c) && (p.multi ? c > 0 && c < (1 << p.choices.length) : c >= 0 && c < p.choices.length);
    const said = (p, choice) => (!p.multi ? p.choices[choice] : p.choices.filter((_, i) => has(p, choice, i)).join(', '));
    const answered = (p) => [...p.answers.values()].filter((a) => a.choice >= 0).length;
    const inClass = (key) => { const s = ctx.student(key); return !!(s && s.approved); };
    const total = () => ctx.approved().length;
    const classCorrect = (p) => (!p.open && p.correctShown ? p.correct : -1);
    function pollWhat(p) {
      switch (p.kind) {
        case 'tf': return 'True / False';
        case 'yn': return 'Yes / No';
        case 'draw': return 'Draw';
        case 'num': return 'Number';
        case 'text': return 'Short answer';
        case 'long': return 'Long answer';
        case 'cloud': return 'Word cloud';
        case 'fist': return 'Fist to Five';
        case 'multi': return `${p.choices[0]}–${p.choices[p.choices.length - 1]}, pick all that fit`;
        default: return `${p.choices[0]}–${p.choices[p.choices.length - 1]}`;
      }
    }

    /** A typed answer's choice in this poll (a new one if nobody gave it yet); -1 if it isn't a valid answer. */
    function typedChoice(p, typed) {
      const a = p.kind === 'num' ? numberAnswer(typed) : textAnswer(typed, p.kind === 'long' ? MaxLongLength : p.kind === 'cloud' ? MaxCloudLength : MaxTypedLength);
      if (!a) return -1;
      const i = p.keys.indexOf(a.key);
      if (i >= 0) return i;
      if (p.choices.length >= MaxTypedChoices) return -1;
      p.keys.push(a.key);
      p.choices = [...p.choices, a.shown];
      return p.choices.length - 1;
    }

    /** How many chose each answer (students still in the class). */
    function counts(p) {
      const c = new Array(p.choices.length).fill(0);
      for (const [key, a] of p.answers) {
        if (a.choice < 0 || !inClass(key)) continue;
        for (let i = 0; i < c.length; i++) if (has(p, a.choice, i)) c[i]++;
      }
      return c;
    }
    const pollAnswered = (p) => [...p.answers].filter(([key, a]) => a.choice >= 0 && inClass(key)).length;

    /** A typed poll's answers in order: numbers smallest first, words most given first; forClass: without hidden ones. */
    function typedOrder(p, c, forClass) {
      const list = p.choices.map((_, i) => i).filter((i) => (c[i] > 0 || (i === p.correct && (!forClass || p.correctShown))) && !(forClass && p.hidden.has(i)));
      return p.kind === 'num'
        ? list.sort((a, b) => (Number(p.keys[a]) || 0) - (Number(p.keys[b]) || 0))
        : list.sort((a, b) => (c[b] - c[a]) || cmp(p.choices[a], p.choices[b]));
    }

    function typedResults(p, mine) {
      const c = counts(p);
      const order = typedOrder(p, c, true);
      const right = classCorrect(p);
      return {
        labels: order.map((i) => p.choices[i]), counts: order.map((i) => c[i]),
        answered: c.reduce((x, y) => x + y, 0), total: total(),
        correct: right >= 0 ? order.indexOf(right) : -1, mine: mine && mine.choice >= 0 ? order.indexOf(mine.choice) : -1,
      };
    }
    const pollResults = (p) => ({ counts: counts(p), answered: pollAnswered(p), total: total(), correct: classCorrect(p) });

    function spotOf(p) {
      if (!p.spot.length) return null;
      return {
        named: p.spotNamed,
        items: p.spot.map((i) => ({
          text: p.choices[i],
          names: p.spotNamed ? [...p.answers.values()].filter((a) => a.choice === i && a.name).map((a) => a.name).sort(cmp) : null,
        })),
      };
    }

    /** The poll as one student sees it (their own answer included, so a reloaded page keeps it). */
    function sendPoll(s) {
      const p = poll;
      if (!p) return;
      const mine = p.answers.get(s.key);
      let bg = null;
      if (p.bg) {
        const got = bgSent.get(s.key) || new Set();
        if (!got.has(p.id)) { got.add(p.id); bgSent.set(s.key, got); bg = { page: p.bg, images: p.bgImages || {} }; }
      }
      sendTo(s, J({
        t: 'poll', id: p.id, kind: p.kind, choices: p.typed ? [] : p.choices, open: p.open, bg, hasBg: !!p.bg, wantsBg: p.wantsBg, drawing: mine ? mine.drawing : null,
        question: p.question, texts: p.texts, shuffle: p.shuffle, onBoard: p.onBoard,
        leftMs: p.open && p.endsAt != null ? Math.max(0, p.endsAt - now()) : null,
        mine: mine ? mine.choice : -1, locked: mine ? mine.locked : false,
        mineText: p.typed && mine && mine.choice >= 0 ? p.choices[mine.choice] : null,
        results: !p.shown ? null : p.typed ? typedResults(p, mine) : pollResults(p),
        spot: spotOf(p),
      }));
    }
    const sendAll = () => { for (const s of followers()) sendPoll(s); };
    const hook = (name, ...args) => { if (ctx[name]) ctx[name](...args); };

    /** The poll in Class tools is done with: kept with the lesson's polls, unless nobody answered it. */
    function letGo() {
      if (!poll) return;
      if (answered(poll) === 0) polls = polls.filter((p) => p !== poll);
      poll = null;
    }

    function record(p) {
      return {
        sid: (p.session || session) + ':' + p.id, qid: p.qid, page: p.page, pageQ: p.pageQ, at: new Date(p.started).toISOString(),
        question: p.question, kind: p.kind, choices: p.choices, texts: p.texts, correct: p.correct, shuffle: p.shuffle,
        answers: [...p.answers.values()].filter((a) => a.choice >= 0 && a.name).map((a) => ({ name: a.name, choice: a.choice, locked: !!a.locked, path: Array.isArray(a.path) ? [...a.path] : [] })),
      };
    }
    function remember(p) { if (p && p.qid && !p.selfPaced && ctx.remember && answered(p) > 0) { try { ctx.remember(record(p)); } catch { /* not kept */ } } }

    /**
     * Starts a new poll (any poll before it ends). spec: kind, count, seconds, question, answers (each choice's words),
     * correct (a choice) or answer (typed), shuffle, board (its question on the whiteboard), page, pageQ, background
     * (a draw poll on the page), qid. What's wrong, or null.
     */
    function start(spec) {
      const q = spec || {};
      if (!ctx.isOpen()) return 'Open the class first (Class tools → Students).';
      const kind = knownKind(q.kind) ? q.kind : 'letters';
      const seconds = clamp(int(q.seconds) || 0, 0, MaxPollSeconds);
      letGo(); // one still open closes as it stands
      const p = {
        id: ++ids, no: polls.length + 1, started: now(), session, kind, choices: pollChoices(kind, int(q.count) == null ? 4 : q.count),
        typed: isTyped(kind), multi: kind === 'multi', noCorrect: noCorrect(kind),
        open: true, endsAt: seconds > 0 ? now() + seconds * 1000 : null, shown: false, correct: -1, correctShown: false,
        question: cleanText(q.question, MaxQuestionLength), texts: null,
        shuffle: !!q.shuffle && (kind === 'letters' || kind === 'multi'), wantsBg: kind === 'draw' && q.background === true,
        onBoard: q.board !== false, page: int(q.page) != null && q.page >= 0 && q.page < 10000 ? q.page : -1,
        pageQ: int(q.pageQ) != null && q.pageQ >= 0 && q.pageQ < 100 ? q.pageQ : 0, qid: cleanQid(q.qid),
        keys: [], hidden: new Set(), spot: [], starred: [], spotNamed: false,
        bg: null, bgImages: null, answers: new Map(), drafts: new Map(), drawDrafts: new Map(),
      };
      const texts = Array.isArray(q.answers) ? q.answers.slice(0, 8) : null;
      const words = p.choices.map((_, i) => (texts && i < texts.length ? cleanText(texts[i], MaxAnswerLength) : ''));
      if (words.some((w) => w.length)) p.texts = words;
      else if (kind === 'fist') p.texts = [...FistWords];
      if (p.typed) {
        p.texts = null;
        if (!p.noCorrect && typeof q.answer === 'string' && q.answer.trim()) p.correct = typedChoice(p, q.answer); // (hidden until it closes)
      } else if (!p.noCorrect && validChoice(p, q.correct)) p.correct = q.correct;
      poll = p;
      polls.push(p);
      sendAll();
      answersPollEnded(); // an earlier poll's drawings leave the whiteboard
      hook('pollChanged'); // boards being compared: their answers now
      if (p.wantsBg && ctx.wantBg) ctx.wantBg();
      changed();
      return null;
    }

    /** Closes the poll: no more answers (what each student chose, locked in or not, counts). */
    function close() {
      if (!poll || !poll.open) return;
      poll.open = false;
      poll.endsAt = null;
      sendAll();
      remember(poll);
      hook('pollChanged'); // (typing no longer shows: what they chose)
      changed();
    }

    /** More time (or a limit for a poll that had none). A closed poll opens again for that long; its results hide. */
    function addTime(seconds) {
      const p = poll;
      if (!p || !Number.isInteger(seconds) || seconds <= 0) return;
      const t = now();
      if (!p.open) {
        p.open = true;
        p.shown = false;
        p.correctShown = false;
        p.endsAt = t + Math.min(seconds, MaxPollSeconds) * 1000;
      } else {
        let end = (p.endsAt != null && p.endsAt > t ? p.endsAt : t) + seconds * 1000;
        if (end - t > MaxPollSeconds * 1000) end = t + MaxPollSeconds * 1000;
        p.endsAt = end;
      }
      sendAll();
      changed();
    }

    /** The results on the whiteboard and every student's screen, or not (only once the poll is closed). */
    function showResults(on) {
      on = !!on;
      if (!poll || (on && poll.open) || poll.shown === on) return;
      poll.shown = on;
      sendAll();
      changed();
    }

    /** The correct answer (0 = the first; -1: none), once the poll has closed. */
    function setCorrect(choice) {
      const p = poll;
      if (!p || p.open) return;
      p.correct = !p.noCorrect && validChoice(p, choice) ? choice : -1;
      if (p.shown) sendAll();
      remember(p);
      changed();
    }

    /** Show the class which answer is correct (with the results), or hide it again. */
    function reveal(on) {
      on = !!on;
      const p = poll;
      if (!p || p.open || p.correctShown === on) return;
      p.correctShown = on;
      if (p.shown) sendAll();
      changed();
    }

    /** A typed answer hidden from the class (the results on the whiteboard and Chromebooks), or shown again. */
    function hideAnswer(choice, hide) {
      const p = poll;
      if (!p || !p.typed || !Number.isInteger(choice) || choice < 0 || choice >= p.choices.length) return;
      if (hide) { if (p.hidden.has(choice)) return; p.hidden.add(choice); } else if (!p.hidden.delete(choice)) return;
      if (hide) p.starred = p.starred.filter((i) => i !== choice);
      const spotted = hide && p.spot.includes(choice);
      if (spotted) p.spot = p.spot.filter((i) => i !== choice);
      if (!p.spot.length) p.spotNamed = false;
      if (p.shown || spotted) sendAll();
      changed();
    }

    const someoneHas = (p, i) => [...p.answers.values()].some((a) => a.choice === i);
    /** A typed answer starred to show big (or not), while it's open too. Up to 4; false: refused. */
    function star(choice, on) {
      const p = poll;
      if (!p || !p.typed || !Number.isInteger(choice) || choice < 0 || choice >= p.choices.length) return false;
      if (on) {
        if (p.starred.includes(choice)) return true;
        p.starred = p.starred.filter((i) => someoneHas(p, i)); // (stars on words nobody has any more don't count)
        if (p.hidden.has(choice) || p.starred.length >= MaxSpot || !someoneHas(p, choice)) return false;
        p.starred.push(choice);
      } else {
        if (!p.starred.includes(choice)) return true;
        p.starred = p.starred.filter((i) => i !== choice);
      }
      changed();
      return true;
    }

    /** Typed answers picked (1 to 4) shown big on the whiteboard and every student's screen, named or not; none: stop. */
    function spot(choices, named) {
      const p = poll;
      if (!p || !p.typed || p.open) return;
      const pick = [];
      for (const i of Array.isArray(choices) ? choices : []) {
        if (Number.isInteger(i) && i >= 0 && i < p.choices.length && !p.hidden.has(i) && someoneHas(p, i) && !pick.includes(i) && pick.length < MaxSpot) pick.push(i);
      }
      const nowNamed = !!named && pick.length > 0;
      if (pick.length === p.spot.length && pick.every((x, i) => x === p.spot[i]) && p.spotNamed === nowNamed) return;
      p.spot = pick;
      p.spotNamed = nowNamed;
      if (pick.length) p.starred = [...pick]; // (what's shown is what's starred)
      sendAll();
      changed();
    }

    /** The open poll's question on the whiteboard, or not. */
    function setOnBoard(on) {
      on = !!on;
      if (!poll || poll.onBoard === on) return;
      poll.onBoard = on;
      changed();
    }

    /** Done with the poll: it goes from every screen (and is kept with the lesson's polls). */
    function end() {
      if (!poll) return;
      letGo();
      const json = J({ t: 'poll', id: 0 });
      for (const s of followers()) sendTo(s, json);
      answersPollEnded();
      hook('pollChanged'); // boards being compared: their boards again
      changed();
    }

    /** A student's answer: a choice (or typed words, or a drawing), with or without Lock it in. */
    function answer(s, id, choice, lock, drawing, typed) {
      if (!s || !s.approved || !inClass(s.key)) return;
      if (answerSelf(s, id, choice, lock, drawing, typed)) return true; // a page's poll, at their own pace
      const p = poll;
      if (!p || !p.open || p.id !== id) { if (p) sendPoll(s); return; }
      let a = p.answers.get(s.key);
      if (!a) { a = { choice: -1, locked: false, changes: 0, name: '', path: [], drawing: null }; p.answers.set(s.key, a); }
      if (p.kind === 'draw') {
        if (drawing != null) a.drawing = cleanDrawing(drawing);
        a.choice = a.drawing ? 0 : -1;
        if (a.choice < 0) lock = false;
      } else if (!setChoice(p, a, choice, typed)) { sendPoll(s); return; }
      a.locked = !!lock && a.choice >= 0;
      a.name = s.name;
      if (a.locked) { p.drafts.delete(s.key); p.drawDrafts.delete(s.key); }
      sendPoll(s);
      hook('answerChanged', s.key);
      changed();
    }

    function setChoice(p, a, choice, typed) {
      let c;
      if (p.typed) { if (typeof typed !== 'string') return true; c = typedChoice(p, typed); } // (just locking in)
      else if (Number.isInteger(choice)) c = choice;
      else return true;
      if (p.multi && c === 0) { if (a.choice >= 0) a.changes++; a.choice = -1; a.locked = false; return true; } // (every choice tapped off)
      if (!validChoice(p, c)) return false;
      if (a.choice >= 0 && a.choice !== c) a.changes++;
      if (p.typed && a.choice >= 0 && a.choice !== c) carryMarks(p, a, a.choice, c);
      a.choice = c;
      if (!a.path.length || a.path[a.path.length - 1] !== c) a.path.push(c);
      return true;
    }

    /** A student changed their typed answer: the old words' star and hidden mark go with them if nobody else wrote them. */
    function carryMarks(p, a, from, to) {
      if ([...p.answers.values()].some((x) => x !== a && x.choice === from)) return;
      const at = p.starred.indexOf(from);
      if (at >= 0) {
        if (p.starred.includes(to) || p.hidden.has(to)) p.starred.splice(at, 1);
        else p.starred[at] = to;
      }
      if (p.hidden.delete(from) && ![...p.answers.values()].some((x) => x !== a && x.choice === to)) {
        p.hidden.add(to);
        p.starred = p.starred.filter((i) => i !== to);
      }
    }

    /** What a student is typing (short or long answer), for the teacher's grid only: not an answer. */
    function draft(s, id, text) {
      const p = poll;
      if (!s || !s.approved || !p || !p.open || !p.typed || p.id !== id) return null;
      const a = p.answers.get(s.key);
      if (a && a.locked) return null;
      const max = p.kind === 'long' ? MaxLongLength : p.kind === 'cloud' ? MaxCloudLength : MaxTypedLength;
      const clean = String(typeof text === 'string' ? text : '').replace(/\r/g, '').slice(0, max);
      if (p.drafts.get(s.key) === clean) return null;
      p.drafts.set(s.key, clean);
      hook('answerChanged', s.key);
      return clean;
    }

    /** A student's drawing so far in a draw poll, for the teacher's grid only. */
    function drawDraft(s, id, drawing) {
      const p = poll;
      if (!s || !s.approved || !p || !p.open || p.kind !== 'draw' || p.id !== id) return null;
      const a = p.answers.get(s.key);
      if (a && a.locked) return null;
      const clean = cleanDrawing(drawing) || [];
      const had = p.drawDrafts.get(s.key);
      if (had && J(had) === J(clean)) return null;
      p.drawDrafts.set(s.key, clean);
      hook('answerChanged', s.key);
      return clean;
    }

    /** Once a second: a poll whose time ran out closes (and the time-up chime plays). */
    function tick() {
      if (!poll || !poll.open || poll.endsAt == null || now() < poll.endsAt) return;
      close();
      if (ctx.timeUp) ctx.timeUp();
    }

    /** A student (back) on its page: the poll, if there is one (and its page again, for a draw poll). */
    function welcome(s) {
      bgSent.delete(s.key);
      if (answersPoll !== 0) sendTo(s, J({ t: 'compare', on: true })); // drawings side by side: look at the board
      sendPoll(s);
    }

    // ---------- draw polls: the page as a background, and drawings side by side on the whiteboard ----------

    /** The whiteboard's page for the draw poll that asked for it: kept with the poll and sent to every student. */
    function setBackground(page, images, maxBytes) {
      const p = poll;
      if (!p || p.kind !== 'draw' || !p.wantsBg || p.bg || !page || typeof page !== 'object') return;
      const bg = { bg: page.bg != null ? page.bg : 'white', h: page.h != null ? page.h : 1080, doc: page.doc != null ? page.doc : null, items: Array.isArray(page.items) ? page.items : [] };
      const imgs = images && typeof images === 'object' ? images : {};
      if (J(bg).length + J(imgs).length > maxBytes) return; // too big to send
      p.bg = bg;
      p.bgImages = imgs;
      sendAll();
      hook('pollChanged');
      changed();
    }

    /** A draw poll's page for the teacher's panel (its pictures for the gallery), or null. */
    function backgroundOf(id) {
      const p = polls.find((x) => x.id === id);
      return p && p.bg ? { t: 'pollBg', id, page: p.bg, images: p.bgImages || {} } : null;
    }

    /** Show drawings on the whiteboard: these students' (2 to 4), everyone's who answered (keys null), or stop ([]). */
    function showAnswers(id, keys, named) {
      const stop = Array.isArray(keys) && keys.length === 0;
      if (!stop) hook('clearShown', false); // one thing on the whiteboard at a time: a board on show gives way
      const covered = () => answersPoll !== 0 || !!(ctx.otherCovered && ctx.otherCovered());
      const was = covered();
      const p = polls.find((x) => x.id === id && x.kind === 'draw');
      answersShown = [];
      answersPoll = 0;
      if (ctx.isOpen() && p && !stop) {
        const done = new Set([...p.answers].filter(([, a]) => a.locked && a.drawing).map(([k]) => k));
        const pick = keys == null
          ? ctx.approved().filter((s) => done.has(s.key)).map((s) => s.key)
          : [...new Set(keys)].filter((k) => done.has(k)).slice(0, MaxCompare);
        if (pick.length >= (keys == null ? 1 : 2)) { answersShown = pick; answersPoll = p.id; hook('clearShown', true); } // (boards side by side give way)
      }
      answersNamed = !!named;
      const on = covered();
      if (was !== on) { const json = J({ t: 'compare', on }); for (const s of followers()) sendTo(s, json); }
      if (ctx.shown) ctx.shown(answersJson());
      changed();
    }

    function answersJson() {
      const p = polls.find((x) => x.id === answersPoll);
      if (!p || !answersShown.length) return { type: 'compareBoards', off: true };
      const letters = answersShown.length <= MaxCompare;
      const boards = answersShown.map((key, i) => {
        const a = p.answers.get(key);
        const page = p.bg ? JSON.parse(J(p.bg)) : { bg: 'white', h: 1080, items: [] };
        if (!Array.isArray(page.items)) page.items = [];
        if (a && a.drawing) for (const it of a.drawing) page.items.push(JSON.parse(J(it)));
        return { key: 'a' + i, imgKey: 'poll' + p.id, label: letters ? String.fromCharCode(65 + i) : String(i + 1), name: answersNamed && a ? a.name : null, page };
      });
      return {
        type: 'compareBoards', named: answersNamed, boards, images: p.bgImages || {},
        title: `${p.question || `Poll ${p.no}`} · ${answersShown.length === 1 ? '1 answer' : letters ? `${answersShown.length} answers` : `all ${answersShown.length} answers`}`,
      };
    }

    /** The poll ended (or another started): its drawings leave the whiteboard. */
    function answersPollEnded() { if (answersPoll !== 0 && (!poll || poll.id !== answersPoll)) showAnswers(0, [], false); }

    // ---------- for the teacher's grid (StudentClass.Grid.cs and .Compare.cs) ----------

    const live = () => (poll && poll.open ? poll : null);
    /** A student's answer to the poll open now: 'none', 'picked' or 'locked'; null: no poll. */
    function stateOf(key) {
      const p = live();
      if (!p) return null;
      const a = p.answers.get(key);
      if (!a) return 'none';
      if (a.locked) return 'locked';
      return a.choice >= 0 || (a.drawing && a.drawing.length) ? 'picked' : 'none';
    }
    const saidWords = (p, choice) => (!p.texts ? '' : p.choices.map((_, i) => i).filter((i) => has(p, choice, i) && i < p.texts.length && p.texts[i]).map((i) => p.texts[i]).join(' · '));
    /** What a student has answered in the poll open now, for their card on the grid (null: no poll). */
    function answerOf(key) {
      const p = live();
      if (!p) return null;
      const a = p.answers.get(key);
      const locked = !!(a && a.locked);
      const o = { kind: p.kind, locked, id: p.id };
      if (p.kind === 'draw' && p.bg) o.bg = true;
      if (p.kind === 'draw' && !locked && p.drawDrafts.has(key)) o.drawing = true;
      if (a && a.choice >= 0 && validChoice(p, a.choice)) {
        if (p.kind === 'draw') o.drew = true;
        else if (p.typed) {
          o.text = p.choices[a.choice];
          o.choice = a.choice;
          const star = p.starred.indexOf(a.choice);
          if (star >= 0) o.star = star + 1;
          if (p.hidden.has(a.choice)) o.hidden = true;
        } else {
          o.pick = said(p, a.choice);
          const words = saidWords(p, a.choice);
          if (words) o.words = words;
        }
      }
      if (p.typed && !locked && p.drafts.has(key)) o.draft = p.drafts.get(key);
      return o;
    }
    /** For a grid that opens during a draw poll: every drawing so far (pollDrawing messages). */
    function drawingsForGrid() {
      const p = live();
      if (!p || p.kind !== 'draw') return [];
      const out = [];
      for (const s of ctx.approved()) {
        const a = p.answers.get(s.key);
        const d = a && a.drawing ? a.drawing : p.drawDrafts.get(s.key);
        if (d) out.push({ t: 'pollDrawing', key: s.key, id: p.id, drawing: d, locked: !!(a && a.locked) });
      }
      return out;
    }
    /** During a poll, a compared student's answer is what's worth comparing (null: no poll, so their board). */
    function compareAnswer(key) {
      const p = poll;
      if (!p) return null;
      const a = p.answers.get(key);
      const locked = !!(a && a.locked);
      if (p.kind === 'draw') {
        const d = a && a.drawing ? a.drawing : p.drawDrafts.get(key);
        const page = p.bg ? JSON.parse(J(p.bg)) : { bg: 'white', h: 1080 };
        if (!Array.isArray(page.items)) page.items = [];
        if (d) for (const st of d) page.items.push(JSON.parse(J(st)));
        return { page, images: p.bgImages || {}, answer: { kind: 'draw', locked, none: !d } };
      }
      const o = { kind: p.kind, locked };
      if (a && a.choice >= 0 && validChoice(p, a.choice)) {
        if (p.typed) o.text = p.choices[a.choice];
        else { o.pick = said(p, a.choice); const words = saidWords(p, a.choice); if (words) o.words = words; }
      }
      const draftNow = p.drafts.get(key);
      if (p.typed && p.open && !locked && draftNow) { o.text = draftNow; o.typing = true; }
      return { answer: o };
    }

    // ---------- for the teacher ----------

    /** The poll for Class tools (null: none). mine: the teacher's own screens; the whiteboard gets less while open. */
    function status(mine) {
      const p = poll;
      if (!p) return null;
      const people = ctx.approved();
      let got = 0, locked = 0;
      for (const s of people) { const a = p.answers.get(s.key); if (a && a.choice >= 0) { got++; if (a.locked) locked++; } }
      const full = !!mine || !p.open;
      return {
        id: p.id, no: p.no, kind: p.kind, choices: p.typed && !full ? [] : p.choices, open: p.open, shown: p.shown,
        correct: full ? p.correct : -1, correctShown: !p.open && p.correctShown,
        question: p.question, texts: p.texts, shuffle: p.shuffle, onBoard: p.onBoard,
        leftMs: p.open && p.endsAt != null ? Math.max(0, p.endsAt - now()) : null,
        answered: got, locked, total: people.length,
        drawings: p.kind === 'draw' && full
          ? people.filter((s) => { const a = p.answers.get(s.key); return a && a.locked && a.drawing; }).map((s) => ({ key: s.key, name: mine ? s.name : null, drawing: p.answers.get(s.key).drawing }))
          : null,
        bgId: p.bg ? p.id : null, answersShown: answersPoll === p.id ? answersShown.length : 0,
        counts: full ? counts(p) : null,
        order: p.typed && full ? typedOrder(p, counts(p), false) : null,
        hidden: p.typed ? [...p.hidden] : null,
        spot: spotOf(p), spotIds: [...p.spot],
        starred: p.typed && full ? [...p.starred] : null,
        who: full ? people.map((s) => { const a = p.answers.get(s.key); return { name: s.name, choice: a ? a.choice : -1, locked: a ? a.locked : false, changes: a ? a.changes : 0 }; }) : null,
      };
    }

    /** The lesson's closed polls, for Class tools: how each went, no names. */
    function history() {
      return polls.filter((p) => !p.open).map((p) => {
        const n = answered(p);
        const right = p.correct >= 0 ? [...p.answers.values()].filter((a) => a.choice === p.correct).length : 0;
        return {
          no: p.no, page: p.page, pageQ: p.pageQ, self: !!p.selfPaced, what: pollWhat(p), question: p.question, answered: n,
          correct: p.correct >= 0 ? said(p, p.correct) : null,
          percent: p.correct >= 0 && n > 0 ? Math.round(100 * right / n) : null,
        };
      });
    }

    // Lesson so far (StudentClass.Lesson.cs): the lesson's closed polls summed up live; on the whiteboard with no names.
    let lessonShown = false, lessonAnswers = false, lessonOnly = 0;
    const doneWith = (p) => !p.open && answered(p) > 0;
    function showLesson(on, answers, only = 0) {
      on = !!on; answers = !!answers; only = Number.isInteger(only) ? only : 0;
      if (only !== 0 && !polls.some((p) => p.no === only && doneWith(p))) only = 0;
      if (on && !polls.some(doneWith)) on = false;
      if (!on) { answers = false; only = 0; }
      if (lessonShown === on && lessonAnswers === answers && lessonOnly === only) return;
      lessonShown = on; lessonAnswers = answers; lessonOnly = only;
      changed();
    }
    const avg = (xs) => xs.reduce((x, y) => x + y, 0) / xs.length;
    function lessonSummary() {
      const list = polls.filter(doneWith);
      if (!list.length) return null;
      const tot = total();
      const rows = list.map((p) => {
        const c = p.choices.map((_, i) => [...p.answers.values()].filter((a) => has(p, a.choice, i)).length);
        const n = answered(p);
        const order = p.typed ? typedOrder(p, c, true) : c.map((_, i) => i);
        const correctAt = p.multi ? -1 : order.indexOf(p.correct);
        const correctSet = p.multi && p.correct >= 0 ? order.map((ci, at) => [ci, at]).filter(([ci]) => has(p, p.correct, ci)).map(([, at]) => at) : null;
        const percent = p.correct >= 0 && n > 0 ? Math.round(100 * [...p.answers.values()].filter((a) => a.choice === p.correct).length / n) : null;
        let wrong = -1;
        if (p.correct >= 0 && !p.multi) for (const i of order) if (i !== p.correct && c[i] > 0 && (wrong < 0 || c[i] > c[wrong])) wrong = i;
        return {
          no: p.no, page: p.page, pageQ: p.pageQ, self: !!p.selfPaced, question: p.question, what: pollWhat(p), choices: order.map((i) => p.choices[i]),
          texts: p.texts ? order.map((i) => (i < p.texts.length ? p.texts[i] : '')) : null,
          who: order.map((i) => [...p.answers.values()].filter((a) => has(p, a.choice, i) && a.name).map((a) => a.name).sort(cmp)),
          at: clock12(new Date(p.started)), earlier: p.session !== session,
          counts: order.map((i) => c[i]), answered: n, total: tot, correct: correctAt, correctSet, multi: p.multi, percent,
          wrong: wrong >= 0 ? p.choices[wrong] : null, wrongCount: wrong >= 0 ? c[wrong] : 0,
          flag: percent == null ? null : percent < 50 ? 'reteach' : percent >= 85 ? 'gotit' : null,
        };
      });
      const marked = list.filter((p) => p.correct >= 0);
      const names = everyone(list);
      const students = names.map((name) => ({
        name,
        right: marked.filter((p) => [...p.answers.values()].some((a) => a.choice === p.correct && sameName(a.name, name))).length,
        answered: list.filter((p) => [...p.answers.values()].some((a) => a.choice >= 0 && sameName(a.name, name))).length,
      }));
      const withPercent = rows.filter((r) => r.percent != null);
      return {
        polls: rows, marked: marked.length,
        answeredAvg: tot === 0 ? 0 : Math.round(avg(rows.map((r) => 100 * r.answered / Math.max(1, r.total)))),
        correctAvg: withPercent.length ? Math.round(avg(withPercent.map((r) => r.percent))) : null,
        students,
        again: marked.length ? students.filter((s) => s.right * 2 < marked.length).map((s) => s.name) : [],
        shown: lessonShown, answers: lessonAnswers, only: lessonOnly,
      };
    }

    /** Everyone in the class, and anyone who answered these polls and has left, by name. */
    function everyone(list) {
      const out = [];
      const add = (n) => { if (n && !out.some((x) => sameName(x, n))) out.push(n); };
      for (const s of ctx.approved()) add(s.name);
      for (const p of list) for (const a of p.answers.values()) if (a.choice >= 0) add(a.name);
      return out.sort(cmp);
    }

    /**
     * The lesson's closed polls as a CSV file's text: one row per student, one column per poll, their score where
     * correct answers are marked, then each poll's summary. names false: "Student 1"… instead. Null: none closed yet.
     */
    function csv(names, className) {
      const list = polls.filter(doneWith);
      if (!list.length) return null;
      const people = everyone(list);
      const marked = list.filter((p) => p.correct >= 0);
      const lines = [];
      const row = (cells) => lines.push(cells.map(cell).join(','));
      row(['PadLink poll results', className || '', day(new Date(now()))]);
      row([]);
      const head = [names ? 'Name' : 'Student', ...list.map((p) => `Poll ${p.no} (${clock24(new Date(p.started))})` + (p.question ? ': ' + p.question : ''))];
      if (marked.length) head.push('Correct', 'Percent');
      row(head);
      people.forEach((name, i) => {
        const r = [names ? name : `Student ${i + 1}`];
        for (const p of list) {
          const a = [...p.answers.values()].find((x) => x.choice >= 0 && sameName(x.name, name));
          r.push(a ? said(p, a.choice) : '');
        }
        if (marked.length) {
          const right = marked.filter((p) => [...p.answers.values()].some((x) => x.choice === p.correct && sameName(x.name, name))).length;
          r.push(`${right} of ${marked.length}`, `${Math.round(100 * right / marked.length)}%`);
        }
        row(r);
      });
      row([]);
      row(['', ...list.map((p) => `Poll ${p.no}`)]);
      row(['Question', ...list.map((p) => p.question)]);
      row(['Answers', ...list.map((p) => (p.texts ? p.choices.map((c, i) => (p.texts[i] ? `${c}: ${p.texts[i]}` : c)).join(' · ') : pollWhat(p)))]);
      row(['Correct answer', ...list.map((p) => (p.correct >= 0 ? said(p, p.correct) : ''))]);
      row(['Answered', ...list.map((p) => String(answered(p)))]);
      row(['Percent correct', ...list.map((p) => (p.correct >= 0 ? `${Math.round(100 * [...p.answers.values()].filter((a) => a.choice === p.correct).length / answered(p))}%` : ''))]);
      row(['How many chose each', ...list.map((p) => p.choices.map((c, i) => `${c}: ${[...p.answers.values()].filter((a) => has(p, a.choice, i)).length}`).join(' · '))]);
      return { text: lines.join('\r\n') + '\r\n', count: list.length };
    }

    /**
     * The lesson's poll report as one HTML page (StudentClass.PollReport.cs, the same page the Windows app makes into a
     * PDF; in a browser it's printed and saved as a PDF): the class at a glance, each poll with its bars and stats,
     * each student's answers and score, and how to read it. names: false shows "Student 1"… instead. logo: an image URL.
     * Null when no poll has closed with answers yet.
     */
    function reportHtml(names, className, logo) { return reportOf(polls.filter(doneWith), names, className, logo, false); }

    /** A kept poll (record, above), back as a poll: for the report of every day. Null if it's damaged. */
    function pollOf(r, no) {
      if (!r || typeof r !== 'object' || !Array.isArray(r.choices) || !Array.isArray(r.answers)) return null;
      const kind = knownKind(r.kind) ? r.kind : 'letters';
      const choices = r.choices.slice(0, 200).map((c) => String(c == null ? '' : c));
      const at = Date.parse(r.at);
      const p = {
        id: -no, no, kind, choices, typed: isTyped(kind), multi: kind === 'multi', noCorrect: noCorrect(kind), open: false,
        question: typeof r.question === 'string' ? r.question : '', texts: Array.isArray(r.texts) ? r.texts.map((t) => String(t == null ? '' : t)) : null,
        correct: -1, shuffle: r.shuffle === true, page: Number.isInteger(r.page) ? r.page : -1, pageQ: Number.isInteger(r.pageQ) ? r.pageQ : 0,
        qid: cleanQid(r.qid), started: Number.isNaN(at) ? now() : at, answers: new Map(),
      };
      if (validChoice(p, r.correct)) p.correct = r.correct;
      r.answers.forEach((a, k) => {
        if (!a || !validChoice(p, a.choice)) return;
        const path = Array.isArray(a.path) ? a.path.filter((i) => validChoice(p, i)) : [];
        p.answers.set('h' + k, { choice: a.choice, locked: a.locked === true, name: String(a.name || ''), path, changes: Math.max(0, path.length - 1) });
      });
      return p;
    }

    /**
     * The board's prepared questions this class has been asked, on any day (kept: this class's kept polls, oldest
     * first), the last asked last: the whiteboard moves on to the next, and offers to pick up where the class left off.
     */
    function askedQids(kept) {
      const asked = [];
      for (const r of Array.isArray(kept) ? kept : []) { const q = r && cleanQid(r.qid), at = r && Date.parse(r.at); if (q && !Number.isNaN(at)) asked.push([q, at]); }
      for (const p of polls) if (p.qid) asked.push([p.qid, p.started]);
      asked.sort((a, b) => a[1] - b[1]);
      const out = [];
      for (let i = asked.length - 1; i >= 0; i--) if (!out.includes(asked[i][0])) out.unshift(asked[i][0]);
      return out;
    }

    /**
     * The report of every day this class answered the board's questions (boardQids, in the board's order; kept: this
     * class's kept polls): each time a question was asked, in board order, then by date. This lesson's count as they
     * stand now (and are kept). Null when there's none.
     */
    function allDaysReportHtml(boardQids, kept, names, className, logo) {
      const order = new Map();
      (Array.isArray(boardQids) ? boardQids : []).forEach((q, i) => { if (typeof q === 'string' && !order.has(q)) order.set(q, i); });
      const bySid = new Map();
      for (const r of Array.isArray(kept) ? kept : []) if (r && typeof r.sid === 'string') bySid.set(r.sid, r);
      for (const p of polls) if (!p.open && p.qid && answered(p) > 0) { remember(p); const r = record(p); bySid.set(r.sid, r); }
      const recs = [...bySid.values()].filter((r) => typeof r.qid === 'string' && order.has(r.qid))
        .sort((a, b) => order.get(a.qid) - order.get(b.qid) || String(a.at).localeCompare(String(b.at)));
      const list = [];
      for (const r of recs) { const p = pollOf(r, list.length + 1); if (p && answered(p) > 0) list.push(p); }
      return reportOf(list, names, className, logo, true);
    }

    /** This class's kept results were cleared: this lesson's prepared questions aren't kept again (a fresh start). */
    /** Every kept poll of one class, oldest first, as one report (PadLink Go's kept results). Its html, or null. */
    function keptReportHtml(kept, className, logo) {
      const recs = (Array.isArray(kept) ? kept : []).filter((r) => r && typeof r === 'object').sort((a, b) => String(a.at).localeCompare(String(b.at)));
      const list = [];
      for (const r of recs) { const p = pollOf(r, list.length + 1); if (p && answered(p) > 0) list.push(p); }
      const r = list.length ? reportOf(list, true, className, logo, true) : null;
      return r ? r.html : null;
    }
    function forgetQids() { for (const p of polls) p.qid = null; changed(); }

    function reportOf(list, names, className, logo, days) {
      if (!list.length) return null;
      const people = everyone(list);
      const shown = (name) => (names ? name : `Student ${people.findIndex((n) => sameName(n, name)) + 1}`);
      const answerOf = (p, name) => [...p.answers.values()].find((a) => a.choice >= 0 && sameName(a.name, name)) || null;
      const E = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const pct = (v) => `${Math.round(v)}%`;
      const clip = (s, max) => (s.length <= max ? s : s.slice(0, max - 1).trimEnd() + '…');
      const time = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
      const dayTime = (t) => new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      const shortDay = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const rows = list.map((p) => {
        const n = answered(p);
        const right = p.correct >= 0 ? [...p.answers.values()].filter((a) => a.choice === p.correct).length : 0;
        return { p, answered: n, right, percent: p.correct >= 0 ? (100 * right) / n : null };
      });
      const marked = rows.filter((r) => r.p.correct >= 0);
      const score = new Map(people.map((n) => [n, marked.filter((r) => { const a = answerOf(r.p, n); return a && a.choice === r.p.correct; }).length]));
      // Discrimination: the stronger students (top 27% by overall score) against the weaker (bottom 27%).
      const ranked = people.filter((n) => marked.some((r) => answerOf(r.p, n))).sort((a, b) => score.get(b) - score.get(a));
      const group = Math.max(2, Math.round(ranked.length * 0.27));
      const canDiscriminate = marked.length >= 3 && ranked.length >= 6;
      const discrimination = (p) => {
        if (!canDiscriminate || p.correct < 0) return null;
        const share = (who) => { const a = who.map((n) => answerOf(p, n)).filter(Boolean); return a.length ? a.filter((x) => x.choice === p.correct).length / a.length : 0; };
        return { top: share(ranked.slice(0, group)), bottom: share(ranked.slice(-group)) };
      };
      const difficulty = (v) => (v >= 85 ? 'most have it' : v >= 50 ? 'mixed' : 'worth reteaching');
      const discWords = (d) => (d >= 0.3 ? 'separates understanding well' : d >= 0.1 ? 'separates it a little' : d > -0.05 ? 'no difference: too easy, too hard or guessed' : 'weakest did better: check the wording or answer key');
      const total = people.length;
      const participation = rows.reduce((sum, r) => sum + (total === 0 ? 0 : (100 * r.answered) / total), 0) / rows.length;
      const first = time(list[0].started), last = time(list[list.length - 1].started);
      const t0 = Math.min(...list.map((p) => p.started)), t1 = Math.max(...list.map((p) => p.started));
      const span = days
        ? (new Date(t0).toDateString() === new Date(t1).toDateString() ? new Date(t0).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) : `${shortDay(t0)} – ${shortDay(t1)}`)
        : (first === last ? first : `${first} – ${last}`);
      const today = new Date(now()).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
      const logoImg = logo ? `<img src="${E(logo)}" alt="">` : '';
      let h = `<!doctype html><html><head><meta charset="utf-8"><title>PadLink poll report · ${E(className)}</title><style>${ReportCss}</style></head><body>
<header class="top">
  <div class="brand">${logoImg}<span><b>PadLink</b><small>${days ? 'Poll report · every day' : 'Poll report'}</small></span></div>
  <div class="when">${E(today)}<br>${E(span)}</div>
</header>
<h1>${E(className || 'Class')}</h1>
<p class="lede">${list.length} poll${list.length === 1 ? '' : 's'}${days ? ' · every day this board was used, in its order' : ''} · ${total} student${total === 1 ? '' : 's'}${names ? '' : ' · names hidden'}</p>
<section class="cards">
  <div class="card"><b>${list.length}</b><span>Polls</span></div>
  <div class="card"><b>${total}</b><span>Students</span></div>
  <div class="card"><b>${pct(participation)}</b><span>Answered, on average</span></div>
  <div class="card ${marked.length ? 'good' : ''}"><b>${marked.length ? pct(marked.reduce((s, r) => s + r.percent, 0) / marked.length) : '–'}</b><span>${marked.length ? 'Correct, on average' : 'No correct answers marked'}</span></div>
</section>
`;
      // At a glance
      h += '<h2>At a glance</h2><table class="glance"><thead><tr><th>Poll</th><th>Question</th><th>Answered</th><th>Correct</th><th></th></tr></thead><tbody>';
      for (const r of rows) {
        const flag = r.percent == null ? '' : r.percent < 50 ? '<span class="tag warn">Reteach?</span>' : r.percent >= 85 ? '<span class="tag ok">Got it</span>' : '';
        h += `<tr><td class="no">${r.p.no}</td><td>${E(r.p.question || pollWhat(r.p))}</td><td>${r.answered} of ${total}</td><td>${r.percent != null ? pct(r.percent) : '<span class="muted">–</span>'}</td><td>${flag}</td></tr>`;
      }
      h += '</tbody></table>';
      // Each poll
      h += '<h2>Poll by poll</h2>';
      for (const r of rows) {
        const p = r.p;
        h += `<section class="poll"><div class="poll-head"><span class="pill">Poll ${p.no}</span><span class="muted">${E(days ? dayTime(p.started) : time(p.started))} · ${E(pollWhat(p))}${p.shuffle ? ' · shuffled' : ''}</span></div>`;
        const hasWords = !!(p.texts && p.texts.some((t) => t));
        const typed = p.typed;
        const bars = !typed || p.kind === 'num' || (p.kind === 'text' && p.correct >= 0);
        h += `<h3>${E(p.question || '(The question was on the board.)')}</h3><div class="poll-body">`;
        const countOf = (i) => [...p.answers.values()].filter((a) => a.choice === i).length;
        if (!bars) {
          h += '<div class="answers">';
          const order = p.choices.map((_, i) => i).sort((a, b) => countOf(b) - countOf(a) || a - b);
          for (const i of order) {
            const got = countOf(i);
            if (!got) continue;
            const who = people.filter((n) => { const a = answerOf(p, n); return a && a.choice === i; }).map(shown);
            const by = names && who.length ? who.join(', ') : got > 1 ? `${got} students` : '';
            h += `<div class="ans${i === p.correct ? ' right' : ''}"><p>${E(p.choices[i])}${i === p.correct ? ' ✓' : ''}</p>${by ? `<span>${E(by)}</span>` : ''}</div>`;
          }
          h += '</div>';
        } else h += `<div class="bars${hasWords ? ' words' : ''}${typed ? ' typed' : ''}">`;
        for (let i = 0; bars && i < p.choices.length; i++) {
          const n = [...p.answers.values()].filter((a) => has(p, a.choice, i)).length;
          const share = r.answered === 0 ? 0 : (100 * n) / r.answered;
          const right = has(p, p.correct, i);
          const words = hasWords ? `<span class="words">${E(p.texts[i])}</span>` : '';
          h += `<div class="bar${right ? ' right' : ''}"><span class="label">${E(p.choices[i])}${right ? ' ✓' : ''}</span>${words}<div class="track"><div class="fill" style="width:${Math.round(share * 10) / 10}%"></div></div><span class="num"><b>${n}</b> ${pct(share)}</span></div>`;
        }
        h += bars ? '</div><dl class="stats">' : '<dl class="stats">';
        h += `<dt>Answered</dt><dd>${r.answered} of ${total}</dd>`;
        if (r.percent != null) {
          h += `<dt>Correct</dt><dd>${pct(r.percent)} <span class="muted">(${difficulty(r.percent)})</span></dd>`;
          const wrong = p.choices.map((_, i) => i).filter((i) => !has(p, p.correct, i))
            .map((i) => ({ i, n: [...p.answers.values()].filter((a) => has(p, a.choice, i)).length })).filter((x) => x.n > 0)
            .sort((a, b) => b.n - a.n)[0];
          if (wrong) h += `<dt>${p.multi ? 'Most chosen wrong choice' : 'Most chosen wrong answer'}</dt><dd>${E(p.choices[wrong.i])} (${wrong.n})</dd>`;
          const d = discrimination(p);
          if (d) h += `<dt>Strongest vs. weakest students</dt><dd>${pct(d.top * 100)} right vs. ${pct(d.bottom * 100)} <span class="muted">(${discWords(d.top - d.bottom)})</span></dd>`;
        }
        const changedMind = [...p.answers.values()].filter((a) => a.choice >= 0 && a.path && a.path.length > 1);
        if (changedMind.length) {
          let detail = '';
          if (p.correct >= 0) {
            const toRight = changedMind.filter((a) => a.path[0] !== p.correct && a.choice === p.correct).length;
            const toWrong = changedMind.filter((a) => a.path[0] === p.correct && a.choice !== p.correct).length;
            detail = ` <span class="muted">(${toRight} wrong → right, ${toWrong} right → wrong)</span>`;
          }
          h += `<dt>Changed their answer</dt><dd>${changedMind.length}${detail}</dd>`;
        }
        h += '</dl></div><div class="who">';
        for (let i = 0; bars && i < p.choices.length; i++) {
          const who = people.filter((n) => { const a = answerOf(p, n); return a && has(p, a.choice, i); }).map(shown);
          if (who.length) h += `<p><b>${E(p.choices[i])}${has(p, p.correct, i) ? ' ✓' : ''}</b> ${E(who.join(', '))}</p>`;
        }
        const none = people.filter((n) => !answerOf(p, n)).map(shown);
        if (none.length) h += `<p class="muted"><b>No answer</b> ${E(none.join(', '))}</p>`;
        h += '</div></section>';
      }
      // Students
      h += `<section class="students"><h2>Students</h2><table class="grid"><thead><tr><th>${names ? 'Name' : 'Student'}</th>`;
      for (const r of rows) h += `<th class="c">${r.p.no}</th>`;
      if (marked.length) h += '<th class="c">Score</th>';
      h += '</tr></thead><tbody>';
      for (const n of people) {
        h += `<tr><td>${E(shown(n))}</td>`;
        for (const r of rows) {
          const a = answerOf(r.p, n);
          const cls = !a ? 'none' : r.p.correct < 0 ? '' : a.choice === r.p.correct ? 'yes' : 'no';
          const full = a ? said(r.p, a.choice) : '';
          const s = !a ? '–' : r.p.kind === 'long' ? '✓' : clip(full, 14);
          h += `<td class="c ${cls}"${a && s !== full ? ` title="${E(full)}"` : ''}>${E(s)}</td>`;
        }
        if (marked.length) h += `<td class="c score">${score.get(n)} / ${marked.length}</td>`;
        h += '</tr>';
      }
      h += '</tbody></table>';
      if (marked.length) {
        const again = people.filter((n) => score.get(n) * 2 < marked.length).map(shown);
        h += again.length
          ? `<div class="note warn"><b>Might need another look</b> (under half right on the polls with a correct answer): ${E(again.join(', '))}</div>`
          : '<div class="note ok"><b>Everyone got at least half right</b> on the polls with a correct answer.</div>';
      }
      h += `</section>
<section class="how"><h2>How to read this report</h2>
<p><b>Correct</b> is how many of those who answered chose the correct answer (polls where you marked one). Under 50%, the class may need it taught again; 85% or more, most have it.</p>
<p><b>Most chosen wrong answer</b> often points to a shared misconception.</p>
<p><b>Strongest vs. weakest students</b>: how many of the students who did best overall (about the top quarter) got this one right, against the students who did least well (about the bottom quarter). A big gap (say 100% vs. 0%) means the question separates students who understand from those who don't. About the same for both: it was too easy, too hard, or guessed. The weakest doing <i>better</i>: check the question's wording or its answer key. Shown once three or more polls have a correct answer.</p>
<p><b>Changed their answer</b> counts students who switched before the poll closed: wrong → right often means talking or thinking it through helped.</p>
</section>
<footer class="end">${logo ? `<img src="${E(logo)}" alt="" style="height:18px">` : ''}<span>Made with <b>PadLink</b> · One classroom. Every screen. Every voice.</span></footer>
</body></html>`;
      return { html: h, count: list.length };
    }

    /** The class closed: every poll goes (prepared questions answered are kept first). */
    function reset(rosterId) {
      for (const p of polls) if (p.qid && !p.selfPaced) remember(p);
      // Today's polls for this class, for Lesson so far if it's opened again today (not ones answered at their own pace)
      const done = polls.filter((p) => !p.open && !p.selfPaced && answered(p) > 0);
      if (rosterId != null && done.length) earlierToday.set(rosterId, { day: today(), polls: done });
      for (const [k, v] of [...earlierToday]) if (v.day !== today()) earlierToday.delete(k);
      selfPolls.clear();
      poll = null;
      polls = [];
      answersPoll = 0;
      answersShown = [];
      answersNamed = false;
      lessonShown = lessonAnswers = false;
      lessonOnly = 0;
      bgSent.clear();
    }

    /** For the tests: the poll's answers as text ("Ava:B* Ben:A", * = locked in). */
    function text() {
      const p = poll;
      if (!p) return '';
      return ctx.approved().filter((s) => p.answers.has(s.key) && p.answers.get(s.key).choice >= 0).sort((a, b) => (a.name < b.name ? -1 : 1))
        .map((s) => { const a = p.answers.get(s.key); return `${s.name}:${p.multi ? said(p, a.choice).replace(/, /g, '+') : p.choices[a.choice]}${a.locked ? '*' : ''}`; }).join(' ');
    }


    /** The class opened: a new lesson (its own id); the same class again today gets its earlier polls back. */
    function newLesson(rosterId, newSession) {
      if (newSession) session = newSession;
      const earlier = rosterId != null ? earlierToday.get(rosterId) : null;
      if (earlier && earlier.day === today()) polls.push(...earlier.polls);
    }

    // ---------- a page's polls at their own pace (StudentClass.SelfPaced.cs) ----------
    // At their own pace, each lesson page with prepared polls is answered when a student gets to it, with no shared
    // countdown. With "check right away" (selfCheck), locking in shows the student ✓ or the right answer, and it's final;
    // otherwise they can change it until the teacher goes back to You lead. Then every such poll closes and joins the
    // lesson's polls (Lesson so far, the CSV, the report). Never on the whiteboard.
    const selfPolls = new Map(); // "key#q" → poll, while their own pace lasts
    let selfCheck = ctx.selfCheck !== false;
    const MaxPagePolls = 20;

    /** One page's poll as this student sees it: their answer, and (checked right away, locked in) the right one. */
    function sendSelf(s, p) {
      const mine = p.answers.get(s.key);
      const checkedNow = selfCheck && mine && mine.locked && p.correct >= 0;
      let bg = null;
      if (p.bg) {
        const got = bgSent.get(s.key) || new Set();
        if (!got.has(p.id)) { got.add(p.id); bgSent.set(s.key, got); bg = { page: p.bg, images: p.bgImages || {} }; }
      }
      sendTo(s, J({
        t: 'spoll', src: p.src, q: p.pageQ, of: p.of, id: p.id, kind: p.kind, choices: p.typed ? [] : p.choices, open: p.open, question: p.question, texts: p.texts,
        bg, hasBg: !!p.bg, wantsBg: p.wantsBg, drawing: mine ? mine.drawing : null,
        shuffle: p.shuffle, mine: mine ? mine.choice : -1, locked: mine ? mine.locked : false, selfCheck,
        correct: checkedNow ? p.correct : -1, final: !!(selfCheck && mine && mine.locked),
        mineText: p.typed && mine && mine.choice >= 0 ? p.choices[mine.choice] : null,
        correctText: checkedNow && p.typed ? p.choices[p.correct] : null,
      }));
    }

    /**
     * A lesson page's prepared poll arrived (their own pace): open it for students, or update it if nobody has answered
     * yet. key: the page's key; order: its place among the pages; spec: the poll; page/images: the page (a draw poll's
     * background); q of of: which of the page's questions.
     */
    function noteSelf(key, order, spec, page, images, q, of) {
      if (!spec || typeof spec !== 'object') return;
      const kind = knownKind(spec.kind) ? spec.kind : 'letters';
      const count = int(spec.count) == null ? 4 : spec.count;
      const slot = `${key}#${q}`;
      const had = selfPolls.get(slot);
      if (had) {
        had.page = order;
        const newCount = had.of !== of;
        had.of = of;
        if (had.answers.size > 0 || !had.open) {
          if (newCount) for (const s of followers()) sendSelf(s, had); // ("Question 2 of 3" changed)
          return;
        }
        polls = polls.filter((x) => x !== had);
      }
      const p = {
        id: ++ids, no: polls.length + 1, started: now(), session, kind, choices: pollChoices(kind, count),
        typed: isTyped(kind), multi: kind === 'multi', noCorrect: noCorrect(kind),
        open: true, endsAt: null, shown: false, correct: -1, correctShown: false,
        question: cleanText(spec.question, MaxQuestionLength), texts: null,
        shuffle: spec.shuffle === true && (kind === 'letters' || kind === 'multi'), wantsBg: false,
        onBoard: false, page: order, pageQ: q, of, src: key, selfPaced: true, qid: null,
        keys: [], hidden: new Set(), spot: [], starred: [], spotNamed: false,
        bg: null, bgImages: null, answers: new Map(), drafts: new Map(), drawDrafts: new Map(),
      };
      if (Array.isArray(spec.answers)) {
        const w = p.choices.map((_, i) => (i < spec.answers.length ? cleanText(spec.answers[i], MaxAnswerLength) : ''));
        if (w.some((x) => x.length)) p.texts = w;
      }
      if (kind === 'fist' && !p.texts) p.texts = [...FistWords];
      if (p.typed) { p.texts = null; if (!p.noCorrect && typeof spec.answer === 'string' && spec.answer) p.correct = typedChoice(p, spec.answer); }
      else if (!p.noCorrect && validChoice(p, spec.correct)) p.correct = spec.correct;
      if (kind === 'draw' && spec.bg !== false && page && typeof page === 'object') {
        // (the page as students have it: the teacher's part, its picture behind)
        p.wantsBg = true;
        p.bg = JSON.parse(J({ bg: page.bg != null ? page.bg : 'white', h: page.h != null ? page.h : 1080, doc: page.doc != null ? page.doc : null, items: Array.isArray(page.items) ? page.items : [] }));
        p.bgImages = images && typeof images === 'object' ? JSON.parse(J(images)) : {};
      }
      selfPolls.set(slot, p);
      polls.push(p);
      for (const s of followers()) sendSelf(s, p);
    }

    /**
     * Every prepared poll of one lesson page (their own pace). item: the whiteboard's copy of the page for students
     * ({key, order, page, images, polls, poll}): its polls sit beside the page (an older board sends one, as poll).
     */
    function notePage(key, order, item) {
      const specs = Array.isArray(item && item.polls) ? item.polls.filter((x) => x && typeof x === 'object').slice(0, MaxPagePolls)
        : item && item.poll && typeof item.poll === 'object' ? [item.poll] : [];
      const images = item && item.images && typeof item.images === 'object' ? item.images : {};
      for (let qi = 0; qi < specs.length; qi++) noteSelf(key, order, specs[qi], item.page, images, qi, specs.length);
      dropSelf(key, specs.length);
    }

    /** A page now has fewer questions (or is gone): the ones past the end go; answers already given stay, closed. */
    function dropSelf(key, keep) {
      for (const [slot, p] of [...selfPolls]) {
        if (!slot.startsWith(key + '#')) continue;
        const q = Number(slot.slice(key.length + 1));
        if (!Number.isInteger(q) || q < keep) continue;
        selfPolls.delete(slot);
        p.open = false;
        if (answered(p) === 0) polls = polls.filter((x) => x !== p);
        const json = J({ t: 'spollGone', id: p.id, src: p.src });
        for (const s of followers()) sendTo(s, json);
      }
    }

    /** Back to You lead (or the class closes): every page's poll closes and stays with the lesson's polls (one nobody
     *  answered goes). Students' screens put them away. */
    function endSelf() {
      if (selfPolls.size === 0) return;
      for (const p of selfPolls.values()) {
        p.open = false;
        if (answered(p) === 0) polls = polls.filter((x) => x !== p);
      }
      selfPolls.clear();
      polls.forEach((p, i) => { p.no = i + 1; });
      const json = J({ t: 'spollEnd' });
      for (const s of followers()) sendTo(s, json);
      changed();
    }

    /** Every open page's poll, for a student whose board just loaded. */
    function sendSelfAll(s) { for (const p of selfPolls.values()) sendSelf(s, p); }

    /** A student's answer to a page's poll: true if it was one. */
    function answerSelf(s, id, choice, lock, drawing, typed) {
      const p = [...selfPolls.values()].find((x) => x.id === id);
      if (!p) return false;
      let a = p.answers.get(s.key);
      if (!a) { a = { choice: -1, locked: false, changes: 0, name: '', path: [], drawing: null }; p.answers.set(s.key, a); }
      if (selfCheck && a.locked && p.correct >= 0) { sendSelf(s, p); return true; } // checked: final
      if (p.kind === 'draw') {
        if (drawing != null) a.drawing = cleanDrawing(drawing);
        a.choice = a.drawing ? 0 : -1;
        if (a.choice < 0) lock = false;
      } else if (!setChoice(p, a, choice, typed)) { sendSelf(s, p); return true; }
      a.locked = !!lock && a.choice >= 0;
      a.name = s.name;
      sendSelf(s, p);
      changed();
      return true;
    }

    /** Check right away on or off (kept by the host). */
    function setSelfCheck(on) {
      selfCheck = !!on;
      changed();
    }

    /**
     * The teacher's progress while pages' polls are open (null otherwise): each student's page (pageNo(src) → its
     * number), how many they've answered and got right, and how long they've been stuck on a page's question.
     */
    function selfStatus(people, pageNo) {
      if (selfPolls.size === 0) return null;
      const list = [...selfPolls.values()].sort((a, b) => a.page - b.page || a.pageQ - b.pageQ);
      const marked = list.filter((p) => p.correct >= 0).length;
      return {
        selfCheck, polls: list.length, marked,
        people: people.map((s) => {
          const mine = (p) => p.answers.get(s.key);
          const answered = list.filter((p) => { const a = mine(p); return a && a.choice >= 0 && a.locked; }).length;
          const right = list.filter((p) => { const a = mine(p); return p.correct >= 0 && a && a.locked && a.choice === p.correct; }).length;
          const page = s.atSrc ? pageNo(s.atSrc) : null;
          const minutes = Math.floor((now() - (s.atSince || now())) / 60000);
          const waiting = page != null && list.some((p) => { const a = mine(p); return p.src === s.atSrc && !(a && a.locked); });
          return { name: s.name, connected: !!s.link, page, answered, right, stuck: waiting && minutes >= 5 ? minutes : null };
        }),
      };
    }

    /** For the tests: the open pages' polls (page key → poll id; a page's later questions as "key#1"…). */
    function selfForTest() {
      const o = {};
      for (const [slot, p] of selfPolls) o[slot.endsWith('#0') ? slot.slice(0, -2) : slot] = p.id;
      return o;
    }

    return {
      start, close, addTime, showResults, setCorrect, reveal, hideAnswer, star, spot, setOnBoard, end, answer, draft, drawDraft,
      tick, welcome, setBackground, backgroundOf, showAnswers, status, history, showLesson, lessonSummary, csv, reportHtml, allDaysReportHtml, keptReportHtml, askedQids, forgetQids, reset, text,
      stateOf, answerOf, drawingsForGrid, compareAnswer,
      newLesson, notePage, dropSelf, endSelf, sendSelfAll, setSelfCheck, selfStatus, selfForTest,
      get selfCheck() { return selfCheck; }, get lessonOn() { return lessonShown; }, get selfOpen() { return selfPolls.size > 0; },
      get current() { return poll; }, get answersOn() { return answersPoll !== 0; },
    };
  }

  return { PollBook, numberAnswer, textAnswer, cleanDrawing, cleanText, pollChoices, FistWords, MaxSpot, MaxPollSeconds, ReportCss };
});
