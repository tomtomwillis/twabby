import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import formatDuration from 'format-duration';
import { MouseEvent, ReactNode, useEffect, useMemo } from 'react';

import styles from './albums.module.css';
import { openLocalAlbumEditor } from './local-album-editor';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { albumQueries } from '/@/renderer/features/albums/api/album-api';
import { useSetFavorite } from '/@/renderer/features/shared/hooks/use-set-favorite';
import { usePlayerSong } from '/@/renderer/store/player.store';
import { Panel, Placeholder } from '/@/renderer/twabby/components/panel';
import { SourceBadge } from '/@/renderer/twabby/components/source-badge';
import { useSongDrag } from '/@/renderer/twabby/drag/songs-dnd';
import { openImportAlbum } from '/@/renderer/twabby/modes/playlists/import-playlist';
import { MetaLink, MetaLinks, TagLinks } from '/@/renderer/twabby/nav/meta-link';
import { filterTracks, NAVIDROME_TAGS, showArtist } from '/@/renderer/twabby/nav/navigate';
import { useTwabbyPlay } from '/@/renderer/twabby/player/play-source';
import { StickerBubble } from '/@/renderer/twabby/stickers/sticker-overlay';
import { useStickerIndex } from '/@/renderer/twabby/stickers/use-stickers';
import {
    useAlbumPanelTabStore,
    useAlbumTrackSelectionStore,
    useTwabbyStore,
} from '/@/renderer/twabby/store/twabby.store';
import { formatDateAbsolute, formatDurationString } from '/@/renderer/utils/format';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';
import { Album, LibraryItem, Song } from '/@/shared/types/domain-types';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';
import { Play } from '/@/shared/types/types';

type Tab = 'Metadata' | 'Tracks';

export const AlbumsRight = () => {
    const { setTab, tab } = useAlbumPanelTabStore();
    const selected = useTwabbyStore((s) => s.selectedAlbum);
    const selectedSongId = useAlbumTrackSelectionStore((s) => s.songId);

    // A track picked from elsewhere (the playbar's title): show it.
    useEffect(() => {
        if (selectedSongId) setTab('Tracks');
    }, [selectedSongId, setTab]);

    const { data: album, isLoading } = useQuery({
        ...albumQueries.detail({
            query: { id: selected?.id ?? '' },
            serverId: selected?.serverId ?? '',
        }),
        enabled: Boolean(selected),
    });

    return (
        <Panel
            title={
                <SegmentedControl
                    data={['Tracks', 'Metadata']}
                    onChange={(v) => setTab(v as Tab)}
                    size="xs"
                    value={tab}
                />
            }
        >
            {!selected && <Placeholder>Click an album to see its tracks</Placeholder>}
            {selected && isLoading && <Spinner container />}
            {album && (
                <>
                    <AlbumHeader album={album} />
                    <AlbumStickers album={album} />
                    {tab === 'Tracks' ? (
                        <TrackList album={album} />
                    ) : (
                        <AlbumMetadata album={album} />
                    )}
                </>
            )}
        </Panel>
    );
};

const AlbumHeader = ({ album }: { album: Album }) => {
    const { playAlbum } = useTwabbyPlay();
    const play = (type: Play) => playAlbum(album, type);
    const songs = useMemo(() => album.songs ?? [], [album.songs]);
    const { ref } = useSongDrag<HTMLDivElement>(songs);
    const setFavorite = useSetFavorite();

    return (
        <div className={styles.albumHeader}>
            <div className={styles.albumCoverDrag} ref={ref} title="Drag to move the whole album">
                <ItemImage
                    className={styles.albumCover}
                    id={album.imageId}
                    itemType={LibraryItem.ALBUM}
                    serverId={album._serverId}
                    src={album.imageUrl}
                />
            </div>
            <div className={styles.albumHeaderText}>
                <Text fw={600} lineClamp={2} size="sm">
                    {album.name}
                </Text>
                <Text isMuted lineClamp={1} size="xs">
                    {album.albumArtists.length ? (
                        <ArtistLinks artists={album.albumArtists} />
                    ) : (
                        album.albumArtistName
                    )}
                    {album.releaseYear ? ` · ${album.releaseYear}` : ''}
                </Text>
                <Group gap={2} mt={4} wrap="nowrap">
                    {(
                        [
                            ['mediaPlay', Play.NOW, 'Play'],
                            ['mediaShuffle', Play.SHUFFLE, 'Shuffle'],
                            ['mediaPlayNext', Play.NEXT, 'Play next'],
                            ['mediaPlayLast', Play.LAST, 'Add to queue'],
                        ] as const
                    ).map(([icon, type, label]) => (
                        <ActionIcon
                            icon={icon}
                            iconProps={{ size: 'sm' }}
                            key={type}
                            onClick={() => play(type)}
                            size="xs"
                            tooltip={{ label }}
                            variant={type === Play.NOW ? 'filled' : 'subtle'}
                        />
                    ))}
                    {album._serverId !== TWABBY_LOCAL_SERVER_ID && (
                        <ActionIcon
                            disabled={!songs.length}
                            icon="download"
                            iconProps={{ size: 'sm' }}
                            onClick={() => openImportAlbum(album)}
                            size="xs"
                            tooltip={{ label: 'Import to the local library' }}
                            variant="subtle"
                        />
                    )}
                    {album._serverId !== TWABBY_LOCAL_SERVER_ID && (
                        <ActionIcon
                            icon="favorite"
                            iconProps={{
                                fill: album.userFavorite ? 'favorite' : undefined,
                                size: 'sm',
                            }}
                            onClick={() =>
                                setFavorite(
                                    album._serverId,
                                    [album.id],
                                    LibraryItem.ALBUM,
                                    !album.userFavorite,
                                )
                            }
                            size="xs"
                            tooltip={{
                                label: album.userFavorite
                                    ? 'Remove from favourites'
                                    : 'Add to favourites',
                            }}
                            variant="subtle"
                        />
                    )}
                </Group>
            </div>
        </div>
    );
};

