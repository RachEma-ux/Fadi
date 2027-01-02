/**
 * Suites API historiques tant que DB-3 n'est pas autorisé (Issue #157, garde DB-1/2).
 *
 * Sans la clé DB-3 (secret absent, ou registre `apps/api/src/testing/approved-test-authorities.ts` sans autorité) :
 * toute suite qui importe `db/client.ts` est refusée au chargement (`TARGET_REQUIRED`). Ce contrôle ne
 * contourne pas la garde et ne déclare pas ces suites réussies. Il lit le rapport JSON de Vitest et exige :
 *  - que toute suite chargée passe, avec au moins un test et aucun échec ;
 *  - que toute suite refusée le soit par la garde seule, sans aucun test exécuté ;
 *  - que l'ensemble des suites refusées soit exactement la liste fermée ci-dessous (une nouvelle suite
 *    refusée ou une suite qui se met à tourner, par exemple après DB-3, oblige à réviser la liste).
 * Exemple :
 *   npx --workspace=@fadi/api vitest run --reporter=json --outputFile=../../api-vitest.json
 *   node scripts/check-api-tests-db3.mjs api-vitest.json
 *
 * DB-3 actif (base jetable préparée et attestée par scripts/db3/preparer-base-test.mjs) : `--db3-actif` exige au
 * contraire qu'aucune suite ne soit refusée, que toutes passent, et que chacune des suites de la liste ait réellement
 * exécuté au moins un test.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const GUARD_REFUSAL = 'Test database refused: TARGET_REQUIRED';

/** Suites qui exigent une base attestée : non exécutées tant que DB-3 reste fermé. */
export const DB3_PENDING_SUITES = Object.freeze([
  'src/app.test.ts',
  'src/db/geodata-reference-deux.db3.test.ts',
  'src/lib/geodata/source-retenues-stockage.test.ts',
  'src/lib/mailer/outbox-bail.db3.test.ts',
  'src/lib/retention-technique.db3.test.ts',
  'src/lib/studio-jobs-bail.db3.test.ts',
  'src/routes/atelier-automatisation-p2.test.ts',
  'src/routes/atelier-bois-tolerie.test.ts',
  'src/routes/atelier-commands.test.ts',
  'src/routes/catalogue-archive-pool.db3.test.ts',
  'src/routes/atelier-coordination.test.ts',
  'src/routes/atelier-documentation.test.ts',
  'src/routes/atelier-exact.test.ts',
  'src/routes/atelier-mecanique.test.ts',
  'src/routes/atelier-planches.test.ts',
  'src/routes/atelier-reseaux.test.ts',
  'src/routes/atelier-structure.test.ts',
  'src/routes/geodata-acquisitions.test.ts',
  'src/routes/geodata-allers-retours.test.ts',
  'src/routes/geodata-blocs.test.ts',
  'src/routes/geodata-champs.test.ts',
  'src/routes/geodata-colorgram.test.ts',
  'src/routes/geodata-contraintes-site-postgis.test.ts',
  'src/routes/geodata-diagrammes-exports.test.ts',
  'src/routes/geodata-diagrammes-stockage.test.ts',
  'src/routes/geodata-diagrammes.test.ts',
  'src/routes/geodata-emplacements.test.ts',
  'src/routes/geodata-garde-fous-postgis.test.ts',
  'src/routes/geodata-export-svg.test.ts',
  'src/routes/geodata-gde-decoupage-postgis.test.ts',
  'src/routes/geodata-gde-gabarits-postgis.test.ts',
  'src/routes/geodata-demographie.test.ts',
  'src/routes/geodata-jeux-contexte.test.ts',
  'src/routes/geodata-osm-espaces-postgis.test.ts',
  'src/routes/geodata-trajets-acces-postgis.test.ts',
  'src/routes/geodata-prix.test.ts',
  'src/routes/geodata-producteurs-bati.test.ts',
  'src/routes/geodata-regroupements.test.ts',
  'src/routes/geodata-sites.test.ts',
  'src/routes/geodata-source-retenues.test.ts',
  'src/routes/geodata-syntheses.test.ts',
  'src/routes/geodata-terrain-fond-mondial.test.ts',
  'src/routes/geodata-terrain-services.test.ts',
  'src/routes/geodata-terrain.test.ts',
  'src/routes/geodata.test.ts',
  'src/routes/history.test.ts',
  'src/routes/organizations.test.ts',
  'src/routes/portees-etroites.test.ts',
  'src/routes/projet-contenus.test.ts',
  'src/routes/reviews.test.ts',
  'src/routes/sandbox-consultations.test.ts',
  'src/routes/sandbox-planches-c5-hors-fil.db3.test.ts',
  'src/routes/sandbox-presentations.test.ts',
  'src/routes/sandbox-profils-impression.test.ts',
  'src/routes/sandbox-references.test.ts',
  'src/routes/sites.test.ts',
  'src/routes/studio-journal-acces.test.ts',
  'src/routes/planches-studio.test.ts',
  'src/routes/analyse-sites-scenarios-postgres.test.ts',
  'src/routes/analyse-sites-catalogues.test.ts',
  'src/routes/analyse-sites-etudes.test.ts',
  'src/routes/analyse-sites-publications.test.ts',
  'src/routes/analyse-sites-envois.test.ts',
  'src/routes/analyse-sites-remises.test.ts',
  // Inventaire réactualisé au report de main de #881 (revue D) : suites Studio 06 et suites déjà refusées sur main.
  'src/db/schema-ecart.test.ts',
  'src/lib/sandbox-fichiers.test.ts',
  'src/routes/analyse-economique-etudes.test.ts',
  'src/routes/analyse-economique-publications.test.ts',
  'src/routes/analyse-economique-transmissions.test.ts',
  'src/routes/portfolio.test.ts',
  'src/routes/sandbox-agents.test.ts',
  'src/routes/sandbox-chiffrage-estimatifs.test.ts',
  'src/routes/sandbox-chiffrage-partage.test.ts',
  'src/routes/sandbox-chiffrage.test.ts',
  'src/routes/sandbox-editions-feuilles.test.ts',
  'src/routes/sandbox-fonds.test.ts',
  'src/routes/sandbox-planches.test.ts',
  'src/routes/sandbox-projections.test.ts',
  'src/routes/sandbox-telemetres.test.ts',
  'src/routes/sessions-dessin.test.ts',
]);

