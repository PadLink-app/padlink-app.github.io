// PadLink Go: prepare whiteboards on the iPad or iPhone, anywhere, even offline. This is the boards list; a board opens
// in the whiteboard (board.html, the same one as on the PC) and saves itself on this device (store.js). Boards move as
// .padlink board files: the same format PadLink saves on the PC. Nothing is sent anywhere by this page.
(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const S = window.GoStore;
  const W = PadEngine.W, H = PadEngine.H;
  // On a computer (Chrome on a Chromebook, Mac or PC): the boards are this browser's, and it's where the teacher teaches.
  if (S.desk) {
    document.body.classList.add('desk');
    $('#whereText').textContent = 'Your boards, kept in this browser on this computer';
    const hint = document.querySelector('.help-hint');
    if (hint) hint.innerHTML = 'New here? Click <b>?</b> at the top for how it works. Full screen (F11) puts the board on the whole projector.';
  }
  // An iPad or phone can run classes itself (the one on the projector or board): the teacher's choice, kept on it.
  if (!S.computer) {
    const what = /iPhone/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'phone' : 'iPad';
    $('.host-part').hidden = false;
    if (S.hostHere) {
      document.body.classList.add('desk', 'host-here');
      $('#whereText').textContent = `Your boards, kept on this ${what}, which runs your classes`;
      $('#hostBtn').textContent = 'Stop';
    } else $('#hostBtn').textContent = `Run classes from this ${what}`;
    $('#hostBtn').addEventListener('click', async () => {
      if (S.hostHere) {
        if (!(await ask({ title: `Stop running classes from this ${what}?`, text: `This ${what} goes back to preparing boards and controlling your classroom screen. Close the class first if one is open.`, ok: 'Stop' }))) return;
        S.setHostHere(false);
      } else {
        // What to do before class, as a short list (#hostAsk in index.html): only this device's own steps
        const body = $('#hostAsk').content.cloneNode(true);
        for (const el of body.querySelectorAll('[data-what]')) el.textContent = what;
        for (const el of body.querySelectorAll(`[data-on="${what === 'phone' ? 'ios' : 'android'}"]`)) el.remove();
        const more = body.querySelector('.ready-more');
        more.addEventListener('toggle', () => { if (more.open) more.scrollIntoView({ block: 'nearest' }); }); // (a small phone: into view)
        if (!(await ask({ title: `Run classes from this ${what}?`, body, ok: 'Run classes here' }))) return;
        S.setHostHere(true);
      }
      location.reload();
    });
  }
  const defaultName = () => 'Board · ' + new Date().toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const openBoard = (id) => { location.href = 'board.html?b=' + encodeURIComponent(id); };

  /** A small picture of the first page, for a board file that came without one. */
  async function makeThumb(b) {
    try {
      const imgs = new Map();
      await Promise.all(Object.entries(b.images || {}).map(([id, url]) => new Promise((done) => {
        const img = new Image();
        img.onload = img.onerror = done;
        img.src = url;
        imgs.set(Number(id), img);
      })));
      const p = b.state.pages[0];
      const c = document.createElement('canvas');
      c.width = 400; c.height = 225;
      const ctx = c.getContext('2d');
      ctx.setTransform(400 / W, 0, 0, 400 / W, 0, 0);
      PadEngine.configure({ image: (id) => imgs.get(id) || null });
      PadEngine.renderPage(ctx, { bg: p.bg || 'white', h: p.h || H, doc: p.doc, items: p.items || [] });
      return c.toDataURL('image/jpeg', 0.75);
    } catch { return null; }
  }

  // ---------- the list ----------
  const fmtDate = (t) => { const d = new Date(t); return d.toLocaleDateString([], d.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }); };
  const BLANK = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect width="160" height="90" fill="#fff"/></svg>');

  /** This device's storage said no (not the PC): what to do about it. */
  function storageWords(e) {
    const why = String((e && (e.message || e.name)) || e || '');
    if (e && e.name === 'QuotaExceededError' || /quota|full|space/i.test(why))
      return `This ${deviceWord()} is out of room for PadLink Go’s boards. Delete boards you don’t need here (⋯ → Delete; the classroom screen keeps the ones you sent), then try again.`;
    return `This ${deviceWord()}’s storage didn’t take it (${why || 'an error'}). Close PadLink Go completely (swipe it away) and open it again, then try once more. If it keeps happening, delete boards you don’t need here (the classroom screen keeps the ones you sent).`;
  }
  const deviceWord = () => (S.computer ? 'computer' : /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad|Macintosh/.test(navigator.userAgent) ? 'iPad' : 'device');

  /** Boards the device's storage wouldn't hand over (even one at a time): say so, above the list, and offer to delete
   *  them (a board too big to read can't be opened, sent or saved as a file here). */
  function showUnreadable(ids) {
    let el = $('#unreadable');
    if (!ids.length) { if (el) el.hidden = true; return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'unreadable';
      el.className = 'banner';
      el.innerHTML = '<span></span> <button type="button" class="link">Delete ' + (ids.length === 1 ? 'it' : 'them') + '</button>';
      $('#stale').after(el);
    }
    el.hidden = false;
    el.querySelector('span').textContent = `${ids.length === 1 ? 'One board' : ids.length + ' boards'} couldn’t be read from this ${deviceWord()}’s storage, maybe too big. PadLink Go keeps trying each time it opens. If ${ids.length === 1 ? 'it was' : 'they were'} sent to your classroom screen, the classroom screen still has ${ids.length === 1 ? 'it' : 'them'}.`;
    el.querySelector('button').textContent = `Delete ${ids.length === 1 ? 'it' : 'them'}`;
    el.querySelector('button').onclick = async () => {
      if (!await ask({ title: 'Delete what can’t be read?', text: `${ids.length === 1 ? 'That board is' : 'Those boards are'} deleted from this ${deviceWord()} for good. Boards you sent to your classroom screen are still there.`, ok: 'Delete', cancel: 'Keep' })) return;
      for (const id of ids) { try { await S.deleteBoard(id); } catch { /* next time */ } }
      render().catch(() => {});
    };
  }

  // Find a board, and the order (kept on this device)
  const sortKey = 'padlink-go.sort';
  try { if (localStorage.getItem(sortKey) === 'name') $('#sort').value = 'name'; } catch { /* the usual order */ }
  $('#sort').addEventListener('change', () => { try { localStorage.setItem(sortKey, $('#sort').value); } catch { /* this time only */ } render(); });
  $('#find').addEventListener('input', () => render());

  // Folders: a name on each board. The one open is kept while PadLink Go is (so coming back from a board returns to it).
  const FOLDER_KEY = 'padlink-go.folder';
  let folder = '';
  try { folder = sessionStorage.getItem(FOLDER_KEY) || ''; } catch { /* all boards */ }
  const openFolder = (name) => { folder = name; try { sessionStorage.setItem(FOLDER_KEY, name); } catch { /* this time only */ } };
  const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  const foldersOf = (list) => [...new Set(list.map((b) => b.folder).filter(Boolean))].sort(byName);
  function renderFolders(list) {
    const names = foldersOf(list), box = $('#folders');
    if (folder && !names.includes(folder)) openFolder(''); // its last board left it
    box.hidden = !names.length;
    box.textContent = '';
    const add = (label, count, name) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      const n = document.createElement('small');
      n.textContent = count;
      b.append(n);
      b.setAttribute('aria-pressed', String(folder === name));
      b.addEventListener('click', () => { openFolder(name); render(); });
      box.append(b);
    };
    add('All boards', list.length, '');
    for (const name of names) add(name, list.filter((b) => b.folder === name).length, name);
    if (folder) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rename';
      b.textContent = 'Rename this folder';
      b.addEventListener('click', renameFolder);
      box.append(b);
    }
  }
  async function putIn(ids, name) {
    for (const id of ids) await S.patchBoard(id, (rec) => { if (name) rec.folder = name; else delete rec.folder; }); // (not a change to the board: its date stays)
  }
  async function renameFolder() {
    const was = folder;
    const name = await ask({ title: 'Rename folder', value: was, ok: 'Rename' });
    if (!name || name === was) return;
    await putIn((await S.boardList()).filter((b) => b.folder === was).map((b) => b.id), name.slice(0, 40));
    openFolder(name.slice(0, 40));
    await render();
  }
  async function moveToFolder(b) {
    const names = foldersOf(await S.boardList());
    let to = null;
    if (names.length) {
      to = await new Promise((resolve) => {
        const dlg = document.createElement('div');
        dlg.className = 'dialog pc-choose';
        dlg.setAttribute('role', 'dialog');
        dlg.setAttribute('aria-modal', 'true');
        dlg.innerHTML = '<div class="dialog-card"><h2>Move to a folder</h2><p></p><div class="pc-list help-scroll" style="max-height:50vh"></div><div class="dialog-buttons"><button type="button" class="btn" data-cancel>Cancel</button></div></div>';
        dlg.querySelector('p').textContent = `“${b.name}”`;
        const done = (v) => { dlg.remove(); resolve(v); };
        const pick = (label, small, v) => {
          const el = document.createElement('button');
          el.type = 'button';
          el.className = 'btn pc-pick';
          const n = document.createElement('b');
          n.textContent = label;
          el.append(n);
          if (small) { const s = document.createElement('small'); s.textContent = small; el.append(s); }
          el.addEventListener('click', () => done(v));
          dlg.querySelector('.pc-list').append(el);
        };
        for (const n of names) if (n !== b.folder) pick(n, '', n);
        pick('New folder…', '', true);
        if (b.folder) pick('No folder', `Take it out of ${b.folder}`, '');
        dlg.querySelector('[data-cancel]').addEventListener('click', () => done(null));
        dlg.addEventListener('click', (e) => { if (e.target === dlg) done(null); });
        document.body.append(dlg);
        dlg.querySelector('.pc-pick').focus();
      });
      if (to === null) return;
    }
    if (!names.length || to === true) {
      to = await ask({ title: 'New folder', text: 'A unit, a subject, a class: whatever helps you find it.', value: '', ok: 'Move it there' });
      if (!to) return;
    }
    to = to.slice(0, 40);
    await putIn([b.id], names.find((n) => n.toLowerCase() === to.toLowerCase()) || to);
    await render();
    toast(to ? `Moved to ${to}.` : 'Taken out of its folder.');
  }

  // Back up all: every board in one file
  const BACKUP_KEY = 'padlink-go.backup';
  const backedUpAt = () => { try { return Number(localStorage.getItem(BACKUP_KEY)) || 0; } catch { return 0; } };
  let backingUp = false;
  async function backUp() {
    if (backingUp) return;
    backingUp = true;
    $('#backUp').disabled = true;
    try {
      const list = (await S.boardList()).sort((a, b) => b.modified - a.modified), at = new Date(), zip = GoBackup.make(), failed = [];
      let n = 0;
      for (const m of list) {
        toast(`Backing up ${++n} of ${list.length}…`, 60000);
        try {
          const b = await S.getBoard(m.id), file = await S.boardFile(b);
          await zip.add((b.folder ? b.folder.replace(/[\\/:*?"<>|]/g, ' ').trim().replace(/\.+$/, '') + '/' : '').replace(/^\//, '') + file.name, file, new Date(b.modified));
        } catch (e) { if (/too big for one/.test(e.message || '')) throw e; failed.push(m.name); }
      }
      const day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
      const file = new File([zip.done()], `PadLink boards ${day}.zip`, { type: 'application/zip' });
      toast('', 1);
      await S.shareFile(file, 'PadLink boards');
      if (!failed.length) { try { localStorage.setItem(BACKUP_KEY, String(at.getTime())); } catch { /* not remembered */ } }
      await render();
      if (failed.length) await ask({ title: `Backed up ${list.length - failed.length} of ${list.length}`, text: `These couldn’t be read: ${failed.join(', ')}.`, ok: 'OK', cancel: false });
      else if (S.computer) toast(`${list.length} board${list.length === 1 ? '' : 's'} in “${file.name}”, in Downloads. Keep it somewhere safe: Google Drive or a USB stick.`, 8000);
    } catch (e) {
      toast('', 1);
      await ask({ title: 'Not backed up', text: e.message || String(e), ok: 'OK', cancel: false });
    } finally { backingUp = false; $('#backUp').disabled = false; }
  }
  $('#backUp').addEventListener('click', backUp);

  /** A backup opened again: its boards, in their folders. One that's already here, unchanged, is skipped. */
  async function restore(file) {
    const items = (await GoBackup.read(file)).filter((x) => /\.padlink$/i.test(x.name));
    if (!items.length) throw new Error('There are no PadLink boards in that file.');
    const here = await S.boardList(), folderOf = (it) => { const p = it.name.split('/'); return p.length > 1 ? p[p.length - 2].slice(0, 40) : ''; };
    let n = 0, added = 0, same = 0;
    const bad = [], used = new Set(); // (a board here stands for one in the backup: of two alike, one deleted, one comes back)
    const isHere = async (got, fits) => {
      const pages = JSON.stringify(got.state.pages);
      for (const h of here) {
        if (used.has(h.id) || h.name !== got.name || (h.pages != null && h.pages !== got.state.pages.length) || !fits(h)) continue;
        if (JSON.stringify((await S.getBoard(h.id)).state.pages) === pages) { used.add(h.id); return true; }
      }
      return false;
    };
    // The same board in the same folder first, then one that was moved to another folder since.
    const left = [];
    for (const it of items) {
      toast(`Opening ${++n} of ${items.length}…`, 60000);
      try {
        const got = await S.readBoardFile(await it.open());
        if (await isHere(got, (h) => (h.folder || '') === folderOf(it))) same++; else left.push(it);
      } catch (e) { bad.push(`${it.name.split('/').pop()}: ${e.message || e}`); }
    }
    n = 0;
    for (const it of left) {
      toast(`Adding ${++n} of ${left.length}…`, 60000);
      try {
        const got = await S.readBoardFile(await it.open());
        if (await isHere(got, () => true)) { same++; continue; }
        const when = Math.min(it.at || Date.now(), Date.now()); // the day it was last changed, not today
        const b = { id: S.newId(), name: got.name, created: when, modified: when, state: got.state, images: got.images, thumb: got.thumb, sent: null };
        if (folderOf(it)) b.folder = folderOf(it);
        if (!b.thumb) b.thumb = await makeThumb(b);
        await S.putBoard(b);
        added++;
      } catch (e) { bad.push(`${it.name.split('/').pop()}: ${e.message || e}`); }
    }
    S.keepStorage();
    return { added, same, bad };
  }

  async function render() {
    const list = (await S.boardList()).sort((a, b) => b.modified - a.modified);
    const few = list.length < 6; // a handful: nothing to look for
    $('#findRow').hidden = list.length < 2;
    $('#findRow').classList.toggle('few', few);
    if (few) $('#find').value = '';
    renderFolders(list);
    const words = $('#find').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const shown = list.filter((b) => (!folder || b.folder === folder) && words.every((w) => String(b.name).toLowerCase().includes(w)));
    if (!few && $('#sort').value === 'name') shown.sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: 'base' }));
    const last = !few && !words.length && !folder ? list[0] : null; // the one you had last, first and wide
    if (last) { shown.splice(shown.indexOf(last), 1); shown.unshift(last); }
    $('#noneFound').hidden = !words.length || shown.length > 0;
    setTimeout(() => S.tidy().then(() => { if ((list.unreadable || []).length) render().catch(() => {}); }), 1500); // boards saved before: their pictures into their own records (in the background)
    $('#empty').hidden = list.length > 0 || !!(list.unreadable || []).length;
    showUnreadable(list.unreadable || []);
    const grid = $('#boards');
    grid.textContent = '';
    const head = (text) => { const h = document.createElement('h2'); h.className = 'grid-head'; h.textContent = text; grid.appendChild(h); };
    for (const b of shown) {
      if (b === last) head('Pick up where you left off');
      else if (last && b === shown[1]) head('All your boards');
      const card = document.createElement('article');
      card.className = b === last ? 'card last' : 'card';
      card.dataset.id = b.id;
      const pages = b.pages != null ? b.pages : b.state.pages.length;
      card.innerHTML = '<img class="thumb" alt=""><div class="info"><span class="name"></span><span class="meta"></span><span class="badge"></span><button class="more" aria-label="More">…</button></div><button class="open" aria-label="Open"></button>';
      card.querySelector('.thumb').src = b.thumb || BLANK;
      card.querySelector('.name').textContent = b.name;
      card.querySelector('.meta').textContent = `${pages} page${pages === 1 ? '' : 's'} · ${fmtDate(b.modified)}${b.folder && !folder ? ` · ${b.folder}` : ''}`;
      if (b === last) card.querySelector('.badge').insertAdjacentHTML('afterend', '<br><span class="go-on">Open</span>');
      const badge = card.querySelector('.badge');
      const at = sentAt(b), changed = !!at && b.modified > at;
      badge.textContent = !b.sent ? (pc && !S.desk ? 'Not sent yet' : '') : !at ? `Sent to ${b.sent.pc || 'another classroom screen'}, not this one` : changed ? 'Changed since sent' : b.sent.fromPc ? 'From the classroom screen' : `Sent ✓ ${fmtDate(at)}`;
      badge.classList.toggle('sent', !!at && !changed);
      card.querySelector('.open').addEventListener('click', () => openBoard(b.id));
      card.querySelector('.more').addEventListener('click', (e) => openMenu(b.id, e.currentTarget));
      grid.appendChild(card);
    }
    const unsent = list.filter(unsentHere).length;
    // Boards that only exist here for a while: a nudge to send them, or keep a file (the device is their only copy).
    const stale = list.filter((b) => unsentHere(b) && b.modified > backedUpAt() && Date.now() - b.modified > 14 * 86400000).length;
    const staleEl = $('#stale');
    staleEl.hidden = !stale;
    if (stale && !pc) staleEl.textContent = `${stale === 1 ? 'One board has' : stale + ' boards have'} been only on this ${deviceWord()} for over two weeks. To keep a copy somewhere else: Back up all, above your boards.`;
    else if (stale) staleEl.textContent = `${stale === 1 ? 'One board hasn’t' : stale + ' boards haven’t'} been sent for over two weeks. ${stale === 1 ? 'It lives' : 'They live'} only on this device: send ${stale === 1 ? 'it' : 'them'} to your classroom screen, or use Back up all, above your boards.`;
    let used = '';
    try { const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; if (est && est.usage) used = ` · ${(est.usage / 1048576).toFixed(1)} MB used on this device`; } catch { /* no estimate */ }
    $('#pcBtn').textContent = pc ? (pc.control ? pc.name : `Sends to ${pc.name}`) : 'Connect to your classroom screen';
    $('#controlPc').hidden = !(pc && pc.control);
    // Which PC it controls, by name (with several paired, a tap asks which: choosePc)
    $('#controlPc').textContent = pc && pc.control ? `Control ${pc.name}` : 'Control the classroom screen';
    $('#pairControl').textContent = pc && pc.control ? `Control ${pc.name}` : 'Control the classroom screen';
    $('#fromPc').hidden = !(pc && pc.control);
    showResultsButton();
    $('#sendAll').hidden = !pc || !unsent;
    $('#sendAll').textContent = unsent > 1 ? `Send ${unsent} to classroom screen` : 'Send to classroom screen';
    $('#storage').textContent = list.length ? `${list.length} board${list.length === 1 ? '' : 's'}${unsent && pc ? ` · ${unsent} not sent yet` : ''}${used}${backedUpAt() ? ` · last backup ${fmtDate(backedUpAt())}` : ''}` : '';
  }

  // ---------- dialogs ----------
  function ask({ title, text = '', body = null, value = null, ok = 'OK', danger = false, cancel = true }) { // (body: more than a sentence or two, laid out)
    return new Promise((resolve) => {
      const dlg = $('#dialog'), input = $('#dialogInput'), okBtn = $('#dialogOk');
      $('#dialogTitle').textContent = title;
      $('#dialogText').textContent = text;
      $('#dialogBody').replaceChildren(...(body ? [body] : []));
      $('#dialogBody').scrollTop = 0;
      input.hidden = value === null;
      input.value = value || '';
      okBtn.textContent = ok;
      okBtn.classList.toggle('danger', danger);
      $('#dialogCancel').hidden = !cancel;
      dlg.hidden = false;
      if (value !== null) setTimeout(() => { input.focus(); input.select(); }, 50);
      const done = (answer) => { dlg.hidden = true; $('#dialogForm').onsubmit = null; $('#dialogCancel').onclick = null; resolve(answer); };
      $('#dialogForm').onsubmit = (e) => { e.preventDefault(); done(value === null ? true : input.value.trim()); };
      $('#dialogCancel').onclick = () => done(null);
    });
  }
  let toastTimer = 0;
  function toast(text, ms = 3500) {
    const t = $('#toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, ms);
  }

  // ---------- actions ----------
  async function newBoard() {
    const name = await ask({ title: 'New board', text: 'Give it a name you’ll recognize in class.', value: defaultName(), ok: 'Create' });
    if (!name) return;
    const now = Date.now();
    const b = { id: S.newId(), name: name.slice(0, 80), created: now, modified: now, state: { pages: [{ bg: 'white', h: H, doc: null, items: [] }], cur: 0 }, images: {}, thumb: null, sent: null, ...(folder ? { folder } : {}) };
    await S.putBoard(b);
    S.keepStorage();
    openBoard(b.id);
  }

  async function importFile(file, quiet) {
    try {
      const got = await S.readBoardFile(file);
      const now = Date.now();
      const b = { id: S.newId(), name: got.name, created: now, modified: now, state: got.state, images: got.images, thumb: got.thumb, sent: null };
      if (!b.thumb) b.thumb = await makeThumb(b);
      await S.putBoard(b);
      S.keepStorage();
      if (quiet) return null;
      await render();
      toast(`Opened “${b.name}” (${b.state.pages.length} page${b.state.pages.length === 1 ? '' : 's'}). It’s saved on this device.`);
    } catch (e) {
      if (quiet) return `${file.name}: ${e.message || String(e)}`;
      await ask({ title: 'Can’t open that file', text: e.message || String(e), ok: 'OK', cancel: false });
    }
    return null;
  }

  async function act(action, id) {
    // The whole board (with its pictures) only for what needs it: a copy, or a file
    const b = action === 'duplicate' || action === 'share' ? await S.getBoard(id) : (await S.boardList()).find((x) => x.id === id);
    if (!b) return;
    if (action === 'send') send([id]);
    else if (action === 'openpc') send([id], true);
    else if (action === 'open') openBoard(id);
    else if (action === 'rename') {
      const name = await ask({ title: 'Rename board', value: b.name, ok: 'Rename' });
      if (!name) return;
      await S.patchBoard(id, (rec) => { rec.name = name.slice(0, 80); rec.modified = Date.now(); });
      await render();
    } else if (action === 'folder') await moveToFolder(b);
    else if (action === 'duplicate') {
      const now = Date.now();
      const copy = { ...structuredClone(b), id: S.newId(), name: (b.name + ' (copy)').slice(0, 80), created: now, modified: now, sent: null };
      await S.putBoard(copy);
      await render();
      toast(`Made a copy: “${copy.name}”.`);
    } else if (action === 'share') {
      // The file is the teacher's lesson only: what students wrote on a class wall never goes in it, whoever it's for
      let state = b.state, thumb = b.thumb;
      if (PadEngine.hasStudentWork(state)) {
        const body = $('#shareAsk').content.cloneNode(true);
        if (!await ask({ title: `Share “${b.name}”`, body, ok: 'Share the file' })) return;
        const shown = state.pages[state.cur || 0];
        if (shown && (shown.wall || PadEngine.wallNotesIn({ pages: [shown] }))) thumb = null; // (its small picture would show the notes)
        state = PadEngine.withoutStudentWork(state);
      }
      await S.shareFile(await S.boardFile({ ...b, state, thumb }), b.name);
    }
    else if (action === 'delete') {
      const sure = await ask({ title: `Delete “${b.name}”?`, text: b.sent ? 'It was sent to a classroom screen, so that copy stays there.' : 'It hasn’t been sent anywhere: this is the only copy. It can’t be undone.', ok: 'Delete', danger: true });
      if (!sure) return;
      await S.deleteBoard(id);
      await render();
    }
  }

  let menuFor = null;
  function openMenu(id, from) {
    const menu = $('#menu');
    menuFor = id;
    menu.querySelector('[data-act="openpc"]').hidden = !(pc && pc.control);
    menu.hidden = false;
    const r = from.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(r.bottom + 6, innerHeight - menu.offsetHeight - 8))}px`;
  }
  for (const btn of document.querySelectorAll('#menu button')) btn.addEventListener('click', () => { $('#menu').hidden = true; if (menuFor) act(btn.dataset.act, menuFor); });
  document.addEventListener('pointerdown', (e) => { const m = $('#menu'); if (!m.hidden && !m.contains(e.target) && !e.target.closest('.more')) m.hidden = true; }, true);

  // ---------- the classroom PC: pairing (once) and sending ----------
  // Boards go only to a PC paired here (its Remote mode link, and a key that PC gave this device when someone at it
  // clicked Allow). The key can only deliver boards to that PC's Boards list.
  const PC_KEY = 'padlink-go.pc';
  const PCS_KEY = 'padlink-go.pcs';
  const validPc = (v) => !!(v && v.url && v.key);
  const loadPc = () => { try { const v = JSON.parse(localStorage.getItem(PC_KEY) || 'null'); return validPc(v) ? v : null; } catch { return null; } };
  const loadPcs = () => {
    try {
      const all = JSON.parse(localStorage.getItem(PCS_KEY) || '[]');
      return Array.isArray(all) ? all.filter(validPc) : [];
    } catch { return []; }
  };
  let pc = loadPc();
  let pcs = loadPcs();
  // Before multiple-PC support, only the current PC was stored. Keep it as the first remembered PC.
  if (pc && !pcs.some((v) => v.url === pc.url)) pcs.unshift(pc);
  function persistPcs() {
    try {
      if (pc) localStorage.setItem(PC_KEY, JSON.stringify(pc)); else localStorage.removeItem(PC_KEY);
      localStorage.setItem(PCS_KEY, JSON.stringify(pcs));
    } catch { /* private mode */ }
  }
  function usePc(v) {
    pc = v;
    const at = pcs.findIndex((p) => p.url === v.url);
    if (at >= 0) pcs.splice(at, 1);
    pcs.unshift(v);
    persistPcs();
  }
  function savePc(v) {
    if (v) { usePc(v); return; }
    if (pc) pcs = pcs.filter((p) => p.url !== pc.url);
    pc = null;
    persistPcs();
  }
  persistPcs();
  // Which PC a pairing is for, whatever its address: Remote mode over WebRTC names it by its own key's fingerprint
  // (the same every day), a Dev Tunnels PC by its link.
  const pcId = (v) => (v && v.rtc && v.rtc.f) || (v && v.url) || '';
  // Keys kept after Forget this PC couldn't reach the PC (so the PC still knows this device): pairing with that PC
  // again shows it the key, and it keeps this device's place instead of adding "iPad 2". Gone once the PC has forgotten.
  const RETIRED_KEY = 'padlink-go.retired';
  const loadRetired = () => { try { const v = JSON.parse(localStorage.getItem(RETIRED_KEY) || '[]'); return Array.isArray(v) ? v.filter((r) => r && r.id && r.key) : []; } catch { return []; } };
  const saveRetired = (all) => { try { localStorage.setItem(RETIRED_KEY, JSON.stringify(all.slice(0, 6))); } catch { /* private mode */ } };
  const retire = (v) => saveRetired([{ id: pcId(v), key: v.key, at: Date.now() }, ...loadRetired().filter((r) => r.id !== pcId(v))]);
  const unretire = (id) => saveRetired(loadRetired().filter((r) => r.id !== id));
  /** This device's key for that PC, if it has one: the PC then knows it's the same device pairing again. */
  const keyFor = (info) => {
    const id = pcId(info);
    if (!id) return '';
    const known = (pc && pcId(pc) === id ? pc : null) || pcs.find((p) => pcId(p) === id);
    return (known && known.key) || (loadRetired().find((r) => r.id === id) || {}).key || '';
  };
  const deviceName = () => (/iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad|Macintosh/.test(navigator.userAgent) ? 'iPad' : 'Device');
  const local = /^(127\.0\.0\.1|localhost)$/.test(location.hostname); // the tests: a classroom screen on this computer

  /** The pairing link (copied from the page the PC's QR code opens): the PC's Remote mode link, a one-time code, its name. */
  function readPairing(text) {
    const m = /(?:[#&?]|^)(?:p|pair)=([A-Za-z0-9_-]+)/.exec(String(text || '').trim());
    if (!m) return null;
    try {
      const info = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
      const url = String(info.u || '').replace(/\/+$/, '');
      // Remote mode over WebRTC: where to find the PC and which key is really its own (rtc.js checks both).
      const rtc = window.PadLinkRtc && PadLinkRtc.isRtc(url) ? PadLinkRtc.readInfo(info) : null;
      const okUrl = !!rtc || /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.devtunnels\.ms$/i.test(url) || (local && /^http:\/\/127\.0\.0\.1:\d+$/.test(url));
      if (!okUrl || typeof info.c !== 'string' || !/^[A-Z0-9]{6,16}$/i.test(info.c)) return null;
      return { url, rtc, code: info.c, name: String(info.n || 'your classroom screen').slice(0, 40) };
    } catch { return null; }
  }

  class PcError extends Error { constructor(kind, message) { super(message); this.kind = kind; } }
  /** A request to the PC (a paired one, or one being paired): through its Remote mode link, or over WebRTC. */
  async function call(to, path, body, key) {
    let res;
    const init = {
      method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) },
      body: JSON.stringify(body),
    };
    try {
      res = to.rtc ? await PadLinkRtc.link(to.rtc).fetch(path, init) : await fetch(to.url + path, init);
    } catch (e) { throw new PcError(e && (e.kind === 'offline' || e.kind === 'identity') ? e.kind : 'unreachable', 'unreachable'); }
    let data = null;
    try { data = await res.json(); } catch { /* no answer body */ }
    if (res.status === 401) throw new PcError('unpaired', 'unpaired');
    if (!res.ok) throw new PcError(String(res.status), (data && data.error) || String(res.status));
    return data;
  }
  const pcName = () => (pc ? pc.name : 'your classroom screen');
  // When a board was last sent to the PC in use (with several PCs paired, each keeps its own). Boards sent before
  // that was kept (no `to`) count as sent to it.
  const sentAt = (b) => (!b.sent ? 0 : !pc || !b.sent.to ? b.sent.at : b.sent.to[pc.url] || 0);
  const unsentHere = (b) => { const at = sentAt(b); return !at || b.modified > at; };
  function explain(e) {
    if (e.kind === 'offline') return `${pcName()} isn’t online right now. Check it’s on with PadLink running and Remote mode on, then try again. Nothing is lost: your boards stay here.`;
    if (e.kind === 'identity') return `That wasn’t ${pcName()} answering, so PadLink Go didn’t connect. Try again; if it keeps happening, tap Connect to your classroom screen, then Pair again.`;
    if (e.kind === 'unreachable') return `Can’t reach ${pcName()}. Check it’s on with PadLink running and Remote mode on, then try again. Nothing is lost: your boards stay here.`;
    if (e.kind === 'unpaired') return `${pcName()} no longer knows this device (it was forgotten there). Connect again: tap “Connect to your classroom screen” at the top.`;
    if (e.kind === '429') return 'Too many tries: wait a minute, then try again.';
    if (e.kind === '413') return 'That board has too many pictures to send in one go.';
    if (!(e instanceof PcError)) return storageWords(e); // not the classroom screen: this device's own storage
    return 'The classroom screen refused that (' + e.message + '). Try again; if it keeps happening, update PadLink on the PC.';
  }

  // The pairing window
  const pairEl = $('#pairDialog');
  function pairView(which, msg = '', good = false) {
    for (const id of ['pairStart', 'pairWait', 'pairDone']) $('#' + id).hidden = id !== which;
    const m = $('#pairMsg');
    m.textContent = msg;
    m.hidden = !msg;
    m.classList.toggle('good', good);
  }
  function openPair() {
    $('#pairInput').value = '';
    if (pc) {
      $('#pairDoneTitle').textContent = pc.control ? `Paired with ${pc.name}` : `Sends to ${pc.name}`;
      $('#pairDoneText').textContent = `Paired ${fmtDate(pc.at)}. ${pc.control ? 'PadLink Go controls this classroom screen and sends it boards.' : 'It gets the boards you send. To control it from here too, connect to it again.'}`;
      pairView('pairDone');
    } else {
      pairView('pairStart');
      renderSavedPcs();
    }
    $('#pairControl').hidden = !(pc && pc.control);
    $('#autoControlRow').hidden = !(pc && pc.control);
    $('#autoControl').checked = autoControl();
    pairEl.hidden = false;
  }
  let pairing = 0; // a pairing in progress (its number: closing the window stops it)
  async function pair(text) {
    const info = readPairing(text);
    if (!info) { pairView('pairStart', 'That isn’t a PadLink pairing link. Tap Scan the classroom screen’s code and point at the QR code in PadLink’s window (click Add a device there if you don’t see it).'); return; }
    const mine = ++pairing;
    pairView('pairStart', `Asking ${info.name}…`, true);
    try {
      const was = keyFor(info);
      const start = await call(info, '/go/pair', { code: info.code, name: deviceName(), want: 'control', ...(was ? { key: was } : {}) });
      if (mine !== pairing) return;
      // The same device, still allowed on that PC: paired again at once, no Allow needed.
      if (start.status === 'allowed') { await paired(info, start, true); return; }
      $('#pairPin').textContent = start.pin;
      pairView('pairWait');
      for (let i = 0; i < 12 && mine === pairing; i++) {
        const w = await call(info, '/go/pair/wait', { wait: start.wait });
        if (mine !== pairing) return;
        if (w.status === 'waiting') continue;
        if (w.status === 'allowed') { await paired(info, { ...w, again: !!was && w.key === was }, false); return; }
        pairView('pairStart', w.status === 'declined' ? 'The classroom screen said Not now. Try again with a new code.' : w.status === 'blocked' ? 'The classroom screen blocked this device for a few minutes.' : 'Nobody clicked Allow in time. On the classroom screen, tap New code, then copy and paste again.');
        return;
      }
      pairView('pairStart', 'Nobody clicked Allow in time. On the classroom screen, tap New code, then copy and paste again.');
    } catch (e) {
      if (mine !== pairing) return;
      pairView('pairStart', e.kind === '403' ? 'That code didn’t work: it works once, for 10 minutes. On the classroom screen, tap New code, then copy and paste again.' : e.kind === 'unreachable' || e.kind === 'offline' ? `Can’t reach ${info.name}. Is PadLink running there with Remote mode on?` : explain(e));
    }
  }
  /** Allowed on the PC (or known there already): this device now uses that PC. */
  async function paired(info, w, noAllow) {
    const id = pcId(info);
    pcs = pcs.filter((p) => pcId(p) !== id); // the same PC paired again (its address may have changed): one entry
    if (pc && pcId(pc) === id) pc = null;
    unretire(id);
    savePc({ url: info.url, rtc: info.rtc || undefined, key: w.key, name: w.pc || info.name, at: Date.now(), control: !!w.control, version: w.version || '' });
    if (info.rtc && window.PadLinkRtc) PadLinkRtc.link(info.rtc).reset(); // a fresh connection to it
    await render();
    openPair();
    $('#autoControlRow').hidden = !w.control;
    $('#autoControl').checked = autoControl();
    pairView('pairDone', w.again
      ? `Paired again with ${pcName()} ✓ This ${deviceName()} kept its place on the classroom screen${noAllow ? ', and needed no Allow' : ''}.`
      : w.control ? `Paired with ${pcName()} ✓ Tap Control the classroom screen whenever you want to control it.` : `Paired with ${pcName()}. Tap Send to classroom screen on a board (or Send to classroom screen at the top for all of them).`, true);
  }
  $('#pcBtn').addEventListener('click', openPair);
  $('#pairClose').addEventListener('click', () => { pairing++; stopScan(); pairEl.hidden = true; });
  $('#pairControl').addEventListener('click', () => { pairEl.hidden = true; openControl(false); });
  // Pair again: scan the same PC's code. This device keeps its key and its place on the PC (no "iPad 2"), and needs
  // no Allow while it's still allowed there. For when Reconnect doesn't help (the PC's Remote mode changed).
  $('#pairAgain').addEventListener('click', () => {
    pairing++;
    stopScan();
    pairView('pairStart', `Scan ${pcName()}’s code again. This ${deviceName()} keeps its place on the classroom screen, and needs no Allow if it’s still allowed there.`, true);
    renderSavedPcs();
  });
  $('#pairAnother').addEventListener('click', () => {
    pairing++;
    stopScan();
    pairView('pairStart');
    renderSavedPcs();
  });

  function renderSavedPcs() {
    const box = $('#pairSaved'), list = $('#pairSavedList');
    const saved = pcs.filter((p) => !pc || p.url !== pc.url);
    box.hidden = saved.length === 0;
    list.innerHTML = '';
    for (const savedPc of saved) {
      const b = document.createElement('button');
      b.className = 'btn';
      const name = document.createElement('b');
      name.textContent = savedPc.name || 'classroom screen';
      const detail = document.createElement('small');
      detail.textContent = `Paired ${fmtDate(savedPc.at)} · Tap to use this classroom screen`;
      b.append(name, detail);
      b.addEventListener('click', async () => {
        usePc(savedPc);
        await render();
        openPair();
      });
      list.appendChild(b);
    }
  }

  // Scanning the PC's QR code with this device's camera (stage 9): jsQR (in jsqr/, on this site) reads it here.
  let scanStream = null, scanTimer = 0;
  function stopScan() {
    clearTimeout(scanTimer);
    if (scanStream) for (const t of scanStream.getTracks()) t.stop();
    scanStream = null;
    $('#scanVideo').srcObject = null;
    $('#scanBox').hidden = true;
    $('#pairScan').hidden = false;
  }
  async function startScan() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.jsQR) {
      pairView('pairStart', 'This device can’t scan here. Use “Have a pairing link instead?” below.');
      return;
    }
    try { scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); }
    catch (e) {
      pairView('pairStart', e && e.name === 'NotAllowedError'
        ? 'PadLink Go needs the camera to scan the classroom screen’s code. Tap Scan again and choose Allow (if it doesn’t ask: Settings → Apps → Safari → Camera → Ask).'
        : 'The camera isn’t available right now.');
      return;
    }
    const video = $('#scanVideo');
    video.srcObject = scanStream;
    $('#scanBox').hidden = false;
    $('#pairScan').hidden = true;
    $('#scanHint').textContent = 'Point at the QR code in PadLink’s window. Don’t see it? Click Add a device there.';
    try { await video.play(); } catch { /* it plays once it can */ }
    const canvas = document.createElement('canvas');
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const look = () => {
      if (!scanStream) return;
      const w = video.videoWidth, h = video.videoHeight;
      if (w && h) {
        const k = Math.min(1, 800 / Math.max(w, h));
        canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
        g.drawImage(video, 0, 0, canvas.width, canvas.height);
        const found = jsQR(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
        if (found && found.data) {
          if (readPairing(found.data)) { stopScan(); pair(found.data); return; }
          $('#scanHint').textContent = 'That’s not PadLink’s code. In PadLink’s window on the classroom screen, click Add a device and point at the QR code.';
        }
      }
      scanTimer = setTimeout(look, 150);
    };
    look();
  }
  $('#pairScan').addEventListener('click', startScan);
  $('#pairPaste').addEventListener('click', async () => {
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch { /* not allowed: the box below works too */ }
    if (!text) { pairView('pairStart', 'Nothing to paste yet. Copy the link first (step 2), or long-press the box and tap Paste.'); $('#pairInput').focus(); return; }
    pair(text);
  });
  $('#pairInput').addEventListener('input', (e) => { if (readPairing(e.target.value)) pair(e.target.value); });
  // Reconnect: drop the connection to the PC (it may be stuck after the iPad slept or changed networks) and make a new
  // one. Keeps the pairing: no Allow, nothing new on the PC's list.
  $('#pairCheck').addEventListener('click', async () => {
    if (!pc) return;
    if (pc.rtc && window.PadLinkRtc) PadLinkRtc.link(pc.rtc).reset();
    pairView('pairDone', `Reconnecting to ${pcName()}…`, true);
    try { const r = await call(pc, '/go/check', {}, pc.key); pairView('pairDone', `Connected to ${r.pc || pcName()} ✓${pc.control ? ' Tap Control the classroom screen.' : ''}`, true); }
    catch (e) {
      const message = explain(e) + (e.kind === 'unpaired' ? '' : ' Still stuck? Tap Pair again and scan the classroom screen’s code: this device keeps its place there.');
      if (e.kind === 'unpaired') { savePc(null); render(); }
      pairView(e.kind === 'unpaired' ? 'pairStart' : 'pairDone', message);
      if (e.kind === 'unpaired') renderSavedPcs();
    }
  });
  $('#pairForget').addEventListener('click', async () => {
    const was = pc;
    if (!was) return;
    // Let go locally first. An offline PC must not leave this button looking broken while fetch waits to time out.
    // Until the PC confirms it forgot this device, keep the key aside: pairing with it again then keeps this device's
    // place there (no "iPad 2"). Once the PC has forgotten it, the key is worthless and goes.
    retire(was);
    savePc(null);
    await render();
    pairView('pairStart', `Forgot ${was.name}.`, true);
    renderSavedPcs();
    call(was, '/go/forget', {}, was.key).then(() => unretire(pcId(was)), (e) => { if (e.kind === 'unpaired') unretire(pcId(was)); /* else the classroom screen still knows it */ });
  });

  // Sending: the pictures the PC doesn't have yet, then the board. Marked Sent only once the PC has saved it.
  let sending = false;
  async function sendBoard(id, n, of, open = false) {
    const b = await S.getBoard(id);
    if (!b) return null;
    const label = of > 1 ? ` (${n} of ${of})` : '';
    const badge = document.querySelector(`.card[data-id="${CSS.escape(id)}"] .badge`);
    if (badge) { badge.textContent = 'Sending…'; badge.className = 'badge sending'; }
    toast(`Sending “${b.name}”${label}…`, 60000);
    const have = new Set(((await call(pc, '/go/have', { board: b.id }, pc.key)).images || []).map(Number));
    const missing = Object.keys(b.images || {}).filter((k) => !have.has(Number(k)));
    let i = 0;
    for (const k of missing) {
      toast(`Sending “${b.name}”${label}: picture ${++i} of ${missing.length}…`, 60000);
      await call(pc, '/go/image', { board: b.id, id: Number(k), url: b.images[k] }, pc.key);
    }
    toast(`Sending “${b.name}”${label}: its pages…`, 60000);
    const r = await call(pc, '/go/board', { board: b.id, name: b.name, state: b.state, thumb: b.thumb, open }, pc.key);
    await S.patchBoard(id, (now) => { // (just its Sent: not every picture read back and written again)
      const at = Math.max(Date.now(), now.modified + 1);
      now.sent = { at, pc: r.pc || pcName(), id: r.id, copy: !!r.copy, to: { ...((now.sent && now.sent.to) || {}), [pc.url]: at } };
    });
    return r;
  }
  async function send(ids, open = false) {
    if (!pc) { openPair(); return; }
    if (sending || !ids.length) return;
    sending = true;
    $('#sendAll').disabled = true;
    let done = 0, copies = 0;
    try {
      for (const id of ids) {
        const r = await sendBoard(id, done + 1, ids.length, open);
        if (r) { done++; if (r.copy) copies++; }
      }
      toast(open ? `Sent ✓ It’s open on ${pcName()}’s whiteboard.` : done === 1 ? `Sent to ${pcName()} ✓ It’s in the whiteboard’s Boards list.` : `Sent ${done} boards to ${pcName()} ✓`, 5000);
      if (copies) setTimeout(() => toast(`${copies === 1 ? 'One was' : copies + ' were'} changed on the classroom screen since last time, so ${copies === 1 ? 'it' : 'they'} arrived as a copy there: nothing on the classroom screen was replaced.`, 8000), 5200);
    } catch (e) {
      const why = explain(e); // (says which classroom screen, before a forgotten one is let go)
      toast('', 1);
      if (e.kind === 'unpaired') { savePc(null); await render(); }
      await ask({ title: done ? `Sent ${done}, then stopped` : 'Not sent', text: why, ok: 'OK', cancel: false });
    } finally {
      sending = false;
      $('#sendAll').disabled = false;
      await render();
    }
  }
  // ---------- controlling the PC (stage 8): the iPad's own PadLink page, inside PadLink Go ----------
  const MIN_PC = [0, 41, 0]; // the first PadLink that lets PadLink Go control it
  const atLeast = (v, min) => {
    const n = String(v || '').split('.').map((x) => parseInt(x, 10) || 0);
    for (let i = 0; i < 3; i++) { if ((n[i] || 0) !== min[i]) return (n[i] || 0) > min[i]; }
    return true;
  };
  /** Checks the PC is there (and new enough), then opens the control screen. quiet: on opening the app. */
  async function openControl(quiet) {
    if (!pc || !pc.control) return;
    if (!quiet) toast(`Connecting to ${pcName()}…`, 8000);
    try {
      const r = await Promise.race([
        call(pc, '/go/check', {}, pc.key),
        new Promise((_, no) => setTimeout(() => no(new PcError('unreachable', 'timeout')), quiet ? 2500 : 6000)),
      ]);
      if (!atLeast(r.version, MIN_PC)) {
        toast('', 1);
        await ask({ title: 'Update PadLink on the PC', text: `${pcName()} has PadLink ${r.version || 'from before 0.39'}. Controlling it from PadLink Go needs PadLink 0.41 or newer: on the PC, Settings → General → Check for updates. Sending boards works already.`, ok: 'OK', cancel: false });
        return;
      }
      location.href = 'control.html';
    } catch (e) {
      if (e.kind === 'unpaired') { savePc(null); await render(); }
      if (quiet) toast(`${pcName()} isn’t reachable right now: here are your boards.`, 4000);
      else { toast('', 1); await ask({ title: 'Can’t connect', text: explain(e), ok: 'OK', cancel: false }); }
    }
  }
  $('#controlPc').addEventListener('click', () => (pcs.filter((p) => p.control).length > 1 ? choosePc() : openControl(false)));

  /** Several PCs paired (home and school, say): which one to control. The one picked is the PC in use from then on
   *  (Send to PC goes there too). The one used last is first. */
  function choosePc() {
    const list = pcs.filter((p) => p.control);
    const dlg = document.createElement('div');
    dlg.className = 'dialog pc-choose';
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.innerHTML = '<div class="dialog-card"><h2>Control which classroom screen?</h2><p>PadLink Go controls one classroom screen at a time. Boards you send go to the one you pick, too.</p><div class="pc-list"></div><div class="dialog-buttons"><button type="button" class="btn" data-cancel>Cancel</button></div></div>';
    for (const p of list) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn pc-pick';
      const n = document.createElement('b');
      n.textContent = p.name || 'classroom screen';
      const s = document.createElement('small');
      s.textContent = pc && p.url === pc.url ? 'Used last' : `Paired ${fmtDate(p.at)}`;
      b.append(n, s);
      b.addEventListener('click', async () => { dlg.remove(); usePc(p); await render(); openControl(false); });
      dlg.querySelector('.pc-list').append(b);
    }
    dlg.querySelector('[data-cancel]').addEventListener('click', () => dlg.remove());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.remove(); });
    document.body.append(dlg);
  }
  /** The teacher's switch: open on the PC by itself when PadLink Go starts (off unless they turn it on). */
  function autoControl() { try { return localStorage.getItem('padlink-go.autoControl') === '1'; } catch { return false; } }
  $('#autoControl').addEventListener('change', (e) => { try { localStorage.setItem('padlink-go.autoControl', e.target.checked ? '1' : '0'); } catch { /* fine */ } });

  // ---------- the PC's boards: keep a copy here (stage 8e) ----------
  // Also PadLink on THIS computer (Dec 15): PadLink Go in Chrome on the classroom PC copies boards from the Windows app
  // there, found at 127.0.0.1 (no QR code: Allow once in PadLink, with a number).
  const fromMsg = (text) => { const list = $('#fromPcList'); list.textContent = ''; const m = document.createElement('div'); m.className = 'empty'; m.textContent = text; list.appendChild(m); };
  /** The boards list in the dialog: click one to copy it, or Copy all (the ones not copied from there yet). */
  async function showFrom(boards, from) {
    const list = $('#fromPcList');
    list.textContent = '';
    if (!boards || !boards.length) { fromMsg(from.here ? 'No boards in PadLink on this computer yet.' : 'No boards on the classroom screen yet.'); return; }
    const have = new Set((await S.boardList()).map((b) => b.from && b.from.here ? b.from.id : '').filter(Boolean));
    for (const b of boards) {
      const row = document.createElement('button');
      const img = document.createElement('img');
      img.alt = '';
      if (b.thumb) img.src = b.thumb;
      const text = document.createElement('span');
      const name = document.createElement('b');
      name.textContent = b.name;
      const meta = document.createElement('small');
      meta.textContent = `${b.pages} page${b.pages === 1 ? '' : 's'} · ${b.modified}` + (from.here && have.has(b.id) ? ' · already copied here' : '');
      text.append(name, meta);
      row.append(img, text);
      row.addEventListener('click', () => copyFrom(b, from));
      list.appendChild(row);
    }
    const left = from.here ? boards.filter((b) => !have.has(b.id)) : boards;
    const all = $('#fromPcAll');
    all.hidden = !left.length || boards.length < 2;
    all.textContent = from.here && left.length < boards.length ? `Copy the other ${left.length}` : `Copy all ${left.length}`;
    all.onclick = () => copyAll(left, from);
  }
  async function openFromPc() {
    $('#fromPcTitle').textContent = 'Boards on the classroom screen';
    $('#fromPcText').textContent = 'Tap one to keep a copy on this device: change it anywhere, even offline, then send it back.';
    $('#fromPcAll').hidden = true;
    fromMsg('Getting the boards from the classroom screen…');
    $('#fromPcDialog').hidden = false;
    try {
      const r = await call(pc, '/go/list', {}, pc.key);
      await showFrom(r.boards, pc);
    } catch (e) {
      if (e.kind === 'unpaired') { savePc(null); render(); }
      fromMsg(e.kind === '403' ? 'Connect again to see the classroom screen’s boards: Connect to your classroom screen, then Pair again.' : explain(e));
    }
  }
  /** One board copied here: from the classroom screen (it counts as sent there), or from PadLink on this computer. */
  async function fetchBoard(item, from) {
    const d = await call(from, '/go/get', { id: item.id }, from.key);
    const now = Date.now();
    const state = d.state && Array.isArray(d.state.pages) && d.state.pages.length ? d.state : { pages: [{ bg: 'white', h: 1080, doc: null, items: [] }], cur: 0 };
    const b = { id: S.newId(), name: String(d.name || item.name).slice(0, 80), created: now, modified: now, state, images: d.images || {}, thumb: item.thumb || null, sent: null };
    if (from.here) b.from = { here: true, id: item.id };
    else b.sent = { at: now + 1, pc: pcName(), id: item.id, fromPc: true, to: { [pc.url]: now + 1 } };
    if (!b.thumb) b.thumb = await makeThumb(b);
    await S.putBoard(b);
  }
  const whyNot = (e, from) => (from.here && e.kind === 'unreachable' ? 'PadLink on this computer stopped answering. Is it still open? Try again.' : explain(e));
  async function copyFrom(item, from) {
    toast(`Copying “${item.name}”…`, 60000);
    try {
      await fetchBoard(item, from);
      S.keepStorage();
      $('#fromPcDialog').hidden = true;
      await render();
      toast(from.here ? `“${item.name}” is in PadLink Go now.` : `“${item.name}” is on this device now. Change it anywhere; Send to classroom screen adds your version to the classroom screen.`, 6000);
    } catch (e) {
      toast('', 1);
      await ask({ title: 'Not copied', text: whyNot(e, from), ok: 'OK', cancel: false });
    }
  }
  async function copyAll(items, from) {
    $('#fromPcAll').hidden = true;
    let done = 0, failed = 0, why = '';
    for (const item of items) {
      fromMsg(`Copying ${done + failed + 1} of ${items.length}: “${item.name}”…`);
      try { await fetchBoard(item, from); done++; } catch (e) { failed++; why = whyNot(e, from); }
    }
    S.keepStorage();
    $('#fromPcDialog').hidden = true;
    await render();
    if (failed) await ask({ title: `Copied ${done} of ${items.length}`, text: `${failed} board${failed === 1 ? '' : 's'} couldn’t be copied. ${why}`, ok: 'OK', cancel: false });
    else toast(`Copied ${done} board${done === 1 ? '' : 's'}.`, 5000);
  }
  async function copyFromPc(item) { return copyFrom(item, pc); }

  const HERE_KEY = 'padlink-go.here';
  const loadHere = () => { try { return JSON.parse(localStorage.getItem(HERE_KEY) || 'null'); } catch { return null; } };
  const saveHere = (v) => { try { if (v) localStorage.setItem(HERE_KEY, JSON.stringify(v)); else localStorage.removeItem(HERE_KEY); } catch { /* private mode */ } };
  // PadLink takes the first free port of these (8765, then every other one).
  const herePorts = () => {
    let test = null;
    try { test = local && localStorage.getItem('padlink.testHerePort'); } catch { /* fine */ }
    return test ? [Number(test)] : Array.from({ length: 10 }, (_, i) => 8765 + 2 * i);
  };
  /** PadLink on this computer, if it's running: its address and name. */
  async function findHere() {
    const tries = herePorts().map(async (port) => {
      const url = `http://127.0.0.1:${port}`;
      const r = await call({ url }, '/go/local/hello', {});
      if (!r || !r.ok) throw new Error('no');
      return { url, name: r.pc || 'this computer', here: true };
    });
    try { return await Promise.any(tries); } catch { return null; }
  }
  /** Once: PadLink asks Allow, showing the number shown here; allowed, this browser gets its key. */
  async function pairHere(found) {
    const r = await call(found, '/go/local/pair', {});
    fromMsg(`PadLink on this computer is asking whether to allow this. Click Allow there if it shows ${r.pin}.`);
    for (;;) {
      const w = await call(found, '/go/pair/wait', { wait: r.wait });
      if (w.status === 'waiting') continue;
      if (w.status === 'allowed' && w.key) return w.key;
      throw new PcError(w.status || 'declined', w.status || 'declined');
    }
  }
  async function openFromHere() {
    $('#fromPcTitle').textContent = 'Boards in PadLink on this computer';
    $('#fromPcText').textContent = 'Click one to copy it into PadLink Go, or copy them all. Your boards in PadLink stay as they are.';
    $('#fromPcAll').hidden = true;
    fromMsg('Looking for PadLink on this computer…');
    $('#fromPcDialog').hidden = false;
    const found = await findHere();
    if (!found) {
      fromMsg('Can’t find PadLink on this computer.\n• Open PadLink (the Windows app) and try again.\n• If Chrome asks to let this site look for apps on this device, click Allow.\n• Or, in PadLink’s whiteboard, choose Boards → Save all boards as files. Then choose Open a board file here and pick them all.');
      return;
    }
    let key = (loadHere() || {}).key || '';
    try {
      let r = null;
      if (key) { try { r = await call(found, '/go/list', {}, key); } catch (e) { if (e.kind !== 'unpaired') throw e; key = ''; } }
      if (!key) { key = await pairHere(found); saveHere({ key }); r = await call(found, '/go/list', {}, key); }
      await showFrom(r.boards, { ...found, key });
    } catch (e) {
      fromMsg(e.kind === 'declined' ? 'PadLink said Not now. Try again when you’re ready, and click Allow in PadLink.'
        : e.kind === 'blocked' ? 'PadLink blocked this for a few minutes.'
        : e.kind === 'timeout' ? 'Nobody clicked Allow in PadLink in time. Try again.'
        : e.kind === 'unreachable' ? 'PadLink on this computer stopped answering. Is it still open? Try again.'
        : e.kind === '429' ? 'Too many tries: wait a minute, then try again.'
        : 'PadLink on this computer refused that (' + e.message + '). Update PadLink, then try again.');
    }
  }
  $('#fromHere').hidden = !(S.computer && /Windows NT/.test(navigator.userAgent)) && !local;
  $('#fromHere').addEventListener('click', openFromHere);
  $('#fromPc').addEventListener('click', openFromPc);

  // ---------- Poll results: each class's kept answers, copied from the paired PC (pad.js asks for them while this
  // iPad controls the PC). Read here, offline too, as the same report the PC makes. Only on this iPad. ----------
  async function showResultsButton() {
    let n = 0;
    try { n = (await S.resultsAll()).reduce((k, r) => k + (r.classes || []).length, 0); } catch { n = 0; }
    $('#resultsBtn').hidden = !n;
  }
  async function openResults() {
    let all = [];
    try { all = await S.resultsAll(); } catch { all = []; }
    const list = $('#resultsList');
    list.textContent = '';
    for (const r of all) {
      if (all.length > 1) { const h = document.createElement('div'); h.className = 'results-pc'; h.textContent = `From ${r.name}`; list.appendChild(h); }
      for (const c of (r.classes || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name)))) {
        const b = document.createElement('button');
        b.className = 'results-row';
        b.innerHTML = '<span class="rr-text"><b></b><small></small></span><span class="rr-go" aria-hidden="true">›</span>';
        b.querySelector('b').textContent = c.name || 'Class';
        const last = c.last ? new Date(c.last) : null;
        b.querySelector('small').textContent = `${c.count} poll${c.count === 1 ? '' : 's'}` + (last && !isNaN(last) ? ` · last on ${last.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : '') + ` · copied ${fmtDate(r.at)}`;
        b.addEventListener('click', () => {
          $('#resultsViewTitle').textContent = `${c.name || 'Class'} · poll results`;
          $('#resultsFrame').srcdoc = c.html || '';
          $('#resultsView').hidden = false;
        });
        list.appendChild(b);
      }
    }
    if (!list.children.length) list.innerHTML = '<p class="pc-text">No poll results on this iPad yet. They come from your classroom screen while this iPad controls it, after a class answers a board\'s prepared questions.</p>';
    removeSure = false;
    $('#resultsRemove').textContent = 'Remove from this iPad';
    $('#resultsDialog').hidden = false;
  }
  let removeSure = false;
  $('#resultsBtn').addEventListener('click', openResults);
  $('#resultsClose').addEventListener('click', () => { $('#resultsDialog').hidden = true; });
  $('#resultsBack').addEventListener('click', () => { $('#resultsView').hidden = true; $('#resultsFrame').srcdoc = ''; });
  $('#resultsRemove').addEventListener('click', async () => {
    if (!removeSure) { removeSure = true; $('#resultsRemove').textContent = 'Tap again to remove them'; return; }
    try { await S.resultsClear(); } catch { /* nothing kept */ }
    $('#resultsDialog').hidden = true;
    showResultsButton();
  });
  $('#fromPcClose').addEventListener('click', () => { $('#fromPcDialog').hidden = true; });

  $('#sendAll').addEventListener('click', async () => {
    const list = (await S.boardList()).filter(unsentHere).sort((a, b) => a.modified - b.modified);
    send(list.map((b) => b.id));
  });

  // ---------- buttons ----------
  $('#helpOpen').addEventListener('click', () => { $('#helpDialog').hidden = false; });
  // iPhone: From the PC, Open a board file and the help live in ⋯ (the top bar has room for the main ones only).
  $('#moreBtn').addEventListener('click', (e) => {
    const menu = $('#headMenu');
    if (!menu.hidden) { menu.hidden = true; return; }
    menu.querySelector('[data-head="frompc"]').hidden = !(pc && pc.control);
    menu.querySelector('[data-head="results"]').hidden = $('#resultsBtn').hidden;
    menu.hidden = false;
    const r = e.currentTarget.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${r.bottom + 6}px`;
  });
  for (const b of document.querySelectorAll('#headMenu button')) b.addEventListener('click', () => {
    $('#headMenu').hidden = true;
    if (b.dataset.head === 'frompc') openFromPc();
    else if (b.dataset.head === 'results') openResults();
    else if (b.dataset.head === 'openfile') $('#fileInput').click();
    else $('#helpDialog').hidden = false;
  });
  document.addEventListener('pointerdown', (e) => { const m = $('#headMenu'); if (!m.hidden && !m.contains(e.target) && e.target.id !== 'moreBtn') m.hidden = true; }, true);
  $('#helpClose').addEventListener('click', () => { $('#helpDialog').hidden = true; });
  $('#newBoard').addEventListener('click', newBoard);
  // Every way to bring boards in, in one menu (an iPhone has them in ⋯)
  $('#bringBtn').addEventListener('click', (e) => {
    const menu = $('#bringMenu');
    menu.hidden = !menu.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!menu.hidden));
    if (menu.hidden) return;
    const r = e.currentTarget.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${r.bottom + 6}px`;
    menu.querySelector('button').focus();
  });
  const closeBring = () => { $('#bringMenu').hidden = true; $('#bringBtn').setAttribute('aria-expanded', 'false'); };
  $('#bringMenu').addEventListener('click', closeBring);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#bringMenu').hidden) { closeBring(); $('#bringBtn').focus(); } });
  document.addEventListener('pointerdown', (e) => { if (!$('#bringMenu').hidden && !$('#bringMenu').contains(e.target) && e.target.id !== 'bringBtn') closeBring(); }, true);
  $('#openFile').addEventListener('click', () => $('#fileInput').click());
  $('#fileInput').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (files.length === 1 && await GoBackup.isZip(files[0])) {
      try {
        const { added, same, bad } = await restore(files[0]);
        await render();
        const words = `${added} board${added === 1 ? '' : 's'} added` + (same ? `, ${same} already here` : '');
        if (bad.length) { toast('', 1); await ask({ title: words, text: 'These couldn’t be opened:\n' + bad.join('\n'), ok: 'OK', cancel: false }); }
        else toast(words + '.', 6000);
      } catch (err) { toast('', 1); await ask({ title: 'Can’t open that file', text: err.message || String(err), ok: 'OK', cancel: false }); }
      return;
    }
    if (files.length < 2) { for (const f of files) await importFile(f); return; }
    // Several files picked at once (PadLink's Save all boards as files, then pick them all): one message at the end.
    const bad = [];
    for (let i = 0; i < files.length; i++) {
      toast(`Opening ${i + 1} of ${files.length}…`, 60000);
      const why = await importFile(files[i], true);
      if (why) bad.push(why);
    }
    await render();
    const ok = files.length - bad.length;
    if (bad.length) { toast('', 1); await ask({ title: `Opened ${ok} of ${files.length}`, text: bad.join('\n'), ok: 'OK', cancel: false }); }
    else toast(`Opened ${ok} boards. They’re saved on this device.`, 5000);
  });
  window.PadLinkGo = { ...S, render, explain }; // for the tests

  // ---------- installed and offline ----------
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (!standalone && /iPad|iPhone|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) $('#install').hidden = false;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      const offer = (w) => { if (!w || !navigator.serviceWorker.controller) return; $('#updateReady').hidden = false; $('#restart').onclick = () => w.postMessage('activate'); };
      offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
      });
      // iPadOS and iOS bring the Home Screen app back from the background without loading it again (so without the
      // browser's own check): look for a new version each time it comes back, at most once a minute.
      let lastCheck = Date.now();
      const check = () => {
        if (Date.now() - lastCheck < 60000) return;
        lastCheck = Date.now();
        reg.update().then(() => offer(reg.waiting)).catch(() => { /* offline: next time */ });
      };
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      addEventListener('pageshow', (e) => { if (e.persisted) check(); });
      window.GoUpdate = { forget: () => { lastCheck = 0; } }; // for the tests: as if the last check was long ago
    }).catch((e) => console.warn('Offline helper not installed', e));
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && !$('#updateReady').hidden) { reloaded = true; location.reload(); } });
  }

  // Coming back from a board (the browser may show this page from its memory): show the latest.
  addEventListener('pageshow', (e) => { if (e.persisted) render(); });
  // Back from the control screen (or a fresh launch): stay on the boards. Only with the teacher's switch on does a fresh
  // launch go on to the PC by itself (when it can reach it).
  let backWhy = null, stay = false;
  try { backWhy = sessionStorage.getItem('padlink-go.back'); sessionStorage.removeItem('padlink-go.back'); stay = sessionStorage.getItem('padlink-go.stay') === '1'; } catch { /* fine */ }
  if (backWhy === 'forgotten') setTimeout(() => toast('That classroom screen forgot this device. Connect again: tap Connect to your classroom screen at the top.', 7000), 300);
  else if (backWhy === 'disconnected') setTimeout(() => toast(`Disconnected from ${pcName()}. It's still paired: tap Control the classroom screen to connect again.`, 6000), 300);
  else if (!stay && !/[#&]pair=/.test(location.hash) && pc && pc.control && autoControl()) openControl(true);
  try { sessionStorage.setItem('padlink-go.stay', '1'); } catch { /* fine */ } // once per launch

  // Opened from the pairing page in Safari ("Pair it here"): pair this copy of PadLink Go.
  if (/[#&]pair=/.test(location.hash)) {
    const link = location.hash;
    history.replaceState(null, '', location.pathname);
    openPair();
    pair(link);
  }

  // The boards list. If the device's storage won't open even after a fresh try (GoStore retries), the boards are still
  // there: say so plainly, and try again each time the app comes back to the front.
  let listFailed = false;
  const loadList = () => render().then(() => { listFailed = false; }).catch(async (e) => {
    listFailed = true;
    console.warn('Boards list:', e);
    setTimeout(() => S.tidy(), 1500); // (older boards' pictures moved out: the list may read next time)
    const mb = await S.usedMB();
    const why = String((e && (e.message || e.name)) || e || 'no reason given');
    toast(`PadLink Go couldn’t open this ${deviceWord()}’s storage just now. Your boards are still there: close PadLink Go and open it again (or restart the ${deviceWord()}). (${why}${mb != null ? ` · ${mb.toFixed(0)} MB used` : ''})`, 12000);
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && listFailed) loadList(); });
  loadList();
})();
