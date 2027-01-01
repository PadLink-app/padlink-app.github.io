// PadLink's class countdown timer in JavaScript, the same as the Windows app's Classroom/ClassTimer.cs: start, add time
// (which starts one when none is going), pause, resume, stop, and "done" when time runs out. It sends the same
// message the Windows app sends ({t: 'timer', state, remainingMs, totalMs, expired, boxSize…}), so the Class tools panel,
// the board and the iPad show it unchanged.
// It can repeat, for centers and stations: start(ms, repeats, switchMs) runs the same time repeats + 1 times ("rounds"),
// with an optional time to switch between them. Only the end of the last round is "done"; the others are "round over".
// No browser or Node APIs here: the clock and the alarm are given to it, so the same code runs in the browser and in the
// tests (node --test 'tests/core/*.test.js').
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PadCore = root.PadCore || {}).Timer = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  const MaxMs = 10 * 3600 * 1000;
  const MaxRepeats = 30, MaxSwitchMs = 10 * 60 * 1000;
  const clamp = (ms) => (!(ms > 0) ? 0 : ms > MaxMs ? MaxMs : ms);
  const clampRepeats = (n) => Math.max(0, Math.min(MaxRepeats, Math.floor(Number(n) || 0)));

  /**
   * opts: now() → milliseconds (Date.now); setAlarm(fn, ms) → handle, clearAlarm(handle) (setTimeout/clearTimeout);
   * changed() when the teacher changes it; roundOver() when a round (or the time to switch) ends and the next begins by
   * itself; expired() once when time runs out for good.
   */
  function ClassTimer(opts) {
    const o = opts || {};
    const now = o.now || (() => Date.now());
    const setAlarm = o.setAlarm || ((fn, ms) => setTimeout(fn, ms));
    const clearAlarm = o.clearAlarm || ((h) => clearTimeout(h));
    let state = 'idle', endsAt = 0, remaining = 0, total = 0, doneAt = 0, alarm = null, boxSize = 1;
    let pcSound = true;
    // Rounds: which one (from 1), how many, how long each is, and the time to switch between them (switching: in it now,
    // after round `round`).
    let round = 1, rounds = 1, roundMs = 0, switchMs = 0, switching = false;

    const changed = () => { if (o.changed) o.changed(); };
    function disarm() { if (alarm != null) { clearAlarm(alarm); alarm = null; } }
    function arm() { disarm(); alarm = setAlarm(fire, Math.max(0, endsAt - now())); }
    function fire() {
      alarm = null;
      if (state !== 'running') return;
      if (endsAt - now() > 20) { arm(); return; } // time was added meanwhile
      if (round < rounds) { goOn(); if (o.roundOver) o.roundOver(); return; }
      state = 'done';
      remaining = 0;
      doneAt = now();
      if (o.expired) o.expired();
    }

    /** The next part begins: the time to switch (if there is one), or the next round. */
    function goOn(early) {
      if (!switching && switchMs > 0) switching = true;
      else { switching = false; round++; }
      total = switching ? switchMs : roundMs;
      // From when the last part ended, so rounds don't drift; from now if that's long ago (the computer slept).
      const late = now() - endsAt;
      endsAt = (!early && state === 'running' && late >= 0 && late < 2000 ? endsAt : now()) + total;
      remaining = total;
      state = 'running';
      arm();
    }
    /** Until the last round ends, the times to switch counted in. */
    function allLeft(left) {
      const more = rounds - round;
      if (state !== 'running' && state !== 'paused') return 0;
      return switching ? left + more * roundMs + (more - 1) * switchMs : left + more * (roundMs + switchMs);
    }

    const api = {
      snapshot() {
        let left = state === 'running' ? endsAt - now() : remaining;
        if (left < 0) left = 0;
        return { state, remainingMs: Math.round(left), totalMs: Math.round(total), doneAt, round, rounds, switching, allMs: Math.round(allLeft(left)) };
      },
      /** repeats: how many more times it runs after the first (0: once); switchMs: a break between, to change places. */
      start(ms, repeats = 0, between = 0) {
        ms = clamp(ms);
        if (ms <= 0) return;
        round = 1; rounds = clampRepeats(repeats) + 1; roundMs = ms; switching = false;
        switchMs = rounds > 1 ? Math.max(0, Math.min(MaxSwitchMs, Number(between) || 0)) : 0;
        total = ms; remaining = ms; endsAt = now() + ms; state = 'running';
        arm();
        changed();
      },
      /** Straight to the next part (the class is ready early): the time to switch, or the next round. */
      next() {
        if ((state !== 'running' && state !== 'paused') || round >= rounds) return;
        goOn(true);
        changed();
      },
      /** More or fewer repeats while it's going (never fewer than the rounds already begun). */
      setRepeats(n) {
        if (state !== 'running' && state !== 'paused') return;
        const want = Math.max(switching ? round + 1 : round, clampRepeats(n) + 1);
        if (want === rounds) return;
        rounds = want;
        changed();
      },
      /** Adds time (e.g. +30 s). With no timer going, starts one for that long. */
      add(ms) {
        if (state === 'running') {
          const left = clamp(endsAt - now() + ms);
          endsAt = now() + left;
          if (left > total) total = left;
          arm();
        } else if (state === 'paused') {
          remaining = clamp(remaining + ms);
          if (remaining > total) total = remaining;
        } else { api.start(ms); return; }
        changed();
      },
      pause() {
        if (state !== 'running') return;
        remaining = Math.max(0, endsAt - now());
        state = 'paused';
        disarm();
        changed();
      },
      resume() {
        if (state !== 'paused') return;
        endsAt = now() + remaining;
        state = 'running';
        arm();
        changed();
      },
      /** Stops the timer and hides it. */
      stop() {
        if (state === 'idle') return;
        state = 'idle';
        remaining = 0;
        round = 1; rounds = 1; switching = false;
        disarm();
        changed();
      },
      get boxSize() { return boxSize; },
      setBoxSize(size) {
        size = Math.max(0, Math.min(2, Math.round(Number(size) || 0)));
        if (size === boxSize) return;
        boxSize = size;
        changed();
      },
      get pcSound() { return pcSound; },
      /** A Class tools message {t: 'timer', cmd, seconds, repeats?, between?, pcSound?, boxSize?}, as the Windows app takes it. */
      handle(m) {
        if (!m || typeof m !== 'object') return;
        if (typeof m.pcSound === 'boolean') pcSound = m.pcSound;
        if (Number.isInteger(m.boxSize)) api.setBoxSize(m.boxSize);
        const ms = (Number(m.seconds) || 0) * 1000;
        switch (m.cmd) {
          case 'start': api.start(ms, m.repeats, (Number(m.between) || 0) * 1000); break;
          case 'next': api.next(); break;
          case 'repeats': api.setRepeats(m.repeats); break;
          case 'add': api.add(ms); break;
          case 'pause': api.pause(); break;
          case 'resume': api.resume(); break;
          case 'stop': api.stop(); break;
          default: break;
        }
      },
      /**
       * The message every screen gets. expired: only the one sent the moment time runs out (the iPad chimes on it);
       * roundOver: the same for a round's end, when it goes on by itself.
       */
      toMessage(expired = false, roundOver = false) {
        const s = api.snapshot();
        return { t: 'timer', state: s.state, remainingMs: s.remainingMs, totalMs: s.totalMs, expired: !!expired, boxSize,
          round: s.round, rounds: s.rounds, switching: s.switching, allMs: s.allMs, roundOver: !!roundOver };
      },
    };
    return api;
  }

  return { ClassTimer, MaxMs, MaxRepeats };
});
