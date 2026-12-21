import { volumeDuMaillage, type Maillage } from "./maillage.js";
import { guidIfc } from "./echanges-ifc.js";
import type { Modele } from "./geometrie-libre.js";
import { classeurIfc, lireIfcStructure, type ExportIfcStructure } from "./ifc-structure.js";
import { coordonneeIfcPlanche, creerLecteurQualificationIfc, PAS_COORDONNEE_IFC as TOL, type MotifLectureQualificationIfc } from "./lecture-qualification-ifc.js";
import { maillagesPlanche } from "./representation.js";
import { cross, sub, v3, type Vec3 } from "./vecteur.js";

type Axe = readonly [Vec3, Vec3];
interface IdentiteMur {
  readonly planche: string;
  readonly revision: number;
  readonly occurrence: string;
  readonly niveau: string;
  readonly globalId: string;
}

/** Pièce et concordance avec la source déjà vérifiées par l’appelant pour cette seule occurrence. */
export interface PreuveMurIfc extends IdentiteMur {
  readonly piece: string;
  readonly unite: string | null;
  readonly repere: string | null;
  readonly axe: Axe | null;
  readonly epaisseurM: number | null;
  readonly hauteurM: number | null;
  readonly alignement: string | null;
  readonly nature: string | null;
}

type MotifMur = "identite-NE" | "alignement-NE" | "nature-NE" | "axe-NE" | "epaisseur-NE" | "hauteur-NE"
  | MotifLectureQualificationIfc;

export interface MurQualifieIfc extends Omit<IdentiteMur, "niveau" | "globalId"> {
  readonly niveau: string | null;
  readonly globalId: string | null;
  piece: string | null;
  axe: Axe | null;
  epaisseurM: number | null;
  hauteurM: number | null;
  /** Volume brut du prisme droit seulement. Aucune déduction de baie. */
  volumeM3: number | null;
  motifs: MotifMur[];
}

const positif = (n: number | null): n is number => n !== null && Number.isFinite(n) && n > 0;
const longueur = ([a, b]: Axe) => Math.hypot(b.x - a.x, b.y - a.y);

function axeAtteste(axe: Axe | null): axe is Axe {
  // Seuil de coïncidence Q02 (D-012), en mètres.
  return !!axe && axe.length === 2 && axe.every(p => p && [p.x, p.y, p.z].every(Number.isFinite))
    && axe[0].z === axe[1].z && Number.isFinite(longueur(axe)) && longueur(axe) > 0.001;
}

/** Vérifier le prisme attesté, sans reconstruire ses dimensions depuis le maillage. */
function prismeConcordant(corps: Maillage, axe: Axe, e: number, h: number, volume: number): boolean {
  const { positions, triangles } = corps;
  const [a, b] = axe, l = longueur(axe);
  if (!triangles.length || triangles.length % 3 || positions.length % 3 || Math.min(e, h) <= 2 * TOL) return false;
  const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
  const points: Vec3[] = [], cles: string[] = [];
  // Repère de l’axe attesté. L’écrivain Planche arrondit chaque coordonnée au micromètre.
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]! - a.x, y = positions[i + 1]! - a.y, z = positions[i + 2]! - a.z;
    const p = v3(ux * x + uy * y, ux * y - uy * x + e / 2, z);
    if (![p.x, p.y, p.z].every(Number.isFinite) || p.x < -TOL || p.x > l + TOL
      || p.y < -TOL || p.y > e + TOL || z < -TOL || z > h + TOL) return false;
    points.push(p);
    // Les sommets de deux faces du STEP peuvent avoir des indices distincts.
    cles.push(positions.slice(i, i + 3).join(","));
  }
  const aretes = new Set<string>();
  for (let i = 0; i < triangles.length; i += 3) {
    const indices = triangles.slice(i, i + 3);
    if (!indices.every(j => Number.isInteger(j) && j >= 0 && j < points.length)) return false;
    const face = indices.map(j => points[j]!);
    const n = cross(sub(face[1]!, face[0]!), sub(face[2]!, face[0]!));
    const surFace = (k: keyof Vec3, limite: number) =>
      (n[k] < 0 && face.every(p => Math.abs(p[k]) <= TOL))
      || (n[k] > 0 && face.every(p => Math.abs(p[k] - limite) <= TOL));
    if (!surFace("x", l) && !surFace("y", e) && !surFace("z", h)) return false;
    for (let j = 0; j < 3; j++) {
      const cle = cles[indices[j]!] + "|" + cles[indices[(j + 1) % 3]!];
      if (aretes.has(cle)) return false;
      aretes.add(cle);
    }
  }
  for (const cle of aretes) {
    const [u, v] = cle.split("|");
    if (!aretes.has(v + "|" + u)) return false;
  }
  // Somme signée indépendante, recentrée pour limiter les pertes de précision.
  const mesure = volumeDuMaillage({ triangles, positions: points.flatMap(p => [p.x, p.y, p.z]) });
  return positif(mesure) && Math.abs(mesure - volume) <= 2 * TOL * (l * e + l * h + e * h);
}

