/**
 * Races between players who are connected with multiplayer/room.js. The text never ends and the fire gets
 * faster and faster. The last player who has not burned wins. There is no server, so they agree like this:
 *
 * 1. Everyone says that they are ready.
 * 2. Commit-reveal chooses the order of the texts: everyone locks in a random number, and only then shows it.
 *    Whoever shows it last knows the order first, so there are only 3 seconds to show it.
 * 3. Everyone confirms the order. If someone's time ran out, they cancel instead, and everyone goes back to 2.
 *    So a race never starts for only some of the players.
 * 4. Everyone counts down, races, and measures their own time. No shared clock is needed.
 *
 * The winner has to stay alive for longer than everyone else did, on their own clock. Messages can be late,
 * so being the last one that others heard of is not enough. This way there is always exactly one winner.
 *
 * Players can lie about their own time. Nothing here can prove it, so fast players only get a funny rank.
 */
class Match {
  static REVEAL_LIMIT = 3000;
  static COUNTDOWN = 3000;
  static MAX_TRIES = 5;
  /** The fire gains 1 word per minute every 2 seconds. */
  static FASTER = 0.5;
  /** Nobody types this much before the fire arrives. It protects against nonsense from other players. */
  static MAX_LETTERS = 50000;
  /** Two standard deviations above the average typing speed: 51.6 + 2 * 20.2 */
  static BOT_WPM = 92;

  /**
   * @param {Room} room A room that has started
   * @param {{id: string, category: string, text: string}[]} passages
   * @param {{category?: string, fireWpm?: number, capitals?: boolean, punctuation?: boolean}} options The same for everyone
   * @param {{onChange?: () => void, onCanceled?: (reason: string) => void, onCountdown?: () => void}} [events]
   */
  constructor(room, passages, { category = "all", fireWpm = 0, capitals = false, punctuation = false } = {}, events = {}) {
    this.room = room;
    this.capitals = capitals === true;
    this.punctuation = punctuation === true;
    const usable = TypingRace.prepare(passages, this);
    this.passages = usable.filter((p) => category === "all" || p.category === category);
    if (!this.passages.length) this.passages = usable;
    this.fireWpm = Number.isFinite(fireWpm) ? Math.min(300, Math.max(0, fireWpm)) : 0;
    this.events = events;
    this.number = 0;           // of the current race
    this.order = [];           // the texts of this race, the same for everyone
    this.stream = "";          // the part of the endless text that was needed until now
    this.texts = [];           // the texts in the stream: { passage, end }
    this.startedAt = null;     // on this computer's clock
    this.runners = new Map();  // player id -> { name, isMe, letters, ms, accuracy, done, left }
    this.readyFor = {};        // player id -> number of the race they are ready for
    this.agreed = new Map();   // "player|try" -> hash of the order
    this.canceled = new Map(); // try -> reason
    this.preparing = false;

    room.onMessage("ready", ({ race }, player) => {
      if (!Number.isInteger(race)) return;
      this.readyFor[player.id] = Math.max(race, this.readyFor[player.id] ?? 0);
      this.changed();
    });
    room.onMessage("agreed", ({ key, order }, player) => { this.agreed.set(`${player.id}|${key}`, order); });
    room.onMessage("cancel", ({ key }, player) => this.cancel(key, `${player.name} canceled the round.`));
    room.onMessage("progress", ({ race, letters }, player) => {
      const runner = this.runners.get(player.id);
      if (race !== this.number || !runner || runner.done) return;
      runner.letters = this.cleanLetters(letters);
      this.changed();
    });
    room.onMessage("finish", ({ race, letters, ms, accuracy }, player) => {
      if (race === this.number) this.finishRunner(player.id, letters, ms, accuracy);
    });
    room.on("leave", (player) => {
      const runner = this.runners.get(player.id);
      if (runner && !runner.done) runner.done = runner.left = true;
      this.changed();
    });
  }

  changed() { this.events.onChange?.(); }

  /** Players we are waiting for before the next race. */
  get waitingFor() {
    return this.room.players.filter((p) => (this.readyFor[p.id] ?? 0) <= this.number);
  }

  /**
   * Say that you are ready, agree on the texts with everyone and count down.
   * @returns {Promise<boolean>} true at the moment when the race starts
   */
  async next() {
    if (this.preparing) return false;
    this.preparing = true;
    try {
      const race = this.number + 1, { room } = this;
      this.readyFor[room.id] = race;
      room.send("ready", { race });
      this.changed();
      await room.until(() => { this.needOthers(); return !this.waitingFor.length; });

      for (let i = 1; i <= Match.MAX_TRIES; i++) {
        if (await this.tryToStart(race, `${race}:${i}`)) return true;
        this.needOthers();
        this.events.onCanceled?.(this.canceled.get(`${race}:${i}`));
      }
      throw new Error("The connection is too slow to agree on a text.");
    } finally { this.preparing = false; }
  }

