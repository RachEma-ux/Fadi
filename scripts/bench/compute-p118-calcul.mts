/**
 * CPT-057 · Temps de calcul seul sur l'exemple public P.118 : ni serveur, ni base, ni réseau, ni écran.
 * Chaque calcul est rejoué sur une copie neuve de ses entrées, donc jamais relu d'un cache par identité.
 *
 *   npx tsx scripts/bench/compute-p118-calcul.mts [--n 30] [--chauffe 5] [--out fichier.json]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { importerModeleNatif, maillagesModele, raccordsDuNiveau, type JeuNatif } from "@parcours/atelier-model";
import { convertirExempleP118, lireFacadeRetenueP118 } from "@parcours/atelier-model/studio-exemples";

const arg = (nom: string, defaut: string) => { const i = process.argv.indexOf(nom); return i < 0 ? defaut : process.argv[i + 1]!; };
const N = Number(arg("--n", "30")), CHAUFFE = Number(arg("--chauffe", "5")), OUT = arg("--out", "");
const lire = (f: string) => JSON.parse(readFileSync(new URL(`../../apps/api/src/data/examples/${f}`, import.meta.url), "utf8")) as unknown;
const jeu = lire("p118-native-model.json") as JeuNatif & { domains: Record<string, unknown> };
const facade = lireFacadeRetenueP118(lire("p118-exemple-complet.json"));
const centile = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.ceil(p * v.length) - 1]!;
const arrondi = (x: number) => Math.round(x * 100) / 100;

/** Exécute `calcul` sur une entrée neuve à chaque fois ; seule la durée du calcul est comptée. */
function mesurer<E>(nom: string, preparer: () => E, calcul: (e: E) => number) {
  const durees: number[] = [];
  let premier = 0, taille = 0;
  for (let i = -CHAUFFE; i < N; i++) {
    const e = preparer(), t0 = performance.now();
    taille = calcul(e);
    const ms = performance.now() - t0;
    if (i === -CHAUFFE) premier = ms;
    if (i >= 0) durees.push(ms);
  }
  return { nom, n: N, elements: taille, premierMs: arrondi(premier), p50Ms: arrondi(centile(durees, 0.5)), p95Ms: arrondi(centile(durees, 0.95)), maxMs: arrondi(Math.max(...durees)) };
}
const neuf = () => structuredClone(jeu);
// L'import calcule déjà les raccords : une collection d'objets neuve empêche de les relire du cache par identité.
const modeleNeuf = () => { const m = importerModeleNatif(neuf()).modele; return { ...m, objets: { ...m.objets } }; };
const calculs = [
  mesurer("Import du modèle natif dans l'Atelier (objets)", neuf, (j) => Object.keys(importerModeleNatif(j).modele.objets).length),
  mesurer("Raccords des murs, tous niveaux (murs)", modeleNeuf, (m) => Object.keys(m.niveaux).reduce((s, n) => s + raccordsDuNiveau(m, n).size, 0)),
  mesurer("Maillages 3D, tous niveaux, raccords compris (maillages)", modeleNeuf, (m) => maillagesModele(m).length),
  mesurer("Conversion vers Studio (commandes)", neuf, (j) => convertirExempleP118({ levels: j.domains["levels"], floorDesign: j.domains["floorDesign"] }, { facadeRetenue: facade }).niveaux.reduce((s, n) => s + n.commandes.length, 0)),
];
const rapport = { mesure: "CPT-057", corpus: "p118-exemple-complet", machine: { processeur: cpus()[0]?.model, coeurs: cpus().length, node: process.version }, chauffe: CHAUFFE, calculs };
console.log(JSON.stringify(rapport, null, 1));
if (OUT) writeFileSync(OUT, JSON.stringify(rapport, null, 1) + "\n");
if (calculs.some((c) => c.elements === 0)) throw new Error("Un calcul n'a rien produit : mesure sans valeur.");
