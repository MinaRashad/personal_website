/**
 * Peer-to-peer connections shared by every multiplayer game on the site.
 * New games should use Room (room.js), which is built on top of this.
 * Needs PeerJS to be loaded first.
 */
class PeerConnectionManager {
  /** A peer silent this long (three missed heartbeats) is treated as gone. */
  static PEER_TIMEOUT_MS = 15000;
  /** Message types used by this class, so games cannot use them as reliable types. */
  static RESERVED_TYPES = new Set([
    "message", "heartbeat", "reliable_ack", "nameChange", "game_message", "closeConnections", "request_peers", "peers"
  ]);

  /**
   * 
   * @param {string|null} name The name of the game
   * @param {string|null} id Use this ID instead of a random one. See takeHostCode.
   */
  constructor(name=null, id=null) {

    // Network information
    /** @type {string[]} */
    this.peer_ids = [];
    /** @type {Record<string, {send: (data: string) => void}>} */
    this.peerConnections = {};
    this.peerConnectionDirections = {};
    /** @type {Record<string, string>} */
    this.peerNames = {};
    /** @type {Record<string, number>} */
    this.lastSeen = {};
    this.leader = null; // if the leader is null, then I am the leader.

    // My information
    /** @type {Peer} */
    this.peer = id ? new Peer(id) : new Peer();
    this.reconnectTries = 0;
    /** @type {string} */
    this.id = null
    /** @type {string[]} */
    this.log = [];
    this.name = name;
    this.canConnect = true
    this.hasLeftGame = false;
    /** Set to true to print every message to the console. */
    this.debug = false;
    // Handlers for messages sent with sendReliableMessage, by message type.
    this.reliableMessageHandlers = new Map();
    this.gameMessageHandlers = new Map();
    // Outgoing messages stay here until the intended peer acknowledges them.
    this.pendingReliableMessages = new Map();
    // Remember received transfer IDs so retries are acknowledged but not processed twice.
    this.receivedReliableMessages = new Set();
    // Add a local counter to the sender ID and timestamp to distinguish transfers.
    this.reliableMessageCounter = 0;
    // Called with a peer ID when its connection is lost (closed, errored or silent).
    this.peerDisconnectedListeners = [];
    // Called with a PeerJS error, for example when a room ID does not exist.
    this.peerErrorListeners = [];


    this.initialize(); // call the initialize method to set up event listeners
  }

  initialize() {
    // set up event listeners for incoming connections
    this.peer.on('open', (id) => {
        this.id = id;
        this.reconnectTries = 0;
        this.logMessage("INFO", `Peer initialized with id: ${id}`, "System");
    });
    this.peer.on('connection', (conn) => {
      if (!this.canConnect){
        conn.close()
        return
      }
      this.registerPeerConnection(conn, "incoming");
    });
    this.peer.on('error', (error) => {
      this.logMessage("ERROR", `${error.type || "error"}: ${error.message || error}`, "System");
      for (const listener of this.peerErrorListeners) listener(error);
    });
    this.peer.on('disconnected', () => {
      this.logMessage("INFO", "Peer disconnected", "System");
      this.reconnect();
    });


    // send heartbeat messages to all connected peers every 5 seconds;
    // a peer silent for three heartbeats is treated as disconnected.
    setInterval(() => {
      const now = Date.now();
      for (const peer_id of [...this.peer_ids]) {
        if (now - (this.lastSeen[peer_id] ?? now) > PeerConnectionManager.PEER_TIMEOUT_MS) {
          this.dropPeer(peer_id, this.peerConnections[peer_id]);
          continue;
        }
        this.heartbeat(peer_id);
      }
    }, 5000);
  }

  /**
   * Go back to the PeerJS server with the same ID, so an invite link keeps working.
   * Browsers slow down hidden tabs, and the server forgets players who are silent for too long.
   */
  reconnect() {
    if (this.hasLeftGame || !this.canConnect || !this.id) return;
    // The first try is immediate, because timers are slow in a hidden tab
    setTimeout(() => {
      if (!this.hasLeftGame && this.peer.disconnected && !this.peer.destroyed) this.peer.reconnect();
    }, this.reconnectTries++ ? 3000 : 0);
  }

  /**
   * The chat page opens a game with ?host=CODE after it posted an invite link with that code.
   * Returns the code once and removes it from the address, so a refresh does not use it again.
   * @returns {string|null}
   */
  static takeHostCode() {
    const url = new URL(location.href), code = url.searchParams.get("host");
    if (!code) return null;
    url.searchParams.delete("host");
    try { history.replaceState(null, "", url); } catch { /* opened as a file */ }
    return /^[0-9a-f-]{36}$/.test(code) ? code : null;
  }

