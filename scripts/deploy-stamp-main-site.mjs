// Publish the built main app without dropping any current Hosting asset/config.
import fs from 'node:fs';import path from 'node:path';import {GoogleAuth} from 'google-auth-library';import {makePlan,sha} from './stamp-site-plan.mjs';
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..'),site='indian-heritage-gallery',base=`https://firebasehosting.googleapis.com/v1beta1/sites/${site}`,out=path.join(root,'.heritage/stamp-main-site-release-v1');fs.mkdirSync(out,{recursive:true});
const client=await new GoogleAuth({credentials:JSON.parse(fs.readFileSync(path.join(root,'.secrets/firebase-sa.json'))),scopes:['https://www.googleapis.com/auth/firebase.hosting']}).getClient();
const api=async(url,method='GET',data)=>(await client.request({url,method,data})).data;
const filesFor=async(name)=>{let rows=[],token;do{const d=await api(`https://firebasehosting.googleapis.com/v1beta1/${name}/files?pageSize=1000${token?'&pageToken='+encodeURIComponent(token):''}`);rows.push(...(d.files||[]));token=d.nextPageToken;}while(token);return rows;};
const old=(await api(`${base}/releases?pageSize=1`)).releases[0],prior=await filesFor(old.version.name);
const assets=new Map();const dist=path.join(root,'frontend/dist');
function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())walk(p);else if(!e.isSymbolicLink())assets.set('/'+path.relative(dist,p).split(path.sep).join('/'),fs.readFileSync(p));}}walk(dist);
const index=assets.get('/index.html')?.toString();if(!index||!index.includes('/assets/index-')||index.includes('stamp-preview-access'))throw Error('Incomplete/unexpected build');
for(const ref of [...index.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g)].map(m=>m[1]))if(!assets.get(ref)?.length)throw Error('Missing referenced asset '+ref);
const plan=makePlan(prior,assets),backup=path.join(out,'backup-'+old.version.name.split('/').pop()+'.json');if(!fs.existsSync(backup))fs.writeFileSync(backup,JSON.stringify({old,prior},null,2),{flag:'wx'});
console.log(JSON.stringify({old:old.version.name,preserved:prior.length-1,changed:plan.changed}));
if(!process.argv.includes('--apply'))process.exit(0);
const version=await api(`${base}/versions`,'POST',{config:old.version.config});
const p=await api(`https://firebasehosting.googleapis.com/v1beta1/${version.name}:populateFiles`,'POST',{files:plan.files});
for(const h of p.uploadRequiredHashes||[]){if(!plan.compressed.has(h))throw Error('Prior asset unavailable '+h);await client.request({url:p.uploadUrl+'/'+h,method:'POST',data:plan.compressed.get(h),headers:{'Content-Type':'application/octet-stream'}});}
await api(`https://firebasehosting.googleapis.com/v1beta1/${version.name}?update_mask=status`,'PATCH',{status:'FINALIZED'});
const staged=await filesFor(version.name);if(staged.length!==Object.keys(plan.files).length||staged.some(f=>plan.files[f.path]!==f.hash))throw Error('Staged manifest mismatch');
if((await api(`${base}/releases?pageSize=1`)).releases[0].name!==old.name)throw Error('Concurrent release; refusing');
const release=await api(`${base}/releases?versionName=${encodeURIComponent(version.name)}`,'POST',{});
const current=(await api(`${base}/releases?pageSize=1`)).releases[0];if(current.version.name!==version.name)throw Error('Release readback mismatch');
const after=await filesFor(version.name);if(after.length!==staged.length||after.some(f=>plan.files[f.path]!==f.hash))throw Error('Final manifest mismatch');
for(const u of plan.changed.filter(x=>x==='/index.html'||/\.(js|css)$/.test(x))){let ok=false;for(let n=0;n<4;n++){const r=await fetch(`https://${site}.web.app${u}?verify=${Date.now()}`);if(r.ok&&sha(Buffer.from(await r.arrayBuffer()))===plan.plainHashes[u]){ok=true;break;}await new Promise(r=>setTimeout(r,2500));}if(!ok)throw Error('HTTP bytes mismatch '+u);}
fs.writeFileSync(path.join(out,'apply-result.json'),JSON.stringify({release:release.name,version:version.name,previous:old.version.name,preserved:prior.length-1,totalFiles:after.length,changed:plan.changed,verified:true},null,2));console.log('VERIFIED '+version.name+' '+after.length+' files');