const TrackList = ({ album }: { album: Album }) => {
    const { playSongs } = useTwabbyPlay();
    const currentSong = usePlayerSong();
    const { select, songId: selectedId } = useAlbumTrackSelectionStore();
    const songs = album.songs ?? [];
    const multiDisc = new Set(songs.map((s) => s.discNumber)).size > 1;

    const playFrom = (song: Song) =>
        playSongs(
            songs,
            Play.NOW,
            { id: album.id, kind: 'album', name: album.name, serverId: album._serverId },
            song.id,
        );

    return (
        <ol className={styles.trackList}>
            {songs.map((song, i) => {
                const newDisc = multiDisc && song.discNumber !== songs[i - 1]?.discNumber;
                return (
                    <li key={song.id}>
                        {newDisc && (
                            <Text className={styles.disc} isMuted size="xs">
                                Disc {song.discNumber}
                            </Text>
                        )}
                        <TrackRow
                            album={album}
                            isPlaying={currentSong?.id === song.id}
                            isSelected={selectedId === song.id}
                            onPlay={() => playFrom(song)}
                            onSelect={() => select(song.id)}
                            song={song}
                        />
                    </li>
                );
            })}
        </ol>
    );
};

const TrackRow = ({
    album,
    isPlaying,
    isSelected,
    onPlay,
    onSelect,
    song,
}: {
    album: Album;
    isPlaying: boolean;
    isSelected: boolean;
    onPlay: () => void;
    onSelect: () => void;
    song: Song;
}) => {
    const one = useMemo(() => [song], [song]);
    const { isDragging, ref } = useSongDrag<HTMLButtonElement>(one);

    useEffect(() => {
        if (isSelected) ref.current?.scrollIntoView({ block: 'nearest' });
    }, [isSelected, ref]);

    return (
        <button
            className={clsx(styles.track, {
                [styles.dragging]: isDragging,
                [styles.playing]: isPlaying,
                [styles.selected]: isSelected,
            })}
            onClick={onSelect}
            onDoubleClick={onPlay}
            ref={ref}
            title="Double-click to play, drag to a playlist or the track hold"
            type="button"
        >
            <span className={styles.trackNo}>{song.trackNumber || ''}</span>
            <span className={styles.trackTitle}>
                {song.name}
                {song.artistName !== album.albumArtistName && (
                    <span className={styles.trackArtist}>
                        {' · '}
                        {song.artists.length ? (
                            <ArtistLinks artists={song.artists} />
                        ) : (
                            song.artistName
                        )}
                    </span>
                )}
            </span>
            {song.bpm ? <span className={styles.trackMeta}>{song.bpm}</span> : null}
            <span className={styles.trackMeta}>{formatDuration(song.duration)}</span>
        </button>
    );
};

/**
 * Artist names that filter the album grid by that artist when clicked. Spans, not buttons, as
 * they sit inside track rows (which are buttons).
 */
