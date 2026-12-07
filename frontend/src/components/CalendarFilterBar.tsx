/**
 * Above a dashboard calendar while rows are selected in its boxes: what the calendar
 * is narrowed to, and a link that clears the selection. Renders nothing otherwise.
 */
export default function CalendarFilterBar({ labels, onClear }: { labels: string[]; onClear: () => void }) {
    if (labels.length === 0) return null;

    const shown = labels.join("; ");

    return (
        <div className="flex items-center gap-2 mb-2 text-sm text-gray-700 min-w-0">
            <span className="min-w-0 truncate" title={shown}>
                Showing sessions for: <strong>{shown}</strong>
            </span>
            <button
                type="button"
                onClick={onClear}
                className="shrink-0 text-indigo-700 underline cursor-pointer hover:text-indigo-500 rounded focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
                Clear filter
            </button>
        </div>
    );
}
