const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const load = require('./load-ts.cjs');
const { createPhotoCache } = load('frontend/src/services/photoCache.ts');
test('two views share one photo download, and releasing one does not cancel the other', async () => {
  let loads = 0, resolve, signal; const revoked = [];
  const cache = createPhotoCache((_src, value) => { loads++; signal = value; return new Promise(r => { resolve = r; }); }, 2, () => 'blob:shared', url => revoked.push(url));
  const first = cache.acquire('/photo'), second = cache.acquire('/photo'); await Promise.resolve();
  assert.equal(loads,1); first.release(); assert.equal(signal.aborted,false);
  resolve(new Blob(['image'])); assert.equal(await second.promise,'blob:shared'); second.release();
  const again = cache.acquire('/photo'); assert.equal(await again.promise,'blob:shared'); assert.equal(loads,1); again.release();
  cache.clear(); assert.deepEqual(revoked,['blob:shared']);
});
test('last consumer leaving aborts the download; a later view can retry', async () => {
  let loads = 0;
  const cache = createPhotoCache(async () => { loads++; return new Blob(['image']); },2,()=> 'blob:new',()=>{});
  const old = cache.acquire('/photo'); const rejected = assert.rejects(old.promise,/cancelada/); old.release(); await rejected;
  const next = cache.acquire('/photo'); assert.equal(await next.promise,'blob:new'); assert.equal(loads,1); next.release(); cache.clear();
});
test('failed downloads are not cached and unused URLs are evicted within the limit', async () => {
  const revoked=[]; let attempts=0;
  const cache = createPhotoCache(async () => { if (++attempts===1) throw new Error('network'); return new Blob(); },1,()=> 'blob:'+attempts,url=>revoked.push(url));
  const failed=cache.acquire('/a'); await assert.rejects(failed.promise,/network/); failed.release();
  const first=cache.acquire('/a'); assert.equal(await first.promise,'blob:2'); first.release();
  const second=cache.acquire('/b'); await second.promise; second.release(); assert.deepEqual(revoked,['blob:2']);
  cache.clear(); assert.deepEqual(revoked,['blob:2','blob:3']);
});
test('the API catalogue only advertises static assets present in the shipped frontend', () => {
  const {availableMaterialPhotos}=load('backend/src/services/MaterialPhotos.ts',{
    sharp: {}, '../config/db': {}, './OperationalService': {}
  });
  const assets=availableMaterialPhotos(); assert.ok(assets.length);
  for(const item of assets) assert.ok(fs.existsSync(path.resolve(__dirname,'../frontend/public'+item.foto_url)),item.foto_url);
});
