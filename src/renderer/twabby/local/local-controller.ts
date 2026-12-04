/**
 * TWABBY local library adapter: implements the controller endpoints Feishin's lists and player
 * use, backed by the main-process index (window.api.twabbyLocal). Requests whose serverId is
 * TWABBY_LOCAL_SERVER_ID are routed here by `withTwabbyLocal` (see route-controller.ts).
 */
import {
    Album,
    AlbumListQuery,
    ControllerEndpoint,
    Genre,
    LibraryItem,
    Playlist,
    ServerType,
    Song,
    SongListQuery,
} from '/@/shared/types/domain-types';
import {
    LocalAlbumRow,
    LocalFilter,
    LocalListQuery,
    LocalPlaylistRow,
    LocalTrackRow,
    TWABBY_LOCAL_SERVER_ID,
} from '/@/shared/types/twabby-local';

const local = () => window.api.twabbyLocal;

let mediaBase: null | string = null;
const getMediaBase = async () => {
    if (!mediaBase) mediaBase = (await local().status()).mediaBase;
    return mediaBase ?? '';
};

const iso = (ms: number) => new Date(ms).toISOString();
const artist = (name: null | string) =>
    name
        ? [
              {
                  id: `local-artist:${name}`,
                  imageId: null,
                  imageUrl: null,
                  name,
                  userFavorite: false,
                  userRating: null,
              },
          ]
        : [];
const genres = (json: string): Genre[] =>
    (JSON.parse(json) as string[]).map((name) => ({
        _itemType: LibraryItem.GENRE,
        _serverId: TWABBY_LOCAL_SERVER_ID,
        _serverType: ServerType.NAVIDROME,
        albumCount: null,
        id: name,
        imageId: null,
        imageUrl: null,
        name,
        songCount: null,
    }));

export const toSong = (t: LocalTrackRow, base: string): Song => ({
    _itemType: LibraryItem.SONG,
    _serverId: TWABBY_LOCAL_SERVER_ID,
    _serverType: ServerType.NAVIDROME,
    album: t.album,
    albumArtistName: t.album_artist ?? t.artist ?? '',
    albumArtists: artist(t.album_artist ?? t.artist),
    albumId: t.album_id,
    artistName: t.artist ?? '',
    artists: artist(t.artist),
    bitDepth: null,
    bitRate: t.bitrate ?? 0,
    blurHash: null,
    bpm: t.bpm,
    channels: null,
    codec: t.codec,
    comment: t.comment,
    compilation: null,
    container: t.path.split('.').pop()?.toLowerCase() ?? null,
    createdAt: iso(t.added_at),
    date: null,
    discNumber: t.disc_no ?? 1,
    discSubtitle: null,
    duration: Math.round((t.duration ?? 0) * 1000),
    explicitStatus: null,
    folderId: null,
    gain: null,
    genres: genres(t.genres),
    id: t.id,
    imageId: null,
    imageUrl: `${base}/a/${t.album_id}`,
    lastPlayedAt: null,
    libraryId: null,
    libraryName: 'Local',
    lyrics: null,
    mbzAlbumId: null,
    mbzAlbumType: null,
    mbzRecordingId: null,
    mbzReleaseGroupId: null,
    mbzTrackId: null,
    missing: false,
    name: t.title ?? '',
    originalDate: null,
    originalYear: null,
    participants: null,
    path: t.path,
    peak: null,
    playCount: 0,
    releaseDate: null,
    releaseYear: t.year,
    sampleRate: t.sample_rate,
    size: t.size,
    sortName: t.title ?? '',
    tags: {
        ...(t.musical_key ? { key: [t.musical_key] } : {}),
        ...(JSON.parse(t.my_tags).length ? { myTag: JSON.parse(t.my_tags) } : {}),
    },
    thumbHash: null,
    trackNumber: t.track_no ?? 0,
    trackSubtitle: null,
    updatedAt: iso(t.added_at),
    userFavorite: false,
    userRating: null,
    year: t.year,
});

