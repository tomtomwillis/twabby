/**
 * "All" library: a merge adapter over Navidrome and the local library. Each source is asked for
 * the same sort; their pages are merged into one ordered stream (kept per query for a minute, so
 * scrolling only fetches what is new). Items keep their own `_serverId`, so details, playback,
 * stickers and playlists work exactly as in their own library. An album in both libraries shows
 * twice (Q7), each with its source.
 */
import type { LocalFilter } from '/@/shared/types/twabby-local';

import { useAuthStore } from '/@/renderer/store';
import { RemoteQuery } from '/@/renderer/twabby/filters/remote-query';
import { Album, AlbumListSort, Song, SongListSort, SortOrder } from '/@/shared/types/domain-types';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';

export const TWABBY_ALL_SERVER_ID = 'twabby-all';

/** What the "All" query carries: per source, its own filters, or null to leave it out. */
export interface AllQueryPart {
    local: LocalFilter | null;
    remote: null | RemoteQuery;
}

interface BaseArgs {
    apiClientProps: { serverId?: string; signal?: AbortSignal };
    query: Record<string, unknown> & {
        _custom?: Record<string, unknown> & { twabbyAll?: AllQueryPart };
        limit?: number;
        sortBy?: string;
        sortOrder?: SortOrder;
        startIndex?: number;
    };
}
type CountFn = (args: unknown) => Promise<number>;
type Ctrl = Record<string, unknown>;
type Item = Album | Song;

type ListFn = (args: unknown) => Promise<{ items: Item[]; totalRecordCount: null | number }>;

const CHUNK = 200;
const TTL = 60_000;

const withoutPaging = (query: BaseArgs['query']) => {
    const rest = { ...query };
    delete rest.limit;
    delete rest.startIndex;
    return rest;
};

/** The queries to send to each source. */
const sourcesFor = (query: BaseArgs['query']) => {
    const { _custom, ...base } = withoutPaging(query);
    const { twabbyAll, ...custom } = _custom ?? {};
    const part: AllQueryPart = twabbyAll ?? { local: {}, remote: {} };
    const remoteId = useAuthStore.getState().currentServer?.id;
    const out: { query: Record<string, unknown>; serverId: string }[] = [];
    if (part.remote && remoteId) {
        const { _custom: remoteCustom, ...remote } = part.remote;
        const merged = { ...custom, ...remoteCustom };
        out.push({
            query: {
                ...base,
                ...remote,
                ...(Object.keys(merged).length ? { _custom: merged } : {}),
            },
            serverId: remoteId,
        });
    }
    if (part.local) {
        out.push({
            query: { ...base, _custom: { twabbyLocal: part.local } },
            serverId: TWABBY_LOCAL_SERVER_ID,
        });
    }
    return out;
};

// ---- ordering -------------------------------------------------------------------

const text = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' ? v : null);
const time = (v: unknown) => (typeof v === 'string' && v ? Date.parse(v) || null : null);

/** The value an item is sorted by, or undefined for sorts that can't be compared (random). */
const sortValue = (item: Item, sortBy: string): null | number | string | undefined => {
    const i = item as unknown as Record<string, unknown>;
    switch (sortBy) {
        case AlbumListSort.ALBUM_ARTIST:
        case AlbumListSort.ARTIST:
            return text(i.albumArtistName ?? i.artistName).toLowerCase();
        case AlbumListSort.DURATION:
            return num(i.duration);
        case AlbumListSort.NAME:
            return text(i.name).toLowerCase();
        case AlbumListSort.PLAY_COUNT:
            return num(i.playCount);
        case AlbumListSort.RATING:
            return num(i.userRating);
        case AlbumListSort.RECENTLY_ADDED:
            return time(i.createdAt);
        case AlbumListSort.RECENTLY_PLAYED:
            return time(i.lastPlayedAt);
        case AlbumListSort.RELEASE_DATE:
            return text(i.releaseDate);
        case AlbumListSort.SONG_COUNT:
            return num(i.songCount);
        case AlbumListSort.SORT_NAME:
            return text(i.sortName ?? i.name).toLowerCase();
        case AlbumListSort.YEAR:
        case SongListSort.RELEASE_YEAR:
            return num(i.releaseYear);
        case SongListSort.ALBUM:
            return text(i.album).toLowerCase();
        case SongListSort.BPM:
            return num(i.bpm);
        case SongListSort.GENRE:
            return text((i.genres as undefined | { name: string }[])?.[0]?.name).toLowerCase();
        default:
            return undefined;
    }
};

