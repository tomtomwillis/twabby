import { MouseEvent, useCallback } from 'react';
import { matchPath } from 'react-router';

import { api } from '/@/renderer/api';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId } from '/@/renderer/store';
import { usePlayerSong } from '/@/renderer/store/player.store';
import { TWABBY_ALL_SERVER_ID } from '/@/renderer/twabby/all/all-controller';
import { useLibraryServerId } from '/@/renderer/twabby/local/use-local-library';
import { showArtist } from '/@/renderer/twabby/nav/navigate';
import {
    useAlbumTrackSelectionStore,
    useRevealAlbumStore,
    useTwabbyStore,
} from '/@/renderer/twabby/store/twabby.store';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';

const ARTIST_ROUTES = [AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL, AppRoute.LIBRARY_ARTISTS_DETAIL];

/**
 * Feishin components (album cards, the now-playing title, ...) contain links to Feishin's own
 * pages. Inside the TWABBY shell we keep the user here instead:
 * - album link  -> show that album in Album mode
 * - the playbar's track title -> show its album and select the track in the Tracks panel
 * - artist link -> filter the album grid by that artist
 * - any other in-app link -> ignored
 * Runs in the capture phase so React Router's <Link> sees `defaultPrevented` and doesn't navigate.
 */
export const useLinkInterceptor = () => {
    // Album ids belong to a library: bottom-bar links -> the playing track's library,
    // everything else -> the library selected in the dropdown.
    const libraryServerId = useLibraryServerId();
    const remoteServerId = useCurrentServerId();
    const playingSong = usePlayerSong();
    const playingServerId = playingSong?._serverId;

    return useCallback(
        (e: MouseEvent<HTMLElement>) => {
            const anchor = (e.target as HTMLElement).closest('a');
            const href = anchor?.getAttribute('href');
            if (!anchor || !href?.startsWith('#/') || anchor.target === '_blank') return;

            e.preventDefault();
            const path = href.slice(1).split('?')[0];

            // The playbar's title links to Feishin's Now Playing page: open the album instead.
            const isPlayingTitle =
                Boolean(anchor.closest('#player-bar')) &&
                Boolean(matchPath(AppRoute.NOW_PLAYING, path)) &&
                Boolean(playingSong?.albumId);
            if (isPlayingTitle) useAlbumTrackSelectionStore.getState().select(playingSong!.id);

            const album = isPlayingTitle
                ? { params: { albumId: playingSong!.albumId } }
                : matchPath(AppRoute.LIBRARY_ALBUMS_DETAIL, path);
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
        [libraryServerId, playingServerId, playingSong, remoteServerId],
    );
};
