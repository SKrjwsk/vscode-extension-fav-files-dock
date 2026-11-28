'use strict';
// Favorites of the open workspace folders: central store, change event, context key for menus, sync between windows.
const path = require('path');
const vscode = require('vscode');
const { FavoritesStore } = require('./favorites-store');

const FILE_NAME = 'favorites.json';
const RELOAD_DEBOUNCE_MS = 200;
const PATHS_CONTEXT_KEY = 'skFavFiles.paths';

function workspaceFolderOf(fsPath) {
  const folder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(fsPath));
  return folder ? folder.uri.fsPath : undefined;
}

function openFolderPaths() {
  return (vscode.workspace.workspaceFolders || []).map((folder) => folder.uri.fsPath);
}

class FavoritesModel {
  constructor(storageDir) {
    this.storageDir = storageDir;
    this.store = new FavoritesStore(path.join(storageDir, FILE_NAME));
    this.error = undefined;
    this.paths = new Set();
    this.emitter = new vscode.EventEmitter();
    // Fires with every path whose favorite state may have changed.
    this.onDidChange = this.emitter.event;
  }

  reload() {
    try {
      this.store.load();
      this.error = undefined;
    } catch (error) {
      this.error = error.message;
    }
    this.publish();
  }

  publish() {
    const previous = this.paths;
    this.paths = new Set(this.folders().flatMap((folder) => folder.files));
    vscode.commands.executeCommand('setContext', PATHS_CONTEXT_KEY, [...this.paths]);
    this.emitter.fire([...new Set([...previous, ...this.paths])]);
  }

  folders() {
    return (vscode.workspace.workspaceFolders || []).map((folder) => ({
      name: folder.name,
      fsPath: folder.uri.fsPath,
      files: this.store.listFor(folder.uri.fsPath),
    }));
  }

  isFavorite(fsPath) {
    return this.paths.has(fsPath);
  }

  // Returns the files that are outside the open folders and could not be added.
  add(uris) {
    const outside = [];
    const byFolder = new Map();
    for (const uri of uris) {
      const folder = workspaceFolderOf(uri.fsPath);
      if (!folder) {
        outside.push(uri.fsPath);
        continue;
      }
      byFolder.set(folder, [...(byFolder.get(folder) || []), uri.fsPath]);
    }
    this.change(() => byFolder.forEach((files, folder) => this.store.add(folder, files)), { quiet: false });
    return outside;
  }

  remove(uris) {
    const files = uris.map((uri) => uri.fsPath);
    this.change(() => this.store.removeFrom(openFolderPaths(), files), { quiet: false });
  }

  applyRenames(renamedFiles) {
    const moves = renamedFiles.map(({ oldUri, newUri }) => ({ oldPath: oldUri.fsPath, newPath: newUri.fsPath }));
    if (this.store.hasAnyUnder(moves.map((move) => move.oldPath))) {
      this.change(() => this.store.renamePaths(moves, workspaceFolderOf), { quiet: true });
    }
  }

  applyDeletes(deletedUris) {
    const paths = deletedUris.map((uri) => uri.fsPath);
    if (this.store.hasAnyUnder(paths)) {
      this.change(() => this.store.removeUnder(paths), { quiet: true });
    }
  }

  // A broken favorites file is never overwritten; quiet changes (file events) skip the error message.
  change(apply, { quiet }) {
    if (this.error) {
      if (!quiet) {
        vscode.window.showErrorMessage(`Favorites not saved: ${this.error}`);
      }
      return;
    }
    try {
      apply();
    } catch (error) {
      this.error = error.message;
      vscode.window.showErrorMessage(`Favorites not saved: ${error.message}`);
    }
    this.publish();
  }

  // Another window writes the same file: reload when it is created or replaced.
  watchStorage() {
    let timer;
    const scheduleReload = () => {
      clearTimeout(timer);
      timer = setTimeout(() => this.reload(), RELOAD_DEBOUNCE_MS);
    };
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(this.storageDir), FILE_NAME));
    return [
      watcher,
      watcher.onDidCreate(scheduleReload),
      watcher.onDidChange(scheduleReload),
      watcher.onDidDelete(scheduleReload),
      { dispose: () => clearTimeout(timer) },
    ];
  }

  dispose() {
    this.emitter.dispose();
  }
}

module.exports = { FavoritesModel, FILE_NAME, PATHS_CONTEXT_KEY };
