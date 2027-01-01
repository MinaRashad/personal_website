/**
 * The TV in the middle, every phone connected to it. Built on connection.js (unchanged, from Mina's website).
 * Added here: a phone that refreshes, locks or loses Wi-Fi comes back by itself, and the TV recognizes it.
 */
const GAME = "draw", PREFIX = "rasma-";
// PeerJS 1.3.2 counts the bytes of emoji wrong, which damages the whole message. So everything travels as plain ASCII.
const pack = (d) => ({ j: JSON.stringify(d).replace(/[\u0080-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) });
const unpack = (m) => { try { return JSON.parse(m.j) || {}; } catch { return {}; } };
const HERE = location.pathname.split("/").at(-2); // which game this page is: menu, draw, phone, spy. Every message from the TV says it, and phones on another page follow.
class TvLink {
  constructor(code, { onHello, onMessage, onGone, onError }) {
    this.c = new PeerConnectionManager("TV", PREFIX + code);
    this.c.relayPeers = () => {}; // phones only need the TV, not each other
    this.c.registerReliableMessageHandler("hello", (m, from) => onHello(from, unpack(m)));
    this.c.registerGameHandler(GAME, (raw, from) => { const m = unpack(raw); if (m.do === "menu") { if (["lobby", "end"].includes(game.phase) && game.by(from)) this.open("menu"); } else onMessage(from, m); });
    this.c.onPeerDisconnected(onGone); this.c.onPeerError((e) => { if (e.type === "unavailable-id") setTimeout(() => location.reload(), 1500); onError(e); }); // the old page still has our name for a moment
  }
  ready() { return this.c.getPeerId(); }
  send(peer, data) { try { this.c.sendGameMessage(peer, GAME, pack({ g: HERE, ...data })); return true; } catch { return false; } }
  /** The TV and all phones go to another game. Same room, same seats. */
  open(g) { tell("going to " + g); for (const p of game.players) if (p.here) this.send(p.peer, { g }); setTimeout(() => { this.c.peer.destroy(); location.replace("../" + g + "/tv.html?room=" + ROOM); }, 400); }
}
const ROOM = /^[0-9a-f]{8}$/.test(new URLSearchParams(location.search).get("room") || "") ? new URLSearchParams(location.search).get("room") : [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");
class PhoneLink {
  /** onState: "connecting" | "open" | "lost", tries */
  constructor(code, { onOpen, onMessage, onState }) { Object.assign(this, { host: PREFIX + code, onOpen, onMessage, onState, tries: 0, run: 0 }); this.fresh(); this.connect();
    document.addEventListener("visibilitychange", () => { if (!document.hidden && this.open && Date.now() - (this.c.lastSeen[this.host] || 0) > 7000) this.c.dropPeer(this.host, this.c.peerConnections[this.host]); }); }
  fresh() {
    if (this.c) this.c.leaveGame("starting again");
    const c = this.c = new PeerConnectionManager("phone");
    c.registerGameHandler(GAME, (raw, from) => { const m = unpack(raw); if (c !== this.c || from !== this.host) return; if (m.g && m.g !== HERE) return location.replace("../" + m.g + "/?room=" + code + location.hash); this.onMessage(m);
      if (["lobby", "end"].includes(m.s) && !$("other")) $("main").append(el("button", { id: "other", textContent: "🎮 لعبة تانية", onclick: () => this.send({ do: "menu" }) })); });
    c.onPeerDisconnected((id) => { if (c === this.c && id === this.host) { this.open = false; this.onState("lost", this.tries); this.again(1000); } });
  }
  again(ms) { clearTimeout(this.timer); this.timer = setTimeout(() => this.connect(), ms); }
  async connect() {
    const run = ++this.run, c = this.c, wait = async (ok, ms) => { const end = Date.now() + ms; while (!ok()) { if (run !== this.run || Date.now() > end) return false; await new Promise((r) => setTimeout(r, 100)); } return true; };
    this.onState("connecting", this.tries);
    if (await wait(() => c.id && !c.peer.disconnected, 8000)) {
      c.connectToPeer(this.host, { force: true });
      const first = c.peerConnections[this.host], ok = () => c.peerConnections[this.host]?.open; // the TV may be changing games: when it says no, ask again soon
      if (await wait(() => ok() || (first && (first.closed || c.peerConnections[this.host] !== first)), 9000) && ok()) { this.tries = 0; this.open = true; this.onState("open", 0); return this.onOpen(); }
    }
    if (run !== this.run || this.open) return;
    const old = c.peerConnections[this.host]; if (old) { this.run++; delete c.peerConnections[this.host]; c.peer_ids = []; try { old.close(); } catch {} }
    this.tries++; this.onState("connecting", this.tries); this.fresh(); this.again(500);
  }
  hello(data) { this.c.sendReliableMessage(this.host, "hello", pack(data)).catch(() => {}); }
  send(data) { try { this.c.sendGameMessage(this.host, GAME, pack(data)); return true; } catch { return false; } }
}
