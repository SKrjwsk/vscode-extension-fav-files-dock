'use strict';
// Smoke test of the VS Code layer with a stubbed `vscode` module. Usage: node smoke.test.js <EXT> <tmp>
const Module = require('module');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const extensionDir = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const tmp = fs.mkdtempSync(path.join(process.argv[3] || require('os').tmpdir(), 'smoke-'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// --- vscode stub ---
const registered = {};
const executed = [];
const messages = { info: [], warning: [], error: [] };
const listeners = { folders: [], rename: [], delete: [] };
let decorationProvider;
let treeView;
let modalAnswer;
let activeTab;

class EventEmitter {
  constructor() {
    this.listeners = [];
    this.event = (listener) => {
      this.listeners.push(listener);
      return { dispose() {} };
    };
  }
  fire(value) {
    this.listeners.forEach((listener) => listener(value));
  }
  dispose() {}
}
class Uri {
  constructor(scheme, fsPath) {
    this.scheme = scheme;
    this.fsPath = fsPath;
  }
  static file(fsPath) {
    return new Uri('file', fsPath);
  }
}
class TreeItem {
  constructor(labelOrUri, collapsibleState) {
    if (labelOrUri instanceof Uri) {
      this.resourceUri = labelOrUri;
    } else {
      this.label = labelOrUri;
    }
    this.collapsibleState = collapsibleState;
  }
}
class ThemeIcon {
  constructor(id) {
    this.id = id;
  }
}
ThemeIcon.Folder = new ThemeIcon('folder');
class ThemeColor {
  constructor(id) {
    this.id = id;
  }
}
class FileDecoration {
  constructor(badge, tooltip, color) {
    Object.assign(this, { badge, tooltip, color });
  }
}
class RelativePattern {
  constructor(base, pattern) {
    this.base = base;
    this.pattern = pattern;
  }
}
const watchers = [];
// the stub watcher reports a change of the watched file, like VS Code after a write from another window
const fireStorageChange = () => watchers.forEach((watcher) => watcher.handlers.onDidChange());
const subscribe = (list) => (listener) => {
  list.push(listener);
  return { dispose() {} };
};

const workspace = path.join(tmp, 'ws');
const otherFolder = path.join(tmp, 'other-ws');
const workspaceFolders = [{ name: 'ws', uri: Uri.file(workspace) }];
const vscodeStub = {
  EventEmitter,
  Uri,
  RelativePattern,
  TreeItem,
  ThemeIcon,
  ThemeColor,
  FileDecoration,
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  window: {
    createTreeView: (id, options) => {
      const visibility = new EventEmitter();
      treeView = { id, options, message: undefined, visible: true, onDidChangeVisibility: visibility.event, visibility, dispose() {} };
      return treeView;
    },
    registerFileDecorationProvider: (provider) => {
      decorationProvider = provider;
      return { dispose() {} };
    },
    showInformationMessage: (message) => messages.info.push(message),
    showErrorMessage: (message) => messages.error.push(message),
    showWarningMessage: async (message, options) => {
      messages.warning.push({ message, options });
      return options && options.modal ? modalAnswer : undefined;
    },
    tabGroups: { get activeTabGroup() { return { activeTab }; } },
  },
  commands: {
    registerCommand: (id, handler) => {
      registered[id] = handler;
      return { dispose() {} };
    },
    executeCommand: async (...args) => executed.push(args),
  },
  workspace: {
    workspaceFolders,
    getWorkspaceFolder: (uri) => workspaceFolders
      .filter((folder) => uri.fsPath === folder.uri.fsPath || uri.fsPath.startsWith(folder.uri.fsPath + path.sep))
      .sort((a, b) => b.uri.fsPath.length - a.uri.fsPath.length)[0],
    createFileSystemWatcher: (pattern) => {
      const watcher = { pattern, handlers: {}, dispose() {} };
      for (const name of ['onDidCreate', 'onDidChange', 'onDidDelete']) {
        watcher[name] = (handler) => {
          watcher.handlers[name] = handler;
          return { dispose() {} };
        };
      }
      watchers.push(watcher);
      return watcher;
    },
    onDidChangeWorkspaceFolders: subscribe(listeners.folders),
    onDidRenameFiles: subscribe(listeners.rename),
    onDidDeleteFiles: subscribe(listeners.delete),
  },
};
const originalLoad = Module._load;
Module._load = function load(request, ...rest) {
  return request === 'vscode' ? vscodeStub : originalLoad.call(this, request, ...rest);
};

// --- fixtures ---
const write = (file) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'x');
  return file;
};
const notes = path.join(workspace, 'docs', 'specs');
const alpha = write(path.join(notes, 'alpha.md'));
const beta = write(path.join(notes, 'beta.md'));
const readme = write(path.join(workspace, 'README.md'));
const outside = write(path.join(tmp, 'outside', 'o.md'));
const inOtherFolder = write(path.join(otherFolder, 'other.md'));
const storageDir = path.join(tmp, 'globalStorage', 'skrjwsk.fav-files-dock');
const storageFile = path.join(storageDir, 'favorites.json');
const onDisk = () => JSON.parse(fs.readFileSync(storageFile, 'utf8')).workspaces;
const lastContextPaths = () => executed.filter((args) => args[0] === 'setContext' && args[1] === 'skFavFiles.paths').pop()[2];

