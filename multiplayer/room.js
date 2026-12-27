/**
 * Room: everything a small multiplayer game needs, without a server.
 * See README.md for how to use it. Needs PeerJS and connection.js.
 *
 * Events (room.on):
 *   "players"  (players)            someone joined, left or changed name
 *   "start"    ({players, options}) the game begins, on every screen
 *   "leave"    (player)             a player left after the game started
 *   "closed"   (reason)             this player is no longer in the room
 *   "error"    (error)              a game handler threw an error
 */
class Room {
  static JOIN_TIMEOUT_MS = 15000;
  static START_TIMEOUT_MS = 20000;

  /**
   * @param {string} game Name of the game. Players of different games cannot mix.
   * @param {{name?: string, minPlayers?: number, maxPlayers?: number, code?: string|null, connection?: PeerConnectionManager}} [options]
   */
  constructor(game, { name = "Player", minPlayers = 2, maxPlayers = 8, code = null, connection } = {}) {
    this.game = game;
    this.name = Room.cleanName(name);
    this.minPlayers = minPlayers;
    this.maxPlayers = maxPlayers;
    this.connection = connection || new PeerConnectionManager(this.name, code);
    this.connection.name = this.name;
    this.isCreator = false;
    this.started = false;
    this.closed = false;
    /** Player IDs in turn order. In the lobby this is the list the creator sends. */
    this.order = [];
    this.names = {};
    this.left = new Set();

    this.listeners = {};
    this.handlers = new Map();
    this.nextSeq = {};       // per player: number of the next message to send
    this.expectedSeq = {};   // per player: number of the next message to process
    this.waitingMessages = {}; // per player: messages that arrived too early
    this.early = [];         // game messages received before the game started
    this.waiters = new Set();
    this.commitments = new Map(); // "player|label" -> hash
    this.reveals = new Map();     // "player|label" -> value
    this.mySecrets = new Map();   // label -> {salt, json}
    this.digests = new Map();
    this.ready = new Set();
    this.randomCount = 0;

    this.channel = `room:${game}`;
    this.connection.registerReliableMessageHandler(this.channel, (message, from) => this.receive(message, from));
    this.connection.onPeerDisconnected((id) => this.handleDisconnect(id));
    this.connection.onPeerError((error) => this.handlePeerError(error));
  }

  /* ---------- Joining ---------- */

  get id() { return this.connection.id; }
  /** The room code. It is the creator's ID. */
  get code() { return this.isCreator ? this.id : this.creatorId; }
  /** @returns {{id: string, name: string, isMe: boolean, isHost: boolean}[]} Players still here, in turn order. */
  get players() { return this.order.filter((id) => !this.left.has(id)).map((id) => this.player(id)); }
  /** The host is the first player still in the room, so it moves on if the creator leaves mid-game. */
  get hostId() { return this.order.find((id) => !this.left.has(id)) ?? null; }
  get isHost() { return this.hostId === this.id; }
  /** Invite link for the current page. */
  get link() {
    const url = new URL(location.href);
    url.search = ""; url.hash = "";
    url.searchParams.set("room", this.code);
    return url.href;
  }
  /** Room code from an invite link, or null. */
  static codeFromUrl() { return new URLSearchParams(location.search).get("room"); }
  static cleanName(name) { return String(name ?? "").trim().slice(0, 24) || "Player"; }

  player(id) {
    return { id, name: this.names[id] || "Player", isMe: id === this.id, isHost: id === this.hostId };
  }

  /** Open a new room. @returns {Promise<string>} The room code. */
  async create() {
    await this.until(() => this.connection.id);
    this.isCreator = true;
    this.order = [this.id];
    this.names[this.id] = this.name;
    this.emit("players", this.players);
    return this.code;
  }

  /** Join a room with its code. Fails if it is full, closed or already playing. */
  async join(code) {
    await this.connection.getPeerId();
    if (!code || code === this.id) throw new Error("That room code is not valid.");
    this.creatorId = code;
    this.connection.connectToPeer(code, { force: true });
    await this.until(() => this.connection.peerConnections[code]?.open, Room.JOIN_TIMEOUT_MS,
      "Could not reach the room. It may be closed.");
    this.post(code, "hello", { name: this.name });
    await this.until(() => this.order.includes(this.id), Room.JOIN_TIMEOUT_MS, "The room did not answer.");
  }

