import { MouseEvent } from 'react';

import styles from './sticker-overlay.module.css';

import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { formatDateAbsolute } from '/@/renderer/utils/format';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Group } from '/@/shared/components/group/group';
import { HoverCard } from '/@/shared/components/hover-card/hover-card';
import { Text } from '/@/shared/components/text/text';
import { LibraryItem } from '/@/shared/types/domain-types';
import { TwabbySticker } from '/@/shared/types/twabby-stickers';
import { Play } from '/@/shared/types/types';

/** Positions are saved on a 300x300 cover; stickers are drawn 100 wide (as YabbyVille's StickerGrid). */
const COVER = 300;
const SIZE = 100;

interface StickerOverlayProps {
    images: Record<string, string>;
    serverId: string;
    stickers: TwabbySticker[];
}

const stop = (e: MouseEvent) => e.stopPropagation();

export const StickerOverlay = ({ images, serverId, stickers }: StickerOverlayProps) => (
    <div className={styles.overlay}>
        {stickers.map((sticker) => {
            const src = images[sticker.image];
            if (!src) return null;
            return (
                <HoverCard key={sticker.id} openDelay={150} position="top" shadow="md" width={260}>
                    <HoverCard.Target>
                        <img
                            alt={sticker.username ?? 'Sticker'}
                            className={styles.sticker}
                            draggable={false}
                            onClick={stop}
                            onDoubleClick={stop}
                            src={src}
                            style={{
                                height: `${(SIZE / COVER) * 100}%`,
                                left: `${(sticker.position.x / COVER) * 100}%`,
                                top: `${(sticker.position.y / COVER) * 100}%`,
                                width: `${(SIZE / COVER) * 100}%`,
                            }}
                        />
                    </HoverCard.Target>
                    <HoverCard.Dropdown onClick={stop}>
                        <StickerBubble serverId={serverId} src={src} sticker={sticker} />
                    </HoverCard.Dropdown>
                </HoverCard>
            );
        })}
    </div>
);

export const StickerBubble = ({
    serverId,
    src,
    sticker,
}: {
    serverId: string;
    src?: string;
    sticker: TwabbySticker;
}) => {
    const player = usePlayer();

    return (
        <div className={styles.bubble}>
            <Group gap="sm" wrap="nowrap">
                {src && <img alt="" className={styles.bubbleAvatar} src={src} />}
                <div>
                    <Text fw={600} size="sm">
                        {sticker.username ?? 'Unknown member'}
                    </Text>
                    {sticker.timestamp && (
                        <Text isMuted size="xs">
                            {formatDateAbsolute(new Date(sticker.timestamp).toISOString())}
                        </Text>
                    )}
                </div>
            </Group>
            <Text className={styles.text} size="sm">
                {sticker.text}
            </Text>
            {sticker.favoriteTrackId && (
                <Group gap={4} wrap="nowrap">
                    <ActionIcon
                        icon="mediaPlay"
                        onClick={() =>
                            player.addToQueueByFetch(
                                serverId,
                                [sticker.favoriteTrackId!],
                                LibraryItem.SONG,
                                Play.NOW,
                            )
                        }
                        size="xs"
                        tooltip={{ label: 'Play favourite track' }}
                        variant="subtle"
                    />
                    <Text lineClamp={1} size="xs">
                        ★ {sticker.favoriteTrackTitle ?? 'Favourite track'}
                    </Text>
                </Group>
            )}
        </div>
    );
};
