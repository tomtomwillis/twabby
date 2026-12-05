import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { genresQueries } from '/@/renderer/features/genres/api/genres-api';
import { useCurrentServerId } from '/@/renderer/store';
import { FilterCategory, FilterValue } from '/@/renderer/twabby/filters/filter-panel';
import { formatCategories } from '/@/renderer/twabby/filters/format-filter';
import { FilterKind } from '/@/renderer/twabby/filters/use-filter-categories';
import { useLocalFacets } from '/@/renderer/twabby/local/use-local-library';
import { AllFilter, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { AlbumArtistListSort, GenreListSort, SortOrder } from '/@/shared/types/domain-types';

interface Named {
    id?: string;
    name: string;
    remoteCount?: null | number;
}

/** One value per name (case-insensitive) across both libraries, counts added up. */
const union = (remote: Named[], local: { count: number; name: string }[]) => {
    const byName = new Map<string, FilterValue & { ids: string[] }>();
    for (const r of remote) {
        const key = r.name.toLowerCase();
        const v = byName.get(key) ?? { count: 0, ids: [], label: r.name, value: r.name };
        v.count = (v.count ?? 0) + (r.remoteCount ?? 0);
        if (r.id) v.ids.push(r.id);
        byName.set(key, v);
    }
    for (const l of local) {
        const key = l.name.toLowerCase();
        const v = byName.get(key) ?? { count: 0, ids: [], label: l.name, value: l.name };
        v.count = (v.count ?? 0) + l.count;
        byName.set(key, v);
    }
    return [...byName.values()].sort((a, b) =>
        a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }),
    );
};

const orUndefined = <T,>(list: T[]) => (list.length ? list : undefined);

/**
 * "All" library filters: one set that applies to both libraries. Genre and Artist match by name;
 * filters only one library has are marked, and using them leaves the other library out.
 */
export const useAllFilterCategories = (kind: FilterKind) => {
    const serverId = useCurrentServerId();
    const filter = useTwabbyStore((s) => (kind === 'album' ? s.allAlbumFilter : s.allTrackFilter));
    const set = useTwabbyStore((s) =>
        kind === 'album' ? s.setAllAlbumFilter : s.setAllTrackFilter,
    );
    const { data: facets, isLoading: facetsLoading } = useLocalFacets();
    const genres = useQuery({
        ...genresQueries.list({
            query: { sortBy: GenreListSort.NAME, sortOrder: SortOrder.ASC, startIndex: 0 },
            serverId,
        }),
        enabled: Boolean(serverId),
        staleTime: 5 * 60_000,
    });
    const artists = useQuery({
        ...artistsQueries.albumArtistList({
            query: { sortBy: AlbumArtistListSort.NAME, sortOrder: SortOrder.ASC, startIndex: 0 },
            serverId,
        }),
        enabled: Boolean(serverId),
        staleTime: 5 * 60_000,
    });

    const genreValues = useMemo(
        () =>
            union(
                (genres.data?.items ?? []).map((g) => ({
                    id: g.id,
                    name: g.name,
                    remoteCount: kind === 'album' ? g.albumCount : g.songCount,
                })),
                facets?.genres ?? [],
            ),
        [facets?.genres, genres.data, kind],
    );
    const artistValues = useMemo(
        () =>
            union(
                (artists.data?.items ?? []).map((a) => ({
                    id: a.id,
                    name: a.name,
                    remoteCount: kind === 'album' ? a.albumCount : a.songCount,
                })),
                facets?.artists ?? [],
            ),
        [artists.data, facets?.artists, kind],
    );

    const categories = useMemo((): FilterCategory[] => {
        const toggle = (key: 'favorite' | 'hasRating', label: string) => ({
            checked: Boolean(filter[key]),
            key,
            label,
            onChange: (on: boolean) => set({ [key]: on || undefined }),
        });
        // Picking names also records the matching Navidrome ids.
        const byName = (
            values: (FilterValue & { ids: string[] })[],
            key: 'artists' | 'genres',
            idsKey: 'remoteArtistIds' | 'remoteGenreIds',
        ) => ({
            onChange: (names: string[]) => {
                const chosen = new Set(names.map((n) => n.toLowerCase()));
                const ids = values
                    .filter((v) => chosen.has(v.value.toLowerCase()))
                    .flatMap((v) => v.ids);
                set({ [idsKey]: orUndefined(ids), [key]: orUndefined(names) } as AllFilter);
            },
            selected: filter[key] ?? [],
            values,
        });
        const localList = (key: 'keys' | 'myTags', label: string) =>
            ({
                key,
                kind: 'values',
                label,
                loading: facetsLoading,
                onChange: (selected: string[]) => set({ [key]: orUndefined(selected) }),
                selected: filter[key] ?? [],
                values: (facets?.[key] ?? []).map((f) => ({
                    count: f.count,
                    label: f.name,
                    value: f.name,
                })),
            }) as const;

        // Library switches: on = shown. Turning one off is the filter; both off isn't allowed.
        const library = (key: 'hideLocal' | 'hideRemote', label: string) => ({
            active: Boolean(filter[key]),
            checked: !filter[key],
            key,
            label,
            onChange: (on: boolean) => {
                const other = key === 'hideLocal' ? 'hideRemote' : 'hideLocal';
                set({ [key]: on ? undefined : true, ...(on ? {} : { [other]: undefined }) });
            },
        });

        return [
            {
                key: 'library',
                kind: 'toggles',
                label: 'Library',
                toggles: [library('hideRemote', 'Navidrome'), library('hideLocal', 'Local files')],
            },
            {
                extra: (
                    <span style={{ fontSize: 'var(--theme-font-size-xs)', opacity: 0.6 }}>
                        Navidrome only: turning one on leaves local files out.
                    </span>
                ),
                key: 'toggles',
                kind: 'toggles',
                label: 'Toggles',
                toggles: [toggle('favorite', 'Favourited'), toggle('hasRating', 'Rated')],
            },
            {
                key: 'genres',
                kind: 'values',
                label: 'Genre',
                loading: genres.isLoading || facetsLoading,
                ...byName(genreValues, 'genres', 'remoteGenreIds'),
            },
            {
                key: 'artists',
                kind: 'values',
                label: 'Artist',
                loading: artists.isLoading || facetsLoading,
                ...byName(artistValues, 'artists', 'remoteArtistIds'),
            },
            {
                key: 'year',
                kind: 'range',
                label: 'Year',
                max: filter.year,
                min: filter.year,
                onChange: ({ min }) => set({ year: min }),
                single: true,
            },
            { ...localList('myTags', 'My Tags (local)'), more: true },
            {
                key: 'bpm',
                kind: 'range',
                label: 'BPM (local)',
                max: filter.maxBpm,
                min: filter.minBpm,
                more: true,
                onChange: ({ max, min }) => set({ maxBpm: max, minBpm: min }),
            },
            { ...localList('keys', 'Key (local)'), more: true },
            ...(kind === 'track'
                ? formatCategories({
                      onBitrates: ([bitrate]) => set({ bitrate }),
                      onFormats: ([format]) => set({ format }),
                      selectedBitrates: filter.bitrate ? [filter.bitrate] : [],
                      selectedFormats: filter.format ? [filter.format] : [],
                      single: true,
                  })
                : []),
        ];
    }, [
        artistValues,
        artists.isLoading,
        facets,
        facetsLoading,
        filter,
        genreValues,
        genres.isLoading,
        kind,
        set,
    ]);

    return { categories, clear: () => set(null) };
};
