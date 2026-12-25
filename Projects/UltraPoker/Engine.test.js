// Run with: node --test Projects/UltraPoker/Engine.test.js
const test = require("node:test");
const assert = require("node:assert");
require("./lib/ristretto255.js");
const { P2PEngine, KeySharing, RistrettoDeckCipher: cipher } = require("./Engine.js");

/** Players whose messages are delivered in memory. `spy` sees every deck that is sent. */
function table(count, spy = () => {}) {
  const engines = {}, handlers = {}, ids = Array.from({ length: count }, (_, i) => `p${i}`);
  for (const id of ids) {
    handlers[id] = {};
    engines[id] = new P2PEngine();
    engines[id].attachConnectionManager({
      id,
      registerReliableMessageHandler: (type, handler) => { handlers[id][type] = handler; },
      sendReliableMessage: async (to, type, payload) => {
        const copy = structuredClone(payload);
        spy(to, type, copy);
        await handlers[to][type](copy, id);
      },
    });
  }
  return { ids, engines: ids.map((id) => engines[id]) };
}
async function deal(count, spy) {
  const t = table(count, spy);
  await t.engines[0].startDeckCeremony(t.ids);
  return t;
}

test("layers can be added and removed in any order", () => {
  const card = cipher.cardPoint(7), a = cipher.randomKey(), b = cipher.randomKey();
  const both = cipher.encrypt(cipher.encrypt(card, a), b);
  assert.equal(both, cipher.encrypt(cipher.encrypt(card, b), a));
  assert.equal(cipher.decrypt(cipher.decrypt(both, a), b), card);
  assert.equal(cipher.decrypt(both, b, a), card);
  assert.notEqual(cipher.decrypt(both, a), card);
});

for (const count of [2, 4]) test(`${count} players get one shuffled deck with every card once`, async () => {
  const { engines } = await deal(count);
  for (const e of engines) assert.deepEqual(e.EncryptedDeck, engines[0].EncryptedDeck);
  const cards = engines[0].EncryptedDeck.map((_, p) => engines[0].revealCard(p, engines.map((e) => e.getCardKey(p))));
  assert.notDeepEqual(cards, [...cards].sort((x, y) => x - y));
  assert.deepEqual([...cards].sort((x, y) => x - y), engines[0].cardDefinitions.map((_, i) => i));
});

test("a card stays closed when one key is missing or wrong", async () => {
  const { engines } = await deal(3);
  const keys = engines.map((e) => e.getCardKey(0));
  assert.throws(() => engines[0].revealCard(0, keys.slice(1)), /required from every/);
  assert.throws(() => engines[0].revealCard(0, [keys[0], keys[1], cipher.randomKey()]), /did not decrypt/);
  assert.throws(() => engines[0].revealCard(0, [keys[0], keys[1], 12345]), /valid card key/);
});

test("a lost key is rebuilt from shares, even if one share is wrong", () => {
  const key = cipher.randomKey();
  const shares = KeySharing.split(key, [1, 2, 3, 4, 5], 3).map((y, i) => ({ x: i + 1, y }));
  assert.equal(KeySharing.combine(shares.slice(1, 4), 3), key);
  shares[2].y = cipher.randomKey();
  assert.equal(KeySharing.combine(shares, 3), key);
  assert.throws(() => KeySharing.combine(shares.slice(0, 2), 3), /Need 3/);
});

test("invalid values and keys are refused", () => {
  assert.ok(cipher.isValue(cipher.cardPoint(0)));
  for (const bad of [5, null, "", "zz", "0".repeat(64), "f".repeat(64)]) assert.equal(cipher.isValue(bad), false, String(bad));
  for (const bad of [5, null, "0".repeat(64), cipher.toHex(cipher.ORDER)]) assert.equal(cipher.isKey(bad), false, String(bad));
  assert.equal(KeySharing.isShare("0".repeat(64)), true);
  assert.equal(KeySharing.isShare(3), false);
});

/*
 * The attack that broke the old XOR cipher. The last player to shuffle gets a
 * deck where one combined key covers every card, and the cards are public. With
 * XOR, guessing that the first value is card c gives the key, and only the right
 * key turns all the other values back into cards.
 */
function guessKeys(values, cards, subtract) {
  const known = new Set(cards);
  return cards.map((card) => subtract(values[0], card)).filter((key) => values.every((v) => known.has(subtract(v, key))));
}

test("the attack works on XOR", () => {
  const cards = Array.from({ length: 130 }, (_, i) => i);
  const key = crypto.getRandomValues(new Uint32Array(1))[0];
  const deck = new P2PEngine().shuffleDeck(cards).map((c) => (c ^ key) >>> 0);
  const keys = guessKeys(deck, cards, (a, b) => (a ^ b) >>> 0);
  assert.ok(keys.includes(key));
  assert.ok(keys.length <= 2); // 0..129 stays the same set when every number is XORed with 1
});

test("the attack does not work on the new cipher", async () => {
  let seen;
  const { engines } = await deal(2, (to, type, { step, deck }) => { if (type === "deck_forward" && step === 1) seen = deck; });
  assert.equal(seen.length, 130);
  const { Point } = NobleRistretto;
  const points = new Map([...seen, ...engines[0].cardPoints].map((hex) => [hex, Point.fromHex(hex)]));
  const point = (hex) => points.get(hex) || Point.fromHex(hex);
  assert.deepEqual(guessKeys(seen, engines[0].cardPoints, (a, b) => point(a).subtract(point(b)).toHex()), []);
  assert.ok(seen.every((value) => !engines[0].cardPoints.includes(value)));
});
