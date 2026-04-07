import type { ReactNode } from "react";

/**
 * VS Code–like shell: sidebar | editor | bottom panel.
 */
export default function Room({
  sidebar,
  children,
  bottomPanel,
}: {
  sidebar: ReactNode;
  children: ReactNode;
  bottomPanel: ReactNode;
}): JSX.Element {
  return (
    <div className="flex h-full min-h-0 flex-col bg-surface text-gray-200">
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-72 shrink-0 flex-col border-r border-border bg-panel">
          {sidebar}
        </aside>
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </main>
      </div>
      <footer className="h-44 shrink-0 border-t border-border bg-panel">{bottomPanel}</footer>
    </div>
  );
}
