import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '/@/renderer/api';
import { useAuthStore } from '/@/renderer/store';
import { TWABBY_ALL_SERVER_ID } from '/@/renderer/twabby/all/all-controller';
import { parsePlaylistItemId } from '/@/renderer/twabby/local/local-controller';
import { ItemRef } from '/@/renderer/twabby/store/twabby.store';
import { toast } from '/@/shared/components/toast/toast';
import {
    CreatePlaylistBody,
    Playlist,
    PlaylistListSort,
    Song,
    SortOrder,
    UpdatePlaylistBody,
} from '/@/shared/types/domain-types';
import { LocalPlaylistEdit, TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';

/** Under Feishin's [serverId, 'playlists'] prefix, so its own invalidations refresh these too. */
const keys = {
    list: (serverId: string) => [serverId, 'playlists', 'twabby-list'] as const,
    root: (serverId: string) => [serverId, 'playlists'] as const,
    songs: (serverId: string, id: string) => [serverId, 'playlists', 'twabby-songs', id] as const,
};

export const isSmart = (p?: null | Playlist) => Boolean(p?.rules);

const fetchPlaylists = async (serverId: string, signal?: AbortSignal) =>
    (
        await api.controller.getPlaylistList({
            apiClientProps: { serverId, signal },
            query: { sortBy: PlaylistListSort.NAME, sortOrder: SortOrder.ASC, startIndex: 0 },
        })
    ).items;

type Foldered = Playlist & { folder?: null | string };

/** "All": both libraries' playlists, grouped under a folder per library. */
const fetchAllPlaylists = async (signal?: AbortSignal) => {
    const remoteId = useAuthStore.getState().currentServer?.id;
    const [remote, local] = await Promise.all([
        remoteId ? fetchPlaylists(remoteId, signal).catch(() => []) : [],
        fetchPlaylists(TWABBY_LOCAL_SERVER_ID, signal).catch(() => []),
    ]);
    return [
        ...remote.map((p) => ({ ...p, folder: 'Navidrome' })),
        ...(local as Foldered[]).map((p) => ({
            ...p,
            folder: p.folder ? `Apple Music / ${p.folder}` : 'Apple Music',
        })),
    ] as Playlist[];
};

export const usePlaylistList = (serverId: string) => {
    // Apple Music playlists can change in the Music app at any time: keep checking.
    const watch = serverId === TWABBY_LOCAL_SERVER_ID || serverId === TWABBY_ALL_SERVER_ID;
    return useQuery({
        enabled: Boolean(serverId),
        queryFn: ({ signal }) =>
            serverId === TWABBY_ALL_SERVER_ID
                ? fetchAllPlaylists(signal)
                : fetchPlaylists(serverId, signal),
        queryKey: keys.list(serverId),
        refetchInterval: watch ? 20_000 : false,
        staleTime: watch ? 10_000 : 60_000,
    });
};

const songsQuery = (ref: ItemRef) => ({
    queryFn: async ({ signal }: { signal?: AbortSignal }) =>
        (
            await api.controller.getPlaylistSongList({
                apiClientProps: { serverId: ref.serverId, signal },
                query: { id: ref.id },
            })
        ).items,
    queryKey: keys.songs(ref.serverId, ref.id),
    staleTime: 30_000,
});

export const usePlaylistSongs = (ref: ItemRef | null) =>
    useQuery({
        ...songsQuery(ref ?? { id: '', serverId: '' }),
        enabled: Boolean(ref),
        refetchInterval: ref?.serverId === TWABBY_LOCAL_SERVER_ID ? 15_000 : false,
    });

const sameLibrary = (playlist: ItemRef, songs: Song[]) => {
    const ok = songs.filter((s) => s._serverId === playlist.serverId);
    const skipped = songs.length - ok.length;
    if (skipped) {
        toast.warn({
            message:
                playlist.serverId === TWABBY_LOCAL_SERVER_ID
                    ? `${skipped} server track(s) skipped: local playlists hold local files only.`
                    : `${skipped} local track(s) skipped: server playlists hold server tracks only.`,
        });
    }
    return ok;
};

/**
 * Navidrome can't say which playlists hold a track, so read every playlist once (sharing the
 * per-playlist cache) and index them: song id -> playlist ids. Kept for five minutes.
 */
const fetchMembership = async (
    queryClient: ReturnType<typeof useQueryClient>,
    serverId: string,
    signal?: AbortSignal,
) => {
    const playlists = await fetchPlaylists(serverId, signal);
    const out: Record<string, string[]> = {};
    const queue = [...playlists];
    const worker = async () => {
        for (let p = queue.shift(); p; p = queue.shift()) {
            const songs = await queryClient
                .fetchQuery(songsQuery({ id: p.id, serverId }))
                .catch(() => [] as Song[]);
            for (const song of songs) {
                if (!out[song.id]?.includes(p.id)) (out[song.id] ??= []).push(p.id);
            }
        }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    return out;
};

/** The playlists (in the track's own library) that hold this track. */
export const useTrackPlaylists = (song: null | Song) => {
    const queryClient = useQueryClient();
    const serverId = song?._serverId ?? '';
    const isLocal = serverId === TWABBY_LOCAL_SERVER_ID;
    const { data: playlists } = usePlaylistList(serverId);
    // Apple Music: asked per track (the main process keeps its own index).
    const local = useQuery({
        enabled: Boolean(song) && isLocal,
        queryFn: async () => (await window.api.twabbyLocal.playlistsOf([song!.id]))[song!.id] ?? [],
        queryKey: [serverId, 'playlists', 'twabby-of', song?.id],
        staleTime: 60_000,
    });
    // Navidrome: one index for the whole server.
    const remote = useQuery({
        enabled: Boolean(song) && !isLocal,
        queryFn: ({ signal }) => fetchMembership(queryClient, serverId, signal),
        queryKey: [serverId, 'playlists', 'twabby-membership'],
        staleTime: 5 * 60_000,
    });
    const ids = isLocal ? local.data : song ? remote.data?.[song.id] : undefined;
    const found = (ids ?? [])
        .map((id) => playlists?.find((p) => p.id === id))
        .filter((p): p is Playlist => Boolean(p))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    return {
        isLoading: (isLocal ? local.isLoading : remote.isLoading) || !playlists,
        playlists: found,
    };
};

/** Playlist edits. Each one updates the list on screen first, then saves the new order. */
export const usePlaylistActions = (ref: ItemRef | null) => {
    const queryClient = useQueryClient();

    return useMemo(() => {
        if (!ref) return null;
        const songsKey = keys.songs(ref.serverId, ref.id);
        const current = () => queryClient.getQueryData<Song[]>(songsKey) ?? [];
        const apiClientProps = { serverId: ref.serverId };

        const commit = async (next: Song[], save: () => Promise<unknown>) => {
            const before = current();
            queryClient.setQueryData(songsKey, next);
            try {
                await save();
            } catch (error) {
                queryClient.setQueryData(songsKey, before);
                toast.error({ message: (error as Error).message, title: 'Playlist not saved' });
            } finally {
                queryClient.invalidateQueries({ queryKey: keys.root(ref.serverId) });
                queryClient.invalidateQueries({ queryKey: keys.root(TWABBY_ALL_SERVER_ID) });
            }
        };

        const replace = (next: Song[]) =>
            commit(next, () =>
                api.controller.replacePlaylist({
                    apiClientProps,
                    body: { songId: next.map((s) => s.id) },
                    query: { id: ref.id },
                }),
            );

        // Apple Music (local) playlists are edited in place, by position, never replaced:
        // they may hold streaming tracks TWABBY can't see.
        const isLocal = ref.serverId === TWABBY_LOCAL_SERVER_ID;
        const at = (song?: Song) => parsePlaylistItemId(song?.playlistItemId);
        const editLocal = (edit: LocalPlaylistEdit) => async () => {
            const { imported } = await window.api.twabbyLocal.editPlaylist(edit);
            if (imported) {
                toast.info({
                    message: `${imported} file(s) were also added to your Apple Music library`,
                });
            }
        };

        const moveInList = (list: Song[], from: number[], to: number) => {
            const moving = new Set(from);
            const rest = list.filter((_s, i) => !moving.has(i));
            const before = from.filter((i) => i < to).length;
            const index = Math.max(0, Math.min(rest.length, to - before));
            return [...rest.slice(0, index), ...from.map((i) => list[i]), ...rest.slice(index)];
        };

        return {
            /** Insert songs at a position (end if omitted). Skips songs already there. */
            insert: async (songs: Song[], index?: number) => {
                // Load the playlist first (it may not be open) so duplicates are caught.
                const list = await queryClient.fetchQuery(songsQuery(ref));
                const have = new Set(list.map((s) => s.id));
                const fresh = sameLibrary(ref, songs).filter((s) => {
                    if (have.has(s.id)) return false;
                    have.add(s.id);
                    return true;
                });
                if (songs.length && !fresh.length) {
                    toast.info({ message: 'Already in this playlist' });
                    return 0;
                }
                if (!fresh.length) return 0;
                const i = index ?? list.length;
                const next = [...list.slice(0, i), ...fresh, ...list.slice(i)];
                if (isLocal) {
                    const target = list[i];
                    await commit(
                        next,
                        editLocal({
                            before: target ? at(target).position : null,
                            guard: target ? [at(target)] : [],
                            id: ref.id,
                            op: 'insert',
                            paths: fresh.flatMap((s) => (s.path ? [s.path] : [])),
                        }),
                    );
                } else if (i >= list.length) {
                    await commit(next, () =>
                        api.controller.addToPlaylist({
                            apiClientProps,
                            body: { songId: fresh.map((s) => s.id) },
                            query: { id: ref.id },
                        }),
                    );
                } else {
                    await replace(next);
                }
                return fresh.length;
            },
            /** Move the rows at `from` to sit before row `to` (in the original numbering). */
            move: (from: number[], to: number) => {
                const list = current();
                const next = moveInList(list, from, to);
                if (next.every((s, i) => s === list[i])) return;
                if (!isLocal) return replace(next);
                const target = list[to];
                const rows = from.map((i) => at(list[i]));
                return commit(
                    next,
                    editLocal({
                        before: target ? at(target).position : null,
                        from: rows.map((r) => r.position),
                        guard: [...rows, ...(target ? [at(target)] : [])],
                        id: ref.id,
                        op: 'move',
                    }),
                );
            },
            remove: (indexes: number[]) => {
                const list = current();
                const drop = new Set(indexes);
                const next = list.filter((_s, i) => !drop.has(i));
                if (!isLocal) return replace(next);
                const rows = indexes.map((i) => at(list[i]));
                return commit(
                    next,
                    editLocal({
                        guard: rows,
                        id: ref.id,
                        op: 'remove',
                        positions: rows.map((r) => r.position),
                    }),
                );
            },
        };
    }, [queryClient, ref]);
};

export const usePlaylistAdmin = (serverId: string) => {
    const queryClient = useQueryClient();
    const refresh = () =>
        Promise.all([
            queryClient.invalidateQueries({ queryKey: keys.root(serverId) }),
            queryClient.invalidateQueries({ queryKey: keys.root(TWABBY_ALL_SERVER_ID) }),
        ]);
    const apiClientProps = { serverId };
    const isLocal = serverId === TWABBY_LOCAL_SERVER_ID;

    return {
        create: async (body: CreatePlaylistBody) => {
            const res = await api.controller.createPlaylist({ apiClientProps, body });
            await refresh();
            return res?.id;
        },
        remove: async (playlist: Playlist) => {
            await api.controller.deletePlaylist({ apiClientProps, query: { id: playlist.id } });
            await refresh();
        },
        /** Returns the playlist's id afterwards (unchanged; kept for callers). */
        rename: async (playlist: Playlist, name: string) => {
            const id = playlist.id;
            if (isLocal) {
                await window.api.twabbyLocal.renamePlaylist(playlist.id, name);
            } else {
                await api.controller.updatePlaylist({
                    apiClientProps,
                    body: {
                        comment: playlist.description ?? '',
                        name,
                        public: playlist.public ?? false,
                    },
                    query: { id: playlist.id },
                });
            }
            await refresh();
            return id;
        },
        /** Change a server playlist's details (name, description, public, smart rules). */
        update: async (id: string, body: UpdatePlaylistBody) => {
            await api.controller.updatePlaylist({ apiClientProps, body, query: { id } });
            await refresh();
        },
    };
};
