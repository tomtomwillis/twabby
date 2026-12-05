/**
 * TWABBY: YabbyVille sticker client (read-only).
 *
 * Runs in the main process because YabbyVille's CORS only allows its own site, and requests
 * without an Origin header (like this one) are let through. The token lives in the macOS
 * Keychain-backed `safeStorage`; stickers and their images are cached on disk for offline use.
 */
import { app, ipcMain, net, safeStorage } from 'electron';
import { createHash } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';

import log from '/@/main/logger';
import {
    TWABBY_STICKERS_NO_TOKEN,
    TwabbySticker,
    TwabbyStickerSnapshot,
} from '/@/shared/types/twabby-stickers';

const BASE_URL = 'https://yabbyville.xyz';
const STICKER_PATH_RE = /^\/Stickers\/[A-Za-z0-9._-]{1,150}$/;
const IMAGE_CONCURRENCY = 6;

const dir = () => path.join(app.getPath('userData'), 'twabby');
const tokenFile = () => path.join(dir(), 'yabbyville-token.bin');
const cacheFile = () => path.join(dir(), 'stickers.json');
const imageDir = () => path.join(dir(), 'sticker-images');

const MIME: Record<string, string> = {
    '.gif': 'image/gif',
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
};

// ---- token ---------------------------------------------------------------

const readToken = async (): Promise<null | string> => {
    try {
        const buf = await fs.readFile(tokenFile());
        return safeStorage.decryptString(buf);
    } catch {
        return null;
    }
};

const writeToken = async (token: null | string) => {
    await fs.mkdir(dir(), { recursive: true });
    if (!token) {
        await fs.rm(tokenFile(), { force: true });
        return;
    }
    if (!safeStorage.isEncryptionAvailable()) {
        throw new Error('Secure storage is not available on this system.');
    }
    await fs.writeFile(tokenFile(), safeStorage.encryptString(token.trim()));
};

// ---- parsing -------------------------------------------------------------

type WireDoc = { data: Record<string, unknown>; id: string };

const str = (v: unknown): null | string => (typeof v === 'string' && v ? v : null);

const toMs = (v: unknown): null | number => {
    if (typeof v === 'number') return v;
    if (v && typeof v === 'object' && 'ms' in v && typeof v.ms === 'number') return v.ms;
    return null;
};

const toSticker = (doc: WireDoc, names: Record<string, string>): null | TwabbySticker => {
    const d = doc.data;
    const pos = d.position as undefined | { x?: unknown; y?: unknown };
    const albumId = str(d.albumId);
    const image = str(d.sticker);
    const userId = str(d.userId);
    if (!albumId || !image || !userId || typeof pos?.x !== 'number' || typeof pos?.y !== 'number') {
        return null;
    }
    return {
        albumArtist: str(d.albumArtist),
        albumId,
        albumName: str(d.albumName),
        favoriteTrackId: str(d.favoriteTrackId),
        favoriteTrackTitle: str(d.favoriteTrackTitle),
        id: doc.id,
        image,
        position: { x: pos.x, y: pos.y },
        text: str(d.text) ?? '',
        timestamp: toMs(d.timestamp),
        userId,
        username: names[userId] ?? null,
    };
};

// ---- images --------------------------------------------------------------

/** Where an image comes from and where it is cached, or null if we won't fetch it. */
const imageSource = (image: string): null | { file: string; url: string } => {
    if (STICKER_PATH_RE.test(image)) {
        return { file: path.join(imageDir(), path.basename(image)), url: `${BASE_URL}${image}` };
    }
    if (/^https:\/\//.test(image)) {
        const ext = path.extname(new URL(image).pathname).toLowerCase();
        const hash = createHash('sha1').update(image).digest('hex');
        return { file: path.join(imageDir(), `${hash}${MIME[ext] ? ext : ''}`), url: image };
    }
    return null;
};

const toDataUrl = async (file: string) => {
    const mime = MIME[path.extname(file).toLowerCase()] ?? 'image/png';
    const buf = await fs.readFile(file);
    return `data:${mime};base64,${buf.toString('base64')}`;
};

const loadImages = async (stickers: TwabbySticker[], download: boolean) => {
    await fs.mkdir(imageDir(), { recursive: true });
    const unique = [...new Set(stickers.map((s) => s.image))];
    const images: Record<string, string> = {};

    const work = async (image: string) => {
        const src = imageSource(image);
        if (!src) return;
        try {
            if (!existsSync(src.file)) {
                if (!download) return;
                const res = await net.fetch(src.url);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                await fs.writeFile(src.file, Buffer.from(await res.arrayBuffer()));
            }
            images[image] = await toDataUrl(src.file);
        } catch (error) {
            log.warn('[twabby-stickers] image failed', { error: String(error), image });
        }
    };

    for (let i = 0; i < unique.length; i += IMAGE_CONCURRENCY) {
        await Promise.all(unique.slice(i, i + IMAGE_CONCURRENCY).map(work));
    }
    return images;
};

// ---- snapshot ------------------------------------------------------------

const readCache = async (): Promise<{ fetchedAt: null | number; stickers: TwabbySticker[] }> => {
    try {
        return JSON.parse(await fs.readFile(cacheFile(), 'utf8'));
    } catch {
        return { fetchedAt: null, stickers: [] };
    }
};

const cachedSnapshot = async (error: null | string): Promise<TwabbyStickerSnapshot> => {
    const cache = await readCache();
    return {
        error,
        fetchedAt: cache.fetchedAt,
        hasToken: (await readToken()) !== null,
        images: await loadImages(cache.stickers, false),
        stickers: cache.stickers,
    };
};

const sync = async (): Promise<TwabbyStickerSnapshot> => {
    const token = await readToken();
    if (!token) return cachedSnapshot(TWABBY_STICKERS_NO_TOKEN);

    try {
        const res = await net.fetch(`${BASE_URL}/api/data/stickers?names=1`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) throw new Error('YabbyVille rejected the token.');
        if (!res.ok) throw new Error(`YabbyVille answered HTTP ${res.status}.`);

        const body = (await res.json()) as { docs: WireDoc[]; names?: Record<string, string> };
        const stickers = body.docs
            .map((doc) => toSticker(doc, body.names ?? {}))
            .filter((s): s is TwabbySticker => s !== null);
        const fetchedAt = Date.now();

        await fs.mkdir(dir(), { recursive: true });
        await fs.writeFile(cacheFile(), JSON.stringify({ fetchedAt, stickers }));

        return {
            error: null,
            fetchedAt,
            hasToken: true,
            images: await loadImages(stickers, true),
            stickers,
        };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        log.warn('[twabby-stickers] sync failed', { error: message });
        return cachedSnapshot(message);
    }
};

ipcMain.handle('twabby-stickers-sync', () => sync());
ipcMain.handle('twabby-stickers-cached', () => cachedSnapshot(null));
ipcMain.handle('twabby-stickers-set-token', (_e, token: null | string) => writeToken(token));
