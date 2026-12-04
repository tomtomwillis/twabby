import {
    useFullScreenPlayerStore,
    usePlaybackSettings,
    useShowVisualizerInSidebar,
} from '/@/renderer/store';
import { useTwabbyShellStore } from '/@/renderer/twabby/store/twabby.store';

export function useIsLocalVisualizerSurfaceVisible(): boolean {
    const { webAudio: webAudioEnabled } = usePlaybackSettings();
    const showVisualizerInSidebar = useShowVisualizerInSidebar();
    const { activeTab, expanded, visualizerExpanded } = useFullScreenPlayerStore();
    const twabbySpectrogram = useTwabbyShellStore((s) => s.mounted) && webAudioEnabled;

    const sidebarVisualizer = showVisualizerInSidebar && webAudioEnabled;
    const fullScreenPlayerVisualizerTab = expanded && activeTab === 'visualizer' && webAudioEnabled;
    const fullScreenVisualizerOverlay = visualizerExpanded && webAudioEnabled;

    return (
        twabbySpectrogram ||
        sidebarVisualizer ||
        fullScreenPlayerVisualizerTab ||
        fullScreenVisualizerOverlay
    );
}
