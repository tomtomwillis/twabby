import { closeModal, openModal } from '@mantine/modals';
import isElectron from 'is-electron';
import { ReactNode, useEffect, useState } from 'react';

import styles from './libraries-tab.module.css';

import { AddServerForm } from '/@/renderer/features/servers/components/add-server-form';
import { EditServerForm } from '/@/renderer/features/servers/components/edit-server-form';
import { openSettingsModal } from '/@/renderer/features/settings/utils/open-settings-modal';
import { useAuthStoreActions, useCurrentServer, useServerList } from '/@/renderer/store';
import { useSettingsStore } from '/@/renderer/store/settings.store';
import { LocalScanStatus } from '/@/renderer/twabby/local/local-library-settings';
import {
    pickCurrentAfterRemoval,
    startLocalOnly,
    useLocalOnly,
} from '/@/renderer/twabby/local/local-only';
import { openSubsetEditor } from '/@/renderer/twabby/local/subset-editor';
import { useLocalLibraryActions, useLocalStatus } from '/@/renderer/twabby/local/use-local-library';
import { usePlaylistFolders } from '/@/renderer/twabby/modes/playlists/import-playlist';
import { openYabbyVilleSettings } from '/@/renderer/twabby/stickers/yabbyville-settings';
import { StartupLibrary, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Button } from '/@/shared/components/button/button';
import { Divider } from '/@/shared/components/divider/divider';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { ConfirmModal } from '/@/shared/components/modal/modal';
import { Select } from '/@/shared/components/select/select';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { TextTitle } from '/@/shared/components/text-title/text-title';
import { Text } from '/@/shared/components/text/text';
import { ServerListItemWithCredential, ServerType } from '/@/shared/types/domain-types';

const localSettings = isElectron() ? window.api.localSettings : null;

const SERVER_TYPES: Record<ServerType, string> = {
    [ServerType.JELLYFIN]: 'Jellyfin',
    [ServerType.NAVIDROME]: 'Navidrome',
    [ServerType.SUBSONIC]: 'Subsonic',
};

/**
 * Settings > Libraries: music servers (add, rename, switch, sign in again, remove), the local
 * library (name, folders, where imports go, subsets) and library preferences.
 */
export const LibrariesTab = () => (
    <Stack gap="xl" p="md">
        <Servers />
        <Divider />
        <LocalLibrary />
        <Divider />
        <Preferences />
    </Stack>
);

/** Settings opened on the Libraries tab. */
export const openLibrarySettings = () => {
    useSettingsStore.getState().actions.setSettings({ tab: 'libraries' });
    openSettingsModal();
};

const Section = ({
    action,
    children,
    description,
    title,
}: {
    action?: ReactNode;
    children: ReactNode;
    description?: ReactNode;
    title: string;
}) => (
    <Stack gap="sm">
        <Group justify="space-between">
            <TextTitle fw={600} order={4}>
                {title}
            </TextTitle>
            {action}
        </Group>
        {description && (
            <Text isMuted size="sm">
                {description}
            </Text>
        )}
        {children}
    </Stack>
);