  leave(reason = "You left the room.") { this.close(reason); }

  /* ---------- Playing ---------- */

  /**
   * Start the game for everyone. Only the creator can do this.
   * Waits until every player is connected to every other player.
   * @param {Object} [options] Anything the game needs, such as the number of rounds.
   */
  async start(options = {}) {
    if (!this.isCreator) throw new Error("Only the person who made the room can start.");
    if (this.started || this.starting) return;
    if (this.players.length < this.minPlayers) throw new Error(`You need at least ${this.minPlayers} players.`);
    this.starting = true;
    this.ready.clear();
    const order = this.order.slice();
    try {
      this.postAll("prepare", { order, names: this.names, options });
      await this.until(() => {
        if (this.order.length !== order.length) throw new Error("Someone left. Try again.");
        return order.every((id) => id === this.id || this.ready.has(id));
      }, Room.START_TIMEOUT_MS, "Some players could not connect to each other.");
    } catch (error) {
      if (!this.closed) {
        this.postAll("cancel", {});
        this.sendLobby();
      }
      throw error;
    } finally {
      this.starting = false;
    }
    this.postAll("go", {});
    this.begin(options);
  }

  /** Send a game message to everyone, or to one player with `to`. */
  send(type, data = null, to = null) {
    if (!this.started) throw new Error("The game has not started.");
    if (to) this.post(to, "game", { type, data });
    else this.postAll("game", { type, data });
  }

  /** Handle a type of game message: room.onMessage("move", (data, player) => ...) */
  onMessage(type, handler) { this.handlers.set(type, handler); }

  on(event, listener) { (this.listeners[event] ||= []).push(listener); return this; }

  /* ---------- Secrets and fair randomness ---------- */

  /**
   * Lock in a secret value without showing it. The others only get a hash,
   * so you cannot change it later. Every label can be used once.
   */
  async commit(label, value) {
    if (this.mySecrets.has(label)) throw new Error(`"${label}" was already used.`);
    const secret = { salt: Room.randomHex(32), json: JSON.stringify(value) };
    this.mySecrets.set(label, secret);
    const hash = await this.hashSecret(this.id, label, secret);
    this.commitments.set(`${this.id}|${label}`, hash);
    this.postAll("commit", { label, hash });
  }

  /** Show a value you committed to. */
  reveal(label) {
    const secret = this.mySecrets.get(label);
    if (!secret) throw new Error(`Nothing was committed as "${label}".`);
    this.reveals.set(`${this.id}|${label}`, JSON.parse(secret.json));
    this.postAll("reveal", { label, ...secret });
  }

  /** Wait until a player has committed to a label. */
  async committed(playerId, label) {
    await this.until(() => this.commitments.has(`${playerId}|${label}`) || this.failIfLeft(playerId));
  }

  /** Wait for a player's revealed value. Fails if it does not match what they committed to. */
  async revealed(playerId, label) {
    const key = `${playerId}|${label}`;
    await this.until(() => this.reveals.has(key) || this.failIfLeft(playerId));
    const value = this.reveals.get(key);
    if (value instanceof Error) throw value;
    return value;
  }

  /**
   * A random generator that is the same for everyone and that nobody could choose.
   * Everyone must call it at the same point in the game.
   * The last player to reveal knows the result first. With a timeout they cannot keep it for longer than that,
   * but then it can fail for one player and work for another, so the game has to compare (see Projects/Typing/match.js).
   * @param {{timeout?: number, stopped?: () => boolean}} [options] timeout: milliseconds to wait after revealing.
   *   stopped: return true to give up.
   * @returns {Promise<() => number>} Works like Math.random().
   */
  async fairRandom({ timeout = 0, stopped = () => false } = {}) {
    const wait = (condition, limit, message) => this.until(() => {
      if (stopped()) throw new Error("The random number was canceled.");
      return condition();
    }, limit, message);
    const label = `random:${++this.randomCount}`;
    const ids = this.players.map((p) => p.id);
    await this.commit(label, Room.randomHex(32));
    for (const id of ids) await wait(() => this.commitments.has(`${id}|${label}`) || this.failIfLeft(id));

    // Compare what everyone received, so nobody can send different hashes to different players.
    const digest = await Room.sha256(ids.map((id) => this.commitments.get(`${id}|${label}`)).join("|"));
    this.postAll("digest", { label, digest });
    for (const id of ids) {
      if (id === this.id) continue;
      await wait(() => this.digests.has(`${id}|${label}`) || this.failIfLeft(id));
      if (this.digests.get(`${id}|${label}`) !== digest) throw new Error("The players do not agree on the random number.");
    }

    this.reveal(label);
    const deadline = Date.now() + timeout, parts = [];
    for (const id of ids) {
      await wait(() => this.reveals.has(`${id}|${label}`) || this.failIfLeft(id),
        timeout && Math.max(1, deadline - Date.now()), `${this.player(id).name} did not answer in time.`);
      parts.push(await this.revealed(id, label));
    }
    return Room.generator(await Room.sha256(parts.join("|")));
  }

