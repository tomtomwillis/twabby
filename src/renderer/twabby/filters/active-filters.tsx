import styles from './active-filters.module.css';

import { FilterCategory } from '/@/renderer/twabby/filters/filter-panel';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';

interface Chip {
    key: string;
    label: string;
    remove: () => void;
}

const rangeLabel = (c: Extract<FilterCategory, { kind: 'range' }>) => {
    if (c.single || c.min === c.max) return `${c.label}: ${c.min ?? c.max}`;
    if (c.min && c.max) return `${c.label}: ${c.min}-${c.max}`;
    return c.min ? `${c.label}: from ${c.min}` : `${c.label}: up to ${c.max}`;
};

/** One chip per filter in place (each value, toggle or range), each removable on its own. */
const chipsOf = (categories: FilterCategory[]): Chip[] =>
    categories.flatMap((c): Chip[] => {
        if (c.kind === 'toggles') {
            return c.toggles
                .filter((t) => t.active ?? t.checked)
                .map((t) => ({
                    key: `${c.key}:${t.key}`,
                    // Library toggles count when switched off ("Navidrome" off = left out).
                    label: t.checked ? t.label : `No ${t.label}`,
                    remove: () => t.onChange(!t.checked),
                }));
        }
        if (c.kind === 'range') {
            if (!c.min && !c.max) return [];
            return [{ key: c.key, label: rangeLabel(c), remove: () => c.onChange({}) }];
        }
        return c.selected.map((value) => ({
            key: `${c.key}:${value}`,
            label: `${c.label}: ${c.values.find((v) => v.value === value)?.label ?? value}`,
            remove: () => c.onChange(c.selected.filter((v) => v !== value)),
        }));
    });

/** The filters in place, as removable chips with a Clear all button. */
export const ActiveFilters = ({
    filters,
}: {
    filters: {
        categories: FilterCategory[];
        clear: () => void;
        clearSearch: () => void;
        search: string;
    };
}) => {
    const chips = [
        ...(filters.search
            ? [{ key: 'search', label: `Search: "${filters.search}"`, remove: filters.clearSearch }]
            : []),
        ...chipsOf(filters.categories),
    ];
    if (!chips.length) return null;

    return (
        <div className={styles.bar}>
            <span className={styles.title}>Filtered by</span>
            <div className={styles.chips}>
                {chips.map((chip) => (
                    <span className={styles.chip} key={chip.key}>
                        <span className={styles.chipLabel}>{chip.label}</span>
                        <button
                            aria-label={`Remove ${chip.label}`}
                            className={styles.chipRemove}
                            onClick={chip.remove}
                            title="Remove this filter"
                            type="button"
                        >
                            <Icon icon="x" size="xs" />
                        </button>
                    </span>
                ))}
            </div>
            <Button
                className={styles.clear}
                leftSection={<Icon icon="x" />}
                onClick={filters.clear}
                size="compact-xs"
                variant="light"
            >
                Clear all
            </Button>
        </div>
    );
};
