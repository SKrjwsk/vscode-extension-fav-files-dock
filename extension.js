'use strict';
// VS Code entry point: favorite files marked with a star in Explorer and listed in the "Favorites" panel.
const vscode = require('vscode');
const { FavoritesModel } = require('./favorites-model');
const { FavoritesDecorations, FavoritesTree } = require('./favorites-view');
const { registerCommands } = require('./commands');

function activate(context) {
  const model = new FavoritesModel(context.globalStorageUri.fsPath);
  const tree = new FavoritesTree(model);
  const view = vscode.window.createTreeView('skFavFiles.list', { treeDataProvider: tree, showCollapseAll: true });
  const showError = () => {
    view.message = model.error ? `Favorites file error: ${model.error}` : undefined;
  };

  context.subscriptions.push(
    model,
    tree,
    view,
    model.onDidChange(showError),
    // existence of files is checked when the tree is built, so a visible panel is rebuilt
    view.onDidChangeVisibility(() => view.visible && tree.refresh()),
    vscode.window.registerFileDecorationProvider(new FavoritesDecorations(model)),
    ...model.watchStorage(),
    vscode.workspace.onDidChangeWorkspaceFolders(() => model.publish()),
    vscode.workspace.onDidRenameFiles((event) => model.applyRenames(event.files)),
    vscode.workspace.onDidDeleteFiles((event) => model.applyDeletes(event.files)),
    ...registerCommands(model),
  );
  model.reload();
}

function deactivate() {}

module.exports = { activate, deactivate };
