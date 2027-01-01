/**
 * The rules of the drawing game. Runs only on the TV. Knows nothing about screens or networks:
 * the TV calls join/leave/act/tick, and view(player) says what that player's phone should show.
 */
class Game {
  static AVATARS = ["🐱", "🦁", "🐼", "🐸", "🦊", "🐵", "🐨", "🐰", "🦄", "🐧", "🐙", "🦋"];
  static COLORS = ["#ff5d5d", "#4db4ff", "#ffc93c", "#5fd068"];
  static PICK = 15000; static DRAW = 80000; static REVEAL = 7000; static WAIT = 12000; static LOCK = 3000;
  static OPTIONS = 8; static MAX = 4; static MIN = 2; static MAX_POINTS = 60000; // numbers in one drawing

  constructor({ words, now = Date.now, random = Math.random, onEvent = () => {} }) {
    Object.assign(this, { words, now, random, onEvent });
    this.players = []; this.phase = "lobby"; this.used = new Set(); this.strokes = []; this.until = 0;
  }
  by(peer) { return this.players.find((p) => p.peer === peer); }
  get here() { return this.players.filter((p) => p.here); }
  get drawer() { return this.players.find((p) => p.token === this.drawerToken); }
  left() { return Math.max(0, this.until - this.now()); }

