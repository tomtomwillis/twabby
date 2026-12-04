import styles from './albums.module.css';

import { ListRefreshButton } from '/@/renderer/features/shared/components/list-refresh-button';
import { ListSearchInput } from '/@/renderer/features/shared/components/list-search-input';
import { ListSortByDropdown } from '/@/renderer/features/shared/components/list-sort-by-dropdown';
import { ListSortOrderToggleButton } from '/@/renderer/features/shared/components/list-sort-order-toggle-button';
import { AlbumListContext } from '/@/renderer/twabby/modes/albums/album-list-context';
import { LibraryFilters } from '/@/renderer/twabby/modes/shared-filters';
import { Group } from '/@/shared/components/group/group';
import { Text } from '/@/shared/components/text/text';
import { AlbumListSort, LibraryItem, SortOrder } from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

/** Search + sort, then TWABBY's filter panel (same layout for local files and Navidrome). */
export const AlbumsLeft = () => (
    <AlbumListContext>
        <AlbumsLeftContent />
    </AlbumListContext>
);

const AlbumsLeftContent = () => (
    <div className={styles.left}>
        <div className={styles.leftControls}>
            <ListSearchInput />
            <Group gap="xs" wrap="nowrap">
                <Text isMuted size="xs">
                    Sort
                </Text>
                <ListSortByDropdown
                    defaultSortByValue={AlbumListSort.RECENTLY_ADDED}
                    itemType={LibraryItem.ALBUM}
                    listKey={ItemListKey.ALBUM}
                />
                <ListSortOrderToggleButton
                    defaultSortOrder={SortOrder.DESC}
                    listKey={ItemListKey.ALBUM}
                />
                <ListRefreshButton listKey={ItemListKey.ALBUM} />
            </Group>
        </div>
        <LibraryFilters kind="album" />
    </div>
);
