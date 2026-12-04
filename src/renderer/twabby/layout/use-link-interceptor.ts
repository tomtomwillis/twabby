import { MouseEvent, useCallback } from 'react';
import { matchPath } from 'react-router';

import { api } from '/@/renderer/api';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId } from '/@/renderer/store';
import { usePlayerSong } from '/@/renderer/store/player.store';
import { TWABBY_ALL_SERVER_ID } from '/@/renderer/twabby/all/all-controller';
import { useLibraryServerId } from '/@/renderer/twabby/local/use-local-library';
import { useRevealAlbumStore, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';

/**
 * Filter the album grid by an artist, in the filter panel of the library that has them (local
 * artist ids are "local-artist:<name>"). In All, by name, with the Navidrome id when there is one.
 */
const showArtist = (artistId: string, label: string) => {
    const store = useTwabbyStore.getState();
    const localName = artistId.startsWith('local-artist:')
        ? artistId.slice('local-artist:'.length)
        : null;
    if (store.library === 'all') {
        store.setAllAlbumFilter({
            artists: [localName ?? label],
            remoteArtistIds: localName ? undefined : [artistId],
        });
    } else if (localName) {
        store.setLibrary('local');
        store.setLocalFilter({ artists: [localName] });
    } else {
        store.setLibrary('remote');
        store.setRemoteAlbumFilter({ artistIds: [artistId] });
    }
    store.setMode('albums');
};

const ARTIST_ROUTES = [AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL, AppRoute.LIBRARY_ARTISTS_DETAIL];

/**
 * Feishin components (album cards, the now-playing title, ...) contain links to Feishin's own
 * pages. Inside the TWABBY shell we keep the user here instead:
 * - album link  -> show that album in Album mode
 * - artist link -> filter the album grid by that artist
 * - any other in-app link -> ignored
 * Runs in the capture phase so React Router's <Link> sees `defaultPrevented` and doesn't navigate.
 */
export const useLinkInterceptor = () => {
    // Album ids belong to a library: bottom-bar links -> the playing track's library,
    // everything else -> the library selected in the dropdown.
    const libraryServerId = useLibraryServerId();
    const remoteServerId = useCurrentServerId();
    const playingServerId = usePlayerSong()?._serverId;

    return useCallback(
        (e: MouseEvent<HTMLElement>) => {
            const anchor = (e.target as HTMLElement).closest('a');
            const href = anchor?.getAttribute('href');
            if (!anchor || !href?.startsWith('#/') || anchor.target === '_blank') return;

            e.preventDefault();
            const path = href.slice(1).split('?')[0];

            const album = matchPath(AppRoute.LIBRARY_ALBUMS_DETAIL, path);
            if (album?.params.albumId) {
                // One update, so it is one Back/Forward step.
                const albumId = album.params.albumId;
                const serverId =
                    (anchor.closest('#player-bar') && playingServerId) || libraryServerId;
                const fromPlayer = Boolean(anchor.closest('#player-bar'));
                const show = (id: string) => {
                    const ref = { id: albumId, serverId: id };
                    const { library } = useTwabbyStore.getState();
                    // The playing album may be in the other library: switch to it (All has both).
                    const albumLibrary = id === TWABBY_LOCAL_SERVER_ID ? 'local' : 'remote';
                    useTwabbyStore.setState({
                        mode: 'albums',
                        selectedAlbum: ref,
                        ...(fromPlayer && library !== 'all' && library !== albumLibrary
                            ? { library: albumLibrary, subsetId: null }
                            : {}),
                    });
                    // ...and scroll the album grid to it.
                    useRevealAlbumStore.getState().reveal(ref);
                };
                if (serverId !== TWABBY_ALL_SERVER_ID) {
                    show(serverId);
                    return;
                }
                // All: the album is local if the local library knows it, otherwise Navidrome's.
                api.controller
                    .getAlbumDetail({
                        apiClientProps: { serverId: TWABBY_LOCAL_SERVER_ID },
                        query: { id: albumId },
                    })
                    .then((found) => show(found ? TWABBY_LOCAL_SERVER_ID : remoteServerId))
                    .catch(() => show(remoteServerId));
                return;
            }

            for (const route of ARTIST_ROUTES) {
                const match = matchPath(route, path);
                const artistId = match?.params.albumArtistId ?? match?.params.artistId;
                if (artistId) {
                    showArtist(artistId, anchor.textContent?.trim() ?? '');
                    return;
                }
            }
        },
        [libraryServerId, playingServerId, remoteServerId],
    );
};
