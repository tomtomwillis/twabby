import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { genresQueries } from '/@/renderer/features/genres/api/genres-api';
import { sharedQueries } from '/@/renderer/features/shared/api/shared-api';
import { useCurrentServerId } from '/@/renderer/store';
import { FilterCategory } from '/@/renderer/twabby/filters/filter-panel';
import { formatCategories } from '/@/renderer/twabby/filters/format-filter';
import { useLocalFacets } from '/@/renderer/twabby/local/use-local-library';
import { useStickerIndex } from '/@/renderer/twabby/stickers/use-stickers';
import { openYabbyVilleSettings } from '/@/renderer/twabby/stickers/yabbyville-settings';
import { RemoteFilter, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { titleCase } from '/@/renderer/utils';
import { NDSongQueryFieldsLabelMap } from '/@/shared/api/navidrome/navidrome-types';
import { Button } from '/@/shared/components/button/button';
import { Text } from '/@/shared/components/text/text';
import {
    AlbumArtistListSort,
    GenreListSort,
    LibraryItem,
    SortOrder,
} from '/@/shared/types/domain-types';
import { LocalFacets } from '/@/shared/types/twabby-local';

export type FilterKind = 'album' | 'track';

const facetValues = (list: LocalFacets['genres'] = []) =>
    list.map((f) => ({ count: f.count, label: f.name, value: f.name }));

const orUndefined = <T,>(list: T[]) => (list.length ? list : undefined);

/** Local library: Tags, Genre, BPM, Key, Artist, Year. */
export const useLocalFilterCategories = (kind: FilterKind) => {
    const filter = useTwabbyStore((s) => (kind === 'album' ? s.localFilter : s.localTrackFilter));
    const set = useTwabbyStore((s) =>
        kind === 'album' ? s.setLocalFilter : s.setLocalTrackFilter,
    );
    const { data: facets, isLoading } = useLocalFacets();

    const categories = useMemo((): FilterCategory[] => {
        const list = (key: 'artists' | 'genres' | 'keys' | 'myTags', label: string) =>
            ({
                key,
                kind: 'values',
                label,
                loading: isLoading,
                onChange: (selected: string[]) => set({ [key]: orUndefined(selected) }),
                selected: filter[key] ?? [],
                values: facetValues(facets?.[key]),
            }) as const;
        return [
            list('myTags', 'Tags'),
            list('genres', 'Genre'),
            {
                key: 'bpm',
                kind: 'range',
                label: 'BPM',
                max: filter.maxBpm,
                min: filter.minBpm,
                onChange: ({ max, min }) => set({ maxBpm: max, minBpm: min }),
            },
            list('keys', 'Key'),
            list('artists', 'Artist'),
            {
                key: 'year',
                kind: 'range',
                label: 'Year',
                max: filter.maxYear,
                min: filter.minYear,
                onChange: ({ max, min }) => set({ maxYear: max, minYear: min }),
            },
            ...(kind === 'track'
                ? formatCategories({
                      bitrates: facets?.bitrates ?? [],
                      formats: facets?.formats ?? [],
                      onBitrates: (bitrates) => set({ bitrates: orUndefined(bitrates) }),
                      onFormats: (formats) => set({ formats: orUndefined(formats) }),
                      selectedBitrates: filter.bitrates ?? [],
                      selectedFormats: filter.formats ?? [],
                  })
                : []),
        ];
    }, [facets, filter, isLoading, kind, set]);

    return { categories, clear: () => set(null) };
};

/**
 * Navidrome: toggles (favourites, ratings, stickers…), Genre, Artist, Year, Stickered by, then
 * one category per tag the server indexes (record label, release type, mood, …), so the list
 * follows whatever metadata the library actually has.
 */
export const useRemoteFilterCategories = (kind: FilterKind) => {
    const serverId = useCurrentServerId();
    const filter = useTwabbyStore((s) =>
        kind === 'album' ? s.remoteAlbumFilter : s.remoteTrackFilter,
    );
    const set = useTwabbyStore((s) =>
        kind === 'album' ? s.setRemoteAlbumFilter : s.setRemoteTrackFilter,
    );
    const stickerFilter = useTwabbyStore((s) => s.stickerFilter);
    const setStickerFilter = useTwabbyStore((s) => s.setStickerFilter);
    const { members, snapshot } = useStickerIndex();
    const stickersOn = kind === 'album' && Boolean(snapshot?.hasToken);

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
    const tagList = useQuery({
        ...sharedQueries.tagList({
            query: { type: kind === 'album' ? LibraryItem.ALBUM : LibraryItem.SONG },
            serverId,
        }),
        enabled: Boolean(serverId),
        staleTime: 60 * 60_000,
    });

    const tagCategories = useMemo((): FilterCategory[] => {
        const excluded = new Set(
            (kind === 'album' ? tagList.data?.excluded.album : tagList.data?.excluded.song) ?? [],
        );
        const tags = filter.tags ?? {};
        const setTag = (name: string, ids: string[]) => {
            const next = { ...tags, [name]: ids };
            if (!ids.length) delete next[name];
            set({ tags: Object.keys(next).length ? next : undefined });
        };
        return (tagList.data?.tags ?? [])
            .filter((t) => !excluded.has(t.name))
            .map((t) => {
                const values = t.options
                    .map((o) => ({
                        count: kind === 'album' ? o.albumCount : o.songCount,
                        label: o.name,
                        value: o.id,
                    }))
                    // Values only on tracks (or only on albums) don't help this list.
                    .filter((v) => v.count !== 0);
                return {
                    key: `tag:${t.name}`,
                    kind: 'values' as const,
                    label: NDSongQueryFieldsLabelMap[t.name] ?? titleCase(t.name),
                    more: true,
                    onChange: (ids: string[]) => setTag(t.name, ids),
                    selected: tags[t.name] ?? [],
                    values,
                };
            })
            .filter((c) => c.values.length > 0 || c.selected.length > 0);
    }, [filter.tags, kind, set, tagList.data]);

    const categories = useMemo((): FilterCategory[] => {
        const toggle = (key: Exclude<keyof RemoteFilter, 'tags'>, label: string) => ({
            checked: Boolean(filter[key]),
            key,
            label,
            onChange: (on: boolean) => set({ [key]: on || undefined }),
        });
        const toggles = [
            toggle('favorite', 'Favourited'),
            toggle('hasRating', 'Rated'),
            ...(kind === 'album'
                ? [
                      toggle('recentlyAdded', 'Recently added'),
                      toggle('isRecentlyPlayed', 'Recently played'),
                      toggle('compilation', 'Compilation'),
                  ]
                : []),
            ...(stickersOn
                ? [
                      {
                          checked: stickerFilter.hasStickers,
                          key: 'hasStickers',
                          label: 'Has stickers',
                          onChange: (on: boolean) => setStickerFilter({ hasStickers: on }),
                      },
                  ]
                : []),
        ];

        return [
            {
                extra:
                    kind === 'album' && !snapshot?.hasToken ? (
                        <Text isMuted size="xs">
                            YabbyVille stickers are off.{' '}
                            <Button
                                onClick={openYabbyVilleSettings}
                                size="compact-xs"
                                variant="subtle"
                            >
                                Set up
                            </Button>
                        </Text>
                    ) : undefined,
                key: 'toggles',
                kind: 'toggles',
                label: 'Toggles',
                toggles,
            },
            {
                key: 'genres',
                kind: 'values',
                label: 'Genre',
                loading: genres.isLoading,
                onChange: (selected) => set({ genreIds: orUndefined(selected) }),
                selected: filter.genreIds ?? [],
                values: (genres.data?.items ?? []).map((g) => ({
                    count: kind === 'album' ? g.albumCount : g.songCount,
                    label: g.name,
                    value: g.id,
                })),
            },
            {
                key: 'artists',
                kind: 'values',
                label: 'Artist',
                loading: artists.isLoading,
                onChange: (selected) => set({ artistIds: orUndefined(selected) }),
                selected: filter.artistIds ?? [],
                values: (artists.data?.items ?? []).map((a) => ({
                    count: kind === 'album' ? a.albumCount : a.songCount,
                    label: a.name,
                    value: a.id,
                })),
            },
            {
                key: 'year',
                kind: 'range',
                label: 'Year',
                max: filter.maxYear,
                min: filter.minYear,
                onChange: ({ max, min }) => set({ maxYear: max, minYear: min }),
                // Navidrome filters by one year, not a range.
                single: true,
            },
            ...(kind === 'track'
                ? formatCategories({
                      onBitrates: ([bitrate]) => set({ bitrate }),
                      onFormats: ([format]) => set({ format }),
                      selectedBitrates: filter.bitrate ? [filter.bitrate] : [],
                      selectedFormats: filter.format ? [filter.format] : [],
                      single: true,
                  })
                : []),
            ...(stickersOn
                ? [
                      {
                          key: 'stickeredBy',
                          kind: 'values' as const,
                          label: 'Stickered by',
                          onChange: (memberIds: string[]) => setStickerFilter({ memberIds }),
                          selected: stickerFilter.memberIds,
                          values: members.map((m) => ({
                              count: m.count,
                              label: m.name,
                              value: m.id,
                          })),
                      },
                  ]
                : []),
            ...tagCategories,
        ];
    }, [
        tagCategories,
        artists.data,
        artists.isLoading,
        filter,
        genres.data,
        genres.isLoading,
        kind,
        members,
        set,
        setStickerFilter,
        snapshot?.hasToken,
        stickerFilter,
        stickersOn,
    ]);

    const clear = () => {
        set(null);
        if (kind === 'album') setStickerFilter({ hasStickers: false, memberIds: [] });
    };

    return { categories, clear };
};
