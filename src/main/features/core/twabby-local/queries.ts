import type {
    LocalAlbumRow,
    LocalFacets,
    LocalFilter,
    LocalListQuery,
    LocalTrackRow,
} from '/@/shared/types/twabby-local';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';

// A fixed shuffle per app session, so random order stays stable while paging.
const SEED = Math.floor(Math.random() * 100000) + 7;
const RANDOM = `((rowid * ${SEED}) % 1000003)`;

const ALBUM_SORT: Record<string, string> = {
    albumArtist: 'album_artist COLLATE NOCASE, name COLLATE NOCASE',
    artist: 'album_artist COLLATE NOCASE, name COLLATE NOCASE',
    bpm: 'min_bpm',
    duration: 'duration',
    name: 'name COLLATE NOCASE',
    random: RANDOM,
    recentlyAdded: 'added_at',
    releaseDate: 'year',
    songCount: 'track_count',
    sortName: 'name COLLATE NOCASE',
    year: 'year',
};

const TRACK_SORT: Record<string, string> = {
    album: 'album COLLATE NOCASE, disc_no, track_no',
    albumArtist: 'album_artist COLLATE NOCASE, album COLLATE NOCASE, disc_no, track_no',
    artist: 'artist COLLATE NOCASE, title COLLATE NOCASE',
    bpm: 'bpm',
    duration: 'duration',
    genre: 'genres',
    id: 'disc_no, track_no',
    key: 'musical_key',
    name: 'title COLLATE NOCASE',
    random: RANDOM,
    recentlyAdded: 'added_at',
    releaseDate: 'year',
    releaseYear: 'year',
    sortName: 'title COLLATE NOCASE',
    year: 'year',
};

/** User text -> FTS5 prefix query ("deep hou" -> "deep"* "hou"*). */
const ftsQuery = (search: string) =>
    search
        .split(/\s+/)
        .filter(Boolean)
        .map((t) => `"${t.replace(/"/g, '""')}"*`)
        .join(' ');

const placeholders = (n: number) => Array(n).fill('?').join(', ');

/** A track's file type: the lower-case extension of its path (what Navidrome calls suffix). */
const EXTENSION = "lower(substr(path, length(rtrim(path, replace(path, '.', ''))) + 1))";

const where = (f: LocalFilter, kind: 'album' | 'track') => {
    const clauses: string[] = [];
    const params: SQLInputValue[] = [];
    const albumCol = kind === 'album' ? 'id' : 'album_id';
    const inTracks = (cond: string, values: SQLInputValue[]) => {
        if (kind === 'album') {
            clauses.push(`id IN (SELECT album_id FROM tracks WHERE ${cond})`);
        } else {
            clauses.push(cond);
        }
        params.push(...values);
    };

    if (f.search?.trim()) {
        const q = ftsQuery(f.search);
        if (kind === 'album') {
            clauses.push(
                `id IN (SELECT t.album_id FROM tracks t JOIN tracks_fts ON tracks_fts.rowid = t.rowid WHERE tracks_fts MATCH ?)`,
            );
        } else {
            clauses.push(`rowid IN (SELECT rowid FROM tracks_fts WHERE tracks_fts MATCH ?)`);
        }
        params.push(q);
    }
    if (f.albumIds?.length) {
        clauses.push(`${albumCol} IN (${placeholders(f.albumIds.length)})`);
        params.push(...f.albumIds);
    }
    if (f.genres?.length) {
        clauses.push(
            `EXISTS (SELECT 1 FROM json_each(genres) WHERE value IN (${placeholders(f.genres.length)}))`,
        );
        params.push(...f.genres);
    }
    if (f.minYear) {
        clauses.push('year >= ?');
        params.push(f.minYear);
    }
    if (f.maxYear) {
        clauses.push('year <= ?');
        params.push(f.maxYear);
    }
    if (f.artists?.length) {
        const ph = placeholders(f.artists.length);
        inTracks(`(artist IN (${ph}) OR album_artist IN (${ph}))`, [...f.artists, ...f.artists]);
    }
    if (f.minBpm) inTracks('bpm >= ?', [f.minBpm]);
    if (f.maxBpm) inTracks('bpm <= ?', [f.maxBpm]);
    if (f.keys?.length) inTracks(`musical_key IN (${placeholders(f.keys.length)})`, f.keys);
    if (f.formats?.length) {
        inTracks(`${EXTENSION} IN (${placeholders(f.formats.length)})`, f.formats);
    }
    if (f.bitrates?.length) {
        inTracks(`bitrate IN (${placeholders(f.bitrates.length)})`, f.bitrates);
    }
    if (f.folders?.length) {
        // Prefix match on the path; LIKE wildcards in folder names are escaped.
        const like = f.folders.map(
            (d) => `${d.replace(/\/+$/, '').replace(/[\\%_]/g, (c) => `\\${c}`)}/%`,
        );
        inTracks(`(${like.map(() => "path LIKE ? ESCAPE '\\'").join(' OR ')})`, like);
    }
    if (f.subset) {
        const inner = where({ ...f.subset.filter, folders: f.subset.folders }, kind);
        if (inner.sql) {
            clauses.push(`(${inner.sql.replace(/^WHERE /, '')})`);
            params.push(...inner.params);
        }
    }
    if (f.myTags?.length) {
        inTracks(
            `EXISTS (SELECT 1 FROM json_each(my_tags) WHERE value IN (${placeholders(f.myTags.length)}))`,
            f.myTags,
        );
    }

    return { params, sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '' };
};

