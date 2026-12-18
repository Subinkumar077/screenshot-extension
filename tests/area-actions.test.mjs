// Exercise the real worker message router with local stand-ins for extension APIs.
// No browser, permissions, network, downloads or clipboard access needed.
import assert from 'node:assert/strict';

const tab = { id: 5, index: 0, active: true, url: 'https://example.org/', windowId: 2 };
const sender = { tab, frameId: 0, id: 'snapshot-test', documentId: 'test-doc' };
const downloads = [], crops = [];
let handler, captures = 0, tabs = 0, current = true, switched = false;
const event = { addListener() {}, removeListener() {} };
globalThis.chrome = {
  runtime: { id: sender.id, onMessage: { addListener(fn) { handler = fn; } } },
  tabs: {
    get: async () => ({ ...tab, active: !switched }),
    create: async () => { tabs++; },
    captureVisibleTab: async () => {
      captures++;
      return 'data:image/png;base64,' + 'AAAA'.repeat(40);
    },
  },
  scripting: { executeScript: async () => [{ result: current, documentId: sender.documentId }] },
  downloads: {
    download: async item => { downloads.push(item); return 3; },
    onChanged: event,
    search: (query, cb) => cb([{ state: 'complete' }]),
  },
};
globalThis.createImageBitmap = async () => ({ width: 1800, height: 1200, close() {} });
globalThis.OffscreenCanvas = class {
  getContext() { return { drawImage(_bitmap, ...coords) { crops.push(coords); } }; }
  async convertToBlob() { return new Blob(['crop'], { type: 'image/png' }); }
};
globalThis.FileReader = class {
  async readAsDataURL(blob) {
    this.result = 'data:image/png;base64,' + Buffer.from(await blob.arrayBuffer()).toString('base64');
    this.onload();
  }
};
await import('../background.js');

function send(action) {
  const message = { type: 'AREA_CAPTURE', rect: { x: 100, y: 40, w: 320, h: 200 },
    vw: 1200, vh: 800, pixelRatio: 1.5, token: 'test', action };
  return new Promise(resolve => assert.equal(handler(message, sender, resolve), true));
}
const copy = await send('copy');
assert.deepEqual(copy, { ok: true, png: 'data:image/png;base64,Y3JvcA==' });
assert.deepEqual(crops[0], [150, 60, 480, 300, 0, 0, 480, 300]);
assert.equal(downloads.length, 0);
assert.equal(tabs, 0);
console.log('ok - Copy returns only the crop and never opens a tab or downloads');

assert.deepEqual(await send('save'), { ok: true, completed: true });
assert.equal(downloads.length, 1);
assert.equal(downloads[0].url, copy.png);
assert.match(downloads[0].filename, /^Snapshot_area_example\.org_.*\.png$/);
assert.equal(downloads[0].saveAs, false);
assert.equal(tabs, 0);
console.log('ok - Save downloads the same PNG directly');

current = false;
assert.equal((await send('save')).ok, false);
switched = true;
assert.equal((await send('copy')).error.code, 'TAB_CHANGED');
assert.equal((await send('invalid')).ok, false);
assert.equal(captures, 2);
assert.equal(downloads.length, 1);
assert.equal(tabs, 0);
console.log('ok - stale views, switched tabs and invalid actions are rejected');
