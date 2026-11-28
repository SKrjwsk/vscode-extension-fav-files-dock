'use strict';
// Groups favorite files by the directory they live in. No `vscode` here.
const path = require('path');

function groupLabel(dirPath, folder, multiRoot) {
  const relative = path.relative(folder.fsPath, dirPath);
  if (relative === '') {
    return folder.name;
  }
  return multiRoot ? `${folder.name}/${relative}` : relative;
}

// folders: [{ name, fsPath, files }] -> [{ label, dirPath, files }], groups by label, files by name.
function groupFavorites(folders) {
  const multiRoot = folders.length > 1;
  const groups = new Map();
  for (const folder of folders) {
    for (const file of folder.files) {
      const dirPath = path.dirname(file);
      if (!groups.has(dirPath)) {
        groups.set(dirPath, { label: groupLabel(dirPath, folder, multiRoot), dirPath, files: [] });
      }
      groups.get(dirPath).files.push(file);
    }
  }

  const byName = (a, b) => path.basename(a).localeCompare(path.basename(b));
  const sorted = [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
  sorted.forEach((group) => group.files.sort(byName));
  return sorted;
}

module.exports = { groupFavorites };
