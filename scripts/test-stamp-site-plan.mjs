import test from 'node:test';
import assert from 'node:assert/strict';
import {makePlan} from './stamp-site-plan.mjs';
test('preserves all prior paths except index while adding built assets',()=>{
 const old=[{path:'/index.html',hash:'old'},{path:'/stamp-preview/catalogue.enc',hash:'private'},{path:'/assets/logo.png',hash:'real'}];
 const p=makePlan(old,new Map([['/index.html',Buffer.from('new')],['/assets/main-new.js',Buffer.from('js')],['/assets/logo.png',Buffer.alloc(0)]]));
 assert.equal(p.files['/stamp-preview/catalogue.enc'],'private');assert.equal(p.files['/assets/logo.png'],'real');assert.notEqual(p.files['/index.html'],'old');assert.ok(p.files['/assets/main-new.js']);assert.equal(p.changed.length,2);
});
