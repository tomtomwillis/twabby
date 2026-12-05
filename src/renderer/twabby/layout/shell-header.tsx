import { useNavigate } from 'react-router';

import styles from './shell-header.module.css';

import { openSettingsModal } from '/@/renderer/features/settings/utils/open-settings-modal';
import { useCurrentServer } from '/@/renderer/store';
import logoUrl from '/@/renderer/twabby/assets/logo.svg';
import { useLocalOnly } from '/@/renderer/twabby/local/local-only';
import { openSubsetEditor } from '/@/renderer/twabby/local/subset-editor';
import { useLocalStatus } from '/@/renderer/twabby/local/use-local-library';
import { openLibrarySettings } from '/@/renderer/twabby/settings/libraries-tab';
import { openYabbyVilleSettings } from '/@/renderer/twabby/stickers/yabbyville-settings';
import { TwabbyLibrary, TwabbyMode, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Group } from '/@/shared/components/group/group';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Select } from '/@/shared/components/select/select';

const NEW_SUBSET = 'new-subset';
const MANAGE = 'manage-libraries';

const MODES: { label: string; value: TwabbyMode }[] = [
    { label: 'Albums', value: 'albums' },
    { label: 'Tracks', value: 'tracks' },
    { label: 'Playlists', value: 'playlists' },
];

export const ShellHeader = () => {
    const navigate = useNavigate();
    const server = useCurrentServer();
    const library = useTwabbyStore((s) => s.library);
    const subsetId = useTwabbyStore((s) => s.subsetId);
    const subsets = useTwabbyStore((s) => s.subsets);
    const activeSubset = subsets.find((x) => x.id === subsetId);
    const mode = useTwabbyStore((s) => s.mode);
    const setLibrary = useTwabbyStore((s) => s.setLibrary);
    const setMode = useTwabbyStore((s) => s.setMode);
    const { data: localStatus } = useLocalStatus();
    const localName = useTwabbyStore((s) => s.localName) || 'Local';
    // With no music server, only the local library (and its subsets) is offered.
    const localOnly = useLocalOnly();

    const libraries = [
        ...(localOnly
            ? []
            : [{ label: `Remote${server?.name ? ` · ${server.name}` : ''}`, value: 'remote' }]),
        {
            label: localStatus?.scanning
                ? `${localName} · scanning…`
                : `${localName} · ${(localStatus?.trackCount ?? 0).toLocaleString()} tracks`,
            value: 'local',
        },
        ...subsets.map((x) => ({
            label: `${localName} subset · ${x.name}`,
            value: `subset:${x.id}`,
        })),
        ...(localOnly
            ? []
            : [{ label: `All · ${server?.name || 'Remote'} + ${localName}`, value: 'all' }]),
        { label: 'New local subset…', value: NEW_SUBSET },
        {
            label: localOnly ? 'Add a music server…' : 'Manage libraries…',
            value: MANAGE,
        },
    ];
    const value = library === 'local' && activeSubset ? `subset:${activeSubset.id}` : library;

    const choose = (next: null | string) => {
        if (!next) return;
        if (next === NEW_SUBSET) return openSubsetEditor();
        if (next === MANAGE) return openLibrarySettings();
        if (next.startsWith('subset:')) return setLibrary('local', next.slice('subset:'.length));
        setLibrary(next as TwabbyLibrary);
    };

    return (
        <div className={styles.header} data-library={library}>
            <Group gap={4} justify="space-between" wrap="nowrap">
                <Group gap={4} wrap="nowrap">
                    <img alt="TWABBY" className={styles.logo} src={logoUrl} />
                    <ActionIcon
                        icon="arrowLeftS"
                        onClick={() => navigate(-1)}
                        tooltip={{ label: 'Back' }}
                        variant="subtle"
                    />
                    <ActionIcon
                        icon="arrowRightS"
                        onClick={() => navigate(1)}
                        tooltip={{ label: 'Forward' }}
                        variant="subtle"
                    />
                </Group>
                <Group gap={4} wrap="nowrap">
                    <ActionIcon
                        icon="folder"
                        onClick={openLibrarySettings}
                        tooltip={{ label: 'Libraries' }}
                        variant="subtle"
                    />
                    <ActionIcon
                        icon="sticker"
                        onClick={openYabbyVilleSettings}
                        tooltip={{ label: 'YabbyVille stickers' }}
                        variant="subtle"
                    />
                    <ActionIcon
                        icon="settings"
                        onClick={openSettingsModal}
                        tooltip={{ label: 'Settings' }}
                        variant="subtle"
                    />
                </Group>
            </Group>
            <Group gap={4} wrap="nowrap">
                <Select
                    classNames={{ input: styles.libraryInput }}
                    data={libraries}
                    onChange={choose}
                    style={{ flex: 1 }}
                    value={value}
                />
                {activeSubset && (
                    <ActionIcon
                        icon="edit"
                        onClick={() => openSubsetEditor(activeSubset)}
                        tooltip={{ label: 'Edit subset' }}
                        variant="subtle"
                    />
                )}
            </Group>
            <SegmentedControl
                data={MODES}
                fullWidth
                onChange={(value) => setMode(value as TwabbyMode)}
                value={mode}
            />
        </div>
    );
};
