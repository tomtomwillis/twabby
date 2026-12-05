import { closeAllModals, openContextModal, openModal } from '@mantine/modals';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { LOCAL_STATUS_KEY } from '/@/renderer/twabby/local/use-local-library';
import { useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { Stack } from '/@/shared/components/stack/stack';
import { Switch } from '/@/shared/components/switch/switch';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { Album } from '/@/shared/types/domain-types';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';

type Artwork = 'clear' | null | { bytes: Uint8Array; mimeType: string; name: string };

const splitList = (v: string) =>
    v
        .split(/[;,]/)
        .map((x) => x.trim())
        .filter(Boolean);

/** Wait (up to a minute) for the local library to finish re-reading changed files. */
const waitForScan = async () => {
    const until = Date.now() + 60_000;
    await new Promise((r) => setTimeout(r, 300));
    while (Date.now() < until) {
        const status = await window.api.twabbyLocal.status();
        if (!status.scanning) return;
        await new Promise((r) => setTimeout(r, 500));
    }
};

/**
 * Edit a local album: the fields are written to every track's tags (TWABBY's files are the
 * source of truth), then the library re-reads them. Empty fields are removed from the files.
 */
const LocalAlbumEditor = ({ album }: { album: Album }) => {
    const queryClient = useQueryClient();
    const setSelectedAlbum = useTwabbyStore((s) => s.setSelectedAlbum);
    const songs = (album.songs ?? []).filter((s) => s.path);

    const initial = {
        album: album.name ?? '',
        albumArtist: album.albumArtistName ?? '',
        compilation: Boolean(album.isCompilation),
        genres: album.genres.map((g) => g.name).join(', '),
        label: album.recordLabels.join(', '),
        year: album.releaseYear ? String(album.releaseYear) : '',
    };
    const [form, setForm] = useState(initial);
    const [artwork, setArtwork] = useState<Artwork>(null);
    const [busy, setBusy] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);

    const set = <K extends keyof typeof initial>(key: K, value: (typeof initial)[K]) =>
        setForm((f) => ({ ...f, [key]: value }));
    const changed =
        artwork !== null ||
        (Object.keys(initial) as (keyof typeof initial)[]).some((k) => form[k] !== initial[k]);

    const save = async () => {
        const edits: Record<string, string | string[]> = {};
        const removed: string[] = [];
        const put = (key: string, value: string | string[]) => {
            if (Array.isArray(value) ? value.length : value) edits[key] = value;
            else removed.push(key);
        };
        if (form.album !== initial.album) put('ALBUM', form.album.trim());
        if (form.albumArtist !== initial.albumArtist) put('ALBUMARTIST', form.albumArtist.trim());
        if (form.year !== initial.year) put('DATE', form.year.trim());
        if (form.genres !== initial.genres) put('GENRE', splitList(form.genres));
        if (form.label !== initial.label) put('LABEL', splitList(form.label));
        if (form.compilation !== initial.compilation)
            put('COMPILATION', form.compilation ? '1' : '');

        setBusy(true);
        try {
            const res = await window.api.utils.writeSongTagsBatch(
                songs.map((s) => s.path!),
                edits,
                removed,
                artwork === 'clear'
                    ? { type: 'clear' }
                    : artwork
                      ? { bytes: artwork.bytes, mimeType: artwork.mimeType, type: 'set' }
                      : undefined,
            );
            if (!res.success) {
                toast.error({ message: res.error ?? 'Some files could not be written' });
                return;
            }
            // Re-read the files now; a new name or artist can give the album a new id.
            await window.api.twabbyLocal.rescan();
            queryClient.invalidateQueries({ queryKey: LOCAL_STATUS_KEY });
            await waitForScan();
            const [track] = await window.api.twabbyLocal.tracksByIds([songs[0].id]);
            await queryClient.invalidateQueries({
                predicate: (q) => q.queryKey[0] === TWABBY_LOCAL_SERVER_ID,
            });
            if (track) setSelectedAlbum({ id: track.album_id, serverId: TWABBY_LOCAL_SERVER_ID });
            closeAllModals();
            toast.success({ message: `Saved to ${songs.length} file(s)` });
        } finally {
            setBusy(false);
        }
    };

    const pickCover = async (file?: File) => {
        if (!file) return;
        setArtwork({
            bytes: new Uint8Array(await file.arrayBuffer()),
            mimeType: file.type || 'image/jpeg',
            name: file.name,
        });
    };

    return (
        <Stack gap="sm">
            <Text isMuted size="sm">
                Saved into all {songs.length} file(s) of this album.
            </Text>
            <TextInput
                label="Album"
                onChange={(e) => set('album', e.currentTarget.value)}
                size="sm"
                value={form.album}
            />
            <TextInput
                label="Album artist"
                onChange={(e) => set('albumArtist', e.currentTarget.value)}
                size="sm"
                value={form.albumArtist}
            />
            <Group gap="xs" grow>
                <TextInput
                    label="Year"
                    onChange={(e) => set('year', e.currentTarget.value)}
                    size="sm"
                    value={form.year}
                />
                <TextInput
                    label="Label"
                    onChange={(e) => set('label', e.currentTarget.value)}
                    size="sm"
                    value={form.label}
                />
            </Group>
            <TextInput
                description="Separate with commas"
                label="Genres"
                onChange={(e) => set('genres', e.currentTarget.value)}
                size="sm"
                value={form.genres}
            />
            <Switch
                checked={form.compilation}
                label="Compilation (various artists)"
                onChange={(e) => set('compilation', e.currentTarget.checked)}
                size="sm"
            />
            <Group gap="xs">
                <Text size="sm">Cover:</Text>
                <Text isMuted size="sm">
                    {artwork === 'clear' ? 'will be removed' : artwork ? artwork.name : 'unchanged'}
                </Text>
                <Button
                    onClick={() => fileRef.current?.click()}
                    size="compact-sm"
                    variant="default"
                >
                    Choose image…
                </Button>
                <Button onClick={() => setArtwork('clear')} size="compact-sm" variant="subtle">
                    Remove
                </Button>
                <input
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    onChange={(e) => pickCover(e.currentTarget.files?.[0])}
                    ref={fileRef}
                    type="file"
                />
            </Group>
            <Group gap="xs" justify="space-between" mt="xs">
                <Button
                    leftSection={<Icon icon="edit" />}
                    onClick={() => {
                        closeAllModals();
                        openContextModal({
                            innerProps: { songs },
                            modal: 'editMetadata',
                            size: 'xl',
                            styles: { body: { paddingBottom: 'var(--theme-spacing-xl)' } },
                            title: 'Edit tags',
                        });
                    }}
                    size="compact-sm"
                    variant="subtle"
                >
                    Per-track tags…
                </Button>
                <Group gap="xs">
                    <Button disabled={busy} onClick={() => closeAllModals()} variant="default">
                        Cancel
                    </Button>
                    <Button
                        disabled={!changed || !songs.length}
                        loading={busy}
                        onClick={save}
                        variant="filled"
                    >
                        Save
                    </Button>
                </Group>
            </Group>
        </Stack>
    );
};

export const openLocalAlbumEditor = (album: Album) =>
    openModal({
        children: <LocalAlbumEditor album={album} />,
        size: 'lg',
        title: `Edit album · ${album.name}`,
    });
