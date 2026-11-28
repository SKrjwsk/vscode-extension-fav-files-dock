'use strict';
// Unit tests: each section asserts and prints "<name> ok". Usage: node unit.test.js <dir> <tmp>
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const tmp = fs.mkdtempSync(path.join(process.argv[3] || require('os').tmpdir(), 'unit-'));
const { FavoritesStore, FavoritesFileError, readFavorites, isUnder, fileExists } = require(path.join(root, 'favorites-store.js'));
const { groupFavorites } = require(path.join(root, 'favorites-groups.js'));

const NOTES = '/home/dev/notes';
const SHOP = '/home/dev/notes/projects/shop';
const at = (...parts) => path.join(...parts);
let fileCounter = 0;
const newStore = () => new FavoritesStore(at(tmp, `store-${++fileCounter}`, 'favorites.json'));
const onDisk = (store) => JSON.parse(fs.readFileSync(store.filePath, 'utf8'));

// --- isUnder, fileExists ---
{
  assert.ok(isUnder('/a/b', '/a/b'));
  assert.ok(isUnder('/a/b/c.md', '/a/b'));
  assert.ok(!isUnder('/a/bc/c.md', '/a/b'));
  const file = at(tmp, 'exists.md');
  fs.writeFileSync(file, 'x');
  assert.ok(fileExists(file));
  assert.ok(!fileExists(tmp), 'a directory is not a file');
  assert.ok(!fileExists(at(tmp, 'nope.md')));
  console.log('paths ok');
}

// --- read: missing file, broken file, wrong format ---
{
  const store = newStore();
  store.load();
  assert.deepStrictEqual(store.data, { version: 1, workspaces: {} });
  assert.deepStrictEqual(store.listFor(NOTES), []);

  const broken = at(tmp, 'broken.json');
  fs.writeFileSync(broken, '{ not json');
  assert.throws(() => readFavorites(broken), FavoritesFileError);
  for (const content of [{ version: 2, workspaces: {} }, { version: 1 }, { version: 1, workspaces: [] }, { version: 1, workspaces: { a: 'x' } }, { version: 1, workspaces: { a: [1] } }]) {
    fs.writeFileSync(broken, JSON.stringify(content));
    assert.throws(() => readFavorites(broken), FavoritesFileError, JSON.stringify(content));
  }

  // a broken file is never overwritten by a change
  const brokenStore = new FavoritesStore(broken);
  fs.writeFileSync(broken, '{ not json');
  assert.throws(() => brokenStore.add(NOTES, [`${NOTES}/a.md`]), FavoritesFileError);
  assert.strictEqual(fs.readFileSync(broken, 'utf8'), '{ not json');
  console.log('read ok');
}

// --- add, remove, no duplicates, empty lists pruned ---
{
  const store = newStore();
  assert.strictEqual(store.add(NOTES, [`${NOTES}/a.md`, `${NOTES}/a.md`, `${NOTES}/b.md`]), true);
  assert.deepStrictEqual(store.listFor(NOTES), [`${NOTES}/a.md`, `${NOTES}/b.md`]);
  assert.strictEqual(store.add(NOTES, [`${NOTES}/a.md`]), false, 'already there');
  assert.deepStrictEqual(onDisk(store).workspaces[NOTES], [`${NOTES}/a.md`, `${NOTES}/b.md`]);
  assert.strictEqual(fs.readdirSync(path.dirname(store.filePath)).length, 1, 'no temp file left');

  // lists of folders are independent
  store.add(SHOP, [`${SHOP}/docs/x.md`]);
  assert.deepStrictEqual(store.listFor(SHOP), [`${SHOP}/docs/x.md`]);
  assert.deepStrictEqual(store.listFor(NOTES), [`${NOTES}/a.md`, `${NOTES}/b.md`]);

  // remove only from the given folders
  store.add(NOTES, [`${SHOP}/docs/x.md`]);
  assert.strictEqual(store.removeFrom([SHOP], [`${SHOP}/docs/x.md`]), true);
  assert.strictEqual(onDisk(store).workspaces[SHOP], undefined, 'empty list pruned');
  assert.ok(store.listFor(NOTES).includes(`${SHOP}/docs/x.md`));
  assert.strictEqual(store.removeFrom([SHOP], [`${NOTES}/nothing.md`]), false);
  console.log('add/remove ok');
}

