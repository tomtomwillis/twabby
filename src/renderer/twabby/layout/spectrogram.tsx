import clsx from 'clsx';
import { useEffect, useRef } from 'react';

import styles from './spectrogram.module.css';
import { openVisualiserSettings } from './visualiser-settings';

import { useWebAudio } from '/@/renderer/features/player/hooks/use-webaudio';
import { getVisualizerAudioNodes } from '/@/renderer/features/player/utils/get-visualizer-audio-nodes';
import { useAccent, usePlaybackSettings, usePlaybackType } from '/@/renderer/store';
import { usePlayerStatus } from '/@/renderer/store/player.store';
import {
    useVisualiserStore,
    VISUALISER_MODES,
    VisualiserSettings,
} from '/@/renderer/twabby/store/visualiser.store';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { Text } from '/@/shared/components/text/text';
import { PlayerStatus } from '/@/shared/types/types';

/**
 * Bottom-left visualiser: oscilloscope (foobar2000-style), spectrum, spectrogram, vectorscope or
 * level meters, set up in + > Visualiser or by right-clicking it. It taps the same audio nodes as Feishin's visualizer
 * (Web Audio, or mpv's loopback capture) through its own analysers, so nothing is added to the
 * playback path. Click it to switch to the next mode.
 */
export const Spectrogram = () => {
    const { webAudio: enabled } = usePlaybackSettings();

    if (!enabled) {
        return (
            <div className={styles.empty}>
                <Text isMuted size="xs">
                    Turn on Web Audio in Settings → Playback to see the visualiser.
                </Text>
            </div>
        );
    }

    return <Visualiser />;
};

const nextMode = () => {
    const { mode, set } = useVisualiserStore.getState();
    const i = VISUALISER_MODES.findIndex((m) => m.value === mode);
    set({ mode: VISUALISER_MODES[(i + 1) % VISUALISER_MODES.length].value });
};

const Visualiser = () => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const { webAudio } = useWebAudio();
    const playbackType = usePlaybackType();
    const accent = useAccent();
    const isPlaying = usePlayerStatus() === PlayerStatus.PLAYING;
    const background = useVisualiserStore((s) => s.background);
    const mode = useVisualiserStore((s) => s.mode);
    const modeLabel = VISUALISER_MODES.find((m) => m.value === mode)?.label;

    useEffect(() => {
        const canvas = canvasRef.current;
        const context = webAudio?.context;
        const inputs = getVisualizerAudioNodes(webAudio, playbackType);
        if (!canvas || !context) return;

        // One mixed analyser, plus one per channel for the vectorscope and meters.
        const mono = context.createAnalyser();
        mono.fftSize = 8192;
        const splitter = context.createChannelSplitter(2);
        const left = context.createAnalyser();
        const right = context.createAnalyser();
        left.fftSize = right.fftSize = 2048;
        splitter.connect(left, 0);
        splitter.connect(right, 1);
        for (const node of inputs) {
            node.connect(mono);
            node.connect(splitter);
        }

        const g = canvas.getContext('2d')!;
        const state: DrawState = {
            freq: new Float32Array(mono.frequencyBinCount),
            l: new Float32Array(left.fftSize),
            meterPeaks: [0, 0, 0, 0],
            meters: [0, 0],
            mode: null,
            peaks: [],
            r: new Float32Array(right.fftSize),
            time: new Float32Array(mono.fftSize),
        };
        let frame = 0;

        const draw = () => {
            const settings = useVisualiserStore.getState();
            const dpr = window.devicePixelRatio || 1;
            const width = canvas.clientWidth;
            const height = canvas.clientHeight;
            let resized = false;
            if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
                canvas.width = width * dpr;
                canvas.height = height * dpr;
                resized = true;
            }
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            if (state.mode !== settings.mode || resized) {
                g.clearRect(0, 0, width, height);
                state.mode = settings.mode;
                state.peaks = [];
            }

            const live = isPlaying && inputs.length > 0;
            mono.smoothingTimeConstant = settings.smoothing;
            if (live) {
                mono.getFloatTimeDomainData(state.time);
                mono.getFloatFrequencyData(state.freq);
                left.getFloatTimeDomainData(state.l);
                right.getFloatTimeDomainData(state.r);
            } else {
                state.time.fill(0);
                state.freq.fill(-Infinity);
                state.l.fill(0);
                state.r.fill(0);
            }

            const color = settings.color === 'custom' ? settings.customColor : accent;
            const ctx: DrawContext = {
                color,
                dpr,
                g,
                height,
                sampleRate: context.sampleRate,
                settings,
                state,
                style: settings.styles[settings.mode],
                width,
            };
            DRAW[settings.mode](ctx);

            frame = requestAnimationFrame(draw);
        };
        frame = requestAnimationFrame(draw);

        return () => {
            cancelAnimationFrame(frame);
            for (const node of inputs) {
                for (const target of [mono, splitter]) {
                    try {
                        node.disconnect(target);
                    } catch {
                        // already disconnected
                    }
                }
            }
            splitter.disconnect();
        };
    }, [accent, isPlaying, playbackType, webAudio]);

    return (
        <ContextMenu>
            <ContextMenu.Target>
                <canvas
                    className={clsx(styles.scope, styles[background])}
                    onClick={nextMode}
                    ref={canvasRef}
                    title={`${modeLabel} - click for the next mode, right-click for settings`}
                />
            </ContextMenu.Target>
            <ContextMenu.Content>
                <ContextMenu.Item leftIcon="settings" onSelect={openVisualiserSettings}>
                    Visualiser settings…
                </ContextMenu.Item>
                <ContextMenu.Divider />
                {VISUALISER_MODES.map((m) => (
                    <ContextMenu.Item
                        isSelected={m.value === mode}
                        key={m.value}
                        onSelect={() => useVisualiserStore.getState().set({ mode: m.value })}
                    >
                        {m.label}
                    </ContextMenu.Item>
                ))}
            </ContextMenu.Content>
        </ContextMenu>
    );
};

