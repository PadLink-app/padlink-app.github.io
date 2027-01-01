// Students' boards kept from one lesson to the next, for any host of the shared class (classtools.js uses it): only when
// the teacher closes the class with Keep boards for next time, only on the computer that ran the class, and deleted by
// themselves after a week, two weeks (to start with) or 30 days. One set for each class and lesson: the same class opens
// with it (Their boards from last time), and each student gets theirs when the teacher lets them in (students.js).
// Never part of a lesson's board or its file, a backup, or anything sent to another device.
//
// store = where the host keeps them (Classroom/KeptBoards.cs, locked with the teacher's Windows sign-in; in a browser
// go/students-host.js, in this browser's storage):
//   index()              {days, list: [meta…]}, or null while it's still being read. meta has no student's name:
//                        {id, classId, className, board, lesson, keys, n, at, first, blank}
//   setIndex(index)      kept as it is now; false if it couldn't be
//   save(id, set, done)  a set's boards (students.js boardsToKeep); done(true) once they're safely kept
//   load(id, done)       done(the set, or null)
//   remove(ids)          their files go
//   newId()              a new set's id
// No browser or Node APIs here (node --test 'tests/core/*.test.js').
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PadCore = root.PadCore || {}).KeptBoards = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DAY = 24 * 3600000, DAYS = [7, 14, 30], MaxSize = 200000000; // (characters, pictures included)

  function create(cls, store, opts) {
    const now = (opts && opts.now) || (() => Date.now());
    const changed = (opts && opts.changed) || (() => {});
    let lesson = { id: '', name: '', keys: [] }; // the board on the whiteboard now
    let busy = false, ticks = 0;
    const gone = new Set(); // class lists deleted while PadLink runs: nothing more is kept for them

    const index = () => store.index() || { days: 14, list: [] };
    const days = () => (DAYS.includes(index().days) ? index().days : 14);
    const until = (at) => at + days() * DAY;
    const live = () => index().list.filter((m) => m && until(m.at) > now());
    const setList = (list) => { const ok = store.setIndex({ days: days(), list }) !== false; changed(); return ok; };
    const isLesson = (m) => !!lesson.id && (m.board === lesson.id || (Array.isArray(m.keys) && m.keys.some((k) => lesson.keys.includes(k))));
    /** The set kept for a class and the lesson on the whiteboard (the newest), or null. */
    const setFor = (classId) => live().filter((m) => m.classId === classId && isLesson(m)).sort((a, b) => b.at - a.at)[0] || null;

    /** The whiteboard says which board it has open. */
    function setLesson(m) {
      const was = JSON.stringify(lesson);
      lesson = {
        id: typeof m.id === 'string' ? m.id.slice(0, 60) : '', name: typeof m.name === 'string' ? m.name.slice(0, 80) : '',
        keys: (Array.isArray(m.keys) ? m.keys : []).filter((k) => typeof k === 'string' && k.length < 40).slice(0, 1000),
      };
      if (JSON.stringify(lesson) !== was) changed();
    }

    /**
     * Keep the open class's boards for next time. done(problem, n, until): a problem in words (nothing changed), or null and
     * how many are kept and when they're deleted. Boards this class kept from the lesson before stay for students who
     * weren't here today, each until its own time is up; the rest are replaced by today's.
     */
    function keep(done) {
      if (busy) return;
      const set = cls.boardsToKeep();
      if (!set || gone.has(set.classId)) { done('Boards are kept with a class list. Save them as a PDF instead.'); return; }
      if (!set.students.length) { done('No one has work on their board yet, so there’s nothing to keep.'); return; }
      if (set.size > MaxSize) { done('These boards are too big to keep (their pictures). Save them as a PDF instead.'); return; }
      const used = cls.backId, old = (used ? live().find((m) => m.id === used) : setFor(set.classId)) || null;
      busy = true;
      const finish = (before) => {
        if (before && !used) carry(set, before); // (opened with them: students.js already has the ones not handed out)
        const meta = {
          id: store.newId(), classId: set.classId, className: set.className, board: lesson.id,
          lesson: old && !isLesson(old) ? old.lesson : lesson.name, // (opened with them, then on to another lesson: still that one's)
          keys: [...new Set([...set.keys, ...lesson.keys])].slice(0, 1000), n: set.students.length, at: set.at,
          first: Math.min(...set.students.map((s) => s.at)), blank: set.blank,
        };
        delete set.size;
        store.save(meta.id, { ...set, id: meta.id }, (ok) => {
          busy = false;
          if (!ok || !setList(index().list.filter((m) => !old || m.id !== old.id).concat(meta))) {
            store.remove([meta.id]);
            done('The boards couldn’t be kept, so the class is still open. Try again, or save them as a PDF.');
            return;
          }
          if (old) store.remove([old.id]);
          done(null, meta.n, until(meta.at));
        });
      };
      if (old && !used) store.load(old.id, finish); else finish(null);
    }
    /** Boards from a set kept before, for the students who have none in the new one. */
    function carry(set, before) {
      const has = new Set(set.students.map((s) => s.name.toLowerCase())), at = new Map();
      for (const b of (before.students || [])) {
        if (!b || has.has(String(b.name).toLowerCase()) || until(b.at) <= now()) continue;
        const images = {};
        for (const [id, i] of Object.entries(b.images || {})) {
          const url = before.pics[i];
          if (!at.has(url)) { let p = set.pics.indexOf(url); if (p < 0) p = set.pics.push(url) - 1; at.set(url, p); }
          images[id] = at.get(url);
        }
        set.students.push({ ...b, images });
      }
    }

    /** The boards to open a class with: done(the set, or null if it isn't there any more or is another class's). */
    function use(id, classId, done) {
      const m = live().find((x) => x.id === id && x.classId === classId);
      if (!m) { done(null); return; }
      store.load(id, (set) => done(set && set.v === 1 && Array.isArray(set.students)
        ? { ...set, id, classId, students: set.students.filter((b) => b && until(b.at || m.at) > now()) } : null));
    }

    function drop(which) {
      const ids = index().list.filter(which).map((m) => m.id);
      if (!ids.length) return 0;
      setList(index().list.filter((m) => !ids.includes(m.id)));
      store.remove(ids);
      cls.forgetBack(ids); // (and the ones an open class still has waiting)
      return ids.length;
    }
    const remove = (id) => drop((m) => m.id === id);
    const removeAll = () => drop(() => true);
    /** A class list was deleted: its boards go too. */
    function classDeleted(classId) { gone.add(classId); return drop((m) => m.classId === classId); }
    function setDays(n) {
      if (!DAYS.includes(n) || n === days()) return;
      store.setIndex({ days: n, list: index().list });
      sweep();
      changed();
    }

    /** What's past its time goes: whole sets, and one student's board kept since an earlier lesson than the rest. */
    function sweep() {
      if (!store.index() || busy) return;
      drop((m) => !m || !(until(m.at) > now()));
      const m = index().list.find((x) => until(x.first || x.at) <= now());
      if (!m) return;
      busy = true;
      store.load(m.id, (set) => {
        const left = set ? set.students.filter((b) => until(b.at) > now()) : [];
        if (!left.length) { busy = false; remove(m.id); return; }
        const used = [...new Set(left.flatMap((b) => Object.values(b.images || {})))]; // (and the pictures only theirs)
        const students = left.map((b) => ({ ...b, images: Object.fromEntries(Object.entries(b.images || {}).map(([k, i]) => [k, used.indexOf(i)])) }));
        store.save(m.id, { ...set, students, pics: used.map((i) => set.pics[i]) }, (ok) => {
          busy = false;
          if (ok) setList(index().list.map((x) => (x.id === m.id ? { ...x, n: students.length, first: Math.min(...students.map((b) => b.at)) } : x)));
        });
      });
    }
    /** Once a second: what's past its time goes, when PadLink opens and about once a minute after. */
    function tick() { if (store.index() && ticks++ % 60 === 0) sweep(); }

    /** For Class tools (the whiteboard's too, which the class can see): how many, for which class and lesson, until when.
     *  Never a student's name. */
    function status() {
      const can = cls.isOpen && cls.rosterId != null && !gone.has(cls.rosterId) && !!store.index();
      const had = can && !cls.backId ? setFor(cls.rosterId) : null;
      return {
        days: days(), can, until: until(Math.floor(now() / 3600000) * 3600000), using: cls.backId, had: had ? had.n : 0,
        list: live().sort((a, b) => b.at - a.at).map((m) => ({
          id: m.id, classId: m.classId, name: m.className, lesson: m.lesson, n: m.n, at: m.at, until: until(m.at), blank: !!m.blank,
          here: (setFor(m.classId) || {}).id === m.id,
        })),
      };
    }

    return { setLesson, keep, use, remove, removeAll, classDeleted, setDays, tick, status };
  }

  return { create, DAYS, MaxSize };
});
