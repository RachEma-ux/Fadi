import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { controlerWorkflow, controlerWorkflows } from './workflows-lisibles.mjs';

test('tous les workflows du dépôt se lisent : aucun « : » dans une valeur sans guillemets', () => {
  const { fichiers, erreurs } = controlerWorkflows(fileURLToPath(new URL('../../.github/workflows/', import.meta.url)));
  assert.ok(fichiers.length > 20);
  assert.deepEqual(erreurs, []);
});

test('nom d étape avec « : » sans guillemets → refus ; entre guillemets ou dans un bloc run → admis', () => {
  const etape = (nom) => `jobs:\n  a:\n    steps:\n      - name: ${nom}\n        run: |\n          echo "x: y"\n`;
  assert.match(controlerWorkflow(etape('Recette (IP-4c) : volée')).join('\n'), /ligne 4/);
  assert.deepEqual(controlerWorkflow(etape('"Recette (IP-4c) : volée"')), []);
  assert.deepEqual(controlerWorkflow(etape('Recette (IP-4c) — volée')), []);
  assert.deepEqual(controlerWorkflow('on:\n  push:\n    branches: [main]\nenv:\n  URL: http://x # note: ok\n'), []);
});
