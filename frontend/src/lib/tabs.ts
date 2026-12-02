import { useSearchParams } from "react-router-dom";

export type TabDef<Id extends string> = { readonly id: Id; readonly label: string };

/**
 * The open tab, kept in the URL (?tab=students) so a refresh or the back button keeps
 * it, and the header's tabs and the dashboard's panels read the same value. The first
 * tab is the default and leaves the URL bare.
 */
export function useTabParam<Id extends string>(tabs: readonly TabDef<Id>[]): [Id, (next: Id) => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const first = tabs[0]!.id;
  const param = searchParams.get("tab");
  const tab = tabs.find(t => t.id === param)?.id ?? first;

  const openTab = (next: Id) => {
    setSearchParams(next === first ? {} : { tab: next });
  };

  return [tab, openTab];
}
