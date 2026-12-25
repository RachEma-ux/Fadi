import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { palette, inputs, roles } from './fixtures.mjs';

// Node 24 lit le TypeScript. Le patch CG-A utilise des imports .js pour sa compilation TS.
const url = pathToFileURL(resolve(process.env.CGA_DIR ?? 'packages/geodata-model/src/colorgram', 'index.ts'));
const dir = new URL('.', url).href;
registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.startsWith(dir) && specifier.startsWith('./') && specifier.endsWith('.js')) {
    return next(specifier.slice(0,-3) + '.ts', context);
  }
  return next(specifier, context);
}});
const m = await import(url);
function scenario() {
  const input = inputs();
  let session = m.createColorgramSession('shared','m1',input.metadata('ouvrir'));
  function edit(command) {
    const result = m.editColorgramSession(session, command, input.metadata(command.type));
    assert.equal(result.ok, true, JSON.stringify(result));
    session = result.value;
    return session;
  }
  edit({type:'charger', palette:structuredClone(palette), newId:()=>'unused'});
  return { input, edit, get session() { return session; } };
}
test('T1/T2/T3/T4 — génération Night et application explicite', () => {
  const s = scenario(), before = structuredClone(s.session);
  const shades = m.colorgramShades('#345678');
  assert.equal(shades.length,11);
  assert.equal(shades[5],'#345678');
  const edit = s.edit({type:'generer', ...s.input});
  assert.deepEqual(edit.appliedStyle,before.appliedStyle);
  assert.deepEqual(edit.applied,before.applied);
  assert.deepEqual(edit.draft.colors.map(c=>c.id),palette.colors.map(c=>c.id));
  for (const [i,c] of palette.colors.entries()) {
    if (c.locked) assert.deepEqual(edit.draft.colors[i],c);
    else assert.notEqual(edit.draft.colors[i].hex,c.hex);
  }
  const applied = m.appliquer(edit);
  for (const [i,role] of roles.entries()) assert.equal(applied.appliedStyle.roles[role],edit.draft.colors[i].hex);
  assert.deepEqual(applied.history,edit.history);
});
test('T5 — JSON, curseur après Undo, redo et rejet de style incohérent', () => {
  const s = scenario();
  s.edit({type:'modifier',id:'c2',hex:'#ABCDEF'});
  const undone = m.annuler(s.session);
  const raw = JSON.parse(JSON.stringify(undone));
  assert.deepEqual(m.validateColorgramSession(raw), {ok:true,value:undone});
  assert.deepEqual(m.retablir(undone),s.session);
  raw.appliedStyle.roles.roads = '#FEDCBA';
  assert.equal(m.validateColorgramSession(raw).ok,false);
  const branch = m.editColorgramSession(undone,{type:'verrouiller',id:'c2',locked:true},s.input.metadata('verrou')).value;
  assert.deepEqual(m.retablir(branch),branch);
});
test('T8/T9/T10/T16 — bornes, IDs, défauts, plusieurs rôles par ID', () => {
  const s = scenario();
  for (let n=6;n<=11;n++) s.edit({type:'ajouter',id:'c'+n,...s.input});
  assert.equal(s.session.draft.colors.length,10);
  for (let n=10;n>=2;n--) s.edit({type:'supprimer',id:'c'+n});
  assert.deepEqual(s.session.draft.colors.map(c=>c.id),['c1','c5']);
  assert.deepEqual(s.session.draft.bindings,{ground:'c1',vegetation:null,roads:null,buildings:null,studyBoundary:'c5',water:null});
  s.edit({type:'verrouiller',id:'c1',locked:false});
  s.edit({type:'supprimer',id:'c1'});
  assert.equal(s.session.draft.colors.length,2);
  s.edit({type:'affecter',role:'roads',id:'c1'});
  const actual = m.appliquer(s.session).appliedStyle.roles;
  assert.equal(actual.roads,actual.ground);
  assert.equal(actual.vegetation,m.COLORGRAM_DEFAULT_PROFILE.roles.vegetation);
});
test('T11/T12/T15/T17 — chargement, contour absent, mélange et origine', () => {
  const s = scenario(), before = structuredClone(s.session.applied);
  const lib = {...structuredClone(palette),colors:palette.colors.slice(0,4).map((c,i)=>({...c,id:'lib'+i,locked:false})),
    bindings:Object.fromEntries(roles.map((r,i)=>[r,i<4?'lib'+i:null]))};
  s.edit({type:'charger',palette:lib,newId:()=>'extra'});
  assert.deepEqual(s.session.draft.bindings,{...palette.bindings,water:null});
  assert.deepEqual(s.session.draft.colors.slice(0,5).map(c=>c.hex),
    [palette.colors[0].hex,...lib.colors.slice(0,3).map(c=>c.hex),palette.colors[4].hex]);
  const previous = structuredClone(s.session.draft.colors);
  s.edit({type:'melanger',id:'c3',...s.input});
  for (const [i,c] of s.session.draft.colors.entries()) {
    if (i===2) assert.notEqual(c.hex,previous[i].hex);
    else assert.deepEqual(c,previous[i]);
  }
  for (const id of ['c1','c5']) s.edit({type:'verrouiller',id,locked:false});
  s.edit({type:'charger',palette:lib,newId:()=>'unused'});
  assert.equal(m.resolvePalette(s.session.draft).roles.studyBoundary,m.COLORGRAM_DEFAULT_PROFILE.roles.studyBoundary);
  s.edit({type:'origine'});
  assert.deepEqual(s.session.draft,m.originalColorgramPalette());
  assert.deepEqual(s.session.applied,before);
});
test('CG-A — les révisions de la course R/B/R proviennent du résolveur de #705',async()=>{
  const {requests}=await import('./fixtures.mjs');
  for(const request of requests) {
    const draft=structuredClone(palette);
    const boundary=draft.colors.find(c=>c.id===draft.bindings.studyBoundary);
    boundary.hex=request.boundary;
    const style=m.resolvePalette(draft);
    assert.equal(style.roles.studyBoundary,request.boundary);
    assert.equal(style.styleRevision,request.styleRevision);
  }
  assert.equal(requests[0].styleRevision,requests[2].styleRevision);
  assert.notEqual(requests[1].styleRevision,requests[2].styleRevision);
});
