import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { controlerTranchesE2e } from './tranches-e2e.mjs';

const etape = (tranche, recette, si = `\${{ matrix.shard == '${tranche}' }}`) =>
  `      - name: Recette ${recette}\n        if: ${si}\n        run: |\n          node apps/web/e2e/${recette}.mjs 2>&1 | tee -a e2e.log\n`;
const workflow = ({ matrice = 'a, b', etapes = [etape('a', 'r1'), etape('b', 'r2')], needs = 'e2e-shard', verif = true } = {}) =>
  `jobs:\n  e2e-shard:\n    strategy:\n      matrix:\n        shard: [${matrice}]\n    steps:\n      - uses: actions/checkout@v4\n${etapes.join('')}` +
  `  e2e:\n    needs: ${needs}\n    steps:\n      - run: test "${verif ? '${{ needs.e2e-shard.result }}' : 'success'}" = success\n`;

test('ci.yml du dépôt : chaque recette dans une tranche et une seule, toutes les tranches requises', () => {
  const { erreurs, recettes, tranches } = controlerTranchesE2e(fs.readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8'));
  assert.deepEqual(erreurs, []);
  assert.ok(recettes.size > 300);
  assert.ok(tranches.includes('geodata'));
});

test('workflow conforme → aucune erreur ; une recette relancée dans sa propre tranche reste admise', () => {
  assert.deepEqual(controlerTranchesE2e(workflow({ etapes: [etape('a', 'r1'), etape('a', 'r1'), etape('b', 'r2')] })).erreurs, []);
  assert.deepEqual(controlerTranchesE2e(workflow({ etapes: [etape('a', 'r1', "${{ always() && matrix.shard == 'a' }}"), etape('b', 'r2')] })).erreurs, []);
});

test('recette dans deux tranches → refus', () => {
  const { erreurs } = controlerTranchesE2e(workflow({ etapes: [etape('a', 'r1'), etape('b', 'r1')] }));
  assert.match(erreurs.join('\n'), /r1 : dans plusieurs tranches \(a, b\)/);
});

test('tranche hors matrice, tranche sans recette, condition absente → refus', () => {
  assert.match(controlerTranchesE2e(workflow({ etapes: [etape('a', 'r1'), etape('c', 'r2')] })).erreurs.join('\n'), /tranche « c » absente de la matrice/);
  assert.match(controlerTranchesE2e(workflow({ etapes: [etape('a', 'r1')] })).erreurs.join('\n'), /tranche « b » sans recette/);
  const sansSi = `      - name: Recette r3\n        run: node apps/web/e2e/r3.mjs\n`;
  assert.match(controlerTranchesE2e(workflow({ etapes: [etape('a', 'r1'), etape('b', 'r2'), sansSi] })).erreurs.join('\n'), /r3 : condition de tranche absente/);
});

test('le job e2e doit attendre toute la matrice et vérifier son résultat', () => {
  assert.match(controlerTranchesE2e(workflow({ needs: 'autre' })).erreurs.join('\n'), /n'attend pas e2e-shard/);
  assert.match(controlerTranchesE2e(workflow({ verif: false })).erreurs.join('\n'), /ne vérifie pas le résultat/);
  assert.deepEqual(controlerTranchesE2e(workflow({ needs: '[build, e2e-shard]' })).erreurs, []);
});
