// Run with: node --test Projects/Typing/race.test.js
const test = require("node:test");
const assert = require("node:assert");
const Race = require("./race.js");

/** Type a text one letter at a time. */
function typeAll(race, text, start, msPerKey) {
  let now = start, last;
  for (let i = 1; i <= text.length; i++, now += msPerKey) last = race.type(text.slice(0, i), now);
  return last;
}

test("typing everything saves the text", () => {
  const race = new Race("a goat ran");
  assert.equal(typeAll(race, "a goat ran", 1000, 100), "saved");
  assert.equal(race.result, "saved");
  assert.equal(race.accuracy(), 100);
  assert.equal(race.type("a goat ran!", 5000), null);
});

test("speed counts five letters as a word", () => {
  const race = new Race("x".repeat(51));
  typeAll(race, "x".repeat(51), 0, 200); // 51 letters in 10 seconds
  assert.equal(race.wpm(99999), 61);
});

test("mistakes must be fixed, and they lower the accuracy", () => {
  const race = new Race("goat");
  race.type("g", 0);
  assert.equal(race.type("gi", 1), "wrong");
  race.type("gia", 2);
  race.type("giat", 3);
  assert.equal(race.result, null);
  assert.equal(race.correct, 1);
  assert.equal(race.type("g", 4), "erased");
  race.type("go", 5); race.type("goa", 6);
  assert.equal(race.type("goat", 7), "saved");
  assert.equal(race.accuracy(), 85); // 6 of 7 keys
});

test("you cannot run far ahead of a mistake", () => {
  const race = new Race("abcdefghijklmnopqrstuvwxyz");
  race.type("ab" + "?".repeat(20), 0);
  assert.equal(race.typed.length, 2 + Race.MAX_WRONG);
});

test("the fire waits, then catches a slow player", () => {
  const race = new Race("x".repeat(100), { fireWpm: 60, headStart: 3000 });
  assert.equal(race.tick(60000), false, "it does not burn before the first letter");
  race.type("xx", 60000);
  assert.equal(race.fire(62999), 0);
  assert.equal(race.fire(64000), 5); // 60 words per minute is 5 letters per second
  assert.equal(race.tick(63300), false);
  assert.equal(race.tick(63500), true);
  assert.equal(race.result, "burned");
  assert.equal(race.tick(64000), false);
  assert.equal(race.type("xxx", 64000), null);
});

test("a player who is faster than the fire is safe", () => {
  const text = "x".repeat(200), race = new Race(text, { fireWpm: 40 });
  for (let i = 1, now = 0; i <= text.length; i++, now += 200) {
    race.type(text.slice(0, i), now);
    assert.equal(race.tick(now), false);
  }
  assert.equal(race.result, "saved");
});

test("without fire nothing burns", () => {
  const race = new Race("abc");
  race.type("a", 0);
  assert.equal(race.tick(1e9), false);
});

test("the fire can get 1 word per minute faster every 2 seconds", () => {
  const race = new Race("x".repeat(5000), { fireWpm: 40, faster: 0.5, headStart: 0, endless: true });
  race.begin(0);
  assert.equal(race.fireSpeed(2000), 41);
  assert.equal(race.fireSpeed(60000), 70);
  // On average 55 words per minute in the first minute
  assert.ok(Math.abs(race.fire(60000) - 55 * 5) < 1e-6);
});

test("an endless text does not end", () => {
  const race = new Race("ab", { endless: true });
  assert.equal(race.type("ab", 0), "right");
  assert.equal(race.result, null);
  race.text += " cd";
  assert.equal(race.type("ab c", 10), "right");
});

test("capital letters and punctuation are off unless the player wants them", () => {
  const list = [{ id: "a", text: "\"Don't stop,\" said Ann; the nut-brown dog (aged 3) ran." }, { id: "b", text: "x[0] = Y;", exact: true }];
  const texts = (options) => Race.prepare(list, options).map((p) => p.text);
  assert.deepEqual(texts(), ["dont stop said ann the nut brown dog aged 3 ran"]);
  assert.deepEqual(texts({ capitals: true }), ["Dont stop said Ann the nut brown dog aged 3 ran"]);
  assert.deepEqual(texts({ punctuation: true }), ["\"don't stop,\" said ann; the nut-brown dog (aged 3) ran."]);
  assert.deepEqual(texts({ capitals: true, punctuation: true }), list.map((p) => p.text));
});
