/**
 * TWABBY drag-and-drop helpers built on Feishin's useDragDrop. Drags carry Song objects
 * (itemType SONG, operation ADD), so Feishin's own drop targets (sidebar playlists, queue)
 * accept them too.
 */
import { useMemo } from 'react';

import { getAlbumSongsById, getPlaylistSongsById } from '/@/renderer/features/player/utils';
import { useDragDrop } from '/@/renderer/hooks/use-drag-drop';
import { queryClient } from '/@/renderer/lib/react-query';
import { LibraryItem, Song } from '/@/shared/types/domain-types';
import { DragData, DragOperation, DragTarget } from '/@/shared/types/drag-and-drop';

const SONG_TYPES = new Set<LibraryItem | undefined>([
    LibraryItem.PLAYLIST_SONG,
    LibraryItem.QUEUE_SONG,
    LibraryItem.SONG,
]);
const DROPPABLE = new Set<LibraryItem | undefined>([
    LibraryItem.ALBUM,
    LibraryItem.PLAYLIST,
    ...SONG_TYPES,
]);

/** Drags that can be turned into a list of songs. */
export const canDropAsSongs = (source: DragData) =>
    DROPPABLE.has(source.itemType) && (source.operation?.includes(DragOperation.ADD) ?? false);

type WithServer = { _serverId: string; id: string };

const byServer = <T extends WithServer>(items: T[]) => {
    const groups = new Map<string, T[]>();
    for (const item of items) {
        groups.set(item._serverId, [...(groups.get(item._serverId) ?? []), item]);
    }
    return groups;
};

/** Expand a drop (songs, albums or playlists) into its songs, in order. */
export const resolveDroppedSongs = async (source: DragData): Promise<Song[]> => {
    const items = (source.item ?? []) as WithServer[];

    if (SONG_TYPES.has(source.itemType)) {
        // Queue songs carry a per-queue id; drop it so they behave as plain songs.
        return (items as (Song & { _uniqueId?: string })[]).map(
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            ({ _uniqueId, ...song }) => song as Song,
        );
    }

    if (source.itemType === LibraryItem.ALBUM) {
        const songs: Song[] = [];
        for (const [serverId, albums] of byServer(items)) {
            const res = await getAlbumSongsById({
                id: albums.map((a) => a.id),
                queryClient,
                serverId,
            });
            // Keep the dragged album order.
            const order = new Map(albums.map((a, i) => [a.id, i]));
            const list = [...(res?.items ?? [])].sort(
                (a, b) => (order.get(a.albumId) ?? 0) - (order.get(b.albumId) ?? 0),
            );
            songs.push(...list);
        }
        return songs;
    }

    if (source.itemType === LibraryItem.PLAYLIST) {
        const songs: Song[] = [];
        for (const playlist of items) {
            const res = await getPlaylistSongsById({
                id: playlist.id,
                queryClient,
                serverId: playlist._serverId,
            });
            songs.push(...(res?.items ?? []));
        }
        return songs;
    }

    return [];
};

export const songKey = (song: Pick<Song, '_serverId' | 'id'>) => `${song._serverId}:${song.id}`;

/** Make an element draggable as a set of songs. */
export const useSongDrag = <T extends HTMLElement>(songs: Song[], enabled = true) => {
    const drag = useMemo(
        () => ({
            getId: () => songs.map((s) => s.id),
            getItem: () => songs,
            itemType: LibraryItem.SONG,
            operation: [DragOperation.ADD],
            target: DragTarget.SONG,
        }),
        [songs],
    );
    return useDragDrop<T>({ drag, isEnabled: enabled && songs.length > 0 });
};
