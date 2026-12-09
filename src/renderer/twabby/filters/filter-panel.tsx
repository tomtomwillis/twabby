import clsx from 'clsx';
import { ReactNode, useMemo, useState } from 'react';

import styles from './filter-panel.module.css';

import { Button } from '/@/shared/components/button/button';
import { Checkbox } from '/@/shared/components/checkbox/checkbox';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { NumberInput } from '/@/shared/components/number-input/number-input';
import { ScrollArea } from '/@/shared/components/scroll-area/scroll-area';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';
import { Switch } from '/@/shared/components/switch/switch';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';

/**
 * One entry in the category column; its panel shows on the right. `more` categories stay
 * hidden under "More filters" until that is opened.
 */
export type FilterCategory = { more?: boolean } & (
    | {
          extra?: ReactNode;
          key: string;
          kind: 'toggles';
          label: string;
          toggles: FilterToggle[];
      }
    | {
          key: string;
          kind: 'range';
          label: string;
          max?: number;
          min?: number;
          onChange: (range: { max?: number; min?: number }) => void;
          /** One value only (stored as min = max), for sources that can't filter a range. */
          single?: boolean;
      }
    | {
          key: string;
          kind: 'values';
          label: string;
          loading?: boolean;
          onChange: (selected: string[]) => void;
          selected: string[];
          /** One value only, for sources that filter by a single value. */
          single?: boolean;
          values: FilterValue[];
      }
);

export interface FilterToggle {
    /** Whether it counts as a filter in place; default: when checked. */
    active?: boolean;
    checked: boolean;
    key: string;
    label: string;
    onChange: (checked: boolean) => void;
}

export interface FilterValue {
    count?: null | number;
    label: string;
    value: string;
}

/** How many filters a category has in place (each value, toggle or range counts once). */
const activeIn = (c: FilterCategory) => {
    if (c.kind === 'toggles') return c.toggles.filter((t) => t.active ?? t.checked).length;
    if (c.kind === 'range') return Number(Boolean(c.min || c.max));
    return c.selected.length;
};

export const countActive = (categories: FilterCategory[]) =>
    categories.reduce((n, c) => n + activeIn(c), 0);

/**
 * TWABBY's filter column: a "Filter · N active" header with Clear, the categories on the left
 * and the chosen category's options on the right. Used by Album and Track modes, both libraries.
 */
export const FilterPanel = ({
    categories,
    onClear,
    search,
}: {
    categories: FilterCategory[];
    onClear: () => void;
    /** The search term, which counts as one filter. */
    search?: string;
}) => {
    const [chosen, setChosen] = useState<string>();
    const [showMore, setShowMore] = useState(false);
    const main = categories.filter((c) => !c.more);
    const more = categories.filter((c) => c.more);
    const visible = showMore ? categories : main;
    const current = visible.find((c) => c.key === chosen) ?? visible[0];
    const active = countActive(categories) + (search ? 1 : 0);
    const activeMore = countActive(more);

    const navButton = (c: FilterCategory) => {
        const n = activeIn(c);
        const isCurrent = c.key === current?.key;
        return (
            <Button
                className={clsx({ [styles.current]: isCurrent })}
                justify="space-between"
                key={c.key}
                onClick={() => setChosen(c.key)}
                rightSection={n ? <span className={styles.badge}>{n}</span> : null}
                size="compact-sm"
                variant={isCurrent ? 'light' : 'subtle'}
            >
                {c.label}
            </Button>
        );
    };

    return (
        <div className={styles.root}>
            <Group
                className={clsx(styles.header, { [styles.headerActive]: active > 0 })}
                justify="space-between"
                px="md"
                py="xs"
            >
                <Group gap={8}>
                    <Text fw={600} size="sm">
                        Filter
                    </Text>
                    {active ? (
                        <span className={styles.activePill}>
                            {active} {active === 1 ? 'filter' : 'filters'} on
                        </span>
                    ) : (
                        <Text c="dimmed" size="xs">
                            none active
                        </Text>
                    )}
                </Group>
                <Button
                    disabled={!active}
                    leftSection={active ? <Icon icon="x" /> : undefined}
                    onClick={onClear}
                    size="compact-xs"
                    variant={active ? 'light' : 'subtle'}
                >
                    {active ? 'Clear all' : 'Clear'}
                </Button>
            </Group>
            <div className={styles.columns}>
                <nav className={styles.categories}>
                    {main.map(navButton)}
                    {more.length > 0 && (
                        <Button
                            className={styles.moreToggle}
                            justify="flex-start"
                            leftSection={<Icon icon={showMore ? 'arrowUpS' : 'arrowDownS'} />}
                            onClick={() => setShowMore((o) => !o)}
                            rightSection={
                                activeMore && !showMore ? (
                                    <span className={styles.badge}>{activeMore}</span>
                                ) : null
                            }
                            size="compact-sm"
                            variant="subtle"
                        >
                            {showMore ? 'Less' : 'More'}
                        </Button>
                    )}
                    {showMore && more.map(navButton)}
                </nav>
                {current?.kind === 'toggles' && <Toggles category={current} />}
                {current?.kind === 'range' && <Range category={current} />}
                {current?.kind === 'values' && <Values category={current} key={current.key} />}
            </div>
        </div>
    );
};

