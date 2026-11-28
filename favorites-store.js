'use strict';
// Central favorites file: one list of absolute file paths per workspace folder. No `vscode` here.
const fs = require('fs');
const path = require('path');

const FORMAT_VERSION = 1;

class FavoritesFileError extends Error {}

function emptyFavorites() {
  return { version: FORMAT_VERSION, workspaces: {} };
}

function isUnder(filePath, folderPath) {
  return filePath === folderPath || filePath.startsWith(folderPath + path.sep);
}

function fileExists(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isValidFavorites(data) {
  const workspaces = data && data.workspaces;
  if (!data || data.version !== FORMAT_VERSION || !workspaces || typeof workspaces !== 'object' || Array.isArray(workspaces)) {
    return false;
  }
  return Object.values(workspaces).every((files) => Array.isArray(files) && files.every((file) => typeof file === 'string'));
}

// Throws FavoritesFileError for an unreadable or broken file; a missing file is an empty list.
function readFavorites(filePath) {
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return emptyFavorites();
    }
    throw new FavoritesFileError(`Cannot read ${filePath}: ${error.message}`);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new FavoritesFileError(`Invalid JSON in ${filePath}: ${error.message}`);
  }
  if (!isValidFavorites(data)) {
    throw new FavoritesFileError(`Unsupported format in ${filePath} (expected version ${FORMAT_VERSION})`);
  }
  return data;
}

// Temp file + rename in the same directory: another window never reads a half-written file.
function writeFavorites(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tempPath, filePath);
}

function movedPath(filePath, moves) {
  const move = moves.find((candidate) => isUnder(filePath, candidate.oldPath));
  return move ? move.newPath + filePath.slice(move.oldPath.length) : filePath;
}

function appendUnique(workspaces, folder, filePath) {
  const files = workspaces[folder] || (workspaces[folder] = []);
  if (!files.includes(filePath)) {
    files.push(filePath);
  }
}

class FavoritesStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.data = emptyFavorites();
  }

  // Throws FavoritesFileError; the previously loaded list stays in memory.
  load() {
    this.data = readFavorites(this.filePath);
  }

  listFor(workspaceFolder) {
    return [...(this.data.workspaces[workspaceFolder] || [])];
  }

  hasAnyUnder(paths) {
    return Object.values(this.data.workspaces).some((files) =>
      files.some((file) => paths.some((changedPath) => isUnder(file, changedPath))));
  }

  add(workspaceFolder, files) {
    return this.update((workspaces) => {
      const before = (workspaces[workspaceFolder] || []).length;
      files.forEach((file) => appendUnique(workspaces, workspaceFolder, file));
      return workspaces[workspaceFolder].length > before;
    });
  }

  removeFrom(workspaceFolders, files) {
    return this.update((workspaces) => {
      let changed = false;
      for (const folder of workspaceFolders) {
        const kept = (workspaces[folder] || []).filter((file) => !files.includes(file));
        changed = changed || kept.length !== (workspaces[folder] || []).length;
        workspaces[folder] = kept;
      }
      return changed;
    });
  }

  // Deleted files and everything under deleted folders, in all lists.
  removeUnder(paths) {
    return this.update((workspaces) => {
      let changed = false;
      for (const [folder, files] of Object.entries(workspaces)) {
        workspaces[folder] = files.filter((file) => !paths.some((deletedPath) => isUnder(file, deletedPath)));
        changed = changed || workspaces[folder].length !== files.length;
      }
      return changed;
    });
  }

  // moves: [{ oldPath, newPath }] for files and folders. A file moved out of its workspace folder goes to the
  // list of the open folder that now contains it (workspaceFolderOf), otherwise it stays in its list.
  renamePaths(moves, workspaceFolderOf) {
    return this.update((workspaces) => {
      let changed = false;
      const renamed = {};
      for (const [folder, files] of Object.entries(workspaces)) {
        for (const file of files) {
          const newPath = movedPath(file, moves);
          if (newPath === file) {
            appendUnique(renamed, folder, file);
            continue;
          }
          changed = true;
          const targetFolder = isUnder(newPath, folder) ? folder : workspaceFolderOf(newPath) || folder;
          appendUnique(renamed, targetFolder, newPath);
        }
      }
      Object.keys(workspaces).forEach((folder) => delete workspaces[folder]);
      Object.assign(workspaces, renamed);
      return changed;
    });
  }

  // Reads the file fresh (another window may have changed it), applies the change, writes only when something changed.
  update(change) {
    const data = readFavorites(this.filePath);
    const changed = change(data.workspaces);
    for (const [folder, files] of Object.entries(data.workspaces)) {
      if (files.length === 0) {
        delete data.workspaces[folder];
      }
    }
    if (changed) {
      writeFavorites(this.filePath, data);
    }
    this.data = data;
    return changed;
  }
}

module.exports = { FavoritesStore, FavoritesFileError, readFavorites, isUnder, fileExists, FORMAT_VERSION };
