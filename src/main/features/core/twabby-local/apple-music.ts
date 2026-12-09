/**
 * Local playlists = the user's Apple Music playlists, read and edited live through the Music
 * app's scripting interface (JXA via osascript), so both apps always show the same playlists.
 *
 * Music can only append tracks to a playlist (no positional insert, no track move). Inserts and
 * moves therefore re-append the affected tail in the new order and then delete the original
 * entries: a failure part-way leaves a duplicate, never a lost track. Streaming-only tracks
 * (Apple Music, not files) are never dropped. Every edit first checks that the rows it touches
 * are still where TWABBY saw them, and the playlist's previous contents are logged to a backup
 * file before any change.
 */
import type { LocalPlaylistEdit, LocalPlaylistRow } from '/@/shared/types/twabby-local';

import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';

const run = <T>(body: string, arg: unknown = null): Promise<T> =>
    new Promise((resolve, reject) => {
        const script = `function run(argv) {
            const arg = JSON.parse(argv[0]);
            const m = Application('Music');
            const src = m.sources[0];
            const pl = (id) => {
                const p = src.userPlaylists.whose({ persistentID: id })[0];
                if (!p.exists()) throw new Error('NOT_FOUND');
                return p;
            };
            ${body}
        }`;
        execFile(
            'osascript',
            ['-l', 'JavaScript', '-e', script, JSON.stringify(arg)],
            { maxBuffer: 64 * 1024 * 1024, timeout: 120_000 },
            (error, stdout, stderr) => {
                if (error) {
                    const msg = `${stderr || error.message}`;
                    if (msg.includes('NOT_FOUND'))
                        return reject(new Error('Playlist not found in Apple Music'));
                    if (msg.includes('CHANGED')) {
                        return reject(
                            new Error('The playlist changed in Apple Music - refreshed, try again'),
                        );
                    }
                    if (msg.includes('-1743') || msg.toLowerCase().includes('not authori')) {
                        return reject(
                            new Error(
                                'TWABBY is not allowed to control Music. Allow it in System Settings > Privacy & Security > Automation.',
                            ),
                        );
                    }
                    return reject(new Error(msg.trim().slice(0, 300)));
                }
                try {
                    resolve(JSON.parse(stdout) as T);
                } catch {
                    reject(new Error('Unexpected reply from Music'));
                }
            },
        );
    });

// ---- reading -----------------------------------------------------------------

export const listPlaylists = () =>
    run<LocalPlaylistRow[]>(`
        const ups = src.userPlaylists;
        const ids = ups.persistentID(), names = ups.name(), smart = ups.smart();
        const kinds = ups.specialKind(), dur = ups.duration();
        const out = [];
        for (let i = 0; i < ids.length; i++) {
            if (kinds[i] !== 'none') continue;
            let folder = null;
            try { folder = ups[i].parent.name(); } catch (e) {}
            out.push({ duration: dur[i] || 0, folder, id: ids[i], name: names[i], playedAt: 0,
                smart: smart[i], trackCount: ups[i].tracks.length, updatedAt: 0 });
        }
        return JSON.stringify(out);
    `);

/** Per playlist, the last time any of its tracks was played (ms). Slow (~3 s): call sparingly. */
export const playlistPlayedDates = () =>
    run<Record<string, number>>(`
        const ups = src.userPlaylists;
        const ids = ups.persistentID(), kinds = ups.specialKind();
        const out = {};
        for (let i = 0; i < ids.length; i++) {
            if (kinds[i] !== 'none') continue;
            const t = ups[i].tracks;
            if (!t.length) continue;
            let max = 0;
            for (const d of t.playedDate()) if (d && d.getTime() > max) max = d.getTime();
            if (max) out[ids[i]] = max;
        }
        return JSON.stringify(out);
    `);

/** Per playlist, the file paths of its local-file tracks (one pass over every playlist). */
export const playlistLocations = () =>
    run<Record<string, string[]>>(`
        const ups = src.userPlaylists;
        const ids = ups.persistentID(), kinds = ups.specialKind();
        const out = {};
        for (let i = 0; i < ids.length; i++) {
            if (kinds[i] !== 'none') continue;
            const ft = ups[i].fileTracks;
            if (!ft.length) continue;
            out[ids[i]] = ft.location().filter((l) => l).map((l) => String(l));
        }
        return JSON.stringify(out);
    `);

export interface MusicEntry {
    location: null | string;
    pid: string;
}

/** The playlist's entries in order (position = index + 1). */
export const playlistEntries = (id: string) =>
    run<MusicEntry[]>(
        `
        const p = pl(arg.id);
        const t = p.tracks;
        // Bulk reads fail on empty lists, so check counts first.
        if (t.length === 0) return '[]';
        const pids = t.persistentID();
        const loc = {};
        const ft = p.fileTracks;
        const fpids = ft.length ? ft.persistentID() : [];
        const flocs = ft.length ? ft.location() : [];
        for (let i = 0; i < fpids.length; i++) loc[fpids[i]] = flocs[i] ? String(flocs[i]) : null;
        return JSON.stringify(pids.map((pid) => ({ location: loc[pid] ?? null, pid })));
    `,
        { id },
    );

// ---- writing -----------------------------------------------------------------

