import type {
    LocalImportProgress,
    LocalImportResult,
    LocalImportTrack,
    LocalLibraryStatus,
    LocalListQuery,
    LocalPlaylistEdit,
    LocalPlaylistEntry,
    LocalPlaylistRow,
    LocalTrackRow,
} from '/@/shared/types/twabby-local';

/**
 * TWABBY local library service (main process).
 * - Folders you add are scanned by a worker thread into a SQLite index (node:sqlite).
 * - Folders are watched; changes trigger an incremental rescan.
 * - A small HTTP server on 127.0.0.1 streams the files (with Range for seeking) and serves
 *   cover art, so both mpv and the web player can play local files like server tracks.
 */
import { app, dialog, ipcMain } from 'electron';
import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync, promises as fs, FSWatcher, watch } from 'node:fs';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';

import type { ScanWorkerMessage } from './scan-worker';

import * as appleMusic from './apple-music';
import { albumDetail, albumList, facets, trackList, tracksByIds } from './queries';
import scanWorkerPath from './scan-worker?modulePath';
import { migrate } from './schema';

import { embedCoverIfMissing } from '/@/main/features/core/tag-editor/taglib-service';
import log from '/@/main/logger';

const dir = () => path.join(app.getPath('userData'), 'twabby');
const dbPath = () => path.join(dir(), 'local-library.db');
const foldersFile = () => path.join(dir(), 'local-folders.json');
const artDir = () => path.join(dir(), 'art');
const playlistCacheFile = () => path.join(dir(), 'apple-music-playlists.json');

const status: LocalLibraryStatus = {
    albumCount: 0,
    error: null,
    folders: [],
    lastScanAt: null,
    mediaBase: null,
    progress: null,
    scanning: false,
    trackCount: 0,
};

// ---- index (read connection) ----------------------------------------------

let db: DatabaseSync | null = null;
const getDb = () => {
    if (!db) {
        db = new DatabaseSync(dbPath());
        migrate(db);
    }
    return db;
};

const refreshCounts = () => {
    const d = getDb();
    status.trackCount = (d.prepare('SELECT COUNT(*) AS n FROM tracks').get() as { n: number }).n;
    status.albumCount = (d.prepare('SELECT COUNT(*) AS n FROM albums').get() as { n: number }).n;
};

// ---- folders ----------------------------------------------------------------

const saveFolders = () => fs.writeFile(foldersFile(), JSON.stringify(status.folders, null, 2));

const loadFolders = async () => {
    try {
        status.folders = JSON.parse(await fs.readFile(foldersFile(), 'utf8'));
    } catch {
        status.folders = [];
    }
};

// ---- scanning ---------------------------------------------------------------

let rescanQueued = false;

const scan = () => {
    if (status.scanning) {
        rescanQueued = true;
        return;
    }
    status.scanning = true;
    status.error = null;
    status.progress = { processed: 0, total: 0 };

    const worker = new Worker(scanWorkerPath, {
        workerData: { dbPath: dbPath(), folders: status.folders },
    });

    const finish = (error: null | string) => {
        noArt.clear(); // files may have gained art since
        status.scanning = false;
        status.progress = null;
        status.error = error;
        status.lastScanAt = Date.now();
        try {
            refreshCounts();
        } catch (e) {
            log.warn('[twabby-local] count failed', { error: String(e) });
        }
        if (rescanQueued) {
            rescanQueued = false;
            scan();
        }
    };

    worker.on('message', (msg: ScanWorkerMessage) => {
        if (msg.type === 'progress')
            status.progress = { processed: msg.processed, total: msg.total };
        if (msg.type === 'done') {
            log.info('[twabby-local] scan done', {
                albums: msg.albumCount,
                tracks: msg.trackCount,
            });
        }
        if (msg.type === 'error') {
            log.error('[twabby-local] scan failed', { error: msg.message });
            status.error = msg.message;
        }
    });
    worker.on('error', (error) => {
        log.error('[twabby-local] scan worker crashed', { error: String(error) });
        status.error = String(error);
    });
    worker.on('exit', () => finish(status.error));
};

