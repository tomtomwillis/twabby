import clsx from 'clsx';

import styles from './bottom-bar.module.css';

import { CenterControls } from '/@/renderer/features/player/components/center-controls';
import { LeftControls } from '/@/renderer/features/player/components/left-controls';
import { TwabbyRightControls } from '/@/renderer/twabby/layout/playbar-extras';
import { Spectrogram } from '/@/renderer/twabby/layout/spectrogram';
import { PlaybackSelectors } from '/@/shared/constants/playback-selectors';

export const BottomBar = () => {
    return (
        <>
            <div className={styles.spectrogram}>
                <Spectrogram />
            </div>
            <div className={clsx(styles.player, PlaybackSelectors.mediaPlayer)} id="player-bar">
                <div className={styles.nowPlaying}>
                    <LeftControls />
                </div>
                <div className={styles.transport}>
                    <CenterControls />
                </div>
                <div className={styles.extras}>
                    <TwabbyRightControls />
                </div>
            </div>
        </>
    );
};
