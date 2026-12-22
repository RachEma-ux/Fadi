/** LOD-6 : lecture d'un noyau d'ascenseur. Aucun objet lié n'est modifié par cette lecture. */
import { etendueDalle } from "./dalles.js";
import { etendueEspace, niveauxTraverses } from "./espaces-volume.js";
import { aire, facesMur, intersectionSegments, pointDansPolygone, projectionSurSegment, type Vec } from "./geometrie.js";
import type { Contour, ModeleAtelier, Occurrence, ParamsNoyauAscenseur } from "./modele.js";
import { releveDalle } from "./projection/maillage.js";
import { detailsTrousDalles, type DetailTrousDalle } from "./quantites.js";
import { TOLERANCE_REDUCTEUR, type Point2 } from "./unites.js";

const cotes = (p: readonly Vec[]) => p.map((a, i) => [a, p[(i + 1) % p.length]!] as const);
type Segment = readonly [Vec, Vec];
function contact([a, b]: Segment, [c, d]: Segment): boolean {
  const tol = TOLERANCE_REDUCTEUR;
  return intersectionSegments(a, b, c, d) !== null
    || projectionSurSegment(a, c, d).distance <= tol || projectionSurSegment(b, c, d).distance <= tol
    || projectionSurSegment(c, a, b).distance <= tol || projectionSurSegment(d, a, b).distance <= tol;
}

function touche(p: readonly Vec[], q: readonly Vec[]): boolean {
  const autres = cotes(q);
  return cotes(p).some((s) => autres.some((t) => contact(s, t)));
}

function boucleSimple(p: readonly Vec[]): boolean {
  const surface = aire(p);
  if (p.length < 3 || !Number.isFinite(surface) || surface <= 0) return false;
  const segments = cotes(p);
  return segments.every(([a, b], i) => Math.hypot(b.x - a.x, b.y - a.y) > TOLERANCE_REDUCTEUR
    && segments.every((s, j) => j <= i + 1 || (i === 0 && j === segments.length - 1) || !contact([a, b], s)));
}

function memePerimetre(a: readonly Vec[], b: readonly Vec[]): boolean {
  // Même boucle exacte, à l'origine et au sens près. Pas de rapprochement approximatif.
  return a.length === b.length && b.some((v, origine) => v.x === a[0]?.x && v.y === a[0]?.y
    && [1, -1].some((sens) => a.every((p, j) => {
      const q = b[(origine + sens * j + b.length) % b.length];
      return !!q && p.x === q.x && p.y === q.y;
    })));
}

function dansGaine(contour: Point2[], volume: Contour): boolean {
  // Une trémie qualifiée doit être dans un seul polygone d'espace, hors de ses autres vides.
  return boucleSimple(volume.contour) && volume.trous.every(boucleSimple)
    && (memePerimetre(contour, volume.contour) || (contour.every((p) => pointDansPolygone(p, volume.contour))
    && !touche(contour, volume.contour)))
    && !volume.trous.some((vide) => contour.some((p) => pointDansPolygone(p, vide))
      || vide.some((p) => pointDansPolygone(p, contour)) || touche(contour, vide));
}

/**
 * Un mur ne borde la gaine que si son axe ou une de ses faces réelles touche ou traverse le contour de la gaine.
 * Contrôle commun à la lecture et à l'inspecteur ; un mur lointain ou détaché à l'intérieur laisse le noyau non évalué.
 */
export function murBordeGaine(mur: Pick<Occurrence<"mur">, "params">, gaine: Pick<Occurrence<"espace">, "params">): boolean {
  // Les faces réelles du mur (alignement gauche, axe ou droite) : un mur borde la gaine quand une face la touche ou la
  // traverse, jamais par une marge de pleine épaisseur autour de l'axe (revue de Dot, #817).
  const { a, b, epaisseur, alignement } = mur.params;
  const faces = facesMur(a, b, epaisseur.value, alignement);
  const segments: Segment[] = [[a, b], faces.gauche, faces.droite];
  const distance = ([p, q]: Segment, [c, d]: Segment) => intersectionSegments(p, q, c, d) !== null ? 0 : Math.min(
    projectionSurSegment(p, c, d).distance, projectionSurSegment(q, c, d).distance,
    projectionSurSegment(c, p, q).distance, projectionSurSegment(d, p, q).distance);
  // Seul le contact avec le périmètre compte : un mur posé à l'intérieur de la gaine sans toucher son bord ne la borde
  // pas, même si un sommet de son axe y est (second P2 de Dot sur #817).
  return gaine.params.polygones.some((v) => cotes(v.contour).some((s) => segments.some((m) => distance(m, s) <= TOLERANCE_REDUCTEUR)));
}

export type MotifNoyauAscenseur =
  | "gaine-non-resolue" | "mur-absent-ou-hors-niveau" | "mur-sans-contact"
  | "dalle-hote-invalide" | "traversee-incoherente" | "reference-contour-perimee"
  | "contour-ambigu-ou-invalide" | "contour-hors-gaine"
  | "declaration-incomplete-ou-dupliquee" | "membres-partages";

