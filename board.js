// PadLink whiteboard: pages of pen/highlighter strokes, shapes and pictures. A page is 1920 wide and
// starts 1080 tall; it grows downwards as you write near the bottom, and the view scrolls.
// Runs inside PadLink's WebView2 window (window.chrome.webview); also opens in a normal browser
// for testing, where import is limited to images.
(() => {
  'use strict';

  // Results on screen (a poll's, How we did today, answers shown big): the mouse wheel, a touchpad and the keys
  // (↑ ↓, Page Up/Down, Home, End, Space) scroll them, wherever the pointer is. Registered first, so this comes before
  // the student's screen locking their own board (while they follow the teacher, or Eyes on the teacher).
  const openResults = () => [...document.querySelectorAll('.poll-screen:not([hidden]) .poll-card')].pop() || null;
  addEventListener('wheel', (e) => {
    const card = e.ctrlKey ? null : openResults();
    if (!card) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const k = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? card.clientHeight : 1;
    card.scrollBy(e.deltaX * k, e.deltaY * k);
  }, { capture: true, passive: false });
  /** A text box the keys should go to: one actually on screen, not one hidden under the results (a poll's typed answer
   *  keeps the focus after it closes: its arrow keys went there, so those students couldn't scroll the results). */
  const typingIn = (t) => {
    if (!t || !(/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '') || t.isContentEditable)) return false;
    const r = t.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20));
    return !!top && (top === t || t.contains(top));
  };
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const card = openResults();
    if (!card || typingIn(e.target)) return;
    const page = card.clientHeight * 0.85, by = { ArrowDown: 60, ArrowUp: -60, PageDown: page, PageUp: -page, ' ': e.shiftKey ? -page : page, Home: -1e9, End: 1e9 }[e.key];
    if (by == null) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    card.scrollBy({ top: by, behavior: e.repeat ? 'auto' : 'smooth' });
  }, true);

  const W = 1920;
  const H = 1080;        // height of a new page, and of the visible part of a page at 100%
  const GROW_NEAR = 120; // ink this close to the bottom of a page...
  const GROW_BY = 540;   // ...makes the page this much taller
  const MAX_H = 30000;   // tallest page (the browser can't draw or save much taller pictures)
  // (Marking from the teacher's grid: mark-host.js's stand-in, even inside PadLink's own window.)
  const host = window.PADLINK_HOST || (window.chrome && window.chrome.webview);
  // Student Mode: this board is a student's, on their Chromebook (student-host.js stands in for PadLink's window and
  // keeps it on the teacher's PC). The PC-only buttons are hidden; the board shows the student's name.
  const student = window.PADLINK_STUDENT || null;
  if (student) document.body.classList.add('student');
  // Marking: the teacher writes on a student's board (or a team board) from the grid of student boards, with every
  // whiteboard tool (mark-host.js stands in for PadLink's window and sends the teacher's marks to the PC). The student's
  // own work is locked: the teacher's marks are the only ones that can be changed here. Like a student's board, the
  // PC-only buttons are hidden.
  const marking = !!window.PADLINK_MARK;
  if (marking) document.body.classList.add('student', 'marking');
  // PadLink Go: this board is on the teacher's iPad or iPhone, being prepared away from the PC (go/board-host.js keeps
  // it on the device). The PC-only parts (Capture, Google Drive, Class tools, the laser) are hidden.
  const go = !!window.PADLINK_GO;
  // PadLink Go on a computer hosting the class itself (go/students-host.js): the board sends students its pages, as
  // the PC's whiteboard does.
  const classHost = go && !!window.PADLINK_STUDENTS_JOIN;
  if (go) {
    document.body.classList.add('go');
    // On a computer (PadLink in Chrome on a Chromebook, Mac or PC): teaching on the board, so Full screen, the zoom
    // buttons and the laser are back.
    if (window.PADLINK_DESK) {
      document.body.classList.add('desk');
      // Boards → Connect your iPad: PadLink Go draws on this board over the internet (go/ipad-host.js).
      const gb = document.querySelector('#goBoards');
      gb.querySelector('b').textContent = 'Connect your iPad…';
      gb.querySelector('small').textContent = 'Draw on this board from PadLink Go on your iPad or iPhone';
      document.querySelector('#goDialog h2').textContent = 'Connect your iPad';
      document.querySelector('#goDialog header .sub').textContent = 'PadLink Go on your iPad or iPhone draws on the board here, over the internet. Connect each device once:';
    }
    const imp = document.querySelector('#import');
    imp.title = window.PADLINK_DESK ? 'Add a picture or a PDF worksheet from this computer' : 'Add a picture or a PDF worksheet: Photo Library, Take Photo or Choose File';
    const close = document.querySelector('#close');
    close.title = 'Back to your boards (this one is saved)';
    close.setAttribute('aria-label', 'Back to your boards');
  }

  // The teacher's marks on a student's board (written from the teacher's grid) are the teacher's: the student can't erase,
  // select, move or clear them, and Undo leaves them be. Only the teacher takes them away. On a team board the same goes
  // for teammates' marks: each student changes only their own (the PC checks it too).
  // (Marking, the other way round: the student's work and their teammates' are locked; the teacher's marks aren't.)
  const locked = (it) => (marking ? !!it.by && it.by !== 'teacher' : !!student && !!it.by && !movable(it));
  // A student's board, on a page of the lesson ("Let them draw", or their own pace): the teacher's unlocked things
  // can be moved, turned and resized (a card sort), but not erased, changed, copied or deleted. The teacher's locked
  // things, and the teacher's marks when helping, stay fixed. Not on a team board (its teammates share one board).
  const movable = (it) => !!student && !marking && !teamBoard && !!it && it.by === 'lesson' && !!it.free && !it.lock;
  // Locked by the teacher (Select → Lock): it can be selected (to unlock it), but not moved, changed, erased or swept
  // away by the broom. A different thing from `locked` above (a student's or the marker's own marks).
  const isLocked = (it) => !!it && !it.temp && !!it.lock;
  // A team board (student-host.js): shared with teammates, so it's sent sooner after each change, every item has an id.
  const teamBoard = !!window.PADLINK_TEAM;
  if (teamBoard) document.body.classList.add('team-board');
  // Student Mode, the lesson's pages: the teacher's whiteboard (and PadLink Go, planning a lesson) can hide a page from
  // students (page.hidden, saved with the board). Each page gets a key of its own (page.key) when students need to know
  // which page is which: their copy of it carries it (page.src).
  const lessonBoard = !student && !teamBoard && !marking;
  const pageKey = (p) => p.key || (p.key = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));

  // Student tools: what the teacher has switched off for students (shapes, text, math, notes, pictures, pages, clear).
  let studentOff = new Set();
  const TOOL_KEYS = { text: 'text', math: 'math', note: 'notes' };
  /** Allowed for this board? (Everything is, except on a student's board where the teacher switched it off.) */
  function allowed(key) {
    if (!studentOff.has(key)) return true;
    toast('Your teacher has switched this off for now.');
    return false;
  }
  const toolKey = (t) => (SHAPES.has(t) ? 'shapes' : TOOL_KEYS[t]);
  // A poll open on a student's board (not a draw poll): no drawing or changes, but they can zoom and move the page to
  // see the question better (a finger or the mouse moves it, two fingers or Ctrl + the wheel zoom). Answering is the
  // poll's own box. Gone when the poll closes.
  let pollLook = false;
  function setPollLook(on) {
    if (!student || on === pollLook) return;
    pollLook = on;
    if (on) { finishText(); select(null); }
    document.body.classList.toggle('poll-look', on);
  }
  if (window.PADLINK_STUDENT) for (const type of ['keydown', 'paste']) addEventListener(type, (e) => {
    if (pollLook && !e.target?.closest?.('.student-poll, .student-hand')) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, { capture: true });
  function setStudentTools(allow) {
    studentOff = new Set(Object.entries(allow || {}).filter(([, on]) => !on).map(([k]) => k));
    for (const k of ['shapes', 'text', 'math', 'notes', 'pictures', 'pages', 'move', 'clear']) document.body.classList.toggle('no-' + k, studentOff.has(k));
    if (studentOff.has(toolKey(tool))) { setTool('pen'); stylePopTucked = true; updateStylePop(); } // the tool in hand was switched off (back to the Pen, its colors closed)
  }
  const post = (msg) => host && host.postMessage(msg);

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const area = $('#area');
  const pageEl = $('#page');
  const base = $('#base');
  const live = $('#live');
  const bctx = base.getContext('2d');
  const lctx = live.getContext('2d');

  // ---------- model ----------
  // page: { bg, h, doc: { img, x, y, w, h } | null, items: [...] }   (h: the page's height, at least H)
  // item: { type: 'stroke', tool: 'pen'|'highlighter', color, size, pts: [[x, y, pressure]] }
  //     | { type: 'shape', shape: 'line'|'arrow'|'rect'|'ellipse', color, size, x1, y1, x2, y2 }
  //     | { type: 'image', img, x, y, w, h }
  //     | { type: 'text', id, x, y, w, paras }   (words and math: see rich.js)
  const images = new Map(); // id -> HTMLImageElement
  let nextImageId = 1;
  const pages = [newPage('white')];
  let cur = 0;
  const undoStack = [];
  const redoStack = [];

  function newPage(bg) { return { bg, h: H, doc: null, items: [] }; }
  const page = () => pages[cur];
  const ph = (p = page()) => p.h || H;

  /** Make the page taller when something reaches within GROW_NEAR of its bottom edge. */
  function growFor(bottom, p = page()) {
    let h = ph(p);
    while (bottom > h - GROW_NEAR && h < MAX_H) h = Math.min(MAX_H, h + GROW_BY);
    p.h = h;
  }

  // ---------- tools ----------
  const PEN_COLORS = ['#1f2328', '#ffffff', '#e03131', '#1971c2', '#2f9e44', '#f08c00', '#7048e8', '#fcc419'];
  const HIGHLIGHT_COLORS = ['#ffe066', '#8ce99a', '#ffa8d4', '#74c0fc', '#ffc078'];
  const SIZES = PadEngine.SIZES; // stroke widths for each size choice (engine.js)
  const SHAPES = new Set(['line', 'arrow', 'darrow', 'rect', 'rrect', 'ellipse', 'triangle', 'rtriangle', 'pentagon', 'hexagon', 'polygon', 'star', 'cube', 'cylinder', 'bubble', 'fcircle', 'fbar', 'numline', 'axes', 'ruler', 'protractor', 'compass']);

  const PLAIN_TOOLS = new Set(['select', 'hand', 'pen', 'highlighter', 'eraser', 'text', 'math', 'note', 'laser']);
  const NOTE_COLORS = PadEngine.NOTE_COLORS; // sticky notes' paper colors (engine.js)
  // Border and fill colors: the selection's color pop, and the Shapes tool's Border and Fill.
  const SEL_COLORS = ['#1f2328', '#2f6bff', '#e8590c', '#16a34a', '#dc2626', '#a855f7', '#f59e0b', '#ffffff'];
  const SEL_FILLS = ['#dce7ff', '#ffe3d1', '#d7f5e1', '#fde0e0', '#efe0ff', '#fff1c7', '#2f6bff', '#1f2328'];
  const DASHES = ['solid', 'dash', 'dot']; // a shape's line: solid, dashed or dotted
  let shapeTab = 'border'; // Shapes: Border or Fill, chosen before drawing (shapes with an inside only)
  const tintKey = () => (shapeTab === 'fill' && PadEngine.FILL_SHAPES.has(tool) ? 'fill' : 'color');
  let tool = 'pen';
  const category = (t) => (SHAPES.has(t) ? 'shape' : t); // shapes share a color/size setting
  const settings = {
    pen: { color: PEN_COLORS[0], size: 1, medium: 'pen' },
    highlighter: { color: HIGHLIGHT_COLORS[0], size: 1 },
    shape: { color: PEN_COLORS[3], fill: 'none', fillAlpha: 1, dash: 'solid', size: 1, parts: { fcircle: 4, fbar: 4, numline: 10, axes: 5, polygon: 8, star: 5 }, frac: false, from: 0, to: 10, nums: true, step: 1, quad: false, marks: false, units: 'in' },
    note: { color: NOTE_COLORS[0] }, // the paper of the next sticky note
    eraser: { size: 1, mode: (() => { try { const m = localStorage.getItem('padlink.eraserMode'); return ['partial', 'stroke', 'object'].includes(m) ? m : 'partial'; } catch { return 'partial'; } })() },
    select: {},
    hand: {},
    text: {},
    math: {},
    laser: loadLaser(), // its look and color, kept on this PC
  };
  const setting = () => settings[category(tool)];

  // The laser pointer on the PC: same looks and colors as the pad's; PadLink draws it over everything.
  const LASER_COLORS = ['#ff2828', '#ff8a1c', '#facc15', '#22c55e', '#2f6bff', '#a855f7', '#ec4899', '#ffffff'];
  function loadLaser() {
    try {
      const s = JSON.parse(localStorage.getItem('padlink.boardLaser') || '{}');
      return { style: ['dot', 'saber', 'spotlight', 'ink', 'ring', 'arrow', 'ripple', 'magnifier'].includes(s.style) ? s.style : 'dot', color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#ff2828', size: [0, 1, 2].includes(s.size) ? s.size : 1 };
    } catch { return { style: 'dot', color: '#ff2828', size: 1 }; }
  }
  function saveLaser() {
    try { localStorage.setItem('padlink.boardLaser', JSON.stringify(settings.laser)); } catch { /* not kept: fine */ }
  }
  /** Send where the laser is (page-pixel positions in the window), or that it's gone (no points). */
  function laserAt(points, down) {
    const size = ['s', 'm', 'l'][settings.laser.size] || 'm';
    post({ type: 'laser', pts: points, down, style: settings.laser.style, color: settings.laser.color, size });
    laserToClass(points, down, settings.laser.style, settings.laser.color, size);
  }

  // The laser on students' screens too, while they follow the teacher's board or a board is on show: where it is on
  // that page (not the window), gathered up and sent every 40 ms. From this board's Laser tool, or the pad's laser in
  // Remote mode (the PC passes on where it is in this window: laserIn).
  const classLaser = { pts: [], on: '', down: false, style: 'dot', color: '#ff2828', size: 'm', timer: 0 };
  function laserToClass(points, down, style, color, size = 'm') {
    const showing = !!(shown.msg && shown.el && !shown.el.hidden && shown.canvas);
    if (!showing && !mirror.follow) { if (classLaser.on) laserClassOff(); return; }
    if (!points.length) { laserClassOff(); return; }
    let on, map;
    if (showing) {
      const r = shown.canvas.getBoundingClientRect(), k = W / (r.width || 1);
      on = 'shown';
      map = ([x, y]) => [(x - r.left) * k, (y - r.top) * k];
    } else {
      const r = live.getBoundingClientRect();
      on = 'page';
      map = ([x, y]) => [view.x + (x - r.left) / (r.width || 1) * W / view.z, view.y + (y - r.top) / (r.height || 1) * H / view.z];
    }
    if (on !== classLaser.on || down !== classLaser.down) laserClassFlush();
    Object.assign(classLaser, { on, down, style, color, size });
    for (const p of points) classLaser.pts.push(map(p).map((v) => Math.round(v)));
    if (!classLaser.timer) classLaser.timer = setTimeout(laserClassFlush, 40);
  }
  function laserClassFlush() {
    clearTimeout(classLaser.timer);
    classLaser.timer = 0;
    if (!classLaser.pts.length) return;
    const { on, down, style, color, size } = classLaser;
    post({ type: 'mirror', msg: { t: 'mlaser', on, pts: classLaser.pts, down, style, color, size } });
    classLaser.pts = [];
  }
  function laserClassOff() {
    laserClassFlush();
    if (!classLaser.on) return;
    post({ type: 'mirror', msg: { t: 'mlaser', on: classLaser.on, pts: [], down: false, style: classLaser.style, color: classLaser.color, size: classLaser.size } });
    classLaser.on = '';
  }
  const laserPoint = (e) => [Math.round(e.clientX * 10) / 10, Math.round(e.clientY * 10) / 10];

  // The color/size panel was tucked away by tapping the active tool again. Every board (the PC, PadLink Go, a student's
  // Chromebook) opens with the Pen on and its panel closed (the whole page in view); tapping the Pen, or another tool,
  // opens it.
  let stylePopTucked = true;
  let stateTimer = 0;   // the pad hears about tool changes (see reportState)
  let lastState = '';

  /** The color and size panel beside the rail: shown for tools that have colors or sizes, unless tucked away. */
  function updateStylePop() {
    const s = setting();
    // Select shows the panel only for the Parts control of a selected fraction shape / number line / axes.
    // Select, tapped again with nothing selected: Select all, Lock all and Unlock all for this page (as on the iPad).
    const pageBox = tool === 'select' && selectAsked && !selected;
    $('#selectBox').hidden = !pageBox;
    $('#stylePop').hidden = stylePopTucked || !('color' in s || 'size' in s || selectedHasOpts() || pageBox);
    if (!$('#stylePop').hidden) $('#toolTip').hidden = true;
  }
  /** A tool with no panel has its ? beside its button on the rail, until the board is touched. */
  let railAsked = false; // the tool was picked on the rail (not by a key, the iPad or the page itself)
  function offerTip() {
    const b = document.querySelector(`#rail [data-tool="${tool}"]`), show = railAsked && !!b && $('#stylePop').hidden;
    $('#toolTip').hidden = !show;
    if (!show) return;
    const r = b.getBoundingClientRect(), rail = $('#rail').getBoundingClientRect();
    $('#toolTip').style.left = `${Math.round(rail.right + 10)}px`;
    $('#toolTip').style.top = `${Math.round(r.top + r.height / 2 - 15)}px`;
  }
  document.addEventListener('pointerdown', (e) => { if (e.target.closest && !e.target.closest('#rail, #toolTip, .tip-card')) $('#toolTip').hidden = true; }, true);
  let selectAsked = false; // Select's page panel: only when Select is tapped again
  function selectedHasParts() { return selected?.type === 'shape' && PARTS_SHAPES.has(selected.shape); }
  /** A selected shape with something in the side panel: Parts, or geometry Marks. */
  const UNIT_SHAPES = new Set(['ruler', 'compass']); // measured in inches or centimeters
  function selectedHasOpts() { return selectedHasParts() || (selected?.type === 'shape' && (PadEngine.MARK_SHAPES.has(selected.shape) || UNIT_SHAPES.has(selected.shape))); }
  /** Marks on a shape: older right triangles (no setting) always had their square corner. */
  const marksOf = (it) => (it.marks === undefined ? it.shape === 'rtriangle' : !!it.marks);

  function setTool(t) {
    if (studentOff.has(toolKey(t)) && !allowed(toolKey(t))) return;
    if (t !== tool) { stylePopTucked = false; selectAsked = false; finishText(); }
    if (tool === 'laser' && t !== 'laser') laserAt([], false); // put the laser away
    tool = t;
    document.body.classList.toggle('laser-on', t === 'laser'); // a board on show doesn't scroll under a finger meanwhile
    document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
    if (SHAPES.has(t)) {
      lastShape = t;
      $('#shapesIcon').setAttribute('href', '#b-' + t);
    }
    $('#shapesBtn').classList.toggle('on', SHAPES.has(t));
    for (const c of [...document.body.classList]) if (c.startsWith('tool-')) document.body.classList.remove(c);
    document.body.classList.add('tool-' + t); // keep other classes (tools-away)
    if (t !== 'select') { select(null); addMode = false; }
    renderSwatches();
    renderSizes();
    renderMedia();
    renderLaserStyles();
    renderEraserModes();
    renderParts();
    updateStylePop();
    offerTip();
    clearLive();
    reportState();
  }

  function renderSwatches() {
    const box = $('#swatches');
    box.innerHTML = '';
    const s = setting();
    const hasColor = 'color' in s;
    box.hidden = !hasColor;
    $('.custom').hidden = !hasColor;
    renderShapeTabs();
    if (!hasColor) return;
    const key = tintKey();
    const palette = key === 'fill' ? ['none', ...SEL_FILLS] : tool === 'highlighter' ? HIGHLIGHT_COLORS : tool === 'laser' ? LASER_COLORS : tool === 'note' ? NOTE_COLORS : PEN_COLORS;
    for (const c of palette) {
      const b = document.createElement('button');
      b.className = 'swatch' + (c === 'none' ? ' none' : '') + (c === s[key] ? ' on' : '');
      if (c !== 'none') b.style.background = c;
      b.title = c === 'none' ? 'No fill' : c;
      if (c === 'none') b.setAttribute('aria-label', 'No fill');
      b.addEventListener('click', () => { s[key] = c; if (tool === 'laser') saveLaser(); renderSwatches(); });
      box.appendChild(b);
    }
    const own = /^#[0-9a-f]{6}$/i.test(s[key] || '') && !palette.includes(s[key]); // one of your own: shown in the rainbow
    $('.custom').classList.toggle('on', own);
    $('.custom').style.setProperty('--c', own ? s[key] : '#fff');
    $('#customColor').value = /^#[0-9a-f]{6}$/i.test(s[key] || '') ? s[key] : SEL_FILLS[0];
    renderShapeLook();
    reportState();
  }

  function renderShapeTabs() {
    const box = $('#shapeTabs');
    if (!box) return;
    box.hidden = !PadEngine.FILL_SHAPES.has(tool);
    for (const b of box.querySelectorAll('[data-stab]')) b.classList.toggle('on', b.dataset.stab === (tintKey() === 'fill' ? 'fill' : 'border'));
    $('#stabBorderDot').style.setProperty('--c', settings.shape.color);
    $('#stabFillDot').style.setProperty('--c', settings.shape.fill === 'none' ? '#fff' : settings.shape.fill);
    $('#stabFillDot').classList.toggle('none', settings.shape.fill === 'none');
  }
  document.querySelectorAll('[data-stab]').forEach((b) => b.addEventListener('click', () => {
    shapeTab = b.dataset.stab;
    renderSwatches();
    renderSizes();
  }))

  // One Shapes button on the rail opens a flyout with every shape; it shows the shape used last.
  let lastShape = 'rect';
  const shapeFly = $('#shapeFly');
  function openShapeFly(open) {
    shapeFly.hidden = !open;
    if (!open) return;
    const r = $('#shapesBtn').getBoundingClientRect();
    const pop = $('#stylePop');
    const right = pop.hidden ? r.right : Math.max(r.right, pop.getBoundingClientRect().right); // beside the color panel, not over it
    shapeFly.style.left = `${Math.max(8, Math.min(right + 12, innerWidth - shapeFly.offsetWidth - 8))}px`; // (a phone: over the options, never off the edge)
    shapeFly.style.top = `${Math.max(76, Math.min(r.top - 20, innerHeight - shapeFly.offsetHeight - 12))}px`;
    for (const b of shapeFly.querySelectorAll('[data-shape]')) b.classList.toggle('on', b.dataset.shape === tool);
  }
  $('#shapesBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    if (!SHAPES.has(tool)) setTool(lastShape);
    openShapeFly(shapeFly.hidden);
  });
  shapeFly.querySelectorAll('[data-shape]').forEach((b) => b.addEventListener('click', () => {
    setTool(b.dataset.shape);
    openShapeFly(false);
  }));
  document.addEventListener('pointerdown', (e) => {
    if (!shapeFly.hidden && !shapeFly.contains(e.target) && !$('#shapesBtn').contains(e.target)) openShapeFly(false);
  }, true);

  const PARTS_NAMES = { polygon: 'Sides', star: 'Points' }; // what Parts means for these
  /** Parts (and fraction labels) for fraction shapes, number lines and axes; also changes a selected one. */
  function renderParts() {
    const s = settings.shape;
    const kind = selectedHasOpts() ? selected.shape : tool;
    const own = selected?.type === 'shape' && selected.shape === kind ? selected : null; // the selected one, or the next one drawn
    const marks = PadEngine.MARK_SHAPES.has(kind);
    $('#marksBox').hidden = !marks;
    if (marks) $('#marksOn').checked = own ? marksOf(own) : s.marks;
    $('#rulerBox').hidden = !UNIT_SHAPES.has(kind);
    $('#rulerBox small').textContent = kind !== 'compass' ? 'drag it as long as you need' : own ? 'drag the blue ring to draw, the arrows to open it' : 'drag from the center out';
    for (const b of document.querySelectorAll('[data-runits]')) b.classList.toggle('on', b.dataset.runits === ((own ? own.units : s.units) === 'cm' ? 'cm' : 'in'));
    const show = PARTS_SHAPES.has(kind);
    $('#partsBox').hidden = !show;
    if (!show) { reportState(); return; }
    $('#partsN').textContent = own ? own.parts : s.parts[kind];
    $('#partsLabel').textContent = PARTS_NAMES[kind] || 'Parts';
    $('#fracRow').hidden = kind !== 'numline';
    $('#fracLabels').checked = own ? !!own.frac : s.frac;
    $('#nlRange').hidden = kind !== 'numline';
    if (kind === 'numline') {
      const r = own ? PadEngine.numlineRange(own) : s;
      if (document.activeElement !== $('#nlFrom')) $('#nlFrom').value = r.from;
      if (document.activeElement !== $('#nlTo')) $('#nlTo').value = r.to;
    }
    $('#axesOpts').hidden = kind !== 'axes';
    if (kind === 'axes') {
      const a = own ? { nums: !!own.nums, step: own.step || 1, quad: !!own.quad } : s;
      $('#axNums').checked = a.nums;
      for (const b of $$('[data-axquad]')) { const on = !!b.dataset.axquad === !!a.quad; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
      $('#axStepBox').hidden = !a.nums;
      for (const b of document.querySelectorAll('[data-axstep]')) b.classList.toggle('on', Number(b.dataset.axstep) === a.step);
    }
    reportState();
  }
  /** A number line's Start or End, axes' Numbers, Count by or First quadrant, or a shape's Marks: for the next one
   *  drawn, and the selected one (one step for Undo). */
  function setShapeOpt(key, value) {
    const s = settings.shape;
    const it = selected?.type === 'shape' && !isLocked(selected) ? selected : null;
    if (key === 'from' || key === 'to') {
      const r = it?.shape === 'numline' ? PadEngine.numlineRange(it) : { from: s.from, to: s.to };
      const whole = (v, d) => (Number.isFinite(v) ? Math.max(-999, Math.min(999, Math.round(v))) : d);
      let from = key === 'from' ? whole(value, r.from) : r.from, to = key === 'to' ? whole(value, r.to) : r.to;
      if (to <= from) { if (key === 'from') to = from + 1; else from = to - 1; } // End stays past Start
      Object.assign(s, { from, to });
      if (it?.shape === 'numline') { pushUndo(); replaceSelected(); Object.assign(selected, { from, to }); renderBase(); }
    } else {
      s[key] = value;
      const fits = it && (key === 'marks' ? PadEngine.MARK_SHAPES.has(it.shape) : key === 'units' ? UNIT_SHAPES.has(it.shape) : it.shape === 'axes');
      if (fits) { pushUndo(); replaceSelected(); selected[key] = value; renderBase(); }
    }
    renderParts();
  }
  document.querySelectorAll('[data-nl]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.nl;
    setShapeOpt(k, Number($(k === 'from' ? '#nlFrom' : '#nlTo').value) + Number(b.dataset.d));
  }));
  for (const [id, k] of [['#nlFrom', 'from'], ['#nlTo', 'to']]) {
    $(id).addEventListener('change', (e) => { setShapeOpt(k, Number(e.target.value)); e.target.blur(); });
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); e.stopPropagation(); }); // typing a number isn't a shortcut
  }
  $('#axNums').addEventListener('change', (e) => setShapeOpt('nums', e.target.checked));
  for (const b of $$('[data-axquad]')) b.addEventListener('click', () => setShapeOpt('quad', !!b.dataset.axquad));
  document.querySelectorAll('[data-axstep]').forEach((b) => b.addEventListener('click', () => setShapeOpt('step', Number(b.dataset.axstep))));
  $('#marksOn').addEventListener('change', (e) => setShapeOpt('marks', e.target.checked));
  document.querySelectorAll('[data-runits]').forEach((b) => b.addEventListener('click', () => setShapeOpt('units', b.dataset.runits)));
  function changeParts(delta) {
    const kind = selected?.type === 'shape' && PARTS_SHAPES.has(selected.shape) ? selected.shape : tool;
    if (!PARTS_SHAPES.has(kind)) return;
    const limit = kind === 'numline' ? 20 : 12;
    const next = Math.max(kind === 'polygon' || kind === 'star' ? MIN_SIDES : 1, Math.min(limit, (selected?.shape === kind ? selected.parts : settings.shape.parts[kind]) + delta));
    // A number line counting in ones (0 to 10 in 10 parts) keeps counting in ones: its End moves with Parts.
    const s = settings.shape;
    if (kind === 'numline' && !s.frac && s.to - s.from === s.parts.numline) s.to = s.from + next;
    settings.shape.parts[kind] = next;
    if (selected?.shape === kind && !isLocked(selected)) {
      pushUndo();
      replaceSelected();
      if (kind === 'numline') {
        const r = PadEngine.numlineRange(selected);
        Object.assign(selected, { from: r.from, to: !selected.frac && r.to - r.from === r.n ? r.from + next : r.to });
      }
      selected.parts = next;
      if (selected.shaded) selected.shaded = selected.shaded.filter((i) => i < next);
      renderBase();
    }
    renderParts();
  }
  $('#partsMinus').addEventListener('click', () => changeParts(-1));
  $('#partsPlus').addEventListener('click', () => changeParts(1));
  function setFracLabels(on) {
    // Fractions on: 0 to 1 (if it was counting in ones); off: back to counting in ones.
    const flip = (r, n) => (on && r.to - r.from === n ? r.from + 1 : !on && r.to - r.from === 1 ? r.from + n : r.to);
    const s = settings.shape;
    s.to = flip(s, s.parts.numline);
    s.frac = on;
    $('#fracLabels').checked = on;
    if (selected?.shape === 'numline' && !isLocked(selected)) {
      const r = PadEngine.numlineRange(selected);
      pushUndo(); replaceSelected();
      Object.assign(selected, { frac: on, from: r.from, to: flip(r, r.n) });
      renderBase();
    }
    renderParts();
  }
  $('#fracLabels').addEventListener('change', (e) => setFracLabels(e.target.checked));

  /** The laser's look (dot, glow trail, spotlight, fading ink, ring, arrow, ripple, magnifier): in the side panel while the laser is the tool. */
  function renderLaserStyles() {
    const box = $('#laserStyles');
    box.hidden = tool !== 'laser';
    for (const b of box.querySelectorAll('[data-lstyle]')) b.classList.toggle('on', b.dataset.lstyle === settings.laser.style);
    $('.custom').hidden = $('#swatches').hidden; // any color for the laser too, like every other tool
  }
  document.querySelectorAll('[data-lstyle]').forEach((b) => b.addEventListener('click', () => {
    settings.laser.style = b.dataset.lstyle;
    saveLaser();
    renderLaserStyles();
  }));

  /** The eraser's modes, in the side panel while the eraser is the tool. */
  function renderEraserModes() {
    const box = $('#eraserModes');
    if (!box) return;
    box.hidden = tool !== 'eraser';
    for (const b of box.querySelectorAll('[data-emode]')) b.classList.toggle('on', b.dataset.emode === settings.eraser.mode);
  }
  function setEraserMode(m) {
    settings.eraser.mode = m;
    try { localStorage.setItem('padlink.eraserMode', m); } catch { /* not kept: fine */ }
    renderEraserModes();
    reportState();
  }
  document.querySelectorAll('[data-emode]').forEach((b) => b.addEventListener('click', () => setEraserMode(b.dataset.emode)));

  /** Pen, marker, colored pencil, crayon or chalk: shown in the side panel while the pen is the tool. */
  function renderMedia() {
    const box = $('#media');
    box.hidden = tool !== 'pen';
    for (const b of box.querySelectorAll('[data-medium]')) b.classList.toggle('on', b.dataset.medium === settings.pen.medium);
    reportState();
  }
  document.querySelectorAll('[data-medium]').forEach((b) => b.addEventListener('click', () => {
    settings.pen.medium = b.dataset.medium;
    renderMedia();
  }));

  function renderSizes() {
    const s = setting();
    const hasSize = 'size' in s && tintKey() !== 'fill'; // thickness is the border's
    $('#sizes').hidden = !hasSize;
    document.querySelectorAll('[data-size]').forEach((b) => b.classList.toggle('on', Number(b.dataset.size) === s.size));
    renderShapeLook();
    reportState();
  }

  /** Shapes: the line style (with Border) and how see-through the fill is (with Fill, once there is one). */
  function renderShapeLook() {
    const s = settings.shape;
    const dashBox = $('#dashBox'), alphaBox = $('#alphaBox');
    if (!dashBox || !alphaBox) return;
    dashBox.hidden = !(PadEngine.DASH_SHAPES.has(tool) && tintKey() !== 'fill');
    for (const b of dashBox.querySelectorAll('[data-dash]')) b.classList.toggle('on', b.dataset.dash === s.dash);
    alphaBox.hidden = !(FILL_SHAPES.has(tool) && tintKey() === 'fill' && s.fill !== 'none');
    if (alphaBox.hidden) return;
    const pct = Math.round(s.fillAlpha * 100);
    if (document.activeElement !== $('#alphaRange')) $('#alphaRange').value = pct;
    $('#alphaPct').textContent = `${pct}%`;
    const sw = $('#alphaSwatch');
    sw.style.setProperty('--f', s.fill);
    sw.style.setProperty('--b', s.color);
    sw.style.setProperty('--a', String(s.fillAlpha));
  }
  $('#selAllBtn').addEventListener('click', () => editSelected('all'));
  $('#lockAllBtn').addEventListener('click', () => editSelected('lockall'));
  $('#unlockAllBtn').addEventListener('click', () => editSelected('unlockall'));
  document.querySelectorAll('[data-dash]').forEach((b) => b.addEventListener('click', () => {
    settings.shape.dash = b.dataset.dash;
    renderShapeLook();
    reportState();
  }));
  $('#alphaRange').addEventListener('input', (e) => {
    settings.shape.fillAlpha = Math.max(10, Math.min(100, Number(e.target.value) || 100)) / 100;
    renderShapeLook();
    reportState();
  });

  $('#customColor').addEventListener('input', (e) => { setting()[tintKey()] = e.target.value; if (tool === 'laser') saveLaser(); renderSwatches(); });
  document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.tool === tool && tool === 'select') { selectAsked = !selectAsked; stylePopTucked = false; updateStylePop(); return; } // Select again: its page panel
    if (b.dataset.tool === tool) { stylePopTucked = !stylePopTucked; updateStylePop(); return; } // tap again: tuck away / bring back
    railAsked = true;
    setTool(b.dataset.tool);
    railAsked = false;
  }));
  document.querySelectorAll('[data-size]').forEach((b) => b.addEventListener('click', () => {
    setting().size = Number(b.dataset.size);
    if (tool === 'laser') saveLaser();
    renderSizes();
  }));

  // ---------- layout ----------
  let scale = 1; // CSS px per page unit
  let foregroundAt = performance.now();
  let layoutTimer = 0;

  function layout() {
    const cs = getComputedStyle(area);
    const aw = area.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const ah = area.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    scale = Math.min(aw / W, ah / H);
    pageEl.style.width = `${W * scale}px`;
    pageEl.style.height = `${H * scale}px`;
    const dpr = window.devicePixelRatio || 1;
    for (const c of [base, live]) {
      c.width = Math.round(W * scale * dpr);
      c.height = Math.round(H * scale * dpr);
    }
    renderBase();
    // Where the page is in the window: PadLink tells the iPad, which can show just the page.
    const r = pageEl.getBoundingClientRect();
    post({ type: 'pageRect', x: r.left, y: r.top, w: r.width, h: r.height });
  }
  window.addEventListener('resize', layout);
  // iPadOS can restore a Home Screen app with the visual viewport size it had while the keyboard or app switcher
  // was up, without sending the usual window resize afterwards. Measure again after the restored frame has settled.
  function refreshLayout() {
    unscroll();
    requestAnimationFrame(() => requestAnimationFrame(layout));
    clearTimeout(layoutTimer);
    layoutTimer = setTimeout(layout, 250);
  }
  window.visualViewport?.addEventListener('resize', refreshLayout);
  // iOS: the keyboard (Text, Math, a board's name) can leave the page scrolled a little once it closes, though nothing
  // here scrolls. The toolbars still draw where they belong, but taps land as if they'd moved: a tap on a tool picks
  // the one below it. So the page goes back whenever that happens.
  function unscroll() {
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    const se = document.scrollingElement;
    if (se && (se.scrollTop || se.scrollLeft)) { se.scrollTop = 0; se.scrollLeft = 0; }
  }
  window.addEventListener('scroll', unscroll, { passive: true });
  document.addEventListener('focusout', () => { setTimeout(unscroll, 50); setTimeout(unscroll, 400); });
  window.visualViewport?.addEventListener('scroll', () => { if (window.visualViewport.scale === 1) unscroll(); });
  // iOS Safari: a pinch on the toolbars would zoom the whole page (and leave taps off target). The board zooms itself.
  for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  window.addEventListener('pageshow', () => {
    foregroundAt = performance.now();
    refreshLayout();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    foregroundAt = performance.now();
    refreshLayout();
  });

  // ---------- zoom and scrolling ----------
  // The visible part of the page: zoom level and the page point at the top-left of the view. The view
  // always shows W/z x H/z of the page; a tall page scrolls under it even at 100%.
  // Ctrl + mouse wheel zooms (a pinch on the iPad arrives as exactly that); the wheel alone moves around
  // (on the iPad, a finger drag arrives as the wheel).
  const view = { z: 1, x: 0, y: 0 };
  const MAX_ZOOM = 6;
  const px = () => scale * view.z; // CSS px per page unit, including zoom

  function pageTransform(ctx) {
    const k = px() * (window.devicePixelRatio || 1);
    ctx.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);
  }

  function clampView() {
    view.z = Math.min(MAX_ZOOM, Math.max(1, view.z));
    view.x = Math.min(W - W / view.z, Math.max(0, view.x));
    view.y = Math.min(ph() - H / view.z + lift, Math.max(0, view.y));
  }
  let lift = 0; // while typing over an iPhone or iPad keyboard: how far (page units) the view may go past the page's end

  function zoomAt(clientX, clientY, factor) {
    const r = live.getBoundingClientRect();
    zoomAtView((clientX - r.left) / r.width, (clientY - r.top) / r.height, factor);
  }

  /** Zoom by `factor` about a point given as fractions (0..1) across and down the view. */
  function zoomAtView(fx, fy, factor) {
    const before = view.z;
    const px0 = view.x + fx * W / before, py0 = view.y + fy * H / before; // page point under the fingers
    view.z = Math.min(MAX_ZOOM, Math.max(1, before * factor));
    view.x = px0 - fx * W / view.z;
    view.y = py0 - fy * H / view.z;
    clampView();
    renderBase();
  }

  function panBy(dxPage, dyPage) {
    const x = view.x, y = view.y;
    view.x += dxPage;
    view.y += dyPage;
    clampView();
    if (view.x !== x || view.y !== y) renderBase();
  }

  /** Back to 100%, keeping roughly the same part of a tall page in view. */
  function resetZoom() {
    wheelStop();
    const mid = view.y + H / view.z / 2;
    view.z = 1; view.x = 0; view.y = mid - H / 2;
    clampView();
    renderBase();
  }

  // Slim bar on the right edge: where the view is on a tall (or zoomed-in) page.
  const scrollbar = $('#scrollbar');
  const scrollThumb = scrollbar.firstElementChild;
  function updateScrollbar() {
    const h = ph(), vh = H / view.z;
    scrollbar.hidden = h <= vh + 1;
    if (scrollbar.hidden) return;
    scrollThumb.style.top = `${view.y / h * 100}%`;
    scrollThumb.style.height = `${vh / h * 100}%`;
  }

  function updateZoomUI() {
    const b = $('#zoomReset');
    const zoomed = view.z >= 1.01;
    if (go) b.hidden = !zoomed; // PadLink Go: shown only while zoomed in (fingers pinch)
    b.classList.toggle('zoomed', zoomed);
    b.textContent = `${Math.round(view.z * 100)}%`;
    $('#zoomOut').disabled = !zoomed;
    $('#zoomIn').disabled = view.z >= MAX_ZOOM - 0.01;
  }

  /** Zoom by <factor> about the middle of what's on screen. */
  function zoomCenter(factor) {
    const r = live.getBoundingClientRect();
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
  }

  area.addEventListener('wheel', (e) => {
    e.preventDefault(); // never let the browser zoom or scroll the whole board page
    if (e.ctrlKey) {
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0025));
    } else {
      const k = px();
      const line = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? H * scale : 1; // (some mice say lines, not pixels)
      wheelPan(e.deltaX * line / k, e.deltaY * line / k);
    }
  }, { passive: false });
  // A mouse wheel moves the page in steps of about 100 px a click: glide there over a few frames instead of jumping,
  // and draw once a frame however many wheel events come (a touchpad's many small ones too).
  const wheelLeft = { x: 0, y: 0 };
  let wheelRaf = 0;
  function wheelPan(dx, dy) {
    wheelLeft.x += dx; wheelLeft.y += dy;
    if (!wheelRaf) wheelRaf = requestAnimationFrame(wheelStep);
  }
  function wheelStep() {
    wheelRaf = 0;
    const big = Math.abs(wheelLeft.x) + Math.abs(wheelLeft.y) > 2 / view.z;
    const f = big ? 0.3 : 1; // a share of what's left each frame: quick, then easing out
    const dx = wheelLeft.x * f, dy = wheelLeft.y * f;
    wheelLeft.x -= dx; wheelLeft.y -= dy;
    panBy(dx, dy);
    if (big) wheelRaf = requestAnimationFrame(wheelStep);
  }
  function wheelStop() { wheelLeft.x = wheelLeft.y = 0; if (wheelRaf) cancelAnimationFrame(wheelRaf); wheelRaf = 0; }

  $('#zoomReset').addEventListener('click', resetZoom);
  $('#zoomOut').addEventListener('click', () => zoomCenter(0.8));
  $('#zoomIn').addEventListener('click', () => zoomCenter(1.25));

  // Chrome's own zoom makes the toolbar and everything else bigger too, so a student can lose the toolbar off the
  // screen. Ctrl + scroll (a pinch on a Chromebook's touchpad) and Ctrl and + / − zoom the board instead, wherever
  // the pointer or the typing is (the board's own handler above covers the page itself).
  window.addEventListener('wheel', (e) => {
    if (!e.ctrlKey || area.contains(e.target)) return;
    e.preventDefault();
    zoomCenter(Math.exp(-e.deltaY * 0.0025));
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key;
    if (k === '0') resetZoom();
    else if (k === '=' || k === '+') zoomCenter(1.25);
    else if (k === '-' || k === '_') zoomCenter(0.8);
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  // If Chrome's zoom changed anyway on a student's Chromebook (from its menu, say), say how to put it back: a web
  // page can't undo it itself. (Not on the PC, where moving PadLink to another screen changes the scale too.)
  const browserZoom = $('#browserZoom');
  const startDpr = window.devicePixelRatio || 1;
  function checkBrowserZoom() {
    const ratio = (window.devicePixelRatio || 1) / startDpr;
    browserZoom.hidden = !student || Math.abs(ratio - 1) < 0.04 || browserZoom.dataset.dismissed === String(window.devicePixelRatio);
  }
  window.addEventListener('resize', checkBrowserZoom);
  $('#browserZoomOk').addEventListener('click', () => { browserZoom.dataset.dismissed = String(window.devicePixelRatio); checkBrowserZoom(); });

  // ---------- rendering (the shared engine, engine.js) ----------
  PadEngine.configure({
    image: (id) => images.get(id),
    isEditing: (item) => editing?.item === item,
    skipText: (ctx, item) => editing?.item === item && editing.by === 'pc' && ctx === bctx,
  });
  const { isDark, drawBackground, strokeWidth, smoothPoints, MEDIA, drawStroke, PARTS_SHAPES, DEFAULT_PARTS, MIN_SIDES, MAX_SIDES,
    SQUARE_SHAPES, box, polygonPoints, shapeLines, sectionAt, drawShape, drawItem, renderPage, bounds, centerOf, turnPoint,
    extentOf, FILL_SHAPES } = PadEngine;


  PadText.onFont(() => renderBase()); // the Tracing font arrived: its words drawn again

  function renderBase() {
    if (!pageMenu.hidden) renderPagesPanel();
    pageTransform(bctx);
    renderPage(bctx, page());
    drawWallNames(bctx, page()); // Show names: over the class wall's notes (on this screen only)
    wallBigDraw(); // a note open big follows what its student writes
    renderLive();
    updateBroom();
    $('#pageNo').textContent = `${cur + 1} / ${pages.length}` + (pollUiReady && teacherBoard && pollSpec(page()) ? ' 📊' : '');
    showHiddenNear();
    $('#pageNo').title = (lessonBoard && page().hidden ? 'This page is hidden from students. ' : '') + 'Pages: every page, and Duplicate, Paper, Hide from students for this one';
    $('#background').value = ['white', 'grid', 'lines', 'dots', 'dark'].includes(page().bg) ? page().bg : 'white'; // no paper set (or an unknown one): plain
    updateZoomUI();
    updateScrollbar();
    placePcEditor();
    reportState();
    pagePollChanged();
    boardPollsChanged();
    vocabChanged(); // the page's flashcards, and every word set for Class tools
    resumeChanged();
    wallChanged(); // the page's class wall, for PadLink
    boardWallsChanged(); // and every wall in the board (for its reports)
    scheduleSave(); // every change ends in a redraw, so this catches them all (unchanged boards aren't re-saved)
    mirrorChanged(); // and the iPad's copy follows
    lessonAtChanged(); // and students, in Student Mode
    lessonLiveChanged(); // (their copies, while they draw)
  }

  // The page the teacher is on (and whether students can see it), and the pages' order: PadLink decides what students
  // see from it (You lead, Their own pace: StudentClass.Pacing.cs).
  let lastLessonAt = '', lastLessonPages = '', lastStudentAt, lastLessonBoard = '';
  /** Which board this is, for boards kept from it (keptboards.js): its id and name, and its pages' keys (a copy has them too). */
  function lessonBoardChanged() {
    if (!lessonBoard || (go && !classHost) || !host || !boardId) return;
    const msg = { type: 'lessonBoard', id: boardId, name: boardName, keys: pages.map(pageKey) }, said = JSON.stringify(msg);
    if (said !== lastLessonBoard) { lastLessonBoard = said; post(msg); }
  }
  function lessonAtChanged() {
    if (student && !teamBoard && host) {
      const src = page().src || null; // a page of the lesson (its poll, the teacher's progress grid)
      if (src !== lastStudentAt) { lastStudentAt = src; post({ type: 'studentPage', src }); }
      return;
    }
    if (!lessonBoard || (go && !classHost) || !host) return;
    const p = page(), at = pageKey(p) + (p.hidden ? '!' : '');
    if (at !== lastLessonAt) { lastLessonAt = at; post({ type: 'lessonAt', key: p.key, hidden: !!p.hidden }); }
    lessonBoardChanged();
    const order = pages.map(pageKey).join();
    if (order !== lastLessonPages) { const first = !lastLessonPages; lastLessonPages = order; if (!first) post({ type: 'lessonChanged' }); }
  }

  /** A copy of a page for students: the teacher's marks on it locked (by: 'lesson'), its poll and answers left out. */
  function lessonCopy(p) {
    for (const it of p.items) if (it.id == null) it.id = newId(); // so a student's moved card is known again later
    const copy = JSON.parse(JSON.stringify(p));
    for (const k of ['poll', 'polls', 'hidden', 'key', 'sent', 'src', 'order', 'wall', 'vocab']) delete copy[k]; // (a class wall's names, and a word set's meanings, stay here)
    for (const it of copy.items) {
      if (it.wh || it.wc) Object.assign(it, wallShown(it)); // a class wall's note the teacher hid, or a covered wall: not even in the data
      it.by = 'lesson';
      if (!it.lock && !it.wn) { it.free = true; it.lid = it.id; } // unlocked: students can move, turn and resize it (not a wall note)
    }
    const ids = new Set();
    if (p.doc) ids.add(p.doc.img);
    for (const it of p.items) imagesIn(it, ids);
    const imgs = {};
    for (const id of ids) { const url = imageData.get(id); if (url) imgs[id] = url; }
    return { page: copy, images: imgs };
  }
  // Students are drawing on their copies: this page goes to them again shortly after each change (PadLink sends only
  // what changed; their boards swap in the teacher's marks and keep their own).
  let lessonLive = false, lessonLiveTimer = 0;
  function lessonLiveChanged() {
    if (!lessonLive || !lessonBoard || (go && !classHost)) return;
    clearTimeout(lessonLiveTimer);
    lessonLiveTimer = setTimeout(() => lessonSend('cur', true), 400);
  }
  /** PadLink asks for the pages students get: the one this board is on (cur) or every page not hidden (all). Their own
   * pace with pages chosen (from, to: page numbers here, from 1): all is only those, so the others aren't even copied. */
  let lessonRange = { from: 0, to: 0 };
  function lessonSend(which, live = false, range = null) {
    if (!lessonBoard) return;
    if (range && range.from != null) lessonRange = { from: range.from | 0, to: range.to | 0 }; // (PadLink always says; kept otherwise)
    finishText();
    const visible = pages.filter((p) => !p.hidden);
    const num = (p) => pages.indexOf(p) + 1;
    const inRange = (p) => lessonRange.from <= 0 || (num(p) >= lessonRange.from && num(p) <= lessonRange.to);
    const chosen = visible.filter(inRange);
    const list = which === 'all' ? chosen : page().hidden ? [] : [page()];
    // Students start on the page this board is on, or (outside the chosen pages) the first of them
    const goPage = which === 'all' && !inRange(page()) ? chosen[0] : page();
    post({
      type: 'lessonPages',
      pages: list.map((p) => ({ key: pageKey(p), order: visible.indexOf(p), num: num(p), ...lessonCopy(p), poll: pollSpec(p) || null, polls: pagePolls(p) })),
      keys: which === 'all' ? chosen.map(pageKey) : null,
      all: which === 'all' ? visible.map(pageKey) : null,
      go: live || !goPage || goPage.hidden ? null : pageKey(goPage),
    });
  }
  /** Hide a page from students (or show it again). Saved with the board; an open class follows at once. */
  function setPageHidden(i, hidden, quiet) {
    const p = pages[i];
    if (!p || !lessonBoard || !!p.hidden === hidden) return;
    if (hidden) p.hidden = true; else delete p.hidden;
    if (!go || classHost) post({ type: 'lessonHide', key: pageKey(p), hidden });
    if (quiet) return; // (several at once: the caller says so once, and redraws)
    toast(hidden ? `Page ${i + 1} is hidden from students. You still see it here.` : `Page ${i + 1} is no longer hidden from students.`);
    renderBase();
    renderPagesPanel();
  }

  function clearLive() {
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.clearRect(0, 0, live.width, live.height);
  }

  // The live layer shows what's being drawn right now, the selection box and the eraser ring.
  let preview = null;      // item being drawn
  let eraserAt = null;     // [x, y] eraser ring position

  function renderLive() {
    mirrorLive(); // what's moving, for the iPad's copy
    clearLive();
    pageTransform(lctx);
    if (preview) drawItem(lctx, preview, isDark(page()));
    for (const it of padStrokes.values()) drawItem(lctx, it, isDark(page())); // being drawn on the iPad
    if (selected) drawSelection(lctx, selected);
    if (action?.kind === 'marquee') {
      const a = action, k = px();
      lctx.save();
      lctx.fillStyle = 'rgba(47, 107, 255, 0.08)';
      lctx.strokeStyle = '#2f6bff';
      lctx.lineWidth = 1.5 / k;
      lctx.setLineDash([6 / k, 4 / k]);
      lctx.fillRect(Math.min(a.x0, a.x1), Math.min(a.y0, a.y1), Math.abs(a.x1 - a.x0), Math.abs(a.y1 - a.y0));
      lctx.strokeRect(Math.min(a.x0, a.x1), Math.min(a.y0, a.y1), Math.abs(a.x1 - a.x0), Math.abs(a.y1 - a.y0));
      lctx.restore();
    }
    placeSelBar();
    if (editing && editing.by === 'pad') {
      // Being typed on the iPad or iPhone: a dashed box shows where.
      const b = bounds(editing.item);
      const m = 8 / px();
      lctx.save();
      lctx.strokeStyle = '#2f6bff';
      lctx.lineWidth = 2 / px();
      lctx.setLineDash([8 / px(), 6 / px()]);
      lctx.strokeRect(b.x - m, b.y - m, b.w + m * 2, b.h + m * 2);
      lctx.restore();
    }
    if (eraserAt) {
      lctx.save();
      lctx.strokeStyle = isDark(page()) ? '#fff' : '#555';
      lctx.lineWidth = 1.5 / px();
      lctx.beginPath();
      lctx.arc(eraserAt[0], eraserAt[1], SIZES.eraser[settings.eraser.size] / 2, 0, Math.PI * 2);
      lctx.stroke();
      lctx.restore();
    }
  }

  // ---------- geometry ----------
  const HANDLE = 16; // CSS px

  // Turning: any item can be turned (item.rot, degrees clockwise) about the centre of its box. It is drawn, hit and
  // resized in its own unturned frame: page points are turned back into that frame first.

  /** Turn an item by <deg> about (cx, cy): its centre goes round, and it turns too (a group: each piece). */
  function turnItem(item, deg, cx, cy) {
    if (item.shape === 'compass') { // its two points turn: it has no angle of its own
      [item.x1, item.y1] = turnPoint(item.x1, item.y1, cx, cy, deg);
      [item.x2, item.y2] = turnPoint(item.x2, item.y2, cx, cy, deg);
      return;
    }
    if (item.type === 'group') {
      for (const c of item.items) turnItem(c, deg, cx, cy);
      item.frame = ((((item.frame || 0) + deg) % 360) + 360) % 360; // its box turns with it
      if (!item.frame) delete item.frame;
      return;
    }
    const [ox, oy] = centerOf(item);
    const [nx, ny] = turnPoint(ox, oy, cx, cy, deg);
    moveItem(item, nx - ox, ny - oy);
    item.rot = ((((item.rot || 0) + deg) % 360) + 360) % 360;
    if (!item.rot) delete item.rot;
  }

  /** The pieces of an item (a group's, all the way down). */
  const leaves = (item) => (item.type === 'group' ? item.items.flatMap(leaves) : [item]);

  const { toLocal, distToSegment, insideOutline, hits } = PadEngine; // hit-testing (engine.js)
  const toPageFrom = (item, x, y) => (item.rot ? turnPoint(x, y, ...centerOf(item), item.rot) : [x, y]);

  /** Where the selection's handles are, in the item's own frame: corners, edge middles, and the turn handle. */
  /** The corners of everything an item covers on the page (a group: all its pieces, turned as they are). */
  function cornerPoints(it) {
    if (it.type === 'group') return it.items.flatMap(cornerPoints);
    const b = bounds(it);
    const pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
    return it.rot ? pts.map(([x, y]) => turnPoint(x, y, b.x + b.w / 2, b.y + b.h / 2, it.rot)) : pts;
  }

  /**
   * The selection's frame: the box around an item in its own turned frame, the angle (rot) and its middle. One item:
   * its box and angle. A group, or several things: the box around all their pieces, turned by the angle the group has
   * been turned by (item.frame), so the box turns with them rather than growing and shrinking around them.
   */
  function selFrame(item) {
    if (item.type !== 'group') {
      const b = bounds(item);
      // text: its height follows its words, so only the side handles (width) show (the pad reads this too)
      return { cx: b.x + b.w / 2, cy: b.y + b.h / 2, rot: item.rot || 0, box: b, ...(item.type === 'text' ? { text: true } : {}), ...(item.shape === 'compass' ? { compass: { x1: item.x1, y1: item.y1, x2: item.x2, y2: item.y2 } } : {}) };
    }
    const f = item.frame || 0;
    const pts = cornerPoints(item);
    const span = (list) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of list) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    };
    const a = span(pts), px0 = a.x + a.w / 2, py0 = a.y + a.h / 2; // any turning point will do
    const b = f ? span(pts.map(([x, y]) => turnPoint(x, y, px0, py0, -f))) : a;
    const bcx = b.x + b.w / 2, bcy = b.y + b.h / 2;
    const [cx, cy] = f ? turnPoint(bcx, bcy, px0, py0, f) : [bcx, bcy];
    return { cx, cy, rot: f, box: { x: b.x + cx - bcx, y: b.y + cy - bcy, w: b.w, h: b.h } };
  }
  const frameLocal = (fr, x, y) => (fr.rot ? turnPoint(x, y, fr.cx, fr.cy, -fr.rot) : [x, y]);
  const framePage = (fr, x, y) => (fr.rot ? turnPoint(x, y, fr.cx, fr.cy, fr.rot) : [x, y]);

  function selHandles(item) {
    const fr = selFrame(item), b = fr.box, m = 8 / px();
    const x0 = b.x - m, y0 = b.y - m, x1 = b.x + b.w + m, y1 = b.y + b.h + m;
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    return {
      fr,
      box: [x0, y0, x1, y1],
      corners: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]],
      // top, right, bottom, left (a text box: no top or bottom, its height follows its words)
      edges: fr.text ? [null, [x1, my], null, [x0, my]] : [[mx, y0], [x1, my], [mx, y1], [x0, my]],
      knob: [mx, y0 - 34 / px()],
    };
  }

  function drawSelection(ctx, item) {
    const h = selHandles(item), k = px();
    if (item.shape === 'compass' && !isLocked(item)) { PadEngine.drawCompassHandles(ctx, item, 1 / k); return; }
    if (item.type === 'group') { // each piece of several (or of a group) outlined lightly
      ctx.save();
      ctx.strokeStyle = 'rgba(47, 107, 255, 0.55)';
      ctx.lineWidth = 1.5 / k;
      for (const it of item.items) { // each piece's own (turned) box
        const f = selFrame(it), b = f.box;
        ctx.save();
        ctx.translate(f.cx, f.cy);
        ctx.rotate((f.rot * Math.PI) / 180);
        ctx.translate(-f.cx, -f.cy);
        ctx.strokeRect(b.x - 4 / k, b.y - 4 / k, b.w + 8 / k, b.h + 8 / k);
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.save();
    if (h.fr.rot) {
      ctx.translate(h.fr.cx, h.fr.cy);
      ctx.rotate((h.fr.rot * Math.PI) / 180);
      ctx.translate(-h.fr.cx, -h.fr.cy);
    }
    const [x0, y0, x1, y1] = h.box;
    ctx.strokeStyle = '#2f6bff';
    ctx.lineWidth = 2 / k;
    ctx.setLineDash([8 / k, 6 / k]);
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.setLineDash([]);
    if (isLocked(item)) { // locked: no handles, just a lock at its corner (Unlock is on the bar)
      drawLockBadge(ctx, x0, y0, k);
      ctx.restore();
      return;
    }
    ctx.beginPath(); // the turn handle's stem
    ctx.moveTo((x0 + x1) / 2, y0);
    ctx.lineTo(h.knob[0], h.knob[1] + 11 / k);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(h.knob[0], h.knob[1], 11 / k, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath(); // a little turning arrow inside the knob
    ctx.arc(h.knob[0], h.knob[1], 5 / k, -Math.PI * 0.9, Math.PI * 0.4);
    ctx.stroke();
    const hs = 14 / k;
    for (const [x, y] of h.corners) {
      ctx.fillRect(x - hs / 2, y - hs / 2, hs, hs);
      ctx.strokeRect(x - hs / 2, y - hs / 2, hs, hs);
    }
    const es = 12 / k;
    for (const [x, y] of h.edges.filter(Boolean)) {
      ctx.fillRect(x - es / 2, y - es / 2, es, es);
      ctx.strokeRect(x - es / 2, y - es / 2, es, es);
    }
    ctx.restore();
  }

  /** A small padlock in a white circle, at (x, y) on the page (k: screen pixels per page unit). */
  function drawLockBadge(ctx, x, y, k) {
    const r = 13 / k;
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#2f6bff';
    ctx.lineWidth = 2 / k;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2f6bff';
    ctx.fillRect(x - 5.5 / k, y - 1 / k, 11 / k, 8 / k); // the body
    ctx.lineWidth = 2 / k;
    ctx.beginPath(); // the shackle
    ctx.arc(x, y - 1 / k, 3.5 / k, Math.PI, 0);
    ctx.stroke();
    ctx.restore();
  }

  // ---------- undo ----------
  function snapshot() { return { page: cur, items: page().items.slice(), bg: page().bg, doc: page().doc, h: ph(), vocab: page().vocab }; }

  function pushUndo() {
    undoStack.push(snapshot());
    if (undoStack.length > 200) undoStack.shift();
    redoStack.length = 0;
  }

  function restore(from, to) {
    finishText(); // a text box being typed counts as one change, so Undo takes it back whole
    const s = from.pop();
    if (!s) return;
    cur = Math.min(s.page, pages.length - 1);
    to.push(snapshot());
    const marks = page().items.filter(locked);
    page().items = s.items.filter((i) => !locked(i)).concat(marks);
    page().bg = s.bg;
    page().doc = s.doc;
    page().h = s.h;
    if (s.vocab) page().vocab = s.vocab; else delete page().vocab;
    clampView();
    select(null);
    renderBase();
  }

  const undo = () => restore(undoStack, redoStack);
  const redo = () => restore(redoStack, undoStack);
  $('#undo').addEventListener('click', undo);
  $('#redo').addEventListener('click', redo);

  // ---------- selection ----------
  // One item, or several: then `selected` is a passing group { type: 'group', temp: true, items } of the page's own
  // items (not on the page itself), so moving, turning, resizing and recoloring work on all of them at once.
  let selected = null;
  let addMode = false; // the pad's "Add to selection": each tap adds or removes, as Ctrl+click does on the PC
  const selectedItems = () => (!selected ? [] : selected.temp ? selected.items.slice() : [selected]);
  function selectMany(list) {
    select(list.length === 0 ? null : list.length === 1 ? list[0] : { type: 'group', temp: true, items: list });
  }
  function select(item) {
    selected = item;
    // In the ⋯ menu: a broom clears the page; with something selected, a trash can deletes it
    const del = $('#delete');
    if (del) {
      del.querySelector('use').setAttribute('href', item ? '#b-trash' : '#b-broom');
      $('#deleteName').textContent = item ? 'Delete the selection' : 'Clear this page';
      $('#deleteSub').hidden = !!item;
    }
    updateBroom();
    renderLive();
    renderParts();
    updateStylePop();
  }

  /** Clear the page (Undo brings it back). */
  /**
   * Clear the page's drawings; with <all>, its picture too (a capture or an imported page). Undo brings it back.
   * The trash button: a tap clears the drawings, a tap on a page with only its picture left removes the picture,
   * a long press clears both. It asks first (here, or on the pad).
   */
  /** What the broom clears: everything added to the page (ink, shapes, text, notes, math, pictures, groups) except
   * what's locked. The page's background (an imported or captured page) always stays. */
  function isClearable(i) { return !locked(i) && !isLocked(i) && !movable(i); }

  function clearPage(all) {
    finishText();
    if (!allowed('clear')) return;
    if (!page().items.length && !(all && page().doc)) return;
    pushUndo();
    page().items = all ? page().items.filter(locked) : page().items.filter((i) => !isClearable(i)); // the broom with its box ticked: everything, locked or not
    if (all) page().doc = null;
    select(null);
    renderBase();
  }

  /** The page's pictures: those placed on it and its background picture (the trash's second tap). */
  function clearPictures() {
    if (!hasPictures()) return;
    pushUndo();
    page().items = page().items.filter((i) => i.type !== 'image' || isLocked(i));
    page().doc = null;
    select(null);
    renderBase();
  }
  function hasClearable() { return page().items.some(isClearable); }
  /** The broom grays out when there's nothing on the page it clears (only locked things and the page's background, or
   *  nothing at all), as it does on the iPad and iPhone. With something selected it's the trash, and works. */
  function updateBroom() {
    const del = $('#delete');
    if (del) del.disabled = !selected && !hasClearable();
  }
  const hasDrawings = () => hasClearable(); // for the pad and state: something the broom would clear
  const hasPictures = () => !!page().doc || page().items.some((i) => i.type === 'image');

  function deleteSelectionOrClear() {
    if (selected) {
      if (isLocked(selected)) toast('It’s locked. Tap Unlock first to delete it.');
      else editSelected('delete');
      return;
    }
    // The broom: everything you added goes; locked things and the imported page stay, unless the box is ticked (this
    // took the place of Pages → Clear page). A page with only locked things (or its imported page) starts ticked.
    const lockedOrDoc = page().items.some((i) => isLocked(i) && !locked(i)) || !!page().doc;
    const some = hasClearable();
    if (!some && !lockedOrDoc) return;
    askClear(lockedOrDoc, !some).then((r) => { if (r) clearPage(r.all); });
  }
  /** Asks before the broom clears: { all } (with locked things and the imported page), or null for Cancel. */
  function askClear(offerAll, startTicked) {
    return new Promise((done) => {
      const back = document.createElement('div');
      back.className = 'ask-back';
      back.innerHTML = `<div class="ask-card" role="dialog" aria-modal="true" aria-labelledby="askT">
        <h3 id="askT">Clear this page?</h3>
        <p>Everything you added goes. Undo brings it back.</p>
        ${offerAll ? '<label class="ask-check"><input type="checkbox"> Also clear locked things and the imported page</label>' : ''}
        <div class="ask-btns"><button class="ask-no">Cancel</button><button class="ask-yes danger">Clear page</button></div></div>`;
      const box = back.querySelector('input');
      if (box) box.checked = !!startTicked;
      const finish = (v) => { back.remove(); removeEventListener('keydown', key, true); done(v); };
      const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); finish(null); } else if (e.key === 'Enter') { e.stopPropagation(); finish({ all: !!box?.checked }); } };
      back.querySelector('.ask-no').addEventListener('click', () => finish(null));
      back.querySelector('.ask-yes').addEventListener('click', () => finish({ all: !!box?.checked }));
      back.addEventListener('pointerdown', (e) => { if (e.target === back) finish(null); });
      addEventListener('keydown', key, true);
      document.body.appendChild(back);
      back.querySelector('.ask-yes').focus();
    });
  }
  // The broom: clears everything that isn't locked (with something selected, a trash can that deletes it).
  $('#delete').addEventListener('click', deleteSelectionOrClear);
  // The ⋯ menu: clear, save as a picture, Settings, tips
  const moreMenu = $('#moreMenu'), moreBtn = $('#moreBtn');
  function openMore(open) {
    if (open) {
      const r = moreBtn.getBoundingClientRect();
      moreMenu.style.top = `${Math.round(r.bottom + 8)}px`;
      moreMenu.style.right = `${Math.max(8, Math.round(innerWidth - r.right))}px`;
    }
    moreMenu.hidden = !open;
    moreBtn.setAttribute('aria-expanded', String(open));
  }
  moreBtn.addEventListener('click', () => { openMore(moreMenu.hidden); if (!moreMenu.hidden) { const first = moreMenu.querySelector('button:not(:disabled)'); if (first) first.focus({ preventScroll: true }); } });
  moreMenu.addEventListener('click', (e) => { if (e.target.closest('button')) openMore(false); });
  moreMenu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); openMore(false); moreBtn.focus({ preventScroll: true }); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault(); e.stopPropagation();
    const all = [...moreMenu.querySelectorAll('button')].filter((b) => !b.disabled && b.offsetParent);
    all[(all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus();
  });
  document.addEventListener('pointerdown', (e) => { if (!moreMenu.hidden && !moreMenu.contains(e.target) && !moreBtn.contains(e.target)) openMore(false); }, true);

  // ---------- pointer input ----------
  let action = null; // { kind: 'stroke'|'shape'|'erase'|'move'|'resize', ... }

  function toPage(e) {
    const r = live.getBoundingClientRect();
    return [view.x + (e.clientX - r.left) / r.width * W / view.z, view.y + (e.clientY - r.top) / r.height * H / view.z];
  }

  const pressureOf = (e) => (e.pointerType === 'pen' ? Math.max(0.05, e.pressure) : 0.5);
  const isEraserEnd = (e) => e.pointerType === 'pen' && ((e.buttons & 32) !== 0 || e.button === 5);

  // ---------- links (the teacher's, in text boxes) ----------
  // With Select, a click (or tap) on a link opens it: a press let go where it started, so dragging the box still moves
  // it. On the PC whiteboard it opens in the PC's own browser; on a Chromebook, the iPad or a phone, in a new tab.
  let linkPress = null;
  function linkAt(x, y) {
    // Any text box, locked ones too: a link works however the box is held (textAt skips locked boxes, which can't be
    // edited; using it here left links in locked boxes doing nothing when clicked).
    const find = (list) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const c = list[i];
        if (c.type === 'group') { const t = find(c.items); if (t) return t; }
        else if (c.type === 'text' && hits(c, x, y, 6)) return c;
      }
      return null;
    };
    const it = find(page().items);
    if (!it) return null;
    const [lx, ly] = it.rot ? turnPoint(x, y, ...centerOf(it), -it.rot) : [x, y];
    return PadText.linkAt(it, lx, ly, 6 / px());
  }
  function openLink(href) {
    const url = PadText.cleanHref(href);
    if (!url) return;
    let site = url;
    try { site = new URL(url).hostname.replace(/^www\./, ''); } catch { /* shown in full */ }
    toast(`Opening ${site}…`, 2500);
    if (host && !student && !go && !marking) post({ type: 'openLink', url }); // the PC's own browser, not PadLink's window
    else window.open(url, '_blank', 'noopener');
  }
  // ---------- checklists in text boxes ----------
  // With Select, a tap on a checklist's box ticks it (or unticks it): one Undo step. Locked text too (a checklist the
  // teacher locked in place is still for ticking), but never someone else's marks.
  function checkAt(x, y) {
    const find = (list) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const it = list[i];
        if (locked(it) || movable(it)) continue;
        if (it.type === 'group') { const t = find(it.items); if (t) return t; continue; }
        if (it.type !== 'text' || it === editing?.item) continue;
        const [lx, ly] = it.rot ? turnPoint(x, y, ...centerOf(it), -it.rot) : [x, y];
        const pi = PadText.checkAt(it, lx, ly, 6 / px());
        if (pi >= 0) return { it, pi };
      }
      return null;
    };
    return find(page().items);
  }
  function tick({ it, pi }) {
    pushUndo();
    const copy = { ...it, paras: PadText.toggleCheck(it.paras, pi) };
    const holds = (g) => g.items.some((c) => c === it || (c.type === 'group' && holds(c)));
    const swap = (list) => list.map((c) => (c === it ? copy : c.type === 'group' && holds(c) ? { ...c, items: swap(c.items) } : c));
    page().items = swap(page().items);
    if (selected) select(null);
    renderBase();
  }

  live.addEventListener('pointerup', (e) => {
    const lp = linkPress;
    linkPress = null;
    if (lp && lp.id === e.pointerId && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) < 8) openLink(lp.href);
  }, true);
  live.addEventListener('pointermove', (e) => {
    if (linkPress && linkPress.id === e.pointerId && Math.hypot(e.clientX - linkPress.x, e.clientY - linkPress.y) >= 8) linkPress = null;
    if (e.buttons || tool !== 'select') { live.classList.remove('on-link'); return; }
    const [hx, hy] = toPage(e);
    live.classList.toggle('on-link', !!linkAt(hx, hy) || !!checkAt(hx, hy));
  });

  // Select: double-click (or double-tap, with a finger or the Pencil) a text box to change its words. Counted here, not
  // with the browser's dblclick: iPad Safari doesn't send that for a double tap, and Chrome can miss it.
  let lastDown = { at: 0, x: 0, y: 0 };
  function secondTap(e) {
    const now = performance.now();
    const twice = now - lastDown.at < 450 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 24;
    lastDown = twice ? { at: 0, x: 0, y: 0 } : { at: now, x: e.clientX, y: e.clientY };
    return twice;
  }

  function boardPointerDown(e) {
    if (e.button !== 0 && !isEraserEnd(e)) return; // ignore right-click / barrel button
    e.preventDefault();
    try { live.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    const [x, y] = toPage(e);
    selPop.hidden = true;
    const t = isEraserEnd(e) ? 'eraser' : tool;
    linkPress = null;
    const box = t === 'select' ? checkAt(x, y) : null;
    if (box) { finishText(); tick(box); return; }
    const href = t === 'select' ? linkAt(x, y) : null;
    if (href) linkPress = { href, x: e.clientX, y: e.clientY, id: e.pointerId }; // opened if it's let go without moving
    else if (t === 'select' && secondTap(e)) {
      if (textAt(x, y)) { beginText(x, y, 'text'); return; }
      if (wallTap(x, y)) return; // (a parking lot's notes move: twice opens one big)
    }
    if (t === 'text' || t === 'math' || t === 'note') { beginText(x, y, t); return; }
    finishText();
    if (t === 'laser') { action = { kind: 'laser' }; laserAt([laserPoint(e)], true); return; }

    if (t === 'pen' || t === 'highlighter') {
      const s = settings[t];
      const medium = t === 'pen' ? s.medium : undefined;
      preview = { type: 'stroke', tool: t, medium, color: s.color, size: SIZES[medium || t][s.size], pts: [[x, y, pressureOf(e)]] };
      action = { kind: 'stroke', hold: { x, y }, straight: false, timer: 0 };
      holdForStraight(x, y);
      renderLive();
    } else if (SHAPES.has(t)) {
      const s = settings.shape;
      preview = { type: 'shape', shape: t, color: s.color, size: SIZES.shape[s.size], x1: x, y1: y, x2: x, y2: y };
      if (s.fill !== 'none' && FILL_SHAPES.has(t)) { preview.fill = s.fill; if (s.fillAlpha < 1) preview.fillAlpha = s.fillAlpha; }
      if (s.dash !== 'solid' && PadEngine.DASH_SHAPES.has(t)) preview.dash = s.dash;
      if (PARTS_SHAPES.has(t)) preview.parts = s.parts[t];
      if (t === 'fcircle' || t === 'fbar') preview.shaded = [];
      if (t === 'numline') Object.assign(preview, { frac: s.frac, from: s.from, to: s.to });
      if (t === 'axes') { preview.nums = s.nums; preview.step = s.step; if (s.quad) preview.quad = true; }
      if (PadEngine.MARK_SHAPES.has(t)) preview.marks = s.marks;
      if (UNIT_SHAPES.has(t)) preview.units = s.units;
      action = { kind: 'shape', lx: x, ly: y, hold: { x, y }, snap: false, timer: 0 };
      holdForSnap(x, y);
    } else if (t === 'eraser') {
      action = { kind: 'erase', changed: false, before: snapshot() };
      eraseAt(x, y);
    } else if (t === 'select') {
      startSelect(x, y, e);
    }
  }

  function boardPointerMove(e) {
    const [x, y] = toPage(e);
    const effective = isEraserEnd(e) ? 'eraser' : tool;

    if (effective === 'laser') {
      // Only while pressed (mouse button down or a finger touching): every in-between point, for a smooth line.
      if (action?.kind !== 'laser') return;
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      laserAt((events.length ? events : [e]).map(laserPoint), true);
      return;
    }
    if (!action) {
      // Hover feedback
      if (effective === 'eraser') { eraserAt = [x, y]; renderLive(); }
      else if (eraserAt) { eraserAt = null; renderLive(); }
      return;
    }

    if (action.kind === 'stroke') {
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const ev of events.length ? events : [e]) {
        const at = toPage(ev);
        if (!action.straight) preview.pts.push([at[0], at[1], pressureOf(ev)]);
      }
      if (action.straight) preview.pts = straightStroke(preview.pts, x, y);
      else if (Math.hypot(x - action.hold.x, y - action.hold.y) * px() > 5) holdForStraight(x, y); // moving: wait for the next rest
      renderLive();
    } else if (action.kind === 'shape') {
      action.lx = x; action.ly = y; action.shift = e.shiftKey;
      const far = Math.hypot(x - action.hold.x, y - action.hold.y) * px(); // screen pixels from where it last rested
      if (far > (action.snap ? 14 : 4)) { action.snap = false; holdForSnap(x, y); } // moving: free again, and wait for the next rest
      shapeEnd();
    } else if (action.kind === 'erase') {
      eraserAt = [x, y];
      eraseAt(x, y);
    } else if (action.kind === 'move') {
      moveItem(selected, x - action.lastX, y - action.lastY);
      action.lastX = x;
      action.lastY = y;
      renderBase();
    } else if (action.kind === 'rotate') {
      // How far round from the press, clicking into 15° steps (always with Shift): of the item's own angle for one
      // item, of the turn itself for a group or several.
      let turn = ((Math.atan2(y - action.cy, x - action.cx) - action.a0) * 180) / Math.PI;
      const base = action.rot0;
      const near = Math.round((base + turn) / 15) * 15;
      if (e.shiftKey || Math.abs(base + turn - near) < 4) turn = near - base;
      turnItem(selected, turn - (action.applied || 0), action.cx, action.cy);
      action.applied = turn;
      renderBase();
    } else if (action.kind === 'marquee') {
      action.x1 = x;
      action.y1 = y;
      renderLive();
    } else if (action.kind === 'swing') {
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const ev of events.length ? events.slice(0, -1) : []) { // (round the needle fast: every point counts)
        const [ex, ey] = toPage(ev), d = Math.atan2(ey - selected.y1, ex - selected.x1) - action.last;
        action.last += d - Math.round(d / (Math.PI * 2)) * Math.PI * 2;
        action.now += d - Math.round(d / (Math.PI * 2)) * Math.PI * 2;
      }
      swingCompass(x, y);
    } else if (action.kind === 'open') {
      openCompass(x, y);
    } else if (action.kind === 'scale') {
      scaleSelected(action, x, y, e.shiftKey);
      renderBase();
    }
  }

  function endAction(e) {
    if (!action) return;
    if (action.kind === 'laser') {
      laserAt([], false); // let go: the laser goes away (its trail fades)
      action = null;
      return;
    }
    if (action.kind === 'stroke' || action.kind === 'shape') {
      const item = preview;
      preview = null;
      clearTimeout(action.timer);
      if (action.kind === 'shape') delete item.tag; // the tag is only for drawing
      const tiny = item.type === 'shape' && Math.hypot(item.x2 - item.x1, item.y2 - item.y1) < 4;
      if (tiny && toggleSection(item.x1, item.y1)) { action = null; renderBase(); return; }
      if (!tiny) {
        pushUndo();
        page().items.push(item);
        const b = bounds(item);
        growFor(b.y + b.h);
        if (item.shape === 'compass') { action = null; setTool('select'); select(item); } // ready to swing
      }
      renderBase();
    } else if (action.kind === 'erase') {
      if (action.changed) {
        undoStack.push(action.before);
        redoStack.length = 0;
        reportState();
      }
      eraserAt = null;
      renderLive();
    } else if (action.kind === 'swing' || action.kind === 'open') {
      const arc = preview, a = action;
      preview = null;
      action = null;
      if (a.kind === 'swing' && !arc) undoStack.pop(); // a tap: nothing drawn, no Undo step
      if (arc) { // under the compass
        const items = page().items, at = items.indexOf(selected);
        items.splice(at < 0 ? items.length : at, 0, arc);
        const b = bounds(arc);
        growFor(b.y + b.h);
      }
      noteMoved();
      renderBase();
    } else if (action.kind === 'marquee') {
      const a = action;
      action = null;
      finishMarquee(a);
      renderBase();
    } else if (action.kind === 'move' && action.one && Math.hypot(action.lastX - action.x0, action.lastY - action.y0) < 3 / px()) {
      const one = action.one;
      action = null;
      undoStack.pop(); // nothing moved: no Undo step
      select(one);
      renderBase();
    } else if ((action.kind === 'move' || action.kind === 'rotate' || action.kind === 'scale') && selected) {
      noteMoved();
      if (action.kind === 'move' && Math.hypot(action.lastX - action.x0, action.lastY - action.y0) < 0.5 / px()) undoStack.pop(); // a tap: nothing moved, no Undo step
      if (!selected.rot) delete selected.rot;
      action = null; // so the bar over the selection comes back
      const b = bounds(selected);
      growFor(b.y + b.h);
      renderBase();
    }
    action = null;
  }

  // PadLink Go uses the same saved finger choice as its Control the PC screen. On an iPad, the default is
  // Tap and scroll: Pencil draws, one finger moves the page, and two fingers pan/pinch. Phones default to acting
  // like the Pencil because they do not have one. This also gives Go the whiteboard's Undo/Redo finger gestures.
  const goTouches = new Map();
  const goIgnoredTouches = new Set();
  const GO_TOUCH_SLOP = 10;
  const GO_TOUCH_TAP_MS = 500;
  const GO_INK_TOOLS = new Set(['pen', 'highlighter', 'eraser', ...SHAPES]);
  let goGesture = null;
  let goLastPenAt = -Infinity;
  let sendingGoPen = false;

  function goFingerMode() {
    const phone = /iPhone|iPod/.test(navigator.userAgent) || (/Android/.test(navigator.userAgent) && /Mobile/.test(navigator.userAgent));
    const fallback = phone ? 'pencil' : 'touch';
    try {
      const s = JSON.parse(localStorage.getItem('padlink.settings') || '{}');
      return s.fingersChosen && ['touch', 'pencil', 'off'].includes(s.fingers) ? s.fingers : fallback;
    } catch { return fallback; }
  }

  const goCentroid = () => {
    let x = 0, y = 0;
    for (const p of goTouches.values()) { x += p.x; y += p.y; }
    return [x / goTouches.size, y / goTouches.size];
  };
  const goSpread = () => {
    const [a, b] = [...goTouches.values()];
    return a && b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 1;
  };
  function goPenEvent(type, p, pointerId) {
    sendingGoPen = true;
    try {
      live.dispatchEvent(new PointerEvent(type, {
        pointerId: pointerId + 100000,
        pointerType: 'pen',
        isPrimary: true,
        bubbles: true,
        cancelable: true,
        clientX: p.x,
        clientY: p.y,
        pressure: type === 'pointerup' || type === 'pointercancel' ? 0 : 0.5,
        button: 0,
        buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
      }));
    } finally { sendingGoPen = false; }
  }
  function cancelGoTouches() {
    if (goGesture?.penStarted) goPenEvent('pointercancel', goGesture.last, goGesture.id);
    for (const id of goTouches.keys()) goIgnoredTouches.add(id);
    goTouches.clear();
    goGesture = null;
  }
  function goTouchDown(e) {
    e.preventDefault();
    try { live.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    const mode = goFingerMode();
    if (mode === 'off' || performance.now() - goLastPenAt < 600) { goIgnoredTouches.add(e.pointerId); return; }
    const p = { x: e.clientX, y: e.clientY };
    goTouches.set(e.pointerId, p);
    if (goTouches.size === 1) {
      // With Select, a finger that starts on what's selected (or its handles) moves, resizes or turns it, as the
      // Pencil would; anywhere else it moves the page.
      const grab = mode === 'touch' && tool === 'select' && onSelection(...toPage(e));
      goGesture = { kind: 'one', mode: grab ? 'pencil' : mode, id: e.pointerId, start: p, last: p, at: performance.now(), moved: 0, penStarted: false };
    } else if (goTouches.size === 2 && goGesture) {
      if (goGesture.penStarted) goPenEvent('pointerup', goGesture.last, goGesture.id);
      const [x, y] = goCentroid();
      goGesture.kind = 'two';
      goGesture.start = { x, y };
      goGesture.lastCenter = [x, y];
      goGesture.originCenter = [x, y];
      goGesture.lastSpread = goSpread();
      goGesture.originSpread = goGesture.lastSpread;
      goGesture.moved = 0;
    } else if (goTouches.size === 3 && goGesture) {
      const [x, y] = goCentroid();
      goGesture.kind = 'three';
      goGesture.start = { x, y };
      goGesture.moved = 0;
    } else {
      cancelGoTouches(); // a resting hand
    }
  }
  /** Is the page point (x, y) on the selection's box, its handles or its turn knob? */
  function onSelection(x, y) {
    if (!selected) return false;
    const h = selHandles(selected);
    const [lx, ly] = frameLocal(h.fr, x, y);
    const r = (HANDLE * 0.9) / px();
    const [x0, y0, x1, y1] = h.box;
    return (lx >= x0 - r && lx <= x1 + r && ly >= y0 - r && ly <= y1 + r) || Math.hypot(lx - h.knob[0], ly - h.knob[1]) <= r * 1.4;
  }
  function goTouchMove(e) {
    if (!goTouches.has(e.pointerId) || !goGesture) return;
    e.preventDefault();
    const p = { x: e.clientX, y: e.clientY };
    goTouches.set(e.pointerId, p);
    if (goGesture.kind === 'one') {
      const d = Math.hypot(p.x - goGesture.start.x, p.y - goGesture.start.y);
      goGesture.moved = Math.max(goGesture.moved, d);
      if (goGesture.mode === 'pencil') {
        if (!goGesture.penStarted && d > 8) {
          goGesture.penStarted = true;
          goPenEvent('pointerdown', goGesture.start, goGesture.id);
        }
        if (goGesture.penStarted) goPenEvent('pointermove', p, goGesture.id);
      } else if (d > GO_TOUCH_SLOP) {
        panBy(-(p.x - goGesture.last.x) / px(), -(p.y - goGesture.last.y) / px());
      }
      goGesture.last = p;
      return;
    }
    if (goGesture.kind === 'two' && goTouches.size === 2) {
      const [x, y] = goCentroid();
      const d = goSpread();
      const dx = x - goGesture.lastCenter[0], dy = y - goGesture.lastCenter[1];
      goGesture.moved = Math.max(goGesture.moved, Math.hypot(x - goGesture.originCenter[0], y - goGesture.originCenter[1]), Math.abs(d - goGesture.originSpread));
      if (Math.abs(d / goGesture.lastSpread - 1) > 0.002) zoomAt(x, y, d / goGesture.lastSpread);
      panBy(-dx / px(), -dy / px());
      goGesture.lastCenter = [x, y];
      goGesture.lastSpread = d;
    } else if (goGesture.kind === 'three') {
      const [x, y] = goCentroid();
      goGesture.moved = Math.max(goGesture.moved, Math.hypot(x - goGesture.start.x, y - goGesture.start.y));
    }
  }
  function goTouchEnd(e) {
    if (goIgnoredTouches.delete(e.pointerId)) return;
    if (!goTouches.has(e.pointerId)) return;
    e.preventDefault();
    const p = { x: e.clientX, y: e.clientY };
    goTouches.delete(e.pointerId);
    if (!goGesture) return;
    if (goGesture.kind === 'one' && goGesture.id === e.pointerId) {
      if (goGesture.penStarted) goPenEvent(e.type === 'pointercancel' ? 'pointercancel' : 'pointerup', p, goGesture.id);
      else if (e.type !== 'pointercancel' && goGesture.moved <= GO_TOUCH_SLOP && performance.now() - goGesture.at < GO_TOUCH_TAP_MS) {
        if (goGesture.mode === 'pencil' || !GO_INK_TOOLS.has(tool)) {
          goPenEvent('pointerdown', goGesture.start, goGesture.id);
          goPenEvent('pointerup', goGesture.start, goGesture.id);
        }
      }
      goGesture = null;
      return;
    }
    if (goTouches.size) return; // finish a two/three-finger gesture after every finger lifts
    if (e.type !== 'pointercancel' && goGesture.moved <= GO_TOUCH_SLOP && performance.now() - goGesture.at < GO_TOUCH_TAP_MS) {
      if (goGesture.kind === 'two') undo();
      else if (goGesture.kind === 'three') redo();
    }
    goGesture = null;
  }

  // Touch screens (an interactive panel on the PC, a touch Chromebook): one finger draws as before, and two fingers
  // move the page (a tall page scrolls) and pinch to zoom. The first finger's line, started a moment before the second
  // landed, is taken back. Until every finger lifts, it stays a move.
  const fingers = new Map(); // touch pointers down on the board: id -> { x, y }
  let fingerPan = null;      // { center, spread } while two fingers move the page
  const fingerCenter = () => {
    let x = 0, y = 0;
    for (const p of fingers.values()) { x += p.x; y += p.y; }
    return [x / fingers.size, y / fingers.size];
  };
  const fingerSpread = () => {
    const [a, b] = [...fingers.values()];
    return a && b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 1;
  };
  /** The first finger's drawing, dropped (or, for what can't be dropped, finished): the second finger moves the page. */
  function dropFingerAction() {
    if (!action) return;
    const k = action.kind;
    if (k === 'stroke' || k === 'shape' || k === 'marquee') { clearTimeout(action.timer); preview = null; action = null; renderLive(); }
    else if (k === 'laser') { action = null; laserAt([], false); }
    else endAction(); // erasing or moving something: kept, as it is
  }
  /** A touch on the board: true when it's part of a two-finger move (so it doesn't draw). */
  function fingerDown(e) {
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingerPan) return true;
    if (fingers.size < 2) return false;
    e.preventDefault();
    dropFingerAction();
    fingerPan = { center: fingerCenter(), spread: fingerSpread() };
    return true;
  }
  function fingerMove(e) {
    if (!fingers.has(e.pointerId)) return false;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!fingerPan) return false;
    e.preventDefault();
    if (fingers.size >= 2) {
      const [x, y] = fingerCenter(), d = fingerSpread();
      if (Math.abs(d / fingerPan.spread - 1) > 0.002) zoomAt(x, y, d / fingerPan.spread);
      panBy(-(x - fingerPan.center[0]) / px(), -(y - fingerPan.center[1]) / px());
      fingerPan = { center: [x, y], spread: d };
    }
    return true;
  }
  function fingerUp(e) {
    if (!fingers.delete(e.pointerId)) return false;
    if (!fingerPan) return false;
    if (fingers.size === 0) fingerPan = null;
    else fingerPan = { center: fingerCenter(), spread: fingerSpread() }; // one finger left: no jump when another lands
    return true;
  }

  // The hand: drag to move around a zoomed-in or tall page, without drawing. On the PC, holding Space does the same
  // with any tool (let go of Space: back to that tool).
  let handDrag = null, spaceHand = false;
  const handOn = () => tool === 'hand' || spaceHand || pollLook;
  function handDown(e) {
    if (!handOn() || (e.button !== 0 && e.pointerType === 'mouse')) return false;
    e.preventDefault();
    try { live.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    handDrag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    document.body.classList.add('panning');
    return true;
  }
  function handMove(e) {
    if (!handDrag || e.pointerId !== handDrag.id) return false;
    const r = live.getBoundingClientRect();
    panBy(-(e.clientX - handDrag.x) / (r.width || 1) * W / view.z, -(e.clientY - handDrag.y) / (r.height || 1) * H / view.z);
    handDrag.x = e.clientX;
    handDrag.y = e.clientY;
    return true;
  }
  function handUp(e) {
    if (!handDrag || e.pointerId !== handDrag.id) return false;
    handDrag = null;
    document.body.classList.remove('panning');
    return true;
  }
  const typingNow = (e) => editing || /^(input|textarea|select)$/i.test(e.target?.tagName || '') || e.target?.isContentEditable;
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || spaceHand || typingNow(e) || student) return;
    spaceHand = true;
    document.body.classList.add('space-hand');
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    if (e.code !== 'Space' || !spaceHand) return;
    spaceHand = false;
    document.body.classList.remove('space-hand');
  });
  window.addEventListener('blur', () => { spaceHand = false; document.body.classList.remove('space-hand'); });

  live.addEventListener('pointerdown', (e) => {
    if (go && e.pointerType === 'touch') { goTouchDown(e); return; }
    if (go && e.pointerType === 'pen' && !sendingGoPen) { goLastPenAt = performance.now(); cancelGoTouches(); }
    if (e.pointerType === 'touch' && fingerDown(e)) return;
    if (handDown(e)) return;
    boardPointerDown(e);
  });
  live.addEventListener('pointermove', (e) => {
    if (go && e.pointerType === 'touch') { goTouchMove(e); return; }
    if (e.pointerType === 'touch' && fingerMove(e)) return;
    if (handMove(e)) return;
    boardPointerMove(e);
  });
  live.addEventListener('pointerup', (e) => {
    if (go && e.pointerType === 'touch') { goTouchEnd(e); return; }
    if (e.pointerType === 'touch' && fingerUp(e)) return;
    if (handUp(e)) return;
    endAction(e);
  });
  // While writing, the color column fades so the ink under it shows.
  live.addEventListener('pointerdown', () => document.body.classList.add('inking'));
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => document.body.classList.remove('inking'));
  live.addEventListener('dblclick', (e) => e.preventDefault()); // (a double-click is counted in boardPointerDown)
  live.addEventListener('pointercancel', (e) => {
    if (go && e.pointerType === 'touch') { goTouchEnd(e); return; }
    if (e.pointerType === 'touch' && fingerUp(e)) return;
    if (handUp(e)) return;
    endAction(e);
  });
  live.addEventListener('pointerleave', () => {
    if (!action && eraserAt) { eraserAt = null; renderLive(); }
    if (tool === 'laser' && !action) laserAt([], false);
  });

  /** Shade or clear the section of the topmost fraction circle or bar at (x, y). Returns whether there was one. */
  function toggleSection(x, y) {
    const items = page().items;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.type !== 'shape') continue;
      const k = sectionAt(it, ...toLocal(it, x, y));
      if (k < 0) continue;
      pushUndo();
      const copy = structuredClone(it); // undo keeps the original
      copy.shaded = copy.shaded?.includes(k) ? copy.shaded.filter((j) => j !== k) : [...(copy.shaded || []), k];
      items[i] = copy;
      return true;
    }
    return false;
  }

  /** Shift: lines snap to 45°, rectangles/ellipses become squares/circles. Snap (holding still): lines to 15°
   *  steps, and triangles get even sides. */
  function constrain(s, x, y, step = 45) {
    const dx = x - s.x1, dy = y - s.y1;
    if (LINE_SHAPES.has(s.shape)) {
      const st = (step * Math.PI) / 180;
      const angle = Math.round(Math.atan2(dy, dx) / st) * st;
      const len = Math.hypot(dx, dy);
      return [s.x1 + len * Math.cos(angle), s.y1 + len * Math.sin(angle)];
    }
    if (s.shape === 'ruler') { // always the same thickness, lying along the longer way it was dragged
      const T = PadEngine.RULER_T;
      return Math.abs(dx) >= Math.abs(dy) ? [x, s.y1 + Math.sign(dy || 1) * T] : [s.x1 + Math.sign(dx || 1) * T, y];
    }
    if (s.shape === 'protractor') { // always twice as wide as it's tall
      const w = Math.max(Math.abs(dx), Math.abs(dy) * 2);
      return [s.x1 + Math.sign(dx || 1) * w, s.y1 + Math.sign(dy || 1) * w / 2];
    }
    if (s.shape === 'triangle' && step !== 45) { // even sides: 0.866 as tall as it's wide
      const w = Math.max(Math.abs(dx), Math.abs(dy) / 0.866);
      return [s.x1 + Math.sign(dx || 1) * w, s.y1 + Math.sign(dy || 1) * w * 0.866];
    }
    const d = Math.max(Math.abs(dx), Math.abs(dy));
    return [s.x1 + Math.sign(dx || 1) * d, s.y1 + Math.sign(dy || 1) * d];
  }

  // ---------- Snap: hold the Pencil, pen or mouse still for half a second while drawing a shape ----------
  // A line then locks to the nearest 15°; a rectangle becomes a square, an ellipse a circle, a triangle gets even
  // sides. A tag by the end says so (a line's shows its angle all the time). Moving on lets go. Free otherwise.
  // From the iPad too: its Pencil reaches this as a touch on the page (padPointer), and the preview with its tag
  // goes back to it.
  const LINE_SHAPES = new Set(['line', 'arrow', 'darrow']);
  const SNAP_NAMES = { rect: 'Square', rrect: 'Square', ellipse: 'Circle', triangle: 'Even sides', rtriangle: 'Even sides', cube: 'Even sides' };
  const SNAP_MS = 500;
  function holdForSnap(x, y) {
    if (action?.kind !== 'shape') return;
    action.hold = { x, y };
    clearTimeout(action.timer);
    const shape = preview?.shape;
    if (!LINE_SHAPES.has(shape) && !SNAP_NAMES[shape]) return; // nothing to snap to
    const a = action;
    a.timer = setTimeout(() => {
      if (action !== a || !preview || Math.hypot(preview.x2 - preview.x1, preview.y2 - preview.y1) < 10) return;
      a.snap = true;
      shapeEnd();
    }, SNAP_MS);
  }
  /** A pen or highlighter line held still at its end: nearly straight, it snaps straight (engine.js: nearlyStraight). */
  function holdForStraight(x, y) {
    if (action?.kind !== 'stroke') return;
    const a = action;
    a.hold = { x, y };
    clearTimeout(a.timer);
    a.timer = setTimeout(() => {
      if (action !== a || !preview || a.straight || !PadEngine.nearlyStraight(preview.pts, preview.tool, px())) return;
      a.straight = true;
      const [lx, ly] = preview.pts[preview.pts.length - 1];
      preview.pts = straightStroke(preview.pts, lx, ly);
      renderLive();
    }, PadEngine.STRAIGHT_MS);
  }
  const straightStroke = (pts, x, y) => PadEngine.straightPoints(pts[0][0], pts[0][1], x, y, pts[pts.length >> 1][2] ?? 0.5);

  /** Where the end being dragged goes (free, snapped, or with Shift), and the tag that goes with it. */
  function shapeEnd() {
    const a = action, p = preview;
    if (!p || a?.kind !== 'shape') return;
    let x2 = a.lx, y2 = a.ly;
    if (p.shape === 'compass') { // from the needle out to the pencil, opening in even steps
      const at = Math.atan2(y2 - p.y1, x2 - p.x1), r = Math.hypot(x2 - p.x1, y2 - p.y1) < 4 ? 0 : PadEngine.compassRadius(Math.hypot(x2 - p.x1, y2 - p.y1), p.units);
      p.x2 = p.x1 + r * Math.cos(at);
      p.y2 = p.y1 + r * Math.sin(at);
      renderLive();
      return;
    }
    if (a.shift || SQUARE_SHAPES.has(p.shape) || p.shape === 'ruler') [x2, y2] = constrain(p, x2, y2);
    else if (a.snap) [x2, y2] = constrain(p, x2, y2, 15);
    if (p.shape === 'numline') y2 = p.y1; // number lines lie flat
    p.x2 = x2;
    p.y2 = y2;
    const snapped = a.snap || !!a.shift;
    if (LINE_SHAPES.has(p.shape) && Math.hypot(x2 - p.x1, y2 - p.y1) > 6) {
      let deg = Math.round((-Math.atan2(y2 - p.y1, x2 - p.x1) * 180) / Math.PI); // as on a protractor: 0° flat, 90° up
      deg = ((deg % 180) + 180) % 180;
      p.tag = { t: `${deg}°`, on: snapped };
    } else if (snapped && SNAP_NAMES[p.shape]) p.tag = { t: SNAP_NAMES[p.shape], on: true };
    else delete p.tag;
    renderLive();
  }

  function eraseAt(x, y) { eraseWith(x, y, SIZES.eraser[settings.eraser.size] / 2, action); }

  /**
   * A pen or highlighter stroke with the part within r of (x, y) rubbed out: the pieces left on either side (a turned
   * stroke's pieces keep their place, without the turn), or null if the eraser doesn't touch it.
   */
  function rubOut(it, x, y, r) {
    const pts = it.rot ? it.pts.map(([px, py, p]) => [...toPageFrom(it, px, py), p]) : it.pts;
    const reach = r + (it.size || 4) / 2;
    const lerp = (q, p, t) => [q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t, (q[2] ?? 0.5) + ((p[2] ?? 0.5) - (q[2] ?? 0.5)) * t];
    // The line's own points stay as they are (so the pieces look exactly like the line did); new points only where
    // the eraser's circle cuts a segment.
    const inside = (p) => Math.hypot(p[0] - x, p[1] - y) <= reach;
    let touched = inside(pts[0]);
    let run = touched ? [] : [pts[0]];
    const runs = [];
    for (let k = 1; k < pts.length; k++) {
      const q = pts[k - 1], p = pts[k];
      const dx = p[0] - q[0], dy = p[1] - q[1], fx = q[0] - x, fy = q[1] - y;
      const a = dx * dx + dy * dy, b = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - reach * reach;
      const disc = b * b - 4 * a * c;
      let t1 = 1, t2 = 0;
      if (a > 0 && disc > 0) { const sq = Math.sqrt(disc); t1 = (-b - sq) / (2 * a); t2 = (-b + sq) / (2 * a); }
      if (t2 <= 0 || t1 >= 1 || t1 >= t2) { // this piece of the line misses the eraser
        if (!inside(p)) run.push(p);
        continue;
      }
      touched = true;
      if (t1 > 0) run.push(lerp(q, p, t1)); // up to where the eraser starts
      if (run.length) runs.push(run);
      run = t2 < 1 ? [lerp(q, p, t2), p] : []; // from where it ends
    }
    if (!touched) return null;
    if (run.length) runs.push(run);
    const base = { ...it };
    delete base.rot;
    // Where the eraser cut, the line keeps its full width (no pen-lift taper): cut0 at a piece's start, cut1 at its end
    return runs.filter((r2) => r2.length >= 2).map((r2) => {
      const piece = { ...base, pts: r2 };
      if (r2[0] !== pts[0]) piece.cut0 = 1;
      if (r2[r2.length - 1] !== pts[pts.length - 1]) piece.cut1 = 1;
      return piece;
    });
  }

  /** The eraser at (x, y), within r: Partial rubs out just the part of the pen or highlighter it passes over, Whole
   * stroke removes those strokes, Object removes anything it touches (shapes, text, notes, pictures, groups too).
   * Never the teacher's marks. `state.changed` notes that something went (for Undo). */
  function eraseWith(x, y, r, state) {
    const items = page().items;
    const mode = settings.eraser.mode || 'partial';
    let changed = false;
    const erase = (list) => list.flatMap((i) => {
      if (locked(i) || isLocked(i) || movable(i)) return [i]; // the teacher's marks or cards, or locked
      if (mode !== 'object' && i.type !== 'stroke') return [i]; // pen and highlighter only
      if (!hits(i, x, y, r)) return [i];
      if (mode === 'partial' && i.type === 'stroke') {
        const left = rubOut(i, x, y, r);
        if (!left) return [i];
        changed = true;
        return left;
      }
      changed = true;
      return [];
    });
    const keep = erase(items);
    if (changed) {
      page().items = keep;
      state.changed = true;
      renderBase();
    } else {
      renderLive();
    }
  }

  /**
   * What a tap at (x, y) selects: the topmost thing within <tol> of it; else the topmost unfilled shape it's inside (a
   * hollow circle is hard to catch by its thin outline); else something locked there (selected only to show Unlock).
   */
  function hitAt(x, y, tol) {
    const items = page().items;
    let lockedHit = null;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (locked(it) || !hits(it, x, y, tol)) continue;
      if (!isLocked(it)) return it;
      lockedHit ||= it;
    }
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.type !== 'shape' || !FILL_SHAPES.has(it.shape) || locked(it) || isLocked(it)) continue; // (a card a student can move: grabbed inside too)
      const [lx, ly] = toLocal(it, x, y);
      if (insideOutline(it, lx, ly)) return it;
    }
    return lockedHit;
  }

  // ---- the compass ----
  // Selected: the ring round its pencil swings it about the needle and draws, in the pen's look; the grip on the pencil
  // opens and closes it (and points it another way) without drawing; anywhere else on it moves it.
  function startCompass(x, y, e) {
    const c = PadEngine.compassParts(selected);
    const reach = (e && (e.pointerId === PAD_POINTER || e.pointerType === 'touch') ? 34 : 22) / px();
    const toTip = Math.hypot(x - c.tip[0], y - c.tip[1]), toGrip = Math.hypot(x - c.grip[0], y - c.grip[1]);
    if (Math.min(toTip, toGrip) > reach) return false;
    pushUndo();
    replaceSelected();
    if (toTip <= toGrip) action = { kind: 'swing', r: c.r, a0: Math.atan2(selected.y2 - selected.y1, selected.x2 - selected.x1), last: Math.atan2(y - selected.y1, x - selected.x1), now: 0, from: 0, to: 0 };
    else action = { kind: 'open', dx: selected.x2 - x, dy: selected.y2 - y, x0: x, y0: y };
    return true;
  }
  function swingCompass(x, y) {
    const a = action, s = selected, at = Math.atan2(y - s.y1, x - s.x1), turn = Math.PI * 2;
    if (Math.hypot(x - s.x1, y - s.y1) * px() < 8) return; // over the needle: no telling which way
    let d = at - a.last;
    d -= Math.round(d / turn) * turn;
    a.last = at;
    a.now += d;
    a.from = Math.max(Math.min(a.from, a.now), a.to - turn); // a whole turn at most
    a.to = Math.min(Math.max(a.to, a.now), a.from + turn);
    s.x2 = s.x1 + a.r * Math.cos(a.a0 + a.now);
    s.y2 = s.y1 + a.r * Math.sin(a.a0 + a.now);
    const pen = settings.pen, whole = a.to - a.from > turn * 0.97; // nearly round: it closes
    preview = (a.to - a.from) * a.r * px() < 3 ? null : { type: 'stroke', tool: 'pen', medium: pen.medium, color: pen.color, size: SIZES[pen.medium || 'pen'][pen.size],
      pts: PadEngine.compassArc(s.x1, s.y1, a.r, a.a0 + a.from, a.a0 + (whole ? a.from + turn : a.to)), ...(whole ? { cut0: 1, cut1: 1 } : {}) };
    renderBase();
  }
  function openCompass(x, y) {
    const a = action, s = selected, ex = x + a.dx - s.x1, ey = y + a.dy - s.y1;
    const r = PadEngine.compassRadius(Math.hypot(ex, ey), s.units), at = Math.atan2(ey, ex);
    s.x2 = s.x1 + r * Math.cos(at);
    s.y2 = s.y1 + r * Math.sin(at);
    renderBase();
  }

  function startSelect(x, y, e) {
    const adding = !!e && (e.ctrlKey || e.shiftKey || e.metaKey) || addMode;
    // A finger (or the iPad, whose screen is smaller than the board's) gets a wider reach than the mouse.
    const tol = e && (e.pointerId === PAD_POINTER || e.pointerType === 'touch') ? 24 : 10;
    if (selected && !isLocked(selected)) { // its handles work with Shift too (Shift + corner: a square)
      const h = selHandles(selected);
      const [lx, ly] = frameLocal(h.fr, x, y);
      if (selected.shape === 'compass') { if (!adding && startCompass(x, y, e)) return; } else {
      const r = (HANDLE * 0.9) / px();
      // The round handle on top: turn it (about the middle of its box).
      if (Math.hypot(lx - h.knob[0], ly - h.knob[1]) <= r * 1.4) {
        pushUndo();
        replaceSelected();
        const { cx, cy } = h.fr;
        action = { kind: 'rotate', cx, cy, a0: Math.atan2(y - cy, x - cx), rot0: h.fr.rot };
        return;
      }
      // A corner: resize it, the opposite corner staying where it is.
      const ci = h.corners.findIndex(([hx, hy]) => Math.abs(lx - hx) <= r && Math.abs(ly - hy) <= r);
      if (ci >= 0) {
        pushUndo();
        replaceSelected();
        if (selected.type === 'group') { // a group or several: evenly, along its (turned) box
          const b = h.fr.box, gc = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
          action = { kind: 'scale', group: true, start: structuredClone(selected), fr: h.fr, anchor: gc[(ci + 2) % 4], corner: gc[ci], from: [lx, ly] };
          return;
        }
        // Measured on the item itself (not its handles), so the opposite edge stays exactly where it is.
        const g = geoBox(selected);
        const gc = [[g.x, g.y], [g.x + g.w, g.y], [g.x + g.w, g.y + g.h], [g.x, g.y + g.h]];
        action = { kind: 'scale', start: structuredClone(selected), anchor: gc[(ci + 2) % 4], corner: gc[ci], from: [lx, ly], center: centerOf(selected) };
        return;
      }
      // An edge middle changes just that dimension. Corners above keep the established proportional behaviour for
      // pictures, text, regular shapes and groups; these handles make width and height independently adjustable.
      const ei = h.edges.findIndex((e) => e && Math.abs(lx - e[0]) <= r && Math.abs(ly - e[1]) <= r);
      if (ei >= 0) {
        pushUndo();
        replaceSelected();
        const axis = ei % 2 ? 'x' : 'y';
        if (selected.type === 'group') {
          const b = h.fr.box;
          const ge = [[b.x + b.w / 2, b.y], [b.x + b.w, b.y + b.h / 2], [b.x + b.w / 2, b.y + b.h], [b.x, b.y + b.h / 2]];
          action = { kind: 'scale', group: true, axis, start: structuredClone(selected), fr: h.fr, anchor: ge[(ei + 2) % 4], corner: ge[ei], from: [lx, ly] };
          return;
        }
        const g = geoBox(selected);
        const ge = [[g.x + g.w / 2, g.y], [g.x + g.w, g.y + g.h / 2], [g.x + g.w / 2, g.y + g.h], [g.x, g.y + g.h / 2]];
        action = { kind: 'scale', axis, start: structuredClone(selected), anchor: ge[(ei + 2) % 4], corner: ge[ei], from: [lx, ly], center: centerOf(selected) };
        return;
      }
      }
      // Anywhere inside the selection's box: move it (thin lines are hard to grab exactly). Several selected: a tap
      // (no drag) on one of them selects just that one.
      const [x0, y0, x1, y1] = h.box;
      if (!adding && selected.shape !== 'compass' && lx >= x0 && lx <= x1 && ly >= y0 && ly <= y1) {
        const one = selected.temp ? [...selected.items].reverse().find((it) => hits(it, x, y, 10)) : null;
        pushUndo();
        replaceSelected();
        action = { kind: 'move', lastX: x, lastY: y, x0: x, y0: y, one: one ? selected.items[selected.items.length - 1 - [...selected.items].reverse().findIndex((it) => hits(it, x, y, 10))] : null };
        return;
      }
    }
    // Topmost item under the pointer (a group: the whole group)
    const hit = hitAt(x, y, tol);
    if (adding) { // add it to the selection, or take it out (never something locked)
      if (hit && !isLocked(hit)) {
        const now = selectedItems();
        selectMany(now.includes(hit) ? now.filter((i) => i !== hit) : [...now, hit]);
        renderBase(); // and tell the pad
      } else action = { kind: 'marquee', x0: x, y0: y, x1: x, y1: y, add: true };
      return;
    }
    select(hit);
    if (hit && !isLocked(hit)) {
      pushUndo();
      replaceSelected();
      action = { kind: 'move', lastX: x, lastY: y, x0: x, y0: y };
    } else action = { kind: 'marquee', x0: x, y0: y, x1: x, y1: y, add: false }; // drag a box to select several (locked: it stays put)
  }

  /** The selection box let go: everything mostly inside it (its middle is inside) is selected. */
  function finishMarquee(a) {
    const x0 = Math.min(a.x0, a.x1), x1 = Math.max(a.x0, a.x1), y0 = Math.min(a.y0, a.y1), y1 = Math.max(a.y0, a.y1);
    if (x1 - x0 < 6 / px() && y1 - y0 < 6 / px()) { if (!a.add) wallTap(a.x0, a.y0); return; } // just a tap (on a class wall's note: it opens big)
    const inside = page().items.filter((it) => {
      if (locked(it) || isLocked(it)) return false;
      const b = extentOf([it]);
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1;
    });
    const now = a.add ? selectedItems() : [];
    selectMany([...now, ...inside.filter((i) => !now.includes(i))]);
  }

  /** Swap the selected item for a copy, so the undo snapshot keeps the original untouched. */
  function replaceSelected() {
    const items = page().items;
    if (selected?.temp) { // each of several
      selected.items = selected.items.map((it) => { const copy = structuredClone(it); items[items.indexOf(it)] = copy; return copy; });
      return;
    }
    const i = items.indexOf(selected);
    const copy = structuredClone(selected);
    items[i] = copy;
    selected = copy;
  }

  function moveItem(item, dx, dy) {
    if (item.type === 'group') { for (const c of item.items) moveItem(c, dx, dy); return; }
    if (item.type === 'image' || item.type === 'text') { item.x += dx; item.y += dy; }
    else if (item.type === 'shape') { item.x1 += dx; item.x2 += dx; item.y1 += dy; item.y2 += dy; }
    else for (const p of item.pts) { p[0] += dx; p[1] += dy; }
  }

  /** The item's own box (its points, without the line's thickness or the selection's margin). */
  function geoBox(it) {
    if (it.type === 'group') return extentOf(it.items);
    if (it.type === 'shape') return box(it);
    if (it.type === 'image') return { x: it.x, y: it.y, w: it.w, h: it.h };
    if (it.type === 'text') { const b = bounds(it); return { x: it.x, y: it.y, w: it.w, h: b.h }; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of it.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  }

  /** Set <item> to <start> stretched from the point (ax, ay) by sx, sy (in the item's own frame). */
  function scaleFrom(item, start, ax, ay, sx, sy) {
    if (item.type === 'group') { item.items.forEach((c, i) => scaleFrom(c, start.items[i], ax, ay, sx, sy)); return; }
    const X = (x) => ax + (x - ax) * sx, Y = (y) => ay + (y - ay) * sy;
    if (item.type === 'shape') { item.x1 = X(start.x1); item.x2 = X(start.x2); item.y1 = Y(start.y1); item.y2 = Y(start.y2); }
    else if (item.type === 'stroke') item.pts = start.pts.map((p) => [X(p[0]), Y(p[1]), p[2]]);
    else if (item.type === 'image') { item.x = X(start.x); item.y = Y(start.y); item.w = start.w * sx; item.h = start.h * sy; }
    else if (item.type === 'text') { // bigger or smaller words, and a box to match
      item.x = X(start.x);
      item.y = Y(start.y);
      item.w = Math.max(60, start.w * sx);
      item.paras = start.paras.map((p) => ({ ...p, r: p.r.map((run) => (run.z ? { ...run, z: Math.max(8, Math.min(400, Math.round(run.z * sy * 10) / 10)) } : run)) }));
    }
  }

  /** Dragging a corner: stretch the item from the opposite corner (evenly for pictures, text, circles, regular
   *  shapes, or with Shift); a turned item keeps that corner where it was on the page. */
  function scaleSelected(a, x, y, square) {
    if (a.group) {
      const [lx, ly] = frameLocal(a.fr, x, y);
      const [ax, ay] = a.anchor;
      const dx = a.corner[0] - ax, dy = a.corner[1] - ay;
      let sx = Math.max(0.05, (dx + lx - a.from[0]) / (dx || 1));
      let sy = Math.max(0.05, (dy + ly - a.from[1]) / (dy || 1));
      if (!a.axis) sx = sy = Math.max(sx, sy);
      else if (a.axis === 'x') sy = 1;
      else sx = 1;
      const [px0, py0] = framePage(a.fr, ax, ay); // the opposite corner, on the page
      scaleFrom(selected, a.start, px0, py0, sx, sy);
      return;
    }
    const st = a.start;
    const [lx, ly] = toLocal(st, x, y);
    const [ax, ay] = a.anchor;
    const dx = a.corner[0] - ax, dy = a.corner[1] - ay;
    // The corner follows the pointer by as much as it has moved since the press.
    let sx = Math.max(0.05, (dx + lx - a.from[0]) / (dx || 1)), sy = Math.max(0.05, (dy + ly - a.from[1]) / (dy || 1));
    if (a.axis === 'x') sy = 1;
    else if (a.axis === 'y') sx = 1;
    const boxed = st.type === 'shape' && !['line', 'arrow', 'darrow', 'numline'].includes(st.shape);
    if (!a.axis && square && boxed) { // Shift: a square (graphs, rectangles, ellipses…), as when drawing
      const d = Math.max(Math.abs(dx) * sx, Math.abs(dy) * sy);
      sx = d / (Math.abs(dx) || 1);
      sy = d / (Math.abs(dy) || 1);
    } else if (!a.axis && (square || st.type === 'image' || st.type === 'text' || st.type === 'group' || (st.type === 'shape' && SQUARE_SHAPES.has(st.shape)))) {
      sx = sy = Math.max(sx, sy); // keep the proportions
    }
    if (st.type === 'shape' && st.shape === 'numline') sy = 1; // number lines lie flat
    if (st.type === 'shape' && st.shape === 'ruler') { // only longer or shorter: its scale and thickness stay
      if (Math.abs(st.x2 - st.x1) >= Math.abs(st.y2 - st.y1)) sy = 1; else sx = 1;
    }
    if (st.type === 'shape' && st.shape === 'protractor') { const k = a.axis === 'y' ? sy : a.axis === 'x' ? sx : Math.max(sx, sy); sx = sy = k; } // a true half circle
    scaleFrom(selected, st, ax, ay, sx, sy);
    if (st.rot) { // keep the fixed corner fixed on the page as the centre moves
      const before = turnPoint(ax, ay, ...a.center, st.rot);
      const after = turnPoint(ax, ay, ...centerOf(selected), st.rot);
      moveItem(selected, before[0] - after[0], before[1] - after[1]);
    }
  }

  // ---------- the bar over a selection (PC) ----------
  // Shown with the Select tool over whatever is selected, unless an iPad or iPhone is connected (it has its own
  // Select panel) or something is being dragged.
  const selBar = $('#selBar'), selPop = $('#selPop');
  function placeSelBar() {
    const show = !!selected && tool === 'select' && !action && !editing && !document.body.classList.contains('tools-away');
    selBar.hidden = !show;
    if (!show) { selPop.hidden = true; return; }
    const info = selInfo(selected);
    $('#selColorBtn').hidden = !info.canColor;
    $('#selColorLabel').textContent = selected.type === 'text' ? 'Text' : selected.type === 'stroke' ? 'Color' : selected.type === 'group' ? 'Color' : 'Border';
    $('#selColorDot').style.setProperty('--c', info.color || '#1f2328');
    $('#selFillBtn').hidden = !info.canFill;
    $('#selGroupBtn').hidden = !selected.temp; // several things: Group
    $('#selUngroupBtn').hidden = selected.type !== 'group' || !!selected.temp; // a group: Ungroup
    $('#selFillDot').style.setProperty('--c', selected.fill || '#fff');
    $('#selFillDot').classList.toggle('none', !selected.fill);
    $('#selColorBtn').classList.toggle('on', !selPop.hidden && selPop.dataset.kind === 'color');
    $('#selFillBtn').classList.toggle('on', !selPop.hidden && selPop.dataset.kind === 'fill');
    // Locked: only Unlock shows
    const isLock = isLocked(selected);
    selBar.classList.toggle('locked', isLock);
    const lockBtn = $('#selLockBtn');
    lockBtn.dataset.selop = isLock ? 'unlock' : 'lock';
    lockBtn.title = isLock ? 'Unlock: move, change and clear it again (Ctrl+L)' : 'Lock: it can’t be moved, changed, erased or cleared by the broom (Ctrl+L)';
    lockBtn.setAttribute('aria-label', isLock ? 'Unlock' : 'Lock');
    lockBtn.querySelector('use').setAttribute('href', isLock ? '#b-unlock' : '#b-lock');
    lockBtn.querySelector('span').textContent = isLock ? 'Unlock' : '';
    // On the screen: the (turned) selection's box, with its turn handle
    const h = selHandles(selected);
    const pts = [...h.corners, h.knob].map(([x, y]) => framePage(h.fr, x, y));
    const r = live.getBoundingClientRect(), k = r.width / (W / view.z);
    const xs = pts.map(([x]) => r.left + (x - view.x) * k), ys = pts.map(([, y]) => r.top + (y - view.y) * k);
    const sel = { l: Math.min(...xs), t: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) };
    const area = { l: Math.max(r.left, 0) + 6, t: Math.max(r.top, 0) + 6, r: Math.min(r.right, innerWidth) - 6, b: Math.min(r.bottom, innerHeight) - 6 };
    const spot = PadEngine.barSpot(selBar, sel, area); // the same rule as the iPad's bar
    selBar.style.left = `${spot.x}px`;
    selBar.style.top = `${spot.y}px`;
    if (!selPop.hidden) { // on the side of the bar away from the selection, so the colors don't hide what they color
      const pw = selPop.offsetWidth, ph = selPop.offsetHeight, bh = selBar.offsetHeight;
      selPop.style.left = `${Math.max(6, Math.min(innerWidth - pw - 6, spot.x))}px`;
      const up = spot.y - ph - 8, down = spot.y + bh + 8;
      const y = spot.side === 'above' ? (up >= 6 ? up : down) : (down + ph < innerHeight - 6 ? down : up);
      selPop.style.top = `${Math.max(6, Math.min(innerHeight - ph - 6, y))}px`;
    }
  }


  /** The color pop-up: swatches for the border (and its thickness), or for the fill (and None). */
  function fillSelPop() {
    if (!selected) { selPop.hidden = true; return; }
    const kind = selPop.dataset.kind, info = selInfo(selected);
    selPop.innerHTML = '';
    const title = (t) => Object.assign(document.createElement('div'), { className: 't', textContent: t });
    const row = document.createElement('div');
    row.className = 'sw';
    if (kind === 'fill') {
      selPop.append(title(selected.type === 'text' ? 'Highlight behind the text' : 'Fill'));
      const none = Object.assign(document.createElement('button'), { className: 'none' + (!selected.fill ? ' on' : ''), title: 'No fill' });
      none.setAttribute('aria-label', 'No fill');
      none.addEventListener('click', () => { editSelected('fill', 'none'); fillSelPop(); });
      row.append(none);
    } else selPop.append(title(selected.type === 'text' ? 'Text color' : selected.type === 'stroke' ? 'Color' : 'Border'));
    for (const c of kind === 'fill' ? SEL_FILLS : SEL_COLORS) {
      const b = document.createElement('button');
      b.style.background = c;
      b.title = c;
      b.classList.toggle('on', (kind === 'fill' ? selected.fill : info.color) === c);
      b.addEventListener('click', () => { editSelected(kind === 'fill' ? 'fill' : 'color', c); fillSelPop(); });
      row.append(b);
    }
    row.append(anyColor(kind === 'fill' ? 'fill' : 'color', kind === 'fill' ? selected.fill : info.color, kind === 'fill' ? SEL_FILLS : SEL_COLORS, row));
    selPop.append(row);
    if (kind === 'color' && info.canThick) {
      selPop.append(title('Thickness'));
      const th = document.createElement('div');
      th.className = 'th';
      [3, 6, 11].forEach((d, i) => {
        const b = document.createElement('button');
        b.innerHTML = `<i style="height:${d}px"></i>`;
        b.title = ['Thin', 'Medium', 'Thick'][i];
        b.classList.toggle('on', info.size === i);
        b.addEventListener('click', () => { editSelected('size', i); fillSelPop(); });
        th.append(b);
      });
      selPop.append(th);
    }
    if (kind === 'color' && info.canDash) {
      selPop.append(title('Line'));
      const row2 = document.createElement('div');
      row2.className = 'dashes';
      for (const [d, name] of [['solid', 'Solid'], ['dash', 'Dashed'], ['dot', 'Dotted']]) {
        const b = document.createElement('button');
        b.innerHTML = `<i class="ln ${d}"></i>`;
        b.title = `${name} line`;
        b.setAttribute('aria-label', `${name} line`);
        b.classList.toggle('on', info.dash === d);
        b.addEventListener('click', () => { editSelected('dash', d); fillSelPop(); });
        row2.append(b);
      }
      selPop.append(row2);
    }
    if (kind === 'fill' && info.canAlpha && info.fill !== 'none') {
      selPop.append(title('Opacity'));
      const wrap = document.createElement('div');
      wrap.className = 'alpha';
      const range = Object.assign(document.createElement('input'), { type: 'range', min: 10, max: 100, step: 5, value: info.alpha });
      range.setAttribute('aria-label', 'Fill opacity');
      const pct = Object.assign(document.createElement('b'), { textContent: `${info.alpha}%` });
      range.addEventListener('input', () => { pct.textContent = `${range.value}%`; editSelected('alpha', Number(range.value)); }); // the pop isn't rebuilt while dragging
      wrap.append(range, pct);
      selPop.append(wrap);
    }
    placeSelBar();
  }
  /** The rainbow circle after the swatches: any color at all, like the pen's. It stays open while you pick (the pop
   *  isn't rebuilt), and shows the color in its middle when it's one of your own. */
  function anyColor(op, cur, list, row) {
    const hex = /^#[0-9a-f]{6}$/i.test(cur || '');
    const any = document.createElement('label');
    any.className = 'any' + (hex && !list.includes(cur) ? ' on' : '');
    any.title = 'Any color';
    any.style.setProperty('--c', hex ? cur : '#ffffff');
    const pick = Object.assign(document.createElement('input'), { type: 'color', value: hex ? cur : list[0] });
    pick.setAttribute('aria-label', op === 'fill' ? 'Any fill color' : 'Any color');
    let timer = 0;
    const apply = () => {
      clearTimeout(timer);
      timer = 0;
      editSelected(op, pick.value);
      for (const b of row.children) b.classList.remove('on');
      any.classList.add('on');
      any.style.setProperty('--c', pick.value);
    };
    pick.addEventListener('input', () => { if (!timer) timer = setTimeout(apply, 120); });
    pick.addEventListener('change', apply);
    any.append(pick);
    return any;
  }
  for (const b of selBar.querySelectorAll('[data-selpop]')) b.addEventListener('click', () => {
    const kind = b.dataset.selpop;
    if (!selPop.hidden && selPop.dataset.kind === kind) { selPop.hidden = true; placeSelBar(); return; }
    selPop.dataset.kind = kind;
    selPop.hidden = false;
    fillSelPop();
  });
  for (const b of selBar.querySelectorAll('[data-selop]')) b.addEventListener('click', () => {
    selPop.hidden = true;
    editSelected(b.dataset.selop, b.dataset.v != null ? Number(b.dataset.v) : undefined);
  });

  // ---------- editing what's selected (the PC's bar and the pad's Select panel) ----------
  let lastTint = {}; // the last color change, so a run of them is one Undo step
  const SHAPE_NAMES = { line: 'Line', arrow: 'Arrow', darrow: 'Double arrow', numline: 'Number line', axes: 'Axes', rect: 'Rectangle', rrect: 'Rounded rectangle', ellipse: 'Ellipse', triangle: 'Triangle', rtriangle: 'Right triangle', pentagon: 'Pentagon', hexagon: 'Hexagon', polygon: 'Polygon', star: 'Star', cube: 'Cube', cylinder: 'Cylinder', bubble: 'Speech bubble', ruler: 'Ruler', protractor: 'Protractor', compass: 'Compass', fcircle: 'Fraction circle', fbar: 'Fraction bar' };

  /** What can be done to an item: its name, and whether it has a color, a fill and a thickness. */
  function selInfo(it) {
    if (it.type === 'group') { // several, or a group: what any of its pieces can do
      const infos = leaves(it).map(selInfo);
      const first = (key) => infos.find((i) => i[key]);
      const n = it.items.length;
      return {
        name: it.temp ? `${n} things` : `Group of ${n}`, sizes: first('canThick')?.sizes || null,
        color: first('canColor')?.color, fill: first('canFill')?.fill || 'none',
        dash: first('canDash')?.dash || 'solid', alpha: first('canAlpha')?.alpha ?? 100,
        canDash: infos.some((i) => i.canDash), canAlpha: infos.some((i) => i.canAlpha),
        canColor: infos.some((i) => i.canColor), canFill: infos.some((i) => i.canFill), canThick: infos.some((i) => i.canThick),
        size: first('canThick')?.size ?? null,
      };
    }
    const name = it.type === 'shape' ? SHAPE_NAMES[it.shape] || 'Shape' : it.type === 'stroke' ? (it.tool === 'highlighter' ? 'Highlighter' : 'Pen stroke') : it.type === 'text' ? 'Text' : 'Picture';
    const sizes = it.type === 'shape' ? SIZES.shape : it.type === 'stroke' ? SIZES[it.medium || it.tool] : null;
    const color = it.type === 'text' ? (it.paras?.[0]?.r?.[0]?.c || '#1f2328') : it.color;
    return {
      name, color, sizes,
      fill: it.fill || 'none',
      dash: it.dash || 'solid',
      alpha: Math.round((it.fillAlpha ?? 1) * 100),
      canDash: it.type === 'shape' && PadEngine.DASH_SHAPES.has(it.shape),
      canAlpha: it.type === 'shape' && FILL_SHAPES.has(it.shape),
      canColor: it.type !== 'image',
      canFill: it.type === 'text' || (it.type === 'shape' && FILL_SHAPES.has(it.shape)),
      canThick: !!sizes,
      size: sizes ? sizes.reduce((best, v, i) => (Math.abs(v - it.size) < Math.abs(sizes[best] - it.size) ? i : best), 0) : null,
    };
  }

  /** One change to the selection: color, fill ('none' = no fill), size (0-2), turn (degrees), scale (factor),
   *  front, back, dup or delete. Each is one step for Undo. */
  function editSelected(op, v) {
    if (op === 'addmode') { addMode = !!v; reportState(); return; }
    if (selected && !['all', 'deselect', 'turn', 'scale', 'front', 'back'].includes(op) && leaves(selected).some(movable)) {
      toast('That’s your teacher’s. You can move it, turn it and change its size.');
      return;
    }
    if (op === 'turn' || op === 'scale') noteMoved();
    if (op === 'all') { // everything on this page
      if (tool !== 'select') setTool('select');
      selectMany(page().items.filter((it) => !locked(it) && !isLocked(it)));
      renderBase();
      return;
    }
    if (op === 'lockall' || op === 'unlockall') { // everything on this page at once (Select's panel, here or on the iPad)
      const on = op === 'lockall';
      const items = page().items;
      const list = items.filter((it) => !locked(it) && !movable(it) && (on ? !it.lock : !!it.lock));
      if (!list.length) { toast(on ? 'Everything on this page is already locked.' : 'Nothing on this page is locked.'); return; }
      pushUndo();
      for (const it of list) {
        const c = structuredClone(it);
        if (on) c.lock = true; else delete c.lock;
        items[items.indexOf(it)] = c;
      }
      select(null);
      renderBase();
      const n = `${list.length} thing${list.length === 1 ? '' : 's'}`;
      toast(on ? `Locked ${n} on this page. Students can't move or change them.` : `Unlocked ${n} on this page.`);
      return;
    }
    if (!selected) return;
    if (op === 'deselect') { select(null); renderBase(); return; } // the pad's Select panel closed
    if (op === 'lock' || op === 'unlock') { // one Undo step; still selected, so Unlock is right there
      const many = selectedItems();
      pushUndo();
      const items = page().items;
      const now = many.map((it) => {
        const c = structuredClone(it);
        if (op === 'lock') c.lock = true; else delete c.lock;
        items[items.indexOf(it)] = c;
        return c;
      });
      if (op === 'lock' && now.length > 1) { select(null); toast(`Locked ${now.length} things. Tap one to unlock it.`); }
      else select(now[0]);
      renderBase();
      return;
    }
    if (isLocked(selected)) { toast('It’s locked. Tap Unlock first.'); return; }
    if (op === 'ungroup' && (selected.type !== 'group' || selected.temp)) return;
    if (op === 'group' && !selected.temp) return;
    const many = selectedItems();
    const tint = op === 'color' || op === 'fill' || op === 'alpha'; // a run of these (or a slider dragged) is one Undo step
    if ((op === 'color' || op === 'fill') && !(/^#[0-9a-f]{6}$/i.test(v) || (op === 'fill' && v === 'none'))) return;
    if (op === 'dash' && !DASHES.includes(v)) return;
    if (op === 'alpha' && !(Number.isFinite(v) && v >= 10 && v <= 100)) return;
    // Trying colors one after another (or dragging around the color picker) is one Undo step.
    if (!(tint && lastTint.op === op && lastTint.sel === selected && lastTint.n === undoStack.length && Date.now() - lastTint.t < 1500)) pushUndo();
    if (op === 'delete') {
      page().items = page().items.filter((i) => !many.includes(i));
      select(null);
      renderBase();
      return;
    }
    if (op === 'dup') {
      const copies = many.map((it) => { const c = structuredClone(it); for (const l of [c, ...leaves(c)]) if (l.id) l.id = newId(); moveItem(c, 30, 30); return c; });
      page().items.push(...copies);
      selectMany(copies);
      renderBase();
      return;
    }
    if (op === 'front' || op === 'back') {
      const rest = page().items.filter((i) => !many.includes(i));
      const moved = page().items.filter((i) => many.includes(i)); // in their order on the page
      page().items = op === 'front' ? [...rest, ...moved] : [...moved, ...rest];
      renderBase();
      return;
    }
    if (op === 'group') { // several become one: where the topmost of them was
      const items = page().items;
      const at = Math.max(...many.map((i) => items.indexOf(i)));
      const group = { type: 'group', id: newId(), items: items.filter((i) => many.includes(i)) };
      if (selected.frame) group.frame = selected.frame;
      items.splice(at, 1, group);
      page().items = items.filter((i) => !many.includes(i));
      select(group);
      renderBase();
      return;
    }
    if (op === 'ungroup') { // back into its pieces, still selected
      const items = page().items;
      const g = selected, pieces = structuredClone(g.items);
      items.splice(items.indexOf(g), 1, ...pieces);
      selectMany(pieces);
      if (selected?.temp && g.frame) selected.frame = g.frame;
      renderBase();
      return;
    }
    replaceSelected();
    const it = selected;
    const each = leaves(it);
    for (const l of each) {
      const info = selInfo(l);
      if (op === 'color' && info.canColor) {
        if (l.type === 'text') l.paras = l.paras.map((p) => ({ ...p, r: p.r.map((run) => ({ ...run, c: v })) }));
        else l.color = v;
      } else if (op === 'fill' && info.canFill) {
        if (v === 'none') delete l.fill; else l.fill = v;
      } else if (op === 'size' && info.canThick) {
        l.size = info.sizes[Math.max(0, Math.min(2, v))];
      } else if (op === 'dash' && info.canDash) {
        if (v === 'solid') delete l.dash; else l.dash = v;
      } else if (op === 'alpha' && info.canAlpha) {
        if (v >= 100) delete l.fillAlpha; else l.fillAlpha = v / 100;
      }
    }
    lastTint = tint ? { op, sel: selected, n: undoStack.length, t: Date.now() } : {};
    const fr = selFrame(it);
    if (op === 'turn') turnItem(it, v, fr.cx, fr.cy);
    else if (op === 'scale') {
      const [cx, cy] = [fr.cx, fr.cy];
      const start = structuredClone(it);
      const local = toLocal(it, cx, cy); // the centre stays put
      scaleFrom(it, start, local[0], local[1], v, it.type === 'shape' && it.shape === 'numline' ? 1 : v);
    }
    renderBase();
    updateStylePop();
  }

  // ---------- text boxes ----------
  // Text and Math: tap the board to start a text box, or tap one to change it. On the PC it's typed in place. From
  // the iPad or iPhone, the pad sees `editing` in the board's state, opens its own editor (with the math keyboard),
  // claims the box and sends the words as they're typed ('wb' {text}); the board draws them as they arrive.
  let editing = null; // { item, before, isNew, math, by: 'pc' | 'pad', rev, original, ox, ow }
  const newId = () => Math.random().toString(36).slice(2, 10);
  // Words start smaller on a student's board: 48 reads from the back of the room on the projector, but fills a
  // Chromebook's screen.
  const TEXT_Z = student || teamBoard || marking ? 32 : PadText.DEFAULT_Z;
  const MATH_Z = student || teamBoard || marking ? 36 : 56;
  const pcEditor = new PadText.Editor({
    scale: () => px(),
    defaultSize: TEXT_Z,
    links: !student && !teamBoard, // links are the teacher's: a student never adds one (the PC removes any that turn up)
    touch: go, // in PadLink Go, put formatting below the words so iPadOS's selection menu stays out of its way
    keysHost: $('#textKeys'),
    onChange: (paras) => {
      if (!editing) return;
      editing.item.paras = paras;
      editing.rev++;
      renderBase();
    },
    onDone: () => finishText(),
    onKeys: () => setTimeout(keepTextInView, 50),
  });
  pcEditor.el.hidden = true;
  // iPhone and iPad: the keyboard (or the math keys) covers the bottom of the screen. While typing, the board slides
  // up so the box and its format bar stay above it, and slides back once the keyboard goes.
  function keepTextInView() {
    if (!editing || editing.by !== 'pc' || pcEditor.el.hidden) return;
    const vTop = window.visualViewport?.offsetTop || 0;
    const bottom = visibleBottom();
    const box = pcEditor.el.getBoundingClientRect(), bar = pcEditor.el.querySelector('.rt-bar').getBoundingClientRect();
    const top = Math.min(box.top, bar.top) - 12, low = Math.max(box.bottom, bar.bottom) + 12;
    const by = Math.min(low - bottom, top - vTop); // up enough to show it all, but never its top off the screen
    if (low > bottom && by > 1) {
      view.y += by / px();
      lift = Math.max(lift, view.y - (ph() - H / view.z));
      clampView();
      renderBase();
    } else if (lift && bottom >= innerHeight - 1) dropLift(); // the keyboard went
  }
  /** Where the screen stops being visible: the keyboard's top, or the math keys' (iPhone and iPad). */
  function visibleBottom() {
    const vv = window.visualViewport;
    let bottom = vv ? Math.min(innerHeight, vv.offsetTop + vv.height) : innerHeight;
    const keys = $('#textKeys').querySelector('.rt-keys:not([hidden])');
    if (keys && keys.offsetHeight) bottom = Math.min(bottom, keys.getBoundingClientRect().top);
    return bottom;
  }
  function dropLift() {
    if (!lift) return;
    lift = 0;
    clampView();
    renderBase();
  }
  window.visualViewport?.addEventListener('resize', () => setTimeout(keepTextInView, 60));
  pcEditor.text.addEventListener('focus', () => { setTimeout(keepTextInView, 350); setTimeout(keepTextInView, 700); });
  pcEditor.text.addEventListener('input', () => requestAnimationFrame(keepTextInView));
  $('#textEdit').appendChild(pcEditor.el);
  let editorK = 0; // the editor's px per page unit, to redraw it after a zoom

  // While typing, the dashed box has a handle on each side: drag one to make the box wider or narrower, and the
  // words wrap to the new width (their size stays the same).
  const textGrips = ['l', 'r'].map((side) => {
    const g = document.createElement('div');
    g.className = 'text-grip';
    g.dataset.side = side;
    g.title = 'Drag to make the text box wider or narrower';
    g.hidden = true;
    $('#textEdit').appendChild(g);
    g.addEventListener('mousedown', (e) => e.preventDefault()); // the caret stays in the words
    g.addEventListener('pointerdown', (e) => {
      if (!editing || editing.by !== 'pc') return;
      e.preventDefault();
      e.stopPropagation();
      g.setPointerCapture(e.pointerId);
      const it = editing.item;
      const from = e.clientX, x0 = it.x, w0 = it.w;
      const move = (ev) => {
        if (!editing || editing.item !== it) return;
        const d = (ev.clientX - from) / px();
        if (side === 'r') it.w = Math.max(60, Math.min(w0 + d, W - x0));
        else {
          const x = Math.max(0, Math.min(x0 + d, x0 + w0 - 60));
          it.w = w0 + (x0 - x);
          it.x = x;
        }
        renderBase();
      };
      const up = () => {
        g.removeEventListener('pointermove', move);
        g.removeEventListener('pointerup', up);
        g.removeEventListener('pointercancel', up);
        if (editing) pcEditor.restore();
      };
      g.addEventListener('pointermove', move);
      g.addEventListener('pointerup', up);
      g.addEventListener('pointercancel', up);
    });
    return g;
  });

  function textAt(x, y) {
    const find = (list) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const it = list[i];
        if (it.lock || it.wn || locked(it) || movable(it)) continue; // locked, the teacher's, or a student's wall note: its words stay as they are
        if (it.type === 'group') { const t = find(it.items); if (t) return t; }
        else if (it.type === 'text' && hits(it, x, y, 6)) return it;
      }
      return null;
    };
    return find(page().items);
  }

  /** Make <target> (on the page, or inside a group) this change's own copy, so Undo keeps the original: the group
   *  around it is copied too. Returns the copy. */
  function ownCopy(target) {
    const items = page().items;
    const path = (list, t) => {
      for (let i = 0; i < list.length; i++) {
        if (list[i] === t) return [i];
        if (list[i].type === 'group') { const p = path(list[i].items, t); if (p) return [i, ...p]; }
      }
      return null;
    };
    const p = path(items, target);
    if (!p) return target;
    items[p[0]] = structuredClone(items[p[0]]);
    let node = items[p[0]];
    for (const i of p.slice(1)) node = node.items[i];
    return node;
  }

  /** A student moved, turned or resized the teacher's cards: they stay that way when a newer copy of the page comes. */
  function noteMoved() { if (selected && student) for (const it of leaves(selected)) if (movable(it)) it.moved = true; }

  /** The list an item is in: the page's, or a group's. */
  function listOf(target, list = page().items) {
    if (list.includes(target)) return list;
    for (const it of list) if (it.type === 'group') { const l = listOf(target, it.items); if (l) return l; }
    return null;
  }

  /** Start typing at (x, y): in the text box there, or a new one (a math box with the Math tool). */
  function beginText(x, y, kind) {
    finishText();
    const hit = textAt(x, y);
    const before = snapshot();
    let item;
    if (hit) {
      item = ownCopy(hit); // undo keeps the original (a text box in a group stays in the group)
    } else if (kind === 'note') {
      // A sticky note, centred where it was tapped, in the chosen color; its words are dark on the light paper.
      const P = PadEngine.NOTE_PAD, w = PadEngine.NOTE_W, side = w + P * 2;
      const left = Math.max(P + 10, Math.min(x - side / 2 + P, W - w - P - 10));
      item = { type: 'text', note: true, fill: settings.note.color, id: newId(), x: left, y: Math.max(P + 10, y - side / 2 + P), w, paras: [{ r: [] }] };
      page().items.push(item);
    } else {
      const z = kind === 'math' ? MATH_Z : TEXT_Z;
      const ink = isDark(page()) ? '#ffffff' : '#1f2328';
      const left = Math.max(10, Math.min(x, W - 210));
      item = { type: 'text', id: newId(), x: left, y: Math.max(0, y - z * 0.7), w: Math.min(kind === 'math' ? 520 : 720, W - left - 10), paras: [{ r: kind === 'math' ? [{ m: [], c: ink, z }] : [] }] };
      page().items.push(item);
    }
    select(null);
    editing = { item, before, isNew: !hit, math: kind === 'math' && !hit, by: 'pc', rev: 0, original: JSON.stringify(hit ? hit.paras : null), ox: item.x, ow: item.w };
    pcEditor.text.style.color = isDark(page()) && !item.note ? '#ffffff' : '#1f2328';
    pcEditor.open(item.paras, { math: editing.math });
    editorK = px();
    renderBase();
  }

  const noteEdges = (it) => { const b = PadEngine.noteBox(it); return { t: b.y, b: b.y + b.h }; };

  /** Keep the PC's editor over its text box (after a zoom or scroll, at the new size). */
  function placePcEditor() {
    const show = !!editing && editing.by === 'pc';
    for (const g of textGrips) g.hidden = !show;
    if (!show) { if (!pcEditor.el.hidden) pcEditor.close(); return; }
    const k = px();
    if (Math.abs(k - editorK) > 1e-6) { editorK = k; pcEditor.rescale(); }
    const it = editing.item;
    const el = pcEditor.el;
    el.style.left = `${(it.x - view.x) * k}px`;
    el.style.top = `${(it.y - view.y) * k}px`;
    el.style.width = `${it.w * k}px`;
    const paper = it.note ? noteEdges(it) : null; // (the bar goes past the note's paper, never over it)
    el.style.setProperty('--drop', `${paper ? Math.max(0, (paper.b - it.y) * k - pcEditor.text.offsetHeight) : 0}px`);
    el.style.setProperty('--rise', `${paper ? Math.max(0, (it.y - paper.t) * k) : 0}px`);
    placeTextBar(el.querySelector('.rt-bar'), (it.y - view.y) * k < 70);
    const mid = (it.y - view.y) * k + pcEditor.text.offsetHeight / 2;
    for (const g of textGrips) {
      g.style.left = `${(it.x - view.x + (g.dataset.side === 'r' ? it.w : 0)) * k + (g.dataset.side === 'r' ? 6 : -6)}px`;
      g.style.top = `${mid}px`;
    }
  }

  /**
   * The text box's format bar stays whole on the screen, as the selection bar does: it slides along an edge rather
   * than following a box near the side off it, scrolls sideways when the screen is narrower than it, and goes to the
   * other side of the box (above or below) when there's no room where it usually sits.
   */
  function placeTextBar(bar, nearTop) {
    const r = live.getBoundingClientRect();
    const lim = { l: Math.max(r.left, 0) + 8, r: Math.min(r.right, innerWidth) - 8, t: Math.max(r.top, 0) + 8, b: Math.min(r.bottom, visibleBottom()) - 8 };
    bar.style.maxWidth = `${Math.max(200, lim.r - lim.l)}px`;
    bar.style.left = '0px';
    bar.classList.toggle('below', nearTop);
    bar.classList.remove('above');
    let br = bar.getBoundingClientRect();
    if (br.bottom > lim.b) { // below the box (on a touch screen, or near the top), and off the bottom: above it instead
      bar.classList.add('above');
      br = bar.getBoundingClientRect();
      if (br.top < lim.t) { bar.classList.remove('above'); br = bar.getBoundingClientRect(); }
    } else if (br.top < lim.t && !nearTop) {
      bar.classList.add('below');
      br = bar.getBoundingClientRect();
    }
    let dx = 0;
    if (br.right > lim.r) dx = lim.r - br.right;
    if (br.left + dx < lim.l) dx = lim.l - br.left;
    bar.style.left = `${dx}px`;
  }

  /** The pad's editor: it took the box over, sent the words so far, or is done. */
  function padText(t) {
    if ((t.claim || t.paras) && editing.by === 'pc') { editing.by = 'pad'; pcEditor.close(); }
    if (t.paras) editing.item.paras = PadText.clean(t.paras);
    if (t.done) finishText();
    else renderBase();
  }

  /** Done typing: an empty box goes away; a changed one is one step for Undo. */
  function finishText() {
    if (!editing) return;
    const e = editing;
    editing = null;
    pcEditor.close();
    if (lift) { lift = 0; clampView(); } // back within the page
    const items = listOf(e.item) || page().items;
    const empty = PadText.isEmpty(e.item.paras) && !e.item.note; // a blank sticky note stays (one to fill in later)
    if (empty) { const i = items.indexOf(e.item); if (i >= 0) items.splice(i, 1); }
    const resized = e.item.x !== e.ox || e.item.w !== e.ow;
    const changed = e.isNew ? !empty : empty || resized || JSON.stringify(e.item.paras) !== e.original;
    if (changed) {
      undoStack.push(e.before);
      if (undoStack.length > 200) undoStack.shift();
      redoStack.length = 0;
    }
    if (!empty) { const b = bounds(e.item); growFor(b.y + b.h); }
    renderBase();
  }

  // ---------- pages ----------
  function goTo(i) {
    finishText();
    wheelStop(); // (a wheel glide still going stays on the old page)
    cur = Math.max(0, Math.min(pages.length - 1, i));
    view.z = 1; view.x = 0; view.y = 0; // each page starts zoomed out
    select(null);
    renderBase();
  }

  /** Previous / next (the buttons, PgUp/PgDn or a clicker, the arrow keys, the iPad): pages hidden from students are
   * skipped, so the projector never lands on an answer key by accident. To open one: its tab beside the page bar, or
   * its page in the pages panel (the iPad: Peek). */
  function hiddenAt(i) { return lessonBoard && !!pages[i]?.hidden; }
  function stepPage(dir) {
    let i = cur + dir;
    while (hiddenAt(i)) i += dir;
    if (i < 0 || i >= pages.length) return; // only hidden pages that way: their tab opens them
    goTo(i);
  }
  /** The tabs for a hidden page just before / after this one, and the note when this page is hidden. */
  function showHiddenNear() {
    for (const [id, i, where] of [['#hidPrev', cur - 1, 'before'], ['#hidNext', cur + 1, 'after']]) {
      const tab = $(id), on = hiddenAt(i);
      tab.hidden = !on;
      if (!on) continue;
      const words = `Hidden page ${where} this one (page ${i + 1}). Click to open it on the board.`;
      tab.querySelector('.hid-tip').textContent = words;
      tab.setAttribute('aria-label', words);
    }
    $('#hiddenBanner').hidden = !hiddenAt(cur);
    placeHiddenTabs();
  }
  /** The tabs sit just left and right of the page bar (which stays centered; its width changes with zoom). */
  function placeHiddenTabs() {
    const bar = $('#pagebar').getBoundingClientRect(), gap = 10;
    const prev = $('#hidPrev'), next = $('#hidNext');
    if (!prev.hidden) prev.style.left = `${Math.round(bar.left - gap - prev.offsetWidth)}px`;
    if (!next.hidden) next.style.left = `${Math.round(bar.right + gap)}px`;
  }
  new ResizeObserver(placeHiddenTabs).observe($('#pagebar'));
  addEventListener('resize', placeHiddenTabs);
  $('#hidPrev').addEventListener('click', () => { if (hiddenAt(cur - 1)) goTo(cur - 1); });
  $('#hidNext').addEventListener('click', () => { if (hiddenAt(cur + 1)) goTo(cur + 1); });

  // Page menu (tap the page number): add, duplicate, delete, and the page's picture/background.
  const pageMenu = $('#pageMenu');
  $('#pageNo').addEventListener('click', (e) => {
    e.stopPropagation();
    if (marking) return; // the student's pages are theirs: no adding, moving or deleting them from here
    if (!pageMenu.hidden) { closePagesPanel(); return; }
    pageMenu.hidden = false;
    ppShownCur = -1;
    renderPagesPanel();
  });
  $('#ppClose').addEventListener('click', () => closePagesPanel());
  /** Close Pages (and its All pages grid, its menus and any pages ticked there). */
  function closePagesPanel() {
    pageMenu.hidden = true;
    setPagesGrid(false);
    closePpMenus();
  }
  // Poll ▾ and Imported page ▾: small menus under their buttons
  function closePpMenus(except) {
    for (const d of $$('.pp-drop')) if (d !== except) { d.querySelector('.pp-menu').hidden = true; d.firstElementChild.setAttribute('aria-expanded', 'false'); }
  }
  for (const d of $$('.pp-drop')) {
    const btn = d.firstElementChild, menu = d.querySelector('.pp-menu');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closePpMenus(d);
      menu.hidden = !menu.hidden;
      btn.setAttribute('aria-expanded', String(!menu.hidden));
    });
    menu.addEventListener('click', () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); });
  }
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('.pp-drop')) closePpMenus(); }, true);
  // Hide from students (or show again): the page you're on
  $('#pmHide').addEventListener('click', () => { setPageHidden(cur, !page().hidden); renderPagesPanel(); });

  // ---------- Pages: every page as a picture; click to go there, drag to move it ----------
  /** A small picture of a page (the top of it, for a tall page). */
  function pagePicture(p, w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    g.setTransform(w / W, 0, 0, w / W, 0, 0);
    renderPage(g, p);
    return c;
  }

  // The Pages panel's pictures, kept between redraws: the page you're on is drawn afresh each time; another page only
  // when it changed (so a board of many pages opens its panel, and follows a change, without redrawing all of them).
  const thumbCache = new WeakMap(); // page -> { sig, canvas }
  function pageThumb(p, i) {
    const last = p.items[p.items.length - 1];
    const sig = `${p.items.length}|${p.bg}|${p.h || 0}|${p.doc ? p.doc.img : ''}`;
    const had = thumbCache.get(p);
    if (had && i !== cur && had.sig === sig && had.last === last) return had.canvas;
    const canvas = pagePicture(p, 352, 198);
    thumbCache.set(p, { sig, last, canvas });
    return canvas;
  }

  function renderPagesPanel() {
    if (pageMenu.hidden) return;
    $('#pmDocDrop').hidden = !page().doc; // Imported page ▾: only on a page made from a PDF, slide, photo or capture
    $('#pmDelete').hidden = pages.length < 2;
    $('#ppCount').textContent = `Page ${cur + 1}`;
    const hideBtn = $('#pmHide');
    hideBtn.hidden = !lessonBoard;
    hideBtn.classList.toggle('on', !!page().hidden);
    hideBtn.querySelector('span').textContent = page().hidden ? 'Hidden from students' : 'Hide from students';
    hideBtn.title = page().hidden ? 'This page is hidden from students: tap to show it to them' : 'Hide this page from students (an answer key, your notes)';
    renderGridBar();
    const strip = $('#ppStrip');
    const keep = strip.scrollLeft, keepTop = strip.scrollTop;
    strip.innerHTML = '';
    pages.forEach((p, i) => {
      const t = document.createElement('div');
      t.className = 'pp-page' + (i === cur ? ' on' : '');
      t.dataset.i = i;
      t.setAttribute('role', 'option');
      t.setAttribute('aria-selected', String(i === cur));
      t.append(pageThumb(p, i), Object.assign(document.createElement('span'), { textContent: String(i + 1) }));
      if (pollUiReady && teacherBoard && pollSpec(p)) t.append(Object.assign(document.createElement('b'), { className: 'pp-poll', textContent: '📊', title: 'This page has a poll' }));
      if (lessonBoard && p.hidden) { // only hidden pages carry a mark: dimmed, with the amber eye of the page bar's tabs
        t.classList.add('pp-hidden');
        const eye = document.createElement('i');
        eye.className = 'pp-eye';
        eye.title = `Page ${i + 1} is hidden from students`;
        eye.innerHTML = '<svg class="i"><use href="#b-eye-off"/></svg>';
        t.append(eye);
      }
      if (ppPicked.has(p)) t.classList.add('picked');
      strip.appendChild(t);
    });
    strip.scrollLeft = keep;
    strip.scrollTop = keepTop;
    // Bring the page you're on into view only when it changed (or the menu just opened): a redraw while you scroll
    // the row (a stroke, the pad) leaves the row where you scrolled it.
    if (ppShownCur === cur) return;
    ppShownCur = cur;
    const on = strip.children[cur];
    if (on && pageMenu.classList.contains('grid')) {
      if (on.offsetTop < strip.scrollTop || on.offsetTop + on.offsetHeight > strip.scrollTop + strip.clientHeight) strip.scrollTop = on.offsetTop - strip.clientHeight / 2 + on.offsetHeight / 2;
    } else if (on && (on.offsetLeft < strip.scrollLeft || on.offsetLeft + on.offsetWidth > strip.scrollLeft + strip.clientWidth)) {
      ppGlideStop();
      strip.scrollLeft = on.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2;
    }
  }

  // ---------- All pages: every page big, in a grid; Select to tick several and hide, show, duplicate or delete them ----------
  var ppPicked = new Set(); // pages ticked (the page objects, so a move doesn't mix them up)
  var ppPicking = false;
  function setPagesGrid(on) {
    pageMenu.classList.toggle('grid', on);
    $('#ppAll').classList.toggle('on', on);
    $('#ppAll').querySelector('span').textContent = on ? 'Back to the row' : 'All pages';
    $('#ppGridBar').hidden = !on;
    if (!on) { ppPicking = false; ppPicked.clear(); }
    ppShownCur = -1;
    renderPagesPanel();
  }
  $('#ppAll').addEventListener('click', () => setPagesGrid(!pageMenu.classList.contains('grid')));
  function renderGridBar() {
    for (const k of [...ppPicked]) if (!pages.includes(k)) ppPicked.delete(k);
    const n = ppPicked.size;
    $('#ppSelect').textContent = ppPicking ? 'Done' : 'Select';
    $('#ppSelect').classList.toggle('on', ppPicking);
    pageMenu.classList.toggle('picking', ppPicking);
    $('#ppPicked').textContent = ppPicking ? (n ? `${n} page${n === 1 ? '' : 's'} ticked` : 'Tap pages to tick them. Drag a ticked page to move them all.') : 'Drag a page to move it.';
    $('#ppPickAll').hidden = !ppPicking || n >= pages.length;
    $('#ppPickNone').hidden = !ppPicking || n === 0;
    const some = ppPicking && n > 0, hid = [...ppPicked].filter((p) => p.hidden).length;
    $('#ppHideMany').hidden = !some || !lessonBoard || hid === n;
    $('#ppShowMany').hidden = !some || !lessonBoard || hid === 0;
    $('#ppDupMany').hidden = !some;
    $('#ppDelMany').hidden = !some || n >= pages.length; // (a board keeps at least one page)
    $('#ppDelMany').textContent = `Delete ${n || ''}`.trim();
  }
  $('#ppSelect').addEventListener('click', () => { ppPicking = !ppPicking; if (!ppPicking) ppPicked.clear(); renderPagesPanel(); });
  // Tick every page (then untick the few to leave out), or none
  $('#ppPickAll').addEventListener('click', () => { for (const p of pages) ppPicked.add(p); renderPagesPanel(); });
  $('#ppPickNone').addEventListener('click', () => { ppPicked.clear(); renderPagesPanel(); });
  const pickedIdx = () => pages.map((p, i) => (ppPicked.has(p) ? i : -1)).filter((i) => i >= 0);
  for (const [id, hidden] of [['#ppHideMany', true], ['#ppShowMany', false]]) $(id).addEventListener('click', () => {
    const list = pickedIdx();
    for (const i of list) setPageHidden(i, hidden, true);
    toast(hidden ? `${list.length} page${list.length === 1 ? ' is' : 's are'} hidden from students. You still see ${list.length === 1 ? 'it' : 'them'} here.` : `${list.length} page${list.length === 1 ? ' is' : 's are'} no longer hidden from students.`);
    renderBase();
    renderPagesPanel();
  });
  /** Copies of several pages (indexes, in order), after the last of them. Returns the copies. */
  function duplicatePages(list) {
    list = [...new Set(list)].filter((i) => pages[i]).sort((a, b) => a - b);
    if (!list.length || !allowed('pages')) return [];
    finishText();
    const copies = list.map((i) => { const p = pages[i]; return { bg: p.bg, h: ph(p), doc: p.doc ? { ...p.doc } : null, items: structuredClone(p.items), ...(p.vocab ? { vocab: structuredClone(p.vocab) } : {}), ...(p.hidden ? { hidden: true } : {}) }; });
    pages.splice(list[list.length - 1] + 1, 0, ...copies);
    toast(`Duplicated ${list.length} page${list.length === 1 ? '' : 's'}.`);
    renderBase();
    renderPagesPanel();
    return copies;
  }
  /** Delete several pages (indexes), keeping at least one. Asked first by the caller (here, or on the pad). */
  function deletePages(list) {
    list = [...new Set(list)].filter((i) => pages[i]).sort((a, b) => a - b);
    if (!list.length || list.length >= pages.length || !allowed('pages')) return;
    finishText();
    const here = pages[cur];
    for (const i of [...list].reverse()) pages.splice(i, 1);
    undoStack.length = redoStack.length = 0; // (Undo history points at page numbers)
    const at = pages.indexOf(here);
    goTo(at >= 0 ? at : Math.min(list[0], pages.length - 1));
    toast(`Deleted ${list.length} page${list.length === 1 ? '' : 's'}.`);
    renderPagesPanel();
  }
  $('#ppDupMany').addEventListener('click', () => {
    const copies = duplicatePages(pickedIdx());
    ppPicked.clear();
    for (const c of copies) ppPicked.add(c); // the copies are ticked
    renderPagesPanel();
  });
  $('#ppDelMany').addEventListener('click', () => {
    const list = pickedIdx();
    if (!list.length || list.length >= pages.length) return;
    if (!confirm(`Delete ${list.length} page${list.length === 1 ? '' : 's'}? This can't be undone.`)) return;
    ppPicked.clear();
    deletePages(list);
  });
  var ppShownCur = -1; // the page the row was last brought to (-1: bring it there next time)
  var ppGlideStop = () => {}; // (set below: stops a wheel glide of the row)

  /** Move several pages (indexes, in order) together, to go before page <before> (as the list is now). */
  function movePages(list, before) {
    if (!list.length) return;
    finishText();
    const here = pages[cur], moving = list.map((i) => pages[i]);
    const at = before - list.filter((i) => i < before).length;
    for (const i of [...list].reverse()) pages.splice(i, 1);
    pages.splice(Math.max(0, Math.min(pages.length, at)), 0, ...moving);
    cur = pages.indexOf(here);
    select(null);
    renderBase();
    renderPagesPanel();
  }
  /** Move page <from> to position <to> (the page you're on stays the one you're on). */
  function movePage(from, to) {
    to = Math.max(0, Math.min(pages.length - 1, to));
    if (from === to || from < 0 || from >= pages.length) return;
    finishText();
    const here = pages[cur];
    const [p] = pages.splice(from, 1);
    pages.splice(to, 0, p);
    cur = pages.indexOf(here);
    select(null);
    renderBase();
    renderPagesPanel();
  }

  // Click a page to go there. Drag it to move it: with a mouse straight away; with a finger or pen, hold it first
  // (otherwise the drag scrolls the row). A finger scrolls the row the browser's own way (smooth, and it glides on);
  // once a page is held, the row stays put while it's dragged.
  {
    const strip = $('#ppStrip');
    let press = null; // { i, x0, y0, pointerId, mouse, lifted, scrolled, hold, ghost, drop, scroll0 }
    // Where a page dropped at (x, y) goes: before the nearest page, or after it if past its middle (the row, or the grid)
    const dropAt = (x, y) => {
      const kids = [...strip.children];
      let best = -1, bestD = Infinity;
      kids.forEach((k, i) => {
        const r = k.getBoundingClientRect();
        const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0, dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
        const d = dx * dx + dy * dy * 4; // (the same row counts for more)
        if (d < bestD) { bestD = d; best = i; }
      });
      if (best < 0) return kids.length;
      const r = kids[best].getBoundingClientRect();
      return x < r.left + r.width / 2 ? best : best + 1; // insert before this index (in the list as it is now)
    };
    const showDrop = (to) => {
      for (const k of strip.children) k.classList.remove('drop-before', 'drop-after');
      const kids = strip.children;
      if (to < kids.length) kids[to].classList.add('drop-before'); else if (kids.length) kids[kids.length - 1].classList.add('drop-after');
    };
    const lift = (e) => {
      press.lifted = true;
      const t = strip.children[press.i];
      t.classList.add('lifted');
      const pic = t.querySelector('canvas').cloneNode(false);
      pic.getContext('2d').drawImage(t.querySelector('canvas'), 0, 0);
      pic.className = 'pp-ghost';
      pic.style.width = '176px';
      pic.style.height = '99px';
      document.body.appendChild(pic);
      press.ghost = pic;
      moveGhost(e);
    };
    const moveGhost = (e) => {
      press.ghost.style.left = `${e.clientX - 88}px`;
      press.ghost.style.top = `${e.clientY - 50}px`;
      press.drop = dropAt(e.clientX, e.clientY);
      showDrop(press.drop);
      // Near an end: scroll that way, faster the nearer the edge (the row sideways, the grid up and down)
      const r = strip.getBoundingClientRect(), edge = 60;
      const by = (d) => Math.round(28 * (1 - Math.max(0, d) / edge));
      if (pageMenu.classList.contains('grid')) {
        if (e.clientY < r.top + edge) strip.scrollTop -= by(e.clientY - r.top); else if (e.clientY > r.bottom - edge) strip.scrollTop += by(r.bottom - e.clientY);
      } else if (e.clientX < r.left + edge) strip.scrollLeft -= by(e.clientX - r.left); else if (e.clientX > r.right - edge) strip.scrollLeft += by(r.right - e.clientX);
    };
    strip.addEventListener('pointerdown', (e) => {
      const t = e.target.closest('.pp-page');
      if (!t) return;
      if (e.pointerType === 'mouse') try { strip.setPointerCapture(e.pointerId); } catch { /* gone */ }
      press = { i: Number(t.dataset.i), x0: e.clientX, y0: e.clientY, mouse: e.pointerType === 'mouse', lifted: false, scrolled: false, scroll0: strip.scrollLeft };
      if (!press.mouse) press.hold = setTimeout(() => { if (press && !press.scrolled) lift(e); }, 350);
    });
    strip.addEventListener('pointermove', (e) => {
      if (!press) return;
      const dx = e.clientX - press.x0;
      if (press.lifted) { moveGhost(e); return; }
      if (Math.abs(dx) < 6 && Math.abs(e.clientY - press.y0) < 6) return;
      if (press.mouse) { lift(e); return; }
      press.scrolled = true; // a finger or pen moving before the hold: the row scrolls (the browser's own scrolling)
      clearTimeout(press.hold);
    });
    // A page held and dragged: no scrolling meanwhile (the browser would otherwise take the finger over).
    strip.addEventListener('touchmove', (e) => { if (press && press.lifted) e.preventDefault(); }, { passive: false });
    const end = (e, cancelled) => {
      if (!press) return;
      const p = press;
      press = null;
      clearTimeout(p.hold);
      for (const k of strip.children) k.classList.remove('drop-before', 'drop-after', 'lifted');
      p.ghost?.remove();
      if (cancelled) return;
      if (p.lifted) {
        const group = ppPicking && ppPicked.has(pages[p.i]) && ppPicked.size > 1 ? pickedIdx() : null;
        if (group) { movePages(group, p.drop ?? p.i); return; } // ticked pages move together
        let to = p.drop ?? p.i;
        if (to > p.i) to--; // the page itself leaves its place first
        movePage(p.i, to);
      } else if (!p.scrolled && ppPicking) { // All pages, Select: a tap ticks the page (or unticks it)
        const pg = pages[p.i];
        if (ppPicked.has(pg)) ppPicked.delete(pg); else ppPicked.add(pg);
        renderPagesPanel();
      } else if (!p.scrolled) {
        if (p.i !== cur && !allowed('move')) return; // a student kept on this page by the teacher
        goTo(p.i);
        renderPagesPanel();
      }
    };
    strip.addEventListener('pointerup', (e) => end(e, false));
    strip.addEventListener('pointercancel', (e) => end(e, true));
    // A mouse wheel turns the row; a touchpad's sideways swipe scrolls it as it is. The wheel glides like the board
    // does: each click adds to what's left to go, and every frame moves a share of it (quick, then easing out), so
    // fast clicks run on smoothly instead of each one cutting off the last.
    let glideLeft = 0, glidePos = 0, glideRaf = 0;
    const glideStep = () => {
      glideRaf = 0;
      const max = strip.scrollWidth - strip.clientWidth;
      const step = Math.abs(glideLeft) > 1 ? glideLeft * 0.25 : glideLeft;
      glideLeft -= step;
      glidePos = Math.max(0, Math.min(max, glidePos + step));
      strip.scrollLeft = glidePos;
      if (glidePos <= 0 || glidePos >= max) glideLeft = 0; // at an end
      if (Math.abs(glideLeft) > 0.5) glideRaf = requestAnimationFrame(glideStep); else glideLeft = 0;
    };
    ppGlideStop = () => { glideLeft = 0; if (glideRaf) cancelAnimationFrame(glideRaf); glideRaf = 0; };
    strip.addEventListener('wheel', (e) => {
      if (pageMenu.classList.contains('grid') || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // (the grid scrolls up and down as it is)
      e.preventDefault();
      const by = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? strip.clientWidth : 1);
      if (!glideRaf) glidePos = strip.scrollLeft; // (start from where the row is: a finger may have moved it)
      glideLeft += Math.abs(by) >= 50 ? by * 1.5 : by;
      if (!glideRaf) glideRaf = requestAnimationFrame(glideStep);
    }, { passive: false });
    strip.addEventListener('pointerdown', () => ppGlideStop(), true);
  }
  document.addEventListener('pointerdown', (e) => {
    if (!pageMenu.hidden && !pageMenu.contains(e.target) && e.target.id !== 'pageNo' && !e.target.closest?.('.ask-back')) closePagesPanel();
  }, true);
  function duplicatePage() {
    finishText();
    if (!allowed('pages')) return;
    const p = page();
    pages.splice(cur + 1, 0, { bg: p.bg, h: ph(p), doc: p.doc ? { ...p.doc } : null, items: structuredClone(p.items), ...(p.vocab ? { vocab: structuredClone(p.vocab) } : {}) });
    goTo(cur + 1);
    toast('Duplicated the page.');
  }
  /** Delete this page (the only page: clear it instead). Asked first, here or on the pad. */
  function deletePage() {
    finishText();
    if (pages.length === 1) {
      pages[0] = newPage(page().bg);
      undoStack.length = redoStack.length = 0;
      goTo(0);
      return;
    }
    pages.splice(cur, 1);
    // Undo history points at page numbers; after a deletion it would point at the wrong pages.
    undoStack.length = redoStack.length = 0;
    goTo(Math.min(cur, pages.length - 1));
    toast('Page deleted.');
  }
  function removePagePicture() {
    if (!page().doc || !allowed('clear')) return;
    pushUndo();
    page().doc = null;
    renderBase();
    toast('Removed the imported page. Your writing stays; Undo brings it back.');
  }
  $('#pmDuplicate').addEventListener('click', () => { duplicatePage(); renderPagesPanel(); });
  $('#pmDelete').addEventListener('click', () => {
    if (!allowed('pages')) return;
    if (pages.length === 1 || !confirm(`Delete page ${cur + 1}? This can't be undone.`)) return;
    deletePage();
    renderPagesPanel();
  });
  $('#pmRemoveDoc').addEventListener('click', () => { removePagePicture(); renderPagesPanel(); });
  $('#pmUnlockDoc').addEventListener('click', () => { closePagesPanel(); unlockDoc(); });
  /** Turn the imported page (fixed behind the drawings) into a normal picture: move, resize or delete it with Select. */
  function unlockDoc() {
    if (!page().doc) return;
    pushUndo();
    const d = page().doc;
    const item = { type: 'image', img: d.img, x: d.x, y: d.y, w: d.w, h: d.h };
    page().doc = null;
    page().items.unshift(item); // keep it underneath the drawings
    setTool('select');
    select(item);
    renderBase();
    toast('The picture can now be moved, resized or deleted.');
  }
  // (A student's board: the teacher can keep students on the page they're on: Moving between pages, off.)
  $('#prev').addEventListener('click', () => { if (allowed('move')) stepPage(-1); });
  $('#next').addEventListener('click', () => { if (allowed('move')) stepPage(1); });
  function addPageAfter() {
    if (!allowed('pages')) return;
    pages.splice(cur + 1, 0, newPage(page().bg === 'dark' ? 'dark' : 'white'));
    goTo(cur + 1);
  }
  $('#addPage').addEventListener('click', (e) => {
    // iPadOS can finish the touch that reopened a suspended Home Screen app over the bottom page bar. Do not turn
    // that launch/resume touch into a new blank page; keyboard and intentional taps after the app settles still work.
    if (go && e.isTrusted && e.detail > 0 && performance.now() - foregroundAt < 700) return;
    e.currentTarget.blur(); // a keyboard's Enter or Space later mustn't add another page
    addPageAfter();
  });
  const BACKGROUNDS = new Set(['white', 'grid', 'lines', 'dots', 'dark']);
  /** The page's background (the top bar's list, or the pad's page menu). */
  function setBackground(bg) {
    if (!BACKGROUNDS.has(bg) || (page().bg || 'white') === bg) return;
    pushUndo();
    page().bg = bg;
    renderBase();
    reportState();
  }
  $('#background').addEventListener('change', (e) => setBackground(e.target.value));

  // ---------- saved boards (autosave to %LocalAppData%\PadLink\Boards on the PC) ----------
  const imageData = new Map(); // image id -> data URL, to save pictures with the board
  let sentImages = new Set();  // image ids the PC already has for this board
  const pcImages = new Map();  // the teacher's pictures on a student's board: id -> the name the PC keeps it by
  let boardId = null;
  let boardName = '';
  let lastSavedJson = '';
  let saveTimer = 0;
  let loadingBoard = false;
  let boardLoading = Promise.resolve(); // a board opening (its pictures load first)

  const newBoardId = () => 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const defaultName = () => student ? student.name : 'Board · ' + new Date().toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  // Ransomware protection (Malwarebytes and others) watches for programs rewriting files again and again, and once
  // stopped PadLink for it. So the teacher's own board saves 5 seconds after the last change, and right away whenever it
  // matters: switching boards, hiding the whiteboard, PadLink closing. A team board saves quickly, for its teammates; a
  // student's board (kept only in the PC's memory) and PadLink Go (saved on the iPad itself) as before. The thumbnail is
  // only rewritten when it changed, at most every 30 seconds while working.
  const SAVE_DELAY = teamBoard || marking ? 400 : go || student ? 1500 : 5000;
  const THUMB_EVERY = student || teamBoard ? 0 : 30000; // students' thumbnails are the teacher's live class grid
  let lastThumb = '';
  let lastThumbAt = -Infinity;
  let thumbBehind = false; // a save skipped the thumbnail: the next prompt save brings it up to date
  function resetThumb() { lastThumb = ''; lastThumbAt = -Infinity; thumbBehind = false; }

  function scheduleSave() {
    if (!host || loadingBoard || !boardId) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveNow(false), SAVE_DELAY);
  }

  /** Save the board if it changed. prompt: a moment that matters (not just a pause in the work): the thumbnail too. */
  let saveRetryAt = 0; // a save the PC turned down (too large): the next try waits till then
  function saveNow(prompt = true) {
    clearTimeout(saveTimer);
    if (!host || loadingBoard || !boardId) return;
    if (prompt === false && performance.now() < saveRetryAt) { saveTimer = setTimeout(() => saveNow(false), saveRetryAt - performance.now()); return; }
    // A team board: every one of this student's own items gets an id, so their teammates' boards can follow each one.
    if (teamBoard) for (const p of pages) for (const it of p.items) if (!it.by && !it.id) it.id = newId();
    // Marking: so is every new mark of the teacher's (mark-host.js follows each one to the PC).
    if (marking) for (const p of pages) for (const it of p.items) if (!locked(it) && !it.tid && !it.id) it.id = newId();
    const state = { pages, cur };
    const json = JSON.stringify(state);
    const changed = json !== lastSavedJson;
    const urgent = prompt !== false; // (also an event, as a pagehide listener)
    if (!changed && !(urgent && thumbBehind)) return;
    const msg = { type: 'boardSave', id: boardId, name: boardName, state, images: {} };
    // The teacher's pictures (a page the teacher sent) go by name: the PC already has them.
    if (changed) for (const [id, url] of imageData) if (!sentImages.has(id)) { const name = pcImages.get(id); if (name) (msg.refs ||= {})[id] = name; else msg.images[id] = url; }
    if (urgent || performance.now() - lastThumbAt >= THUMB_EVERY) {
      const t = thumbnail();
      lastThumbAt = performance.now();
      thumbBehind = false;
      if (t !== lastThumb) { msg.thumb = t; lastThumb = t; }
    } else thumbBehind = true;
    if (!changed && !msg.thumb) return;
    post(msg);
    for (const id of Object.keys(msg.images)) sentImages.add(Number(id));
    for (const id of Object.keys(msg.refs || {})) sentImages.add(Number(id));
    lastSavedJson = json;
    setSaveState('Saving…');
  }

  /** A small picture of the board: its first page (a student's: the page they're on, for the teacher's grid). */
  function thumbnail() {
    const c = document.createElement('canvas');
    const w = student ? 400 : 320;
    c.width = w;
    c.height = Math.round(w * 9 / 16);
    const g = c.getContext('2d');
    g.setTransform(w / W, 0, 0, w / W, 0, 0);
    renderPage(g, student ? page() : pages[0]);
    return c.toDataURL('image/jpeg', 0.7);
  }

  function setSaveState(text) {
    $('#saveState').textContent = text;
  }

  function updateBoardUI() {
    $('#boardName').textContent = boardName;
    $('#boardsBtn').title = student ? `You joined the class as ${boardName}` : go ? `Boards: “${boardName}” is saved on this device` : `Boards: “${boardName}” is saved on this PC`;
  }

  function startNewBoard() {
    stylePopTucked = true; // (a board opens with the tool panel closed)
    saveNow(); // keep the current one first
    pages.length = 0;
    pages.push(newPage('white'));
    images.clear();
    imageData.clear();
    pcImages.clear();
    sentImages = new Set();
    nextImageId = 1;
    undoStack.length = redoStack.length = 0;
    boardId = newBoardId();
    boardName = defaultName();
    lastSavedJson = JSON.stringify({ pages, cur: 0 }); // an empty board isn't saved until something is added
    resetThumb();
    updateBoardUI();
    setSaveState('');
    goTo(0);
  }

  async function loadBoard(msg) {
    stylePopTucked = true; // (a board opens with the tool panel closed)
    loadingBoard = true;
    try {
      images.clear();
      imageData.clear();
      pcImages.clear();
      let maxId = 0;
      await Promise.all(Object.entries(msg.images || {}).map(([id, url]) => new Promise((resolve) => {
        const img = new Image();
        img.onload = () => { images.set(Number(id), img); imageData.set(Number(id), url); resolve(); };
        img.onerror = resolve; // a missing picture just doesn't draw
        img.src = url;
        maxId = Math.max(maxId, Number(id));
      })));
      sentImages = new Set([...imageData.keys()]);
      nextImageId = maxId + 1;
      pages.length = 0;
      pages.push(...(msg.state.pages && msg.state.pages.length ? msg.state.pages : [newPage('white')]));
      undoStack.length = redoStack.length = 0;
      boardId = msg.id;
      boardName = msg.name || defaultName();
      lastSavedJson = JSON.stringify({ pages, cur: Math.min(msg.state.cur || 0, pages.length - 1) });
      resetThumb();
    } finally {
      loadingBoard = false;
    }
    updateBoardUI();
    setSaveState('Saved');
    if (ensureQids()) scheduleSave(); // (a board from before: its questions get their ids, kept with it)
    goTo(Math.min(msg.state.cur || 0, pages.length - 1));
  }

  // Boards menu
  const boardsMenu = $('#boardsMenu');
  $('#boardsBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    if (!boardsMenu.hidden) { boardsMenu.hidden = true; return; }
    if (student || marking) return; // a student's board is just theirs: no saved boards to choose from
    if (!host) { toast('Saving boards works inside PadLink on the PC.'); return; }
    saveNow();
    $('#boardsList').innerHTML = '<div class="empty">Loading saved boards…</div>';
    $('#currentBoard').textContent = boardName;
    $('#boardsFind').value = '';
    $('#boardsMore').open = false;
    boardsMenu.hidden = false;
    const r = e.currentTarget.getBoundingClientRect();
    boardsMenu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - boardsMenu.offsetWidth - 8))}px`;
    boardsMenu.style.top = `${r.bottom + 6}px`;
    post({ type: 'boardList' });
  });
  document.addEventListener('pointerdown', (e) => {
    if (!boardsMenu.hidden && !boardsMenu.contains(e.target) && !$('#boardsBtn').contains(e.target)) boardsMenu.hidden = true;
  }, true);

  $('#renameBoard').addEventListener('click', () => {
    const name = prompt('Name this board', boardName);
    if (!name || !name.trim()) return;
    boardName = name.trim().slice(0, 80);
    $('#currentBoard').textContent = boardName;
    updateBoardUI();
    lessonBoardChanged();
    lastSavedJson = ''; // force a save so the new name is stored
    saveNow();
  });
  $('#newBoard').addEventListener('click', () => {
    boardsMenu.hidden = true;
    startNewBoard();
    toast('Started a new board. The previous one is saved.');
  });
  $('#copyBoard').addEventListener('click', () => {
    boardsMenu.hidden = true;
    saveNow();
    const name = `${boardName} (copy)`;
    post({ type: 'boardSave', id: newBoardId(), name, state: { pages, cur }, images: Object.fromEntries(imageData), thumb: thumbnail() });
    toast(`Saved a copy: “${name}”. You’re still on this board.`);
  });
  $('#openBoardsFolder').addEventListener('click', () => post({ type: 'openBoardsFolder' }));
  // A board as one file (.padlink): pages and every picture, to keep anywhere and double-click to open.
  $('#exportBoard').addEventListener('click', () => {
    boardsMenu.hidden = true;
    finishText();
    saveNow();
    if (PadEngine.hasStudentWork({ pages })) fileDialog(); // (a class wall: says first that its notes stay behind)
    else exportBoard();
  });
  /** The file is the teacher's lesson only: nothing students made goes in it (a class wall goes empty), whoever it's for. */
  function exportBoard() {
    $('#fileDialog').hidden = true;
    const wallHere = !!page().wall || PadEngine.wallNotesIn({ pages: [page()] }) > 0; // (the small picture would show its notes)
    post({ type: 'boardExport', name: boardName, state: PadEngine.withoutStudentWork({ pages, cur }), images: Object.fromEntries(imageData), thumb: wallHere ? null : thumbnail() });
  }
  function fileDialog() {
    const walls = pages.filter((p) => p.wall), notes = PadEngine.wallNotesIn({ pages }), many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
    $('#filePages').textContent = `Your ${many(pages.length, 'page')}`;
    $('#fileWalls').textContent = walls.length > 1 ? 'Empty class walls' : 'An empty class wall';
    $('#fileWallNote').textContent = walls.length === 1 && canReportWalls()
      ? `Page ${pages.indexOf(walls[0]) + 1} has ${many(notes, 'note')}. Save ${notes === 1 ? 'it' : 'them'} as a PDF for yourself.`
      : canReportWalls() ? 'Class tools → Class wall saves each wall as a PDF for you.' : 'Your own copy of this board keeps them.';
    $('#fileWallPdf').hidden = !(walls.length === 1 && canReportWalls());
    $('#fileDialog').hidden = false;
    $('#fileSave').focus({ preventScroll: true });
  }
  const canReportWalls = () => teacherBoard && (!go || classHost);
  $('#fileSave').addEventListener('click', exportBoard);
  $('#fileWallPdf').addEventListener('click', () => post({ type: 'class', msg: { t: 'wallReport', ids: pages.filter((p) => p.wall).map((p) => p.wall.id), names: true } }));
  $('#fileCancel').addEventListener('click', () => { $('#fileDialog').hidden = true; });
  $('#exportAllBoards').addEventListener('click', () => {
    boardsMenu.hidden = true;
    finishText();
    saveNow(); // this board as it is now goes with the rest
    post({ type: 'boardExportAll' });
  });
  $('#importBoardFile').addEventListener('click', () => {
    boardsMenu.hidden = true;
    saveNow(); // this one stays saved
    post({ type: 'boardImportFile' });
  });

  // PadLink Go: boards prepared on the teacher's iPad or iPhone are sent here. Pairing a device (once) needs this PC's
  // QR code (Remote mode's link and a one-time code, made by MainForm) and Allow on this PC.
  const goDialog = $('#goDialog');
  $('#goBoards').addEventListener('click', () => {
    boardsMenu.hidden = true;
    $('#goQr').removeAttribute('src');
    $('#goPairNote').textContent = 'Making a pairing code…';
    $('#goPairNote').className = 'sub';
    goDialog.hidden = false;
    post({ type: 'goPair', refresh: true }); // the code PadLink's window shows now
  });
  $('#goNewCode').addEventListener('click', () => post({ type: 'goPair' })); // a new code, here and in the window
  const closeGoDialog = () => { goDialog.hidden = true; post({ type: 'goPairClosed' }); };
  $('#goClose').addEventListener('click', closeGoDialog);
  goDialog.addEventListener('pointerdown', (e) => { if (e.target === goDialog) closeGoDialog(); });
  function showGoPair(msg) {
    const note = $('#goPairNote');
    $('#goPairBox').classList.toggle('off', !msg.qr);
    if (msg.qr) $('#goQr').src = msg.qr;
    note.textContent = msg.error || (msg.qr ? (window.PADLINK_DESK ? 'The code works once, for 10 minutes (New code: now). Then on the iPad: Control the classroom screen.' : 'The same code as in PadLink’s window. It changes every 10 minutes (New code: now).') : '');
    note.className = msg.error ? 'sub warn' : 'sub';
    $('#goNewCode').hidden = !msg.qr;
    const list = $('#goDevices');
    list.innerHTML = '';
    if (!msg.devices || !msg.devices.length) { list.innerHTML = '<div class="empty">None yet.</div>'; return; }
    for (const d of msg.devices) {
      const row = document.createElement('div');
      row.className = 'go-device';
      const text = document.createElement('span');
      const name = document.createElement('b');
      name.textContent = d.name;
      const info = document.createElement('small');
      info.textContent = d.sendOnly ? `Sends boards only · last used ${d.lastSeen}` : `Last used ${d.lastSeen}`;
      text.append(name, info);
      const forget = document.createElement('button');
      forget.textContent = 'Forget';
      forget.addEventListener('click', () => {
        if (!confirm(`Forget “${d.name}”? It will need to connect again (scan the code, Allow). Boards it sent stay.`)) return;
        post({ type: 'goForget', hash: d.hash });
      });
      row.append(text, forget);
      list.appendChild(row);
    }
  }
  /** A board arrived from PadLink Go: say so; if it's the one open (and unchanged here), show the new version. */
  function boardArrived(msg) {
    toast(`“${msg.name}” arrived from PadLink Go${msg.copy ? ' as a copy (you had changed it here)' : ''}. It's in Boards.`, 6000);
    if (!msg.copy && msg.id === boardId) { saveNow(); post({ type: 'boardOpen', id: msg.id }); }
    if (!boardsMenu.hidden) post({ type: 'boardList' });
    if (!goDialog.hidden) post({ type: 'goPair', refresh: true });
  }

  $('#boardsFind').addEventListener('input', () => showBoards(boardsShown));
  $('#boardsFind').addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); }); // (letters are tools elsewhere)
  let boardsShown = [];
  function showBoards(list) {
    boardsShown = list;
    const box = $('#boardsList'), find = $('#boardsFind');
    box.innerHTML = '';
    let others = list.filter((b) => b.id !== boardId);
    find.hidden = others.length < 6;
    if (find.hidden) find.value = '';
    const words = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length) {
      others = others.filter((b) => words.every((w) => b.name.toLowerCase().includes(w)));
      if (!others.length) { box.innerHTML = '<div class="empty">No board has that in its name.</div>'; return; }
    }
    if (!others.length) { box.innerHTML = '<div class="empty">No other boards yet. Each board saves itself as you work: start a New board, and this one shows up here to open again.</div>'; return; }
    for (const b of others) {
      const row = document.createElement('div');
      row.className = 'board-row';
      const open = document.createElement('button');
      open.className = 'board-open';
      if (b.thumb) { const im = document.createElement('img'); im.src = b.thumb; im.alt = ''; open.appendChild(im); }
      const text = document.createElement('span');
      const name = document.createElement('b');
      name.textContent = b.name;
      const info = document.createElement('small');
      info.textContent = `${b.modified} · ${b.pages} page${b.pages === 1 ? '' : 's'}`;
      text.append(name, info);
      open.appendChild(text);
      open.addEventListener('click', () => {
        saveNow();
        boardsMenu.hidden = true;
        toast('Opening ' + b.name + '…');
        post({ type: 'boardOpen', id: b.id });
      });
      const del = document.createElement('button');
      del.className = 'board-del';
      del.title = 'Delete this board';
      del.setAttribute('aria-label', 'Delete ' + b.name);
      del.innerHTML = '<svg class="i"><use href="#b-trash"/></svg>';
      del.addEventListener('click', () => {
        if (!confirm(`Delete “${b.name}”? This can't be undone.`)) return;
        post({ type: 'boardDelete', id: b.id });
      });
      row.append(open, del);
      box.appendChild(row);
    }
  }

  // ---------- Student Mode: pages the teacher sends ----------
  /** Send my page: a copy of this page (and the pictures on it) for every student's own board. */
  function sendPageToStudents() {
    finishText();
    const p = page();
    const copy = JSON.parse(JSON.stringify(p));
    delete copy.sent;
    delete copy.poll; delete copy.polls; // the page's polls (and their correct answers) are the teacher's
    delete copy.wall; // a class wall's names too
    for (const it of copy.items) if (it.lock) it.by = 'lesson'; // locked: stays as the teacher left it (no Unlock for students)
    for (const it of copy.items) if (it.wh || it.wc) Object.assign(it, wallShown(it)); // a class wall's note the teacher hid, or a covered wall
    const ids = new Set();
    if (p.doc) ids.add(p.doc.img);
    for (const it of p.items) imagesIn(it, ids);
    const imgs = {};
    for (const id of ids) { const url = imageData.get(id); if (url) imgs[id] = url; }
    post({ type: 'forStudents', page: copy, images: imgs });
  }

  /** A student's board: the teacher sent a page. It's added at the end (once), and shown. A page of the lesson (src: the
   *  teacher's page) goes in its place among the lesson's pages instead, without moving the student; a newer copy of one
   *  the board has swaps in the teacher's marks and keeps the student's own. */
  const lessonImages = new Map(); // the teacher's pictures already on this board: "id:length" -> this board's id
  const lessonById = new Map();   // ... and by the teacher's id alone (a newer copy of a page sends only new pictures)
  let pendingLead = null;
  async function addSentPage(msg) {
    const p = msg.page;
    if (!p || !Array.isArray(p.items) || pages.some((q) => q.sent === msg.sid)) return;
    const ids = new Map(); // the teacher's picture ids -> this board's
    for (const [id, url] of Object.entries(msg.images || {})) {
      const known = msg.src ? lessonImages.get(`${id}:${url.length}`) : undefined;
      if (known != null && images.has(known)) { ids.set(Number(id), known); lessonById.set(Number(id), known); continue; }
      try {
        const mine = (await addImage(url)).id;
        ids.set(Number(id), mine);
        const name = msg.refs && msg.refs[id];
        if (typeof name === 'string') pcImages.set(mine, name); // saved by name, not sent back to the PC
        if (msg.src) { lessonImages.set(`${id}:${url.length}`, mine); lessonById.set(Number(id), mine); }
      } catch { /* a picture that can't load just doesn't draw */ }
    }
    const fix = (it) => {
      if (it.type === 'image') it.img = ids.get(it.img) ?? (msg.src ? lessonById.get(it.img) : undefined) ?? -1;
      else if (it.type === 'group') it.items.forEach(fix);
    };
    p.items.forEach(fix);
    if (p.doc) p.doc.img = ids.get(p.doc.img) ?? (msg.src ? lessonById.get(p.doc.img) : undefined) ?? -1;
    p.sent = msg.sid;
    p.h = p.h || H;
    p.bg = p.bg || 'white';
    if (msg.src) { lessonPage(p, msg); return; }
    const empty = !teamBoard && pages.length === 1 && !pages[0].items.length && !pages[0].doc; // a new board: this page instead (a team board keeps its pages as the PC has them)
    if (empty) pages[0] = p;
    else pages.push(p);
    goTo(pages.length - 1);
    scheduleSave();
    toast(empty ? 'Your teacher sent you a page to work on.' : `Your teacher sent you a page to work on: it’s page ${pages.length}.`, 6000);
  }

  function lessonPage(p, msg) {
    p.src = msg.src;
    p.order = msg.order | 0;
    const at = pages.findIndex((q) => q.src === msg.src);
    if (at >= 0) {
      const q = pages[at];
      // The teacher's things swap in fresh, except the cards this student has moved: those stay where they put them.
      const moved = new Map();
      for (const it of q.items) if (it.by === 'lesson' && it.free && it.moved && it.lid != null) moved.set(String(it.lid), it);
      const fresh = p.items.map((it) => (it.free && it.lid != null && moved.has(String(it.lid)) ? moved.get(String(it.lid)) : it));
      q.items = fresh.concat(q.items.filter((it) => it.by !== 'lesson'));
      q.doc = p.doc;
      q.bg = p.bg;
      q.h = Math.max(q.h || H, p.h);
      q.sent = p.sent;
      q.order = p.order;
      if (at === cur) renderBase(); else scheduleSave();
    } else if (pages.length === 1 && !pages[0].items.length && !pages[0].doc && !pages[0].src) {
      pages[0] = p; // a new board: the lesson instead of the blank page
      goTo(0);
    } else {
      let i = pages.findIndex((q) => q.src && q.order > p.order);
      if (i < 0) i = pages.length;
      pages.splice(i, 0, p);
      if (i <= cur) cur++; // the student stays on the page they're on
      renderBase();
    }
    if (pendingLead === msg.src) lessonLead(msg.src);
  }

  /** The teacher hid a page: it leaves this board. Anything the student wrote on it stays, without the teacher's part.
   * keep: the page is only outside the pages chosen for their own pace (not secret): one they wrote on stays whole. */
  function lessonUnpage(src, keep = false) {
    const at = pages.findIndex((q) => q.src === src);
    if (at < 0) return;
    const q = pages[at];
    if (keep && q.items.some((it) => !it.by)) return;
    if (q.items.some((it) => !it.by)) {
      q.items = q.items.filter((it) => it.by !== 'lesson');
      q.doc = null;
      delete q.src;
      delete q.sent;
      if (at === cur) renderBase(); else scheduleSave();
      return;
    }
    pages.splice(at, 1);
    if (!pages.length) pages.push(newPage('white'));
    goTo(at < cur ? cur - 1 : Math.min(cur, pages.length - 1));
  }

  /** You lead, Let them draw: to this student's copy of the teacher's page (once it's here). */
  function lessonLead(src) {
    const at = pages.findIndex((q) => q.src === src);
    if (at < 0) { pendingLead = src; return; }
    pendingLead = null;
    if (at !== cur) goTo(at);
    toast(studentOff.has('move') ? '✏️ Your turn: write on this page.' : '🧭 Work at your own pace: ‹ and › below take you through the pages.', 5000);
  }

  /** Marking a student's board: their work (and their teammates') as it is now, in place of what's locked here; the
   *  teacher's own marks stay as they are. A page the student added comes in too. */
  async function markOthers(m) {
    if (!marking || !Array.isArray(m.pages)) return;
    for (const [id, url] of Object.entries(m.images || {})) {
      const n = Number(id);
      if (images.has(n)) continue;
      await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => { images.set(n, img); imageData.set(n, url); nextImageId = Math.max(nextImageId, n + 1); resolve(); };
        img.onerror = resolve;
        img.src = url;
      });
    }
    m.pages.forEach((fp, i) => {
      let p = pages[i];
      if (!p) { p = newPage(fp.bg || 'white'); pages.push(p); }
      p.bg = fp.bg || 'white';
      p.h = Math.max(fp.h || H, p.h || H);
      p.doc = fp.doc || null;
      p.items = (fp.items || []).concat(p.items.filter((it) => !locked(it)));
    });
    renderBase();
  }

  // ---------- a student's board shown to the class (from the teacher's grid of student boards) ----------
  const shown = { el: null, canvas: null, msg: null, images: new Map() };
  function showStudent(msg) {
    if (msg.off) {
      if (shown.el) shown.el.hidden = true;
      shown.msg = null;
      return;
    }
    if (!shown.el) {
      shown.el = document.createElement('div');
      shown.el.className = 'shown-board';
      shown.el.innerHTML = '<div class="shown-bar"><svg class="shown-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/></svg><b class="shown-title"></b><span class="shown-page"></span><button class="shown-stop">Stop showing</button></div><div class="shown-stage"><canvas></canvas></div>';
      document.body.appendChild(shown.el);
      shown.canvas = shown.el.querySelector('canvas');
      shown.el.querySelector('.shown-stop').addEventListener('click', () => post({ type: 'stopShowing' }));
      // The Laser tool works over the board on show too (the class sees it there, and on their screens).
      const stage = shown.el.querySelector('.shown-stage');
      let lasering = false;
      stage.addEventListener('pointerdown', (e) => {
        if (tool !== 'laser' || e.button !== 0) return;
        e.preventDefault();
        lasering = true;
        try { stage.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
        laserAt([laserPoint(e)], true);
      });
      stage.addEventListener('pointermove', (e) => {
        if (!lasering) return;
        const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
        laserAt((events.length ? events : [e]).map(laserPoint), true);
      });
      for (const type of ['pointerup', 'pointercancel']) stage.addEventListener(type, () => { if (lasering) { lasering = false; laserAt([], false); } });
      addEventListener('resize', () => { if (shown.msg) drawShown(); });
    }
    if (!shown.msg || shown.msg.key !== msg.key) shown.images.clear(); // another student: their pictures
    shown.msg = msg;
    shown.el.hidden = false;
    shown.el.querySelector('.shown-title').textContent = msg.name ? `${msg.name}’s board` : 'A student’s board';
    shown.el.querySelector('.shown-page').textContent = msg.pages > 1 ? `Page ${msg.pageNo} of ${msg.pages}` : '';
    const loads = Object.entries(msg.images || {}).filter(([id]) => !shown.images.has(Number(id))).map(([id, url]) => new Promise((done) => {
      const img = new Image();
      img.onload = img.onerror = done;
      img.src = url;
      shown.images.set(Number(id), img);
    }));
    Promise.all(loads).then(() => { if (shown.msg === msg) drawShown(); });
    drawShown();
  }
  function drawShown() {
    const m = shown.msg, c = shown.canvas;
    if (!m || !c) return;
    const stage = shown.el.querySelector('.shown-stage');
    const p = m.page || { items: [] };
    const roomW = stage.clientWidth - 48, roomH = stage.clientHeight - 48;
    const w = Math.max(200, Math.min(roomW, roomH * W / H)), k = w / W, h = (p.h || H) * k;
    const dpr = window.devicePixelRatio || 1;
    c.style.width = `${w}px`;
    c.style.height = `${h}px`;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const g = c.getContext('2d');
    g.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
    // The engine draws this board's pictures; the student's, just while drawing theirs.
    const hooks = PadEngine.configure({});
    const own = hooks.image;
    PadEngine.configure({ image: (id) => shown.images.get(id) || null });
    try { PadEngine.renderPage(g, { bg: p.bg || 'white', h: p.h || H, doc: p.doc, items: p.items || [] }); }
    catch (e) { console.warn('Showing a student board:', e); }
    finally { PadEngine.configure({ image: own }); }
    shownScroll(m.scroll ?? 0);
  }

  // ---------- boards side by side (Compare, from the teacher's grid of student boards) ----------
  // 2 to 4 boards, each the page that student is on, live; labelled A–D (names only if the teacher turned them on).
  const cmp = { el: null, msg: null, images: new Map() }; // images: "key/id" -> Image
  function showCompare(msg) {
    if (msg.off || !Array.isArray(msg.boards) || !msg.boards.length) {
      if (cmp.el) cmp.el.hidden = true;
      cmp.msg = null;
      return;
    }
    if (!cmp.el) {
      cmp.el = document.createElement('div');
      cmp.el.className = 'shown-board compare-boards';
      cmp.el.innerHTML = '<div class="shown-bar"><svg class="shown-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="4" width="8" height="7" rx="1.5"/><rect x="3" y="13" width="8" height="7" rx="1.5"/><rect x="13" y="13" width="8" height="7" rx="1.5"/></svg><b class="shown-title"></b><span class="shown-page"></span><button class="shown-stop">Stop comparing</button></div><div class="compare-grid"></div>';
      document.body.appendChild(cmp.el);
      cmp.el.querySelector('.shown-stop').addEventListener('click', () => post({ type: 'class', msg: { t: 'studentsCompareStop' } }));
      addEventListener('resize', () => { if (cmp.msg) drawCompare(); });
    }
    cmp.msg = msg;
    cmp.el.hidden = false;
    cmp.el.querySelector('.shown-title').textContent = msg.title || `Comparing ${msg.boards.length} boards`;
    cmp.el.querySelector('.shown-page').textContent = msg.named ? '' : 'Names hidden';
    const loads = [];
    for (const b of msg.boards) for (const [id, url] of Object.entries(b.images || (b.imgKey ? msg.images : null) || {})) {
      const k = `${b.imgKey || b.key}/${id}`;
      if (cmp.images.has(k) && cmp.images.get(k).src === url) continue;
      loads.push(new Promise((done) => { const img = new Image(); img.onload = img.onerror = done; img.src = url; cmp.images.set(k, img); }));
    }
    Promise.all(loads).then(() => { if (cmp.msg === msg) drawCompare(); });
    drawCompare();
  }
  function drawCompare() {
    const m = cmp.msg;
    if (!m) return;
    const grid = cmp.el.querySelector('.compare-grid');
    const n = m.boards.length;
    grid.dataset.n = n;
    grid.classList.toggle('many', n > 9); // (Show all: a scrolling grid)
    while (grid.children.length > n) grid.lastChild.remove();
    while (grid.children.length < n) {
      const cell = document.createElement('div');
      cell.className = 'compare-cell';
      cell.innerHTML = '<div class="compare-head"><b class="compare-label"></b><span class="compare-name"></span></div><div class="compare-stage"><canvas></canvas><div class="compare-answer" hidden></div></div>';
      grid.appendChild(cell);
    }
    const hooks = PadEngine.configure({});
    const own = hooks.image;
    m.boards.forEach((b, i) => {
      const cell = grid.children[i];
      cell.querySelector('.compare-label').textContent = b.label;
      cell.querySelector('.compare-name').textContent = b.name || '';
      const stage = cell.querySelector('.compare-stage'), c = cell.querySelector('canvas');
      // During a poll: a typed answer or a pick, as big words (a drawing comes as a page, drawn below)
      const words = cell.querySelector('.compare-answer');
      const said = b.answer && b.answer.kind !== 'draw' ? b.answer : null;
      words.hidden = !said;
      c.hidden = !!said;
      if (said) {
        words.textContent = '';
        if (said.pick) {
          const big = document.createElement('b'); big.className = 'compare-pick'; big.textContent = said.pick; words.appendChild(big);
          if (said.words) { const w = document.createElement('span'); w.textContent = said.words; words.appendChild(w); }
        } else if (said.text) {
          const t = document.createElement('p'); t.className = 'compare-text' + (said.typing ? ' typing' : ''); t.textContent = said.text; words.appendChild(t);
        } else {
          const e = document.createElement('span'); e.className = 'compare-none'; e.textContent = 'No answer yet'; words.appendChild(e);
        }
        return;
      }
      const p = b.page || { items: [] };
      const roomW = stage.clientWidth - 8, roomH = stage.clientHeight - 8;
      const w = Math.max(120, Math.min(roomW, roomH * W / H)), k = w / W, h = Math.min((p.h || H) * k, roomH);
      const dpr = window.devicePixelRatio || 1;
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      const g = c.getContext('2d');
      g.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
      PadEngine.configure({ image: (id) => cmp.images.get(`${b.imgKey || b.key}/${id}`) || null });
      try { PadEngine.renderPage(g, { bg: p.bg || 'white', h: p.h || H, doc: p.doc, items: p.items || [] }); }
      catch (e) { console.warn('Comparing boards:', e); }
    });
    PadEngine.configure({ image: own });
  }

  /** Scroll the board on show to where the teacher is looking (a share of the page's height from the top). */
  function shownScroll(y) {
    if (!shown.msg || !shown.canvas || !Number.isFinite(y)) return;
    shown.msg.scroll = y;
    shown.el.querySelector('.shown-stage').scrollTop = y * shown.canvas.offsetHeight;
  }

  /** A student's board: the teacher's mark (added once, on its page) or the teacher taking one back. */
  let teacherNoted = -Infinity;
  function teacherInk(m) {
    if (m.op === 'add' && m.item && m.tid) {
      if (pages.some((p) => p.items.some((it) => it.tid === m.tid))) return; // already here
      const i = Math.max(0, Math.min(pages.length - 1, m.page | 0));
      pages[i].items.push(m.item);
      if (i === cur) renderBase();
      scheduleSave();
      if (m.item.by === 'teacher' && performance.now() - teacherNoted > 20000) { // not for every stroke (nor a teammate's)
        teacherNoted = performance.now();
        toast(i === cur ? 'Your teacher wrote on your board.' : `Your teacher wrote on page ${i + 1} of your board.`, 5000);
      }
    } else if (m.op === 'update' && m.item && m.tid) {
      // A teammate changed one of their marks (moved it, typed in it): in its place.
      let found = false;
      pages.forEach((p, i) => {
        const at = p.items.findIndex((it) => it.tid === m.tid);
        if (at < 0) return;
        p.items[at] = m.item;
        found = true;
        if (i === cur) renderBase();
      });
      if (!found) return teacherInk({ ...m, op: 'add' });
      scheduleSave();
    } else if (m.op === 'eraseOwn' && m.id != null) {
      // The teacher took away one of this student's own marks on the team board.
      pages.forEach((p, i) => {
        const at = p.items.findIndex((it) => !it.by && String(it.id) === String(m.id));
        if (at < 0) return;
        p.items.splice(at, 1);
        if (i === cur) renderBase();
        scheduleSave();
      });
    } else if (m.op === 'erase' && m.tid) {
      pages.forEach((p, i) => {
        const at = p.items.findIndex((it) => it.tid === m.tid);
        if (at < 0) return;
        p.items.splice(at, 1);
        if (i === cur) renderBase();
        scheduleSave();
      });
    }
  }

  // Save right away when the board is hidden or PadLink closes it.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
  window.addEventListener('pagehide', saveNow);

  // ---------- import ----------
  function addImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const id = nextImageId++;
        images.set(id, img);
        imageData.set(id, dataUrl); // kept for saving the board
        resolve({ id, img });
      };
      img.onerror = reject;
      img.src = dataUrl;
    });
  }

  /** Fit w×h inside the box, centred. */
  function fit(w, h, bw, bh, bx = 0, by = 0) {
    const k = Math.min(bw / w, bh / h);
    return { x: bx + (bw - w * k) / 2, y: by + (bh - h * k) / 2, w: w * k, h: h * k };
  }

  async function placeImage(dataUrl, offset = 0) {
    if (!allowed('pictures')) return;
    const { id, img } = await addImage(dataUrl);
    const box = fit(img.naturalWidth, img.naturalHeight, W * 0.6, H * 0.6, W * 0.2, H * 0.2);
    // Don't upscale small pictures past their real size.
    if (box.w > img.naturalWidth) Object.assign(box, fit(img.naturalWidth, img.naturalHeight, img.naturalWidth, img.naturalHeight, (W - img.naturalWidth) / 2, (H - img.naturalHeight) / 2));
    // In view, also when a tall page is scrolled down.
    const item = { type: 'image', img: id, x: box.x + offset, y: box.y + offset + view.y, w: box.w, h: box.h };
    pushUndo();
    page().items.push(item);
    growFor(item.y + item.h);
    setTool('select');
    select(item);
    renderBase();
  }

  // Add: a picture or PDF from this PC or device, or Google Drive (in PadLink Go the device's chooser still opens
  // straight from a tap: the first choice's).
  let goAdd = null;
  const showAdd = (on) => { goAdd.hidden = !on; $('#import').setAttribute('aria-expanded', String(on)); };
  if (go || (host && !student)) {
    goAdd = document.createElement('div');
    goAdd.className = 'go-add-menu';
    goAdd.hidden = true;
    goAdd.setAttribute('role', 'menu');
    goAdd.innerHTML = `
      <button data-goadd="file" role="menuitem"><svg class="i"><use href="#b-import"/></svg><span>${go ? 'Photo, picture or PDF' : 'Picture or PDF'}<small>${!go ? 'From this PC' : window.PADLINK_DESK ? 'From this computer' : 'From Photos, the camera or Files'}</small></span></button>
      <button data-goadd="drive" role="menuitem"><span class="drive-logo">${window.PadDrive ? PadDrive.LOGO : ''}</span><span>Google Drive<small>${go ? 'Needs the internet, not the PC' : 'Slides, Docs, PDFs and pictures'}</small></span></button>
      ${lessonBoard ? `<button data-goadd="ready" role="menuitem"><svg class="i"><use href="#b-ready"/></svg><span>Ready-made page<small>Lab sheet, Venn, KWL, data table…</small></span></button>
      <button data-goadd="vocab" role="menuitem"><svg class="i"><use href="#b-cards"/></svg><span>Vocabulary words<small>Flashcards, matching and a quiz</small></span></button>` : ''}`;
    document.body.appendChild(goAdd);
    goAdd.querySelector('[data-goadd=file]').addEventListener('click', () => { showAdd(false); post({ type: 'import' }); });
    goAdd.querySelector('[data-goadd=drive]').addEventListener('click', () => { showAdd(false); $('#driveDialog').hidden = false; });
    goAdd.querySelector('[data-goadd=ready]')?.addEventListener('click', () => { showAdd(false); openReady(); });
    goAdd.querySelector('[data-goadd=vocab]')?.addEventListener('click', () => { showAdd(false); openVocab(false); });
    document.addEventListener('pointerdown', (e) => { if (!goAdd.hidden && !goAdd.contains(e.target) && !e.target.closest('#import')) showAdd(false); }, true);
    goAdd.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); showAdd(false); $('#import').focus({ preventScroll: true }); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault(); e.stopPropagation();
      const all = [...goAdd.querySelectorAll('button')], i = all.indexOf(document.activeElement);
      all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus();
    });
  }
  $('#import').addEventListener('click', () => {
    if (goAdd) {
      const r = $('#import').getBoundingClientRect();
      goAdd.style.top = `${r.bottom + 8}px`;
      goAdd.style.left = `${Math.max(8, Math.min(innerWidth - 268, r.right - 260))}px`;
      showAdd(goAdd.hidden);
      return;
    }
    if (host) post({ type: 'import' });
    else $('#fileFallback').click(); // plain browser: images only
  });
  $('#fileFallback').addEventListener('change', async (e) => {
    let offset = 0;
    for (const file of e.target.files) {
      const url = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
      await placeImage(url, offset);
      offset += 30;
    }
    e.target.value = '';
  });

  // PDF page picker
  let pdf = null; // { id, name, pageCount, sizes, chosen: Set, placement, insertAt, added, offset }
  let pdfWork = Promise.resolve(); // the pages arriving, added one after another

  function openPicker(msg) {
    pdf = { id: msg.id, name: msg.name, pageCount: msg.pageCount, sizes: msg.sizes, chosen: new Set() };
    pickPv.reset();
    for (let i = 0; i < msg.pageCount; i++) pdf.chosen.add(i);
    if (msg.auto === 'pad') return; // picked on the pad: its pages are chosen there (padAdd 'pages')
    if (msg.auto) { startAdding(msg.auto === 'images' ? 'images' : 'pages'); return; } // nothing to choose: every page
    $('#pickerTitle').textContent = `Import “${msg.name}” · ${msg.pageCount} page${msg.pageCount === 1 ? '' : 's'}`;
    $('#pickRange').value = '';
    const thumbs = $('#thumbs');
    thumbs.innerHTML = '';
    for (let i = 0; i < msg.pageCount; i++) {
      const t = document.createElement('div');
      t.className = 'thumb on';
      t.dataset.index = i;
      const [w, h] = msg.sizes[i];
      t.style.setProperty('--ar', String(w / h));
      t.innerHTML = `<img alt=""><span>${i + 1}</span><button type="button" class="thumb-zoom" title="See this page bigger" aria-label="See page ${i + 1} bigger"><svg class="i"><use href="#b-full"/></svg></button>`;
      t.addEventListener('click', (e) => {
        if (e.target.closest('.thumb-zoom')) { pickPv.open(i); return; }
        if (pdf.chosen.has(i)) pdf.chosen.delete(i); else pdf.chosen.add(i);
        syncPicker();
      });
      t.addEventListener('dblclick', () => pickPv.open(i)); // (its two clicks ticked it and back: unchanged)
      thumbs.appendChild(t);
    }
    $('#picker').hidden = false;
    syncPicker();
  }

  /**
   * A page seen big before importing it (small writing on the little pictures is hard to read): ‹ › through the
   * pages, choose it here, tap the page to zoom in more. The PC (or PadLink Go) draws each one sharp when asked;
   * the little picture shows meanwhile.
   */
  function pagePreview(p, { count, thumbOf, chosen, toggle, ask }) {
    const box = $(`#${p}Preview`), img = $(`#${p}PvImg`), area = $(`#${p}PvBox`);
    let at = -1;
    const big = new Map(), asked = new Set();
    const want = (i) => { if (i >= 0 && i < count() && !asked.has(i)) { asked.add(i); ask(i); } };
    function show() {
      const n = count();
      $(`#${p}PvNo`).textContent = `Page ${at + 1} of ${n}`;
      img.src = big.get(at) || thumbOf(at) || '';
      const on = chosen(at);
      $(`#${p}PvChoose`).textContent = on ? '✓ Chosen' : 'Choose this page';
      $(`#${p}PvChoose`).classList.toggle('on', on);
      $(`#${p}PvPrev`).disabled = at <= 0;
      $(`#${p}PvNext`).disabled = at >= n - 1;
      want(at); want(at + 1); // (the next one ready too)
    }
    const go = (d) => { const n = at + d; if (n < 0 || n >= count()) return; at = n; area.classList.remove('zoom'); area.scrollTop = area.scrollLeft = 0; show(); };
    $(`#${p}PvPrev`).addEventListener('click', () => go(-1));
    $(`#${p}PvNext`).addEventListener('click', () => go(1));
    $(`#${p}PvChoose`).addEventListener('click', () => { toggle(at); show(); });
    $(`#${p}PvClose`).addEventListener('click', () => { box.hidden = true; at = -1; });
    img.addEventListener('click', () => area.classList.toggle('zoom'));
    let sx = null;
    area.addEventListener('pointerdown', (e) => { sx = area.classList.contains('zoom') ? null : e.clientX; });
    area.addEventListener('pointerup', (e) => { if (sx != null && Math.abs(e.clientX - sx) > 60) go(e.clientX < sx ? 1 : -1); sx = null; }); // a swipe
    document.addEventListener('keydown', (e) => {
      if (box.hidden) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { go(1); e.preventDefault(); e.stopPropagation(); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { go(-1); e.preventDefault(); e.stopPropagation(); }
      else if (e.key === 'Escape') { box.hidden = true; at = -1; e.preventDefault(); e.stopPropagation(); }
      else if (e.key === ' ' || e.key === 'Enter') { toggle(at); show(); e.preventDefault(); e.stopPropagation(); }
    }, true);
    return {
      open(i) { at = i; box.hidden = false; area.classList.remove('zoom'); show(); },
      reset() { big.clear(); asked.clear(); box.hidden = true; at = -1; },
      got(i, url) { big.set(i, url); if (i === at && !box.hidden) img.src = url; },
      thumb(i) { if (i === at && !box.hidden && !big.has(i)) img.src = thumbOf(i) || ''; },
      get open_() { return !box.hidden; },
    };
  }
  const pickPv = pagePreview('pick', {
    count: () => (pdf ? pdf.pageCount : 0),
    thumbOf: (i) => { const im = document.querySelector(`.thumb[data-index="${i}"] img`); return im && im.getAttribute('src'); },
    chosen: (i) => !!pdf && pdf.chosen.has(i),
    toggle: (i) => { if (!pdf) return; if (pdf.chosen.has(i)) pdf.chosen.delete(i); else pdf.chosen.add(i); syncPicker(); },
    ask: (i) => { if (pdf) post({ type: 'pdfPreview', id: pdf.id, index: i }); },
  });

  function syncPicker() {
    document.querySelectorAll('.thumb').forEach((t) => t.classList.toggle('on', pdf.chosen.has(Number(t.dataset.index))));
    const n = pdf.chosen.size;
    $('#pickCount').textContent = `${n} of ${pdf.pageCount} selected`;
    $('#pickAdd').textContent = n === 1 ? 'Add 1 page' : `Add ${n} pages`;
    $('#pickAdd').disabled = n === 0;
  }

  function closePicker(cancelled) {
    $('#picker').hidden = true;
    pickPv.reset();
    if (cancelled && pdf) { post({ type: 'pdfClose', id: pdf.id }); pdf = null; }
  }

  $('#pickAll').addEventListener('click', () => { for (let i = 0; i < pdf.pageCount; i++) pdf.chosen.add(i); syncPicker(); });
  $('#pickNone').addEventListener('click', () => { pdf.chosen.clear(); syncPicker(); });
  $('#pickRange').addEventListener('input', (e) => {
    // "1-3, 5, 8-" style ranges (1-based)
    const chosen = new Set();
    for (const part of e.target.value.split(/[,;\s]+/).filter(Boolean)) {
      const m = part.match(/^(\d*)\s*-\s*(\d*)$/);
      if (m) {
        const a = m[1] ? Number(m[1]) : 1;
        const b = m[2] ? Number(m[2]) : pdf.pageCount;
        for (let i = Math.max(1, a); i <= Math.min(pdf.pageCount, b); i++) chosen.add(i - 1);
      } else if (/^\d+$/.test(part)) {
        const i = Number(part);
        if (i >= 1 && i <= pdf.pageCount) chosen.add(i - 1);
      }
    }
    pdf.chosen = chosen;
    syncPicker();
  });
  $('#pickCancel').addEventListener('click', () => closePicker(true));
  $('#pickAdd').addEventListener('click', () => startAdding(document.querySelector('input[name=placement]:checked').value));
  /** Ask the PC for the chosen pages ("pages": each a new page; "images": pictures on this page). */
  function startAdding(placement) {
    pdf.placement = placement;
    pdf.insertAt = cur + 1;
    pdf.firstNew = null;
    pdf.added = 0;
    pdf.offset = 0;
    if (pdf.placement === 'images') pushUndo();
    $('#pickAdd').disabled = true;
    $('#pickAdd').textContent = 'Adding…';
    post({ type: 'pdfPages', id: pdf.id, pages: [...pdf.chosen].sort((a, b) => a - b) });
  }

  async function addPdfPage(msg) {
    if (!pdf || msg.id !== pdf.id) return;
    const { id, img } = await addImage(msg.dataUrl);
    if (pdf.placement === 'pages') {
      const p = newPage('white');
      p.doc = { img: id, ...fit(img.naturalWidth, img.naturalHeight, W, H) };
      pages.splice(pdf.insertAt, 0, p);
      if (pdf.firstNew === null) pdf.firstNew = pdf.insertAt;
      pdf.insertAt++;
    } else {
      const box = fit(img.naturalWidth, img.naturalHeight, W * 0.45, H * 0.8, W * 0.05 + pdf.offset, H * 0.1 + pdf.offset / 2 + view.y);
      page().items.push({ type: 'image', img: id, ...box });
      growFor(box.y + box.h);
      pdf.offset += 40;
    }
    pdf.added++;
    $('#pickAdd').textContent = `Adding… ${pdf.added}/${pdf.chosen.size}`;
    $('#pageNo').textContent = `${cur + 1} / ${pages.length}`;
  }

  function finishPdf(msg) {
    if (!pdf || msg.id !== pdf.id) return;
    const done = pdf;
    post({ type: 'pdfClose', id: done.id });
    pdf = null;
    closePicker(false);
    if (done.placement === 'pages' && done.firstNew !== null) goTo(done.firstNew);
    else renderBase();
    toast(`Added ${done.added} page${done.added === 1 ? '' : 's'} from ${done.name}`);
  }

  // ---------- capture: PC screen, a window, a web page ----------

  const captureMenu = $('#captureMenu');
  let placement = 'page'; // 'page' = new whiteboard page, 'image' = picture on the current page

  function openCaptureMenu(x, y) {
    captureMenu.hidden = false;
    const w = captureMenu.offsetWidth, h = captureMenu.offsetHeight;
    captureMenu.style.left = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`;
    captureMenu.style.top = `${Math.max(8, Math.min(y, innerHeight - h - 8))}px`;
  }
  const closeCaptureMenu = () => { captureMenu.hidden = true; };

  $('#capture').addEventListener('click', (e) => {
    e.stopPropagation();
    if (!captureMenu.hidden) { closeCaptureMenu(); return; }
    const r = e.currentTarget.getBoundingClientRect();
    openCaptureMenu(r.left, r.bottom + 6);
  });
  // A right-click (or a long-press on the iPad) on the board opens nothing: the Capture menu lives on the Capture button only.
  live.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('pointerdown', (e) => {
    if (!captureMenu.hidden && !captureMenu.contains(e.target) && e.target.id !== 'capture') closeCaptureMenu();
  }, true);

  document.querySelectorAll('[data-place]').forEach((b) => b.addEventListener('click', () => {
    placement = b.dataset.place;
    document.querySelectorAll('[data-place]').forEach((x) => x.classList.toggle('on', x === b));
  }));

  document.querySelectorAll('[data-capture]').forEach((b) => b.addEventListener('click', () => {
    closeCaptureMenu();
    if (!host) { toast('Capturing works inside PadLink on the PC.'); return; }
    const kind = b.dataset.capture;
    if (kind === 'screen') {
      toast('Capturing the screen behind the board…');
      post({ type: 'captureScreen', placement });
    } else if (kind === 'window') {
      $('#windowList').innerHTML = '<div class="empty">Finding open windows…</div>';
      $('#windowsDialog').hidden = false;
      post({ type: 'listWindows' });
    } else {
      $('#urlDialog').hidden = false;
      $('#urlInput').value = '';
      $('#urlInput').focus();
    }
  }));

  function showWindowList(list) {
    const box = $('#windowList');
    box.innerHTML = '';
    if (!list.length) { box.innerHTML = '<div class="empty">No other open windows found.</div>'; return; }
    for (const w of list) {
      const b = document.createElement('button');
      const title = document.createElement('b');
      title.textContent = w.title;
      const app = document.createElement('small');
      app.textContent = w.app;
      b.append(title, app);
      b.addEventListener('click', () => {
        $('#windowsDialog').hidden = true;
        toast('Capturing ' + w.title + '…');
        post({ type: 'captureWindow', id: w.id, placement });
      });
      box.appendChild(b);
    }
  }
  $('#windowsCancel').addEventListener('click', () => { $('#windowsDialog').hidden = true; });

  $('#urlForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = $('#urlInput').value.trim();
    if (!url) return;
    $('#urlDialog').hidden = true;
    post({ type: 'captureUrl', url, placement: placement === 'page' ? 'pages' : 'image' });
  });
  $('#urlCancel').addEventListener('click', () => { $('#urlDialog').hidden = true; });

  /** A captured picture arrives from the PC. */
  async function addCapture(msg) {
    if (msg.placement === 'image') { await placeImage(msg.dataUrl); toast(msg.said || 'Added the capture to this page.'); return; }

    const { id, img } = await addImage(msg.dataUrl);
    const p = newPage('white');
    const fullH = img.naturalHeight * W / img.naturalWidth; // its height at the full page width
    if (msg.placement === 'pages' && fullH > H * 1.15) {
      // A long web page: one tall page, top to bottom, that scrolls.
      p.doc = { img: id, ...fit(img.naturalWidth, img.naturalHeight, W, MAX_H - GROW_BY) };
      p.doc.y = 0;
      p.h = Math.min(MAX_H, Math.max(H, Math.ceil(p.doc.h)));
    } else {
      p.doc = { img: id, ...fit(img.naturalWidth, img.naturalHeight, W, H) };
    }
    pages.splice(cur + 1, 0, p);
    goTo(cur + 1);
    toast(msg.said || (p.h > H ? 'Added the web page as one tall page. Scroll with two fingers or the mouse wheel.' : 'Added the capture as a new page. Draw on it!'));
  }

  // ---------- Add to the board, from the pad ----------
  // The pad's "Add to the board" panel: the PC screen, a window (the list goes to the pad in the board's state), a web
  // page, or a PDF or picture from the PC. Photos from the iPad or iPhone come straight from PadLink ('capture').
  let padWantsWindows = false;
  let padWindows = null;
  function padAdd(a) {
    const placement = a.place === 'image' ? 'image' : 'page';
    if (!host) { toast('Adding things works inside PadLink on the PC.'); return; }
    switch (a.kind) {
      case 'screen':
        toast('Capturing the screen behind the board…');
        post({ type: 'captureScreen', placement });
        break;
      case 'windows':
        padWantsWindows = true;
        padWindows = null;
        post({ type: 'listWindows' });
        break;
      case 'window':
        padWindows = null;
        reportState();
        toast('Capturing the window…');
        post({ type: 'captureWindow', id: a.id, placement });
        break;
      case 'ready': addReady(String(a.page || '')); break; // a ready-made page (ready.js)
      case 'nowindow':
        padWindows = null;
        reportState();
        break;
      case 'url':
        post({ type: 'captureUrl', url: a.url, placement: placement === 'page' ? 'pages' : 'image' });
        break;
      case 'import':
        post({ type: 'import' });
        break;
      case 'pages': // a Drive file's pages, chosen on the pad
        if (!pdf || pdf.id !== a.id) { toast('That file is no longer open. Pick it again from Google Drive.'); break; }
        pdf.chosen = new Set(a.pages.filter((i) => i >= 0 && i < pdf.pageCount));
        if (pdf.chosen.size) startAdding(placement === 'image' ? 'images' : 'pages');
        break;
      case 'nopages':
        if (pdf && pdf.id === a.id) closePicker(true);
        break;
      case 'preview': // the pad wants a page of that file big
        if (pdf && pdf.id === a.id && Number.isInteger(a.index)) post({ type: 'pdfPreview', id: a.id, index: a.index, toPad: true });
        break;
    }
  }

  // ---------- Google Drive (the board's Drive button) ----------
  // Google's own picker opens in the PC's web browser (WhiteboardForm → GoogleDrive); the file comes back to PadLink
  // and arrives here like a file from the PC: a PDF opens the page picker, a picture goes where it was asked for.
  let drivePlace = 'page';
  $('#driveOpenLogo').innerHTML = PadDrive.LOGO;
  $('#driveClose').addEventListener('click', () => { $('#driveDialog').hidden = true; });
  if (go) $('.drive-note').textContent = 'Sign in with Google, tap Allow, then pick your file. It comes back to this board. PadLink Go only gets the file you pick.';
  $('#driveOpen').addEventListener('click', () => {
    $('#driveDialog').hidden = true;
    if (!host) { toast('Google Drive works inside PadLink on the PC.'); return; }
    if (go) saveNow(); // PadLink Go leaves this page for Google's picker: the board is saved first
    post({ type: 'drive', op: 'pick', place: drivePlace });
  });
  document.querySelectorAll('[data-dplace]').forEach((b) => b.addEventListener('click', () => {
    drivePlace = b.dataset.dplace;
    document.querySelectorAll('[data-dplace]').forEach((x) => x.classList.toggle('on', x === b));
  }));

  // ---------- drawing tools, the top bar and the page bar tucked away while an iPad or iPhone is connected ----------
  // The pad shows these as its own buttons, so on the PC screen (which the pad also shows) they only confuse and take
  // room from the page: with them away the page fills the screen. A device connecting tucks them away; the arrow at
  // the left, the button at the bottom of the rail and the pad's "Toolbars on the PC" all toggle them. When the device
  // has been gone a while they come back by themselves.
  let toolsAway = false;
  let deviceOn = false;
  let deviceGone = 0; // waiting to see whether a dropped device comes back (Safari drops it when you switch apps)
  function setToolsAway(away) {
    toolsAway = away;
    document.body.classList.toggle('tools-away', away);
    $('#toolsTab').hidden = !away;
    $('#toolsHide').hidden = away || !deviceOn;
    if (away) $('#shapeFly').hidden = true;
    layout(); // the page can use the rail's space too
    placeSelBar(); // the iPad or iPhone has its own Select panel
    reportState();
  }
  function onDevice(on) {
    if (on) {
      const fresh = !deviceOn && !deviceGone; // not just a quick reconnect: tuck the tools away
      clearTimeout(deviceGone);
      deviceGone = 0;
      deviceOn = true;
      setToolsAway(fresh ? true : toolsAway);
    } else if (deviceOn) {
      deviceOn = false;
      $('#toolsHide').hidden = true;
      deviceGone = setTimeout(() => { deviceGone = 0; setToolsAway(false); }, 15000);
    }
  }
  $('#toolsTab').addEventListener('click', () => setToolsAway(false));
  $('#toolsHide').addEventListener('click', () => setToolsAway(true));

  // ---------- Class tools: countdown timer and name picker ----------
  // The same panel as on the iPad and iPhone (class.js). The PC runs both tools; this asks it through WhiteboardForm
  // ('class' messages) and hears every change, wherever it was made, so the board and the pad always agree.
  const classStore = {
    get(k) { try { return localStorage.getItem('padlink.board.' + k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem('padlink.board.' + k, v); } catch { /* private mode */ } },
  };
  // ---------- the class strip: Ask, Timer, Pick, Eyes up, Teams, Wall and Boards beside the page ----------
  // In the room the page never fills on a wide screen. The arrow folds it to a tab at the edge (remembered); on a screen
  // that's nearly square it starts folded, since there it would take room from the page. It slides off with the other
  // toolbars while an iPad or iPhone is connected. Not on a student's board, or in PadLink Go on an iPad or phone (no class there).
  const stripOn = !student && (!go || !!window.PADLINK_DESK);
  function setStrip(shown) {
    $('#classStrip').hidden = !shown;
    $('#stripTab').hidden = shown;
    document.body.classList.toggle('strip-on', shown);
    if (!shown) classPanel.closeCard();
  }
  // The centers screen (below; the panel tells it the timer from the start)
  const centersView = { el: null, m: null, key: '', timer: { state: 'idle', text: '', round: 1, rounds: 1, switching: false, left: 0 }, over: 0 };
  const classPanel = PadClass.Panel({
    tabs: $('#classTabs'),
    body: $('#classBody'),
    send: (msg) => post({ type: 'class', msg }),
    notice: (text, ms) => toast(text, ms),
    connected: () => !!host,
    self: 'board',
    openGrid: openStudentGrid, // over the whiteboard
    addWords: () => { openClass(false); openVocab(false); }, // Class tools → Flashcards → Add vocabulary words
    openLink: (url) => openLink(url), // in the PC's own browser (Post to Google Classroom)
    onStudents: onStudentNews, // the waiting badge, raised hands, and the join code screen's numbers
    // Class tools: add a poll to this page, or edit one of the prepared polls (its page first, then that question)
    openPcSettings: () => openSettings(true), // Class tools → Setup → More PC settings (the PC's own: this whiteboard's ⚙)
    openPollEditor: (at, pg) => { if (Number.isInteger(pg) && pg >= 0 && pg < pages.length && pg !== cur) goTo(pg); openPollEditor(at); },
    openPasteQuestions: () => $('#pmPaste').click(), // …or paste a list of questions
    onHandChime: () => pulseHands(),
    timesUp: () => {}, // the PC's own blue box already says it
    deviceSound: false, // the PC chimes itself
    store: classStore,
    // The class strip beside the page: each tool's small card (class.js); More in a card opens the panel there
    strip: stripOn ? {
      nav: $('#classStrip'), card: $('#stripCard'),
      icon: (n) => `<svg class="i"><use href="#b-${n}"/></svg>`,
      onOpen: () => { if (!$('#classSheet').hidden) openClass(false); if (!$('#setSheet').hidden) openSettings(false); },
      openPanel: (tab) => { openClass(true); classPanel.showTab(tab); },
    } : null,
    onTimer(state, text, now) {
      centersTimer(state, text, now);
      const badge = $('#classBadge');
      badge.hidden = state === 'idle';
      badge.textContent = text;
      badge.classList.toggle('done', state === 'done');
    },
  });
  if (stripOn) {
    const kept = classStore.get('strip'); // (the page is laid out once the rest of the board is ready, below)
    setStrip(kept ? kept === 'on' : innerWidth >= 1000 && innerWidth / innerHeight >= 1.45);
    $('#stripHide').addEventListener('click', () => { classStore.set('strip', 'off'); setStrip(false); layout(); $('#stripTab').focus({ preventScroll: true }); });
    $('#stripTab').addEventListener('click', () => { classStore.set('strip', 'on'); setStrip(true); layout(); $('#classStrip button').focus({ preventScroll: true }); });
    live.addEventListener('pointerdown', () => classPanel.closeCard(), true); // back to the page: the card is done with
  }
  // How the class stands, once the whiteboard opens (a poll going on, or its results on show, after a reload).
  if (!go && !student) post({ type: 'class', msg: { t: 'students' } });
  // ---------- Student Mode on the whiteboard: the join code screen, the grid of student boards, the waiting badge ----------
  const join = { el: null };
  let studentNews = null;
  /** The join code over the whole whiteboard (for the class to scan), until the teacher closes it. */
  function showJoinCode(m) {
    if (!m.on) { if (join.el) join.el.hidden = true; return; }
    if (!join.el) {
      join.el = document.createElement('div');
      join.el.className = 'join-screen';
      join.el.innerHTML = `
        <div class="join-card" role="dialog" aria-label="Join the class">
          <button class="join-x" aria-label="Close" title="Close (the class stays open)"><svg class="i"><use href="#b-close"/></svg></button>
          <p class="join-eyebrow">Join on your Chromebook or device</p>
          <h2 class="join-title"></h2>
          <div class="join-body">
            <img class="join-qr" alt="QR code to join the class">
            <div class="join-text">
              <p class="join-step">Scan the code with the camera, or go to</p>
              <p class="join-address"></p>
              <button class="join-copy" hidden>📋 Copy link</button>
              <p class="join-step">and type</p>
              <p class="join-code"></p>
              <p class="join-count"></p>
              <p class="join-changed" hidden></p>
            </div>
          </div>
          <div class="join-other" hidden>
            <button class="join-other-btn">Student on another Wi-Fi?</button>
            <div class="join-other-box" hidden>
              <img class="join-other-qr" alt="QR code to join through Remote mode">
              <div class="join-text">
                <p class="join-step">Not on the school Wi-Fi? Scan this, or go to</p>
                <p class="join-other-address"></p>
                <p class="join-step">and type the same code. (This uses Remote mode.)</p>
              </div>
            </div>
          </div>
          <button class="join-done">Back to the lesson</button>
        </div>`;
      document.body.appendChild(join.el);
      const close = () => post({ type: 'class', msg: { t: 'studentsJoin', on: false } });
      join.el.querySelector('.join-x').addEventListener('click', close);
      join.el.querySelector('.join-done').addEventListener('click', close);
      // Copy link: the students' address, to post in Canvas, Clever or Hapara (they type the code each lesson)
      join.el.querySelector('.join-copy').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        if (!join.address) return;
        let ok = false;
        try { await navigator.clipboard.writeText(join.address); ok = true; } catch { /* not allowed here */ }
        if (!ok) {
          const t = document.createElement('textarea');
          t.value = join.address; t.style.position = 'fixed'; t.style.opacity = '0';
          document.body.appendChild(t); t.select();
          try { ok = document.execCommand('copy'); } catch { ok = false; }
          t.remove();
        }
        btn.textContent = ok ? '✓ Copied' : 'Couldn’t copy';
        setTimeout(() => { btn.textContent = '📋 Copy link'; }, 2500);
      });
      join.el.querySelector('.join-other-btn').addEventListener('click', () => {
        const box = join.el.querySelector('.join-other-box');
        box.hidden = !box.hidden;
        join.el.querySelector('.join-other-btn').textContent = box.hidden ? 'Student on another Wi-Fi?' : 'Hide the other Wi-Fi code';
        if (!box.hidden) requestAnimationFrame(() => box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
      });
    }
    if (join.el.hidden) { // each time the join screen opens, the other Wi-Fi code starts hidden
      join.el.querySelector('.join-other-box').hidden = true;
      join.el.querySelector('.join-other-btn').textContent = 'Student on another Wi-Fi?';
    }
    join.el.hidden = false;
    join.el.querySelector('.join-title').textContent = m.className || 'Join the class';
    const qr = join.el.querySelector('.join-qr');
    qr.hidden = !m.qr;
    if (m.qr) qr.src = m.qr;
    join.el.querySelector('.join-address').textContent = m.address || 'Getting the address ready…';
    join.el.querySelector('.join-copy').hidden = !m.address || !!student;
    join.address = m.copy || m.address || '';
    join.el.querySelector('.join-code').textContent = m.code || '';
    // This PC's address changed since last time: a link posted in Canvas, Clever or Hapara needs updating
    const changed = join.el.querySelector('.join-changed');
    changed.hidden = !m.changedFrom;
    if (m.changedFrom) changed.textContent = `New address! It was ${m.changedFrom}. If you posted the link for students, update it.`;
    // Students join on the school network; a device on another Wi-Fi can use Remote mode (shown only when asked).
    join.el.querySelector('.join-other').hidden = !m.otherAddress;
    if (m.otherAddress) {
      join.el.querySelector('.join-other-address').textContent = m.otherAddress;
      join.el.querySelector('.join-other-qr').src = m.otherQr || '';
    }
    updateJoinCount();
  }
  /**
   * Every team over the whole whiteboard, each as a list in seat order (three, four or five names line up from team to
   * team), so students find their team and seat. Names and seat numbers only. Who sits beside and across from whom is
   * on each student's own team card (student-host.js).
   */
  const teamsView = { el: null };
  function showTeams(m) {
    showCenters(m);
    if (!m.on || m.centers) { if (teamsView.el) teamsView.el.hidden = true; return; }
    if (!teamsView.el) {
      teamsView.el = document.createElement('div');
      teamsView.el.className = 'teams-screen';
      teamsView.el.innerHTML = '<div class="teams-top"><h2></h2><button class="teams-done">Back to the lesson</button></div><div class="teams-grid"></div>';
      document.body.appendChild(teamsView.el);
      teamsView.el.querySelector('.teams-done').addEventListener('click', () => post({ type: 'class', msg: { t: 'teamsShow', on: false } }));
    }
    teamsView.el.hidden = false;
    teamsView.el.querySelector('h2').textContent = (m.className ? `${m.className}: ` : '') + 'find your team and seat';
    const grid = teamsView.el.querySelector('.teams-grid');
    grid.textContent = '';
    grid.style.setProperty('--seats', Math.max(1, ...(m.teams || []).map((t) => (t.members || []).length)));
    for (const t of m.teams || []) {
      const card = document.createElement('div');
      card.className = 'team-card';
      card.style.setProperty('--team', TEAM_COLORS[(Math.max(1, t.no) - 1) % TEAM_COLORS.length]);
      const h = document.createElement('h3');
      h.textContent = `Team ${t.no}`;
      card.appendChild(h);
      const table = document.createElement('div');
      table.className = 'team-table';
      for (const x of [...(t.members || [])].sort((a, z) => a.seat - z.seat)) {
        const d = document.createElement('div');
        d.className = 'team-seat';
        d.innerHTML = '<b></b><span></span>';
        d.querySelector('b').textContent = x.seat;
        d.querySelector('span').textContent = x.name;
        table.appendChild(d);
      }
      card.appendChild(table);
      grid.appendChild(card);
    }
    fitTeams();
  }
  /**
   * One student from every team, picked together (Pick names → Teams): a card a team, names going by on each, and they
   * all land at once. Over the whole whiteboard until the teacher (or a tap) puts it away.
   */
  const picksView = { el: null, timers: [] };
  function showTeamPicks(m) {
    for (const t of picksView.timers) clearTimeout(t);
    picksView.timers = [];
    if (!m.on) { if (picksView.el) picksView.el.hidden = true; return; }
    if (!picksView.el) {
      const el = picksView.el = document.createElement('div');
      el.className = 'picks-screen';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', 'One from each team');
      el.innerHTML = '<div class="teams-top"><h2>One from each team</h2><button class="teams-done">Back to the lesson</button></div><div class="picks-grid"></div><p class="ns-words" aria-live="polite"></p>';
      document.body.appendChild(el);
      el.querySelector('.teams-done').addEventListener('click', () => showTeamPicks({ on: false }));
    }
    const el = picksView.el, grid = el.querySelector('.picks-grid'), picks = m.picks || [];
    el.hidden = false;
    el.classList.remove('landed');
    el.querySelector('.ns-words').textContent = '';
    grid.textContent = '';
    const cols = picks.length <= 3 ? picks.length : Math.ceil(Math.sqrt(picks.length * 1.4));
    grid.style.setProperty('--cols', Math.max(1, cols));
    grid.style.setProperty('--rows', Math.ceil(picks.length / Math.max(1, cols)));
    const cards = picks.map((p) => {
      const card = document.createElement('div');
      card.className = 'pick-card';
      card.style.setProperty('--team', TEAM_COLORS[(Math.max(1, p.no) - 1) % TEAM_COLORS.length]);
      card.innerHTML = '<h3></h3><b></b>';
      card.querySelector('h3').textContent = `Team ${p.no}`;
      grid.appendChild(card);
      return card.querySelector('b');
    });
    // Every name as big as its card allows (the longest that goes by sets it, so nothing jumps)
    const show = (names) => cards.forEach((c, i) => { c.textContent = names[i]; });
    let size = 96;
    const longest = picks.map((p) => [...(p.pool || []), p.name].sort((a, b) => b.length - a.length)[0]);
    show(longest);
    const fits = () => cards.every((c) => c.scrollWidth <= c.clientWidth + 1 && c.offsetHeight <= c.parentElement.clientHeight - c.previousElementSibling.offsetHeight - 8);
    do { grid.style.setProperty('--name', `${size}px`); size -= 4; } while (size > 20 && !fits());
    const land = () => {
      show(picks.map((p) => p.name));
      el.classList.add('landed');
      el.querySelector('.ns-words').textContent = picks.map((p) => `Team ${p.no}: ${p.name}`).join(', ');
    };
    const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : m.ms || 0;
    for (let at = 0, step = 60, n = 0; at < ms - 100; at += step, step *= 1.09, n++) {
      const k = n;
      picksView.timers.push(setTimeout(() => show(picks.map((p, i) => { const l = p.pool && p.pool.length ? p.pool : [p.name]; return l[(k + i) % l.length]; })), at));
    }
    picksView.timers.push(setTimeout(land, ms));
  }
  // Each team's own color (white on each is easy to read; the number always says it too)
  const TEAM_COLORS = ['#1e5be0', '#b3261e', '#14703a', '#7c3aed', '#a34700', '#0e6f85', '#be185d', '#4d5666'];
  // ---------- centers: where every team goes this round (Class tools → Teams → Centers) ----------
  // The team in place i starts at center i and moves along by one each round of the timer (as the students' cards do:
  // student-host.js). While it's time to switch, the cards already say where to go next.
  const centersUp = (on) => {
    if (document.body.classList.contains('centers-up') === on) return;
    document.body.classList.toggle('centers-up', on);
    post({ type: 'centersUp', on }); // (this screen has the time on it: the timer's own box steps aside)
  };
  function showCenters(m) {
    const v = centersView;
    clearTimeout(v.over);
    if (m.finished && v.el && !v.el.hidden) { // the last round ended by itself
      v.m = null;
      v.el.className = 'centers-screen over';
      v.el.querySelector('h2').textContent = 'Time’s up!';
      v.el.querySelector('.cen-time').textContent = '';
      v.el.querySelector('.cen-next').hidden = true;
      v.el.querySelector('.cen-grid').innerHTML = '<p>That was the last center. Clean up and go back to your seats.</p>';
      v.over = setTimeout(() => showCenters({ on: false }), 15000);
      return;
    }
    if (!m.on || !m.centers) { v.m = null; if (v.el) v.el.hidden = true; centersUp(false); return; }
    if (!v.el) {
      v.el = document.createElement('div');
      v.el.innerHTML = '<div class="cen-top"><h2></h2><b class="cen-time" role="timer"></b><button class="cen-next"></button><button class="cen-done">Back to the lesson</button></div><div class="cen-grid"></div>';
      document.body.appendChild(v.el);
      v.el.querySelector('.cen-done').addEventListener('click', () => { if (v.m) post({ type: 'class', msg: { t: 'teamsShow', on: false } }); else showCenters({ on: false }); });
      v.el.querySelector('.cen-next').addEventListener('click', () => post({ type: 'class', msg: { t: 'timer', cmd: 'next' } }));
    }
    v.m = m;
    v.key = '';
    v.el.hidden = false;
    centersUp(true);
    paintCenters();
  }
  function centersTimer(state, text, now) {
    centersView.timer = { state, text, ...now };
    if (centersView.m) paintCenters();
  }
  function paintCenters() {
    const { el, m, timer: t } = centersView;
    if (!el || !m) return;
    const going = t.state === 'running' || t.state === 'paused';
    const round = !going ? 1 : t.switching ? t.round + 1 : t.round, n = m.centers.length;
    el.className = 'centers-screen' + (going && t.switching ? ' switching' : going && t.state === 'running' && t.left <= 10000 ? ' soon' : '') + (t.state === 'paused' ? ' paused' : '');
    el.querySelector('h2').textContent = !going ? 'Centers' : t.switching ? 'Switch! Go to your next center' : `Round ${t.round} of ${t.rounds}`;
    el.querySelector('.cen-time').textContent = going ? (t.state === 'paused' ? `Paused ${t.text}` : t.text) : '';
    const next = el.querySelector('.cen-next');
    next.hidden = !going || t.round >= t.rounds;
    next.textContent = t.switching ? 'Start round' : 'Next round';
    const last = !going || round >= t.rounds;
    const key = JSON.stringify([round, last, m.centers, m.teams]);
    if (key === centersView.key) return;
    centersView.key = key;
    const grid = el.querySelector('.cen-grid');
    grid.textContent = '';
    (m.teams || []).forEach((team, i) => {
      const card = document.createElement('div');
      card.className = 'cen-card';
      card.style.setProperty('--team', TEAM_COLORS[(Math.max(1, team.no) - 1) % TEAM_COLORS.length]);
      card.innerHTML = '<h3></h3><strong></strong><p class="cen-who"></p><p class="cen-then"></p>';
      card.querySelector('h3').textContent = `Team ${team.no}`;
      card.querySelector('strong').textContent = m.centers[(i + round - 1) % n];
      card.querySelector('.cen-who').textContent = [...(team.members || [])].sort((a, z) => a.seat - z.seat).map((x) => x.name).join(', ');
      card.querySelector('.cen-then').textContent = last ? 'Last one' : `Then ${m.centers[(i + round) % n]}`;
      grid.appendChild(card);
    });
    fitCenters();
  }
  /** The columns and size that leave the biggest center names. */
  function fitCenters() {
    const el = centersView.el;
    if (!el || el.hidden || !centersView.m) return;
    const grid = el.querySelector('.cen-grid'), n = grid.children.length;
    if (!n) return;
    const fits = () => grid.scrollHeight <= grid.clientHeight + 1 && [...grid.children].every((c) => c.scrollHeight <= c.clientHeight + 1 && c.scrollWidth <= c.clientWidth + 1);
    let best = null;
    for (let cols = 1; cols <= Math.min(n, 5); cols++) {
      grid.style.setProperty('--cols', cols);
      grid.style.setProperty('--rows', Math.ceil(n / cols));
      let lo = 14, hi = 96;
      while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); grid.style.setProperty('--name', `${mid}px`); if (fits()) lo = mid; else hi = mid - 1; }
      if (!best || lo > best.size) best = { cols, size: lo };
    }
    grid.style.setProperty('--cols', best.cols);
    grid.style.setProperty('--rows', Math.ceil(n / best.cols));
    grid.style.setProperty('--name', `${best.size}px`);
  }
  window.addEventListener('resize', fitCenters);

  /** The teams fill the screen, in the rows and columns that leave the biggest names, for the back of the room. */
  function fitTeams() {
    if (!teamsView.el || teamsView.el.hidden) return;
    const grid = teamsView.el.querySelector('.teams-grid'), n = grid.children.length;
    if (!n) return;
    const fits = () => grid.scrollHeight <= grid.clientHeight + 1 && grid.scrollWidth <= grid.clientWidth + 1
      && [...grid.querySelectorAll('.team-seat span')].every((s) => s.scrollWidth <= s.clientWidth + 1 && s.offsetHeight <= s.parentElement.clientHeight - 6);
    let best = null;
    for (let cols = 1; cols <= Math.min(n, 6); cols++) {
      grid.style.setProperty('--cols', cols);
      grid.style.setProperty('--rows', Math.ceil(n / cols));
      let lo = 14, hi = 72;
      while (lo < hi) { // the biggest names that fit whole, in this many columns
        const mid = Math.ceil((lo + hi) / 2);
        grid.style.setProperty('--name', `${mid}px`);
        if (fits()) lo = mid; else hi = mid - 1;
      }
      if (!best || lo > best.size) best = { cols, size: lo };
    }
    grid.style.setProperty('--cols', best.cols);
    grid.style.setProperty('--rows', Math.ceil(n / best.cols));
    grid.style.setProperty('--name', `${best.size}px`);
  }
  window.addEventListener('resize', fitTeams);
  function updateJoinCount() {
    if (!join.el || join.el.hidden || !studentNews) return;
    const n = studentNews.inClass || 0, w = studentNews.waiting || 0;
    join.el.querySelector('.join-count').textContent = `${n} in the class` + (w ? ` · ${w} waiting to be let in` : '');
  }
  /** News of the class (from Class tools → Students): a badge on the Class button while students wait to be let in. */
  function onStudentNews(m) {
    studentNews = m;
    let badge = $('#studentsBadge');
    if (!badge) {
      badge = document.createElement('span');
      badge.id = 'studentsBadge';
      badge.className = 'students-badge';
      $('#classBtn').appendChild(badge);
    }
    badge.hidden = !(m.open && m.waiting);
    badge.textContent = m.waiting ? `${m.waiting} waiting` : '';
    // The class's code and how many are here, while one is open (its name instead, with the class code switched off)
    const label = $('#classLabel');
    label.textContent = '';
    if (m.open) {
      const b = document.createElement('b');
      b.textContent = m.code && m.joinCorner !== false ? m.code : m.name || 'Class';
      label.append(b, ` ${m.inClass || 0} here`);
    } else label.textContent = 'Class';
    $('#classBtn').classList.toggle('in-class', !!m.open);
    showHands(m);
    showJoinCorner(m);
    if (typeof m.pollShuffle === 'boolean') pollShuffleDefault = m.pollShuffle; // (new questions start with it)
    if (!go || classHost) { showPoll(m); showLesson(m); }
    if (pollUiReady && teacherBoard && (!go || classHost)) { goalChanged(); cardsNews(); }
    pagePollChanged(); // Start this page's poll: only while a class is open and no poll is going
    resumeChanged();
    updateJoinCount();
  }
  /**
   * Raise hand on the PC screen, which the class can see: how many hands are up (the default), their names, or
   * nothing (Settings → Raise hand). Notes never show here. Tap it for Class tools → Students.
   */
  /**
   * The class's code, for a student who comes in late: they open the link the teacher posted (Canvas, Clever) and type
   * it, and nobody stops for the big join screen. It's on the Class button (above), at the top right. While an iPad or
   * iPhone is connected the top bar is away, so this small green label has it in the same place (shown only then:
   * board.css). Off in Class tools → Students; gone while the big join screen is up.
   */
  let joinCorner = null, pollShuffleDefault = false;
  function showJoinCorner(m) {
    const on = !go && !student && !teamBoard && !!m.open && !!m.code && m.joinCorner !== false && !m.joinShown;
    if (!joinCorner) {
      if (!on) return;
      joinCorner = document.createElement('div');
      joinCorner.className = 'join-corner';
      joinCorner.title = 'Class code';
      joinCorner.innerHTML = '<svg class="i"><use href="#b-people"/></svg><b></b>';
      document.body.appendChild(joinCorner);
    }
    joinCorner.hidden = !on;
    document.body.classList.toggle('code-on', on); // (raised hands and the class goal go below it)
    if (on) joinCorner.querySelector('b').textContent = m.code;
  }
  let handCorner = null;
  function showHands(m) {
    const hands = m.open ? m.hands || [] : [];
    const how = m.handPcShow || 'count';
    if (!handCorner) {
      handCorner = document.createElement('button');
      handCorner.id = 'handCorner';
      handCorner.className = 'hand-corner';
      handCorner.addEventListener('click', () => { openClass(true); classPanel.showTab('students'); });
      document.body.appendChild(handCorner);
    }
    handCorner.hidden = !hands.length || how === 'none' || !$('#classSheet').hidden || !$('#setSheet').hidden;
    if (handCorner.hidden) return;
    const names = hands.map((h) => h.name);
    const words = how === 'names'
      ? (names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} +${names.length - 3}`)
      : (hands.length === 1 ? '1 hand up' : `${hands.length} hands up`);
    handCorner.textContent = `✋ ${words}`;
    handCorner.title = 'Raised hands: open Class tools → Students';
  }
  // ---------- Polls on the whiteboard (which the class can see): how many have answered while it's open, and the
  // results once the teacher shows them (no names) ----------
  // A poll with its question typed in (a page's poll): the question and the answers' words in a banner across the top,
  // for the class (and anyone walking in) to read. Tap it to make it small (the chip); tap the chip to bring it back.
  const pollView = { chip: null, banner: null, el: null, tick: 0, small: new Set(), last: null };
  function showPoll(m) {
    const p = m.open ? m.poll : null;
    pollView.last = m;
    if (!pollView.chip) {
      pollView.chip = document.createElement('button');
      pollView.chip.className = 'poll-chip';
      pollView.chip.addEventListener('click', () => {
        const q = pollView.last && pollView.last.poll;
        if (q && pollView.small.has(q.id)) { pollView.small.delete(q.id); showPoll(pollView.last); return; }
        openClass(true); classPanel.showTab('poll');
      });
      document.body.appendChild(pollView.chip);
      pollView.banner = document.createElement('div');
      pollView.banner.className = 'poll-banner';
      pollView.banner.hidden = true;
      pollView.banner.title = 'Tap to make it smaller';
      pollView.banner.addEventListener('click', () => {
        const q = pollView.last && pollView.last.poll;
        if (q) { pollView.small.add(q.id); showPoll(pollView.last); }
      });
      document.body.appendChild(pollView.banner);
    }
    const chip = pollView.chip, banner = pollView.banner;
    clearInterval(pollView.tick);
    const open = !!(p && p.open);
    const words = open && Array.isArray(p.texts) && p.texts.some((t) => t);
    const hasQuestion = open && p.onBoard !== false && (!!p.question || words);
    const big = hasQuestion && !pollView.small.has(p.id);
    chip.hidden = !open || big;
    banner.hidden = !big;
    chip.title = hasQuestion ? 'Show the question again' : 'Open Class tools → Poll';
    const lefts = [];
    if (open && !big) {
      chip.innerHTML = '<span class="poll-dot"></span><b>Poll open</b><span class="poll-n"></span><span class="poll-left"></span>';
      chip.querySelector('.poll-n').textContent = `${p.answered} of ${p.total} answered`;
      lefts.push(chip.querySelector('.poll-left'));
    }
    if (big) {
      banner.innerHTML = '<div class="pb-top"><span class="poll-dot"></span><b class="pb-no"></b><span class="pb-n"></span><span class="poll-left"></span><span class="pb-small" aria-hidden="true">–</span></div><p class="pb-q"></p><div class="pb-answers"></div>';
      banner.querySelector('.pb-no').textContent = `Poll ${p.no || ''} open`.replace('  ', ' ');
      banner.querySelector('.pb-n').textContent = `${p.answered} of ${p.total} answered`;
      const q = banner.querySelector('.pb-q');
      q.textContent = p.question || '';
      q.hidden = !p.question;
      const answers = banner.querySelector('.pb-answers');
      // The answers: each letter with its words (lettered polls with words), or True / False, Yes / No.
      const show = p.kind === 'letters' || p.kind === 'multi' ? (words ? p.choices.map((c, i) => [c, p.texts[i] || '']) : []) : p.kind === 'tf' || p.kind === 'yn' ? p.choices.map((c) => [c, ''])
        : p.kind === 'fist' ? p.choices.map((c, i) => [`${PadClass.FIST_HANDS[i]} ${c}`, (p.texts || [])[i] || '']).reverse() : []; // (Fist to Five: 5 first)
      answers.hidden = !show.length;
      answers.classList.toggle('two', show.length === 2 || show.length === 4);
      for (const [letter, text] of show) {
        const a = document.createElement('div');
        a.className = 'pb-a';
        a.innerHTML = '<b></b><span></span>';
        a.querySelector('b').textContent = letter;
        a.querySelector('span').textContent = text;
        answers.appendChild(a);
      }
      lefts.push(banner.querySelector('.poll-left'));
    }
    if (open) {
      const at = performance.now();
      const tick = () => {
        const ms = p.leftMs != null ? Math.max(0, p.leftMs - (performance.now() - at)) : null;
        for (const left of lefts) {
          left.hidden = ms == null;
          if (ms != null) { left.textContent = PadClass.fmtTime(ms); left.classList.toggle('soon', ms <= 10000); }
        }
      };
      tick();
      if (p.leftMs != null) pollView.tick = setInterval(tick, 250);
    }
    // Answers the teacher picked to show big: in place of the bars while they're up
    const spot = p && !p.open && p.spot && Array.isArray(p.spot.items) && p.spot.items.length ? p.spot : null;
    showSpot(spot, p);
    const shown = !!(p && p.shown && p.counts) && !spot;
    if (!shown) { if (pollView.el) pollView.el.hidden = true; pollView.revealed = false; return; }
    const opening = !pollView.el || pollView.el.hidden; // the results arrive: they come up, and the bars grow
    const reveal = !!p.correctShown && !pollView.revealed; // the correct answer turns green as everyone watches
    pollView.revealed = !!p.correctShown;
    if (!pollView.el) {
      pollView.el = document.createElement('div');
      pollView.el.className = 'poll-screen';
      pollView.el.innerHTML = '<div class="poll-card"><div class="poll-top"><p class="poll-eyebrow">Poll results</p><button class="poll-side" type="button"></button></div><h2></h2><p class="poll-score" hidden></p><div class="poll-chart"></div><div class="poll-acts"><button class="poll-reveal" hidden>Show the correct answer</button><button class="poll-again" title="Students talk it over, then answer the same question again. The results show both times." hidden>Ask it again</button><button class="poll-done">Back to the lesson</button></div></div>';
      document.body.appendChild(pollView.el);
      pollView.el.querySelector('.poll-done').addEventListener('click', () => post({ type: 'class', msg: { t: 'pollShow', on: false } }));
      pollView.el.querySelector('.poll-again').addEventListener('click', () => post({ type: 'class', msg: { t: 'pollAgain' } }));
      // Beside the page: the results on the right, and what's on the board (the question, a picture) still in view
      const side = pollView.el.querySelector('.poll-side'), sided = (on) => {
        pollView.el.classList.toggle('side', on);
        side.textContent = on ? 'Fill the screen' : 'Beside the page';
        try { localStorage.setItem('padlink.pollSide', on ? '1' : ''); } catch { /* not remembered */ }
      };
      side.addEventListener('click', () => sided(!pollView.el.classList.contains('side')));
      let was = '';
      try { was = localStorage.getItem('padlink.pollSide') || ''; } catch { /* full screen */ }
      sided(!!was);
      pollView.el.querySelector('.poll-reveal').addEventListener('click', () => post({ type: 'class', msg: { t: 'pollReveal', on: true } }));
    }
    // A correct answer (marked, or prepared with the poll) waits for the teacher's tap: talk about the results first.
    pollView.el.querySelector('.poll-reveal').hidden = !(p.correct >= 0 && !p.correctShown);
    pollView.el.querySelector('.poll-again').hidden = !p.canAgain;
    pollView.el.hidden = false;
    if (opening) { pollView.el.classList.remove('opening'); void pollView.el.offsetWidth; pollView.el.classList.add('opening'); }
    pollView.el.querySelector('.poll-eyebrow').textContent = (p.before ? 'Asked again' : 'Poll results') + (p.question ? ` · ${p.answered} of ${p.total} answered` : '');
    pollView.el.querySelector('h2').textContent = p.question || `${p.answered} of ${p.total} answered`;
    // Typed answers: in the PC's order, without any the teacher hid
    const isRight = (i) => (p.kind === 'multi' ? p.correct > 0 && ((p.correct >> i) & 1) === 1 : i === p.correct);
    const before = p.before && p.before.counts ? p.before : null;
    let ids = (p.order || p.choices.map((_, i) => i)).filter((i) => !(p.hidden || []).includes(i) && (!p.order || p.correctShown || !isRight(i) || p.counts[i] > 0 || (before && before.counts[i] > 0)));
    // Once the correct answer shows: how many got it, big (and the first time, when it was asked again)
    const rows = p.rows && p.rows.counts ? p.rows : null; // put in order, match: a bar for each row (how many had it right)
    const got = !p.correctShown ? 0 : rows ? rows.allRight : p.kind === 'multi' ? (p.who || []).filter((w) => w.choice === p.correct).length : p.counts[p.correct] || 0, score = pollView.el.querySelector('.poll-score');
    score.hidden = !(p.correctShown && p.correct >= 0 && p.answered);
    if (!score.hidden) {
      const now = Math.round((got / p.answered) * 100), then = rows ? (rows.before && rows.before.answered ? Math.round((rows.before.allRight / rows.before.answered) * 100) : null) : before && before.answered && p.kind !== 'multi' ? Math.round(((before.counts[p.correct] || 0) / before.answered) * 100) : null;
      score.innerHTML = '<b></b><span></span>';
      score.firstChild.textContent = then == null ? `${now}%` : `${then}% → ${now}%`;
      score.lastChild.textContent = (rows ? 'had every one right' : 'got it right') + (then == null ? ` (${got} of ${p.answered})` : ', the first time and now');
    }
    if (p.kind === 'fist') {
      ids = ids.slice().reverse(); // Fist to Five: 5 (could teach it) at the top, down to a fist
      const avg = PadClass.fistAverage(p.counts);
      const then = before ? PadClass.fistAverage(before.counts) : '';
      if (avg) { const tag = document.createElement('span'); tag.className = 'poll-avg'; tag.textContent = then ? `Average ${then} → ${avg}` : `Average ${avg}`; pollView.el.querySelector('h2').appendChild(tag); }
    }
    // A choice with words (A: Whale): the words with it, so the class knows what each bar was
    const worded = !['num', 'text', 'long', 'cloud'].includes(p.kind) && Array.isArray(p.texts) && p.texts.some((t) => t);
    const chartEl = pollView.el.querySelector('.poll-chart');
    chartEl.classList.toggle('cloud', p.kind === 'cloud');
    let note = pollView.el.querySelector('.poll-rownote');
    if (!note) { note = document.createElement('p'); note.className = 'poll-rownote'; note.textContent = 'How many had each one right'; chartEl.before(note); }
    note.hidden = !rows;
    if (rows) { // (what goes where only with the correct answer)
      const list = p.correctShown ? rows.full : rows.labels;
      pollChart(chartEl, list, rows.counts, -1, p.correctShown ? list.map((_, i) => i) : -1, { grow: opening, reveal, answered: p.answered, before: rows.before });
    } else if (p.kind === 'cloud') PadClass.fillCloud(chartEl, ids.map((i) => p.choices[i]), ids.map((i) => p.counts[i] || 0), { grow: opening }); // a word cloud, not bars
    else pollChart(chartEl, ids.map((i) => (worded && p.texts[i] ? `${p.kind === 'fist' ? PadClass.FIST_HANDS[i] + ' ' : ''}${p.choices[i]}: ${p.texts[i]}` : p.choices[i])), ids.map((i) => p.counts[i] || 0), -1, p.correctShown ? ids.map((i, at) => (isRight(i) ? at : -1)).filter((at) => at >= 0) : -1, { grow: opening, reveal, answered: p.answered, before: before && { counts: ids.map((i) => before.counts[i] || 0), answered: before.answered } });
    pollView.el.querySelector('.poll-chart').classList.toggle('long', p.kind === 'long'); // each answer in full
    pollView.el.querySelector('.poll-chart').classList.toggle('typed', p.kind === 'num' || p.kind === 'text' || p.kind === 'long' || !!rows || (worded && p.kind !== 'fist'));
    pollView.el.querySelector('.poll-chart').classList.toggle('words', p.kind === 'text' || !!rows || (worded && p.kind !== 'fist')); // short answers (and worded choices): across the card
    pollView.el.querySelector('.poll-chart').classList.toggle('fist', p.kind === 'fist'); // each hand and its words beside its bar
  }
  /** Typed answers the teacher picked (1 to 4), big and side by side, with who wrote them if chosen. */
  const spotView = { el: null, key: '' };
  function showSpot(spot, p) {
    if (!spot) { if (spotView.el) spotView.el.hidden = true; spotView.key = ''; return; }
    if (!spotView.el) {
      spotView.el = document.createElement('div');
      spotView.el.className = 'poll-screen spot-screen';
      spotView.el.innerHTML = '<div class="poll-card spot-card"><p class="poll-eyebrow"></p><h2></h2><div class="spot-grid"></div><div class="poll-acts"><button class="poll-done">Back to the lesson</button></div></div>';
      document.body.appendChild(spotView.el);
      spotView.el.querySelector('.poll-done').addEventListener('click', () => post({ type: 'class', msg: { t: 'pollSpot', choices: [] } }));
    }
    const key = JSON.stringify([p.id, p.question, spot]);
    const fresh = spotView.el.hidden || spotView.key !== key;
    spotView.key = key;
    spotView.el.hidden = false;
    PadClass.fillSpot(spotView.el.querySelector('.spot-card'), spot, p.question, p.no);
    if (fresh) { spotView.el.querySelector('.poll-card').scrollTop = 0; spotView.el.classList.remove('opening'); void spotView.el.offsetWidth; spotView.el.classList.add('opening'); }
  }
  /** Glide the results to a place (0 top, 1 bottom), easing out, so the class can follow along as the teacher drags. */
  let glide = null;
  function glideResults(card, pos) {
    const target = pos * Math.max(0, card.scrollHeight - card.clientHeight);
    if (glide && glide.card === card) { glide.target = target; return; }
    glide = { card, target, at: performance.now() };
    // By the time gone, not the frames drawn: a busy or half-covered screen draws fewer, and it still arrives on time
    // (and at least a pixel a step, so it never stalls just short)
    const step = () => {
      if (!glide || glide.card !== card) return;
      const d = glide.target - card.scrollTop, now = performance.now();
      if (Math.abs(d) < 1 || !card.isConnected) { card.scrollTop = glide.target; glide = null; return; }
      const k = 1 - Math.pow(0.82, Math.min(30, (now - glide.at) / 16.7));
      glide.at = now;
      const move = d * k;
      card.scrollTop += Math.abs(move) < 1 ? Math.sign(d) * Math.min(1, Math.abs(d)) : move;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  // ---------- Lesson so far, for the class: every closed poll's bars, no names; the correct answers once switched on ----------
  const lessonView = { el: null };
  function showLesson(m) {
    const l = m.open ? m.lesson : null;
    const on = !!(l && l.shown && l.polls && l.polls.length);
    if (!on) { if (lessonView.el) lessonView.el.hidden = true; return; }
    if (!lessonView.el) {
      lessonView.el = document.createElement('div');
      lessonView.el.className = 'poll-screen lesson-screen';
      lessonView.el.innerHTML = '<div class="poll-card lesson-card"><p class="poll-eyebrow">How we did today</p><h2></h2><div class="lesson-grid"></div>'
        + '<div class="lesson-acts"><button class="lesson-answers"></button><button class="poll-done">Back to the lesson</button></div></div>';
      document.body.appendChild(lessonView.el);
      lessonView.el.querySelector('.poll-done').addEventListener('click', () => post({ type: 'class', msg: { t: 'lessonShow', on: false } }));
      lessonView.el.querySelector('.lesson-answers').addEventListener('click', () => post({ type: 'class', msg: { t: 'lessonShow', on: true, answers: !lessonView.answers } }));
    }
    lessonView.answers = !!l.answers;
    const wasHidden = lessonView.el.hidden, wasOnly = lessonView.only;
    lessonView.el.hidden = false;
    // Just one poll (Show, beside it in Lesson so far): that poll big, like its results were; or every poll
    const one = l.only ? l.polls.find((p) => p.no === l.only) : null;
    lessonView.only = one ? one.no : 0;
    if (wasHidden || wasOnly !== lessonView.only) lessonView.el.querySelector('.poll-card').scrollTop = 0;
    lessonView.el.querySelector('.lesson-card').classList.toggle('one', !!one);
    const n = l.polls.filter((p) => !p.askedAgain).length;
    lessonView.el.querySelector('.poll-eyebrow').textContent = one ? `Poll ${one.no} · ${one.answered} of ${one.total} answered` : 'How we did today';
    lessonView.el.querySelector('h2').textContent = one ? one.question || `Poll ${one.no} · ${one.what}` : `${n} poll${n === 1 ? '' : 's'}` + (l.answers && l.correctAvg != null ? ` · ${l.correctAvg}% correct` : '');
    const btn = lessonView.el.querySelector('.lesson-answers');
    btn.textContent = l.answers ? 'Hide the correct answers' : 'Show the correct answers';
    btn.hidden = !l.marked;
    const grid = lessonView.el.querySelector('.lesson-grid');
    grid.textContent = '';
    if (one) {
      const chart = document.createElement('div');
      chart.className = 'poll-chart';
      pollChart(chart, lessonLabels(one, l.answers), one.counts, -1, l.answers ? (one.rows ? one.full.map((_, i) => i) : one.multi ? one.correctSet || [] : one.correct) : -1, { answered: one.answered, before: one.before });
      chart.classList.toggle('long', one.what === 'Long answer');
      chart.classList.toggle('typed', one.what === 'Long answer' || one.what === 'Short answer' || one.what === 'Number' || lessonWorded(one));
      chart.classList.toggle('words', one.what === 'Short answer' || lessonWorded(one));
      grid.appendChild(chart);
      if (l.answers && one.percent != null) {
        const foot = document.createElement('p');
        foot.className = 'lesson-foot';
        foot.textContent = one.before && one.before.percent != null ? `${one.before.percent}% correct the first time, ${one.percent}% now` : `${one.percent}% correct`;
        grid.appendChild(foot);
      }
      return;
    }
    for (const p of l.polls) {
      if (p.askedAgain) continue; // (both times are on the later one's card)
      const card = document.createElement('div');
      card.className = 'lesson-poll';
      const h = document.createElement('h3');
      h.textContent = p.question || `Poll ${p.no} · ${p.what}`;
      card.appendChild(h);
      const chart = document.createElement('div');
      chart.className = 'poll-chart';
      pollChart(chart, lessonLabels(p, l.answers), p.counts, -1, l.answers ? (p.rows ? p.full.map((_, i) => i) : p.multi ? p.correctSet || [] : p.correct) : -1, { answered: p.answered, before: p.before });
      chart.classList.toggle('long', p.what === 'Long answer');
      chart.classList.toggle('typed', p.what === 'Long answer' || p.what === 'Short answer' || p.what === 'Number' || lessonWorded(p));
      chart.classList.toggle('words', p.what === 'Short answer' || lessonWorded(p));
      card.appendChild(chart);
      const foot = document.createElement('p');
      foot.className = 'lesson-foot';
      foot.textContent = !(l.answers && p.percent != null) ? `${p.answered} answered` : p.before && p.before.percent != null ? `${p.before.percent}% correct the first time, ${p.percent}% now` : `${p.percent}% correct`;
      card.appendChild(foot);
      grid.appendChild(card);
    }
  }
  /** A lesson poll's choices with their words (A: Whale), when it has words; typed answers as they are. */
  const lessonWorded = (p) => p.rows || !['Short answer', 'Long answer', 'Number'].includes(p.what) && Array.isArray(p.texts) && p.texts.some((t) => t);
  const lessonLabels = (p, answers) => (p.rows ? (answers ? p.full : p.choices) : lessonWorded(p) ? p.choices.map((c, i) => (p.texts[i] ? `${c}: ${p.texts[i]}` : c)) : p.choices);
  /** Bars for a poll's results: each answer, how many chose it and what share of those who answered. */
  // correct: one bar's place, or a list of them (pick all that fit); how.answered: how many answered (pick all that fit:
  // a student is in several bars, so not their sum)
  // how.before: {counts, answered}, when it was asked again: the first time's bars under these.
  function pollChart(el, choices, counts, mine, correct, how = {}) {
    PadClass.fillBars(el, choices.map((label, i) => ({
      label, n: counts[i] || 0, right: Array.isArray(correct) ? correct.includes(i) : i === correct, mine: i === mine, before: how.before ? how.before.counts[i] || 0 : 0,
    })), how);
  }
  // ---------- A page's polls: prepared ahead (📊 Poll in the Pages menu, or Paste questions), started from the page ----------
  // page.polls = [{ kind: 'letters'|'tf'|'yn'|'draw'|'num'|'text', count, question, answers: [words…], correct, answer, seconds, shuffle, bg }, …]
  // (answer: a typed poll's correct answer, as typed):
  // one or more questions, asked one at a time. page.poll keeps the first (older PadLinks read that). Saved with the
  // board (and in board files), never sent to students; a correct answer stays hidden until its poll closes.
  const teacherBoard = !student && !teamBoard && !marking;
  let pagePollBtn = null, lastPagePoll, pagePollNext = 0, pagePollFor = null, pagePollTimer = 0;
  const POLL_BTN_MS = 4500;
  /** The page's poll button in full, then tucked away again after a few seconds. */
  function pollBtnOut() {
    if (!pagePollBtn) return;
    pagePollBtn.classList.remove('tucked');
    clearTimeout(pagePollTimer);
    pagePollTimer = setTimeout(() => pagePollBtn.classList.add('tucked'), POLL_BTN_MS);
  }
  const POLL_KINDS = ['letters', 'multi', 'tf', 'yn', 'draw', 'num', 'text', 'long', 'cloud', 'fist', 'order', 'match'];
  const rowsKind = (k) => k === 'order' || k === 'match'; // (answers: the steps in order, or what goes with each of prompts)
  // Pick all that fit (multi): the correct answer is a set, one bit per choice (A = 1, B = 2, C = 4…)
  const inSet = (set, i) => set > 0 && ((set >> i) & 1) === 1;
  const setLetters = (set) => [...MC_LETTERS].filter((_, i) => inSet(set, i)).join(', ');
  const typedKind = (k) => k === 'num' || k === 'text' || k === 'long' || k === 'cloud';
  const MAX_PAGE_POLLS = 20;
  const okPoll = (q) => !!(q && POLL_KINDS.includes(q.kind));
  const pagePolls = (p) => (!p ? [] : Array.isArray(p.polls) ? p.polls.filter(okPoll).slice(0, MAX_PAGE_POLLS) : okPoll(p.poll) ? [p.poll] : []);
  const pollSpec = (p) => pagePolls(p)[0] || null;
  function setPagePolls(p, list) {
    if (list.length) { p.polls = list.slice(0, MAX_PAGE_POLLS); p.poll = p.polls[0]; } else { delete p.polls; delete p.poll; }
    for (const q of p.polls || []) if (!okQid(q.qid)) q.qid = newQid(); // (also a page not in the board yet)
    ensureQids();
  }
  /**
   * Each prepared question keeps an id in the board (qid), so the PC can tell which ones a class has been asked, on
   * any day, even after pages are added or moved, or the board went to PadLink Go and back. A copy gets a new one.
   */
  const newQid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
  const okQid = (q) => typeof q === 'string' && /^[A-Za-z0-9]{4,40}$/.test(q);
  function ensureQids() {
    const seen = new Set();
    let changed = false;
    for (const p of pages) {
      for (const q of pagePolls(p)) {
        if (!okQid(q.qid) || seen.has(q.qid)) { q.qid = newQid(); changed = true; }
        seen.add(q.qid);
      }
    }
    return changed;
  }
  // Multiple choice: A–B up to A–H (+ Add a choice and × in the editor)
  const MC_LETTERS = 'ABCDEFGH', MC_MAX = MC_LETTERS.length;
  const pollWhat = (q) => (q.kind === 'order' ? '↕️ Put in order' : q.kind === 'match' ? '🔗 Match' : q.kind === 'cloud' ? '☁️ Word cloud' : q.kind === 'fist' ? '✊ Fist to Five' : q.kind === 'multi' ? `☑️ A–${MC_LETTERS[Math.max(2, Math.min(MC_MAX, q.count || 4)) - 1]}, pick all that fit` : q.kind === 'draw' ? '✏️ Draw' : q.kind === 'num' ? '🔢 Number' : q.kind === 'text' ? '✍️ Short answer' : q.kind === 'long' ? '📝 Long answer' : q.kind === 'tf' ? 'True / False' : q.kind === 'yn' ? 'Yes / No' : `A–${MC_LETTERS[Math.max(2, Math.min(MC_MAX, q.count || 4)) - 1]}`);
  /** Which of a page's questions this lesson has already asked live (by number). */
  function pageQsDone(pageNo) {
    const done = new Set();
    const polls = studentNews && studentNews.open && studentNews.lesson ? studentNews.lesson.polls || [] : [];
    for (const p of polls) if (!p.self && p.page === pageNo) done.add(p.pageQ || 0);
    // ...and this class on an earlier day (the PC keeps which of the board's questions it has been asked)
    const asked = new Set(studentNews && studentNews.open && Array.isArray(studentNews.asked) ? studentNews.asked : []);
    pagePolls(pages[pageNo]).forEach((q, i) => { if (q.qid && asked.has(q.qid)) done.add(i); });
    return done;
  }

  /**
   * Pick up where the class left off: with a class open, the question after the last one it was asked from this
   * board (on any day), as a tap on the whiteboard and in Class tools. Never a jump by itself. It goes once the
   * teacher is on that page or starts a poll from the board, and comes back for the next class.
   */
  const resume = { el: null, used: false, for: '', sent: '' };
  function resumeChanged() {
    if (!pollUiReady || !teacherBoard || (go && !classHost)) return;
    const open = !!(studentNews && studentNews.open);
    const lesson = open ? `${studentNews.name}|${studentNews.code}` : '';
    if (lesson !== resume.for) { resume.for = lesson; resume.used = false; }
    let r = null;
    const asked = open && Array.isArray(studentNews.asked) ? studentNews.asked : [];
    if (asked.length && !resume.used) {
      const order = pages.flatMap((p, i) => pagePolls(p).map((q, k, all) => ({ page: i, k, of: all.length, qid: q.qid })));
      const at = new Map(order.map((o, i) => [o.qid, i]));
      let last = -1;
      for (let i = asked.length - 1; i >= 0 && last < 0; i--) if (at.has(asked[i])) last = at.get(asked[i]);
      const done = new Set(asked);
      const next = last >= 0 ? order.slice(last + 1).find((o) => !done.has(o.qid)) : null;
      if (next && next.page === cur) resume.used = true; // (there already)
      else if (next) r = { page: next.page, label: `Pick up where ${studentNews.name || 'the class'} left off: page ${next.page + 1}` + (next.of > 1 ? `, question ${next.k + 1} of ${next.of}` : '') };
    }
    if (!resume.el) {
      resume.el = document.createElement('div');
      resume.el.className = 'resume-pill';
      resume.el.innerHTML = '<button class="resume-go"></button><button class="resume-x" aria-label="Not now" title="Not now">×</button>';
      resume.el.querySelector('.resume-go').addEventListener('click', () => { const p = resume.page; resume.used = true; if (Number.isInteger(p) && p < pages.length) goTo(p); resumeChanged(); });
      resume.el.querySelector('.resume-x').addEventListener('click', () => { resume.used = true; resumeChanged(); });
      document.body.appendChild(resume.el);
    }
    resume.page = r ? r.page : null;
    resume.el.hidden = !r || !!(studentNews.poll && studentNews.poll.open);
    if (r) resume.el.querySelector('.resume-go').textContent = '↪ ' + r.label;
    const json = r ? JSON.stringify(r) : '';
    if (json !== resume.sent) { resume.sent = json; post({ type: 'class', msg: { t: 'boardResume', resume: r } }); }
  }
  function startPagePoll() {
    const q = pagePolls(page())[pagePollNext];
    if (!q) return;
    post({ type: 'class', msg: { t: 'pollStart', pcSound: classPanel.prefs.pcSound !== false, kind: q.kind, count: q.count || 4, seconds: q.seconds || 0, question: q.question || '', answers: q.answers || [], ...(q.prompts ? { prompts: q.prompts } : {}), correct: q.correct ?? -1, answer: q.answer || '', shuffle: !!q.shuffle, board: classPanel.prefs.pollOnBoard !== false, page: cur, pageQ: pagePollNext, qid: q.qid, background: q.kind === 'draw' && q.bg !== false } });
    resume.used = true; // (picking up from here now)
  }
  function pagePollChanged() {
    if (!pollUiReady || !teacherBoard) return; // (a redraw while the board is still starting up)
    const list = pagePolls(page());
    const n = list.length;
    // The next question: the first this lesson hasn't asked yet. Each one waits for the teacher's tap.
    const done = pageQsDone(cur);
    let next = list.findIndex((_, i) => !done.has(i));
    const again = next < 0;
    if (again) next = 0;
    pagePollNext = next;
    const q = list[next] || null;
    if (!pagePollBtn) {
      pagePollBtn = document.createElement('button');
      pagePollBtn.className = 'page-poll-btn';
      pagePollBtn.addEventListener('click', () => {
        if (pagePollBtn.classList.contains('tucked')) { pollBtnOut(); return; } // the small 📊: opens it again first
        if (pagePollBtn.classList.contains('ready')) openPollEditor(); else startPagePoll();
      });
      document.body.appendChild(pagePollBtn);
    }
    // On the projector it mustn't stay in the way: a few seconds after turning to the page it tucks into a small 📊
    // in the corner (tap it to open it again). Each new page shows it in full again.
    if (pagePollFor !== page()) { pagePollFor = page(); pollBtnOut(); }
    // On a page with polls: Start (question 1 of 3…) while a class is open and no poll is going; otherwise a quiet
    // "Poll ready" tag, so a page's polls show without opening anything (tap it to change them).
    const classOpen = !!(studentNews && studentNews.open);
    const busy = classOpen && !!(studentNews.poll && studentNews.poll.open);
    pagePollBtn.hidden = !q || busy;
    pagePollBtn.classList.toggle('ready', !!q && !classOpen);
    if (q) {
      const what = pollWhat(q) + (q.seconds ? ` · ${PadClass.fmtTime(q.seconds * 1000)}` : '');
      const right = typedKind(q.kind) ? (q.answer ? ` · ${q.answer} correct` : '') : q.correct >= 0 ? ` · ${q.kind === 'tf' ? ['True', 'False'][q.correct] : q.kind === 'yn' ? ['Yes', 'No'][q.correct] : q.kind === 'multi' ? setLetters(q.correct) : MC_LETTERS[q.correct]} correct` : '';
      const label = !classOpen ? (n > 1 ? `${n} polls ready on this page` : 'Poll ready')
        : n === 1 ? 'Start this page’s poll'
        : again ? `Start question 1 of ${n} again` : done.size ? `Next: question ${next + 1} of ${n}` : `Start question 1 of ${n}`;
      pagePollBtn.innerHTML = '<span>📊</span><span></span><small></small>';
      pagePollBtn.children[1].textContent = label;
      // Several polls: just how many (each one's kind is in the poll editor, a tap away), so the tag stays small.
      pagePollBtn.querySelector('small').textContent = classOpen ? what : n > 1 ? '' : what + right;
      pagePollBtn.querySelector('small').hidden = !classOpen && n > 1;
      pagePollBtn.title = classOpen ? label : n > 1 ? 'This page has polls: tap to see or change them' : 'This page has a poll: tap to see or change it';
    }
    $('#pmPollMenu b').textContent = n > 1 ? `Polls ✓ (${n})` : n ? 'Poll ✓' : 'Poll';
    // Class tools (on the iPad too) offers to start it: the PC's whiteboard tells the PC which page's poll is up.
    if (go && !classHost) return;
    const msg = q ? { ...q, page: cur, pageQ: next, of: n } : null;
    const json = msg ? JSON.stringify(msg) : '';
    if (json === lastPagePoll) return;
    lastPagePoll = json;
    post({ type: 'class', msg: { t: 'pagePoll', poll: msg } });
  }
  /** Every page's polls, for Class tools → Poll → Polls in this board (the PC's whiteboard only). */
  let lastBoardPolls;
  function boardPollsChanged() {
    if (!pollUiReady || !teacherBoard || (go && !classHost)) return;
    const list = pages.flatMap((p, i) => pagePolls(p).map((q, k, all) => ({ page: i, pageQ: k, of: all.length, ...q })));
    const json = JSON.stringify(list);
    if (json === lastBoardPolls) return;
    lastBoardPolls = json;
    post({ type: 'class', msg: { t: 'boardPolls', list } });
  }

  // The editor (📊 Poll in the Pages menu): the page's questions as tabs (Q1, Q2… + Add question), one edited at a time.
  const pe = { kind: 'mc', count: 4, seconds: 0, correct: -1, answers: [], list: [], at: 0, had: false };
  /** The typed answer words, from the editor's boxes into pe.answers. */
  function peSyncAnswers() { for (const [i, inp] of [...$('#peAnswers').querySelectorAll('input')].entries()) pe.answers[i] = inp.value; }
  function peRender() {
    for (const b of document.querySelectorAll('#peKind button')) b.classList.toggle('on', b.dataset.pk === pe.kind);
    for (const b of document.querySelectorAll('#peTime button')) b.classList.toggle('on', Number(b.dataset.ps) === pe.seconds);
    showTypedTime('pe', pe.seconds);
    const draw = pe.kind === 'draw', typed = typedKind(pe.kind);
    const multi = pe.kind === 'multi', letters = pe.kind === 'mc' || multi;
    const rows = rowsKind(pe.kind);
    $('#peRowsBox').hidden = !rows;
    if (rows) {
      pe.rows.kind(pe.kind);
      $('#peRowsLabel').textContent = pe.kind === 'order' ? 'Steps, in the right order' : 'Pairs that go together';
    }
    const plain = rows || pe.kind === 'cloud' || pe.kind === 'fist'; // nothing to set up: no correct answer, fixed or typed answers
    $('#peTypedRow').hidden = !typed || plain;
    $('#pePlainNote').hidden = !plain;
    $('#pePlainNote').textContent = pe.kind === 'order' ? 'Each student gets the steps mixed up and drags them into order.'
      : pe.kind === 'match' ? 'Each student gets the right side mixed up and puts each one where it goes. Use an answer more than once to sort into groups. To label a picture on the page, type 1, 2, 3 on the left.'
      : pe.kind === 'cloud' ? 'Students type a word or a few. Their words make a word cloud, the most given biggest. No correct answer.'
      : pe.kind === 'fist' ? 'Students show how well they understand: ✊ 0 (I don’t get it yet) to 🖐️ 5 (I could teach it). The results show how many chose each, and the class’s average.' : '';
    $('#peAnswer').inputMode = pe.kind === 'num' ? 'decimal' : 'text';
    $('#peAnswer').placeholder = pe.kind === 'num' ? 'For example 21 or 3/4' : 'For example Paris';
    const labels = draw || typed || plain ? [] : pe.kind === 'tf' ? ['True', 'False'] : pe.kind === 'yn' ? ['Yes', 'No'] : MC_LETTERS.slice(0, pe.count).split('');
    $('#peBgRow').hidden = !draw;
    $('#peWordsLabel').hidden = draw || typed || plain;
    if (multi ? pe.correct >= (1 << labels.length) : pe.correct >= labels.length) pe.correct = -1;
    $('#peWordsLabel').querySelector('span').textContent = multi ? '(optional) and ✓ each correct one (optional, shown only when you show the results)' : '(optional) and ✓ the correct one (optional, shown only when you show the results)';
    const box = $('#peAnswers');
    // Keep what's been typed when the number of answers changes.
    peSyncAnswers();
    box.textContent = '';
    labels.forEach((label, i) => {
      const row = document.createElement('div');
      row.className = 'pe-row';
      if (letters) {
        row.className = 'pe-row mc';
        row.innerHTML = '<b></b><input class="pe-input" maxlength="80" autocomplete="off"><button class="pe-right" title="The correct answer">✓</button><button class="pe-del" type="button">×</button>';
        row.querySelector('b').textContent = label;
        row.querySelector('input').value = pe.answers[i] || '';
        row.querySelector('input').placeholder = `Answer ${label} (optional)`;
        for (const type of ['keydown', 'paste']) row.querySelector('input').addEventListener(type, (e) => e.stopPropagation());
        // × takes this choice away (the ones after it move up a letter); at least two stay
        const del = row.querySelector('.pe-del');
        del.disabled = pe.count <= 2;
        del.title = pe.count <= 2 ? 'A question needs at least two choices' : `Remove choice ${label}`;
        del.setAttribute('aria-label', del.title);
        del.addEventListener('click', () => {
          if (pe.count <= 2) return;
          peSyncAnswers();
          pe.answers.splice(i, 1);
          if (multi) { const set = pe.correct > 0 ? (pe.correct & ((1 << i) - 1)) | ((pe.correct >> (i + 1)) << i) : 0; pe.correct = set || -1; } // (the later ones move up a letter)
          else pe.correct = pe.correct === i ? -1 : pe.correct > i ? pe.correct - 1 : pe.correct;
          pe.count--;
          box.textContent = ''; // (so the boxes aren't read back over what just moved up)
          peRender();
        });
      } else {
        row.innerHTML = '<b>' + (i ? '2' : '1') + '</b><span class="pe-fixed"></span><button class="pe-right" title="The correct answer">✓</button>';
        row.querySelector('.pe-fixed').textContent = label;
      }
      const right = row.querySelector('.pe-right');
      const on = multi ? inSet(pe.correct, i) : pe.correct === i;
      right.classList.toggle('on', on);
      right.setAttribute('aria-pressed', String(on));
      if (multi) right.title = 'A correct answer (tick each one)';
      right.addEventListener('click', () => {
        if (multi) { const set = (pe.correct > 0 ? pe.correct : 0) ^ (1 << i); pe.correct = set || -1; }
        else pe.correct = pe.correct === i ? -1 : i;
        peRender();
      });
      box.appendChild(row);
    });
    $('#peShuffleRow').hidden = !letters;
    $('#peAddChoice').hidden = !letters || pe.count >= MC_MAX;
  }
  /** The question being edited, from the editor's fields. */
  function peSpec() {
    peRender(); // (picks up the typing)
    const letters = pe.kind === 'mc' || pe.kind === 'multi';
    const count = letters ? pe.count : pe.kind === 'draw' || pe.kind === 'fist' || typedKind(pe.kind) || rowsKind(pe.kind) ? 0 : 2;
    const rows = rowsKind(pe.kind) ? pe.rows.get() : null;
    const answers = letters ? pe.answers.slice(0, count).map((a) => String(a || '').trim().slice(0, 80)) : [];
    return {
      ...(pe.qid ? { qid: pe.qid } : {}),
      kind: pe.kind === 'mc' ? 'letters' : pe.kind, count,
      question: $('#peQuestion').value.trim().slice(0, 200),
      answers: rows ? rows.answers : answers.some((a) => a) ? answers : [], ...(rows && pe.kind === 'match' ? { prompts: rows.prompts } : {}),
      correct: pe.kind === 'draw' || pe.kind === 'fist' || rows || typedKind(pe.kind) ? -1 : pe.correct, seconds: pe.seconds, shuffle: letters && $('#peShuffle').checked,
      ...(pe.kind === 'draw' ? { bg: $('#peBg').checked } : {}),
      ...(typedKind(pe.kind) && pe.kind !== 'cloud' && $('#peAnswer').value.trim() ? { answer: $('#peAnswer').value.trim().slice(0, 60) } : {}),
    };
  }
  /** Puts one question into the editor's fields. */
  function peLoad(q) {
    pe.qid = q && q.qid ? q.qid : null;
    pe.kind = q && q.kind !== 'letters' ? q.kind : 'mc';
    pe.count = q && (q.kind === 'letters' || q.kind === 'multi') ? Math.max(2, Math.min(MC_MAX, q.count || 4)) : 4;
    $('#peBg').checked = !(q && q.kind === 'draw' && q.bg === false);
    pe.seconds = q ? q.seconds || 0 : 0;
    pe.correct = q && Number.isInteger(q.correct) ? q.correct : -1;
    if (!pe.rows) pe.rows = PadClass.rowsEditor($('#peRows'), 'pe-input', () => {});
    pe.rows.set(pe.kind, q && rowsKind(q.kind) ? q : null);
    pe.answers = q && !rowsKind(q.kind) && Array.isArray(q.answers) ? q.answers.slice() : [];
    $('#peAnswers').textContent = '';
    $('#peQuestion').value = q ? q.question || '' : '';
    $('#peAnswer').value = q && typedKind(q.kind) ? q.answer || '' : '';
    $('#peShuffle').checked = q ? !!q.shuffle : pollShuffleDefault;
    peRender();
  }
  const peBlank = (seconds = 0) => ({ kind: 'letters', count: 4, question: '', answers: [], correct: -1, seconds, shuffle: pollShuffleDefault }); // (Settings → Polls: Shuffle by default)
  function peTabs() {
    const n = pe.list.length;
    const box = $('#peQs');
    box.textContent = '';
    box.hidden = false;
    pe.list.forEach((q, i) => {
      const b = document.createElement('button');
      b.className = 'pe-q' + (i === pe.at ? ' on' : '');
      b.textContent = `Q${i + 1}`;
      b.title = (q.question || 'Question ' + (i + 1)) + ' · ' + pollWhat(q);
      b.addEventListener('click', () => { if (i === pe.at) return; pe.list[pe.at] = peSpec(); pe.at = i; peLoad(pe.list[i]); peTabs(); });
      box.appendChild(b);
    });
    if (n > 1) {
      for (const [dir, text, title] of [[-1, '◀', 'Move this question earlier'], [1, '▶', 'Move this question later']]) {
        const b = document.createElement('button');
        b.className = 'pe-move';
        b.textContent = text;
        b.title = title;
        b.disabled = pe.at + dir < 0 || pe.at + dir >= n;
        b.addEventListener('click', () => {
          pe.list[pe.at] = peSpec();
          const [q] = pe.list.splice(pe.at, 1);
          pe.at += dir;
          pe.list.splice(pe.at, 0, q);
          peTabs();
        });
        box.appendChild(b);
      }
    }
    if (n < MAX_PAGE_POLLS) {
      const add = document.createElement('button');
      add.className = 'pe-add';
      add.textContent = '+ Add question';
      add.title = 'Another question on this page: asked after the ones before it';
      add.addEventListener('click', () => {
        pe.list[pe.at] = peSpec();
        pe.list.push(peBlank(pe.seconds));
        pe.at = pe.list.length - 1;
        peLoad(pe.list[pe.at]);
        peTabs();
        $('#peQuestion').focus();
      });
      box.appendChild(add);
    }
    $('#peTitle').textContent = n > 1 ? `Polls for this page (${n})` : 'Poll for this page';
    $('#peRemove').textContent = n > 1 ? `Remove question ${pe.at + 1}` : 'Remove the poll';
    $('#peRemove').hidden = n === 1 && !pe.had;
  }
  /** The page's polls in the editor; at: which question to show first (Class tools → Prepared polls → Edit). */
  function openPollEditor(at) {
    pageMenu.hidden = true;
    pe.list = pagePolls(page()).map((q) => JSON.parse(JSON.stringify(q)));
    pe.had = pe.list.length > 0;
    if (!pe.list.length) pe.list.push(peBlank());
    else if (at === -1) pe.list.push(peBlank()); // Add a poll to this page: a new question after the ones it has
    pe.at = at === -1 ? pe.list.length - 1 : Number.isInteger(at) ? Math.max(0, Math.min(at, pe.list.length - 1)) : 0;
    peLoad(pe.list[pe.at]);
    peTabs();
    $('#pollDialog').hidden = false;
    $('#peQuestion').focus();
  }
  for (const type of ['keydown', 'paste']) for (const id of ['#peQuestion', '#pqText', '#peAnswer']) $(id).addEventListener(type, (e) => e.stopPropagation());
  for (const b of document.querySelectorAll('#peKind button')) b.addEventListener('click', () => { pe.kind = b.dataset.pk; peRender(); });
  $('#peAddChoice').addEventListener('click', () => {
    if ((pe.kind !== 'mc' && pe.kind !== 'multi') || pe.count >= MC_MAX) return;
    peSyncAnswers();
    pe.count++;
    peRender();
    const ins = $('#peAnswers').querySelectorAll('input');
    ins[ins.length - 1]?.focus();
  });
  for (const b of document.querySelectorAll('#peTime button')) b.addEventListener('click', () => { pe.seconds = Number(b.dataset.ps); peRender(); });
  /** A poll's time limit typed in minutes and seconds (up to 60:00), beside the buttons. */
  function showTypedTime(p, secs) {
    const min = $('#' + p + 'Min'), sec = $('#' + p + 'Sec');
    if (document.activeElement === min || document.activeElement === sec) return;
    const custom = ![...document.querySelectorAll('#' + p + 'Time button')].some((b) => Number(b.dataset.ps) === secs);
    min.value = custom ? Math.floor(secs / 60) : '';
    sec.value = custom ? String(secs % 60).padStart(2, '0') : '';
  }
  function typedTime(p, set, render) {
    const min = $('#' + p + 'Min'), sec = $('#' + p + 'Sec');
    const read = () => {
      if (min.value === '' && sec.value === '') return;
      set(Math.min(3600, Math.max(0, Math.floor(Number(min.value) || 0)) * 60 + Math.max(0, Math.min(59, Math.floor(Number(sec.value) || 0)))));
      render();
    };
    for (const el of [min, sec]) {
      el.addEventListener('input', read);
      el.addEventListener('blur', () => setTimeout(render, 0));
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); el.blur(); } });
    }
  }
  typedTime('pe', (v) => { pe.seconds = v; }, () => peRender());
  $('#peCancel').addEventListener('click', () => { $('#pollDialog').hidden = true; });
  $('#peRemove').addEventListener('click', () => {
    if (pe.list.length > 1) { // (saved with Save, like every other change here)
      pe.list.splice(pe.at, 1);
      pe.at = Math.min(pe.at, pe.list.length - 1);
      peLoad(pe.list[pe.at]);
      peTabs();
      return;
    }
    setPagePolls(page(), []);
    $('#pollDialog').hidden = true;
    renderBase();
    toast('The poll was taken off this page.');
  });
  /**
   * Class tools' poll editor (on this whiteboard or the iPad, through the PC): a poll saved on a page. page -1: the
   * page it's on now; pageQ: which of its questions it replaces (its id kept, so what classes answered still counts),
   * -1 or past the end: a new question after them. Cleaned up the way the 📊 Poll editor saves one.
   */
  function savePagePoll(m) {
    const pi = Number.isInteger(m.page) && m.page >= 0 ? m.page : cur;
    const p = pages[pi], q = m.poll;
    if (!p || !teacherBoard || !q || !POLL_KINDS.includes(q.kind)) return;
    const letters = q.kind === 'letters' || q.kind === 'multi';
    const count = letters ? Math.max(2, Math.min(MC_MAX, Number(q.count) || 4)) : q.kind === 'tf' || q.kind === 'yn' ? 2 : 0;
    const words = (list, n) => (Array.isArray(list) ? list.slice(0, n).map((a) => String(a || '').trim().slice(0, 80)) : []);
    const rows = rowsKind(q.kind), answers = letters ? words(q.answers, count) : rows ? words(q.answers, MC_MAX) : [], prompts = q.kind === 'match' ? words(q.prompts, MC_MAX) : [];
    const wrong = rows && PadClass.rowsProblem(q.kind, prompts, answers);
    if (wrong) { toast(wrong); return; }
    const noRight = rows || q.kind === 'draw' || q.kind === 'fist' || typedKind(q.kind);
    const correct = Number.isInteger(q.correct) && !noRight ? q.correct : -1;
    const spec = {
      kind: q.kind, count, question: String(q.question || '').trim().slice(0, 200), answers: answers.some((a) => a) ? answers : [], ...(q.kind === 'match' ? { prompts } : {}),
      correct: q.kind === 'multi' ? (correct > 0 && correct < (1 << count) ? correct : -1) : correct < (count || 0) ? correct : -1,
      seconds: Math.max(0, Math.min(3600, Number(q.seconds) || 0)), shuffle: letters && !!q.shuffle,
      ...(q.kind === 'draw' ? { bg: q.bg !== false } : {}),
      ...(typedKind(q.kind) && q.kind !== 'cloud' && String(q.answer || '').trim() ? { answer: String(q.answer).trim().slice(0, 60) } : {}),
    };
    const list = pagePolls(p).slice();
    const at = Number.isInteger(m.pageQ) && m.pageQ >= 0 && m.pageQ < list.length ? m.pageQ : -1;
    if (at >= 0) { if (list[at].qid) spec.qid = list[at].qid; list[at] = spec; } else if (list.length < MAX_PAGE_POLLS) list.push(spec); else { toast('That page has as many polls as it can hold.'); return; }
    setPagePolls(p, list);
    renderBase();
    toast(at >= 0 ? `Saved: page ${pi + 1}, question ${at + 1}.` : list.length > 1 ? `Saved on page ${pi + 1} as question ${list.length}.` : `Poll saved on page ${pi + 1}.`);
  }

  $('#peSave').addEventListener('click', () => {
    pe.list[pe.at] = peSpec();
    const bad = pe.list.findIndex((q) => rowsKind(q.kind) && PadClass.rowsProblem(q.kind, q.prompts || [], q.answers));
    if (bad >= 0) { // (a question that can't be asked yet: shown, with what's missing)
      if (bad !== pe.at) { pe.at = bad; peLoad(pe.list[bad]); peTabs(); }
      pe.rows.check();
      return;
    }
    setPagePolls(page(), pe.list);
    $('#pollDialog').hidden = true;
    renderBase();
    const n = pe.list.length;
    toast(n > 1 ? `${n} polls saved on this page. In the lesson, tap Start question 1 of ${n}; each next one waits for your tap.` : 'Poll saved on this page. In the lesson, tap Start this page’s poll.');
  });
  $('#pmPoll').addEventListener('click', openPollEditor);

  // Paste questions: each block (question, then answers; * marks the correct one) becomes a new page with its poll.
  function parseQuestions(text) {
    const done = [], skipped = [];
    const blocks = text.replace(/\r/g, '').split(/\n\s*\n/)
      .map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean)).filter((b) => b.length);
    for (let lines of blocks) {
      if (lines.length === 1 && lines[0].includes(' / ')) lines = lines[0].split(' / ').map((s) => s.trim()).filter(Boolean);
      const [first, ...rest] = lines;
      const question = first.replace(/^(\d+|Q\d*)[.):]\s+/i, '').slice(0, 200);
      // A typed answer: "= 12" (a number), "= Paris" (a short answer), "= #" or "= ?" (no one right answer)
      if (rest.length === 1 && rest[0].startsWith('=')) {
        const said = rest[0].slice(1).trim();
        const num = said === '#' || /^[-+−]?(\d[\d,]*)?(\.\d+)?(\/\d+(\.\d+)?)?$/.test(said.replace(/\s/g, '')) && /\d|#/.test(said);
        done.push({ question, answers: [], kind: num ? 'num' : 'text', correct: -1, answer: said === '#' || said === '?' ? '' : said.slice(0, 60) });
        continue;
      }
      // Steps to put in order: "> Egg", "> Larva"… in the right order
      if (rest.length > 1 && rest.every((l) => l.startsWith('>'))) {
        const steps = rest.map((l) => l.replace(/^>+\s*/, '').slice(0, 80));
        if (rest.length > MC_MAX || PadClass.rowsProblem('order', [], steps)) skipped.push(question); else done.push({ question, answers: steps, kind: 'order', correct: -1 });
        continue;
      }
      // Pairs to match: "Whale -> Mammal", or two columns copied from a table or a spreadsheet (a chemical equation's
      // arrow, with a +, is an answer like any other)
      const pairs = rest.map((l) => { const t = l.replace(/^(\d+|[A-Ha-h])[.)]\s+/, ''); return /^\*/.test(t) || (/→/.test(t) && t.includes('+')) ? null : t.split(/\s*(?:->|=>|→|\t+)\s*/).map((s) => s.trim()); });
      if (pairs.length > 1 && pairs.every((x) => x && x.length === 2 && x[0] && x[1])) {
        const prompts = pairs.map((x) => x[0].slice(0, 80)), matches = pairs.map((x) => x[1].slice(0, 80));
        if (pairs.length > MC_MAX || PadClass.rowsProblem('match', prompts, matches)) skipped.push(question); else done.push({ question, answers: matches, prompts, kind: 'match', correct: -1 });
        continue;
      }
      const starred = [];
      const answers = rest.map((a, i) => {
        let t = a;
        if (t.startsWith('*')) { starred.push(i); t = t.slice(1).trim(); }
        t = t.replace(/^[A-Ha-h][.)]\s+/, '');
        if (t.startsWith('*') && !starred.includes(i)) { starred.push(i); t = t.slice(1).trim(); }
        return t.slice(0, 80);
      });
      const said = answers.map((a) => a.toLowerCase()).join('|');
      // Two or more starred: pick all that fit (the correct answer is that set)
      const kind = starred.length > 1 ? 'multi' : said === 'true|false' ? 'tf' : said === 'yes|no' ? 'yn' : 'letters';
      const correct = kind === 'multi' ? starred.reduce((set, i) => set | (1 << i), 0) : starred.length ? starred[0] : -1;
      if (answers.length < 2 || answers.length > MC_MAX) { skipped.push(question); continue; }
      done.push({ question, answers, kind, correct });
    }
    return { done, skipped };
  }
  const pq = { seconds: 0, where: 'pages' };
  function pqRender() {
    for (const b of document.querySelectorAll('#pqTime button')) b.classList.toggle('on', Number(b.dataset.ps) === pq.seconds);
    showTypedTime('pq', pq.seconds);
    const { done, skipped } = parseQuestions($('#pqText').value);
    $('#pqNote').textContent = !$('#pqText').value.trim() ? ''
      : `${done.length} question${done.length === 1 ? '' : 's'} found` + (skipped.length ? `; ${skipped.length} skipped (each needs 2 to 8 answers, or = and a typed answer): ${skipped.slice(0, 2).join('; ')}` : '.');
    $('#pqAdd').disabled = !done.length;
    for (const b of document.querySelectorAll('#pqWhere button')) b.classList.toggle('on', b.dataset.pw === pq.where);
    $('#pqAdd').textContent = pq.where === 'here' ? 'Add to this page' : 'Add the pages';
  }
  for (const b of document.querySelectorAll('#pqWhere button')) b.addEventListener('click', () => { pq.where = b.dataset.pw; pqRender(); });
  $('#pmPaste').addEventListener('click', () => {
    pageMenu.hidden = true;
    $('#pqText').value = '';
    $('#pqShuffle').checked = pollShuffleDefault;
    pqRender();
    $('#pasteDialog').hidden = false;
    $('#pqText').focus();
  });
  $('#pqText').addEventListener('input', pqRender);
  for (const b of document.querySelectorAll('#pqTime button')) b.addEventListener('click', () => { pq.seconds = Number(b.dataset.ps); pqRender(); });
  typedTime('pq', (v) => { pq.seconds = v; }, () => pqRender());
  $('#pqCancel').addEventListener('click', () => { $('#pasteDialog').hidden = true; });
  $('#pqAdd').addEventListener('click', () => {
    const { done } = parseQuestions($('#pqText').value);
    if (!done.length) return;
    finishText();
    const lettered = (q) => q.kind === 'letters' || q.kind === 'multi';
    const spec = (q) => ({ kind: q.kind, count: lettered(q) ? q.answers.length : typedKind(q.kind) || rowsKind(q.kind) ? 0 : 2, question: q.question,
      answers: lettered(q) || rowsKind(q.kind) ? q.answers : [], ...(q.prompts ? { prompts: q.prompts } : {}), correct: q.correct, seconds: pq.seconds,
      shuffle: lettered(q) && $('#pqShuffle').checked, ...(q.answer ? { answer: q.answer } : {}) });
    if (pq.where === 'here') {
      // All on this page (a worksheet that already shows the questions): they become its polls, after any it has
      const had = pagePolls(page());
      const room = Math.max(0, MAX_PAGE_POLLS - had.length);
      setPagePolls(page(), had.concat(done.slice(0, room).map(spec)));
      $('#pasteDialog').hidden = true;
      renderBase();
      const n = pagePolls(page()).length;
      toast(`Added ${Math.min(room, done.length)} poll${done.length === 1 ? '' : 's'} to this page (${n} in all).` + (done.length > room ? ` A page holds ${MAX_PAGE_POLLS}.` : ''));
      return;
    }
    const bg = page().bg === 'dark' ? 'dark' : 'white';
    const ink = bg === 'dark' ? '#ffffff' : '#1f2328';
    const run = (s, z, b) => ({ s, c: ink, f: 'clean', z, ...(b ? { b: 1 } : {}) });
    const made = done.map((q, n) => {
      const p = newPage(bg);
      p.items.push({ type: 'text', id: newId(), x: 80, y: 60, w: W - 160, paras: PadText.clean([{ r: [run(q.question, 60, true)] }]) });
      if (lettered(q)) {
        p.items.push({ type: 'text', id: newId(), x: 120, y: 200, w: W - 240,
          paras: PadText.clean(q.answers.map((a, i) => ({ r: [run(`${MC_LETTERS[i]}.  `, 48, true), run(a, 48)] }))) });
      }
      setPagePolls(p, [spec(q)]);
      return p;
    });
    pages.splice(cur + 1, 0, ...made);
    $('#pasteDialog').hidden = true;
    goTo(cur + 1);
    toast(`Added ${made.length} page${made.length === 1 ? '' : 's'}, each with its poll ready.`);
  });
  if (!teacherBoard) { $('#pmPollDrop').hidden = true; }

  // ---------- Ready-made pages (ready.js has what's on each) ----------
  const ready = { id: 'cer' };
  const readyOpts = () => ({ title: $('#readyTitle').value, rows: Number($('#readyRows').value) || 6, cols: Number($('#readyCols').value) || 4 });
  function readyPage(id, o) {
    const items = PadReady.make(id, o);
    if (!items) return null;
    const p = newPage('white');
    p.items = items.map((it) => ({ ...it, id: newId(), ...(it.paras ? { paras: PadText.clean(it.paras) } : {}) }));
    return p;
  }
  /** Adds one after this page (also from the iPad). */
  function addReady(id, o = {}) {
    if (!teacherBoard) return;
    finishText();
    const p = readyPage(id, o);
    if (!p) return;
    pages.splice(cur + 1, 0, p);
    pageMenu.hidden = true;
    goTo(cur + 1);
    toast(`Added: ${PadReady.PAGES.find((x) => x.id === id).name}. Its lines and headings are locked.`);
  }
  function readyRender(pictures = true) {
    $('#readySize').hidden = ready.id !== 'table';
    for (const b of document.querySelectorAll('#readyGrid button')) {
      const on = b.dataset.ready === ready.id;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      if (pictures) b.querySelector('canvas').replaceWith(pagePicture(readyPage(b.dataset.ready, readyOpts()), 384, 216));
    }
  }
  function openReady() {
    pageMenu.hidden = true;
    const grid = $('#readyGrid');
    if (!grid.children.length) {
      for (const k of PadReady.PAGES) {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.ready = k.id;
        b.setAttribute('role', 'radio');
        b.innerHTML = '<canvas></canvas><b></b><small></small>';
        b.querySelector('b').textContent = k.name;
        b.querySelector('small').textContent = k.sub;
        b.addEventListener('click', () => { ready.id = k.id; readyRender(false); });
        b.addEventListener('dblclick', () => $('#readyAdd').click());
        grid.appendChild(b);
      }
      grid.addEventListener('keydown', (e) => {
        const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!d) return;
        e.preventDefault(); e.stopPropagation();
        const n = PadReady.PAGES.length, i = PadReady.PAGES.findIndex((x) => x.id === ready.id);
        ready.id = PadReady.PAGES[(i + d + n) % n].id;
        readyRender(false);
        grid.querySelector('.on').focus();
      });
    }
    $('#readyTitle').value = '';
    readyRender();
    $('#readyDialog').hidden = false;
    grid.querySelector('.on').focus({ preventScroll: true });
  }
  let readyTimer = 0;
  for (const id of ['#readyTitle', '#readyRows', '#readyCols']) $(id).addEventListener('input', () => { clearTimeout(readyTimer); readyTimer = setTimeout(readyRender, 150); });
  $('#readyCancel').addEventListener('click', () => { $('#readyDialog').hidden = true; });
  $('#readyAdd').addEventListener('click', () => { $('#readyDialog').hidden = true; addReady(ready.id, readyOpts()); });

  // ---------- Vocabulary words ----------
  // page.vocab = { title, words: [[word, meaning]…], meanings (on the page too) }, on the page with the word list
  // (its text: vq), so a set goes wherever its board goes. Flashcards come from it: on the whiteboard, and for students.
  const vc = { page: null, show: 'both' };
  const vocabOf = (p) => (p && PadReady.okWords(p.vocab) ? p.vocab : null);
  function vocabPage(set, words = set.words) {
    const p = newPage('white');
    p.items = PadReady.wordItems({ ...set, words }).map((it) => ({ ...it, id: newId(), paras: PadText.clean(it.paras) }));
    return p;
  }
  function vocabRender() {
    const { words, skipped } = PadReady.parseWords($('#vcText').value), any = !!$('#vcText').value.trim();
    $('#vcNote').textContent = !any ? '' : `${words.length} word${words.length === 1 ? '' : 's'}` + (skipped.length ? `; ${skipped.length} line${skipped.length === 1 ? '' : 's'} left out (no meaning, the same word twice, or more than ${PadReady.MAX_WORDS}): ${skipped.slice(0, 2).join('; ')}` : '');
    for (const b of document.querySelectorAll('#vcShow button')) b.classList.toggle('on', b.dataset.vs === vc.show);
    const m = PadReady.matchQs(words).length, q = Math.min(MAX_PAGE_POLLS, PadReady.quizQs(words).length);
    $('#vcMatchN').textContent = m ? `(${m === 1 ? '1 question' : `${m} questions, up to 6 words in each`})` : '(needs 2 words or more)';
    $('#vcQuizN').textContent = q ? `(${q} questions${q < words.length ? `, picked from the ${words.length} words` : ''})` : '(needs 2 words or more)';
    $('#vcMatch').disabled = !m;
    $('#vcQuiz').disabled = !q;
    $('#vcAdd').disabled = !words.length;
    const extra = ($('#vcMatch').checked && m) || ($('#vcQuiz').checked && q);
    $('#vcAdd').textContent = vc.page ? 'Save the words' : extra ? 'Add the pages' : 'Add the page';
  }
  /** A new set, or (edit) the words on this page. */
  function openVocab(edit) {
    pageMenu.hidden = true;
    finishText();
    const had = edit ? vocabOf(page()) : null;
    vc.page = had ? page() : null;
    vc.show = had && !had.meanings ? 'words' : 'both';
    $('#vocabHead').textContent = had ? 'Change the vocabulary words' : 'Vocabulary words';
    $('#vcTitle').value = had ? had.title || '' : '';
    $('#vcText').value = had ? PadReady.wordsText(had.words) : '';
    $('#vcMakeHead').textContent = had ? 'Also make new questions' : 'Also make';
    $('#vcKeep').hidden = !had;
    $('#vcMatch').checked = $('#vcQuiz').checked = !had;
    vocabRender();
    $('#vocabDialog').hidden = false;
    $(had ? '#vcText' : '#vcTitle').focus();
  }
  $('#vcText').addEventListener('input', vocabRender);
  for (const s of ['#vcMatch', '#vcQuiz']) $(s).addEventListener('change', vocabRender);
  for (const b of document.querySelectorAll('#vcShow button')) b.addEventListener('click', () => { vc.show = b.dataset.vs; vocabRender(); });
  $('#vcCancel').addEventListener('click', () => { $('#vocabDialog').hidden = true; });
  $('#vcAdd').addEventListener('click', () => {
    const { words } = PadReady.parseWords($('#vcText').value);
    if (!words.length) return;
    const set = { title: $('#vcTitle').value.replace(/\s+/g, ' ').trim(), words, meanings: vc.show === 'both' };
    const made = [], name = set.title || 'Vocabulary';
    // Matching and the quiz each on a page of their own, with the words alone (a word bank): the word list gives them away
    const bank = (title, qs) => { if (!qs.length) return; const p = vocabPage({ title, meanings: false }, [...words].sort((a, z) => a[0].localeCompare(z[0]))); setPagePolls(p, qs); made.push(p); };
    if ($('#vcMatch').checked) bank(`${name}: match each word to its meaning`, PadReady.matchQs(words));
    if ($('#vcQuiz').checked) bank(`${name}: which word is it?`, PadReady.quizQs(words));
    $('#vocabDialog').hidden = true;
    let at = pages.indexOf(vc.page);
    if (at >= 0) {
      if (at !== cur) goTo(at);
      pushUndo();
      const p = pages[at];
      p.items = vocabPage(set).items.concat(p.items.filter((it) => !it.vq)); // (what was written over it stays)
      p.vocab = set;
      pages.splice(at + 1, 0, ...made);
      select(null);
      renderBase();
      toast('Saved the words.' + (made.length ? ` New questions are on the next page${made.length === 1 ? '' : 's'}.` : ''));
      return;
    }
    const p = vocabPage(set);
    p.vocab = set;
    pages.splice(cur + 1, 0, p, ...made);
    goTo(cur + 1);
    toast(`Added ${words.length} word${words.length === 1 ? '' : 's'}. Tap Flashcards to show them one at a time.` + (made.length ? ` The questions are on the next page${made.length === 1 ? '' : 's'}.` : ''), 6000);
  });

  // ---------- Flashcards: a word set over the whole whiteboard, one card at a time ----------
  // Turned here (tap the card, the arrow keys, Space) or from Class tools and the iPad ({ type: 'cards', cmd }).
  // "Give students the cards" puts the same set on their screens to practice (student-host.js); this shows only how many
  // have finished.
  const cardsView = { el: null, set: null, list: [], i: 0, back: false, side: 'w', on: false, sent: '' };
  const cardsReduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function cardsBuild() {
    const el = document.createElement('div');
    el.className = 'cards-screen';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Flashcards');
    el.innerHTML = `<div class="cd-top"><h2></h2><span class="cd-count" aria-live="polite"></span><button class="cd-give" hidden></button><button class="cd-done">Back to the lesson</button></div>
      <button class="cd-card"><small></small><span></span><em></em></button>
      <div class="cd-acts"><button class="cd-prev" aria-label="Card before">‹</button><button class="cd-flip">Turn it over</button><button class="cd-next" aria-label="Next card">›</button>
        <span class="cd-more"><button class="cd-shuffle">Shuffle</button><button class="cd-side"></button></span></div>`;
    document.body.appendChild(el);
    const on = (s, cmd) => el.querySelector(s).addEventListener('click', () => cardsDo(cmd));
    on('.cd-card', 'flip'); on('.cd-flip', 'flip'); on('.cd-prev', 'prev'); on('.cd-next', 'next'); on('.cd-shuffle', 'shuffle'); on('.cd-done', 'stop');
    el.querySelector('.cd-side').addEventListener('click', () => cardsDo('side', -1, cardsView.side === 'w' ? 'd' : 'w'));
    el.querySelector('.cd-give').addEventListener('click', () => (studentNews && studentNews.cards ? cardsTake() : cardsDo('give')));
    window.addEventListener('keydown', (e) => {
      if (!cardsView.on || e.ctrlKey || e.altKey || e.metaKey) return;
      const cmd = { ArrowRight: 'next', PageDown: 'next', ArrowLeft: 'prev', PageUp: 'prev', ' ': 'flip', ArrowUp: 'flip', ArrowDown: 'flip', Escape: 'stop' }[e.key];
      if (cmd === 'flip' && e.key === ' ' && e.target.closest?.('.cards-screen button:not(.cd-card, .cd-flip)')) return; // (Space presses the button it's on)
      if (cmd) { e.preventDefault(); if (!e.repeat || cmd !== 'flip') cardsDo(cmd); }
      if (cmd || e.key.length === 1) e.stopImmediatePropagation(); // (letters are tools on the board behind)
    }, true);
    window.addEventListener('resize', cardsFit);
    return el;
  }
  const cardsTake = () => post({ type: 'class', msg: { t: 'cardsGive', on: false } });
  function cardsDo(cmd, pi = -1, side = 'w') {
    const v = cardsView;
    if (cmd === 'show' || (cmd === 'give' && !v.on) || (cmd === 'give' && pi >= 0)) {
      const p = pages[pi] || page(), set = vocabOf(p) || pages.map(vocabOf).find(Boolean);
      if (!set) { toast('There are no vocabulary words in this board yet. Tap Add, then Vocabulary words.'); return; }
      if (cmd === 'give') { cardsGive(set, side); return; }
      Object.assign(v, { set, list: [...set.words], i: 0, back: false, side: 'w', on: true });
      if (!v.el) v.el = cardsBuild();
      pageMenu.hidden = true;
      finishText();
    } else if (!v.on) return;
    else if (cmd === 'give') { cardsGive(v.set, v.side); return; }
    else if (cmd === 'stop') v.on = false;
    else if (cmd === 'flip') v.back = !v.back;
    else if (cmd === 'next' || cmd === 'prev') {
      v.i = (v.i + (cmd === 'next' ? 1 : v.list.length - 1)) % v.list.length;
      v.back = false;
    } else if (cmd === 'shuffle') {
      const was = v.list[v.i];
      v.list = PadReady.shuffled(v.set.words, Math.random);
      if (v.list.length > 1 && v.list[0] === was) v.list.push(v.list.shift());
      v.i = 0;
      v.back = false;
    } else if (cmd === 'side') { v.side = side; v.back = false; }
    cardsPaint(cmd);
  }
  function cardsGive(set, side) {
    if (!(studentNews && studentNews.open)) { toast('Open the class first (Class tools → Students).'); return; }
    post({ type: 'class', msg: { t: 'cardsGive', title: set.title || '', words: set.words, side } });
  }
  function cardsPaint(cmd) {
    const v = cardsView, el = v.el;
    if (!el) return;
    el.hidden = !v.on;
    if (v.on) {
      const [w, d] = v.list[v.i], word = (v.side === 'w') !== v.back; // which one shows
      el.querySelector('h2').textContent = v.set.title || 'Vocabulary';
      el.querySelector('.cd-count').textContent = `${v.i + 1} of ${v.list.length}`;
      const card = el.querySelector('.cd-card');
      card.classList.toggle('meaning', !word);
      card.querySelector('small').textContent = word ? 'Word' : 'Meaning';
      card.querySelector('span').textContent = word ? w : d;
      card.querySelector('em').textContent = v.back ? (word ? d : w) : '';
      el.querySelector('.cd-side').textContent = v.side === 'w' ? 'Show the meaning first' : 'Show the word first';
      el.querySelector('.cd-flip').textContent = v.back ? 'Turn it back' : 'Turn it over';
      cardsFit();
      if (['flip', 'next', 'prev', 'shuffle'].includes(cmd) && !cardsReduced()) {
        card.classList.remove('turn', 'slide');
        void card.offsetWidth;
        card.classList.add(cmd === 'flip' ? 'turn' : 'slide');
      }
      if (cmd === 'show') card.focus({ preventScroll: true });
    }
    cardsNews();
    if (go && !classHost) return;
    const now = v.on ? { title: v.set.title || '', i: v.i, n: v.list.length, back: v.back, side: v.side, card: v.list[v.i] } : null;
    const json = JSON.stringify(now);
    if (json !== v.sent && (now || v.sent)) { v.sent = json; post({ type: 'class', msg: { t: 'cardsNow', now } }); }
  }
  /** Give / take back, and how many have finished (as the class stands). */
  function cardsNews() {
    const v = cardsView, n = studentNews;
    if (v.on && n && n.open && n.poll && n.poll.open) { v.on = false; cardsPaint('stop'); return; } // a poll: its question shows
    if (!v.el || !v.on) return;
    const give = v.el.querySelector('.cd-give'), c = n && n.open ? n.cards : null;
    give.hidden = !(n && n.open);
    give.textContent = c ? `Take the cards back · ${c.done} of ${c.of} finished` : 'Give students the cards';
    give.classList.toggle('on', !!c);
  }
  function cardsFit() {
    const v = cardsView;
    if (!v.on || !v.el) return;
    const card = v.el.querySelector('.cd-card'), span = card.querySelector('span');
    let lo = 24, hi = Math.min(220, Math.round(card.clientHeight * 0.5));
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      card.style.setProperty('--z', `${mid}px`);
      if (span.scrollWidth <= card.clientWidth - 80 && card.scrollHeight <= card.clientHeight + 1 && span.offsetHeight <= card.clientHeight * 0.68) lo = mid; else hi = mid - 1;
    }
    card.style.setProperty('--z', `${lo}px`);
  }
  // The page with the words has a Flashcards button; and Class tools lists every set in the board
  // (as the page's poll button does: a few seconds after turning to the page it tucks into a small button in the corner,
  // out of the projector's way; a tap opens it again).
  let cardsBar = null, cardsFor = null, cardsTimer = 0, lastVocab = '[]';
  function cardsBarOut() {
    cardsBar.classList.remove('tucked');
    clearTimeout(cardsTimer);
    cardsTimer = setTimeout(() => cardsBar.classList.add('tucked'), POLL_BTN_MS);
  }
  function vocabChanged() {
    if (!pollUiReady || !teacherBoard) return;
    const set = vocabOf(page());
    if (!cardsBar && set) {
      cardsBar = document.createElement('div');
      cardsBar.className = 'cards-bar';
      cardsBar.innerHTML = '<button class="cards-btn" title="Flashcards: these words, one at a time"><svg class="i"><use href="#b-cards"/></svg><span>Flashcards</span></button><button class="cards-edit">Change words</button>';
      cardsBar.querySelector('.cards-btn').addEventListener('click', () => { if (cardsBar.classList.contains('tucked')) cardsBarOut(); else cardsDo('show', cur); });
      cardsBar.querySelector('.cards-edit').addEventListener('click', () => openVocab(true));
      document.body.appendChild(cardsBar);
    }
    if (cardsBar) cardsBar.hidden = !set;
    if (!set) cardsFor = null;
    else if (cardsFor !== page()) { cardsFor = page(); cardsBarOut(); }
    if (go && !classHost) return;
    const list = pages.map((p, i) => ({ page: i, v: vocabOf(p) })).filter((x) => x.v).map((x) => ({ page: x.page, title: x.v.title || '', n: x.v.words.length }));
    const json = JSON.stringify(list);
    if (json === lastVocab) return;
    lastVocab = json;
    post({ type: 'class', msg: { t: 'boardVocab', list } });
  }

  // ---------- The class goal: right answers add up to one number everyone works toward (Class tools → Class goal) ----------
  // The class sees the total and how many teams got everyone right: no names, no team against team.
  const goalView = { el: null, big: null, target: 0, points: 0, seen: false };
  function goalChanged() {
    const g = studentNews && studentNews.open ? studentNews.goal : null, v = goalView;
    if (!g) { if (v.el) v.el.hidden = true; if (v.big) v.big.hidden = true; v.seen = false; goalLine(); return; }
    if (!v.el) {
      v.el = document.createElement('button');
      v.el.className = 'goal-chip';
      v.el.innerHTML = '<b></b><span class="goal-bar"><i></i></span><small></small>';
      v.el.addEventListener('click', () => { openClass(true); classPanel.showTab('goal'); });
      document.body.appendChild(v.el);
    }
    v.el.hidden = false;
    v.el.querySelector('b').textContent = g.reached ? 'Goal reached!' : 'Class goal';
    v.el.querySelector('small').textContent = `${g.points} of ${g.target}`;
    v.el.setAttribute('aria-label', `Class goal: ${g.points} of ${g.target} points`);
    v.el.classList.toggle('reached', g.reached);
    v.el.querySelector('i').style.width = `${Math.min(100, (g.points / g.target) * 100)}%`;
    const up = v.seen && g.points > v.points;
    if (up && !cardsReduced()) { v.el.classList.remove('up'); void v.el.offsetWidth; v.el.classList.add('up'); }
    const reached = v.seen && g.reached && !(v.points >= v.target);
    Object.assign(v, { target: g.target, points: g.points, seen: true });
    if (reached) setTimeout(goalReached, 1500); // (the correct answer first)
    else if (!g.reached && v.big) v.big.hidden = true;
    goalLine();
  }
  /** What this question added, under its results once the correct answer shows. */
  function goalLine() {
    const card = pollView.el && !pollView.el.hidden ? pollView.el.querySelector('.poll-card') : null;
    if (!card) return;
    let line = card.querySelector('.goal-line');
    const m = studentNews, g = m && m.goal, p = m && m.poll, add = g && p && p.correctShown && g.last && g.last.id === p.id ? g.last : null;
    if (!add) { if (line) line.hidden = true; return; }
    if (!line) {
      line = document.createElement('div');
      line.className = 'goal-line';
      line.innerHTML = '<b></b><span class="goal-bar"><i></i></span><small></small>';
      card.querySelector('.poll-acts').before(line);
    }
    line.hidden = false;
    line.querySelector('b').textContent = `Class goal: ${g.points} of ${g.target}`;
    line.querySelector('i').style.width = `${Math.min(100, (g.points / g.target) * 100)}%`;
    line.querySelector('small').textContent = `${add.right} right answer${add.right === 1 ? '' : 's'}` + (add.teams ? `, and ${add.teams} team${add.teams === 1 ? '' : 's'} got everyone right (+${g.each}${add.teams === 1 ? '' : ' each'})` : '');
  }
  function goalReached() {
    const g = studentNews && studentNews.open ? studentNews.goal : null, v = goalView;
    if (!g || !g.reached) return;
    if (!v.big) {
      v.big = document.createElement('div');
      v.big.className = 'goal-screen';
      v.big.setAttribute('role', 'alert');
      v.big.innerHTML = '<div><h2>We did it!</h2><p></p><button>Back to the lesson</button></div>';
      v.big.addEventListener('click', () => { v.big.hidden = true; });
      document.body.appendChild(v.big);
    }
    v.big.querySelector('p').textContent = `${g.points} points. The class goal was ${g.target}.`;
    v.big.hidden = false;
    v.big.querySelector('button').focus({ preventScroll: true });
    clearTimeout(v.over);
    v.over = setTimeout(() => { v.big.hidden = true; }, 20000);
  }
  var pollUiReady = true; // eslint-disable-line no-var -- read by redraws that can run before this point

  // ---------- The class wall: a sticky note for each student on this page (StudentClass.Wall.cs) ----------
  // page.wall = { id, writing, names, layout, owners: { noteId: name }, grid: { cols, cell, side, x0, y0, z }, sec }.
  // layout: 'grid' (a note each), 'nw' (Notice and Wonder: a note each in two columns, sec.n and sec.w, the note's wk
  // says which), 'cols' (the teacher's own 2 to 4 columns: wall.cols, their headings; sec.c1 to c4) or 'lot' (a parking lot: notes appear when a student posts one, up to 5 each, and aren't locked, so the
  // teacher drags them into groups; nobody but their student types on them). Its notes are sticky notes (type 'text',
  // note: true) with wn: their id, locked on a grid or Notice and Wonder wall. The names are on the page only (saved with
  // the board, never in what students get): the whiteboard draws them over the notes when Show names is on. Students
  // write and draw on their own notes through the PC, which checks whose each one is; a note's drawing is item.ink:
  // strokes of points 0–1 across and down the note.
  // The question and the teacher's column headings are text on the page like any other (wq: 'q', 'c1'…), so changing
  // the words there changes them for students too. wall.cover: every note is just its paper (wc) until it's shown.
  let lastWall = '';
  const WALL_NOTE = '#fff3a3', WONDER_NOTE = '#d3eaff';
  const WALL_FILLS = ['#fff3a3', '#ffd6e7', '#d3eaff', '#d8f5c8', '#ffe0b8']; // the colors a student can pick
  const WALL_COL_FILLS = { n: WALL_NOTE, w: WONDER_NOTE, c1: WALL_NOTE, c2: WONDER_NOTE, c3: '#d8f5c8', c4: '#ffe0b8' }; // each column its own color to start with
  const wallLayout = (w) => (w && ['nw', 'lot', 'cols'].includes(w.layout) ? w.layout : 'grid');
  const wallKinds = (w) => { const l = wallLayout(w); return l === 'nw' ? ['n', 'w'] : l === 'cols' ? (w.cols || []).map((_, i) => 'c' + (i + 1)) : l === 'lot' ? [] : ['']; };
  const wallNotes = (p) => p.items.filter((it) => it.type === 'text' && it.note && it.wn);
  const wallText = (paras) => (paras || []).map((pr) => (pr.r || []).map((r) => r.s || '').join('')).join('\n');
  const wallDone = (it) => !!wallText(it.paras).trim() || !!(it.ink && it.ink.length);
  /** A note as students get it: one the teacher hid, or a covered wall's, has no words or drawing in it (not just
   *  covered up); a covered one says only that something is on it (wd). */
  const wallShown = (it) => (it && (it.wh || it.wc) ? { ...it, paras: [{ r: [] }], ink: [], ...(it.wc && !it.wh && wallDone(it) ? { wd: 1 } : {}) } : it);
  /** The wall's question ('q') or a column's heading ('c1'…), as it is on the page now. */
  const wallLabelItem = (p, key) => p.items.find((it) => it.type === 'text' && it.wq === key);
  const wallLabel = (p, key) => { const it = wallLabelItem(p, key); return it ? wallText(it.paras).replace(/\s+/g, ' ').trim() : ''; };
  const wallCols = (p) => (wallLayout(p.wall) === 'cols' ? (p.wall.cols || []).map((c, i) => (wallLabel(p, 'c' + (i + 1)) || c).slice(0, 24)) : []);
  const wallHead = (p, kind) => (kind === 'n' ? 'I notice' : kind === 'w' ? 'I wonder' : /^c/.test(kind || '') ? wallCols(p)[Number(kind[1]) - 1] || '' : '');
  let wallInkSent = new WeakMap(), wallInkFor = ''; // drawings PadLink already has while a wall is covered (a note's ink array)

  /** The page's wall, for PadLink (who owns which note, the words, writing on or off), when it changes. */
  function wallChanged() {
    if (!wallUiReady || !teacherBoard || (go && !classHost) || !host) return;
    const p = page(), w = p.wall;
    const msg = !w ? null : {
      id: w.id, writing: !!w.writing, names: !!w.names, layout: wallLayout(w), cols: wallCols(p), q: wallLabel(p, 'q').slice(0, 200), cover: !!w.cover,
      big: wallBig && wallBig.wall === w.id ? wallBig.note : '',
      notes: wallNotes(p).map((it) => ({ id: it.wn, name: (w.owners || {})[it.wn] || '', hidden: !!it.wh, text: wallText(it.paras), ink: !!(it.ink && it.ink.length), kind: it.wk || '', fill: it.fill || '' })),
    };
    const json = JSON.stringify(msg);
    if (json === lastWall) return;
    lastWall = json;
    // Covered: students' copies of the page have no drawings, so PadLink gets each one once, to give back to its student
    if (wallInkFor !== w?.id + (w?.cover ? '+' : '')) { wallInkFor = w?.id + (w?.cover ? '+' : ''); wallInkSent = new WeakMap(); }
    if (w && w.cover) {
      for (const it of wallNotes(p)) {
        if (!it.ink || !it.ink.length || wallInkSent.has(it.ink)) continue;
        wallInkSent.set(it.ink, true);
        msg.notes.find((n) => n.id === it.wn).strokes = it.ink;
      }
    }
    post({ type: 'class', msg: { t: 'pageWall', wall: msg } });
  }

  /** The grid a note of this kind goes in (Notice and Wonder: its column). */
  const wallGrid = (p, kind) => (kind && p.wall.sec && p.wall.sec[kind]) || p.wall.grid;

  /** Where the next note's paper goes: the first place in its grid no note is on (a parking lot's notes may have been
   *  moved or deleted). The page grows to fit, for a student who joined later. */
  function wallSpot(p, kind) {
    const g = wallGrid(p, kind), taken = wallNotes(p).map((it) => PadEngine.bounds(it));
    for (let n = 0; n < 400; n++) {
      const col = n % g.cols, row = Math.floor(n / g.cols);
      const x = g.x0 + col * g.cell + Math.round((g.cell - g.side) / 2), y = g.y0 + row * g.cell + Math.round((g.cell - g.side) / 2);
      const cx = x + g.side / 2, cy = y + g.side / 2;
      if (taken.some((b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h)) continue;
      p.h = Math.max(ph(p), Math.ceil(y + g.side + 40));
      return { x, y };
    }
    return { x: g.x0, y: g.y0 };
  }

  function wallNote(p, name, kind = '') {
    const g = wallGrid(p, kind), P = PadEngine.NOTE_PAD, at = wallSpot(p, kind);
    const wn = 'n' + newId();
    p.wall.owners[wn] = name;
    // A sticky note's paper is NOTE_PAD wider than its words all round
    const item = { type: 'text', note: true, fill: WALL_COL_FILLS[kind] || WALL_NOTE, id: newId(), x: at.x + P, y: at.y + P, w: g.side - P * 2, paras: [{ r: [] }], wn, wz: g.z };
    if (wallLayout(p.wall) !== 'lot') item.lock = true; // (a parking lot's notes: the teacher groups them)
    if (kind) item.wk = kind;
    if (p.wall.cover) item.wc = 1;
    p.items.push(item);
    return item;
  }

  /** The grid with the biggest notes for n of them in an area w × h (top left x0, y0). */
  function wallFit(n, w, h, x0, y0) {
    let best = null;
    for (let cols = 1; cols <= Math.min(12, n); cols++) {
      const rows = Math.ceil(n / cols), cell = Math.min(w / cols, h / rows);
      if (!best || cell > best.cell) best = { cols, cell };
    }
    const cell = Math.max(150, Math.floor(best.cell)), side = Math.floor(cell * 0.9);
    const cols = Math.max(1, Math.min(best.cols, Math.floor(w / cell))); // (never wider than its area: the page grows down instead)
    return { cols, cell, side, x0: Math.round(x0 + (w - cols * cell) / 2), y0, z: Math.max(16, Math.min(40, Math.round(side / 11))) };
  }

  /** A student's words (and drawing, and color) on their note. */
  function wallWrite(note, m) {
    if (editing && editing.item === note) finishText();
    const text = String(m.text || '').slice(0, 280).split('\n').slice(0, 12).join('\n');
    const z = PadEngine.noteFit(text, note.w, note.wz || PadText.DEFAULT_Z, Array.isArray(m.ink) && m.ink.length > 0);
    note.paras = PadText.clean(text.split('\n').slice(0, 12).map((line) => ({ r: line ? [{ s: line, c: '#1f2328', f: 'clean', z }] : [] })));
    if (!note.paras.length) note.paras = [{ r: [] }];
    note.ink = Array.isArray(m.ink) ? m.ink : [];
    if (note.wc) wallInkSent.set(note.ink, true); // (it came from PadLink)
    if (WALL_FILLS.includes(m.fill)) note.fill = m.fill;
  }

  const WALL_Q_Y = 66; // the question's place, under the class and day
  const wallHeadText = (s, z) => PadText.clean([{ r: [{ s, c: '#1f2328', f: 'clean', z, b: true }] }]);
  /** The question across the top (new words, or none to take it away); the notes move down if it needs the room.
   *  Returns where the space under it starts. */
  function wallQuestion(p, text) {
    const s = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    let it = wallLabelItem(p, 'q');
    if (!s) { if (it) p.items = p.items.filter((x) => x !== it); return 0; }
    if (!it) { it = { type: 'text', id: newId(), x: 30, y: WALL_Q_Y, w: W - 60, wq: 'q' }; p.items.push(it); }
    it.paras = wallHeadText(s, 44);
    const b = bounds(it), under = Math.ceil(b.y + b.h + 12);
    const tops = p.items.filter((x) => x.wn || (x.wq && x.wq !== 'q')).map((x) => bounds(x).y);
    const top = tops.length ? Math.min(...tops) - (p.wall.names ? 24 : 0) : Infinity;
    if (top < under) {
      const d = Math.ceil(under - top);
      for (const x of p.items) if (x !== it && bounds(x).y >= top) moveItem(x, 0, d);
      for (const g of new Set([p.wall.grid, ...Object.values(p.wall.sec || {})])) g.y0 += d;
      p.h = Math.max(ph(p), Math.ceil(Math.max(...p.items.map((x) => { const r = bounds(x); return r.y + r.h; })) + 40));
    }
    return under;
  }

  /** PadLink's wall commands: make one here, add notes, a student's words or drawing, writing, names, hide, clear,
   *  cover (just paper until it's shown), its question, and a note open big. */
  function wallCommand(m) {
    if (!teacherBoard) return;
    if (m.cmd === 'make') {
      finishText();
      // On a page of its own (after this one) unless this one is empty: the notes never cover the teacher's work
      if (page().wall || page().items.length || page().doc) { pages.splice(cur + 1, 0, newPage('white')); goTo(cur + 1); }
      const p = page();
      const names = (Array.isArray(m.names) ? m.names : []).filter((n) => typeof n === 'string').slice(0, 200);
      const own = (Array.isArray(m.cols) ? m.cols : []).filter((c) => typeof c === 'string' && c.trim()).slice(0, 4).map((c) => c.trim().slice(0, 24));
      const n = Math.max(1, names.length), layout = wallLayout(m) === 'cols' && own.length < 2 ? 'grid' : wallLayout(m);
      const cls = typeof m.cls === 'string' ? m.cls.slice(0, 80) : '';
      p.wall = { id: String(m.id || 'w' + newId()), writing: true, names: false, owners: {}, made: new Date().toISOString(), cls, layout };
      if (layout === 'cols') p.wall.cols = own;
      if (m.cover === true) p.wall.cover = true;
      const under = wallQuestion(p, m.question);
      // As big as the notes can be in rows and columns on the page (under a strip for the title), for this many
      if (layout === 'nw' || layout === 'cols') { // a column for each heading, each student's note in every one
        const kinds = wallKinds(p.wall), gap = 20, w = (W - 60 - gap * (kinds.length - 1)) / kinds.length, y = Math.max(84, under);
        p.wall.sec = {};
        kinds.forEach((k, i) => {
          const g = p.wall.sec[k] = wallFit(n, w, H - y - 106, Math.round(30 + i * (w + gap)), y + 66);
          p.items.push({ type: 'text', id: newId(), x: g.x0, y, w: Math.floor(w - 20), wq: k, paras: wallHeadText(k === 'n' ? 'I notice…' : k === 'w' ? 'I wonder…' : own[i], 40) });
        });
        p.wall.grid = p.wall.sec[kinds[0]];
        for (const name of names) for (const k of kinds) wallNote(p, name, k);
      } else {
        const y = Math.max(90, under);
        // (a parking lot: room for a couple of ideas each, to start with; the page grows)
        p.wall.grid = wallFit(layout === 'lot' ? Math.min(200, Math.max(8, Math.ceil(n * 1.5))) : n, W - 60, H - y - 30, 30, y);
        if (layout !== 'lot') for (const name of names) wallNote(p, name);
      }
      // Which class and day, top left (the teacher can change it, or write the question next to it)
      const label = [layout === 'lot' ? 'Parking lot' : '', cls, new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })].filter(Boolean).join(' · ');
      p.items.push({ type: 'text', id: newId(), x: 30, y: 20, w: 860, paras: PadText.clean([{ r: [{ s: label, c: '#4a5568', f: 'clean', z: 30 }] }]) });
      select(null);
      renderBase();
      toast(layout === 'lot' ? 'A parking lot: students add their ideas as notes, up to 5 each. Drag them into groups.'
        : layout === 'nw' || layout === 'cols' ? `${layout === 'nw' ? 'Notice and Wonder' : own.join(', ')}: ${names.length} student${names.length === 1 ? '' : 's'}, a note each in every column.`
          : `A class wall: ${names.length} note${names.length === 1 ? '' : 's'}. Each student writes on their own.`);
      return;
    }
    if (m.cmd === 'report') { wallReport(m); return; }
    const p = pages.find((pg) => pg.wall && pg.wall.id === m.wall);
    if (!p) return;
    const w = p.wall;
    w.owners = w.owners || {};
    const note = wallNotes(p).find((it) => it.wn === m.note);
    const ownerOf = (it) => String(w.owners[it.wn] || '').toLowerCase();
    if (m.cmd === 'add') {
      for (const name of (Array.isArray(m.names) ? m.names : []).slice(0, 50)) {
        if (typeof name !== 'string') continue;
        for (const kind of wallKinds(w))
          if (!wallNotes(p).some((it) => ownerOf(it) === name.toLowerCase() && (it.wk || '') === kind)) wallNote(p, name, kind);
      }
    } else if (m.cmd === 'post' && wallLayout(w) === 'lot' && typeof m.name === 'string') { // a parking lot idea
      if (wallNotes(p).filter((it) => ownerOf(it) === m.name.toLowerCase()).length < 5 && wallNotes(p).length < 200) wallWrite(wallNote(p, m.name), m);
    } else if (m.cmd === 'remove' && note && wallLayout(w) === 'lot') {
      if (editing && editing.item === note) finishText();
      if (selectedItems().includes(note)) select(null);
      p.items = p.items.filter((it) => it !== note);
      delete w.owners[note.wn];
    } else if (m.cmd === 'write' && note) wallWrite(note, m);
    else if (m.cmd === 'writing') w.writing = !!m.on;
    else if (m.cmd === 'names') w.names = !!m.on;
    else if (m.cmd === 'cover') {
      w.cover = !!m.on;
      for (const it of wallNotes(p)) { if (m.on) it.wc = 1; else delete it.wc; }
      if (m.on) wallBigShow(null);
    } else if (m.cmd === 'question') { if (editing && editing.item === wallLabelItem(p, 'q')) finishText(); wallQuestion(p, m.text); }
    else if (m.cmd === 'big') {
      if (!m.on) wallBigShow(null);
      else {
        if (p !== page()) goTo(pages.indexOf(p));
        if (m.dir && wallBig) wallBigStep(m.dir);
        else { const list = wallBigList(p), it = note && wallDone(note) ? note : list[0]; if (it) wallBigShow(p, it); }
      }
    }
    else if (m.cmd === 'hide' && note) { if (m.on) note.wh = true; else delete note.wh; }
    else if (m.cmd === 'clear' && note) { note.paras = [{ r: [] }]; note.ink = []; }
    renderBase();
  }

  /** Every class wall in this board, for Class tools (its report and compare buttons), when the list changes. */
  let lastBoardWalls = '';
  function boardWallsChanged() {
    if (!wallUiReady || !teacherBoard || (go && !classHost) || !host) return;
    const list = [];
    pages.forEach((p, i) => {
      if (!p.wall) return;
      const notes = wallNotes(p);
      list.push({ id: p.wall.id, page: i + 1, made: p.wall.made || null, cls: p.wall.cls || '', layout: wallLayout(p.wall), cols: wallCols(p), q: wallLabel(p, 'q').slice(0, 200), notes: notes.length, written: notes.filter(wallDone).length, here: p === page() });
    });
    const json = JSON.stringify(list);
    if (json === lastBoardWalls) return;
    lastBoardWalls = json;
    post({ type: 'class', msg: { t: 'boardWalls', list } });
  }

  /** PadLink asks for walls for a PDF report: each one's notes (with names: the report is the teacher's) and a picture of it. */
  function wallReport(m) {
    finishText();
    const walls = [];
    for (const id of (Array.isArray(m.ids) ? m.ids : []).slice(0, 12)) {
      const i = pages.findIndex((pg) => pg.wall && pg.wall.id === id);
      if (i < 0) continue;
      const p = pages[i], owners = p.wall.owners || {};
      // The wall as the class saw it (no names over the notes), at a size for a printed page
      const c = document.createElement('canvas');
      const scale = Math.min(1, 1400 / W);
      c.width = Math.round(W * scale);
      c.height = Math.round(ph(p) * scale);
      const cx = c.getContext('2d');
      cx.setTransform(scale, 0, 0, scale, 0, 0);
      renderPage(cx, { ...p, items: p.items.map((it) => (it.wc ? { ...it, wc: undefined } : it)) }); // (a covered wall's words are in the teacher's report)
      walls.push({
        id, page: i + 1, made: p.wall.made || null, cls: p.wall.cls || '', picture: c.toDataURL('image/jpeg', 0.85),
        layout: wallLayout(p.wall), cols: wallCols(p), q: wallLabel(p, 'q').slice(0, 200),
        notes: wallNotes(p).map((it) => ({ name: owners[it.wn] || '', text: wallText(it.paras), ink: it.ink || [], hidden: !!it.wh, fill: it.fill || WALL_NOTE, kind: it.wk || '' })),
      });
    }
    post({ type: 'class', msg: { t: 'wallData', req: m.req, walls } });
  }

  /** A student's page to draw for the PDF of the class's boards (classtools.js asks for one at a time): a picture of it. */
  async function boardPicture(m) {
    const pics = new Map();
    await Promise.all(Object.entries(m.images || {}).map(([id, url]) => new Promise((done) => {
      const img = new Image();
      img.onload = img.onerror = done;
      img.src = url;
      pics.set(Number(id), img);
    })));
    const p = m.page || {}, h = p.h || H;
    const c = document.createElement('canvas');
    const k = Math.min(1, 1500 / W, 12000 / h); // a printed page's size (a long page: what a canvas can hold)
    c.width = Math.round(W * k);
    c.height = Math.round(h * k);
    let picture = null;
    const own = PadEngine.configure({}).image; // the engine draws this board's pictures; the student's, just while drawing theirs
    PadEngine.configure({ image: (id) => pics.get(id) || null });
    try {
      const g = c.getContext('2d');
      g.setTransform(k, 0, 0, k, 0, 0);
      PadEngine.renderPage(g, { bg: p.bg || 'white', h, doc: p.doc, items: p.items || [] });
      picture = c.toDataURL('image/jpeg', 0.86);
    } catch (e) { console.warn('Drawing a student board:', e); } finally { PadEngine.configure({ image: own }); }
    post({ type: 'class', msg: { t: 'boardPicture', req: m.req, n: m.n, picture, tall: h > H * 1.15 } });
  }

  /** Show names: each name over its note (on the whiteboard only: students' copies never have them). */
  function drawWallNames(ctx, p) {
    if (!wallUiReady || !p.wall || !p.wall.names) return;
    const owners = p.wall.owners || {};
    ctx.save();
    ctx.textBaseline = 'bottom';
    for (const it of wallNotes(p)) {
      const name = owners[it.wn];
      if (!name) continue;
      const b = PadEngine.bounds(it);
      const z = Math.max(14, Math.min(26, Math.round(b.w / 11)));
      ctx.font = `600 ${z}px system-ui, sans-serif`;
      ctx.fillStyle = PadEngine.isDark(p) ? '#e9edf5' : '#3b4252';
      ctx.fillText(name, b.x + 4, b.y - 4, b.w - 8);
    }
    ctx.restore();
  }
  // ---------- one note of the class wall, over the whole whiteboard ----------
  // A tap on a note with Select (twice in a parking lot, where one tap picks it up), or Show big in Class tools, opens
  // it for the class to read and talk about: its words and drawing, its column and the question, never whose it is
  // unless Show names is on. The arrows go through the notes with something on them.
  var wallBig = null; // eslint-disable-line no-var -- {wall, note} open now (read by redraws before this point)
  const noteScreen = { el: null };
  const kindAt = (p, it) => wallKinds(p.wall).indexOf(it.wk || '');
  /** The notes to go through: with something on them, not hidden, a column at a time. */
  const wallBigList = (p) => wallNotes(p).filter((it) => wallDone(it) && !it.wh).sort((a, b) => kindAt(p, a) - kindAt(p, b));
  function wallTap(x, y) {
    if (!wallUiReady || !teacherBoard || !page().wall || page().wall.cover) return false;
    const it = [...wallNotes(page())].reverse().find((n) => { const b = bounds(n); return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; });
    if (!it || it.wh || !wallDone(it)) return false;
    select(null);
    wallBigShow(page(), it);
    renderBase();
    return true;
  }
  function wallBigShow(p, it) {
    wallBig = p && it ? { wall: p.wall.id, note: it.wn } : null;
    if (wallBig && !noteScreen.el) {
      const el = noteScreen.el = document.createElement('div');
      el.className = 'note-screen';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', 'A note from the class wall');
      el.innerHTML = '<div class="ns-top"><p class="ns-q"></p><button type="button" class="ns-done">Back to the wall</button></div>'
        + '<button type="button" class="ns-go" data-dir="-1" aria-label="The note before"><svg class="i"><use href="#b-chev-left"/></svg></button><canvas></canvas><button type="button" class="ns-go" data-dir="1" aria-label="The next note"><svg class="i"><use href="#b-chev-right"/></svg></button>'
        + '<div class="ns-foot"><b class="ns-who"></b><span class="ns-n"></span></div><p class="ns-words" aria-live="polite"></p>';
      document.body.appendChild(el);
      el.querySelector('.ns-done').addEventListener('click', () => { wallBigShow(null); renderBase(); });
      for (const b of el.querySelectorAll('.ns-go')) b.addEventListener('click', () => { wallBigStep(Number(b.dataset.dir)); renderBase(); });
      addEventListener('resize', () => wallBigDraw());
      document.addEventListener('keydown', (e) => {
        if (!wallBig) return;
        const dir = { ArrowLeft: -1, ArrowRight: 1, PageUp: -1, PageDown: 1 }[e.key];
        if (!dir && e.key !== 'Escape') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (dir) wallBigStep(dir); else wallBigShow(null);
        renderBase();
      }, true);
    }
    if (noteScreen.el) { noteScreen.el.hidden = !wallBig; if (wallBig) noteScreen.el.querySelector('.ns-done').focus({ preventScroll: true }); }
    wallBigDraw();
  }
  function wallBigStep(dir) {
    const p = page(), list = p.wall ? wallBigList(p) : [];
    if (!wallBig || !list.length) return;
    const at = list.findIndex((it) => it.wn === wallBig.note);
    wallBig.note = list[(at + dir + list.length) % list.length].wn;
    wallBigDraw();
  }
  function wallBigDraw() {
    if (!wallUiReady || !wallBig) return;
    const p = page(), el = noteScreen.el, it = p.wall && p.wall.id === wallBig.wall ? wallNotes(p).find((n) => n.wn === wallBig.note) : null;
    if (!it || it.wh || !wallDone(it)) { wallBig = null; el.hidden = true; return; } // (turned the page, or the note was hidden or cleared)
    const list = wallBigList(p), head = wallHead(p, it.wk), name = p.wall.names ? (p.wall.owners || {})[it.wn] || '' : '';
    el.querySelector('.ns-q').textContent = wallLabel(p, 'q');
    el.querySelector('.ns-who').textContent = [head, name].filter(Boolean).join(' · ');
    el.querySelector('.ns-n').textContent = `${list.indexOf(it) + 1} of ${list.length}`;
    el.querySelector('.ns-words').textContent = wallText(it.paras) || 'A drawing';
    for (const b of el.querySelectorAll('.ns-go')) b.style.visibility = list.length > 1 ? '' : 'hidden';
    // The note as it is on the page, as big as fits (its shadow has room too)
    const c = el.querySelector('canvas'), b = bounds(it), m = b.w * 0.05, w = b.w + m * 2, h = b.h + m * 2;
    const room = { w: innerWidth - 232, h: innerHeight - el.querySelector('.ns-top').offsetHeight - el.querySelector('.ns-foot').offsetHeight - 56 };
    const k = Math.max(0.1, Math.min(room.w / w, room.h / h)), dpr = window.devicePixelRatio || 1;
    c.style.width = `${Math.round(w * k)}px`;
    c.style.height = `${Math.round(h * k)}px`;
    c.width = Math.round(w * k * dpr);
    c.height = Math.round(h * k * dpr);
    const cx = c.getContext('2d');
    cx.setTransform(k * dpr, 0, 0, k * dpr, (m - b.x) * k * dpr, (m - b.y) * k * dpr);
    PadEngine.drawItem(cx, { ...it, wc: undefined }, false);
  }
  var wallUiReady = true; // eslint-disable-line no-var -- read by redraws that can run before this point

  function pulseHands() {
    if (!handCorner || handCorner.hidden) return;
    handCorner.classList.remove('pulse');
    void handCorner.offsetWidth; // start the animation again
    handCorner.classList.add('pulse');
  }
  /** The grid of student boards, over the whiteboard (its own page, in a frame), until it's closed. */
  let studentGrid = null;
  function openStudentGrid(url) {
    if (studentGrid) return;
    openClass(false);
    classPanel.closeCard();
    studentGrid = document.createElement('div');
    studentGrid.className = 'student-grid-over';
    const frame = document.createElement('iframe');
    frame.title = 'Student boards';
    // (On the PC, or a computer hosting the class in the browser, the class can see it: answers start hidden.)
    frame.src = go && !classHost ? url : url.split('#')[0] + '#projector';
    studentGrid.appendChild(frame);
    document.body.appendChild(studentGrid);
    frame.focus();
  }
  window.addEventListener('message', (e) => {
    if (e.origin === location.origin && e.data && e.data.padlink === 'closeGrid' && studentGrid) { studentGrid.remove(); studentGrid = null; }
  });

  function openClass(open) {
    $('#classSheet').hidden = !open;
    if (open && $('#setSheet')) { $('#setSheet').hidden = true; $('#settingsBtn').classList.remove('on'); }
    $('#classBtn').classList.toggle('on', open);
    if (open) { classPanel.closeCard(); classPanel.opened(); }
    if (studentNews) showHands(studentNews); // the corner steps aside while the panel (which lists the hands) is open
  }
  $('#classBtn').addEventListener('click', () => openClass($('#classSheet').hidden));

  // ---------- Settings: PadLink's settings on this PC (the same as its ⚙ Settings window, and the iPad's "On the PC") ----------
  const pcSettings = window.PadPcSettings ? PadPcSettings.Panel({
    body: $('#setBody'),
    send: (msg) => post({ type: 'class', msg }),
    connected: () => !!host,
    notice: (text) => toast(text),
  }) : null;
  function openSettings(open) {
    $('#setSheet').hidden = !open;
    $('#settingsBtn').classList.toggle('on', open);
    if (open) { openClass(false); classPanel.closeCard(); if (pcSettings) pcSettings.opened(); }
    if (studentNews) showHands(studentNews); // the ✋ corner steps aside while Settings is open
  }
  $('#settingsBtn').addEventListener('click', () => openSettings($('#setSheet').hidden));
  $('#setClose').addEventListener('click', () => openSettings(false));
  $('#classClose').addEventListener('click', () => openClass(false));
  post({ type: 'class', msg: { t: 'timerNow' } }); // the timer may already be running (started on the iPad)

  // ---------- the pad's whiteboard buttons ----------
  // While the board is open, the iPad/iPhone shows these tools as its own buttons. The board tells the pad (through
  // PadLink) whenever its tool, colors, sizes or page change, and the pad's buttons arrive here as 'wb' commands,
  // so the two always agree, whichever side was tapped.

  function boardState() {
    let sel = null;
    if (selected) {
      const info = selInfo(selected);
      sel = {
        kind: selected.temp ? 'multi' : selected.type, count: selected.type === 'group' ? selected.items.length : 1,
        name: info.name, color: info.color, fill: info.fill, size: info.size, dash: info.dash, alpha: info.alpha, canDash: info.canDash, canAlpha: info.canAlpha,
        rot: Math.round((selected.type === 'group' ? selected.frame : selected.rot) || 0), canColor: info.canColor, canFill: info.canFill, canThick: info.canThick,
        lock: isLocked(selected),
      };
      const fr = selFrame(selected);
      sel.box = [Math.round(fr.box.w), Math.round(fr.box.h)]; // the selection box's size in its own (turned) frame
      if (selectedHasParts()) Object.assign(sel, { shape: selected.shape, parts: selected.parts, frac: !!selected.frac });
      if (selected.type === 'shape') {
        if (selected.shape === 'numline') { const r = PadEngine.numlineRange(selected); Object.assign(sel, { from: r.from, to: r.to }); }
        if (selected.shape === 'axes') Object.assign(sel, { nums: !!selected.nums, step: selected.step || 1, quad: !!selected.quad });
        if (PadEngine.MARK_SHAPES.has(selected.shape)) Object.assign(sel, { shape: selected.shape, canMarks: true, marks: marksOf(selected) });
        if (UNIT_SHAPES.has(selected.shape)) Object.assign(sel, { shape: selected.shape, units: selected.units === 'cm' ? 'cm' : 'in' });
      }
    }
    return {
      toolsAway,
      addMode,
      boardName,
      tool,
      lastShape,
      pen: { ...settings.pen },
      highlighter: { ...settings.highlighter },
      shape: { color: settings.shape.color, fill: settings.shape.fill, fillAlpha: settings.shape.fillAlpha, dash: settings.shape.dash, size: settings.shape.size, parts: { ...settings.shape.parts }, frac: settings.shape.frac,
        from: settings.shape.from, to: settings.shape.to, nums: settings.shape.nums, step: settings.shape.step, quad: settings.shape.quad, marks: settings.shape.marks, units: settings.shape.units },
      eraser: { ...settings.eraser },
      sel,
      page: cur + 1,
      pages: pages.length,
      hid: [hiddenAt(cur - 1), hiddenAt(cur), hiddenAt(cur + 1)], // hidden from students: the page before, this one, the one after
      bg: page().bg || 'white',
      zoomed: view.z > 1.01,
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0,
      empty: page().items.length === 0 && !page().doc,
      drawn: hasDrawings(), // drawings on this page (the trash clears these first; pictures stay)
      pics: hasPictures(), // pictures on it, or behind it (the trash's second tap)
      doc: !!page().doc, // the page has a picture behind its drawings (a capture, an imported page)
      windows: padWindows, // the open windows, when the pad asked to capture one
      editing: editing ? { id: editing.item.id, paras: editing.item.paras, math: editing.math, by: editing.by, rev: editing.rev } : null,
      palettes: { pen: PEN_COLORS, highlighter: HIGHLIGHT_COLORS, note: NOTE_COLORS },
      note: { ...settings.note },
    };
  }

  /** Tell the pad what's chosen now (soon, once per burst of changes, and only if something changed). */
  function reportState(force) {
    if (!host) return;
    if (force) lastState = '';
    clearTimeout(stateTimer);
    stateTimer = setTimeout(() => {
      const state = boardState();
      const json = JSON.stringify(state);
      if (json === lastState) return;
      lastState = json;
      post({ type: 'wbState', state });
    }, 30);
  }

  // ---------- the iPad pressing on the page ----------
  // For Select, shapes, text and math the iPad (drawing its own copy of the board) sends where on the page the Pencil
  // or a finger presses, moves and lets go. The board takes that as a touch on its own page, so every tool works
  // exactly as on the PC: no Windows pen in between, and nothing for the iPad to do differently.
  const PAD_POINTER = 7771; // an id of its own, apart from real pointers on the PC
  let padPointerDown = false;

  function padPointer(k) {
    const r = live.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const type = { down: 'pointerdown', move: 'pointermove', up: 'pointerup', cancel: 'pointercancel' }[k.e];
    if (!type || (k.e !== 'down' && !padPointerDown)) return; // only while pressed: no hover needed
    padPointerDown = k.e === 'down' || k.e === 'move';
    const pressed = k.e === 'down' || k.e === 'move';
    live.dispatchEvent(new PointerEvent(type, {
      pointerId: PAD_POINTER, pointerType: 'pen', isPrimary: true, bubbles: true, cancelable: true,
      clientX: r.left + ((k.x - view.x) * view.z / W) * r.width,
      clientY: r.top + ((k.y - view.y) * view.z / H) * r.height,
      pressure: pressed ? (k.p ?? 0.5) : 0, button: 0, buttons: pressed ? 1 : 0, shiftKey: !!k.shift,
    }));
  }

  // ---------- strokes and erasing done on the iPad ----------
  // With its own copy of the board, the iPad draws pen and highlighter strokes itself and sends them here: begin
  // (how the stroke looks), its points as they're drawn (shown here live, for the class), then end (it becomes part of
  // the page, one Undo step). Its eraser sends where it rubbed; whatever it touches goes, as with the PC's eraser.
  const padStrokes = new Map(); // the iPad's strokes being drawn: id -> stroke
  let padErase = null;          // { before, changed } while the iPad's eraser is down

  function padInk(k) {
    if (k.op === 'begin') {
      const it = { type: 'stroke', tool: k.tool, color: k.color, size: k.size, pts: [] };
      if (k.tool === 'pen') it.medium = k.medium || 'pen';
      padStrokes.set(k.id, it);
    } else if (k.op === 'set') { // it snapped straight there: these points instead
      const it = padStrokes.get(k.id);
      if (it && Array.isArray(k.pts) && k.pts.length) { it.pts = k.pts; renderLive(); }
    } else if (k.op === 'pts' || k.op === 'end') {
      const it = padStrokes.get(k.id);
      if (!it) return;
      if (k.pts) it.pts.push(...k.pts);
      if (k.op === 'pts') { renderLive(); return; }
      padStrokes.delete(k.id);
      if (!it.pts.length) { renderLive(); return; }
      pushUndo();
      page().items.push(it);
      const b = bounds(it);
      growFor(b.y + b.h);
      renderBase();
    } else if (k.op === 'erase') {
      if (!padErase) padErase = { before: snapshot(), changed: false };
      for (const [x, y] of k.pts || []) eraseWith(x, y, k.r, padErase);
      if (k.done) {
        if (padErase.changed) { undoStack.push(padErase.before); redoStack.length = 0; reportState(); }
        padErase = null;
      }
    }
  }

  // ---------- the iPad's own copy of the board ----------
  // In whiteboard mode the iPad (or iPhone) draws the board itself, with the same engine (engine.js), instead of
  // showing a video of the PC screen. The board sends it the page it's on as it changes: each item once (and again
  // when it changes), the order of the items, each picture once, and what's moving right now (the stroke being drawn,
  // the selection, the eraser ring). Items and pages get ids for this only; they aren't saved.
  const mirror = { on: false, pad: false, follow: false, ids: new WeakMap(), next: 1, pageIds: new WeakMap(), nextPage: 1, sent: new Map(), imgs: new Set(), timer: 0, liveTimer: 0, lastLive: '' };
  const mirrorId = (o, map, key) => { let id = map.get(o); if (!id) { id = mirror[key]++; map.set(o, id); } return id; };

  /** Changes when the item does (cheap for long strokes: their size, and a few points). */
  function itemSig(it) {
    if (it.type === 'stroke') {
      const p = it.pts, n = p.length;
      return `s|${it.tool}|${it.color}|${it.size}|${it.medium}|${it.rot || 0}|${n}|${p[0]}|${p[n >> 1]}|${p[n - 1]}`;
    }
    if (it.type === 'group') return `g|${it.rot || 0}|${it.frame || 0}[${it.items.map(itemSig).join(';')}]`;
    return JSON.stringify(it);
  }
  function imagesIn(it, out) {
    if (it.type === 'image') out.add(it.img);
    else if (it.type === 'group') for (const c of it.items) imagesIn(c, out);
    return out;
  }
  function mirrorImages(ids) {
    for (const id of ids) {
      if (id == null || mirror.imgs.has(id)) continue;
      const url = imageData.get(id);
      if (!url) continue; // still loading: sent with a later change
      mirror.imgs.add(id);
      post({ type: 'mirror', msg: { t: 'mimg', id, url } });
    }
  }

  /** The pad starts (or stops) drawing its own copy: send everything again from the start. */
  function mirrorStart(op) { mirror.pad = op === 'start'; mirrorRestart(); }
  /** Student Mode, Follow me: students see this board (PadLink keeps a copy for them, and sends it on). */
  function mirrorFollow(on) { mirror.follow = !!on; mirrorRestart(); }
  function mirrorRestart() {
    mirror.on = mirror.pad || mirror.follow;
    mirror.sent.clear();
    mirror.imgs.clear();
    mirror.lastLive = '';
    if (mirror.on) { mirrorFlush(); mirrorLiveFlush(); }
  }

  function mirrorChanged() { if (mirror.on && !mirror.timer) mirror.timer = setTimeout(mirrorFlush, 30); }
  function mirrorFlush() {
    clearTimeout(mirror.timer);
    mirror.timer = 0;
    if (!mirror.on) return;
    const p = page(), pid = mirrorId(p, mirror.pageIds, 'nextPage');
    let sent = mirror.sent.get(pid);
    const first = !sent;
    if (!sent) { sent = new Map(); mirror.sent.set(pid, sent); }
    const ids = [], add = [], imgs = new Set();
    if (p.doc) imgs.add(p.doc.img);
    for (const it of p.items) {
      const id = mirrorId(it, mirror.ids, 'next');
      ids.push(id);
      imagesIn(it, imgs);
      const s = itemSig(it);
      if (sent.get(id) !== s) { sent.set(id, s); add.push([id, wallShown(it)]); }
    }
    const keep = new Set(ids);
    for (const id of [...sent.keys()]) if (!keep.has(id)) sent.delete(id);
    mirrorImages(imgs); // pictures first, so the page draws with them
    post({ type: 'mirror', msg: { t: 'mpage', pid, first, bg: p.bg, h: ph(p), doc: p.doc, ids, add, view: { x: view.x, y: view.y, z: view.z }, hide: (lessonBoard && !!p.hidden) || undefined } });
  }

  function mirrorLive() { if (mirror.on && !mirror.liveTimer) mirror.liveTimer = setTimeout(mirrorLiveFlush, 33); }
  function mirrorLiveFlush() {
    clearTimeout(mirror.liveTimer);
    mirror.liveTimer = 0;
    if (!mirror.on) return;
    const msg = {
      t: 'mlive',
      preview: preview || null,
      sel: selected ? { ...selFrame(selected), ...(isLocked(selected) ? { lock: true } : {}) } : null, // locked: drawn without handles
      eraser: eraserAt ? [eraserAt[0], eraserAt[1], SIZES.eraser[settings.eraser.size] / 2] : null,
      marquee: action?.kind === 'marquee' ? [action.x0, action.y0, action.x1, action.y1] : null,
    };
    const json = JSON.stringify(msg);
    if (json === mirror.lastLive) return;
    mirror.lastLive = json;
    if (preview) mirrorImages(imagesIn(preview, new Set()));
    post({ type: 'mirror', msg });
  }

  /** A button on the pad: a tool (with its pen type, color, size, Parts) or an action such as undo or the next page. */
  function padCommand(c) {
    if (c.mirror) mirrorStart(c.mirror); // the iPad draws its own copy of the board
    if (c.ink) padInk(c.ink); // a stroke drawn, or erasing done, on the iPad itself
    if (c.ptr) padPointer(c.ptr); // the iPad pressing on the page (Select, shapes, text, math)
    if (c.pan) panBy(c.pan.dx, c.pan.dy); // two fingers moving on the iPad (page units)
    if (c.zoom) zoomAtView(c.zoom.fx, c.zoom.fy, c.zoom.f); // a pinch on the iPad, about a point in the view
    if (c.tool && (PLAIN_TOOLS.has(c.tool) || SHAPES.has(c.tool)) && c.tool !== tool) setTool(c.tool);
    if (c.tool) openShapeFly(false);
    if (c.medium && MEDIA[c.medium]) settings.pen.medium = c.medium;
    if (['partial', 'stroke', 'object'].includes(c.emode)) setEraserMode(c.emode);
    const s = setting();
    if (c.color && 'color' in s) s.color = c.color;
    if (c.fill === 'none' || /^#[0-9a-f]{6}$/i.test(c.fill || '')) settings.shape.fill = c.fill; // the pad's Shapes → Fill
    if (DASHES.includes(c.dash)) settings.shape.dash = c.dash; // the pad's line style
    if (Number.isFinite(c.fillpct) && c.fillpct >= 10 && c.fillpct <= 100) settings.shape.fillAlpha = c.fillpct / 100; // the pad's fill opacity
    if (typeof c.size === 'number' && 'size' in s) s.size = Math.max(0, Math.min(2, c.size));
    if (c.parts) changeParts(c.parts);
    if (typeof c.frac === 'boolean') setFracLabels(c.frac);
    if (Number.isFinite(c.nlfrom)) setShapeOpt('from', c.nlfrom); // the pad's number line Start / End
    if (Number.isFinite(c.nlto)) setShapeOpt('to', c.nlto);
    if (typeof c.axnums === 'boolean') setShapeOpt('nums', c.axnums); // the pad's axes options
    if ([1, 2, 5, 10].includes(c.axstep)) setShapeOpt('step', c.axstep);
    if (typeof c.axquad === 'boolean') setShapeOpt('quad', c.axquad);
    if (typeof c.marks === 'boolean') setShapeOpt('marks', c.marks); // the pad's geometry marks
    if (c.units === 'in' || c.units === 'cm') setShapeOpt('units', c.units); // the pad's ruler: inches or centimeters
    if (c.text && editing && c.text.id === editing.item.id) padText(c.text);
    if (c.add) padAdd(c.add);
    if (c.sel && c.sel.op) editSelected(c.sel.op, c.sel.v); // the pad's Select panel
    if (c.pages) padPages(c.pages); // the pad's Pages panel
    if (c.boards) padBoards(c.boards); // the pad's Boards panel
    if (c.bg) setBackground(c.bg); // the pad's page menu
    switch (c.action) {
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'prev': stepPage(-1); break;
      case 'next': stepPage(1); break;
      case 'add': addPageAfter(); break;
      case 'fit': resetZoom(); break;
      case 'clear': clearPage(false); break; // the pad already asked
      case 'clearall': clearPage(true); break;
      case 'delpage': deletePage(); break; // asked on the pad too
      case 'duplicate': duplicatePage(); break;
      case 'removedoc': removePagePicture(); break;
      case 'unlockdoc': unlockDoc(); break; // Imported page → Make movable, on the pad
      case 'clearpics': clearPictures(); break; // the pad already asked
      case 'tools': setToolsAway(!toolsAway); break; // "Tools on the PC" on the pad
    }
    if (c.tool || c.medium || c.emode || c.color || c.fill || c.dash || c.fillpct || typeof c.size === 'number') {
      stylePopTucked = false;
      renderSwatches();
      renderSizes();
      renderMedia();
      renderParts();
      updateStylePop();
    }
    reportState(c.action === 'get');
  }

  // ---------- Pages and boards from the pad ----------
  // The pad shows every page as a picture too: it asks for them ('thumbs'), goes to one, or moves one. Messages for the
  // pad go through PadLink ('toPad').
  const toPad = (msg) => post({ type: 'toPad', msg });
  function sendPagePictures() {
    toPad({ t: 'pagethumbs', cur, list: pages.map((p) => pagePicture(p, 192, 108).toDataURL('image/jpeg', 0.6)), hidden: pages.map((p) => lessonBoard && !!p.hidden) });
  }
  /** Peek: a page hidden from students, big, on the iPad or iPhone only (the PC and the projector stay where they are). */
  // As sharp as the pad's screen needs (it says how wide, with room to zoom in): a PDF's or slide's small print stays
  // readable. At most about 16 million pixels, so a very tall page doesn't make a huge picture.
  function sendPeek(n, want) {
    const p = pages[n];
    if (!p) return;
    const tall = Math.min(ph(p), 4 * H) / W;
    let w = Math.max(960, Math.min(3840, Math.round(Number(want) || 1280)));
    w = Math.min(w, Math.floor(Math.sqrt(16e6 / tall)));
    const h = Math.round(w * tall);
    toPad({ t: 'peek', n, url: pagePicture(p, w, h).toDataURL('image/jpeg', 0.88) });
  }
  function padPages(p) {
    if (p.op === 'thumbs') sendPagePictures();
    else if (p.op === 'hide') { setPageHidden(p.n, !!p.on); sendPagePictures(); }
    else if (p.op === 'peek') sendPeek(p.n, p.w);
    // All pages on the pad: several at once (it asked first)
    else if (p.op === 'dupmany' && Array.isArray(p.list)) { duplicatePages(p.list); sendPagePictures(); }
    else if (p.op === 'delmany' && Array.isArray(p.list)) { deletePages(p.list); sendPagePictures(); }
    else if (p.op === 'hidemany' && Array.isArray(p.list)) { for (const i of p.list) setPageHidden(i, !!p.on, true); toast(p.on ? `${p.list.length} pages hidden from students.` : `${p.list.length} pages shown to students again.`); renderBase(); renderPagesPanel(); sendPagePictures(); }
    else if (p.op === 'movemany' && Array.isArray(p.list)) { movePages([...new Set(p.list)].filter((i) => pages[i]).sort((a, b) => a - b), Number(p.before) || 0); sendPagePictures(); }
    else if (p.op === 'go') goTo(p.n);
    else if (p.op === 'move') { movePage(p.from, p.to); sendPagePictures(); }
  }

  // Boards from the pad: the list, open one, start a new one.
  let padWantsBoards = false;
  function padBoards(b) {
    if (b.op === 'list') { padWantsBoards = true; post({ type: 'boardList' }); }
    else if (b.op === 'open' && b.id) { saveNow(); toast('Opening the board…'); post({ type: 'boardOpen', id: b.id }); }
    else if (b.op === 'new') { startNewBoard(); toast('Started a new board. The previous one is saved.'); }
  }

  // ---------- tips ----------

  if (window.PadTips) { // the small ? on the tools' panel
    window.PadTips.at.board = () => (SHAPES.has(tool) ? 'shapes' : tool === 'select' && selected?.type === 'shape' ? 'shapes' : tool);
    window.PadTips.openLink = openLink;
    window.PadTips.guide = !student;
  }
  $('#helpBtn').addEventListener('click', () => { $('#boardHelp').hidden = false; });
  // Each topic's page in the PadLink guide (getpadlink.com), for Learn more. Students' boards don't show it.
  const GUIDE = 'https://getpadlink.com/guide/';
  const guidePages = { draw: 'whiteboard.html#pens', shapes: 'whiteboard.html#shapes', text: 'whiteboard.html#text', select: 'whiteboard.html#select',
    add: 'whiteboard.html#bring', pages: 'whiteboard.html#pages', boards: 'whiteboard.html#boards', go: 'planning.html', students: 'students.html',
    ipad: 'whiteboard.html#ipad', keys: 'whiteboard.html#keys' };
  $('#helpGuide').hidden = !!student;
  $('#helpGuide').addEventListener('click', (e) => { e.preventDefault(); openLink($('#helpGuide').href); });
  $('#helpFeedback').hidden = !!student; // (feedback is for teachers and testers; the page works out the device)
  $('#helpFeedback').addEventListener('click', (e) => { e.preventDefault(); openLink($('#helpFeedback').href); });
  // Tips: one topic at a time
  for (const b of document.querySelectorAll('.help-nav button')) b.addEventListener('click', () => {
    for (const n of document.querySelectorAll('.help-nav button')) n.classList.toggle('on', n === b);
    for (const s of document.querySelectorAll('.help-pane section')) s.hidden = s.dataset.topic !== b.dataset.topic;
    $('.help-pane').scrollTop = 0;
    $('#helpGuide').href = GUIDE + (guidePages[b.dataset.topic] || 'whiteboard.html');
  });
  $('#helpClose').addEventListener('click', () => { $('#boardHelp').hidden = true; });

  // ---------- save ----------
  $('#save').addEventListener('click', () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = ph(); // the whole page, however tall
    renderPage(c.getContext('2d'), page());
    const dataUrl = c.toDataURL('image/png');
    const name = `whiteboard-page-${cur + 1}.png`;
    if (host) post({ type: 'saveImage', dataUrl, name });
    else { const a = document.createElement('a'); a.href = dataUrl; a.download = name; a.click(); }
  });

  // ---------- window ----------
  $('#fullscreen').addEventListener('click', () => post({ type: 'fullscreen' }));
  $('#close').addEventListener('click', () => { finishText(); saveNow(); post({ type: 'close' }); });

  let toastTimer = 0;
  function toast(text, ms = 3500) {
    const t = $('#toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, ms);
  }

  if (host) {
    host.addEventListener('message', (e) => {
      const msg = e.data;
      if (msg.t === 'notice') { toast(msg.text, 5000); return; }
      if (msg.t && classPanel.onMessage(msg)) return; // Class tools news (timer, class lists, a name picked)
      if (msg.t && pcSettings && pcSettings.onMessage(msg)) return; // the PC's settings (Settings)
      switch (msg.type) {
        case 'image': placeImage(msg.dataUrl); break;
        case 'pdf': openPicker(msg); break;
        case 'thumb': {
          const img = document.querySelector(`.thumb[data-index="${msg.index}"] img`);
          if (img && pdf && pdf.id === msg.id) { img.src = msg.dataUrl; pickPv.thumb(msg.index); }
          break;
        }
        case 'pdfPreview': // a page drawn big for the preview: here, or for the pad's chooser
          if (msg.toPad) toPad({ t: 'drive', op: 'preview', id: msg.id, index: msg.index, url: msg.dataUrl });
          else if (pdf && pdf.id === msg.id) pickPv.got(msg.index, msg.dataUrl);
          break;
        // In order: each page waits for the one before (its picture loads first), and Done for the last page.
        case 'pdfPage': pdfWork = pdfWork.then(() => addPdfPage(msg)).catch((err) => console.warn(err)); break;
        case 'pdfDone': pdfWork = pdfWork.then(() => finishPdf(msg)); break;
        case 'saved': toast('Saved ' + msg.path); break;
        case 'capture': addCapture(msg); break;
        case 'windows':
          if (padWantsWindows) { padWantsWindows = false; padWindows = msg.list; reportState(); } // for the pad's list
          else showWindowList(msg.list);
          break;
        case 'status': toast(msg.text); break;
        // (Class tools → Polls in this board → Start: already on its page, the zoom stays, e.g. on the question)
        case 'wall': wallCommand(msg); break; // the class wall (StudentClass.Wall.cs)
        case 'resultsScroll': { // the iPad's slider: how far down the results showing here are (0 top, 1 bottom)
          const card = openResults();
          if (!card) break;
          if (typeof msg.pos === 'number') glideResults(card, Math.max(0, Math.min(1, msg.pos)));
          else card.scrollBy({ top: msg.dir === 0 ? -card.scrollHeight : msg.dir * card.clientHeight * 0.7, behavior: 'smooth' });
          break;
        }
        case 'pollSave': savePagePoll(msg); break; // Class tools' poll editor: Save to this page
        case 'cards': cardsDo(msg.cmd, msg.page, msg.side); break; // flashcards, from Class tools
        case 'goPage': if (Number.isInteger(msg.page) && msg.page >= 0 && msg.page < pages.length) { if (msg.page !== cur) goTo(msg.page); pageMenu.hidden = true; } break;
        case 'boardData': boardLoading = loadBoard(msg); break;
        case 'goPair': if (!goDialog.hidden) showGoPair(msg); break;
        case 'openGo': $('#goBoards').click(); break; // the PC window's PadLink Go link
        case 'openBoard': saveNow(); toast('Opening the board from PadLink Go…'); post({ type: 'boardOpen', id: msg.id }); break; // Go's Open on the classroom screen
        case 'boardArrived': boardArrived(msg); break;
        case 'boardNone': startNewBoard(); break;
        case 'saveNow': saveNow(); post({ type: 'savedNow' }); break; // PadLink is closing (or restarting to update)
        case 'device': onDevice(!!msg.connected); break;
        case 'boards':
          showBoards(msg.list);
          if (padWantsBoards) { padWantsBoards = false; toPad({ t: 'boards', list: msg.list, current: boardId, name: boardName }); }
          break;
        case 'boardSaved': if (msg.id === boardId) setSaveState('Saved'); break;
        case 'saveFailed': sentImages = new Set(); lastSavedJson = ''; setSaveState(''); saveRetryAt = performance.now() + 30000; break; // (a student's board: too large; tried again in a while, not on every mark)
        case 'error':
          toast(msg.message, 8000);
          closePicker(true);
          sentImages = new Set(); // in case it was a save that failed: send every picture again next time
          break;
        case 'notice': toast(msg.message, 15000); break;
        case 'wb': padCommand(msg.cmd || {}); break;
        case 'follow': mirrorFollow(msg.on); break; // Student Mode: Follow me
        case 'sendPage': sendPageToStudents(); break; // Student Mode: Send my page
        case 'lessonSend': lessonSend(msg.which, false, msg); break; // Student Mode: the pages students get (You lead, Their own pace)
        case 'pollBgSend': if (lessonBoard) post({ type: 'pollBg', ...lessonCopy(page()) }); break; // a draw poll on this page
        case 'lessonLive': lessonLive = !!msg.on; if (lessonLive) lessonLiveChanged(); break; // students drawing: send changes live
        case 'unpage': boardLoading = boardLoading.then(() => lessonUnpage(msg.src, !!msg.keep)); break; // a student's board: the teacher hid a page (keep: outside the pages chosen)
        case 'lead': boardLoading = boardLoading.then(() => lessonLead(msg.src)); break; // a student's board: the teacher's page, to write on
        case 'studentTools': setStudentTools(msg.allow); break; // a student's board: what the teacher allows
        case 'pollLook': setPollLook(!!msg.on); break; // a student's board while a poll is open: look and answer only
        case 'showStudent': showStudent(msg); break;
        case 'boardPicture': boardPicture(msg); break;
        case 'compareBoards': showCompare(msg); break; // 2 to 4 student boards side by side, for the class
        case 'laserIn': laserToClass(Array.isArray(msg.pts) ? msg.pts : [], !!msg.down, msg.style, msg.color, msg.size); break; // the pad's laser (Remote mode), over this window
        case 'showScroll': shownScroll(msg.y); break; // the teacher scrolled the board on show (in Look closer)
        case 'joinCode': showJoinCode(msg); break; // the class's join code, over the whiteboard
        case 'teamPicks': showTeamPicks(msg); break; // one student from each team
        case 'teams': showTeams(msg); break; // every team and seat, over the whiteboard
        case 'openStudents': openClass(true); classPanel.showTab('students'); break; // PadLink's Students button // a student's board shown to the class, over this one
        case 'teacherInk': boardLoading = boardLoading.then(() => teacherInk(msg)); break; // a student's board: the teacher wrote on it
        case 'markOthers': boardLoading = boardLoading.then(() => markOthers(msg)); break; // marking: the student's work changed
        case 'addPage': boardLoading = boardLoading.then(() => addSentPage(msg)); break; // a student's board: the teacher sent a page
      }
    });
  }

  // ---------- copy and paste ----------
  // Keep PadLink objects in memory: Safari does not reliably preserve custom clipboard types. A small plain-text
  // description is also put on the system clipboard, both as a useful fallback marker and for pasting elsewhere.
  const BOARD_CLIPBOARD_TYPE = 'application/x-padlink-board-selection';
  let boardClipboard = null; // { token, label, items, images, pastes }

  document.addEventListener('copy', (e) => {
    if (e.target instanceof Element && (e.target.matches('input, textarea, select') || e.target.isContentEditable)) return; // copying typed words
    const chosen = selectedItems().filter((it) => !leaves(it).some(movable));
    if (!chosen.length || !e.clipboardData) return;
    const ids = new Set();
    for (const it of chosen) imagesIn(it, ids);
    const token = newId() + newId();
    const label = chosen.length === 1 ? `PadLink board object: ${selInfo(chosen[0]).name}` : `PadLink board selection: ${chosen.length} objects`;
    boardClipboard = {
      token,
      label,
      items: structuredClone(chosen),
      images: Object.fromEntries([...ids].map((id) => [id, imageData.get(id)]).filter(([, url]) => !!url)),
      pastes: 0,
    };
    e.preventDefault();
    e.clipboardData.setData('text/plain', label);
    try { e.clipboardData.setData(BOARD_CLIPBOARD_TYPE, token); } catch { /* Safari keeps the plain-text marker */ }
    toast(`Copied ${chosen.length === 1 ? 'the object' : `${chosen.length} objects`}.`);
  });

  async function pasteBoardObjects(clip) {
    finishText();
    const imageIds = new Map();
    for (const [oldId, url] of Object.entries(clip.images)) {
      // The same picture already on this board (copied within it): share it, rather than keep a second copy
      if (imageData.get(Number(oldId)) === url) { imageIds.set(Number(oldId), Number(oldId)); continue; }
      try { imageIds.set(Number(oldId), (await addImage(url)).id); } catch { imageIds.set(Number(oldId), -1); }
    }
    const offset = 30 * ++clip.pastes;
    const copies = clip.items.map((original) => {
      const copy = structuredClone(original);
      const all = copy.type === 'group' ? [copy, ...leaves(copy)] : [copy];
      for (const it of all) {
        if (it.id) it.id = newId();
        if (it.type === 'image') it.img = imageIds.get(it.img) ?? -1;
      }
      moveItem(copy, offset, offset);
      return copy;
    });
    pushUndo();
    page().items.push(...copies);
    for (const copy of copies) { const b = bounds(copy); growFor(b.y + b.h); }
    setTool('select');
    selectMany(copies);
    renderBase();
    toast(`Pasted ${copies.length === 1 ? 'the object' : `${copies.length} objects`}.`);
  }

  // Ctrl+V: copied PadLink objects keep their formatting and pictures; an outside picture or words are imported.
  document.addEventListener('paste', async (e) => {
    if (e.target instanceof Element && (e.target.matches('input, textarea, select') || e.target.isContentEditable)) return; // typing
    const words = e.clipboardData?.getData('text/plain');
    // Changing a text box's words, with the focus gone from them (to its formatting bar, a color, or back from another
    // window): the words go into that text box, over the highlighted ones, never into a new text box on top of it.
    if (editing && editing.by === 'pc') {
      e.preventDefault();
      pcEditor.pasteText(words || '');
      return;
    }
    let token = '';
    try { token = e.clipboardData?.getData(BOARD_CLIPBOARD_TYPE) || ''; } catch { /* custom clipboard types may be hidden */ }
    if (boardClipboard && (token === boardClipboard.token || (!token && words === boardClipboard.label))) {
      e.preventDefault();
      await pasteBoardObjects(boardClipboard);
      return;
    }
    const items = [...(e.clipboardData?.items || [])];
    const pic = items.find((i) => i.kind === 'file' && i.type.startsWith('image/'));
    if (pic) {
      e.preventDefault();
      const file = pic.getAsFile();
      const url = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
      await placeImage(url);
      toast('Pasted the picture. Drag it, or resize it from a corner.');
      return;
    }
    if (words && words.trim()) {
      e.preventDefault();
      finishText();
      const ink = isDark(page()) ? '#ffffff' : '#1f2328';
      const x = view.x + 80, y = view.y + 80;
      const href = !student && !teamBoard && /^\s*https?:\/\/\S+\s*$/i.test(words) ? PadText.cleanHref(words.trim()) : null;
      const paras = href
        ? PadText.clean([{ r: [{ s: words.trim(), c: '#1971c2', f: 'clean', z: TEXT_Z, href }] }]) // a web address: a link, ready to click
        : PadText.clean(words.replace(/\r/g, '').split('\n').slice(0, 200).map((line) => ({ r: [{ s: line, c: ink, f: 'clean', z: PadText.DEFAULT_Z }] })));
      const item = { type: 'text', id: newId(), x, y, w: Math.min(1100, W - x - 40), paras };
      pushUndo();
      page().items.push(item);
      setTool('select');
      select(item);
      renderBase();
      toast(href ? 'Pasted the link. Click it with Select to open it; change its words with Text.' : 'Pasted the words as a text box. Double-click it to change them.');
    }
  });

  // ---------- keyboard ----------
  const KEY_TOOLS = { v: 'select', p: 'pen', h: 'highlighter', l: 'line', a: 'arrow', r: 'rect', o: 'ellipse', e: 'eraser', t: 'text', m: 'math', n: 'note', k: 'laser' };
  document.addEventListener('keydown', (e) => {
    if (e.target instanceof Element && (e.target.matches('input, select, textarea') || e.target.isContentEditable)) return; // typing in a box
    const k = e.key.toLowerCase();
    if (e.ctrlKey && k === 'z' && !e.shiftKey) { undo(); e.preventDefault(); }
    else if (e.ctrlKey && k === 'd' && selected) { editSelected('dup'); e.preventDefault(); }
    else if (e.ctrlKey && k === 'l' && selected) { editSelected(isLocked(selected) ? 'unlock' : 'lock'); e.preventDefault(); }
    else if (e.ctrlKey && k === 'a') { editSelected('all'); e.preventDefault(); }
    else if (e.ctrlKey && k === 'g' && selected) { editSelected(e.shiftKey ? 'ungroup' : 'group'); e.preventDefault(); }
    else if (selected && !isLocked(selected) && k.startsWith('arrow')) { // nudge (Shift: further)
      const d = e.shiftKey ? 20 : 2;
      pushUndo();
      replaceSelected();
      moveItem(selected, k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0, k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0);
      noteMoved();
      renderBase();
      e.preventDefault();
    }
    else if (e.ctrlKey && (k === 'y' || (k === 'z' && e.shiftKey))) { redo(); e.preventDefault(); }
    else if (k === 'delete' || k === 'backspace') { if (selected) deleteSelectionOrClear(); }
    else if (k === 'escape') {
      const open = ['#captureMenu', '#pageMenu', '#boardsMenu', '#windowsDialog', '#fileDialog', '#urlDialog', '#boardHelp', '#driveDialog', '#readyDialog', '#vocabDialog'].map((s) => $(s)).find((el) => !el.hidden);
      if (open) open.hidden = true;
      else if (goAdd && !goAdd.hidden) showAdd(false);
      else if (classPanel.closeCard()) { /* the class strip's card */ }
      else if (!$('#classSheet').hidden) openClass(false);
      else if (selected && !editing) { select(null); renderBase(); }
      else if (editing) finishText();
      else if (!$('#picker').hidden) closePicker(true);
      else select(null);
    }
    else if (k === 'arrowdown' || k === 'arrowup') { panBy(0, (k === 'arrowdown' ? 1 : -1) * H / view.z / 3); e.preventDefault(); }
    else if (k === 'home' || k === 'end') { view.y = k === 'home' ? 0 : ph(); clampView(); renderBase(); }
    else if ((k === 'pagedown' || k === 'arrowright') && allowed('move')) stepPage(1);
    else if ((k === 'pageup' || k === 'arrowleft') && allowed('move')) stepPage(-1);
    else if (k === 'f11') { post({ type: 'fullscreen' }); e.preventDefault(); }
    else if (!e.ctrlKey && !e.altKey && KEY_TOOLS[k] && !(student && KEY_TOOLS[k] === 'laser')) setTool(KEY_TOOLS[k]);
  });

  setTool('pen');
  layout();
  reportState(true);
  post({ type: 'mirror', msg: { t: 'mready' } }); // loaded: an iPad drawing its own copy asks for it now
  // Carry on with the last board (PadLink reopens it after a restart); a new one if there isn't any.
  if (host) post({ type: 'boardLast' });
  else { boardName = defaultName(); updateBoardUI(); }
})();
