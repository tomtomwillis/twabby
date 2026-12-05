import { ReactNode, useMemo } from 'react';

import { ListContext } from '/@/renderer/context/list-context';
import { ItemListKey } from '/@/shared/types/types';

/** Feishin's list controls read their list key from this context. */
export const AlbumListContext = ({ children }: { children: ReactNode }) => {
    const value = useMemo(() => ({ pageKey: ItemListKey.ALBUM }), []);
    return <ListContext.Provider value={value}>{children}</ListContext.Provider>;
};