  /** Show a message in the tab's title until the player comes back to the tab. */
  static callBack(message) {
    if (!document.hidden || PeerConnectionManager.oldTitle) return;
    PeerConnectionManager.oldTitle = document.title;
    document.title = message;
    document.addEventListener("visibilitychange", () => {
      document.title = PeerConnectionManager.oldTitle;
      PeerConnectionManager.oldTitle = null;
    }, { once: true });
  }

  /**
   * Listen for lost peers.
   * @param {(peer_id: string) => void} listener
   */
  onPeerDisconnected(listener) {
    this.peerDisconnectedListeners.push(listener);
  }

  /**
   * Listen for PeerJS errors.
   * @param {(error: {type?: string, message?: string}) => void} listener
   */
  onPeerError(listener) {
    this.peerErrorListeners.push(listener);
  }

  /**
   * Forget a peer whose connection was lost and tell the listeners.
   * @param {string} peer_id
   * @param {Object} conn The connection that was lost; ignored if it was already replaced.
   */
  dropPeer(peer_id, conn) {
    if (!conn || this.peerConnections[peer_id] !== conn) return;
    delete this.peerConnections[peer_id];
    delete this.peerConnectionDirections[peer_id];
    this.peer_ids = this.peer_ids.filter((id) => id !== peer_id);
    try { conn.close(); } catch { /* already closed */ }
    this.logMessage("INFO", `Lost connection to peer ${peer_id}`, "System");
    if (this.hasLeftGame) return;
    for (const listener of this.peerDisconnectedListeners) {
      try { listener(peer_id); } catch (error) {
        this.logMessage("ERROR", `Disconnect handler failed: ${error.message || error}`, "System");
      }
    }
  }

  getPeerId() {
    // wait for the peer to be initialized and return the id
    return new Promise((resolve) => {
      const checkId = () => {
        if (this.id) {
          resolve(this.id);
        } else {
          setTimeout(checkId, 100);
        }
      };
      checkId();
    });
}

  /**
   * @param {string} peer_id
   * @returns {void}
   */
  connectToPeer(peer_id, { force = false } = {}) {
    if (!peer_id || peer_id === this.id) return;
    const preferredDirection = this.id < peer_id ? "outgoing" : "incoming";
    if (this.peerConnections[peer_id]) return; // one connection is enough, whoever opened it
    const initialRoomConnection = this.leader === null && this.peer_ids.length === 0;
    if (!force && !initialRoomConnection && preferredDirection !== "outgoing") return;

    const conn = this.peer.connect(peer_id, { reliable: true }); // keeps messages in order
    this.registerPeerConnection(conn, "outgoing");

    // Guests explicitly connect to the room owner's shared ID.
    if ((force || initialRoomConnection) && this.leader === null) {
      this.leader = peer_id;
      this.logMessage("INFO", `Set leader to ${peer_id}`, "System");
    }
  }

  /** Keep exactly one PeerJS connection per peer, even if both sides connect at the same time. */
  registerPeerConnection(conn, direction) {
    const peer_id = conn.peer;
    const preferredDirection = this.id < peer_id ? "outgoing" : "incoming";
    const previous = this.peerConnections[peer_id];
    const previousDirection = this.peerConnectionDirections[peer_id];
    if (previous && previous !== conn && previous.open) {
      if (previousDirection === preferredDirection || direction !== preferredDirection) {
        conn.close();
        return;
      }
    }

    if (!this.peer_ids.includes(peer_id)) this.peer_ids.push(peer_id);
    this.peerConnections[peer_id] = conn;
    this.peerConnectionDirections[peer_id] = direction;
    // Close the old connection only after replacing it, or it would count as the peer leaving.
    if (previous && previous !== conn) previous.close();
    this.lastSeen[peer_id] = Date.now();
    this.logMessage("INFO", `Connected to peer ${peer_id}`, "System");

    conn.on('data', (data) => {
      if (this.peerConnections[peer_id] !== conn) return;
      this.receiveMessage({...data, from: peer_id});
    });
    conn.on('open', () => {
      if (this.peerConnections[peer_id] !== conn) return;
      if (direction === "incoming") this.relayPeers();
      this.sendName(peer_id, this.name);
    });
    conn.on('close', () => this.dropPeer(peer_id, conn));
    conn.on('error', () => this.dropPeer(peer_id, conn));
  }