type Noyau = Pick<Occurrence<"noyau:ascenseur">, "id" | "niveauId" | "params">;

/** Une lecture moderne vérifie chaque référence à nouveau : supprimée, déplacée ou ambiguë ⇒ non évalué. */
export function lireNoyauAscenseur(etat: ModeleAtelier, noyau: Noyau) {
  const { gaineId, murIds, tremies: refs } = noyau.params;
  const o = etat.objets[gaineId];
  const gaine = o?.classe === "espace" && o.niveauId === noyau.niveauId && o.params.niveauHautId && etendueEspace(etat, o) ? o : null;
  const traverses = new Set(gaine ? niveauxTraverses(etat, gaine) : []);
  const niveauxMurs = new Set([...traverses, gaine?.niveauId]);
  const motifs = new Set<MotifNoyauAscenseur>();
  if (!gaine) motifs.add("gaine-non-resolue");
  const murs = murIds.flatMap((id) => {
    const mur = etat.objets[id];
    if (mur?.classe !== "mur" || !mur.niveauId || (gaine && !niveauxMurs.has(mur.niveauId))) {
      motifs.add("mur-absent-ou-hors-niveau");
      return [];
    }
    if (!gaine) return [];
    if (!murBordeGaine(mur, gaine)) {
      motifs.add("mur-sans-contact");
      return [];
    }
    return [mur];
  });
  const details = refs.length ? new Map(detailsTrousDalles(etat).map((d) => [d.dalleId, d])) : new Map<string, DetailTrousDalle>();
  const tremies: { dalle: Occurrence<"dalle">; contour: Point2[]; empreinteContour: string }[] = [];
  const extent = gaine ? etendueEspace(etat, gaine) : null;
  if (gaine && extent) for (const ref of refs) {
    const dalle = etat.objets[ref.dalleId];
    if (dalle?.classe !== "dalle" || !dalle.niveauId) { motifs.add("dalle-hote-invalide"); continue; }
    if (!traverses.has(dalle.niveauId)) { motifs.add("traversee-incoherente"); continue; }
    const trouve = details.get(dalle.id)?.trous.filter((t) => t.empreinteContour === ref.empreinteContour);
    const detail = trouve?.[0];
    if (!trouve?.length) { motifs.add("reference-contour-perimee"); continue; }
    if (trouve.length !== 1 || !detail || detail.anomalies.length) { motifs.add("contour-ambigu-ou-invalide"); continue; }
    // Le rang est employé ici seulement pour relire ce contour du même instantané.
    const contour = dalle.params.trous[detail.rang - 1];
    if (!contour || gaine.params.polygones.filter((v) => dansGaine(contour, v)).length !== 1) {
      motifs.add("contour-hors-gaine");
      continue;
    }
    const niveau = etat.niveaux[dalle.niveauId];
    if (!niveau) { motifs.add("dalle-hote-invalide"); continue; }
    const volume = etendueDalle(dalle.params);
    const pente = dalle.params.pente ? releveDalle(dalle.params.contour, dalle.params.pente) : () => 0;
    if (!contour.every((p) => {
      const z = niveau.elevation + pente(p);
      return Number.isFinite(z) && z + volume.bas > extent[0] + TOLERANCE_REDUCTEUR
        && z + volume.haut < extent[1] - TOLERANCE_REDUCTEUR;
    })) { motifs.add("traversee-incoherente"); continue; }
    tremies.push({ dalle, contour, empreinteContour: ref.empreinteContour });
  }
  const cle = (t: ParamsNoyauAscenseur["tremies"][number]) => JSON.stringify([t.dalleId, t.empreinteContour]);
  const unique = new Set(refs.map(cle));
  const partage = Object.values(etat.objets).some((autre) => autre.classe === "noyau:ascenseur" && autre.id !== noyau.id
    && (autre.params.gaineId === gaineId || autre.params.murIds.some((id) => murIds.includes(id))
      || autre.params.tremies.some((ref) => unique.has(cle(ref)))));
  if (!murIds.length || !refs.length || new Set(murIds).size !== murIds.length || unique.size !== refs.length) {
    motifs.add("declaration-incomplete-ou-dupliquee");
  }
  if (partage) motifs.add("membres-partages");
  if (gaine && [...traverses].some((niveauId) => !tremies.some((t) => t.dalle.niveauId === niveauId))) {
    motifs.add("traversee-incoherente");
  }
  const evalue = !!gaine && murIds.length > 0 && murs.length === murIds.length
    && new Set(murIds).size === murIds.length && refs.length > 0 && unique.size === refs.length && tremies.length === refs.length
    && [...traverses].every((niveauId) => tremies.some((t) => t.dalle.niveauId === niveauId)) && !partage;
  return { gaine, murs, tremies, evalue, motifs: [...motifs] };
}
