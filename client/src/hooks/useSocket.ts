import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";

const DEFAULT_URL = "http://localhost:4000";

/**
 * Single Socket.IO connection for the app (created once per hook instance).
 */
export function useSocket(): { socket: Socket; connected: boolean } {
  const url = import.meta.env.VITE_SERVER_URL ?? DEFAULT_URL;
  const [socket] = useState(() =>
    io(url, {
      transports: ["websocket", "polling"],
      autoConnect: true,
    })
  );
  const [connected, setConnected] = useState(socket.connected);

  useEffect(() => {
    const onConnect = (): void => setConnected(true);
    const onDisconnect = (): void => setConnected(false);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    setConnected(socket.connected);
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, [socket]);

  return { socket, connected };
}