(async () => {
  // package.json contributes what the code uses
  const manifest = JSON.parse(fs.readFileSync(path.join(extensionDir, 'package.json'), 'utf8'));
  assert.strictEqual(manifest.name, 'fav-files-dock');
  assert.strictEqual(manifest.publisher, 'skrjwsk');
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.strictEqual(manifest.engines.vscode, '^1.80.0');
  assert.strictEqual(manifest.dependencies, undefined);
  assert.deepStrictEqual(manifest.activationEvents, ['onStartupFinished'], 'Explorer stars need activation without opening the panel');
  const contributes = manifest.contributes;
  assert.deepStrictEqual(contributes.viewsContainers.activitybar, [{ id: 'skFavFiles', title: 'Favorites', icon: 'media/star.svg' }]);
  assert.ok(fs.existsSync(path.join(extensionDir, 'media', 'star.svg')));
  assert.deepStrictEqual(contributes.views.skFavFiles, [{ id: 'skFavFiles.list', name: 'Favorites' }]);
  assert.deepStrictEqual(contributes.colors.map((color) => color.id), ['skFavFiles.favoriteForeground']);
  const declared = contributes.commands.map((command) => command.command).sort();
  const menuCommands = Object.values(contributes.menus).flat().map((entry) => entry.command);
  menuCommands.forEach((command) => assert.ok(declared.includes(command), `menu uses undeclared ${command}`));
  assert.ok(contributes.menus['explorer/context'].every((entry) => entry.when.includes('!explorerResourceIsFolder')));

  // activation: no file yet -> empty list
  const context = { subscriptions: [], globalStorageUri: Uri.file(storageDir) };
  require(path.join(extensionDir, 'extension.js')).activate(context);
  assert.deepStrictEqual(Object.keys(registered).sort(), declared);
  assert.strictEqual(treeView.id, 'skFavFiles.list');
  assert.strictEqual(treeView.options.showCollapseAll, true);
  const tree = treeView.options.treeDataProvider;
  assert.deepStrictEqual(tree.getChildren(), []);
  assert.deepStrictEqual(lastContextPaths(), []);
  assert.ok(!fs.existsSync(storageFile), 'nothing written before the first mark');
  assert.strictEqual(watchers.length, 1);
  assert.strictEqual(watchers[0].pattern.base.fsPath, storageDir);
  assert.strictEqual(watchers[0].pattern.pattern, 'favorites.json');
  let changedDecorations = [];
  decorationProvider.onDidChangeFileDecorations((uris) => { changedDecorations = uris.map((uri) => uri.fsPath); });

  // Explorer: multi-select add
  registered['skFavFiles.add'](Uri.file(alpha), [Uri.file(alpha), Uri.file(readme)]);
  assert.deepStrictEqual(onDisk(), { [workspace]: [alpha, readme] });
  assert.deepStrictEqual(lastContextPaths().sort(), [alpha, readme].sort());
  assert.deepStrictEqual(changedDecorations.sort(), [alpha, readme].sort());
  const star = decorationProvider.provideFileDecoration(Uri.file(alpha));
  assert.strictEqual(star.badge, '★');
  assert.strictEqual(star.color.id, 'skFavFiles.favoriteForeground');
  assert.strictEqual(decorationProvider.provideFileDecoration(Uri.file(beta)), undefined);
  assert.strictEqual(decorationProvider.provideFileDecoration(new Uri('untitled', alpha)), undefined);

  // editor title: (uri, editor context object)
  registered['skFavFiles.add'](Uri.file(beta), { groupId: 1 });
  assert.deepStrictEqual(onDisk()[workspace], [alpha, readme, beta]);

  // outside the open folders -> warning, not added
  registered['skFavFiles.add'](Uri.file(outside));
  assert.ok(messages.warning.pop().message.includes('o.md'));
  assert.strictEqual(onDisk()[workspace].length, 3);

  // tree: groups by directory, files by name
  const groups = tree.getChildren();
  const groupItems = groups.map((group) => tree.getTreeItem(group));
  assert.deepStrictEqual(groupItems.map((item) => item.label), ['docs/specs', 'ws']);
  assert.deepStrictEqual(groupItems.map((item) => item.description), ['2', '1']);
  assert.strictEqual(groupItems[0].contextValue, 'skFavGroup');
  assert.strictEqual(groupItems[0].id, `group:${notes}`);
  const files = tree.getChildren(groups[0]);
  const fileItems = files.map((file) => tree.getTreeItem(file));
  assert.deepStrictEqual(fileItems.map((item) => item.resourceUri.fsPath), [alpha, beta]);
  assert.strictEqual(fileItems[0].contextValue, 'skFavFile');
  assert.strictEqual(fileItems[0].command.command, 'skFavFiles.openEntry');

  // open entry, panel actions on an entry
  registered['skFavFiles.openEntry'](files[0]);
  assert.deepStrictEqual(executed.pop(), ['vscode.open', Uri.file(alpha)]);
  registered['skFavFiles.reveal'](files[0]);
  assert.deepStrictEqual(executed.pop(), ['revealInExplorer', Uri.file(alpha)]);
  registered['skFavFiles.copyRelativePath'](files[0]);
  assert.deepStrictEqual(executed.pop(), ['copyRelativeFilePath', Uri.file(alpha)]);

  // palette toggle on the active tab
  activeTab = { input: { uri: Uri.file(beta) } };
  registered['skFavFiles.toggle']();
  assert.deepStrictEqual(onDisk()[workspace], [alpha, readme]);
  registered['skFavFiles.toggle']();
  assert.deepStrictEqual(onDisk()[workspace], [alpha, readme, beta]);
  activeTab = undefined;
  registered['skFavFiles.toggle']();
  assert.strictEqual(messages.info.pop(), 'No file in the active editor.');

  // missing file: grey decoration, missing context value, open shows a warning
  fs.renameSync(beta, `${beta}.moved`);
  const missingEntry = { kind: 'file', filePath: beta };
  assert.strictEqual(tree.getTreeItem(missingEntry).contextValue, 'skFavFileMissing');
  assert.strictEqual(decorationProvider.provideFileDecoration(Uri.file(beta)).color.id, 'disabledForeground');
  const executedBefore = executed.length;
  registered['skFavFiles.openEntry'](missingEntry);
  assert.strictEqual(executed.length, executedBefore);
  assert.ok(messages.warning.pop().message.startsWith('File not found'));
  fs.renameSync(`${beta}.moved`, beta);

  // remove: entry button, Explorer menu
  registered['skFavFiles.removeEntry'](missingEntry);
  assert.deepStrictEqual(onDisk()[workspace], [alpha, readme]);
  registered['skFavFiles.remove'](Uri.file(readme), [Uri.file(readme)]);
  assert.deepStrictEqual(onDisk()[workspace], [alpha]);

  // rename and delete events from VS Code
  registered['skFavFiles.add'](Uri.file(beta));
  const renamedNotes = path.join(workspace, 'docs', 'archive');
  listeners.rename.forEach((listener) => listener({ files: [{ oldUri: Uri.file(notes), newUri: Uri.file(renamedNotes) }] }));
  assert.deepStrictEqual(onDisk()[workspace], [path.join(renamedNotes, 'alpha.md'), path.join(renamedNotes, 'beta.md')]);
  listeners.delete.forEach((listener) => listener({ files: [Uri.file(path.join(renamedNotes, 'beta.md'))] }));
  assert.deepStrictEqual(onDisk()[workspace], [path.join(renamedNotes, 'alpha.md')]);

  // remove group: dismissed, then confirmed
  registered['skFavFiles.add'](Uri.file(alpha), [Uri.file(alpha), Uri.file(beta)]);
  const notesGroup = tree.getChildren().find((group) => group.group.dirPath === notes);
  modalAnswer = undefined;
  await registered['skFavFiles.removeGroup'](notesGroup);
  assert.strictEqual(messages.warning.pop().message, 'Remove 2 favorites in "docs/specs"?');
  assert.strictEqual(onDisk()[workspace].length, 3);
  modalAnswer = 'Remove';
  await registered['skFavFiles.removeGroup'](notesGroup);
  assert.deepStrictEqual(onDisk()[workspace], [path.join(renamedNotes, 'alpha.md')]);

  // another window writes the file -> reloaded after the watcher event and the debounce
  const otherWindowData = { version: 1, workspaces: { [workspace]: [readme], [otherFolder]: [inOtherFolder] } };
  fs.writeFileSync(`${storageFile}.other.tmp`, JSON.stringify(otherWindowData));
  fs.renameSync(`${storageFile}.other.tmp`, storageFile);
  fireStorageChange();
  await sleep(300);
  assert.deepStrictEqual(lastContextPaths(), [readme], 'only the list of the open folder');
  assert.deepStrictEqual(tree.getChildren().map((group) => group.group.label), ['ws']);

  // second open folder -> its list shows up, labels get the folder prefix
  workspaceFolders.push({ name: 'other-ws', uri: Uri.file(otherFolder) });
  listeners.folders.forEach((listener) => listener());
  assert.deepStrictEqual(tree.getChildren().map((group) => group.group.label), ['other-ws', 'ws']);
  workspaceFolders.pop();
  listeners.folders.forEach((listener) => listener());

  // broken file: message in the view, nothing written, file kept
  fs.writeFileSync(storageFile, '{ broken');
  fireStorageChange();
  await sleep(300);
  assert.ok(String(treeView.message).includes('Invalid JSON'), treeView.message);
  registered['skFavFiles.add'](Uri.file(alpha));
  assert.ok(messages.error.pop().startsWith('Favorites not saved'));
  listeners.delete.forEach((listener) => listener({ files: [Uri.file(readme)] }));
  assert.strictEqual(messages.error.length, 0, 'file events stay quiet');
  assert.strictEqual(fs.readFileSync(storageFile, 'utf8'), '{ broken');

  // fixed by hand -> works again
  fs.writeFileSync(storageFile, JSON.stringify({ version: 1, workspaces: {} }));
  fireStorageChange();
  await sleep(300);
  assert.strictEqual(treeView.message, undefined);
  registered['skFavFiles.add'](Uri.file(alpha));
  assert.deepStrictEqual(onDisk()[workspace], [alpha]);

  context.subscriptions.forEach((subscription) => subscription.dispose());
  console.log('SMOKE OK');
  process.exit(0);
})().catch((error) => {
  console.error('SMOKE FAIL:', error);
  process.exit(1);
});
