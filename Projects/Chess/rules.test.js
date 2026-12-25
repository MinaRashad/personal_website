// Run with: node --test Projects/Chess/rules.test.js
const test = require("node:test");
const assert = require("node:assert");
const { Chess } = require("./rules.js");

// Count every possible game up to a depth. The right numbers are published at
// https://www.chessprogramming.org/Perft_Results
function perft(game, depth) {
  const moves = game.moves();
  if (depth === 1) return moves.length;
  let total = 0;
  for (const m of moves) {
    const next = Object.create(Chess.prototype);
    Object.assign(next, { board: game.board.slice(), turn: game.turn, castling: game.castling, ep: null, halfmoves: 0, history: [], seen: new Map() });
    next.countPosition = () => {}; next.moves = Chess.prototype.moves;
    next.ep = game.ep;
    next.place(m);
    for (const [sq, right] of [[60, "KQ"], [4, "kq"], [63, "K"], [56, "Q"], [7, "k"], [0, "q"]]) {
      if (m.from === sq || m.to === sq) for (const r of right) next.castling = next.castling.replace(r, "");
    }
    next.ep = m.double ? (m.from + m.to) / 2 : null;
    next.turn = game.turn === "w" ? "b" : "w";
    total += perft(next, depth - 1);
  }
  return total;
}
for (const [name, fen, depth, count] of [
  ["start", Chess.START, 3, 8902],
  ["castling and pins", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", 3, 97862],
  ["en passant", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 4, 43238],
  ["promotion", "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", 3, 9467],
  ["mixed", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 3, 62379]
]) test(`move count: ${name}`, () => assert.equal(perft(new Chess(fen), depth), count));

const play = (game, ...moves) => moves.map((m) =>
  game.move({ from: Chess.square(m), to: Chess.square(m.slice(2)), promotion: m[4] })?.san);

test("checkmate", () => {
  const g = new Chess();
  assert.deepEqual(play(g, "f2f3", "e7e5", "g2g4", "d8h4"), ["f3", "e5", "g4", "Qh4#"]);
  assert.deepEqual(g.result(), { winner: "b", reason: "checkmate" });
});
test("castling through move()", () => {
  const g = new Chess("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  assert.deepEqual(play(g, "e1g1", "e8c8"), ["O-O", "O-O-O"]);
  assert.equal(g.board[61], "R"); assert.equal(g.board[3], "r"); assert.equal(g.castling, "");
});
test("en passant and promotion through move()", () => {
  const g = new Chess("4k3/P2p4/8/4P3/8/8/8/4K3 b - - 0 1");
  assert.deepEqual(play(g, "d7d5", "e5d6"), ["d5", "exd6"]);
  assert.equal(g.board[Chess.square("d5")], null);
  assert.deepEqual(play(g, "e8f7", "a7a8q"), ["Kf7", "a8=Q"]);
});
test("illegal moves are refused", () => {
  const g = new Chess();
  assert.deepEqual(play(g, "e2e5", "e7e5", "e1e2"), [undefined, undefined, undefined]);
  assert.equal(g.turn, "w");
});
test("draws", () => {
  assert.equal(new Chess("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1").result().reason, "stalemate");
  assert.match(new Chess("7k/8/6K1/8/8/8/8/5B2 w - - 0 1").result().reason, /not enough/);
  assert.equal(new Chess("7k/8/6K1/8/8/8/8/5R2 w - - 0 1").result(), null);
  assert.match(new Chess("7k/8/6K1/8/8/8/8/5R2 w - - 100 90").result().reason, /50 moves/);
  const g = new Chess();
  play(g, "g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1");
  assert.equal(g.result(), null);
  play(g, "f6g8");
  assert.match(g.result().reason, /three times/);
});
test("moves say which piece moved", () => {
  assert.deepEqual(play(new Chess("4k3/8/8/8/8/8/4K3/R6R w - - 0 1"), "a1d1"), ["Rad1"]);
});
