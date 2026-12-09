import { UseSuspenseQueryOptions } from '@tanstack/react-query';
import { Suspense, useEffect, useMemo } from 'react';

import styles from './tracks.module.css';

import { api } from '/@/renderer/api';
import { useDefaultItemListControls } from '/@/renderer/components/item-list/helpers/item-list-controls';
import { useItemListInfiniteLoader } from '/@/renderer/components/item-list/helpers/item-list-infinite-loader';
import { useItemListColumnReorder } from '/@/renderer/components/item-list/helpers/use-item-list-column-reorder';
import { useItemListColumnResize } from '/@/renderer/components/item-list/helpers/use-item-list-column-resize';
import { ItemTableList } from '/@/renderer/components/item-list/item-table-list/item-table-list';
import { ItemTableListColumn } from '/@/renderer/components/item-list/item-table-list/item-table-list-column';
import { ItemControls } from '/@/renderer/components/item-list/types';
import { songsQueries } from '/@/renderer/features/songs/api/songs-api';
import { useListSettings, usePlayerSong } from '/@/renderer/store';
import { Placeholder } from '/@/renderer/twabby/components/panel';
import { useTrackListQuery } from '/@/renderer/twabby/filters/use-list-query';
import { openLocalLibrarySettings } from '/@/renderer/twabby/local/local-library-settings';
import { useLibraryServerId, useLocalStatus } from '/@/renderer/twabby/local/use-local-library';
import { LibraryActiveFilters } from '/@/renderer/twabby/modes/shared-filters';
import { TrackListContext } from '/@/renderer/twabby/modes/tracks/track-list-context';
import { useTrackSelectionStore, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { Button } from '/@/shared/components/button/button';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { LibraryItem, Song } from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

export const TracksCenter = () => (
    <TrackListContext>
        <div className={styles.center}>
            <LibraryActiveFilters kind="track" />
            <div className={styles.table}>
                <Suspense fallback={<Spinner container />}>
                    <TrackTable />
                </Suspense>
            </div>
        </div>
    </TrackListContext>
);

const TrackTable = () => {
    const library = useTwabbyStore((s) => s.library);
    const { data: status } = useLocalStatus();
    if (library === 'local' && status && status.folders.length === 0) {
        return (
            <Placeholder>
                No local music folders yet.{' '}
                <Button onClick={openLocalLibrarySettings} size="compact-sm" variant="subtle">
                    Add a folder…
                </Button>
            </Placeholder>
        );
    }
    return <InfiniteTrackTable />;
};

/**
 * Feishin's song table with its default controls (click/Cmd/Shift select, double-click plays),
 * plus: every click copies the selection to TWABBY so the right panel can show it.
 */
const useTrackControls = (): Partial<ItemControls> => {
    const setSelection = useTrackSelectionStore((s) => s.set);
    const defaults = useDefaultItemListControls();
    return useMemo(
        () => ({
            onClick: (args) => {
                defaults.onClick?.(args);
                const selected = args.internalState?.getSelected() as Song[] | undefined;
                setSelection(selected ?? []);
            },
        }),
        [defaults, setSelection],
    );
};

const InfiniteTrackTable = () => {
    const serverId = useLibraryServerId();
    const setSelection = useTrackSelectionStore((s) => s.set);
    const { itemsPerPage, table } = useListSettings(ItemListKey.SONG);
    const controls = useTrackControls();
    const currentSong = usePlayerSong();

    const listQuery = useTrackListQuery();

    // A new list means the old selection is gone.
    useEffect(() => setSelection([]), [listQuery, serverId, setSelection]);

    const listCountQuery = songsQueries.listCount({
        query: { ...listQuery, limit: itemsPerPage },
        serverId,
    }) as UseSuspenseQueryOptions<number, Error, number, readonly unknown[]>;

    const { getItem, getItemIndex, getLoadedItems, itemCount, loadedItems, onRangeChanged } =
        useItemListInfiniteLoader({
            eventKey: ItemListKey.SONG,
            itemsPerPage,
            itemType: LibraryItem.SONG,
            listCountQuery,
            listQueryFn: api.controller.getSongList,
            query: listQuery,
            serverId,
        });

    const { handleColumnReordered } = useItemListColumnReorder({ itemListKey: ItemListKey.SONG });
    const { handleColumnResized } = useItemListColumnResize({ itemListKey: ItemListKey.SONG });

    return (
        <ItemTableList
            activeRowId={currentSong?.id}
            autoFitColumns={table.autoFitColumns}
            CellComponent={ItemTableListColumn}
            columns={table.columns}
            data={loadedItems}
            enableAlternateRowColors={table.enableAlternateRowColors}
            enableExpansion={false}
            enableHeader={table.enableHeader}
            enableHorizontalBorders={table.enableHorizontalBorders}
            enableRowHoverHighlight={table.enableRowHoverHighlight}
            enableSelection
            enableVerticalBorders={table.enableVerticalBorders}
            getItem={getItem}
            getItemIndex={getItemIndex}
            getLoadedItems={getLoadedItems}
            itemCount={itemCount}
            itemType={LibraryItem.SONG}
            onColumnReordered={handleColumnReordered}
            onColumnResized={handleColumnResized}
            onRangeChanged={onRangeChanged}
            overrideControls={controls}
            size={table.size}
        />
    );
};
