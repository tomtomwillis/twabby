import { persist } from 'zustand/middleware';
import { createWithEqualityFn } from 'zustand/traditional';

import { songKey } from '/@/renderer/twabby/drag/songs-dnd';
import { Song } from '/@/shared/types/domain-types';

/** Track Hold: a persisted scratch list of tracks (any library), de-duplicated. */
interface TrackHoldState {
    add: (songs: Song[]) => number;
    clear: () => void;
    remove: (keys: string[]) => void;
    songs: Song[];
}

export const useTrackHoldStore = createWithEqualityFn<TrackHoldState>()(
    persist(
        (set, get) => ({
            add: (songs) => {
                const have = new Set(get().songs.map(songKey));
                const fresh = songs.filter((s) => {
                    const key = songKey(s);
                    if (have.has(key)) return false;
                    have.add(key);
                    return true;
                });
                if (fresh.length) set({ songs: [...get().songs, ...fresh] });
                return fresh.length;
            },
            clear: () => set({ songs: [] }),
            remove: (keys) => {
                const drop = new Set(keys);
                set({ songs: get().songs.filter((s) => !drop.has(songKey(s))) });
            },
            songs: [],
        }),
        { name: 'twabby-track-hold', version: 1 },
    ),
);