export const toAlbum = (a: LocalAlbumRow, base: string, tracks?: LocalTrackRow[]): Album => ({
    _itemType: LibraryItem.ALBUM,
    _serverId: TWABBY_LOCAL_SERVER_ID,
    _serverType: ServerType.NAVIDROME,
    albumArtistName: a.album_artist ?? '',
    albumArtists: artist(a.album_artist),
    artists: artist(a.album_artist),
    blurHash: null,
    comment: null,
    createdAt: iso(a.added_at),
    discs: null,
    dominantColor: null,
    duration: Math.round(a.duration * 1000),
    explicitStatus: null,
    gain: null,
    genres: genres(a.genres),
    id: a.id,
    imageId: null,
    imageUrl: `${base}/a/${a.id}`,
    isCompilation: null,
    lastPlayedAt: null,
    mbzId: null,
    mbzReleaseGroupId: null,
    missing: false,
    name: a.name,
    originalDate: null,
    originalYear: null,
    participants: null,
    peak: null,
    playCount: null,
    ratedAt: null,
    recordLabels: [],
    releaseDate: null,
    releaseType: null,
    releaseTypes: [],
    releaseYear: a.year,
    size: null,
    songCount: a.track_count,
    songs: tracks?.map((t) => toSong(t, base)),
    sortName: a.name,
    starredAt: null,
    tags: {
        ...(a.min_bpm
            ? { bpm: [a.min_bpm === a.max_bpm ? `${a.min_bpm}` : `${a.min_bpm}-${a.max_bpm}`] }
            : {}),
        folder: [a.folder],
    },
    thumbHash: null,
    trackYearRange: null,
    updatedAt: iso(a.added_at),
    userFavorite: false,
    userRating: null,
    version: null,
});

/** Apple Music playlist -> Feishin playlist. `folder` rides along for TWABBY's grouping. */
export const toPlaylist = (
    p: LocalPlaylistRow,
): Playlist & { folder: null | string; playedAt: number } => ({
    _itemType: LibraryItem.PLAYLIST,
    _serverId: TWABBY_LOCAL_SERVER_ID,
    _serverType: ServerType.NAVIDROME,
    blurHash: null,
    description: null,
    dominantColor: null,
    duration: Math.round(p.duration * 1000),
    evaluatedAt: null,
    folder: p.folder,
    genres: [],
    id: p.id,
    imageId: null,
    imageUrl: null,
    name: p.name,
    owner: null,
    ownerId: null,
    playedAt: p.playedAt ?? 0,
    public: null,
    // Smart playlists are read-only (TWABBY treats any `rules` as smart).
    rules: p.smart ? {} : null,
    size: null,
    songCount: p.trackCount,
    thumbHash: null,
    updatedAt: p.updatedAt ? new Date(p.updatedAt).toISOString() : null,
});

/** A playlist song's id within the playlist: "<Apple Music position>:<Apple Music track id>". */
export const parsePlaylistItemId = (itemId?: string) => {
    const [position, pid] = (itemId ?? '').split(':');
    return { pid, position: Number(position) };
};

/** TWABBY filters ride along in `_custom.twabbyLocal`. */
const toLocalQuery = (q: Partial<AlbumListQuery | SongListQuery>): LocalListQuery => {
    const filter = (q._custom?.twabbyLocal ?? {}) as LocalFilter;
    return {
        ...filter,
        albumIds: (q as SongListQuery).albumIds ?? filter.albumIds,
        limit: q.limit,
        search: q.searchTerm || filter.search,
        sortBy: q.sortBy,
        sortOrder: q.sortOrder,
        startIndex: q.startIndex,
    };
};

