/**
 * R2-034 : dans les recettes déjà reprises, aucune attente n'avale son échec. Chaque attente échoue en disant pourquoi
 * (`attendu`, apps/web/e2e/lib-attente.mjs), ou porte sa raison sur la ligne d'avant : `// facultatif : …`.
 * La liste s'allonge paquet par paquet ; une recette n'en sort pas.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const E2E = new URL("../../apps/web/e2e/", import.meta.url);
const REPRISES = [
  "accueils-design", "atelier-automatisation", "atelier-barre", "atelier-canevas", "atelier-complements",
  "atelier-documents", "atelier-echanges", "atelier-nouveau", "atelier-versions", "calcul-coupure-reseau",
  "collaboration-audience", "communication", "comptes-admin", "design-releve", "extensions-ecarts",
  "extensions-outil", "geodata", "geodata-cadrage-carte", "geodata-emplacements", "geodata-population",
  "geodata-source-modes", "geodata-terrain", "interface-anglais", "journal-activite", "organisations",
  "organisations-participation-final", "p2-automatisation", "p2-bois-tolerie", "p2-coordination", "p2-documentation",
  "p2-reseaux", "p2-structure", "parcours-scenario", "planche", "planche-a-plusieurs", "planche-agents",
  "planche-appareils", "planche-arete-groupe", "planche-barre-outils", "planche-bibliotheque", "planche-brut-fini",
  "planche-consultation", "planche-cote-altitude", "planche-cote-rayon", "planche-detachee-documents",
  "planche-dynamique-copie", "planche-dynamique-session", "planche-echanges", "planche-echelle-objet",
  "planche-emplacement-soleil", "planche-enveloppe", "planche-etage", "planche-etages-eclates",
  "planche-etude-solaire", "planche-feuilles-echelle", "planche-fiches-objets", "planche-filtre-selection",
  "planche-gestes-ouverture", "planche-gltf-export", "planche-heures-ensoleillement", "planche-historique-objet",
  "planche-ifc-bim", "planche-irradiation", "planche-jalons-compte", "planche-lecteur-presentation", "planche-lot-5",
  "planche-lot-7", "planche-lots-4-6", "planche-matieres-parametriques", "planche-modelisation", "planche-niveaux",
  "planche-nuage", "planche-outils", "planche-pieces-edition", "planche-points-de-sauvegarde",
  "planche-pousser-aretes", "planche-reference-planche", "planche-reservations", "planche-scenes-liste",
  "planche-serveur", "planche-terrain", "planche-versions", "planche-volume-compose", "planche-zero-compte",
  "porte-p1-p2", "portees-etroites", "position-membres", "projet-contenus", "recette-p118", "revue-externe",
  "sandbox-axes", "sandbox-module", "sandbox-origine", "sandbox-reperes", "sites-projet", "studio-accessibilite",
  "studio-corpus-references", "studio-domaines", "studio-dossier", "studio-espace", "studio-exemple-p118",
  "studio-g1", "studio-hors-ligne", "studio-import-planche", "studio-memoire", "studio-mesures-chargement",
  "studio-navigation", "studio-preuves-a", "studio-preuves-b", "studio-preuves-d1", "studio-rendu", "studio-v1",
  "studio-w3c", "v02-chaine-site",
];
const AVALE = /\.catch\(\(\) ?=> ?(\{\}|undefined|null|false)\)/, ATTENTE = /\bwaitFor\w*\(/;

/** Lignes où une attente avale son échec ; une attente peut s'écrire sur plusieurs lignes, jusqu'à celle de son `.catch`. */
export function attentesMuettes(source) {
  const lignes = source.split("\n"), out = [];
  lignes.forEach((ligne, i) => {
    const catchee = AVALE.exec(ligne);
    if (!catchee) return;
    let debut = i;
    // La suite d'un appel ouvert plus haut commence par sa fermeture.
    if (/^\s*[}\])]/.test(ligne)) {
      const retrait = /^\s*/.exec(ligne)[0].length;
      do debut -= 1; while (debut > 0 && /^\s*/.exec(lignes[debut])[0].length > retrait);
    }
    const appel = debut === i ? ligne.slice(0, catchee.index) : lignes[debut];
    if (ATTENTE.test(appel) && !/^\s*\/\/ facultatif : \S/.test(lignes[debut - 1] ?? "")) out.push(debut + 1);
  });
  return out;
}

test("une attente muette est vue, une attente facultative dite ne l'est pas", () => {
  const muette = 'await page.waitForSelector("x").catch(() => {});';
  assert.deepEqual(attentesMuettes(`a\n${muette}`), [2]);
  assert.deepEqual(attentesMuettes(`  // facultatif : second essai plus bas.\n${muette}`), []);
  assert.deepEqual(attentesMuettes("await page.waitForFunction((n) => {\n  return n;\n}, 1).catch(() => undefined);"), [1]);
  assert.deepEqual(attentesMuettes("await page.click(() => {\n  return n;\n}).catch(() => undefined);"), []);
  assert.deepEqual(attentesMuettes(`// facultatif : \n${muette}`), [1 + 1]);
});

for (const nom of REPRISES) {
  test(`${nom} : aucune attente muette`, () => {
    assert.deepEqual(attentesMuettes(readFileSync(new URL(`${nom}.mjs`, E2E), "utf8")), [], "ligne(s) à passer par attendu(…) ou à justifier");
  });
}

test("attendu : l'échec est écrit et la recette sort en erreur, même par process.exit(0)", () => {
  const lib = new URL("lib-attente.mjs", E2E).href;
  const jouer = (corps) => spawnSync(process.execPath, ["--input-type=module", "-e", `import { attendu } from ${JSON.stringify(lib)}; ${corps}; console.log("suite"); process.exit(0);`], { encoding: "utf8" });
  const rate = jouer('await attendu(Promise.reject(new Error("délai dépassé")), "panneau ouvert")');
  assert.equal(rate.status, 1);
  assert.match(rate.stdout, /✗ attente non remplie : panneau ouvert — délai dépassé\nsuite/);
  assert.equal(jouer('await attendu(Promise.resolve(1), "panneau ouvert")').status, 0);
});