  /**
   * @param {string} peer_id
   * @param {string} message
   * @returns {void}
   */
  sendMessage(peer_id, message) {
    if (!this.peerConnections[peer_id]) {
      this.logMessage("ERROR", `Not connected to peer ${peer_id}`, "System");
      return;
    }
    this.peerConnections[peer_id]
            .send({type: "message", message: message});
  }
  
  sendToAll(message) {
    this.logMessage("MESSAGE", message, this.id);

    for (const peer_id of this.peer_ids) {
      this.sendMessage(peer_id, message);
    }
  }

  registerReliableMessageHandler(type, handler) {
    if (typeof type !== "string" || !type || PeerConnectionManager.RESERVED_TYPES.has(type)) {
      throw new TypeError(`Invalid reliable message type: ${type}`);
    }
    this.reliableMessageHandlers.set(type, handler);
  }

  registerGameHandler(gameName, handler) {
    if (typeof gameName !== "string" || !gameName || typeof handler !== "function") {
      throw new TypeError("A game name and message handler are required.");
    }
    this.gameMessageHandlers.set(gameName, handler);
  }

  sendGameMessage(peer_id, gameName, payload) {
    const connection = this.peerConnections[peer_id];
    if (!connection || !connection.open) {
      throw new Error(`Not connected to peer ${peer_id}`);
    }
    connection.send({ type: "game_message", game: gameName, payload });
  }

  /**
   * Close this client's peer connections and leave the peer network.
   * @param {string} reason
   * @returns {void}
   */
  leaveGame(reason) {
    if (this.hasLeftGame) return;
    this.hasLeftGame = true;
    this.canConnect = false;
    this.logMessage("ERROR", `Leaving game: ${reason}`, "System");

    for (const connection of Object.values(this.peerConnections)) {
      connection.close();
    }
    this.peer_ids = [];
    this.peerConnections = {};
    this.peer.destroy();
  }

  /**
   * Send a message and wait for the receiving peer to acknowledge it.
   * Retries use the same transfer ID so the receiver can recognize duplicates.
   * @param {string} peer_id
   * @param {string} type A type the receiver registered with registerReliableMessageHandler.
   * @param {Object} payload
   * @returns {Promise<void>}
   */
  sendReliableMessage(peer_id, type, payload) {
    if (typeof type !== "string" || !type || PeerConnectionManager.RESERVED_TYPES.has(type)) {
      return Promise.reject(new TypeError(`Invalid reliable message type: ${type}`));
    }

    if (!this.peerConnections[peer_id]) {
      return Promise.reject(new Error(`Not connected to peer ${peer_id}`));
    }

    const transferId = `${this.id}-${Date.now()}-${++this.reliableMessageCounter}`;
    const message = { ...payload, type, transferId };

    return new Promise((resolve, reject) => {
      // Keep the message and its promise callbacks until an ACK arrives or retries run out.
      const pending = { peer_id, message, resolve, reject, attempts: 0, timer: null };
      this.pendingReliableMessages.set(transferId, pending);

      const transmit = () => {
        try {
          pending.attempts += 1;
          // Look the connection up every time: it may have been replaced since the last try.
          const connection = this.peerConnections[peer_id];
          if (connection?.open) connection.send(message);
          // A synchronous/in-memory receiver may already have acknowledged during send().
          if (!this.pendingReliableMessages.has(transferId)) return;
          pending.timer = setTimeout(() => {
            if (pending.attempts >= 4) {
              this.pendingReliableMessages.delete(transferId);
              reject(new Error(`No acknowledgement from peer ${peer_id} for ${type}`));
              return;
            }
            transmit();
          }, 1000);
        } catch (error) {
          clearTimeout(pending.timer);
          this.pendingReliableMessages.delete(transferId);
          reject(error);
        }
      };

      transmit();
    });
  }

