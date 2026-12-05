import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';

import styles from './playbar-extras.module.css';
import { openVisualiserSettings } from './visualiser-settings';

import { ShuffleAllButton } from '/@/renderer/features/player/components/center-controls';
import { DlnaCastButton } from '/@/renderer/features/player/components/dlna-cast-button';
import { DlnaVolumeButton } from '/@/renderer/features/player/components/dlna/volume-button';
import { PlayerButton } from '/@/renderer/features/player/components/player-button';
import { PlayerConfig } from '/@/renderer/features/player/components/player-config';
import {
    AutoDJButton,
    FavoriteButton,
    LyricsButton,
    QueueButton,
    RatingButton,
    VolumeButton,
} from '/@/renderer/features/player/components/right-controls';
import { SleepTimerButton } from '/@/renderer/features/player/components/sleep-timer-button';
import { useButtonSize, usePlaybackType, usePlayerSong } from '/@/renderer/store';
import {
    isSmart,
    usePlaylistActions,
    usePlaylistList,
} from '/@/renderer/twabby/modes/playlists/use-playlists';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Flex } from '/@/shared/components/flex/flex';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { Popover } from '/@/shared/components/popover/popover';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { Playlist, Song } from '/@/shared/types/domain-types';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';
import { PlayerType } from '/@/shared/types/types';

/**
 * TWABBY's playbar extras: player settings, one + popover for the less-used controls, then
 * queue and volume.
 */
export const TwabbyRightControls = () => {
    const playbackType = usePlaybackType();
    return (
        <Flex align="flex-end" direction="column" h="100%" px="1rem" py="0.5rem">
            <Group h="calc(100% / 3)">
                <AutoDJButton />
            </Group>
            <Group align="center" gap="xs" wrap="nowrap">
                <PlayerConfig />
                <MoreButton />
                <QueueButton />
                {playbackType === PlayerType.DLNA ? <DlnaVolumeButton /> : <VolumeButton />}
            </Group>
            <Group h="calc(100% / 3)" />
        </Flex>
    );
};

const Row = ({ children, label }: { children: ReactNode; label: string }) => (
    <div className={styles.row}>
        <div className={styles.control}>{children}</div>
        <Text size="sm">{label}</Text>
    </div>
);

const MoreButton = () => {
    const [opened, setOpened] = useState(false);
    const song = usePlayerSong();
    const isLocal = song?._serverId === TWABBY_LOCAL_SERVER_ID;
    const targetRef = useRef<HTMLButtonElement>(null);

    // The controls inside open their own popovers/menus (also in portals), so "click outside"
    // is handled here: any click outside every portal and the + button closes it.
    useEffect(() => {
        if (!opened) return;
        const onDown = (e: PointerEvent) => {
            const el = e.target as HTMLElement;
            if (el.closest('[data-portal]') || targetRef.current?.contains(el)) return;
            setOpened(false);
        };
        document.addEventListener('pointerdown', onDown);
        return () => document.removeEventListener('pointerdown', onDown);
    }, [opened]);

    return (
        <Popover
            closeOnClickOutside={false}
            keepMounted
            onClose={() => setOpened(false)}
            opened={opened}
            position="top-end"
            withArrow
        >
            <Popover.Target>
                <ActionIcon
                    icon="add"
                    iconProps={{ size: 'lg' }}
                    onClick={(e) => {
                        e.stopPropagation();
                        setOpened((o) => !o);
                    }}
                    ref={targetRef}
                    size="sm"
                    tooltip={{ label: 'More', openDelay: 0 }}
                    variant="subtle"
                />
            </Popover.Target>
            {/* keepMounted: rating/favourite hotkeys keep working while this is closed. */}
            <Popover.Dropdown className={styles.dropdown} p="sm">
                <div className={styles.grid}>
                    {!isLocal && (
                        <Row label="Rating">
                            <RatingButton />
                        </Row>
                    )}
                    {!isLocal && (
                        <Row label="Favourite">
                            <FavoriteButton />
                        </Row>
                    )}
                    <Row label="Lyrics">
                        <LyricsButton />
                    </Row>
                    <Row label="Sleep timer">
                        <SleepTimerButton />
                    </Row>
                    <Row label="Cast">
                        <DlnaCastButton />
                    </Row>
                    <Row label="Play random">
                        <ShuffleAllButton />
                    </Row>
                    <Row label="Visualiser">
                        <ActionIcon
                            icon="audioLines"
                            iconProps={{ size: 'lg' }}
                            onClick={() => {
                                setOpened(false);
                                openVisualiserSettings();
                            }}
                            size="sm"
                            tooltip={{ label: 'Customise the visualiser', openDelay: 0 }}
                            variant="subtle"
                        />
                    </Row>
                </div>
            </Popover.Dropdown>
        </Popover>
    );
};

