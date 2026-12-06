import test from 'node:test';
import assert from 'node:assert/strict';
import { scene, persistence } from './fixtures.mjs';

import { verifyDelta } from './oracle.mjs';
const allowed = [['style2D','s3'], ['style3D','s3'], ['paints.zoneA','#FF0000'], ['paints.legendA','#FF0000']];
function boundarySample() {
  const sample = structuredClone(scene);
  Object.assign(sample, { style2D: 's3', style3D: 's3' });
  Object.assign(sample.paints, { zoneA: '#FF0000', legendA: '#FF0000' });
  return sample;
}
test('T6 — une seule zone autorisée, ou aucune', () => {
  verifyDelta(scene, boundarySample(), allowed);
  verifyDelta(scene, {...structuredClone(scene), style2D:'s3', style3D:'s3'}, allowed.slice(0,2));
});
for (const key of Object.keys(scene.paints).filter(k => !['zoneA','legendA'].includes(k))) {
  test('T6/T7 — détecter une altération de ' + key, () => {
    const sample = boundarySample();
    sample.paints[key] = '#FF0000';
    assert.throws(() => verifyDelta(scene, sample, allowed), assert.AssertionError);
  });
}
for (const key of ['zones','entity','territory','camera','selection','terrain','computeKey','computeCalls','studioRevision','mapRevision','exportLayers']) {
  test('Détecter une altération de ' + key, () => {
    const sample = boundarySample();
    delete sample[key];
    assert.throws(() => verifyDelta(scene, sample, allowed), assert.AssertionError);
  });
}
test('Réponses 3D livrées dans l’ordre s3 puis s2', async () => {
  // Le pilote natif devra retarder la réponse précédente et capturer le rendu après chaque livraison.
  const {promise: older, resolve: release} = Promise.withResolvers();
  const accepted = boundarySample();
  const stale = older.then(style3D => ({...accepted, style3D}));
  verifyDelta(scene, accepted, allowed);
  release('s2');
  const afterLate = await stale;
  assert.throws(() => verifyDelta(accepted, afterLate, []), assert.AssertionError);
  verifyDelta(accepted, structuredClone(accepted), []);
});
test('T5/T14 — brouillon A/shared isolé des autres portées', () => {
  const before = persistence(), after = persistence();
  after.drafts.A.shared.hex = '#ABCDEF';
  const changes = [['drafts.A.shared.hex','#ABCDEF']];
  verifyDelta(before, after, changes);
  for (const mutate of [x => x.drafts.B.shared.hex = '#ABCDEF', x => x.drafts.A.second.cursor++,
    x => x.applied.styleRevision = 's2', x => x.savedMaps.shared.revision = 'm2',
    x => x.privatePalettes.B.push(x.privatePalettes.A[0]), x => x.privatePalettes.A.pop()]) {
    const leak = structuredClone(after);
    mutate(leak);
    assert.throws(() => verifyDelta(before, leak, changes), assert.AssertionError);
  }
});
test('T13 — les témoins distinguent chronologie et favoris privés', async () => {
  const {catalogue} = await import('./fixtures.mjs');
  const byDate = [...catalogue.entries].sort((a,b)=>b.published.localeCompare(a.published)).map(e=>e.id);
  assert.deepEqual(byDate,catalogue.expected.latest);
  for (const owner of ['A','B']) {
    const ids = [...byDate].sort((a,b)=>Number(catalogue.favorites[owner].includes(b))-Number(catalogue.favorites[owner].includes(a)));
    assert.deepEqual(ids,catalogue.expected['favorites'+owner]);
  }
});
