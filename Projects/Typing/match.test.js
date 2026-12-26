// Run with: node --test Projects/Typing/match.test.js
const test = require("node:test");
const assert = require("node:assert");
require("../../multiplayer/fake-network.js");
const { Room } = require("../../multiplayer/room.js");
const Match = require("./match.js");
const PASSAGES = require("./passages.js");
Match.REVEAL_LIMIT = 400;
Match.COUNTDOWN = 60;

async function table(count, options = { category: "all", fireWpm: 35 }, events = {}) {
  const rooms = Array.from({ length: count }, (_, i) => new Room("typing", { name: `P${i}`, maxPlayers: 6 }));
  const code = await rooms[0].create();
  for (const r of rooms.slice(1)) await r.join(code);
  const matches = [];
  rooms.forEach((r, i) => r.on("start", ({ options }) => { matches[i] = new Match(r, PASSAGES, options, events); }));
  await rooms[0].start(options);
  await Promise.all(rooms.map((r) => r.until(() => r.started, 3000)));
  return { rooms, matches };
}
const settled = (room, condition) => room.until(condition, 3000);
const next = (matches) => Promise.all(matches.map((m) => m.next()));
/** Make one player's reveals arrive late. */
function slowReveal(room, delay, times = 1) {
  const post = room.reveal.bind(room);
  room.reveal = (label) => { if (times-- > 0) setTimeout(() => post(label), delay); else post(label); };
}

/** The texts that a player will see. */
const orderOf = (m) => m.order.map((p) => p.id).join();
const sameOrder = (matches, message) => assert.equal(new Set(matches.map(orderOf)).size, 1, message);

test("everyone gets the same endless text, in a new order every race", async () => {
  const { matches } = await table(4, { category: "Told badly", fireWpm: 35 });
  const seen = new Set();
  for (let i = 0; i < 4; i++) {
    await next(matches);
    sameOrder(matches);
    // Everyone asks for a different amount at different times
    matches.forEach((m, n) => { for (let l = 100; l < 20000; l += 700 * (n + 1)) m.textUntil(l); });
    const texts = matches.map((m) => m.textUntil(20000).slice(0, 20000));
    assert.equal(new Set(texts).size, 1);
    assert.ok(matches[0].texts.every(({ passage, end }) => passage.category === "Told badly" && matches[0].stream.slice(0, end).endsWith(passage.text)));
    seen.add(orderOf(matches[0]));
  }
  assert.equal(seen.size, 4);
});

test("the race waits until everyone is ready", async () => {
  const { rooms, matches } = await table(3);
  let started = false;
  const first = Promise.all([matches[0].next(), matches[1].next()]).then((t) => { started = true; return t; });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(started, false);
  await settled(rooms[0], () => matches[0].waitingFor.length === 1);
  assert.equal(matches[0].waitingFor[0].name, "P2");
  await matches[2].next();
  await first;
  sameOrder(matches);
});

test("a late reveal cancels the round for everyone, then it works", async () => {
  const reasons = [];
  const { rooms, matches } = await table(3, undefined, { onCanceled: (r) => reasons.push(r) });
  slowReveal(rooms[2], 700);
  await next(matches);
  sameOrder(matches);
  assert.deepEqual(matches.map((m) => m.number), [1, 1, 1]);
  assert.equal(reasons.length, 3);
  assert.ok(reasons.some((r) => /P2 did not answer in time/.test(r)));
});

test("a reveal near the limit never starts the race for only some players", async () => {
  await Promise.all([360, 380, 390, 395, 400, 405, 410, 430].map(async (delay) => {
    const { rooms, matches } = await table(3);
    slowReveal(rooms[1], delay);
    await next(matches);
    sameOrder(matches, `delay ${delay}`);
    assert.equal(new Set(matches.map((m) => m.canceled.size)).size, 1);
  }));
});

test("someone who never answers does not block forever", async () => {
  const { rooms, matches } = await table(2);
  slowReveal(rooms[1], 60000, 99);
  rooms[1].reveal = () => {};
  const results = await Promise.allSettled(matches.map((m) => m.next()));
  assert.match(results[0].reason.message, /too slow/);
});

test("a player who changes their number is caught", async () => {
  const { rooms, matches } = await table(2);
  const reveal = rooms[1].reveal.bind(rooms[1]);
  let cheat = true;
  rooms[1].reveal = (label) => { if (cheat) { cheat = false; rooms[1].mySecrets.get(label).json = '"chosen"'; } reveal(label); };
  await next(matches);
  sameOrder(matches);
  assert.match([...matches[0].canceled.values()].join(), /different|canceled/);
});

test("someone can leave at any moment while the others agree", async () => {
  await Promise.all([0, 5, 10, 20, 30, 40, 55, 70, 100].map(async (delay) => {
    const { rooms, matches } = await table(4);
    const others = [matches[0], matches[1], matches[2]];
    matches[3].next().catch(() => {});
    const all = next(others);
    setTimeout(() => rooms[3].leave(), delay);
    await all;
    sameOrder(others, `left after ${delay}`);
  }));
});

