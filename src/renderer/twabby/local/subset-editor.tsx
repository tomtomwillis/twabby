import { closeAllModals, openModal } from '@mantine/modals';
import { nanoid } from 'nanoid';
import { useState } from 'react';

import styles from './local-library-settings.module.css';

import { useLocalFacets, useLocalStatus } from '/@/renderer/twabby/local/use-local-library';
import { useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { MultiSelect } from '/@/shared/components/multi-select/multi-select';
import { NumberInput } from '/@/shared/components/number-input/number-input';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { LocalSubset } from '/@/shared/types/twabby-local';

const num = (v: number | string) => (typeof v === 'number' && v > 0 ? v : undefined);
const orUndefined = (list: string[]) => (list.length ? list : undefined);

/**
 * Make or change a local subset: a named part of the local library (files under some folders,
 * optionally only those with certain My Tags, genres or BPM). It appears in the library menu.
 */
const SubsetEditor = ({ subset }: { subset?: LocalSubset }) => {
    const { data: status } = useLocalStatus();
    const { data: facets } = useLocalFacets();
    const saveSubset = useTwabbyStore((s) => s.saveSubset);
    const deleteSubset = useTwabbyStore((s) => s.deleteSubset);
    const setLibrary = useTwabbyStore((s) => s.setLibrary);

    const [name, setName] = useState(subset?.name ?? '');
    const [folders, setFolders] = useState<string[]>(subset?.folders ?? []);
    const [myTags, setMyTags] = useState<string[]>(subset?.filter.myTags ?? []);
    const [genres, setGenres] = useState<string[]>(subset?.filter.genres ?? []);
    const [minBpm, setMinBpm] = useState(subset?.filter.minBpm);
    const [maxBpm, setMaxBpm] = useState(subset?.filter.maxBpm);

    const libraryFolders = status?.folders ?? [];
    const outside = folders.filter((f) => !libraryFolders.some((root) => f.startsWith(root)));

    const pick = async () => {
        const picked = await window.api.twabbyLocal.pickFolders();
        setFolders((prev) => [...new Set([...picked, ...prev])]);
    };

    const save = () => {
        const next: LocalSubset = {
            filter: {
                genres: orUndefined(genres),
                maxBpm,
                minBpm,
                myTags: orUndefined(myTags),
            },
            folders,
            id: subset?.id ?? nanoid(8),
            name: name.trim(),
        };
        saveSubset(next);
        setLibrary('local', next.id);
        closeAllModals();
    };

    const options = (list?: { count: number; name: string }[]) =>
        (list ?? []).map((f) => ({ label: `${f.name} (${f.count})`, value: f.name }));

    return (
        <Stack gap="md">
            <Text size="sm">
                A subset is part of your local library, shown as its own entry in the library menu.
                Leave a section empty to not limit by it.
            </Text>
            <TextInput
                autoFocus
                label="Name"
                onChange={(e) => setName(e.currentTarget.value)}
                placeholder="e.g. DJ crate"
                value={name}
            />
            <Stack gap={4}>
                <Text fw={500} size="sm">
                    Folders
                </Text>
                {folders.length === 0 && (
                    <Text isMuted size="xs">
                        All local folders
                    </Text>
                )}
                {folders.map((folder) => (
                    <Group className={styles.folder} gap="xs" key={folder} wrap="nowrap">
                        <Text className={styles.path} size="sm" title={folder}>
                            {folder}
                        </Text>
                        <ActionIcon
                            icon="x"
                            onClick={() => setFolders((prev) => prev.filter((f) => f !== folder))}
                            size="sm"
                            tooltip={{ label: 'Remove' }}
                            variant="subtle"
                        />
                    </Group>
                ))}
                {outside.length > 0 && (
                    <Text c="orange" size="xs">
                        Not inside a library folder, so nothing there is indexed:{' '}
                        {outside.join(', ')}
                    </Text>
                )}
                <Group>
                    <Button onClick={pick} size="compact-sm" variant="default">
                        Choose folders…
                    </Button>
                </Group>
            </Stack>
            <MultiSelect
                clearable
                data={options(facets?.myTags)}
                label="Only tracks with any of these My Tags"
                onChange={setMyTags}
                searchable
                value={myTags}
            />
            <MultiSelect
                clearable
                data={options(facets?.genres)}
                label="Only these genres"
                onChange={setGenres}
                searchable
                value={genres}
            />
            <Group gap="xs" grow>
                <NumberInput
                    hideControls
                    label="BPM from"
                    onChange={(v) => setMinBpm(num(v))}
                    value={minBpm ?? ''}
                />
                <NumberInput
                    hideControls
                    label="to"
                    onChange={(v) => setMaxBpm(num(v))}
                    value={maxBpm ?? ''}
                />
            </Group>
            <Group justify="space-between">
                {subset ? (
                    <Button
                        color="red"
                        onClick={() => {
                            deleteSubset(subset.id);
                            closeAllModals();
                        }}
                        variant="subtle"
                    >
                        Delete subset
                    </Button>
                ) : (
                    <span />
                )}
                <Group gap="xs">
                    <Button onClick={() => closeAllModals()} variant="default">
                        Cancel
                    </Button>
                    <Button disabled={!name.trim()} onClick={save} variant="filled">
                        Save
                    </Button>
                </Group>
            </Group>
        </Stack>
    );
};

export const openSubsetEditor = (subset?: LocalSubset) =>
    openModal({
        children: <SubsetEditor subset={subset} />,
        size: 'lg',
        title: subset ? `Edit subset · ${subset.name}` : 'New local subset',
    });