export const localController: Partial<ControllerEndpoint> = {
    addToPlaylist: async ({ body, query }) => {
        const rows = await local().tracksByIds(body.songId);
        const byId = new Map(rows.map((r) => [r.id, r.path]));
        await local().editPlaylist({
            before: null,
            guard: [],
            id: query.id,
            op: 'insert',
            paths: body.songId.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])),
        });
        return null;
    },
    createPlaylist: async ({ body }) => ({
        id: await local().createPlaylist(body.name, body.comment || undefined),
    }),
    deletePlaylist: async ({ query }) => {
        await local().deletePlaylist(query.id);
        return null;
    },
    getAlbumDetail: async ({ query }) => {
        const [base, res] = await Promise.all([getMediaBase(), local().album(query.id)]);
        if (!res) throw new Error('Album not found in the local library');
        return toAlbum(res.album, base, res.tracks);
    },
    getAlbumList: async ({ query }) => {
        const [base, res] = await Promise.all([
            getMediaBase(),
            local().albums(toLocalQuery(query)),
        ]);
        return {
            items: res.items.map((a) => toAlbum(a, base)),
            startIndex: query.startIndex,
            totalRecordCount: res.total,
        };
    },
    getAlbumListCount: async ({ query }) =>
        (await local().albums({ ...toLocalQuery(query), limit: 0 })).total,
    getGenreList: async () => {
        const { genres: list } = await local().facets();
        const items = list.map((g) => ({
            ...genres(JSON.stringify([g.name]))[0],
            songCount: g.count,
        }));
        return { items, startIndex: 0, totalRecordCount: items.length };
    },
    getPlaylistDetail: async ({ query }) => {
        const row = (await local().playlists()).find((p) => p.id === query.id);
        if (!row) throw new Error('Playlist not found in Apple Music');
        return toPlaylist(row);
    },
    getPlaylistList: async ({ query }) => {
        const q = query.searchTerm?.toLowerCase();
        const rows = (await local().playlists()).filter(
            (p) => !q || p.name.toLowerCase().includes(q),
        );
        return { items: rows.map(toPlaylist), startIndex: 0, totalRecordCount: rows.length };
    },
    getPlaylistListCount: async () => (await local().playlists()).length,
    /** Only entries that are files in the local library; streaming-only tracks are skipped. */
    getPlaylistSongList: async ({ query }) => {
        const [base, res] = await Promise.all([getMediaBase(), local().playlist(query.id)]);
        const items = res.entries.map((e) => ({
            ...toSong(e.track, base),
            playlistItemId: `${e.position}:${e.pid}`,
        }));
        return { items, startIndex: 0, totalRecordCount: items.length };
    },
    getSongDetail: async ({ query }) => {
        const [base, rows] = await Promise.all([getMediaBase(), local().tracksByIds([query.id])]);
        if (!rows[0]) throw new Error('Track not found in the local library');
        return toSong(rows[0], base);
    },
    getSongList: async ({ query }) => {
        const [base, res] = await Promise.all([
            getMediaBase(),
            local().tracks(toLocalQuery(query)),
        ]);
        return {
            items: res.items.map((t) => toSong(t, base)),
            startIndex: query.startIndex,
            totalRecordCount: res.total,
        };
    },
    getSongListCount: async ({ query }) =>
        (await local().tracks({ ...toLocalQuery(query), limit: 0 })).total,
    getStreamUrl: (async ({ query }: { query: { id: string } }) =>
        `${await getMediaBase()}/t/${query.id}`) as unknown as ControllerEndpoint['getStreamUrl'],
    /** songId holds playlistItemIds ("position:pid"), as with Navidrome. */
    removeFromPlaylist: async ({ query }) => {
        const rows = query.songId.map(parsePlaylistItemId);
        await local().editPlaylist({
            guard: rows,
            id: query.id,
            op: 'remove',
            positions: rows.map((r) => r.position),
        });
        return null;
    },
    replacePlaylist: async () => {
        throw new Error('Apple Music playlists are edited track by track, not replaced');
    },
    // Local files have no play history yet: accept and ignore.
    scrobble: async () => null as never,
    updatePlaylist: async ({ body, query }) => {
        await local().renamePlaylist(query.id, body.name);
        return null;
    },
};
