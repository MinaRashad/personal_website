# Multiplayer

Shared code for the peer-to-peer games on this site. Players connect directly to each other. PeerJS's public server is only used to introduce them.

- `connection.js`: connections between browsers. Ultra Poker uses this directly.
- `room.js`: rooms, players, messages, secrets and fair random numbers. New games should use this.
- `qrcode.js`: QR codes for invite links.
- `room.test.js`: tests, with a pretend network from `fake-network.js`. Run `node --test multiplayer/room.test.js`.

## Making a game

```html
<script src="https://cdn.jsdelivr.net/npm/peerjs@1.3.2/dist/peerjs.min.js"></script>
<script src="../../multiplayer/connection.js"></script>
<script src="../../multiplayer/room.js"></script>
```

```js
const room = new Room("my-game", { name: "Mina", minPlayers: 2, maxPlayers: 6 });

room.on("players", (players) => showLobby(players));
room.on("start", ({ players, options }) => startGame(players, options));
room.on("leave", (player) => removePlayer(player));
room.on("closed", (reason) => showMessage(reason));
room.onMessage("move", (data, player) => applyMove(player, data));

const code = Room.codeFromUrl();
if (code) await room.join(code);          // opened an invite link
else { await room.create(); show(room.link); }

await room.start({ rounds: 3 });          // only the creator
room.send("move", { x: 1, y: 2 });        // everyone else gets it
room.send("hint", "a cat", player.id);    // only one player gets it
```

`send` does not call your own handler, so apply your own move yourself.

## Invites from the chat

The buttons on the chat page choose a room code, post the invite link and open the game with `?host=CODE`. A game supports this by making its room at once with that code:

```js
const hostCode = PeerConnectionManager.takeHostCode(); // null when opened normally
const room = new Room("my-game", { name, code: hostCode });
if (hostCode) await room.create();
```

## Secrets and dice

```js
const random = await room.fairRandom();   // everyone calls it at the same point
const dice = Math.floor(random() * 6) + 1; // same result for everyone

await room.fairRandom({ timeout: 3000 }); // fails if someone waits too long to reveal

await room.commit("hand", ["rock"]);      // locked in, but hidden
await room.committed(other.id, "hand");   // wait for the other player
room.reveal("hand");
await room.revealed(other.id, "hand");    // fails if they changed it
```

## Limits

- Players can see each other's IP address, like in any peer-to-peer game.
- Some strict networks (offices, universities) block direct connections.
- There is no reconnecting: refreshing the page means leaving the game.
- Messages can be trusted to come from the right player, but not to be legal moves. Each game must check them.
- With `fairRandom`, a player can still quit after seeing the result.