// ---- drawing ---------------------------------------------------------------------------------

interface DrawContext {
    color: string;
    dpr: number;
    g: CanvasRenderingContext2D;
    height: number;
    sampleRate: number;
    settings: VisualiserSettings;
    state: DrawState;
    style: string;
    width: number;
}

interface DrawState {
    freq: Samples;
    l: Samples;
    /** Meter peak-hold values (L, R) and their hold timers. */
    meterPeaks: number[];
    /** Smoothed meter levels (L, R), 0..1. */
    meters: number[];
    mode: null | string;
    /** Spectrum peak caps, 0..1 per bar. */
    peaks: number[];
    r: Samples;
    time: Samples;
}

type Samples = Float32Array<ArrayBuffer>;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Clear, or with afterglow fade what is there towards transparent. */
const fade = ({ g, height, width }: DrawContext, afterglow: number) => {
    if (afterglow <= 0) {
        g.clearRect(0, 0, width, height);
        return;
    }
    g.save();
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = `rgba(0, 0, 0, ${1 - afterglow})`;
    g.fillRect(0, 0, width, height);
    g.restore();
};

const gridLine = ({ g, width }: DrawContext, y: number) => {
    g.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(width, y);
    g.stroke();
};

/** dB to 0..1 over the chosen range (top fixed at -10 dB). */
const level = (db: number, rangeDb: number) => clamp01((db + 10 + rangeDb) / rangeDb);

const MIN_HZ = 30;
const MAX_HZ = 18000;

/** Frequency of a 0..1 position along the axis. */
const freqAt = (t: number, scale: VisualiserSettings['freqScale']) =>
    scale === 'log' ? MIN_HZ * Math.pow(MAX_HZ / MIN_HZ, t) : MIN_HZ + (MAX_HZ - MIN_HZ) * t;

/** The loudest bin between two frequencies (at least one bin), as 0..1. */
const bandLevel = (ctx: DrawContext, from: number, to: number) => {
    const { freq } = ctx.state;
    const hzPerBin = ctx.sampleRate / 2 / freq.length;
    const a = Math.max(0, Math.floor(from / hzPerBin));
    const b = Math.min(freq.length - 1, Math.max(a, Math.ceil(to / hzPerBin)));
    let max = -Infinity;
    for (let i = a; i <= b; i++) if (freq[i] > max) max = freq[i];
    return level(max, ctx.settings.rangeDb);
};

const drawScope = (ctx: DrawContext) => {
    const { color, g, height, settings, state, style, width } = ctx;
    fade(ctx, settings.afterglow);
    gridLine(ctx, height / 2);

    const samples = state.time;
    const span = Math.max(
        32,
        Math.min(samples.length / 2, Math.round((settings.windowMs / 1000) * ctx.sampleRate)),
    );
    let start = 0;
    if (settings.trigger) {
        // A rising zero crossing, so steady tones stand still.
        for (let i = 1; i < samples.length - span; i++) {
            if (samples[i - 1] < 0 && samples[i] >= 0) {
                start = i;
                break;
            }
        }
    }
    const yAt = (x: number) => {
        const v = samples[start + Math.floor((x / width) * span)] ?? 0;
        return height * (1 - clamp01((v * settings.gain * 0.9 + 1) / 2));
    };

    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = settings.lineWidth;
    g.lineJoin = 'round';

    if (style === 'dots') {
        const step = Math.max(1, settings.lineWidth);
        for (let x = 0; x < width; x += step + 1) {
            g.fillRect(x, yAt(x) - step / 2, step, step);
        }
        return;
    }

    g.beginPath();
    for (let x = 0; x < width; x++) {
        if (x === 0) g.moveTo(x, yAt(x));
        else g.lineTo(x, yAt(x));
    }
    if (style === 'filled') {
        g.save();
        g.lineTo(width, height / 2);
        g.lineTo(0, height / 2);
        g.closePath();
        g.globalAlpha = 0.35;
        g.fill();
        g.restore();
    }
    g.stroke();
};