  async tryToStart(race, key) {
    const { room } = this, stopped = () => this.canceled.has(key);
    // Everyone has to call fairRandom once in every try, even if it was already canceled
    let random;
    try { random = await room.fairRandom({ timeout: Match.REVEAL_LIMIT, stopped }); }
    catch (error) {
      if (room.closed) throw error;
      this.cancel(key, error.message);
      return false;
    }
    if (stopped()) return false;
    const order = Match.shuffle(this.passages, random);
    const hash = await Room.sha256(JSON.stringify([this.fireWpm, order.map((p) => p.text)]));
    if (stopped()) return false;
    this.agreed.set(`${room.id}|${key}`, hash);
    room.send("agreed", { key, order: hash });
    await room.until(() => stopped() || room.players.every((p) => this.agreed.has(`${p.id}|${key}`)));
    if (stopped()) return false;
    if (room.players.some((p) => this.agreed.get(`${p.id}|${key}`) !== hash)) {
      throw new Error("You have different versions of the game. Everyone should refresh the page.");
    }

    this.number = race;
    this.order = order;
    this.stream = "";
    this.texts = [];
    this.startedAt = null;
    this.runners = new Map(room.players.map((p) => [p.id, { name: p.name, isMe: p.isMe, letters: 0, ms: null, accuracy: null, done: false, left: false }]));
    this.events.onCountdown?.();
    const start = performance.now() + Match.COUNTDOWN;
    await room.until(() => stopped() || performance.now() >= start);
    if (stopped()) { this.number = race - 1; return false; }
    this.startedAt = performance.now();
    return true;
  }

  needOthers() {
    if (this.room.players.length < 2) throw new Error("Everyone else left.");
  }

  /** Tell everyone, also when the news came from someone else: that player may be gone before all heard it. */
  cancel(key, reason) {
    if (typeof key !== "string" || key.length > 20 || this.canceled.has(key)) return;
    this.canceled.set(key, reason);
    this.room.send("cancel", { key });
  }

  static shuffle(list, random) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /** The endless text, at least this long. */
  textUntil(length) {
    while (this.stream.length < length) {
      const passage = this.order[this.texts.length % this.order.length];
      this.stream += (this.stream ? " " : "") + passage.text;
      this.texts.push({ passage, end: this.stream.length });
    }
    return this.stream;
  }

  /* ---------- During the race ---------- */

  cleanLetters(letters) {
    return Number.isInteger(letters) ? Math.min(Match.MAX_LETTERS, Math.max(0, letters)) : 0;
  }

  /** Call this often with the number of right letters. It only sends something new. */
  progress(letters) {
    const me = this.runners.get(this.room.id);
    if (!me || me.done || me.letters === letters) return;
    me.letters = letters;
    this.room.send("progress", { race: this.number, letters });
  }

  /** This player burned, or won. `ms` is how long they survived on their own clock. */
  finish(letters, ms, accuracy) {
    if (this.runners.get(this.room.id)?.done !== false) return;
    this.finishRunner(this.room.id, letters, ms, accuracy);
    this.room.send("finish", { race: this.number, letters, ms, accuracy });
  }

  finishRunner(id, letters, ms, accuracy) {
    const runner = this.runners.get(id);
    if (!runner || runner.done) return;
    runner.letters = this.cleanLetters(letters);
    // Nobody can survive for longer than the race has lasted. Clocks and messages get a few seconds.
    runner.ms = Number.isFinite(ms) ? Math.min(Math.max(1, ms), performance.now() - this.startedAt + 5000) : 1;
    runner.accuracy = Number.isFinite(accuracy) ? Math.round(Math.min(100, Math.max(0, accuracy))) : 0;
    runner.done = true;
    this.changed();
  }

  /** Everyone else is gone, and you survived for longer than all of them. */
  hasWon(now = performance.now()) {
    if (this.startedAt === null || this.runners.get(this.room.id)?.done !== false) return false;
    return [...this.runners.values()].every((r) => r.isMe || r.left || (r.done && r.ms < now - this.startedAt));
  }

  /** How many letters the fire has burned for this player. */
  fire(runner, now = performance.now()) {
    const ms = runner.done ? runner.ms ?? 0 : this.startedAt === null ? 0 : now - this.startedAt;
    return Math.min(runner.letters, Math.floor(TypingRace.fireAt(ms, { fireWpm: this.fireWpm, faster: Match.FASTER })));
  }

  wpm(runner, now = performance.now()) {
    const ms = runner.done ? runner.ms : this.startedAt === null ? null : now - this.startedAt;
    return ms ? Math.round(runner.letters / 5 / (Math.max(ms, 1000) / 60000)) : 0;
  }

  /** The first seconds say nothing about the speed. */
  isBot(runner, now = performance.now()) {
    const ms = runner.done ? runner.ms : this.startedAt === null ? 0 : now - this.startedAt;
    return ms >= 1000 && (runner.done || ms > 5000) && this.wpm(runner, now) > Match.BOT_WPM;
  }

  get isOver() { return this.runners.size > 0 && [...this.runners.values()].every((r) => r.done); }

  /** Whoever survived for longest is first. The order is the same for everyone, so there is one winner. */
  standings() {
    const group = (r) => (r.left ? 2 : r.done ? 1 : 0);
    return [...this.runners.values()].sort((a, b) => group(a) - group(b) || (b.ms ?? 0) - (a.ms ?? 0) || b.letters - a.letters);
  }
}

if (typeof module !== "undefined") {
  globalThis.TypingRace ??= require("./race.js");
  globalThis.Room ??= require("../../multiplayer/room.js").Room;
  module.exports = Match;
}
