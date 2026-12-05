import { closeAllModals, openModal } from '@mantine/modals';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { api } from '/@/renderer/api';
import { LOCAL_STATUS_KEY, useLocalStatus } from '/@/renderer/twabby/local/use-local-library';
import { useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Progress } from '/@/shared/components/progress/progress';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { Album, Playlist, Song } from '/@/shared/types/domain-types';
import {
    LocalImportProgress,
    LocalImportResult,
    TWABBY_LOCAL_SERVER_ID,
} from '/@/shared/types/twabby-local';

const PHASE = {
    download: 'Downloading',
    playlist: 'Making the Apple Music playlist',
    scan: 'Adding the files to the local library',
};

/**
 * Copy a server playlist or album into the local library: tracks you already have locally are
 * reused, the rest are downloaded (original files) into your music folder. For a playlist, an
 * Apple Music playlist with the same tracks is then made.
 */
const ImportPlaylist = ({
    album,
    into,
    playlist,
    songs,
}: {
    /** Import an album instead of a playlist: files only, no Apple Music playlist. */
    album?: Album;
    /** The Apple Music playlist made from it before: add only what it lacks. */
    into?: Playlist;
    playlist?: Playlist;
    songs: Song[];
}) => {
    const queryClient = useQueryClient();
    const { data: status } = useLocalStatus();
    const sourceName = album?.name ?? playlist?.name ?? '';
    const [name, setName] = useState(sourceName);
    const [progress, setProgress] = useState<LocalImportProgress | null>(null);
    const [result, setResult] = useState<LocalImportResult | null>(null);
    const importFolder = useTwabbyStore((s) => s.importFolder);
    const root =
        importFolder && status?.folders.includes(importFolder) ? importFolder : status?.folders[0];

    useEffect(() => window.api.twabbyLocal.onImportProgress(setProgress), []);

    const start = async () => {
        setProgress({ done: 0, phase: 'download', total: songs.length });
        try {
            const tracks = songs.map((s) => ({
                album: s.album ?? '',
                artist: s.albumArtistName || s.artistName || '',
                duration: s.duration ? s.duration / 1000 : 0,
                file: s.path?.split('/').pop() ?? '',
                title: s.name,
                url: api.controller.getDownloadUrl({
                    apiClientProps: { serverId: s._serverId },
                    query: { id: s.id },
                }),
            }));
            const res = await window.api.twabbyLocal.importPlaylist(
                playlist
                    ? {
                          description: playlist.description ?? undefined,
                          into: into?.id,
                          name: name.trim() || playlist.name,
                          root,
                          tracks,
                      }
                    : { root, tracks },
            );
            setResult(res);
            if (playlist)
                useTwabbyStore
                    .getState()
                    .linkImportedPlaylist(`${playlist._serverId}:${playlist.id}`, res.id);
            queryClient.invalidateQueries({ queryKey: LOCAL_STATUS_KEY });
            queryClient.invalidateQueries({
                predicate: (q) => q.queryKey[0] === TWABBY_LOCAL_SERVER_ID,
            });
            const failed = res.failed.length ? `, ${res.failed.length} failed` : '';
            toast.success({
                message: album
                    ? `"${album.name}" is in your local library (${res.downloaded} downloaded, ${res.reused} already local${failed}).`
                    : into
                      ? `"${into.name}" updated: ${res.added} new track(s) added (${res.downloaded} downloaded${failed}).`
                      : `"${name}" is now an Apple Music playlist (${res.downloaded} downloaded, ${res.reused} already local${failed}).`,
            });
        } catch (error) {
            setProgress(null);
            toast.error({
                message: (error as Error).message,
                title: into ? 'Update failed' : 'Import failed',
            });
        }
    };

    const openLocal = () => {
        if (!result?.id) return;
        const store = useTwabbyStore.getState();
        if (store.library !== 'all') store.setLibrary('local');
        store.setSelectedPlaylist({ id: result.id, serverId: TWABBY_LOCAL_SERVER_ID });
        closeAllModals();
    };

    if (result) {
        return (
            <Stack gap="sm">
                <Text size="sm">
                    {album
                        ? `Done: ${result.downloaded} downloaded, ${result.reused} already in your library.`
                        : into
                          ? result.added
                              ? `Added ${result.added} new track(s) to "${into.name}" (${result.downloaded} downloaded).`
                              : `"${into.name}" already has every track.`
                          : `Done: ${result.downloaded} downloaded, ${result.reused} already in your library.`}
                    {result.downloaded ? ` New files are in ${result.folder}.` : ''}
                </Text>
                {result.failed.length > 0 && (
                    <Stack gap={2}>
                        <Text c="orange" size="sm">
                            {result.failed.length} could not be downloaded and were left out:
                        </Text>
                        {result.failed.slice(0, 10).map((f) => (
                            <Text isMuted key={f} size="xs">
                                {f}
                            </Text>
                        ))}
                    </Stack>
                )}
                <Group justify="flex-end">
                    <Button onClick={() => closeAllModals()} variant="default">
                        Close
                    </Button>
                    {Boolean(result.id) && (
                        <Button onClick={openLocal} variant="filled">
                            Open the local playlist
                        </Button>
                    )}
                </Group>
            </Stack>
        );
    }

    if (progress) {
        return (
            <Stack gap="sm">
                <Text size="sm">
                    {PHASE[progress.phase]}
                    {progress.phase === 'download' ? ` ${progress.done} of ${progress.total}` : ''}…
                </Text>
                <Progress
                    animated={progress.phase !== 'download'}
                    value={
                        progress.phase === 'download'
                            ? (progress.done / Math.max(1, progress.total)) * 100
                            : 100
                    }
                />
                <Text isMuted size="xs">
                    You can close this window: the import carries on, and a message says when it is
                    done.
                </Text>
            </Stack>
        );
    }

    return (
        <Stack gap="sm">
            <Text size="sm">
                {album
                    ? `Copies the ${songs.length} tracks of this album into your local library.`
                    : into
                      ? `Adds the tracks of this playlist that "${into.name}" (Apple Music) doesn't have yet, at its end. Nothing is removed from it.`
                      : `Copies the ${songs.length} tracks of this playlist into your local library and makes an Apple Music playlist with them, in the same order.`}
            </Text>
            <Text isMuted size="sm">
                Tracks you already have locally (same title, artist and length) are reused. The rest
                are downloaded as the original files into{' '}
                {root ? `${root}/Artist/Album` : 'your local music folder'}.
            </Text>
            {!root && (
                <Text c="orange" size="sm">
                    Add a local music folder first (Settings → Libraries).
                </Text>
            )}
            {!into && !album && (
                <TextInput
                    label="Apple Music playlist name"
                    onChange={(e) => setName(e.currentTarget.value)}
                    value={name}
                />
            )}
            <Group justify="flex-end">
                <Button onClick={() => closeAllModals()} variant="default">
                    Cancel
                </Button>
                <Button
                    disabled={!root || !songs.length || (!album && !name.trim())}
                    onClick={start}
                    variant="filled"
                >
                    {into ? 'Update' : 'Import'}
                </Button>
            </Group>
        </Stack>
    );
};

export const openImportPlaylist = (playlist: Playlist, songs: Song[], into?: Playlist) =>
    openModal({
        children: <ImportPlaylist into={into} playlist={playlist} songs={songs} />,
        closeOnClickOutside: false,
        size: 'md',
        title: into
            ? `Update "${into.name}" from Navidrome`
            : `Import "${playlist.name}" to the local library`,
    });

export const openImportAlbum = (album: Album) =>
    openModal({
        children: <ImportPlaylist album={album} songs={album.songs ?? []} />,
        closeOnClickOutside: false,
        size: 'md',
        title: `Import "${album.name}" to the local library`,
    });