  /* ---------- Internals ---------- */

  emit(event, value) {
    for (const listener of this.listeners[event] || []) {
      try { listener(value); } catch (error) { this.reportError(error); }
    }
  }

  reportError(error) {
    console.error(error);
    for (const listener of this.listeners.error || []) listener(error);
  }

  /** Send to one player. Messages are numbered so they are processed in order. */
  post(to, kind, data) {
    if (this.closed || this.left.has(to)) return;
    const seq = this.nextSeq[to] = (this.nextSeq[to] ?? 0) + 1;
    this.connection.sendReliableMessage(to, this.channel, { seq, kind, data }).catch(() => {
      // Four tries without an answer: treat the player as gone.
      this.connection.dropPeer(to, this.connection.peerConnections[to]);
    });
  }

  postAll(kind, data) {
    for (const id of this.order) if (id !== this.id) this.post(id, kind, data);
  }

  receive({ seq, kind, data }, from) {
    if (this.closed || !Number.isInteger(seq)) return;
    const waiting = this.waitingMessages[from] ||= new Map();
    waiting.set(seq, { kind, data });
    let next = this.expectedSeq[from] ?? 1;
    while (waiting.has(next)) {
      const message = waiting.get(next);
      waiting.delete(next);
      this.expectedSeq[from] = ++next;
      try { this.process(message.kind, message.data ?? {}, from); } catch (error) { this.reportError(error); }
    }
    this.check();
  }

  process(kind, data, from) {
    const fromCreator = !this.isCreator && from === this.creatorId;
    const known = this.order.includes(from);
    switch (kind) {
      case "hello":
        if (!this.isCreator || known) return;
        if (this.started || this.starting) return this.post(from, "refused", { reason: "The game already started." });
        if (this.order.length >= this.maxPlayers) return this.post(from, "refused", { reason: "The room is full." });
        this.order.push(from);
        this.names[from] = Room.cleanName(data.name);
        this.sendLobby();
        return;
      case "refused":
        if (fromCreator && !this.started) this.close(String(data.reason));
        return;
      case "lobby":
        if (!fromCreator || this.started) return;
        this.order = data.order;
        this.names = data.names;
        this.emit("players", this.players);
        return;
      case "prepare":
        if (!fromCreator || this.started) return;
        this.order = data.order;
        this.names = data.names;
        this.pendingOptions = data.options;
        this.preparing = true;
        this.until(() => !this.preparing || this.order.every((id) => id === this.id || this.connection.peerConnections[id]?.open),
          Room.START_TIMEOUT_MS)
          .then(() => { if (this.preparing) this.post(from, "ready", {}); }, () => {});
        return;
      case "ready":
        if (this.isCreator && known) this.ready.add(from);
        return;
      case "cancel":
        if (fromCreator && !this.started) this.preparing = false;
        return;
      case "go":
        if (fromCreator && this.preparing && !this.started) this.begin(this.pendingOptions);
        return;
    }

    // Everything below belongs to the game itself.
    if (!this.started) { this.early.push([kind, data, from]); return; }
    if (!known || this.left.has(from)) return;
    const key = `${from}|${data.label}`;
    switch (kind) {
      case "game": {
        const handler = this.handlers.get(data.type);
        if (!handler) return console.warn(`[room] no handler for "${data.type}"`);
        Promise.resolve(handler(data.data, this.player(from))).catch((error) => this.reportError(error));
        return;
      }
      case "commit":
        if (!this.commitments.has(key)) this.commitments.set(key, data.hash);
        return;
      case "digest":
        if (!this.digests.has(key)) this.digests.set(key, data.digest);
        return;
      case "reveal":
        this.checkReveal(key, data, from).catch((error) => this.reportError(error));
        return;
    }
  }

