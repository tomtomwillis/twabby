import type { FilterCategory } from '/@/renderer/twabby/filters/filter-panel';

/**
 * The Format filters (Track mode): file type and bitrate. Local files can match several of
 * each; Navidrome (and so All) filters its `suffix` / `bit_rate` fields by one value.
 */
export const formatLabel = (ext: string) => ext.toUpperCase();
export const bitrateLabel = (kbps: number | string) => `${kbps} kbps`;

/** Navidrome can't list the values it has, so offer the usual ones. */
const REMOTE_FORMATS = ['mp3', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'aiff', 'wma'];
const REMOTE_BITRATES = [320, 256, 192, 160, 128];

export const formatCategories = ({
    bitrates,
    formats,
    onBitrates,
    onFormats,
    selectedBitrates,
    selectedFormats,
    single,
}: {
    /** Values with counts (local); omitted = the usual Navidrome values. */
    bitrates?: { count: number; name: string }[];
    formats?: { count: number; name: string }[];
    onBitrates: (selected: number[]) => void;
    onFormats: (selected: string[]) => void;
    selectedBitrates: number[];
    selectedFormats: string[];
    single?: boolean;
}): FilterCategory[] => [
    {
        key: 'format',
        kind: 'values',
        label: 'Format',
        onChange: onFormats,
        selected: selectedFormats,
        single,
        values: (formats ?? REMOTE_FORMATS.map((name) => ({ count: null, name }))).map((f) => ({
            count: f.count,
            label: formatLabel(f.name),
            value: f.name,
        })),
    },
    {
        key: 'bitrate',
        kind: 'values',
        label: 'Bitrate',
        more: true,
        onChange: (selected) => onBitrates(selected.map(Number)),
        selected: selectedBitrates.map(String),
        single,
        values: (bitrates ?? REMOTE_BITRATES.map((b) => ({ count: null, name: String(b) }))).map(
            (b) => ({ count: b.count, label: bitrateLabel(b.name), value: b.name }),
        ),
    },
];
