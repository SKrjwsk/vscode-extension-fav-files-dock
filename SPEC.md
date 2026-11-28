# Fav Files Dock — specification

Favorite files marked with a star in Explorer and collected in a separate panel, grouped by folder; a separate list for each open folder, all in one central JSON file.

## Why
You keep coming back to a dozen files scattered across the project tree (notes, specs, logs). The extension gives you a star next to the file in Explorer and a panel with its own activity bar icon, where the marked files are collected and grouped by folder.

Existing extensions (vscode-favorites, Mark Files) were rejected: Favorites stores the list in `.vscode/settings.json` of the open folder, that is inside the repository, so every star becomes a change in someone else's repo; none of them combines a star in Explorer with a panel grouped by folder.

## Goals
- Mark and unmark a file from Explorer, from the editor tab and from the command palette
- A `★` badge next to a marked file in Explorer (and in editor tabs)
- A "Favorites" panel with its own icon: the marked files of the open folder, grouped by the folder they live in
- A separate list for each open folder

## Non-goals
- Favorite folders (files only)
- Manual groups, drag-and-drop ordering, notes on an entry
- Bookmarks on lines inside a file (that is what Bookmarks does)
- Exposing the list to other tools: the file lives in VS Code's extension storage, outside the project
- Sync between machines

## Anti-goals (a failure even if it works)
- Any file written into the open folder or the repository
- Losing the list: a broken JSON overwritten with an empty list, a race between two windows deleting entries
- A file marked in one folder showing up in the list of another folder

