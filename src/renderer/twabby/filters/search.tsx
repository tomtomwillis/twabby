import { ChangeEvent, KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { shallow } from 'zustand/shallow';

import styles from './search.module.css';

import { FILTER_KEYS } from '/@/renderer/features/shared/utils';
import { useHotkeys } from '/@/renderer/hooks/use-hotkeys';
import { useSettingsStore } from '/@/renderer/store';
import { parseStringParam, setSearchParam } from '/@/renderer/utils/query-params';
import { runInUrlTransition } from '/@/renderer/utils/url-transition';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { useDebouncedCallback } from '/@/shared/hooks/use-debounced-callback';

/**
 * The list search term (Feishin keeps it in the URL, shared by Album and Track modes). TWABBY
 * counts it as a filter: it shows in the filter header and the active filter list, and Clear
 * removes it with the rest.
 */
export const useSearchFilter = () => {
    const [params, setParams] = useSearchParams();
    const term = parseStringParam(params, FILTER_KEYS.SHARED.SEARCH_TERM) || '';
    const setTerm = useCallback(
        (value: null | string) =>
            runInUrlTransition(() =>
                setParams(
                    (prev) => setSearchParam(prev, FILTER_KEYS.SHARED.SEARCH_TERM, value || null),
                    { replace: true },
                ),
            ),
        [setParams],
    );
    const clear = useCallback(() => setTerm(null), [setTerm]);
    return { clear, setTerm, term };
};

/** Always-open search box, the full width of the left column, with a clear button. */
export const TwabbySearchInput = () => {
    const { setTerm, term } = useSearchFilter();
    const [value, setValue] = useState(term);
    const ref = useRef<HTMLInputElement>(null);
    // The last term this box sent, so its own (debounced) update doesn't overwrite typing.
    const sent = useRef(term);
    const send = useDebouncedCallback((v: string) => {
        sent.current = v.trim();
        setTerm(v.trim());
    }, 300);

    // Cleared or changed from elsewhere (the filter Clear button, a link): follow it.
    useEffect(() => {
        if (term === sent.current) return;
        sent.current = term;
        send.cancel();
        setValue(term);
    }, [send, term]);

    const clear = () => {
        send.cancel();
        sent.current = '';
        setValue('');
        setTerm(null);
        ref.current?.focus();
    };

    const binding = useSettingsStore((s) => s.hotkeys.bindings.localSearch, shallow);
    useHotkeys([
        [
            binding.hotkey,
            () => {
                ref.current?.focus();
                ref.current?.select();
            },
        ],
    ]);

    return (
        <TextInput
            className={styles.root}
            leftSection={<Icon icon="search" />}
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
                setValue(e.currentTarget.value);
                send(e.currentTarget.value);
            }}
            onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                if (e.key === 'Escape') {
                    if (value) clear();
                    else ref.current?.blur();
                }
            }}
            placeholder="Search…"
            ref={ref}
            rightSection={
                value ? (
                    <Button
                        className={styles.clear}
                        leftSection={<Icon icon="x" />}
                        onClick={clear}
                        size="compact-xs"
                        title="Clear the search (Esc)"
                        variant="filled"
                    >
                        Clear
                    </Button>
                ) : null
            }
            rightSectionPointerEvents="all"
            rightSectionWidth={value ? 76 : undefined}
            size="sm"
            value={value}
            w="100%"
        />
    );
};
