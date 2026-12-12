import type { Connection, PartyKitServer, Room } from "partykit/server";
import * as Y from "yjs";

interface CollabMessage {
  type: string;
  payload: any;
  room: string;
  userId: string;
}

export default class CollabServer implements PartyKitServer {
  rooms = new Map<string, { doc: Y.Doc; users: Map<string, any> }>();

  onConnect(ws: Connection, room: Room) {
    const roomId = room.id;

    if (!this.rooms.has(roomId)) {
      this.rooms.set(roomId, { doc: new Y.Doc(), users: new Map() });
    }

    const { users } = this.rooms.get(roomId)!;
    const userId = ws.id;

    users.set(userId, { connected: true, lastSeen: Date.now() });

    ws.send(JSON.stringify({ type: "welcome", userId, room: roomId }));
    room.broadcast(JSON.stringify({ type: "user-joined", userId }), [userId]);
  }

  onMessage(message: string | ArrayBuffer | ArrayBufferView, ws: Connection, room: Room) {
    try {
      const text =
        typeof message === "string"
          ? message
          : new TextDecoder().decode(
              message instanceof ArrayBuffer
                ? new Uint8Array(message)
                : new Uint8Array(message.buffer, message.byteOffset, message.byteLength)
            );
      const data: CollabMessage = JSON.parse(text);
      this.handleMessage(data, ws, room);
    } catch (error) {
      console.error("Invalid message:", error);
    }
  }

  handleMessage(data: CollabMessage, ws: Connection, room: Room) {
    const { type, payload, userId } = data;
    const entry = this.rooms.get(room.id);
    if (!entry) return;
    const { doc } = entry;

    switch (type) {
      case "awareness-update":
        room.broadcast(JSON.stringify({ type: "awareness", userId, payload }), [userId]);
        break;

      case "yjs-update":
        if (payload?.update) {
          const update = new Uint8Array(payload.update);
          Y.applyUpdate(doc, update);
          room.broadcast(JSON.stringify({ type: "yjs-update", userId, payload }), [userId]);
        }
        break;

      case "yjs-sync": {
        const state = Y.encodeStateAsUpdate(doc);
        ws.send(JSON.stringify({ type: "yjs-sync", state: Array.from(state) }));
        break;
      }

      case "cursor":
        room.broadcast(JSON.stringify({ type: "cursor", userId, payload }), [userId]);
        break;

      case "selection":
        room.broadcast(JSON.stringify({ type: "selection", userId, payload }), [userId]);
        break;
    }
  }

  onClose(ws: Connection, room: Room) {
    const entry = this.rooms.get(room.id);
    if (!entry) return;
    entry.users.delete(ws.id);
    room.broadcast(JSON.stringify({ type: "user-left", userId: ws.id }), [ws.id]);

    if (entry.users.size === 0) {
      this.rooms.delete(room.id);
    }
  }

  onError(_ws: Connection, error: Error, _room: Room) {
    console.error("PartyKit error:", error);
  }

  onRequest: PartyKitServer["onRequest"] = () => {
    return new Response("PartyKit WebSocket Server", { status: 200 });
  };
}
