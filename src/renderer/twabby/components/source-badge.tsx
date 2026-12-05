import styles from './source-badge.module.css';

import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';

/**
 * Which library the items shown come from, in the library colours (Navidrome blue, local
 * orange). Shown at the top of the metadata panels.
 */
export const SourceBadge = ({ serverIds }: { serverIds: string[] }) => {
    const local = serverIds.filter((id) => id === TWABBY_LOCAL_SERVER_ID).length;
    const remote = serverIds.length - local;
    if (!serverIds.length) return null;
    return (
        <div className={styles.row}>
            {local > 0 && (
                <span className={styles.local}>
                    Local file{local > 1 && remote ? `s · ${local}` : ''}
                </span>
            )}
            {remote > 0 && (
                <span className={styles.remote}>Navidrome{local ? ` · ${remote}` : ''}</span>
            )}
        </div>
    );
};
