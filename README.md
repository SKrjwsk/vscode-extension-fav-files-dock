<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/logo-dark.svg">
  <img src="media/logo-light.svg" alt="Fav Files Dock logo" width="72">
</picture>

# Fav Files Dock

**A VS Code extension that puts a star on the files you keep coming back to and lists them in one panel, grouped by folder, without writing anything into your project.**

[![CI](https://github.com/SKrjwsk/vscode-extension-fav-files-dock/actions/workflows/ci.yml/badge.svg)](https://github.com/SKrjwsk/vscode-extension-fav-files-dock/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Zero dependencies](https://img.shields.io/badge/dependencies-0-lightgrey.svg)](package.json)

## Why

In every project there are a dozen files you open all day: the spec, the runbook, the one service you are changing, a notes file. They sit in different corners of the tree, so you expand the same folders again and again, or keep a pile of editor tabs open just so you do not lose them.

Favorite extensions exist, but the popular ones save the list in `.vscode/settings.json` of the open folder. In a shared repository that is a file you now have to keep out of every commit.

Fav Files Dock marks a file with a star in Explorer and collects the starred files in a Favorites panel, grouped by the folder they live in. The list lives in VS Code's own extension storage, one list per open folder, so the repository stays untouched.

![A synthetic VS Code window: starred files in Explorer and the editor tab, the Favorites panel grouped by folder](media/panel.svg)

## Install

**1. Install the ready-made file.** Download [`skrjwsk.fav-files-dock-0.1.0.vsix`](https://github.com/SKrjwsk/vscode-extension-fav-files-dock/raw/master/skrjwsk.fav-files-dock-0.1.0.vsix) from this repository and run:

```bash
code --install-extension skrjwsk.fav-files-dock-0.1.0.vsix
```

**2. Build it yourself.** You need `node`, `bash` and `zip`; there is nothing to `npm install`:

```bash
git clone https://github.com/SKrjwsk/vscode-extension-fav-files-dock.git
cd vscode-extension-fav-files-dock
./tests/run-tests.sh   # prints UNIT OK, then SMOKE OK
./build.sh             # writes skrjwsk.fav-files-dock-0.1.0.vsix to the repository root
code --install-extension skrjwsk.fav-files-dock-0.1.0.vsix
```

Or paste this to your agent: *Install the VS Code extension from `https://github.com/SKrjwsk/vscode-extension-fav-files-dock`: clone it, run `./tests/run-tests.sh` and stop if it does not end with SMOKE OK, then run `./build.sh` and install the printed `.vsix` with `code --install-extension`. Tell me to run Developer: Reload Window.*

Then run **Developer: Reload Window**.

## First use

1. Open a folder, right-click a file in Explorer and choose **Add to Favorites**. A `★` appears next to its name.
2. Open a file and click the star in the editor title bar. Click it again to unmark.
3. Click the star icon in the activity bar. The **Favorites** panel lists both files, each under the folder it lives in. Click one to open it.

## Everyday use cases

- **The files of the current task.** You touch a spec, two services and a test in four different folders. Star them once; for the rest of the week they are one click away in the panel, and the editor tabs can close.
- **Several projects, several lists.** Each open folder has its own list. A file starred in the `api` window does not show up in the `web` window, and a multi-root workspace shows each folder's favorites under its name.
- **Moving things around.** Rename a folder or move a file in VS Code and its favorites follow. Delete a file in VS Code and it leaves the list. If a file disappears outside VS Code, its entry stays dimmed, so you notice instead of silently losing it.
- **Two windows at once.** Star a file in one window and the other window that shows the same folder picks it up within a moment.

More: select several files in Explorer to star them together, **Reveal in Explorer**, **Copy Path** and **Copy Relative Path** from the panel, and **Remove All in Folder** on a group.

## How it works

![How Fav Files Dock works](media/how-it-works.svg)

- **One file for all windows.** The lists are stored in `favorites.json` in the extension's global storage, keyed by the workspace folder path. Every change reads the file fresh, applies the change and writes a temp file that is renamed into place, so another window never reads a half-written list.
- **A broken file is never overwritten.** If the JSON is damaged, the panel shows the error and the path, and nothing is saved until the file is fixed by hand.
- **Stars without opening the panel.** The extension activates on startup, so the Explorer decoration and the Add/Remove menu entries work right away.
- **Logic without VS Code.** Storage and grouping are plain Node modules tested with `node`; the VS Code layer is thin and covered by a smoke test with a stubbed `vscode` module.

Design decisions and the full behavior are in [SPEC.md](SPEC.md).

## Settings

The star and the name of a favorite share one color, `skFavFiles.favoriteForeground` (warm yellow by default). Change it in `workbench.colorCustomizations`:

```json
"workbench.colorCustomizations": {
  "skFavFiles.favoriteForeground": "#9cdcfe"
}
```

## Limitations

- The star in an Explorer row is not clickable: VS Code offers no inline buttons in Explorer. Use the context menu, the editor title button or the palette
- The decoration color tints the file name together with the star; it cannot color the badge alone
- Files only, no favorite folders; no manual ordering or custom groups
- Renames, moves and deletes made outside VS Code (a terminal, another tool) are not tracked; the entry stays as a missing file
- A file outside the open folders cannot be starred; the editor button shows a warning instead
- The list is not synced between machines
- If two windows change the list in the same instant, the last write wins
- Developed and tested on macOS; Linux and Windows are not tested

## License

[MIT](LICENSE) · [Changelog](CHANGELOG.md)
