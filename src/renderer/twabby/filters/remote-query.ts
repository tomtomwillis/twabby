import type { RemoteFilter } from '/@/renderer/twabby/store/twabby.store';

/** A Navidrome album/song query part built from TWABBY's remote filter. */
export type RemoteQuery = Omit<RemoteFilter, 'bitrate' | 'format' | 'recentlyAdded' | 'tags'> & {
    _custom?: Record<string, unknown>;
};

/** Navidrome filters that have no field in Feishin's queries go through `_custom` as-is. */
export const remoteQuery = ({
    bitrate,
    format,
    recentlyAdded,
    tags,
    ...filter
}: RemoteFilter): RemoteQuery => {
    // suffix and bit_rate are plain media_file columns, filtered as "starts with" one value.
    const custom = {
        ...tags,
        ...(recentlyAdded ? { recently_added: true } : {}),
        ...(format ? { suffix: format } : {}),
        ...(bitrate ? { bit_rate: bitrate } : {}),
    };
    return Object.keys(custom).length ? { ...filter, _custom: custom } : filter;
};

/** Track queries: compilation and recently added/played are album-only filters. */
export const remoteTrackQuery = (filter: RemoteFilter): RemoteQuery => {
    const { artistIds, bitrate, favorite, format, genreIds, hasRating, maxYear, minYear, tags } =
        filter;
    return remoteQuery({
        artistIds,
        bitrate,
        favorite,
        format,
        genreIds,
        hasRating,
        maxYear,
        minYear,
        tags,
    });
};