const drawSpectrum = (ctx: DrawContext) => {
    const { color, g, height, settings, state, style, width } = ctx;
    g.clearRect(0, 0, width, height);

    if (style === 'curve') {
        const points = Math.max(16, Math.floor(width / 2));
        g.beginPath();
        g.moveTo(0, height);
        for (let i = 0; i < points; i++) {
            const t0 = i / points;
            const t1 = (i + 1) / points;
            const v = bandLevel(
                ctx,
                freqAt(t0, settings.freqScale),
                freqAt(t1, settings.freqScale),
            );
            g.lineTo(((i + 0.5) / points) * width, height - v * height);
        }
        g.lineTo(width, height);
        g.closePath();
        g.save();
        g.globalAlpha = 0.3;
        g.fillStyle = color;
        g.fill();
        g.restore();
        g.strokeStyle = color;
        g.lineWidth = settings.lineWidth;
        g.lineJoin = 'round';
        g.stroke();
        return;
    }

    const n = settings.bars;
    const slot = width / n;
    const gap = slot > 4 ? Math.max(1, Math.floor(slot * 0.2)) : 0;
    g.fillStyle = color;
    for (let i = 0; i < n; i++) {
        const v = bandLevel(
            ctx,
            freqAt(i / n, settings.freqScale),
            freqAt((i + 1) / n, settings.freqScale),
        );
        const x = i * slot;
        const w = slot - gap;
        if (style === 'led') {
            const seg = 4;
            const lit = Math.round((v * height) / seg);
            for (let s = 0; s < lit; s++) {
                g.globalAlpha = 0.45 + 0.55 * (s / (height / seg));
                g.fillRect(x, height - (s + 1) * seg + 1, w, seg - 1);
            }
            g.globalAlpha = 1;
        } else {
            g.fillRect(x, height - v * height, w, v * height);
        }
        if (settings.peaks) {
            const peak = Math.max(v, (state.peaks[i] ?? 0) - 0.008);
            state.peaks[i] = peak;
            g.fillRect(x, height - peak * height - 2, w, 2);
        }
    }
};

/** 0..1 to an RGB colour, for the spectrogram's colour maps. */
const colorMaps: Record<string, (v: number, accent: number[]) => number[]> = {
    accent: (v, [r, g, b]) => [r * v, g * v, b * v],
    grey: (v) => [255 * v, 255 * v, 255 * v],
    heat: (v) => [
        255 * clamp01(v * 3),
        255 * clamp01(v * 3 - 1),
        255 * clamp01(v < 0.33 ? v * 1.5 : v * 3 - 2),
    ],
    rainbow: (v) => {
        if (v <= 0.02) return [0, 0, 0];
        const h = (1 - v) * 270;
        const f = (k: number) => {
            const kk = (k + h / 60) % 6;
            return 255 * v * (1 - Math.max(0, Math.min(kk, 4 - kk, 1)));
        };
        return [f(5), f(3), f(1)];
    },
};

const rgbCache = new Map<string, number[]>();
/** Any CSS colour as [r, g, b]. */
const toRgb = (color: string) => {
    let rgb = rgbCache.get(color);
    if (!rgb) {
        const c = document.createElement('canvas').getContext('2d')!;
        c.fillStyle = color;
        c.fillRect(0, 0, 1, 1);
        rgb = [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)];
        rgbCache.set(color, rgb);
    }
    return rgb;
};

const drawSpectrogram = (ctx: DrawContext) => {
    const { color, dpr, g, settings, style } = ctx;
    const canvas = g.canvas;
    const w = canvas.width;
    const h = canvas.height;
    const speed = Math.max(1, Math.round(settings.speed * dpr));

    // Scroll left (in device pixels), then paint the new column(s) on the right.
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'copy';
    g.drawImage(canvas, -speed, 0);
    g.restore();

    const column = g.createImageData(speed, h);
    const map = colorMaps[style] ?? colorMaps.heat;
    const accent = toRgb(color);
    for (let y = 0; y < h; y++) {
        const t0 = 1 - (y + 1) / h;
        const t1 = 1 - y / h;
        const v = bandLevel(ctx, freqAt(t0, settings.freqScale), freqAt(t1, settings.freqScale));
        const [r, gg, b] = map(v, accent);
        for (let x = 0; x < speed; x++) {
            const i = (y * speed + x) * 4;
            column.data[i] = r;
            column.data[i + 1] = gg;
            column.data[i + 2] = b;
            column.data[i + 3] = v > 0 ? 255 : 0;
        }
    }
    g.putImageData(column, w - speed, 0);
};

