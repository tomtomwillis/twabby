/**
 * TWABBY local library scanner (worker thread).
 * Walks the folders, re-reads tags only for new/changed files (mtime + size), removes
 * missing files, then rebuilds the album table and search index.
 */
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parentPort, workerData } from 'node:worker_threads';

import { migrate, rebuildDerived } from './schema';

export interface ScanWorkerData {
    dbPath: string;
    folders: string[];
}

export type ScanWorkerMessage =
    | { albumCount: number; trackCount: number; type: 'done' }
    | { message: string; type: 'error' }
    | { processed: number; total: number; type: 'progress' };

const AUDIO = new Set([
    '.aac',
    '.aif',
    '.aiff',
    '.alac',
    '.ape',
    '.dsf',
    '.flac',
    '.m4a',
    '.mp3',
    '.mp4',
    '.ogg',
    '.opus',
    '.wav',
    '.wma',
    '.wv',
]);
const CONCURRENCY = 8;
const BATCH = 200;

const post = (msg: ScanWorkerMessage) => parentPort?.postMessage(msg);
const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 20);

const listAudioFiles = async (folder: string) => {
    const entries = await fs.readdir(folder, { recursive: true, withFileTypes: true });
    return entries
        .filter(
            (e) =>
                e.isFile() &&
                !e.name.startsWith('.') &&
                AUDIO.has(path.extname(e.name).toLowerCase()),
        )
        .map((e) => path.join(e.parentPath, e.name));
};

const first = <T>(v: T | T[] | undefined): T | undefined => (Array.isArray(v) ? v[0] : v);
const text = (v: unknown): null | string => {
    if (typeof v === 'string') return v.trim() || null;
    if (v && typeof v === 'object' && 'text' in v && typeof v.text === 'string') {
        return v.text.trim() || null;
    }
    return null;
};

/** rekordbox-style My Tags: a multi-value MYTAG field ("Situation:Warmup"), any tag format. */
const readMyTags = (native: Record<string, { id: string; value: unknown }[]>) => {
    const values = new Set<string>();
    for (const tags of Object.values(native)) {
        for (const tag of tags) {
            if (!/(^|:)MYTAG$/i.test(tag.id)) continue;
            const raw = Array.isArray(tag.value) ? tag.value : [tag.value];
            for (const v of raw) {
                // Multi-values may come null- or semicolon-separated.
                for (const part of (text(v) ?? '')
                    .replaceAll(String.fromCharCode(0), ';')
                    .split(';')) {
                    if (part.trim()) values.add(part.trim());
                }
            }
        }
    }
    return [...values];
};

