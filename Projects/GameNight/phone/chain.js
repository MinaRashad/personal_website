/**
 * The rules of "التليفون الخربان" (broken telephone): write, draw, guess, and see what became of it. Runs only on the TV.
 * Seats, names, coming back and checking the ink come from the drawing game (../draw/game.js).
 * With N players there are N chains of N steps. In every step each player works on another chain.
 */
if (typeof module !== "undefined") globalThis.Game = require("../draw/game.js").Game;
class ChainGame extends Game {
  static MIN3 = 3; static TIME = { write: 60000, draw: 90000, guess: 60000, vote: 30000 }; static TEXT = 60;
  static SHOW = { text: 6000, draw: 9000, last: 9000 };
  constructor(o) { super({ words: {}, ...o }); this.chains = []; this.order = []; this.round = 0; }
  static kind(step) { return step === 0 ? "write" : step % 2 ? "draw" : "guess"; }
  get working() { return ["write", "draw", "guess"].includes(this.phase); }
  player(token) { return this.players.find((p) => p.token === token); }
  maybeFinish() {} // tick() does this
  cleanText(t) { return String(t ?? "").replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, ChainGame.TEXT); }
  idea() { const r = (a) => a[Math.floor(this.random() * a.length)]; return [r(this.ideas.who), r(this.ideas.what), r(this.ideas.where)].join(" "); }

  start() {
    if (this.here.length < ChainGame.MIN3) return false;
    this.players = this.here; this.order = this.players.map((p) => p.token); this.round++; this.step = -1; this.best = [];
    this.chains = this.order.map((t) => ({ owner: t, steps: [] }));
    this.onEvent("start"); return this.nextStep();
  }
  nextStep() {
    this.step++;
    if (this.step >= this.order.length) return this.album();
    this.phase = ChainGame.kind(this.step); this.until = this.now() + ChainGame.TIME[this.phase];
    for (const p of this.players) { p.done = false; p.work = { text: "", strokes: [], size: 0, firstInk: 0, now: this.now, onEvent() {} }; if (this.step === 0) p.ideas = Array.from({ length: 8 }, () => this.idea()); }
    this.onEvent("step", this.phase); return true;
  }
  /** The chain this player works on now. */
  chainOf(p) { const i = this.order.indexOf(p.token), n = this.order.length; return i < 0 ? null : this.chains[(i - this.step + n * n) % n]; }
  finishStep() {
    for (const t of this.order) {
      const p = this.player(t), c = this.chainOf({ token: t }), w = p?.work || { text: "", strokes: [] };
      if (this.phase === "draw") c.steps.push({ kind: "draw", by: t, strokes: w.strokes });
      else c.steps.push({ kind: "text", by: t, text: w.text || (this.phase === "write" ? this.idea() : "معرفش 🤷") });
    }
    return this.nextStep();
  }
  album() { this.phase = "album"; this.at = { c: 0, i: 0 }; this.showTime(); this.onEvent("album", this.item); return true; }
  get item() { return this.chains[this.at.c].steps[this.at.i]; }
  get lastItem() { return this.at.i === this.chains[this.at.c].steps.length - 1; }
  showTime() { this.until = this.now() + ChainGame.SHOW[this.item.kind] + (this.lastItem ? ChainGame.SHOW.last - 6000 : 0); }
  turnPage() {
    if (!this.lastItem) this.at.i++; else if (this.at.c < this.chains.length - 1) this.at = { c: this.at.c + 1, i: 0 }; else return this.startVote();
    this.showTime(); this.onEvent("album", this.item); return true;
  }
  startVote() {
    this.drawings = this.chains.flatMap((c) => c.steps.map((s, i) => ({ ...s, meant: c.steps[i - 1]?.text, votes: 0 }))).filter((s) => s.kind === "draw" && s.strokes.length);
    for (const p of this.players) p.done = false;
    if (new Set(this.drawings.map((d) => d.by)).size < 2) return this.end();
    this.phase = "vote"; this.until = this.now() + ChainGame.TIME.vote; this.onEvent("vote"); return true;
  }
  end() {
    const top = Math.max(1, ...this.drawings.map((d) => d.votes)); this.best = this.drawings.filter((d) => d.votes === top);
    this.phase = "end"; this.until = 0; this.onEvent("end"); return true;
  }

  act(peer, m) {
    const p = this.by(peer); if (!p || !m || typeof m !== "object") return false;
    if (["start", "quit"].includes(m.do)) return super.act(peer, m);
    const mine = this.order.includes(p.token);
    if (m.do === "next" && this.phase === "album" && m.at === this.at.c + "-" + this.at.i) return this.turnPage();
    if (!mine || p.done) return false;
    if (m.do === "vote" && this.phase === "vote" && Number.isInteger(m.n) && this.drawings[m.n] && this.drawings[m.n].by !== p.token) { this.drawings[m.n].votes++; p.done = true; this.onEvent("voted"); return true; }
    if (!this.working || m.turn !== this.turnId) return false; // too late: that step is over
    if (m.do === "text" && this.phase !== "draw") { p.work.text = this.cleanText(m.t); if (m.done && p.work.text) { p.done = true; this.onEvent("done", p); } return !!p.done; }
    if (m.do === "ink" && this.phase === "draw") { Game.prototype.ink.call(p.work, m); return false; }
    if (m.do === "done" && this.phase === "draw" && p.work.strokes.length) { p.done = true; this.onEvent("done", p); return true; }
    return false;
  }
  get turnId() { return this.round + "-" + this.step; }
  /** Who we still wait for: not done, and not away for long. */
  get waiting() { const t = this.now(); return this.players.filter((p) => this.order.includes(p.token) && !p.done && (p.here || t - p.goneAt < Game.WAIT)); }
  tick() {
    if (this.working && (!this.waiting.length || !this.left())) return this.finishStep();
    if (this.phase === "album" && !this.left()) return this.turnPage();
    if (this.phase === "vote" && (!this.waiting.length || !this.left())) return this.end();
    return false;
  }

  /** What this player's phone shows. full: with the drawings, which are only sent once per step. */
  view(p, full = true) {
    const v = { s: this.phase, left: this.left(), me: { avatar: p.avatar, color: p.color, name: p.name }, turn: this.turnId, done: !!p.done }, mine = this.order.includes(p.token);
    if (this.phase === "lobby") return { ...v, can: this.here.length >= ChainGame.MIN3, need: ChainGame.MIN3 - this.here.length };
    if (this.phase === "album") return { ...v, at: this.at.c + "-" + this.at.i };
    if (this.phase === "end") return { ...v, can: this.here.length >= ChainGame.MIN3, won: this.best.some((d) => d.by === p.token) };
    if (!mine) return { ...v, s: "watch" };
    if (p.done) return { ...v, wait: this.waiting.map((x) => x.avatar) };
    if (this.phase === "vote") return full ? { ...v, drawings: this.drawings.map((d, n) => ({ n, strokes: d.strokes, by: d.by })).filter((d) => d.by !== p.token).map(({ n, strokes }) => ({ n, strokes })) } : v;
    const prev = this.chainOf(p).steps[this.step - 1];
    if (this.phase === "write") return { ...v, ideas: p.ideas, text: p.work.text };
    if (this.phase === "draw") return { ...v, word: prev.text, ...(full ? { strokes: p.work.strokes } : {}) };
    return { ...v, text: p.work.text, ...(full ? { strokes: prev.strokes } : {}) };
  }
}
if (typeof module !== "undefined") module.exports = { ChainGame };
