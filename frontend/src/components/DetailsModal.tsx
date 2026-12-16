import { useId, type ReactNode } from "react";
import { useEscapeKey } from "../hooks/useEscapeKey";

/** A label and its value. A row whose value is undefined is left out. */
export type DetailRow = [label: string, value: ReactNode | undefined];

type Props = {
    title?: string;
    rows: DetailRow[];
    onClose: () => void;
};

const isEmpty = (value: ReactNode) =>
    value === null || value === "" || (typeof value === "string" && value.trim() === "");

/**
 * A read-only popup of labelled details, e.g. a course or a lesson. Labels sit in
 * one column and values in another, so long values wrap under themselves rather
 * than against their label. Closes on Escape, the ✕ or a click outside.
 */
export default function DetailsModal({ title, rows, onClose }: Props) {
    useEscapeKey(true, onClose);
    const titleId = useId();

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={title ? titleId : undefined}
                className="bg-white p-6 rounded shadow-lg w-[420px] max-w-full max-h-full overflow-y-auto relative text-left"
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    type="button"
                    aria-label="Close"
                    onClick={onClose}
                    className="absolute top-2 right-3 rounded px-1 text-gray-500 cursor-pointer hover:text-black focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                    ✕
                </button>

                {title && (
                    <h2 id={titleId} className="text-lg font-bold mb-4 pr-6 break-words">
                        {title}
                    </h2>
                )}
                <dl className={`grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-3 ${title ? "" : "mt-4"}`}>
                    {rows
                        .filter(([, value]) => value !== undefined)
                        .map(([label, value]) => (
                            <div key={label} className="contents">
                                <dt className="font-semibold text-gray-700">{label}</dt>
                                <dd className="text-gray-900 break-words whitespace-pre-line">
                                    {isEmpty(value) ? <span className="text-gray-400">—</span> : value}
                                </dd>
                            </div>
                        ))}
                </dl>
            </div>
        </div>
    );
}
