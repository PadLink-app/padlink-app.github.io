// PadLink's class countdown timer in JavaScript, the same as the Windows app's Classroom/ClassTimer.cs: start, add time
// (which starts one when none is going), pause, resume, stop, and "done" when time runs out. It sends the same
// message the Windows app sends ({t: 'timer', state, remainingMs, totalMs, expired, boxSize}), so the Class tools panel,
// the board and the iPad show it unchanged.
// No browser or Node APIs here: the clock and the alarm are given to it, so the same code runs in the browser and in the
// tests (node --test 'tests/core/*.test.js').
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PadCore = root.PadCore || {}).Timer = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  const MaxMs = 10 * 3600 * 1000;
  const clamp = (ms) => (!(ms > 0) ? 0 : ms > MaxMs ? MaxMs : ms);

  /**
   * opts: now() → milliseconds (Date.now); setAlarm(fn, ms) → handle, clearAlarm(handle) (setTimeout/clearTimeout);
   * changed() when the teacher changes it; expired() once when time runs out.
   */
  function ClassTimer(opts) {
    const o = opts || {};
    const now = o.now || (() => Date.now());
    const setAlarm = o.setAlarm || ((fn, ms) => setTimeout(fn, ms));
    const clearAlarm = o.clearAlarm || ((h) => clearTimeout(h));
    let state = 'idle', endsAt = 0, remaining = 0, total = 0, doneAt = 0, alarm = null, boxSize = 1;
    let pcSound = true;

    const changed = () => { if (o.changed) o.changed(); };
    function disarm() { if (alarm != null) { clearAlarm(alarm); alarm = null; } }
    function arm() { disarm(); alarm = setAlarm(fire, Math.max(0, endsAt - now())); }
    function fire() {
      alarm = null;
      if (state !== 'running') return;
      if (endsAt - now() > 20) { arm(); return; } // time was added meanwhile
      state = 'done';
      remaining = 0;
      doneAt = now();
      if (o.expired) o.expired();
    }

    const api = {
      snapshot() {
        let left = state === 'running' ? endsAt - now() : remaining;
        if (left < 0) left = 0;
        return { state, remainingMs: Math.round(left), totalMs: Math.round(total), doneAt };
      },
      start(ms) {
        ms = clamp(ms);
        if (ms <= 0) return;
        total = ms; remaining = ms; endsAt = now() + ms; state = 'running';
        arm();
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
      /** A Class tools message {t: 'timer', cmd, seconds, pcSound?, boxSize?}, as the Windows app takes it. */
      handle(m) {
        if (!m || typeof m !== 'object') return;
        if (typeof m.pcSound === 'boolean') pcSound = m.pcSound;
        if (Number.isInteger(m.boxSize)) api.setBoxSize(m.boxSize);
        const ms = (Number(m.seconds) || 0) * 1000;
        switch (m.cmd) {
          case 'start': api.start(ms); break;
          case 'add': api.add(ms); break;
          case 'pause': api.pause(); break;
          case 'resume': api.resume(); break;
          case 'stop': api.stop(); break;
          default: break;
        }
      },
      /** The message every screen gets. expired: only the one sent the moment time runs out (the iPad chimes on it). */
      toMessage(expired = false) {
        const s = api.snapshot();
        return { t: 'timer', state: s.state, remainingMs: s.remainingMs, totalMs: s.totalMs, expired: !!expired, boxSize };
      },
    };
    return api;
  }

  return { ClassTimer, MaxMs };
});
