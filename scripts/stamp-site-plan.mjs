import crypto from 'node:crypto';
import zlib from 'node:zlib';
export const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
export function makePlan(previous,assets){
 const files=Object.fromEntries(previous.map(f=>[f.path,f.hash])), compressed=new Map(),changed=[],plainHashes={};
 for(const [p,b] of assets){if(p!='/index.html'&&files[p])continue;if(!b.length)continue;const gz=zlib.gzipSync(b,{level:9,mtime:0}),h=sha(gz);files[p]=h;compressed.set(h,gz);changed.push(p);plainHashes[p]=sha(b);}
 return {files,compressed,changed,plainHashes};
}
