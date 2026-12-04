import { ReactNode } from 'react';

import styles from './panel.module.css';

import { Text } from '/@/shared/components/text/text';

interface PanelProps {
    actions?: ReactNode;
    children?: ReactNode;
    title?: ReactNode;
}

export const Panel = ({ actions, children, title }: PanelProps) => (
    <section className={styles.panel}>
        {(title || actions) && (
            <header className={styles.header}>
                <Text fw={600} size="sm">
                    {title}
                </Text>
                {actions}
            </header>
        )}
        <div className={styles.body}>{children}</div>
    </section>
);

/** Muted "not built yet" note used by the phase 2 placeholders. */
export const Placeholder = ({ children }: { children: ReactNode }) => (
    <div className={styles.placeholder}>
        <Text isMuted size="sm">
            {children}
        </Text>
    </div>
);