// --- every change reads the file fresh: another window's write is kept ---
{
  const windowA = newStore();
  const windowB = new FavoritesStore(windowA.filePath);
  windowA.add(NOTES, [`${NOTES}/a.md`]);
  windowB.add(NOTES, [`${NOTES}/b.md`]);
  windowA.add(NOTES, [`${NOTES}/c.md`]);
  assert.deepStrictEqual(onDisk(windowA).workspaces[NOTES], [`${NOTES}/a.md`, `${NOTES}/b.md`, `${NOTES}/c.md`]);
  console.log('fresh read ok');
}

// --- rename and delete ---
{
  const store = newStore();
  store.add(NOTES, [`${NOTES}/notes/a.md`, `${NOTES}/notes/sub/b.md`, `${NOTES}/other.md`]);
  store.add(SHOP, [`${SHOP}/docs/x.md`]);
  assert.ok(store.hasAnyUnder([`${NOTES}/notes`]));
  assert.ok(!store.hasAnyUnder([`${NOTES}/nothing`]));

  // folder rename moves everything under it, keeps the order
  const noFolder = () => undefined;
  assert.strictEqual(store.renamePaths([{ oldPath: `${NOTES}/notes`, newPath: `${NOTES}/docs` }], noFolder), true);
  assert.deepStrictEqual(store.listFor(NOTES), [`${NOTES}/docs/a.md`, `${NOTES}/docs/sub/b.md`, `${NOTES}/other.md`]);
  assert.strictEqual(store.renamePaths([{ oldPath: `${NOTES}/nothing`, newPath: `${NOTES}/x` }], noFolder), false);

  // moved out of its folder into another open folder -> that folder's list
  const moved = `${NOTES}/inbox/x.md`;
  store.renamePaths([{ oldPath: `${SHOP}/docs/x.md`, newPath: moved }], (p) => (isUnder(p, NOTES) ? NOTES : undefined));
  assert.deepStrictEqual(store.listFor(SHOP), []);
  assert.ok(store.listFor(NOTES).includes(moved));

  // moved outside all open folders -> stays in its list
  store.renamePaths([{ oldPath: `${NOTES}/other.md`, newPath: '/elsewhere/other.md' }], noFolder);
  assert.ok(store.listFor(NOTES).includes('/elsewhere/other.md'));

  // delete of a folder removes everything under it
  assert.strictEqual(store.removeUnder([`${NOTES}/docs`]), true);
  assert.deepStrictEqual(store.listFor(NOTES), ['/elsewhere/other.md', moved]);
  console.log('rename/delete ok');
}

// --- groups ---
{
  const single = groupFavorites([{ name: 'notes', fsPath: NOTES, files: [
    `${NOTES}/drafts/z.md`, `${NOTES}/README.md`, `${NOTES}/drafts/a.md`, `${NOTES}/projects/shop/docs/x.md`,
  ] }]);
  assert.deepStrictEqual(single.map((group) => group.label), ['drafts', 'notes', 'projects/shop/docs']);
  assert.deepStrictEqual(single[0].files, [`${NOTES}/drafts/a.md`, `${NOTES}/drafts/z.md`]);
  assert.strictEqual(single[1].dirPath, NOTES);

  const multi = groupFavorites([
    { name: 'api', fsPath: '/w/api', files: ['/w/api/src/a.js', '/w/api/README.md'] },
    { name: 'web', fsPath: '/w/web', files: ['/w/web/src/b.js'] },
  ]);
  assert.deepStrictEqual(multi.map((group) => group.label), ['api', 'api/src', 'web/src']);
  assert.deepStrictEqual(groupFavorites([]), []);
  console.log('groups ok');
}

console.log('UNIT OK');