const page = (q: LocalListQuery, sortMap: Record<string, string>, fallback: string) => {
    const sort = (q.sortBy && sortMap[q.sortBy]) || fallback;
    const dir = q.sortOrder === 'DESC' ? 'DESC' : 'ASC';
    // Apply the direction to every column of a multi-column sort; empty values last.
    const order = sort
        .split(',')
        .map((col) => `${col.trim()} IS NULL, ${col.trim()} ${dir}`)
        .join(', ');
    const limit = q.limit ?? -1;
    return { sql: `ORDER BY ${order} LIMIT ${limit} OFFSET ${q.startIndex ?? 0}` };
};

export const albumList = (db: DatabaseSync, q: LocalListQuery) => {
    const w = where(q, 'album');
    const p = page(q, ALBUM_SORT, ALBUM_SORT.name);
    const items = db.prepare(`SELECT * FROM albums ${w.sql} ${p.sql}`).all(...w.params);
    const { n } = db.prepare(`SELECT COUNT(*) AS n FROM albums ${w.sql}`).get(...w.params) as {
        n: number;
    };
    return { items: items as unknown as LocalAlbumRow[], total: n };
};

export const albumDetail = (db: DatabaseSync, id: string) => {
    const album = db.prepare('SELECT * FROM albums WHERE id = ?').get(id) as
        LocalAlbumRow | undefined;
    if (!album) return null;
    const tracks = db
        .prepare(
            'SELECT * FROM tracks WHERE album_id = ? ORDER BY disc_no IS NULL, disc_no, track_no IS NULL, track_no, title',
        )
        .all(id) as unknown as LocalTrackRow[];
    return { album, tracks };
};

export const trackList = (db: DatabaseSync, q: LocalListQuery) => {
    const w = where(q, 'track');
    const p = page(
        q,
        TRACK_SORT,
        'album_artist COLLATE NOCASE, album COLLATE NOCASE, disc_no, track_no',
    );
    const items = db.prepare(`SELECT * FROM tracks ${w.sql} ${p.sql}`).all(...w.params);
    const { n } = db.prepare(`SELECT COUNT(*) AS n FROM tracks ${w.sql}`).get(...w.params) as {
        n: number;
    };
    return { items: items as unknown as LocalTrackRow[], total: n };
};

export const tracksByIds = (db: DatabaseSync, ids: string[]) =>
    ids.length
        ? (db
              .prepare(`SELECT * FROM tracks WHERE id IN (${placeholders(ids.length)})`)
              .all(...ids) as unknown as LocalTrackRow[])
        : [];

const facet = (db: DatabaseSync, column: 'genres' | 'my_tags') =>
    db
        .prepare(
            `SELECT value AS name, COUNT(*) AS count FROM tracks, json_each(tracks.${column})
             GROUP BY value ORDER BY value COLLATE NOCASE`,
        )
        .all() as { count: number; name: string }[];

export const facets = (db: DatabaseSync): LocalFacets => ({
    artists: db
        .prepare(
            `SELECT artist AS name, COUNT(*) AS count FROM tracks
             WHERE artist IS NOT NULL GROUP BY artist ORDER BY artist COLLATE NOCASE`,
        )
        .all() as { count: number; name: string }[],
    bitrates: db
        .prepare(
            `SELECT CAST(bitrate AS TEXT) AS name, COUNT(*) AS count FROM tracks
             WHERE bitrate IS NOT NULL AND bitrate > 0 GROUP BY bitrate ORDER BY count DESC`,
        )
        .all() as { count: number; name: string }[],
    formats: db
        .prepare(
            `SELECT ${EXTENSION} AS name, COUNT(*) AS count FROM tracks
             GROUP BY name ORDER BY count DESC`,
        )
        .all() as { count: number; name: string }[],
    genres: facet(db, 'genres'),
    keys: db
        .prepare(
            `SELECT musical_key AS name, COUNT(*) AS count FROM tracks
             WHERE musical_key IS NOT NULL GROUP BY musical_key ORDER BY musical_key`,
        )
        .all() as { count: number; name: string }[],
    myTags: facet(db, 'my_tags'),
});
