import type { Song } from '/@/shared/types/domain-types';
import type { LocalFilter, LocalSubset } from '/@/shared/types/twabby-local';

import { persist } from 'zustand/middleware';
import { createWithEqualityFn } from 'zustand/traditional';

/**
 * Filters for the "All" library. Genre and Artist match by name in both libraries; Favourited
 * and Rated exist only on Navidrome, and My Tags, BPM and Key only on local files, so using one
 * of those leaves the other library out.
 */
export interface AllFilter {
    artists?: string[];
    /** One bitrate (kbps): Navidrome filters by one value. */
    bitrate?: number;
    favorite?: boolean;
    /** One file type (lower-case extension). */
    format?: string;
    genres?: string[];
    hasRating?: boolean;
    /** Library toggles: leave Navidrome or local files out. */
    hideLocal?: boolean;
    hideRemote?: boolean;
    keys?: string[];
    maxBpm?: number;
    minBpm?: number;
    myTags?: string[];
    /** Navidrome ids for the chosen artist names (worked out when they are picked). */
    remoteArtistIds?: string[];
    /** Navidrome ids for the chosen genre names. */
    remoteGenreIds?: string[];
    year?: number;
}
export interface ItemRef {
    id: string;
    serverId: string;
}

export interface PlaylistSort {
    by: 'changed' | 'duration' | 'name' | 'owner' | 'played' | 'tracks';
    order: 'asc' | 'desc';
}

/** Navidrome filters (field names match Feishin's album/song list queries). */
export interface RemoteFilter {
    artistIds?: string[];
    /** Tracks only: one bitrate (kbps), Navidrome's `bit_rate` field. */
    bitrate?: number;
    compilation?: boolean;
    favorite?: boolean;
    /** Tracks only: one file type, Navidrome's `suffix` field. */
    format?: string;
    genreIds?: string[];
    hasRating?: boolean;
    isRecentlyPlayed?: boolean;
    maxYear?: number;
    minYear?: number;
    /** Albums only: Navidrome's "recently added" window. */
    recentlyAdded?: boolean;
    /** Navidrome tag filters: tag name (e.g. "recordlabel") to tag value ids. */
    tags?: Record<string, string[]>;
}

/** Which library TWABBY opens with: the one used last, or always the same one. */
export type StartupLibrary = 'last' | TwabbyLibrary;

/** YabbyVille sticker filters for Album mode (remote albums only). */
export interface StickerFilter {
    hasStickers: boolean;
    memberIds: string[];
}

export type TwabbyLibrary = 'all' | 'local' | 'remote';

export type TwabbyMode = 'albums' | 'playlists' | 'tracks';

interface TwabbyState {
    allAlbumFilter: AllFilter;
    allTrackFilter: AllFilter;
    deleteSubset: (id: string) => void;
    /** Navidrome playlist ("serverId:id") -> the Apple Music playlist imported from it. */
    importedPlaylists: Record<string, string>;
    /** When each Navidrome playlist ("serverId:id") was last imported or updated (ms). */
    importedPlaylistsAt: Record<string, number>;
    /** Where imported (downloaded) tracks go: one of the local folders; null = the first. */
    importFolder: null | string;
    /** The Apple Music folder (persistent ID) imported playlists are made in; null = top level. */
    importPlaylistFolder: null | string;
    /** Left column width in px, set by dragging its edge; null = the default. */
    leftWidth: null | number;
    library: TwabbyLibrary;
    linkImportedPlaylist: (remoteKey: string, localId: string) => void;
    /** Album-mode filters for the local library (genre, key, My Tags, year, BPM). */
    localFilter: LocalFilter;
    /** The local library's display name. */
    localName: string;
    /** Track-mode filters for the local library. */
    localTrackFilter: LocalFilter;
    markPlaylistPlayed: (serverId: string, id: string) => void;
    mode: TwabbyMode;
    /** The centre's playlist editor: 'new' to make one, or the playlist being edited. */
    playlistEditor: 'new' | ItemRef | null;
    /** Navidrome playlist list: only this owner's playlists (owner id), or everyone. */
    playlistOwner: null | string;
    /** When TWABBY last played from each playlist (ms), keyed "<serverId>:<id>". */
    playlistPlayedAt: Record<string, number>;
    /** Playlist mode's list order. */
    playlistSort: PlaylistSort;
    remoteAlbumFilter: RemoteFilter;
    remoteTrackFilter: RemoteFilter;
    /** Right column width per mode (px); missing = the mode's default. */
    rightWidths: Partial<Record<TwabbyMode, number>>;
    saveSubset: (subset: LocalSubset) => void;
    selectedAlbum: ItemRef | null;
    selectedPlaylist: ItemRef | null;
    setAllAlbumFilter: (filter: AllFilter | null) => void;
    setAllTrackFilter: (filter: AllFilter | null) => void;
    /** Choose a library; for 'local', optionally one of its subsets. */
    setLeftWidth: (width: null | number) => void;
    setLibrary: (library: TwabbyLibrary, subsetId?: null | string) => void;
    /** Library preferences (Settings > Libraries). */
    setLibraryPrefs: (
        prefs: Partial<
            Pick<
                TwabbyState,
                'importFolder' | 'importPlaylistFolder' | 'localName' | 'startupLibrary'
            >
        >,
    ) => void;
    setLocalFilter: (filter: LocalFilter | null) => void;
    setLocalTrackFilter: (filter: LocalFilter | null) => void;
    setMode: (mode: TwabbyMode) => void;
    setPlaylistEditor: (editor: 'new' | ItemRef | null) => void;
    setPlaylistOwner: (owner: null | string) => void;
    setPlaylistSort: (sort: Partial<PlaylistSort>) => void;
    setRemoteAlbumFilter: (filter: null | RemoteFilter) => void;
    setRemoteTrackFilter: (filter: null | RemoteFilter) => void;
    setRightWidth: (mode: TwabbyMode, width: null | number) => void;
    setSelectedAlbum: (album: ItemRef | null) => void;
    setSelectedPlaylist: (playlist: ItemRef | null) => void;
    setStickerFilter: (filter: Partial<StickerFilter>) => void;
    startupLibrary: StartupLibrary;
    stickerFilter: StickerFilter;
    /** The local subset in use (when library is 'local'), or null for all local files. */
    subsetId: null | string;
    /** Saved local subsets: folder and filter rules over the local library. */
    subsets: LocalSubset[];
}

