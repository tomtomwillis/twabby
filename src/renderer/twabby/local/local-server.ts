import { ServerListItemWithCredential, ServerType } from '/@/shared/types/domain-types';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';

/**
 * Stand-in "server" for the local library, returned by getServerById so Feishin code that looks
 * up a track's server finds one. Its API calls never reach a real server: the controller
 * wrapper sends them to the local adapter.
 */
export const TWABBY_LOCAL_SERVER: ServerListItemWithCredential = {
    credential: '',
    features: {},
    id: TWABBY_LOCAL_SERVER_ID,
    name: 'Local files',
    type: ServerType.NAVIDROME,
    url: 'http://127.0.0.1',
    userId: null,
    username: '',
};

/** Stand-in "server" for the "All" library (Navidrome + local, merged). */
export const TWABBY_ALL_SERVER: ServerListItemWithCredential = {
    ...TWABBY_LOCAL_SERVER,
    id: 'twabby-all',
    name: 'All libraries',
};
