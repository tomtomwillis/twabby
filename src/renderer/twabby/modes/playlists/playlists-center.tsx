import clsx from 'clsx';
import formatDuration from 'format-duration';
import { MouseEvent as ReactMouseEvent, useEffect, useMemo } from 'react';

import styles from './playlists.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { useDragDrop } from '/@/renderer/hooks/use-drag-drop';
import { usePlayerSong } from '/@/renderer/store';
import { TWABBY_ALL_SERVER_ID } from '/@/renderer/twabby/all/all-controller';
import { Panel, Placeholder } from '/@/renderer/twabby/components/panel';
import { canDropAsSongs, resolveDroppedSongs } from '/@/renderer/twabby/drag/songs-dnd';
import { useLibraryServerId } from '/@/renderer/twabby/local/use-local-library';
import { openImportPlaylist } from '/@/renderer/twabby/modes/playlists/import-playlist';
import { PlaylistEditor } from '/@/renderer/twabby/modes/playlists/playlist-editor';
import {
    isSmart,
    usePlaylistActions,
    usePlaylistList,
    usePlaylistSongs,
} from '/@/renderer/twabby/modes/playlists/use-playlists';
import { PlaySource, useTwabbyPlay } from '/@/renderer/twabby/player/play-source';
import {
    ItemRef,
    usePlaylistSelectionStore,
    useTwabbyStore,
} from '/@/renderer/twabby/store/twabby.store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Group } from '/@/shared/components/group/group';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';
import { LibraryItem, Playlist, Song } from '/@/shared/types/domain-types';
import { DragData, DragOperation, DragTarget } from '/@/shared/types/drag-and-drop';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';
import { Play } from '/@/shared/types/types';

type Actions = NonNullable<ReturnType<typeof usePlaylistActions>>;

const playlistKey = (ref: ItemRef) => `${ref.serverId}:${ref.id}`;

