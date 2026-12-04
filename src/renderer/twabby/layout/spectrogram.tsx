import { useEffect, useRef } from 'react';

import styles from './spectrogram.module.css';

import { useWebAudio } from '/@/renderer/features/player/hooks/use-webaudio';
import { getVisualizerAudioNodes } from '/@/renderer/features/player/utils/get-visualizer-audio-nodes';
import { useAccent, usePlaybackSettings, usePlaybackType } from '/@/renderer/store';
import { usePlayerStatus } from '/@/renderer/store/player.store';
import { Text } from '/@/shared/components/text/text';
import { PlayerStatus } from '/@/shared/types/types';

/**
 * Bottom-left oscilloscope, like foobar2000's: the waveform of what is playing, drawn as one
 * line (channels mixed). It taps the same audio nodes as Feishin's visualizer (Web Audio, or
 * mpv's loopback capture) through its own analyser, so nothing is added to the playback path.
 */
export const Spectrogram = () => {
    const { webAudio: enabled } = usePlaybackSettings();

    if (!enabled) {
        return (
            <div className={styles.empty}>
                <Text isMuted size="xs">
                    Turn on Web Audio in Settings → Playback to see the oscilloscope.
                </Text>
            </div>
        );
    }

    return <Oscilloscope />;
};

const Oscilloscope = () => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const { webAudio } = useWebAudio();
    const playbackType = usePlaybackType();
    const accent = useAccent();
    const isPlaying = usePlayerStatus() === PlayerStatus.PLAYING;

    useEffect(() => {
        const canvas = canvasRef.current;
        const context = webAudio?.context;
        const inputs = getVisualizerAudioNodes(webAudio, playbackType);
        if (!canvas || !context) return;

        const analyser = context.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0;
        for (const node of inputs) node.connect(analyser);
        const samples = new Float32Array(analyser.fftSize);
        const g = canvas.getContext('2d')!;
        let frame = 0;

        const draw = () => {
            const dpr = window.devicePixelRatio || 1;
            const width = canvas.clientWidth;
            const height = canvas.clientHeight;
            if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
                canvas.width = width * dpr;
                canvas.height = height * dpr;
            }
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            g.clearRect(0, 0, width, height);

            // Faint centre line, then the waveform.
            g.strokeStyle = 'rgba(255, 255, 255, 0.08)';
            g.lineWidth = 1;
            g.beginPath();
            g.moveTo(0, height / 2);
            g.lineTo(width, height / 2);
            g.stroke();

            if (isPlaying && inputs.length) analyser.getFloatTimeDomainData(samples);
            else samples.fill(0);

            // Start on a rising zero crossing so the trace stands still for steady tones.
            let start = 0;
            const span = Math.min(samples.length / 2, 1024);
            for (let i = 1; i < samples.length - span; i++) {
                if (samples[i - 1] < 0 && samples[i] >= 0) {
                    start = i;
                    break;
                }
            }

            g.strokeStyle = accent;
            g.lineWidth = 1.5;
            g.lineJoin = 'round';
            g.beginPath();
            for (let x = 0; x < width; x++) {
                const v = samples[start + Math.floor((x / width) * span)] ?? 0;
                const y = height / 2 - v * (height / 2) * 0.9;
                if (x === 0) g.moveTo(x, y);
                else g.lineTo(x, y);
            }
            g.stroke();

            frame = requestAnimationFrame(draw);
        };
        frame = requestAnimationFrame(draw);

        return () => {
            cancelAnimationFrame(frame);
            for (const node of inputs) {
                try {
                    node.disconnect(analyser);
                } catch {
                    // already disconnected
                }
            }
        };
    }, [accent, isPlaying, playbackType, webAudio]);

    return <canvas className={styles.scope} ref={canvasRef} />;
};
