import { persist } from 'zustand/middleware';
import { createWithEqualityFn } from 'zustand/traditional';

/** What the bottom-left visualiser shows. */
export type VisualiserMode = 'meters' | 'scope' | 'spectrogram' | 'spectrum' | 'vectorscope';

export const VISUALISER_MODES: { label: string; value: VisualiserMode }[] = [
    { label: 'Oscilloscope', value: 'scope' },
    { label: 'Spectrum', value: 'spectrum' },
    { label: 'Spectrogram', value: 'spectrogram' },
    { label: 'Vectorscope', value: 'vectorscope' },
    { label: 'Level meters', value: 'meters' },
];

/** How each mode is drawn (the "type" within a mode). */
export const VISUALISER_STYLES: Record<VisualiserMode, { label: string; value: string }[]> = {
    meters: [
        { label: 'Horizontal', value: 'horizontal' },
        { label: 'Vertical', value: 'vertical' },
    ],
    scope: [
        { label: 'Line', value: 'line' },
        { label: 'Filled', value: 'filled' },
        { label: 'Dots', value: 'dots' },
    ],
    spectrogram: [
        { label: 'Accent', value: 'accent' },
        { label: 'Heat', value: 'heat' },
        { label: 'Rainbow', value: 'rainbow' },
        { label: 'Grey', value: 'grey' },
    ],
    spectrum: [
        { label: 'Bars', value: 'bars' },
        { label: 'LED', value: 'led' },
        { label: 'Curve', value: 'curve' },
    ],
    vectorscope: [
        { label: 'Dots', value: 'dots' },
        { label: 'Lines', value: 'lines' },
    ],
};

export interface VisualiserSettings {
    /** 0 = clear every frame, up to 0.95 = long trails (scope, vectorscope). */
    afterglow: number;
    background: 'black' | 'theme' | 'transparent';
    /** Spectrum bar count. */
    bars: number;
    color: 'accent' | 'custom';
    customColor: string;
    /** Spectrum/spectrogram frequency axis. */
    freqScale: 'linear' | 'log';
    /** Amplitude multiplier (scope, vectorscope). */
    gain: number;
    lineWidth: number;
    mode: VisualiserMode;
    /** Spectrum peak caps / meter peak hold. */
    peaks: boolean;
    /** Spectrum/spectrogram dynamic range in dB (the floor is -10 dB minus this). */
    rangeDb: number;
    /** Spectrum smoothing (Web Audio analyser smoothingTimeConstant). */
    smoothing: number;
    /** Spectrogram scroll speed, px per frame. */
    speed: number;
    /** Per mode: one of VISUALISER_STYLES[mode]. */
    styles: Record<VisualiserMode, string>;
    /** Oscilloscope: hold the trace still on a rising zero crossing. */
    trigger: boolean;
    /** Oscilloscope time window, ms. */
    windowMs: number;
}

export const VISUALISER_DEFAULTS: VisualiserSettings = {
    afterglow: 0,
    background: 'black',
    bars: 48,
    color: 'accent',
    customColor: '#4fc3f7',
    freqScale: 'log',
    gain: 1,
    lineWidth: 1.5,
    mode: 'scope',
    peaks: true,
    rangeDb: 80,
    smoothing: 0.7,
    speed: 1,
    styles: {
        meters: 'horizontal',
        scope: 'line',
        spectrogram: 'heat',
        spectrum: 'bars',
        vectorscope: 'dots',
    },
    trigger: true,
    windowMs: 25,
};

interface VisualiserState extends VisualiserSettings {
    reset: () => void;
    set: (settings: Partial<VisualiserSettings>) => void;
    setStyle: (mode: VisualiserMode, style: string) => void;
}

export const useVisualiserStore = createWithEqualityFn<VisualiserState>()(
    persist(
        (set) => ({
            ...VISUALISER_DEFAULTS,
            reset: () => set({ ...VISUALISER_DEFAULTS }),
            set: (settings) => set(settings),
            setStyle: (mode, style) => set((s) => ({ styles: { ...s.styles, [mode]: style } })),
        }),
        {
            merge: (persisted, current) => {
                const saved = (persisted ?? {}) as Partial<VisualiserSettings>;
                return {
                    ...current,
                    ...saved,
                    styles: { ...current.styles, ...saved.styles },
                };
            },
            name: 'twabby-visualiser',
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            partialize: ({ reset, set, setStyle, ...settings }) => settings,
            version: 1,
        },
    ),
);
