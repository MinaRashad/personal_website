// A fake PeerJS that works in memory, for the tests. No internet is needed.
const network = new Map();
class Emitter {
  constructor() { this.l = {}; }
  on(e, f) { (this.l[e] ||= []).push(f); }
  emit(e, v) { for (const f of this.l[e] || []) f(v); }
}
class Conn extends Emitter {
  constructor(peer) { super(); this.peer = peer; this.open = false; }
  send(data) {
    const copy = structuredClone(data), other = this.other;
    // random delays, so messages also arrive in the wrong order
    setTimeout(() => { if (other.open) other.emit("data", copy); }, Math.random() * 15);
  }
  close() {
    if (this.closed) return;
    this.closed = true; this.open = false;
    this.emit("close"); // PeerJS tells the closing side immediately
    setTimeout(() => this.other.close(), 1);
  }
}
globalThis.Peer = class extends Emitter {
  constructor(id = Math.random().toString(16).slice(2, 10)) { // random, because the order of IDs matters
    super();
    this.id = id;
    if (network.has(id)) { setTimeout(() => this.emit("error", { type: "unavailable-id" }), 1); return; }
    network.set(id, this);
    setTimeout(() => this.emit("open", this.id), 1);
  }
  connect(id) {
    const a = new Conn(id), b = new Conn(this.id), target = network.get(id);
    a.other = b; b.other = a;
    setTimeout(() => {
      if (!target) return this.emit("error", { type: "peer-unavailable" });
      target.emit("connection", b);
      if (a.closed || b.closed) return;
      a.open = b.open = true; a.emit("open"); b.emit("open");
    }, 2);
    return a;
  }
  destroy() { if (network.get(this.id) === this) network.delete(this.id); this.destroyed = true; }
  /** For tests: the server forgets this player. */
  forget() { network.delete(this.id); this.disconnected = true; this.emit("disconnected"); }
  reconnect() { this.disconnected = false; network.set(this.id, this); setTimeout(() => this.emit("open", this.id), 1); }
};
const { PeerConnectionManager } = require("./connection.js");
globalThis.PeerConnectionManager = PeerConnectionManager;