// ---- watching ---------------------------------------------------------------

const AUDIO_RE = /\.(aac|aif|aiff|alac|ape|dsf|flac|m4a|mp3|mp4|ogg|opus|wav|wma|wv)$/i;
let watchers: FSWatcher[] = [];
let watchTimer: NodeJS.Timeout | undefined;

const rewatch = () => {
    watchers.forEach((w) => w.close());
    watchers = status.folders.flatMap((folder) => {
        try {
            return [
                watch(folder, { recursive: true }, (_event, file) => {
                    if (file && !AUDIO_RE.test(file) && path.extname(file)) return;
                    clearTimeout(watchTimer);
                    watchTimer = setTimeout(scan, 5000);
                }),
            ];
        } catch {
            return [];
        }
    });
};

// ---- media server -----------------------------------------------------------

const MIME: Record<string, string> = {
    '.aac': 'audio/aac',
    '.aif': 'audio/aiff',
    '.aiff': 'audio/aiff',
    '.flac': 'audio/flac',
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.m4a': 'audio/mp4',
    '.mp3': 'audio/mpeg',
    '.mp4': 'audio/mp4',
    '.ogg': 'audio/ogg',
    '.opus': 'audio/ogg',
    '.png': 'image/png',
    '.wav': 'audio/wav',
    '.webp': 'image/webp',
};
const COVER_NAMES = ['cover', 'folder', 'front', 'album', 'artwork'];

const sendFile = async (req: http.IncomingMessage, res: http.ServerResponse, file: string) => {
    const { size } = await fs.stat(file);
    const type = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
    const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
    if (range) {
        const start = range[1] ? Number(range[1]) : 0;
        const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
        res.writeHead(206, {
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'Content-Range': `bytes ${start}-${end}/${size}`,
            'Content-Type': type,
        });
        createReadStream(file, { end, start }).pipe(res);
        return;
    }
    res.writeHead(200, { 'Accept-Ranges': 'bytes', 'Content-Length': size, 'Content-Type': type });
    createReadStream(file).pipe(res);
};

const noArt = new Set<string>();

/** Folder image (cover.jpg etc.), else the first embedded picture; cached on disk. */
const findArt = async (albumId: string): Promise<null | string> => {
    await fs.mkdir(artDir(), { recursive: true });
    for (const ext of ['.jpg', '.png', '.webp']) {
        const cached = path.join(artDir(), `${albumId}${ext}`);
        if (existsSync(cached)) return cached;
    }
    if (noArt.has(albumId)) return null;

    const tracks = getDb()
        .prepare('SELECT path FROM tracks WHERE album_id = ? ORDER BY disc_no, track_no')
        .all(albumId) as { path: string }[];
    if (tracks.length === 0) return null;

    const folder = path.dirname(tracks[0].path);
    try {
        const images = (await fs.readdir(folder)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
        const preferred =
            images.find((f) => COVER_NAMES.includes(path.parse(f).name.toLowerCase())) ?? images[0];
        if (preferred) return path.join(folder, preferred);
    } catch {
        // fall through to embedded art
    }

    // Some albums only have art on later tracks, so check them all (stops at the first hit).
    const { parseFile } = await import('music-metadata');
    for (const { path: file } of tracks) {
        try {
            const picture = (await parseFile(file, { duration: false })).common.picture?.[0];
            if (picture) {
                const ext = picture.format.includes('png') ? '.png' : '.jpg';
                const cached = path.join(artDir(), `${albumId}${ext}`);
                await fs.writeFile(cached, picture.data);
                return cached;
            }
        } catch {
            // try the next track
        }
    }
    noArt.add(albumId);
    return null;
};

const startMediaServer = () => {
    const key = randomBytes(16).toString('hex');
    const server = http.createServer(async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        try {
            const [, reqKey, kind, id] = (req.url ?? '').split('?')[0].split('/');
            if (reqKey !== key || !id) throw new Error('not found');

            if (kind === 't') {
                const row = getDb().prepare('SELECT path FROM tracks WHERE id = ?').get(id) as
                    undefined | { path: string };
                if (!row) throw new Error('not found');
                await sendFile(req, res, row.path);
                return;
            }
            if (kind === 'a') {
                const art = await findArt(id);
                if (!art) throw new Error('not found');
                res.setHeader('Cache-Control', 'max-age=86400');
                await sendFile(req, res, art);
                return;
            }
            throw new Error('not found');
        } catch {
            if (!res.headersSent) res.writeHead(404);
            res.end();
        }
    });
    server.listen(0, '127.0.0.1', () => {
        const { port } = server.address() as AddressInfo;
        status.mediaBase = `http://127.0.0.1:${port}/${key}`;
    });
};

