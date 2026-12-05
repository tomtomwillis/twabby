import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import styles from './playlists.module.css';

import { api } from '/@/renderer/api';
import {
    PlaylistQueryBuilder,
    PlaylistQueryBuilderRef,
} from '/@/renderer/features/playlists/components/playlist-query-builder';
import { convertQueryGroupToNDQuery } from '/@/renderer/features/playlists/utils';
import { useCurrentServer } from '/@/renderer/store';
import { TWABBY_ALL_SERVER_ID } from '/@/renderer/twabby/all/all-controller';
import { Panel } from '/@/renderer/twabby/components/panel';
import { useLibraryServerId } from '/@/renderer/twabby/local/use-local-library';
import { usePlaylistAdmin } from '/@/renderer/twabby/modes/playlists/use-playlists';
import { ItemRef, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { hasFeature } from '/@/shared/api/utils';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';
import { Switch } from '/@/shared/components/switch/switch';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { Textarea } from '/@/shared/components/textarea/textarea';
import { toast } from '/@/shared/components/toast/toast';
import { Playlist, PlaylistRules, SongListSort } from '/@/shared/types/domain-types';
import { ServerFeature } from '/@/shared/types/features-types';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';

/**
 * Takes over the centre in Playlist mode to make a playlist, or to change a server playlist's
 * details. Smart playlists (Navidrome only) use Feishin's rule builder: the server fills them
 * from the rules, so their tracks can't be edited by hand.
 */
export const PlaylistEditor = ({ editing }: { editing: 'new' | ItemRef }) => {
    if (editing === 'new') return <EditorForm />;
    return <LoadAndEdit target={editing} />;
};

const LoadAndEdit = ({ target }: { target: ItemRef }) => {
    const { data, isLoading } = useQuery({
        queryFn: ({ signal }) =>
            api.controller.getPlaylistDetail({
                apiClientProps: { serverId: target.serverId, signal },
                query: { id: target.id },
            }),
        queryKey: [target.serverId, 'playlists', 'twabby-detail', target.id],
    });
    if (isLoading) return <Spinner container />;
    if (!data) return <Text p="md">Playlist not found.</Text>;
    return <EditorForm key={data.id} playlist={data} />;
};

const EditorForm = ({ playlist }: { playlist?: Playlist }) => {
    const libraryId = useLibraryServerId();
    const server = useCurrentServer();
    const setEditor = useTwabbyStore((s) => s.setPlaylistEditor);
    const setSelected = useTwabbyStore((s) => s.setSelectedPlaylist);
    const builder = useRef<PlaylistQueryBuilderRef>(null);

    // In All, a new playlist goes to whichever library is picked here.
    const [pick, setPick] = useState<'local' | 'remote'>('remote');
    const targetId = playlist
        ? playlist._serverId
        : libraryId === TWABBY_ALL_SERVER_ID
          ? pick === 'local'
              ? TWABBY_LOCAL_SERVER_ID
              : (server?.id ?? '')
          : libraryId;
    const isLocal = targetId === TWABBY_LOCAL_SERVER_ID;
    const admin = usePlaylistAdmin(targetId);

    const canSmart = !isLocal && hasFeature(server, ServerFeature.PLAYLISTS_SMART);
    const canPublic = !isLocal && hasFeature(server, ServerFeature.PUBLIC_PLAYLIST);

    const [name, setName] = useState(playlist?.name ?? '');
    const [description, setDescription] = useState(playlist?.description ?? '');
    const [isPublic, setIsPublic] = useState(Boolean(playlist?.public));
    const [smart, setSmart] = useState(Boolean(playlist?.rules));
    const [busy, setBusy] = useState(false);

    const rules = playlist?.rules as null | (PlaylistRules & Record<string, any>) | undefined;
    const startQuery = rules?.all
        ? { all: rules.all }
        : rules?.any
          ? { any: rules.any }
          : undefined;

    const smartRules = () => {
        const f = builder.current?.getFilters();
        if (!f) return undefined;
        return {
            ...convertQueryGroupToNDQuery(f.filters),
            limit: f.extraFilters.limit,
            limitPercent: f.extraFilters.limitPercent,
            sort: f.extraFilters.sortBy?.[0] || '+dateAdded',
        } as PlaylistRules;
    };

    const close = () => setEditor(null);

    const save = async () => {
        if (!name.trim() || !targetId) return;
        setBusy(true);
        try {
            const body = {
                comment: description,
                name: name.trim(),
                public: canPublic ? isPublic : undefined,
                ...(canSmart && smart ? { queryBuilderRules: smartRules() } : {}),
            };
            if (playlist) {
                await admin.update(playlist.id, {
                    ...body,
                    ownerId: playlist.ownerId ?? undefined,
                    sync: playlist.sync ?? undefined,
                });
                toast.success({ message: 'Playlist saved' });
                setSelected({ id: playlist.id, serverId: targetId });
            } else {
                const id = await admin.create(body);
                toast.success({ message: smart ? 'Smart playlist created' : 'Playlist created' });
                if (id) setSelected({ id, serverId: targetId });
                else close();
            }
        } catch (error) {
            toast.error({
                message: (error as Error).message,
                title: playlist ? 'Playlist not saved' : 'Playlist not created',
            });
        } finally {
            setBusy(false);
        }
    };

    return (
        <Panel
            actions={
                <Group gap="xs">
                    <Button onClick={close} size="compact-sm" variant="default">
                        Cancel
                    </Button>
                    <Button
                        disabled={!name.trim() || !targetId}
                        loading={busy}
                        onClick={save}
                        size="compact-sm"
                        variant="filled"
                    >
                        {playlist ? 'Save' : 'Create'}
                    </Button>
                </Group>
            }
            title={playlist ? `Edit playlist · ${playlist.name}` : 'New playlist'}
        >
            <div className={styles.editor}>
                <Stack gap="md" maw={640}>
                    {!playlist && libraryId === TWABBY_ALL_SERVER_ID && (
                        <Stack gap={4}>
                            <Text fw={500} size="sm">
                                Library
                            </Text>
                            <SegmentedControl
                                data={[
                                    { label: 'Navidrome', value: 'remote' },
                                    { label: 'Apple Music', value: 'local' },
                                ]}
                                onChange={(v) => setPick(v as 'local' | 'remote')}
                                size="xs"
                                value={pick}
                            />
                        </Stack>
                    )}
                    <TextInput
                        autoFocus
                        label="Name"
                        onChange={(e) => setName(e.currentTarget.value)}
                        onKeyDown={(e) => e.key === 'Enter' && !smart && save()}
                        required
                        value={name}
                    />
                    <Textarea
                        autosize
                        label="Description"
                        minRows={3}
                        onChange={(e) => setDescription(e.currentTarget.value)}
                        value={description}
                    />
                    <Group gap="xl">
                        {canPublic && (
                            <Switch
                                checked={isPublic}
                                label="Public (other users can see it)"
                                onChange={(e) => setIsPublic(e.currentTarget.checked)}
                            />
                        )}
                        <Switch
                            checked={smart}
                            disabled={!canSmart}
                            label="Smart playlist"
                            onChange={(e) => setSmart(e.currentTarget.checked)}
                        />
                    </Group>
                    {!canSmart && (
                        <Text isMuted size="xs">
                            {isLocal
                                ? 'Smart playlists are made on Navidrome: Apple Music does not let other apps create them.'
                                : 'This server does not support smart playlists.'}
                        </Text>
                    )}
                    {isLocal && !playlist && (
                        <Text isMuted size="xs">
                            Made in Apple Music, so it also shows there.
                        </Text>
                    )}
                </Stack>
                {canSmart && smart && (
                    <Stack gap="xs" mt="lg">
                        <Text fw={500} size="sm">
                            Rules
                        </Text>
                        <Text isMuted size="xs">
                            The server fills the playlist with every track that matches, and keeps
                            it up to date.
                        </Text>
                        <PlaylistQueryBuilder
                            limit={rules?.limit}
                            limitPercent={rules?.limitPercent}
                            playlistId={playlist?.id}
                            query={startQuery}
                            ref={builder}
                            sortBy={
                                (rules?.sort as SongListSort | undefined) ?? [SongListSort.ALBUM]
                            }
                            sortOrder="asc"
                        />
                    </Stack>
                )}
            </div>
        </Panel>
    );
};
