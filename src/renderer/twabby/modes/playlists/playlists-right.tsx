import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import formatDuration from 'format-duration';
import { useMemo, useState } from 'react';

import styles from './playlists.module.css';

import { api } from '/@/renderer/api';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { TWABBY_ALL_SERVER_ID } from '/@/renderer/twabby/all/all-controller';
import { Panel, Placeholder } from '/@/renderer/twabby/components/panel';
import { useSongDrag } from '/@/renderer/twabby/drag/songs-dnd';
import { useLibraryServerId } from '/@/renderer/twabby/local/use-local-library';
import { ImportTab } from '/@/renderer/twabby/modes/playlists/import-tab';
import { profileOf, rank } from '/@/renderer/twabby/modes/playlists/suggest';
import {
    isSmart,
    usePlaylistActions,
    usePlaylistList,
    usePlaylistSongs,
} from '/@/renderer/twabby/modes/playlists/use-playlists';
import { TrackMetadata } from '/@/renderer/twabby/modes/tracks/track-metadata';
import { usePlaylistSelectionStore, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Group } from '/@/shared/components/group/group';
import { NumberInput } from '/@/shared/components/number-input/number-input';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { Song, SongListSort, SortOrder } from '/@/shared/types/domain-types';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';
import { Play } from '/@/shared/types/types';

type Tab = 'Add' | 'Import' | 'Metadata' | 'Suggested';

/** "Add to": find tracks in the same library, or get suggestions that fit the playlist. */
export const PlaylistsRight = () => {
    const [tab, setTab] = useState<Tab>('Suggested');
    const serverId = useLibraryServerId();
    const selected = useTwabbyStore((s) => s.selectedPlaylist);
    // In All, a playlist from either library.
    const ref =
        selected && (serverId === TWABBY_ALL_SERVER_ID || selected.serverId === serverId)
            ? selected
            : null;
    const { data: playlists } = usePlaylistList(serverId);
    const playlist = playlists?.find((p) => p.id === ref?.id);
    const { data: songs } = usePlaylistSongs(ref);
    const actions = usePlaylistActions(ref);
    const canAdd = Boolean(ref && actions && !isSmart(playlist));
    const inPlaylist = useMemo(() => new Set((songs ?? []).map((s) => s.id)), [songs]);
    const selection = usePlaylistSelectionStore();
    const selectedSongs = useMemo(
        () =>
            ref && selection.playlist === `${ref.serverId}:${ref.id}`
                ? selection.indices.map((i) => songs?.[i]).filter((s): s is Song => Boolean(s))
                : [],
        [ref, selection, songs],
    );

    const add = canAdd ? (s: Song) => actions!.insert([s]) : undefined;
    // Search and suggest in the playlist's own library (in All, whichever it is from).
    const libraryId = ref?.serverId ?? serverId;

    return (
        <Panel
            title={
                <SegmentedControl
                    data={['Suggested', 'Add', 'Metadata', 'Import']}
                    onChange={(v) => setTab(v as Tab)}
                    size="xs"
                    value={tab}
                />
            }
        >
            {tab === 'Import' ? (
                <ImportTab playlist={playlist} playlistRef={ref} songs={songs} />
            ) : tab === 'Metadata' ? (
                <TrackMetadata songs={selectedSongs} />
            ) : tab === 'Add' ? (
                <SearchTab add={add} inPlaylist={inPlaylist} serverId={libraryId} />
            ) : ref ? (
                <SuggestedTab
                    add={add}
                    inPlaylist={inPlaylist}
                    serverId={libraryId}
                    songs={songs}
                />
            ) : (
                <Placeholder>Choose a playlist to get suggestions</Placeholder>
            )}
        </Panel>
    );
};

interface TabProps {
    add?: (song: Song) => void;
    inPlaylist: Set<string>;
    serverId: string;
}

const SearchTab = ({ add, inPlaylist, serverId }: TabProps) => {
    const [search, setSearch] = useState('');
    const [term] = useDebouncedValue(search.trim(), 300);
    const { data, isFetching } = useQuery({
        enabled: term.length > 1,
        queryFn: async ({ signal }) =>
            (
                await api.controller.getSongList({
                    apiClientProps: { serverId, signal },
                    query: {
                        limit: 100,
                        searchTerm: term,
                        sortBy: SongListSort.NAME,
                        sortOrder: SortOrder.ASC,
                        startIndex: 0,
                    },
                })
            ).items,
        queryKey: ['twabby', 'playlist-search', serverId, term],
    });

    return (
        <div className={styles.addTo}>
            <TextInput
                autoFocus
                onChange={(e) => setSearch(e.currentTarget.value)}
                placeholder="Search title, artist, album…"
                size="xs"
                value={search}
            />
            {isFetching && <Spinner container />}
            {term.length > 1 && data?.length === 0 && (
                <Text isMuted size="xs">
                    No tracks found
                </Text>
            )}
            <Results add={add} inPlaylist={inPlaylist} songs={data ?? []} />
        </div>
    );
};

