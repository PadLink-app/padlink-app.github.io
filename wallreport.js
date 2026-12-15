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

  const WallCss = `.wall { break-before: auto; margin-top: 18px; }
.wall + .wall { break-before: page; }
.wall-pic { display: block; width: auto; max-width: 100%; max-height: 5in; margin: 6px auto 14px; border: 1px solid #DCE6F2; border-radius: 10px; }
.wall-pic.small { max-height: 4.2in; width: auto; max-width: 100%; }
.wall-notes td.who { width: 1.5in; font-weight: 600; }
.wall-notes tr { break-inside: avoid; }
.note-cell { display: flex; gap: 10px; align-items: flex-start; }
.note-cell .ink { flex: none; width: 0.9in; height: 0.9in; border-radius: 4px; box-shadow: 0 0 0 1px rgba(0,0,0,0.08); }
.note-cell .words { white-space: normal; overflow-wrap: anywhere; }
.compare td { width: 40%; }
.compare td.who { width: 20%; }
.compare .note-cell { flex-direction: column; gap: 4px; }
.compare .note-cell .ink { width: 0.75in; height: 0.75in; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 6px 0 16px; }
.pair figure { margin: 0; }
.pair img { display: block; width: 100%; border: 1px solid #DCE6F2; border-radius: 8px; }
.pair figcaption { margin-top: 4px; font-size: 9pt; color: #4A6585; text-align: center; }
.blank { margin-top: 10px; font-size: 9.5pt; color: #4A6585; }
.note-cell + .note-cell { margin-top: 8px; }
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
      const layout = w.layout === 'nw' || w.layout === 'lot' ? w.layout : 'grid';
      const cls = String(w.cls || '').trim().slice(0, 80);
      return {
        page: Number.isInteger(w.page) ? w.page : 0, made, cls, layout,
        picture: typeof w.picture === 'string' && w.picture.startsWith('data:image/') ? w.picture : '',
        what: layout === 'lot' ? 'Parking lot' : layout === 'nw' ? 'Notice and Wonder' : 'Class wall',
        notes: (Array.isArray(w.notes) ? w.notes : []).filter((n) => n && typeof n === 'object').map((n) => {
          const text = cleanText(n.text);
          const ink = Array.isArray(n.ink) ? n.ink.filter((st) => st && Array.isArray(st.p) && st.p.length >= 2) : [];
          const kind = n.kind === 'n' || n.kind === 'w' ? n.kind : '';
          return {
            name: String(n.name || '').trim(), text, ink, hidden: n.hidden === true,
            fill: /^#[0-9a-f]{6}$/i.test(n.fill || '') ? n.fill : '#fff3a3', kind,
            empty: !text.trim() && ink.length === 0, kindWord: kind === 'n' ? 'I notice' : kind === 'w' ? 'I wonder' : '',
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
  function noteHtml(n) {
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
    if (n.kindWord) h += `<span class="kind">${n.kindWord}:</span> `;
    if (n.text.trim()) h += n.text.split('\n').map(E).join('<br>');
    if (n.hidden) h += ' <span class="tag warn">Hidden from the class</span>';
    return h + '</div></div>';
  }
  function oneWall(w, names, small) {
    const shown = shownBy(w.notes.map((n) => n.name), names);
    const written = w.notes.filter((n) => !n.empty).sort((a, b) => cmp(a.name, b.name) || cmp(a.kind, b.kind));
    const blank = w.notes.filter((n) => n.empty).map((n) => shown(n.name) + (n.kindWord ? ` (${n.kindWord.toLowerCase()})` : '')).sort(cmp);
    const people = new Set(w.notes.map((n) => n.name.toLowerCase())).size;
    let h = `<section class="wall"><h2>${w.what} · ${E(when(w))}</h2>`;
    h += w.layout === 'lot'
      ? `<p class="lede">Page ${w.page} of the board · ${written.length} note${written.length === 1 ? '' : 's'} from ${people} student${people === 1 ? '' : 's'}${names ? '' : ' · names hidden'}</p>`
      : `<p class="lede">Page ${w.page} of the board · ${written.length} of ${w.notes.length} ${w.layout === 'nw' ? 'notes have' : 'wrote or drew'} something${names ? '' : ' · names hidden'}</p>`;
    if (w.picture) h += `<img class="wall-pic${small ? ' small' : ''}" src="${E(w.picture)}" alt="The class wall">`;
    h += '<table class="wall-notes"><thead><tr><th>Student</th><th>Their note</th></tr></thead><tbody>';
    for (const n of written) h += `<tr><td class="who">${E(shown(n.name))}</td><td>${noteHtml(n)}</td></tr>`;
    h += '</tbody></table>';
    if (blank.length) h += `<p class="blank"><b>Nothing on their note:</b> ${E(blank.join(', '))}</p>`;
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
    let h = `<p class="lede">${E(when(a))} and ${E(when(b))} · ${people.length} students · ${both} wrote on both${names ? '' : ' · names hidden'}</p><div class="pair">`;
    for (const w of [a, b]) h += `<figure>${w.picture ? `<img src="${E(w.picture)}" alt="The class wall">` : ''}<figcaption>${E(when(w))} · page ${w.page}</figcaption></figure>`;
    h += `</div><table class="wall-notes compare"><thead><tr><th>Student</th><th>${E(when(a))}</th><th>${E(when(b))}</th></tr></thead><tbody>`;
    for (const p of people) {
      const cell = (w) => { const ns = of(w, p); return !ns.length ? '<span class="muted">Not on this wall</span>' : ns.every((n) => n.empty) ? '<span class="muted">Nothing</span>' : ns.filter((n) => !n.empty).map(noteHtml).join(''); };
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
    else for (const w of list) h += oneWall(w, names, list.length > 1);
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
