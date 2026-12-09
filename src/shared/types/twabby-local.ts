/** TWABBY local library: shapes shared by the main-process index and the renderer adapter. */

export const TWABBY_LOCAL_SERVER_ID = 'twabby-local';

export interface LocalAlbumRow {
    added_at: number;
    album_artist: null | string;
    duration: number;
    folder: string;
    /** JSON array of strings. */
    genres: string;
    id: string;
    max_bpm: null | number;
    min_bpm: null | number;
    name: string;
    track_count: number;
    year: null | number;
}

export interface LocalFacets {
    artists: { count: number; name: string }[];
    /** Bitrates in kbps (as text), most common first. */
    bitrates: { count: number; name: string }[];
    /** File types (lower-case extensions: mp3, m4a…). */
    formats: { count: number; name: string }[];
    genres: { count: number; name: string }[];
    keys: { count: number; name: string }[];
    myTags: { count: number; name: string }[];
}

export interface LocalFilter {
    albumIds?: string[];
    /** Track artist or album artist. */
    artists?: string[];
    /** Bitrates in kbps. */
    bitrates?: number[];
    /** Files under any of these folders (absolute paths). */
    folders?: string[];
    /** File types (lower-case extensions). */
    formats?: string[];
    genres?: string[];
    keys?: string[];
    maxBpm?: number;
    maxYear?: number;
    minBpm?: number;
    minYear?: number;
    myTags?: string[];
    search?: string;
    /** A subset's own rules, applied on top of (AND) the rest of this filter. */
    subset?: { filter: LocalFilter; folders: string[] };
}

export interface LocalImportProgress {
    done: number;
    phase: 'download' | 'playlist' | 'scan';
    total: number;
}

export interface LocalImportResult {
    /** Tracks added to the Apple Music playlist. */
    added: number;
    downloaded: number;
    failed: string[];
    /** Where new files went. */
    folder: string;
    /** The Apple Music playlist (new, or the one updated); empty when none was made. */
    id: string;
    reused: number;
}

/** A server track to bring into the local library (see importPlaylist). */
export interface LocalImportTrack {
    album: string;
    artist: string;
    /** The album's cover on the server, embedded in downloaded files that have none. */
    coverUrl?: string;
    /** Seconds, to recognise a copy already in the local library. */
    duration: number;
    /** File name to save as (the server's, e.g. "07 Title.flac"). */
    file: string;
    title: string;
    /** Download URL of the original file. */
    url: string;
}

export interface LocalLibraryStatus {
    albumCount: number;
    error: null | string;
    folders: string[];
    lastScanAt: null | number;
    /** e.g. http://127.0.0.1:PORT/KEY - prefix for /t/<trackId> (audio) and /a/<albumId> (art). */
    mediaBase: null | string;
    progress: null | { processed: number; total: number };
    scanning: boolean;
    trackCount: number;
}

export interface LocalListQuery extends LocalFilter {
    limit?: number;
    sortBy?: string;
    sortOrder?: LocalSortOrder;
    startIndex?: number;
}

/** Edits use Apple Music positions; `guard` rows must still match or the edit is refused. */
export type LocalPlaylistEdit = { guard: { pid: string; position: number }[]; id: string } & (
    | { before: null | number; from: number[]; op: 'move' }
    | { before: null | number; op: 'insert'; paths: string[] }
    | { op: 'remove'; positions: number[] }
);

/** An entry of an Apple Music playlist that is one of the local library's files. */
export interface LocalPlaylistEntry {
    /** Apple Music track id, used to check the playlist hasn't changed before an edit. */
    pid: string;
    /** 1-based position in the Apple Music playlist (streaming tracks count too). */
    position: number;
    track: LocalTrackRow;
}

/** An Apple Music playlist folder (imported playlists can go into one). */
export interface LocalPlaylistFolder {
    id: string;
    /** Parent folders and its name, e.g. "DJ / Imported". */
    path: string;
}

/** An Apple Music playlist (local playlists are the user's Apple Music playlists). */
export interface LocalPlaylistRow {
    /** Seconds. */
    duration: number;
    /** Name of the Apple Music folder it sits in, if any. */
    folder: null | string;
    /** Apple Music persistent ID. */
    id: string;
    name: string;
    /** Last play of any of its tracks in Apple Music (ms, 0 = never/unknown). */
    playedAt: number;
    smart: boolean;
    /** All entries, including streaming-only Apple Music tracks TWABBY can't play. */
    trackCount: number;
    /** When TWABBY last saw it change (ms, 0 = unknown): Music keeps no such date. */
    updatedAt: number;
}

export type LocalSortOrder = 'ASC' | 'DESC';

/** A saved part of the local library: files under its folders that match its filter. */
export interface LocalSubset {
    filter: LocalFilter;
    /** Empty = every local folder. */
    folders: string[];
    id: string;
    name: string;
}

export interface LocalTrackRow {
    added_at: number;
    album: null | string;
    album_artist: null | string;
    album_id: string;
    artist: null | string;
    bitrate: null | number;
    bpm: null | number;
    codec: null | string;
    comment: null | string;
    disc_no: null | number;
    duration: null | number;
    /** JSON array of strings. */
    genres: string;
    id: string;
    musical_key: null | string;
    /** JSON array of rekordbox-style "Category:Value" strings (MYTAG). */
    my_tags: string;
    path: string;
    sample_rate: null | number;
    size: number;
    title: null | string;
    track_no: null | number;
    year: null | number;
}
