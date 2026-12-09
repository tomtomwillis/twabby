import type {
    LocalAlbumRow,
    LocalFacets,
    LocalImportProgress,
    LocalImportResult,
    LocalImportTrack,
    LocalLibraryStatus,
    LocalListQuery,
    LocalPlaylistEdit,
    LocalPlaylistEntry,
    LocalPlaylistFolder,
    LocalPlaylistRow,
    LocalTrackRow,
} from '/@/shared/types/twabby-local';

import { ipcRenderer } from 'electron';

type Page<T> = { items: T[]; total: number };

export const twabbyLocal = {
    addFolder: (): Promise<LocalLibraryStatus> => ipcRenderer.invoke('twabby-local-add-folder'),
    album: (id: string): Promise<null | { album: LocalAlbumRow; tracks: LocalTrackRow[] }> =>
        ipcRenderer.invoke('twabby-local-album', id),
    albums: (q: LocalListQuery): Promise<Page<LocalAlbumRow>> =>
        ipcRenderer.invoke('twabby-local-albums', q),
    createPlaylist: (name: string, description?: string): Promise<string> =>
        ipcRenderer.invoke('twabby-local-playlist-create', name, description),
    deletePlaylist: (id: string): Promise<boolean> =>
        ipcRenderer.invoke('twabby-local-playlist-delete', id),
    editPlaylist: (edit: LocalPlaylistEdit): Promise<{ imported: number }> =>
        ipcRenderer.invoke('twabby-local-playlist-edit', edit),
    facets: (): Promise<LocalFacets> => ipcRenderer.invoke('twabby-local-facets'),
    /**
     * Download server tracks into the local library and, given a name (or `into`), make an
     * Apple Music playlist of them.
     */
    /** How many of these server tracks the local library already has. */
    importCheck: (job: { root?: string; tracks: LocalImportTrack[] }): Promise<{ local: number }> =>
        ipcRenderer.invoke('twabby-local-import-check', job),
    importPlaylist: (job: {
        description?: string;
        folder?: null | string;
        into?: string;
        name?: string;
        root?: string;
        tracks: LocalImportTrack[];
    }): Promise<LocalImportResult> => ipcRenderer.invoke('twabby-local-import-playlist', job),
    onImportProgress: (cb: (p: LocalImportProgress) => void) => {
        const listener = (_e: unknown, p: LocalImportProgress) => cb(p);
        ipcRenderer.on('twabby-local-import-progress', listener);
        return () => {
            ipcRenderer.removeListener('twabby-local-import-progress', listener);
        };
    },
    pickFolders: (): Promise<string[]> => ipcRenderer.invoke('twabby-local-pick-folders'),
    playlist: (id: string): Promise<{ entries: LocalPlaylistEntry[]; total: number }> =>
        ipcRenderer.invoke('twabby-local-playlist', id),
    /** Apple Music playlist folders. */
    playlistFolders: (): Promise<LocalPlaylistFolder[]> =>
        ipcRenderer.invoke('twabby-local-playlist-folders'),
    playlists: (fresh?: boolean): Promise<LocalPlaylistRow[]> =>
        ipcRenderer.invoke('twabby-local-playlists', fresh),
    /** For each track id, the ids of the Apple Music playlists holding it. */
    playlistsOf: (trackIds: string[]): Promise<Record<string, string[]>> =>
        ipcRenderer.invoke('twabby-local-playlists-of', trackIds),
    removeFolder: (folder: string): Promise<LocalLibraryStatus> =>
        ipcRenderer.invoke('twabby-local-remove-folder', folder),
    renamePlaylist: (id: string, name: string): Promise<boolean> =>
        ipcRenderer.invoke('twabby-local-playlist-rename', id, name),
    rescan: (): Promise<LocalLibraryStatus> => ipcRenderer.invoke('twabby-local-rescan'),
    status: (): Promise<LocalLibraryStatus> => ipcRenderer.invoke('twabby-local-status'),
    tracks: (q: LocalListQuery): Promise<Page<LocalTrackRow>> =>
        ipcRenderer.invoke('twabby-local-tracks', q),
    tracksByIds: (ids: string[]): Promise<LocalTrackRow[]> =>
        ipcRenderer.invoke('twabby-local-tracks-by-ids', ids),
};
