import { ReactNode } from 'react';

import styles from './meta-link.module.css';

import { filterByTag, NAVIDROME_TAGS } from '/@/renderer/twabby/nav/navigate';
import { titleCase } from '/@/renderer/utils';

/** A metadata value that jumps somewhere when clicked (see navigate.ts). */
export const MetaLink = ({
    children,
    onClick,
    title,
}: {
    children: ReactNode;
    onClick: () => void;
    title: string;
}) => (
    <button className={styles.link} onClick={onClick} title={title} type="button">
        {children}
    </button>
);

/** Several links in one field, comma-separated. */
export const MetaLinks = ({ children }: { children: ReactNode[] }) => (
    <span>
        {children.map((child, i) => (
            <span key={i}>
                {i > 0 && ', '}
                {child}
            </span>
        ))}
    </span>
);

/** A Navidrome tag's values as links (see NAVIDROME_TAGS for where each goes). */
export const TagLinks = ({ name, values }: { name: string; values: string[] }) => {
    const tag = NAVIDROME_TAGS.find((t) => t.name === name);
    if (!tag) return <>{values.join(', ')}</>;
    // Release types and statuses come lower-case ("album", "official").
    const show = (v: string) => (v === v.toLowerCase() ? titleCase(v) : v);
    return (
        <MetaLinks>
            {values.map((v) => (
                <MetaLink
                    key={v}
                    onClick={() => filterByTag(name, v, tag.view)}
                    title={
                        tag.view === 'album'
                            ? `Albums with ${tag.label.toLowerCase()} ${show(v)}`
                            : `Tracks with ${tag.label.toLowerCase()} ${show(v)}`
                    }
                >
                    {show(v)}
                </MetaLink>
            ))}
        </MetaLinks>
    );
};
