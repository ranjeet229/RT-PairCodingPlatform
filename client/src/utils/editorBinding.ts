import * as Y from "yjs";
import { mergeUpdates } from "yjs";
import {
  encodeAwarenessUpdate,
  applyAwarenessUpdate,
} from "y-protocols/awareness";
import type { Awareness } from "y-protocols/awareness";
import type { Socket } from "socket.io-client";

const CLIENT_ID_KEY = "paircoding_client_id";

/** Stable id for Yjs + awareness across reloads in this tab */
export function getStableClientId(): string {
  let id = sessionStorage.getItem(CLIENT_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(CLIENT_ID_KEY, id);
  }
  return id;
}

/** Deterministic color for a string (used for avatars / cursor legend) */
export function colorFromId(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = id.charCodeAt(i) + ((h << 5) - h);
  }
  const hue = Math.abs(h) % 360;
  return `hsl(${hue}, 65%, 55%)`;
}

/** Origin tag so we do not echo remote Yjs / awareness updates back to the server */
export const YJS_REMOTE = "yjs-socket-remote";
export const AWARENESS_REMOTE = "awareness-socket-remote";

/**
 * Wire Yjs document to Socket.IO: outgoing updates (debounced) and incoming applies.
 */
export function bindYjsToSocket(
  ydoc: Y.Doc,
  socket: Socket,
  debounceMs = 16
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: Uint8Array | null = null;

  const flush = (): void => {
    timer = null;
    if (pending && pending.length > 0) {
      socket.emit("code_change", { update: Array.from(pending) });
      pending = null;
    }
  };

  const onLocalUpdate = (update: Uint8Array, origin: unknown): void => {
    if (origin === YJS_REMOTE) return;
    if (pending) {
      pending = mergeUpdates([pending, update]);
    } else {
      pending = update;
    }
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, debounceMs);
  };

  ydoc.on("update", onLocalUpdate);

  const onRemote = (msg: { update: number[]; sync?: boolean }): void => {
    if (!msg?.update?.length) return;
    Y.applyUpdate(ydoc, new Uint8Array(msg.update), YJS_REMOTE);
  };

  socket.on("code_update", onRemote);

  return () => {
    ydoc.off("update", onLocalUpdate);
    socket.off("code_update", onRemote);
    if (timer) clearTimeout(timer);
    flush();
  };
}

/**
 * Wire Awareness to Socket.IO with light client-side throttle for cursor traffic.
 */
export function bindAwarenessToSocket(
  awareness: Awareness,
  socket: Socket,
  throttleMs = 32
): () => void {
  let last = 0;
  let raf: number | null = null;

  const pending = new Set<number>();

  const send = (): void => {
    raf = null;
    const now = performance.now();
    if (now - last < throttleMs) {
      raf = requestAnimationFrame(send);
      return;
    }
    last = now;
    const clients = [...pending];
    pending.clear();
    if (!clients.length) return;
    const enc = encodeAwarenessUpdate(awareness, clients);
    if (enc.length > 0) {
      socket.emit("cursor_move", { update: Array.from(enc) });
    }
  };

  const onUpdate = (
    { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown
  ): void => {
    if (origin === AWARENESS_REMOTE) return;
    const changed = added.concat(updated, removed);
    if (!changed.includes(awareness.clientID)) return;
    changed.forEach((c) => pending.add(c));
    if (raf !== null) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(send);
  };

  awareness.on("update", onUpdate);

  const onRemote = (msg: { update: number[] }): void => {
    if (!msg?.update?.length) return;
    applyAwarenessUpdate(
      awareness,
      new Uint8Array(msg.update),
      AWARENESS_REMOTE
    );
  };

  socket.on("cursor_update", onRemote);

  return () => {
    awareness.off("update", onUpdate);
    socket.off("cursor_update", onRemote);
    if (raf !== null) cancelAnimationFrame(raf);
  };
}
