import { openModal } from '@mantine/modals';

import styles from './local-library-settings.module.css';

import { useLocalLibraryActions, useLocalStatus } from '/@/renderer/twabby/local/use-local-library';
import { formatDateRelative } from '/@/renderer/utils/format';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Progress } from '/@/shared/components/progress/progress';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';

export const LocalScanStatus = () => {
    const { data } = useLocalStatus();
    if (!data) return null;

    if (data.scanning) {
        const { processed = 0, total = 0 } = data.progress ?? {};
        return (
            <Stack gap={4}>
                <Text size="sm">
                    Scanning…{' '}
                    {total ? `${processed.toLocaleString()} / ${total.toLocaleString()} files` : ''}
                </Text>
                <Progress value={total ? (processed / total) * 100 : 0} />
            </Stack>
        );
    }

    return (
        <Text c={data.error ? 'red' : undefined} size="sm">
            {data.error
                ? `Last scan failed: ${data.error}`
                : `${data.trackCount.toLocaleString()} tracks in ${data.albumCount.toLocaleString()} albums${
                      data.lastScanAt
                          ? `, scanned ${formatDateRelative(new Date(data.lastScanAt).toISOString())}`
                          : ''
                  }.`}
        </Text>
    );
};

const LocalLibrarySettings = () => {
    const { data } = useLocalStatus();
    const { addFolder, removeFolder, rescan } = useLocalLibraryActions();

    return (
        <Stack gap="md">
            <Text size="sm">
                TWABBY reads tags from the files in these folders (including sub-folders) and keeps
                watching them for changes. Your files are not moved or copied.
            </Text>
            <LocalScanStatus />
            <Stack gap={4}>
                {data?.folders.length === 0 && (
                    <Text isMuted size="sm">
                        No folders yet.
                    </Text>
                )}
                {data?.folders.map((folder) => (
                    <Group className={styles.folder} gap="xs" key={folder} wrap="nowrap">
                        <Text className={styles.path} size="sm" title={folder}>
                            {folder}
                        </Text>
                        <ActionIcon
                            icon="delete"
                            onClick={() => removeFolder(folder)}
                            size="sm"
                            tooltip={{ label: 'Remove from library (files stay on disk)' }}
                            variant="subtle"
                        />
                    </Group>
                ))}
            </Stack>
            <Group justify="space-between">
                <Button
                    disabled={!data?.folders.length || data.scanning}
                    onClick={rescan}
                    variant="default"
                >
                    Rescan
                </Button>
                <Button onClick={addFolder} variant="filled">
                    Add folder…
                </Button>
            </Group>
        </Stack>
    );
};

export const openLocalLibrarySettings = () =>
    openModal({ children: <LocalLibrarySettings />, size: 'lg', title: 'Local library' });
