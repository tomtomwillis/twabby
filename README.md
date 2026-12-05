<img src="src/renderer/twabby/assets/logo.svg" alt="TWABBY logo" width="96" />

# TWABBY

TWABBY is a Mac music player for a Navidrome server and the music files on your Mac. It is built on [Feishin](https://github.com/jeffvli/feishin): it keeps Feishin's player, its Navidrome support and many of its components, and replaces the app's layout with three modes for browsing, tagging and making playlists.

It was made for the YabbyVille community, so a few features (stickers) need a YabbyVille account. Everything else works with any Navidrome server.

## Features

**Three modes**, picked at the top left. Every mode has the same player bar at the bottom, with an oscilloscope.

- **Albums**: a cover grid with sorting and filters. The right panel shows the selected album's tracks and its metadata.
- **Tracks**: a track table with the same filters. The right panel has Metadata, Tags and Playlists tabs: drag tracks onto a playlist, or add the selected tracks with +.
- **Playlists**: your playlists on the left (sortable, with Apple Music folders), the selected playlist in the centre (drag to reorder or insert) and Suggested, Search and Metadata on the right.

**Libraries**

- **Remote**: your Navidrome server.
- **Local**: folders of music files on your Mac, indexed by TWABBY. Local playlists are your Apple Music playlists, kept in sync both ways.
- **All**: both libraries mixed in one list, each item marked with its source.
- **Subsets**: saved parts of the local library (by folder, My Tags, genre or BPM), listed in the library menu.

**Tagging and editing (local files)**

- **My Tags**: a grid of tags by category (Genre, Components, Situation and your own). Tags are written into the files, with a copy in the comment field that rekordbox shows.
- An album editor (album, artist, year, label, genres, compilation, cover) and a per-track tag editor.

**Playlists**

- A playlist creator with name, description, public and **smart playlists** (Navidrome rules, as in Feishin).
- Each track's metadata lists the playlists it's in, with links to them.
- **Import a Navidrome playlist to your Mac**: it reuses tracks you already have, downloads the rest and makes an Apple Music playlist. An imported playlist can later be updated with the server's new tracks.

**And also**

- A Track Hold area to collect tracks while you browse.
- Filters for genre, artist, year, record label, mood and the other tags your server indexes, BPM and key for local files, and YabbyVille stickers.
- Resizable side columns, and back and forward history.

## Requirements

- macOS, on Apple Silicon or Intel.
- A [Navidrome](https://www.navidrome.org/) server, for the remote library.
- For local playlists: the Music app. On first use, macOS asks to let TWABBY control Music.
- For stickers: a YabbyVille token, made by a YabbyVille admin and pasted into TWABBY's settings. It's kept in the macOS Keychain.

## Install

1. Download the latest `.dmg` from the [Releases page](https://github.com/tomtomwillis/twabby/releases/latest):
   - `TWABBY-<version>-mac-arm64.dmg` for Apple Silicon Macs (M1 and later)
   - `TWABBY-<version>-mac-x64.dmg` for Intel Macs
2. Open the `.dmg` and drag **TWABBY** into **Applications**.
3. The app isn't signed by Apple, so macOS blocks it the first time. Open TWABBY once, close the warning, then go to **System Settings > Privacy & Security**, scroll down and click **Open Anyway**. Or run this in Terminal:

   ```sh
   xattr -dr com.apple.quarantine /Applications/TWABBY.app
   ```

You only have to do this once for each version you install.

TWABBY does not update itself. To update, download the new `.dmg` from Releases and replace the app in Applications.

TWABBY keeps its settings in `~/Library/Application Support/TWABBY`, apart from any Feishin you have installed.

## Build from source

You need Node (built with `v23`) and [pnpm](https://pnpm.io/).

```sh
pnpm install
pnpm dev            # run the app in development mode
pnpm typecheck      # type check
pnpm lint           # lint
pnpm package:mac    # build the app and a .dmg into dist/
```

## Making a release

1. Raise `version` in `package.json` and commit it.
2. On GitHub, open **Actions > Publish macOS (Manual) > Run workflow**. It builds both `.dmg` files and adds them to a draft release.
3. Check the draft on the Releases page, add notes, and click **Publish**.

Or build on your Mac and upload the files yourself:

```sh
pnpm package:mac:pr
gh release create v<version> dist/TWABBY-<version>-mac-*.dmg --draft --title "TWABBY <version>"
```

## Credits

TWABBY is a fork of [Feishin](https://github.com/jeffvli/feishin) by jeffvli and its contributors. The player, the server clients, the settings and most of the components are theirs. Thank you!

## License

[GNU General Public License v3.0](LICENSE), the same as Feishin.
