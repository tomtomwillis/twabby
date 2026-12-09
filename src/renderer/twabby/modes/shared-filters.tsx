import { ReactNode } from 'react';

import { ActiveFilters } from '/@/renderer/twabby/filters/active-filters';
import { FilterCategory, FilterPanel } from '/@/renderer/twabby/filters/filter-panel';
import { useSearchFilter } from '/@/renderer/twabby/filters/search';
import { useAllFilterCategories } from '/@/renderer/twabby/filters/use-all-filter-categories';
import {
    FilterKind,
    useLocalFilterCategories,
    useRemoteFilterCategories,
} from '/@/renderer/twabby/filters/use-filter-categories';
import { useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';

/** The filters in place for a mode: the library's categories plus the search term. */
export interface LibraryFilterState {
    categories: FilterCategory[];
    /** Clears every filter, the search included. */
    clear: () => void;
    clearSearch: () => void;
    search: string;
}

/** Gives `children` the filters of whichever library is selected. */
const WithFilters = ({
    children,
    kind,
}: {
    children: (filters: LibraryFilterState) => ReactNode;
    kind: FilterKind;
}) => {
    const library = useTwabbyStore((s) => s.library);
    if (library === 'local') return <LocalFilters kind={kind}>{children}</LocalFilters>;
    if (library === 'all') return <AllFilters kind={kind}>{children}</AllFilters>;
    return <RemoteFilters kind={kind}>{children}</RemoteFilters>;
};

type Props = { children: (filters: LibraryFilterState) => ReactNode; kind: FilterKind };

const useWithSearch = ({
    categories,
    clear,
}: {
    categories: FilterCategory[];
    clear: () => void;
}): LibraryFilterState => {
    const search = useSearchFilter();
    return {
        categories,
        clear: () => {
            clear();
            search.clear();
        },
        clearSearch: search.clear,
        search: search.term,
    };
};

const AllFilters = ({ children, kind }: Props) => (
    <>{children(useWithSearch(useAllFilterCategories(kind)))}</>
);

const LocalFilters = ({ children, kind }: Props) => (
    <>{children(useWithSearch(useLocalFilterCategories(kind)))}</>
);

const RemoteFilters = ({ children, kind }: Props) => (
    <>{children(useWithSearch(useRemoteFilterCategories(kind)))}</>
);

/** The filter column for Album and Track modes, for whichever library is selected. */
export const LibraryFilters = ({ kind }: { kind: FilterKind }) => (
    <WithFilters kind={kind}>
        {(f) => <FilterPanel categories={f.categories} onClear={f.clear} search={f.search} />}
    </WithFilters>
);

/** The filters in place, listed above the centre's grid or table (nothing when none are on). */
export const LibraryActiveFilters = ({ kind }: { kind: FilterKind }) => (
    <WithFilters kind={kind}>{(f) => <ActiveFilters filters={f} />}</WithFilters>
);