/** A name field that saves when you leave it or press Enter. */
const NameInput = ({
    label,
    onSave,
    value,
}: {
    label: string;
    onSave: (name: string) => void;
    value: string;
}) => {
    const [draft, setDraft] = useState(value);
    useEffect(() => setDraft(value), [value]);
    const save = () => {
        const name = draft.trim();
        if (name && name !== value) onSave(name);
        else setDraft(value);
    };
    return (
        <TextInput
            aria-label={label}
            className={styles.name}
            onBlur={save}
            onChange={(e) => setDraft(e.currentTarget.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            size="xs"
            value={draft}
        />
    );
};

const confirm = (message: ReactNode, label: string, onConfirm: () => void) => {
    const modalId = `twabby-confirm-${Date.now()}`;
    openModal({
        children: (
            <ConfirmModal
                labels={{ confirm: label }}
                onCancel={() => closeModal(modalId)}
                onConfirm={() => {
                    onConfirm();
                    closeModal(modalId);
                }}
            >
                <Text size="sm">{message}</Text>
            </ConfirmModal>
        ),
        modalId,
        title: label,
    });
};

// ---- servers ----------------------------------------------------------------------------

const openAddServer = () => {
    const modalId = 'twabby-add-server';
    openModal({
        children: <AddServerForm onCancel={() => closeModal(modalId)} />,
        modalId,
        size: 'md',
        title: 'Add a music server',
    });
};

const openSignIn = async (server: ServerListItemWithCredential) => {
    let password: null | string = null;
    try {
        if (localSettings && server.savePassword)
            password = await localSettings.passwordGet(server.id);
    } catch {
        // no saved password
    }
    const modalId = `twabby-sign-in-${server.id}`;
    openModal({
        children: (
            <EditServerForm
                isUpdate
                onCancel={() => closeModal(modalId)}
                password={password}
                server={server}
            />
        ),
        modalId,
        size: 'sm',
        title: `Sign in to ${server.name}`,
    });
};

const Servers = () => {
    const serverList = useServerList();
    const current = useCurrentServer();
    const localOnly = useLocalOnly();
    const { deleteServer, setCurrentServer, updateServer } = useAuthStoreActions();
    const { data: status } = useLocalStatus();
    const servers = Object.values(serverList);

    const remove = (server: ServerListItemWithCredential) =>
        confirm(
            <>
                Remove <b>{server.name}</b> from TWABBY? Nothing on the server changes, and you can
                add it again later.
            </>,
            'Remove server',
            () => {
                deleteServer(server.id);
                localSettings?.passwordRemove(server.id);
                pickCurrentAfterRemoval(Boolean(status?.folders.length));
            },
        );

    return (
        <Section
            action={
                <Button leftSection={<Icon icon="add" />} onClick={openAddServer} size="compact-sm">
                    Add server…
                </Button>
            }
            description="The Remote library. Only the server in use shows in TWABBY; switch between them here."
            title="Music servers"
        >
            {servers.length === 0 && (
                <Text isMuted size="sm">
                    No music server: TWABBY is using only your local library.
                </Text>
            )}
            {servers.map((server) => {
                const inUse = current?.id === server.id;
                const signedOut =
                    !server.credential ||
                    (server.type === ServerType.NAVIDROME && !server.ndCredential);
                return (
                    <div className={styles.row} key={server.id}>
                        <NameInput
                            label="Server name"
                            onSave={(name) => updateServer(server.id, { name })}
                            value={server.name}
                        />
                        <Text className={styles.detail} isMuted size="xs" title={server.url}>
                            {SERVER_TYPES[server.type]} · {server.username} · {server.url}
                        </Text>
                        {inUse ? (
                            <span className={styles.inUse}>In use</span>
                        ) : signedOut ? (
                            <Button
                                onClick={() => openSignIn(server)}
                                size="compact-xs"
                                variant="default"
                            >
                                Sign in…
                            </Button>
                        ) : (
                            <Button
                                onClick={() => setCurrentServer(server)}
                                size="compact-xs"
                                variant="default"
                            >
                                Use
                            </Button>
                        )}
                        <ActionIcon
                            icon="edit"
                            onClick={() => openSignIn(server)}
                            size="sm"
                            tooltip={{ label: 'Address, user and password' }}
                            variant="subtle"
                        />
                        <ActionIcon
                            icon="delete"
                            onClick={() => remove(server)}
                            size="sm"
                            tooltip={{ label: 'Remove server' }}
                            variant="subtle"
                        />
                    </div>
                );
            })}
            {servers.length > 0 && !localOnly && Boolean(status?.folders.length) && (
                <Group>
                    <Button
                        onClick={() =>
                            confirm(
                                'Stop using the music server for now? Only your local library will show. Pick the server again here to go back.',
                                'Use without a server',
                                startLocalOnly,
                            )
                        }
                        size="compact-sm"
                        variant="subtle"
                    >
                        Use the local library without a server
                    </Button>
                </Group>
            )}
        </Section>
    );
};

// ---- local library --------------------------------------------------------------------

const TOP_LEVEL = '__top__';

/** Which Apple Music folder playlists imported from Navidrome are made in. */
const ImportPlaylistFolder = () => {
    const folderId = useTwabbyStore((s) => s.importPlaylistFolder);
    const { data: folders, error, isFetching, refetch } = usePlaylistFolders();
    const missing = Boolean(folderId && folders && !folders.some((f) => f.id === folderId));

    return (
        <Group align="center" gap="sm">
            <Text size="sm" w={120}>
                Imported playlists
            </Text>
            <Select
                data={[
                    { label: 'Top level of Apple Music', value: TOP_LEVEL },
                    ...(folders ?? []).map((f) => ({ label: `Folder: ${f.path}`, value: f.id })),
                    ...(missing && folderId
                        ? [{ label: 'A folder that no longer exists', value: folderId }]
                        : []),
                ]}
                description={
                    error
                        ? `Can't read Apple Music folders: ${(error as Error).message}`
                        : missing
                          ? 'That folder is gone: new imports go to the top level.'
                          : 'The Apple Music folder new imported playlists are made in. Make folders in the Music app.'
                }
                onChange={(v) =>
                    useTwabbyStore
                        .getState()
                        .setLibraryPrefs({ importPlaylistFolder: !v || v === TOP_LEVEL ? null : v })
                }
                size="xs"
                style={{ flex: 1 }}
                value={folderId ?? TOP_LEVEL}
            />
            <ActionIcon
                icon="refresh"
                loading={isFetching}
                onClick={() => refetch()}
                size="sm"
                tooltip={{ label: 'Re-read the Apple Music folders' }}
                variant="subtle"
            />
        </Group>
    );
};

const LocalLibrary = () => {
    const { data: status } = useLocalStatus();
    const { addFolder, removeFolder, rescan } = useLocalLibraryActions();
    const localName = useTwabbyStore((s) => s.localName);
    const importFolder = useTwabbyStore((s) => s.importFolder);
    const subsets = useTwabbyStore((s) => s.subsets);
    const { deleteSubset, setLibraryPrefs } = useTwabbyStore.getState();
    const folders = status?.folders ?? [];

    return (
        <Section
            action={
                <Group gap="xs">
                    <Button
                        disabled={!folders.length || status?.scanning}
                        onClick={rescan}
                        size="compact-sm"
                        variant="default"
                    >
                        Rescan
                    </Button>
                    <Button leftSection={<Icon icon="add" />} onClick={addFolder} size="compact-sm">
                        Add folder…
                    </Button>
                </Group>
            }
            description="Music files on this Mac, read from these folders (and their sub-folders). Files are never moved or copied."
            title="Local library"
        >
            <Group align="center" gap="sm">
                <Text size="sm" w={120}>
                    Name
                </Text>
                <NameInput
                    label="Local library name"
                    onSave={(name) => setLibraryPrefs({ localName: name })}
                    value={localName || 'Local'}
                />
            </Group>
            <LocalScanStatus />
            {folders.length === 0 && (
                <Text isMuted size="sm">
                    No folders yet.
                </Text>
            )}
            {folders.map((folder) => (
                <div className={styles.row} key={folder}>
                    <Text className={styles.detail} size="sm" title={folder}>
                        {folder}
                    </Text>
                    <ActionIcon
                        icon="folder"
                        onClick={() => window.api.utils.openItem(folder)}
                        size="sm"
                        tooltip={{ label: 'Show in Finder' }}
                        variant="subtle"
                    />
                    <ActionIcon
                        icon="delete"
                        onClick={() =>
                            confirm(
                                <>
                                    Remove <b>{folder}</b> from the library? The files stay on disk.
                                </>,
                                'Remove folder',
                                () => removeFolder(folder),
                            )
                        }
                        size="sm"
                        tooltip={{ label: 'Remove from the library (files stay on disk)' }}
                        variant="subtle"
                    />
                </div>
            ))}
            {folders.length > 1 && (
                <Group align="center" gap="sm">
                    <Text size="sm" w={120}>
                        Imports go to
                    </Text>
                    <Select
                        data={folders}
                        onChange={(v) => setLibraryPrefs({ importFolder: v })}
                        size="xs"
                        style={{ flex: 1 }}
                        value={
                            importFolder && folders.includes(importFolder)
                                ? importFolder
                                : folders[0]
                        }
                    />
                </Group>
            )}
            <ImportPlaylistFolder />

            <Group justify="space-between" mt="sm">
                <Text fw={600} size="sm">
                    Subsets
                </Text>
                <Button
                    leftSection={<Icon icon="add" />}
                    onClick={() => openSubsetEditor()}
                    size="compact-xs"
                    variant="subtle"
                >
                    New subset…
                </Button>
            </Group>
            {subsets.length === 0 && (
                <Text isMuted size="sm">
                    A subset is part of the local library (some folders, tags or genres) you can
                    pick like a library.
                </Text>
            )}
            {subsets.map((subset) => (
                <div className={styles.row} key={subset.id}>
                    <NameInput
                        label="Subset name"
                        onSave={(name) => useTwabbyStore.getState().saveSubset({ ...subset, name })}
                        value={subset.name}
                    />
                    <Text className={styles.detail} isMuted size="xs">
                        {subset.folders.length
                            ? `${subset.folders.length} folder${subset.folders.length > 1 ? 's' : ''}`
                            : 'All folders'}
                    </Text>
                    <ActionIcon
                        icon="edit"
                        onClick={() => openSubsetEditor(subset)}
                        size="sm"
                        tooltip={{ label: 'Edit the rules' }}
                        variant="subtle"
                    />
                    <ActionIcon
                        icon="delete"
                        onClick={() =>
                            confirm(
                                <>
                                    Delete the subset <b>{subset.name}</b>? Your files are not
                                    touched.
                                </>,
                                'Delete subset',
                                () => deleteSubset(subset.id),
                            )
                        }
                        size="sm"
                        tooltip={{ label: 'Delete subset' }}
                        variant="subtle"
                    />
                </div>
            ))}
        </Section>
    );
};

// ---- preferences ----------------------------------------------------------------------

const Preferences = () => {
    const startupLibrary = useTwabbyStore((s) => s.startupLibrary);
    const localName = useTwabbyStore((s) => s.localName) || 'Local';
    const localOnly = useLocalOnly();
    const { setLibraryPrefs } = useTwabbyStore.getState();

    return (
        <Section title="Preferences">
            <Group align="center" gap="sm">
                <Text size="sm" w={160}>
                    Open TWABBY with
                </Text>
                <Select
                    data={[
                        { label: 'The library used last', value: 'last' },
                        { label: 'Remote', value: 'remote' },
                        { label: localName, value: 'local' },
                        { label: `All (Remote + ${localName})`, value: 'all' },
                    ]}
                    disabled={localOnly}
                    onChange={(v) => v && setLibraryPrefs({ startupLibrary: v as StartupLibrary })}
                    size="xs"
                    value={startupLibrary}
                />
            </Group>
            <Group align="center" gap="sm">
                <Text size="sm" w={160}>
                    YabbyVille stickers
                </Text>
                <Button onClick={openYabbyVilleSettings} size="compact-sm" variant="default">
                    Set up…
                </Button>
            </Group>
        </Section>
    );
};
