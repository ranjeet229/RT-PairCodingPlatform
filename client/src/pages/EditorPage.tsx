import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { useSocket } from "../hooks/useSocket";
import {
  bindYjsToSocket,
  bindAwarenessToSocket,
} from "../utils/editorBinding";
import Room from "../components/Room";
import CollabEditor from "../components/Editor";
import UserList, { type ListedUser } from "../components/UserList";

type Lang = "javascript" | "python" | "java";

function stableClientId(): string {
  const k = "paircoding_client_id";
  let id = sessionStorage.getItem(k);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(k, id);
  }
  return id;
}

function colorFromId(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = id.charCodeAt(i) + ((h << 5) - h);
  }
  const hue = Math.abs(h) % 360;
  return `hsl(${hue}, 65%, 55%)`;
}

interface ChatMsg {
  socketId: string;
  username: string;
  text: string;
  ts: number;
}

interface PeerMeta {
  socketId: string;
  clientId: string;
  username: string;
}

export default function EditorPage(): JSX.Element {
  const { roomId: roomParam } = useParams();
  const location = useLocation();
  const roomId = roomParam ? decodeURIComponent(roomParam) : "";

  const usernameFromNav = (location.state as { username?: string } | null)
    ?.username;
  const [username] = useState(
    () =>
      usernameFromNav ??
      sessionStorage.getItem("paircoding_username") ??
      "Anonymous"
  );

  const clientId = useMemo(() => stableClientId(), []);
  const userColor = useMemo(() => colorFromId(clientId), [clientId]);

  const { socket, connected } = useSocket();
  const [joined, setJoined] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [language, setLanguage] = useState<Lang>("javascript");
  const [output, setOutput] = useState("");
  const [running, setRunning] = useState(false);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  /** Keyed by stable `clientId` so multiple tabs / reconnects don’t duplicate names. */
  const [peers, setPeers] = useState<Map<string, PeerMeta>>(new Map());
  const [toast, setToast] = useState<string | null>(null);

  const collab = useMemo(() => {
    const d = new Y.Doc();
    return { ydoc: d, awareness: new Awareness(d) };
  }, [roomId]);
  const { ydoc, awareness } = collab;

  const unbindRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!connected || !roomId) return;
    setJoinError(null);
    socket.emit(
      "join_room",
      { roomId, username, clientId },
      (
        ack: {
          ok?: boolean;
          error?: string;
          roomId?: string;
          peers?: PeerMeta[];
        }
      ) => {
        if (ack?.error) {
          setJoinError(ack.error);
          setJoined(false);
          return;
        }
        if (ack?.peers?.length) {
          setPeers((prev) => {
            const n = new Map(prev);
            for (const p of ack.peers!) {
              n.set(p.clientId, p);
            }
            return n;
          });
        }
        setJoined(true);
      }
    );
  }, [connected, roomId, username, clientId, socket]);

  useEffect(() => {
    if (!joined) return;
    const unbindY = bindYjsToSocket(ydoc, socket);
    const unbindA = bindAwarenessToSocket(awareness, socket);
    unbindRef.current = () => {
      unbindY();
      unbindA();
    };
    return () => {
      unbindRef.current?.();
      unbindRef.current = null;
    };
  }, [joined, ydoc, awareness, socket]);

  useEffect(() => {
    const onUserJoined = (p: {
      socketId: string;
      clientId: string;
      username: string;
    }): void => {
      setPeers((prev) => {
        const n = new Map(prev);
        n.set(p.clientId, {
          socketId: p.socketId,
          clientId: p.clientId,
          username: p.username,
        });
        return n;
      });
      setToast(`${p.username} joined`);
      window.setTimeout(() => setToast(null), 3200);
    };
    const onUserLeft = (p: {
      socketId: string;
      clientId: string;
      username: string;
    }): void => {
      setPeers((prev) => {
        const n = new Map(prev);
        n.delete(p.clientId);
        return n;
      });
      setToast(`${p.username} left`);
      window.setTimeout(() => setToast(null), 3200);
    };
    const onChat = (m: ChatMsg): void => {
      setChat((c) => [...c.slice(-200), m]);
    };
    socket.on("user_joined", onUserJoined);
    socket.on("user_left", onUserLeft);
    socket.on("chat_update", onChat);
    return () => {
      socket.off("user_joined", onUserJoined);
      socket.off("user_left", onUserLeft);
      socket.off("chat_update", onChat);
    };
  }, [socket]);

  useEffect(() => {
    if (!joined || !socket.id) return;
    const sid = socket.id;
    setPeers((prev) => {
      const n = new Map(prev);
      n.set(clientId, {
        socketId: sid,
        clientId,
        username,
      });
      return n;
    });
  }, [joined, socket, clientId, username]);

  const listedUsers: ListedUser[] = useMemo(() => {
    const list: ListedUser[] = [];
    peers.forEach((p) => {
      list.push({
        id: p.clientId,
        name: p.username,
        color: colorFromId(p.clientId),
        online: true,
      });
    });
    list.sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [peers]);

  const runCode = useCallback((): void => {
    const code = ydoc.getText("monaco").toString();
    setRunning(true);
    setOutput("Running…\n");
    socket.emit(
      "run_code",
      { language, code },
      (result: {
        stdout?: string;
        stderr?: string;
        exitCode?: number | null;
        timedOut?: boolean;
        error?: string;
        usedDocker?: boolean;
      }) => {
        setRunning(false);
        if (result?.error) {
          setOutput(`Error: ${result.error}`);
          return;
        }
        const parts: string[] = [];
        if (result.timedOut) parts.push("[Timed out]\n");
        if (result.stdout) parts.push(result.stdout);
        if (result.stderr) parts.push(result.stderr);
        parts.push(
          `\n---\nexit ${result.exitCode ?? "?"}${result.usedDocker ? " (docker)" : ""}`
        );
        setOutput(parts.join("\n"));
      }
    );
  }, [ydoc, language, socket]);

  const sendChat = (e: React.FormEvent): void => {
    e.preventDefault();
    const text = chatDraft.trim();
    if (!text) return;
    socket.emit("chat_message", { text, username });
    setChatDraft("");
  };

  useEffect(() => {
    return () => {
      collab.awareness.destroy();
      collab.ydoc.destroy();
    };
  }, [collab]);

  if (!roomId) {
    return (
      <div className="p-8 text-center text-gray-400">
        Invalid room. <Link to="/">Home</Link>
      </div>
    );
  }

  return (
    <div className="flex h-screen min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-3 border-b border-border bg-panel px-3 py-2 text-sm">
        <Link to="/" className="text-accent hover:underline">
          ← Home
        </Link>
        <span className="text-gray-500">|</span>
        <span className="font-mono text-gray-300">room / {roomId}</span>
        <span className="ml-2 rounded px-2 py-0.5 text-xs text-gray-500">
          {connected ? (joined ? "Live" : "Joining…") : "Disconnected"}
        </span>
        {joinError && (
          <span className="text-xs text-red-400">— {joinError}</span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as Lang)}
            className="rounded border border-border bg-surface px-2 py-1 text-xs"
          >
            <option value="javascript">JavaScript</option>
            <option value="python">Python</option>
            <option value="java">Java</option>
          </select>
          <button
            type="button"
            onClick={runCode}
            disabled={!joined || running}
            className="rounded bg-emerald-700 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
          >
            {running ? "Running…" : "Run code"}
          </button>
        </div>
      </header>

      {toast && (
        <div className="pointer-events-none fixed bottom-52 left-1/2 z-50 -translate-x-1/2 rounded bg-panel px-3 py-1 text-xs text-gray-300 shadow-lg ring-1 ring-border">
          {toast}
        </div>
      )}

      <div className="min-h-0 flex-1">
        <Room
          sidebar={
            <div className="flex h-full min-h-0 flex-col gap-4 p-3">
              <UserList users={listedUsers} />
              <div className="flex min-h-0 flex-1 flex-col border-t border-border pt-3">
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Chat
                </h2>
                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto text-xs">
                  {chat.map((m) => (
                    <div key={`${m.ts}-${m.socketId}-${m.text.slice(0, 8)}`}>
                      <span style={{ color: colorFromId(m.socketId ?? "") }}>
                        {m.username}
                      </span>
                      <span className="text-gray-500">: </span>
                      <span className="text-gray-300">{m.text}</span>
                    </div>
                  ))}
                </div>
                <form onSubmit={sendChat} className="mt-2 flex gap-1">
                  <input
                    className="min-w-0 flex-1 rounded border border-border bg-surface px-2 py-1 text-xs"
                    value={chatDraft}
                    onChange={(e) => setChatDraft(e.target.value)}
                    placeholder="Message…"
                    maxLength={4000}
                  />
                  <button
                    type="submit"
                    className="rounded bg-accent px-2 py-1 text-xs text-white"
                  >
                    Send
                  </button>
                </form>
              </div>
            </div>
          }
          bottomPanel={
            <div className="flex h-full flex-col p-2">
              <div className="mb-1 text-xs font-semibold uppercase text-gray-500">
                Output
              </div>
              <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded border border-border bg-black/40 p-2 font-mono text-xs text-gray-300">
                {output || "Run output appears here."}
              </pre>
            </div>
          }
        >
          {joined ? (
            <CollabEditor
              ydoc={ydoc}
              awareness={awareness}
              language={language}
              username={username}
              userColor={userColor}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-gray-500">
              {joinError ?? "Connecting to room…"}
            </div>
          )}
        </Room>
      </div>
    </div>
  );
}
