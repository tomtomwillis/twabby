import { useQuery } from '@tanstack/react-query';
import { ReactNode } from 'react';

import styles from './playlists.module.css';

import { Placeholder } from '/@/renderer/twabby/components/panel';
import {
    openImportPlaylist,
    toImportTracks,
    useImportedCopy,
    useImportPlaylistFolder,
    useImportRoot,
} from '/@/renderer/twabby/modes/playlists/import-playlist';
import { ItemRef, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { Progress } from '/@/shared/components/progress/progress';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';
import { Playlist, Song } from '/@/shared/types/domain-types';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';

const when = (ms: number) =>
    new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Playlist mode > Import: where a Navidrome playlist would be imported to, when it last was,
 * and how much of it is already in the local library.
 */
export const ImportTab = ({
    playlist,
    playlistRef,
    songs,
}: {
    playlist?: Playlist;
    playlistRef: ItemRef | null;
    songs?: Song[];
}) => {
    const root = useImportRoot();
    const folder = useImportPlaylistFolder();
    const hasFolderSetting = useTwabbyStore((s) => Boolean(s.importPlaylistFolder));
    const { copy, importedAt } = useImportedCopy(playlistRef, playlist);
    const isRemote = Boolean(playlistRef && playlistRef.serverId !== TWABBY_LOCAL_SERVER_ID);

    const { data: check, isFetching } = useQuery({
        enabled: isRemote && Boolean(songs?.length),
        queryFn: () =>
            window.api.twabbyLocal.importCheck({ root, tracks: toImportTracks(songs ?? []) }),
        queryKey: [
            'twabby',
            'import-check',
            playlistRef?.serverId,
            playlistRef?.id,
            root,
            songs?.map((s) => s.id).join(','),
        ],
        staleTime: 30_000,
    });

    if (!playlistRef) return <Placeholder>Choose a playlist to import it</Placeholder>;
    if (!isRemote) {
        return <Placeholder>Apple Music playlists are already in the local library</Placeholder>;
    }
    if (!playlist || !songs) return <Spinner container />;

    const total = songs.length;
    const local = check?.local ?? 0;
    const rows: [string, ReactNode][] = [
        ['Status', copy ? `Imported as "${copy.name}" (Apple Music)` : 'Not imported yet'],
        [
            'Last imported',
            importedAt ? when(importedAt) : copy ? 'Before TWABBY kept dates' : 'Never',
        ],
        [
            'Playlist goes to',
            copy
                ? `"${copy.name}": new tracks are added at its end`
                : hasFolderSetting
                  ? folder
                      ? `A new Apple Music playlist in the folder "${folder.path}"`
                      : 'A new Apple Music playlist (checking the folder…)'
                  : 'A new Apple Music playlist at the top level',
        ],
        [
            'Files go to',
            root ? `${root}/Artist/Album` : 'No local folder yet (Settings → Libraries)',
        ],
        [
            'Already local',
            isFetching && !check ? (
                'Checking…'
            ) : (
                <>
                    {local} of {total} tracks
                    {total > 0 && (
                        <Progress mt={4} size="sm" value={(local / Math.max(1, total)) * 100} />
                    )}
                </>
            ),
        ],
        ['To download', isFetching && !check ? '…' : `${Math.max(0, total - local)} tracks`],
    ];

    return (
        <div className={styles.importTab}>
            <dl>
                {rows.map(([label, value]) => (
                    <div className={styles.importRow} key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>
            <Text isMuted size="xs">
                A track counts as local when the library has one with the same title, artist and
                length, or when its file was downloaded before.
            </Text>
            <Button
                disabled={!root || !total}
                leftSection={<Icon icon={copy ? 'refresh' : 'download'} />}
                onClick={() => openImportPlaylist(playlist, songs, copy)}
                size="compact-sm"
                variant="filled"
            >
                {copy ? `Update "${copy.name}"` : 'Import to the local library'}
            </Button>
        </div>
    );
};
