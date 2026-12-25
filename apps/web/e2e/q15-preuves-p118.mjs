/**
 * LOD-0, Q15 · Niveau Planche : preuves par niveau des six étages de P.118 (corpus p118-demo-v819).
 *
 * Témoin : l'IFC réel exporté par l'Atelier depuis `p118-native-model.json` (6 IfcBuildingStorey, objets rattachés par
 * IfcRelContainedInSpatialStructure). Chaque niveau est comparé PAR IDENTIFIANT (GlobalId d'étage et d'objet), jamais
 * par nom ni par position :
 *   source IFC → niveau de la Planche (après enregistrement et réouverture) → IFC exporté par la Planche, relu.
 * Un critère non prouvé est refusé avec son motif ; la hauteur, qu'aucun IfcBuildingStorey ne porte, est « déduite »
 * de l'étage suivant ou « non évaluée » pour le dernier.
 *
 * Seul : NODE_OPTIONS=--import=tsx node apps/web/e2e/q15-preuves-p118.mjs  (chaîne pure, enregistrement simulé par
 * relecture JSON du document). La recette Chromium `q15-planche-niveaux-p118.mjs` réutilise ces fonctions avec le
 * vrai enregistrement serveur.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { importerModeleNatif } from "../../../packages/atelier-model/src/import/natif.ts";
import { exporterIfc } from "../../../packages/atelier-model/src/echanges/ifc.ts";
import { exporterIfcStructure, importerIfcStructure, lireIfcStructure } from "../../../packages/sandbox-planche-model/src/ifc-structure.ts";
import { lireModelePlanche } from "../../../packages/sandbox-planche-model/src/delta.ts";
import { modeleVide } from "../../../packages/sandbox-planche-model/src/geometrie-libre.ts";

export const NATIF_Q15 = "p118-demo-v819";
const TOLERANCE_M = 1e-6;

/**
 * IFC du témoin, produit par l'export réel de l'Atelier (révision et horodatage fixes : contenu reproductible). `sans` :
 * classes laissées hors du témoin (la recette Chromium enregistre au serveur, borné à 8 Mo par dessin).
 */
export function temoinIfcQ15({ sans = [] } = {}) {
  const jeu = JSON.parse(readFileSync(new URL("../../api/src/data/examples/p118-native-model.json", import.meta.url), "utf8"));
  if (jeu.nativeId !== NATIF_Q15) throw new Error(`témoin inattendu : ${jeu.nativeId}`);
  const lu = importerModeleNatif(jeu).modele;
  const modele = { ...lu, objets: Object.fromEntries(Object.entries(lu.objets).filter(([, o]) => !sans.includes(o.classe))) };
  const { contenu } = exporterIfc(modele, { projet: { id: "q15", code: "Q15", nom: "Témoin Q15" }, revision: 1, horodatage: "2026-12-20T00:00:00Z" });
  return contenu;
}

export { lireIfcStructure };

/** Étages de la source, du plus bas au plus haut, avec les GlobalId des objets qu'ils contiennent. */
export function etagesDe(lecture) {
  return lecture.etages.map((e) => ({
    globalId: e.globalId, nom: e.nom, altitude: e.altitude,
    objets: lecture.objets.filter((o) => o.etage === e.globalId).map((o) => o.globalId).sort(),
  }));
}

const egaux = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Verdict par étage source. `modeles` : documents de la Planche relus (au moins un, après réouverture) ; `exporte` :
 * lecture de l'IFC exporté par la Planche. Chaque critère : { prouve: boolean, motif?: string, valeur? }.
 */