// ---- startup + IPC ----------------------------------------------------------

app.whenReady().then(async () => {
    await fs.mkdir(dir(), { recursive: true });
    appleMusic.setBackupFile(path.join(dir(), 'apple-music-backup.jsonl'));
    await loadFolders();
    startMediaServer();
    try {
        refreshCounts();
    } catch (error) {
        log.warn('[twabby-local] index not readable', { error: String(error) });
    }
    rewatch();
    if (status.folders.length) scan();
});

ipcMain.handle('twabby-local-status', () => status);

/** Pick folders inside the library (for subsets); nothing is added to the library. */
ipcMain.handle('twabby-local-pick-folders', async () => {
    const result = await dialog.showOpenDialog({
        buttonLabel: 'Use for subset',
        defaultPath: status.folders[0],
        properties: ['openDirectory', 'multiSelections'],
    });
    return result.canceled ? [] : result.filePaths;
});

ipcMain.handle('twabby-local-add-folder', async () => {
    const result = await dialog.showOpenDialog({
        buttonLabel: 'Add to library',
        properties: ['openDirectory', 'multiSelections'],
    });
    const added = result.filePaths.filter((f) => !status.folders.includes(f));
    if (added.length === 0) return status;
    status.folders = [...status.folders, ...added];
    await saveFolders();
    rewatch();
    scan();
    return status;
});

ipcMain.handle('twabby-local-remove-folder', async (_e, folder: string) => {
    status.folders = status.folders.filter((f) => f !== folder);
    await saveFolders();
    rewatch();
    scan();
    return status;
});

ipcMain.handle('twabby-local-rescan', () => {
    scan();
    return status;
});

ipcMain.handle('twabby-local-albums', (_e, q: LocalListQuery) => albumList(getDb(), q));
ipcMain.handle('twabby-local-album', (_e, id: string) => albumDetail(getDb(), id));
ipcMain.handle('twabby-local-tracks', (_e, q: LocalListQuery) => trackList(getDb(), q));
ipcMain.handle('twabby-local-tracks-by-ids', (_e, ids: string[]) => tracksByIds(getDb(), ids));
ipcMain.handle('twabby-local-facets', () => facets(getDb()));

// ---- playlists (Apple Music) -----------------------------------------------

/**
 * Reading every playlist takes a few seconds, so the list is cached (also on disk, for a quick
 * start) and refreshed in the background when it's older than 20 s. The renderer polls it.
 */
let playlistCache: null | { at: number; rows: LocalPlaylistRow[] } = null;
let refreshing: null | Promise<LocalPlaylistRow[]> = null;

/** Last-played dates are slow to read, so they refresh at most every 5 minutes. */
let played: { at: number; dates: Record<string, number> } = { at: 0, dates: {} };
/** Playlists TWABBY itself changed (e.g. renamed), stamped on the next refresh. */
const touched = new Map<string, number>();

const sig = (r: LocalPlaylistRow) => `${r.trackCount}/${Math.round(r.duration)}`;

