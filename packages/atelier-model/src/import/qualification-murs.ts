import type { ModeleAtelier, Occurrence } from "../modele.js";
import { polygoneMurRaccorde } from "../raccords.js";
import { TOLERANCE_REDUCTEUR } from "../unites.js";
import { lireIdentifiantNatif, lireNombreNatif, lireObjetNatif, lignesObjetNatif, type LigneObjetNatif } from "./qualification-champs.js";

type MotifMur = "identite-NE" | "axe-NE" | "epaisseur-NE" | "hauteur-NE" | "alignement-NE" | "nature-NE";
export interface RapportMursQualifies {
  source: number;
  identites: number;
  axes: number;
  epaisseurs: number;
  hauteurs: number;
  alignements: number;
  natures: number;
  geometries: number;
  motifs: Partial<Record<MotifMur, number>>;
}

type PointNatif = readonly [number, number];
function pointNatif(v: unknown): PointNatif | null {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const x = lireNombreNatif(v[0]), y = lireNombreNatif(v[1]);
  return x === null || y === null ? null : [x, y];
}

/** Évalue les attributs indépendamment ; une convention du chemin historique ne qualifie pas un champ absent. */
export function evaluerMursNatifs(lignes: readonly LigneObjetNatif[], modele: ModeleAtelier) {
  const murs = lignes.filter((l) => l.famille === "walls");
  const rapport: RapportMursQualifies = { source: murs.length, identites: 0, axes: 0, epaisseurs: 0,
    hauteurs: 0, alignements: 0, natures: 0, geometries: 0, motifs: {} };
  const geometries = new Map<string, Occurrence<"mur">>();
  for (const { brut, niveauId, occurrences } of murs) {
    const id = lireIdentifiantNatif(brut?.["id"]);
    const objet = id && Object.hasOwn(modele.objets, id) ? modele.objets[id] : undefined;
    const mur = brut?.["kind"] === "wall" && occurrences === 1 && objet?.classe === "mur" && objet.niveauId === niveauId ? objet : null;
    const a = pointNatif(brut?.["a"]), b = pointNatif(brut?.["b"]);
    const epaisseur = lireNombreNatif(brut?.["thickness"]), hauteur = lireNombreNatif(brut?.["height"]);
    const axeOk = !!mur && !!a && !!b && Math.hypot(b[0] - a[0], b[1] - a[1]) > TOLERANCE_REDUCTEUR
      && a[0] === mur.params.a.x && a[1] === mur.params.a.y && b[0] === mur.params.b.x && b[1] === mur.params.b.y;
    const epaisseurOk = !!mur && epaisseur !== null && epaisseur > 0 && epaisseur === mur.params.epaisseur.value;
    const hauteurOk = !!mur && hauteur !== null && hauteur > 0 && hauteur === mur.params.hauteur?.value;
    const alignementOk = !!mur && brut?.["lineRef"] === "axe" && mur.params.alignement === "axe";
    const nature = brut?.["type"];
    const natureOk = !!mur && (nature === "mur" || nature === "cloison") && nature === mur.definitionId;
    const preuves: readonly [keyof Omit<RapportMursQualifies, "source" | "geometries" | "motifs">, MotifMur, boolean][] = [
      ["identites", "identite-NE", !!mur], ["axes", "axe-NE", axeOk], ["epaisseurs", "epaisseur-NE", epaisseurOk],
      ["hauteurs", "hauteur-NE", hauteurOk], ["alignements", "alignement-NE", alignementOk], ["natures", "nature-NE", natureOk],
    ];
    for (const [champ, motif, ok] of preuves) {
      if (ok) rapport[champ]++;
      else rapport.motifs[motif] = (rapport.motifs[motif] ?? 0) + 1;
    }
    if (mur && axeOk && epaisseurOk && hauteurOk && alignementOk) geometries.set(mur.id, mur);
  }
  rapport.geometries = geometries.size;
  return { rapport, geometries };
}

/** Le jeu brut est consulté sans réécriture ni création de valeur par défaut. */
export function lireLignesMursEtBaies(domaines: unknown) {
  const plans = lireObjetNatif(lireObjetNatif(lireObjetNatif(domaines)?.["floorDesign"])?.["levels"]);
  return lignesObjetNatif(plans);
}

/** Clé réservée au résultat de qualification ; le préfixe des champs bruts est « natif: ». */
export const PREUVE_MUR_Q02 = "preuve-import:mur-q02/1";

/** Valeurs exactes que la preuve d'import rattache à l'occurrence. Une retouche ne la reconduit pas. */
export function signatureMurQ02(mur: Occurrence<"mur">, modele: ModeleAtelier): string {
  const { a, b, alignement, epaisseur, hauteur, niveauHautId, renflement } = mur.params;
  return JSON.stringify([
    mur.id, mur.niveauId, mur.niveauId ? modele.niveaux[mur.niveauId]?.elevation : null, mur.definitionId,
    a.x, a.y, a.frame, a.unit, b.x, b.y, b.frame, b.unit, alignement,
    epaisseur.value, epaisseur.unit, hauteur?.value, hauteur?.unit,
    // Le niveau haut prime sur la hauteur saisie. Un raccord peut changer le corps sans modifier l’axe.
    niveauHautId, niveauHautId ? modele.niveaux[niveauHautId]?.elevation : null, renflement,
    polygoneMurRaccorde(modele, mur).map(p => [p.x, p.y]),
  ]);
}