const Toggles = ({ category }: { category: Extract<FilterCategory, { kind: 'toggles' }> }) => (
    <Stack gap="sm" p="sm">
        {category.toggles.map((t) => (
            <Switch
                checked={t.checked}
                key={t.key}
                label={t.label}
                onChange={(e) => t.onChange(e.currentTarget.checked)}
                size="xs"
            />
        ))}
        {category.extra}
    </Stack>
);

const num = (v: number | string) => (typeof v === 'number' && v > 0 ? v : undefined);

const Range = ({ category }: { category: Extract<FilterCategory, { kind: 'range' }> }) =>
    category.single ? (
        <Stack gap="xs" p="sm">
            <NumberInput
                hideControls
                label={category.label}
                onChange={(v) => category.onChange({ max: num(v), min: num(v) })}
                size="xs"
                value={category.min ?? ''}
            />
        </Stack>
    ) : (
        <Stack gap="xs" p="sm">
            <Group gap="xs" grow>
                <NumberInput
                    hideControls
                    label={`${category.label} from`}
                    onChange={(v) => category.onChange({ max: category.max, min: num(v) })}
                    size="xs"
                    value={category.min ?? ''}
                />
                <NumberInput
                    hideControls
                    label="to"
                    onChange={(v) => category.onChange({ max: num(v), min: category.min })}
                    size="xs"
                    value={category.max ?? ''}
                />
            </Group>
        </Stack>
    );

const MAX_VALUES = 300;

const Values = ({ category }: { category: Extract<FilterCategory, { kind: 'values' }> }) => {
    const [search, setSearch] = useState('');
    const { onChange, selected } = category;

    const values = useMemo(() => {
        const q = search.trim().toLowerCase();
        const all = q
            ? category.values.filter((v) => v.label.toLowerCase().includes(q))
            : category.values;
        // Selected values first, so they can always be unticked.
        const chosen = new Set(selected);
        return [
            ...all.filter((v) => chosen.has(v.value)),
            ...all.filter((v) => !chosen.has(v.value)),
        ];
    }, [category.values, search, selected]);

    const toggle = (value: string) =>
        onChange(
            selected.includes(value)
                ? selected.filter((v) => v !== value)
                : category.single
                  ? [value]
                  : [...selected, value],
        );

    return (
        <div className={styles.values}>
            <TextInput
                onChange={(e) => setSearch(e.currentTarget.value)}
                placeholder="Find…"
                size="xs"
                value={search}
            />
            <ScrollArea style={{ flex: 1, minHeight: 0 }}>
                {category.loading && <Spinner container />}
                {!category.loading && values.length === 0 && (
                    <Text isMuted p="sm" size="xs">
                        Nothing here yet
                    </Text>
                )}
                {values.slice(0, MAX_VALUES).map((v) => (
                    <Checkbox
                        checked={selected.includes(v.value)}
                        className={styles.value}
                        key={v.value}
                        label={
                            <span className={styles.valueLabel}>
                                <span>{v.label}</span>
                                {v.count != null && <span className={styles.count}>{v.count}</span>}
                            </span>
                        }
                        onChange={() => toggle(v.value)}
                        size="xs"
                    />
                ))}
                {values.length > MAX_VALUES && (
                    <Text isMuted p="sm" size="xs">
                        {values.length - MAX_VALUES} more - type to narrow down
                    </Text>
                )}
            </ScrollArea>
        </div>
    );
};