test("the last player is told that everyone left", async () => {
  const { rooms, matches } = await table(2);
  const waiting = matches[0].next();
  rooms[1].leave();
  await assert.rejects(waiting, /Everyone else left/);
});

test("the longest time wins, not the last message", async () => {
  const { rooms, matches } = await table(3);
  await next(matches);
  matches[1].finish(50, 400, 99);
  await settled(rooms[0], () => matches[0].runners.get(rooms[1].id).done);
  matches[0].finish(40, 300, 97);
  matches[2].finish(12, 200, 80);
  await Promise.all(rooms.map((r, i) => settled(r, () => matches[i].isOver)));
  for (const m of matches) assert.deepEqual(m.standings().map((r) => r.name), ["P1", "P0", "P2"]);
});

/** Everyone types at a steady speed until they burn or win. @returns the winner that each player saw */
async function play(count, speeds) {
  const { rooms, matches } = await table(count, { category: "all", fireWpm: 300 });
  await next(matches);
  await Promise.all(matches.map(async (m, i) => {
    const race = new TypingRace(m.textUntil(5000), { fireWpm: 300, faster: Match.FASTER, headStart: 0, endless: true });
    race.begin(m.startedAt);
    race.fire = (now) => TypingRace.fireAt((now - m.startedAt) * 20, { fireWpm: 300, faster: 0.5, headStart: 0 }); // 20 times faster
    for (;;) {
      await new Promise((r) => setTimeout(r, 4));
      const now = performance.now();
      race.type(race.text.slice(0, 5 + Math.floor((now - m.startedAt) * 20 / 60000 * speeds[i] * 5)), now);
      if (race.tick(now)) return m.finish(race.correct, now - m.startedAt, 100);
      if (m.hasWon(now)) { m.won = true; return m.finish(race.correct, now - m.startedAt, 100); }
      m.progress(race.correct);
    }
  }));
  await Promise.all(rooms.map((r, i) => settled(r, () => matches[i].isOver)));
  return matches;
}

for (const count of [2, 4]) {
  test(`${count} players: everyone sees the same single winner`, async () => {
    const speeds = [310, 340, 325, 318].slice(0, count);
    const matches = await play(count, speeds);
    for (const m of matches) assert.equal(m.standings()[0].name, "P1");
    assert.equal(new Set(matches.map((m) => m.standings().map((r) => r.name).join())).size, 1);
    assert.ok(matches.filter((m) => m.won).length <= 1);
  });

  test(`${count} equal players: still only one winner`, async () => {
    await Promise.all(Array.from({ length: 8 }, async () => {
      const matches = await play(count, Array(count).fill(320));
      assert.equal(new Set(matches.map((m) => m.standings()[0].name)).size, 1);
      assert.ok(matches.filter((m) => m.won).length <= 1);
    }));
  });
}

test("you have not won until your own time is longer than theirs", async () => {
  const { rooms, matches } = await table(2);
  await next(matches);
  assert.equal(matches[0].hasWon(), false);
  matches[1].finish(500, 900, 100); // their clock was ahead of ours
  await settled(rooms[0], () => matches[0].isOver || matches[0].runners.get(rooms[1].id).done);
  assert.equal(matches[0].hasWon(matches[0].startedAt + 899), false);
  assert.equal(matches[0].hasWon(matches[0].startedAt + 901), true);
});

test("progress is shared, and nonsense is cleaned", async () => {
  const { rooms, matches } = await table(2);
  await next(matches);
  const other = matches[0].runners.get(rooms[1].id);
  matches[1].progress(17);
  await settled(rooms[0], () => other.letters === 17);
  rooms[1].send("progress", { race: 1, letters: 1e9 });
  await settled(rooms[0], () => other.letters === Match.MAX_LETTERS);
  rooms[1].send("finish", { race: 1, letters: "x", ms: 1e12, accuracy: 1e9 });
  await settled(rooms[0], () => other.done);
  assert.equal(other.letters, 0);
  assert.equal(other.accuracy, 100);
  assert.ok(other.ms < 10000);
});

test("a very fast player gets the rank BOT?, a normal one does not", async () => {
  const { rooms, matches } = await table(2);
  await next(matches);
  matches[0].finish(Math.round(2 / 60 * 91 * 5), 2000, 100);
  matches[1].finish(Math.round(2 / 60 * 95 * 5), 2001, 100);
  await settled(rooms[0], () => matches[0].isOver);
  const [fast, normal] = matches[0].standings();
  assert.equal(matches[0].isBot(fast), true);
  assert.equal(matches[0].isBot(normal), false);
});

test("someone who leaves comes last, and the only one left wins", async () => {
  const { rooms, matches } = await table(3);
  await next(matches);
  matches[2].progress(400);
  rooms[2].leave();
  matches[1].finish(3, 50, 100);
  await settled(rooms[0], () => matches[0].hasWon());
  matches[0].finish(30, performance.now() - matches[0].startedAt, 100);
  await settled(rooms[1], () => matches[1].isOver);
  for (const m of [matches[0], matches[1]]) assert.deepEqual(m.standings().map((r) => r.name), ["P0", "P1", "P2"]);
  await next([matches[0], matches[1]]);
  sameOrder([matches[0], matches[1]]);
});
