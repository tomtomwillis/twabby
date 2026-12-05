import styles from './tracks.module.css';

import { ListRefreshButton } from '/@/renderer/features/shared/components/list-refresh-button';
import { ListSearchInput } from '/@/renderer/features/shared/components/list-search-input';
import { ListSortByDropdown } from '/@/renderer/features/shared/components/list-sort-by-dropdown';
import { ListSortOrderToggleButton } from '/@/renderer/features/shared/components/list-sort-order-toggle-button';
import { LibraryFilters } from '/@/renderer/twabby/modes/shared-filters';
import { TrackListContext } from '/@/renderer/twabby/modes/tracks/track-list-context';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Text } from '/@/shared/components/text/text';
import { LibraryItem, SongListSort, SortOrder } from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

/** Search + sort, then TWABBY's filter panel (same layout for local files and Navidrome). */
export const TracksLeft = () => (
    <TrackListContext>
        <TracksLeftContent />
    </TrackListContext>
);

const TracksLeftContent = () => {
    return (
        <div className={styles.left}>
            <div className={styles.leftControls}>
                <Group gap="xs" wrap="nowrap">
                    <div style={{ flex: 1 }}>
                        <ListSearchInput />
                    </div>
                    <Button
                        disabled
                        size="compact-sm"
                        title="Not decided yet (open question 6)"
                        variant="default"
                    >
                        Process
                    </Button>
                </Group>
                <Group gap="xs" wrap="nowrap">
                    <Text isMuted size="xs">
                        Sort
                    </Text>
                    <ListSortByDropdown
                        defaultSortByValue={SongListSort.NAME}
                        itemType={LibraryItem.SONG}
                        listKey={ItemListKey.SONG}
                    />
                    <ListSortOrderToggleButton
                        defaultSortOrder={SortOrder.ASC}
                        listKey={ItemListKey.SONG}
                    />
                    <ListRefreshButton listKey={ItemListKey.SONG} />
                </Group>
            </div>
            <LibraryFilters kind="track" />
        </div>
    );
};
