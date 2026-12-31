// V01 (voie C, validation parité ArchiMap) : la matrice de clôture reprend les 140 exigences de G01 sans en
// ajouter ni en retirer. Chaque ligne est « recettée », avec une preuve par test du dépôt ou par recette que la CI lance, ou en
// « blocage qualifié », avec un motif pris dans une liste fermée. Aucun taux de parité n'est publié, et la parité
// ArchiMap reste non évaluée tant que l'inventaire authentifié n'est pas consulté (INT-10).
// node --test scripts/validation/v01-matrice.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dossier = join(racine, 'docs', 'workstreams', 'geodata');

// Lecture TSV stricte : une ligne d'en-tête, des tabulations, autant de cellules que de colonnes.
function lireTsv(fichier) {
  const texte = readFileSync(join(dossier, fichier), 'utf8');
  assert.ok(texte.endsWith('\n'), `${fichier} : saut de ligne final attendu`);
  const [entete, ...lignes] = texte.slice(0, -1).split('\n');
  const colonnes = entete.split('\t');
  return lignes.map((ligne, n) => {
    const cellules = ligne.split('\t');
    assert.equal(cellules.length, colonnes.length, `${fichier} ligne ${n + 2} : ${cellules.length} cellules`);
    return Object.fromEntries(colonnes.map((c, i) => [c, cellules[i]]));
  });
}

const VERDICTS = ['recettée', 'blocage qualifié'];
const MOTIFS = [
  'SOURCE_DROIT',
  'LOT_NON_LIVRE',
  'FONCTION_ABSENTE',
  'REEMPLOI_NON_RACCORDE',
  'TEST_PROPRE_ABSENT',
  'RECETTE_NAVIGATEUR_NON_JOUEE',
  'RECETTE_BASE_NON_JOUEE',
];
const PARITE = 'non évaluée — inventaire authentifié non consulté (INT-10)';

const g01 = lireTsv('G01-MATRICE-CONFORMITE.tsv');
const v01 = lireTsv('V01-MATRICE-CLOTURE.tsv');

// Recettes que la CI lance vraiment : une commande `node …` qui écrit au journal, dans une étape gardée par une tranche.
// Une mention dans un titre, un commentaire ou un `echo`, une étape éteinte ou un échec avalé ne valent pas lancement.
const recettesLancees = (ci) =>
  new Set(
    ci.split(/^ {6}- /m).flatMap((etape) => {
      const garde = /^\s*if: (.*)$/m.exec(etape)?.[1] ?? '';
      if (!/^\$\{\{ matrix\.shard == '[\w-]+' \}\}$/.test(garde)) return [];
      return [...etape.matchAll(/^\s+(?:[A-Z_]+=\S+ )*node (?:--import tsx )?(apps\/web\/e2e\/[\w-]+\.mjs) 2>&1 \| tee -a e2e\.log$/gm)].map((m) => m[1]);
    }),
  );
const recettesCi = recettesLancees(readFileSync(join(racine, '.github', 'workflows', 'ci.yml'), 'utf8'));

// Une recette partagée par plusieurs lignes dit elle-même, ligne par ligne, ce qu'elle constate et ce qui manque.
const constate = (recette, identifiant) => recette.includes(`ligne("${identifiant}", "constat"`);

// Chemins de preuve cités dans « preuve_V01 » : « chemin (…) ; chemin (…) ».
const cheminsCites = (preuve) =>
  preuve === 'aucune' ? [] : preuve.split(' ; ').map((p) => p.replace(/ \(.*\)$/, '').trim());

test('V01 [+] les 140 identifiants de G01, dans le même ordre, avec le même état de départ', () => {
  assert.equal(g01.length, 140);
  assert.deepEqual(
    v01.map((l) => l.identifiant),
    g01.map((l) => l.identifiant),
  );
  for (const [i, l] of v01.entries()) {
    assert.equal(l.fonction, g01[i].fonction, l.identifiant);
    assert.equal(l.etat_G01, g01[i].etat_Fadi_743dbb78, l.identifiant);
  }
});

