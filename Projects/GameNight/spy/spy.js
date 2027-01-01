/**
 * The rules of "مين الجاسوس" (Spyfall, made a little simpler for 3 or 4 players). Runs only on the TV. Seats and names come from ../draw/game.js.
 * Everyone but the spy knows the place. They question each other out loud. Once per round each player can accuse somebody: all the others must agree.
 * The spy can name the place at any time. Time is up: everybody points at somebody, more than half counts.
 * Points: spy 4 (right place, or an innocent is convicted) or 2 (not found); the others 1 each, 2 for the one who accused the spy.
 */
if (typeof module !== "undefined") globalThis.Game = require("../draw/game.js").Game;
class SpyGame extends Game {
  static NEED = 3; static T = { deal: 40000, play: 300000, accuse: 25000, final: 40000, reveal: 30000 }; static LOST = 45000;
  constructor(o) { super({ words: {}, ...o }); this.order = []; this.round = 0; this.recent = []; this.spies = []; this.no = 0; }
  maybeFinish() {}
  player(t) { return this.players.find((p) => p.token === t); }
  get inRound() { return this.order.map((t) => this.player(t)).filter(Boolean); }
  get spy() { return this.player(this.spyToken); }
  get running() { return ["deal", "play", "accuse", "final"].includes(this.phase); }
  go(phase, ms = SpyGame.T[phase]) { this.phase = phase; this.until = this.now() + ms; this.no++; this.onEvent(phase); return true; }
  rnd(n) { return Math.floor(this.random() * n); }

  start() {
    if (this.here.length < SpyGame.NEED) return false;
    this.players = this.here; for (const p of this.players) p.score = 0;
    this.round = 0; this.rounds = this.players.length; this.onEvent("start"); return this.nextRound();
  }
  nextRound() {
    if (this.round >= this.rounds || this.here.length < SpyGame.NEED) { this.until = 0; this.phase = "end"; this.no++; this.onEvent("end"); return true; }
    this.round++; this.order = this.here.map((p) => p.token); const [x, y] = this.spies.slice(-2), may = this.order.filter((t) => !(t === x && t === y)); // never three times in a row
    this.spyToken = may[this.rnd(may.length)]; this.spies.push(this.spyToken);
    const fresh = this.places.map((_, i) => i).filter((i) => !this.recent.includes(i)); this.place = fresh[this.rnd(fresh.length)]; this.recent.push(this.place); if (this.recent.length > 12) this.recent.shift();
    const roles = this.shuffle(this.places[this.place][2]); this.inRound.forEach((p, i) => { Object.assign(p, { role: roles[i % roles.length], ready: false, accused: false, vote: null, gained: 0 }); });
    for (const p of this.players) p.gained = 0;
    this.first = this.order[this.rnd(this.order.length)]; this.result = this.charge = null; return this.go("deal");
  }
  finish(why, extra = {}) {
    const good = ["caught", "wrongplace"].includes(why), s = this.spy;
    if (good) for (const p of this.inRound) { if (p !== s) p.gained = why === "caught" && p.token === extra.by ? 2 : 1; } else if (s && why !== "gone") s.gained = why === "time" ? 2 : 4;
    for (const p of this.players) p.score += p.gained;
    this.result = { why, good, ...extra }; return this.go("reveal");
  }