  /**
   * Acknowledge every delivery, including retries, but run the handler only once.
   * The ACK means the message was received; the handler may continue processing afterward.
   * @param {Object} message
   */
  receiveReliableMessage(message) {
    if (typeof message.transferId !== "string") {
      this.logMessage("ERROR", `Missing transfer ID for ${message.type}`, "System");
      return;
    }

    const receivedKey = `${message.from}:${message.transferId}`;
    const connection = this.peerConnections[message.from];
    if (!connection) {
      this.logMessage("ERROR", `No connection to acknowledge peer ${message.from}`, "System");
      return;
    }

    try {
      connection.send({ type: "reliable_ack", transferId: message.transferId });
    } catch (error) {
      this.logMessage("ERROR", `Could not acknowledge ${message.type}: ${error.message || error}`, "System");
    }
    // If an ACK was lost, the sender retries do not apply the same deck layer twice.
    if (this.receivedReliableMessages.has(receivedKey)) return;
    this.receivedReliableMessages.add(receivedKey);

    const handler = this.reliableMessageHandlers.get(message.type);
    if (!handler) {
      this.logMessage("ERROR", `No handler registered for ${message.type}`, "System");
      return;
    }

    try {
      Promise.resolve(handler(message, message.from)).catch((error) => {
        this.logMessage("ERROR", `Failed to process ${message.type}: ${error.message || error}`, "System");
      });
    } catch (error) {
      this.logMessage("ERROR", `Failed to process ${message.type}: ${error.message || error}`, "System");
    }
  }

  /**
   * @param {string} peer_id
   * @returns {void}
   */
  heartbeat(peer_id) {
    const connection = this.peerConnections[peer_id];
    if (connection && connection.open) connection.send({type: "heartbeat"});
  }

  /**
   * @description Relay the list of connected peers to all connected peers
   * @returns {void}
   */
  relayPeers() {
    for (const peer_id of new Set(this.peer_ids)) {
      const connection = this.peerConnections[peer_id];
      if (!connection || !connection.open) continue;
      connection.send({type: "peers", peers: [...new Set(this.peer_ids)], names: this.peerNames});
    }
  }

  closeConnections(from){
    if(from == this.leader) this.canConnect = false
  }

  updateName(peer_id, name) {
    this.peerNames[peer_id] = name;
  }
  sendName(peer_id, name) {
    this.peerConnections[peer_id]
            .send({type: "nameChange", name: name});
  }

  logMessage(type, message, from) {
    this.log.push(`[${type}] ${from}: ${message}`);
  }
  
      
/**
 * 
 * @param {Object} message 
 * @returns {void}
 */
 receiveMessage(message) {
    if (this.debug) console.log(message);

    switch (message.type) {
      case "message":
        this.logMessage("MESSAGE", message.message, message.from);
        break;
      case "heartbeat":
        break;
      case "reliable_ack": {
        // Only the peer we sent this transfer to may complete its pending send.
        const pending = this.pendingReliableMessages.get(message.transferId);
        if (pending && pending.peer_id === message.from) {
          clearTimeout(pending.timer);
          this.pendingReliableMessages.delete(message.transferId);
          pending.resolve();
        }
        break;
      }
      case "nameChange":
        this.updateName(message.from, message.name);
        this.logMessage("INFO", `Peer ${message.from} changed name to ${message.name}`, "System");
        break;
      case "game_message": {
        const handler = this.gameMessageHandlers.get(message.game);
        if (!handler) {
          this.logMessage("ERROR", `No handler registered for game ${message.game}`, message.from);
          break;
        }
        try {
          Promise.resolve(handler(message.payload, message.from)).catch((error) => {
            this.logMessage("ERROR", `Game ${message.game} message failed: ${error.message || error}`, "System");
          });
        } catch (error) {
          this.logMessage("ERROR", `Game ${message.game} message failed: ${error.message || error}`, "System");
        }
        break;
      }
      case "closeConnections":
        this.closeConnections(message.from)
        break;
      case "request_peers":
        // A peer is requesting the list of peers
        this.peerConnections[message.from]
            .send({type: "peers", peers: this.peer_ids, names: {...this.peerNames, [this.id]: this.name}});
        break;
      case "peers":
        // A list of peers that host has
        if (Array.isArray(message.peers)) {
          for (const peer_id of message.peers) {
            if (!this.peer_ids.includes(peer_id) && peer_id !== this.id) {
              this.connectToPeer(peer_id);
            }
            if (message.names && message.names[peer_id]) {
              this.updateName(peer_id, message.names[peer_id]);
            }
          }
        }
        break;
      default:
        if (this.reliableMessageHandlers.has(message.type)) {
          this.receiveReliableMessage(message);
          break;
        }
        this.logMessage("ERROR", `Unknown message type: ${message.type}`, "System");
    }
    if (message.from) this.lastSeen[message.from] = Date.now();



 }
}

if (typeof module !== "undefined") module.exports = { PeerConnectionManager };