const SuggestedTab = ({ add, inPlaylist, serverId, songs }: TabProps & { songs?: Song[] }) => {
    const [bpmRange, setBpmRange] = useState(6);
    const profile = useMemo(() => profileOf(songs ?? []), [songs]);
    const isLocal = serverId === TWABBY_LOCAL_SERVER_ID;

    // Candidates: same BPM window (and, on the server, the playlist's main genres), random order.
    const { data: candidates, isFetching } = useQuery({
        enabled: Boolean(songs?.length),
        queryFn: async ({ signal }) => {
            const query = {
                limit: 400,
                sortBy: SongListSort.RANDOM,
                sortOrder: SortOrder.ASC,
                startIndex: 0,
            };
            if (isLocal) {
                return (
                    await api.controller.getSongList({
                        apiClientProps: { serverId, signal },
                        query: {
                            ...query,
                            _custom: {
                                twabbyLocal: profile.bpm
                                    ? {
                                          maxBpm: profile.bpm + bpmRange,
                                          minBpm: profile.bpm - bpmRange,
                                      }
                                    : {},
                            },
                        },
                    })
                ).items;
            }
            return (
                await api.controller.getSongList({
                    apiClientProps: { serverId, signal },
                    query: {
                        ...query,
                        genreIds: profile.genreIds.length ? profile.genreIds : undefined,
                    },
                })
            ).items;
        },
        queryKey: ['twabby', 'playlist-suggest', serverId, profile, bpmRange],
        staleTime: 5 * 60_000,
    });

    const suggestions = useMemo(
        () => rank(candidates ?? [], profile, bpmRange, inPlaylist).slice(0, 60),
        [bpmRange, candidates, inPlaylist, profile],
    );

    if (!songs?.length) {
        return <Placeholder>Add a few tracks first; suggestions follow what is in it</Placeholder>;
    }

    const basis = [
        profile.bpm ? `${profile.bpm} BPM ±${bpmRange}` : null,
        profile.genres.join(', '),
        profile.myTags.length ? profile.myTags.map((t) => t.split(':').pop()).join(', ') : null,
        profile.keys.length ? `keys near ${profile.keys.join(', ')}` : null,
    ].filter(Boolean);

    return (
        <div className={styles.addTo}>
            <Group gap="xs" wrap="nowrap">
                <Text isMuted size="xs" style={{ flex: 1 }}>
                    Based on {basis.join(' · ') || 'this playlist'}
                </Text>
                <NumberInput
                    max={40}
                    min={1}
                    onChange={(v) => typeof v === 'number' && setBpmRange(v)}
                    prefix="±"
                    size="xs"
                    style={{ width: 70 }}
                    title="BPM range"
                    value={bpmRange}
                />
            </Group>
            {isFetching && <Spinner container />}
            {!isFetching && suggestions.length === 0 && (
                <Text isMuted size="xs">
                    Nothing close enough - try a wider BPM range
                </Text>
            )}
            <Results add={add} inPlaylist={inPlaylist} songs={suggestions} />
        </div>
    );
};

const Results = ({
    add,
    inPlaylist,
    songs,
}: {
    add?: (song: Song) => void;
    inPlaylist: Set<string>;
    songs: Song[];
}) => (
    <ul className={styles.results}>
        {songs.map((s) => (
            <Result
                add={add}
                inPlaylist={inPlaylist.has(s.id)}
                key={`${s._serverId}:${s.id}`}
                song={s}
            />
        ))}
    </ul>
);

const Result = ({
    add,
    inPlaylist,
    song,
}: {
    add?: (song: Song) => void;
    inPlaylist: boolean;
    song: Song;
}) => {
    const player = usePlayer();
    const one = useMemo(() => [song], [song]);
    const { isDragging, ref } = useSongDrag<HTMLLIElement>(one);
    return (
        <li
            className={clsx(styles.result, { [styles.dragging]: isDragging })}
            onDoubleClick={() => player.addToQueueByData([song], Play.NOW)}
            ref={ref}
            title="Double-click to preview, drag into the playlist"
        >
            <div className={styles.resultText}>
                <Text lineClamp={1} size="xs">
                    {song.name}
                </Text>
                <Text isMuted lineClamp={1} size="xs">
                    {song.artistName}
                    {song.bpm ? ` · ${song.bpm}` : ''}
                    {song.tags?.key?.[0] ? ` · ${song.tags.key[0]}` : ''}
                    {` · ${formatDuration(song.duration)}`}
                </Text>
            </div>
            {add && (
                <ActionIcon
                    disabled={inPlaylist}
                    icon={inPlaylist ? 'check' : 'add'}
                    onClick={() => add(song)}
                    size="sm"
                    tooltip={{ label: inPlaylist ? 'Already in the playlist' : 'Add at the end' }}
                    variant="subtle"
                />
            )}
        </li>
    );
};
