import clsx from 'clsx';
import { useCallback, useMemo, useState } from 'react';

import styles from './tracks.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { useDragDrop } from '/@/renderer/hooks/use-drag-drop';
import { Panel, Placeholder } from '/@/renderer/twabby/components/panel';
import { canDropAsSongs, resolveDroppedSongs } from '/@/renderer/twabby/drag/songs-dnd';
import { useLibraryServerId } from '/@/renderer/twabby/local/use-local-library';
import {
    isSmart,
    usePlaylistActions,
    usePlaylistList,
} from '/@/renderer/twabby/modes/playlists/use-playlists';
import { TrackMetadata, TrackTags } from '/@/renderer/twabby/modes/tracks/track-metadata';
import { useTrackSelectionStore } from '/@/renderer/twabby/store/twabby.store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { LibraryItem, Playlist, Song } from '/@/shared/types/domain-types';
import { DragData, DragTarget } from '/@/shared/types/drag-and-drop';

type Tab = 'Metadata' | 'Playlists' | 'Tags';

export const TracksRight = () => {
    const [tab, setTab] = useState<Tab>('Metadata');
    return (
        <Panel
            title={
                <SegmentedControl
                    data={['Metadata', 'Tags', 'Playlists']}
                    onChange={(v) => setTab(v as Tab)}
                    size="xs"
                    value={tab}
                />
            }
        >
            {tab === 'Playlists' ? (
                <PlaylistTargets />
            ) : tab === 'Tags' ? (
                <TrackTags />
            ) : (
                <TrackMetadata />
            )}
        </Panel>
    );
};

/** The selected library's playlists as drop targets (Navidrome's, or the local .m3u8 files). */
const PlaylistTargets = () => {
    const serverId = useLibraryServerId();
    const [search, setSearch] = useState('');
    const { data, isLoading } = usePlaylistList(serverId);

    const playlists = useMemo(() => {
        const q = search.trim().toLowerCase();
        const all = (data ?? []).filter((p) => !isSmart(p));
        return q ? all.filter((p) => p.name.toLowerCase().includes(q)) : all;
    }, [data, search]);

    if (!serverId) return <Placeholder>Connect a Navidrome server to use playlists</Placeholder>;

    return (
        <div className={styles.playlists}>
            <TextInput
                onChange={(e) => setSearch(e.currentTarget.value)}
                placeholder="Find playlist…"
                size="xs"
                value={search}
            />
            <Text isMuted size="xs">
                Drop tracks, albums or the track hold on a playlist, or use + to add the selected
                tracks.
            </Text>
            {isLoading && <Spinner container />}
            {!isLoading && playlists.length === 0 && (
                <Text isMuted size="xs">
                    No playlists yet - make one in Playlist mode.
                </Text>
            )}
            <ul className={styles.playlistList}>
                {playlists.map((p) => (
                    <PlaylistTarget key={p.id} playlist={p} />
                ))}
            </ul>
        </div>
    );
};

const PlaylistTarget = ({ playlist }: { playlist: Playlist }) => {
    const selection = useTrackSelectionStore((s) => s.songs);
    const ref = useMemo(() => ({ id: playlist.id, serverId: playlist._serverId }), [playlist]);
    const actions = usePlaylistActions(ref);
    const [busy, setBusy] = useState(false);

    const addSongs = useCallback(
        async (songs: Song[]) => {
            if (!actions) return;
            setBusy(true);
            try {
                const added = await actions.insert(songs);
                if (added) toast.success({ message: `${added} added to ${playlist.name}` });
            } finally {
                setBusy(false);
            }
        },
        [actions, playlist.name],
    );

    const drop = useMemo(
        () => ({
            canDrop: ({ source }: { source: DragData }) => canDropAsSongs(source),
            getData: () => ({ id: [playlist.id], type: DragTarget.GENERIC }),
            onDrag: () => {},
            onDragLeave: () => {},
            onDrop: async ({ source }: { source: DragData }) =>
                addSongs(await resolveDroppedSongs(source)),
        }),
        [addSongs, playlist.id],
    );
    const { isDraggedOver, ref: dropRef } = useDragDrop<HTMLLIElement>({ drop, isEnabled: true });

    return (
        <li className={clsx(styles.playlist, { [styles.over]: isDraggedOver })} ref={dropRef}>
            <div className={styles.playlistImage}>
                <ItemImage
                    id={playlist.imageId}
                    itemType={LibraryItem.PLAYLIST}
                    serverId={playlist._serverId}
                    src={playlist.imageUrl}
                />
            </div>
            <div className={styles.playlistText}>
                <Text lineClamp={1} size="sm">
                    {playlist.name}
                </Text>
                <Text isMuted size="xs">
                    {playlist.songCount ?? 0} tracks
                </Text>
            </div>
            {busy ? (
                <Spinner size={14} />
            ) : (
                <ActionIcon
                    disabled={!selection.length}
                    icon="add"
                    onClick={() => addSongs(selection)}
                    size="sm"
                    tooltip={{
                        label: selection.length
                            ? `Add ${selection.length} selected track(s)`
                            : 'Select tracks to add',
                    }}
                    variant="subtle"
                />
            )}
        </li>
    );
};