function relative(name) {
  const marker = '/apps/api/';
  const i = name.replaceAll('\\', '/').lastIndexOf(marker);
  return i === -1 ? name : name.slice(i + marker.length);
}

export function checkReport(report, pending = DB3_PENDING_SUITES) {
  const errors = [];
  const refused = [];
  let passedTests = 0;
  if (!report || !Array.isArray(report.testResults) || report.testResults.length === 0) {
    return { errors: ['rapport Vitest vide ou illisible'], refused, passedTests };
  }
  for (const suite of report.testResults) {
    const name = relative(suite.name);
    const assertions = Array.isArray(suite.assertionResults) ? suite.assertionResults : [];
    const message = String(suite.message ?? '');
    if (suite.status === 'passed') {
      const failed = assertions.filter((a) => a.status !== 'passed' && a.status !== 'skipped' && a.status !== 'pending');
      if (assertions.length === 0) errors.push(`${name} : aucune vérification exécutée`);
      if (failed.length) errors.push(`${name} : ${failed.length} test(s) en échec`);
      passedTests += assertions.filter((a) => a.status === 'passed').length;
    } else if (message.includes(GUARD_REFUSAL) && assertions.length === 0) {
      refused.push(name);
    } else {
      const failed = assertions.filter((a) => a.status === 'failed').map((a) => a.fullName ?? a.title);
      errors.push(`${name} : échec qui n'est pas le refus de la garde DB (${failed.join(' ; ') || message.split('\n')[0] || suite.status})`);
    }
  }
  const expected = new Set(pending);
  for (const name of refused) if (!expected.has(name)) errors.push(`${name} : refusée par la garde mais absente de la liste DB-3 — à examiner`);
  for (const name of pending) if (!refused.includes(name)) errors.push(`${name} : attendue refusée (DB-3 fermé) mais ne l'est pas — réviser la liste`);
  return { errors, refused, passedTests };
}

