type FilterRowProps = {
    label: string;
    pressed: boolean;
    /** Toggles the row in the dashboard's calendar filter. */
    onToggle: () => void;
    /** Opens the row's read-only details window. */
    onDetails: () => void;
};

const focusRing = "focus-visible:outline-2 focus-visible:outline-indigo-600";

/**
 * A row in an instructor's or student's dashboard box. The row itself toggles the
 * calendar filter; the ⓘ button beside it opens the details.
 */
export default function FilterRow({ label, pressed, onToggle, onDetails }: FilterRowProps) {
    return (
        <li className={`mb-1 flex items-center gap-1 rounded ${pressed ? "bg-indigo-100" : ""}`}>
            <button
                type="button"
                aria-pressed={pressed}
                onClick={onToggle}
                className={`min-w-0 flex-1 text-left px-2 py-1 rounded cursor-pointer ${pressed ? "font-semibold text-indigo-800 hover:bg-indigo-200" : "hover:bg-indigo-50"} ${focusRing}`}
            >
                <span className="block truncate" title={label}>{label}</span>
            </button>
            <button
                type="button"
                aria-label={`Details for ${label}`}
                title="Details"
                onClick={onDetails}
                className={`shrink-0 px-2 py-1 rounded text-gray-500 cursor-pointer hover:text-indigo-700 hover:bg-indigo-50 ${focusRing}`}
            >
                <span aria-hidden="true">ⓘ</span>
            </button>
        </li>
    );
}
