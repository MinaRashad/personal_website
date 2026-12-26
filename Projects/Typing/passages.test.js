// Run with: node --test Projects/Typing/passages.test.js
const test = require("node:test");
const assert = require("node:assert");
const passages = require("./passages.js");

test("every passage has what the game needs", () => {
  for (const p of passages) {
    for (const key of ["id", "category", "text", "source"]) assert.ok(p[key], `${p.id} has no ${key}`);
    if (p.link) assert.match(p.link, /^https:\/\//, p.id);
  }
});

test("ids and texts are not repeated", () => {
  for (const key of ["id", "text"]) assert.equal(new Set(passages.map((p) => p[key])).size, passages.length, key);
});

test("everything can be typed on a normal keyboard", () => {
  for (const p of passages) {
    const strange = p.text.match(/[^\x20-\x7e]/g);
    assert.ok(!strange, `${p.id} has ${strange}`);
    assert.ok(!/ {2}|^ | $/.test(p.text), `${p.id} has extra spaces`);
  }
});

test("no passage is too short or too long", () => {
  for (const p of passages) {
    const words = p.text.split(" ").length;
    assert.ok(words >= 10 && words <= 110, `${p.id} has ${words} words`);
  }
});
