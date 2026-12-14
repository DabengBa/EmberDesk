import assert from 'node:assert/strict';
const { setConfigFilePath } = await import('../../src/util.ts');
setConfigFilePath(process.argv[2]);
globalThis.DATA_ROOT = process.argv[3];
const entry = await import('../../src/endpoints/worldinfo-routes.ts');
const { writeWorldInfoProjectionFile } = entry;
assert.equal(typeof writeWorldInfoProjectionFile, 'function');

for (const name of ['router', 'getCanonicalWorldInfoReadState', 'getCanonicalWorldInfoWriteState', 'readWorldInfoFile', 'writeWorldInfoProjectionFile']) {
    assert.equal(typeof entry[name], 'function');

}
assert.ok(entry.router.stack.some(layer => layer.route?.path === '/edit' && layer.route.methods.post));