export const useTwabbyStore = createWithEqualityFn<TwabbyState>()(
    persist(
        (set) => ({
            allAlbumFilter: {},
            allTrackFilter: {},
            deleteSubset: (id) =>
                set((state) => ({
                    subsetId: state.subsetId === id ? null : state.subsetId,
                    subsets: state.subsets.filter((x) => x.id !== id),
                })),
            importedPlaylists: {},
            importedPlaylistsAt: {},
            importFolder: null,
            importPlaylistFolder: null,
            leftWidth: null,
            library: 'remote',
            linkImportedPlaylist: (remoteKey, localId) =>
                set((s) => ({
                    importedPlaylists: { ...s.importedPlaylists, [remoteKey]: localId },
                    importedPlaylistsAt: { ...s.importedPlaylistsAt, [remoteKey]: Date.now() },
                })),
            localFilter: {},
            localName: 'Local',
            localTrackFilter: {},
            markPlaylistPlayed: (serverId, id) =>
                set((state) => ({
                    playlistPlayedAt: {
                        ...state.playlistPlayedAt,
                        [`${serverId}:${id}`]: Date.now(),
                    },
                })),
            mode: 'albums',
            playlistEditor: null,
            playlistOwner: null,
            playlistPlayedAt: {},
            playlistSort: { by: 'name', order: 'asc' },
            remoteAlbumFilter: {},
            remoteTrackFilter: {},
            rightWidths: {},
            saveSubset: (subset) =>
                set((state) => ({
                    subsets: state.subsets.some((x) => x.id === subset.id)
                        ? state.subsets.map((x) => (x.id === subset.id ? subset : x))
                        : [...state.subsets, subset],
                })),
            selectedAlbum: null,
            selectedPlaylist: null,
            setAllAlbumFilter: (filter) =>
                set((state) => ({
                    allAlbumFilter: filter ? { ...state.allAlbumFilter, ...filter } : {},
                })),
            setAllTrackFilter: (filter) =>
                set((state) => ({
                    allTrackFilter: filter ? { ...state.allTrackFilter, ...filter } : {},
                })),
            setLeftWidth: (leftWidth) => set({ leftWidth }),
            setLibrary: (library, subsetId = null) =>
                set({ library, subsetId: library === 'local' ? subsetId : null }),
            setLibraryPrefs: (prefs) => set(prefs),
            setLocalFilter: (filter) =>
                set((state) => ({
                    localFilter: filter ? { ...state.localFilter, ...filter } : {},
                })),
            setLocalTrackFilter: (filter) =>
                set((state) => ({
                    localTrackFilter: filter ? { ...state.localTrackFilter, ...filter } : {},
                })),
            setMode: (mode) => set({ mode }),
            setPlaylistEditor: (playlistEditor) => set({ playlistEditor }),
            setPlaylistOwner: (playlistOwner) => set({ playlistOwner }),
            setPlaylistSort: (sort) =>
                set((state) => ({ playlistSort: { ...state.playlistSort, ...sort } })),
            setRemoteAlbumFilter: (filter) =>
                set((state) => ({
                    remoteAlbumFilter: filter ? { ...state.remoteAlbumFilter, ...filter } : {},
                })),
            setRemoteTrackFilter: (filter) =>
                set((state) => ({
                    remoteTrackFilter: filter ? { ...state.remoteTrackFilter, ...filter } : {},
                })),
            setRightWidth: (mode, width) =>
                set((s) => {
                    const rightWidths = { ...s.rightWidths };
                    if (width === null) delete rightWidths[mode];
                    else rightWidths[mode] = width;
                    return { rightWidths };
                }),
            setSelectedAlbum: (selectedAlbum) => set({ selectedAlbum }),
            setSelectedPlaylist: (selectedPlaylist) =>
                set({ playlistEditor: null, selectedPlaylist }),
            setStickerFilter: (filter) =>
                set((state) => ({ stickerFilter: { ...state.stickerFilter, ...filter } })),
            startupLibrary: 'last',
            stickerFilter: { hasStickers: false, memberIds: [] },
            subsetId: null,
            subsets: [],
        }),
        {
            name: 'twabby-shell',
            partialize: (state) => ({
                allAlbumFilter: state.allAlbumFilter,
                allTrackFilter: state.allTrackFilter,
                importedPlaylists: state.importedPlaylists,
                importedPlaylistsAt: state.importedPlaylistsAt,
                importFolder: state.importFolder,
                importPlaylistFolder: state.importPlaylistFolder,
                leftWidth: state.leftWidth,
                library: state.library,
                localFilter: state.localFilter,
                localName: state.localName,
                localTrackFilter: state.localTrackFilter,
                mode: state.mode,
                playlistOwner: state.playlistOwner,
                playlistPlayedAt: state.playlistPlayedAt,
                playlistSort: state.playlistSort,
                remoteAlbumFilter: state.remoteAlbumFilter,
                remoteTrackFilter: state.remoteTrackFilter,
                rightWidths: state.rightWidths,
                selectedAlbum: state.selectedAlbum,
                selectedPlaylist: state.selectedPlaylist,
                startupLibrary: state.startupLibrary,
                stickerFilter: state.stickerFilter,
                subsetId: state.subsetId,
                subsets: state.subsets,
            }),
            version: 1,
        },
    ),
);

