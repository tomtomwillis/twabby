import clsx from 'clsx';
import formatDuration from 'format-duration';
import { useMemo, useState } from 'react';

import styles from './track-hold.module.css';

import { useDragDrop } from '/@/renderer/hooks/use-drag-drop';
import { Panel } from '/@/renderer/twabby/components/panel';
import {
    canDropAsSongs,
    resolveDroppedSongs,
    songKey,
    useSongDrag,
} from '/@/renderer/twabby/drag/songs-dnd';
import { useTwabbyPlay } from '/@/renderer/twabby/player/play-source';
import { useTrackHoldStore } from '/@/renderer/twabby/store/track-hold.store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { Song } from '/@/shared/types/domain-types';
import { DragTarget } from '/@/shared/types/drag-and-drop';
import { Play } from '/@/shared/types/types';

const HOLD = { kind: 'hold', name: 'Track hold' } as const;

/** Track Hold: drop songs, albums or playlists here; drag them on to playlists or the queue. */
export const TrackHold = () => {
    const songs = useTrackHoldStore((s) => s.songs);
    const add = useTrackHoldStore((s) => s.add);
    const clear = useTrackHoldStore((s) => s.clear);
    const { playSongs } = useTwabbyPlay();
    const [busy, setBusy] = useState(false);

    const drop = useMemo(
        () => ({
            canDrop: ({ source }: { source: Parameters<typeof canDropAsSongs>[0] }) =>
                canDropAsSongs(source),
            getData: () => ({ id: [], type: DragTarget.GENERIC }),
            onDrag: () => {},
            onDragLeave: () => {},
            onDrop: async ({ source }: { source: Parameters<typeof canDropAsSongs>[0] }) => {
                setBusy(true);
                try {
                    const dropped = await resolveDroppedSongs(source);
                    const added = add(dropped);
                    if (dropped.length && added < dropped.length) {
                        toast.info({
                            message: `${added} added, ${dropped.length - added} already held`,
                        });
                    }
                } catch (error) {
                    toast.error({ message: (error as Error).message, title: 'Track hold' });
                } finally {
                    setBusy(false);
                }
            },
        }),
        [add],
    );
    const { isDraggedOver, ref: dropRef } = useDragDrop<HTMLDivElement>({
        drop,
        isEnabled: true,
    });
    const { ref: dragAllRef } = useSongDrag<HTMLSpanElement>(songs);

    return (
        <div className={clsx(styles.hold, { [styles.over]: isDraggedOver })} ref={dropRef}>
            <Panel
                actions={
                    <Group gap={4}>
                        <ActionIcon
                            disabled={!songs.length}
                            icon="mediaPlay"
                            onClick={() => playSongs(songs, Play.NOW, HOLD)}
                            size="xs"
                            tooltip={{ label: 'Play all' }}
                            variant="subtle"
                        />
                        <ActionIcon
                            disabled={!songs.length}
                            icon="mediaPlayLast"
                            onClick={() => playSongs(songs, Play.LAST, HOLD)}
                            size="xs"
                            tooltip={{ label: 'Add all to queue' }}
                            variant="subtle"
                        />
                        <ActionIcon
                            disabled={!songs.length}
                            icon="x"
                            onClick={clear}
                            size="xs"
                            tooltip={{ label: 'Clear' }}
                            variant="subtle"
                        />
                    </Group>
                }
                title={
                    <span
                        className={styles.title}
                        ref={dragAllRef}
                        title={songs.length ? 'Drag to move all held tracks' : undefined}
                    >
                        {songs.length > 0 && <Icon icon="dragVertical" size="sm" />}
                        Track hold{songs.length ? ` · ${songs.length}` : ''}
                    </span>
                }
            >
                {songs.length === 0 ? (
                    <div className={styles.drop}>
                        <Text isMuted size="xs">
                            {busy ? 'Adding…' : 'Drag tracks or albums here'}
                        </Text>
                    </div>
                ) : (
                    <ol className={styles.list}>
                        {songs.map((song) => (
                            <HeldTrack key={songKey(song)} song={song} songs={songs} />
                        ))}
                    </ol>
                )}
            </Panel>
        </div>
    );
};

const HeldTrack = ({ song, songs }: { song: Song; songs: Song[] }) => {
    const remove = useTrackHoldStore((s) => s.remove);
    const { playSongs } = useTwabbyPlay();
    const one = useMemo(() => [song], [song]);
    const { isDragging, ref } = useSongDrag<HTMLLIElement>(one);

    return (
        <li
            className={clsx(styles.row, { [styles.dragging]: isDragging })}
            onDoubleClick={() => playSongs(songs, Play.NOW, HOLD, song.id)}
            ref={ref}
            title="Double-click to play, drag to a playlist"
        >
            <span className={styles.name}>
                {song.name}
                <span className={styles.artist}> · {song.artistName}</span>
            </span>
            <span className={styles.meta}>{formatDuration(song.duration)}</span>
            <ActionIcon
                className={styles.remove}
                icon="x"
                onClick={() => remove([songKey(song)])}
                size="xs"
                variant="subtle"
            />
        </li>
    );
};