const ArtistLinks = ({ artists }: { artists: { id: string; name: string }[] }) => (
    <>
        {artists.map((a, i) => (
            <span key={a.id || a.name}>
                {i > 0 && ', '}
                <span
                    className={styles.artistLink}
                    onClick={(e: MouseEvent) => {
                        e.stopPropagation();
                        showArtist(a.id, a.name);
                    }}
                    onDoubleClick={(e: MouseEvent) => e.stopPropagation()}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            e.stopPropagation();
                            showArtist(a.id, a.name);
                        }
                    }}
                    role="link"
                    tabIndex={0}
                    title={`Albums by ${a.name}`}
                >
                    {a.name}
                </span>
            </span>
        ))}
    </>
);

const AlbumMetadata = ({ album }: { album: Album }) => {
    const year = album.releaseYear ?? album.originalYear;
    const rows: [string, ReactNode][] = [
        ['Album', album.name],
        [
            'Album artist',
            album.albumArtists.length ? (
                <MetaLinks>
                    {album.albumArtists.map((a) => (
                        <MetaLink
                            key={a.id}
                            onClick={() => showArtist(a.id, a.name)}
                            title={`Albums by ${a.name}`}
                        >
                            {a.name}
                        </MetaLink>
                    ))}
                </MetaLinks>
            ) : (
                album.albumArtistName
            ),
        ],
        [
            'Year',
            year ? (
                <MetaLink
                    onClick={() => filterTracks({ kind: 'year', year }, album._serverId)}
                    title={`Tracks from ${year}`}
                >
                    {year}
                </MetaLink>
            ) : null,
        ],
        [
            'Genres',
            album.genres.length ? (
                <MetaLinks>
                    {album.genres.map((g) => (
                        <MetaLink
                            key={g.id}
                            onClick={() =>
                                filterTracks(
                                    { id: g.id, kind: 'genre', name: g.name },
                                    album._serverId,
                                )
                            }
                            title={`${g.name} tracks`}
                        >
                            {g.name}
                        </MetaLink>
                    ))}
                </MetaLinks>
            ) : null,
        ],
        // Navidrome tags: release ones (label, type, country…) filter albums, others tracks.
        ...NAVIDROME_TAGS.map((t): [string, ReactNode] => {
            const values =
                album.tags?.[t.name] ??
                (t.name === 'recordlabel'
                    ? album.recordLabels
                    : t.name === 'releasetype'
                      ? album.releaseTypes
                      : []);
            if (!values?.length) return [t.label, null];
            return [
                t.label,
                album._serverId === TWABBY_LOCAL_SERVER_ID ? (
                    values.join(', ')
                ) : (
                    <TagLinks name={t.name} values={values} />
                ),
            ];
        }),
        ['Tracks', album.songCount],
        ['Duration', album.duration ? formatDurationString(album.duration) : null],
        ['Compilation', album.isCompilation ? 'Yes' : null],
        ['Added', album.createdAt ? formatDateAbsolute(album.createdAt) : null],
        ['Plays', album.playCount],
        ['Rating', album.userRating ? '★'.repeat(album.userRating) : null],
        ['Comment', album.comment],
        ...Object.entries(album.tags ?? {})
            .filter(([key]) => key !== 'genre' && !NAVIDROME_TAGS.some((t) => t.name === key))
            .map(([key, values]) => [key, values.join(', ')] as [string, ReactNode]),
    ];

    return (
        <div className={styles.metadata}>
            <SourceBadge serverIds={[album._serverId]} />
            <dl>
                {rows
                    .filter(([, value]) => value !== null && value !== undefined && value !== '')
                    .map(([label, value]) => (
                        <div className={styles.metaRow} key={label}>
                            <dt>{label}</dt>
                            <dd>{value}</dd>
                        </div>
                    ))}
            </dl>
            {album._serverId === TWABBY_LOCAL_SERVER_ID ? (
                <Button
                    leftSection={<Icon icon="edit" />}
                    mt="md"
                    onClick={() => openLocalAlbumEditor(album)}
                    size="compact-sm"
                    variant="default"
                >
                    Edit
                </Button>
            ) : (
                <Text isMuted mt="md" size="xs">
                    Remote albums are read-only.
                </Text>
            )}
        </div>
    );
};

const AlbumStickers = ({ album }: { album: Album }) => {
    const { byAlbum, images } = useStickerIndex();
    const library = useTwabbyStore((s) => s.library);
    const stickers = byAlbum.get(album.id);
    if (!stickers || library === 'local') return null;

    return (
        <div className={styles.stickers}>
            {stickers.map((sticker) => (
                <StickerBubble
                    key={sticker.id}
                    serverId={album._serverId}
                    src={images[sticker.image]}
                    sticker={sticker}
                />
            ))}
        </div>
    );
};
