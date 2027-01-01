// The class wall's report in JavaScript (StudentClass.WallReport.cs, the same page the Windows app makes into a PDF; in
// a browser it's printed and saved as a PDF): one wall (its picture and each student's note), or two side by side.
// walls: what the whiteboard sends for a report (wallData: page, made, picture, notes [{name, text, ink, hidden, fill,
// kind}], cls, layout). No browser APIs here (node --test 'tests/core/*.test.js').
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PadCore = root.PadCore || {}).WallReport = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  const WallCss = `.wall { margin-top: 16px; }
.wall + .wall, .poll-report-end + .wall { break-before: page; }
.wall-q { margin: 2px 0 4px; font-size: 15pt; font-weight: 700; line-height: 1.25; }
.wall-pic { display: block; width: auto; max-width: 100%; max-height: 4in; margin: 6px auto 12px; border: 1px solid #D3DFED; border-radius: 8px; }
.wall-pic.small { max-height: 3.4in; }
.wall-notes { table-layout: fixed; }
.wall-notes th.who, .wall-notes td.who { width: 1.35in; font-weight: 600; }
.wall-notes td + td { border-left: 1px solid #E3EAF3; }
.note-cell { display: flex; gap: 9px; align-items: flex-start; }
.note-cell .ink { flex: none; width: 0.8in; height: 0.8in; border-radius: 4px; box-shadow: 0 0 0 1px rgba(0,0,0,0.12); }
.note-cell .words { min-width: 0; overflow-wrap: anywhere; font-weight: 400; color: inherit; }
.note-cell + .note-cell { margin-top: 7px; padding-top: 7px; border-top: 1px dashed #D3DFED; }
.many .note-cell { flex-direction: column; gap: 4px; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 6px 0 12px; }
.pair figure { margin: 0; }
.pair img { display: block; width: 100%; max-height: 3.2in; object-fit: contain; border: 1px solid #D3DFED; border-radius: 8px; }
.pair figcaption { margin-top: 4px; font-size: 9pt; color: #4A6585; text-align: center; }
.blank { margin-top: 10px; font-size: 9.5pt; color: #33496A; }
.note-cell .kind { font-weight: 600; color: #4A6585; }
`;
  const E = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const cmp = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base' });
  const same = (a, b) => cmp(a, b) === 0;
  const num = (v) => String(Math.round(v * 1e4) / 1e4);

  function cleanText(text) {
    if (typeof text !== 'string') return '';
    // eslint-disable-next-line no-control-regex
    return text.replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, '').split('\n').slice(0, 12).join('\n').slice(0, 280);
  }
  function readWalls(walls) {
    return (Array.isArray(walls) ? walls : []).filter((w) => w && typeof w === 'object').map((w) => {
      const made = typeof w.made === 'string' && !Number.isNaN(Date.parse(w.made)) ? new Date(w.made) : null;
      const layout = ['nw', 'lot', 'cols'].includes(w.layout) ? w.layout : 'grid';
      const cols = (Array.isArray(w.cols) ? w.cols : []).slice(0, 4).map((c) => String(c || '').slice(0, 24));
      const heading = (kind) => (kind === 'n' ? 'I notice' : kind === 'w' ? 'I wonder' : /^c/.test(kind) ? cols[Number(kind[1]) - 1] || '' : '');
      const cls = String(w.cls || '').trim().slice(0, 80);
      return {
        page: Number.isInteger(w.page) ? w.page : 0, made, cls, layout, q: typeof w.q === 'string' ? w.q.slice(0, 200) : '',
        heads: layout === 'nw' ? ['I notice', 'I wonder'] : layout === 'cols' ? cols : [],
        picture: typeof w.picture === 'string' && w.picture.startsWith('data:image/') ? w.picture : '',
        what: layout === 'lot' ? 'Parking lot' : layout === 'nw' ? 'Notice and Wonder' : cols.length ? cols.join(', ') : 'Class wall',
        notes: (Array.isArray(w.notes) ? w.notes : []).filter((n) => n && typeof n === 'object').map((n) => {
          const text = cleanText(n.text);
          const ink = Array.isArray(n.ink) ? n.ink.filter((st) => st && Array.isArray(st.p) && st.p.length >= 2) : [];
          const kind = /^(n|w|c[1-4])$/.test(n.kind) ? n.kind : '';
          return {
            name: String(n.name || '').trim(), text, ink, hidden: n.hidden === true,
            fill: /^#[0-9a-f]{6}$/i.test(n.fill || '') ? n.fill : '#fff3a3', kind,
            empty: !text.trim() && ink.length === 0, kindWord: heading(kind),
          };
        }),
      };
    });
  }
  const when = (w) => (w.cls ? w.cls + ' · ' : '') + (w.made ? w.made.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : `Page ${w.page}`);
  /** "Student 3" when names are hidden: numbered A to Z by name, the same on both walls. */
  function shownBy(all, names) {
    const order = [];
    for (const n of all) if (n && !order.some((x) => same(x, n))) order.push(n);
    order.sort(cmp);
    return (n) => (names ? n || '(no name)' : `Student ${order.findIndex((x) => same(x, n)) + 1}`);
  }
  function noteHtml(n, headed) { // (headed: its column's heading is already over it)
    let h = '<div class="note-cell">';
    if (n.ink.length) {
      h += `<svg class="ink" viewBox="0 0 1 1" style="background:${E(n.fill)}">`;
      for (const st of n.ink) {
        const p = st.p.map((v) => Number(v) || 0);
        const pts = [];
        for (let i = 0; i + 1 < p.length; i += 2) pts.push(`${num(p[i])},${num(p[i + 1])}`);
        if (p.length === 2) pts.push(`${num(p[0] + 0.002)},${num(p[1])}`);
        const w = ((Number(st.w) || 3) * 1.5) / 308; // (a touch bolder: the report's squares are small)
        h += `<polyline points="${pts.join(' ')}" fill="none" stroke="${E(st.c || '#1f2328')}" stroke-width="${num(w)}" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      h += '</svg>';
    }
    h += '<div class="words">';
    if (n.kindWord && !headed) h += `<span class="kind">${E(n.kindWord)}:</span> `;
    if (n.text.trim()) h += n.text.split('\n').map(E).join('<br>');
    if (n.hidden) h += ' <span class="tag warn">Hidden from the class</span>';
    return h + '</div></div>';
  }
  /** Each student once, A to Z, with their notes: a column for each heading, when the wall has them. */
  function oneWall(w, names, small, top) {
    const shown = shownBy(w.notes.map((n) => n.name), names);
    const people = [];
    for (const n of w.notes) if (!people.some((x) => same(x, n.name))) people.push(n.name);
    people.sort(cmp);
    const of = (name) => w.notes.filter((n) => same(n.name, name)).sort((a, b) => cmp(a.kind, b.kind));
    const wrote = people.filter((p) => of(p).some((n) => !n.empty)), blank = people.filter((p) => !wrote.includes(p)).map(shown);
    const notes = w.notes.filter((n) => !n.empty).length;
    const kinds = w.layout === 'nw' ? ['n', 'w'] : w.layout === 'cols' ? w.heads.map((_, i) => 'c' + (i + 1)) : [];
    const what = w.layout === 'lot' ? `${notes} note${notes === 1 ? '' : 's'} from ${wrote.length} student${wrote.length === 1 ? '' : 's'}` : `${wrote.length} of ${people.length} wrote or drew something`;
    let h = `<section class="wall"><${top ? 'div' : 'h2'}>${E(w.what)} · ${E(when(w))}</${top ? 'div' : 'h2'}>`;
    if (w.q) h += `<p class="wall-q">${E(w.q)}</p>`;
    h += `<p class="lede">Page ${w.page} of the board · ${what}${names ? '' : ' · names hidden'}</p>`;
    if (w.picture) h += `<img class="wall-pic${small ? ' small' : ''}" src="${E(w.picture)}" alt="The class wall">`;
    h += `<table class="wall-notes${kinds.length ? ' many' : ''}"><thead><tr><th class="who">Student</th>${kinds.length ? w.heads.map((x) => `<th>${E(x)}</th>`).join('') : `<th>Their note${w.layout === 'lot' ? 's' : ''}</th>`}</tr></thead><tbody>`;
    for (const p of wrote) {
      const mine = of(p), cell = (list) => list.filter((n) => !n.empty).map((n) => noteHtml(n, kinds.length > 0)).join('') || '<span class="muted">–</span>';
      h += `<tr><td class="who">${E(shown(p))}</td>${kinds.length ? kinds.map((k) => `<td>${cell(mine.filter((n) => n.kind === k))}</td>`).join('') : `<td>${cell(mine)}</td>`}</tr>`;
    }
    h += '</tbody></table>';
    if (blank.length && w.layout !== 'lot') h += `<p class="blank"><b>Nothing on their note${kinds.length ? 's' : ''}:</b> ${E(blank.join(', '))}</p>`;
    return h + '</section>';
  }
  function compareWalls(a, b, names) {
    const all = [...a.notes, ...b.notes].map((n) => n.name);
    const shown = shownBy(all, names);
    const people = [];
    for (const n of all) if (n && !people.some((x) => same(x, n))) people.push(n);
    people.sort(cmp);
    const of = (w, name) => w.notes.filter((n) => same(n.name, name)).sort((x, y) => cmp(x.kind, y.kind));
    const both = people.filter((p) => of(a, p).some((n) => !n.empty) && of(b, p).some((n) => !n.empty)).length;
    const q = a.q && a.q === b.q ? `<p class="wall-q">${E(a.q)}</p>` : '';
    let h = `${q}<p class="lede">${E(when(a))} and ${E(when(b))} · ${people.length} students · ${both} wrote on both${names ? '' : ' · names hidden'}</p><div class="pair">`;
    for (const w of [a, b]) h += `<figure>${w.picture ? `<img src="${E(w.picture)}" alt="The class wall">` : ''}<figcaption>${!q && w.q ? `<b>${E(w.q)}</b><br>` : ''}${E(when(w))} · page ${w.page}</figcaption></figure>`;
    h += `</div><table class="wall-notes compare"><thead><tr><th class="who">Student</th><th>${E(when(a))}</th><th>${E(when(b))}</th></tr></thead><tbody>`;
    for (const p of people) {
      const cell = (w) => { const ns = of(w, p); return !ns.length ? '<span class="muted">Not on this wall</span>' : ns.every((n) => n.empty) ? '<span class="muted">Nothing</span>' : ns.filter((n) => !n.empty).map((n) => noteHtml(n)).join(''); };
      h += `<tr><td class="who">${E(shown(p))}</td><td>${cell(a)}</td><td>${cell(b)}</td></tr>`;
    }
    return h + '</tbody></table>';
  }

  /** A report of one wall, or two side by side (null when the whiteboard sent none). reportCss: the poll report's look. */
  function wallReportHtml(walls, names, logo, className, reportCss, today = new Date()) {
    const list = readWalls(walls);
    if (!list.length) return null;
    const compare = list.length === 2;
    const cls = String(className || '');
    let h = `<!doctype html><html><head><meta charset="utf-8"><title>PadLink class wall${cls ? ' · ' + E(cls) : ''}</title><style>${reportCss || ''}${WallCss}</style></head><body>
<header class="top">
  <div class="brand">${logo ? `<img src="${E(logo)}" alt="">` : ''}<span><b>PadLink</b><small>${compare ? 'Class walls compared' : 'Class wall'}</small></span></div>
  <div class="when">${E(today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }))}</div>
</header>
<h1>${E(cls || 'Class wall')}</h1>
`;
    if (compare) h += compareWalls(list[0], list[1], names);
    else for (const w of list) h += oneWall(w, names, list.length > 1, list.length === 1);
    return h + '</body></html>';
  }

  /** The lesson's class walls for the end of its poll report (its own styles; "" when the whiteboard sent none). */
  function wallSectionHtml(walls, names) {
    const list = readWalls(walls);
    if (!list.length) return '';
    return `<style>${WallCss}</style>` + list.map((w) => oneWall(w, names, true)).join('');
  }

  return { wallReportHtml, wallSectionHtml };
});
