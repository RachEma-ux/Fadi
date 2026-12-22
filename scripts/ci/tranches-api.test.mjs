import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repartir, fusionner, controlerTranche, lireListe } from './tranches-api.mjs';

const config = {
  tranches: [
    { nom: 'p7', fichiers: ['src/p7.test.ts'] },
    { nom: 'lourds', fichiers: ['src/app.test.ts'] },
    { nom: 'reste', reste: true },
  ],
};
const liste = ['src/a.test.ts', 'src/app.test.ts', 'src/b.test.ts', 'src/p7.test.ts'];
const suite = (f, statuts = ['passed']) => ({
  name: `/w/apps/api/${f}`, status: statuts.includes('failed') ? 'failed' : 'passed',
  assertionResults: statuts.map((status, i) => ({ status, title: `t${i}` })),
});
const rapport = (...fichiers) => ({ testResults: fichiers.map((f) => suite(f)) });
const entrees = () => [
  { nom: 'p7', rapport: rapport('src/p7.test.ts'), liste, mode: 'db3' },
  { nom: 'lourds', rapport: rapport('src/app.test.ts'), liste, mode: 'db3' },
  { nom: 'reste', rapport: rapport('src/a.test.ts', 'src/b.test.ts'), liste, mode: 'db3' },
];

test('la tranche reste prend tout fichier non listé, y compris un fichier nouveau', () => {
  const r = repartir(config, [...liste, 'src/zz-factice.test.ts'].sort());
  assert.deepEqual(r.get('reste'), ['src/a.test.ts', 'src/b.test.ts', 'src/zz-factice.test.ts']);
  assert.deepEqual(r.get('p7'), ['src/p7.test.ts']);
});

test('un fichier listé mais absent du dépôt, ou listé deux fois, est refusé', () => {
  assert.throws(() => repartir(config, ['src/a.test.ts', 'src/app.test.ts']), /p7\.test\.ts.*absent/);
  const double = { tranches: [...config.tranches.slice(0, 2), { nom: 'x', fichiers: ['src/app.test.ts'] }, { nom: 'reste', reste: true }] };
  assert.throws(() => repartir(double, liste), /dans les tranches lourds et x/);
  assert.throws(() => repartir({ tranches: config.tranches.slice(0, 2) }, liste), /une seule tranche « reste »/);
});

test('lireListe rend des chemins relatifs à apps/api, triés', () => {
  assert.deepEqual(lireListe([{ file: '/w/apps/api/src/b.test.ts' }, { file: '/w/apps/api/src/a.test.ts' }]), ['src/a.test.ts', 'src/b.test.ts']);
  assert.throws(() => lireListe([]), /vide/);
});

test('fusion : toutes les tranches vertes → rapport réuni, compte des fichiers et des tests', () => {
  const { erreurs, rapport: r, stats, mode } = fusionner(config, entrees());
  assert.deepEqual(erreurs, []);
  assert.equal(r.testResults.length, 4);
  assert.equal(mode, 'db3');
  assert.deepEqual(stats, { fichiers: 4, tests: 4, reussis: 4, liste: 4 });
});

test('fusion : tranche annulée ou sautée (aucun artefact) → refus', () => {
  const { erreurs } = fusionner(config, entrees().filter((e) => e.nom !== 'lourds'));
  assert.match(erreurs.join('\n'), /tranche lourds : aucun artefact/);
});

test('fusion : tranche sans rapport, sans liste ou sans mode → refus', () => {
  const e = entrees(); delete e[2].rapport; delete e[1].mode;
  const { erreurs } = fusionner(config, e);
  assert.match(erreurs.join('\n'), /tranche reste : sans rapport/);
  assert.match(erreurs.join('\n'), /tranche lourds : mode DB-3 inconnu/);
});

test('fusion : fichier non exécuté, exécuté deux fois ou hors de sa tranche → refus', () => {
  const manque = entrees(); manque[2].rapport = rapport('src/a.test.ts');
  assert.match(fusionner(config, manque).erreurs.join('\n'), /src\/b\.test\.ts : attendu, non exécuté/);
  const double = entrees(); double[1].rapport = rapport('src/app.test.ts', 'src/a.test.ts');
  const m = fusionner(config, double).erreurs.join('\n');
  assert.match(m, /tranche lourds : src\/a\.test\.ts : exécuté hors de la liste attendue/);
  assert.match(m, /ensemble : src\/a\.test\.ts : exécuté deux fois/);
});

test('fusion : listes ou modes différents selon les tranches → refus', () => {
  const e = entrees(); e[0].liste = [...liste, 'src/c.test.ts'].sort(); e[1].mode = 'garde';
  const m = fusionner(config, e).erreurs.join('\n');
  assert.match(m, /même liste/);
  assert.match(m, /modes DB-3 différents/);
});

test('fusion : artefact d\'une tranche inconnue → refus', () => {
  const e = [...entrees(), { nom: 'fantome', rapport: rapport(), liste, mode: 'db3' }];
  assert.match(fusionner(config, e).erreurs.join('\n'), /artefact fantome : tranche inconnue/);
});

test('contrôle d\'une tranche : test en échec ou fichier manquant → refus ; tranche verte → aucune erreur', () => {
  assert.deepEqual(controlerTranche(rapport('src/a.test.ts', 'src/b.test.ts'), ['src/a.test.ts', 'src/b.test.ts'], true), []);
  const rouge = { testResults: [suite('src/a.test.ts', ['passed', 'failed'])] };
  assert.match(controlerTranche(rouge, ['src/a.test.ts'], true).join('\n'), /en échec/);
  assert.match(controlerTranche(rapport('src/a.test.ts'), ['src/a.test.ts', 'src/b.test.ts'], true).join('\n'), /b\.test\.ts : attendu/);
  assert.match(controlerTranche({ testResults: [] }, ['src/a.test.ts'], true).join('\n'), /aucun fichier exécuté/);
});
