import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import type { FicheGde } from "../src/modules/studio/analyse-sites/registre-gde.js";

export const sourceRegistreGde = new URL("../../../Studio/Fadi-Studio-V3-Matrice-GDE.csv", import.meta.url);
const destination = new URL("../src/modules/studio/analyse-sites/registre-gde.json", import.meta.url);

const colonnes = {
  repereAudit: "repere_audit",
  idCanonique: "id_canonique",
  domaine: "domaine_exact",
  famille: "famille_exacte",
  reemploi: "entree_reemploi_documentaire",
  prerequis: "conditions_activation_documentaires",
  donneesVerifiees: "donnees_reelles_verifiees",
  producteur: "compute_observe_ou_limite",
  rendu2D: "rendu_2d",
  rendu3D: "rendu_3d",
  qualification: "statut_audit",
  consommateurPropose: "consommateur_v3_propose",
  recetteRejouee: "recette_rejouee_dans_audit",
  preuveQualification: "preuve_qualification",
  preuvesCode: "preuves_code",
  commit: "commit",
} satisfies Record<keyof FicheGde, string>;

/** Le fichier d'audit est un CSV à séparateur point-virgule, dont tous les champs sont cités. */
function lireCsv(csv: string): string[][] {
  const texte = csv.replace(/^\uFEFF/, "").trimEnd();
  const champ = /"((?:[^"]|"")*)"([;]|\r\n|\n|$)/y;
  const lignes: string[][] = [];
  let ligne: string[] = [];
  while (champ.lastIndex < texte.length) {
    const valeur = champ.exec(texte);
    if (!valeur) throw new Error("Champ CSV invalide dans la matrice GDE.");
    ligne.push(valeur[1]!.replaceAll('""', '"'));
    if (valeur[2] !== ";") {
      lignes.push(ligne);
      ligne = [];
    }
  }
  if (ligne.length !== 0) throw new Error("Ligne incomplète dans la matrice GDE.");
  return lignes;
}

export function projeterRegistreGde(csv: string): FicheGde[] {
  const [entete, ...lignes] = lireCsv(csv);
  const projection = Object.entries(colonnes).map(([cle, nom]) => [cle, entete?.indexOf(nom) ?? -1] as const);
  if (!entete || entete.length !== projection.length || projection.some(([, indice]) => indice === -1)) {
    throw new Error("Colonnes inattendues dans la matrice GDE.");
  }

  return lignes.map(ligne => {
    if (ligne.length !== entete.length) throw new Error("Ligne de largeur inattendue dans la matrice GDE.");
    const donnees = Object.fromEntries(projection.map(([cle, indice]) => [cle, ligne[indice]!])) as Record<keyof FicheGde, string>;
    return { ...donnees, idCanonique: donnees.idCanonique || null };
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const fiches = projeterRegistreGde(readFileSync(sourceRegistreGde, "utf8"));
  writeFileSync(destination, JSON.stringify(fiches, null, 2) + "\n");
}
