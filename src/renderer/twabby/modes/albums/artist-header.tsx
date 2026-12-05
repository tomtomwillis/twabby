import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import formatDuration from 'format-duration';
import { useLayoutEffect, useRef, useState } from 'react';

import styles from './albums.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { albumQueries } from '/@/renderer/features/albums/api/album-api';
import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { useCurrentServerId, useListSettings } from '/@/renderer/store';
import { useAlbumListQuery } from '/@/renderer/twabby/filters/use-list-query';
import { useLibraryServerId } from '/@/renderer/twabby/local/use-local-library';
import { useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { sanitize } from '/@/renderer/utils/sanitize';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { Text } from '/@/shared/components/text/text';
import { LibraryItem } from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

/**
 * The artist the album grid is filtered to, when it is filtered to exactly one (an artist link,
 * or one artist picked in the filter panel). `remoteId` is the Navidrome id, when there is one.
 */
const useFilteredArtist = () =>
    useTwabbyStore(
        (s) => {
            if (s.library === 'remote') {
                const ids = s.remoteAlbumFilter.artistIds;
                return ids?.length === 1 ? { name: null, remoteId: ids[0] } : null;
            }
            if (s.library === 'local') {
                const names = s.localFilter.artists;
                return names?.length === 1 ? { name: names[0], remoteId: null } : null;
            }
            const names = s.allAlbumFilter.artists;
            return names?.length === 1
                ? { name: names[0], remoteId: s.allAlbumFilter.remoteArtistIds?.[0] ?? null }
                : null;
        },
        (a, b) => a?.name === b?.name && a?.remoteId === b?.remoteId,
    );

/** Back: drop the artist filter (other filters stay). */
const clearArtist = () => {
    const store = useTwabbyStore.getState();
    if (store.library === 'remote') store.setRemoteAlbumFilter({ artistIds: undefined });
    else if (store.library === 'local') store.setLocalFilter({ artists: undefined });
    else store.setAllAlbumFilter({ artists: undefined, remoteArtistIds: undefined });
};

/** Header above the album grid while it shows one artist's albums (like the playlist header). */
export const ArtistHeader = () => {
    const artist = useFilteredArtist();
    if (!artist) return null;
    return <ArtistHeaderContent name={artist.name} remoteId={artist.remoteId} />;
};

const ArtistHeaderContent = ({
    name,
    remoteId,
}: {
    name: null | string;
    remoteId: null | string;
}) => {
    const remoteServerId = useCurrentServerId();
    const serverId = useLibraryServerId();
    const listQuery = useAlbumListQuery();
    const { itemsPerPage } = useListSettings(ItemListKey.ALBUM);

    // Local artists have no detail or image: Navidrome's are fetched as in Feishin's artist page.
    const { data: detail } = useQuery({
        ...artistsQueries.albumArtistDetail({
            query: { id: remoteId ?? '' },
            serverId: remoteServerId,
        }),
        enabled: Boolean(remoteId && remoteServerId),
    });
    const { data: info } = useQuery({
        ...artistsQueries.albumArtistInfo({
            query: { id: remoteId ?? '', limit: 10 },
            serverId: remoteServerId,
        }),
        enabled: Boolean(remoteId && remoteServerId),
    });
    // Same query as the grid's count, so it comes from the cache.
    const { data: shown } = useQuery(
        albumQueries.listCount({ query: { ...listQuery, limit: itemsPerPage }, serverId }),
    );

    const biography = info?.biography || detail?.biography;
    const albumCount = detail?.albumCount ?? shown;
    const facts = [
        albumCount != null ? `${albumCount} album${albumCount === 1 ? '' : 's'}` : null,
        detail?.songCount ? `${detail.songCount} tracks` : null,
        detail?.duration ? formatDuration(detail.duration) : null,
        detail?.genres?.length
            ? detail.genres
                  .slice(0, 4)
                  .map((g) => g.name)
                  .join(', ')
            : null,
    ].filter(Boolean);

    return (
        <header className={styles.artistHeader}>
            <Button
                className={styles.artistBack}
                leftSection={<Icon icon="arrowLeft" />}
                onClick={clearArtist}
                size="compact-sm"
                variant="subtle"
            >
                Back
            </Button>
            <div className={styles.artistHeaderBody}>
                <div className={styles.artistImage}>
                    <ItemImage
                        id={detail?.imageId}
                        itemType={LibraryItem.ALBUM_ARTIST}
                        serverId={remoteServerId}
                        src={detail?.imageUrl}
                    />
                </div>
                <div className={styles.artistHeaderText}>
                    <Text isMuted size="xs" tt="uppercase">
                        Artist
                    </Text>
                    <Text fw={700} lineClamp={2} size="xl">
                        {detail?.name ?? name ?? ''}
                    </Text>
                    {facts.length > 0 && (
                        <Text isMuted size="xs">
                            {facts.join(' · ')}
                        </Text>
                    )}
                    {biography && <Biography html={biography} key={biography} />}
                </div>
            </div>
        </header>
    );
};

/** The biography, clamped to three lines, with More/Less when it is longer than that. */
const Biography = ({ html }: { html: string }) => {
    const ref = useRef<HTMLDivElement>(null);
    const [expanded, setExpanded] = useState(false);
    const [overflows, setOverflows] = useState(false);

    // Measured while clamped (and again when the header is resized).
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el || expanded) return;
        const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, [expanded]);

    return (
        <div className={styles.artistBioWrap}>
            <div
                className={clsx(styles.artistBio, { [styles.artistBioClamped]: !expanded })}
                dangerouslySetInnerHTML={{ __html: sanitize(html) }}
                ref={ref}
            />
            {(overflows || expanded) && (
                <Button
                    className={styles.artistBioToggle}
                    onClick={() => setExpanded((e) => !e)}
                    size="compact-xs"
                    variant="subtle"
                >
                    {expanded ? 'Less' : 'More'}
                </Button>
            )}
        </div>
    );
};
