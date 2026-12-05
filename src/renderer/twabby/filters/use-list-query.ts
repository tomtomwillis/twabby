import { useMemo } from 'react';

import { useAlbumListFilters } from '/@/renderer/features/albums/hooks/use-album-list-filters';
import { useSongListFilters } from '/@/renderer/features/songs/hooks/use-song-list-filters';
import { AllQueryPart } from '/@/renderer/twabby/all/all-controller';
import { remoteQuery, remoteTrackQuery } from '/@/renderer/twabby/filters/remote-query';
import { AllFilter, useActiveSubset, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { AlbumListQuery, SongListQuery } from '/@/shared/types/domain-types';
import { LocalFilter, LocalSubset } from '/@/shared/types/twabby-local';
import { ItemListKey } from '/@/shared/types/types';

/** The local filter with the active subset's rules added. */
const withSubset = (filter: LocalFilter, subset: LocalSubset | null): LocalFilter =>
    subset ? { ...filter, subset: { filter: subset.filter, folders: subset.folders } } : filter;

const orUndefined = <T>(list?: T[]) => (list?.length ? list : undefined);

/**
 * What each library gets from the "All" filters. A filter only one library has (Favourited,
 * My Tags…) leaves the other out; a genre or artist the other library doesn't have does too.
 */
export const allQueryPart = (f: AllFilter): AllQueryPart => {
    const localOnly = Boolean(f.myTags?.length || f.keys?.length || f.minBpm || f.maxBpm);
    const remoteOnly = Boolean(f.favorite || f.hasRating);
    const remoteMissing =
        (f.genres?.length && !f.remoteGenreIds?.length) ||
        (f.artists?.length && !f.remoteArtistIds?.length);

    return {
        local:
            remoteOnly || f.hideLocal
                ? null
                : {
                      artists: orUndefined(f.artists),
                      bitrates: f.bitrate ? [f.bitrate] : undefined,
                      formats: f.format ? [f.format] : undefined,
                      genres: orUndefined(f.genres),
                      keys: orUndefined(f.keys),
                      maxBpm: f.maxBpm,
                      maxYear: f.year,
                      minBpm: f.minBpm,
                      minYear: f.year,
                      myTags: orUndefined(f.myTags),
                  },
        remote:
            localOnly || remoteMissing || f.hideRemote
                ? null
                : {
                      artistIds: orUndefined(f.remoteArtistIds),
                      favorite: f.favorite,
                      genreIds: orUndefined(f.remoteGenreIds),
                      hasRating: f.hasRating,
                      maxYear: f.year,
                      minYear: f.year,
                      ...(f.format || f.bitrate
                          ? {
                                _custom: {
                                    ...(f.format ? { suffix: f.format } : {}),
                                    ...(f.bitrate ? { bit_rate: f.bitrate } : {}),
                                },
                            }
                          : {}),
                  },
    };
};

/**
 * The list query for the grids/tables: search and sort come from Feishin's controls (URL),
 * filters only from TWABBY's filter panel, so Clear there really clears everything.
 * Local filters ride along in `_custom.twabbyLocal` for the local adapter, "All" filters in
 * `_custom.twabbyAll` for the merge adapter.
 */
export const useAlbumListQuery = () => {
    const library = useTwabbyStore((s) => s.library);
    const localFilter = useTwabbyStore((s) => s.localFilter);
    const remoteFilter = useTwabbyStore((s) => s.remoteAlbumFilter);
    const allFilter = useTwabbyStore((s) => s.allAlbumFilter);
    const subset = useActiveSubset();
    const { query } = useAlbumListFilters(ItemListKey.ALBUM);
    const { searchTerm, sortBy, sortOrder } = query as AlbumListQuery;

    return useMemo((): Omit<AlbumListQuery, 'limit' | 'startIndex'> => {
        const base = { searchTerm, sortBy, sortOrder };
        if (library === 'local') {
            return { ...base, _custom: { twabbyLocal: withSubset(localFilter, subset) } };
        }
        if (library === 'all') return { ...base, _custom: { twabbyAll: allQueryPart(allFilter) } };
        return { ...base, ...remoteQuery(remoteFilter) };
    }, [allFilter, library, localFilter, remoteFilter, searchTerm, sortBy, sortOrder, subset]);
};

export const useTrackListQuery = () => {
    const library = useTwabbyStore((s) => s.library);
    const localFilter = useTwabbyStore((s) => s.localTrackFilter);
    const remoteFilter = useTwabbyStore((s) => s.remoteTrackFilter);
    const allFilter = useTwabbyStore((s) => s.allTrackFilter);
    const subset = useActiveSubset();
    const { query } = useSongListFilters(ItemListKey.SONG);
    const { searchTerm, sortBy, sortOrder } = query as SongListQuery;

    return useMemo((): Omit<SongListQuery, 'limit' | 'startIndex'> => {
        const base = { searchTerm, sortBy, sortOrder };
        if (library === 'local') {
            return { ...base, _custom: { twabbyLocal: withSubset(localFilter, subset) } };
        }
        if (library === 'all') return { ...base, _custom: { twabbyAll: allQueryPart(allFilter) } };
        return { ...base, ...remoteTrackQuery(remoteFilter) };
    }, [allFilter, library, localFilter, remoteFilter, searchTerm, sortBy, sortOrder, subset]);
};