const refreshPlaylists = (fresh = false) => {
    refreshing ??= appleMusic
        .listPlaylists()
        .then(async (listed) => {
            if (fresh || Date.now() - played.at > 5 * 60_000) {
                const dates = await appleMusic.playlistPlayedDates().catch(() => played.dates);
                played = { at: Date.now(), dates };
            }
            // Music keeps no "date modified" for playlists: stamp one when the contents change.
            const prev = playlistCache?.rows.length
                ? new Map(playlistCache.rows.map((r) => [r.id, r]))
                : null;
            const now = Date.now();
            const rows = listed.map((r) => {
                const before = prev?.get(r.id);
                const changed = prev && (!before || sig(before) !== sig(r));
                return {
                    ...r,
                    playedAt: played.dates[r.id] ?? 0,
                    updatedAt: Math.max(
                        changed ? now : (before?.updatedAt ?? 0),
                        touched.get(r.id) ?? 0,
                    ),
                };
            });
            touched.clear();
            playlistCache = { at: Date.now(), rows };
            await fs.writeFile(playlistCacheFile(), JSON.stringify(rows)).catch(() => {});
            return rows;
        })
        .finally(() => {
            refreshing = null;
        });
    return refreshing;
};

const getPlaylists = async () => {
    if (!playlistCache) {
        try {
            const rows = JSON.parse(await fs.readFile(playlistCacheFile(), 'utf8'));
            playlistCache = { at: 0, rows };
        } catch {
            return refreshPlaylists();
        }
    }
    if (Date.now() - playlistCache.at > 20_000)
        refreshPlaylists().catch((e) =>
            log.warn('[twabby-local] Apple Music list failed', { error: String(e) }),
        );
    return playlistCache.rows;
};

/** Match Apple Music file paths to the index (macOS paths may differ in Unicode form). */
const rowForPath = (p: string) => {
    const stmt = getDb().prepare('SELECT * FROM tracks WHERE path = ?');
    for (const candidate of new Set([p, p.normalize('NFC'), p.normalize('NFD')])) {
        const row = stmt.get(candidate) as LocalTrackRow | undefined;
        if (row) return row;
    }
    return null;
};

const getPlaylist = async (id: string) => {
    const entries = await appleMusic.playlistEntries(id);
    const out: LocalPlaylistEntry[] = [];
    entries.forEach((e, i) => {
        const track = e.location ? rowForPath(e.location) : null;
        if (track) out.push({ pid: e.pid, position: i + 1, track });
    });
    return { entries: out, total: entries.length };
};

/**
 * Which Apple Music playlists hold each local track (track id -> playlist ids). Built in one
 * pass over every playlist, kept for a minute, and dropped whenever TWABBY edits a playlist.
 */
let membership: null | { at: number; map: Promise<Record<string, string[]>> } = null;
const getMembership = () => {
    if (!membership || Date.now() - membership.at > 60_000) {
        const map = appleMusic.playlistLocations().then((byPlaylist) => {
            const out: Record<string, string[]> = {};
            for (const [playlistId, paths] of Object.entries(byPlaylist)) {
                for (const p of paths) {
                    const row = rowForPath(p);
                    if (row && !out[row.id]?.includes(playlistId))
                        (out[row.id] ??= []).push(playlistId);
                }
            }
            return out;
        });
        membership = { at: Date.now(), map };
        map.catch(() => {
            membership = null;
        });
    }
    return membership.map;
};

const afterChange = <T>(p: Promise<T>, id?: string) =>
    p
        .then((result) => {
            membership = null;
            const changed = id ?? (typeof result === 'string' ? result : undefined);
            if (changed) touched.set(changed, Date.now());
            return result;
        })
        .finally(() => {
            refreshPlaylists().catch(() => {});
        });

