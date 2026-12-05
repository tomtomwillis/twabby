/**
 * Local-only use: with no music server, the local library's stand-in "server" is Feishin's
 * current server, so the app runs (Feishin's screens need a current server) and every request
 * goes to the local adapter. TWABBY then shows only the Local library.
 */
import { useAuthStore } from '/@/renderer/store';
import { TWABBY_LOCAL_SERVER } from '/@/renderer/twabby/local/local-server';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';

/** True while no music server is in use (the local stand-in is the current server). */
export const useLocalOnly = () =>
    useAuthStore((s) => s.currentServer?.id === TWABBY_LOCAL_SERVER_ID);

/** Use the local library on its own. */
export const startLocalOnly = () =>
    useAuthStore.getState().actions.setCurrentServer(TWABBY_LOCAL_SERVER);

/**
 * After a server is removed: switch to another saved server, else to local-only when there
 * are local folders, else to none (the welcome screen).
 */
export const pickCurrentAfterRemoval = (hasLocalFolders: boolean) => {
    const { actions, currentServer, serverList } = useAuthStore.getState();
    if (currentServer && currentServer.id in serverList) return;
    if (currentServer?.id === TWABBY_LOCAL_SERVER_ID) return;
    const next = Object.values(serverList)[0];
    if (next) actions.setCurrentServer(next);
    else if (hasLocalFolders) startLocalOnly();
    else actions.setCurrentServer(null);
};