export const PlaylistsCenter = () => {
    const serverId = useLibraryServerId();
    const selected = useTwabbyStore((s) => s.selectedPlaylist);
    const editor = useTwabbyStore((s) => s.playlistEditor);
    const setEditor = useTwabbyStore((s) => s.setPlaylistEditor);
    const playedAtStore = useTwabbyStore((s) => s.playlistPlayedAt);
    const imported = useTwabbyStore((s) => s.importedPlaylists);
    const { data: localPlaylists } = usePlaylistList(TWABBY_LOCAL_SERVER_ID);
    // In All, a playlist from either library.
    const ref =
        selected && (serverId === TWABBY_ALL_SERVER_ID || selected.serverId === serverId)
            ? selected
            : null;
    const { data: playlists } = usePlaylistList(serverId);
    const playlist = playlists?.find((p) => p.id === ref?.id);
    const { data: songs, isLoading } = usePlaylistSongs(ref);
    const actions = usePlaylistActions(ref);
    const { playSongs } = useTwabbyPlay();
    const readOnly = isSmart(playlist);
    // Local playlists are Apple Music playlists, which may also hold streaming-only tracks.
    const hidden =
        ref?.serverId === TWABBY_LOCAL_SERVER_ID && songs && playlist?.songCount
            ? Math.max(0, playlist.songCount - songs.length)
            : 0;

    if (editor) return <PlaylistEditor editing={editor} />;
    if (!ref) return <Placeholder>Choose a playlist on the left, or + to make one</Placeholder>;

    const duration = (songs ?? []).reduce((sum, s) => sum + (s.duration ?? 0), 0);
    const source = {
        id: ref.id,
        kind: 'playlist' as const,
        name: playlist?.name ?? 'Playlist',
        serverId: ref.serverId,
    };
    const play = (type: Play) => songs?.length && playSongs(songs, type, source);

    const playedAt = Math.max(
        playedAtStore[playlistKey(ref)] ?? 0,
        (playlist as (Playlist & { playedAt?: number }) | undefined)?.playedAt ?? 0,
    );
    // A Navidrome playlist imported before: its Apple Music copy (linked at import, or, for
    // imports made before links were kept, the Apple Music playlist with the same name).
    const localCopy =
        ref.serverId !== TWABBY_LOCAL_SERVER_ID && playlist
            ? (localPlaylists?.find((p) => p.id === imported[playlistKey(ref)]) ??
              localPlaylists?.find((p) => p.name === playlist.name))
            : undefined;
    const changedAt = Date.parse(playlist?.updatedAt ?? '') || 0;
    const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { dateStyle: 'medium' });
    const facts = [
        ref.serverId === TWABBY_LOCAL_SERVER_ID ? 'Apple Music' : 'Navidrome',
        playlist?.owner ? `by ${playlist.owner}` : null,
        `${songs?.length ?? playlist?.songCount ?? 0} tracks`,
        duration ? formatDuration(duration) : null,
        ref.serverId !== TWABBY_LOCAL_SERVER_ID && playlist
            ? playlist.public
                ? 'Public'
                : 'Private'
            : null,
        changedAt ? `Changed ${day(changedAt)}` : null,
        playedAt ? `Played ${day(playedAt)}` : null,
    ].filter(Boolean);

    return (
        <Panel>
            <header className={styles.centerHeader}>
                <div className={styles.centerCover}>
                    <ItemImage
                        id={playlist?.imageId}
                        itemType={LibraryItem.PLAYLIST}
                        serverId={ref.serverId}
                        src={playlist?.imageUrl}
                    />
                </div>
                <div className={styles.centerHeaderText}>
                    <Text isMuted size="xs" tt="uppercase">
                        {readOnly ? 'Smart playlist' : 'Playlist'}
                    </Text>
                    <Text fw={700} lineClamp={2} size="xl">
                        {playlist?.name ?? 'Playlist'}
                    </Text>
                    {playlist?.description && (
                        <Text isMuted lineClamp={3} size="sm">
                            {playlist.description}
                        </Text>
                    )}
                    <Text isMuted size="xs">
                        {facts.join(' · ')}
                    </Text>
                    <Group gap={4} mt={6}>
                        <ActionIcon
                            disabled={!songs?.length}
                            icon="mediaPlay"
                            onClick={() => play(Play.NOW)}
                            size="sm"
                            tooltip={{ label: 'Play' }}
                            variant="filled"
                        />
                        <ActionIcon
                            disabled={!songs?.length}
                            icon="mediaShuffle"
                            onClick={() => play(Play.SHUFFLE)}
                            size="sm"
                            tooltip={{ label: 'Shuffle' }}
                            variant="subtle"
                        />
                        <ActionIcon
                            disabled={!songs?.length}
                            icon="mediaPlayLast"
                            onClick={() => play(Play.LAST)}
                            size="sm"
                            tooltip={{ label: 'Add to queue' }}
                            variant="subtle"
                        />
                        {ref.serverId !== TWABBY_LOCAL_SERVER_ID && playlist && (
                            <ActionIcon
                                disabled={!songs?.length}
                                icon={localCopy ? 'refresh' : 'download'}
                                onClick={() =>
                                    songs && openImportPlaylist(playlist, songs, localCopy)
                                }
                                size="sm"
                                tooltip={{
                                    label: localCopy
                                        ? `Update the local copy ("${localCopy.name}"): add new tracks`
                                        : 'Import to the local library',
                                }}
                                variant="subtle"
                            />
                        )}
                        {/* Apple Music playlists are renamed from the list on the left. */}
                        {ref.serverId !== TWABBY_LOCAL_SERVER_ID && (
                            <ActionIcon
                                icon="edit"
                                onClick={() => setEditor(ref)}
                                size="sm"
                                tooltip={{
                                    label: readOnly ? 'Edit details and rules' : 'Edit details',
                                }}
                                variant="subtle"
                            />
                        )}
                    </Group>
                </div>
            </header>
            {isLoading && <Spinner container />}
            {hidden > 0 && (
                <Text isMuted px="md" size="xs">
                    {hidden} Apple Music streaming track(s) in this playlist are not local files, so
                    they are not shown here. They stay in the playlist.
                </Text>
            )}
            {songs && actions && (
                <TrackRows
                    actions={actions}
                    playSource={source}
                    readOnly={readOnly}
                    songs={songs}
                    source={ref}
                />
            )}
        </Panel>
    );
};

const TrackRows = ({
    actions,
    playSource,
    readOnly,
    songs,
    source,
}: {
    actions: Actions;
    playSource: PlaySource;
    readOnly: boolean;
    songs: Song[];
    source: ItemRef;
}) => {
    const { playSongs } = useTwabbyPlay();
    const current = usePlayerSong();
    const key = playlistKey(source);
    const selection = usePlaylistSelectionStore();
    const selected = selection.playlist === key ? selection.indices : [];

    // Positions change when the list does, so start again then.
    useEffect(() => {
        usePlaylistSelectionStore.getState().set({ anchor: null, indices: [], playlist: key });
    }, [key, songs]);

    // Click selects a row; Cmd adds or removes one, Shift selects a range.
    const select = (i: number, e: ReactMouseEvent) => {
        const { anchor } = selection;
        let indices: number[];
        if (e.shiftKey && anchor !== null && selection.playlist === key) {
            const [a, b] = anchor < i ? [anchor, i] : [i, anchor];
            indices = Array.from({ length: b - a + 1 }, (_, n) => a + n);
        } else if (e.metaKey || e.ctrlKey) {
            indices = selected.includes(i) ? selected.filter((n) => n !== i) : [...selected, i];
        } else {
            indices = [i];
        }
        selection.set({
            anchor: e.shiftKey && anchor !== null ? anchor : i,
            indices,
            playlist: key,
        });
    };

    return (
        <div className={styles.tracks}>
            <ol className={styles.trackList}>
                {songs.map((song, i) => (
                    <TrackRow
                        actions={actions}
                        index={i}
                        isPlaying={current?.id === song.id}
                        isSelected={selected.includes(i)}
                        key={`${i}-${song.id}`}
                        onClick={(e) => select(i, e)}
                        onPlay={() => playSongs(songs, Play.NOW, playSource, song.id)}
                        readOnly={readOnly}
                        song={song}
                        source={source}
                    />
                ))}
            </ol>
            {!readOnly && (
                <EndDropZone
                    actions={actions}
                    empty={!songs.length}
                    sourceKey={playlistKey(source)}
                />
            )}
        </div>
    );
};

