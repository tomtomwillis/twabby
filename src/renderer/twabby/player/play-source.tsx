import clsx from 'clsx';
import { useCallback, useEffect, useMemo } from 'react';

import styles from './play-source.module.css';

import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { getAlbumSongsById } from '/@/renderer/features/player/utils';
import { queryClient } from '/@/renderer/lib/react-query';
import { usePlayerSong } from '/@/renderer/store';
import { usePlaylistList } from '/@/renderer/twabby/modes/playlists/use-playlists';
import { useAlbumPanelTabStore, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { Song } from '/@/shared/types/domain-types';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';
import { Play } from '/@/shared/types/types';

/** Where a queued track came from; stored on the queued song itself. */
export type PlaySource =
    | { id: string; kind: 'album'; name: string; serverId: string }
    | { id: string; kind: 'playlist'; name: string; serverId: string }
    | { kind: 'hold'; name: string };

type WithSource = Song & { _contextPlaylistId?: null | string; _twabbySource?: PlaySource };

export const withSource = (songs: Song[], source: PlaySource): Song[] =>
    songs.map((s) => ({ ...s, _twabbySource: source }) as WithSource);

/** Queue helpers that record the source, for the playbar's "Playing from" line. */
export const useTwabbyPlay = () => {
    const player = usePlayer();

    const playSongs = useCallback(
        (songs: Song[], type: Play, source: PlaySource, startId?: string) =>
            player.addToQueueByData(
                withSource(songs, source),
                type,
                startId,
                source.kind === 'playlist' ? source.id : null,
            ),
        [player],
    );

    const playAlbum = useCallback(
        async (album: { _serverId: string; id: string; name: string }, type: Play) => {
            // Playing (not queueing) an album shows its tracks in Album mode's right panel.
            if (type === Play.NOW || type === Play.SHUFFLE) {
                useAlbumPanelTabStore.getState().setTab('Tracks');
            }
            try {
                const res = await getAlbumSongsById({
                    id: [album.id],
                    queryClient,
                    serverId: album._serverId,
                });
                playSongs(res?.items ?? [], type, {
                    id: album.id,
                    kind: 'album',
                    name: album.name,
                    serverId: album._serverId,
                });
            } catch (error) {
                toast.error({ message: (error as Error).message, title: album.name });
            }
        },
        [playSongs],
    );

    return useMemo(() => ({ playAlbum, playSongs }), [playAlbum, playSongs]);
};

/** "Playing from: album X / playlist Y / Track hold / your queue". Click to open it. */
export const usePlayingFrom = () => {
    const song = usePlayerSong() as undefined | WithSource;
    const { data: playlists } = usePlaylistList(song?._contextPlaylistId ? song._serverId : '');

    const source = useMemo((): null | PlaySource => {
        if (!song) return null;
        if (song._twabbySource) return song._twabbySource;
        // Played from one of Feishin's own playlist pages.
        if (song._contextPlaylistId) {
            const p = playlists?.find((x) => x.id === song._contextPlaylistId);
            return {
                id: song._contextPlaylistId,
                kind: 'playlist',
                name: p?.name ?? 'playlist',
                serverId: song._serverId,
            };
        }
        return null;
    }, [playlists, song]);

    // Remember when each playlist was last played from, for Playlist mode's "Last played" sort.
    const markPlayed = useTwabbyStore((s) => s.markPlaylistPlayed);
    const playlistKey =
        source?.kind === 'playlist' ? `${source.serverId}\n${source.id}\n${song?.id}` : null;
    useEffect(() => {
        if (!playlistKey) return;
        const [serverId, id] = playlistKey.split('\n');
        markPlayed(serverId, id);
    }, [markPlayed, playlistKey]);

    const open = useCallback(() => {
        if (!source || source.kind === 'hold') return;
        const ref = { id: source.id, serverId: source.serverId };
        // Switch library too, so the album/playlist is the one shown.
        const library = source.serverId === TWABBY_LOCAL_SERVER_ID ? 'local' : 'remote';
        useTwabbyStore.setState(
            source.kind === 'album'
                ? { library, mode: 'albums', selectedAlbum: ref }
                : { library, mode: 'playlists', selectedPlaylist: ref },
        );
    }, [source]);

    return { hasSong: Boolean(song), open, source };
};

const LABEL = { album: 'album', hold: '', playlist: 'playlist' } as const;

/** The line under the album name in the playbar. */
export const PlayingFrom = () => {
    const { hasSong, open, source } = usePlayingFrom();
    if (!hasSong) return null;
    const clickable = source && source.kind !== 'hold';
    return (
        <Text
            className={styles.line}
            isMuted
            onClick={(e) => {
                e.stopPropagation();
                if (clickable) open();
            }}
            size="xs"
            title={clickable ? 'Show it' : undefined}
        >
            Playing from{' '}
            {source ? (
                <span className={clsx({ [styles.link]: clickable })}>
                    {LABEL[source.kind] ? `${LABEL[source.kind]} · ` : ''}
                    {source.name}
                </span>
            ) : (
                'your queue'
            )}
        </Text>
    );
};