export function qualifierMurRelu(id: IdentiteMur, corps: Maillage, preuves: readonly PreuveMurIfc[]): MurQualifieIfc {
  const r: MurQualifieIfc = { ...id, piece: null, axe: null, epaisseurM: null, hauteurM: null, volumeM3: null, motifs: [] };
  const p = preuves[0];
  if (!p || preuves.length !== 1 || !p.piece?.trim() || !id.occurrence.trim() || !id.niveau.trim() || !id.globalId.trim()
     || !id.planche.trim() || !Number.isSafeInteger(id.revision)
    || id.revision < 1 || p.planche !== id.planche || p.revision !== id.revision || p.occurrence !== id.occurrence
    || p.niveau !== id.niveau || p.globalId !== id.globalId) {
    r.motifs.push("identite-NE");
    return r;
  }
  r.piece = p.piece;
  if (p.alignement !== "axe") r.motifs.push("alignement-NE");
  if (p.nature !== "mur" && p.nature !== "cloison") r.motifs.push("nature-NE");
  if (r.motifs.length) return r;
  if (p.unite === "m" && p.repere === "local" && axeAtteste(p.axe)) r.axe = p.axe;
  else r.motifs.push("axe-NE");
  if (p.unite === "m" && positif(p.epaisseurM)) r.epaisseurM = p.epaisseurM;
  else r.motifs.push("epaisseur-NE");
  if (p.unite === "m" && positif(p.hauteurM)) r.hauteurM = p.hauteurM;
  else r.motifs.push("hauteur-NE");
  if (r.axe && r.epaisseurM && r.hauteurM) {
    const volume = longueur(r.axe) * r.epaisseurM * r.hauteurM;
    if (positif(volume) && prismeConcordant(corps, r.axe, r.epaisseurM, r.hauteurM, volume)) r.volumeM3 = volume;
    else r.motifs.push("corps-ifc-non-concordant");
  }
  return r;
}

// IFC2X3 peut répéter les sommets par face. Comparer les coordonnées absolues,
// indépendamment des indices et de l’ordre des faces, sans inverser leur orientation.
function trianglesOrientes({ positions, triangles }: Maillage): string[] | null {
  if (positions.length % 3 || !triangles.length || triangles.length % 3) return null;
  const points: string[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const xyz = positions.slice(i, i + 3);
    if (!xyz.every(Number.isFinite)) return null;
    points.push(xyz.map(coordonneeIfcPlanche).join(","));
  }
  const faces: string[] = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const a = points[triangles[i]!], b = points[triangles[i + 1]!], c = points[triangles[i + 2]!];
    if (!a || !b || !c || a === b || b === c || c === a) return null;
    const cycle = a < b && a < c ? [a, b, c] : b < c ? [b, c, a] : [c, a, b];
    faces.push(cycle.join("|"));
  }
  return faces.sort();
}

function memeCorps(courant: Maillage | null | undefined, relu: Maillage): boolean {
  if (!courant || courant.triangles.length !== relu.triangles.length) return false;
  const attendus = trianglesOrientes(courant), lus = trianglesOrientes(relu);
  return !!attendus && !!lus && attendus.every((face, i) => face === lus[i]);
}

/** Concordance géométrique par occurrence à la précision du STEP, sans certifier le document entier. */
export function qualifierMursIfc(modele: Modele, fichier: ExportIfcStructure,
  version: Pick<IdentiteMur, "planche" | "revision">, preuves: readonly PreuveMurIfc[]): MurQualifieIfc[] {
  const lecteur = creerLecteurQualificationIfc(fichier.contenu, lireIfcStructure);
  const classe = classeurIfc(modele);
  const parOccurrence = new Map<string, PreuveMurIfc[]>();
  for (const p of preuves) {
    const liste = parOccurrence.get(p.occurrence);
    if (liste) liste.push(p);
    else parOccurrence.set(p.occurrence, [p]);
  }
  const ecrits = new Set(fichier.globalIds);
  const corps = new Map<string, Maillage | null>();
  for (const mesh of maillagesPlanche(modele)) {
    corps.set(mesh.id, corps.has(mesh.id) ? null : mesh);
  }
  const lignes: MurQualifieIfc[] = [];
  for (const occ of Object.values(modele.racine.occurrences)) {
    if (classe(occ.id).classe !== "IfcWall") continue;
    const niveau = occ.niveau ? modele.annotations?.niveaux?.[occ.niveau] : null;
    const globalId = occ.ifc?.globalId ?? guidIfc("objet|" + occ.id);
    const id = { ...version, occurrence: occ.id };
    // L’export stock ne désigne pas le produit renouvelé. Ne pas attribuer le GUID d’une copie.
    const lu = fichier.renouveles === 0 && ecrits.has(globalId)
      ? lecteur.lire({ occurrenceId: occ.id, globalId, classe: "IfcWall", niveau: niveau ?? null })
      : null;
    if (!lu?.ok) {
      lignes.push({ ...id, niveau: occ.niveau ?? null, globalId: null, piece: null, axe: null, epaisseurM: null,
        hauteurM: null, volumeM3: null, motifs: [lu?.motif ?? "lien-ifc-non-concordant"] });
      continue;
    }
    const identite = { ...id, niveau: lu.niveauId, globalId: lu.globalId };
    if (!memeCorps(corps.get(occ.id), lu.corps)) {
      lignes.push({ ...identite, piece: null, axe: null, epaisseurM: null, hauteurM: null,
        volumeM3: null, motifs: ["corps-ifc-non-concordant"] });
      continue;
    }
    lignes.push(qualifierMurRelu(identite, lu.corps, parOccurrence.get(occ.id) ?? []));
  }
  return lignes;
}
