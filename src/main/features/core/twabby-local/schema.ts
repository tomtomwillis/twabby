import type { DatabaseSync } from 'node:sqlite';

/** Index schema. Tags live in the files; this is a rebuildable cache of them. */
export const migrate = (db: DatabaseSync) => {
    db.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;

        CREATE TABLE IF NOT EXISTS tracks (
            id TEXT PRIMARY KEY,
            path TEXT NOT NULL UNIQUE,
            folder TEXT NOT NULL,
            mtime INTEGER NOT NULL,
            size INTEGER NOT NULL,
            title TEXT,
            artist TEXT,
            album_artist TEXT,
            album TEXT,
            album_id TEXT NOT NULL,
            track_no INTEGER,
            disc_no INTEGER,
            year INTEGER,
            genres TEXT NOT NULL DEFAULT '[]',
            bpm REAL,
            musical_key TEXT,
            comment TEXT,
            my_tags TEXT NOT NULL DEFAULT '[]',
            duration REAL,
            bitrate INTEGER,
            sample_rate INTEGER,
            codec TEXT,
            added_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS tracks_album ON tracks (album_id);
        CREATE INDEX IF NOT EXISTS tracks_folder ON tracks (folder);

        CREATE TABLE IF NOT EXISTS albums (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            album_artist TEXT,
            year INTEGER,
            genres TEXT NOT NULL DEFAULT '[]',
            track_count INTEGER NOT NULL,
            duration REAL NOT NULL,
            min_bpm REAL,
            max_bpm REAL,
            added_at INTEGER NOT NULL,
            folder TEXT NOT NULL
        );

        CREATE VIRTUAL TABLE IF NOT EXISTS tracks_fts USING fts5 (
            title, artist, album, album_artist, genres, comment, my_tags,
            content = 'tracks', content_rowid = 'rowid',
            tokenize = 'unicode61 remove_diacritics 2'
        );
    `);
};

/** Rebuilds the albums table and the search index from tracks (after a scan). */
export const rebuildDerived = (db: DatabaseSync) => {
    const rows = db
        .prepare(
            `SELECT album_id, album, album_artist, artist, year, genres, bpm, duration, added_at, path
             FROM tracks ORDER BY album_id`,
        )
        .all() as {
        added_at: number;
        album: null | string;
        album_artist: null | string;
        album_id: string;
        artist: null | string;
        bpm: null | number;
        duration: null | number;
        genres: string;
        path: string;
        year: null | number;
    }[];

    type Acc = {
        addedAt: number;
        albumArtist: null | string;
        artists: Set<string>;
        duration: number;
        folder: string;
        genres: Set<string>;
        maxBpm: null | number;
        minBpm: null | number;
        name: string;
        tracks: number;
        year: null | number;
    };
    const albums = new Map<string, Acc>();

    for (const r of rows) {
        let a = albums.get(r.album_id);
        if (!a) {
            // Album folder = the first track's directory (also names untagged albums).
            const folder = r.path.slice(0, r.path.lastIndexOf('/'));
            a = {
                addedAt: r.added_at,
                albumArtist: r.album_artist,
                artists: new Set(),
                duration: 0,
                folder,
                genres: new Set(),
                maxBpm: null,
                minBpm: null,
                name: r.album || folder.split('/').pop() || 'Unknown album',
                tracks: 0,
                year: null,
            };
            albums.set(r.album_id, a);
        }
        a.tracks += 1;
        a.duration += r.duration ?? 0;
        a.addedAt = Math.min(a.addedAt, r.added_at);
        if (r.year) a.year = Math.max(a.year ?? 0, r.year);
        if (r.artist) a.artists.add(r.artist);
        if (!a.albumArtist && r.album_artist) a.albumArtist = r.album_artist;
        for (const g of JSON.parse(r.genres) as string[]) a.genres.add(g);
        if (r.bpm) {
            a.minBpm = a.minBpm === null ? r.bpm : Math.min(a.minBpm, r.bpm);
            a.maxBpm = a.maxBpm === null ? r.bpm : Math.max(a.maxBpm, r.bpm);
        }
    }

    const insert = db.prepare(
        `INSERT INTO albums (id, name, album_artist, year, genres, track_count, duration,
                             min_bpm, max_bpm, added_at, folder)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    db.exec('BEGIN');
    try {
        db.exec('DELETE FROM albums');
        for (const [id, a] of albums) {
            const albumArtist =
                a.albumArtist ??
                (a.artists.size === 1
                    ? [...a.artists][0]
                    : a.artists.size > 1
                      ? 'Various Artists'
                      : null);
            insert.run(
                id,
                a.name,
                albumArtist,
                a.year,
                JSON.stringify([...a.genres]),
                a.tracks,
                a.duration,
                a.minBpm,
                a.maxBpm,
                a.addedAt,
                a.folder,
            );
        }
        db.exec(`INSERT INTO tracks_fts (tracks_fts) VALUES ('rebuild')`);
        db.exec('COMMIT');
    } catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
    return albums.size;
};
