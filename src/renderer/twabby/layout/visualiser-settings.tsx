import { openModal } from '@mantine/modals';
import { ReactNode } from 'react';

import {
    useVisualiserStore,
    VISUALISER_MODES,
    VISUALISER_STYLES,
    VisualiserMode,
} from '/@/renderer/twabby/store/visualiser.store';
import { Button } from '/@/shared/components/button/button';
import { ColorInput } from '/@/shared/components/color-input/color-input';
import { Group } from '/@/shared/components/group/group';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Select } from '/@/shared/components/select/select';
import { Slider } from '/@/shared/components/slider/slider';
import { Stack } from '/@/shared/components/stack/stack';
import { Switch } from '/@/shared/components/switch/switch';
import { Text } from '/@/shared/components/text/text';

/** Settings for the bottom-left visualiser. Changes show at once, behind the window. */
const VisualiserSettingsForm = () => {
    const s = useVisualiserStore();
    const has = (...modes: VisualiserMode[]) => modes.includes(s.mode);

    return (
        <Stack gap="md">
            <Select
                data={VISUALISER_MODES}
                label="Mode"
                onChange={(v) => v && s.set({ mode: v as VisualiserMode })}
                value={s.mode}
            />
            <Field label={s.mode === 'spectrogram' ? 'Colour map' : 'Style'}>
                <SegmentedControl
                    data={VISUALISER_STYLES[s.mode]}
                    fullWidth
                    onChange={(v) => s.setStyle(s.mode, v)}
                    size="xs"
                    value={s.styles[s.mode]}
                />
            </Field>

            {has('scope') && (
                <>
                    <Range
                        label="Time window"
                        max={100}
                        min={5}
                        onChange={(windowMs) => s.set({ windowMs })}
                        suffix=" ms"
                        value={s.windowMs}
                    />
                    <Switch
                        checked={s.trigger}
                        label="Hold the trace still (trigger on zero crossings)"
                        onChange={(e) => s.set({ trigger: e.currentTarget.checked })}
                    />
                </>
            )}
            {has('scope', 'vectorscope') && (
                <>
                    <Range
                        label="Sensitivity"
                        max={4}
                        min={0.25}
                        onChange={(gain) => s.set({ gain })}
                        step={0.05}
                        suffix="×"
                        value={s.gain}
                    />
                    <Range
                        label="Afterglow"
                        max={0.95}
                        min={0}
                        onChange={(afterglow) => s.set({ afterglow })}
                        percent
                        step={0.05}
                        value={s.afterglow}
                    />
                </>
            )}
            {(has('scope', 'vectorscope') ||
                (has('spectrum') && s.styles.spectrum === 'curve')) && (
                <Range
                    label="Line width"
                    max={4}
                    min={0.5}
                    onChange={(lineWidth) => s.set({ lineWidth })}
                    step={0.25}
                    suffix=" px"
                    value={s.lineWidth}
                />
            )}

            {has('spectrum') && s.styles.spectrum !== 'curve' && (
                <Range
                    label="Bars"
                    max={128}
                    min={8}
                    onChange={(bars) => s.set({ bars })}
                    value={s.bars}
                />
            )}
            {has('spectrum', 'spectrogram') && (
                <>
                    <Range
                        label="Range"
                        max={110}
                        min={30}
                        onChange={(rangeDb) => s.set({ rangeDb })}
                        step={5}
                        suffix=" dB"
                        value={s.rangeDb}
                    />
                    <Range
                        label="Smoothing"
                        max={0.95}
                        min={0}
                        onChange={(smoothing) => s.set({ smoothing })}
                        percent
                        step={0.05}
                        value={s.smoothing}
                    />
                    <Field label="Frequency scale">
                        <SegmentedControl
                            data={[
                                { label: 'Logarithmic', value: 'log' },
                                { label: 'Linear', value: 'linear' },
                            ]}
                            fullWidth
                            onChange={(v) => s.set({ freqScale: v as 'linear' | 'log' })}
                            size="xs"
                            value={s.freqScale}
                        />
                    </Field>
                </>
            )}
            {has('spectrogram') && (
                <Range
                    label="Scroll speed"
                    max={6}
                    min={1}
                    onChange={(speed) => s.set({ speed })}
                    suffix=" px/frame"
                    value={s.speed}
                />
            )}
            {has('spectrum', 'meters') && (
                <Switch
                    checked={s.peaks}
                    label={has('meters') ? 'Peak hold' : 'Peak caps'}
                    onChange={(e) => s.set({ peaks: e.currentTarget.checked })}
                />
            )}

            {!(has('spectrogram') && s.styles.spectrogram !== 'accent') && (
                <Field label="Colour">
                    <Group gap="xs" wrap="nowrap">
                        <SegmentedControl
                            data={[
                                { label: 'Accent', value: 'accent' },
                                { label: 'Custom', value: 'custom' },
                            ]}
                            onChange={(v) => s.set({ color: v as 'accent' | 'custom' })}
                            size="xs"
                            value={s.color}
                        />
                        {s.color === 'custom' && (
                            <ColorInput
                                onChange={(customColor) => s.set({ customColor })}
                                size="xs"
                                style={{ flex: 1 }}
                                value={s.customColor}
                            />
                        )}
                    </Group>
                </Field>
            )}
            <Field label="Background">
                <SegmentedControl
                    data={[
                        { label: 'Black', value: 'black' },
                        { label: 'Theme', value: 'theme' },
                        { label: 'None', value: 'transparent' },
                    ]}
                    fullWidth
                    onChange={(v) => s.set({ background: v as 'black' | 'theme' | 'transparent' })}
                    size="xs"
                    value={s.background}
                />
            </Field>

            <Group justify="space-between">
                <Text isMuted size="xs">
                    Tip: click the visualiser to switch mode, right-click it for this window.
                </Text>
                <Button onClick={s.reset} size="compact-sm" variant="subtle">
                    Reset all
                </Button>
            </Group>
        </Stack>
    );
};

const Field = ({ children, label }: { children: ReactNode; label: string }) => (
    <Stack gap={4}>
        <Text fw={500} size="sm">
            {label}
        </Text>
        {children}
    </Stack>
);

const Range = ({
    label,
    max,
    min,
    onChange,
    percent,
    step = 1,
    suffix = '',
    value,
}: {
    label: string;
    max: number;
    min: number;
    onChange: (value: number) => void;
    percent?: boolean;
    step?: number;
    suffix?: string;
    value: number;
}) => {
    const format = (v: number) => (percent ? `${Math.round(v * 100)}%` : `${v}${suffix}`);
    return (
        <Field label={`${label}: ${format(value)}`}>
            <Slider
                label={format}
                max={max}
                min={min}
                onChange={onChange}
                step={step}
                value={value}
            />
        </Field>
    );
};

export const openVisualiserSettings = () =>
    openModal({
        children: <VisualiserSettingsForm />,
        size: 'md',
        title: 'Visualiser',
    });
