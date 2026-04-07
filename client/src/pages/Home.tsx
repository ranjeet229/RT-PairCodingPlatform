import { useState } from "react";
import { useNavigate } from "react-router-dom";

export default function Home(): JSX.Element {
  const navigate = useNavigate();
  const [roomId, setRoomId] = useState("");
  const [username, setUsername] = useState(() => {
    return sessionStorage.getItem("paircoding_username") ?? "";
  });

  const join = (e: React.FormEvent): void => {
    e.preventDefault();
    const rid = roomId.trim() || crypto.randomUUID().slice(0, 8);
    const uname = username.trim() || "Anonymous";
    sessionStorage.setItem("paircoding_username", uname);
    navigate(`/room/${encodeURIComponent(rid)}`, {
      state: { username: uname },
    });
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface px-4">
      <div className="w-full max-w-md rounded-lg border border-border bg-panel p-8 shadow-xl">
        <h1 className="mb-1 text-2xl font-semibold tracking-tight text-white">
          PairCoding
        </h1>
        <p className="mb-8 text-sm text-gray-400">
          Real-time collaborative editing with Yjs + Monaco. Create or join a
          room to start.
        </p>
        <form onSubmit={join} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500">
              Display name
            </label>
            <input
              className="w-full rounded border border-border bg-surface px-3 py-2 text-sm outline-none ring-accent focus:ring-1"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Your name"
              maxLength={64}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500">
              Room ID (leave empty for a random id)
            </label>
            <input
              className="w-full rounded border border-border bg-surface px-3 py-2 text-sm outline-none ring-accent focus:ring-1"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              placeholder="e.g. my-team-sprint"
              maxLength={128}
            />
          </div>
          <button
            type="submit"
            className="w-full rounded bg-accent py-2.5 text-sm font-medium text-white hover:bg-[#1177bb]"
          >
            Join room
          </button>
        </form>
      </div>
    </div>
  );
}
