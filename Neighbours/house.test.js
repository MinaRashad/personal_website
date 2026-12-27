// Run with: node --test Neighbours/house.test.js
const test = require("node:test");
const assert = require("node:assert");
const { HOUSE_COLORS, HOUSE_PALETTES, HOUSE_PARTS } = require("./house-parts.js");
const { planHouse, buildHouse, rows, WIDTH, HEIGHT, SQUARE } = require("./house.js");

const names = Array.from({ length: 3000 }, (_, i) => `neighbour ${i}`);
const plans = names.map((name) => planHouse(name));
const box = ({ art, x, y }) => ({ left: x, right: x + rows(art)[0].length, bottom: y, top: y + rows(art).length });

test("there are 10 palettes, and each has a color for every role", () => {
  assert.equal(HOUSE_PALETTES.length, 10);
  for (const palette of HOUSE_PALETTES) for (const role of "WwRrTtDdAa") assert.match(palette[role] ?? "", /^#[0-9a-f]{6}$/, `${palette.id} ${role}`);
});

test("every drawing is a rectangle of known letters", () => {
  const known = new Set([".", "G", "v", ...Object.keys(HOUSE_COLORS), ..."WwRrTtDdAa"]);
  for (const [slot, parts] of Object.entries(HOUSE_PARTS)) {
    assert.equal(new Set(parts.map((p) => p.id)).size, parts.length, `${slot} has the same id twice`);
    for (const part of parts) for (const art of slot === "roof" ? [part.corner, part.middle] : [part.art]) {
      const lines = rows(art);
      for (const line of lines) {
        assert.equal(line.length, lines[0].length, `${slot} ${part.id}: ${line}`);
        for (const letter of line) assert.ok(known.has(letter), `${slot} ${part.id} has a strange letter: ${letter}`);
      }
    }
  }
});

test("every part has the size that its place needs", () => {
  const size = (art) => [rows(art)[0].length, rows(art).length];
  for (const { id, art } of HOUSE_PARTS.wall) for (const side of size(art)) assert.ok([4, 8, 16].includes(side), id);
  for (const slot of ["window", "door"]) for (const { id, art } of HOUSE_PARTS[slot]) assert.deepEqual(size(art), [SQUARE, SQUARE], id);
  for (const { id, art } of HOUSE_PARTS.window) assert.ok(art.includes("G"), `${id} has no glass`);
  for (const { id, art } of HOUSE_PARTS.door) assert.match(rows(art).at(-1), /[^.]/, `${id} does not stand on the ground`);
  for (const { id, art } of HOUSE_PARTS.yard) assert.ok(size(art)[0] <= 12 && size(art)[1] <= 10, id);
  for (const { id, corner, middle, tops } of HOUSE_PARTS.roof) {
    assert.deepEqual([size(corner)[0], size(middle)[0]], [20, 16], id);
    assert.equal(size(corner)[1], size(middle)[1], id);
    if (tops !== false) assert.ok(!rows(middle)[0].includes("."), `${id} is not flat`);
  }
});

test("everything stays inside the picture, and tops stand on the flat part of the roof", () => {
  for (const [i, plan] of plans.entries()) {
    const { left, width } = plan.wall, all = plan.pieces.map((p) => ({ ...p, ...box(p) }));
    for (const p of all) assert.ok(p.left >= 7 && p.right <= WIDTH - 4 && p.top <= HEIGHT, `${names[i]}: ${p.slot}`);
    const tops = all.filter((p) => p.slot === "top"), door = all.find((p) => p.slot === "door");
    tops.forEach((p, n) => {
      assert.ok(p.left >= left + SQUARE && p.right <= left + width - SQUARE, names[i]);
      if (n) assert.ok(p.left >= tops[n - 1].right, `${names[i]}: tops overlap`);
    });
    const doorPixels = [door.left + 3, door.right - 3];
    for (const p of all.filter((q) => q.slot === "yard")) assert.ok(p.right <= doorPixels[0] || p.left >= doorPixels[1], `${names[i]}: ${p.slot} blocks the door`);
  }
});

test("the same name always gets the same house, and other names get other houses", () => {
  assert.deepEqual(planHouse("Mina"), planHouse("Mina"));
  const looks = new Set(plans.map((plan) => JSON.stringify(plan.ids)));
  assert.ok(looks.size >= names.length * 0.999, `only ${looks.size} of ${names.length} houses are different`);
});

test("every part and every palette is used", () => {
  const used = new Set(plans.flatMap(({ ids }) => ["palette", "wall", "window", "ground", "door", "roof"].map((slot) => `${slot === "ground" ? "window" : slot} ${ids[slot]}`)
    .concat([ids.special].flat().map((id) => `window ${id}`), ids.tops.map((id) => `top ${id}`), ids.yards.map((id) => `yard ${id}`))));
  for (const [slot, parts] of Object.entries({ ...HOUSE_PARTS, palette: HOUSE_PALETTES })) for (const { id } of parts) assert.ok(used.has(`${slot} ${id}`), `${slot} ${id}`);
});

test("you can choose parts yourself", () => {
  const { ids } = planHouse("Mina", { palette: "plum", roof: "flat", top: "observatory", squares: 4, floors: 2 });
  assert.deepEqual([ids.palette, ids.roof, ids.tops, ids.squares, ids.floors], ["plum", "flat", ["observatory"], 4, 2]);
  assert.ok(buildHouse("Mina").windows > 0);
});