  /** A phone says hello. A known token gets its old seat back. Returns a reason when there is no place. */
  join(peer, { token, avatar, name }) {
    if (typeof token !== "string" || !/^[0-9a-f]{16,64}$/.test(token)) return "bad";
    let p = this.players.find((x) => x.token === token);
    if (!p) {
      if (!Game.AVATARS.includes(avatar)) return "choose";
      if (this.players.some((x) => x.avatar === avatar)) return "taken";
      // someone who is gone can be replaced in the lobby
      if (this.players.length >= Game.MAX && this.phase === "lobby") this.players = this.players.filter((x) => x.here);
      if (this.players.length >= Game.MAX) return "full";
      const color = Game.COLORS.find((c) => !this.players.some((x) => x.color === c));
      p = { token, avatar, color, score: 0, turns: 0, gained: 0 };
      p.name = Game.cleanName(name);
      this.players.push(p);
    }
    p.peer = peer; p.here = true; p.goneAt = 0;
    this.onEvent("join", p);
    return null;
  }
  static cleanName(n) { return String(n ?? "").replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069<>]/g, "").trim().slice(0, 12); }
  leave(peer) {
    const p = this.by(peer);
    if (!p || !p.here) return;
    p.here = false; p.goneAt = this.now();
    if (this.phase === "draw") this.maybeFinish();
  }

  act(peer, m) {
    const p = this.by(peer);
    if (!p || !m || typeof m !== "object") return false;
    if (m.do === "start" && (this.phase === "lobby" || this.phase === "end")) return this.start();
    if (m.do === "quit" && this.phase === "lobby") { this.players = this.players.filter((x) => x !== p); return true; }
    if (m.do === "pick" && this.phase === "pick" && p === this.drawer && this.choices[m.n]) return this.begin(this.choices[m.n]);
    if (m.do === "guess" && this.phase === "draw" && p !== this.drawer) return this.guess(p, m.n);
    if (m.do === "ink" && this.phase === "draw" && p === this.drawer) return this.ink(m);
    return false;
  }

  start() {
    if (this.here.length < Game.MIN) return false;
    this.players = this.here;
    for (const p of this.players) { p.score = 0; p.turns = 0; p.gained = 0; }
    this.rounds = this.players.length === 2 ? 3 : 2;
    this.drawerToken = null; this.turn = 0;
    this.onEvent("start");
    return this.next();
  }
  /** The next drawer: whoever had the fewest turns, in seat order. Players who are away are passed over. */
  next() {
    const todo = this.here.filter((p) => p.turns < this.rounds).sort((a, b) => a.turns - b.turns);
    if (this.here.length < Game.MIN) { this.phase = "wait"; this.until = this.now() + 120000; return true; }
    if (!todo.length) { this.phase = "end"; this.until = 0; this.onEvent("end"); return true; }
    const d = todo[0]; this.drawerToken = d.token; d.turns++; this.turn++;
    this.strokes = []; this.size = 0; this.word = null; this.choices = this.pickWords(3);
    for (const p of this.players) { p.gained = 0; p.done = false; p.wrong = []; p.lock = 0; }
    this.phase = "pick"; this.until = this.now() + Game.PICK;
    this.onEvent("turn", d);
    return true;
  }
  get total() { return this.players.reduce((n, p) => n + Math.max(p.turns, p.here ? this.rounds : p.turns), 0); }
  shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  pickWords(n) {
    const out = [];
    for (const g of this.shuffle(Object.keys(this.words))) { // each from another group
      const w = this.shuffle(this.words[g].filter((x) => !this.used.has(x)))[0];
      if (w && out.length < n) out.push(w);
    }
    if (out.length < n) { this.used.clear(); return this.pickWords(n); }
    return out;
  }
  begin(word) {
    this.word = word; this.used.add(word);
    const group = Object.values(this.words).find((g) => g.includes(word));
    const near = this.shuffle(group.filter((w) => w !== word)).slice(0, 4);
    const far = this.shuffle(Object.values(this.words).flat().filter((w) => w !== word && !group.includes(w)));
    this.options = this.shuffle([word, ...new Set([...near, ...far])].slice(0, Game.OPTIONS));
    this.phase = "draw"; this.until = this.now() + Game.DRAW; this.firstInk = 0;
    this.onEvent("draw");
    return true;
  }
  guess(p, n) {
    if (p.done || !this.firstInk || !Number.isInteger(n) || !this.options[n] || p.wrong.includes(n) || this.now() < p.lock) return false;
    if (this.options[n] !== this.word) {
      p.wrong.push(n); p.lock = this.now() + Game.LOCK; this.onEvent("wrong", p);
      if (p.wrong.length >= 4) { p.done = true; p.out = true; this.maybeFinish(); } // four tries
      return true;
    }
    p.done = true; p.out = false;
    p.gained = Math.max(20, Math.round(40 + 60 * this.left() / Game.DRAW) - 10 * p.wrong.length);
    this.onEvent("right", p);
    this.maybeFinish();
    return true;
  }
  maybeFinish() {
    const g = this.here.filter((p) => p !== this.drawer);
    if (this.phase === "draw" && g.length && g.every((p) => p.done)) this.reveal();
  }
  reveal() {
    const got = this.players.filter((p) => p !== this.drawer && p.gained > 0), d = this.drawer;
    const asked = Math.max(1, this.players.filter((p) => p !== d && (p.here || p.gained)).length);
    if (d) d.gained = Math.round(got.reduce((n, p) => n + p.gained, 0) / asked); // a good drawing is worth as much as a good guess
    for (const p of this.players) p.score += p.gained;
    this.phase = "reveal"; this.until = this.now() + Game.REVEAL;
    this.onEvent("reveal", got.length);
  }
  /** Drawing. Coordinates are 0 to 1000. Everything is checked, because a phone can send anything. */
  ink(m) {
    const ok = (v) => Number.isInteger(v) && v >= 0 && v <= 1000;
    if (m.k === "clear") { this.strokes = []; this.size = 0; return true; }
    if (m.k === "undo") { const s = this.strokes.pop(); if (s) this.size -= s.p.length; return true; }
    if (!Array.isArray(m.p) || m.p.length % 2 || m.p.length > 600 || !m.p.every(ok) || this.size + m.p.length > Game.MAX_POINTS) return false;
    if (m.k === "down") {
      if (!m.p.length || !Number.isInteger(m.c) || m.c < 0 || m.c > 7 || ![0, 1, 2].includes(m.w)) return false;
      this.strokes.push({ c: m.c, w: m.w, p: m.p.slice() });
      if (!this.firstInk) { this.firstInk = this.now(); this.size += m.p.length; this.onEvent("ink"); return true; }
    } else if (m.k === "move" && this.strokes.length) this.strokes[this.strokes.length - 1].p.push(...m.p);
    else return false;
    this.size += m.p.length;
    return true;
  }

  /** Call a few times a second. Returns true when something changed. */
  tick() {
    const t = this.now(), d = this.drawer;
    if (this.phase === "wait") {
      if (this.here.length >= Game.MIN) return this.next();
      if (!this.left()) { this.phase = "lobby"; return true; }
      return false;
    }
    if (["pick", "draw"].includes(this.phase)) {
      if (!d || (!d.here && t - d.goneAt > Game.WAIT)) { // the drawer is gone: on to the next, and they keep their turn
        if (d) d.turns--;
        return this.next();
      }
      if (this.here.length < Game.MIN && this.players.every((p) => p.here || t - p.goneAt > Game.WAIT)) { if (d) d.turns--; return this.next(); }
    }
    if (!["pick", "draw", "reveal"].includes(this.phase) || this.left()) return false;
    if (this.phase === "pick") return this.begin(this.choices[0]);
    if (this.phase === "draw") { this.reveal(); return true; }
    return this.next();
  }

  /** What this player's phone shows. Never contains the answer for someone who has to guess. */
  view(p) {
    const v = { s: this.phase, left: this.left(), me: p && { avatar: p.avatar, color: p.color, name: p.name, score: p.score }, n: this.here.length };
    if (this.phase === "lobby") v.can = this.here.length >= Game.MIN;
    const d = this.drawer;
    if (d && p !== d && ["pick", "draw"].includes(this.phase)) v.drawer = { avatar: d.avatar, name: d.name };
    if (this.phase === "pick") { if (p === d) { v.s = "choose"; v.words = this.choices; } }
    if (this.phase === "draw") {
      if (p === d) { v.s = "draw"; v.word = this.word; v.turn = this.turn; }
      else Object.assign(v, { s: "guess", turn: this.turn, open: !!this.firstInk, options: this.options, wrong: p.wrong, lock: Math.max(0, p.lock - this.now()), done: p.done, out: !!p.out, gained: p.gained });
    }
    if (this.phase === "reveal") Object.assign(v, { word: this.word, gained: p.gained });
    if (this.phase === "end") v.rank = this.ranking().findIndex((g) => g.includes(p)) + 1;
    return v;
  }
  /** Groups of players with the same score, best first. */
  ranking() {
    const s = [...new Set(this.players.map((p) => p.score))].sort((a, b) => b - a);
    return s.map((x) => this.players.filter((p) => p.score === x));
  }
}
if (typeof module !== "undefined") module.exports = { Game };
