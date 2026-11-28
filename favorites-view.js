'use strict';
// Star decoration (Explorer, editor tabs, panel) and the panel tree: folder group -> favorite file.
const vscode = require('vscode');
const { groupFavorites } = require('./favorites-groups');
const { fileExists } = require('./favorites-store');

const STAR = '★';

class FavoritesDecorations {
  constructor(model) {
    this.model = model;
    this.emitter = new vscode.EventEmitter();
    this.onDidChangeFileDecorations = this.emitter.event;
    this.subscription = model.onDidChange((paths) => this.emitter.fire(paths.map((fsPath) => vscode.Uri.file(fsPath))));
  }

  provideFileDecoration(uri) {
    if (uri.scheme !== 'file' || !this.model.isFavorite(uri.fsPath)) {
      return undefined;
    }
    if (!fileExists(uri.fsPath)) {
      return new vscode.FileDecoration(STAR, 'File not found', new vscode.ThemeColor('disabledForeground'));
    }
    return new vscode.FileDecoration(STAR, 'Favorite', new vscode.ThemeColor('skFavFiles.favoriteForeground'));
  }

  dispose() {
    this.subscription.dispose();
    this.emitter.dispose();
  }
}

function groupTreeItem(group) {
  const item = new vscode.TreeItem(group.label, vscode.TreeItemCollapsibleState.Expanded);
  item.id = `group:${group.dirPath}`;
  item.contextValue = 'skFavGroup';
  item.description = String(group.files.length);
  item.tooltip = group.dirPath;
  item.iconPath = vscode.ThemeIcon.Folder;
  item.resourceUri = vscode.Uri.file(group.dirPath);
  return item;
}

function fileTreeItem(filePath) {
  const item = new vscode.TreeItem(vscode.Uri.file(filePath), vscode.TreeItemCollapsibleState.None);
  const exists = fileExists(filePath);
  item.id = `file:${filePath}`;
  item.contextValue = exists ? 'skFavFile' : 'skFavFileMissing';
  item.tooltip = exists ? filePath : `File not found: ${filePath}`;
  item.command = { command: 'skFavFiles.openEntry', title: 'Open', arguments: [{ kind: 'file', filePath }] };
  return item;
}

class FavoritesTree {
  constructor(model) {
    this.model = model;
    this.emitter = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.emitter.event;
    this.subscription = model.onDidChange(() => this.refresh());
  }

  refresh() {
    this.emitter.fire(undefined);
  }

  getChildren(element) {
    if (!element) {
      return groupFavorites(this.model.folders()).map((group) => ({ kind: 'group', group }));
    }
    if (element.kind === 'group') {
      return element.group.files.map((filePath) => ({ kind: 'file', filePath }));
    }
    return [];
  }

  getTreeItem(element) {
    return element.kind === 'group' ? groupTreeItem(element.group) : fileTreeItem(element.filePath);
  }

  dispose() {
    this.subscription.dispose();
    this.emitter.dispose();
  }
}

module.exports = { FavoritesDecorations, FavoritesTree, STAR };
