import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import styles from './welcome.module.css';

import { AddServerForm } from '/@/renderer/features/servers/components/add-server-form';
import { AppRoute } from '/@/renderer/router/routes';
import logoUrl from '/@/renderer/twabby/assets/logo.svg';
import { startLocalOnly } from '/@/renderer/twabby/local/local-only';
import { LOCAL_STATUS_KEY, useLocalStatus } from '/@/renderer/twabby/local/use-local-library';
import { useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { Button } from '/@/shared/components/button/button';
import { Divider } from '/@/shared/components/divider/divider';
import { Icon } from '/@/shared/components/icon/icon';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';

/**
 * First start (no music server yet): use music files on this Mac, or connect to a server
 * (Navidrome, Jellyfin or Subsonic, Feishin's own form). Either can be added later in
 * Settings > Libraries.
 */
export const TwabbyWelcome = () => {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { data: status } = useLocalStatus();
    const [busy, setBusy] = useState(false);
    const folders = status?.folders ?? [];

    const openLocal = () => {
        useTwabbyStore.getState().setLibrary('local');
        startLocalOnly();
        navigate(AppRoute.HOME);
    };

    const chooseFolder = async () => {
        setBusy(true);
        try {
            const next = await window.api.twabbyLocal.addFolder();
            queryClient.setQueryData(LOCAL_STATUS_KEY, next);
            if (next.folders.length) openLocal();
        } finally {
            setBusy(false);
        }
    };

    return (
        <Stack className={styles.root} gap="lg">
            <Stack align="center" gap={4}>
                <img alt="" className={styles.logo} src={logoUrl} />
                <Text fw={700} size="xl">
                    Welcome to TWABBY
                </Text>
                <Text isMuted size="sm" ta="center">
                    Where is your music? You can add the other kind later in Settings → Libraries.
                </Text>
            </Stack>

            <div className={styles.card}>
                <Text fw={600}>Music files on this Mac</Text>
                <Text isMuted size="sm">
                    Pick the folders your music is in. TWABBY reads their tags and keeps watching
                    them; your files are not moved or copied. Your Apple Music playlists show up
                    too.
                </Text>
                {folders.length > 0 ? (
                    <Button leftSection={<Icon icon="folder" />} onClick={openLocal}>
                        Open your local library ({folders.length}{' '}
                        {folders.length === 1 ? 'folder' : 'folders'})
                    </Button>
                ) : (
                    <Button
                        leftSection={<Icon icon="folder" />}
                        loading={busy}
                        onClick={chooseFolder}
                    >
                        Choose a music folder…
                    </Button>
                )}
            </div>

            <Divider label="or connect to a music server" labelPosition="center" />

            <div className={styles.card}>
                <Text fw={600}>Music server</Text>
                <Text isMuted size="sm">
                    Navidrome, Jellyfin or a Subsonic-compatible server.
                </Text>
                <AddServerForm onCancel={null} />
            </div>
        </Stack>
    );
};

/** For when servers are saved but none is signed in: use the local library instead. */
export const UseLocalInstead = () => {
    const navigate = useNavigate();
    const { data: status } = useLocalStatus();
    if (!status?.folders.length) return null;
    return (
        <Button
            leftSection={<Icon icon="folder" />}
            onClick={() => {
                useTwabbyStore.getState().setLibrary('local');
                startLocalOnly();
                navigate(AppRoute.HOME);
            }}
            variant="default"
        >
            Use only the local library
        </Button>
    );
};