/** DB-3 actif : aucune suite refusée, toutes passent, chaque suite de la liste a exécuté des tests. */
export function checkReportDb3Active(report, pending = DB3_PENDING_SUITES) {
  const errors = [];
  let passedTests = 0;
  if (!report || !Array.isArray(report.testResults) || report.testResults.length === 0) {
    return { errors: ['rapport Vitest vide ou illisible'], passedTests, db3Tests: 0 };
  }
  const ran = new Map();
  for (const suite of report.testResults) {
    const name = relative(suite.name);
    const assertions = Array.isArray(suite.assertionResults) ? suite.assertionResults : [];
    const passed = assertions.filter((a) => a.status === 'passed').length;
    const failed = assertions.filter((a) => a.status === 'failed').map((a) => a.fullName ?? a.title);
    if (String(suite.message ?? '').includes('Test database refused')) errors.push(`${name} : refusée par la garde alors que DB-3 est actif (${String(suite.message).split('\n')[0]})`);
    else if (suite.status !== 'passed') errors.push(`${name} : en échec (${failed.join(' ; ') || String(suite.message ?? '').split('\n')[0] || suite.status})`);
    else if (failed.length) errors.push(`${name} : ${failed.length} test(s) en échec`);
    passedTests += passed;
    ran.set(name, passed);
  }
  let db3Tests = 0;
  for (const name of pending) {
    const n = ran.get(name) ?? 0;
    if (n === 0) errors.push(`${name} : aucune vérification exécutée sur la base attestée`);
    db3Tests += n;
  }
  return { errors, passedTests, db3Tests };
}

/** Annotations `::error` des tests en échec d'un rapport Vitest (au plus 20), message sur une ligne, 900 caractères. */
export function annotationsEchecs(report, max = 20) {
  const lignes = [];
  const propre = (t) => String(t ?? '').replace(/\u001b\[[0-9;]*m/g, '').replace(/[\r\n]+/g, ' ⏎ ').replace(/::/g, ': :').slice(0, 900);
  for (const suite of report?.testResults ?? []) {
    const echecs = (suite.assertionResults ?? []).filter((a) => a.status === 'failed');
    if (!echecs.length && suite.status !== 'passed' && suite.message) lignes.push(`::error title=${propre(relative(suite.name))}::${propre(suite.message)}`);
    for (const a of echecs) lignes.push(`::error title=${propre(relative(suite.name))}::${propre(a.fullName ?? a.title)} — ${propre((a.failureMessages ?? [])[0])}`);
  }
  return lignes.slice(0, max);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const actif = process.argv.includes('--db3-actif');
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!file) { console.error('usage : node scripts/check-api-tests-db3.mjs [--db3-actif] <rapport-vitest.json>'); process.exit(2); }
  let report;
  try { report = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')); } catch (error) { console.error(`rapport illisible : ${error.message}`); process.exit(2); }
  if (actif) {
    const { errors, passedTests, db3Tests } = checkReportDb3Active(report);
    console.log(`API : ${passedTests} test(s) réussis, dont ${db3Tests} dans les ${DB3_PENDING_SUITES.length} suites DB-3, sur base jetable attestée.`);
    if (errors.length) {
      for (const e of errors) console.error(`✗ ${e}`);
      // Sous GitHub Actions, chaque échec devient aussi une annotation lisible par l'API des checks (journaux bruts
      // parfois inaccessibles) : test, puis premier message d'assertion, tronqué et sans retour à la ligne.
      if (process.env.GITHUB_ACTIONS === 'true') for (const a of annotationsEchecs(report)) console.log(a);
      process.exit(1);
    }
    console.log('✓ DB-3 actif : toutes les suites API tournent sur la base attestée, aucune n\'est refusée.');
    process.exit(0);
  }
  const { errors, refused, passedTests } = checkReport(report);
  console.log(`API : ${passedTests} test(s) réussis hors base.`);
  console.log(`API : ${refused.length} suite(s) NON EXÉCUTÉE(S) — garde DB fermée, DB-3 non autorisé (#157) :`);
  for (const name of refused) console.log(`  - ${name}`);
  if (errors.length) { for (const e of errors) console.error(`✗ ${e}`); process.exit(1); }
  console.log('✓ seules les suites de la liste DB-3 sont refusées, et uniquement par la garde.');
}
