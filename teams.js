// Teams of four (seats 1 to 4 around a table), made from the class list's home teams or on the fly: the same rules as
// the Windows app's Classroom/Teams.cs.
// Seats: 1 and 2 are shoulder partners, 3 and 4 are shoulder partners; 1 and 4 face each other, 2 and 3 face each other.
// PadLink stores no ability levels: the teacher's home teams are made heterogeneously (their own software and data),
// so the seat numbers already carry the mix, the same seat for the same level at every table.
// Odd numbers: one left over makes a team of 5, two make two teams of 3, three make a team of 3.
// A person is {name, homeTeam, homeSeat} (0 = none); a team is {no, members: [{name, seat}]}. randomInt(n) → 0..n-1.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.PadCore = root.PadCore || {}).Teams = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const Home = 'home', Mixed = 'mixed', SameSeat = 'seat', Random = 'random';

  /** Team sizes for this many students: fours, with the usual extras. Fewer than 4: one team. */
  function sizes(n) {
    if (n <= 0) return [];
    if (n <= 5) return n === 5 || n <= 3 ? [n] : [4];
    const list = Array(Math.floor(n / 4)).fill(4);
    const extra = n % 4;
    if (extra === 1) list[list.length - 1] = 5;
    else if (extra === 2) { list[list.length - 1] = 3; list.push(3); }
    else if (extra === 3) list.push(3);
    return list;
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
    function makeSameSeat(people) {
      const teams = [];
      const groups = new Map();
      for (const p of people) { const k = p.homeSeat >= 1 && p.homeSeat <= 5 ? p.homeSeat : 99; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
      for (const k of [...groups.keys()].sort((a, b) => a - b)) {
        const members = shuffled(groups.get(k));
        let at = 0;
        for (const size of sizes(members.length)) {
          const t = { no: teams.length + 1, members: [] };
          for (let i = 0; i < size; i++) t.members.push({ name: members[at++].name, seat: i + 1 });
          teams.push(t);
        }
      }
      return teams;
    }

    /** Random teams across the room, seats given fresh; apart keeps home tablemates apart. */
    function makeRandom(people, apart) {
      const sz = sizes(people.length);
      let best = null, bestScore = Infinity;
      for (let attempt = 0; attempt < (apart ? 300 : 1) && bestScore > 0; attempt++) {
        const order = shuffled(people);
        const teams = newTeams(sz);
        if (!apart) {
          let at = 0;
          teams.forEach((t, i) => { for (let k = 0; k < sz[i]; k++) t.members.push({ name: order[at++].name, seat: k + 1 }); });
          return teams;
        }
        const homes = new Map(teams.map((t) => [t, new Set()]));
        let score = 0;
        for (const p of order) {
          const room = teams.filter((t, i) => t.members.length < sz[i]);
          const fewest = Math.min(...room.map((t) => clash(homes.get(t), p)));
          const t = pick(room.filter((x) => clash(homes.get(x), p) === fewest));
          score += fewest;
          t.members.push({ name: p.name, seat: t.members.length + 1 });
          if (p.homeTeam > 0) homes.get(t).add(p.homeTeam);
        }
        if (score < bestScore) { bestScore = score; best = teams; }
      }
      return best || [];
    }

    /** Makes teams the chosen way. apart: keep students from the same home team apart (random). */
    function make(how, people, apart = false) {
      if (how === Home) return makeHome(people);
      if (how === Mixed) return makeMixed(people);
      if (how === SameSeat) return makeSameSeat(people);
      return makeRandom(people, apart);
    }

    return { make, addToSmallest };
  }

  return { Home, Mixed, SameSeat, Random, sizes, seatFor, shoulderOf, faceOf, Maker };
});
