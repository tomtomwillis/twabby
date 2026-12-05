import clsx from 'clsx';
import { useMemo } from 'react';

import styles from './bottom-bar.module.css';

import { CenterControls } from '/@/renderer/features/player/components/center-controls';
import { LeftControls } from '/@/renderer/features/player/components/left-controls';
import { usePlayerSong } from '/@/renderer/store/player.store';
import { useSongDrag } from '/@/renderer/twabby/drag/songs-dnd';
import { AddToPlaylistButton, TwabbyRightControls } from '/@/renderer/twabby/layout/playbar-extras';
import { Spectrogram } from '/@/renderer/twabby/layout/spectrogram';
import { PlaybackSelectors } from '/@/shared/constants/playback-selectors';
import { Song } from '/@/shared/types/domain-types';

export const BottomBar = () => {
    const song = usePlayerSong();
    // The playing track drags like a track row (to playlists, the track hold, the queue).
    const songs = useMemo(() => (song ? [stripQueueId(song)] : []), [song]);
    const { isDragging, ref } = useSongDrag<HTMLDivElement>(songs);

    return (
        <>
            <div className={styles.spectrogram}>
                <Spectrogram />
            </div>
            <div className={clsx(styles.player, PlaybackSelectors.mediaPlayer)} id="player-bar">
                <div
                    className={clsx(styles.nowPlaying, { [styles.dragging]: isDragging })}
                    ref={ref}
                    title={song ? 'Drag to a playlist or the track hold' : undefined}
                >
                    <LeftControls />
                </div>
                <div className={styles.transport}>
                    <CenterControls lastButton={<AddToPlaylistButton />} />
                </div>
                <div className={styles.extras}>
                    <TwabbyRightControls />
                </div>
            </div>
        </>
    );
};

/** Queue entries carry a per-queue id: drop it so the track behaves as a plain song. */
const stripQueueId = (song: Song & { _uniqueId?: string }): Song => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { _uniqueId, ...rest } = song;
    return rest as Song;
};