  async checkReveal(key, { label, salt, json }, from) {
    if (this.reveals.has(key)) return;
    const hash = await this.hashSecret(from, label, { salt, json });
    if (this.reveals.has(key)) return;
    this.reveals.set(key, hash === this.commitments.get(key)
      ? JSON.parse(json)
      : new Error(`${this.player(from).name} revealed something different from what they locked in.`));
    this.check();
  }

  sendLobby() {
    this.postAll("lobby", { order: this.order, names: this.names });
    this.emit("players", this.players);
  }

  begin(options) {
    this.started = true;
    this.preparing = false;
    this.connection.canConnect = false;
    this.emit("start", { players: this.players, options });
    const early = this.early;
    this.early = [];
    for (const [kind, data, from] of early) {
      try { this.process(kind, data, from); } catch (error) { this.reportError(error); }
    }
    this.check();
  }

  handleDisconnect(id) {
    if (this.closed) return;
    if (!this.started) {
      if (!this.isCreator && id === this.creatorId) return this.close("The room was closed.");
      if (this.isCreator && this.order.includes(id)) {
        this.order = this.order.filter((other) => other !== id);
        delete this.nextSeq[id];
        delete this.expectedSeq[id];
        delete this.waitingMessages[id];
        if (!this.starting) this.sendLobby();
      }
    } else if (this.order.includes(id) && !this.left.has(id)) {
      const player = this.player(id);
      this.left.add(id);
      this.emit("leave", player);
      this.emit("players", this.players);
    }
    this.check();
  }

  handlePeerError(error) {
    if (this.closed || this.started) return;
    if (error.type === "peer-unavailable" && !this.isCreator && !this.order.length) this.close("That room does not exist anymore.");
    else if (["network", "server-error", "browser-incompatible"].includes(error.type) && !this.order.length) {
      this.close("Could not connect. Check your internet and try again.");
    } else if (error.type === "unavailable-id" && !this.order.length) this.close("That room code is already used. Please make a new room.");
  }

  close(reason) {
    if (this.closed) return;
    this.closed = true;
    this.closeReason = reason;
    this.connection.leaveGame(reason);
    this.check();
    this.emit("closed", reason);
  }

  failIfLeft(id) {
    if (this.left.has(id)) throw new Error(`${this.names[id] || "A player"} left the game.`);
    return false;
  }

  /** Wait for a condition. It is checked again after every message and every 100 ms. */
  until(condition, timeout = 0, message = "Timed out.") {
    return new Promise((resolve, reject) => {
      const deadline = timeout ? Date.now() + timeout : Infinity;
      const waiter = () => {
        try {
          if (this.closed) throw new Error(this.closeReason);
          if (condition()) finish(resolve);
          else if (Date.now() > deadline) throw new Error(message);
        } catch (error) { finish(reject, error); }
      };
      const timer = setInterval(waiter, 100);
      const finish = (settle, value) => { clearInterval(timer); this.waiters.delete(waiter); settle(value); };
      this.waiters.add(waiter);
      waiter();
    });
  }

  check() { for (const waiter of [...this.waiters]) waiter(); }

  // The room and player are part of the hash, so a hash cannot be copied from someone else.
  hashSecret(playerId, label, { salt, json }) {
    return Room.sha256(JSON.stringify([this.code, playerId, label, salt, json]));
  }

  static randomHex(bytes) {
    return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  static async sha256(text) {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  /** Seeded random numbers (sfc32) from a 64-character hex string. */
  static generator(hex) {
    let [a, b, c, d] = [0, 8, 16, 24].map((i) => parseInt(hex.slice(i, i + 8), 16) | 0);
    const next = () => {
      const t = (((a + b) | 0) + d) | 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (c << 21) | (c >>> 11);
      c = (c + t) | 0;
      return (t >>> 0) / 4294967296;
    };
    for (let i = 0; i < 12; i++) next();
    return next;
  }
}

if (typeof module !== "undefined") module.exports = { Room };
