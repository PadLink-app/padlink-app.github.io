// Ready-made pages (Claim-Evidence-Reasoning, a Venn diagram…) and vocabulary sets, for the whiteboard in PadLink on the
// PC and in PadLink Go. Only page items and questions, made here; board.js puts them on the board.
//   PadReady.PAGES                 [{ id, name, sub }]
//   PadReady.make(id, { title, rows, cols })   a page's items (board.js gives them ids)
//   PadReady.parseWords(text)      { words: [[word, meaning], …], skipped: [lines] }
//   PadReady.matchQs(words, rnd) / quizQs(words, rnd)   poll specs, as on a page (board.js: page.polls)
//   PadReady.wordItems(set)        the word list, written on its page
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.PadReady = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const W = 1920, INK = '#1f2328', LINE = '#5b6478', SOFT = '#5b6478';
  const TINT = { blue: '#e4ecff', green: '#e3f5e8', amber: '#fff1d6', rose: '#fde8ec', gray: '#eef1f7' };
  const MAX_WORDS = 40, WORD = 60, MEANING = 180, ROW = 80;

  // Everything is locked: writing on top or erasing doesn't move it, on the board or on a student's screen. (Select it,
  // or the page, to unlock.)
  const text = (x, y, w, s, z, more = {}) => ({
    type: 'text', x, y, w, lock: true,
    paras: String(s).split('\n').map((line) => ({ r: [{ s: line, c: more.c || INK, f: 'clean', z, ...(more.b ? { b: 1 } : {}) }], ...(more.a ? { a: more.a } : {}) })),
  });
  const box = (x, y, w, h, fill, shape = 'rect') => ({ type: 'shape', shape, color: LINE, size: 3, x1: x, y1: y, x2: x + w, y2: y + h, lock: true, ...(fill ? { fill } : {}) });
  const line = (x1, y1, x2, y2, size = 3, shape = 'line') => ({ type: 'shape', shape, color: LINE, size, x1, y1, x2, y2, lock: true });
  const title = (s) => text(60, 26, 1800, s, 54, { b: 1 });
  /** A heading and what goes there, in small print. */
  const head = (x, y, w, name, sub, a) => [text(x, y, w, name, 38, { b: 1, a }), ...(sub ? [text(x, y + 52, w, sub, 26, { c: SOFT, a })] : [])];

  const PAGES = [
    { id: 'cer', name: 'Claim, Evidence, Reasoning', sub: 'Answer a question with proof' },
    { id: 'lab', name: 'Lab sheet', sub: 'Question to conclusion' },
    { id: 'table', name: 'Data table', sub: 'You choose the rows and columns' },
    { id: 'venn', name: 'Venn diagram', sub: 'Alike and different' },
    { id: 'kwl', name: 'KWL chart', sub: 'Know, want to know, learned' },
    { id: 'tchart', name: 'T-chart', sub: 'Two sides' },
    { id: 'frayer', name: 'Word map', sub: 'One word, four ways' },
    { id: 'steps', name: 'Steps in order', sub: 'First, next, then, last' },
  ];

  const DRAW = {
    cer(t) {
      const rows = [['Question', 'What are we trying to find out?', 150, TINT.gray], ['Claim', 'Your answer, in one sentence', 170, TINT.blue],
        ['Evidence', 'What you saw or measured. Use numbers.', 290, TINT.green], ['Reasoning', 'Why the evidence proves it. Use science words.', 270, TINT.amber]];
      const out = [title(t)];
      let y = 116;
      for (const [name, sub, h, fill] of rows) { out.push(box(60, y, 1800, h), box(60, y, 430, h, fill), ...head(80, y + 14, 390, name, sub)); y += h + 12; }
      return out;
    },
    lab(t) {
      const out = [title(t)], left = [['Question', 'What do you want to find out?', 170, TINT.gray], ['Hypothesis', 'If … then … because …', 190, TINT.blue], ['Materials', '', 210, TINT.amber], ['Steps', 'Number each one', 312, TINT.gray]];
      let y = 116;
      for (const [name, sub, h, fill] of left) { out.push(box(60, y, 880, h), box(60, y, 880, sub ? 92 : 62, fill), ...head(78, y + 4, 840, name, sub)); y += h + 14; }
      out.push(box(970, 116, 890, 62, TINT.green), text(988, 120, 850, 'Data', 38, { b: 1 }));
      const cols = 4, rows = 6, w = 890 / cols, h = 64;
      out.push(box(970, 178, 890, h * rows));
      for (let i = 1; i < cols; i++) out.push(line(970 + w * i, 178, 970 + w * i, 178 + h * rows));
      for (let i = 1; i < rows; i++) out.push(line(970, 178 + h * i, 1860, 178 + h * i, i === 1 ? 6 : 3));
      const cy = 178 + h * rows + 14;
      out.push(box(970, cy, 890, 1040 - cy), box(970, cy, 890, 92, TINT.green), ...head(988, cy + 4, 850, 'Conclusion', 'Was your hypothesis right? How do you know?'));
      return out;
    },
    table(t, o) {
      const cols = Math.max(2, Math.min(8, Math.floor(o.cols) || 4)), rows = Math.max(2, Math.min(12, Math.floor(o.rows) || 6));
      const out = [title(t)], top = 126, hh = 92, h = Math.min(140, (1040 - top - hh) / rows), w = 1800 / cols;
      out.push(box(60, top, 1800, hh, TINT.blue), box(60, top, 1800, hh + h * rows));
      for (let i = 1; i < cols; i++) out.push(line(60 + w * i, top, 60 + w * i, top + hh + h * rows));
      for (let i = 0; i < rows; i++) if (i) out.push(line(60, top + hh + h * i, 1860, top + hh + h * i));
      return out;
    },
    venn(t) {
      return [title(t), box(180, 210, 960, 820, null, 'ellipse'), box(780, 210, 960, 820, null, 'ellipse'),
        line(330, 190, 830, 190), line(1090, 190, 1590, 190), text(830, 346, 260, 'Both', 38, { b: 1, a: 'c' })];
    },
    kwl(t) {
      const out = [title(t)], w = 592;
      [['K', 'What I know', TINT.blue], ['W', 'What I want to know', TINT.amber], ['L', 'What I learned', TINT.green]].forEach(([k, sub, fill], i) => {
        const x = 60 + i * (w + 12);
        out.push(box(x, 116, w, 924), box(x, 116, w, 104, fill), text(x + 20, 120, 80, k, 70, { b: 1 }), text(x + 108, 144, w - 118, sub, 36, { b: 1 }));
      });
      return out;
    },
    tchart(t) { return [title(t), line(60, 236, 1860, 236, 6), line(960, 126, 960, 1040, 6)]; },
    frayer(t) {
      const out = [], w = 894, h = 497;
      [['Definition', 'In your own words', 0, 0, TINT.blue], ['Facts', 'What is true about it?', 1, 0, TINT.amber], ['Examples', '', 0, 1, TINT.green], ['Not examples', '', 1, 1, TINT.rose]].forEach(([name, sub, cx, cy, fill]) => {
        const x = 60 + cx * (w + 12), y = 34 + cy * (h + 12);
        out.push(box(x, y, w, h, fill), ...(cy ? head(x + 24, y + h - 66, w - 48, name, sub, cx ? 'r' : null) : head(x + 24, y + 12, w - 48, name, sub, cx ? 'r' : null)));
      });
      out.push({ ...box(660, 424, 600, 226, '#ffffff', 'ellipse'), size: 6 });
      if (t) out.push(text(700, t.length > 14 ? 502 : 492, 520, t, t.length > 24 ? 34 : t.length > 14 ? 44 : 60, { b: 1, a: 'c' }));
      return out;
    },
    steps(t) {
      const out = [title(t)], w = 405, gap = 60;
      ['First', 'Next', 'Then', 'Last'].forEach((name, i) => {
        const x = 60 + i * (w + gap);
        out.push(box(x, 130, w, 900, null, 'rrect'), text(x + 20, 146, w - 40, name, 44, { b: 1, a: 'c' }));
        if (i < 3) out.push(line(x + w + 6, 580, x + w + gap - 6, 580, 6, 'arrow'));
      });
      return out;
    },
  };
  // What's at the top when no title is typed (the word map's word stays empty, to write in)
  const NAMES = { frayer: '', venn: 'Alike and different', table: 'Data table', tchart: 'T-chart' };
  function make(id, o = {}) {
    if (!DRAW[id]) return null;
    const t = String(o.title || '').replace(/\s+/g, ' ').trim().slice(0, 70);
    return DRAW[id](t || (id in NAMES ? NAMES[id] : PAGES.find((p) => p.id === id).name), o);
  }

  // ---------- vocabulary ----------

  const tidy = (s, max) => s.replace(/\s+/g, ' ').trim().slice(0, max);
  /** One word on each line, then its meaning: a tab (two columns copied from a table), or a dash with spaces, an
   *  equals sign, an arrow or a colon between them. */
  function parseWords(txt) {
    const words = [], skipped = [], seen = new Set();
    for (const raw of String(txt || '').replace(/\r/g, '').split('\n')) {
      const l = raw.trim().replace(/^(\d+[.)]|[•*])\s+/, '');
      if (!l) continue;
      const m = /^(.+?)(?:\s*\t+\s*|\s+[-–—]+\s+|\s*(?:->|=>|→|=)\s*|\s*[—–]\s*|\s*:\s+)(.+)$/.exec(l);
      const w = m && tidy(m[1], WORD), d = m && tidy(m[2], MEANING);
      if (!w || !d || seen.has(w.toLowerCase()) || words.length >= MAX_WORDS) { skipped.push(l.slice(0, 60)); continue; }
      seen.add(w.toLowerCase());
      words.push([w, d]);
    }
    return { words, skipped };
  }
  /** A set back as text, to change it. */
  const wordsText = (words) => words.map(([w, d]) => `${w} - ${d}`).join('\n');
  const okWords = (v) => !!v && Array.isArray(v.words) && v.words.length > 0 && v.words.every((x) => Array.isArray(x) && x.length === 2 && x.every((s) => typeof s === 'string' && s));

  function shuffled(list, rnd) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  /** Short enough for a row, cut between words. */
  const short = (s) => { if (s.length <= ROW) return s; const c = s.slice(0, ROW - 1), at = c.lastIndexOf(' '); return (at > ROW / 2 ? c.slice(0, at) : c) + '…'; };
  /** Match questions, 2 to 6 words in each, every word once. (Two words with one meaning share it.) */
  function matchQs(words, rnd = Math.random) {
    if (words.length < 2) return [];
    const mixed = shuffled(words, rnd), n = Math.ceil(mixed.length / 6), out = [];
    for (let i = 0; i < n; i++) {
      const part = mixed.slice(Math.round(i * mixed.length / n), Math.round((i + 1) * mixed.length / n));
      out.push({ kind: 'match', count: 0, question: 'Match each word to its meaning', prompts: part.map((x) => short(x[0])), answers: part.map((x) => short(x[1])), correct: -1, seconds: 0, shuffle: false });
    }
    return out.filter((q) => new Set(q.answers.map((a) => a.toLowerCase())).size > 1); // (all one meaning: nothing to match)
  }
  /** A question for each word: its meaning, and which word it is (the right one and up to three others). */
  function quizQs(words, rnd = Math.random) {
    if (words.length < 2) return [];
    return shuffled(words, rnd).map(([w, d]) => {
      const others = shuffled(words.filter((x) => x[0] !== w && x[1].toLowerCase() !== d.toLowerCase()), rnd).slice(0, 3).map((x) => x[0]);
      const answers = shuffled([w, ...others], rnd);
      return { kind: 'letters', count: answers.length, question: `Which word means: ${d}`, answers, correct: answers.indexOf(w), seconds: 0, shuffle: false };
    }).filter((q) => q.answers.length > 1);
  }

  /** The word list as written on its page: { title, words, meanings (shown too) }. */
  function wordItems(set) {
    const n = set.words.length, two = n > 8, z = n <= 8 ? 40 : n <= 16 ? 34 : n <= 26 ? 28 : 24, half = two ? Math.ceil(n / 2) : n;
    const col = (part, x, w) => ({
      type: 'text', x, y: 126, w, lock: true, vq: 1,
      paras: part.map(([a, d]) => ({ ls: 1.5, r: [{ s: a, c: '#1e4fc2', f: 'clean', z, b: 1 }, ...(set.meanings ? [{ s: ': ' + d, c: INK, f: 'clean', z }] : [])] })),
    });
    return [{ ...title(set.title || 'Vocabulary'), vq: 1 }, ...(two ? [col(set.words.slice(0, half), 60, 870), col(set.words.slice(half), 990, 870)] : [col(set.words, 60, 1800)])];
  }

  return { PAGES, make, parseWords, wordsText, okWords, matchQs, quizQs, wordItems, short, shuffled, MAX_WORDS };
});
