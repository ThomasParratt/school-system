import type { ReactNode } from "react";

/**
 * A vertical scroll area for the dashboard side boxes. Its scrollbar stays visible
 * while the content overflows (`scrollbar-visible` in index.css), so a list cut off
 * mid-row visibly scrolls.
 */
export default function ScrollArea({ children }: { children: ReactNode }) {
    return (
        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-visible pr-1">
            {children}
        </div>
    );
}
