import { useSuspenseQuery, UseSuspenseQueryOptions } from '@tanstack/react-query';
import { RefObject, Suspense, useCallback, useEffect, useMemo, useRef } from 'react';

import styles from './albums.module.css';

import { api } from '/@/renderer/api';
import { ItemCardOverlayContext } from '/@/renderer/components/item-card/item-card-overlay-context';
import { useItemListInfiniteLoader } from '/@/renderer/components/item-list/helpers/item-list-infinite-loader';
import { useGridRows } from '/@/renderer/components/item-list/helpers/use-grid-rows';
import { ItemGridList } from '/@/renderer/components/item-list/item-grid-list/item-grid-list';
import { ItemControls, ItemListHandle } from '/@/renderer/components/item-list/types';
import { albumQueries } from '/@/renderer/features/albums/api/album-api';
import { useCurrentServer, useListSettings } from '/@/renderer/store';
import { Placeholder } from '/@/renderer/twabby/components/panel';
import { useAlbumListQuery } from '/@/renderer/twabby/filters/use-list-query';
import { openLocalLibrarySettings } from '/@/renderer/twabby/local/local-library-settings';
import { useLibraryServerId, useLocalStatus } from '/@/renderer/twabby/local/use-local-library';
import { AlbumListContext } from '/@/renderer/twabby/modes/albums/album-list-context';
import { ArtistHeader } from '/@/renderer/twabby/modes/albums/artist-header';
import { LibraryActiveFilters } from '/@/renderer/twabby/modes/shared-filters';
import { useTwabbyPlay } from '/@/renderer/twabby/player/play-source';
import { StickerOverlay } from '/@/renderer/twabby/stickers/sticker-overlay';
import {
    useStickerFilteredAlbumIds,
    useStickerIndex,
} from '/@/renderer/twabby/stickers/use-stickers';
import { useRevealAlbumStore, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { Button } from '/@/shared/components/button/button';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { toast } from '/@/shared/components/toast/toast';
import { Album, AlbumListSort, LibraryItem, SortOrder } from '/@/shared/types/domain-types';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';
import { ItemListKey, Play } from '/@/shared/types/types';

export const AlbumsCenter = () => (
    <AlbumListContext>
        <div className={styles.center}>
            <LibraryActiveFilters kind="album" />
            <ArtistHeader />
            <div className={styles.grid}>
                <Suspense fallback={<Spinner container />}>
                    <StickerAwareAlbumGrid />
                </Suspense>
            </div>
        </div>
    </AlbumListContext>
);

/** Draws YabbyVille stickers on covers and applies the sticker filters (remote albums only). */
const StickerAwareAlbumGrid = () => {
    const library = useTwabbyStore((s) => s.library);
    const stickerFilter = useTwabbyStore((s) => s.stickerFilter);
    const { byAlbum, images } = useStickerIndex();
    const filteredIds = useStickerFilteredAlbumIds(stickerFilter);
    const stickersOn = library !== 'local';
    // The sticker filter narrows Navidrome albums only, so it applies in Remote.
    const albumIds = library === 'remote' ? filteredIds : null;
    const isAll = library === 'all';

    const renderOverlay = useCallback(
        (item: unknown, itemType: LibraryItem) => {
            if (!stickersOn || itemType !== LibraryItem.ALBUM) return null;
            const album = item as Album;
            const isLocal = album._serverId === TWABBY_LOCAL_SERVER_ID;
            const stickers = isLocal ? undefined : byAlbum.get(album.id);
            // In All, each cover says which library it is from (an album in both shows twice).
            const badge = isAll ? (
                <span className={isLocal ? styles.sourceLocal : styles.sourceRemote}>
                    {isLocal ? 'Local' : 'Navidrome'}
                </span>
            ) : null;
            if (!stickers) return badge;
            return (
                <>
                    {badge}
                    <StickerOverlay
                        images={images}
                        serverId={album._serverId}
                        stickers={stickers}
                    />
                </>
            );
        },
        [byAlbum, images, isAll, stickersOn],
    );

    if (library === 'local') return <LocalAlbumGrid />;

    if (albumIds && albumIds.length === 0) {
        return <Placeholder>No albums match the sticker filter.</Placeholder>;
    }

    return (
        <ItemCardOverlayContext.Provider value={renderOverlay}>
            <AlbumGrid albumIds={albumIds} />
        </ItemCardOverlayContext.Provider>
    );
};

/** TWABBY clicks: click selects the album for the right panel, double-click plays it. */
const useAlbumControls = (): Partial<ItemControls> => {
    const setSelectedAlbum = useTwabbyStore((s) => s.setSelectedAlbum);
    const { playAlbum } = useTwabbyPlay();

    return useMemo(
        () => ({
            onClick: ({ internalState, item }) => {
                if (!item) return;
                internalState?.setSelected([item]);
                setSelectedAlbum({ id: item.id, serverId: item._serverId });
            },
            onDoubleClick: ({ internalState, item }) => {
                if (!item) return;
                internalState?.setSelected([item]);
                setSelectedAlbum({ id: item.id, serverId: item._serverId });
                playAlbum(item as Album, Play.NOW);
            },
            // The cover's play buttons: play as usual, and show the album in the right panel.
            onPlay: ({ internalState, item, playType }) => {
                if (!item) return;
                internalState?.setSelected([item]);
                setSelectedAlbum({ id: item.id, serverId: item._serverId });
                playAlbum(item as Album, playType);
            },
        }),
        [playAlbum, setSelectedAlbum],
    );
};

const AlbumGrid = ({ albumIds }: { albumIds: null | string[] }) =>
    albumIds ? <StickerAlbumGrid albumIds={albumIds} /> : <InfiniteAlbumGrid />;

const LocalAlbumGrid = () => {
    const { data: status } = useLocalStatus();
    if (status && status.folders.length === 0) {
        return (
            <Placeholder>
                No local music folders yet.{' '}
                <Button onClick={openLocalLibrarySettings} size="compact-sm" variant="subtle">
                    Add a folder…
                </Button>
            </Placeholder>
        );
    }
    return <InfiniteAlbumGrid />;
};

/** Feishin's infinite album grid: virtualised, loads pages from Navidrome as you scroll. */
const InfiniteAlbumGrid = () => {
    const serverId = useLibraryServerId();
    const { grid, itemsPerPage } = useListSettings(ItemListKey.ALBUM);
    const listQuery = useAlbumListQuery();
    const controls = useAlbumControls();

    const listCountQuery = albumQueries.listCount({
        query: { ...listQuery, limit: itemsPerPage },
        serverId,
    }) as UseSuspenseQueryOptions<number, Error, number, readonly unknown[]>;

    const {
        dataVersion,
        getItem,
        getItemIndex,
        getLoadedItems,
        itemCount,
        loadedItems,
        onRangeChanged,
    } = useItemListInfiniteLoader({
        eventKey: ItemListKey.ALBUM,
        itemsPerPage,
        itemType: LibraryItem.ALBUM,
        listCountQuery,
        listQueryFn: api.controller.getAlbumList,
        query: listQuery,
        serverId,
    });

    const rows = useGridRows(LibraryItem.ALBUM, ItemListKey.ALBUM, grid.size);
    const handle = useRef<ItemListHandle>(null);
    useRevealAlbum(handle, serverId, listQuery);

    return (
        <ItemGridList
            data={loadedItems}
            dataVersion={dataVersion}
            gap={grid.itemGap}
            getItem={getItem}
            getItemIndex={getItemIndex}
            getLoadedItems={getLoadedItems}
            itemCount={itemCount}
            itemsPerRow={grid.itemsPerRowEnabled ? grid.itemsPerRow : undefined}
            itemType={LibraryItem.ALBUM}
            onRangeChanged={onRangeChanged}
            overrideControls={controls}
            ref={handle}
            rows={rows}
            size={grid.size}
        />
    );
};

const REVEAL_PAGE = 500;
const REVEAL_MAX = 20_000;

/**
 * Scroll the grid to an album asked for elsewhere (the playbar's album link): find its position
 * in the current list (same sort, filters and search) page by page, then scroll and select it.
 */
const useRevealAlbum = (
    handle: RefObject<ItemListHandle | null>,
    serverId: string,
    query: ReturnType<typeof useAlbumListQuery>,
) => {
    const target = useRevealAlbumStore((s) => s.album);
    const reveal = useRevealAlbumStore((s) => s.reveal);

    useEffect(() => {
        if (!target) return;
        const controller = new AbortController();
        (async () => {
            for (let start = 0; start < REVEAL_MAX; start += REVEAL_PAGE) {
                const page = await api.controller.getAlbumList({
                    apiClientProps: { serverId, signal: controller.signal },
                    query: { ...query, limit: REVEAL_PAGE, startIndex: start },
                });
                const i = page.items.findIndex(
                    (a) => a.id === target.id && a._serverId === target.serverId,
                );
                if (i >= 0) {
                    handle.current?.scrollToIndex(start + i, { align: 'center' });
                    handle.current?.internalState.setSelected([page.items[i]]);
                    return;
                }
                if (page.items.length < REVEAL_PAGE) break;
            }
            toast.info({
                message: 'It is not in the album list right now: clear the search or filters.',
                title: 'Album shown on the right',
            });
        })()
            .catch(() => {})
            .finally(() => {
                if (!controller.signal.aborted) reveal(null);
            });
        return () => controller.abort();
    }, [handle, query, reveal, serverId, target]);
};

/**
 * Sticker-filtered grid. Navidrome can't filter by sticker, and ~800 album ids in one URL is
 * too long for the server, so albums are fetched in batches of ids (each batch still applies
 * the other filters), then merged and sorted here.
 */
const ID_BATCH = 50;
const BATCH_CONCURRENCY = 4;

const StickerAlbumGrid = ({ albumIds }: { albumIds: string[] }) => {
    const server = useCurrentServer();
    const { grid } = useListSettings(ItemListKey.ALBUM);
    const query = useAlbumListQuery();
    const controls = useAlbumControls();
    const rows = useGridRows(LibraryItem.ALBUM, ItemListKey.ALBUM, grid.size);

    const { data: albums } = useSuspenseQuery({
        // The key includes the album ids, so a sticker change refetches on its own.
        gcTime: 60 * 60 * 1000,
        queryFn: async ({ signal }) => {
            const base = query;
            const batches: string[][] = [];
            for (let i = 0; i < albumIds.length; i += ID_BATCH) {
                batches.push(albumIds.slice(i, i + ID_BATCH));
            }
            const results: Album[] = [];
            for (let i = 0; i < batches.length; i += BATCH_CONCURRENCY) {
                const pages = await Promise.all(
                    batches.slice(i, i + BATCH_CONCURRENCY).map((ids) =>
                        api.controller.getAlbumList({
                            apiClientProps: { serverId: server.id, signal },
                            query: {
                                ...base,
                                _custom: { ...base._custom, id: ids },
                                limit: ids.length,
                                startIndex: 0,
                            },
                        }),
                    ),
                );
                // Keep only requested ids, in case the server ignores the id filter.
                const wanted = new Set(albumIds);
                for (const page of pages)
                    results.push(...page.items.filter((a) => wanted.has(a.id)));
            }
            return sortAlbums(results, base.sortBy, base.sortOrder);
        },
        queryKey: ['twabby', 'sticker-albums', server.id, query, albumIds],
        staleTime: 30 * 60 * 1000,
    });

    if (albums.length === 0) {
        return <Placeholder>No albums match the filters.</Placeholder>;
    }

    return (
        <ItemGridList
            data={albums}
            gap={grid.itemGap}
            itemsPerRow={grid.itemsPerRowEnabled ? grid.itemsPerRow : undefined}
            itemType={LibraryItem.ALBUM}
            overrideControls={controls}
            rows={rows}
            size={grid.size}
        />
    );
};

type SortValue = null | number | string;

const SORT_KEYS: Partial<Record<AlbumListSort, (a: Album) => SortValue>> = {
    [AlbumListSort.ALBUM_ARTIST]: (a) => a.albumArtistName?.toLowerCase() ?? null,
    [AlbumListSort.ARTIST]: (a) => a.albumArtistName?.toLowerCase() ?? null,
    [AlbumListSort.DURATION]: (a) => a.duration,
    [AlbumListSort.FAVORITED]: (a) => a.starredAt,
    [AlbumListSort.NAME]: (a) => (a.sortName || a.name).toLowerCase(),
    [AlbumListSort.PLAY_COUNT]: (a) => a.playCount,
    [AlbumListSort.RATING]: (a) => a.userRating,
    [AlbumListSort.RECENTLY_ADDED]: (a) => a.createdAt,
    [AlbumListSort.RECENTLY_PLAYED]: (a) => a.lastPlayedAt,
    [AlbumListSort.RELEASE_DATE]: (a) => a.releaseDate ?? a.releaseYear,
    [AlbumListSort.SONG_COUNT]: (a) => a.songCount,
    [AlbumListSort.SORT_NAME]: (a) => (a.sortName || a.name).toLowerCase(),
    [AlbumListSort.YEAR]: (a) => a.releaseYear ?? a.originalYear,
};

const sortAlbums = (albums: Album[], sortBy?: AlbumListSort, sortOrder?: SortOrder) => {
    if (sortBy === AlbumListSort.RANDOM) {
        return [...albums].sort(() => Math.random() - 0.5);
    }
    const key = (sortBy && SORT_KEYS[sortBy]) || SORT_KEYS[AlbumListSort.NAME]!;
    const dir = sortOrder === SortOrder.DESC ? -1 : 1;
    return [...albums].sort((a, b) => {
        const x = key(a);
        const y = key(b);
        if (x === y) return 0;
        if (x === null || x === undefined) return 1; // empty values last
        if (y === null || y === undefined) return -1;
        return (x < y ? -1 : 1) * dir;
    });
};
