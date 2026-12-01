import { useEffect, useRef } from "react";

/** Calls onEscape when Escape is pressed, while active is true. */
export function useEscapeKey(active: boolean, onEscape: () => void) {
    const handler = useRef(onEscape);
    useEffect(() => {
        handler.current = onEscape;
    });

    useEffect(() => {
        if (!active) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") handler.current();
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [active]);
}
