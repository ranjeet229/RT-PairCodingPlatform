import type { Server as SocketIOServer } from "socket.io";
import * as Y from "yjs";
import { applyAwarenessUpdate, encodeAwarenessUpdate } from "y-protocols/awareness";
import { Room } from "../models/Room.js";
import { User } from "../models/User.js";
import {
  loadRoomState,
  getRoomState,
  removeRoomState,
  encodeFullUpdate,
  type RoomState,
} from "../services/roomYjs.js";

/** One Yjs persistence listener per room (avoid duplicate broadcasts). */
const persistenceAttached = new Set<string>();

const SAVE_DEBOUNCE_MS = 2000;
function scheduleSave(roomId: string, state: RoomState): void {
  if (state.saveTimer) clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(async () => {
    state.saveTimer = null;
    try {
      const update = Y.encodeStateAsUpdate(state.ydoc);
      await Room.findOneAndUpdate(
        { roomId },
        { $set: { yjsState: Buffer.from(update), updatedAt: new Date() } },
        { upsert: true }
      );
    } catch (e) {
      console.error("Failed to persist Yjs state", roomId, e);
    }
  }, SAVE_DEBOUNCE_MS);
}

interface JoinPayload {
  roomId: string;
  username: string;
  clientId: string;
}

async function persistRoomAndDropState(roomId: string): Promise<void> {
  const state = getRoomState(roomId);
  if (!state) return;
  if (state.saveTimer) clearTimeout(state.saveTimer);
  try {
    const update = Y.encodeStateAsUpdate(state.ydoc);
    await Room.findOneAndUpdate(
      { roomId },
      { $set: { yjsState: Buffer.from(update) } },
      { upsert: true }
    );
  } catch (e) {
    console.error("persist on empty room", e);
  }
  persistenceAttached.delete(roomId);
  removeRoomState(roomId);
}

export function registerEditorSocket(io: SocketIOServer): void {
  io.on("connection", (socket) => {
    let currentRoomId: string | null = null;
    let currentUsername = "Anonymous";
    let currentClientId = socket.id;

    async function leaveCurrentRoom(): Promise<void> {
      if (!currentRoomId) return;
      const roomId = currentRoomId;
      const clientId = currentClientId;
      const username = currentUsername;
      currentRoomId = null;

      socket.to(roomId).emit("user_left", {
        socketId: socket.id,
        clientId,
        username,
      });

      await Room.updateOne({ roomId }, { $pull: { users: { clientId } } }).catch(
        () => undefined
      );

      await User.deleteMany({ socketId: socket.id }).catch(() => undefined);
      await socket.leave(roomId);

      const remaining = io.sockets.adapter.rooms.get(roomId)?.size ?? 0;
      if (remaining === 0) {
        await persistRoomAndDropState(roomId);
      }
    }

    socket.on("join_room", async (payload: JoinPayload, ack?: (e: unknown) => void) => {
      try {
        const roomId = String(payload?.roomId ?? "").trim();
        const username =
          String(payload?.username ?? "Anonymous").trim().slice(0, 64) || "Anonymous";
        const clientId = String(payload?.clientId ?? socket.id).slice(0, 128);

        if (!roomId || roomId.length > 128) {
          ack?.({ error: "Invalid room id" });
          return;
        }

        if (currentRoomId && currentRoomId !== roomId) {
          await leaveCurrentRoom();
        }

        currentRoomId = roomId;
        currentUsername = username;
        currentClientId = clientId;

        (socket.data as { username?: string; clientId?: string }).username =
          username;
        (socket.data as { username?: string; clientId?: string }).clientId =
          clientId;

        await socket.join(roomId);

        const state = await loadRoomState(roomId);

        if (!persistenceAttached.has(roomId)) {
          persistenceAttached.add(roomId);
          state.ydoc.on("update", () => {
            scheduleSave(roomId, state);
          });
        }

        await Room.findOneAndUpdate(
          { roomId },
          { $setOnInsert: { roomId, createdAt: new Date(), users: [] } },
          { upsert: true }
        );
        await Room.updateOne({ roomId }, { $pull: { users: { clientId } } });
        await Room.updateOne(
          { roomId },
          {
            $push: {
              users: { clientId, username, joinedAt: new Date() },
            },
          }
        );

        await User.findOneAndUpdate(
          { socketId: socket.id },
          {
            socketId: socket.id,
            username,
            roomId,
            clientId,
          },
          { upsert: true, new: true }
        );

        const fullUpdate = encodeFullUpdate(roomId);
        socket.emit("code_update", {
          update: Array.from(fullUpdate),
          sync: true,
        });

        const keys = [...state.awareness.getStates().keys()];
        const awarenessSnapshot = encodeAwarenessUpdate(
          state.awareness,
          keys.length ? keys : []
        );
        socket.emit("cursor_update", {
          update: Array.from(awarenessSnapshot),
        });

        socket.to(roomId).emit("user_joined", {
          socketId: socket.id,
          username,
          clientId,
          roomId,
        });

        const roomSockets = await io.in(roomId).fetchSockets();
        const peers = roomSockets
          .filter((s) => s.id !== socket.id)
          .map((s) => {
            const d = s.data as { username?: string; clientId?: string };
            return {
              socketId: s.id,
              username: d.username ?? "Anonymous",
              clientId: d.clientId ?? s.id,
            };
          });

        ack?.({ ok: true, roomId, peers });
      } catch (e) {
        console.error(e);
        ack?.({ error: String(e) });
      }
    });

    socket.on("code_change", (data: { update: number[] }) => {
      if (!currentRoomId || !data?.update?.length) return;
      const state = getRoomState(currentRoomId);
      if (!state) return;
      try {
        const u = new Uint8Array(data.update);
        Y.applyUpdate(state.ydoc, u, socket.id);
        socket.to(currentRoomId).emit("code_update", {
          update: Array.from(u),
          origin: socket.id,
        });
      } catch (e) {
        console.error("code_change apply failed", e);
      }
    });

    socket.on("cursor_move", (data: { update: number[] }) => {
      if (!currentRoomId || !data?.update?.length) return;
      const state = getRoomState(currentRoomId);
      if (!state) return;
      try {
        applyAwarenessUpdate(
          state.awareness,
          new Uint8Array(data.update),
          socket
        );
        socket.to(currentRoomId).emit("cursor_update", {
          update: data.update,
        });
      } catch (e) {
        console.error("cursor_move failed", e);
      }
    });

    socket.on("chat_message", (payload: { text?: string; username?: string }) => {
      if (!currentRoomId) return;
      const text = String(payload?.text ?? "").trim().slice(0, 4000);
      if (!text) return;
      const uname = String(payload?.username ?? currentUsername).slice(0, 64);
      io.to(currentRoomId).emit("chat_update", {
        socketId: socket.id,
        username: uname,
        text,
        ts: Date.now(),
      });
    });

    socket.on(
      "run_code",
      async (
        payload: { language?: string; code?: string },
        ack?: (r: unknown) => void
      ) => {
        if (!currentRoomId) {
          ack?.({ error: "Not in a room" });
          return;
        }
        const { runCode } = await import("../services/codeRunner.js");
        const lang = (payload?.language ?? "javascript") as
          | "javascript"
          | "python"
          | "java";
        const code = String(payload?.code ?? "");
        if (code.length > 500_000) {
          ack?.({ error: "Code too large" });
          return;
        }
        const result = await runCode(lang, code);
        ack?.(result);
      }
    );

    socket.on("leave_room", leaveCurrentRoom);
    socket.on("disconnect", leaveCurrentRoom);
  });
}
