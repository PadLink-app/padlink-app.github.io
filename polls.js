// Polls, in JavaScript: the same rules as the Windows app's Classroom/StudentClass.Poll.cs (with DrawPoll.cs and
// Lesson.cs), for PadLink in a browser on a computer. Used by students.js (StudentClass), which gives it the class.
// The teacher asks; every student answers on their Chromebook: A–B up to A–H (or pick all that fit), True/False,
// Yes/No, Fist to Five, a number, a short or long answer, a word cloud, a drawing, steps put in order, or pairs matched.
// A choice tapped but not locked in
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
  const TeamBonus = 2;         // the class goal: what a team adds when everyone on it who answered got it right
  const MaxSpot = 4;           // typed answers shown big at once
  const MaxCompare = 4;        // drawings side by side
  const MaxDrawStrokes = 400, MaxDrawPoints = 40000;
  const MinRows = 2, MaxRows = 8; // put in order, or match: this many steps or pairs
  const MaxArranged = 600;     // different arrangements given to one poll
  const FistWords = ["I don't get it yet", 'I need a lot of help', 'I need some help', "I'm getting there", "I've got it", 'I could teach it'];
  const Kinds = ['tf', 'yn', 'draw', 'num', 'text', 'long', 'multi', 'cloud', 'fist', 'order', 'match'];

  const J = (o) => JSON.stringify(o);
  const cmp = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base' });
  const sameName = (a, b) => cmp(a, b) === 0;
  const isTyped = (k) => k === 'num' || k === 'text' || k === 'long' || k === 'cloud';
  const noCorrect = (k) => k === 'draw' || k === 'fist' || k === 'cloud';
  // Put in order and match: every row (a place in the order, or a prompt) gets one of the items. An answer is the whole
  // arrangement, so right means every row right, and the results count each row by itself.
  const isRows = (k) => k === 'order' || k === 'match';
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
      case 'num': case 'text': case 'long': case 'cloud': case 'order': case 'match': return []; // (they come as they're given)
      case 'fist': return ['0', '1', '2', '3', '4', '5'];
      default: return 'ABCDEFGH'.slice(0, clamp(Number.isInteger(count) ? count : 4, 2, 8)).split('');
    }
  }

  /**
   * The rows of a put-in-order or match question, from what the teacher wrote: answers are the steps in the right order,
   * or what goes with each of prompts. {left, items, right}: right[row] is the item that belongs there. The items are
   * mixed up here (the same way every time for one seed), so what students get never says which goes where. Two prompts
   * can share an item (sorting into groups). What's wrong, in words, when it can't be asked.
   */
  function dealRows(kind, answers, prompts, seed) {
    const words = (list) => (Array.isArray(list) ? list.slice(0, MaxRows) : []).map((t) => cleanText(t, MaxAnswerLength));
    const a = words(answers), l = words(prompts);
    const rows = a.map((r, i) => ({ l: l[i] || '', r })).filter((x) => x.r && (kind === 'order' || x.l));
    if (rows.length < MinRows) return kind === 'order' ? 'Write at least two steps to put in order.' : 'Write at least two pairs to match.';
    const items = [];
    for (const { r } of rows) if (!items.some((x) => sameName(x, r))) items.push(r);
    if (kind === 'order' && items.length < rows.length) return 'Two steps are the same: give each one its own words.';
    if (items.length < MinRows) return 'Every answer is the same: a match needs at least two different ones.';
    const given = items.slice();
    let h = 2166136261;
    for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    const rnd = (n) => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return (h >>> 0) % n; };
    for (let i = items.length - 1; i > 0; i--) { const j = rnd(i + 1); [items[i], items[j]] = [items[j], items[i]]; }
    if (items.every((x, i) => x === given[i])) items.push(items.shift()); // (not already right)
    return { left: kind === 'match' ? rows.map((x) => x.l) : [], items, right: rows.map((x) => items.findIndex((y) => sameName(x.r, y))) };
  }
  const nth = (n) => n + (['th', 'st', 'nd', 'rd'][n % 10 > 3 || Math.floor((n % 100) / 10) === 1 ? 0 : n % 10] || 'th');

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

  /** A typed answer, as shown and its matching key (capitals, extra spaces, end punctuation and quotes don't matter, nor
   *  a "the", "a" or "an" in front: "The Nile" and "Nile" are the same answer). */
  function textAnswer(typed, max = MaxTypedLength) {
    const t = cleanText(String(typed == null ? '' : typed).split(/\s+/).filter(Boolean).join(' '), max);
    const key = t.replace(/^["'“”‘’.!? ]+|["'“”‘’.!? ]+$/g, '').toLowerCase().replace(/^(?:the|an?) (?=["'“”‘’]?[\p{L}\p{N}])/u, '');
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
  // The poll report's look (the class wall's report uses it too). It has to read well printed in black and white: a
  // right answer always has its ✓, and every bar its number.
  const ReportCss = `@page { size: Letter; margin: 0.5in 0.55in 0.65in; }
* { box-sizing: border-box; }
body { margin: 0; font: 10pt/1.4 "Segoe UI", "Helvetica Neue", Arial, sans-serif; color: #0B2A4A; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.top { display: flex; justify-content: space-between; align-items: center; padding-bottom: 9px; border-bottom: 2.5px solid #1690FF; }
.brand { display: flex; align-items: center; gap: 9px; }
.brand img { height: 28px; }
.brand b { display: block; font-size: 13pt; line-height: 1.1; }
.brand small { display: block; font-size: 9pt; color: #0B63B8; font-weight: 600; }
.when { text-align: right; font-size: 9pt; color: #4A6585; }
h1 { margin: 14px 0 0; font-size: 22pt; line-height: 1.15; }
.lede { margin: 2px 0 12px; color: #4A6585; }
h2 { margin: 18px 0 8px; font-size: 13pt; break-after: avoid; }
h3 { margin: 0; font-size: 11.5pt; line-height: 1.3; }
.muted { color: #5C6E86; font-weight: 400; }
/* What stands out: what to do with this, before the numbers */
.next { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.next > div { padding: 10px 14px 12px; border-radius: 10px; background: #F1F6FD; break-inside: avoid; }
.next .warn { background: #FFF4E3; }
.next .ok { background: #EAF7EE; }
.next b.t { display: block; margin-bottom: 3px; font-size: 10.5pt; }
.next p { margin: 3px 0; }
.next small { font-size: 9pt; color: #4A6585; }
table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th { text-align: left; font-size: 9pt; font-weight: 600; color: #4A6585; padding: 5px 8px; border-bottom: 1.5px solid #C4D3E6; }
td { padding: 5px 8px; border-bottom: 1px solid #E3EAF3; vertical-align: top; }
.glance td { vertical-align: middle; }
.glance td.no { width: 34px; font-weight: 700; color: #0B63B8; }
.glance td.n { width: 72px; white-space: nowrap; }
.glance td.p { width: 215px; }
.meter { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 8px; }
.meter i { position: relative; display: block; height: 9px; border-radius: 5px; background: #E8EEF6; }
.meter i u { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 5px; background: #2f9e44; }
.meter i u.low { background: #D9730D; }
.meter i s { position: absolute; top: -3px; bottom: -3px; width: 2.5px; margin-left: -1px; background: #0B2A4A; }
.meter b { min-width: 34px; text-align: right; }
.tag { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 8.5pt; font-weight: 600; white-space: nowrap; }
.tag.warn { background: #FFE8C9; color: #8A4300; }
.tag.ok { background: #DDF3E3; color: #1F6B31; }
/* Each poll: the answers, how many chose each, and who, on one line each */
.poll { margin: 0 0 10px; padding: 11px 14px 10px; border: 1px solid #D3DFED; border-radius: 10px; break-inside: avoid; }
.poll:has(.answers) { break-inside: auto; }
.poll-head { display: grid; grid-template-columns: auto 1fr auto; align-items: start; gap: 10px; }
.pill { min-width: 24px; padding: 1px 7px; border-radius: 7px; background: #0B63B8; color: #fff; font-size: 10.5pt; font-weight: 700; text-align: center; }
.verdict { text-align: right; font-size: 15pt; font-weight: 700; line-height: 1.1; white-space: nowrap; color: #1F6B31; }
.verdict.low { color: #A24A00; }
.verdict small { display: block; font-size: 8.5pt; font-weight: 600; }
.poll-meta { margin: 1px 0 6px; font-size: 9pt; color: #5C6E86; }
.bars { display: flex; flex-direction: column; }
.bar { display: grid; grid-template-columns: 46px 1.5in 62px 1fr; align-items: center; gap: 9px; padding: 3.5px 0; }
.bar + .bar { border-top: 1px solid #EDF2F8; }
.bars.words .bar { grid-template-columns: 30px 1.7in 1.2in 62px 1fr; }
.bars.typed .bar { grid-template-columns: 1.7in 1.3in 62px 1fr; }
.label { font-weight: 700; overflow-wrap: anywhere; line-height: 1.25; }
.words { overflow-wrap: anywhere; line-height: 1.25; }
.track { height: 13px; border-radius: 4px; background: #EDF2F8; overflow: hidden; }
.fill { height: 100%; border-radius: 4px; background: #1690FF; }
.track.was { height: 6px; margin-top: 2px; }
.track.was .fill { background: #8290A8; }
.bar.right .label, .bar.right .words { color: #1F6B31; font-weight: 700; }
.bar.right .fill { background: #2f9e44; }
.bar.right .track.was .fill { background: #8290A8; }
.num { font-size: 9pt; color: #4A6585; white-space: nowrap; }
.num b { color: #0B2A4A; font-size: 10pt; }
.num small { display: block; font-size: 8pt; line-height: 1.1; }
.by { font-size: 9pt; line-height: 1.3; color: #33496A; }
.twice { display: flex; gap: 16px; margin: 0 0 4px; font-size: 9pt; color: #33496A; }
.twice span::before { content: ''; display: inline-block; width: 18px; height: 8px; margin-right: 5px; border-radius: 3px; background: #1690FF; }
.twice .was::before { height: 5px; vertical-align: 2px; background: #8290A8; }
.facts { margin: 7px 0 0; padding-top: 6px; border-top: 1px solid #D3DFED; font-size: 9pt; color: #33496A; }
.facts { display: flex; flex-wrap: wrap; gap: 2px 20px; }
.answers { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.ans { padding: 5px 10px; border-left: 3px solid #B9D3F0; background: #F6F9FD; break-inside: avoid; }
.ans p { margin: 0; line-height: 1.35; white-space: pre-wrap; overflow-wrap: anywhere; }
.ans span { display: block; margin-top: 1px; font-size: 9pt; font-weight: 600; color: #4A6585; }
.ans.right { border-color: #2f9e44; background: #EAF7EE; }
/* Every student: names in one narrow column, an answer in each */
.grid { width: auto; min-width: 45%; }
.grid th.c, .grid td.c { text-align: center; padding: 4px 7px; border-left: 1px solid #E3EAF3; }
.grid td { padding: 4px 8px; line-height: 1.3; }
.grid td:first-child { white-space: nowrap; padding-right: 18px; }
.grid td.c { max-width: 1.1in; overflow-wrap: anywhere; font-size: 9pt; }
.grid td.yes { background: #E3F5E8; color: #1F6B31; font-weight: 700; }
.grid td.no { background: #FDEBE8; color: #A32020; }
.grid td.none { color: #7C8CA3; }
.grid td.score { font-weight: 700; white-space: nowrap; }
.how { margin-top: 16px; padding: 10px 14px; border-radius: 10px; background: #F4F7FB; font-size: 9pt; break-inside: avoid; }
.how h2 { margin: 0 0 4px; font-size: 10.5pt; }
.how p { margin: 3px 0; }
.end { display: flex; align-items: center; justify-content: center; gap: 8px; margin-top: 14px; font-size: 9pt; color: #4A6585; }
.end img { height: 16px; }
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
        case 'order': return 'Put in order';
        case 'match': return 'Match';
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

    // ---------- put in order, and match: one item for each row ----------
    // An arrangement travels as each row's item number ("2,0,1"; "-": still empty), and is one of the poll's choices
    // once somebody gives it (choice 0 is the right one), so scores, reports and asking again work as for any other.

    /** Puts the question's rows on a new poll (dealt from spec, or as they were the first time). What's wrong, or null. */
    function setRows(p, spec, again) {
      if (again) { p.rows = again.rows; p.keys = [...again.keys]; p.choices = [...again.choices]; p.correct = 0; return null; }
      const rows = dealRows(p.kind, spec.answers, spec.prompts, `${session}:${p.id}`);
      if (typeof rows === 'string') return rows;
      p.rows = rows;
      p.keys = [rows.right.join(',')];
      p.choices = [arrangedText(p, rows.right)];
      p.correct = 0;
      return null;
    }
    /** An arrangement as sent, checked: each row's item (null: still empty); null when it isn't one for this poll. */
    function readRows(p, text) {
      if (typeof text !== 'string' || text.length > 40) return null;
      const list = text.split(',').map((x) => (x === '-' ? null : /^\d$/.test(x) ? Number(x) : -1));
      const got = list.filter((x) => x !== null);
      if (list.length !== p.rows.right.length || !got.length || got.some((x) => x < 0 || x >= p.rows.items.length)) return null;
      const once = p.rows.items.length === p.rows.right.length; // (an item each: none twice)
      if (once && new Set(got).size < got.length) return null;
      return p.kind === 'order' && got.length < list.length ? null : list;
    }
    const arrangedText = (p, list) => (p.kind === 'order' ? list.map((x) => p.rows.items[x]).join(' → ')
      : list.map((x, i) => `${p.rows.left[i]} = ${x === null ? '–' : p.rows.items[x]}`).join(' · '));
    function arrangedChoice(p, text) {
      const list = readRows(p, text);
      if (!list) return -1;
      const i = p.keys.indexOf(text);
      if (i >= 0) return i;
      if (p.choices.length >= MaxArranged) return -1;
      p.keys.push(text);
      p.choices = [...p.choices, arrangedText(p, list)];
      return p.choices.length - 1;
    }
    /** Which rows an answer has right. */
    const rowsRight = (p, choice) => { const list = readRows(p, p.keys[choice]) || []; return p.rows.right.map((r, i) => list[i] === r); };
    const howMany = (list) => list.filter(Boolean).length;
    /** Each row's name: without the answer (2nd, or Whale), or with it (2. Larva, or Whale → Mammal). */
    const rowNames = (p, full) => p.rows.right.map((r, i) => (p.kind === 'order' ? (full ? `${i + 1}. ${p.rows.items[r]}` : nth(i + 1)) : full ? `${p.rows.left[i]} → ${p.rows.items[r]}` : p.rows.left[i]));
    /** How many have each row right. here: only students still in the class. */
    function rowCounts(p, here) {
      const c = p.rows.right.map(() => 0);
      for (const [key, a] of p.answers) if (a.choice >= 0 && (!here || inClass(key))) rowsRight(p, a.choice).forEach((ok, i) => { if (ok) c[i]++; });
      return c;
    }
    /** The row most of them got wrong (none: everyone had every row): {i, n}. */
    function mostMissed(p) {
      const n = answered(p), missed = rowCounts(p).map((c, i) => ({ i, n: n - c })).filter((x) => x.n > 0);
      return missed.sort((x, y) => y.n - x.n || x.i - y.i)[0];
    }
    /** The poll is closing: what students had arranged but not locked in counts as their answer, as a tapped choice does. */
    function settle(p) {
      if (!p || !p.rows || !p.open) return;
      for (const [key, text] of p.drafts) {
        const s = ctx.student(key), had = p.answers.get(key);
        if (!s || !s.approved || (had && had.locked)) continue;
        const a = had || { choice: -1, locked: false, changes: 0, name: '', path: [], drawing: null };
        if (!setChoice(p, a, null, text) || a.choice < 0) continue;
        a.name = s.name;
        p.answers.set(key, a);
      }
    }
    const working = (p) => (!p.rows || !p.open ? 0 : [...p.drafts.keys()].filter((key) => { const a = p.answers.get(key); return inClass(key) && !(a && a.choice >= 0); }).length);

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
    function typedOrder(p, c, forClass, b = []) { // (b: how many gave each the first time, when it was asked again)
      const list = p.choices.map((_, i) => i).filter((i) => (c[i] > 0 || b[i] > 0 || (i === p.correct && (!forClass || p.correctShown))) && !(forClass && p.hidden.has(i)));
      return p.kind === 'num'
        ? list.sort((a, b) => (Number(p.keys[a]) || 0) - (Number(p.keys[b]) || 0))
        : list.sort((a, b) => (c[b] - c[a]) || cmp(p.choices[a], p.choices[b]));
    }

    function typedResults(p, mine) {
      const c = counts(p), b = p.before && counts(p.before);
      const order = typedOrder(p, c, true, b || []);
      const right = classCorrect(p);
      return {
        labels: order.map((i) => p.choices[i]), counts: order.map((i) => c[i]),
        answered: c.reduce((x, y) => x + y, 0), total: total(),
        correct: right >= 0 ? order.indexOf(right) : -1, mine: mine && mine.choice >= 0 ? order.indexOf(mine.choice) : -1,
        ...(b ? { before: { counts: order.map((i) => b[i] || 0), answered: b.reduce((x, y) => x + y, 0) } } : {}),
      };
    }
    /** Results row by row (put in order, match): the right items only once the teacher shows the correct answer. */
    function rowResults(p, mine) {
      const shown = classCorrect(p) >= 0;
      return {
        rows: true, labels: rowNames(p, shown), counts: rowCounts(p, true), answered: pollAnswered(p), total: total(), correct: classCorrect(p),
        allRight: [...p.answers].filter(([key, a]) => a.choice === p.correct && inClass(key)).length,
        mine: shown && mine && mine.choice >= 0 ? rowsRight(p, mine.choice) : null,
        ...(p.before ? { before: { counts: rowCounts(p.before, true), answered: pollAnswered(p.before) } } : {}),
      };
    }
    const beforeOf = (p) => (p.before ? { before: { no: p.before.no, counts: p.choices.map((_, i) => counts(p.before)[i] || 0), answered: pollAnswered(p.before) } } : {});
    const pollResults = (p) => ({ counts: counts(p), answered: pollAnswered(p), total: total(), correct: classCorrect(p), ...beforeOf(p) });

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
        t: 'poll', id: p.id, kind: p.kind, choices: p.typed || p.rows ? [] : p.choices, open: p.open, bg, hasBg: !!p.bg, wantsBg: p.wantsBg, drawing: mine ? mine.drawing : null,
        question: p.question, texts: p.texts, shuffle: p.shuffle, onBoard: p.onBoard,
        leftMs: p.open && p.endsAt != null ? Math.max(0, p.endsAt - now()) : null,
        mine: mine ? mine.choice : -1, locked: mine ? mine.locked : false,
        mineText: mine && mine.choice >= 0 ? (p.typed ? p.choices[mine.choice] : p.rows ? p.keys[mine.choice] : null) : null,
        ...(p.rows ? { rows: { left: p.rows.left, items: p.rows.items }, draft: p.open && p.drafts.has(s.key) ? p.drafts.get(s.key) : null } : {}),
        results: !p.shown ? null : p.rows ? rowResults(p, mine) : p.typed ? typedResults(p, mine) : pollResults(p),
        spot: spotOf(p),
      }));
    }
    const sendAll = () => { for (const s of followers()) sendPoll(s); };
    const hook = (name, ...args) => { if (ctx[name]) ctx[name](...args); };

    /** The poll in Class tools is done with: kept with the lesson's polls, unless nobody answered it. */
    function letGo() {
      if (!poll) return;
      settle(poll);
      countForGoal(poll);
      if (poll.open) { poll.open = false; poll.endsAt = null; remember(poll); } // (still open: closed as it stands, so it's in the results too)
      if (answered(poll) === 0) polls = polls.filter((p) => p !== poll);
      poll = null;
    }

    const sidOf = (p) => (p.session || session) + ':' + p.id;
    function record(p) {
      return {
        sid: sidOf(p), ...(p.before ? { before: sidOf(p.before) } : {}), qid: p.qid, page: p.page, pageQ: p.pageQ, at: new Date(p.started).toISOString(),
        question: p.question, kind: p.kind, choices: p.choices, ...(p.rows ? { rows: p.rows, keys: p.keys } : {}), texts: p.texts, correct: p.correct, shuffle: p.shuffle,
        answers: [...p.answers.values()].filter((a) => a.choice >= 0 && a.name).map((a) => ({ name: a.name, choice: a.choice, locked: !!a.locked, path: Array.isArray(a.path) ? [...a.path] : [] })),
      };
    }
    function remember(p) { if (p && p.qid && !p.selfPaced && ctx.remember && answered(p) > 0) { try { ctx.remember(record(p)); } catch { /* not kept */ } } }

    /**
     * Starts a new poll (any poll before it ends). spec: kind, count, seconds, question, answers (each choice's words),
     * correct (a choice) or answer (typed), prompts (match: answers are what goes with each; put in order: answers are
     * the steps, in order), shuffle, board (its question on the whiteboard), page, pageQ, background
     * (a draw poll on the page), qid. What's wrong, or null.
     */
    function start(spec) {
      const q = spec || {};
      if (!ctx.isOpen()) return 'Open the class first (Class tools → Students).';
      const kind = knownKind(q.kind) ? q.kind : 'letters';
      const seconds = clamp(int(q.seconds) || 0, 0, MaxPollSeconds);
      if (isRows(kind) && !q.before) { const bad = dealRows(kind, q.answers, q.prompts, ''); if (typeof bad === 'string') return bad; }
      letGo(); // one still open closes as it stands
      const p = {
        id: ++ids, no: polls.length + 1, started: now(), session, kind, secs: seconds, before: null, choices: pollChoices(kind, int(q.count) == null ? 4 : q.count),
        typed: isTyped(kind), multi: kind === 'multi', noCorrect: noCorrect(kind),
        open: true, endsAt: seconds > 0 ? now() + seconds * 1000 : null, shown: false, correct: -1, correctShown: false,
        question: cleanText(q.question, MaxQuestionLength), texts: null,
        shuffle: !!q.shuffle && (kind === 'letters' || kind === 'multi'), wantsBg: kind === 'draw' && q.background === true,
        onBoard: q.board !== false, page: int(q.page) != null && q.page >= 0 && q.page < 10000 ? q.page : -1,
        pageQ: int(q.pageQ) != null && q.pageQ >= 0 && q.pageQ < 100 ? q.pageQ : 0, qid: cleanQid(q.qid),
        keys: [], hidden: new Set(), spot: [], starred: [], spotNamed: false,
        bg: null, bgImages: null, answers: new Map(), drafts: new Map(), drawDrafts: new Map(),
        goalNo: goal ? goal.no : 0, counted: false, seats: null,
      };
      const texts = Array.isArray(q.answers) ? q.answers.slice(0, 8) : null;
      const words = p.choices.map((_, i) => (texts && i < texts.length ? cleanText(texts[i], MaxAnswerLength) : ''));
      if (words.some((w) => w.length)) p.texts = words;
      else if (kind === 'fist') p.texts = [...FistWords];
      if (p.typed) {
        p.texts = null;
        if (!p.noCorrect && typeof q.answer === 'string' && q.answer.trim()) p.correct = typedChoice(p, q.answer); // (hidden until it closes)
      } else if (!p.noCorrect && validChoice(p, q.correct)) p.correct = q.correct;
      if (q.before) { // asked again: the same words in the same places, so the two times line up
        const b = q.before;
        Object.assign(p, { before: b, correct: b.correct });
        if (p.typed) { p.keys = [...b.keys]; p.choices = [...b.choices]; p.hidden = new Set(b.hidden); }
      }
      if (isRows(kind)) { p.texts = null; setRows(p, q, q.before); }
      poll = p;
      polls.push(p);
      sendAll();
      answersPollEnded(); // an earlier poll's drawings leave the whiteboard
      hook('pollChanged'); // boards being compared: their answers now
      if (p.wantsBg && ctx.wantBg) ctx.wantBg();
      changed();
      return null;
    }

    // Asked again (answer on your own, talk it over, answer again): any kind whose answers can be counted side by side
    const canAskAgain = (p) => !!p && !p.open && !p.selfPaced && !['draw', 'long', 'cloud'].includes(p.kind) && answered(p) > 0;
    /** The poll just closed, asked again: a new poll with the same question and answers. Its results show both times. */
    function again() {
      const p = poll;
      if (!canAskAgain(p)) return p && p.open ? 'Close the poll first, then ask it again.' : 'There’s nothing to ask again.';
      if (!polls.includes(p)) return 'There’s nothing to ask again.';
      return start({
        kind: p.kind, count: p.typed ? undefined : p.kind === 'fist' ? 0 : p.choices.length, seconds: p.secs || 0, question: p.question, answers: p.typed || p.kind === 'fist' ? null : p.texts,
        shuffle: p.shuffle, board: p.onBoard, page: p.page, pageQ: p.pageQ, qid: p.qid, before: p,
      });
    }
    /** Each question once, as it was last asked: a poll asked again takes the place of its first time in the scores. */
    const lastTimes = (list) => { const first = new Set(list.map((p) => p.before).filter(Boolean)); return list.filter((p) => !first.has(p)); };

    /** Closes the poll: no more answers (what each student chose, locked in or not, counts). */
    function close() {
      if (!poll || !poll.open) return;
      settle(poll);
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
        p.counted = false; // (the class goal counts it again when it closes)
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
      if (!p || p.open || p.rows) return; // (put in order, match: the rows say what's right)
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
      if (on) countForGoal(p);
      if (p.shown) sendAll();
      changed();
    }

    // ---------- the class goal (team review) ----------
    // Everyone works toward one number: each right answer is a point, and a team whose members all got it right (two or
    // more of them answering) adds TeamBonus. Never speed, never a ranking. A question counts once its correct answer is
    // shown or the poll is done, so the number doesn't give an answer away; one asked again counts each student's better
    // time, so points don't go down for trying again. Worked out from the answers each time, not kept.
    let goal = null; // { no, target, right, bonus } (right, bonus: from before a reload of a class a browser runs)
    let goalNo = 0;
    function setGoal(target, kept) {
      if (!Number.isInteger(target) || target < 1) goal = null;
      else if (goal) goal.target = Math.min(target, 9999);
      else goal = { no: ++goalNo, target: Math.min(target, 9999), right: (kept && int(kept.right)) || 0, bonus: (kept && int(kept.bonus)) || 0 };
      changed();
    }
    function countForGoal(p) {
      if (!goal || p.goalNo !== goal.no || p.counted || p.correct < 0) return;
      p.counted = true;
      p.seats = ctx.seats ? ctx.seats() : null; // who was in which team when it was counted
    }
    /** How the class goal stands, or null. */
    function goalStatus() {
      if (!goal) return null;
      const times = new Map(); // a question's first time → every time it was asked
      for (const p of polls) {
        if (p.goalNo !== goal.no || !p.counted || p.correct < 0) continue;
        let first = p;
        while (first.before) first = first.before;
        if (!times.has(first)) times.set(first, []);
        times.get(first).push(p);
      }
      let right = goal.right, bonus = goal.bonus, last = null;
      const teams = new Map(), team = (no) => { if (!teams.has(no)) teams.set(no, { no, right: 0, bonus: 0 }); return teams.get(no); };
      for (const asked of times.values()) {
        const got = new Map(), whole = new Set(); // student → team; teams with everyone right
        for (const p of asked) {
          const said = new Map();
          for (const [key, a] of p.answers) {
            if (a.choice < 0) continue;
            const no = (p.seats && p.seats.get(key)) || 0, ok = a.choice === p.correct;
            if (ok) got.set(key, no);
            if (no) { const t = said.get(no) || { n: 0, ok: 0 }; t.n++; if (ok) t.ok++; said.set(no, t); }
          }
          for (const [no, t] of said) if (t.n >= 2 && t.ok === t.n) whole.add(no);
        }
        for (const no of got.values()) if (no) team(no).right++;
        for (const no of whole) team(no).bonus++;
        right += got.size;
        bonus += whole.size;
        last = { right: got.size, teams: whole.size, id: asked[asked.length - 1].id };
      }
      const points = right + bonus * TeamBonus;
      return { target: goal.target, points, right, bonus, each: TeamBonus, questions: times.size, last, reached: points >= goal.target, teams: [...teams.values()].sort((a, b) => a.no - b.no) };
    }
    /** What a host keeps, to carry on after a reload. */
    const goalKept = () => { const g = goalStatus(); return g ? { target: g.target, right: g.right, bonus: g.bonus } : null; };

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
      else if (p.rows) { if (typeof typed !== 'string') return true; c = arrangedChoice(p, typed); }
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

    const draftWords = (p, text) => { const list = readRows(p, text) || []; return `${howMany(p.rows.right.map((r, i) => list[i] === r))} of ${list.length} right so far`; };
    /** What a student is typing (short or long answer) or arranging, for the teacher's grid only: not an answer until
     *  it's locked in (an arrangement counts as it stands when the poll closes). */
    function draft(s, id, text) {
      const p = poll;
      if (!s || !s.approved || !p || !p.open || !(p.typed || p.rows) || p.id !== id) return null;
      const a = p.answers.get(s.key);
      if (a && a.locked) return null;
      if (p.rows) {
        if (p.drafts.get(s.key) === text || !readRows(p, text)) return null;
        const first = !p.drafts.has(s.key);
        p.drafts.set(s.key, text);
        hook('answerChanged', s.key);
        if (first) changed(); // (one more at work on it)
        return draftWords(p, text);
      }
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
        } else if (p.rows) {
          o.pick = `${howMany(rowsRight(p, a.choice))}/${p.rows.right.length}`;
          o.words = p.choices[a.choice];
        } else {
          o.pick = said(p, a.choice);
          const words = saidWords(p, a.choice);
          if (words) o.words = words;
        }
      }
      if (p.typed && !locked && p.drafts.has(key)) o.draft = p.drafts.get(key);
      if (p.rows && !locked && !o.pick && p.drafts.has(key)) o.draft = draftWords(p, p.drafts.get(key));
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
        else if (p.rows) { o.pick = `${howMany(rowsRight(p, a.choice))}/${p.rows.right.length}`; o.words = p.choices[a.choice]; }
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
        id: p.id, no: p.no, kind: p.kind, choices: p.rows || (p.typed && !full) ? [] : p.choices, open: p.open, shown: p.shown,
        correct: full ? p.correct : -1, correctShown: !p.open && p.correctShown,
        question: p.question, texts: p.texts, shuffle: p.shuffle, onBoard: p.onBoard,
        leftMs: p.open && p.endsAt != null ? Math.max(0, p.endsAt - now()) : null,
        answered: got, locked, total: people.length,
        drawings: p.kind === 'draw' && full
          ? people.filter((s) => { const a = p.answers.get(s.key); return a && a.locked && a.drawing; }).map((s) => ({ key: s.key, name: mine ? s.name : null, drawing: p.answers.get(s.key).drawing }))
          : null,
        bgId: p.bg ? p.id : null, answersShown: answersPoll === p.id ? answersShown.length : 0,
        counts: full ? (p.rows ? [] : counts(p)) : null,
        ...(p.rows ? { working: working(p), rows: { left: p.rows.left, items: p.rows.items, labels: rowNames(p, false), ...(full ? { full: rowNames(p, true), counts: rowCounts(p, true),
          allRight: [...p.answers].filter(([key, a]) => a.choice === p.correct && inClass(key)).length, before: p.before ? { counts: rowCounts(p.before, true), answered: pollAnswered(p.before), allRight: [...p.before.answers].filter(([key, a]) => a.choice === p.before.correct && inClass(key)).length } : null } : {}) } } : {}),
        order: p.typed && full ? typedOrder(p, counts(p), false, p.before ? counts(p.before) : []) : null,
        canAgain: canAskAgain(p), ...(full ? beforeOf(p) : p.before ? { before: { no: p.before.no } } : {}),
        hidden: p.typed ? [...p.hidden] : null,
        spot: spotOf(p), spotIds: [...p.spot],
        starred: p.typed && full ? [...p.starred] : null,
        who: full ? people.map((s) => { const a = p.answers.get(s.key); return { name: s.name, choice: a ? a.choice : -1, locked: a ? a.locked : false, changes: a ? a.changes : 0, ...(p.rows ? { right: a && a.choice >= 0 ? howMany(rowsRight(p, a.choice)) : 0 } : {}) }; }) : null,
      };
    }

    /** The lesson's closed polls, for Class tools: how each went, no names. */
    function history() {
      return polls.filter((p) => !p.open).map((p) => {
        const n = answered(p);
        return {
          no: p.no, page: p.page, pageQ: p.pageQ, self: !!p.selfPaced, what: pollWhat(p), question: p.question, answered: n,
          correct: p.correct >= 0 ? said(p, p.correct) : null,
          percent: percentOf(p), before: p.before ? { no: p.before.no, percent: percentOf(p.before) } : null,
        };
      });
    }
    /** How many of those who answered had it right, in percent (null: no correct answer marked, or nobody answered). */
    function percentOf(p) {
      const n = answered(p);
      return p.correct >= 0 && n > 0 ? Math.round(100 * [...p.answers.values()].filter((a) => a.choice === p.correct).length / n) : null;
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
    /** Put in order, or match, in Lesson so far: how many had each row right, and who. full: the rows with their answers. */
    function lessonRows(p, tot, asked) {
      const n = answered(p), percent = percentOf(p), worst = mostMissed(p), c = rowCounts(p);
      return {
        no: p.no, page: p.page, pageQ: p.pageQ, self: !!p.selfPaced, question: p.question, what: pollWhat(p), rows: true, choices: rowNames(p, false), full: rowNames(p, true), texts: null,
        who: c.map((_, i) => [...p.answers.values()].filter((a) => a.choice >= 0 && a.name && rowsRight(p, a.choice)[i]).map((a) => a.name).sort(cmp)),
        at: clock12(new Date(p.started)), earlier: p.session !== session,
        counts: c, answered: n, total: tot, correct: -1, correctSet: null, multi: false, percent,
        wrong: worst ? rowNames(p, false)[worst.i] : null, wrongCount: worst ? worst.n : 0,
        flag: percent == null ? null : percent < 50 ? 'reteach' : percent >= 85 ? 'gotit' : null,
        before: p.before ? { no: p.before.no, counts: rowCounts(p.before), answered: answered(p.before), percent: percentOf(p.before) } : null, askedAgain: asked,
      };
    }
    function lessonSummary() {
      const list = polls.filter(doneWith);
      if (!list.length) return null;
      const tot = total();
      const rows = list.map((p) => {
        if (p.rows) return lessonRows(p, tot, list.some((x) => x.before === p));
        const c = p.choices.map((_, i) => [...p.answers.values()].filter((a) => has(p, a.choice, i)).length);
        const n = answered(p);
        const b = p.before ? p.choices.map((_, i) => [...p.before.answers.values()].filter((a) => has(p.before, a.choice, i)).length) : null;
        const order = p.typed ? typedOrder(p, c, true, b || []) : c.map((_, i) => i);
        const correctAt = p.multi ? -1 : order.indexOf(p.correct);
        const correctSet = p.multi && p.correct >= 0 ? order.map((ci, at) => [ci, at]).filter(([ci]) => has(p, p.correct, ci)).map(([, at]) => at) : null;
        const percent = percentOf(p);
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
          before: b ? { no: p.before.no, counts: order.map((i) => b[i]), answered: answered(p.before), percent: percentOf(p.before) } : null, askedAgain: list.some((x) => x.before === p),
        };
      });
      const marked = lastTimes(list).filter((p) => p.correct >= 0);
      const names = everyone(list);
      const students = names.map((name) => ({
        name,
        right: marked.filter((p) => [...p.answers.values()].some((a) => a.choice === p.correct && sameName(a.name, name))).length,
        answered: list.filter((p) => [...p.answers.values()].some((a) => a.choice >= 0 && sameName(a.name, name))).length,
      }));
      const withPercent = rows.filter((r) => r.percent != null && !r.askedAgain);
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
      const marked = lastTimes(list).filter((p) => p.correct >= 0);
      const lines = [];
      const row = (cells) => lines.push(cells.map(cell).join(','));
      row(['PadLink poll results', className || '', day(new Date(now()))]);
      row([]);
      const head = [names ? 'Name' : 'Student', ...list.map((p) => `Poll ${p.no} (${clock24(new Date(p.started))})` + (p.before ? `, poll ${p.before.no} asked again` : '') + (p.question ? ': ' + p.question : ''))];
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
      row(['How many chose each', ...list.map((p) => (p.rows ? `Right: ${rowNames(p, true).map((c, i) => `${c}: ${rowCounts(p)[i]}`).join(' · ')}` : p.choices.map((c, i) => `${c}: ${[...p.answers.values()].filter((a) => has(p, a.choice, i)).length}`).join(' · ')))]);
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
      if (isRows(kind)) {
        const w = r.rows, text = (l) => Array.isArray(l) && l.every((x) => typeof x === 'string');
        if (!w || !text(w.items) || !text(w.left) || !Array.isArray(w.right) || !w.right.length || !w.right.every((x) => Number.isInteger(x) && x >= 0 && x < w.items.length)
          || (kind === 'match' && w.left.length !== w.right.length) || !text(r.keys) || r.keys.length !== choices.length) return null;
        p.rows = { left: w.left, items: w.items, right: w.right };
        p.keys = r.keys;
      }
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
      const made = new Map(); // (asked again: with its first time)
      for (const r of recs) { const p = pollOf(r, list.length + 1); if (p && answered(p) > 0) { p.before = made.get(r.before) || null; made.set(r.sid, p); list.push(p); } }
      return reportOf(list, names, className, logo, true);
    }

    /** This class's kept results were cleared: this lesson's prepared questions aren't kept again (a fresh start). */
    /** Every kept poll of one class, oldest first, as one report (PadLink Go's kept results). Its html, or null. */
    function keptReportHtml(kept, className, logo) {
      const recs = (Array.isArray(kept) ? kept : []).filter((r) => r && typeof r === 'object').sort((a, b) => String(a.at).localeCompare(String(b.at)));
      const list = [];
      const made = new Map(); // (asked again: with its first time)
      for (const r of recs) { const p = pollOf(r, list.length + 1); if (p && answered(p) > 0) { p.before = made.get(r.before) || null; made.set(r.sid, p); list.push(p); } }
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
      const asLast = new Set(lastTimes(list)); // (asked again: scored once, as last asked)
      const marked = rows.filter((r) => r.p.correct >= 0 && asLast.has(r.p));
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
            const discWords = (d) => (d >= 0.3 ? 'separates understanding well' : d >= 0.1 ? 'separates it a little' : d > -0.05 ? 'no difference: too easy, too hard or guessed' : 'weakest did better: check the wording or answer key');
      const total = people.length;
      const participation = rows.reduce((sum, r) => sum + (total === 0 ? 0 : (100 * r.answered) / total), 0) / rows.length;
      const average = marked.length ? marked.reduce((s, r) => s + r.percent, 0) / marked.length : null;
      const countOf = (p, i) => [...p.answers.values()].filter((a) => has(p, a.choice, i)).length;
      const mostWrong = (p) => (p.rows ? mostMissed(p) : p.choices.map((_, i) => i).filter((i) => !has(p, p.correct, i)).map((i) => ({ i, n: countOf(p, i) })).filter((x) => x.n > 0).sort((x, y) => y.n - x.n)[0]);
      const wrongWhat = (p) => (p.rows ? 'Most missed' : p.multi ? 'Most chosen wrong choice' : 'Most chosen wrong answer');
      const onBoard = (p) => p.question || `The question on the board (${pollWhat(p)})`;
      const againAs = new Map(rows.filter((r) => r.p.before && list.includes(r.p.before)).map((r) => [r.p.before, r.p])); // the first time → when asked again
      const answerWords = (p, i) => (p.rows ? rowNames(p, true)[i] : p.choices[i]) + (p.texts && p.texts[i] ? `: ${p.texts[i]}` : '');
      // Who chose it: the names, or with names hidden, "Students 1, 4 and 6"-like numbers
      const by = (who) => (!who.length ? '' : names ? who.map((n) => shown(n).replace(/ /g, '\u00a0')).join(', ') : `${who.length === 1 ? 'Student' : 'Students'} ${who.map((n) => people.findIndex((x) => sameName(x, n)) + 1).join(', ')}`);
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
<p class="lede">${list.length} poll${list.length === 1 ? '' : 's'}${days ? ' · every day this board was used, in its order' : ''} · ${total} student${total === 1 ? '' : 's'} · ${pct(participation)} answered, on average${average != null ? ` · ${pct(average)} correct, on average` : ''}${names ? '' : ' · names hidden'}</p>
`;
      // What stands out: which questions to go back to, and who might need another look
      if (marked.length) {
        const low = marked.filter((r) => r.percent < 60).sort((x, y) => x.percent - y.percent).slice(0, 4);
        const again = people.filter((n) => marked.some((r) => answerOf(r.p, n)) && score.get(n) * 2 < marked.length);
        h += '<section class="next">';
        h += low.length ? '<div class="warn"><b class="t">Questions to go back to</b>' + low.map((r) => {
          const w = mostWrong(r.p);
          return `<p><b>${r.p.no}. ${E(clip(onBoard(r.p), 90))}</b><br><small>${pct(r.percent)} correct${w ? `. ${wrongWhat(r.p)}: ${E(clip(answerWords(r.p, w.i), 60))} (${w.n})` : ''}</small></p>`;
        }).join('') + '</div>' : '<div class="ok"><b class="t">No question to go back to</b><p>At least 60% had each one right.</p></div>';
        h += again.length
          ? `<div class="warn"><b class="t">Might need another look</b><p>${E(by(again))}</p><p><small>Under half right on the ${marked.length === 1 ? 'question' : `${marked.length} questions`} with a correct answer.</small></p></div>`
          : '<div class="ok"><b class="t">Everyone got at least half right</b><p>On the questions with a correct answer.</p></div>';
        h += '</section>';
      }
      // At a glance
      h += '<h2>At a glance</h2><table class="glance"><thead><tr><th></th><th>Question</th><th>Answered</th><th>Correct</th></tr></thead><tbody>';
      for (const r of rows) {
        const was = r.p.before ? percentOf(r.p.before) : null;
        const later = againAs.get(r.p);
        const flag = r.percent == null || later ? '' : r.percent < 50 ? ' <span class="tag warn">Reteach?</span>' : r.percent >= 85 ? ' <span class="tag ok">Got it</span>' : '';
        const meter = r.percent == null ? '<span class="muted">No correct answer marked</span>'
          : `<div class="meter"><i><u${r.percent < 50 ? ' class="low"' : ''} style="width:${Math.round(r.percent)}%"></u>${was != null ? `<s style="left:${was}%"></s>` : ''}</i><b>${pct(r.percent)}</b></div>`;
        h += `<tr><td class="no">${r.p.no}</td><td>${E(onBoard(r.p))}${later ? ` <span class="muted">Asked again: ${later.no}</span>` : r.p.before ? ' <span class="muted">The second time</span>' : ''}${flag}</td><td class="n">${r.answered} of ${total}</td><td class="p">${meter}</td></tr>`;
      }
      h += '</tbody></table>';
      // Each poll
      h += '<h2>Poll by poll</h2>';
      for (const r of rows) {
        if (againAs.has(r.p)) continue; // (on the card of when it was asked again; who chose what then: the table at the end)
        const p = r.p, b4 = p.before, b4n = b4 ? answered(b4) : 0, was = b4 ? percentOf(b4) : null;
        h += `<section class="poll"><div class="poll-head"><span class="pill">${p.no}</span><div><h3>${E(onBoard(p))}</h3><p class="poll-meta">${E(days ? dayTime(p.started) : time(p.started))} · ${E(pollWhat(p))}${p.shuffle ? ' · shuffled' : ''} · ${r.answered} of ${total} answered${b4 ? ` · poll ${b4.no} asked again` : ''}</p></div>${r.percent == null ? '<span></span>' : `<span class="verdict${r.percent < 50 ? ' low' : ''}">${was != null ? `${was}% → ` : ''}${pct(r.percent)}<small>${was != null ? 'correct, before → after' : 'correct'}</small></span>`}</div>`;
        const hasWords = !!(p.texts && p.texts.some((t) => t));
        const typed = p.typed;
        const bars = !typed || p.kind === 'num' || (p.kind === 'text' && (p.correct >= 0 || !!b4));
        const whoSaid = (i) => people.filter((n) => { const a = answerOf(p, n); return a && has(p, a.choice, i); });
        const ids = p.choices.map((_, i) => i);
        if (p.rows) {
          // Row by row: how many had it right, and who didn't
          if (b4) h += '<p class="twice"><span>Now</span><span class="was">The first time</span></p>';
          h += '<div class="bars typed rows">';
          const c = rowCounts(p), then = b4 ? rowCounts(b4) : null;
          rowNames(p, true).forEach((name, i) => {
            const share = r.answered ? (100 * c[i]) / r.answered : 0, was1 = then && b4n ? (100 * then[i]) / b4n : 0;
            const missed = people.filter((n) => { const a = answerOf(p, n); return a && !rowsRight(p, a.choice)[i]; });
            h += `<div class="bar right"><span class="label">${E(name)}</span>`
              + `<div><div class="track"><div class="fill" style="width:${Math.round(share * 10) / 10}%"></div></div>${b4 ? `<div class="track was"><div class="fill" style="width:${Math.round(was1 * 10) / 10}%"></div></div>` : ''}</div>`
              + `<span class="num"><b>${c[i]}</b> ${pct(share)}${b4 ? `<small>was ${pct(was1)}</small>` : ''}</span><span class="by">${missed.length ? `Missed: ${E(by(missed))}` : 'Everyone had it'}</span></div>`;
          });
          h += '</div>';
        } else if (!bars) {
          h += '<div class="answers">';
          for (const i of ids.sort((x, y) => countOf(p, y) - countOf(p, x) || x - y)) {
            const got = countOf(p, i);
            if (!got) continue;
            const who = whoSaid(i), said1 = names && who.length ? who.map(shown).join(', ') : got > 1 ? `${got} students` : '';
            h += `<div class="ans${i === p.correct ? ' right' : ''}"><p>${E(p.choices[i])}${i === p.correct ? ' ✓' : ''}</p>${said1 ? `<span>${E(said1)}</span>` : ''}</div>`;
          }
          h += '</div>';
        } else {
          if (b4) h += '<p class="twice"><span>Now</span><span class="was">The first time</span></p>';
          h += `<div class="bars${hasWords ? ' words' : ''}${typed ? ' typed' : ''}">`;
          const order = typed ? typedOrder(p, ids.map((i) => countOf(p, i)), false, b4 ? ids.map((i) => countOf(b4, i)) : []) : p.kind === 'fist' ? ids.reverse() : ids;
          for (const i of order) {
            const n = countOf(p, i), share = r.answered === 0 ? 0 : (100 * n) / r.answered, right = has(p, p.correct, i);
            const then = b4 ? (b4n ? (100 * countOf(b4, i)) / b4n : 0) : 0;
            h += `<div class="bar${right ? ' right' : ''}"><span class="label">${E(p.choices[i])}${right ? ' ✓' : ''}</span>${hasWords ? `<span class="words">${E(p.texts[i])}</span>` : ''}`
              + `<div><div class="track"><div class="fill" style="width:${Math.round(share * 10) / 10}%"></div></div>${b4 ? `<div class="track was"><div class="fill" style="width:${Math.round(then * 10) / 10}%"></div></div>` : ''}</div>`
              + `<span class="num"><b>${n}</b> ${pct(share)}${b4 ? `<small>was ${pct(then)}</small>` : ''}</span><span class="by">${E(by(whoSaid(i)))}</span></div>`;
          }
          h += '</div>';
        }
        // What to know about it, in words: only what there is to say
        const facts = [];
        const none = people.filter((n) => !answerOf(p, n));
        if (none.length) facts.push(`<b>No answer:</b> ${E(by(none))}`);
        if (b4 && r.percent != null && p.correct === b4.correct) {
          const both = people.map((n) => [answerOf(b4, n), answerOf(p, n)]).filter(([x, y]) => x && y);
          const wrongFirst = both.filter(([x]) => x.choice !== b4.correct), fixed = wrongFirst.filter(([, y]) => y.choice === p.correct).length;
          const lost = both.filter(([x, y]) => x.choice === b4.correct && y.choice !== p.correct).length;
          if (wrongFirst.length) facts.push(`<b>Since the first time:</b> ${fixed} of the ${wrongFirst.length} who had it wrong now ${fixed === 1 ? 'has' : 'have'} it right${lost ? `; ${lost} went from right to wrong` : ''}`);
        }
        if (p.kind === 'fist') { const c = ids.map((i) => countOf(p, i)), avgOf = (q) => { const k = q.choices.map((_, i) => countOf(q, i)), t = k.reduce((x, y) => x + y, 0); return t ? (k.reduce((x, y, i) => x + i * y, 0) / t).toFixed(1) : '–'; }; if (c.some((x) => x)) facts.push(`<b>Average:</b> ${b4 ? `${avgOf(b4)} → ` : ''}${avgOf(p)} of 5`); }
        if (r.percent != null) {
          const wrong = mostWrong(p);
          if (wrong) facts.push(`<b>${wrongWhat(p)}:</b> ${E(clip(answerWords(p, wrong.i), 80))} (${wrong.n})`);
          const d = discrimination(p);
          if (d) facts.push(`<b>Strongest vs. weakest students:</b> ${pct(d.top * 100)} right vs. ${pct(d.bottom * 100)} (${discWords(d.top - d.bottom)})`);
        }
        const changedMind = [...p.answers.values()].filter((a) => a.choice >= 0 && a.path && a.path.length > 1);
        if (changedMind.length) {
          const toRight = changedMind.filter((a) => a.path[0] !== p.correct && a.choice === p.correct).length;
          const toWrong = changedMind.filter((a) => a.path[0] === p.correct && a.choice !== p.correct).length;
          facts.push(`<b>Changed their answer:</b> ${changedMind.length}${p.correct >= 0 ? ` (${toRight} wrong → right, ${toWrong} right → wrong${changedMind.length > toRight + toWrong ? `, ${changedMind.length - toRight - toWrong} wrong → wrong` : ''})` : ''}`);
        }
        if (facts.length) h += `<div class="facts">${facts.map((x) => `<span>${x}</span>`).join(' ')}</div>`;
        h += '</section>';
      }
      // Students
      h += `<section class="students"><h2>Every student’s answers</h2><table class="grid"><thead><tr><th>${names ? 'Name' : 'Student'}</th>`;
      for (const r of rows) h += `<th class="c">${r.p.no}</th>`;
      if (marked.length) h += '<th class="c">Score</th>';
      h += '</tr></thead><tbody>';
      for (const n of people) {
        h += `<tr><td>${E(shown(n))}</td>`;
        for (const r of rows) {
          const a = answerOf(r.p, n);
          const cls = !a ? 'none' : r.p.correct < 0 ? '' : a.choice === r.p.correct ? 'yes' : 'no';
          const full = a ? said(r.p, a.choice) : '';
          const s = !a ? '–' : r.p.rows ? `${howMany(rowsRight(r.p, a.choice))}/${r.p.rows.right.length}` : r.p.kind === 'long' ? '✓' : clip(full, 14);
          h += `<td class="c ${cls}"${a && s !== full ? ` title="${E(full)}"` : ''}>${E(s)}</td>`;
        }
        if (marked.length) h += `<td class="c score">${score.get(n)} / ${marked.length}</td>`;
        h += '</tr>';
      }
      h += '</tbody></table>';
      if (marked.length) h += `<p class="muted">Green is right, red is not.${rows.some((r) => r.p.before) ? ' A question asked twice counts once in the score, as last asked.' : ''}${rows.some((r) => r.p.rows) ? ' For matching and putting in order, 3/5 means 3 of the 5 were right; it scores when all are.' : ''}</p>`;
      h += `</section>
<section class="how"><h2>How to read this report</h2>
<p><b>Correct</b> is the share of those who answered who had it right, on questions where you marked a correct answer. Under 50%, the class may need it taught again; at 85% or more, most have it.</p>
<p><b>Most chosen wrong answer</b> often points to a shared misconception.</p>
${rows.some((r) => discrimination(r.p)) ? '<p><b>Strongest vs. weakest students</b> compares the quarter who did best overall with the quarter who did least well. A big gap means the question separates students who understand from those who don’t. No gap: it was too easy, too hard, or guessed. If the weakest did <i>better</i>, check the question’s wording or its answer key.</p>\n' : ''}<p><b>Changed their answer</b> counts students who switched before the poll closed.</p>
</section>
<footer class="end">${logo ? `<img src="${E(logo)}" alt="">` : ''}<span>Made with <b>PadLink</b> · One classroom. Every screen. Every voice.</span></footer>
</body></html>`;
      return { html: h, count: list.length };
    }

    /** The class closed: every poll goes (prepared questions answered are kept first). */
    function reset(rosterId) {
      settle(poll);
      for (const p of polls) if (p.qid && !p.selfPaced) remember(p);
      // Today's polls for this class, for Lesson so far if it's opened again today (not ones answered at their own pace)
      const done = polls.filter((p) => !p.open && !p.selfPaced && answered(p) > 0);
      if (rosterId != null && done.length) earlierToday.set(rosterId, { day: today(), polls: done });
      for (const [k, v] of [...earlierToday]) if (v.day !== today()) earlierToday.delete(k);
      selfPolls.clear();
      poll = null;
      polls = [];
      goal = null;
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
        t: 'spoll', src: p.src, q: p.pageQ, of: p.of, id: p.id, kind: p.kind, choices: p.typed || p.rows ? [] : p.choices, open: p.open, question: p.question, texts: p.texts,
        bg, hasBg: !!p.bg, wantsBg: p.wantsBg, drawing: mine ? mine.drawing : null,
        shuffle: p.shuffle, mine: mine ? mine.choice : -1, locked: mine ? mine.locked : false, selfCheck,
        correct: checkedNow ? p.correct : -1, final: !!(selfCheck && mine && mine.locked),
        mineText: mine && mine.choice >= 0 ? (p.typed ? p.choices[mine.choice] : p.rows ? p.keys[mine.choice] : null) : null,
        correctText: checkedNow ? (p.typed ? p.choices[p.correct] : p.rows ? p.keys[p.correct] : null) : null,
        ...(p.rows ? { rows: { left: p.rows.left, items: p.rows.items } } : {}),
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
      if (isRows(kind)) { p.texts = null; if (setRows(p, spec)) { selfPolls.delete(slot); return; } } // (not enough rows to ask)
      else if (p.typed) { p.texts = null; if (!p.noCorrect && typeof spec.answer === 'string' && spec.answer) p.correct = typedChoice(p, spec.answer); }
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
      again, tick, welcome, setBackground, backgroundOf, showAnswers, status, history, showLesson, lessonSummary, csv, reportHtml, allDaysReportHtml, keptReportHtml, askedQids, forgetQids, reset, text,
      stateOf, answerOf, drawingsForGrid, compareAnswer,
      setGoal, goalStatus, goalKept,
      newLesson, notePage, dropSelf, endSelf, sendSelfAll, setSelfCheck, selfStatus, selfForTest,
      get selfCheck() { return selfCheck; }, get lessonOn() { return lessonShown; }, get selfOpen() { return selfPolls.size > 0; },
      get current() { return poll; }, get answersOn() { return answersPoll !== 0; },
    };
  }

  return { PollBook, numberAnswer, textAnswer, cleanDrawing, cleanText, pollChoices, dealRows, FistWords, MaxSpot, MaxPollSeconds, ReportCss };
});
