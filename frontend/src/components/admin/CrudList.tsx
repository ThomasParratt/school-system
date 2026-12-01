import bin from "../../../assets/bin.png";
import edit from "../../../assets/edit.png";

/** An extra column in the full-tab table, after the label. */
export type CrudColumn<T> = {
    header: string;
    render: (item: T) => React.ReactNode;
    /** A Tailwind width class, e.g. "w-24". Columns without one share what's left with the label. */
    width?: string;
};

type CrudListProps<T> = {
    items: T[];
    getKey: (item: T) => number;
    renderLabel: (item: T) => React.ReactNode;
    onEdit: (item: T) => void;
    onDelete: (id: number) => void;
    /** Tighter rows for a dashboard box; useListQuery's ROW_PX assumes this spacing. */
    dense?: boolean;
    /** Header for the label column in the full table. */
    labelHeader?: string;
    /** Extra columns, shown only in the full table (not when dense). */
    columns?: CrudColumn<T>[];
};

const iconButton = "rounded cursor-pointer hover:opacity-70 focus-visible:outline-2 focus-visible:outline-indigo-600";

function RowActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
    return (
        <div className="flex shrink-0 items-center justify-end gap-3">
            <button type="button" aria-label="Edit" onClick={onEdit} className={iconButton}>
                <img src={edit} alt="" className="w-5 h-5" />
            </button>
            <button type="button" aria-label="Delete" onClick={onDelete} className={iconButton}>
                <img src={bin} alt="" className="w-5 h-5" />
            </button>
        </div>
    );
}

export default function CrudList<T>({
    items,
    getKey,
    renderLabel,
    onEdit,
    onDelete,
    dense = false,
    labelHeader = "Name",
    columns = []
}: CrudListProps<T>) {
    if (dense) {
        return (
            <ol>
                {items.map(item => (
                    <li
                        key={getKey(item)}
                        className="flex justify-between items-center gap-2 mb-1"
                    >
                        <span className="min-w-0 truncate">{renderLabel(item)}</span>
                        <RowActions onEdit={() => onEdit(item)} onDelete={() => onDelete(getKey(item))} />
                    </li>
                ))}
            </ol>
        );
    }

    const cell = "px-2 py-1.5 min-w-0 truncate";

    return (
        <table className="w-full table-fixed border-collapse text-left">
            <thead className="sticky top-0 bg-gray-100">
                <tr className="border-b border-gray-300 text-sm text-gray-600">
                    <th className={`${cell} font-semibold`}>{labelHeader}</th>
                    {columns.map(column => (
                        <th key={column.header} className={`${cell} font-semibold ${column.width ?? ""}`}>{column.header}</th>
                    ))}
                    <th className="w-20"><span className="sr-only">Actions</span></th>
                </tr>
            </thead>
            <tbody>
                {items.map(item => (
                    <tr key={getKey(item)} className="odd:bg-white/60 hover:bg-indigo-50">
                        <td className={cell}>{renderLabel(item)}</td>
                        {columns.map(column => (
                            <td key={column.header} className={cell}>{column.render(item)}</td>
                        ))}
                        <td className="px-2 py-1.5">
                            <RowActions onEdit={() => onEdit(item)} onDelete={() => onDelete(getKey(item))} />
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}
