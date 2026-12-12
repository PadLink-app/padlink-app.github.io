// PadLink's class logic in JavaScript (the start of PadLink Host, the version that runs in Chrome on a Chromebook or
// on Windows). This part: class lists and Pick at random, the same as the Windows app's Classroom/RosterStore.cs, and
// saved in the same shape as its rosters.json, so a teacher's classes move from one to the other unchanged.
// No browser or Node APIs here: where it's saved, today's date and the random numbers are given to it, so the same
// code runs in the browser and in the tests (node --test 'tests/core/*.test.js').
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PadCore = root.PadCore || {}).Rosters = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  const MaxStudents = 200, MaxNameLength = 60, MaxRosters = 50, MaxTeam = 30, MaxSeat = 5;
  const MaxNumbers = 200, MinNumber = -999, MaxNumber = 9999;

  const lower = (s) => String(s).toLocaleLowerCase();
  const sameName = (a, b) => lower(a) === lower(b);
  const has = (list, name) => list.some((x) => sameName(x, name));

  /** Names with their numbers as numbers: "Period 2" before "Period 10" (case and accents ignored for the words). */
  const collator = new Intl.Collator(undefined, { sensitivity: 'base' });
  function naturalCompare(a, b) {
    a = a || ''; b = b || '';
    let i = 0, j = 0;
    const digit = (c) => c >= '0' && c <= '9';
    while (i < a.length && j < b.length) {
      if (digit(a[i]) && digit(b[j])) {
        const si = i, sj = j;
        while (i < a.length && digit(a[i])) i++;
        while (j < b.length && digit(b[j])) j++;
        const na = a.slice(si, i).replace(/^0+/, ''), nb = b.slice(sj, j).replace(/^0+/, '');
        const c = na.length !== nb.length ? na.length - nb.length : na < nb ? -1 : na > nb ? 1 : 0;
        if (c) return Math.sign(c);
      } else {
        const si = i, sj = j;
        while (i < a.length && !digit(a[i])) i++;
        while (j < b.length && !digit(b[j])) j++;
        const c = collator.compare(a.slice(si, i), b.slice(sj, j));
        if (c) return Math.sign(c);
      }
    }
    return Math.sign((a.length - i) - (b.length - j));
  }

  const TEAM_SEAT = /^(.*?)\s*[\t,;]\s*(?:team\s*)?(\d{1,2})\s*(?:[\t,;]\s*(?:seat\s*)?(\d{1,2})\s*)?$/i;
  /** One line of a class list: the name, and the home team and seat after it if given ("Amara, 3, 2", or a
   *  spreadsheet's columns). Numbers out of range are ignored, so "Smith, Jo" stays one name. */
  function parseLine(raw) {
    const line = String(raw).trim();
    const m = TEAM_SEAT.exec(line);
    if (m && m[1].trim().length > 0) {
      const team = Number(m[2]);
      if (team >= 1 && team <= MaxTeam) {
        const s = m[3] !== undefined ? Number(m[3]) : 0;
        return { name: m[1].trim().replace(/[,;]+$/, '').trim(), team, seat: s >= 1 && s <= MaxSeat ? s : 0 };
      }
    }
    return { name: line.split('\t')[0].trim(), team: 0, seat: 0 };
  }
  const isHeader = (raw) => /name/i.test(raw) && /team|seat/i.test(raw);

  /**
   * The class lists. `opts`: load() → the saved data (as in rosters.json) or null; save(data); today() → 'yyyy-mm-dd';
   * randomInt(n) → a whole number from 0 to n-1 (a secure one in the browser: crypto.getRandomValues).
   */
  function RosterStore(opts) {
    const o = opts || {};
    const today = o.today || (() => new Date().toISOString().slice(0, 10));
    const randomInt = o.randomInt || ((n) => Math.floor(Math.random() * n));
    const newId = o.newId || (() => Array.from({ length: 12 }, () => '0123456789abcdef'[randomInt(16)]).join(''));
    let data;
    try { data = normalize(o.load ? o.load() : null); } catch { data = normalize(null); } // unreadable: start empty

    function normalize(d) {
      d = d && typeof d === 'object' ? d : {};
      const rosters = Array.isArray(d.rosters) ? d.rosters : [];
      return {
        rosters: rosters.filter((r) => r && typeof r.id === 'string').map((r) => ({
          id: r.id,
          name: String(r.name || ''),
          students: Array.isArray(r.students) ? r.students.map(String) : [],
          called: Array.isArray(r.called) ? r.called.map(String) : [],
          seats: r.seats && typeof r.seats === 'object' ? { ...r.seats } : {},
          out: Array.isArray(r.out) ? r.out.map(String) : [],
          outDay: String(r.outDay || ''),
          kind: r.kind === 'list' || r.kind === 'numbers' ? r.kind : 'class', // (saved before 0.100: classes)
          from: Number(r.from) || 0,
          to: Number(r.to) || 0,
        })),
        active: typeof d.active === 'string' ? d.active : null,
        eachOnce: d.eachOnce !== false,
        style: d.style === 'flash' ? 'flash' : 'wheel',
      };
    }

    function persist() { try { if (o.save) o.save(JSON.parse(JSON.stringify(data))); } catch { /* kept in memory for now */ } }
    const find = (id) => data.rosters.find((r) => r.id === id);
    const sorted = () => [...data.rosters].sort((a, b) => naturalCompare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    // Yesterday's left-out names are back in.
    function dayCheck(r) { if (r.out.length && r.outDay !== today()) { r.out = []; r.outDay = ''; } }
    const copy = (r) => ({ ...r, students: [...r.students], called: [...r.called], out: [...r.out], seats: { ...r.seats } });

    return {
      /** Everything Pick at random shows (the same message the Windows app sends: t 'rosters'). */
      toMessage(saved = null, by = null) {
        data.rosters.forEach(dayCheck);
        return { t: 'rosters', rosters: sorted().map(copy), active: data.active, eachOnce: data.eachOnce, style: data.style, saved, by };
      },
      /** The saved data, as in rosters.json (for export and backups). */
      data: () => JSON.parse(JSON.stringify(data)),
      list: () => sorted().map(copy),

      /**
       * Brings in class lists from a saved file (this format, or the Windows app's rosters.json): each one replaces the
       * one with the same id, or is added; a class with the same name and no matching id is added as a copy. Returns how
       * many came in. Throws if it isn't a class lists file.
       */
      merge(other) {
        if (!other || typeof other !== 'object' || !Array.isArray(other.rosters)) throw new Error('That isn’t a PadLink class lists file.');
        const incoming = normalize(other).rosters;
        let n = 0;
        for (const r of incoming) {
          const at = data.rosters.findIndex((x) => x.id === r.id);
          if (at >= 0) { data.rosters[at] = r; n++; continue; }
          if (data.rosters.length >= MaxRosters) break;
          data.rosters.push(r);
          n++;
        }
        persist();
        return n;
      },

      /** Creates (no id) or replaces a class or list. Names are trimmed, blank lines and repeats dropped. */
      save(id, name, students, kind = 'class') {
        kind = kind === 'list' ? 'list' : 'class';
        const clean = [], seats = {};
        let first = true;
        for (const raw of students || []) {
          let { name: s, team, seat } = parseLine(raw);
          if (first && team === 0 && isHeader(raw)) { first = false; continue; } // "Name  Team  Seat" from a spreadsheet
          first = false;
          if (!s) continue;
          if (s.length > MaxNameLength) s = s.slice(0, MaxNameLength).trim();
          if (has(clean, s)) continue;
          clean.push(s);
          if (team > 0) seats[s] = [team, seat];
          if (clean.length === MaxStudents) break;
        }
        name = String(name || '').trim() || 'My class';
        if (name.length > MaxNameLength) name = name.slice(0, MaxNameLength);
        let r = id == null ? null : find(id);
        if (!r) {
          if (data.rosters.length >= MaxRosters) throw new Error(`At most ${MaxRosters} classes.`);
          r = { id: newId(), name: '', students: [], called: [], seats: {}, out: [], outDay: '', kind: 'class', from: 0, to: 0 };
          data.rosters.push(r);
        }
        r.name = name;
        r.students = clean;
        r.seats = kind === 'class' ? seats : {}; // (a list has no teams or seats)
        r.kind = kind;
        r.called = r.called.filter((c) => clean.includes(c)); // removed students no longer count as picked
        r.out = r.out.filter((c) => clean.includes(c));
        data.active = r.id;
        persist();
        return r.id;
      },

      /** The picker's numbers, from … to … (at most 200): one list of kind numbers, reused; a new range starts afresh. */
      saveNumbers(from, to) {
        const clamp = (v) => Math.max(MinNumber, Math.min(MaxNumber, Math.round(Number(v) || 0)));
        from = clamp(from); to = clamp(to);
        if (to < from) [from, to] = [to, from];
        if (to - from + 1 > MaxNumbers) to = from + MaxNumbers - 1;
        let r = data.rosters.find((x) => x.kind === 'numbers');
        if (!r) { r = { id: newId(), name: '', students: [], called: [], seats: {}, out: [], outDay: '', kind: 'numbers', from: 0, to: 0 }; data.rosters.push(r); }
        if (r.from !== from || r.to !== to || r.students.length === 0) {
          r.from = from; r.to = to;
          r.students = Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
          r.called = []; r.out = []; r.seats = {};
        }
        r.name = `Numbers ${from}–${to}`;
        data.active = r.id;
        persist();
        return r.id;
      },

      /** A class becomes a list (not students: it leaves the classes to open), or a list a class. */
      setKind(id, kind) {
        if (kind !== 'class' && kind !== 'list') return;
        const r = find(id);
        if (!r || (r.kind !== 'class' && r.kind !== 'list') || r.kind === kind) return;
        r.kind = kind;
        if (kind === 'list') r.seats = {};
        persist();
      },

      remove(id) {
        data.rosters = data.rosters.filter((r) => r.id !== id);
        if (data.active === id) data.active = data.rosters.length ? data.rosters[0].id : null;
        persist();
      },

      /** Who the picker leaves out today (names not in the class are ignored). */
      setOut(id, names) {
        const r = find(id);
        if (!r) return;
        r.out = r.students.filter((s) => has(names || [], s));
        r.outDay = r.out.length ? today() : '';
        persist();
      },

      /** Everyone back in the draw. */
      resetCalled(id) { const r = find(id); if (r) { r.called = []; persist(); } },

      /** A pick nobody saw (spun again before it stopped): that name goes back in the draw. */
      unpick(id, name) {
        const r = find(id);
        if (!r || !r.called.includes(name)) return;
        r.called = r.called.filter((c) => c !== name);
        persist();
      },

      /**
       * A random pick, leaving out today's left-out names. eachOnce: nobody twice until everyone has had a turn.
       * chosen: the teacher chose who it lands on (from the iPad). Null if there's no such list or it's empty; throws
       * if everyone is left out, or chosen isn't on the list.
       */
      pick(id, eachOnce, style, chosen = null) {
        const r = find(id);
        if (!r || r.students.length === 0) return null;
        dayCheck(r);
        let name = null;
        if (chosen && String(chosen).trim()) {
          name = r.students.find((s) => sameName(s, String(chosen).trim()));
          if (!name) throw new Error('That name isn’t in this class.');
        }
        const inDraw = r.students.filter((s) => !r.out.includes(s));
        if (inDraw.length === 0 && !name) throw new Error('Everyone in this class is left out today.');
        data.active = id;
        data.eachOnce = !!eachOnce;
        data.style = style === 'flash' ? 'flash' : 'wheel';
        let wrapped = false, pool;
        if (eachOnce) {
          pool = inDraw.filter((s) => !r.called.includes(s));
          if (pool.length === 0 && (!name || r.called.includes(name))) { r.called = []; pool = [...inDraw]; wrapped = true; }
        } else pool = [...inDraw];
        if (name && !pool.includes(name)) pool.splice(randomInt(pool.length + 1), 0, name);
        if (!name) name = pool[randomInt(pool.length)];
        const added = !!eachOnce && !r.called.includes(name);
        if (added) r.called.push(name);
        persist();
        const left = eachOnce ? inDraw.filter((s) => !r.called.includes(s)).length : r.students.length;
        return { name, pool, left, total: r.students.length, wrapped, added };
      },
    };
  }

  return { RosterStore, parseLine, naturalCompare, MaxStudents, MaxNameLength, MaxRosters, MaxNumbers };
});
