import type { TabDef } from "../lib/tabs";

type Props<Id extends string> = {
  tabs: readonly TabDef<Id>[];
  tab: Id;
  onOpen: (tab: Id) => void;
  /** A count shown next to a tab's label, e.g. requests awaiting a decision. */
  badges?: Partial<Record<Id, { count: number; label: string } | undefined>>;
};

/** A dashboard's tabs, shown in the page header. */
export default function HeaderTabs<Id extends string>({ tabs, tab, onOpen, badges }: Props<Id>) {
  return (
    <nav className="flex gap-1" role="tablist">
      {tabs.map(t => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={tab === t.id}
          onClick={() => onOpen(t.id)}
          className={`px-3 py-1.5 rounded-md cursor-pointer transition ${
            tab === t.id
              ? "bg-indigo-50 text-indigo-600 font-semibold"
              : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
          }`}
        >
          {t.label}
          {badges?.[t.id] && (
            <span
              title={badges[t.id]!.label}
              className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white"
            >
              {badges[t.id]!.count}
              <span className="sr-only">: {badges[t.id]!.label}</span>
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}
