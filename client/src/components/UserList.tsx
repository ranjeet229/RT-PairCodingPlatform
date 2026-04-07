export interface ListedUser {
  id: string;
  name: string;
  color: string;
  online: boolean;
}

export default function UserList({
  users,
  title = "Users",
}: {
  users: ListedUser[];
  title?: string;
}): JSX.Element {
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
        {title}
      </h2>
      <ul className="space-y-1.5">
        {users.map((u) => (
          <li
            key={u.id}
            className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-white/5"
          >
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/20"
              style={{ backgroundColor: u.color }}
              title={u.online ? "Online" : "Offline"}
            />
            <span className="truncate text-gray-200">{u.name}</span>
            {u.online && (
              <span className="ml-auto text-[10px] text-emerald-400/90">●</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