/** Rows are dragged as songs (so they also drop on the hold, the queue, other playlists). */
const TrackRow = ({
    actions,
    index,
    isPlaying,
    isSelected,
    onClick,
    onPlay,
    readOnly,
    song,
    source,
}: {
    actions: Actions;
    index: number;
    isPlaying: boolean;
    isSelected: boolean;
    onClick: (e: ReactMouseEvent) => void;
    onPlay: () => void;
    readOnly: boolean;
    song: Song;
    source: ItemRef;
}) => {
    const key = playlistKey(source);
    const drag = useMemo(
        () => ({
            getId: () => [song.id],
            getItem: () => [song],
            itemType: LibraryItem.SONG,
            metadata: { twabbyIndex: index, twabbyPlaylist: key },
            operation: [DragOperation.ADD],
            target: DragTarget.SONG,
        }),
        [index, key, song],
    );
    const drop = useMemo(
        () =>
            readOnly
                ? undefined
                : {
                      canDrop: ({ source: s }: { source: DragData }) => canDropAsSongs(s),
                      getData: () => ({ id: [song.id], type: DragTarget.GENERIC }),
                      onDrag: () => {},
                      onDragLeave: () => {},
                      onDrop: async ({
                          edge,
                          source: s,
                      }: {
                          edge: null | string;
                          source: DragData;
                      }) => {
                          const at = edge === 'bottom' ? index + 1 : index;
                          if (s.metadata?.twabbyPlaylist === key) {
                              await actions.move([s.metadata.twabbyIndex as number], at);
                          } else {
                              await actions.insert(await resolveDroppedSongs(s), at);
                          }
                      },
                  },
        [actions, index, key, readOnly, song.id],
    );
    const { isDraggedOver, isDragging, ref } = useDragDrop<HTMLLIElement>({
        drag,
        drop,
        isEnabled: true,
    });

    return (
        <li
            className={clsx(styles.track, {
                [styles.dragging]: isDragging,
                [styles.edgeBottom]: isDraggedOver === 'bottom',
                [styles.edgeTop]: isDraggedOver === 'top',
                [styles.playing]: isPlaying,
                [styles.selected]: isSelected,
            })}
            onClick={onClick}
            onDoubleClick={onPlay}
            ref={ref}
            title={readOnly ? 'Double-click to play' : 'Double-click to play, drag to reorder'}
        >
            <span className={styles.trackNo}>{index + 1}</span>
            <span className={styles.trackTitle}>
                {song.name}
                <span className={styles.muted}> · {song.artistName}</span>
            </span>
            {song.bpm ? <span className={styles.muted}>{song.bpm}</span> : null}
            {song.tags?.key?.[0] ? <span className={styles.muted}>{song.tags.key[0]}</span> : null}
            <span className={styles.muted}>{formatDuration(song.duration)}</span>
            {!readOnly && (
                <ActionIcon
                    className={styles.remove}
                    icon="x"
                    onClick={() => actions.remove([index])}
                    size="xs"
                    tooltip={{ label: 'Remove from playlist' }}
                    variant="subtle"
                />
            )}
        </li>
    );
};

const EndDropZone = ({
    actions,
    empty,
    sourceKey,
}: {
    actions: Actions;
    empty: boolean;
    sourceKey: string;
}) => {
    const drop = useMemo(
        () => ({
            canDrop: ({ source }: { source: DragData }) => canDropAsSongs(source),
            getData: () => ({ id: [], type: DragTarget.GENERIC }),
            onDrag: () => {},
            onDragLeave: () => {},
            onDrop: async ({ source }: { source: DragData }) => {
                if (source.metadata?.twabbyPlaylist === sourceKey) {
                    // A row of this playlist dropped at the end: move it last.
                    await actions.move(
                        [source.metadata.twabbyIndex as number],
                        Number.MAX_SAFE_INTEGER,
                    );
                    return;
                }
                await actions.insert(await resolveDroppedSongs(source));
            },
        }),
        [actions, sourceKey],
    );
    const { isDraggedOver, ref } = useDragDrop<HTMLDivElement>({ drop, isEnabled: true });
    return (
        <div className={clsx(styles.endZone, { [styles.over]: isDraggedOver })} ref={ref}>
            <Text isMuted size="xs">
                {empty
                    ? 'Empty - drag tracks, albums or the track hold here'
                    : 'Drop here to add at the end'}
            </Text>
        </div>
    );
};
