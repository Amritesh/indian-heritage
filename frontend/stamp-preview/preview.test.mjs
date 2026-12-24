import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { JSDOM } from 'jsdom';

async function ownerPreview(items) {
  const raw=crypto.getRandomValues(new Uint8Array(32)), iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
  const data={albums:[{id:'one',title:'Album one'}],items,generated_at:'offline test'};
  const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(data))));
  const bytes=new Uint8Array(12+encrypted.length);bytes.set(iv);bytes.set(encrypted,12);
  const dom=new JSDOM(html,{url:`https://preview.example/#key=${Buffer.from(raw).toString('base64url')}`,runScripts:'outside-only'});
  const w=dom.window;
  Object.defineProperty(w,'crypto',{value:crypto});
  Object.assign(w,{TextDecoder,Uint8Array,fetch:async()=>({ok:true,arrayBuffer:async()=>bytes.buffer})});
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
  w.eval(source.replace(/export /g,''));
  for(let attempt=0;attempt<100 && w.document.getElementById('explore').hidden;attempt++) await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(w.document.getElementById('explore').hidden,false,w.document.getElementById('lock-message').textContent);
  return dom;
}
const path = new URL('./index.html', import.meta.url);
const html = existsSync(path) ? readFileSync(path, 'utf8') : '';
const source = html.match(/<script type="module" id="catalogue-module">([\s\S]*?)<\/script>/)?.[1] || 'export const filterCatalogue = () => ({items: []});';
const api = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
test('research summary counts references and metadata without valuing any draft', () => {
  assert.equal(typeof api.researchSummary, 'function');
  const items = Object.freeze([
    Object.freeze({asking_references:[{asking_price_inr:'14.40'},{asking_price_inr:'999'}], supported_issue_metadata:{name:'Jai Kisan'}}),
    Object.freeze({asking_references:[{asking_price_inr:'0'}], supported_issue_metadata:{}}),
    Object.freeze({asking_references:null, supported_issue_metadata:null, market_value_inr:500}),
    null, [],
  ]);
  assert.deepEqual(api.researchSummary(items), {totalRecords:3, dealerLinkedRecords:2, askingReferences:3, supportedIssueMetadataRecords:1, unvaluedRecords:3});
  assert.deepEqual(api.researchSummary(null), {totalRecords:0, dealerLinkedRecords:0, askingReferences:0, supportedIssueMetadataRecords:0, unvaluedRecords:0});
});
test('unlock renders non-valuing coverage and dealer badges; filtering and lock clear private display', async () => {
  const dom=await ownerPreview([
    {id:'a',title:'Linked',album_id:'one',asking_references:[{asking_price_inr:'14.40'}],supported_issue_metadata:{name:'Issue'}},
    {id:'b',title:'Unlinked',album_id:'two'},
  ]);
  try {
    const d=dom.window.document, summary=d.getElementById('research-summary');
    assert.ok(summary,'coverage summary exists after unlock');
    assert.match(summary.textContent,/1 dealer-linked record.*1 asking reference.*1.*catalogue issue metadata.*2 unvalued records/i);
    assert.match(summary.textContent,/asking.*not.*valuation/i);
    assert.match(summary.textContent,/supported total.*unknown/i);
    assert.doesNotMatch(summary.textContent,/₹0|14\.40/);
    const cards=d.querySelectorAll('.card');
    assert.equal(cards[0].querySelector('.price').textContent,'Dealer asking reference');
    assert.match(cards[0].getAttribute('aria-label'),/dealer asking reference/i);
    assert.equal(cards[1].querySelector('.price').textContent,'Unpriced');
    d.getElementById('query').value='Unlinked';d.getElementById('query').dispatchEvent(new dom.window.Event('input'));
    assert.equal(d.querySelectorAll('.card').length,1);
    assert.match(summary.textContent,/2 unvalued records/);
    d.getElementById('reset').click();assert.equal(d.querySelectorAll('.card').length,2);
    d.getElementById('lock').click();assert.equal(summary.textContent,'');
    assert.equal(d.getElementById('explore').hidden,true);assert.equal(d.querySelectorAll('.card').length,0);
    assert.equal(dom.window.sessionStorage.length,0);
  } finally {dom.window.close();}
});
test('inspector shows exact research evidence as safe text and HTTPS links, not specimen certainty', async () => {
  const title='<img src=x onerror="alert(1)">';
  const ref={dealer:'phil',title,asking_price_inr:'14.40',retrieved_at:'2026-10-23T20:16:58.963039+00:00',product_url:'https://www.philindiastamps.com/products/example',comparability:{condition:{status:'unknown'},identity:{status:'candidate_equal_unverified'}},candidate_year_basis:'unknown or ambiguous; old release dates not used'};
  const unsafe=['javascript:alert(1)','http://dealer.example/product','//dealer.example/product','https://user:password@dealer.example/product'];
  const dom=await ownerPreview([{id:'a',title:'Linked',asking_references:[ref,...unsafe.map(product_url=>({...ref,product_url}))],supported_issue_metadata:{name:'Jai Kisan',release_date:'1967-01-11',denomination:{raw:'15p',value:'15',unit:'paise'}},official_candidate_count:2}]);
  try {
    const d=dom.window.document;d.querySelector('.card').click();
    const fields=d.getElementById('inspector-fields'), content=fields.textContent;
    assert.match(content,/AI_UNAPPROVED/);assert.match(content,/private/);assert.match(content,/unreviewed/);
    assert.match(content,/Dealer asking reference/);assert.match(content,/₹14\.40/);assert.match(content,/phil/);
    assert.match(content,/2026-10-23T20:16:58\.963039\+00:00/);assert.ok(content.includes(title));
    assert.match(content,/candidate_equal_unverified/);assert.match(content,/unknown or ambiguous; old release dates not used/);
    assert.match(content,/not.*valuation/i);assert.match(content,/not.*specimen certainty/i);
    assert.match(content,/Catalogue issue name.*Jai Kisan/);assert.match(content,/Catalogue issue date.*1967-01-11/);
    assert.match(content,/Catalogue issue denomination.*15p/);assert.match(content,/Official candidate count.*2/);
    const links=fields.querySelectorAll('a');assert.equal(links.length,1);assert.equal(links[0].href,ref.product_url);
    assert.equal(links[0].target,'_blank');assert.match(links[0].rel,/noopener/);assert.match(links[0].rel,/noreferrer/);
    assert.equal(links[0].referrerPolicy,'no-referrer');assert.equal(fields.querySelector('img'),null);
    assert.match(content,/Unsafe or missing product URL/);
    assert.equal(JSON.parse(d.getElementById('raw-fields').textContent).asking_references[0].title,title);
    d.getElementById('lock').click();assert.equal(fields.textContent,'');assert.equal(d.getElementById('raw-fields').textContent,'');
  } finally {dom.window.close();}
});
test('inspector notice separates catalogue issue evidence from candidate specimen readings', async () => {
  const dom=await ownerPreview([{id:'a',title:'Linked',asking_references:[{}]}]);
  try {
    const d=dom.window.document;d.querySelector('.card').click();
    const notice=d.querySelector('#inspector > .notice').textContent;
    assert.match(notice,/No supported valuation/i);
    assert.match(notice,/catalogue issue only.*not specimen certainty/i);
    assert.doesNotMatch(notice,/All readings below are unverified candidates/);
    assert.doesNotMatch(d.getElementById('inspector-fields').textContent,/₹0|₹undefined/);
  } finally {dom.window.close();}
});
const records = [
  {id:'a', title:'Lotus', theme:'Flowers', denomination:'25 p', album_id:'one', type:'Commemorative', condition:'Used', page:10, candidate_dates:['1974-01-26']},
  {id:'b', title:'Railway', theme:'Transport', denomination:'1 rupee', album_id:'two', type:'Definitive', condition:'Mint', page:2, candidate_dates:['1980']},
  {id:'c', title:'Mountain', theme:'Nature', denomination:'25 p', album_id:'one', type:'Commemorative', condition:'Mint', page:1, candidate_dates:['1974']},
  {id:'d', title:'lotus festival', theme:'Culture', denomination:'2 rupees', album_id:'two', type:'Commemorative', condition:'Used', page:3, candidate_dates:[]},
];
test('decrypts IV-prefixed AES-GCM and parses real encrypted fixture', async () => {
  assert.equal(typeof api.decryptCatalogue, 'function');
  const raw=crypto.getRandomValues(new Uint8Array(32)); const iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
  const data={albums:[],items:records,generated_at:'test'};
  const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(data))));
  const bytes=new Uint8Array(12+encrypted.length); bytes.set(iv); bytes.set(encrypted,12);
  assert.deepEqual(await api.decryptCatalogue(bytes,Buffer.from(raw).toString('base64url')),data);
  bytes[15]^=1; await assert.rejects(()=>api.decryptCatalogue(bytes,Buffer.from(raw).toString('base64url')));
});
test('rejects malformed keys and short envelopes', async () => {
  assert.equal(typeof api.decryptCatalogue, 'function');
  await assert.rejects(()=>api.decryptCatalogue(new Uint8Array(40),'bad'));
  await assert.rejects(()=>api.decryptCatalogue(new Uint8Array(12),Buffer.alloc(32).toString('base64url')));
});
test('surface contains accessible locked, filtering and inspector states', () => {
  for (const text of ['Request an access link from the owner','Unverified candidate year','AI draft','Unpriced','/collections','<dialog','id="query"','id="reset"','id="results"']) assert.ok(html.includes(text),text);
});
test('reset button cannot shadow the form reset method', () => {
  assert.ok(html.includes("HTMLFormElement.prototype.reset.call($('filters'))"));
  assert.ok(!html.includes("$('filters').reset()"));
});
test('search matches theme', () => assert.equal(api.filterCatalogue(records, {query:'transport'}).items[0]?.id, 'b'));
test('search matches denomination and trims whitespace', () => assert.equal(api.filterCatalogue(records, {query:' 25 P '}).count, 2));
for (const [field, value, ids] of [['album_id','one',['a','c']], ['type','Definitive',['b']], ['denomination','25 p',['a','c']], ['condition','Used',['a','d']]]) {
  test(`filters ${field}`, () => assert.deepEqual(api.filterCatalogue(records, {[field]:value}).items.map(i=>i.id).sort(), ids));
}
test('combines search and all categorical filters', () => assert.equal(api.filterCatalogue(records, {query:'flower', album_id:'one', type:'Commemorative', denomination:'25 p', condition:'Used'}).items[0]?.id, 'a'));
test('categorical filters are exact, not substrings', () => assert.equal(api.filterCatalogue(records, {denomination:'25'}).count, 0));
test('year is ignored until explicitly opted in', () => assert.equal(api.filterCatalogue(records, {year:'1974'}).count, 4));
test('opted-in year matches candidate dates only', () => assert.deepEqual(api.filterCatalogue(records, {candidateYearEnabled:true, year:'1974'}).items.map(i=>i.id).sort(), ['a','c']));
test('enabled year without selection does not filter', () => assert.equal(api.filterCatalogue(records, {candidateYearEnabled:true, year:''}).count, 4));
test('non-boolean opt-in does not enable year', () => assert.equal(api.filterCatalogue(records, {candidateYearEnabled:'true', year:'1974'}).count, 4));
test('sorts page numerically', () => assert.deepEqual(api.filterCatalogue(records, {sort:'page'}).items.map(i=>i.id), ['c','b','d','a']));
test('sorts title alphabetically', () => assert.deepEqual(api.filterCatalogue(records).items.map(i=>i.id), ['a','d','c','b']));
test('counts total separately from matching records', () => {
  const result = api.filterCatalogue(records, {album_id:'one'}); assert.equal(result.total, 4); assert.equal(result.count, 2);
});
test('paginates at 48 records', () => {
  const list = Array.from({length:100}, (_,i)=>({id:String(i),title:`Record ${String(i).padStart(3,'0')}`}));
  const a=api.filterCatalogue(list); const b=api.filterCatalogue(list,{page:2}); const c=api.filterCatalogue(list,{page:3});
  assert.equal(a.items.length,48); assert.equal(b.items[0].id,'48'); assert.equal(c.items.length,4); assert.equal(c.pages,3); assert.equal(c.count,100);
});
test('clamps page to valid range', () => { assert.equal(api.filterCatalogue(records,{page:999}).page,1); assert.equal(api.filterCatalogue(records,{page:-3}).page,1); });
test('missing fields do not throw', () => { const list=[{}, {id:'a', title:null}, null]; assert.equal(api.filterCatalogue(list).count,2); assert.equal(api.filterCatalogue(list,{query:'x'}).count,0); });
test('missing candidate dates never imply a year', () => assert.equal(api.filterCatalogue([{title:'1974',year:1974}],{candidateYearEnabled:true,year:'1974'}).count,0));
test('empty results have a stable empty page', () => { const r=api.filterCatalogue(records,{query:'no match',page:2}); assert.equal(r.count,0); assert.equal(r.pages,1); assert.equal(r.page,1); assert.deepEqual(r.items,[]); });
test('missing catalogue input is safe', () => assert.equal(api.filterCatalogue(null).total,0));
test('does not mutate records or options', () => { const before=JSON.stringify(records); const opts=Object.freeze({sort:'page',page:2}); api.filterCatalogue(records,opts); assert.equal(JSON.stringify(records),before); });
test('search matches title without case sensitivity', () => {
  assert.deepEqual(api.filterCatalogue(records, {query:'LOTUS'}).items.map(i=>i.id), ['a','d']);
});
