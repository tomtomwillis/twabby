import { ComponentType } from 'react';

import { AlbumsCenter } from '/@/renderer/twabby/modes/albums/albums-center';
import { AlbumsLeft } from '/@/renderer/twabby/modes/albums/albums-left';
import { AlbumsRight } from '/@/renderer/twabby/modes/albums/albums-right';
import { PlaylistsCenter } from '/@/renderer/twabby/modes/playlists/playlists-center';
import { PlaylistsLeft } from '/@/renderer/twabby/modes/playlists/playlists-left';
import { PlaylistsRight } from '/@/renderer/twabby/modes/playlists/playlists-right';
import { TracksCenter } from '/@/renderer/twabby/modes/tracks/tracks-center';
import { TracksLeft } from '/@/renderer/twabby/modes/tracks/tracks-left';
import { TracksRight } from '/@/renderer/twabby/modes/tracks/tracks-right';
import { TwabbyMode } from '/@/renderer/twabby/store/twabby.store';

type ModePanels = { Center: ComponentType; Left: ComponentType; Right: ComponentType };

export const MODE_PANELS: Record<TwabbyMode, ModePanels> = {
    albums: { Center: AlbumsCenter, Left: AlbumsLeft, Right: AlbumsRight },
    playlists: { Center: PlaylistsCenter, Left: PlaylistsLeft, Right: PlaylistsRight },
    tracks: { Center: TracksCenter, Left: TracksLeft, Right: TracksRight },
};
