// The class's boards as one PDF (Class tools → Save boards as a PDF): a list of who did what, then each student's (or
// team's) pages, a picture each, two to a sheet. The same page on Windows (made into a PDF there) and in a browser
// (printed, and saved as a PDF). Nothing here is kept: the pictures come from the whiteboard, page by page
// (classtools.js), and go with the page. No browser APIs here (node --test 'tests/core/*.test.js').
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PadCore = root.PadCore || {}).BoardReport = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  const Css = `.who-list td.k { width: 1.9in; font-weight: 600; }
.who-list td.n { width: 1.2in; white-space: nowrap; }
.owner { break-before: page; }
.owner.first { break-before: auto; }
.owner > h2 { margin-top: 0; font-size: 16pt; }
.owner.first > h2 { margin-top: 14px; }
.owner > .lede { margin-bottom: 8px; }
.sheet { margin: 0 0 10px; break-inside: avoid; }
.sheet img { display: block; max-width: 100%; max-height: 3.95in; border: 1px solid #C4D3E6; border-radius: 6px; }
.sheet.tall img { max-height: 8.3in; }
.sheet figcaption { margin: 0 0 3px; font-size: 9pt; font-weight: 600; color: #4A6585; }
`;
  const E = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  /** "1", "1 and 3", "1, 3 and 4". */
  const listed = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

  /**
   * people: [{name, team, members, pages: [{no, picture, tall}], empty: [page numbers]}], in the order to print them.
   * names: with students' names, or "Student 3" (teams keep their number, without who's on them).
   */
  function boardsHtml(people, names, logo, className, reportCss, today = new Date()) {
    const list = (Array.isArray(people) ? people : []).filter((p) => p && Array.isArray(p.pages));
    if (!list.some((p) => p.pages.length)) return null;
    const cls = String(className || '');
    let n = 0;
    const shown = new Map(list.map((p) => [p, names || p.team ? p.name : `Student ${++n}`]));
    const one = list.length === 1;
    const day = today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    let h = `<!doctype html><html><head><meta charset="utf-8"><title>PadLink boards${cls ? ' · ' + E(cls) : ''}</title><style>${reportCss || ''}${Css}</style></head><body>
<header class="top">
  <div class="brand">${logo ? `<img src="${E(logo)}" alt="">` : ''}<span><b>PadLink</b><small>${one ? 'Student’s board' : 'Students’ boards'}</small></span></div>
  <div class="when">${E(day)}</div>
</header>
`;
    if (!one) {
      const pages = list.reduce((a, p) => a + p.pages.length, 0);
      const students = list.filter((p) => !p.team).length, teams = list.length - students;
      h += `<h1>${E(cls || 'Boards')}</h1><p class="lede">${[teams ? plural(teams, 'team') : '', students ? plural(students, 'student') : '', plural(pages, 'page')].filter(Boolean).join(' · ')}${names ? '' : ' · names hidden'}</p>`;
      h += '<table class="who-list"><thead><tr><th>Board</th><th>Pages here</th><th>Nothing on</th></tr></thead><tbody>';
      for (const p of list) {
        const count = p.pages.length ? plural(p.pages.length, 'page') : '<span class="tag warn">No work yet</span>';
        const empty = p.empty && p.empty.length && p.pages.length ? `${p.empty.length === 1 ? 'Page' : 'Pages'} ${listed(p.empty)}` : '';
        h += `<tr><td class="k">${E(shown.get(p))}</td><td class="n">${count}</td><td>${E(empty)}</td></tr>`;
      }
      h += '</tbody></table>';
    }
    for (const p of list) {
      if (!p.pages.length) continue;
      const sub = [p.team && names && p.members && p.members.length ? p.members.join(', ') : '', cls].filter(Boolean).join(' · ');
      h += `<section class="owner${one ? ' first' : ''}"><h2>${E(shown.get(p))}</h2>${sub ? `<p class="lede">${E(sub)}</p>` : ''}`;
      for (const g of p.pages) {
        if (typeof g.picture !== 'string' || !g.picture.startsWith('data:image/')) continue;
        h += `<figure class="sheet${g.tall ? ' tall' : ''}"><figcaption>Page ${g.no}</figcaption><img src="${E(g.picture)}" alt="Page ${g.no} of ${E(shown.get(p))}’s board"></figure>`;
      }
      h += '</section>';
    }
    return h + '</body></html>';
  }

  return { boardsHtml };
});
