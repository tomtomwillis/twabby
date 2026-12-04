/** A YabbyVille sticker, flattened from `GET /api/data/stickers?names=1`. */
export interface TwabbySticker {
    albumArtist: null | string;
    /** Navidrome album id (YabbyVille and TWABBY use the same Navidrome server). */
    albumId: string;
    albumName: null | string;
    favoriteTrackId: null | string;
    favoriteTrackTitle: null | string;
    id: string;
    /** Sticker image path or URL, key into `TwabbyStickerSnapshot.images`. */
    image: string;
    /** Position on a 300x300 cover. */
    position: { x: number; y: number };
    text: string;
    /** Epoch ms. */
    timestamp: null | number;
    userId: string;
    username: null | string;
}

export interface TwabbyStickerSnapshot {
    /** Set when the latest sync failed; the stickers are then the cached copy. */
    error: null | string;
    fetchedAt: null | number;
    hasToken: boolean;
    /** Sticker image -> data URL (images are cached on disk by the main process). */
    images: Record<string, string>;
    stickers: TwabbySticker[];
}

export const TWABBY_STICKERS_NO_TOKEN = 'NO_TOKEN';
