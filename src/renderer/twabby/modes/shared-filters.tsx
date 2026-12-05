import { FilterPanel } from '/@/renderer/twabby/filters/filter-panel';
import { useAllFilterCategories } from '/@/renderer/twabby/filters/use-all-filter-categories';
import {
    FilterKind,
    useLocalFilterCategories,
    useRemoteFilterCategories,
} from '/@/renderer/twabby/filters/use-filter-categories';
import { useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';

/** The filter column for Album and Track modes, for whichever library is selected. */
export const LibraryFilters = ({ kind }: { kind: FilterKind }) => {
    const library = useTwabbyStore((s) => s.library);
    if (library === 'local') return <LocalFilters kind={kind} />;
    if (library === 'all') return <AllFilters kind={kind} />;
    return <RemoteFilters kind={kind} />;
};

const AllFilters = ({ kind }: { kind: FilterKind }) => {
    const { categories, clear } = useAllFilterCategories(kind);
    return <FilterPanel categories={categories} onClear={clear} />;
};

const LocalFilters = ({ kind }: { kind: FilterKind }) => {
    const { categories, clear } = useLocalFilterCategories(kind);
    return <FilterPanel categories={categories} onClear={clear} />;
};

const RemoteFilters = ({ kind }: { kind: FilterKind }) => {
    const { categories, clear } = useRemoteFilterCategories(kind);
    return <FilterPanel categories={categories} onClear={clear} />;
};
