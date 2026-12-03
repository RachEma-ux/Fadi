import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const partitions = [
  [
    "src/app.test.ts",
    "src/routes/atelier-reseaux.test.ts",
    "src/routes/atelier-structure.test.ts",
    "src/routes/atelier-exact.test.ts",
    "src/routes/studio-permissions.test.ts",
    "src/routes/sandbox-telemetres.test.ts",
    "src/routes/atelier-bois-tolerie.test.ts",
    "src/routes/sandbox-references.test.ts",
    "src/routes/studio-contrats.test.ts",
    "src/testing/studio-tracabilite-ex.test.ts",
    "src/lib/geodata/terrain/derives-gdal.test.ts",
    "src/routes/studio-agents.test.ts",
    "src/lib/studio-export-3d.test.ts",
    "src/routes/studio-g2.preuves-g2.test.ts",
    "src/testing/revue-g1.test.ts",
    "src/routes/studio-export-3d.test.ts",
    "src/lib/studio-exact.test.ts",
    "src/lib/geodata/terrain/distant.test.ts",
    "src/routes/studio-fusion.test.ts",
    "src/routes/studio-taches-projets.preuves-bloc02.test.ts",
    "src/routes/studio-cmd.test.ts",
    "src/routes/studio-illustrations.test.ts",
    "src/routes/studio.preuves-e.test.ts",
    "src/lib/temps-reel-revalidation.test.ts",
    "src/routes/studio-profils.preuves-b.test.ts",
    "src/routes/studio-profils-import.test.ts",
    "src/testing/studio-releve-ref02.preuves-e.test.ts",
    "src/lib/studio-bcf-inflate.preuves-pub.test.ts",
    "src/testing/studio-contrat-commandes.test.ts",
    "src/testing/regressions-pertinentes.test.ts",
    "src/testing/guarded-test-pool.test.ts",
    "src/testing/studio-tracabilite.test.ts",
    "src/lib/project-access.test.ts",
    "src/testing/studio-contrats.test.ts",
    "src/lib/temps-reel-hub.test.ts",
    "src/testing/sql-interpolation-garde.test.ts",
    "src/testing/studio-ecritures-architecture.test.ts",
    "src/lib/com-audience.test.ts",
    "src/lib/geodata/geopackage.test.ts",
    "src/db/catalogues-chargement.test.ts",
    "src/lib/security/security.test.ts",
    "src/testing/studio-surveillance.test.ts",
    "src/lib/studio-exigences.test.ts",
    "src/lib/temps-reel-protocole.test.ts",
    "src/lib/review-rules.test.ts",
    "src/lib/com-images.test.ts",
    "src/lib/history.test.ts",
    "src/lib/volumes-gc-planifie.test.ts",
    "src/lib/participants.test.ts",
    "src/lib/sandbox-fichiers.test.ts",
    "src/testing/studio-surveillance-workers.test.ts",
    "src/routes/sandbox-projections.test.ts",
    "src/lib/studio-observations.test.ts",
    "src/lib/geodata/terrain/fiches.test.ts",
    "src/lib/retention-technique.test.ts",
    "src/lib/studio-observations-contrat.preuves-pub.test.ts",
    "src/lib/auto-controle.test.ts",
    "src/lib/mailer/capture.test.ts",
    "src/lib/platform-access.test.ts",
    "src/testing/coex-inventaire.test.ts",
    "src/db/init-rejouable.test.ts",
    "src/lib/addons.test.ts",
    "src/lib/mandate-invitations.test.ts",
    "src/testing/studio-comptes.preuves-a.test.ts",
    "src/lib/mailer/outbox-traitement.test.ts",
    "src/testing/approved-test-authorities.test.ts",
    "src/lib/audience.test.ts",
    "src/lib/notification-preferences.test.ts",
    "src/testing/livrables-lot-a.test.ts"
  ],
  [
    "src/routes/atelier-commands.test.ts",
    "src/routes/geodata.test.ts",
    "src/routes/sessions-dessin.test.ts",
    "src/routes/organizations.test.ts",
    "src/routes/geodata-terrain-services.test.ts",
    "src/routes/geodata-prix.test.ts",
    "src/routes/portees-etroites.test.ts",
    "src/routes/reviews.test.ts",
    "src/routes/geodata-terrain.test.ts",
    "src/routes/sandbox-agents.test.ts",
    "src/routes/sandbox-consultations.test.ts",
    "src/routes/sites.test.ts",
    "src/db/geodata-sources.test.ts",
    "src/routes/geodata-terrain-fond-mondial.test.ts",
    "src/routes/sandbox-presentations.test.ts",
    "src/routes/atelier-automatisation-p2.test.ts",
    "src/routes/sandbox-planches.test.ts",
    "src/routes/atelier-coordination.test.ts",
    "src/routes/history.test.ts",
    "src/routes/atelier-planches.test.ts",
    "src/routes/atelier-mecanique.test.ts",
    "src/routes/atelier-documentation.test.ts",
    "src/routes/geodata-emplacements.test.ts",
    "src/routes/sandbox-fonds.test.ts",
    "src/app-statique.test.ts",
    "src/routes/studio-journal-acces.test.ts",
    "src/testing/studio-purete-modele.test.ts",
    "src/lib/studio-exemple.test.ts",
    "src/lib/studio-surfaces.test.ts",
    "src/routes/studio-pub.preuves-pub.test.ts",
    "src/lib/geodata/import-auto.test.ts",
    "src/routes/studio-invariants.test.ts",
    "src/lib/studio-corpus-s5.test.ts",
    "src/testing/client-integration.test.ts",
    "src/routes/studio-invariants.preuves-d2.test.ts",
    "src/lib/geodata/archive-fichiers.test.ts",
    "src/db/catalogues-sans-import.test.ts",
    "src/routes/studio-delegations.test.ts",
    "src/routes/studio-lectures.preuves-g1.test.ts",
    "src/routes/studio-observations-rapprochement.test.ts",
    "src/routes/studio-derivation-copie.test.ts",
    "src/db/schema-ecart.test.ts",
    "src/routes/studio-quotas.test.ts",
    "src/testing/test-target.review.test.ts",
    "src/lib/studio-archive-manifest.test.ts",
    "src/lib/geodata/terrain/terrain-fichiers.test.ts",
    "src/lib/studio-journal-acces.test.ts",
    "src/lib/extensions-depot.test.ts",
    "src/lib/studio-quantites.test.ts",
    "src/lib/studio-modeles-externes.test.ts",
    "src/lib/stockage-objet/stockage-objet.test.ts",
    "src/routes/version.test.ts",
    "src/db/migrations.test.ts",
    "src/testing/studio-validation-runtime.test.ts",
    "src/routes/geodata-independance.test.ts",
    "src/lib/portees-acces.test.ts",
    "src/lib/studio-publication-statuts.test.ts",
    "src/lib/geodata/prix/prix.test.ts",
    "src/lib/mailer/mailer.test.ts",
    "src/lib/studio-dossiers-regles.test.ts",
    "src/lib/dessin-hub.test.ts",
    "src/lib/studio-preferences.test.ts",
    "src/lib/addon-paquets.test.ts",
    "src/lib/atelier-mesures-stats.test.ts",
    "src/lib/organizations-rules.test.ts",
    "src/lib/project-invitations.test.ts",
    "src/lib/volumes-gc.test.ts",
    "src/lib/support-path.test.ts",
    "src/lib/journal-audience.test.ts",
    "src/testing/studio-orchestrator.test.ts",
    "src/lib/sandbox-preferences.test.ts",
    "src/lib/studio-publication-manifeste.preuves-pub.test.ts",
    "src/lib/geodata/cache-tuiles.test.ts",
    "src/lib/participations.test.ts",
    "src/lib/project-organizations-view.test.ts",
    "src/testing/registre-libelles.test.ts",
    "src/db/pool-options.test.ts",
    "src/lib/catalogues.test.ts",
    "src/lib/studio-verrou-variante.test.ts",
    "src/lib/archive-signature.test.ts",
    "src/lib/mail-locale.test.ts",
    "src/lib/users-concept-drift.test.ts",
    "src/testing/tracabilite-fiches.preuves-d1.test.ts",
    "src/lib/sandbox-scripts-csp.test.ts"
  ]
];
const all = partitions.flat();
assert.equal(new Set(all).size, all.length, "Fichiers répartis plusieurs fois");
const byName = new Map([["a", partitions[0]], ["b", partitions[1]]]);
const dir = process.env.RUNNER_TEMP;
assert(dir, "RUNNER_TEMP nécessaire");
function combine(ar) {
  const out = new Map();
  for (const { path, cases } of ar.flatMap(x => x.suites)) {
    assert(!out.has(path), "Fichier Vitest en double : " + path);
    out.set(path, cases);
  }
  return [...out].sort(([a], [b]) => a.localeCompare(b));
}
if (process.argv[2] === "compare") {
  const read = k => JSON.parse(readFileSync("mesures/" + k + "/" + k + ".json", "utf8"));
  const baseline = read("temoin"), a = read("a"), b = read("b");
  for (const x of [baseline, a, b]) assert(x.ok, x.kind + " a échoué");
  assert.deepEqual(combine([a, b]), combine([baseline]), "Couverture ou statuts différents");
  const max = Math.max(a.ms, b.ms);
  const count = x => x.suites.reduce((n, y) => n + y.cases.length, 0);
  const ok = x => x.suites.flatMap(y => y.cases).filter(y => y.status === "passed").length;
  const number = n => (n / 1000).toFixed(1) + " s";
  const lines = [
    "### Pilote API DB-3 : même couverture, bases séparées",
    "| Mode | Fichiers | Réussis / cas Vitest | Temps API |",
    "|---|---:|---:|---:|",
    "| Témoin | " + baseline.suites.length + " | " + ok(baseline) + " / " + count(baseline) + " | " + number(baseline.ms) + " |",
    "| A | " + a.suites.length + " | " + ok(a) + " / " + count(a) + " | " + number(a.ms) + " |",
    "| B | " + b.suites.length + " | " + ok(b) + " / " + count(b) + " | " + number(b.ms) + " |",
    "",
    "Chemin critique API théorique (hors attente et installation) : " + number(max) + ".",
    "Écart mesuré : " + ((baseline.ms-max)*100/baseline.ms).toFixed(1) + " %.",
    "Chaque fichier et chaque statut correspond au témoin. Durée globale de CI non mesurée.",
  ];
  console.log(lines.join("\n")); appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
} else {
  const kind = process.argv[2];
  assert(["temoin", "a", "b"].includes(kind));
  const raw = dir + "/api-db3.json";
  const start = performance.now();
  const result = spawnSync("npm", ["exec", "--workspace=@fadi/api", "--", "vitest", "run",
    "--reporter=default", "--reporter=json", "--outputFile=" + raw, ...(byName.get(kind) ?? [])], { stdio: "inherit" });
  const ms = Math.round(performance.now() - start);
  assert.equal(result.status, 0, "Échec Vitest");
  // Le garde complet exige la présence de toutes les suites DB-3 dans un rapport unique.
  // Les tranches sont comparées à ce témoin avant toute conclusion.
  if (kind === "temoin") {
    const check = spawnSync(process.execPath, ["scripts/check-api-tests-db3.mjs", "--db3-actif", raw],
      { stdio: "inherit" });
    assert.equal(check.status, 0, "Échec contrôle DB-3");
  }
  const report = JSON.parse(readFileSync(raw, "utf8"));
  const suites = report.testResults.map(s => {
    const marker = "/apps/api/";
    const offset = s.name.lastIndexOf(marker);
    assert(offset >= 0, "Rapport Vitest hors API");
    assert.equal(s.status, "passed", "Suite Vitest non réussie");
    return {path: s.name.slice(offset + marker.length), cases: s.assertionResults.map((a, i) =>
      ({name: a.fullName, status: a.status, i})).sort((a, b) => a.name.localeCompare(b.name) || a.i-b.i)
      .map(({name,status}) => ({name,status}))};
  });
  assert.deepEqual(suites.map(s => s.path).sort(), [...(byName.get(kind) ?? all)].sort(), "Liste de fichiers API différente");
  console.log(kind + " : " + suites.length + " fichiers API en " + (ms/1000).toFixed(1) + " s");
  writeFileSync(dir + "/" + kind + ".json", JSON.stringify({kind, ms, ok: true, suites}));
}
