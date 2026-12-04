import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';

import { AppRoute } from '/@/renderer/router/routes';
import { ItemRef, TwabbyMode, useTwabbyStore } from '/@/renderer/twabby/store/twabby.store';

interface HistoryState {
    twabby?: { mode: TwabbyMode; selectedAlbum: ItemRef | null };
}

const snapshot = () => {
    const { mode, selectedAlbum } = useTwabbyStore.getState();
    return { twabby: { mode, selectedAlbum } };
};

/**
 * Makes mode switches and album selections browser-history steps, so Back/Forward move
 * between them (and back from Feishin pages like Settings).
 * Each history entry carries the TWABBY state; going back restores it.
 */
export const useTwabbyHistory = () => {
    const location = useLocation();
    const navigationType = useNavigationType();
    const navigate = useNavigate();
    const restoring = useRef(false);
    const searchRef = useRef(location.search);
    searchRef.current = location.search;

    // On every location change: restore the entry's state on Back/Forward, or stamp the
    // current state onto entries that have none (first visit, filter changes).
    useEffect(() => {
        const saved = (location.state as HistoryState | null)?.twabby;
        if (saved && navigationType === 'POP') {
            restoring.current = true;
            useTwabbyStore.setState(saved);
            restoring.current = false;
        } else if (!saved) {
            navigate(
                { pathname: AppRoute.TWABBY, search: location.search },
                { replace: true, state: snapshot() },
            );
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.key]);

    // A user-made mode/album change pushes a new history entry.
    useEffect(
        () =>
            useTwabbyStore.subscribe((state, prev) => {
                if (restoring.current) return;
                const modeChanged = state.mode !== prev.mode;
                const albumChanged = state.selectedAlbum?.id !== prev.selectedAlbum?.id;
                if (!modeChanged && !albumChanged) return;
                navigate(
                    { pathname: AppRoute.TWABBY, search: searchRef.current },
                    { state: snapshot() },
                );
            }),
        [navigate],
    );
};
