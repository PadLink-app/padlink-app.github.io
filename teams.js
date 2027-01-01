// Teams of four (seats 1 to 4 around a table), made from the class list's home teams or on the fly: the same rules as
// the Windows app's Classroom/Teams.cs.
// Seats: 1 and 2 are shoulder partners, 3 and 4 are shoulder partners; 1 and 4 face each other, 2 and 3 face each other.
// PadLink stores no ability levels: the teacher's home teams are made heterogeneously (their own software and data),
// so the seat numbers already carry the mix, the same seat for the same level at every table.
// Odd numbers: one left over makes a team of 5, two make two teams of 3, three make a team of 3.
// The teacher can also choose teams of 2, 3 or 5 (fours unless they do), with the same idea for what's left over: one
// joins a team, more make teams one smaller. Seats 1 to 4 are a table of four's, so in other sizes seats are given
// fresh, and Mixed keeps both home tablemates and the same seat numbers apart where it can.
// A person is {name, homeTeam, homeSeat} (0 = none); a team is {no, members: [{name, seat}]}. randomInt(n) → 0..n-1.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.PadCore = root.PadCore || {}).Teams = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const Home = 'home', Mixed = 'mixed', SameSeat = 'seat', Random = 'random';

  /** Team sizes for this many students: teams of size (2 to 5, fours if not said), with the usual extras. Too few for
   *  two teams: one team. */
  function sizes(n, size = 4) {
    if (n <= 0) return [];
    if (n <= size + 1) return [n];
    const extra = n % size;
    if (extra < 2) { // even, or one left over: they join the last team
      const list = Array(Math.floor(n / size)).fill(size);
      list[list.length - 1] += extra;
      return list;
    }
    const k = Math.ceil(n / size), base = Math.floor(n / k), more = n % k; // two or more: a team more, some one smaller
    return Array.from({ length: k }, (_, i) => base + (i < more ? 1 : 0));
  }

  /** A seat at this team: the one wanted if free, otherwise the first free one (1 to 4, then 5 and on). */
  function seatFor(team, wanted) {
    if (wanted >= 1 && team.members.every((m) => m.seat !== wanted)) return wanted;
    for (let s = 1; ; s++) if (team.members.every((m) => m.seat !== s)) return s;
  }
  const shoulderOf = (seat) => ({ 1: 2, 2: 1, 3: 4, 4: 3 })[seat] || 0;
  const faceOf = (seat) => ({ 1: 4, 4: 1, 2: 3, 3: 2 })[seat] || 0;
  const bySeat = (a, b) => a.seat - b.seat;

  function Maker(randomInt) {
    const shuffled = (items) => {
      const list = [...items];
      for (let i = list.length - 1; i > 0; i--) { const j = randomInt(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
      return list;
    };
    const pick = (items) => items[randomInt(items.length)];
    const clash = (homes, p) => (p.homeTeam > 0 && homes.has(p.homeTeam) ? 1 : 0);
    const newTeams = (sz) => sz.map((_, i) => ({ no: i + 1, members: [] }));

    /** Adds a student (a late joiner, or one without a home team) to the smallest team (or their home team), next free seat. */
    function addToSmallest(teams, name, homeTeam = 0, homeSeat = 0) {
      if (!teams.length) return null;
      const home = homeTeam > 0 ? teams.find((t) => t.no === homeTeam) : null;
      const t = home || teams.reduce((a, b) => (b.members.length < a.members.length ? b : a));
      t.members.push({ name, seat: seatFor(t, homeSeat) });
      return t;
    }

    /** Home teams, seats as in the class list. Students without a home team fill the smallest teams. */
    function makeHome(people) {
      const nos = [...new Set(people.filter((p) => p.homeTeam > 0).map((p) => p.homeTeam))].sort((a, b) => a - b);
      const teams = nos.map((no) => ({ no, members: [] }));
      for (const t of teams) {
        const mine = people.filter((p) => p.homeTeam === t.no).sort((a, b) => (a.homeSeat || 99) - (b.homeSeat || 99));
        for (const p of mine) t.members.push({ name: p.name, seat: seatFor(t, p.homeSeat) });
      }
      const loose = shuffled(people.filter((p) => !(p.homeTeam > 0)));
      if (!teams.length) return makeRandom(loose, false);
      for (const p of loose) addToSmallest(teams, p.name);
      return teams;
    }

    /** Mixed teams that keep everyone's seat: one seat 1, 2, 3 and 4 each, from different home teams where possible. */
    function makeMixed(people) {
      const sz = sizes(people.length);
      let best = null, bestScore = Infinity;
      for (let attempt = 0; attempt < 300 && bestScore > 0; attempt++) {
        const teams = newTeams(sz);
        const homeOf = new Map(teams.map((t) => [t, new Set()]));
        let score = 0;
        const groups = new Map();
        for (const p of people) { const k = p.homeSeat >= 1 && p.homeSeat <= 4 ? p.homeSeat : 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
        const leftover = [];
        for (const k of [...groups.keys()].sort((a, b) => (a || 9) - (b || 9))) {
          for (const p of shuffled(groups.get(k))) {
            if (k === 0) { leftover.push(p); continue; }
            const open = teams.filter((t, i) => t.members.length < sz[i] && t.members.every((m) => m.seat !== p.homeSeat));
            if (!open.length) { leftover.push(p); continue; }
            const fewest = Math.min(...open.map((t) => clash(homeOf.get(t), p)));
            const t = pick(open.filter((x) => clash(homeOf.get(x), p) === fewest));
            score += fewest * 10;
            t.members.push({ name: p.name, seat: p.homeSeat });
            if (p.homeTeam > 0) homeOf.get(t).add(p.homeTeam);
          }
        }
        for (const p of leftover) { // anyone left: the teams with room, the next free seat
          const room = teams.filter((t, i) => t.members.length < sz[i]);
          let t;
          if (room.length) { const least = Math.min(...room.map((r) => r.members.length)); t = pick(room.filter((x) => x.members.length === least)); }
          else t = teams.reduce((a, b) => (b.members.length < a.members.length ? b : a));
          score += 1 + clash(homeOf.get(t), p) * 10;
          t.members.push({ name: p.name, seat: seatFor(t, p.homeSeat) });
          if (p.homeTeam > 0) homeOf.get(t).add(p.homeTeam);
        }
        if (score < bestScore) { bestScore = score; best = teams; }
      }
      for (const t of best) t.members.sort(bySeat);
      return best;
    }

    /** Same-seat teams: all the seat 1s together, all the 2s, and so on, seats given fresh. */
    function makeSameSeat(people, size) {
      const teams = [];
      const groups = new Map();
      for (const p of people) { const k = p.homeSeat >= 1 && p.homeSeat <= 5 ? p.homeSeat : 99; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
      for (const k of [...groups.keys()].sort((a, b) => a - b)) {
        const members = shuffled(groups.get(k));
        let at = 0;
        for (const of of sizes(members.length, size)) {
          const t = { no: teams.length + 1, members: [] };
          for (let i = 0; i < of; i++) t.members.push({ name: members[at++].name, seat: i + 1 });
          teams.push(t);
        }
      }
      return teams;
    }

    /** Random teams across the room, seats given fresh; apart keeps home tablemates apart (levels: the same home seat
     *  number too, where it can). */
    function makeRandom(people, apart, size, levels = false) {
      const sz = sizes(people.length, size);
      const seatClash = (seats, p) => (levels && p.homeSeat > 0 && seats.has(p.homeSeat) ? 0.1 : 0);
      let best = null, bestScore = Infinity;
      for (let attempt = 0; attempt < (apart ? 300 : 1) && bestScore > 0; attempt++) {
        const order = shuffled(people);
        const teams = newTeams(sz);
        if (!apart) {
          let at = 0;
          teams.forEach((t, i) => { for (let k = 0; k < sz[i]; k++) t.members.push({ name: order[at++].name, seat: k + 1 }); });
          return teams;
        }
        const homes = new Map(teams.map((t) => [t, new Set()])), seats = new Map(teams.map((t) => [t, new Set()]));
        let score = 0;
        for (const p of order) {
          const cost = (t) => clash(homes.get(t), p) + seatClash(seats.get(t), p);
          const room = teams.filter((t, i) => t.members.length < sz[i]);
          const fewest = Math.min(...room.map(cost));
          const t = pick(room.filter((x) => cost(x) === fewest));
          score += fewest;
          t.members.push({ name: p.name, seat: t.members.length + 1 });
          if (p.homeTeam > 0) homes.get(t).add(p.homeTeam);
          seats.get(t).add(p.homeSeat);
        }
        if (score < bestScore) { bestScore = score; best = teams; }
      }
      return best || [];
    }

    /** Makes teams the chosen way. apart: keep students from the same home team apart (random). size: 2 to 5 on each
     *  (home teams are as the class list has them, whatever the size). */
    function make(how, people, apart = false, size = 4) {
      if (how === Home) return makeHome(people);
      if (how === Mixed) return size === 4 ? makeMixed(people) : makeRandom(people, true, size, true);
      if (how === SameSeat) return makeSameSeat(people, size);
      return makeRandom(people, apart, size);
    }

    return { make, addToSmallest };
  }

  return { Home, Mixed, SameSeat, Random, sizes, seatFor, shoulderOf, faceOf, Maker };
});
