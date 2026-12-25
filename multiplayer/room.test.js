// Run with: node --test multiplayer/room.test.js
// Uses a fake PeerJS that works in memory, so no internet is needed.
const test = require("node:test");
const assert = require("node:assert");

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
  constructor() {
    super();
    this.id = Math.random().toString(16).slice(2, 10); // random, because the order of IDs matters
    network.set(this.id, this);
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
  destroy() { network.delete(this.id); }
};
const { PeerConnectionManager } = require("./connection.js");
globalThis.PeerConnectionManager = PeerConnectionManager;
const { Room } = require("./room.js");

async function table(count, options) {
  const rooms = Array.from({ length: count }, (_, i) => new Room("test", { name: `P${i}`, ...options }));
  const code = await rooms[0].create();
  for (const r of rooms.slice(1)) await r.join(code);
  return rooms;
}
const begun = (rooms) => Promise.all(rooms.map((r) => r.until(() => r.started, 3000)));

test("everyone starts with the same players and options", async () => {
  const rooms = await table(4);
  const seen = [];
  rooms.forEach((r) => r.on("start", ({ options }) => seen.push(options.rounds)));
  await rooms[0].start({ rounds: 3 });
  await begun(rooms);
  assert.deepEqual(seen, [3, 3, 3, 3]);
  for (const r of rooms) assert.deepEqual(r.players.map((p) => p.name), ["P0", "P1", "P2", "P3"]);
  assert.deepEqual(rooms.map((r) => r.isHost), [true, false, false, false]);
});

test("messages arrive once and in order", async () => {
  const rooms = await table(3);
  const got = [];
  rooms[2].onMessage("n", (n, from) => { if (from.name === "P1") got.push(n); });
  rooms[0].onMessage("n", () => {});
  await rooms[0].start(); await begun(rooms);
  for (let i = 0; i < 50; i++) rooms[1].send("n", i);
  await rooms[2].until(() => got.length >= 50, 3000);
  assert.deepEqual(got, Array.from({ length: 50 }, (_, i) => i));
});

test("fair random is the same for everyone and changes every time", async () => {
  const rooms = await table(3);
  await rooms[0].start(); await begun(rooms);
  const roll = async () => (await Promise.all(rooms.map((r) => r.fairRandom()))).map((f) => [f(), f(), f()]);
  const first = await roll(), second = await roll();
  assert.deepEqual(first[0], first[1]); assert.deepEqual(first[1], first[2]);
  assert.notDeepEqual(first[0], second[0]);
  assert.ok(first[0].every((n) => n >= 0 && n < 1));
});

test("a changed secret is caught", async () => {
  const [a, b] = await table(2);
  await a.start(); await begun([a, b]);
  await a.commit("honest", [1, 2]); a.reveal("honest");
  assert.deepEqual(await b.revealed(a.id, "honest"), [1, 2]);
  await a.commit("dice", [1, 1]);
  a.mySecrets.get("dice").json = "[6,6]";
  a.reveal("dice");
  await assert.rejects(b.revealed(a.id, "dice"), /different/);
});

test("full and missing rooms refuse new players", async () => {
  const rooms = await table(2, { maxPlayers: 2 });
  await assert.rejects(new Room("test").join(rooms[0].code), /full/);
  await assert.rejects(new Room("test").join("nobody"), /not exist/);
});

test("leaving works in the lobby and mid-game, and the host moves on", async () => {
  const rooms = await table(4);
  rooms[3].leave();
  await rooms[1].until(() => rooms[1].players.length === 3, 3000);
  await rooms[0].start(); await begun(rooms.slice(0, 3));
  const left = new Promise((r) => rooms[1].on("leave", r));
  rooms[0].leave();
  assert.equal((await left).name, "P0");
  assert.ok(rooms[1].isHost);
});

test("joining never drops a working connection", async () => {
  for (let i = 0; i < 20; i++) {
    const rooms = await table(3);
    const problems = [];
    rooms.forEach((r) => { r.on("closed", (e) => problems.push(e)); r.on("leave", (p) => problems.push(p.name)); });
    await rooms[0].start(); await begun(rooms);
    await new Promise((r) => setTimeout(r, 40));
    assert.deepEqual(problems, []);
  }
});

test("a guest cannot start the game", async () => {
  const rooms = await table(2);
  await assert.rejects(rooms[1].start(), /Only the person/);
});