/** Shared helpers for the edit scripts. */
const EDIT_PRELUDE = `
    const p = pl(arg.id);
    const t = () => p.tracks;
    for (const g of arg.guard || []) {
        if (g.position > t().length || t()[g.position - 1].persistentID() !== g.pid) throw new Error('CHANGED');
    }
    // Re-append positions in 'order' (1-based, current numbering) and delete the originals from 'start'.
    const rotate = (start, order) => {
        const n = t().length;
        const refs = order.map((i) => t()[i - 1]);
        for (const r of refs) m.duplicate(r, { to: p });
        for (let i = n; i >= start; i--) t()[i - 1].delete();
    };
    const libCount = () => m.libraryPlaylists[0].tracks.length;
`;

const backupFile = { path: '' };
export const setBackupFile = (path: string) => {
    backupFile.path = path;
};

/** Log the playlist's contents before a change, so any edit can be undone by hand. */
const backup = async (id: string, op: string) => {
    if (!backupFile.path) return;
    try {
        const entries = await playlistEntries(id);
        const line = JSON.stringify({
            at: new Date().toISOString(),
            id,
            op,
            pids: entries.map((e) => e.pid),
        });
        await fs.appendFile(backupFile.path, `${line}\n`);
    } catch {
        // A failed backup read must not block the edit itself.
    }
};

export const editPlaylist = async (edit: LocalPlaylistEdit): Promise<{ imported: number }> => {
    await backup(edit.id, edit.op);
    switch (edit.op) {
        case 'insert':
            return run(
                `${EDIT_PRELUDE}
                const before = libCount();
                const n0 = t().length;
                for (const path of arg.paths) m.add(Path(path), { to: p });
                const n1 = t().length;
                if (arg.before && arg.before <= n0) {
                    const added = []; for (let i = n0 + 1; i <= n1; i++) added.push(i);
                    const tail = []; for (let i = arg.before; i <= n0; i++) tail.push(i);
                    rotate(arg.before, [...added, ...tail]);
                }
                return JSON.stringify({ imported: libCount() - before });
            `,
                edit,
            );
        case 'move':
            return run(
                `${EDIT_PRELUDE}
                const n = t().length;
                const moving = new Set(arg.from);
                const rest = []; for (let i = 1; i <= n; i++) if (!moving.has(i)) rest.push(i);
                let at = arg.before ? rest.findIndex((i) => i >= arg.before) : rest.length;
                if (at < 0) at = rest.length;
                const next = [...rest.slice(0, at), ...arg.from, ...rest.slice(at)];
                let start = 0; while (start < n && next[start] === start + 1) start++;
                if (start < n) rotate(start + 1, next.slice(start));
                return JSON.stringify({ imported: 0 });
            `,
                edit,
            );
        case 'remove':
            return run(
                `${EDIT_PRELUDE}
                for (const i of [...arg.positions].sort((a, b) => b - a)) t()[i - 1].delete();
                return JSON.stringify({ imported: 0 });
            `,
                edit,
            );
    }
};

/**
 * Makes a playlist at the top level, or inside the folder playlist `folder` (persistent ID).
 * Music's source has no usable `folderPlaylists` element, so folders are found among its
 * playlists. If Music won't make it inside the folder, it is made at the top level and moved.
 */
export const createPlaylist = (name: string, description?: string, folder?: null | string) =>
    run<string>(
        `let f = null;
         if (arg.folder) {
             const hit = src.playlists.whose({ persistentID: arg.folder });
             if (hit.length && hit[0].class() === 'folderPlaylist') f = hit[0];
         }
         let p;
         if (f) {
             try {
                 p = m.make({ new: 'userPlaylist', at: f, withProperties: { name: arg.name } });
             } catch (e) {
                 p = m.make({ new: 'userPlaylist', withProperties: { name: arg.name } });
                 try { m.move(p, { to: f }); } catch (e2) {}
             }
         } else {
             p = m.make({ new: 'userPlaylist', withProperties: { name: arg.name } });
         }
         if (arg.description) { try { p.description = arg.description; } catch (e) {} }
         return JSON.stringify(p.persistentID());`,
        { description, folder: folder ?? null, name },
    );

/** Playlist folders, with their parents in the path ("Parent / Child"), sorted by path. */
export const listFolders = () =>
    run<{ id: string; path: string }[]>(`
        const ps = src.playlists;
        const classes = ps.class(), ids = ps.persistentID(), names = ps.name();
        const out = [];
        for (let i = 0; i < ids.length; i++) {
            if (classes[i] !== 'folderPlaylist') continue;
            const parts = [names[i]];
            try {
                let p = ps[i].parent;
                for (let d = 0; d < 10 && p.exists(); d++) { parts.unshift(p.name()); p = p.parent; }
            } catch (e) {}
            out.push({ id: ids[i], path: parts.join(' / ') });
        }
        out.sort((a, b) => a.path.localeCompare(b.path));
        return JSON.stringify(out);
    `);

export const renamePlaylist = (id: string, name: string) =>
    run<boolean>(`pl(arg.id).name = arg.name; return 'true';`, { id, name });

export const deletePlaylist = async (id: string) => {
    await backup(id, 'delete');
    return run<boolean>(`pl(arg.id).delete(); return 'true';`, { id });
};
