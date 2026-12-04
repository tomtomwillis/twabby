import { useQuery, useQueryClient } from '@tanstack/react-query';
import isElectron from 'is-electron';
import { useEffect, useRef } from 'react';

import { eventEmitter } from '/@/renderer/events/event-emitter';
import { useCurrentServerId } from '/@/renderer/store';
import { TWABBY_ALL_SERVER_ID } from '/@/renderer/twabby/all/all-controller';
import { useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';
import { ItemListKey } from '/@/shared/types/types';

const local = () => (isElectron() ? window.api.twabbyLocal : null);

export const LOCAL_STATUS_KEY = ['twabby', 'local-status'] as const;

/** Library status; polled every second while a scan runs. Refreshes lists when a scan ends. */
export const useLocalStatus = () => {
    const queryClient = useQueryClient();
    const query = useQuery({
        enabled: Boolean(local()),
        queryFn: () => local()!.status(),
        queryKey: LOCAL_STATUS_KEY,
        refetchInterval: (q) => (q.state.data?.scanning ? 1000 : 30_000),
    });

    const wasScanning = useRef(false);
    const scanning = Boolean(query.data?.scanning);
    useEffect(() => {
        if (wasScanning.current && !scanning) {
            queryClient.invalidateQueries({
                predicate: (q) =>
                    q.queryKey[0] === TWABBY_LOCAL_SERVER_ID || q.queryKey[1] === 'local-facets',
            });
            eventEmitter.emit('ITEM_LIST_REFRESH', { key: ItemListKey.ALBUM });
            eventEmitter.emit('ITEM_LIST_REFRESH', { key: ItemListKey.SONG });
        }
        wasScanning.current = scanning;
    }, [queryClient, scanning]);

    return query;
};

export const useLocalFacets = () =>
    useQuery({
        enabled: Boolean(local()),
        queryFn: () => local()!.facets(),
        queryKey: ['twabby', 'local-facets'],
        staleTime: Infinity,
    });

export const useLocalLibraryActions = () => {
    const queryClient = useQueryClient();
    const update = (p: Promise<unknown>) =>
        p.then(() => queryClient.invalidateQueries({ queryKey: LOCAL_STATUS_KEY }));
    return {
        addFolder: () => update(local()!.addFolder()),
        removeFolder: (folder: string) => update(local()!.removeFolder(folder)),
        rescan: () => update(local()!.rescan()),
    };
};

/** The server id the TWABBY panels should query: the local library or the Navidrome server. */
export const useLibraryServerId = () => {
    const library = useTwabbyStore((s) => s.library);
    const currentServerId = useCurrentServerId();
    if (library === 'local') return TWABBY_LOCAL_SERVER_ID;
    if (library === 'all') return TWABBY_ALL_SERVER_ID;
    return currentServerId;
};