const drawVectorscope = (ctx: DrawContext) => {
    const { color, g, height, settings, state, style, width } = ctx;
    fade(ctx, settings.afterglow);
    const cx = width / 2;
    const cy = height / 2;
    const size = Math.min(width, height) / 2;

    // Mid (L+R) is up, side (L-R) is across: mono is a vertical line.
    g.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(cx, cy - size);
    g.lineTo(cx, cy + size);
    g.moveTo(cx - size, cy);
    g.lineTo(cx + size, cy);
    g.stroke();

    const k = size * settings.gain * 0.7;
    g.fillStyle = color;
    g.strokeStyle = color;
    g.lineWidth = Math.max(0.5, settings.lineWidth / 2);
    g.beginPath();
    for (let i = 0; i < state.l.length; i++) {
        const l = state.l[i];
        const r = state.r[i];
        const x = cx + (r - l) * k;
        const y = cy - (l + r) * k;
        if (style === 'lines') {
            if (i === 0) g.moveTo(x, y);
            else g.lineTo(x, y);
        } else {
            g.rect(x, y, 1, 1);
        }
    }
    if (style === 'lines') g.stroke();
    else g.fill();
};

const METER_FLOOR_DB = -60;

const drawMeters = (ctx: DrawContext) => {
    const { color, g, height, settings, state, style, width } = ctx;
    g.clearRect(0, 0, width, height);
    const vertical = style === 'vertical';

    [state.l, state.r].forEach((samples, ch) => {
        let peak = 0;
        let sum = 0;
        for (let i = 0; i < samples.length; i++) {
            const v = Math.abs(samples[i]);
            if (v > peak) peak = v;
            sum += samples[i] * samples[i];
        }
        const rms = Math.sqrt(sum / samples.length);
        const toLevel = (v: number) =>
            v > 0 ? clamp01((20 * Math.log10(v) - METER_FLOOR_DB) / -METER_FLOOR_DB) : 0;
        const peakLevel = toLevel(peak);
        // Fast attack, slow release.
        state.meters[ch] = Math.max(peakLevel, state.meters[ch] - 0.015);
        const rmsLevel = toLevel(rms);
        if (peakLevel >= state.meterPeaks[ch]) {
            state.meterPeaks[ch] = peakLevel;
            state.meterPeaks[ch + 2] = 60; // hold ~1 s
        } else if (--state.meterPeaks[ch + 2] <= 0) {
            state.meterPeaks[ch] = Math.max(0, state.meterPeaks[ch] - 0.01);
        }

        const gap = 4;
        const lane = ((vertical ? width : height) - gap * 3) / 2;
        const offset = gap + ch * (lane + gap);
        const length = vertical ? height - gap * 2 : width - gap * 2;
        const rect = (from: number, to: number) =>
            vertical
                ? g.fillRect(offset, gap + length * (1 - to), lane, length * (to - from))
                : g.fillRect(gap + length * from, offset, length * (to - from), lane);

        g.fillStyle = 'rgba(255, 255, 255, 0.06)';
        rect(0, 1);
        g.fillStyle = color;
        g.globalAlpha = 0.45;
        rect(0, state.meters[ch]);
        g.globalAlpha = 1;
        rect(0, rmsLevel);
        // Over -3 dB in red.
        const hot = 1 - 3 / -METER_FLOOR_DB;
        if (state.meters[ch] > hot) {
            g.fillStyle = '#ff4d4f';
            rect(hot, state.meters[ch]);
        }
        if (settings.peaks && state.meterPeaks[ch] > 0) {
            g.fillStyle = state.meterPeaks[ch] > hot ? '#ff4d4f' : '#fff';
            const p = state.meterPeaks[ch];
            const thickness = 2 / length;
            rect(Math.max(0, p - thickness), p);
        }
    });

    // dB marks.
    g.fillStyle = 'rgba(255, 255, 255, 0.35)';
    g.font = '9px sans-serif';
    for (const db of [-48, -24, -12, -6, 0]) {
        const t = (db - METER_FLOOR_DB) / -METER_FLOOR_DB;
        if (vertical) g.fillText(`${db}`, width / 2 - 6, 4 + (height - 8) * (1 - t) + 3);
        else g.fillText(`${db}`, 4 + (width - 8) * t - 6, height / 2 + 3);
    }
};

const DRAW: Record<VisualiserSettings['mode'], (ctx: DrawContext) => void> = {
    meters: drawMeters,
    scope: drawScope,
    spectrogram: drawSpectrogram,
    spectrum: drawSpectrum,
    vectorscope: drawVectorscope,
};
