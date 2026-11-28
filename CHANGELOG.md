# Changelog

All notable changes to this project are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-11-28

### Added
- Mark and unmark files from the Explorer context menu (multi-select), the star button in the editor title and the command palette (Fav Files: Toggle Favorite)
- Star badge `★` and highlighted name for favorites in Explorer, editor tabs and the panel; color `skFavFiles.favoriteForeground`
- Favorites panel in the activity bar: files grouped by the folder they live in, missing files dimmed, Open, Reveal in Explorer, Copy Path, Copy Relative Path, Remove, Remove All in Folder
- One list per open workspace folder in a single file in VS Code's extension storage; atomic writes, a broken file is never overwritten, all windows stay in sync
- Renames and deletes made in VS Code update the list
