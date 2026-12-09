import { useEscapeKey } from "../../hooks/useEscapeKey";

type CrudModalProps = {
    open: boolean;
    onClose: () => void;
    /** Without it there is no Save button, e.g. for a modal of its own buttons. */
    onSave?: () => void;
    /** The Save button's text. */
    saveLabel?: string;
    /** Any button inside must have type="button", or it will submit the form. */
    children: React.ReactNode;
};

export default function CrudModal({
    open,
    onClose,
    onSave,
    saveLabel = "Save",
    children
}: CrudModalProps) {
    useEscapeKey(open, onClose);

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onClick={onClose}>
            <form
                className="bg-white p-6 rounded shadow-lg w-[420px] relative"
                onClick={(e) => e.stopPropagation()}
                onSubmit={(e) => {
                    e.preventDefault();
                    onSave?.();
                }}
            >
                <button
                    type="button"
                    aria-label="Close"
                    onClick={onClose}
                    className="absolute top-2 right-3 text-gray-500 hover:text-black"
                >
                    ✕
                </button>

                <div className="space-y-3">
                    {children}
                </div>

                {onSave && (
                    <div className="mt-4 flex justify-end">
                        <button
                            type="submit"
                            className="bg-indigo-600 text-white px-3 py-1 rounded hover:bg-indigo-400"
                        >
                            {saveLabel}
                        </button>
                    </div>
                )}
            </form>
        </div>
    );
}
