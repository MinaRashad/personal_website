/**
 * Chess rules. Knows nothing about the page or the network.
 * Squares are numbers from 0 (a8) to 63 (h1), left to right and top to bottom.
 * Pieces are letters: PNBRQK for white, pnbrqk for black, null for empty.
 */
class Chess {
  static START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  static KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  static STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  static DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

  constructor(fen = Chess.START) {
    const [rows, turn, castling, ep, half] = fen.split(" ");
    this.board = [];
    for (const c of rows.replaceAll("/", "")) {
      if (/\d/.test(c)) for (let i = 0; i < +c; i++) this.board.push(null);
      else this.board.push(c);
    }
    this.turn = turn;
    this.castling = castling === "-" ? "" : castling;
    this.ep = ep === "-" ? null : Chess.square(ep);
    this.halfmoves = Number(half) || 0; // since the last capture or pawn move
    this.history = [];
    this.seen = new Map();
    this.countPosition();
  }

  static square(name) { return (8 - name[1]) * 8 + name.charCodeAt(0) - 97; }
  static squareName(s) { return "abcdefgh"[s % 8] + (8 - (s >> 3)); }
  static color(piece) { return piece && (piece < "a" ? "w" : "b"); }

  /** Every square a step or slide away, stopping at the first piece. */
  *reach(from, directions, slide) {
    for (const [dx, dy] of directions) {
      let x = from % 8 + dx, y = (from >> 3) + dy;
      while (x >= 0 && x < 8 && y >= 0 && y < 8) {
        const to = y * 8 + x;
        yield to;
        if (!slide || this.board[to]) break;
        x += dx; y += dy;
      }
    }
  }

  attacked(square, by) {
    const has = (directions, slide, kinds) => {
      for (const s of this.reach(square, directions, slide)) {
        const p = this.board[s];
        if (p && Chess.color(p) === by && kinds.includes(p.toLowerCase())) return true;
      }
      return false;
    };
    const down = by === "w" ? 1 : -1; // where an attacking pawn would stand
    return has([[1, down], [-1, down]], false, "p") || has(Chess.KNIGHT, false, "n") ||
      has(Chess.STRAIGHT, true, "rq") || has(Chess.DIAGONAL, true, "bq") ||
      has([...Chess.STRAIGHT, ...Chess.DIAGONAL], false, "k");
  }

  inCheck(color = this.turn) {
    return this.attacked(this.board.indexOf(color === "w" ? "K" : "k"), color === "w" ? "b" : "w");
  }

  /** Moves that follow how the pieces move, but may leave the king in check. */
  *candidates() {
    const me = this.turn, enemy = me === "w" ? "b" : "w";
    for (let from = 0; from < 64; from++) {
      const piece = this.board[from];
      if (Chess.color(piece) !== me) continue;
      const kind = piece.toLowerCase();

      if (kind === "p") {
        const up = me === "w" ? -8 : 8, row = from >> 3;
        const add = function* (to, extra) {
          if (to < 8 || to > 55) for (const promotion of "qrbn") yield { from, to, promotion, ...extra };
          else yield { from, to, ...extra };
        };
        if (!this.board[from + up]) {
          yield* add(from + up);
          if (row === (me === "w" ? 6 : 1) && !this.board[from + 2 * up]) yield { from, to: from + 2 * up, double: true };
        }
        for (const to of this.reach(from, [[1, up / 8], [-1, up / 8]], false)) {
          if (Chess.color(this.board[to]) === enemy) yield* add(to);
          else if (to === this.ep) yield { from, to, enPassant: true };
        }
        continue;
      }

      const directions = { n: Chess.KNIGHT, b: Chess.DIAGONAL, r: Chess.STRAIGHT }[kind] ||
        [...Chess.STRAIGHT, ...Chess.DIAGONAL];
      for (const to of this.reach(from, directions, "brq".includes(kind))) {
        if (Chess.color(this.board[to]) !== me) yield { from, to };
      }
      if (kind === "k") {
        const right = me === "w" ? "K" : "k", left = me === "w" ? "Q" : "q";
        const free = (...squares) => squares.every((s) => !this.board[s]);
        const safe = (...squares) => squares.every((s) => !this.attacked(s, enemy));
        if (this.castling.includes(right) && free(from + 1, from + 2) && safe(from, from + 1)) {
          yield { from, to: from + 2, castle: "O-O" };
        }
        if (this.castling.includes(left) && free(from - 1, from - 2, from - 3) && safe(from, from - 1)) {
          yield { from, to: from - 2, castle: "O-O-O" };
        }
      }
    }
  }

