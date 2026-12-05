import { closeAllModals, openModal } from '@mantine/modals';
import clsx from 'clsx';
import { useCallback, useMemo, useState } from 'react';

import styles from './playlists.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { useDragDrop } from '/@/renderer/hooks/use-drag-drop';
import { TWABBY_ALL_SERVER_ID } from '/@/renderer/twabby/all/all-controller';
import { Panel } from '/@/renderer/twabby/components/panel';
import { canDropAsSongs, resolveDroppedSongs } from '/@/renderer/twabby/drag/songs-dnd';
import { useLibraryServerId } from '/@/renderer/twabby/local/use-local-library';
import {
    isSmart,
    usePlaylistActions,
    usePlaylistAdmin,
    usePlaylistList,
} from '/@/renderer/twabby/modes/playlists/use-playlists';
import { PlaylistSort, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { Select } from '/@/shared/components/select/select';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { LibraryItem, Playlist } from '/@/shared/types/domain-types';
import { DragData, DragTarget } from '/@/shared/types/drag-and-drop';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';
import { Play } from '/@/shared/types/types';

/** Playlists of the selected library: Navidrome's, or (Local) your Apple Music playlists. */
export const PlaylistsLeft = () => {
    const serverId = useLibraryServerId();
    const isLocal = serverId === TWABBY_LOCAL_SERVER_ID;
    const isAll = serverId === TWABBY_ALL_SERVER_ID;
    const { data: playlists, isFetching, isLoading, refetch } = usePlaylistList(serverId);
    // Folders start closed; while searching, all open so matches are visible.
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    const [search, setSearch] = useState('');
    const setEditor = useTwabbyStore((s) => s.setPlaylistEditor);

    const sort = useTwabbyStore((s) => s.playlistSort);
    const playedAt = useTwabbyStore((s) => s.playlistPlayedAt);
    // Last played: the later of TWABBY playing from it and (Apple Music) any of its tracks
    // playing in Music. Last changed: the server's date, or when TWABBY saw it change.
    const dateOf = useCallback(
        (p: Playlist, by: 'changed' | 'played') =>
            by === 'played'
                ? Math.max(
                      playedAt[`${p._serverId}:${p.id}`] ?? 0,
                      (p as Playlist & { playedAt?: number }).playedAt ?? 0,
                  )
                : Date.parse(p.updatedAt ?? '') || 0,
        [playedAt],
    );
    const setSort = useTwabbyStore((s) => s.setPlaylistSort);

    // Navidrome: filter by owner (remembered between sessions).
    const savedOwner = useTwabbyStore((s) => s.playlistOwner);
    const setOwner = useTwabbyStore((s) => s.setPlaylistOwner);
    const ownerOf = (p: Playlist) => p.ownerId || p.owner || '';
    const owners = useMemo(() => {
        const map = new Map<string, { count: number; name: string }>();
        for (const p of playlists ?? []) {
            const key = ownerOf(p);
            if (!key) continue;
            const o = map.get(key) ?? { count: 0, name: p.owner || key };
            o.count += 1;
            map.set(key, o);
        }
        return [...map.entries()].sort(([, a], [, b]) => a.name.localeCompare(b.name));
    }, [playlists]);
    // A saved owner who no longer has playlists here means "everyone".
    const owner = !isLocal && owners.some(([k]) => k === savedOwner) ? savedOwner : null;

    const shown = useMemo(() => {
        const q = search.trim().toLowerCase();
        return (
            (playlists ?? [])
                // The owner filter is for Navidrome playlists; in All, Apple Music's always show.
                .filter(
                    (p) => !owner || p._serverId === TWABBY_LOCAL_SERVER_ID || ownerOf(p) === owner,
                )
                .filter((p) => !q || p.name.toLowerCase().includes(q))
                .sort((a, b) => {
                    const byName = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
                    const by = isLocal && sort.by === 'owner' ? 'name' : sort.by;
                    const diff =
                        by === 'played' || by === 'changed'
                            ? dateOf(a, by) - dateOf(b, by)
                            : by === 'tracks'
                              ? (a.songCount ?? 0) - (b.songCount ?? 0)
                              : by === 'duration'
                                ? (a.duration ?? 0) - (b.duration ?? 0)
                                : by === 'owner'
                                  ? (a.owner ?? '').localeCompare(b.owner ?? '', undefined, {
                                        sensitivity: 'base',
                                    })
                                  : byName;
                    // Ties fall back to name, always A-Z.
                    return (sort.order === 'desc' ? -diff : diff) || byName;
                })
        );
    }, [dateOf, isLocal, owner, playlists, search, sort]);

    // Apple Music folders become groups; playlists outside a folder come first.
    const groups = useMemo(() => {
        const map = new Map<string, Playlist[]>();
        for (const p of shown) {
            const folder = (p as Playlist & { folder?: null | string }).folder ?? '';
            map.set(folder, [...(map.get(folder) ?? []), p]);
        }
        return [...map.entries()].sort(([a], [b]) =>
            !a ? -1 : !b ? 1 : a.localeCompare(b, undefined, { sensitivity: 'base' }),
        );
    }, [shown]);

    const isOpen = (folder: string) => !folder || Boolean(search.trim()) || expanded.has(folder);

    const toggleFolder = (folder: string) =>
        setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(folder)) next.delete(folder);
            else next.add(folder);
            return next;
        });

    const reload = async () => {
        if (isLocal || isAll) await window.api.twabbyLocal.playlists(true);
        await refetch();
    };

    return (
        <Panel
            actions={
                <Group gap={2}>
                    <ActionIcon
                        icon="refresh"
                        loading={isFetching}
                        onClick={reload}
                        size="sm"
                        tooltip={{ label: isLocal ? 'Re-read from Apple Music' : 'Refresh' }}
                        variant="subtle"
                    />
                    <ActionIcon
                        icon="add"
                        onClick={() => setEditor('new')}
                        size="sm"
                        tooltip={{ label: 'New playlist' }}
                        variant="subtle"
                    />
                </Group>
            }
            title={isLocal ? 'Apple Music playlists' : isAll ? 'All playlists' : 'Playlists'}
        >
            <div className={styles.leftBody}>
                {!isLocal && owners.length > 1 && (
                    <Select
                        allowDeselect={false}
                        data={[
                            { label: `Everyone (${playlists?.length ?? 0})`, value: '' },
                            ...owners.map(([value, o]) => ({
                                label: `${o.name} (${o.count})`,
                                value,
                            })),
                        ]}
                        onChange={(v) => setOwner(v || null)}
                        size="xs"
                        value={owner ?? ''}
                    />
                )}
                <Group gap="xs" wrap="nowrap">
                    <Text isMuted size="xs">
                        Sort
                    </Text>
                    <Select
                        allowDeselect={false}
                        data={[
                            { label: 'Name', value: 'name' },
                            { label: 'Tracks', value: 'tracks' },
                            { label: 'Duration', value: 'duration' },
                            { label: 'Last played', value: 'played' },
                            { label: 'Last changed', value: 'changed' },
                            ...(isLocal ? [] : [{ label: 'Owner', value: 'owner' }]),
                        ]}
                        onChange={(v) => v && setSort({ by: v as PlaylistSort['by'] })}
                        size="xs"
                        style={{ flex: 1 }}
                        value={isLocal && sort.by === 'owner' ? 'name' : sort.by}
                    />
                    <ActionIcon
                        icon={sort.order === 'asc' ? 'sortAsc' : 'sortDesc'}
                        onClick={() => setSort({ order: sort.order === 'asc' ? 'desc' : 'asc' })}
                        size="sm"
                        tooltip={{ label: sort.order === 'asc' ? 'Ascending' : 'Descending' }}
                        variant="subtle"
                    />
                </Group>
                <TextInput
                    onChange={(e) => setSearch(e.currentTarget.value)}
                    placeholder="Find playlist…"
                    size="xs"
                    value={search}
                />
                {isLoading && <Spinner container />}
                {!isLoading && shown.length === 0 && (
                    <Text isMuted p="sm" size="xs">
                        {playlists?.length ? 'No matches' : 'No playlists yet - use + to make one'}
                    </Text>
                )}
                <ul className={styles.playlistList}>
                    {groups.map(([folder, list]) => (
                        <li key={folder || '-'}>
                            {folder && (
                                <button
                                    className={styles.folderHeader}
                                    onClick={() => toggleFolder(folder)}
                                    type="button"
                                >
                                    <Icon
                                        icon={isOpen(folder) ? 'arrowDownS' : 'arrowRightS'}
                                        size="sm"
                                    />
                                    {folder}
                                    <span className={styles.folderCount}>{list.length}</span>
                                </button>
                            )}
                            {isOpen(folder) && (
                                <ul className={styles.folderList}>
                                    {list.map((p) => (
                                        <PlaylistRow key={p.id} playlist={p} />
                                    ))}
                                </ul>
                            )}
                        </li>
                    ))}
                </ul>
            </div>
        </Panel>
    );
};

