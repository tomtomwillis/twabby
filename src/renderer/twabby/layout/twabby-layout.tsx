import clsx from 'clsx';
import { CSSProperties, PointerEvent as ReactPointerEvent, useEffect, useRef } from 'react';

import styles from './twabby-layout.module.css';

import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { FullScreenOverlay } from '/@/renderer/layouts/default-layout/full-screen-overlay';
import { FullScreenVisualizerOverlay } from '/@/renderer/layouts/default-layout/full-screen-visualizer-overlay';
import { WindowBar } from '/@/renderer/layouts/window-bar';
import { useSettingsStoreActions, useSideQueueType } from '/@/renderer/store';
import { useWindowBarStyle } from '/@/renderer/store/settings.store';
import { BottomBar } from '/@/renderer/twabby/layout/bottom-bar';
import { ShellHeader } from '/@/renderer/twabby/layout/shell-header';
import { TrackHold } from '/@/renderer/twabby/layout/track-hold';
import { useLinkInterceptor } from '/@/renderer/twabby/layout/use-link-interceptor';
import { useTwabbyHistory } from '/@/renderer/twabby/layout/use-twabby-history';
import { useLocalOnly } from '/@/renderer/twabby/local/local-only';
import { useLocalStatus } from '/@/renderer/twabby/local/use-local-library';
import { MODE_PANELS } from '/@/renderer/twabby/modes/mode-panels';
import {
    useTwabbyMode,
    useTwabbyShellStore,
    useTwabbyStore,
} from '/@/renderer/twabby/store/twabby.store';
import { Platform } from '/@/shared/types/types';

export const TwabbyLayout = () => {
    const mode = useTwabbyMode();
    const windowBarStyle = useWindowBarStyle();
    const sideQueueType = useSideQueueType();
    const { setSettings } = useSettingsStoreActions();
    const { Center, Left, Right } = MODE_PANELS[mode];
    const interceptLinks = useLinkInterceptor();
    const leftWidth = useTwabbyStore((s) => s.leftWidth);
    const rightWidth = useTwabbyStore((s) => s.rightWidths[mode]);
    useTwabbyHistory();
    useLocalStatus();

    // Start in the library chosen in Settings > Libraries (unless it is "the last one used").
    useEffect(() => {
        const { setLibrary, startupLibrary } = useTwabbyStore.getState();
        if (startupLibrary !== 'last') setLibrary(startupLibrary);
    }, []);

    // With no music server, only the local library can be shown.
    const localOnly = useLocalOnly();
    const library = useTwabbyStore((s) => s.library);
    useEffect(() => {
        if (localOnly && library !== 'local') useTwabbyStore.getState().setLibrary('local');
    }, [library, localOnly]);

    useEffect(() => {
        useTwabbyShellStore.setState({ mounted: true });
        return () => useTwabbyShellStore.setState({ mounted: false });
    }, []);

    // TWABBY has no side queue column: "Up next" lives in the player bar's queue popover.
    useEffect(() => {
        if (sideQueueType !== 'sideDrawerQueue') {
            setSettings({ general: { sideQueueType: 'sideDrawerQueue' } });
        }
    }, [setSettings, sideQueueType]);

    return (
        <>
            <div
                className={clsx(styles.layout, styles[mode], {
                    [styles.withWindowBar]:
                        windowBarStyle === Platform.MACOS || windowBarStyle === Platform.WINDOWS,
                })}
                id="twabby-layout"
                onClickCapture={interceptLinks}
                style={
                    {
                        ...(leftWidth ? { '--tw-left': `${leftWidth}px` } : {}),
                        ...(rightWidth ? { '--tw-right': `${rightWidth}px` } : {}),
                    } as CSSProperties
                }
            >
                <WindowBar />
                <aside className={styles.left}>
                    <ShellHeader />
                    <div className={styles.leftBody}>
                        <Left />
                    </div>
                    <ColumnResizer side="left" />
                </aside>
                <main className={styles.center}>
                    <Center />
                </main>
                <aside className={styles.right}>
                    <div className={styles.rightBody}>
                        <Right />
                    </div>
                    <TrackHold />
                    <ColumnResizer side="right" />
                </aside>
                {/* Full player / visualizer cover the panels only, so the bottom bar's
                    controls and spectrogram stay visible underneath. */}
                <div className={styles.overlays}>
                    <FullScreenVisualizerOverlay />
                    <FullScreenOverlay />
                </div>
                <BottomBar />
            </div>
            <ContextMenuController.Root />
        </>
    );
};

const MIN_WIDTH = 220;

/**
 * Drag a side column's inner edge to resize it; double-click resets. The left width is shared by
 * all modes, the right one is kept per mode (their defaults differ).
 */
const ColumnResizer = ({ side }: { side: 'left' | 'right' }) => {
    const mode = useTwabbyMode();
    const setLeftWidth = useTwabbyStore((s) => s.setLeftWidth);
    const setRightWidth = useTwabbyStore((s) => s.setRightWidth);
    const setWidth = (width: null | number) =>
        side === 'left' ? setLeftWidth(width) : setRightWidth(mode, width);
    const lastPress = useRef(0);
    const dragging = useRef(false);

    const down = (e: ReactPointerEvent<HTMLDivElement>) => {
        e.preventDefault();
        // A second press soon after the first (a double-click) resets instead of dragging.
        // (Pointer events carry no click count, and preventDefault stops dblclick.)
        const now = performance.now();
        if (now - lastPress.current < 400) {
            lastPress.current = 0;
            setWidth(null);
            return;
        }
        lastPress.current = now;
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        document.body.style.cursor = 'col-resize';
    };

    const move = (e: ReactPointerEvent<HTMLDivElement>) => {
        if (!dragging.current) return;
        const max = Math.max(MIN_WIDTH, Math.min(720, window.innerWidth * 0.45));
        const wanted = side === 'left' ? e.clientX : window.innerWidth - e.clientX;
        setWidth(Math.round(Math.min(max, Math.max(MIN_WIDTH, wanted))));
    };

    const end = () => {
        dragging.current = false;
        document.body.style.cursor = '';
    };

    return (
        <div
            className={clsx(
                styles.resizer,
                side === 'left' ? styles.resizerLeft : styles.resizerRight,
            )}
            onLostPointerCapture={end}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={end}
            role="separator"
            title="Drag to resize, double-click to reset"
        />
    );
};