const run = async ({ dbPath, folders }: ScanWorkerData) => {
    const { parseFile } = await import('music-metadata');
    const db = new DatabaseSync(dbPath);
    migrate(db);

    // 1. What's on disk.
    const files: string[] = [];
    for (const folder of folders) {
        try {
            files.push(...(await listAudioFiles(folder)));
        } catch {
            // Folder missing or unreadable (e.g. unplugged drive): keep its tracks as they are.
            const kept = db.prepare('SELECT path FROM tracks WHERE folder = ?').all(folder) as {
                path: string;
            }[];
            files.push(...kept.map((r) => r.path));
        }
    }
    const onDisk = new Set(files);

    // 2. Remove tracks that are gone (or whose folder was removed from the library).
    const known = new Map<string, { mtime: number; size: number }>();
    const remove = db.prepare('DELETE FROM tracks WHERE path = ?');
    db.exec('BEGIN');
    for (const row of db.prepare('SELECT path, mtime, size FROM tracks').all() as {
        mtime: number;
        path: string;
        size: number;
    }[]) {
        if (onDisk.has(row.path)) known.set(row.path, row);
        else remove.run(row.path);
    }
    db.exec('COMMIT');

    // 3. Read tags for new/changed files.
    const upsert = db.prepare(`
        INSERT INTO tracks (id, path, folder, mtime, size, title, artist, album_artist, album, album_id,
            track_no, disc_no, year, genres, bpm, musical_key, comment, my_tags, duration, bitrate,
            sample_rate, codec, added_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (path) DO UPDATE SET
            mtime = excluded.mtime, size = excluded.size, title = excluded.title,
            artist = excluded.artist, album_artist = excluded.album_artist, album = excluded.album,
            album_id = excluded.album_id, track_no = excluded.track_no, disc_no = excluded.disc_no,
            year = excluded.year, genres = excluded.genres, bpm = excluded.bpm,
            musical_key = excluded.musical_key, comment = excluded.comment,
            my_tags = excluded.my_tags, duration = excluded.duration, bitrate = excluded.bitrate,
            sample_rate = excluded.sample_rate, codec = excluded.codec
    `);

    const folderOf = (file: string) =>
        folders.find((f) => file === f || file.startsWith(f.endsWith('/') ? f : `${f}/`)) ??
        path.dirname(file);

    const toCheck = files;
    let processed = 0;
    let lastProgress = 0;
    let pending: (() => void)[] = [];

    const flush = () => {
        if (pending.length === 0) return;
        db.exec('BEGIN');
        for (const write of pending) write();
        db.exec('COMMIT');
        pending = [];
    };

    const readOne = async (file: string) => {
        try {
            const stat = await fs.stat(file);
            const prev = known.get(file);
            const mtime = Math.round(stat.mtimeMs);
            if (prev && prev.mtime === mtime && prev.size === stat.size) return;

            const meta = await parseFile(file, { duration: false, skipCovers: true });
            const c = meta.common;
            const dir = path.dirname(file);
            const album = c.album?.trim() || null;
            const albumArtist = c.albumartist?.trim() || null;
            const albumKey = albumArtist
                ? `aa:${albumArtist.toLowerCase()}\u0000${(album ?? '').toLowerCase()}`
                : `dir:${dir}\u0000${(album ?? '').toLowerCase()}`;
            const comment = text(first(c.comment as undefined | unknown[]));
            const bpm = typeof c.bpm === 'number' && c.bpm > 0 ? Math.round(c.bpm * 10) / 10 : null;
            const added = Math.round(stat.birthtimeMs || stat.mtimeMs);

            pending.push(() =>
                upsert.run(
                    hash(file),
                    file,
                    folderOf(file),
                    mtime,
                    stat.size,
                    c.title?.trim() || path.basename(file, path.extname(file)),
                    c.artist?.trim() || null,
                    albumArtist,
                    album,
                    hash(albumKey),
                    c.track?.no ?? null,
                    c.disk?.no ?? null,
                    c.year ?? null,
                    JSON.stringify((c.genre ?? []).map((g) => g.trim()).filter(Boolean)),
                    bpm,
                    c.key?.trim() || null,
                    comment,
                    JSON.stringify(readMyTags(meta.native as never)),
                    meta.format.duration ?? null,
                    meta.format.bitrate ? Math.round(meta.format.bitrate / 1000) : null,
                    meta.format.sampleRate ?? null,
                    meta.format.codec ?? meta.format.container ?? null,
                    added,
                ),
            );
        } catch {
            // Unreadable file: skip it this time.
        }
    };

    for (let i = 0; i < toCheck.length; i += CONCURRENCY) {
        await Promise.all(toCheck.slice(i, i + CONCURRENCY).map(readOne));
        processed = Math.min(i + CONCURRENCY, toCheck.length);
        if (pending.length >= BATCH) flush();
        const now = Date.now();
        if (now - lastProgress > 250) {
            lastProgress = now;
            post({ processed, total: toCheck.length, type: 'progress' });
        }
    }
    flush();

    // 4. Albums + search index.
    const albumCount = rebuildDerived(db);
    const { n } = db.prepare('SELECT COUNT(*) AS n FROM tracks').get() as { n: number };
    db.close();
    post({ albumCount, trackCount: n, type: 'done' });
};

run(workerData as ScanWorkerData).catch((error) =>
    post({ message: error instanceof Error ? error.message : String(error), type: 'error' }),
);