  /** All legal moves for the player whose turn it is. */
  moves() {
    const me = this.turn, board = this.board, legal = [];
    for (const move of this.candidates()) {
      this.board = board.slice();
      this.place(move);
      if (!this.inCheck(me)) legal.push(move);
      this.board = board;
    }
    return legal;
  }

  place({ from, to, promotion, enPassant, castle }) {
    const piece = this.board[from];
    this.board[to] = promotion ? (this.turn === "w" ? promotion.toUpperCase() : promotion) : piece;
    this.board[from] = null;
    if (enPassant) this.board[to + (this.turn === "w" ? 8 : -8)] = null;
    if (castle) {
      const [rook, target] = castle === "O-O" ? [to + 1, to - 1] : [to - 2, to + 1];
      this.board[target] = this.board[rook];
      this.board[rook] = null;
    }
  }

  /** Play a move. @returns {Object|null} The move with its written form in `san`, or null if it is not legal. */
  move({ from, to, promotion }) {
    const legal = this.moves();
    const move = legal.find((m) => m.from === from && m.to === to && m.promotion === promotion);
    if (!move) return null;
    let san = this.write(move, legal);
    const pawn = this.board[from].toLowerCase() === "p", capture = this.board[to] || move.enPassant;
    this.place(move);
    for (const [square, right] of [[60, "KQ"], [4, "kq"], [63, "K"], [56, "Q"], [7, "k"], [0, "q"]]) {
      if (from === square || to === square) for (const r of right) this.castling = this.castling.replace(r, "");
    }
    this.ep = move.double ? (from + to) / 2 : null;
    this.halfmoves = pawn || capture ? 0 : this.halfmoves + 1;
    this.turn = this.turn === "w" ? "b" : "w";
    this.countPosition();
    if (this.inCheck()) san += this.moves().length ? "+" : "#";
    const played = { ...move, san };
    this.history.push(played);
    return played;
  }

  write(move, legal) {
    if (move.castle) return move.castle;
    const piece = this.board[move.from].toUpperCase(), from = Chess.squareName(move.from);
    const takes = this.board[move.to] || move.enPassant ? "x" : "", to = Chess.squareName(move.to);
    if (piece === "P") return (takes && from[0]) + takes + to + (move.promotion ? "=" + move.promotion.toUpperCase() : "");
    // Say which piece moved if another one of the same kind could go there too.
    const twins = legal.filter((m) => m.to === move.to && m.from !== move.from && this.board[m.from] === this.board[move.from])
      .map((m) => Chess.squareName(m.from));
    let which = "";
    if (twins.length) {
      if (twins.every((t) => t[0] !== from[0])) which = from[0];
      else if (twins.every((t) => t[1] !== from[1])) which = from[1];
      else which = from;
    }
    return piece + which + takes + to;
  }

  countPosition() {
    // En passant only makes a position different if the capture is really possible.
    const ep = this.ep !== null && this.moves().some((m) => m.enPassant) ? this.ep : "-";
    this.position = [this.board.map((p) => p || ".").join(""), this.turn, this.castling, ep].join(" ");
    this.seen.set(this.position, (this.seen.get(this.position) || 0) + 1);
  }

  /** @returns {{winner: "w"|"b"|null, reason: string}|null} null while the game goes on. */
  result() {
    if (!this.moves().length) {
      return this.inCheck()
        ? { winner: this.turn === "w" ? "b" : "w", reason: "checkmate" }
        : { winner: null, reason: "stalemate" };
    }
    if (this.onlyKingsLeft()) return { winner: null, reason: "not enough pieces to win" };
    if (this.seen.get(this.position) >= 3) return { winner: null, reason: "the same position happened three times" };
    if (this.halfmoves >= 100) return { winner: null, reason: "50 moves without a capture or pawn move" };
    return null;
  }

  /** Kings alone, with one knight or bishop, or with bishops that all stand on the same colour. */
  onlyKingsLeft() {
    const rest = [];
    this.board.forEach((p, s) => { if (p && !"Kk".includes(p)) rest.push([p.toLowerCase(), ((s >> 3) + s) % 2]); });
    if (rest.length <= 1) return rest.every(([p]) => p === "n" || p === "b");
    return rest.every(([p, shade]) => p === "b" && shade === rest[0][1]);
  }
}

if (typeof module !== "undefined") module.exports = { Chess };
