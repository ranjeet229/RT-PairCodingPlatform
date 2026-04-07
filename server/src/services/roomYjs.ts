import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { Room } from "../models/Room.js";

/** In-memory collaboration state for one room */
export interface RoomState {
  ydoc: Y.Doc;
  awareness: Awareness;
  saveTimer: ReturnType<typeof setTimeout> | null;
}

const rooms = new Map<string, RoomState>();

function createEmptyState(): RoomState {
  const ydoc = new Y.Doc();
  const awareness = new Awareness(ydoc);
  return { ydoc, awareness, saveTimer: null };
}

/**
 * Load or create in-memory Yjs state, hydrating from MongoDB on first load.
 */
export async function loadRoomState(roomId: string): Promise<RoomState> {
  let state = rooms.get(roomId);
  if (state) return state;

  const dbRoom = await Room.findOne({ roomId });
  state = createEmptyState();
  if (dbRoom?.yjsState && dbRoom.yjsState.length > 0) {
    Y.applyUpdate(state.ydoc, new Uint8Array(dbRoom.yjsState));
  }
  rooms.set(roomId, state);
  return state;
}

export function getRoomState(roomId: string): RoomState | undefined {
  return rooms.get(roomId);
}

export function removeRoomState(roomId: string): void {
  const state = rooms.get(roomId);
  if (!state) return;
  if (state.saveTimer) clearTimeout(state.saveTimer);
  state.awareness.destroy();
  state.ydoc.destroy();
  rooms.delete(roomId);
}

export function encodeFullUpdate(roomId: string): Uint8Array {
  const state = rooms.get(roomId);
  if (!state) return new Uint8Array();
  return Y.encodeStateAsUpdate(state.ydoc);
}
