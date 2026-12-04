import { createContext, ReactNode } from 'react';

import { LibraryItem } from '/@/shared/types/domain-types';

/**
 * TWABBY: optional extra content drawn over a card's image (e.g. YabbyVille stickers).
 * Feishin's own views never provide it, so cards render exactly as upstream.
 */
export type ItemCardOverlayRenderer = (item: unknown, itemType: LibraryItem) => ReactNode;

export const ItemCardOverlayContext = createContext<ItemCardOverlayRenderer | null>(null);
