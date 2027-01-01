/** The game menu on the TV. Seats and names come from the drawing game; anyone who sits can choose a game. */
if (typeof module !== "undefined") globalThis.Game = require("../draw/game.js").Game;
const GAMES = [
  { id: "draw", icon: "🎨", name: "ارسم وخمّن", min: 2, about: "واحد يرسم والباقي يخمّن" },
  { id: "phone", icon: "☎️", name: "التليفون الخربان", min: 3, about: "اكتب، ارسم، وشوف وصلت لإيه" },
  { id: "spy", icon: "🕵️", name: "مين الجاسوس؟", min: 3, about: "كلكم عارفين المكان، إلا واحد" }
];
class Menu extends Game {
  constructor(o) { super({ words: {}, ...o }); this.chosen = null; }
  act(peer, m) {
    const p = this.by(peer); if (!p || !m || typeof m !== "object" || this.chosen) return false;
    if (m.do === "quit") { this.players = this.players.filter((x) => x !== p); return true; }
    const g = m.do === "play" && GAMES.find((x) => x.id === m.id); if (!g || this.here.length < g.min) return false;
    this.chosen = g; this.onEvent("chosen", g); return true;
  }
  view(p) { const n = this.here.length; return { s: "menu", left: 0, n, me: { avatar: p.avatar, color: p.color, name: p.name }, games: GAMES.map((g) => ({ ...g, ok: n >= g.min })) }; }
}
if (typeof module !== "undefined") module.exports = { Menu, GAMES };
