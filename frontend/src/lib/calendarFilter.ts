import { useCallback, useState } from "react";

/** What a dashboard box lists, and so what a selected row stands for. */
export type FilterKind = "instructor" | "student" | "course";

/** One selected row in a dashboard box. */
export type FilterKey = { kind: FilterKind; id: number };

/**
 * The rows selected in a dashboard's boxes, which narrow its calendar to the sessions
 * that match any of them. Only keys are kept, so a row keeps its selection across the
 * boxes' pages and searches; the dashboard looks up names in the lists it has loaded.
 */
export function useCalendarFilter() {
    const [selected, setSelected] = useState<FilterKey[]>([]);

    const isSelected = useCallback(
        (kind: FilterKind, id: number) => selected.some(key => key.kind === kind && key.id === id),
        [selected]
    );

    const toggle = useCallback((kind: FilterKind, id: number) => {
        setSelected(prev =>
            prev.some(key => key.kind === kind && key.id === id)
                ? prev.filter(key => !(key.kind === kind && key.id === id))
                : [...prev, { kind, id }]
        );
    }, []);

    const clear = useCallback(() => setSelected([]), []);

    return { selected, setSelected, isSelected, toggle, clear };
}

export type CalendarFilter = ReturnType<typeof useCalendarFilter>;

/** The IDs of one kind among the selected keys. */
export function idsOf(keys: FilterKey[], kind: FilterKind): number[] {
    return keys.filter(key => key.kind === kind).map(key => key.id);
}

/** A row's toggle, for a box that lists one kind. */
export type RowToggle = {
    isSelected: (id: number) => boolean;
    toggle: (id: number) => void;
};

/** The toggle for the rows of one box. */
export function rowToggle(filter: CalendarFilter, kind: FilterKind): RowToggle {
    return {
        isSelected: id => filter.isSelected(kind, id),
        toggle: id => filter.toggle(kind, id),
    };
}