export function verdictsQ15(source, modeles, exporte) {
  const sortie = etagesDe(exporte);
  return etagesDe(source).map((s, k, tous) => {
    const parDocument = modeles.map((m) => {
      const n = Object.values(m.annotations?.niveaux ?? {}).filter((x) => x.ifc?.globalId === s.globalId);
      const objets = (id) => Object.values(m.racine.occurrences).filter((o) => o.niveau === id).map((o) => o.ifc?.globalId ?? `sans-globalid:${o.id}`).sort();
      return n.length === 1 ? { niveau: n[0], objets: objets(n[0].id) } : { compte: n.length };
    });
    const premier = parDocument[0];
    const e = sortie.filter((x) => x.globalId === s.globalId);
    const v = { globalId: s.globalId, nomSource: s.nom };
    // Identité : un seul niveau porte l'étage source dans chaque document relu, avec le même identifiant de niveau ;
    // l'IFC exporté a un seul étage de ce GlobalId.
    if (parDocument.some((d) => !d.niveau)) v.identite = { prouve: false, motif: `etage-source-porte-par-${parDocument.map((d) => d.compte ?? 1).join("/")}-niveau(x)` };
    else if (new Set(parDocument.map((d) => d.niveau.id)).size !== 1) v.identite = { prouve: false, motif: "identifiant-de-niveau-change-a-la-reouverture" };
    else if (e.length !== 1) v.identite = { prouve: false, motif: `etage-exporte-${e.length}-fois` };
    else v.identite = { prouve: true, valeur: premier.niveau.id };
    if (!v.identite.prouve) return { ...v, elevation: { prouve: false, motif: "identite-non-prouvee" }, nom: { prouve: false, motif: "identite-non-prouvee" }, objets: { prouve: false, motif: "identite-non-prouvee" }, hauteur: { prouve: false, motif: "identite-non-prouvee" } };
    const n = premier.niveau;
    const x = e[0];
    v.elevation = parDocument.every((d) => Math.abs(d.niveau.altitude - s.altitude) <= TOLERANCE_M) && Math.abs(x.altitude - s.altitude) <= TOLERANCE_M
      ? { prouve: true, valeur: s.altitude }
      : { prouve: false, motif: `source ${s.altitude} / planche ${parDocument.map((d) => d.niveau.altitude).join(",")} / export ${x.altitude}` };
    v.nom = parDocument.every((d) => d.niveau.nom === s.nom) && x.nom === s.nom
      ? { prouve: true, valeur: s.nom }
      : { prouve: false, motif: `nom-change : source « ${s.nom} », planche « ${n.nom} », export « ${x.nom} »` };
    const manquants = s.objets.filter((g) => !premier.objets.includes(g));
    const ajoutes = premier.objets.filter((g) => !s.objets.includes(g));
    if (manquants.length || ajoutes.length) v.objets = { prouve: false, motif: `source ${s.objets.length}, planche ${premier.objets.length} (${manquants.length} non posé(s), ${ajoutes.length} en plus)` };
    else if (!parDocument.every((d) => egaux(d.objets, premier.objets))) v.objets = { prouve: false, motif: "rattachements-differents-a-la-reouverture" };
    else if (!egaux(x.objets, s.objets)) v.objets = { prouve: false, motif: `export ${x.objets.length} / source ${s.objets.length}` };
    else v.objets = { prouve: true, valeur: s.objets.length };
    // Hauteur : aucun IfcBuildingStorey ne la porte. Déduite de l'écart à l'étage suivant, ou non évaluée.
    const suivant = tous[k + 1];
    if (n.ifc?.hauteur === "non-evaluee") v.hauteur = { prouve: false, motif: "non-evaluee : dernier étage, aucune hauteur dans la source" };
    else if (n.ifc?.hauteur === "deduite" && suivant && Math.abs(n.hauteur - (suivant.altitude - s.altitude)) <= TOLERANCE_M) v.hauteur = { prouve: false, motif: `deduite : ${n.hauteur} m = écart à l'étage suivant, pas une hauteur de la source` };
    else v.hauteur = { prouve: false, motif: `incoherente : ${n.hauteur} m, marque ${n.ifc?.hauteur ?? "absente"}` };
    return v;
  });
}

/** Ligne lisible d'un verdict (sortie de recette et tableau de la fiche). */
export function ligneVerdict(v) {
  const c = (x) => (x.prouve ? `prouvé (${x.valeur})` : `refusé : ${x.motif}`);
  return `${v.nomSource} [${v.globalId}] · identité ${c(v.identite)} · élévation ${c(v.elevation)} · nom ${c(v.nom)} · objets ${c(v.objets)} · hauteur ${v.hauteur.prouve ? "prouvée" : v.hauteur.motif}`;
}

// Chaîne pure : import IFC dans une Planche vide, enregistrement simulé (JSON relu par le lecteur du document), export,
// relecture. Le parcours réel (serveur, navigateur) est la recette Chromium.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const ifc = temoinIfcQ15();
  const source = lireIfcStructure(ifc);
  const importe = importerIfcStructure(modeleVide(), source, { niveaux: true, trame: false, georef: false }, "p118.ifc").modele;
  const relu = lireModelePlanche(JSON.parse(JSON.stringify(importe)));
  if (!relu) throw new Error("document refusé à la relecture");
  const exporte = lireIfcStructure(exporterIfcStructure(relu, { schema: "IFC4", georef: false, nom: "Q15", maintenant: new Date("2026-12-20T00:00:00Z"), reference: null }).contenu);
  const verdicts = verdictsQ15(source, [importe, relu], exporte);
  console.log(`Q15 · ${source.etages.length} étage(s) source, ${source.objets.length} objet(s)`);
  for (const v of verdicts) console.log(ligneVerdict(v));
}
