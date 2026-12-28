/* Builds a house from the parts in house-parts.js. The name decides everything, so the same name always gets
   the same house, on every computer. */
(function (root) {
  const { HOUSE_COLORS, HOUSE_GLASS, HOUSE_PALETTES, HOUSE_PARTS } = typeof require === 'function' ? require('./house-parts.js') : root.houseData;

  const SQUARE = 16, OVERHANG = 4, WIDTH = 104, HEIGHT = 84, MIDDLE = WIDTH / 2;

  /** A number from 0 to 1 that is always the same for the same text. */
  function chance(text) {
    let h = 2166136261;
    for (const letter of text) h = Math.imul(h ^ letter.codePointAt(0), 16777619);
    h = Math.imul(h ^ h >>> 16, 0x85ebca6b);
    h = Math.imul(h ^ h >>> 13, 0xc2b2ae35);
    return ((h ^ h >>> 16) >>> 0) / 4294967296;
  }

  /** Every part gets a number from the name, and the highest wins. So a new part only changes the houses that choose it. */
  const choose = (seed, list) => list.reduce((best, part) => {
    const score = chance(`${seed}|${part.id}`);
    return !best || score > best.score ? { part, score } : best;
  }, null)?.part;

  const rows = art => art.trim().split('\n').map(row => row.trim());
  /** A drawing that moves has several frames, with a line of --- between them. */
  const frames = art => art.trim().split(/\n\s*---\s*\n/);
  const size = art => { const lines = rows(frames(art)[0]); return { width: lines[0].length, height: lines.length }; };
  const mirror = art => rows(art).map(row => [...row].reverse().join('')).join('\n');

  /**
   * Decide what a house looks like, without drawing it.
   * @param {string} name
   * @param {{palette?, wall?, window?, door?, roof?, top?, yard?, squares?, floors?}} [fixed] choose some things yourself, with ids
   * @returns {{ids: object, pieces: {art: string, speed: number, x: number, y: number, slot: string}[], height: number}}
   *   x and y are the bottom left corner of a piece, counted from the street
   */
  function planHouse(name, fixed = {}) {
    const pick = (slot, list, seed = slot) => HOUSE_PARTS[slot].find(part => part.id === fixed[slot]) ?? choose(`${name}|${seed}`, list ?? HOUSE_PARTS[slot]);
    const number = (seed, from, to) => from + Math.floor(chance(`${name}|${seed}`) * (to - from + 1));

    const palette = HOUSE_PALETTES.find(p => p.id === fixed.palette) ?? choose(`${name}|palette`, HOUSE_PALETTES);
    const squares = fixed.squares ?? number('squares', 3, 5), floors = fixed.floors ?? number('floors', 1, 3);
    const width = squares * SQUARE, wallTop = floors * SQUARE, left = MIDDLE - width / 2;
    const pieces = [], add = (slot, part, x, y, art = part.art) => pieces.push({ slot, art, speed: part.speed, x, y });

    const wall = pick('wall');
    for (let floor = 0; floor < floors; floor++) for (let i = 0; i < squares; i++) add('wall', wall, left + i * SQUARE, floor * SQUARE);

    const door = pick('door'), doorAt = number('door place', 0, squares - 1);
    const fits = where => HOUSE_PARTS.window.filter(part => !part.where || part.where === where);
    const ground = pick('window', fits('ground'), 'ground window'), up = pick('window', fits('up'), 'window');
    const special = chance(`${name}|has special`) < 0.5 ? choose(`${name}|special`, HOUSE_PARTS.window.filter(part => part.where === 'once')) : null;
    // Counted over all squares from the ground up, without the door
    const specialAt = number('special place', 0, squares * floors - 2);
    let windows = 0;
    for (let floor = 0; floor < floors; floor++) {
      for (let i = 0; i < squares; i++) {
        const isDoor = !floor && i === doorAt;
        add(isDoor ? 'door' : 'window', (isDoor ? door : windows++ === specialAt && special ? special : floor ? up : ground), left + i * SQUARE, floor * SQUARE);
      }
    }

    const roof = pick('roof'), roofTop = wallTop + size(roof.middle).height;
    add('roof', roof, left - OVERHANG, wallTop, roof.corner);
    for (let i = 1; i < squares - 1; i++) add('roof', roof, left + i * SQUARE, wallTop, roof.middle);
    add('roof', roof, left + width - SQUARE, wallTop, mirror(roof.corner));

    // Tops stand next to each other on the flat middle of the roof, with the free space shared at random
    const tops = [];
    let free = (squares - 2) * SQUARE;
    if (roof.tops !== false) {
      for (let i = 0, count = number('tops', 1, 3); i < count; i++) {
        const top = pick('top', HOUSE_PARTS.top.filter(part => size(part.art).width <= free && !tops.includes(part)), `top ${i}`);
        if (!top || tops.includes(top)) break;
        tops.push(top);
        free -= size(top.art).width;
      }
      let x = left + SQUARE;
      tops.forEach((top, i) => {
        const gap = i === tops.length - 1 ? Math.round(free * chance(`${name}|gap`)) : Math.floor(free * chance(`${name}|gap ${i}`) / 2);
        x += gap; free -= gap;
        add('top', top, x, roofTop);
        x += size(top.art).width;
      });
    }

    // Things on the street: beside the house if there is space, or under a window, but never in front of the door
    const places = [];
    for (let i = 0; i < squares; i++) if (i !== doorAt) places.push({ id: `square ${i}`, x: left + i * SQUARE + SQUARE / 2 });
    if (squares < 5) places.push({ id: 'left', x: left - 6 }, { id: 'right', x: left + width + 6 });
    const yards = [];
    for (let i = 0, count = number('yards', 1, 3); i < count; i++) {
      const yard = pick('yard', HOUSE_PARTS.yard.filter(part => !yards.includes(part)), `yard ${i}`), place = choose(`${name}|place ${i}`, places);
      if (!yard || yards.includes(yard)) break;
      yards.push(yard);
      places.splice(places.indexOf(place), 1);
      add('yard', yard, Math.round(place.x - size(yard.art).width / 2), 0);
    }

    const height = Math.max(...pieces.map(piece => piece.y + size(piece.art).height));
    const ids = {
      palette: palette.id, squares, floors, wall: wall.id, window: up.id, ground: ground.id, door: door.id, roof: roof.id,
      special: special?.id ?? [], tops: tops.map(part => part.id), yards: yards.map(part => part.id)
    };
    if (floors === 1) delete ids.window;
    return { ids, palette, pieces, height, wall: { left, width, height: wallTop } };
  }

  function mix(a, b) {
    const parts = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const other = parts(b);
    return `rgb(${parts(a).map((value, i) => Math.round((value + other[i]) / 2)).join()})`;
  }

  /** The color of every letter, except glass. */
  const colorsOf = palette => ({ ...HOUSE_COLORS, ...palette, v: mix(palette.W, palette.w) });

  /** Draw rows of letters, one frame. `x` and `bottom` are pixels of the canvas. */
  function drawArt(pen, art, x, bottom, colors, columns = Infinity) {
    const lines = rows(art);
    lines.forEach((line, row) => [...line].forEach((letter, column) => {
      if (letter === '.' || column >= columns) return;
      pen.fillStyle = colors[letter];
      pen.fillRect(x + column, bottom - lines.length + row, 1, 1);
    }));
  }

  /**
   * @returns {{ids: object, height: number, wallTop: number, windows: number, draw: (pen: CanvasRenderingContext2D, lights: boolean[], time?: number) => void, moves: boolean, moment: (time: number) => string}}
   *   `windows` is how many lights the house has. `time` is in milliseconds, and at 0 everything shows its first frame.
   *   `moment` gives the same text for two times if the house looks the same at both, so it does not have to be drawn again
   */
  function buildHouse(name, fixed) {
    const plan = planHouse(name, fixed), { palette, pieces, wall } = plan;
    const colors = colorsOf(palette);
    for (const piece of pieces) piece.frames = frames(piece.art);
    const frameAt = (piece, time) => piece.frames.length < 2 ? 0 : Math.floor(time / piece.speed) % piece.frames.length;
    const moving = pieces.filter(piece => piece.frames.length > 1);
    const shade = (pen, x, y, w, h) => { pen.fillStyle = 'rgba(10, 5, 25, 0.28)'; pen.fillRect(x, y, w, h); };
    return {
      ids: plan.ids, height: plan.height, wallTop: wall.height,
      windows: pieces.filter(piece => piece.slot !== 'wall' && piece.art.includes('G')).length,
      moves: moving.length > 0,
      moment: time => moving.map(piece => frameAt(piece, time)).join(),
      draw(pen, lights, time = 0) {
        pen.clearRect(0, 0, WIDTH, HEIGHT);
        let light = 0, shaded = false;
        for (const piece of pieces) {
          const { slot, x, y } = piece, art = piece.frames[frameAt(piece, time)];
          if (slot === 'wall') { // small tiles repeat until the square is full
            const tile = rows(art);
            for (let dy = 0; dy < SQUARE; dy += tile.length) for (let dx = 0; dx < SQUARE; dx += tile[0].length) drawArt(pen, art, x + dx, HEIGHT - y - dy, colors);
            continue;
          }
          if (!shaded) { // the light comes from the left, and the roof throws a shadow
            shade(pen, wall.left + wall.width - 4, HEIGHT - wall.height, 4, wall.height);
            shade(pen, wall.left, HEIGHT - wall.height, wall.width, 1);
            shaded = true;
          }
          const lit = piece.art.includes('G') && lights[light++]; // glass in any frame counts, so the lights stay with their windows
          drawArt(pen, art, x, HEIGHT - y, { ...colors, G: lit ? HOUSE_GLASS.lit : HOUSE_GLASS.dark });
        }
      }
    };
  }

  const api = { buildHouse, planHouse, drawArt, colorsOf, chance, rows, frames, size, WIDTH, HEIGHT, SQUARE };
  if (typeof module !== 'undefined') module.exports = api; else root.Houses = api;
})(globalThis);