const PlaylistRow = ({ playlist }: { playlist: Playlist }) => {
    const selected = useTwabbyStore((s) => s.selectedPlaylist);
    const setSelected = useTwabbyStore((s) => s.setSelectedPlaylist);
    const player = usePlayer();
    const admin = usePlaylistAdmin(playlist._serverId);
    const ref = useMemo(() => ({ id: playlist.id, serverId: playlist._serverId }), [playlist]);
    const actions = usePlaylistActions(ref);
    const [renaming, setRenaming] = useState<null | string>(null);
    const smart = isSmart(playlist);
    const isSelected = selected?.id === playlist.id && selected.serverId === playlist._serverId;

    // Drop tracks on a playlist in the list to add them at the end.
    const drop = useMemo(
        () => ({
            canDrop: ({ source }: { source: DragData }) => !smart && canDropAsSongs(source),
            getData: () => ({ id: [playlist.id], type: DragTarget.GENERIC }),
            onDrag: () => {},
            onDragLeave: () => {},
            onDrop: async ({ source }: { source: DragData }) => {
                if (source.metadata?.twabbyPlaylist === `${ref.serverId}:${ref.id}`) return;
                const songs = await resolveDroppedSongs(source);
                const added = await actions?.insert(songs);
                if (added) toast.success({ message: `${added} added to ${playlist.name}` });
            },
        }),
        [actions, playlist, ref, smart],
    );
    const { isDraggedOver, ref: dropRef } = useDragDrop<HTMLLIElement>({ drop, isEnabled: true });

    const rename = async () => {
        const name = renaming?.trim();
        setRenaming(null);
        if (!name || name === playlist.name) return;
        try {
            const id = await admin.rename(playlist, name);
            if (isSelected) setSelected({ id, serverId: playlist._serverId });
        } catch (error) {
            toast.error({ message: (error as Error).message, title: 'Not renamed' });
        }
    };

    const confirmDelete = () =>
        openModal({
            children: (
                <Stack>
                    <Text size="sm">
                        Delete “{playlist.name}”?
                        {playlist._serverId === TWABBY_LOCAL_SERVER_ID
                            ? ' This deletes it from Apple Music (and your other devices, through iCloud). The tracks stay in your library.'
                            : ' This removes it from the server; the tracks stay in the library.'}
                    </Text>
                    <Group justify="flex-end">
                        <Button
                            color="red"
                            onClick={async () => {
                                try {
                                    await admin.remove(playlist);
                                    if (isSelected) setSelected(null);
                                } catch (error) {
                                    toast.error({ message: (error as Error).message });
                                }
                                closeAllModals();
                            }}
                        >
                            Delete
                        </Button>
                    </Group>
                </Stack>
            ),
            title: 'Delete playlist',
        });

    return (
        <li
            className={clsx(styles.playlistRow, {
                [styles.over]: isDraggedOver,
                [styles.selected]: isSelected,
            })}
            onClick={() => setSelected(ref)}
            onDoubleClick={() =>
                player.addToQueueByFetch(
                    playlist._serverId,
                    [playlist.id],
                    LibraryItem.PLAYLIST,
                    Play.NOW,
                )
            }
            ref={dropRef}
        >
            <div className={styles.playlistImage}>
                <ItemImage
                    id={playlist.imageId}
                    itemType={LibraryItem.PLAYLIST}
                    serverId={playlist._serverId}
                    src={playlist.imageUrl}
                />
            </div>
            {renaming !== null ? (
                <TextInput
                    autoFocus
                    onBlur={rename}
                    onChange={(e) => setRenaming(e.currentTarget.value)}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') rename();
                        if (e.key === 'Escape') setRenaming(null);
                    }}
                    size="xs"
                    style={{ flex: 1 }}
                    value={renaming}
                />
            ) : (
                <div className={styles.playlistText}>
                    <Text lineClamp={1} size="sm">
                        {smart && <Icon icon="settings" size="xs" />} {playlist.name}
                    </Text>
                </div>
            )}
            {renaming === null && !smart && (
                <Group className={styles.rowActions} gap={0} wrap="nowrap">
                    <ActionIcon
                        icon="edit"
                        onClick={(e) => {
                            e.stopPropagation();
                            setRenaming(playlist.name);
                        }}
                        size="xs"
                        tooltip={{ label: 'Rename' }}
                        variant="subtle"
                    />
                    <ActionIcon
                        icon="delete"
                        onClick={(e) => {
                            e.stopPropagation();
                            confirmDelete();
                        }}
                        size="xs"
                        tooltip={{ label: 'Delete' }}
                        variant="subtle"
                    />
                </Group>
            )}
        </li>
    );
};
