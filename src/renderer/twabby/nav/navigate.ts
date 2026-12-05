/**
 * Jumps between TWABBY's modes from a piece of metadata: an artist or album opens Album mode,
 * a genre, year, BPM or key filters Track mode.
 */
import { sharedQueries } from '/@/renderer/features/shared/api/shared-api';
import { queryClient } from '/@/renderer/lib/react-query';
import { useAuthStore } from '/@/renderer/store';
import {
    useAlbumTrackSelectionStore,
    useRevealAlbumStore,
    useTwabbyStore,
} from '/@/renderer/twabby/store/twabby.store';
import { toast } from '/@/shared/components/toast/toast';
import { LibraryItem } from '/@/shared/types/domain-types';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';

/**
 * Filter the album grid by an artist, in the filter panel of the library that has them (local
 * artist ids are "local-artist:<name>"). In All, by name, with the Navidrome id when there is one.
 */
export const showArtist = (encodedId: string, label: string) => {
    const store = useTwabbyStore.getState();
    // Link paths are URL-encoded ("local-artist%3AName"); ids from metadata are not.
    let artistId = encodedId;
    try {
        artistId = decodeURIComponent(encodedId);
    } catch {
        // a plain id with a "%" in it
    }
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

/** Show an album in Album mode (switching to its library), optionally selecting one track. */
export const openAlbum = (albumId: string, serverId: string, songId?: string) => {
    const ref = { id: albumId, serverId };
    const { library } = useTwabbyStore.getState();
    const albumLibrary = serverId === TWABBY_LOCAL_SERVER_ID ? 'local' : 'remote';
    if (songId) useAlbumTrackSelectionStore.getState().select(songId);
    // One update, so it is one Back/Forward step.
    useTwabbyStore.setState({
        mode: 'albums',
        selectedAlbum: ref,
        ...(library !== 'all' && library !== albumLibrary
            ? { library: albumLibrary, subsetId: null }
            : {}),
    });
    useRevealAlbumStore.getState().reveal(ref);
};

/** One value to filter Track mode by. Genre ids are Navidrome's (local genres are names). */
export type TrackFacet =
    | { bitrate: number; kind: 'bitrate' }
    | { bpm: number; kind: 'bpm' }
    | { format: string; kind: 'format' }
    | { id: string; kind: 'genre'; name: string }
    | { key: string; kind: 'key' }
    | { kind: 'year'; year: number };

/** Can this library filter tracks by the facet? (Navidrome has no BPM or key filter.) */
export const canFilterTracks = (facet: TrackFacet['kind'], serverId: string) =>
    serverId === TWABBY_LOCAL_SERVER_ID ||
    useTwabbyStore.getState().library === 'all' ||
    facet === 'genre' ||
    facet === 'year' ||
    facet === 'format' ||
    facet === 'bitrate';

/** Open Track mode filtered to just this value (its other filters are cleared). */
export const filterTracks = (facet: TrackFacet, serverId: string) => {
    const store = useTwabbyStore.getState();
    const isLocal = serverId === TWABBY_LOCAL_SERVER_ID;

    if (store.library === 'all') {
        store.setAllTrackFilter(null);
        store.setAllTrackFilter(
            facet.kind === 'genre'
                ? isLocal
                    ? { genres: [facet.name] }
                    : { genres: [facet.name], remoteGenreIds: [facet.id] }
                : facet.kind === 'year'
                  ? { year: facet.year }
                  : facet.kind === 'bpm'
                    ? { maxBpm: facet.bpm, minBpm: facet.bpm }
                    : facet.kind === 'format'
                      ? { format: facet.format }
                      : facet.kind === 'bitrate'
                        ? { bitrate: facet.bitrate }
                        : { keys: [facet.key] },
        );
    } else if (isLocal) {
        if (store.library !== 'local') store.setLibrary('local');
        store.setLocalTrackFilter(null);
        store.setLocalTrackFilter(
            facet.kind === 'genre'
                ? { genres: [facet.name] }
                : facet.kind === 'year'
                  ? { maxYear: facet.year, minYear: facet.year }
                  : facet.kind === 'bpm'
                    ? { maxBpm: facet.bpm, minBpm: facet.bpm }
                    : facet.kind === 'format'
                      ? { formats: [facet.format] }
                      : facet.kind === 'bitrate'
                        ? { bitrates: [facet.bitrate] }
                        : { keys: [facet.key] },
        );
    } else {
        if (facet.kind === 'bpm' || facet.kind === 'key') return;
        if (store.library !== 'remote') store.setLibrary('remote');
        store.setRemoteTrackFilter(null);
        store.setRemoteTrackFilter(
            facet.kind === 'genre'
                ? { genreIds: [facet.id] }
                : facet.kind === 'format'
                  ? { format: facet.format }
                  : facet.kind === 'bitrate'
                    ? { bitrate: facet.bitrate }
                    : { maxYear: facet.year, minYear: facet.year },
        );
    }
    store.setMode('tracks');
};

/**
 * Navidrome tags shown in the metadata panels, and where a click goes: tags of the release
 * (label, type, country, media, status) filter Album mode, tags of the recording filter Track
 * mode. Names are Navidrome's tag names.
 */
export const NAVIDROME_TAGS: { label: string; name: string; view: 'album' | 'track' }[] = [
    { label: 'Label', name: 'recordlabel', view: 'album' },
    { label: 'Release type', name: 'releasetype', view: 'album' },
    { label: 'Country', name: 'releasecountry', view: 'album' },
    { label: 'Media', name: 'media', view: 'album' },
    { label: 'Release status', name: 'releasestatus', view: 'album' },
    { label: 'Language', name: 'language', view: 'track' },
    { label: 'Mood', name: 'mood', view: 'track' },
    { label: 'Grouping', name: 'grouping', view: 'track' },
];

/**
 * Filter Album or Track mode (Navidrome) by one tag value, alone. Navidrome filters tags by id,
 * so the value is looked up in its tag list first. All has no tag filters, so this switches to
 * Remote.
 */
export const filterByTag = async (name: string, value: string, view: 'album' | 'track') => {
    const serverId = useAuthStore.getState().currentServer?.id;
    if (!serverId) return;
    const label = NAVIDROME_TAGS.find((t) => t.name === name)?.label ?? name;
    try {
        const list = await queryClient.fetchQuery(
            sharedQueries.tagList({
                query: { type: view === 'album' ? LibraryItem.ALBUM : LibraryItem.SONG },
                serverId,
            }),
        );
        const option = list?.tags
            ?.find((t) => t.name === name)
            ?.options.find((o) => o.name.toLowerCase() === value.toLowerCase());
        if (!option) throw new Error('not in the tag list');
        const store = useTwabbyStore.getState();
        if (store.library !== 'remote') store.setLibrary('remote');
        if (view === 'album') {
            store.setRemoteAlbumFilter(null);
            store.setRemoteAlbumFilter({ tags: { [name]: [option.id] } });
            store.setMode('albums');
        } else {
            store.setRemoteTrackFilter(null);
            store.setRemoteTrackFilter({ tags: { [name]: [option.id] } });
            store.setMode('tracks');
        }
    } catch {
        toast.info({ message: `Navidrome can't filter by ${label} "${value}".` });
    }
};
