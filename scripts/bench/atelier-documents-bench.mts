// Compute Engine, lot B8.2c (CE-08, publication) : banc de la génération des documents de l'Atelier, en constat (aucun
// gain revendiqué avant la méthode de mesure B7c). Depuis la racine : npx tsx scripts/bench/atelier-documents-bench.mts [--out f.json]
// Jeu : P.118 natif du dépôt et les documents de l'essai de caractérisation (trois vues, une feuille A3).
import { readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { execSync } from "node:child_process";
import {
  appliquerLot, composerFeuille, CONTRAT_COMMANDES, empreinteVue, genererVue, importerModeleNatif, paramsDeDefinition, pt,
  type Commande, type JeuNatif, type ParamsFeuille,
} from "../../packages/atelier-model/src/index.ts";

const REPETITIONS = 7;
const mediane = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const chrono = (f: () => unknown): { medianeMs: number; minMs: number; maxMs: number } => {
  f(); // chauffe
  const t = Array.from({ length: REPETITIONS }, () => { const t0 = performance.now(); f(); return performance.now() - t0; });
  return { medianeMs: +mediane(t).toFixed(2), minMs: +Math.min(...t).toFixed(2), maxMs: +Math.max(...t).toFixed(2) };
};

const JEU = JSON.parse(readFileSync(new URL("../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
const COMMANDES: Commande[] = [
  { type: "vue.creer", params: { id: "v-plan", type: "plan", titre: "Plan du RDC", echelle: 200, niveauId: "rdc" } },
  { type: "vue.creer", params: { id: "v-facade", type: "facade", titre: "Façade sud", echelle: 200, orientation: "sud" } },
  { type: "vue.creer", params: { id: "v-coupe", type: "coupe", titre: "Coupe AA", echelle: 200, ligneA: pt(-30, 5), ligneB: pt(30, 5) } },
  { type: "feuille.creer", params: { id: "f-a3", titre: "Plan et façade", numero: "A-101", format: "A3", orientation: "paysage", vues: [{ vueId: "v-plan", x: 120, y: 170 }, { vueId: "v-facade", x: 300, y: 200 }] } },
];
const etat = appliquerLot(importerModeleNatif(JEU).modele, { requestId: "banc", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "banc", commands: COMMANDES }).etat;
const projet = { nom: "Escalier B et mezzanine", code: "P.118" };

const vues = ["v-plan", "v-facade", "v-coupe"].map((id) => {
  const p = paramsDeDefinition(etat.definitions[id]!);
  const vue = genererVue(etat, p, id);
  return { id, type: p.type, primitives: vue.primitives.length, genererVue: chrono(() => genererVue(etat, p, id)),
    // B8.2d : empreinte des entrées de la vue, calculée sur le fil principal (clé d'aperçu, fraîcheur, comparaison avec
    // une version : `empreinteVue(modeleVersion, params)`, même calcul sur un modèle de même taille).
    empreinteVue: chrono(() => empreinteVue(etat, p)),
    // Copie de la réponse du Worker vers le fil principal (la vue est un objet de primitives, sans tampon).
    structuredCloneReponse: chrono(() => structuredClone(vue)) };
});
const pf = etat.definitions["f-a3"]!.params as unknown as ParamsFeuille;
const feuille = { id: "f-a3", composerFeuille: chrono(() => composerFeuille(etat, pf, 12, projet, "f-a3")) };
// Copie de la demande vers le Worker : le modèle entier, copié à chaque génération (l'interface continue de le lire).
const modele = { octetsJson: Buffer.byteLength(JSON.stringify(etat)), structuredCloneModele: chrono(() => structuredClone(etat)) };
const sha = (() => { try { return execSync("git rev-parse --short=8 HEAD", { encoding: "utf8" }).trim(); } catch { return null; } })();
const rapport = { banc: "atelier-documents", commit: sha, node: process.version, processeurs: cpus().length, modele: cpus()[0]?.model ?? null, repetitions: REPETITIONS, jeu: "P.118 natif", modeleAtelier: modele, vues, feuille };
console.log(JSON.stringify(rapport, null, 2));
const i = process.argv.indexOf("--out");
if (i > 0 && process.argv[i + 1]) writeFileSync(process.argv[i + 1]!, `${JSON.stringify(rapport, null, 2)}\n`);