ipcMain.handle('twabby-local-playlists', (_e, fresh?: boolean) =>
    fresh ? refreshPlaylists(true) : getPlaylists(),
);
ipcMain.handle('twabby-local-playlist', (_e, id: string) => getPlaylist(id));
ipcMain.handle('twabby-local-playlists-of', async (_e, trackIds: string[]) => {
    const map = await getMembership();
    return Object.fromEntries(trackIds.map((id) => [id, map[id] ?? []]));
});
ipcMain.handle('twabby-local-playlist-create', (_e, name: string, description?: string) =>
    afterChange(appleMusic.createPlaylist(name, description)),
);
ipcMain.handle('twabby-local-playlist-edit', (_e, edit: LocalPlaylistEdit) =>
    afterChange(appleMusic.editPlaylist(edit), edit.id),
);
ipcMain.handle('twabby-local-playlist-rename', (_e, id: string, name: string) =>
    afterChange(appleMusic.renamePlaylist(id, name), id),
);
// ---- importing a server playlist ----------------------------------------------

/** A file/folder name that's safe on macOS (and Windows), never empty. */
const safeName = (s: string, fallback = 'Unknown') =>
    s
        .replace(/[/\\:*?"<>|]/g, '_')
        .replace(/^[.\s]+|[.\s]+$/g, '')
        .slice(0, 120) || fallback;

/** A track already in the local index with the same title, artist and length, if any. */
const localCopy = (t: LocalImportTrack) => {
    const rows = getDb()
        .prepare(
            'SELECT path, duration FROM tracks WHERE lower(title) = lower(?) AND lower(artist) = lower(?)',
        )
        .all(t.title, t.artist) as { duration: null | number; path: string }[];
    return rows.find((r) => !t.duration || Math.abs((r.duration ?? 0) - t.duration) < 3)?.path;
};

const waitForScan = async () => {
    const until = Date.now() + 5 * 60_000;
    await new Promise((r) => setTimeout(r, 300));
    while (status.scanning && Date.now() < until) await new Promise((r) => setTimeout(r, 500));
};

/**
 * Bring server tracks (a playlist or an album) into the local library: each track is reused when
 * the library already has it, else its original file is downloaded to
 * <first library folder>/<Artist>/<Album>/. Then the library is rescanned and, for a playlist,
 * an Apple Music playlist is made with the files, in order.
 */
/** Where a downloaded track goes: <root>/<Artist>/<Album>/<server file name>. */
const importTarget = (root: string, t: LocalImportTrack) =>
    path.join(
        root,
        safeName(t.artist),
        safeName(t.album),
        safeName(t.file, `${safeName(t.title)}.mp3`),
    );

/** Image bytes from a cover URL (null when the server has none). */
const fetchCover = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) return null;
    const mimeType = res.headers.get('content-type')?.split(';')[0] ?? '';
    if (!mimeType.startsWith('image/')) return null;
    return { bytes: new Uint8Array(await res.arrayBuffer()), mimeType };
};

/** How many of these server tracks the local library already has (for the Import tab). */
ipcMain.handle(
    'twabby-local-import-check',
    (_e, job: { root?: string; tracks: LocalImportTrack[] }): { local: number } => {
        const root = job.root && status.folders.includes(job.root) ? job.root : status.folders[0];
        let local = 0;
        for (const t of job.tracks) {
            if (localCopy(t) || (root && existsSync(importTarget(root, t)))) local++;
        }
        return { local };
    },
);

ipcMain.handle('twabby-local-playlist-folders', () => appleMusic.listFolders());

