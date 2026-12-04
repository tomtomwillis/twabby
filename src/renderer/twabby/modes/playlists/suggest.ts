import { Song } from '/@/shared/types/domain-types';

/** Camelot wheel position for a key written as Camelot ("8A"), Open Key ("1m") or by name. */
const NAMES: Record<string, string> = {
    a: '11B',
    'a#': '6B',
    'a#m': '3A',
    ab: '4B',
    abm: '1A',
    am: '8A',
    b: '1B',
    bb: '6B',
    bbm: '3A',
    bm: '10A',
    c: '8B',
    'c#': '3B',
    'c#m': '12A',
    cm: '5A',
    d: '10B',
    'd#': '5B',
    'd#m': '2A',
    db: '3B',
    dbm: '12A',
    dm: '7A',
    e: '12B',
    eb: '5B',
    ebm: '2A',
    em: '9A',
    f: '7B',
    'f#': '2B',
    'f#m': '11A',
    fm: '4A',
    g: '9B',
    'g#': '4B',
    'g#m': '1A',
    gb: '2B',
    gbm: '11A',
    gm: '6A',
};

export const toCamelot = (key?: null | string): null | { letter: 'A' | 'B'; num: number } => {
    if (!key) return null;
    const k = key.trim().toLowerCase().replace(/\s+/g, '').replace('♯', '#').replace('♭', 'b');
    let m = /^(\d{1,2})([ab])$/.exec(k);
    if (m) return { letter: m[2].toUpperCase() as 'A' | 'B', num: Number(m[1]) };
    m = /^(\d{1,2})([dm])$/.exec(k); // Open Key: 1d = 8B, 1m = 8A
    if (m) {
        const num = ((Number(m[1]) + 6) % 12) + 1;
        return { letter: m[2] === 'm' ? 'A' : 'B', num };
    }
    const named =
        NAMES[k.replace('minor', 'm').replace('major', '').replace('min', 'm').replace('maj', '')];
    return named ? toCamelot(named) : null;
};

/** Same key, ±1 on the wheel, or the relative major/minor. */
export const keysCompatible = (a?: null | string, b?: null | string) => {
    const x = toCamelot(a);
    const y = toCamelot(b);
    if (!x || !y) return false;
    if (x.num === y.num) return true;
    const diff = Math.abs(x.num - y.num);
    return x.letter === y.letter && (diff === 1 || diff === 11);
};

const median = (values: number[]) => {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
};

const top = (values: string[], n: number) => {
    const counts = new Map<string, number>();
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
    return [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([v]) => v);
};

export interface PlaylistProfile {
    bpm: null | number;
    genreIds: string[];
    genres: string[];
    keys: string[];
    myTags: string[];
}

/** What the playlist is "about": its median BPM and most common genres, tags and keys. */
export const profileOf = (songs: Song[]): PlaylistProfile => ({
    bpm: median(songs.flatMap((s) => (s.bpm ? [s.bpm] : []))),
    genreIds: top(
        songs.flatMap((s) => s.genres.map((g) => g.id)),
        3,
    ),
    genres: top(
        songs.flatMap((s) => s.genres.map((g) => g.name)),
        3,
    ),
    keys: top(
        songs.flatMap((s) => s.tags?.key ?? []),
        3,
    ),
    myTags: top(
        songs.flatMap((s) => s.tags?.myTag ?? []),
        5,
    ),
});

/** Score candidates against the profile; higher is a better fit. */
export const rank = (
    candidates: Song[],
    profile: PlaylistProfile,
    bpmRange: number,
    exclude: Set<string>,
) =>
    candidates
        .filter((s) => !exclude.has(s.id))
        .filter((s) => !profile.bpm || !s.bpm || Math.abs(s.bpm - profile.bpm) <= bpmRange)
        .map((s) => {
            let score = 0;
            for (const t of s.tags?.myTag ?? []) if (profile.myTags.includes(t)) score += 2;
            for (const g of s.genres) if (profile.genres.includes(g.name)) score += 1;
            if (profile.keys.some((k) => keysCompatible(k, s.tags?.key?.[0]))) score += 1;
            if (profile.bpm && s.bpm) score += 1 - Math.abs(s.bpm - profile.bpm) / (bpmRange + 1);
            return { score, song: s };
        })
        .sort((a, b) => b.score - a.score)
        .map((r) => r.song);
