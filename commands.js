'use strict';
// Commands: mark and unmark files (Explorer, editor title, palette) and actions on panel entries.
const path = require('path');
const vscode = require('vscode');
const { fileExists } = require('./favorites-store');

// Explorer passes (clicked uri, all selected uris); editor title passes the editor uri; the palette passes nothing.
function targetUris(uri, selectedUris) {
  if (Array.isArray(selectedUris) && selectedUris.length > 0) {
    return selectedUris.filter((candidate) => candidate instanceof vscode.Uri && candidate.scheme === 'file');
  }
  if (uri instanceof vscode.Uri) {
    return uri.scheme === 'file' ? [uri] : [];
  }
  const active = activeEditorUri();
  return active ? [active] : [];
}

function activeEditorUri() {
  const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
  const uri = tab && tab.input && tab.input.uri;
  return uri instanceof vscode.Uri && uri.scheme === 'file' ? uri : undefined;
}

function addFavorites(model, uris) {
  if (uris.length === 0) {
    vscode.window.showInformationMessage('No file to add to favorites.');
    return;
  }
  const outside = model.add(uris);
  if (outside.length > 0) {
    vscode.window.showWarningMessage(`Outside the open folders, not added: ${outside.map((file) => path.basename(file)).join(', ')}`);
  }
}

function toggleActive(model) {
  const uri = activeEditorUri();
  if (!uri) {
    vscode.window.showInformationMessage('No file in the active editor.');
    return;
  }
  if (model.isFavorite(uri.fsPath)) {
    model.remove([uri]);
    return;
  }
  addFavorites(model, [uri]);
}

function openEntry(element) {
  if (!fileExists(element.filePath)) {
    vscode.window.showWarningMessage(`File not found: ${element.filePath}`);
    return;
  }
  vscode.commands.executeCommand('vscode.open', vscode.Uri.file(element.filePath));
}

async function removeGroupAfterConfirmation(model, element) {
  const { label, files } = element.group;
  const answer = await vscode.window.showWarningMessage(
    `Remove ${files.length} favorites in "${label}"?`, { modal: true }, 'Remove');
  if (answer === 'Remove') {
    model.remove(files.map((file) => vscode.Uri.file(file)));
  }
}

function registerCommands(model) {
  const entryUri = (element) => vscode.Uri.file(element.filePath);
  const handlers = {
    'skFavFiles.add': (uri, selectedUris) => addFavorites(model, targetUris(uri, selectedUris)),
    'skFavFiles.remove': (uri, selectedUris) => model.remove(targetUris(uri, selectedUris)),
    'skFavFiles.toggle': () => toggleActive(model),
    'skFavFiles.openEntry': openEntry,
    'skFavFiles.removeEntry': (element) => model.remove([entryUri(element)]),
    'skFavFiles.removeGroup': (element) => removeGroupAfterConfirmation(model, element),
    'skFavFiles.reveal': (element) => vscode.commands.executeCommand('revealInExplorer', entryUri(element)),
    'skFavFiles.copyPath': (element) => vscode.commands.executeCommand('copyFilePath', entryUri(element)),
    'skFavFiles.copyRelativePath': (element) => vscode.commands.executeCommand('copyRelativeFilePath', entryUri(element)),
  };
  return Object.entries(handlers).map(([id, handler]) => vscode.commands.registerCommand(id, handler));
}

module.exports = { registerCommands };
