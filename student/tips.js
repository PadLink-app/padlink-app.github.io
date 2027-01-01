// The small ? on each tool: what it does in three lines, with the PadLink guide one tap further. Used by the
// whiteboard, the iPad's page and the class tools. A button with data-tip="pen" opens that tip; data-tip="@board"
// asks PadTips.at.board which tool is in use.
(() => {
  'use strict';
  const GUIDE = 'https://getpadlink.com/guide/';
  const TIPS = {
    // the whiteboard's tools
    select: ['Select', 'Tap a thing to pick it, then drag it. Drag a corner to resize it, or the round handle to turn it.',
      'Drag a box around several things to move them together. Group keeps them as one.',
      'Lock keeps something in place: it can’t be moved or erased, by you or by students.', 'whiteboard.html#select'],
    hand: ['Hand', 'Drag to move around the page without drawing.', 'Pinch, or use − and + at the bottom, to zoom.', 'With a keyboard, hold Space to use the Hand for a moment.', 'whiteboard.html#pages'],
    pen: ['Pen', 'Pick a pen type (pen, marker, pencil, crayon or chalk), then a color and a size.',
      'For a straight line, hold still at the end of it for a moment.',
      'Tap Pen again to tuck this panel away.', 'whiteboard.html#pens'],
    highlighter: ['Highlighter', 'It goes under the ink, so what you highlight stays easy to read.', 'Hold still at the end of a line and it snaps straight.', 'Pick a color and a size here.', 'whiteboard.html#pens'],
    shapes: ['Shapes', 'Pick a shape, then drag on the page. Hold still before you let go to make it even: a square, a circle, a level line.',
      'Border and Fill set its colors. Opacity makes it see-through.',
      'Use Select afterwards to move, resize or turn it. That goes for the ruler, protractor and compass too.', 'whiteboard.html#shapes'],
    text: ['Text', 'Tap the page and type. Tap away from the box when you’re done.', 'Select some words to make them bold, colored, larger or a link.', 'To change it later, use Select and double-tap the box.', 'whiteboard.html#text'],
    math: ['Math', 'Tap the page, then use the math keys for fractions, powers, roots and signs.', 'Tap a small box in the math to fill it in.', 'To change it later, use Select and double-tap it.', 'whiteboard.html#text'],
    note: ['Sticky note', 'Pick a color, tap the page and type.', 'Tap a note again to add to it.', 'Use Select to move it, resize it or change its color (Fill).', 'whiteboard.html#notes'],
    eraser: ['Eraser', 'Partial rubs out just what you go over. Whole stroke removes a line at once.', 'Object removes anything you touch: shapes, text, notes and pictures too.', 'Locked things stay. Undo brings back a mistake.', 'whiteboard.html#pens'],
    laser: ['Laser', 'Hold and move to point. It leaves nothing on the page.', 'Pick a look: a dot, a glowing trail, a spotlight, ink that fades, a magnifier and more.', 'Students following your board see it too.', 'whiteboard.html#laser'],
    // the class tools
    timer: ['Timer', 'Tap a time, or type your own. It shows on the board for the class.', 'Repeat starts it again by itself, for centers and stations, with time to switch between rounds.', 'You choose the sound and how large it shows.', 'class-tools.html#timer'],
    names: ['Pick at random', 'Choose a list, then Pick a name. Each student comes up once before anyone repeats.', 'Mark who’s absent, and they won’t be picked.', 'Make or change your lists in Class settings → Class lists.', 'class-tools.html#picker'],
    students: ['Students', 'Show the join code. Students open the link or scan it, and you let them in.', 'Then choose: they follow your board, or draw on their own.', 'See their boards shows everyone’s work at once.', 'students.html#join'],
    pages: ['Pages and pace', 'Send this page to every student, or a whole lesson to work through at their own pace.', 'You see which page each student is on.', 'They can move what you left unlocked. Locked things stay put.', 'students.html#tools'],
    teams: ['Teams', 'Choose how many in a team, then Make teams from who’s here.', 'To swap two students, tap one name and then the other.', 'Start centers gives each team a place to be, and moves them round when time is up.', 'teams.html#make'],
    wall: ['Class wall', 'Ask a question, and students’ notes come up on one page.', 'Notes wait for you first, unless you let them show right away.', 'Sort them under headings, vote on them, and save it all as a PDF.', 'students.html#wall'],
    poll: ['Polls', 'Pick a kind of question and tap Start now, or Save to this page to keep it ready for the lesson.', 'The class sees how many have answered, not the answers, until you show them.', 'Put in order and Match: type them the right way, and each student gets them mixed up.', 'class-tools.html#poll'],
    cards: ['Flashcards', 'Add words once: tap Add, then Vocabulary words.', 'Show them big on the whiteboard, or give students the cards to practice on their own.', 'You see how many have finished, not who.', 'class-tools.html#cards'],
    goal: ['Class goal', 'Set a number of points. Each right answer adds 1, and a whole team right adds 2 more.', 'A question counts once you show its correct answer.', 'The class sees one total. There is no timer and no ranking.', 'class-tools.html#goal'],
    prep: ['Prepared polls', 'Polls you saved to this board’s pages. Start asks one now.', 'Tap a poll’s words to go to its page first.', 'They’re saved with the board, ready for each class.', 'class-tools.html#prepare'],
  };
  const at = {};
  let card = null, from = null;

  function close(focus) {
    if (!card) return;
    card.remove();
    card = null;
    if (from) { from.setAttribute('aria-expanded', 'false'); if (focus) from.focus({ preventScroll: true }); }
    from = null;
  }
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };

  function open(key, button) {
    const tip = TIPS[key];
    if (!tip) return;
    const again = from === button;
    close();
    if (again) return;
    const [title, one, two, three, page] = tip;
    card = el('div', '', 'tip-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', title);
    const head = el('div', '', 'tip-head'), x = el('button', '✕', 'tip-x'), lines = el('ul');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', () => close(true));
    head.append(el('b', title), x);
    for (const line of [one, two, three]) lines.append(el('li', line));
    card.append(head, lines);
    if (window.PadTips.guide) {
      const more = el('a', 'More in the guide →', 'tip-more');
      more.href = GUIDE + page;
      more.target = '_blank';
      more.rel = 'noopener';
      more.addEventListener('click', (e) => { if (window.PadTips.openLink) { e.preventDefault(); window.PadTips.openLink(more.href); } close(); });
      card.append(more);
    }
    document.body.append(card);
    from = button;
    button.setAttribute('aria-expanded', 'true');
    // Beside the ? where there's room; always whole on the screen.
    const b = (button.closest('#stylePop, #shapeFly, .wb-sheet, .laser-pop') || button).getBoundingClientRect(), top = button.getBoundingClientRect().top, w = card.offsetWidth, h = card.offsetHeight, gap = 10;
    const right = b.right + gap + w <= innerWidth - 8;
    const x0 = right ? b.right + gap : b.left - gap - w >= 8 ? b.left - gap - w : (innerWidth - w) / 2;
    const beside = right || b.left - gap - w >= 8;
    const y0 = beside ? top - 12 : b.bottom + gap;
    card.style.left = `${Math.round(Math.max(8, x0))}px`;
    card.style.top = `${Math.round(Math.max(8, Math.min(y0, innerHeight - h - 8)))}px`;
    x.focus({ preventScroll: true });
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-tip]');
    if (!b) return;
    e.preventDefault();
    const k = b.dataset.tip;
    open(k[0] === '@' ? (at[k.slice(1)] ? at[k.slice(1)]() : '') : k, b);
  });
  document.addEventListener('pointerdown', (e) => { if (card && !card.contains(e.target) && !(from && from.contains(e.target))) close(); }, true);
  document.addEventListener('keydown', (e) => { if (card && e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(true); } }, true);

  /** guide: whether to offer the guide (not on students' boards). openLink: the page's own way to open one. */
  window.PadTips = { at, guide: true, openLink: null, has: (key) => !!TIPS[key], keys: Object.keys(TIPS), close };
})();