  act(peer, m) {
    const p = this.by(peer); if (!p || !m || typeof m !== "object") return false;
    if (["start", "quit"].includes(m.do)) return super.act(peer, m);
    if (m.do === "next" && this.phase === "reveal" && m.no === this.no) return this.nextRound();
    if (!this.order.includes(p.token) || m.no !== this.no) return false; // no: a tap meant for an older screen does nothing
    if (m.do === "ready" && this.phase === "deal" && !p.ready) { p.ready = true; return true; }
    if (m.do === "place" && this.phase === "play" && p === this.spy && Number.isInteger(m.n) && this.places[m.n]) return this.finish(m.n === this.place ? "rightplace" : "wrongplace", { said: m.n });
    const target = this.order[m.n];
    if (m.do === "accuse" && this.phase === "play" && !p.accused && target && target !== p.token) {
      p.accused = true; this.rest = this.left(); for (const q of this.inRound) q.vote = null; p.vote = true; this.charge = { by: p.token, who: target }; return this.go("accuse");
    }
    if (m.do === "vote" && this.phase === "accuse" && p.token !== this.charge.who && p.vote === null && typeof m.yes === "boolean") { p.vote = m.yes; return true; }
    if (m.do === "point" && this.phase === "final" && p.vote === null && target && target !== p.token) { p.vote = target; return true; }
    return false;
  }
  /** Who we still wait for; somebody who is away for long is not waited for. */
  get waiting() {
    const t = this.now(), list = this.inRound.filter((p) => p.here || t - p.goneAt < Game.WAIT);
    if (this.phase === "deal") return list.filter((p) => !p.ready);
    if (this.phase === "accuse") return list.filter((p) => p.vote === null && p.token !== this.charge.who);
    if (this.phase === "final") return list.filter((p) => p.vote === null);
    return [];
  }
  tick() {
    if (this.running && (!this.spy || (!this.spy.here && this.now() - this.spy.goneAt > SpyGame.LOST))) return this.finish("gone");
    const over = !this.left(), all = !this.waiting.length;
    if (this.phase === "deal" && (all || over)) return this.go("play");
    if (this.phase === "play" && over) { for (const p of this.inRound) p.vote = null; return this.go("final"); }
    if (this.phase === "accuse") {
      const { by, who } = this.charge, voters = this.inRound.filter((p) => p.token !== who);
      if (voters.some((p) => p.vote === false) || (over && voters.some((p) => p.vote === null && p.here))) { this.onEvent("refused"); return this.go("play", Math.max(15000, this.rest)); }
      if (all || over) return who === this.spyToken ? this.finish("caught", { by, who }) : this.finish("innocent", { by, who });
    }
    if (this.phase === "final" && (all || over)) {
      const votes = this.inRound.filter((p) => p.vote), who = this.order.find((t) => votes.filter((p) => p.vote === t).length * 2 > this.order.length);
      return !who ? this.finish("time") : who === this.spyToken ? this.finish("caught", { who }) : this.finish("innocent", { who });
    }
    if (this.phase === "reveal" && over) return this.nextRound();
    return false;
  }

  /** What this player's phone shows. The spy never gets the place, and nobody gets to know who the spy is. */
  view(p) {
    const v = { s: this.phase, left: this.left(), no: this.no, round: this.round, me: { avatar: p.avatar, color: p.color, name: p.name, score: p.score } }, who = (q) => q && { avatar: q.avatar, name: q.name };
    if (this.phase === "lobby") return { ...v, can: this.here.length >= SpyGame.NEED, need: SpyGame.NEED - this.here.length };
    if (this.phase === "end") return { ...v, can: this.here.length >= SpyGame.NEED, rank: this.ranking().findIndex((g) => g.includes(p)) + 1 };
    if (this.phase === "reveal") return { ...v, gained: p.gained, last: this.round >= this.rounds };
    if (!this.order.includes(p.token)) return { ...v, s: "watch" };
    const spy = p.token === this.spyToken; v.card = spy ? { spy: true } : { place: this.place, role: p.role };
    const others = this.order.map((t, n) => ({ n, ...who(this.player(t)), t })).filter((o) => o.t !== p.token).map(({ t, ...o }) => o);
    if (this.phase === "deal") v.ready = p.ready;
    if (this.phase === "play") Object.assign(v, { others, can: !p.accused });
    if (this.phase === "accuse") Object.assign(v, { by: who(this.player(this.charge.by)), who: who(this.player(this.charge.who)), you: this.charge.who === p.token, voted: p.vote !== null });
    if (this.phase === "final") Object.assign(v, { others, voted: p.vote !== null });
    return v;
  }
}
if (typeof module !== "undefined") module.exports = { SpyGame };
