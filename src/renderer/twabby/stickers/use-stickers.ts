import { useQuery, useQueryClient } from '@tanstack/react-query';
import isElectron from 'is-electron';
import { useCallback, useMemo } from 'react';

import { StickerFilter } from '/@/renderer/twabby/store/twabby.store';
import { TwabbySticker, TwabbyStickerSnapshot } from '/@/shared/types/twabby-stickers';

const STICKERS_KEY = ['twabby', 'stickers'] as const;
const CACHED_KEY = ['twabby', 'stickers-cached'] as const;
// Stickers rarely change once posted: a long interval is enough, "Sync now" forces one.
const SYNC_INTERVAL = 30 * 60 * 1000;

const api = () => (isElectron() ? window.api.twabbyStickers : null);

/**
 * All YabbyVille stickers. The disk cache is shown immediately, then a background sync
 * replaces it (on start and every 30 minutes). Unchanged data keeps the same object, so
 * nothing re-renders when a sync finds no changes.
 */
export const useStickerSnapshot = () => {
    const cached = useQuery({
        enabled: Boolean(api()),
        queryFn: () => api()!.cached(),
        queryKey: CACHED_KEY,
        staleTime: Infinity,
    });

    return useQuery({
        enabled: Boolean(api()),
        placeholderData: cached.data,
        queryFn: () => api()!.sync(),
        queryKey: STICKERS_KEY,
        refetchInterval: SYNC_INTERVAL,
        refetchOnWindowFocus: false,
        staleTime: SYNC_INTERVAL,
    });
};

export const useStickerActions = () => {
    const queryClient = useQueryClient();
    const resync = useCallback(
        () => queryClient.refetchQueries({ queryKey: STICKERS_KEY }),
        [queryClient],
    );
    const setToken = useCallback(
        async (token: null | string) => {
            await api()?.setToken(token);
            await resync();
        },
        [resync],
    );
    return { resync, setToken };
};

export interface StickerIndex {
    byAlbum: Map<string, TwabbySticker[]>;
    images: TwabbyStickerSnapshot['images'];
    members: StickerMember[];
    snapshot: TwabbyStickerSnapshot | undefined;
}

export interface StickerMember {
    count: number;
    id: string;
    name: string;
}

export const useStickerIndex = (): StickerIndex => {
    const { data } = useStickerSnapshot();

    return useMemo(() => {
        const byAlbum = new Map<string, TwabbySticker[]>();
        const members = new Map<string, StickerMember>();
        for (const s of data?.stickers ?? []) {
            const list = byAlbum.get(s.albumId) ?? [];
            list.push(s);
            byAlbum.set(s.albumId, list);
            const m = members.get(s.userId) ?? {
                count: 0,
                id: s.userId,
                name: s.username ?? 'Unknown member',
            };
            m.count += 1;
            members.set(s.userId, m);
        }
        return {
            byAlbum,
            images: data?.images ?? {},
            members: [...members.values()].sort((a, b) => a.name.localeCompare(b.name)),
            snapshot: data,
        };
    }, [data]);
};

/** Album ids that pass the sticker filter, or null when the filter is off. */
export const useStickerFilteredAlbumIds = (filter: StickerFilter): null | string[] => {
    const { byAlbum } = useStickerIndex();
    return useMemo(() => {
        if (!filter.hasStickers && filter.memberIds.length === 0) return null;
        const members = new Set(filter.memberIds);
        const ids: string[] = [];
        for (const [albumId, stickers] of byAlbum) {
            if (members.size === 0 || stickers.some((s) => members.has(s.userId))) {
                ids.push(albumId);
            }
        }
        return ids;
    }, [byAlbum, filter.hasStickers, filter.memberIds]);
};