ipcMain.handle(
    'twabby-local-import-playlist',
    async (
        e,
        job: {
            description?: string;
            /** Apple Music folder (persistent ID) a new playlist goes into; none = top level. */
            folder?: null | string;
            /** Update this Apple Music playlist instead: add only the tracks it lacks. */
            into?: string;
            /** The new Apple Music playlist's name. Without it (and `into`), no playlist is made. */
            name?: string;
            /** Where new files go: one of the library folders (default: the first). */
            root?: string;
            tracks: LocalImportTrack[];
        },
    ): Promise<LocalImportResult> => {
        const root = job.root && status.folders.includes(job.root) ? job.root : status.folders[0];
        if (!root) throw new Error('Add a local music folder first (Settings > Libraries).');
        const progress = (p: LocalImportProgress) => {
            if (!e.sender.isDestroyed()) e.sender.send('twabby-local-import-progress', p);
        };
        const total = job.tracks.length;
        const paths: (null | string)[] = new Array(total).fill(null);
        const failed: string[] = [];
        let done = 0;
        let downloaded = 0;
        let reused = 0;

        // When updating, what the playlist already holds (macOS paths may differ in form).
        const norm = (p: string) => p.normalize('NFC');
        const inPlaylist = new Set(
            job.into
                ? (await appleMusic.playlistEntries(job.into))
                      .map((x) => x.location)
                      .filter((l): l is string => Boolean(l))
                      .map(norm)
                : [],
        );

        // Singles often have no embedded art and no cover file in their folder, so the local
        // library would show none: embed the album's cover from the server (fetched once each).
        const covers = new Map<string, ReturnType<typeof fetchCover>>();
        const addCover = async (file: string, t: LocalImportTrack) => {
            const url = t.coverUrl;
            if (!url) return;
            try {
                await embedCoverIfMissing(file, () => {
                    if (!covers.has(url))
                        covers.set(
                            url,
                            fetchCover(url).catch(() => null),
                        );
                    return covers.get(url)!;
                });
            } catch (error) {
                log.warn('[twabby-local] could not embed a cover', { error: String(error), file });
            }
        };

        const one = async (t: LocalImportTrack, i: number) => {
            const existing = localCopy(t);
            if (existing && inPlaylist.has(norm(existing))) {
                return; // already in the playlist
            }
            if (existing) {
                paths[i] = existing;
                reused++;
                return;
            }
            const target = importTarget(root, t);
            if (inPlaylist.has(norm(target))) {
                return; // already in the playlist
            }
            if (existsSync(target)) {
                // An earlier download: give it its cover if it still lacks one.
                await addCover(target, t);
                paths[i] = target;
                reused++;
                return;
            }
            const res = await fetch(t.url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const type = res.headers.get('content-type') ?? '';
            if (type.includes('xml') || type.includes('json')) throw new Error('server refused');
            await fs.mkdir(path.dirname(target), { recursive: true });
            const tmp = `${target}.part`;
            await fs.writeFile(tmp, Buffer.from(await res.arrayBuffer()));
            await fs.rename(tmp, target);
            await addCover(target, t);
            paths[i] = target;
            downloaded++;
        };

        // A few downloads at a time.
        let next = 0;
        progress({ done, phase: 'download', total });
        await Promise.all(
            Array.from({ length: 3 }, async () => {
                for (let i = next++; i < total; i = next++) {
                    const t = job.tracks[i];
                    try {
                        await one(t, i);
                    } catch (error) {
                        failed.push(`${t.artist} - ${t.title} (${String(error)})`);
                    }
                    progress({ done: ++done, phase: 'download', total });
                }
            }),
        );

        progress({ done, phase: 'scan', total });
        scan();
        await waitForScan();

        const found = paths.filter((p): p is string => Boolean(p));
        if (!job.into && !job.name) {
            log.info('[twabby-local] imported tracks', {
                downloaded,
                failed: failed.length,
                reused,
            });
            return { added: 0, downloaded, failed, folder: root, id: '', reused };
        }
        progress({ done, phase: 'playlist', total });
        // When updating, add each missing file once.
        const files = job.into ? [...new Set(found)] : found;
        const id =
            job.into ??
            (await appleMusic.createPlaylist(job.name ?? '', job.description, job.folder));
        for (let i = 0; i < files.length; i += 25) {
            await appleMusic.editPlaylist({
                before: null,
                guard: [],
                id,
                op: 'insert',
                paths: files.slice(i, i + 25),
            });
        }
        touched.set(id, Date.now());
        membership = null;
        refreshPlaylists(true).catch(() => {});
        log.info('[twabby-local] imported playlist', { downloaded, failed: failed.length, reused });
        return { added: files.length, downloaded, failed, folder: root, id, reused };
    },
);

ipcMain.handle('twabby-local-playlist-delete', (_e, id: string) =>
    afterChange(appleMusic.deletePlaylist(id)),
);