/** < 0 when a comes first. Empty values go last, as both sources do. */
const compare = (a: Item, b: Item, sortBy: string, order: SortOrder) => {
    const va = sortValue(a, sortBy);
    const vb = sortValue(b, sortBy);
    if (va === undefined || vb === undefined) return 0;
    const emptyA = va === null || va === '';
    const emptyB = vb === null || vb === '';
    if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? 1 : -1;
    // Plain character order, as both libraries' databases sort text (a locale-aware order would
    // put e.g. emoji and CJK titles elsewhere and hold one library back).
    const sa = String(va);
    const sb = String(vb);
    const diff =
        typeof va === 'number' && typeof vb === 'number' ? va - vb : sa < sb ? -1 : sa > sb ? 1 : 0;
    return order === SortOrder.DESC ? -diff : diff;
};

// ---- merged streams ----------------------------------------------------------------

interface Source {
    buffer: Item[];
    cursor: number;
    done: boolean;
    query: Record<string, unknown>;
    serverId: string;
}

interface Stream {
    at: number;
    merged: Item[];
    sources: Source[];
    total?: Promise<number>;
    turn: number;
}

const streams = new Map<string, Stream>();

const streamFor = (key: string, query: BaseArgs['query']) => {
    const now = Date.now();
    for (const [k, s] of streams) if (now - s.at > TTL) streams.delete(k);
    let stream = streams.get(key);
    if (!stream) {
        stream = {
            at: now,
            merged: [],
            sources: sourcesFor(query).map((s) => ({ ...s, buffer: [], cursor: 0, done: false })),
            turn: 0,
        };
        streams.set(key, stream);
    }
    return stream;
};

/** Forget merged results, e.g. after a refresh or a rescan. */
export const clearAllCache = () => streams.clear();

const fill = async (
    stream: Stream,
    end: number,
    list: ListFn,
    signal: AbortSignal | undefined,
    sortBy: string,
    order: SortOrder,
) => {
    while (stream.merged.length < end) {
        // Make sure every live source has an item waiting.
        await Promise.all(
            stream.sources
                .filter((s) => !s.done && s.cursor >= s.buffer.length)
                .map(async (s) => {
                    try {
                        const res = await list({
                            apiClientProps: { serverId: s.serverId, signal },
                            query: { ...s.query, limit: CHUNK, startIndex: s.buffer.length },
                        });
                        s.buffer.push(...res.items);
                        if (res.items.length < CHUNK) s.done = true;
                    } catch (error) {
                        if (signal?.aborted) throw error;
                        // One library failing (e.g. the server is offline) leaves the other.
                        s.done = true;
                    }
                }),
        );
        const live = stream.sources.filter((s) => s.cursor < s.buffer.length);
        if (live.length === 0) break;
        // Pick the next item; sorts that can't be compared (random) take turns.
        let pick = live[stream.turn++ % live.length];
        for (const s of live) {
            if (compare(s.buffer[s.cursor], pick.buffer[pick.cursor], sortBy, order) < 0) pick = s;
        }
        stream.merged.push(pick.buffer[pick.cursor++]);
    }
};

const keyOf = (kind: string, query: BaseArgs['query']) => {
    return `${kind}:${JSON.stringify(withoutPaging(query))}`;
};

const mergedList =
    (kind: 'album' | 'song', endpoint: string) => async (args: BaseArgs, ctrl: Ctrl) => {
        const { query } = args;
        const start = query.startIndex ?? 0;
        const limit = query.limit && query.limit > 0 ? query.limit : 500;
        const stream = streamFor(keyOf(kind, query), query);
        await fill(
            stream,
            start + limit,
            ctrl[endpoint] as ListFn,
            args.apiClientProps.signal,
            query.sortBy ?? '',
            query.sortOrder ?? SortOrder.ASC,
        );
        stream.total ??= mergedCount(kind === 'album' ? 'getAlbumListCount' : 'getSongListCount')(
            args,
            ctrl,
        );
        const total = await stream.total;
        return {
            items: stream.merged.slice(start, start + limit),
            startIndex: start,
            totalRecordCount: total,
        };
    };

const mergedCount = (endpoint: string) => async (args: BaseArgs, ctrl: Ctrl) => {
    const counts = await Promise.all(
        sourcesFor(args.query).map((s) =>
            (ctrl[endpoint] as CountFn)({
                apiClientProps: { serverId: s.serverId, signal: args.apiClientProps.signal },
                query: s.query,
            }).catch(() => 0),
        ),
    );
    return counts.reduce((a, b) => a + (Number(b) || 0), 0);
};

/** Endpoints the "All" library answers; called with the routed controller. */
export const allController: Record<string, (args: BaseArgs, ctrl: Ctrl) => Promise<unknown>> = {
    getAlbumList: mergedList('album', 'getAlbumList'),
    getAlbumListCount: mergedCount('getAlbumListCount'),
    getSongList: mergedList('song', 'getSongList'),
    getSongListCount: mergedCount('getSongListCount'),
};