test('V01 [+] chaque verdict et chaque motif viennent des listes fermées', () => {
  for (const l of v01) {
    assert.ok(VERDICTS.includes(l.verdict_V01), `${l.identifiant} : verdict ${l.verdict_V01}`);
    assert.match(l.lot_plan, /^G\d{2}$/, `${l.identifiant} : lot ${l.lot_plan}`);
    assert.ok(l.constat_V01.trim().length > 0, `${l.identifiant} : constat vide`);
    if (l.verdict_V01 === 'recettée') assert.equal(l.motif_blocage, '', `${l.identifiant} : motif sur une ligne recettée`);
    else assert.ok(MOTIFS.includes(l.motif_blocage), `${l.identifiant} : motif ${l.motif_blocage}`);
  }
});

test('V01 [+] une ligne recettée cite au moins un test du dépôt, ou une recette que la CI lance', () => {
  const recettees = v01.filter((l) => l.verdict_V01 === 'recettée');
  assert.ok(recettees.length > 0);
  for (const l of recettees) {
    const chemins = cheminsCites(l.preuve_V01);
    assert.ok(chemins.length > 0, `${l.identifiant} : aucune preuve`);
    for (const c of chemins) {
      assert.ok(existsSync(join(racine, c)), `${l.identifiant} : ${c} introuvable`);
      // Une recette e2e vaut preuve seulement si la CI la lance ; sinon il faut un test du dépôt.
      if (/^apps\/web\/e2e\/[\w-]+\.mjs$/.test(c) && !c.endsWith('.test.mjs')) {
        assert.ok(recettesCi.has(c), `${l.identifiant} : ${c} n'est pas lancée par la CI`);
        assert.ok(constate(readFileSync(join(racine, c), 'utf8'), l.identifiant), `${l.identifiant} : ${c} ne la constate pas`);
      } else assert.match(c, /\.test\.(ts|tsx|mjs)$/, `${l.identifiant} : ${c} n'est pas un test`);
    }
  }
});

test('V01 [−] une étape éteinte, un échec avalé ou une simple mention ne valent pas lancement ; un « manque » ne vaut pas constat', () => {
  const etape = (garde, commande) => `      - name: Essai\n        if: ${garde}\n        run: |\n          ${commande}\n`;
  const tranche = "${{ matrix.shard == 'geodata' }}", node = 'node apps/web/e2e/geodata-archimap.mjs', journal = '2>&1 | tee -a e2e.log';
  assert.equal(recettesLancees(etape(tranche, `FADI_RECETTE_JETABLE=oui ${node} ${journal}`)).size, 1);
  const echecAvale = readFileSync(join(racine, "scripts", "validation", "fixtures", "v01-recette-echec-avale.yml"), "utf8");
  assert.equal(recettesLancees(echecAvale).size, 0, "une commande dont l’échec est avalé ne compte pas");
  for (const [garde, commande] of [['false', `${node} ${journal}`], [tranche, `${node} || :`], [tranche, `echo "${node}" ${journal}`], [tranche, `# ${node} ${journal}`]]) {
    assert.equal(recettesLancees(etape(garde, commande)).size, 0, `${garde} : ${commande}`);
  }
  const recette = 'ligne("A09", "constat", "vu"); ligne("A04", "manque", "absent");';
  assert.deepEqual(['A09', 'A04', 'B01'].map((id) => constate(recette, id)), [true, false, false]);
});

test('V01 [−] un chemin de preuve cité sur une ligne bloquée existe aussi (aucune preuve inventée)', () => {
  for (const l of v01.filter((x) => x.verdict_V01 !== 'recettée')) {
    for (const c of cheminsCites(l.preuve_V01)) assert.ok(existsSync(join(racine, c)), `${l.identifiant} : ${c} introuvable`);
  }
});

test('V01 [−] aucun taux de parité, et la parité ArchiMap reste non évaluée', () => {
  for (const l of v01) assert.equal(l.parite_ArchiMap, PARITE, l.identifiant);
  for (const f of ['V01-MATRICE-CLOTURE.tsv', 'V01-CLOTURE.md']) {
    const texte = readFileSync(join(dossier, f), 'utf8');
    assert.doesNotMatch(texte, /\d\s?%/, `${f} : pourcentage interdit`);
  }
});
