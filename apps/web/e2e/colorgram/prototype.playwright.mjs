// Maquette originale du commentaire 7441297895. Node --test, avec le paquet playwright du dépôt.
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import fixture from './fixtures.json' with { type: 'json' };

let browser, html;
before(async () => {
  html = await readFile(process.env.COLORGRAM_HTML);
  assert.equal(createHash('sha256').update(html).digest('hex'),'c4bd207a064251bebcb5161cadd44732945b7fb925aa017b82c4da4ee0d54fa2');
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
});
after(async () => browser?.close());
const state = page => page.evaluate(() => JSON.parse(localStorage.getItem('fadi.geodata.colorgram.prototype.v1')));
const act = (page, action, index) => page.locator('[data-act="'+action+'"]').nth(index).click();
const tab = (page, name) => page.locator('[data-tab="'+name+'"]').click();
async function hex(page, i, value) {
  const input = page.locator('[data-hex]').nth(i);
  await input.fill(value);
  await input.press('Tab');
}
function scenario(id, body) {
  test('Maquette '+id, async t => {
    const context = await browser.newContext();
    t.after(()=>context.close());
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(fixture.clock));
    await page.addInitScript(draws => {
      let i=0;
      Math.random=()=>draws[i++ % draws.length];
    },fixture.draws);
    await page.route('https://colorgram.test/',route=>route.fulfill({contentType:'text/html',body:html}));
    await page.goto('https://colorgram.test/');
    await body(page);
  });
}
scenario('T1',async p=>{
  await act(p,'shades',0);
  assert.equal(await p.locator('[data-shade]').count(),11);
  assert.equal(await p.locator('[data-shade].current').getAttribute('data-shade'),(await state(p)).draft.colors[0].hex);
  await act(p,'lock',0);
  assert.equal(await p.locator('[data-shade]:disabled').count(),11);
});
scenario('T2',async p=>{
  await p.selectOption('#mood','Night');
  for (const i of [0,4]) await act(p,'lock',i);
  const before=(await state(p)).draft.colors;
  await p.click('#generate');
  const after=(await state(p)).draft.colors;
  assert.deepEqual(after.map(c=>c.id),before.map(c=>c.id));
  for(const [i,c] of before.entries()) {
    if(c.locked) assert.deepEqual(after[i],c);
    else assert.notEqual(after[i].hex,c.hex);
  }
});
scenario('T3',async p=>{
  const snapshot=()=>p.locator('#map').innerHTML();
  const two=await snapshot();
  await p.click('#view3');
  const three=await snapshot(), wheel=await p.locator('#wheel').getAttribute('style');
  await p.click('#generate');
  assert.notEqual(await p.locator('#wheel').getAttribute('style'),wheel);
  assert.equal(await snapshot(),three);
  await p.click('#view2');
  assert.equal(await snapshot(),two);
});
scenario('T4',async p=>{
  await p.selectOption('#mood','Night');
  await p.click('#generate');
  await p.click('#apply');
  const {draft,applied}=await state(p);
  assert.deepEqual(applied,draft);
  for(const c of applied.colors) assert.ok((await p.locator('#map').innerHTML()).includes(c.hex));
  await p.selectOption('#basemap','provider');
  const provider=()=>p.locator('#map > rect').getAttribute('fill');
  const before=await provider();
  await hex(p,0,'#FFEEDD');
  await p.click('#apply');
  assert.equal(await provider(),before);
});
scenario('T5',async p=>{
  await hex(p,1,'#ABCDEF');
  await act(p,'lock',1);
  await hex(p,2,'#FF0000');
  await p.click('#undo');
  const before=await state(p);
  await p.keyboard.press('Escape');
  await p.reload();
  assert.ok(await p.locator('#panel').isHidden());
  await p.click('#wheel');
  const after=await state(p);
  for(const key of ['draft','applied','history','cursor']) assert.deepEqual(after[key],before[key]);
  assert.equal(await p.locator('[data-hex]').nth(1).inputValue(),'#ABCDEF');
});
scenario('T6',async p=>{
  const contour=p.locator('#map path[stroke-dasharray="9 5"]');
  const before=await contour.getAttribute('stroke');
  await hex(p,4,'#FF0000');
  assert.equal(await contour.getAttribute('stroke'),before);
  await p.click('#apply');
  assert.equal(await contour.getAttribute('stroke'),'#FF0000');
  assert.equal(await p.locator('#legend .entry').filter({hasText:'Contour de zone'}).locator('.sw').evaluate(el=>el.style.backgroundColor),'rgb(255, 0, 0)');
});
scenario('T7',async p=>{
  const data=()=>p.locator('#map g[stroke="#8352A0"], #map text').evaluateAll(es=>es.map(e=>e.outerHTML));
  const before=await data();
  assert.ok(before.some(s=>s.includes('12 450')));
  await p.click('#generate');
  await p.click('#apply');
  assert.deepEqual(await data(),before);
});
scenario('T8',async p=>{
  for(let i=5;i<10;i++) await p.click('#plus');
  assert.equal(await p.locator('[data-hex]').count(),10);
  assert.ok(await p.isDisabled('#plus'));
});
scenario('T9',async p=>{
  await act(p,'lock',4);
  assert.ok(await p.isDisabled('#minus'));
  await act(p,'lock',4);
  for(let i=5;i>2;i--) await p.click('#minus');
  assert.equal(await p.locator('[data-hex]').count(),2);
  assert.ok(await p.isDisabled('#minus'));
});
scenario('T10',async p=>{
  const before=(await state(p)).draft;
  for(let i=5;i>2;i--) await p.click('#minus');
  const after=(await state(p)).draft;
  assert.deepEqual(after.colors,before.colors.slice(0,2));
  for(const role of ['roads','buildings','studyBoundary']) assert.equal(after.bindings[role],null);
  await p.selectOption('[data-role="roads"]',after.bindings.ground);
  assert.equal((await state(p)).draft.bindings.roads,after.bindings.ground);
});
scenario('T11',async p=>{
  for(const i of [0,4]) await act(p,'lock',i);
  const before=await state(p);
  await tab(p,'library');
  await p.locator('button[data-load]').first().click();
  const after=await state(p);
  for(const i of [0,4]) assert.deepEqual(after.draft.colors[i],before.draft.colors[i]);
  assert.deepEqual(after.draft.bindings,before.draft.bindings);
  assert.deepEqual(after.applied,before.applied);
  assert.notEqual(after.draft.colors[1].hex,before.draft.colors[1].hex);
});
scenario('T12',async p=>{
  await tab(p,'library');
  await p.locator('button[data-load]').first().click();
  const {draft}=await state(p);
  assert.equal(draft.colors.length,4);
  assert.equal(draft.bindings.studyBoundary,null);
  assert.match(await p.locator('.semantic').last().innerText(),/#3A3F45/);
  await p.selectOption('[data-role="studyBoundary"]',draft.colors[0].id);
  assert.equal((await state(p)).draft.bindings.studyBoundary,draft.colors[0].id);
});
scenario('T13',async p=>{
  await tab(p,'library');
  const favorites=p.locator('[data-favorite]');
  const id=await favorites.nth(3).getAttribute('data-favorite');
  const last=await favorites.last().getAttribute('data-favorite');
  await favorites.nth(3).click();
  await p.selectOption('#sortMode','favorites');
  assert.equal(await favorites.first().getAttribute('data-favorite'),id);
  await p.selectOption('#sortMode','new');
  assert.equal(await favorites.first().getAttribute('data-favorite'),last);
});
scenario('T14',async p=>{
  await act(p,'lock',0);
  const {draft}=await state(p);
  await tab(p,'personal');
  await p.fill('#paletteName','Nuit privée');
  await p.click('#saveNamed');
  const [saved]=(await state(p)).personal;
  assert.equal(saved.name,'Nuit privée');
  assert.deepEqual(saved.draft,draft);
  await tab(p,'editor');
  await act(p,'lock',0);
  await p.click('#generate');
  await tab(p,'personal');
  await p.locator('button[data-load]').click();
  assert.deepEqual((await state(p)).draft,draft);
  await tab(p,'personal');
  p.on('dialog',d=>d.accept());
  await p.locator('[data-delete]').click();
  assert.deepEqual((await state(p)).personal,[]);
});
scenario('T15',async p=>{
  const before=await state(p);
  await act(p,'shuffle',2);
  const after=await state(p);
  assert.equal(after.history.length,before.history.length+1);
  for(const [i,c] of before.draft.colors.entries()) {
    if(i===2) assert.notEqual(after.draft.colors[i].hex,c.hex);
    else assert.deepEqual(after.draft.colors[i],c);
  }
  await act(p,'lock',2);
  assert.ok(await p.locator('[data-act="shuffle"]').nth(2).isDisabled());
});
scenario('T16',async p=>{
  const {draft}=await state(p);
  await act(p,'remove',1);
  const after=(await state(p)).draft;
  assert.deepEqual(after.colors,draft.colors.filter((_,i)=>i!==1));
  assert.deepEqual(after.bindings,{...draft.bindings,vegetation:null});
});
scenario('T17',async p=>{
  const initial=(await state(p)).draft;
  await p.click('#generate');
  await p.click('#apply');
  const changed=(await state(p)).applied;
  assert.notDeepEqual(changed,initial);
  await p.click('#reset');
  const restored=await state(p);
  assert.deepEqual(restored.draft,initial);
  assert.deepEqual(restored.applied,changed);
  await p.click('#apply');
  assert.deepEqual((await state(p)).applied,initial);
});
scenario('mobile — ouvrir, éditer, appliquer puis fermer',async p=>{
  await p.setViewportSize({width:390,height:844});
  await p.click('#closePanel');
  await p.click('#wheel');
  await hex(p,4,'#225588');
  await p.click('#apply');
  await p.click('#closePanel');
  assert.ok(await p.locator('#panel').isHidden());
  assert.equal(await p.locator('#map path[stroke-dasharray="9 5"]').getAttribute('stroke'),'#225588');
});