/** Transport-row button (in place of Feishin's play random): add the playing track to a playlist. */
export const AddToPlaylistButton = () => {
    const [opened, setOpened] = useState(false);
    const song = usePlayerSong();
    const buttonSize = useButtonSize();

    return (
        <Popover onChange={setOpened} opened={opened} position="top" withArrow>
            <Popover.Target>
                <PlayerButton
                    icon={<Icon fill="default" icon="playlistAdd" size={buttonSize} />}
                    isActive={opened}
                    onClick={() => setOpened((o) => !o)}
                    tooltip={{ label: 'Add to playlist', openDelay: 0 }}
                    variant="tertiary"
                />
            </Popover.Target>
            <Popover.Dropdown className={styles.dropdown} p="sm">
                <AddToPlaylist song={song} />
            </Popover.Dropdown>
        </Popover>
    );
};

/** Add the playing track to a playlist of its own library. */
const AddToPlaylist = ({ song }: { song?: Song }) => {
    const serverId = song?._serverId ?? '';
    const { data } = usePlaylistList(serverId);
    const [search, setSearch] = useState('');

    const playlists = useMemo(() => {
        const q = search.trim().toLowerCase();
        return (data ?? [])
            .filter((p) => !isSmart(p))
            .filter((p) => !q || p.name.toLowerCase().includes(q));
    }, [data, search]);

    return (
        <div className={styles.playlists}>
            <Text fw={600} size="sm">
                Add to playlist
            </Text>
            {!song ? (
                <Text isMuted size="xs">
                    Nothing playing
                </Text>
            ) : (
                <>
                    <TextInput
                        onChange={(e) => setSearch(e.currentTarget.value)}
                        placeholder="Find playlist…"
                        size="xs"
                        value={search}
                    />
                    <ul className={styles.playlistList}>
                        {playlists.map((p) => (
                            <PlaylistOption key={p.id} playlist={p} song={song} />
                        ))}
                        {playlists.length === 0 && (
                            <Text isMuted size="xs">
                                No playlists - make one in Playlist mode
                            </Text>
                        )}
                    </ul>
                </>
            )}
        </div>
    );
};

const PlaylistOption = ({ playlist, song }: { playlist: Playlist; song: Song }) => {
    const ref = useMemo(() => ({ id: playlist.id, serverId: playlist._serverId }), [playlist]);
    const actions = usePlaylistActions(ref);
    const [busy, setBusy] = useState(false);

    return (
        <li>
            <button
                className={styles.playlist}
                disabled={busy}
                onClick={async () => {
                    setBusy(true);
                    try {
                        const added = await actions?.insert([song]);
                        if (added) toast.success({ message: `Added to ${playlist.name}` });
                    } finally {
                        setBusy(false);
                    }
                }}
                type="button"
            >
                <span className={styles.playlistName}>{playlist.name}</span>
                <span className={styles.muted}>{playlist.songCount ?? 0}</span>
            </button>
        </li>
    );
};
