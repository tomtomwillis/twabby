import { openContextModal } from '@mantine/modals';
import clsx from 'clsx';
import formatDuration from 'format-duration';
import { ReactNode, useMemo, useState } from 'react';

import styles from './tracks.module.css';

import { Placeholder } from '/@/renderer/twabby/components/panel';
import { SourceBadge } from '/@/renderer/twabby/components/source-badge';
import { bitrateLabel, formatLabel } from '/@/renderer/twabby/filters/format-filter';
import { useLocalFacets } from '/@/renderer/twabby/local/use-local-library';
import { useTrackPlaylists } from '/@/renderer/twabby/modes/playlists/use-playlists';
import { MetaLink, MetaLinks, TagLinks } from '/@/renderer/twabby/nav/meta-link';
import {
    canFilterTracks,
    filterTracks,
    NAVIDROME_TAGS,
    openAlbum,
    showArtist,
} from '/@/renderer/twabby/nav/navigate';
import { useTrackSelectionStore, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { Autocomplete } from '/@/shared/components/autocomplete/autocomplete';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { Song } from '/@/shared/types/domain-types';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';

const myTagsOf = (song: Song) => song.tags?.myTag ?? [];

/** rekordbox shows My Tags in the comment as "/* a / b *\/" (tag names, no category). */
const COMMENT_BLOCK = /\s*\/\*[^*]*\*\/\s*/g;
const mirrorComment = (comment: null | string, tags: string[]) => {
    const base = (comment ?? '').replace(COMMENT_BLOCK, ' ').trim();
    if (!tags.length) return base;
    const block = `/* ${tags.map((t) => t.split(':').pop()).join(' / ')} */`;
    return base ? `${block} ${base}` : block;
};

/** Links to the playlists holding this track; each opens the playlist in Playlist mode. */
const InPlaylists = ({ song }: { song: Song }) => {
    const { isLoading, playlists } = useTrackPlaylists(song);
    if (isLoading)
        return (
            <Text isMuted size="sm">
                Looking…
            </Text>
        );
    if (!playlists.length)
        return (
            <Text isMuted size="sm">
                None
            </Text>
        );
    const open = (id: string) => {
        const store = useTwabbyStore.getState();
        store.setSelectedPlaylist({ id, serverId: song._serverId });
        store.setMode('playlists');
    };
    return (
        <span className={styles.playlistLinks}>
            {playlists.map((p) => (
                <button
                    className={styles.playlistLink}
                    key={p.id}
                    onClick={() => open(p.id)}
                    title={`Open ${p.name}`}
                    type="button"
                >
                    {p.name}
                </button>
            ))}
        </span>
    );
};

const NOTHING = <Placeholder>Select tracks in the list (Cmd/Shift for more)</Placeholder>;
const isLocalFile = (s: Song) => s._serverId === TWABBY_LOCAL_SERVER_ID && Boolean(s.path);

/** Selected tracks' metadata, with an Edit button (local files only) at the bottom. */
export const TrackMetadata = ({ songs: given }: { songs?: Song[] }) => {
    const selected = useTrackSelectionStore((s) => s.songs);
    const songs = given ?? selected;
    if (!songs.length) return NOTHING;

    const allLocal = songs.every(isLocalFile);
    return (
        <div className={styles.metadata}>
            <SourceBadge serverIds={songs.map((s) => s._serverId)} />
            <Fields songs={songs} />
            {allLocal ? (
                <Button
                    leftSection={<Icon icon="edit" />}
                    mt="md"
                    onClick={() =>
                        openContextModal({
                            innerProps: { songs },
                            modal: 'editMetadata',
                            size: 'xl',
                            styles: { body: { paddingBottom: 'var(--theme-spacing-xl)' } },
                            title: songs.length > 1 ? `Edit ${songs.length} tracks` : 'Edit track',
                        })
                    }
                    size="compact-sm"
                    variant="default"
                >
                    Edit
                </Button>
            ) : (
                <Text isMuted mt="md" size="xs">
                    {songs.some((s) => s._serverId === TWABBY_LOCAL_SERVER_ID)
                        ? 'Select only local tracks to edit them.'
                        : 'Server tracks are read-only.'}
                </Text>
            )}
        </div>
    );
};

/** The My Tag grid for the selected tracks (local files only). */
export const TrackTags = () => {
    const songs = useTrackSelectionStore((s) => s.songs);
    if (!songs.length) return NOTHING;
    if (!songs.every(isLocalFile)) {
        return (
            <Placeholder>
                My Tags live in local files: select only local tracks to tag them.
            </Placeholder>
        );
    }
    return (
        <div className={styles.metadata}>
            <MyTags songs={songs} />
        </div>
    );
};

const same = (values: ReactNode[]) =>
    values.every((v) => v === values[0]) ? values[0] : <i>mixed</i>;

/** The file type as both libraries filter it: the extension (Navidrome's suffix). */
const fileType = (s: Song) => (s.container || s.path?.split('.').pop() || '').toLowerCase() || null;

const Fields = ({ songs }: { songs: Song[] }) => {
    const pick = (fn: (s: Song) => ReactNode) => same(songs.map(fn));
    /** When every track has the same value, show it as link(s) built from the first. */
    const linked = (text: (s: Song) => ReactNode, link: (s: Song) => ReactNode) => {
        const value = pick(text);
        return value === null ||
            value === undefined ||
            value === '' ||
            !songs.every((x) => text(x) === value)
            ? value
            : link(songs[0]);
    };
    const first = songs[0];
    const rows: [string, ReactNode][] = [
        ['Selected', songs.length > 1 ? `${songs.length} tracks` : null],
        [
            'Title',
            songs.length === 1 && first.albumId ? (
                <MetaLink
                    onClick={() => openAlbum(first.albumId, first._serverId, first.id)}
                    title="Show in its album"
                >
                    {first.name}
                </MetaLink>
            ) : (
                pick((s) => s.name)
            ),
        ],
        [
            'Artist',
            linked(
                (s) => s.artistName,
                (s) =>
                    s.artists.length ? (
                        <MetaLinks>
                            {s.artists.map((a) => (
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
                        s.artistName
                    ),
            ),
        ],
        [
            'Album',
            linked(
                (s) => s.album,
                (s) =>
                    s.albumId ? (
                        <MetaLink
                            onClick={() => openAlbum(s.albumId, s._serverId)}
                            title="Show the album"
                        >
                            {s.album}
                        </MetaLink>
                    ) : (
                        s.album
                    ),
            ),
        ],
        [
            'Year',
            linked(
                (s) => s.releaseYear,
                (s) => (
                    <MetaLink
                        onClick={() =>
                            filterTracks({ kind: 'year', year: s.releaseYear! }, s._serverId)
                        }
                        title={`Tracks from ${s.releaseYear}`}
                    >
                        {s.releaseYear}
                    </MetaLink>
                ),
            ),
        ],
        [
            'Genre',
            linked(
                (s) => s.genres.map((g) => g.name).join(', '),
                (s) => (
                    <MetaLinks>
                        {s.genres.map((g) => (
                            <MetaLink
                                key={g.id}
                                onClick={() =>
                                    filterTracks(
                                        { id: g.id, kind: 'genre', name: g.name },
                                        s._serverId,
                                    )
                                }
                                title={`${g.name} tracks`}
                            >
                                {g.name}
                            </MetaLink>
                        ))}
                    </MetaLinks>
                ),
            ),
        ],
        [
            'BPM',
            linked(
                (s) => s.bpm,
                (s) =>
                    canFilterTracks('bpm', s._serverId) ? (
                        <MetaLink
                            onClick={() => filterTracks({ bpm: s.bpm!, kind: 'bpm' }, s._serverId)}
                            title={`Tracks at ${s.bpm} BPM`}
                        >
                            {s.bpm}
                        </MetaLink>
                    ) : (
                        s.bpm
                    ),
            ),
        ],
        [
            'Key',
            linked(
                (s) => s.tags?.key?.join(', '),
                (s) =>
                    canFilterTracks('key', s._serverId) ? (
                        <MetaLinks>
                            {(s.tags?.key ?? []).map((k) => (
                                <MetaLink
                                    key={k}
                                    onClick={() =>
                                        filterTracks({ key: k, kind: 'key' }, s._serverId)
                                    }
                                    title={`Tracks in ${k}`}
                                >
                                    {k}
                                </MetaLink>
                            ))}
                        </MetaLinks>
                    ) : (
                        s.tags?.key?.join(', ')
                    ),
            ),
        ],
        // Navidrome tags (MusicBrainz-tagged files): release ones open Album mode, others Track.
        ...NAVIDROME_TAGS.map((t): [string, ReactNode] => [
            t.label,
            linked(
                (s) =>
                    s._serverId === TWABBY_LOCAL_SERVER_ID
                        ? null
                        : (s.tags?.[t.name] ?? []).join(', ') || null,
                (s) => <TagLinks name={t.name} values={s.tags?.[t.name] ?? []} />,
            ),
        ]),
        ['Length', songs.length === 1 ? formatDuration(songs[0].duration) : null],
        [
            'Format',
            linked(
                (s) => [fileType(s), s.bitRate].filter(Boolean).join(' · ') || null,
                (s) => {
                    const type = fileType(s);
                    const parts = [
                        type && (
                            <MetaLink
                                key="type"
                                onClick={() =>
                                    filterTracks({ format: type, kind: 'format' }, s._serverId)
                                }
                                title={`${formatLabel(type)} tracks`}
                            >
                                {formatLabel(type)}
                            </MetaLink>
                        ),
                        s.bitRate ? (
                            <MetaLink
                                key="bitrate"
                                onClick={() =>
                                    filterTracks(
                                        { bitrate: s.bitRate, kind: 'bitrate' },
                                        s._serverId,
                                    )
                                }
                                title={`Tracks at ${bitrateLabel(s.bitRate)}`}
                            >
                                {bitrateLabel(s.bitRate)}
                            </MetaLink>
                        ) : null,
                    ].filter(Boolean);
                    return (
                        <span>
                            {parts.map((p, i) => (
                                <span key={i}>
                                    {i > 0 && ' · '}
                                    {p}
                                </span>
                            ))}
                        </span>
                    );
                },
            ),
        ],
        ['Comment', pick((s) => s.comment)],
        [
            'File',
            songs.length === 1 && first.path ? (
                first._serverId === TWABBY_LOCAL_SERVER_ID ? (
                    <MetaLink
                        onClick={() =>
                            window.api.utils
                                .openItem(first.path!)
                                .catch(() => toast.error({ message: 'File not found' }))
                        }
                        title="Show in Finder"
                    >
                        {first.path}
                    </MetaLink>
                ) : (
                    first.path
                )
            ) : null,
        ],
        ['Playlists', songs.length === 1 ? <InPlaylists song={songs[0]} /> : null],
    ];
    return (
        <dl>
            {rows
                .filter(([, v]) => v !== null && v !== undefined && v !== '')
                .map(([label, value]) => (
                    <div className={styles.metaRow} key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
        </dl>
    );
};

/** Add or remove My Tags on every selected track; written to MYTAG and mirrored into COMMENT. */
const MyTags = ({ songs }: { songs: Song[] }) => {
    const setSelection = useTrackSelectionStore((s) => s.set);
    const { data: facets } = useLocalFacets();
    const [input, setInput] = useState('');
    const [busy, setBusy] = useState(false);

    const counts = useMemo(() => {
        const m = new Map<string, number>();
        for (const s of songs) for (const t of myTagsOf(s)) m.set(t, (m.get(t) ?? 0) + 1);
        return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
    }, [songs]);

    const apply = async (change: (tags: string[]) => string[]) => {
        setBusy(true);
        const updated: Song[] = [];
        let failed = 0;
        try {
            for (const song of songs) {
                const before = myTagsOf(song);
                const after = [...new Set(change(before))];
                if (after.join('\n') === before.join('\n')) {
                    updated.push(song);
                    continue;
                }
                const comment = mirrorComment(song.comment, after);
                const res = await window.api.utils.writeSongTagsBatch(
                    [song.path!],
                    { COMMENT: comment, ...(after.length ? { MYTAG: after } : {}) },
                    after.length ? [] : ['MYTAG'],
                );
                if (!res.success) {
                    failed += 1;
                    updated.push(song);
                    continue;
                }
                updated.push({
                    ...song,
                    comment,
                    tags: { ...song.tags, myTag: after },
                });
            }
            setSelection(updated);
            // Re-index now rather than waiting for the folder watcher.
            await window.api.twabbyLocal.rescan();
            if (failed) toast.error({ message: `${failed} file(s) could not be written` });
        } finally {
            setBusy(false);
        }
    };

    const add = (raw: string) => {
        const tag = raw.trim();
        if (!tag) return;
        setInput('');
        apply((tags) => [...tags, tag]);
    };

    // The grid: every known tag (library + selection), in columns by category, like rekordbox.
    const columns = useMemo(() => {
        const inSelection = new Map(counts);
        const all = new Set([...(facets?.myTags ?? []).map((t) => t.name), ...inSelection.keys()]);
        const byCategory = new Map<string, string[]>(DEFAULT_CATEGORIES.map((c) => [c, []]));
        for (const tag of all) {
            const category = categoryOf(tag);
            byCategory.set(category, [...(byCategory.get(category) ?? []), tag]);
        }
        return [...byCategory.entries()].map(([category, tags]) => ({
            category,
            tags: tags
                .sort((a, b) => labelOf(a).localeCompare(labelOf(b)))
                .map((tag) => ({ n: inSelection.get(tag) ?? 0, tag })),
        }));
    }, [counts, facets?.myTags]);

    return (
        <section className={styles.myTags}>
            <Text fw={600} size="sm">
                My Tags
            </Text>
            <Text isMuted size="xs">
                Click a tag to add it to the selected tracks (or remove it when all have it).
            </Text>
            <div className={styles.tagColumns}>
                {columns.map(({ category, tags }) => (
                    <div className={styles.tagColumn} key={category}>
                        <Text className={styles.tagCategory} size="xs">
                            {category}
                        </Text>
                        {tags.map(({ n, tag }) => {
                            const full = n === songs.length;
                            return (
                                <button
                                    className={clsx(styles.tagChip, {
                                        [styles.tagChipOn]: full,
                                        [styles.tagChipSome]: n > 0 && !full,
                                    })}
                                    disabled={busy}
                                    key={tag}
                                    onClick={() =>
                                        apply((tags) =>
                                            full ? tags.filter((t) => t !== tag) : [...tags, tag],
                                        )
                                    }
                                    title={
                                        n > 0 && !full ? `${n} of ${songs.length} selected` : tag
                                    }
                                    type="button"
                                >
                                    {labelOf(tag)}
                                    {n > 0 && !full && (
                                        <span className={styles.count}>
                                            {n}/{songs.length}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                        <AddTag
                            busy={busy}
                            onAdd={(label) =>
                                add(category === OTHER ? label : `${category}:${label}`)
                            }
                        />
                    </div>
                ))}
            </div>
            <Group gap="xs" wrap="nowrap">
                <Autocomplete
                    data={(facets?.myTags ?? []).map((t) => t.name)}
                    disabled={busy}
                    onChange={setInput}
                    onKeyDown={(e) => e.key === 'Enter' && add(input)}
                    onOptionSubmit={add}
                    placeholder="New category: Category:Tag"
                    size="xs"
                    style={{ flex: 1 }}
                    value={input}
                />
                <Button
                    disabled={busy || !input.trim()}
                    onClick={() => add(input)}
                    size="compact-sm"
                >
                    Add
                </Button>
            </Group>
        </section>
    );
};

/** rekordbox's default My Tag categories; tags without a "Category:" go under Other. */
const DEFAULT_CATEGORIES = ['Genre', 'Components', 'Situation'];
const OTHER = 'Other';
const categoryOf = (tag: string) => (tag.includes(':') ? tag.split(':')[0].trim() : OTHER);
const labelOf = (tag: string) => (tag.includes(':') ? tag.slice(tag.indexOf(':') + 1).trim() : tag);

/** A small "+ tag" box at the end of a category column. */
const AddTag = ({ busy, onAdd }: { busy: boolean; onAdd: (label: string) => void }) => {
    const [value, setValue] = useState('');
    return (
        <input
            className={styles.tagAdd}
            disabled={busy}
            onChange={(e) => setValue(e.currentTarget.value)}
            onKeyDown={(e) => {
                if (e.key !== 'Enter' || !value.trim()) return;
                onAdd(value.trim());
                setValue('');
            }}
            placeholder="+ tag"
            value={value}
        />
    );
};
