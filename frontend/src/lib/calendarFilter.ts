import { useCallback, useState } from "react";

/** What a dashboard box lists, and so what a selected row stands for. */
export type FilterKind = "instructor" | "student" | "course";

/** One selected row in a dashboard box. */
export type FilterKey = { kind: FilterKind; id: number };

/**
 * The rows selected in a dashboard's boxes, which narrow its calendar. Rows in one box
 * widen each other (a session matching any of them is shown); boxes narrow each other
 * (a session must match a selected row in every box that has one). Only keys are kept, so a row keeps its selection across the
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

/** The selected rows of one box, as the filter bar names them. */
export type FilterGroup = { kind: FilterKind; labels: string[] };

const KIND_ORDER: FilterKind[] = ["instructor", "student", "course"];

/**
 * The selected keys grouped by box, in a fixed order, with each row's label. A key
 * whose row isn't loaded (deleted since it was selected) is left out.
 */
export function filterGroups(keys: FilterKey[], labelOf: (key: FilterKey) => string | undefined): FilterGroup[] {
    return KIND_ORDER.flatMap(kind => {
        const labels = keys
            .filter(key => key.kind === kind)
            .flatMap(key => labelOf(key) ?? []);
        return labels.length > 0 ? [{ kind, labels }] : [];
    });
}

/**
 * The courses whose sessions pass the filter, given each selected box's courses (for
 * a student, the courses they're enrolled in), or null when nothing is selected.
 */
export function allowedCourseIds(boxes: number[][]): Set<number> | null {
    if (boxes.length === 0) return null;
    const [first, ...rest] = boxes.map(ids => new Set(ids));
    return new Set([...first!].filter(id => rest.every(box => box.has(id))));
}
