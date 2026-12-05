import { openModal } from '@mantine/modals';
import { useState } from 'react';

import { useStickerActions, useStickerSnapshot } from '/@/renderer/twabby/stickers/use-stickers';
import { formatDateRelative } from '/@/renderer/utils/format';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { PasswordInput } from '/@/shared/components/password-input/password-input';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { TWABBY_STICKERS_NO_TOKEN } from '/@/shared/types/twabby-stickers';

const YabbyVilleSettings = () => {
    const { data, isFetching } = useStickerSnapshot();
    const { resync, setToken } = useStickerActions();
    const [token, setTokenValue] = useState('');
    const [saving, setSaving] = useState(false);

    const save = async (value: null | string) => {
        setSaving(true);
        try {
            await setToken(value);
            setTokenValue('');
        } finally {
            setSaving(false);
        }
    };

    const status = (() => {
        if (!data) return isFetching ? 'Syncing…' : 'Not synced yet.';
        if (data.error === TWABBY_STICKERS_NO_TOKEN) return 'No token saved.';
        const summary = `${data.stickers.length} stickers${
            data.fetchedAt
                ? `, synced ${formatDateRelative(new Date(data.fetchedAt).toISOString())}`
                : ''
        }.`;
        return data.error
            ? `Sync failed: ${data.error} Showing the cached copy (${summary})`
            : summary;
    })();

    return (
        <Stack gap="md">
            <Text size="sm">
                Make a token on YabbyVille under Profile → Account settings → Yeishin tokens, then
                paste it here. It is read-only and stored in the macOS Keychain.
            </Text>
            <Text
                c={data?.error && data.error !== TWABBY_STICKERS_NO_TOKEN ? 'red' : undefined}
                size="sm"
            >
                {status}
            </Text>
            <PasswordInput
                label={data?.hasToken ? 'Replace token' : 'Token'}
                onChange={(e) => setTokenValue(e.currentTarget.value)}
                value={token}
            />
            <Group justify="space-between">
                <Button
                    disabled={!data?.hasToken || saving}
                    onClick={() => save(null)}
                    variant="subtle"
                >
                    Remove token
                </Button>
                <Group gap="xs">
                    <Button
                        disabled={!data?.hasToken}
                        loading={isFetching && !saving}
                        onClick={() => resync()}
                        variant="default"
                    >
                        Sync now
                    </Button>
                    <Button
                        disabled={!token.trim()}
                        loading={saving}
                        onClick={() => save(token)}
                        variant="filled"
                    >
                        Save token
                    </Button>
                </Group>
            </Group>
        </Stack>
    );
};

export const openYabbyVilleSettings = () =>
    openModal({ children: <YabbyVilleSettings />, title: 'YabbyVille stickers' });
