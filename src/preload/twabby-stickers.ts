import type { TwabbyStickerSnapshot } from '/@/shared/types/twabby-stickers';

import { ipcRenderer } from 'electron';

export const twabbyStickers = {
    cached: (): Promise<TwabbyStickerSnapshot> => ipcRenderer.invoke('twabby-stickers-cached'),
    setToken: (token: null | string): Promise<void> =>
        ipcRenderer.invoke('twabby-stickers-set-token', token),
    sync: (): Promise<TwabbyStickerSnapshot> => ipcRenderer.invoke('twabby-stickers-sync'),
};