## Constraints
- JavaScript CommonJS, no dependencies and no build step, `engines.vscode ^1.80`; logic in modules without `vscode`, tested in `node`, and a thin `vscode` layer
- Packaging: `./build.sh` → `dist/skrjwsk.fav-files-dock-<version>.vsix`, copied to the repository root (`publisher: skrjwsk`, `name: fav-files-dock`, `displayName: Fav Files Dock`)
- UI, code and comments in English
- The extension starts no processes and has no `registerUriHandler`; it writes only its own file in `globalStorageUri`
- **A clickable star in the Explorer row is impossible:** the API offers no inline buttons in `explorer/context`. Marking goes through the context menu, the editor title button and the palette
- **The decoration color tints the file name and the star together:** `FileDecoration.color` cannot be applied to the badge alone. Which color wins for a file modified in git (git's or the favorites color) is not verified

## Storage
One central file: `context.globalStorageUri/favorites.json` (on macOS `~/Library/Application Support/Code/User/globalStorage/skrjwsk.fav-files-dock/favorites.json`). Shared by all VS Code windows, with a separate list for each folder inside.

```json
{
  "version": 1,
  "workspaces": {
    "/home/dev/shop": [
      "/home/dev/shop/docs/architecture.md"
    ],
    "/home/dev/notes": [
      "/home/dev/notes/inbox.md"
    ]
  }
}
```
- Key = `fsPath` of the workspace folder; value = absolute file paths, no duplicates
- A file belongs to the workspace folder it lives in (`workspace.getWorkspaceFolder(uri)`); in a window with several folders each folder has its own list. A file outside the open folders cannot be marked: the editor title button is visible, and a click shows a warning (a `when` clause does not know folder boundaries)
- A window without a folder: the panel shows "Open a folder to use favorites", marking is disabled
- The same file can be a favorite in the `notes` window and not in the `shop` window — the lists are independent

Writing:
- Every change: read the current file from disk → apply the change → write to a temp file in the same directory → `rename` (atomic). The last write wins only when two windows change the list at the same moment
- Broken JSON or an unknown `version`: the extension writes nothing, the panel shows a `TreeView.message` with the file path; the list comes back after a manual fix
- No file = empty list; the file and its directory are created on the first mark

Sync between windows: `workspace.createFileSystemWatcher(new RelativePattern(globalStorageUri, 'favorites.json'))` (create, change, delete), 200 ms debounce → reload, refresh the panel and decorations. Not `fs.watch`: it needs an `error` handler (without one an exception reaches the extension host), and in sandboxed test environments it returns EMFILE, so it cannot be tested.

## Marking
One toggling command in three places, plus two explicit ones for menus:
- **Explorer** — file context menu: "Add to Favorites" or "Remove from Favorites" (`when` with a context key, below); works on a multi-selection (the `uris` argument). Hidden for folders (`!explorerResourceIsFolder`)
- **Editor tab** — a button in `editor/title` (`group: navigation`): `$(star-empty)` when the file is not marked, `$(star-full)` when it is; only for `resourceScheme == file`
- **Palette** — "Fav Files: Toggle Favorite" for the active editor

Context key: `setContext('skFavFiles.paths', [...])` with the list of paths of the current window, updated on every change; menus use `resourcePath in skFavFiles.paths`.

Decoration: `registerFileDecorationProvider` returns `{ badge: '★', color: new ThemeColor('skFavFiles.favoriteForeground'), tooltip: 'Favorite', propagate: false }` for files on the list of their folder — a star and a tinted name in Explorer, editor tabs and the panel. The color is declared in `contributes.colors` (a warm yellow, readable in light and dark themes); users override it in `workbench.colorCustomizations`. `onDidChangeFileDecorations` fires with the changed URIs after every change of the list.

## Panel
- A container in the activity bar (`viewsContainers.activitybar`, icon `media/star.svg` 24×24, `stroke="currentColor"`), view "Favorites" (`TreeView`, `showCollapseAll: true`). Moving it to the secondary side bar is done by dragging
- **Level 1 — folder:** the directory the file lives in, as a path relative to the workspace folder (`docs/specs`); a file in the workspace root — a group named after the workspace folder. A window with several folders: the workspace folder name as a prefix. Folder icon (`ThemeIcon.Folder` + `resourceUri` of the directory). Description: number of files. Groups sorted alphabetically, expanded by default, stable `id` (expansion survives a refresh)
- **Level 2 — file:** label = file name, icon from the file icon theme (`resourceUri` of the file), tooltip = full path. Files in a group sorted alphabetically
- Flat, no folders nested in folders
- **Missing file** (deleted or moved outside VS Code): the entry stays, dimmed (`disabledForeground` from the decoration), tooltip "File not found"; a click shows a message instead of opening
- Empty list: `viewsWelcome` "No favorites yet. Right-click a file in Explorer and choose Add to Favorites, or click the star in the editor title."

Actions:
- **Click** on a file — opens it in the editor (`vscode.open`)
- **Remove** — inline `$(close)` button next to the file and in the context menu; no confirmation (undone with one click)
- File context menu: **Reveal in Explorer** (`revealInExplorer`), **Copy Path** (`copyFilePath`), **Copy Relative Path** (`copyRelativeFilePath`)
- Group context menu: **Remove All in Folder** — modal confirmation with the number of files

## File changes
- `workspace.onDidRenameFiles` — a file or folder renamed in VS Code: paths on the list (including everything under a renamed folder) get the new value; a move into another workspace folder moves the entry to that folder's list
- `workspace.onDidDeleteFiles` — deleted in VS Code: the entry disappears
- Changes made outside VS Code (`mv` in a terminal, another tool) are not tracked — the entry becomes a missing file
- File existence is checked with `fs.statSync` in `try/catch` when the tree is built (the list has tens of entries, no cache)

## Architecture
- `activationEvents: onStartupFinished` — stars in Explorer and the menu context key must work without opening the panel
- `favorites-store.js` (no `vscode`) — reading, validation and atomic writing of `favorites.json`; `add`, `removeFrom`, `removeUnder`, `renamePaths`, `listFor`, `hasAnyUnder` (rename and delete events read the file only when they touch a favorite)
- `favorites-groups.js` (no `vscode`) — grouping by directory, group labels, sorting
- `favorites-model.js` — list of open folders, context key `skFavFiles.paths`, change event, file watcher, handling of a broken file
- `favorites-view.js` — the `★` decoration and the panel tree
- `commands.js` — marking (Explorer, editor tab, palette) and panel actions
- `extension.js` — registration
- `media/star.svg`

## Tests
- `tests/unit.test.js` (node): store reads and writes (missing file, broken JSON is not overwritten, no duplicates, file and folder rename, move between workspace folders), grouping and sorting, labels with several workspace folders
- `tests/smoke.test.js` with a stubbed `vscode`: command registration, tree from fixtures, decoration for a marked and an unmarked file
- `tests/run-tests.sh`; fixtures in `mktemp`, synthetic
- The look of the star, the menus and sync between windows are checked by hand in VS Code
