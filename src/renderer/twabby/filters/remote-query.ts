import type { RemoteFilter } from '/@/renderer/twabby/store/twabby.store';

/** A Navidrome album/song query part built from TWABBY's remote filter. */
export type RemoteQuery = Omit<RemoteFilter, 'recentlyAdded' | 'tags'> & {
    _custom?: Record<string, unknown>;
};

/** Navidrome filters that have no field in Feishin's queries go through `_custom` as-is. */
export const remoteQuery = ({ recentlyAdded, tags, ...filter }: RemoteFilter): RemoteQuery => {
    const custom = { ...tags, ...(recentlyAdded ? { recently_added: true } : {}) };
    return Object.keys(custom).length ? { ...filter, _custom: custom } : filter;
};

/** Track queries: compilation and recently added/played are album-only filters. */
export const remoteTrackQuery = (filter: RemoteFilter): RemoteQuery => {
    const { artistIds, favorite, genreIds, hasRating, maxYear, minYear, tags } = filter;
    return remoteQuery({ artistIds, favorite, genreIds, hasRating, maxYear, minYear, tags });
};