export const useTwabbyMode = () => useTwabbyStore((s) => s.mode);
export const useTwabbyLibrary = () => useTwabbyStore((s) => s.library);

/** The active local subset, if one is chosen. */
export const useActiveSubset = () =>
    useTwabbyStore((s) =>
        s.library === 'local' && s.subsetId
            ? (s.subsets.find((x) => x.id === s.subsetId) ?? null)
            : null,
    );

/** True while the TWABBY shell is mounted. Lets Feishin code (e.g. the visualizer) know about it. */
export const useTwabbyShellStore = createWithEqualityFn<{ mounted: boolean }>()(() => ({
    mounted: false,
}));

/** Tracks selected in Track mode's table (not persisted). */
export const useTrackSelectionStore = createWithEqualityFn<{
    set: (songs: Song[]) => void;
    songs: Song[];
}>()((set) => ({
    set: (songs) => set({ songs }),
    songs: [],
}));

/** Rows selected in Playlist mode's track list (by position, as a playlist may repeat a track). */
export const usePlaylistSelectionStore = createWithEqualityFn<{
    anchor: null | number;
    indices: number[];
    playlist: null | string;
    set: (state: { anchor: null | number; indices: number[]; playlist: null | string }) => void;
}>()((set) => ({
    anchor: null,
    indices: [],
    playlist: null,
    set: (state) => set(state),
}));

/** An album to scroll to in Album mode's grid (e.g. after clicking the playing album). */
export const useRevealAlbumStore = createWithEqualityFn<{
    album: ItemRef | null;
    reveal: (album: ItemRef | null) => void;
}>()((set) => ({
    album: null,
    reveal: (album) => set({ album }),
}));

/** The track selected in Album mode's Tracks panel (a click there, or the playbar's title). */
export const useAlbumTrackSelectionStore = createWithEqualityFn<{
    select: (songId: null | string) => void;
    songId: null | string;
}>()((set) => ({
    select: (songId) => set({ songId }),
    songId: null,
}));

/** Album mode's right panel tab. Playing an album shows its Tracks. */
export const useAlbumPanelTabStore = createWithEqualityFn<{
    setTab: (tab: 'Metadata' | 'Tracks') => void;
    tab: 'Metadata' | 'Tracks';
}>()((set) => ({
    setTab: (tab) => set({ tab }),
    tab: 'Tracks',
}));
